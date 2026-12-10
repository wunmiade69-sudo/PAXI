import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadGuild, guild, message, war } from './harness.mjs';

const writes = [
  ['create_guild', (s) => s.createGuild({ seasonId: 'season-a', name: ' PAXI Team ', tag: ' pxt ', description: ' Team ' })],
  ['join_guild', (s) => s.joinGuild('guild-a')], ['leave_guild', (s) => s.leaveGuild('guild-a')],
  ['post_guild_chat_message', (s) => s.postGuildMessage('guild-a', ' Hello ')],
  ['create_guild_announcement', (s) => s.createGuildAnnouncement('guild-a', ' News ', ' Body ')],
  ['set_guild_member_role', (s) => s.setGuildMemberRole('guild-a', 'other', 'officer')],
  ['mute_guild_member', (s) => s.muteGuildMember('guild-a', 'other', 60)],
  ['unmute_guild_member', (s) => s.unmuteGuildMember('guild-a', 'other')],
  ['delete_guild_message', (s) => s.deleteGuildMessage('guild-a', 'message-a')],
  ['kick_guild_member', (s) => s.kickGuildMember('guild-a', 'other')],
  ['mark_guild_chat_read', (s) => s.markGuildChatRead('guild-a')],
];

for (const [rpc, call] of writes) {
  test(`${rpc}: actual service sends existing RPC and accepts its confirmed contract`, async () => {
    const app = await loadGuild();
    await call(app.service);
    assert.equal(app.calls.length, 1);
    assert.equal(app.calls[0].name, rpc);
    assert.equal('user_id' in app.calls[0].args, false, 'identity must not become browser-selected');
    assert.equal('amount' in app.calls[0].args, false, 'economics must not become browser-selected');
    if (rpc === 'create_guild') assert.deepEqual(JSON.parse(JSON.stringify(app.calls[0].args)), { p_season_id: 'season-a', p_name: 'PAXI Team', p_tag: 'PXT', p_description: 'Team' });
    if (rpc === 'post_guild_chat_message') assert.equal(app.calls[0].args.p_body, 'Hello');
  });
  test(`${rpc}: missing/false/malformed acknowledgement never counts as success`, async () => {
    for (const response of [null, false, {}, []]) {
      const app = await loadGuild({ handlers: { [rpc]: () => response } });
      await assert.rejects(() => call(app.service), /confirm|verif/i);
      assert.equal(app.calls.length, 1, 'no automatic mutation retry');
    }
  });
}

test('local validation stops invalid payloads without invoking any RPC', async () => {
  const app = await loadGuild(); const s = app.service;
  const invalid = [
    () => s.createGuild({ seasonId: null, name: 'Valid', tag: 'OK', description: '' }),
    ...['', '  a ', 'x'.repeat(33)].map((name) => () => s.createGuild({ seasonId: 'season-a', name, tag: 'OK', description: '' })),
    ...[' ', 'x', 'abcdef'].map((tag) => () => s.createGuild({ seasonId: 'season-a', name: 'Valid', tag, description: '' })),
    () => s.createGuild({ seasonId: 'season-a', name: 'Valid', tag: 'OK', description: 'x'.repeat(281) }),
    () => s.postGuildMessage('guild-a', ' '), () => s.postGuildMessage('guild-a', 'x'.repeat(501)),
    () => s.createGuildAnnouncement('guild-a', ' ', 'Body'), () => s.createGuildAnnouncement('guild-a', 'x'.repeat(91), 'Body'),
    () => s.createGuildAnnouncement('guild-a', 'Title', 'x'.repeat(801)),
    () => s.setGuildMemberRole('guild-a', 'other', 'leader'),
    ...[NaN, Infinity, 0, 1441, 1.2].map((minutes) => () => s.muteGuildMember('guild-a', 'other', minutes)),
    () => s.joinGuild(''), () => s.kickGuildMember('guild-a', ''),
  ];
  for (const call of invalid) await assert.rejects(call);
  assert.equal(app.calls.length, 0);
});

test('codepoint validation accepts server-valid multibyte text without UTF-16 overcounting', async () => {
  const app = await loadGuild();
  await app.service.postGuildMessage('guild-a', '🟡'.repeat(500));
  assert.equal(app.calls[0].args.p_body, '🟡'.repeat(500));
});

