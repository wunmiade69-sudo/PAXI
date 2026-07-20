import { int, json, mysqlEnum, mysqlTable, text, timestamp, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: int("id").autoincrement().primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * Every token Paxi knows a logo/verification status for - trusted seeds
 * (USDT, USDC, ...), tokens minted through Paxi's own token-creation tool,
 * and tokens a project submitted + paid to list. Looked up by
 * (contractAddress, network) whenever a token is imported or shown in
 * Discover, so any wallet instance gets the same logo/badge instantly.
 *
 * NOTE: this table only controls the logo + "verified" badge shown in the
 * UI. It must never gate whether a token can be imported or sent/received -
 * that has to keep working for every token, listed or not.
 */
export const tokenListings = mysqlTable(
  "tokenListings",
  {
    id: int("id").autoincrement().primaryKey(),
    /** Checksum/lowercase contract address. Combined with network for uniqueness. */
    contractAddress: varchar("contractAddress", { length: 64 }).notNull(),
    /** Matches NetworkConfig.id from client/src/lib/wallet/chains.ts, e.g. "bsc". */
    network: varchar("network", { length: 32 }).notNull(),
    symbol: varchar("symbol", { length: 32 }).notNull(),
    name: varchar("name", { length: 128 }).notNull(),
    /** Storage key from storagePut() - resolve via /manus-storage/{logoKey}. Used for community/created listings. */
    logoKey: varchar("logoKey", { length: 255 }),
    /** Direct external logo URL - used for seed entries (well-known tokens) instead of storagePut, since there's nothing to review/host ourselves. */
    logoUrl: varchar("logoUrl", { length: 500 }),
    /**
     * seed = pre-loaded trusted list (USDT/USDC/...), free, verified on insert.
     * created = minted via Paxi's own token-creation flow, verified on insert.
     * community = submitted by a project for a paid Discover listing, needs review.
     */
    source: mysqlEnum("source", ["seed", "created", "community"]).notNull(),
    status: mysqlEnum("status", ["pending", "verified", "rejected"])
      .default("pending")
      .notNull(),
    /** Free-form: { twitter?, telegram?, website?, discord? } */
    socials: json("socials").$type<Record<string, string>>(),
    plan: text("plan"),
    /** On-chain hash of the listing/creation fee payment, for admin verification. */
    feeTxHash: varchar("feeTxHash", { length: 128 }),
    feeAmountUsd: varchar("feeAmountUsd", { length: 16 }),
    submittedByOpenId: varchar("submittedByOpenId", { length: 64 }),
    reviewedByOpenId: varchar("reviewedByOpenId", { length: 64 }),
    rejectionReason: text("rejectionReason"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (table) => ({
    tokenKey: uniqueIndex("tokenListings_contract_network_idx").on(
      table.contractAddress,
      table.network,
    ),
  }),
);

export type TokenListing = typeof tokenListings.$inferSelect;
export type InsertTokenListing = typeof tokenListings.$inferInsert;

/**
 * A promo a token owner runs after their listing is verified - e.g. "trade
 * $50 of PAXI, first 100 people get $1.50 back". One listing can have many
 * campaigns (e.g. a new one each month). Requires a funded reward pool
 * before it can go active - see poolFundedTxHash.
 */
export const campaigns = mysqlTable("campaigns", {
  id: int("id").autoincrement().primaryKey(),
  listingId: int("listingId")
    .notNull()
    .references(() => tokenListings.id),
  title: varchar("title", { length: 128 }).notNull(),
  description: text("description"),
  /** Only "swap_volume" is supported today - see submitTaskProof for why. */
  taskType: mysqlEnum("taskType", ["swap_volume"]).default("swap_volume").notNull(),
  /** Task requirement: trade at least this many taskToken units inside Paxi's swap. */
  minTokenAmount: varchar("minTokenAmount", { length: 64 }).notNull(),
  taskTokenSymbol: varchar("taskTokenSymbol", { length: 32 }).notNull(),
  taskTokenContractAddress: varchar("taskTokenContractAddress", { length: 64 }),
  taskTokenNetwork: varchar("taskTokenNetwork", { length: 32 }).notNull(),
  /** Reward paid per winning slot. */
  rewardAmount: varchar("rewardAmount", { length: 64 }).notNull(),
  rewardTokenSymbol: varchar("rewardTokenSymbol", { length: 32 }).notNull(),
  rewardTokenContractAddress: varchar("rewardTokenContractAddress", { length: 64 }),
  rewardNetwork: varchar("rewardNetwork", { length: 32 }).notNull(),
  maxWinners: int("maxWinners").notNull(),
  /** Slots claimed so far - only ever incremented inside a locked transaction, see campaigns.ts. */
  winnersCount: int("winnersCount").default(0).notNull(),
  /** Proof the owner deposited the full reward pool (maxWinners * rewardAmount) to the Paxi treasury as escrow. */
  poolFundedTxHash: varchar("poolFundedTxHash", { length: 128 }),
  poolFundedAmountUsd: varchar("poolFundedAmountUsd", { length: 16 }),
  status: mysqlEnum("status", ["draft", "active", "ended", "cancelled"]).default("draft").notNull(),
  startAt: timestamp("startAt"),
  endAt: timestamp("endAt"),
  createdByOpenId: varchar("createdByOpenId", { length: 64 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Campaign = typeof campaigns.$inferSelect;
export type InsertCampaign = typeof campaigns.$inferInsert;

/**
 * One row per user per campaign. `slotNumber` is only set once they qualify,
 * and is what makes them a "winner" - assigned atomically (see
 * server/routers/campaigns.ts claimSlot) so two people can never both become
 * winner #100.
 */
export const campaignEntries = mysqlTable(
  "campaignEntries",
  {
    id: int("id").autoincrement().primaryKey(),
    campaignId: int("campaignId")
      .notNull()
      .references(() => campaigns.id),
    userOpenId: varchar("userOpenId", { length: 64 }).notNull(),
    /** Accumulated swap volume toward minTokenAmount, as a decimal string. */
    progressAmount: varchar("progressAmount", { length: 64 }).default("0").notNull(),
    /** 1-based winner rank. Null until the task requirement is met. */
    slotNumber: int("slotNumber"),
    qualifiedAt: timestamp("qualifiedAt"),
    /** Swap tx hash that pushed this entry over the requirement. */
    proofTxHash: varchar("proofTxHash", { length: 128 }),
    payoutStatus: mysqlEnum("payoutStatus", ["pending", "paid"]).default("pending").notNull(),
    payoutTxHash: varchar("payoutTxHash", { length: 128 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (table) => ({
    oneEntryPerUser: uniqueIndex("campaignEntries_campaign_user_idx").on(table.campaignId, table.userOpenId),
    oneUserPerSlot: uniqueIndex("campaignEntries_campaign_slot_idx").on(table.campaignId, table.slotNumber),
  }),
);

export type CampaignEntry = typeof campaignEntries.$inferSelect;
export type InsertCampaignEntry = typeof campaignEntries.$inferInsert;

// TODO: Add your tables here