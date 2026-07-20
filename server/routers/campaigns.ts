import { TRPCError } from "@trpc/server";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { campaignEntries, campaigns, tokenListings } from "../../drizzle/schema";
import { getDb } from "../db";
import { verifyFeePayment, verifyTokenTransferProof } from "../feeVerification";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "../_core/trpc";

async function requireListingOwnerOrAdmin(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  listingId: number,
  openId: string,
  isAdmin: boolean,
) {
  const listing = await db.select().from(tokenListings).where(eq(tokenListings.id, listingId)).limit(1);
  if (!listing[0]) throw new TRPCError({ code: "NOT_FOUND", message: "Listing not found." });
  if (listing[0].status !== "verified") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Only verified listings can run a campaign." });
  }
  if (!isAdmin && listing[0].submittedByOpenId !== openId) {
    throw new TRPCError({ code: "FORBIDDEN", message: "You don't own this listing." });
  }
  return listing[0];
}

export const campaignsRouter = router({
  /** Campaigns for a listing's own page (any status - owner wants to see drafts too). */
  listForListing: publicProcedure
    .input(z.object({ listingId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      return db.select().from(campaigns).where(eq(campaigns.listingId, input.listingId));
    }),

  /** Live campaigns across every listing, for the Discover feed. */
  listActive: publicProcedure.query(async () => {
    const db = await getDb();
    if (!db) return [];
    return db.select().from(campaigns).where(eq(campaigns.status, "active"));
  }),

  /**
   * Step 1: the (already-verified) listing owner defines the campaign.
   * Starts as `draft` - it can't go live until the reward pool is funded
   * (see fundPool), so you're never on the hook for payouts you haven't
   * actually received.
   */
  create: protectedProcedure
    .input(
      z.object({
        listingId: z.number(),
        title: z.string().min(1).max(128),
        description: z.string().max(2000).optional(),
        minTokenAmount: z.string().min(1),
        taskTokenSymbol: z.string().min(1).max(32),
        taskTokenContractAddress: z.string().min(1),
        taskTokenNetwork: z.string().min(1),
        rewardAmount: z.string().min(1),
        rewardTokenSymbol: z.string().min(1).max(32),
        rewardTokenContractAddress: z.string().optional(),
        rewardNetwork: z.string().min(1),
        maxWinners: z.number().int().min(1).max(100_000),
        startAt: z.string().datetime().optional(),
        endAt: z.string().datetime().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      await requireListingOwnerOrAdmin(db, input.listingId, ctx.user.openId, ctx.user.role === "admin");

      const [result] = await db.insert(campaigns).values({
        listingId: input.listingId,
        title: input.title,
        description: input.description,
        minTokenAmount: input.minTokenAmount,
        taskTokenSymbol: input.taskTokenSymbol,
        taskTokenContractAddress: input.taskTokenContractAddress,
        taskTokenNetwork: input.taskTokenNetwork,
        rewardAmount: input.rewardAmount,
        rewardTokenSymbol: input.rewardTokenSymbol,
        rewardTokenContractAddress: input.rewardTokenContractAddress,
        rewardNetwork: input.rewardNetwork,
        maxWinners: input.maxWinners,
        status: "draft",
        startAt: input.startAt ? new Date(input.startAt) : undefined,
        endAt: input.endAt ? new Date(input.endAt) : undefined,
        createdByOpenId: ctx.user.openId,
      });

      return { id: result.insertId } as const;
    }),

  /**
   * Step 2: owner deposits maxWinners * rewardAmount (as USD value) to the
   * Paxi treasury as escrow, then confirms the tx here. Verified on-chain
   * the same way as listing/creation fees - only once verified does the
   * campaign go `active`.
   */
  fundPool: protectedProcedure
    .input(z.object({ campaignId: z.number(), feeTxHash: z.string().min(1), poolAmountUsd: z.number().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const rows = await db.select().from(campaigns).where(eq(campaigns.id, input.campaignId)).limit(1);
      const campaign = rows[0];
      if (!campaign) throw new TRPCError({ code: "NOT_FOUND", message: "Campaign not found." });
      if (ctx.user.role !== "admin" && campaign.createdByOpenId !== ctx.user.openId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "You don't own this campaign." });
      }
      if (campaign.poolFundedTxHash) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This campaign's pool is already funded." });
      }

      const verification = await verifyFeePayment(campaign.rewardNetwork, input.feeTxHash, input.poolAmountUsd);
      if (!verification.ok) throw new TRPCError({ code: "BAD_REQUEST", message: verification.reason });

      await db
        .update(campaigns)
        .set({
          poolFundedTxHash: input.feeTxHash,
          poolFundedAmountUsd: input.poolAmountUsd.toFixed(2),
          status: "active",
        })
        .where(eq(campaigns.id, input.campaignId));

      return { success: true } as const;
    }),

  /** Owner or admin can end a campaign early (e.g. pool exhausted, issue found). */
  end: protectedProcedure
    .input(z.object({ campaignId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const rows = await db.select().from(campaigns).where(eq(campaigns.id, input.campaignId)).limit(1);
      const campaign = rows[0];
      if (!campaign) throw new TRPCError({ code: "NOT_FOUND", message: "Campaign not found." });
      if (ctx.user.role !== "admin" && campaign.createdByOpenId !== ctx.user.openId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "You don't own this campaign." });
      }
      await db.update(campaigns).set({ status: "ended" }).where(eq(campaigns.id, input.campaignId));
      return { success: true } as const;
    }),

  myEntry: protectedProcedure
    .input(z.object({ campaignId: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return null;
      const rows = await db
        .select()
        .from(campaignEntries)
        .where(and(eq(campaignEntries.campaignId, input.campaignId), eq(campaignEntries.userOpenId, ctx.user.openId)))
        .limit(1);
      return rows[0] ?? null;
    }),

  /**
   * User submits the swap tx that (they say) meets the task requirement.
   * Verified on-chain, then a winner slot is claimed atomically - a row
   * lock on the campaign serializes concurrent claims so two people can
   * never both land slot #100. See feeVerification.ts for what this proof
   * does and doesn't guarantee.
   */
  submitTaskProof: protectedProcedure
    .input(z.object({ campaignId: z.number(), walletAddress: z.string().min(1), swapTxHash: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const rows = await db.select().from(campaigns).where(eq(campaigns.id, input.campaignId)).limit(1);
      const campaign = rows[0];
      if (!campaign) throw new TRPCError({ code: "NOT_FOUND", message: "Campaign not found." });
      if (campaign.status !== "active") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This campaign isn't active." });
      }
      const now = new Date();
      if (campaign.startAt && now < campaign.startAt) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This campaign hasn't started yet." });
      }
      if (campaign.endAt && now > campaign.endAt) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This campaign has ended." });
      }
      if (!campaign.taskTokenContractAddress) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This campaign's task token isn't configured for verification." });
      }

      const verification = await verifyTokenTransferProof(
        campaign.taskTokenNetwork,
        input.swapTxHash,
        campaign.taskTokenContractAddress,
        input.walletAddress,
        campaign.minTokenAmount,
      );
      if (!verification.ok) throw new TRPCError({ code: "BAD_REQUEST", message: verification.reason });

      return db.transaction(async (tx) => {
        // Lock the campaign row so concurrent claims serialize instead of racing.
        await tx.execute(sql`SELECT id FROM campaigns WHERE id = ${input.campaignId} FOR UPDATE`);

        const fresh = await tx.select().from(campaigns).where(eq(campaigns.id, input.campaignId)).limit(1);
        if (!fresh[0] || fresh[0].winnersCount >= fresh[0].maxWinners) {
          // Still record the entry (they did the trade) but with no slot - all winner spots are gone.
          await tx
            .insert(campaignEntries)
            .values({
              campaignId: input.campaignId,
              userOpenId: ctx.user.openId,
              progressAmount: campaign.minTokenAmount,
              proofTxHash: input.swapTxHash,
              qualifiedAt: new Date(),
            })
            .onDuplicateKeyUpdate({
              set: { progressAmount: campaign.minTokenAmount, proofTxHash: input.swapTxHash, qualifiedAt: new Date() },
            });
          throw new TRPCError({ code: "BAD_REQUEST", message: "All winner slots for this campaign are already claimed." });
        }

        const nextSlot = fresh[0].winnersCount + 1;

        await tx
          .insert(campaignEntries)
          .values({
            campaignId: input.campaignId,
            userOpenId: ctx.user.openId,
            progressAmount: campaign.minTokenAmount,
            slotNumber: nextSlot,
            qualifiedAt: new Date(),
            proofTxHash: input.swapTxHash,
          })
          .onDuplicateKeyUpdate({
            set: {
              progressAmount: campaign.minTokenAmount,
              slotNumber: nextSlot,
              qualifiedAt: new Date(),
              proofTxHash: input.swapTxHash,
            },
          });

        await tx.update(campaigns).set({ winnersCount: nextSlot }).where(eq(campaigns.id, input.campaignId));

        return { success: true, slotNumber: nextSlot } as const;
      });
    }),

  // --- Admin ---

  adminListEntries: adminProcedure
    .input(z.object({ campaignId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return [];
      return db.select().from(campaignEntries).where(eq(campaignEntries.campaignId, input.campaignId));
    }),

  /** Marks a winner as paid out, once you've actually sent the reward. Manual on purpose - see feedback re: payouts. */
  markPayout: adminProcedure
    .input(z.object({ entryId: z.number(), payoutTxHash: z.string().min(1) }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      await db
        .update(campaignEntries)
        .set({ payoutStatus: "paid", payoutTxHash: input.payoutTxHash })
        .where(eq(campaignEntries.id, input.entryId));
      return { success: true } as const;
    }),
});
