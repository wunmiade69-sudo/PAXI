/**
 * PAXI - Lucky Draw Service
 * Handles server-confirmed Lucky Draw operations: fetching events, entering, and checking winners.
 */

import { supabase } from "@lib/supabase/supabaseClient";
import { configService } from "@/lib/config/configService";
import { toFiniteNumber } from "@/shared/utils/numberUtils";

export interface LuckyDrawEvent {
  id: string;
  name: string;
  entryCostAmount: number;
  entryCurrency: string;
  maxEntriesPerUser: number | null;
  startsAt: string;
  endsAt: string;
  status: "upcoming" | "active" | "completed" | "cancelled";
  totalPrizePool: number;
  totalEntries: number;
}

export interface LuckyDrawPrize {
  id: string;
  rank: number;
  label: string;
  value: number;
  currencyType: string;
  quantityAvailable: number;
  quantityWon: number;
}

export interface UserLuckyDrawEntry {
  id: string;
  eventId: string;
  entryCount: number;
  totalPaid: number;
  currency: string;
  createdAt: string;
}

export interface LuckyDrawWinner {
  id: string;
  eventId: string;
  prizeId: string;
  userId: string;
  userName: string;
  prizeLabel: string;
  prizeValue: number;
  drawnAt: string;
}

export interface LuckyDrawTopEntrant {
  rank: number;
  userName: string;
  entryCount: number;
  isCurrentUser: boolean;
}

export interface LuckyDrawState {
  activeEvent: LuckyDrawEvent | null;
  prizes: LuckyDrawPrize[];
  userEntry: UserLuckyDrawEntry | null;
  winners: LuckyDrawWinner[];
  timeLeft: string;
  countdownSeconds: number;
}

export class LuckyDrawService {
  /**
   * Get the current active lucky draw event
   */
  static async getActiveEvent(): Promise<LuckyDrawEvent | null> {
    const now = new Date().toISOString();

    const { data, error } = await supabase
      .from("lucky_draw_events")
      .select("*")
      .eq("status", "active")
      .lte("starts_at", now)
      .gte("ends_at", now)
      .order("starts_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) throw new Error('Live draw data could not be loaded. Please try again.');
    if (!data) return null;
    if (
      typeof data !== "object" ||
      Array.isArray(data) ||
      !data.id ||
      typeof data.ends_at !== "string" ||
      !Number.isFinite(new Date(data.ends_at).getTime())
    ) {
      throw new Error('Live draw data could not be confirmed. Please try again.');
    }

    const { data: summary, error: summaryError } = await supabase.rpc(
      "get_lucky_draw_event_summary",
      {
        p_event_id: data.id,
      }
    );
    const summaryRow =
      !summaryError && Array.isArray(summary) ? summary[0] : null;
    if (summaryError || !summaryRow) throw new Error('Draw totals could not be loaded. Please try again.');

    return {
      id: data.id,
      name: data.name,
      entryCostAmount: toFiniteNumber(data.entry_cost_amount),
      entryCurrency: data.entry_currency,
      maxEntriesPerUser: data.max_entries_per_user,
      startsAt: data.starts_at,
      endsAt: data.ends_at,
      status: data.status,
      // PAXI dark-gold Lucky Draw: never derive entry totals in the browser.
      // The authenticated, server-owned summary reads only event aggregates.
      totalPrizePool: toFiniteNumber(summaryRow?.configured_prize_total),
      totalEntries: toFiniteNumber(summaryRow?.total_entries),
    };
  }

  /**
   * Get prizes for a specific event
   */
  static async getEventPrizes(eventId: string): Promise<LuckyDrawPrize[]> {
    const { data, error } = await supabase
      .from("lucky_draw_prizes")
      .select(
        `
        id,
        rank,
        label,
        quantity_available,
        quantity_won,
        reward_config:reward_config_id (
          label,
          currency_type,
          amount
        )
      `
      )
      .eq("event_id", eventId)
      .eq("is_active", true)
      .order("rank", { ascending: true });

    if (error) throw new Error('Prize tiers could not be loaded. Please try again.');

    return (data ?? []).map((prize: any) => {
      // PAXI dark-gold Lucky Draw: prize value/currency are owned by the
      // active reward configuration, never old denormalized prize columns.
      const reward = Array.isArray(prize.reward_config)
        ? prize.reward_config[0]
        : prize.reward_config;

      return {
        id: prize.id,
        rank: prize.rank,
        label: prize.label || reward?.label || `Rank ${prize.rank}`,
        value: toFiniteNumber(reward?.amount),
        currencyType: reward?.currency_type || "points",
        quantityAvailable: toFiniteNumber(prize.quantity_available),
        quantityWon: toFiniteNumber(prize.quantity_won),
      };
    });
  }

  /**
   * Get user's entry for an event
   */
  static async getUserEntry(
    eventId: string
  ): Promise<UserLuckyDrawEntry | null> {
    // PAXI dark-gold Lucky Draw: entry rows are keyed by the canonical
    // public.users profile, not the distinct Supabase Auth UUID.
    const { data: profile, error: profileError } = await supabase
      .from("users")
      .select("id")
      .single();
    if (profileError || !profile) throw new Error('Your draw entries could not be loaded. Please try again.');

    const { data, error } = await supabase
      .from("lucky_draw_entries")
      .select("*")
      .eq("event_id", eventId)
      .eq("user_id", profile.id)
      .maybeSingle();

    if (error) throw new Error('Your draw entries could not be loaded. Please try again.');
    if (!data) return null;

    return {
      id: data.id,
      eventId: data.event_id,
      entryCount: data.entry_count,
      totalPaid: toFiniteNumber(data.total_paid),
      currency: data.currency,
      createdAt: data.created_at,
    };
  }

  /**
   * Read a privacy-preserving, server-derived top-ten ranking for one live
   * event. The RPC returns only the display fields required by the UI and
   * never exposes wallet, ticket-credit, or transaction data.
   */
  static async getTopEntrants(
    eventId: string,
    limit: number = 10
  ): Promise<LuckyDrawTopEntrant[]> {
    const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 10);
    const { data, error } = await supabase.rpc("get_lucky_draw_top_entrants", {
      p_event_id: eventId,
      p_limit: safeLimit,
    });

    if (error || !Array.isArray(data)) throw new Error('Draw standings could not be loaded. Please try again.');

    return data.map((entry: any) => ({
      rank: toFiniteNumber(entry.rank),
      userName:
        typeof entry.user_name === "string" && entry.user_name.trim()
          ? entry.user_name.trim()
          : "PAXI player",
      entryCount: toFiniteNumber(entry.entry_count),
      isCurrentUser: Boolean(entry.is_current_user),
    }));
  }

