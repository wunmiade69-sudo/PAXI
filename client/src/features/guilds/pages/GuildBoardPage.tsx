/**
 * PAXI Telegram-native dark console: compact operational cards, graphite surfaces,
 * Telegram-blue actions, and restrained PAXI-gold status cues. Keep Guild controls
 * mobile-first, dense, and server-status led rather than creating a separate chat design.
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, Crown, MessageCircle, ShieldCheck, Swords, Trophy, UsersRound, VolumeX } from 'lucide-react';
import { TopHeader } from '@/shared/layouts';
import { Card, CardContent, Button, Tabs, type TabItem } from '@/shared/components/ui';
import { haptics } from '@/lib/telegram/telegramClient';
import { useAuthStore } from '@/stores/authStore';
import { EquippedIdentityAvatar } from '@/shared/components/common/EquippedIdentityAvatar';
import { getEquippedAvatarCosmetics, type EquippedAvatarCosmetic } from '@/shared/services/equippedCosmeticService';
import {
  createGuild,
  createGuildAnnouncement,
  deleteGuildMessage,
  ensureCurrentGuildWar,
  getGuildAnnouncements,
  getGuildBoard,
  getGuildChatUnreadCount,
  getGuildMembers,
  getGuildMessages,
  getGuildWars,
  getMyGuild,
  joinGuild,
  kickGuildMember,
  leaveGuild,
  markGuildChatRead,
  muteGuildMember,
  postGuildMessage,
  setGuildMemberRole,
  subscribeToGuildMessages,
  unmuteGuildMember,
  type GuildAnnouncement,
  type GuildChatMessage,
  type GuildMember,
  type GuildSummary,
  type GuildWarStanding,
  type MyGuild,
} from '../services/guildService';

interface StatusMessage {
  tone: 'success' | 'error';
  text: string;
}

function GuildSkeleton() {
  return (
    <div className="space-y-3" aria-label="Loading Guild Board" role="status">
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className="h-20 animate-pulse rounded-xl border border-slate-700/60 bg-slate-800/60" />
      ))}
    </div>
  );
}

function formatDate(value: string): string {
  // SQL date-only War boundaries must not move back a day in western timezones.
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', ...(/^\d{4}-\d{2}-\d{2}$/.test(value) ? { timeZone: 'UTC' } : {}) }).format(new Date(value));
}

function formatChatTime(value: string): string {
  const date = new Date(value);
  const today = new Date();
  const isToday = date.toDateString() === today.toDateString();
  return new Intl.DateTimeFormat('en', isToday ? { hour: '2-digit', minute: '2-digit' } : { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
}

function formatChatDateLabel(value: string): string {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(date);
}

function GuildChatRoleBadge({ role }: { role: GuildChatMessage['role'] }): React.JSX.Element | null {
  if (role === 'leader') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-gold/45 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-gold" aria-label="Guild leader">
        <Crown aria-hidden="true" className="h-3 w-3" />
        Leader
      </span>
    );
  }

  if (role === 'officer') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-blue-400/35 bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-blue-200" aria-label="Guild officer">
        <ShieldCheck aria-hidden="true" className="h-3 w-3" />
        Officer
      </span>
    );
  }

  return null;
}

function GuildIdentityAvatar({ displayName, photoUrl, cosmetic }: { displayName: string; photoUrl: string | null; cosmetic?: EquippedAvatarCosmetic | null }): React.JSX.Element {
  return <EquippedIdentityAvatar displayName={displayName} photoUrl={photoUrl} cosmetic={cosmetic} className="h-8 w-8" />;
}

function GuildCrest({ className = 'h-12 w-12' }: { className?: string }): React.JSX.Element {
  return (
    <svg viewBox="0 0 72 72" className={className} role="img" aria-label="PAXI Guild crest">
      <defs>
        <linearGradient id="guild-crest-gold" x1="12" y1="8" x2="58" y2="64" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFE7A3" />
          <stop offset="0.46" stopColor="#E7AE31" />
          <stop offset="1" stopColor="#76500C" />
        </linearGradient>
        <linearGradient id="guild-crest-blue" x1="16" y1="16" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop stopColor="#28598D" />
          <stop offset="1" stopColor="#0D2038" />
        </linearGradient>
      </defs>
      <path d="M36 4 63 15v19c0 16-10.8 28.7-27 34C19.8 62.7 9 50 9 34V15L36 4Z" fill="url(#guild-crest-blue)" stroke="url(#guild-crest-gold)" strokeWidth="3" />
      <path d="M20 25h32v7H20zM25 34h22v7H25zM30 43h12v10H30z" fill="url(#guild-crest-gold)" />
      <path d="m22 19 14-7 14 7-14 7-14-7Z" fill="#FFF1C7" opacity=".9" />
    </svg>
  );
}

export const GuildBoardPage = (): React.JSX.Element => {
  const navigate = useNavigate();
  const { bootstrap } = useAuthStore();
  const seasonId = bootstrap?.activeSeason?.id ?? null;
  const seasonName = bootstrap?.activeSeason?.name ?? 'Current season';
  const scopeKey = `${bootstrap?.profile?.id ?? ''}:${seasonId ?? ''}`;
  const [guilds, setGuilds] = useState<GuildSummary[]>([]);
  const [myGuild, setMyGuild] = useState<MyGuild | null>(null);
  const [wars, setWars] = useState<GuildWarStanding[]>([]);
  const [messages, setMessages] = useState<GuildChatMessage[]>([]);
  const [members, setMembers] = useState<GuildMember[]>([]);
  const [announcements, setAnnouncements] = useState<GuildAnnouncement[]>([]);
  const [equippedAvatars, setEquippedAvatars] = useState<Map<string, EquippedAvatarCosmetic>>(new Map());
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warError, setWarError] = useState<string | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [isRoomLoading, setIsRoomLoading] = useState(false);
  const [chatConnected, setChatConnected] = useState(false);
  const [loadedScope, setLoadedScope] = useState<string | null>(null);
  const [status, setStatus] = useState<StatusMessage | null>(null);
  const [guildName, setGuildName] = useState('');
  const [guildTag, setGuildTag] = useState('');
  const [guildDescription, setGuildDescription] = useState('');
  const [messageBody, setMessageBody] = useState('');
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementBody, setAnnouncementBody] = useState('');
  const [guildQuery, setGuildQuery] = useState('');
  const [memberQuery, setMemberQuery] = useState('');
  const [memberRoleFilter, setMemberRoleFilter] = useState<'all' | GuildMember['role']>('all');
  const [selectedMember, setSelectedMember] = useState<GuildMember | null>(null);
  const [failedMessageDraft, setFailedMessageDraft] = useState<string | null>(null);
  const [hasNewChatMessages, setHasNewChatMessages] = useState(false);
  const [scrolledUpUnreadCount, setScrolledUpUnreadCount] = useState(0);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const isChatNearBottomRef = useRef(true);
  const latestChatMessageIdRef = useRef<string | null>(null);
  const previousChatIdsRef = useRef<Set<string>>(new Set());
  const latestChatTimeRef = useRef(0);
  const defaultBrowserTitleRef = useRef<string | null>(null);
  const requestRef = useRef({ scopeKey, active: true, overview: 0, room: 0, guildId: null as string | null, submitting: false });
  if (requestRef.current.scopeKey !== scopeKey) {
    requestRef.current = { scopeKey, active: true, overview: 0, room: 0, guildId: null, submitting: false };
  }
  const isCurrentScope = useCallback((request: typeof requestRef.current) => requestRef.current === request && request.active, []);
  const canAct = loadedScope === scopeKey && !isLoading && !error;
  const canUseRoom = canAct && !isRoomLoading && !roomError;

  useEffect(() => {
    const request = requestRef.current;
    request.active = true;
    return () => {
      request.active = false;
      request.overview += 1;
      request.room += 1;
    };
  }, [scopeKey]);

  const activeMuteByUser = useMemo(() => {
    const now = Date.now();
    return new Map(
      members
        .filter((member) => member.muted_until && new Date(member.muted_until).getTime() > now)
        .map((member) => [member.user_id, member.muted_until!] as const),
    );
  }, [members]);

  const visibleMembers = useMemo(() => {
    const query = memberQuery.trim().toLowerCase();
    return members.filter((member) => {
      const hasRole = memberRoleFilter === 'all' || member.role === memberRoleFilter;
      const haystack = `${member.display_name} ${member.username ?? ''}`.toLowerCase();
      return hasRole && (!query || haystack.includes(query));
    });
  }, [memberQuery, memberRoleFilter, members]);

  const visibleGuilds = useMemo(() => {
    const query = guildQuery.trim().toLowerCase();
    if (!query) return guilds;
    return guilds.filter((guild) => `${guild.name} ${guild.tag} ${guild.description}`.toLowerCase().includes(query));
  }, [guildQuery, guilds]);

  const activeMemberCount = useMemo(() => members.filter((member) => member.is_active).length, [members]);

  const currentWarStandings = useMemo(() => {
    const active = wars.filter((standing) => standing.status === 'active');
    const candidates = active.length > 0 ? active : wars.filter((standing) => standing.status === 'scheduled');
    const current = candidates[0];
    return current ? candidates.filter((standing) => standing.id === current.id) : [];
  }, [wars]);

  const currentWarHeader = currentWarStandings[0] ?? null;
  const myCurrentWarStanding = useMemo(
    () => currentWarStandings.find((standing) => standing.guild_id === myGuild?.id) ?? null,
    [currentWarStandings, myGuild?.id],
  );

  const latestAnnouncement = useMemo(
    () => [...announcements].sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime())[0] ?? null,
    [announcements],
  );

  const chronologicalMessages = useMemo(
    () => [...messages].sort((left, right) => new Date(left.created_at).getTime() - new Date(right.created_at).getTime()),
    [messages],
  );

  const scrollChatToLatest = useCallback((behavior: ScrollBehavior = 'auto') => {
    const chatNode = chatScrollRef.current;
    if (chatNode) {
      chatNode.scrollTo({ top: chatNode.scrollHeight, behavior });
      isChatNearBottomRef.current = true;
      setHasNewChatMessages(false);
      setScrolledUpUnreadCount(0);
    }
  }, []);

  const handleUnreadBadgeJump = useCallback(() => {
    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    scrollChatToLatest(prefersReducedMotion ? 'auto' : 'smooth');
  }, [scrollChatToLatest]);

  const setChatScrollNode = useCallback((node: HTMLDivElement | null) => {
    chatScrollRef.current = node;
    if (node) requestAnimationFrame(() => scrollChatToLatest());
  }, [scrollChatToLatest]);

  const handleChatScroll = useCallback((event: React.UIEvent<HTMLDivElement>) => {
    const { clientHeight, scrollHeight, scrollTop } = event.currentTarget;
    const isNearBottom = scrollHeight - scrollTop - clientHeight < 40;
    isChatNearBottomRef.current = isNearBottom;
    if (isNearBottom) {
      setHasNewChatMessages(false);
      setScrolledUpUnreadCount(0);
    }
  }, []);

  useEffect(() => {
    const newestMessageId = chronologicalMessages.at(-1)?.id ?? null;
    if (!newestMessageId) {
      latestChatMessageIdRef.current = null;
      return;
    }

    const newMessages = latestChatMessageIdRef.current === null ? 0 : chronologicalMessages.filter((message) => !previousChatIdsRef.current.has(message.id) && new Date(message.created_at).getTime() >= latestChatTimeRef.current).length;
    if (isChatNearBottomRef.current) {
      requestAnimationFrame(() => scrollChatToLatest());
    } else if (newMessages > 0) {
      setHasNewChatMessages(true);
      setScrolledUpUnreadCount((count) => count + newMessages);
    }
    previousChatIdsRef.current = new Set(chronologicalMessages.map((message) => message.id));
    latestChatTimeRef.current = Math.max(latestChatTimeRef.current, ...chronologicalMessages.map((message) => new Date(message.created_at).getTime()));
    latestChatMessageIdRef.current = newestMessageId;
  }, [chronologicalMessages, scrollChatToLatest]);

  useEffect(() => {
    if (defaultBrowserTitleRef.current === null) defaultBrowserTitleRef.current = document.title;
    const defaultTitle = defaultBrowserTitleRef.current;
    const updateBrowserTitle = () => {
      document.title = document.visibilityState === 'hidden' && unreadCount > 0
        ? `(${unreadCount}) ${defaultTitle}`
        : defaultTitle;
    };

    document.addEventListener('visibilitychange', updateBrowserTitle);
    updateBrowserTitle();

    return () => {
      document.removeEventListener('visibilitychange', updateBrowserTitle);
      document.title = defaultTitle;
    };
  }, [unreadCount]);

  const clearGuildRoom = useCallback(() => {
    setMessages([]);
    setMembers([]);
    setSelectedMember(null);
    setAnnouncements([]);
    setEquippedAvatars(new Map());
    setUnreadCount(0);
    setMessageBody('');
    setFailedMessageDraft(null);
    setAnnouncementTitle('');
    setAnnouncementBody('');
    setMemberQuery('');
    setMemberRoleFilter('all');
    setHasNewChatMessages(false);
    setScrolledUpUnreadCount(0);
    latestChatMessageIdRef.current = null;
    previousChatIdsRef.current = new Set();
    latestChatTimeRef.current = 0;
    isChatNearBottomRef.current = true;
  }, []);

  const loadGuildRoom = useCallback(async (guildId: string) => {
    const request = requestRef.current;
    if (!isCurrentScope(request) || request.guildId !== guildId) return;
    const overview = request.overview;
    const sequence = ++request.room;
    const isLatest = () => isCurrentScope(request) && request.guildId === guildId && request.room === sequence && request.overview === overview;
    if (!isLatest()) return;
    setIsRoomLoading(true);
    setRoomError(null);
    try {
      const [chatMessages, guildMembers, guildAnnouncements, unread] = await Promise.all([
        getGuildMessages(guildId), getGuildMembers(guildId), getGuildAnnouncements(guildId), getGuildChatUnreadCount(guildId),
      ]);
      if (!isLatest()) return;
      setMessages(chatMessages);
      setMembers(guildMembers);
      setSelectedMember((selected) => guildMembers.find((member) => member.user_id === selected?.user_id) ?? null);
      setAnnouncements(guildAnnouncements);
      setUnreadCount(unread);
      const identityIds = [...chatMessages.map((message) => message.user_id), ...guildMembers.map((member) => member.user_id)];
      const frames = await getEquippedAvatarCosmetics(identityIds).catch(() => new Map<string, EquippedAvatarCosmetic>());
      if (isLatest()) setEquippedAvatars(frames);
    } catch (loadError) {
      if (!isLatest()) return;
      setMessages([]);
      setMembers([]);
      setSelectedMember(null);
      setAnnouncements([]);
      setUnreadCount(0);
      setRoomError(loadError instanceof Error ? loadError.message : 'Guild room is temporarily unavailable.');
    } finally {
      if (isLatest()) setIsRoomLoading(false);
    }
  }, [isCurrentScope]);

  const loadGuildData = useCallback(async (ensureWar = false) => {
    const request = requestRef.current;
    const sequence = ++request.overview;
    request.room += 1;
    const isLatest = () => isCurrentScope(request) && request.overview === sequence;
    if (!seasonId || !isLatest()) return;
    setIsLoading(true);
    setError(null);
    setWarError(null);
    try {
      const [board, own, standings] = await Promise.allSettled([
        getGuildBoard(seasonId),
        getMyGuild(seasonId),
        ensureWar ? ensureCurrentGuildWar(seasonId).then(() => getGuildWars(seasonId)) : getGuildWars(seasonId),
      ]);
      if (!isLatest()) return;
      setGuilds(board.status === 'fulfilled' ? board.value : []);
      setWars(standings.status === 'fulfilled' ? standings.value : []);
      if (standings.status === 'rejected') setWarError(standings.reason instanceof Error ? standings.reason.message : 'Guild Wars are temporarily unavailable.');
      const failed = own.status === 'rejected' ? own.reason : board.status === 'rejected' ? board.reason : null;
      if (failed) setError(failed instanceof Error ? failed.message : 'Guild data is temporarily unavailable.');
      const ownGuild = own.status === 'fulfilled' ? own.value : null;
      setMyGuild(ownGuild);
      if (request.guildId !== (ownGuild?.id ?? null)) {
        request.room += 1;
        clearGuildRoom();
      }
      request.guildId = ownGuild?.id ?? null;
      if (ownGuild) {
        await loadGuildRoom(ownGuild.id);
      } else {
        clearGuildRoom();
        setRoomError(null);
        setIsRoomLoading(false);
      }
    } catch (loadError) {
      if (isLatest()) setError(loadError instanceof Error ? loadError.message : 'Guild data is temporarily unavailable.');
    } finally {
      if (isLatest()) {
        setLoadedScope(scopeKey);
        setIsLoading(false);
      }
    }
  }, [clearGuildRoom, isCurrentScope, loadGuildRoom, scopeKey, seasonId]);

  useEffect(() => {
    clearGuildRoom();
    setGuilds([]);
    setMyGuild(null);
    setWars([]);
    setStatus(null);
    setGuildName('');
    setGuildTag('');
    setGuildDescription('');
    setIsSubmitting(false);
    void loadGuildData(true);
  }, [clearGuildRoom, loadGuildData]);

  useEffect(() => {
    setChatConnected(false);
    if (!myGuild || loadedScope !== scopeKey) return undefined;
    let active = true;
    const request = requestRef.current;
    const unsubscribe = subscribeToGuildMessages(myGuild.id, () => {
      // Membership/role may have changed while this room was open.
      if (active && isCurrentScope(request)) void loadGuildData();
    }, (connected) => { if (active && isCurrentScope(request)) setChatConnected(connected); });
    return () => { active = false; unsubscribe(); };
  }, [isCurrentScope, loadGuildData, loadedScope, myGuild?.id, scopeKey]);

  // A synchronous lock also rejects duplicate clicks before React rerenders.
  // Role/membership snapshots only shape the UI; every RPC still authorizes server-side.
  const runGuildAction = async (action: () => Promise<void>, successText: string | null, refresh: 'overview' | 'room' | 'none', onConfirmed?: () => void, onFailure?: () => void) => {
    const request = requestRef.current;
    const guildId = request.guildId;
    if (!canAct || request.scopeKey !== scopeKey || !isCurrentScope(request) || request.submitting) return;
    request.submitting = true;
    setIsSubmitting(true);
    setStatus(null);
    try {
      await action();
      if (!isCurrentScope(request) || request.guildId !== guildId) return;
      onConfirmed?.();
      if (successText) setStatus({ tone: 'success', text: successText });
      haptics.selection();
      if (refresh === 'overview') await loadGuildData();
      if (refresh === 'room' && guildId) await loadGuildRoom(guildId);
    } catch (actionError) {
      if (!isCurrentScope(request) || request.guildId !== guildId) return;
      onFailure?.();
      setStatus({ tone: 'error', text: actionError instanceof Error ? actionError.message : 'Guild action was not confirmed. Refresh before trying again.' });
    } finally {
      request.submitting = false;
      if (isCurrentScope(request)) setIsSubmitting(false);
    }
  };

  const submitCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!seasonId) {
      setStatus({ tone: 'error', text: 'No active PAXI season is available for Guild creation.' });
      return;
    }
    if (myGuild) return;
    await runGuildAction(async () => {
      await createGuild({ seasonId, name: guildName, tag: guildTag, description: guildDescription });
    }, 'Guild created. The server confirmed the 1,000 PTS creation fee.', 'overview', () => {
      setGuildName('');
      setGuildTag('');
      setGuildDescription('');
      // No local debit: the authoritative wallet is refreshed separately.
      void useAuthStore.getState().refreshWallet();
    });
  };

  const handleJoin = async (guild: GuildSummary) => {
    if (myGuild) return;
    await runGuildAction(() => joinGuild(guild.id), `You joined [${guild.tag}] ${guild.name}.`, 'overview');
  };

  const handleLeave = async () => {
    if (!myGuild || myGuild.my_role === 'leader') {
      setStatus({ tone: 'error', text: 'Guild leaders cannot leave. Leadership transfer is not available in this app.' });
      return;
    }
    if (!canUseRoom) return;
    await runGuildAction(() => leaveGuild(myGuild.id), 'You left the Guild.', 'overview', clearGuildRoom);
  };

  const sendGuildMessage = async (draft: string) => {
    if (!myGuild || !canUseRoom || !draft.trim()) return;
    const request = requestRef.current;
    await runGuildAction(async () => {
      const message = await postGuildMessage(myGuild.id, draft);
      if (!isCurrentScope(request) || request.guildId !== myGuild.id) return;
      setMessages((current) => (current.some((item) => item.id === message.id) ? current : [message, ...current]));
      setMessageBody('');
      setFailedMessageDraft(null);
    }, null, 'none', undefined, () => setFailedMessageDraft(draft));
  };

  const handlePostMessage = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await sendGuildMessage(messageBody.trim());
  };

  const markChatRead = async () => {
    if (!myGuild || !canUseRoom || unreadCount === 0) return;
    await runGuildAction(() => markGuildChatRead(myGuild.id), null, 'room');
  };

  const submitAnnouncement = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!myGuild || !canUseRoom || myGuild.my_role !== 'leader' || !announcementTitle.trim() || !announcementBody.trim()) return;
    await runGuildAction(() => createGuildAnnouncement(myGuild.id, announcementTitle, announcementBody), 'Guild announcement published for current members.', 'room', () => {
      setAnnouncementTitle('');
      setAnnouncementBody('');
    });
  };

  const handleModeration = async (action: 'officer' | 'member' | 'mute' | 'unmute' | 'kick' | 'delete', targetId: string) => {
    if (!myGuild || !canUseRoom) return;
    const target = members.find((member) => member.user_id === targetId);
    if (action === 'delete') {
      if (!['leader', 'officer'].includes(myGuild.my_role) || !messages.some((message) => message.id === targetId)) return;
    } else if (myGuild.my_role !== 'leader' || !target || target.role === 'leader' || target.user_id === bootstrap?.profile?.id) return;
    await runGuildAction(async () => {
      if (action === 'officer' || action === 'member') await setGuildMemberRole(myGuild.id, targetId, action);
      if (action === 'mute') await muteGuildMember(myGuild.id, targetId, 60);
      if (action === 'unmute') await unmuteGuildMember(myGuild.id, targetId);
      if (action === 'kick') await kickGuildMember(myGuild.id, targetId);
      if (action === 'delete') await deleteGuildMessage(myGuild.id, targetId);
    }, action === 'delete' ? 'Message removed from Guild chat.' : 'Guild member settings saved.', 'overview');
  };

  const groupedWars = useMemo(() => {
    const groups = new Map<string, GuildWarStanding[]>();
    wars.forEach((standing) => {
      const existing = groups.get(standing.id) ?? [];
      existing.push(standing);
      groups.set(standing.id, existing);
    });
    return Array.from(groups.values());
  }, [wars]);

  const statusPanel = status ? (
    <div role={status.tone === 'error' ? 'alert' : 'status'} className={`rounded-lg border p-3 text-sm ${status.tone === 'success' ? 'border-emerald-700/60 bg-emerald-950/30 text-emerald-200' : 'border-red-700/60 bg-red-950/30 text-red-200'}`}>
      {status.text}
    </div>
  ) : null;

  const boardContent = (
    <div className="space-y-4">
      <Card variant="gradient" padding="lg">
        <CardContent className="relative overflow-hidden">
          <div className="absolute -right-7 -top-8 h-32 w-32 rounded-full border border-blue-400/10 bg-blue-500/5" aria-hidden="true" />
          <div className="absolute -right-2 top-4 h-20 w-20 rounded-full border border-gold/10" aria-hidden="true" />
          <div className="relative flex items-center gap-3">
            <div className="shrink-0 rounded-2xl border border-gold/35 bg-slate-950/45 p-1.5 shadow-[0_0_28px_rgba(229,174,49,0.12)]"><GuildCrest /></div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">{seasonName}</p>
                <span className="inline-flex items-center gap-1 rounded-full border border-blue-400/30 bg-blue-500/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-blue-100"><Activity className="h-2.5 w-2.5" aria-hidden="true" />{error ? 'Unavailable' : 'Server board'}</span>
              </div>
              <h3 className="mt-1 font-semibold tracking-tight text-white">Guild operations</h3>
              <p className="mt-1 text-xs leading-5 text-slate-300">Build your team score, track the War window, and coordinate every member action from one board.</p>
            </div>
          </div>
          <div className="relative mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-slate-700/60 bg-slate-950/35 px-2.5 py-2"><UsersRound className="h-3.5 w-3.5 text-blue-200" aria-hidden="true" /><p className="mt-1 text-[10px] text-slate-400">Guilds</p><p className="text-sm font-semibold text-white">{guilds.length}</p></div>
            <div className="rounded-xl border border-slate-700/60 bg-slate-950/35 px-2.5 py-2"><Swords className="h-3.5 w-3.5 text-gold" aria-hidden="true" /><p className="mt-1 text-[10px] text-slate-400">War</p><p className="truncate text-sm font-semibold text-white">{currentWarHeader?.status === 'active' ? 'Live' : currentWarHeader?.status === 'scheduled' ? 'Next' : 'Idle'}</p></div>
            <div className="rounded-xl border border-slate-700/60 bg-slate-950/35 px-2.5 py-2"><Trophy className="h-3.5 w-3.5 text-gold" aria-hidden="true" /><p className="mt-1 text-[10px] text-slate-400">Pool</p><p className="truncate text-sm font-semibold text-white">{currentWarHeader ? `${currentWarHeader.prize_pool_tokens.toLocaleString()} PAXI` : '—'}</p></div>
          </div>
        </CardContent>
      </Card>

      {myGuild && (
        <Card variant="default" padding="lg">
          <CardContent>
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="rounded-xl border border-gold/30 bg-gold/5 p-1"><GuildCrest className="h-9 w-9" /></div>
                <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-gold">Your Guild</p><h4 className="mt-1 break-words font-semibold text-white [overflow-wrap:anywhere]">{myGuild.name} <span className="font-mono text-xs text-blue-300">[{myGuild.tag}]</span></h4><p className="mt-1 text-xs capitalize text-slate-400">{myGuild.my_role} access · {activeMemberCount} active now</p></div>
              </div>
              <span className={`shrink-0 rounded-full border px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ${currentWarHeader?.status === 'active' ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200' : 'border-slate-600 bg-slate-800 text-slate-300'}`}>{currentWarHeader?.status ?? 'No war'}</span>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div className="rounded-lg border border-slate-700/70 bg-slate-900/50 p-2"><dt className="text-slate-400">Your score</dt><dd className="mt-1 font-semibold text-gold">{myGuild.my_contribution.toLocaleString()} PTS</dd></div>
              <div className="rounded-lg border border-slate-700/70 bg-slate-900/50 p-2"><dt className="text-slate-400">War rank</dt><dd className="mt-1 font-semibold text-white">#{myCurrentWarStanding?.rank ?? '—'}</dd></div>
              <div className="rounded-lg border border-slate-700/70 bg-slate-900/50 p-2"><dt className="text-slate-400">Roster</dt><dd className="mt-1 font-semibold text-white">{myGuild.member_count}/{myGuild.member_limit}</dd></div>
              <div className="rounded-lg border border-slate-700/70 bg-slate-900/50 p-2"><dt className="text-slate-400">War score</dt><dd className="mt-1 font-semibold text-blue-200">{myCurrentWarStanding?.score_points.toLocaleString() ?? '0'} PTS</dd></div>
            </dl>
            <p className="mt-3 rounded-lg border border-slate-700/55 bg-slate-950/35 px-3 py-2 text-xs text-slate-300">{warError ? 'Guild War data is temporarily unavailable.' : currentWarHeader ? <><span className="font-semibold text-gold">{currentWarHeader.status === 'active' ? 'War live:' : 'War scheduled:'}</span> {currentWarHeader.status === 'active' ? 'window closes' : 'window opens'} {formatDate(currentWarHeader.status === 'active' ? currentWarHeader.week_end : currentWarHeader.week_start)}.</> : 'No War window is configured for this season yet.'}</p>
          </CardContent>
        </Card>
      )}

      {error ? null : isLoading ? <GuildSkeleton /> : guilds.length === 0 ? (
        <div className="rounded-xl border border-slate-700/60 bg-slate-800/40 px-5 py-8 text-center">
          <p className="text-sm text-slate-300">No Guilds have been created for this season.</p>
          <p className="mt-2 text-xs text-slate-400">Open the Create Guild tab to establish the first team.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3"><h4 className="text-sm font-semibold text-slate-300">Top Guilds</h4><span className="text-xs text-slate-500">{visibleGuilds.length}/{guilds.length}</span></div>
          <label className="sr-only" htmlFor="guild-board-search">Search Guilds</label>
          <input id="guild-board-search" type="search" value={guildQuery} onChange={(event) => setGuildQuery(event.target.value)} placeholder="Search Guild name or tag" className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none" />
          {visibleGuilds.length === 0 ? <div className="rounded-xl border border-slate-700/60 bg-slate-800/40 px-5 py-8 text-center text-sm text-slate-400">No Guild matches this search.</div> : visibleGuilds.map((guild) => {
            const boardRank = guilds.findIndex((candidate) => candidate.id === guild.id) + 1;
            const isOwnGuild = guild.id === myGuild?.id;
            return (
            <div key={guild.id} className={`flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${isOwnGuild ? 'border-gold/45 bg-gold/5' : 'border-slate-700 bg-slate-800/80'}`}>
              <div className="flex min-w-0 items-center gap-3">
                <span className="text-lg font-bold text-yellow-400">#{boardRank}</span>
                <div className="min-w-0">
                  <p className="break-words font-bold text-white [overflow-wrap:anywhere]">{guild.name} <span className="font-mono text-xs text-blue-400">[{guild.tag}]</span></p>
                  <p className="break-words text-xs text-slate-400 [overflow-wrap:anywhere]">{guild.member_count} members · {guild.total_contribution.toLocaleString()} PTS contribution{isOwnGuild ? ' · your Guild' : ''}</p>
                </div>
              </div>
               {!myGuild && <Button variant="secondary" size="sm" disabled={isSubmitting || !canAct} onClick={() => void handleJoin(guild)}>Join</Button>}
            </div>
          );})}
        </div>
      )}
    </div>
  );

  const createContent = (
    <div className="space-y-4">
      <Card variant="default" padding="lg">
        <CardContent>
          <form onSubmit={submitCreate} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300" htmlFor="guild-name">Guild name</label>
              <input id="guild-name" type="text" value={guildName} onChange={(event) => setGuildName(event.target.value)} placeholder="e.g. PAXI Titans" required minLength={3} maxLength={32} disabled={isSubmitting || !canAct || Boolean(myGuild)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300" htmlFor="guild-tag">Guild tag (2-5 characters)</label>
              <input id="guild-tag" type="text" value={guildTag} onChange={(event) => setGuildTag(event.target.value.toUpperCase())} placeholder="PTX" required minLength={2} maxLength={5} disabled={isSubmitting || !canAct || Boolean(myGuild)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm uppercase text-white focus:border-blue-500 focus:outline-none" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300" htmlFor="guild-description">Description (optional)</label>
              <textarea id="guild-description" value={guildDescription} onChange={(event) => setGuildDescription(event.target.value)} maxLength={280} rows={3} disabled={isSubmitting || !canAct || Boolean(myGuild)} placeholder="What does your Guild stand for?" className="w-full resize-none rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none" />
            </div>
            <p className="text-xs leading-5 text-slate-400">Founding a Guild requires 1,000 PTS.</p>
            <Button type="submit" variant="primary" size="lg" fullWidth disabled={isSubmitting || !canAct || Boolean(myGuild)}>{myGuild ? 'You already belong to a Guild' : isSubmitting ? 'Creating…' : 'Found Guild · 1,000 PTS'}</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );

  const warsContent = (
    <div className="space-y-4">
      <Card variant="gradient" padding="lg">
        <CardContent className="relative overflow-hidden">
          <div className="absolute -right-6 -top-6 rounded-full border border-gold/15 p-8" aria-hidden="true" /><div className="absolute -right-1 top-1 rounded-full border border-blue-400/15 p-5" aria-hidden="true" />
          <div className="relative flex min-w-0 items-center gap-3"><div className="shrink-0 rounded-xl border border-gold/35 bg-gold/5 p-2"><Swords className="h-6 w-6 text-gold" aria-hidden="true" /></div><div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-gold">Weekly competition</p><h3 className="mt-1 font-semibold text-white">Guild War</h3><p className="mt-1 text-xs leading-5 text-slate-300">Follow standings, the prize pool, and your team’s next objective in one place.</p></div></div>
        </CardContent>
      </Card>
      {currentWarHeader && (
        <Card variant="default" padding="lg">
          <CardContent>
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold">War readiness</p><h4 className="mt-1 font-semibold text-white">{currentWarHeader.status === 'active' ? 'Current War command brief' : 'Scheduled War command brief'}</h4></div><span className="rounded-full border border-blue-400/35 bg-blue-500/10 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-blue-100">{currentWarHeader.status}</span></div>
            <dl className="mt-4 grid grid-cols-1 gap-2 text-xs sm:grid-cols-3"><div className="rounded-lg border border-slate-700/70 bg-slate-900/50 p-2"><dt className="text-slate-400">Window</dt><dd className="mt-1 break-words font-semibold text-white [overflow-wrap:anywhere]">{formatDate(currentWarHeader.week_start)} – {formatDate(currentWarHeader.week_end)}</dd></div><div className="rounded-lg border border-slate-700/70 bg-slate-900/50 p-2"><dt className="text-slate-400">Prize pool</dt><dd className="mt-1 font-semibold text-gold">{currentWarHeader.prize_pool_tokens.toLocaleString()} PAXI</dd></div><div className="rounded-lg border border-slate-700/70 bg-slate-900/50 p-2"><dt className="text-slate-400">Your team</dt><dd className="mt-1 font-semibold text-blue-100">{myCurrentWarStanding ? `#${myCurrentWarStanding.rank ?? '—'} · ${myCurrentWarStanding.score_points.toLocaleString()} PTS` : myGuild ? 'Not ranked yet' : 'Join a Guild'}</dd></div></dl>
          </CardContent>
        </Card>
      )}
      {warError ? null : isLoading ? <GuildSkeleton /> : groupedWars.length === 0 ? (
        <div className="rounded-xl border border-slate-700/60 bg-slate-800/40 px-5 py-8 text-center text-sm text-slate-400">No Guild Wars have been scheduled for this season yet.</div>
      ) : groupedWars.map((war) => {
        const header = war[0];
        if (!header) return null;
        return (
          <div key={header.id} className="space-y-3 rounded-xl border border-slate-700 bg-slate-800/80 p-4">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="break-words font-semibold text-white [overflow-wrap:anywhere]">{formatDate(header.week_start)} – {formatDate(header.week_end)}</p>
                <p className="text-xs text-slate-400">{header.status} · {header.prize_pool_tokens} PAXI prize pool</p>
              </div>
              <span className="text-xs uppercase tracking-wider text-gold">Weekly</span>
            </div>
            {war.filter((standing) => standing.guild_id).map((standing) => (
              <div key={`${standing.id}-${standing.guild_id}`} className={`flex min-w-0 flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm ${standing.guild_id === myGuild?.id ? 'border-gold/35 bg-gold/5 px-2 text-gold' : 'border-slate-700/70'}`}>
                <span className="min-w-0 break-words text-slate-200 [overflow-wrap:anywhere]">#{standing.rank ?? '—'} {standing.guild_name} <span className="font-mono text-xs text-blue-400">[{standing.guild_tag}]</span></span>
                <span className="shrink-0 text-slate-400">{standing.score_points.toLocaleString()} PTS</span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );

  const chatContent = (
    <div className="space-y-4">
      {!myGuild ? (
        <div className="rounded-xl border border-slate-700/60 bg-slate-800/40 px-5 py-8 text-center text-sm text-slate-400">Join or create a Guild to access syndicate chat.</div>
      ) : (
        <Card variant="default" padding="lg">
          <CardContent>
            <div className="mb-4 flex min-w-0 flex-col gap-3 rounded-xl border border-slate-700/70 bg-slate-950/35 p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="rounded-lg border border-blue-400/30 bg-blue-500/10 p-1.5"><MessageCircle className="h-4 w-4 text-blue-100" aria-hidden="true" /></div>
                <div className="min-w-0"><p className="break-words font-semibold text-white [overflow-wrap:anywhere]">{myGuild.name} <span className="font-mono text-xs text-blue-400">[{myGuild.tag}]</span></p><p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-400">Member channel · {myGuild.my_role} access</p></div>
              </div>
              <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:flex sm:shrink-0">
                <Button variant="secondary" size="sm" fullWidth disabled={isSubmitting || !canUseRoom || myGuild.my_role === 'leader'} onClick={() => void handleLeave()}>Leave</Button>
                <Button variant="secondary" size="sm" fullWidth disabled={isSubmitting || !canUseRoom || unreadCount === 0} onClick={() => void markChatRead()}>Read</Button>
              </div>
            </div>
            {myGuild.my_role === 'leader' && <p className="mb-3 text-xs text-slate-400">Leaders cannot leave. Leadership transfer is not available in this app.</p>}
            {latestAnnouncement && <div className="mt-3 rounded-lg border border-gold/30 bg-gold/5 px-3 py-2"><p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gold">Latest Guild update</p><p className="mt-1 truncate text-xs font-semibold text-slate-100">{latestAnnouncement.title}</p><p className="mt-1 line-clamp-2 text-xs text-slate-300">{latestAnnouncement.body}</p><p className="mt-1 text-[10px] text-slate-500">{latestAnnouncement.author_name} · {formatChatTime(latestAnnouncement.created_at)}</p></div>}
            <div ref={setChatScrollNode} onScroll={handleChatScroll} className="mt-3 max-h-72 space-y-2 overflow-y-auto rounded-xl border border-slate-700/70 bg-slate-950/55 p-3 shadow-inner shadow-black/20" aria-live="polite">
              <div className="sticky top-0 z-10 -mt-1 mb-2 flex items-center justify-between rounded-lg border border-slate-700/65 bg-slate-900/90 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400 backdrop-blur"><span>Guild channel</span><span className="text-blue-200">{chatConnected ? 'Realtime connected' : 'Refresh for updates'}</span></div>
              {chronologicalMessages.length === 0 ? <p className="py-6 text-center text-xs text-slate-500">No messages yet. Start the conversation.</p> : chronologicalMessages.map((message, index) => {
                const mutedUntil = activeMuteByUser.get(message.user_id);
                const isMuted = Boolean(mutedUntil);
                const previousMessage = chronologicalMessages[index - 1];
                const showDateSeparator = !previousMessage || new Date(previousMessage.created_at).toDateString() !== new Date(message.created_at).toDateString();
                return (
                  <Fragment key={message.id}>
                    {showDateSeparator && <div className="py-1 text-center text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">{formatChatDateLabel(message.created_at)}</div>}
                    <div className={`rounded-lg border px-3 py-2 ${isMuted ? 'border-amber-500/40 bg-amber-950/20' : 'border-slate-700/70 bg-slate-800'}`}>
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2"><GuildIdentityAvatar displayName={message.display_name} photoUrl={message.photo_url} cosmetic={equippedAvatars.get(message.user_id)} /><div className="min-w-0"><p className="truncate text-xs font-semibold text-slate-200">{message.display_name}</p>{isMuted && <span className="mt-1 inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-500/50 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-200" title={`Muted until ${new Date(mutedUntil!).toLocaleString()}`} aria-label={`Muted until ${new Date(mutedUntil!).toLocaleString()}`}><VolumeX aria-hidden="true" className="h-2.5 w-2.5" />Muted</span>}</div></div>
                        <GuildChatRoleBadge role={message.role} />
                      </div>
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-100">{message.body}</p>
                      <div className="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-2">
                        <p className="text-[10px] text-slate-500" title={new Date(message.created_at).toLocaleString()}>{formatChatTime(message.created_at)}</p>
                         {['leader', 'officer'].includes(myGuild.my_role) && <button type="button" className="text-[10px] text-slate-400 underline hover:text-red-200" disabled={isSubmitting || !canUseRoom} onClick={() => void handleModeration('delete', message.id)}>Remove</button>}
                      </div>
                    </div>
                  </Fragment>
                );})}
            </div>
            {hasNewChatMessages && (
              <button
                type="button"
                className="mt-2 flex w-full items-center justify-between gap-3 rounded-lg border border-blue-300/60 bg-blue-500/15 px-3 py-2 text-left text-xs font-semibold text-blue-50 shadow-[0_0_18px_rgba(59,130,246,0.12)] transition-colors hover:bg-blue-500/25 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-2 focus:ring-offset-slate-950 motion-safe:animate-[pulse_2.6s_ease-in-out_infinite]"
                onClick={handleUnreadBadgeJump}
                aria-label={`${scrolledUpUnreadCount || 1} new Guild Chat ${scrolledUpUnreadCount === 1 ? 'message' : 'messages'}; jump to latest`}
              >
                <span className="flex min-w-0 items-center gap-2" aria-live="polite" aria-atomic="true">
                  <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                    <span className="absolute inline-flex h-full w-full rounded-full bg-blue-300 opacity-75 motion-safe:animate-ping" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-blue-300" />
                  </span>
                  <span className="truncate">{scrolledUpUnreadCount || 1} new {scrolledUpUnreadCount === 1 ? 'message' : 'messages'}</span>
                </span>
                <span className="shrink-0 text-[11px] text-blue-200">Jump to latest</span>
              </button>
            )}
            <form className="mt-3 rounded-xl border border-slate-700/70 bg-slate-950/35 p-2.5" onSubmit={handlePostMessage}>
              <div className="flex gap-2">
                <input type="text" value={messageBody} onChange={(event) => setMessageBody(event.target.value)} maxLength={500} placeholder="Write to your Guild…" aria-label="Guild message" aria-describedby="guild-message-limit" disabled={isSubmitting || !canUseRoom} className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60" />
                <Button type="submit" variant="primary" size="sm" disabled={isSubmitting || !canUseRoom || !messageBody.trim()}>{isSubmitting ? 'Sending…' : 'Send'}</Button>
              </div>
              <div id="guild-message-limit" className="mt-2 flex items-center justify-between text-[10px] text-slate-500"><span>Member-only channel · stay focused and respectful.</span><span>{messageBody.length}/500</span></div>
            </form>
            {failedMessageDraft && <div className="mt-3 flex items-center justify-between gap-3 rounded-lg border border-red-700/60 bg-red-950/30 p-3 text-xs text-red-100" role="alert"><span className="min-w-0">Delivery is not confirmed. Your draft is kept. Refresh chat before retrying to avoid a duplicate.</span><button type="button" className="shrink-0 font-semibold text-gold underline disabled:text-slate-500" disabled={isSubmitting || !canUseRoom} onClick={() => void loadGuildRoom(myGuild.id)}>Refresh chat</button></div>}
          </CardContent>
        </Card>
      )}
    </div>
  );

  const membersContent = (
    <div className="space-y-4">
      {!myGuild ? <div className="rounded-xl border border-slate-700/60 bg-slate-800/40 px-5 py-8 text-center text-sm text-slate-400">Join a Guild to view its member roster.</div> : (
        <>
          <Card variant="gradient" padding="lg"><CardContent><p className="text-xs uppercase tracking-[0.18em] text-gold">Guild roster</p><h3 className="mt-1 font-semibold text-white">{members.length} members</h3><p className="mt-2 text-sm text-slate-300">Leaders manage roles and moderation from this roster.</p><div className="mt-4 space-y-3"><label className="sr-only" htmlFor="guild-member-search">Search Guild members</label><input id="guild-member-search" type="search" value={memberQuery} onChange={(event) => setMemberQuery(event.target.value)} placeholder="Search name or @username" className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none" /><div className="flex flex-wrap gap-2" aria-label="Filter Guild members by role">{(['all', 'leader', 'officer', 'member'] as const).map((role) => <button key={role} type="button" onClick={() => setMemberRoleFilter(role)} aria-pressed={memberRoleFilter === role} className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide transition-colors ${memberRoleFilter === role ? 'border-blue-400/60 bg-blue-500/15 text-blue-100' : 'border-slate-600 bg-slate-800/70 text-slate-300 hover:border-slate-500'}`}>{role === 'all' ? 'All' : role}</button>)}</div></div></CardContent></Card>
          {selectedMember && <Card variant="default" padding="md"><CardContent><div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><GuildIdentityAvatar displayName={selectedMember.display_name} photoUrl={selectedMember.photo_url} cosmetic={equippedAvatars.get(selectedMember.user_id)} /><div className="min-w-0"><p className="truncate font-semibold text-white">{selectedMember.display_name}</p>{selectedMember.username && <p className="mt-0.5 truncate text-xs text-blue-200">@{selectedMember.username}</p>}<div className="mt-2 flex flex-wrap items-center gap-1"><GuildChatRoleBadge role={selectedMember.role} />{activeMuteByUser.has(selectedMember.user_id) && <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/50 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-200"><VolumeX aria-hidden="true" className="h-2.5 w-2.5" />Muted</span>}</div></div></div><Button variant="secondary" size="sm" onClick={() => setSelectedMember(null)}>Close</Button></div><dl className="mt-4 grid grid-cols-2 gap-2 text-xs"><div className="rounded-lg border border-slate-700/70 bg-slate-900/50 p-2"><dt className="text-slate-400">Contribution</dt><dd className="mt-1 font-semibold text-gold">{selectedMember.contribution_points.toLocaleString()} PTS</dd></div><div className="rounded-lg border border-slate-700/70 bg-slate-900/50 p-2"><dt className="text-slate-400">Member since</dt><dd className="mt-1 font-semibold text-white">{formatDate(selectedMember.joined_at)}</dd></div></dl>{selectedMember.muted_until && <p className="mt-3 text-xs text-amber-200">Muted until {formatChatTime(selectedMember.muted_until)}</p>}</CardContent></Card>}
          <div className="space-y-2">
            {visibleMembers.length === 0 ? <div className="rounded-xl border border-slate-700/60 bg-slate-800/40 px-5 py-8 text-center text-sm text-slate-400">No members match this search or role filter.</div> : visibleMembers.map((member) => (
              <div key={member.user_id} className="rounded-xl border border-slate-700 bg-slate-800/80 p-3">
                <div className="flex items-start justify-between gap-3">
                  <button type="button" onClick={() => setSelectedMember(member)} className="flex min-w-0 items-start gap-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"><GuildIdentityAvatar displayName={member.display_name} photoUrl={member.photo_url} cosmetic={equippedAvatars.get(member.user_id)} /><div className="min-w-0"><p className="truncate text-sm font-semibold text-white">{member.display_name}</p>{member.username && <p className="mt-0.5 truncate text-xs text-blue-200">@{member.username}</p>}<p className="mt-1 text-xs text-slate-400">{member.contribution_points.toLocaleString()} PTS · joined {formatDate(member.joined_at)}{member.is_active ? ' · active now' : ''}</p><span className="mt-1 inline-block text-[10px] font-semibold uppercase tracking-wide text-blue-200">View profile</span></div></button>
                  <div className="flex shrink-0 items-center gap-1"><GuildChatRoleBadge role={member.role} />{activeMuteByUser.has(member.user_id) && <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/50 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-200"><VolumeX aria-hidden="true" className="h-2.5 w-2.5" />Muted</span>}</div>
                </div>
                {member.muted_until && <p className="mt-2 text-xs text-amber-200">Muted until {formatChatTime(member.muted_until)}</p>}
                {myGuild.my_role === 'leader' && member.role !== 'leader' && member.user_id !== bootstrap?.profile?.id && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" disabled={isSubmitting || !canUseRoom} onClick={() => void handleModeration(member.role === 'officer' ? 'member' : 'officer', member.user_id)}>{member.role === 'officer' ? 'Set member' : 'Set officer'}</Button>
                    <Button variant="secondary" size="sm" disabled={isSubmitting || !canUseRoom} onClick={() => void handleModeration(activeMuteByUser.has(member.user_id) ? 'unmute' : 'mute', member.user_id)}>{activeMuteByUser.has(member.user_id) ? 'Unmute' : 'Mute 60m'}</Button>
                    <button type="button" className="px-2 text-xs text-red-300 underline disabled:text-slate-600" disabled={isSubmitting || !canUseRoom} onClick={() => void handleModeration('kick', member.user_id)}>Remove</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );

  const updatesContent = (
    <div className="space-y-4">
      {!myGuild ? <div className="rounded-xl border border-slate-700/60 bg-slate-800/40 px-5 py-8 text-center text-sm text-slate-400">Join a Guild to see its member-only announcements.</div> : (
        <>
          {myGuild.my_role === 'leader' && (
            <Card variant="default" padding="lg"><CardContent><p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-gold">Leader announcement</p><form className="space-y-3" onSubmit={submitAnnouncement}><input value={announcementTitle} onChange={(event) => setAnnouncementTitle(event.target.value)} maxLength={90} placeholder="Announcement title" aria-label="Announcement title" disabled={isSubmitting || !canUseRoom} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none" /><textarea value={announcementBody} onChange={(event) => setAnnouncementBody(event.target.value)} maxLength={800} rows={3} placeholder="Share the next Guild objective…" aria-label="Announcement body" disabled={isSubmitting || !canUseRoom} className="w-full resize-none rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none" /><Button type="submit" variant="primary" size="sm" disabled={isSubmitting || !canUseRoom || !announcementTitle.trim() || !announcementBody.trim()}>Publish update</Button></form></CardContent></Card>
          )}
          {announcements.length === 0 ? <div className="rounded-xl border border-slate-700/60 bg-slate-800/40 px-5 py-8 text-center text-sm text-slate-400">No Guild announcements have been published.</div> : announcements.map((announcement) => (
            <Card key={announcement.id} variant="default" padding="lg"><CardContent><p className="text-xs uppercase tracking-[0.14em] text-gold">{announcement.author_name} · {formatChatTime(announcement.created_at)}</p><h3 className="mt-2 font-semibold text-white">{announcement.title}</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-300">{announcement.body}</p></CardContent></Card>
          ))}
        </>
      )}
    </div>
  );

  if (!seasonId) {
    return <div className="min-h-screen bg-slate-950"><TopHeader title="Guild Board" showBack onBack={() => navigate('/')} /><main className="mx-auto max-w-2xl px-4 py-6"><div className="rounded-xl border border-slate-700 bg-slate-800/60 p-5 text-sm text-slate-300">No active season is available. Guild data will appear when the next season is configured.</div></main></div>;
  }

  const tabs: TabItem[] = [
    { id: 'board', label: 'Board', content: boardContent },
    { id: 'create', label: 'Create', content: createContent },
    { id: 'wars', label: 'Wars', content: warsContent },
    { id: 'chat', label: 'Chat', badge: unreadCount > 0 ? unreadCount : undefined, content: chatContent },
    { id: 'members', label: 'Members', content: membersContent },
    { id: 'updates', label: 'Updates', content: updatesContent },
  ];
  const scopedTabs = tabs.map((tab) => {
    const isRoomTab = ['chat', 'members', 'updates'].includes(tab.id);
    return {
      ...tab,
      badge: loadedScope === scopeKey ? tab.badge : undefined,
      content: loadedScope !== scopeKey || (isRoomTab && isRoomLoading && messages.length === 0 && members.length === 0) ? <GuildSkeleton />
        : isRoomTab && (error || roomError) ? <p className="text-sm text-slate-400">Guild room data is unavailable. Refresh before taking an action.</p>
        : tab.content,
    };
  });

  return (
    <div className="min-h-screen bg-slate-950 pb-[calc(6rem+env(safe-area-inset-bottom))]">
      <TopHeader title="Guild Board" showBack onBack={() => navigate('/')} />
      <main className="mx-auto max-w-2xl px-4 py-5">
        {loadedScope === scopeKey && <div className="mb-4 space-y-3">
          {statusPanel}
          {(error || roomError || warError) && <div role="alert" className="rounded-lg border border-red-700/60 bg-red-950/30 p-3 text-sm text-red-200">
            {error && <p>Guild data: {error}</p>}
            {roomError && <p>Guild room: {roomError}</p>}
            {warError && <p>Guild Wars: {warError}</p>}
          </div>}
        </div>}
        <div className="mb-3 flex justify-end"><button type="button" className="text-xs text-gold underline disabled:text-slate-500" disabled={isLoading || isSubmitting || isRoomLoading} onClick={() => void loadGuildData()}>Refresh Guild data</button></div>
        <Tabs tabs={scopedTabs} defaultTab="board" onChange={(tabId) => { if (tabId === 'chat') void markChatRead(); }} variant="pills" />
      </main>
    </div>
  );
};

export default GuildBoardPage;
