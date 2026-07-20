import { TRPCError } from "@trpc/server";
import { and, eq, ne, or } from "drizzle-orm";
import { z } from "zod";
import { tokenListings, type InsertTokenListing } from "../../drizzle/schema";
import { getDb } from "../db";
import { verifyFeePayment } from "../feeVerification";
import { getTokenLiquidityUsd, AUTO_VERIFY_LIQUIDITY_USD } from "../dexLiquidity";
import { storagePut } from "../storage";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "../_core/trpc";

/** Paid in USDT/USDC to the Paxi treasury address - see feeVerification.ts for why. */
export const CREATION_FEE_USD = 0.5;
export const LISTING_FEE_USD = 1.5;

const MAX_LOGO_BYTES = 500 * 1024; // 500KB - plenty for a token logo, small enough to not be abused as a file host

// Base64 data URL, e.g. "data:image/png;base64,AAAA..." - client reads the
// file picker with FileReader before sending, same as any other upload here.
const logoDataUrl = z
  .string()
  .regex(/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,/, "Logo must be a PNG, JPEG, WEBP or SVG image");

function decodeLogo(dataUrl: string): { buffer: Buffer; contentType: string; ext: string } {
  const [header, b64] = dataUrl.split(",");
  const contentType = header.slice("data:".length, header.indexOf(";"));
  const ext = contentType.split("/")[1]?.replace("svg+xml", "svg") ?? "png";
  const buffer = Buffer.from(b64, "base64");
  if (buffer.byteLength > MAX_LOGO_BYTES) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Logo must be under 500KB. Resize it and try again." });
  }
  return { buffer, contentType, ext };
}

const socialsSchema = z.object({
  twitter: z.string().optional(),
  telegram: z.string().optional(),
  website: z.string().optional(),
  discord: z.string().optional(),
});

const networkAndAddress = {
  network: z.string().min(1),
  contractAddress: z.string().min(1),
};

/**
 * A tx hash can only ever pay for one listing. Without this, someone could
 * pay once and reuse the same hash across many different token submissions.
 */
async function assertFeeNotReused(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  feeTxHash: string,
  currentContractAddress: string,
  currentNetwork: string,
) {
  const reused = await db
    .select({ id: tokenListings.id })
    .from(tokenListings)
    .where(
      and(
        eq(tokenListings.feeTxHash, feeTxHash),
        or(ne(tokenListings.contractAddress, currentContractAddress), ne(tokenListings.network, currentNetwork)),
      ),
    )
    .limit(1);
  if (reused.length > 0) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "That payment has already been used for a different token." });
  }
}

