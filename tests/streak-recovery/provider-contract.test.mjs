import test from 'node:test';
import assert from 'node:assert/strict';
import { readMonetagCallback, sanitizedMonetagEvent } from '../../supabase/functions/_shared/monetagPostback.ts';
import { streakRecoveryAvailable } from '../../supabase/functions/_shared/streakRecoveryGate.ts';

test('provider event allowlist drops token, unknown fields and secrets smuggled into allowed metadata', () => {
  const token = 'synthetic-long-postback-token-32-characters';
  const url = new URL(`https://synthetic.invalid/?token=${token}&ymid=00000000-0000-4000-8000-000000000001&zone_id=11102556&sub_zone_id=11102556&request_var=paxi_streak_recovery&event_type=impression&reward_event_type=valued&unknown=secret&telegram_id=&estimated_price=0.0001000`);
  assert.deepEqual(sanitizedMonetagEvent(url, token), {
    ymid: '00000000-0000-4000-8000-000000000001', zone_id: '11102556', sub_zone_id: '11102556', request_var: 'paxi_streak_recovery', event_type: 'impression', reward_event_type: 'valued', estimated_price: '0.0001000',
  });
  for (const value of [token, `prefix-${token}`, 'placement:unsafe', 'x'.repeat(201)]) {
    url.searchParams.set('request_var', value);
    assert.equal(sanitizedMonetagEvent(url, token).request_var, undefined);
  }
});

test('canonical and compact alias fields preserve existing normal-ad parser contract', () => {
  const url = new URL('https://synthetic.invalid/?ymid=abc&zone=11102556&event=impression&value=valued');
  assert.deepEqual(readMonetagCallback(url), { trackingId: 'abc', zoneId: '11102556', eventType: 'impression', rewardEventType: 'valued' });
  url.searchParams.set('zone_id', '222');
  assert.equal(readMonetagCallback(url).zoneId, '222');
});

test('release gate is default-off and cannot be enabled with the retired HMAC secret', () => {
  for (const env of [{}, { STREAK_RECOVERY_VERIFICATION_ENABLED: 'true' }, { STREAK_RECOVERY_VERIFICATION_ENABLED: 'true', STREAK_RECOVERY_COMPLETION_SECRET: 'x'.repeat(64) }, { STREAK_RECOVERY_VERIFICATION_ENABLED: 'true', MONETAG_POSTBACK_TOKEN: 'short' }]) {
    assert.equal(streakRecoveryAvailable(name => env[name]), false);
  }
  assert.equal(streakRecoveryAvailable(name => ({ STREAK_RECOVERY_VERIFICATION_ENABLED: 'true', MONETAG_POSTBACK_TOKEN: 'x'.repeat(32) })[name]), true);
});
