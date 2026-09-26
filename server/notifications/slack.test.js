import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWebhookUrl, webhookHint, postToWebhook, buildAlertMessage, escapeMrkdwn, notifyNewAlerts } from './slack.js';
import { decryptCredentials } from '../integrations/service.js';
import { encryptSecret } from '../integrations/crypto.js';

const HOOK = 'https://hooks.slack.com/services/T0123ABC/B0456DEF/abcdefghijklmnop1234';

test('only Slack webhook URLs are accepted (no arbitrary hosts)', () => {
  assert.equal(validateWebhookUrl(`  ${HOOK}  `), HOOK);
  for (const bad of [
    'not a url',
    'http://hooks.slack.com/services/T/B/x', // not https
    'https://hooks.slack.com/api/chat.postMessage', // not a webhook path
    'https://evil.example.com/services/T/B/x',
    'https://hooks.slack.com.evil.com/services/T/B/x',
    'http://localhost:9999/hook', // not in the allow-list by default
    'https://user:pw@hooks.slack.com/services/T/B/x',
  ]) {
    assert.throws(() => validateWebhookUrl(bad), (e) => e.code === 'INVALID_INPUT', bad);
  }
});

test('the hint shows only the last 4 characters of the secret', () => {
  assert.equal(webhookHint(HOOK), 'hooks.slack.com/services/T0123ABC/B0456DEF/…1234');
  assert.ok(!webhookHint(HOOK).includes('abcdefghijklmnop'));
});

test('Slack error bodies map to readable messages', async () => {
  const reply = (status, body) => ({ fetch: async () => new Response(body, { status }) });
  await postToWebhook(HOOK, { text: 'hi' }, reply(200, 'ok'));
  await assert.rejects(postToWebhook(HOOK, {}, reply(403, 'invalid_token')), /invalid token/);
  await assert.rejects(postToWebhook(HOOK, {}, reply(404, 'no_service')), /no longer exists/);
  await assert.rejects(postToWebhook(HOOK, {}, reply(410, 'channel_is_archived')), /archived/);
  await assert.rejects(postToWebhook(HOOK, {}, reply(500, 'oops')), (e) => e.code === 'PROVIDER_UNREACHABLE');
  await assert.rejects(postToWebhook(HOOK, {}, { fetch: async () => { throw new TypeError('fetch failed'); } }), /Couldn't reach Slack/);
});

const alert = (team, severity, label, extra = {}) => ({
  teamId: `id-${team}`,
  team,
  severity,
  label,
  details: { detail: `${label} detail` },
  ...extra,
});

test('alert message: severity framing, team links, escaping, fallback text', () => {
  const msg = buildAlertMessage(
    [alert('R&D <core>', 'critical', 'Carryover rising for 5 sprints'), alert('Atlas', 'warning', 'Velocity down 20%+')],
    'https://dash.example.com'
  );
  assert.equal(msg.blocks[0].type, 'header');
  assert.match(msg.blocks[0].text.text, /🚨 2 new Sprint Health alerts/);
  const [critical, , warning] = msg.blocks.slice(1);
  assert.match(critical.text.text, /^🔴 \*Critical risk\* · \*<https:\/\/dash\.example\.com\/team\/id-R%26D%20%3Ccore%3E\|R&amp;D &lt;core&gt;>\*/);
  assert.equal(critical.accessory.url, 'https://dash.example.com/team/id-R%26D%20%3Ccore%3E');
  assert.match(warning.text.text, /^🟠 \*Warning\*/);
  assert.match(msg.text, /🔴 Critical risk · R&D <core>: Carryover rising for 5 sprints/);
  assert.equal(escapeMrkdwn('a<b>&c'), 'a&lt;b&gt;&amp;c');
});

test('warnings-only message uses the milder heading; long lists are capped', () => {
  const many = Array.from({ length: 13 }, (_, i) => alert(`T${i}`, 'warning', `L${i}`));
  const msg = buildAlertMessage(many, 'http://x');
  assert.match(msg.blocks[0].text.text, /^⚠️ 13 new/);
  assert.equal(msg.blocks.filter((b) => b.type === 'section').length, 10);
  assert.match(msg.blocks.at(-1).elements[0].text, /…and 3 more/);
  assert.ok(msg.blocks.length <= 50);
});

test('no new alerts means no message', async () => {
  assert.deepEqual(await notifyNewAlerts([]), { sent: false, skipped: 'no_new_alerts' });
});

test('stored credentials: JSON and legacy bare Linear keys both decrypt', () => {
  process.env.INTEGRATION_ENCRYPTION_KEY ||= 'unit-test-secret-0123456789abcdef0123456789';
  assert.deepEqual(decryptCredentials(encryptSecret('lin_api_legacy')), { apiKey: 'lin_api_legacy' });
  assert.deepEqual(
    decryptCredentials(encryptSecret(JSON.stringify({ organization: 'fabrikam', pat: 'p' }))),
    { organization: 'fabrikam', pat: 'p' }
  );
});
