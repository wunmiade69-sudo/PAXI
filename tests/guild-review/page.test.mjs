import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadGuild, guild, ownGuild, message, war, deferred, text, find, button, input, submit } from './harness.mjs';

const byId = (id) => (node) => node.props?.id === id;
const messageInput = (node) => node.type === 'input' && node.props['aria-label'] === 'Guild message';
const tick = () => new Promise(setImmediate);
function fillCreate(app) {
  input(app.tab('create'), byId('guild-name'), 'New team');
  input(app.tab('create'), byId('guild-tag'), 'new');
}

test('initial loading never exposes create/join/member actions or a fake empty board', async () => {
  const pending = deferred(); const app = await loadGuild({ own: null, handlers: { get_guild_board: () => pending.promise } });
  app.render(); await app.flush();
  assert.equal(app.tab('create').type.name, 'GuildSkeleton');
  assert.equal(app.tab('chat').type.name, 'GuildSkeleton');
  assert.equal(text(app.tab('board')).includes('No Guilds'), false);
  pending.resolve([guild]); await tick();
  assert.equal(button(app.tab('create'), 'Found Guild · 1,000 PTS').props.disabled, false);
});

test('war setup failure does not block the existing board or membership, and is visible on every tab', async () => {
  const app = await loadGuild({ own: null, handlers: { ensure_current_guild_war: () => { throw new Error('war unavailable'); } } });
  await app.ready();
  assert.ok(text(app.tab('board')).includes('PAXI Team'));
  assert.equal(button(app.tab('board'), 'Join').props.disabled, false);
  assert.match(text(app.render()), /Guild Wars: war unavailable/);
  assert.equal(text(app.tab('wars')).includes('No Guild Wars'), false);
});

test('unverified membership fails closed for founding and does not masquerade as a new player', async () => {
  const app = await loadGuild({ handlers: { get_my_guild: () => ({ data: null, error: { message: 'membership offline' } }) } });
  await app.ready();
  assert.equal(button(app.tab('create'), 'Found Guild · 1,000 PTS').props.disabled, true);
  assert.match(text(app.render()), /membership offline/);
  assert.match(text(app.tab('chat')), /unavailable/);
  fillCreate(app); await submit(app.tab('create'));
  assert.equal(app.calls.filter((call) => call.name === 'create_guild').length, 0);
});

test('founding validates with the actual service, preserves invalid fields, and never debits locally', async () => {
  const app = await loadGuild({ own: null }); await app.ready();
  input(app.tab('create'), byId('guild-name'), ' a ');
  input(app.tab('create'), byId('guild-tag'), 'OK');
  await submit(app.tab('create'));
  assert.match(text(app.render()), /Guild name must be 3-32/);
  assert.equal(find(app.tab('create'), byId('guild-name')).props.value, ' a ');
  assert.equal(app.walletRefreshes(), 0);
  assert.equal(app.calls.some((call) => call.name === 'create_guild'), false);
});

test('founding cannot double-submit before a rerender and refreshes only the server wallet', async () => {
  const pending = deferred(); const app = await loadGuild({ own: null, handlers: { create_guild: () => pending.promise } });
  await app.ready(); fillCreate(app);
  const form = app.tab('create'); const first = submit(form); const second = submit(form);
  assert.equal(app.calls.filter((call) => call.name === 'create_guild').length, 1);
  pending.resolve(guild); await Promise.all([first, second]);
  assert.equal(app.walletRefreshes(), 1);
  assert.match(text(app.render()), /Guild created/);
  assert.equal(find(app.tab('create'), byId('guild-name')).props.value, '');
});

test('null create acknowledgement never displays success or refreshes the wallet', async () => {
  const app = await loadGuild({ own: null, handlers: { create_guild: () => null } });
  await app.ready(); fillCreate(app); await submit(app.tab('create'));
  assert.match(text(app.render()), /not confirmed/);
  assert.equal(text(app.render()).includes('Guild created'), false);
  assert.equal(app.walletRefreshes(), 0);
  assert.equal(find(app.tab('create'), byId('guild-name')).props.value, 'New team');
});

