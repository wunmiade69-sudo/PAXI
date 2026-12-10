import { supabase } from '@lib/supabase/supabaseClient';

export interface GuildSummary {
  id: string;
  season_id: string;
  name: string;
  tag: string;
  description: string;
  leader_user_id: string;
  member_count: number;
  total_contribution: number;
  created_at: string;
}

// get_my_guild does not project the board's aggregate total_contribution.
export interface MyGuild extends Omit<GuildSummary, 'total_contribution'> {
  member_limit: number;
  my_role: 'leader' | 'officer' | 'member';
  my_contribution: number;
}

export interface GuildWarStanding {
  id: string;
  season_id: string;
  week_start: string;
  week_end: string;
  status: 'scheduled' | 'active' | 'settled' | 'cancelled';
  prize_pool_tokens: number;
  guild_id: string | null;
  guild_name: string | null;
  guild_tag: string | null;
  score_points: number;
  rank: number | null;
  prize_tokens: number;
}

export interface GuildWarContributorStanding {
  war_id: string;
  war_status: 'scheduled' | 'active' | 'settled' | 'cancelled';
  week_start: string;
  week_end: string;
  guild_id: string;
  guild_name: string;
  guild_tag: string;
  guild_rank: number | null;
  guild_score_points: number;
  guild_contribution_points: number;
  member_user_id: string;
  display_name: string;
  username: string | null;
  photo_url: string | null;
  role: 'leader' | 'officer' | 'member' | 'former_member';
  contribution_points: number;
  contribution_rank: number;
  contribution_share: number;
  is_current_user: boolean;
}

export interface GuildChatMessage {
  id: string;
  guild_id: string;
  user_id: string;
  display_name: string;
  photo_url: string | null;
  role: 'leader' | 'officer' | 'member';
  body: string;
  created_at: string;
}

export interface GuildMember {
  user_id: string;
  display_name: string;
  username: string | null;
  photo_url: string | null;
  role: 'leader' | 'officer' | 'member';
  contribution_points: number;
  joined_at: string;
  is_active: boolean;
  muted_until: string | null;
}

export interface GuildAnnouncement {
  id: string;
  guild_id: string;
  author_user_id: string;
  author_name: string;
  title: string;
  body: string;
  created_at: string;
}

export type GuildMessage = GuildChatMessage;

function requireSeason(seasonId: string | null | undefined): string {
  if (!seasonId) throw new Error('No active PAXI season is available yet.');
  return seasonId;
}

function throwIfError(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

function requireText(value: string, min: number, max: number, label: string): string {
  const trimmed = value.trim();
  const length = Array.from(trimmed).length;
  if (length < min || length > max) throw new Error(`${label} must be ${min}-${max} characters.`);
  return trimmed;
}

function requireId(value: string): string {
  if (!value.trim()) throw new Error('A Guild record is required. Refresh and try again.');
  return value;
}

function requireRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Guild response was not confirmed. Refresh before trying again.');
  }
  return value as Record<string, unknown>;
}

function requireRows<T>(value: unknown, valid: (row: Record<string, unknown>) => boolean): T[] {
  if (!Array.isArray(value) || value.some((row) => !valid(requireRecord(row)))) {
    throw new Error('Guild data could not be verified. Refresh and try again.');
  }
  return value as T[];
}

const isText = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isRole = (value: unknown): boolean => value === 'leader' || value === 'officer' || value === 'member';
const isDate = (value: unknown): boolean => isText(value) && Number.isFinite(Date.parse(value));
const isGuild = (row: Record<string, unknown>): boolean =>
  isText(row.id) && Boolean(row.id) && isText(row.season_id) && isText(row.name) && isText(row.tag)
  && isText(row.description) && isText(row.leader_user_id) && isDate(row.created_at);
const isMessage = (row: Record<string, unknown>): boolean =>
  isText(row.id) && Boolean(row.id) && isText(row.guild_id) && isText(row.user_id)
  && isText(row.display_name) && isRole(row.role) && isText(row.body) && isDate(row.created_at);

function requireTrue(value: unknown): void {
  if (value !== true) throw new Error('Guild action was not confirmed. Refresh before trying again.');
}

function boundedLimit(value: number, fallback: number, max: number): number {
  return Number.isFinite(value) ? Math.min(Math.max(Math.floor(value), 1), max) : fallback;
}

export async function getGuildBoard(seasonId: string | null | undefined): Promise<GuildSummary[]> {
  const { data, error } = await supabase.rpc('get_guild_board', {
    p_season_id: requireSeason(seasonId),
    p_limit: 20,
  });
  throwIfError(error);
  return requireRows<GuildSummary>(data, (row) => isGuild(row) && row.season_id === seasonId && isNumber(row.member_count) && isNumber(row.total_contribution));
}