  /**
   * Get recent winners for an event
   */
  static async getRecentWinners(
    eventId: string,
    limit: number = 10
  ): Promise<LuckyDrawWinner[]> {
    const { data, error } = await supabase
      .from("lucky_draw_winners")
      .select(
        `
        *,
        users:users(telegram_username, first_name)
      `
      )
      .eq("event_id", eventId)
      .order("drawn_at", { ascending: false })
      .limit(limit);

    if (error || !data) return [];

    return data.map((winner: any) => ({
      id: winner.id,
      eventId: winner.event_id,
      prizeId: winner.prize_id,
      userId: winner.user_id,
      userName:
        winner.users?.telegram_username ||
        winner.users?.first_name ||
        "Anonymous",
      prizeLabel: `Prize #${winner.prize_id?.slice(0, 8) || "?"}`,
      prizeValue: 0,
      drawnAt: winner.drawn_at,
    }));
  }

  /**
   * Enter the lucky draw (buy tickets)
   */
  static async enterDraw(
    eventId: string,
    quantity: number
  ): Promise<{ success: boolean; entry?: UserLuckyDrawEntry; error?: string }> {
    const config = configService.getConfig();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) {
      return { success: false, error: "Not authenticated" };
    }

    try {
      // Call the edge function for server-side entry
      const response = await fetch(
        `${config.supabaseUrl}/functions/v1/lucky-draw-entry`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            eventId,
            quantity,
            idempotencyKey: `ld_${session.user?.id}_${Date.now()}`,
          }),
        }
      );

      if (!response.ok) {
        const errorData = await response
          .json()
          .catch(() => ({ error: "Failed to enter draw" }));
        return {
          success: false,
          error: errorData.error || "Failed to enter draw",
        };
      }

      const result = await response.json().catch(() => null);
      const persistedEntry =
        result && typeof result === "object" && !Array.isArray(result)
          ? (result as Record<string, unknown>)
          : null;
      const entryCount = toFiniteNumber(persistedEntry?.entry_count);
      const totalPaid = toFiniteNumber(persistedEntry?.total_paid);

      if (
        !persistedEntry ||
        typeof persistedEntry.id !== "string" ||
        entryCount < 1 ||
        !Number.isFinite(totalPaid)
      ) {
        return {
          success: false,
          error:
            "Your draw entry could not be confirmed. No successful entry has been shown.",
        };
      }

      return {
        success: true,
        entry: {
          id: persistedEntry.id,
          eventId,
          entryCount,
          totalPaid,
          currency:
            typeof persistedEntry.currency === "string"
              ? persistedEntry.currency
              : "points",
          createdAt:
            typeof persistedEntry.created_at === "string"
              ? persistedEntry.created_at
              : new Date().toISOString(),
        },
      };
    } catch (err) {
      console.warn("Lucky Draw entry request failed:", err);
      return {
        success: false,
        error:
          "We could not confirm your draw entry. Your displayed entry total was not changed.",
      };
    }
  }

  /**
   * Redeem ticket credits previously acquired through the ticket-bundle flow.
   * The server atomically validates the live draw, available credits, entry
   * cap, ledger debit, and canonical entry record before returning success.
   */
  static async enterDrawWithTicketCredits(
    eventId: string,
    quantity: number
  ): Promise<{ success: boolean; entry?: UserLuckyDrawEntry; error?: string }> {
    const config = configService.getConfig();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session) {
      return { success: false, error: "Not authenticated" };
    }

    try {
      const response = await fetch(
        `${config.supabaseUrl}/functions/v1/lucky-draw-ticket-entry`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            eventId,
            quantity,
            idempotencyKey: `ld_credit_${session.user?.id}_${Date.now()}`,
          }),
        }
      );

      if (!response.ok) {
        const errorData = await response
          .json()
          .catch(() => ({ error: "Ticket credits could not be redeemed" }));
        return {
          success: false,
          error: errorData.error || "Ticket credits could not be redeemed",
        };
      }

      const result = await response.json().catch(() => null);
      const persistedEntry =
        result && typeof result === "object" && !Array.isArray(result)
          ? (result as Record<string, unknown>)
          : null;
      const entryCount = toFiniteNumber(persistedEntry?.entry_count);
      const totalPaid = toFiniteNumber(persistedEntry?.total_paid);

      if (
        !persistedEntry ||
        typeof persistedEntry.id !== "string" ||
        entryCount < 1 ||
        !Number.isFinite(totalPaid)
      ) {
        return {
          success: false,
          error:
            "Your credit redemption could not be confirmed. No successful entry has been shown.",
        };
      }

      return {
        success: true,
        entry: {
          id: persistedEntry.id,
          eventId,
          entryCount,
          totalPaid,
          currency:
            typeof persistedEntry.currency === "string"
              ? persistedEntry.currency
              : "points",
          createdAt:
            typeof persistedEntry.created_at === "string"
              ? persistedEntry.created_at
              : new Date().toISOString(),
        },
      };
    } catch (err) {
      console.warn("Lucky Draw ticket-credit entry request failed:", err);
      return {
        success: false,
        error:
          "We could not confirm your ticket-credit entry. Your displayed entry total was not changed.",
      };
    }
  }

  /**
   * Calculate time remaining until draw ends
   */
  static calculateTimeLeft(endsAt: string): {
    formatted: string;
    seconds: number;
  } {
    const now = new Date().getTime();
    const end = new Date(endsAt).getTime();

    if (!Number.isFinite(end)) {
      return { formatted: "Draw time unavailable", seconds: 0 };
    }

    const diff = end - now;

    if (diff <= 0) {
      return { formatted: "Draw Ended", seconds: 0 };
    }

    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((diff % (1000 * 60)) / 1000);

    const formatted = `${hours.toString().padStart(2, "0")}h ${minutes.toString().padStart(2, "0")}m ${seconds.toString().padStart(2, "0")}s`;

    return { formatted, seconds: Math.floor(diff / 1000) };
  }
}