test('confirmed create plus failed follow-up membership read shows both outcomes without another charge', async () => {
  const app = await loadGuild({ own: null }); await app.ready(); fillCreate(app);
  app.handlers.get_my_guild = () => { throw new Error('refresh failed'); };
  await submit(app.tab('create'));
  assert.match(text(app.render()), /Guild created/);
  assert.match(text(app.render()), /refresh failed/);
  assert.equal(app.calls.filter((call) => call.name === 'create_guild').length, 1);
  assert.equal(button(app.tab('create'), 'Found Guild · 1,000 PTS').props.disabled, true);
});

test('join rejects double clicks, refreshes membership, and reports denial without a fake Guild', async () => {
  const pending = deferred(); const app = await loadGuild({ own: null, handlers: { join_guild: () => pending.promise } });
  await app.ready(); const join = button(app.tab('board'), 'Join');
  const first = join.props.onClick(); join.props.onClick();
  assert.equal(app.calls.filter((call) => call.name === 'join_guild').length, 1);
  pending.resolve({ data: null, error: { message: 'guild is full' } }); await first; await tick();
  assert.match(text(app.render()), /guild is full/);
  assert.equal(text(app.tab('board')).includes('Your Guild'), false);
});

test('leaving is blocked for leaders with honest transfer-unavailable guidance', async () => {
  const app = await loadGuild(); await app.ready();
  assert.equal(button(app.tab('chat'), 'Leave').props.disabled, true);
  assert.match(text(app.tab('chat')), /Leadership transfer is not available/);
  assert.equal(app.calls.some((call) => call.name === 'leave_guild'), false);
});

test('member leave clears room, drafts and selected member only after confirmation', async () => {
  const app = await loadGuild({ own: ownGuild('member') }); await app.ready();
  input(app.tab('chat'), messageInput, 'private draft');
  app.handlers.get_my_guild = () => [];
  button(app.tab('chat'), 'Leave').props.onClick(); await tick();
  assert.match(text(app.render()), /You left the Guild/);
  assert.match(text(app.tab('chat')), /Join or create/);
  assert.match(text(app.tab('members')), /Join a Guild/);
  assert.equal(app.calls.filter((call) => call.name === 'leave_guild').length, 1);
});

test('a delayed old-account overview cannot overwrite the new account or expose its old room', async () => {
  const pending = deferred(); let reads = 0;
  const app = await loadGuild({ handlers: { get_guild_board: () => ++reads === 1 ? pending.promise : [{ ...guild, name: 'New account board' }] } });
  app.render(); await app.flush();
  app.auth.bootstrap.profile.id = 'new-account';
  app.handlers.get_my_guild = () => [];
  app.render(); assert.equal(app.tab('chat').type.name, 'GuildSkeleton');
  await app.flush(); app.render(); await app.flush();
  pending.resolve([{ ...guild, name: 'Old account board' }]); await tick();
  assert.match(text(app.tab('board')), /New account board/);
  assert.equal(text(app.tab('board')).includes('Old account board'), false);
  assert.match(text(app.tab('chat')), /Join or create/);
  assert.equal(app.calls.some((call) => call.name === 'get_guild_chat_messages'), false);
});

test('a delayed old room response cannot repopulate chat after an account change', async () => {
  const pending = deferred(); const app = await loadGuild({ handlers: { get_guild_chat_messages: () => pending.promise } });
  app.render(); await app.flush();
  app.auth.bootstrap.profile.id = 'new-account'; app.handlers.get_my_guild = () => [];
  app.render(); await app.flush(); app.render(); await app.flush();
  pending.resolve([message()]); await tick();
  assert.match(text(app.tab('chat')), /Join or create/);
  assert.equal(text(app.tab('chat')).includes('Hello team'), false);
});

test('out-of-order refreshes keep the newest overview and room', async () => {
  const app = await loadGuild(); await app.ready();
  const first = deferred(); const second = deferred(); let calls = 0;
  app.handlers.get_guild_board = () => ++calls === 1 ? first.promise : second.promise;
  app.channels[0].callback(); app.channels[0].callback();
  second.resolve([{ ...guild, name: 'Latest result' }]); await tick();
  first.resolve([{ ...guild, name: 'Stale result' }]); await tick();
  assert.match(text(app.tab('board')), /Latest result/);
  assert.equal(text(app.tab('board')).includes('Stale result'), false);
});