export async function getMyGuild(seasonId: string | null | undefined): Promise<MyGuild | null> {
  const { data, error } = await supabase.rpc('get_my_guild', {
    p_season_id: requireSeason(seasonId),
  });
  throwIfError(error);
  const rows = requireRows<MyGuild>(data, (row) => isGuild(row) && row.season_id === seasonId && isRole(row.my_role) && isNumber(row.member_count) && isNumber(row.member_limit) && isNumber(row.my_contribution));
  if (rows.length > 1) throw new Error('Guild membership could not be verified. Refresh and try again.');
  return rows[0] ?? null;
}

export async function createGuild(input: {
  seasonId: string | null | undefined;
  name: string;
  tag: string;
  description: string;
}): Promise<GuildSummary> {
  const { data, error } = await supabase.rpc('create_guild', {
    p_season_id: requireSeason(input.seasonId),
    p_name: requireText(input.name, 3, 32, 'Guild name'),
    p_tag: requireText(input.tag.toUpperCase(), 2, 5, 'Guild tag'),
    p_description: requireText(input.description, 0, 280, 'Description'),
  });
  throwIfError(error);
  if (!data || !isGuild(requireRecord(data)) || data.season_id !== input.seasonId) throw new Error('Guild creation was not confirmed. Refresh before trying again.');
  // create_guild returns the new guilds row; a newly created guild has exactly
  // one member (its leader) and no contributions yet.
  return {
    id: data.id,
    season_id: data.season_id,
    name: data.name,
    tag: data.tag,
    description: data.description,
    leader_user_id: data.leader_user_id,
    member_count: 1,
    total_contribution: 0,
    created_at: data.created_at,
  };
}

export async function joinGuild(guildId: string): Promise<void> {
  const { data, error } = await supabase.rpc('join_guild', { p_guild_id: requireId(guildId) });
  throwIfError(error);
  const row = requireRecord(data);
  if (row.guild_id !== guildId || !isText(row.user_id) || row.role !== 'member') throw new Error('Guild join was not confirmed. Refresh before trying again.');
}

export async function leaveGuild(guildId: string): Promise<void> {
  const { data, error } = await supabase.rpc('leave_guild', { p_guild_id: requireId(guildId) });
  throwIfError(error);
  requireTrue(data);
}

export async function ensureCurrentGuildWar(seasonId: string | null | undefined): Promise<Pick<GuildWarStanding, 'id' | 'season_id' | 'week_start' | 'week_end' | 'status' | 'prize_pool_tokens'>> {
  const { data, error } = await supabase.rpc('ensure_current_guild_war', {
    p_season_id: requireSeason(seasonId),
  });
  throwIfError(error);
  const row = requireRecord(data);
  if (!isText(row.id) || row.season_id !== seasonId || !isDate(row.week_start) || !isDate(row.week_end)
    || !['scheduled', 'active', 'settled', 'cancelled'].includes(String(row.status)) || !isNumber(row.prize_pool_tokens)) throw new Error('Guild War window was not confirmed.');
  return data as Pick<GuildWarStanding, 'id' | 'season_id' | 'week_start' | 'week_end' | 'status' | 'prize_pool_tokens'>;
}

export async function getGuildWars(seasonId: string | null | undefined): Promise<GuildWarStanding[]> {
  const { data, error } = await supabase.rpc('get_guild_wars', {
    p_season_id: requireSeason(seasonId),
    p_limit: 10,
  });
  throwIfError(error);
  return requireRows<GuildWarStanding>(data, (row) => isText(row.id) && row.season_id === seasonId && isDate(row.week_start) && isDate(row.week_end)
    && ['scheduled', 'active', 'settled', 'cancelled'].includes(String(row.status)) && isNumber(row.prize_pool_tokens) && isNumber(row.score_points) && isNumber(row.prize_tokens)
    && (row.rank === null || isNumber(row.rank)));
}

export async function getMyGuildWarContributors(
  seasonId: string | null | undefined,
  limit = 5,
): Promise<GuildWarContributorStanding[]> {
  const { data, error } = await supabase.rpc('get_my_guild_war_contributors', {
    p_season_id: requireSeason(seasonId),
    p_limit: boundedLimit(limit, 5, 10),
  });
  throwIfError(error);
  return requireRows<GuildWarContributorStanding>(data, (row) => isText(row.war_id) && isText(row.member_user_id) && isText(row.display_name) && isNumber(row.contribution_points) && isNumber(row.contribution_rank) && isNumber(row.contribution_share));
}

export async function getGuildMessages(guildId: string, limit = 80): Promise<GuildChatMessage[]> {
  const { data, error } = await supabase.rpc('get_guild_chat_messages', {
    p_guild_id: requireId(guildId),
    p_limit: boundedLimit(limit, 80, 150),
  });
  throwIfError(error);
  return requireRows<GuildChatMessage>(data, (row) => isMessage(row) && row.guild_id === guildId);
}

