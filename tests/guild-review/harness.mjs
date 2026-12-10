import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

export const date = '2026-12-03T09:00:00Z';
export const guild = { id: 'guild-a', season_id: 'season-a', name: 'PAXI Team', tag: 'PXT', description: '', leader_user_id: 'leader', member_count: 2, total_contribution: 99, created_at: date };
export const ownGuild = (role = 'leader') => ({ ...guild, member_limit: 50, my_role: role, my_contribution: 20 });
export const member = (role = 'member') => ({ user_id: 'member', display_name: 'Member', username: 'player', photo_url: null, role, contribution_points: 20, joined_at: date, is_active: false, muted_until: null });
export const message = (id = 'message-a', guildId = 'guild-a') => ({ id, guild_id: guildId, user_id: 'member', display_name: 'Member', photo_url: null, role: 'member', body: 'Hello team', created_at: date });
export const war = (id = 'war-a') => ({ id, season_id: 'season-a', week_start: '2026-11-30', week_end: '2026-12-07', status: 'active', prize_pool_tokens: 0, guild_id: 'guild-a', guild_name: 'PAXI Team', guild_tag: 'PXT', score_points: 99, rank: null, prize_tokens: 0 });
export const announcement = { id: 'announcement-a', guild_id: 'guild-a', author_user_id: 'leader', author_name: 'Leader', title: 'Update', body: 'Keep going', created_at: date };
export const deferred = () => { let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const serviceSource = readFile(new URL('../../client/src/features/guilds/services/guildService.ts', import.meta.url), 'utf8').then((source) => stripTypeScriptTypes(source));
const pageSource = readFile(new URL('../../client/src/features/guilds/pages/GuildBoardPage.tsx', import.meta.url), 'utf8').then((source) => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText);

// Real services/component closures, offline RPC/realtime doubles and a minimal
// hook scheduler. Not React DOM, Telegram, RLS, SQL, or real-account acceptance.
export async function loadGuild({ own = ownGuild(), handlers = {} } = {}) {
  const calls = []; const channels = []; const removed = []; const effects = [];
  const hookState = []; let cursor = 0; let walletRefreshes = 0;
  const auth = { bootstrap: { activeSeason: { id: 'season-a', name: 'Season A' }, profile: { id: 'leader' } } };
  const defaults = {
    get_guild_board: () => [guild], get_my_guild: () => own ? [own] : [],
    ensure_current_guild_war: () => war(), get_guild_wars: () => [war()],
    get_guild_chat_messages: () => [message()], list_guild_members: () => [member('leader'), { ...member(), user_id: 'other' }],
    get_guild_announcements: () => [announcement], get_guild_chat_unread_count: () => 3,
    get_my_guild_war_contributors: () => [],
    create_guild: () => guild, join_guild: () => ({ guild_id: guild.id, user_id: 'leader', role: 'member' }),
    leave_guild: () => true, post_guild_chat_message: () => [message('posted')],
    create_guild_announcement: () => announcement,
    set_guild_member_role: (args) => ({ guild_id: args.p_guild_id, user_id: args.p_target_user_id, role: args.p_role }),
    mute_guild_member: () => '2026-12-03T10:00:00Z', unmute_guild_member: () => true,
    delete_guild_message: () => true, kick_guild_member: () => true, mark_guild_chat_read: () => true,
  };
  const supabase = {
    async rpc(name, args) {
      calls.push({ name, args });
      const handler = handlers[name] ?? defaults[name];
      if (!handler) throw new Error(`Unexpected RPC: ${name}`);
      const result = await handler(args);
      return result && typeof result === 'object' && 'error' in result ? result : { data: result, error: null };
    },
    channel(name) {
      const channel = { name, on(event, filter, callback) { this.filter = filter; this.callback = callback; return this; }, subscribe(callback) { this.status = callback; callback?.('SUBSCRIBED'); return this; } };
      channels.push(channel); return channel;
    },
    removeChannel(channel) { removed.push(channel); return Promise.resolve('ok'); },
  };
  const changed = (a, b) => !a || !b || a.length !== b.length || b.some((item, index) => !Object.is(a[index], item));
  const react = {
    Fragment: 'Fragment',
    useState(initial) { const index = cursor++; if (!(index in hookState)) hookState[index] = typeof initial === 'function' ? initial() : initial; return [hookState[index], (next) => { hookState[index] = typeof next === 'function' ? next(hookState[index]) : next; }]; },
    useRef(initial) { const index = cursor++; if (!(index in hookState)) hookState[index] = { current: initial }; return hookState[index]; },
    useMemo(callback, deps) { const index = cursor++; if (changed(hookState[index]?.deps, deps)) hookState[index] = { deps, value: callback() }; return hookState[index].value; },
    useEffect(callback, deps) { const index = cursor++; const prior = hookState[index]; if (changed(prior?.deps, deps)) { hookState[index] = { deps }; effects.push(() => { prior?.cleanup?.(); hookState[index].cleanup = callback(); }); } },
  };
  react.useCallback = (callback, deps) => react.useMemo(() => callback, deps);
  const element = (type, props, key) => ({ type, props: props ?? {}, key });
  const store = () => auth;
  store.getState = () => ({ ...auth, refreshWallet: async () => { walletRefreshes += 1; } });
  const context = vm.createContext({ Date, Error, URL, console: { warn() {}, error() {} },
    document: { title: 'PAXI', visibilityState: 'visible', addEventListener() {}, removeEventListener() {} },
    window: { matchMedia: () => ({ matches: true }) }, requestAnimationFrame: (callback) => callback(),
    fetch() { throw new Error('Network prohibited in Guild regression tests'); },
  });
  const synthetic = (values) => new vm.SyntheticModule(Object.keys(values), function () { for (const [key, value] of Object.entries(values)) this.setExport(key, value); }, { context });
  const service = new vm.SourceTextModule(await serviceSource, { context });
  await service.link((specifier) => { if (specifier !== '@lib/supabase/supabaseClient') throw new Error(`Unexpected import: ${specifier}`); return synthetic({ supabase }); });
  await service.evaluate();
  const page = new vm.SourceTextModule(await pageSource, { context });
  const imports = {
    react, 'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: 'Fragment' },
    'react-router-dom': { useNavigate: () => () => {} },
    'lucide-react': Object.fromEntries(['Activity', 'Crown', 'MessageCircle', 'ShieldCheck', 'Swords', 'Trophy', 'UsersRound', 'VolumeX'].map((name) => [name, name])),
    '@/shared/layouts': { TopHeader: 'TopHeader' },
    '@/shared/components/ui': { Card: 'Card', CardContent: 'CardContent', Button: 'Button', Tabs: 'Tabs' },
    '@/lib/telegram/telegramClient': { haptics: { selection() {}, notification() {} } },
    '@/stores/authStore': { useAuthStore: store },
    '@/shared/components/common/EquippedIdentityAvatar': { EquippedIdentityAvatar: 'EquippedIdentityAvatar' },
    '@/shared/services/equippedCosmeticService': { getEquippedAvatarCosmetics: async () => new Map() },
  };
  await page.link((specifier) => { if (specifier === '../services/guildService') return service; if (!imports[specifier]) throw new Error(`Unexpected import: ${specifier}`); return synthetic(imports[specifier]); });
  await page.evaluate();
  function render() { cursor = 0; return page.namespace.GuildBoardPage(); }
  async function flush() { for (const effect of effects.splice(0)) effect(); await new Promise(setImmediate); }
  function tab(id) { const tree = render(); return find(tree, (node) => node.type === 'Tabs')?.props.tabs.find((item) => item.id === id)?.content; }
  return { service: service.namespace, calls, handlers, channels, removed, auth, render, tab, flush,
    walletRefreshes: () => walletRefreshes,
    async ready() { render(); await flush(); render(); await flush(); return render(); },
    unmount() { for (const hook of hookState) hook?.cleanup?.(); },
  };
}

export function nodes(tree) {
  if (tree === null || tree === undefined || typeof tree === 'boolean') return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (typeof tree !== 'object') return [{ value: tree }];
  return [tree, ...nodes(tree.props.children)];
}
export const text = (tree) => nodes(tree).filter((node) => 'value' in node).map((node) => node.value).join(' ').replace(/\s+/g, ' ');
export const find = (tree, predicate) => nodes(tree).find(predicate);
export const button = (tree, label) => find(tree, (node) => ['Button', 'button'].includes(node.type) && text(node.props.children) === label);
export const submit = (tree) => find(tree, (node) => node.type === 'form').props.onSubmit({ preventDefault() {} });
export const input = (tree, predicate, value) => find(tree, predicate).props.onChange({ target: { value } });