export const listingsRouter = router({
  /**
   * Looked up on every "Add Token" / import, and by Discover to show badges.
   * Public - a wallet doesn't need to be logged in to see what's verified.
   */
  getByToken: publicProcedure
    .input(z.object(networkAndAddress))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return null;
      const row = await db
        .select()
        .from(tokenListings)
        .where(
          and(
            eq(tokenListings.contractAddress, input.contractAddress.toLowerCase()),
            eq(tokenListings.network, input.network),
          ),
        )
        .limit(1);
      return row[0] ?? null;
    }),

  /** A user's own submitted/created listings, any status - used to let them pick a verified one to attach a campaign to. */
  myListings: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) return [];
    return db.select().from(tokenListings).where(eq(tokenListings.submittedByOpenId, ctx.user.openId));
  }),

  /** Verified tokens for the Discover marketplace (trading pairs, badges, etc). */
  listVerified: publicProcedure.query(async () => {
    const db = await getDb();
    if (!db) return [];
    return db.select().from(tokenListings).where(eq(tokenListings.status, "verified"));
  }),

  /**
   * A project submits their existing token for a paid Discover listing.
   * The $1.50 USDT/USDC payment tx is REQUIRED and verified on-chain right
   * here, before any row is written - so nothing lands in the pending queue
   * without a real, unreused payment behind it. This still only ever
   * produces a `pending` row: paying gets you reviewed, not auto-verified.
   */
  submitCommunityListing: protectedProcedure
    .input(
      z.object({
        ...networkAndAddress,
        symbol: z.string().min(1).max(32),
        name: z.string().min(1).max(128),
        logo: logoDataUrl,
        socials: socialsSchema,
        plan: z.string().min(1).max(2000),
        feeTxHash: z.string().min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const contractAddress = input.contractAddress.toLowerCase();

      const verification = await verifyFeePayment(input.network, input.feeTxHash, LISTING_FEE_USD);
      if (!verification.ok) {
        throw new TRPCError({ code: "BAD_REQUEST", message: verification.reason });
      }
      await assertFeeNotReused(db, input.feeTxHash, contractAddress, input.network);

      const { buffer, contentType, ext } = decodeLogo(input.logo);
      const { key } = await storagePut(`token-logos/${input.network}-${contractAddress}.${ext}`, buffer, contentType);

      // A token that already has real trading liquidity has already proven
      // itself in a way that's harder to fake than just paying the listing
      // fee - skip the review queue for those. Anything thinner still goes
      // to an admin, same as before.
      const liquidityUsd = await getTokenLiquidityUsd(input.network, contractAddress);
      const autoVerified = liquidityUsd >= AUTO_VERIFY_LIQUIDITY_USD;

      const values: InsertTokenListing = {
        contractAddress,
        network: input.network,
        symbol: input.symbol,
        name: input.name,
        logoKey: key,
        source: "community",
        status: autoVerified ? "verified" : "pending",
        socials: input.socials,
        plan: input.plan,
        feeTxHash: input.feeTxHash,
        feeAmountUsd: LISTING_FEE_USD.toFixed(2),
        submittedByOpenId: ctx.user.openId,
        ...(autoVerified ? { reviewedByOpenId: "auto:liquidity" } : {}),
      };

      // Re-submission (e.g. after a rejection) updates the same row instead
      // of erroring on the unique (contractAddress, network) index. A
      // rejected project does NOT need to pay again to fix and resubmit -
      // only a brand new token/address needs a fresh fee tx.
      await db
        .insert(tokenListings)
        .values(values)
        .onDuplicateKeyUpdate({
          set: {
            ...values,
            rejectionReason: null,
            // (status/reviewedByOpenId are already correctly set above -
            // don't hardcode them here, or a resubmission would silently
            // downgrade an auto-verified result back to pending)
          },
        });

      return { success: true, autoVerified, liquidityUsd } as const;
    }),

  /**
   * Used by the token-creation flow (factory contract deploy) once the
   * on-chain create+fee tx confirms. The $0.50 USDT/USDC fee tx is verified
   * on-chain the same way as the listing fee. Verified immediately on
   * success - Paxi minted it, so there's nothing to review.
   */
  recordCreatedToken: protectedProcedure
    .input(
      z.object({
        ...networkAndAddress,
        symbol: z.string().min(1).max(32),
        name: z.string().min(1).max(128),
        logo: logoDataUrl,
        socials: socialsSchema.optional(),
        feeTxHash: z.string().min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      const contractAddress = input.contractAddress.toLowerCase();

      const verification = await verifyFeePayment(input.network, input.feeTxHash, CREATION_FEE_USD);
      if (!verification.ok) {
        throw new TRPCError({ code: "BAD_REQUEST", message: verification.reason });
      }
      await assertFeeNotReused(db, input.feeTxHash, contractAddress, input.network);

      const { buffer, contentType, ext } = decodeLogo(input.logo);
      const { key } = await storagePut(`token-logos/${input.network}-${contractAddress}.${ext}`, buffer, contentType);

      const values: InsertTokenListing = {
        contractAddress,
        network: input.network,
        symbol: input.symbol,
        name: input.name,
        logoKey: key,
        source: "created",
        status: "verified",
        socials: input.socials,
        feeTxHash: input.feeTxHash,
        feeAmountUsd: CREATION_FEE_USD.toFixed(2),
        submittedByOpenId: ctx.user.openId,
        reviewedByOpenId: ctx.user.openId,
      };

      await db.insert(tokenListings).values(values).onDuplicateKeyUpdate({ set: values });
      return { success: true } as const;
    }),

  // --- Admin ---

  adminListPending: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) return [];
    return db.select().from(tokenListings).where(eq(tokenListings.status, "pending"));
  }),

  adminReview: adminProcedure
    .input(
      z.object({
        id: z.number(),
        decision: z.enum(["verified", "rejected"]),
        rejectionReason: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      await db
        .update(tokenListings)
        .set({
          status: input.decision,
          reviewedByOpenId: ctx.user.openId,
          rejectionReason: input.decision === "rejected" ? input.rejectionReason ?? "Not specified" : null,
        })
        .where(eq(tokenListings.id, input.id));
      return { success: true } as const;
    }),
});