test('reads use correct RPC projections and finite bounded limits', async () => {
  const app = await loadGuild(); const s = app.service;
  const own = await s.getMyGuild('season-a');
  assert.equal(own.my_role, 'leader');
  await s.getGuildBoard('season-a'); await s.getGuildWars('season-a');
  await s.getGuildMessages('guild-a', Infinity);
  await s.getGuildMessages('guild-a', 500);
  await s.getMyGuildWarContributors('season-a', NaN);
  await s.getMyGuildWarContributors('season-a', -20);
  assert.deepEqual(app.calls.slice(3).map((call) => call.args.p_limit), [80, 150, 5, 1]);
});

test('missing season blocks reads and war creation before transport', async () => {
  const app = await loadGuild();
  for (const name of ['getGuildBoard', 'getMyGuild', 'getGuildWars', 'ensureCurrentGuildWar', 'getMyGuildWarContributors']) await assert.rejects(() => app.service[name](null), /season/i);
  assert.equal(app.calls.length, 0);
});

test('null/non-array reads fail rather than manufacturing empty Guilds or membership', async () => {
  const names = { get_guild_board: 'getGuildBoard', get_my_guild: 'getMyGuild', get_guild_wars: 'getGuildWars', get_guild_chat_messages: 'getGuildMessages', list_guild_members: 'getGuildMembers', get_guild_announcements: 'getGuildAnnouncements' };
  for (const [rpc, name] of Object.entries(names)) {
    const app = await loadGuild({ handlers: { [rpc]: () => null } });
    await assert.rejects(() => app.service[name](rpc.includes('guild_wars') || ['get_my_guild', 'get_guild_board'].includes(rpc) ? 'season-a' : 'guild-a'), /verif/i);
  }
});

test('wrong Guild/season, duplicate membership and invalid role/number/date reads are rejected', async () => {
  const cases = [
    ['get_guild_board', 'getGuildBoard', [{ ...guild, season_id: 'other' }], 'season-a'],
    ['get_my_guild', 'getMyGuild', [{ ...guild, my_role: 'admin', my_contribution: 0, member_limit: 50 }], 'season-a'],
    ['get_guild_board', 'getGuildBoard', [{ ...guild, total_contribution: NaN }], 'season-a'],
    ['get_guild_wars', 'getGuildWars', [{ ...war(), week_end: 'invalid' }], 'season-a'],
    ['get_guild_chat_messages', 'getGuildMessages', [message('id', 'other-guild')], 'guild-a'],
    ['post_guild_chat_message', 'postGuildMessage', [message('id', 'other-guild')], 'guild-a'],
  ];
  for (const [rpc, name, result, id] of cases) {
    const app = await loadGuild({ handlers: { [rpc]: () => result } });
    await assert.rejects(() => app.service[name](id, 'Hello'), /verif/i);
  }
  const app = await loadGuild({ handlers: { get_my_guild: () => [{ ...guild, my_role: 'leader', my_contribution: 0, member_limit: 50 }, { ...guild, my_role: 'member', my_contribution: 0, member_limit: 50 }] } });
  await assert.rejects(() => app.service.getMyGuild('season-a'), /membership/i);
});

test('unread counts require a nonnegative integer, including explicit zero', async () => {
  for (const value of [null, false, -1, 1.1, '2', NaN]) {
    const app = await loadGuild({ handlers: { get_guild_chat_unread_count: () => value } });
    await assert.rejects(() => app.service.getGuildChatUnreadCount('guild-a'), /verif/i);
  }
  const app = await loadGuild({ handlers: { get_guild_chat_unread_count: () => 0 } });
  assert.equal(await app.service.getGuildChatUnreadCount('guild-a'), 0);
});

test('backend denial is propagated without optimistic success or mutation retries', async () => {
  for (const [rpc, call] of writes) {
    const app = await loadGuild({ handlers: { [rpc]: () => ({ data: null, error: { message: 'permission denied' } }) } });
    await assert.rejects(() => call(app.service), /permission denied/);
    assert.equal(app.calls.length, 1);
  }
});

test('realtime is filtered to the Guild, reports connection state, and removes its channel', async () => {
  const app = await loadGuild(); const changes = []; const statuses = [];
  const stop = app.service.subscribeToGuildMessages('guild-a', () => changes.push('changed'), (connected) => statuses.push(connected));
  assert.equal(app.channels[0].filter.filter, 'guild_id=eq.guild-a');
  assert.equal(app.channels[0].filter.table, 'guild_messages');
  app.channels[0].callback(); app.channels[0].status('CHANNEL_ERROR');
  assert.deepEqual(changes, ['changed']); assert.deepEqual(statuses, [true, false]);
  stop(); assert.equal(app.removed.length, 1);
});