export async function postGuildMessage(guildId: string, body: string): Promise<GuildChatMessage> {
  const { data, error } = await supabase.rpc('post_guild_chat_message', {
    p_guild_id: requireId(guildId),
    p_body: requireText(body, 1, 500, 'Message'),
  });
  throwIfError(error);
  const rows = requireRows<GuildChatMessage>(data, (row) => isMessage(row) && row.guild_id === guildId);
  const message = rows[0];
  if (rows.length !== 1 || !message) throw new Error('Message was not confirmed. Refresh before retrying.');
  return message;
}

export async function getGuildMembers(guildId: string): Promise<GuildMember[]> {
  const { data, error } = await supabase.rpc('list_guild_members', { p_guild_id: requireId(guildId) });
  throwIfError(error);
  return requireRows<GuildMember>(data, (row) => isText(row.user_id) && isText(row.display_name) && isRole(row.role) && isNumber(row.contribution_points) && isDate(row.joined_at) && typeof row.is_active === 'boolean' && (row.muted_until === null || isDate(row.muted_until)));
}

export async function getGuildAnnouncements(guildId: string): Promise<GuildAnnouncement[]> {
  const { data, error } = await supabase.rpc('get_guild_announcements', { p_guild_id: requireId(guildId), p_limit: 20 });
  throwIfError(error);
  return requireRows<GuildAnnouncement>(data, (row) => isText(row.id) && row.guild_id === guildId && isText(row.author_user_id) && isText(row.author_name) && isText(row.title) && isText(row.body) && isDate(row.created_at));
}

export async function createGuildAnnouncement(guildId: string, title: string, body: string): Promise<void> {
  const { data, error } = await supabase.rpc('create_guild_announcement', {
    p_guild_id: requireId(guildId),
    p_title: requireText(title, 1, 90, 'Announcement title'),
    p_body: requireText(body, 1, 800, 'Announcement body'),
  });
  throwIfError(error);
  const row = requireRecord(data);
  if (!isText(row.id) || row.guild_id !== guildId || !isText(row.author_user_id)) throw new Error('Announcement was not confirmed. Refresh before retrying.');
}

export async function getGuildChatUnreadCount(guildId: string): Promise<number> {
  const { data, error } = await supabase.rpc('get_guild_chat_unread_count', { p_guild_id: requireId(guildId) });
  throwIfError(error);
  if (!isNumber(data) || !Number.isInteger(data)) throw new Error('Unread Guild messages could not be verified.');
  return data;
}

export async function markGuildChatRead(guildId: string): Promise<void> {
  const { data, error } = await supabase.rpc('mark_guild_chat_read', { p_guild_id: requireId(guildId) });
  throwIfError(error);
  requireTrue(data);
}

export async function setGuildMemberRole(guildId: string, targetUserId: string, role: 'officer' | 'member'): Promise<void> {
  if (role !== 'officer' && role !== 'member') throw new Error('Only officer or member roles are supported.');
  const { data, error } = await supabase.rpc('set_guild_member_role', {
    p_guild_id: requireId(guildId),
    p_target_user_id: requireId(targetUserId),
    p_role: role,
  });
  throwIfError(error);
  const row = requireRecord(data);
  if (row.guild_id !== guildId || row.user_id !== targetUserId || row.role !== role) throw new Error('Guild role change was not confirmed.');
}

export async function muteGuildMember(guildId: string, targetUserId: string, minutes: number): Promise<void> {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) throw new Error('Mute duration must be 1-1440 minutes.');
  const { data, error } = await supabase.rpc('mute_guild_member', {
    p_guild_id: requireId(guildId),
    p_target_user_id: requireId(targetUserId),
    p_minutes: minutes,
  });
  throwIfError(error);
  if (!isDate(data)) throw new Error('Guild mute was not confirmed.');
}

export async function unmuteGuildMember(guildId: string, targetUserId: string): Promise<void> {
  const { data, error } = await supabase.rpc('unmute_guild_member', {
    p_guild_id: requireId(guildId),
    p_target_user_id: requireId(targetUserId),
  });
  throwIfError(error);
  requireTrue(data);
}

export async function deleteGuildMessage(guildId: string, messageId: string): Promise<void> {
  const { data, error } = await supabase.rpc('delete_guild_message', {
    p_guild_id: requireId(guildId),
    p_message_id: requireId(messageId),
  });
  throwIfError(error);
  requireTrue(data);
}

export async function kickGuildMember(guildId: string, targetUserId: string): Promise<void> {
  const { data, error } = await supabase.rpc('kick_guild_member', {
    p_guild_id: requireId(guildId),
    p_target_user_id: requireId(targetUserId),
  });
  throwIfError(error);
  requireTrue(data);
}

export function subscribeToGuildMessages(guildId: string, onChanged: () => void, onConnectionChanged?: (connected: boolean) => void): () => void {
  const channel = supabase
    .channel(`guild-chat:${guildId}`)
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'guild_messages',
      filter: `guild_id=eq.${guildId}`,
    }, onChanged)
    .subscribe((status) => onConnectionChanged?.(status === 'SUBSCRIBED'));

  return () => {
    void supabase.removeChannel(channel);
  };
}
