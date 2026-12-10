/**
 * PAXI - Lucky Draw Types
 */

export type DrawEventStatus = 'upcoming' | 'active' | 'completed';

export interface LuckyDrawEvent {
  id: string;
  name: string;
  entryCostAmount: number;
  entryCurrency: string;
  maxEntriesPerUser: number | null;
  startsAt: string;
  endsAt: string;
  status: DrawEventStatus;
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