test('realtime refresh rechecks role before rendering moderation controls', async () => {
  const app = await loadGuild(); await app.ready();
  assert.ok(button(app.tab('members'), 'Set officer'));
  app.handlers.get_my_guild = () => [ownGuild('member')];
  app.channels[0].callback(); await tick();
  assert.equal(button(app.tab('members'), 'Set officer'), undefined);
  assert.equal(button(app.tab('chat'), 'Remove'), undefined);
});

for (const role of ['member', 'officer', 'leader']) {
  test(`${role} controls mirror existing server permissions without changing authority locally`, async () => {
    const app = await loadGuild({ own: ownGuild(role) }); await app.ready();
    assert.equal(Boolean(button(app.tab('members'), 'Set officer')), role === 'leader');
    assert.equal(Boolean(button(app.tab('chat'), 'Remove')), role !== 'member');
    assert.equal(Boolean(button(app.tab('updates'), 'Publish update')), role === 'leader');
  });
}

test('a denied moderation request leaves role display unchanged and shows the error globally', async () => {
  const app = await loadGuild({ handlers: { set_guild_member_role: () => ({ data: null, error: { message: 'leader permission required' } }) } });
  await app.ready(); button(app.tab('members'), 'Set officer').props.onClick(); await tick();
  assert.match(text(app.render()), /leader permission required/);
  assert.ok(button(app.tab('members'), 'Set officer'));
  assert.equal(button(app.tab('members'), 'Set member'), undefined);
});

test('failed send retains the typed draft and exposes refresh rather than an automatic resend', async () => {
  const app = await loadGuild({ handlers: { post_guild_chat_message: () => { throw new Error('delivery interrupted'); } } });
  await app.ready(); input(app.tab('chat'), messageInput, 'saved draft'); await submit(app.tab('chat'));
  assert.match(text(app.render()), /delivery interrupted/);
  assert.equal(find(app.tab('chat'), messageInput).props.value, 'saved draft');
  assert.ok(button(app.tab('chat'), 'Refresh chat'));
  assert.equal(button(app.tab('chat'), 'Retry'), undefined);
  assert.equal(app.calls.filter((call) => call.name === 'post_guild_chat_message').length, 1);
});

test('confirmed chat post is deduplicated against an existing message id', async () => {
  const app = await loadGuild({ handlers: { post_guild_chat_message: () => [message()] } });
  await app.ready(); input(app.tab('chat'), messageInput, 'Hello team'); await submit(app.tab('chat'));
  assert.equal((text(app.tab('chat')).match(/Hello team/g) ?? []).length, 1);
  assert.equal(find(app.tab('chat'), messageInput).props.value, '');
});

test('mark-read waits for confirmation then fetches current unread count instead of forcing zero', async () => {
  const app = await loadGuild(); await app.ready();
  app.handlers.get_guild_chat_unread_count = () => 1;
  button(app.tab('chat'), 'Read').props.onClick(); await tick();
  const tabs = find(app.render(), (node) => node.type === 'Tabs').props.tabs;
  assert.equal(tabs.find((tab) => tab.id === 'chat').badge, 1);
});

test('room read errors are visible across tabs and never appear as an empty message list', async () => {
  const app = await loadGuild({ handlers: { list_guild_members: () => { throw new Error('roster offline'); } } });
  await app.ready();
  assert.match(text(app.render()), /Guild room: roster offline/);
  assert.match(text(app.tab('chat')), /unavailable/);
  assert.equal(text(app.tab('chat')).includes('No messages yet'), false);
  assert.equal(button(app.tab('updates'), 'Publish update'), undefined);
});

test('confirmed announcement and failed refresh remain distinct; no repeated publish', async () => {
  const app = await loadGuild(); await app.ready();
  input(app.tab('updates'), (node) => node.type === 'input' && node.props.placeholder === 'Announcement title', 'New announcement');
  input(app.tab('updates'), (node) => node.type === 'textarea', 'A real update');
  app.handlers.get_guild_announcements = () => { throw new Error('announcement refresh failed'); };
  await submit(app.tab('updates'));
  assert.match(text(app.render()), /announcement published/);
  assert.match(text(app.render()), /announcement refresh failed/);
  assert.equal(app.calls.filter((call) => call.name === 'create_guild_announcement').length, 1);
});

