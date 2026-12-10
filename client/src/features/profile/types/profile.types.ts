/** PAXI application profile row (public.users), as loaded by the client. */
export interface UserProfile {
  id: string;
  telegramId: number;
  telegramUsername: string | null;
  firstName: string | null;
  lastName: string | null;
  photoUrl: string | null;
  languageCode: string | null;
  isBanned: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  referralCode?: string;
}
