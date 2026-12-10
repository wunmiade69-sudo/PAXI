export interface Season {
  id: string;
  seasonNumber: number;
  name: string;
  startsAt: string;
  endsAt: string | null;
  status: 'upcoming' | 'active' | 'completed';
}