test('realtime connection failure is not labelled live and exposes manual refresh', async () => {
  const app = await loadGuild(); await app.ready();
  assert.match(text(app.tab('chat')), /Realtime connected/);
  app.channels[0].status('CHANNEL_ERROR');
  assert.match(text(app.tab('chat')), /Refresh for updates/);
  assert.ok(button(app.render(), 'Refresh Guild data'));
  app.unmount(); assert.equal(app.removed.length, 1);
});

test('selected roster profile follows refreshed role data instead of a stale copied member', async () => {
  const app = await loadGuild(); await app.ready();
  const profile = find(app.tab('members'), (node) => node.type === 'button' && text(node.props.children).includes('View profile') && text(node.props.children).includes('PTS'));
  profile.props.onClick(); assert.ok(button(app.tab('members'), 'Close'));
  app.handlers.list_guild_members = () => [];
  app.channels[0].callback(); await tick();
  assert.equal(button(app.tab('members'), 'Close'), undefined);
});

test('scheduled war opens on its start date, and current team score never leaks from an older active war', async () => {
  const app = await loadGuild({ handlers: { get_guild_wars: () => [{ ...war(), status: 'scheduled' }] } });
  await app.ready(); assert.match(text(app.tab('board')), /window opens Nov 30/);
  app.handlers.get_guild_wars = () => [{ ...war('newest'), guild_id: null, score_points: 0 }, { ...war('older'), score_points: 987654 }];
  button(app.render(), 'Refresh Guild data').props.onClick(); await tick();
  assert.equal(text(app.tab('board')).includes('987,654'), false);
});

test('unmount invalidates a pending create without wallet refresh or late UI success', async () => {
  const pending = deferred(); const app = await loadGuild({ own: null, handlers: { create_guild: () => pending.promise } });
  await app.ready(); fillCreate(app); const action = submit(app.tab('create'));
  app.unmount(); pending.resolve(guild); await action;
  assert.equal(app.walletRefreshes(), 0);
  assert.equal(text(app.render()).includes('Guild created'), false);
});

test('no active season makes no Guild RPC or financial request', async () => {
  const app = await loadGuild(); app.auth.bootstrap.activeSeason = null;
  await app.ready(); assert.match(text(app.render()), /No active season/);
  assert.equal(app.calls.length, 0);
});

test('refresh keeps an existing chat mounted while disabling stale mutation controls', async () => {
  const pending = deferred(); const app = await loadGuild(); await app.ready();
  app.handlers.get_guild_board = () => pending.promise;
  app.channels[0].callback();
  assert.ok(find(app.tab('chat'), messageInput), 'a background refresh must not reset the scroll container');
  assert.equal(button(app.tab('chat'), 'Read').props.disabled, true);
  assert.equal(button(app.tab('members'), 'Set officer').props.disabled, true);
  pending.resolve([guild]); await tick();
  assert.equal(button(app.tab('chat'), 'Read').props.disabled, false);
});

test('deleting the newest message is not counted as a new unread arrival', async () => {
  const latest = { ...message('newer'), created_at: '2026-12-03T09:02:00Z' };
  const app = await loadGuild({ handlers: { get_guild_chat_messages: () => [latest, message()] } });
  await app.ready();
  find(app.tab('chat'), (node) => Boolean(node.props?.onScroll)).props.onScroll({ currentTarget: { clientHeight: 100, scrollHeight: 1000, scrollTop: 0 } });
  app.handlers.get_guild_chat_messages = () => [message()];
  app.channels[0].callback(); await tick(); app.render(); await app.flush();
  assert.equal(Boolean(find(app.tab('chat'), (node) => String(node.props?.['aria-label']).includes('jump to latest'))), false);
});

test('a multi-message refresh counts actual new ids instead of counting one refresh event', async () => {
  const app = await loadGuild(); await app.ready();
  find(app.tab('chat'), (node) => Boolean(node.props?.onScroll)).props.onScroll({ currentTarget: { clientHeight: 100, scrollHeight: 1000, scrollTop: 0 } });
  app.handlers.get_guild_chat_messages = () => [{ ...message('newer-2'), created_at: '2026-12-03T09:02:00Z' }, { ...message('newer-1'), created_at: '2026-12-03T09:01:00Z' }, message()];
  app.channels[0].callback(); await tick(); app.render(); await app.flush();
  assert.match(text(app.tab('chat')), /2 new messages/);
});
