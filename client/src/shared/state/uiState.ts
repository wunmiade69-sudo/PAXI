/**
 * Presentation-only state contracts for server-backed feature screens.
 *
 * These types never decide whether an economic operation succeeded. They make
 * the UI distinguish loading, empty, unavailable, stale, and committed states
 * while the backend remains the only source of truth for writes and balances.
 */

export type ReadStatus =
  | "idle"
  | "loading"
  | "refreshing"
  | "ready"
  | "empty"
  | "unavailable";

export interface ReadState<T> {
  status: ReadStatus;
  /** Last successful snapshot, or null when no snapshot has ever loaded. */
  data: T | null;
  /** Safe player-facing message for the latest failed read, if any. */
  error: string | null;
  /** Client display metadata only; never used as an authority timestamp. */
  lastUpdatedAt: number | null;
}

export type MutationStatus =
  | "idle"
  | "pending"
  | "succeeded"
  | "committed_refresh_failed"
  | "failed";

export interface MutationState {
  status: MutationStatus;
  /** Stable operation reference where the backend supports idempotent retry. */
  operationId: string | null;
  /** Safe player-facing message for the latest operation outcome. */
  message: string | null;
}

export const emptyReadState = <T>(): ReadState<T> => ({
  status: "idle",
  data: null,
  error: null,
  lastUpdatedAt: null,
});

export const idleMutationState = (): MutationState => ({
  status: "idle",
  operationId: null,
  message: null,
});

export const collectionReadStatus = <T>(items: readonly T[]): "ready" | "empty" =>
  items.length > 0 ? "ready" : "empty";

/**
 * A successful server commit stays successful even when a follow-up read fails.
 * The UI must show the committed-but-stale state instead of claiming the write
 * failed or asking the player to submit a second economic operation.
 */
export const mutationStatusAfterCommit = (
  refreshSucceeded: boolean
): "succeeded" | "committed_refresh_failed" =>
  refreshSucceeded ? "succeeded" : "committed_refresh_failed";
