import { useAdminStore } from "@stores/adminStore";
import { callAdminFunction } from "@/features/admin/services/adminFunctionClient";
import type {
  SecurityFlag,
  ManualReviewQueueItem,
} from "../types/security.types";

// PAXI Telegram-native dark console: Shield stays a server-authorized admin
// surface; the browser provides only its scoped admin-session token.
async function callFunction<T>(body: Record<string, unknown>): Promise<T> {
  const sessionToken = useAdminStore.getState().sessionToken;
  if (!sessionToken)
    throw new Error(
      "Your administrator session has expired. Verify Telegram again to continue."
    );

  return callAdminFunction<T>("admin-legacy-config", { sessionToken, ...body });
}

export async function getSecurityFlags(): Promise<SecurityFlag[]> {
  const data = await callFunction<{ flags?: SecurityFlag[] }>({
    mode: "security_flags_list",
  });
  return data.flags ?? [];
}

export async function getManualReviewQueue(): Promise<ManualReviewQueueItem[]> {
  const data = await callFunction<{ items?: ManualReviewQueueItem[] }>({
    mode: "review_queue_list",
  });
  return data.items ?? [];
}

export async function resolveSecurityFlag(
  flagId: string,
  _resolvedByAdminUserId: string
): Promise<SecurityFlag> {
  const data = await callFunction<{ flag: SecurityFlag }>({
    mode: "security_flags_resolve",
    flagId,
  });
  return data.flag;
}

export async function updateReviewQueueItemStatus(
  itemId: string,
  status: "pending" | "in_review" | "resolved",
  assignedToAdminUserId?: string
): Promise<ManualReviewQueueItem> {
  const data = await callFunction<{ item: ManualReviewQueueItem }>({
    mode: "review_queue_update_status",
    itemId,
    status,
    assignedToAdminUserId,
  });
  return data.item;
}
