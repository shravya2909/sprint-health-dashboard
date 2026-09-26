// Slack alert notifications via an Incoming Webhook (no OAuth app). One
// org-wide destination for v1, stored in slack_integrations.
//
// When alert evaluation creates genuinely NEW alerts (never on re-checks of
// alerts that are already open), one message listing them is posted. Delivery
// failures are recorded on the integration and never break the import/sync
// that triggered the evaluation.

import { prisma } from '../db.js';
import { encryptSecret, decryptSecret, assertEncryptionConfigured } from '../integrations/crypto.js';
import { IntegrationError, ERROR_CODES } from '../integrations/errors.js';

const REQUEST_TIMEOUT_MS = 10_000;
const MAX_ALERTS_PER_MESSAGE = 10;
export const TEST_MESSAGE = 'Sprint Health Dashboard connected ✅';

// Links in messages point here (e.g. https://sprint-health.example.com).
export const dashboardBaseUrl = () => (process.env.DASHBOARD_BASE_URL || 'http://localhost:5173').replace(/\/$/, '');

// Only real Slack webhook hosts are accepted, so the server can't be pointed
// at arbitrary internal URLs. SLACK_WEBHOOK_HOSTS overrides this for tests.
const allowedHosts = () =>
  (process.env.SLACK_WEBHOOK_HOSTS || 'hooks.slack.com')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

const isLocal = (hostname) => hostname === 'localhost' || hostname === '127.0.0.1';

// Returns the normalized URL string, or throws a 400.
export function validateWebhookUrl(raw) {
  const invalid = () =>
    new IntegrationError(
      'INVALID_INPUT',
      'That isn\'t a Slack Incoming Webhook URL. It should look like https://hooks.slack.com/services/T000/B000/XXXX.',
      400
    );
  let url;
  try {
    url = new URL(String(raw ?? '').trim());
  } catch {
    throw invalid();
  }
  const host = url.host.toLowerCase();
  const httpsOk = url.protocol === 'https:' || (url.protocol === 'http:' && isLocal(url.hostname));
  if (!httpsOk || !allowedHosts().includes(host) || url.username || url.password) throw invalid();
  if (host === 'hooks.slack.com' && !/^\/services\/[^/]+\/[^/]+\/[^/]+\/?$/.test(url.pathname)) throw invalid();
  return url.toString();
}

// "hooks.slack.com/services/T0123/B0456/…abcd": enough to recognize, not to use.
export function webhookHint(urlString) {
  const url = new URL(urlString);
  const parts = url.pathname.split('/').filter(Boolean);
  const secret = parts.pop() || '';
  return `${url.host}/${parts.join('/')}/…${secret.slice(-4)}`;
}

const SLACK_ERRORS = {
  invalid_token: 'Slack rejected this webhook (invalid token). Create a new webhook URL and paste it again.',
  no_service: 'Slack says this webhook no longer exists. It may have been deleted; create a new one.',
  no_team: 'Slack says this webhook no longer exists. It may have been deleted; create a new one.',
  channel_not_found: "Slack couldn't find the webhook's channel. Create a new webhook for an existing channel.",
  channel_is_archived: "The webhook's channel is archived. Create a webhook for an active channel.",
  action_prohibited: 'A Slack admin has blocked posts from this webhook.',
  posting_to_general_channel_denied: "This webhook can't post to #general. Pick another channel.",
  invalid_payload: 'Slack rejected the message format (invalid_payload).',
};

// POSTs a payload to the webhook. Throws an IntegrationError with a readable message.
export async function postToWebhook(url, payload, deps = {}) {
  const fetchImpl = deps.fetch || globalThis.fetch;
  let res;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    throw new IntegrationError(
      ERROR_CODES.PROVIDER_UNREACHABLE,
      `Couldn't reach Slack (${err.name === 'TimeoutError' ? 'timed out' : err.message}).`,
      502
    );
  }
  if (res.ok) return;
  const body = (await res.text().catch(() => '')).trim();
  const message =
    SLACK_ERRORS[body] ||
    (res.status >= 500
      ? `Slack is having problems right now (HTTP ${res.status}). Try again in a few minutes.`
      : `Slack rejected the message: ${body || `HTTP ${res.status}`}`);
  throw new IntegrationError(res.status >= 500 ? ERROR_CODES.PROVIDER_UNREACHABLE : 'SLACK_REJECTED', message, res.status >= 500 ? 502 : 400);
}

// ---------------------------------------------------------------------------
// Message formatting (pure; see slack.test.js)
// ---------------------------------------------------------------------------

// Slack mrkdwn needs &, < and > escaped in user-provided text.
export const escapeMrkdwn = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Severity framing: critical reads as a risk, warning as a heads-up, anything
// else as information.
export const SEVERITY_FRAMES = {
  critical: { emoji: '🔴', label: 'Critical risk' },
  warning: { emoji: '🟠', label: 'Warning' },
  info: { emoji: '🔵', label: 'Info' },
};

const frameFor = (severity) => SEVERITY_FRAMES[severity] || SEVERITY_FRAMES.info;

// alerts: [{ teamId, team, severity, label, details }]
// Returns a Block Kit payload with a plain-text fallback.
export function buildAlertMessage(alerts, baseUrl = dashboardBaseUrl()) {
  const shown = alerts.slice(0, MAX_ALERTS_PER_MESSAGE);
  const hasCritical = alerts.some((a) => a.severity === 'critical');
  const heading = `${hasCritical ? '🚨' : '⚠️'} ${alerts.length} new Sprint Health ${alerts.length === 1 ? 'alert' : 'alerts'}`;
  const teamUrl = (a) => `${baseUrl}/team/${encodeURIComponent(a.teamId)}`;

  const blocks = [{ type: 'header', text: { type: 'plain_text', text: heading, emoji: true } }];
  for (const a of shown) {
    const frame = frameFor(a.severity);
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `${frame.emoji} *${frame.label}* · *<${teamUrl(a)}|${escapeMrkdwn(a.team)}>*\n${escapeMrkdwn(a.label)}`,
      },
      accessory: {
        type: 'button',
        text: { type: 'plain_text', text: 'Open team', emoji: false },
        url: teamUrl(a),
      },
    });
    if (a.details?.detail) {
      blocks.push({ type: 'context', elements: [{ type: 'mrkdwn', text: escapeMrkdwn(a.details.detail) }] });
    }
  }
  if (alerts.length > shown.length) {
    blocks.push({
      type: 'context',
      elements: [{ type: 'mrkdwn', text: `…and ${alerts.length - shown.length} more. <${baseUrl}/|Open the org overview>` }],
    });
  }

  // Fallback text shows in notifications and in clients without Block Kit.
  const text = [
    heading,
    ...alerts.map((a) => `${frameFor(a.severity).emoji} ${frameFor(a.severity).label} · ${a.team}: ${a.label} (${teamUrl(a)})`),
  ].join('\n');
  return { text, blocks };
}

// ---------------------------------------------------------------------------
// Storage + lifecycle
// ---------------------------------------------------------------------------

function toPublic(row) {
  if (!row) return { connected: false };
  return {
    connected: true,
    webhookHint: row.webhookHint,
    connectedAt: row.createdAt.toISOString(),
    lastDeliveredAt: row.lastDeliveredAt ? row.lastDeliveredAt.toISOString() : null,
    lastDeliveryError: row.lastDeliveryError,
  };
}

const currentRow = () => prisma.slackIntegration.findFirst({ orderBy: { createdAt: 'desc' } });

export async function getSlackStatus() {
  return toPublic(await currentRow());
}

// Validates the URL, sends the test message, and only then saves it (replacing
// any previous destination: there's one per org).
export async function connectSlack(rawUrl, deps) {
  const url = validateWebhookUrl(rawUrl);
  assertEncryptionConfigured();
  await postToWebhook(url, { text: TEST_MESSAGE }, deps);
  const now = new Date();
  const [, row] = await prisma.$transaction([
    prisma.slackIntegration.deleteMany({}),
    prisma.slackIntegration.create({
      data: { webhookUrlEncrypted: encryptSecret(url), webhookHint: webhookHint(url), lastDeliveredAt: now },
    }),
  ]);
  return toPublic(row);
}

export async function disconnectSlack() {
  const { count } = await prisma.slackIntegration.deleteMany({});
  return count > 0;
}

async function deliver(row, payload, deps) {
  try {
    await postToWebhook(decryptSecret(row.webhookUrlEncrypted), payload, deps);
    await prisma.slackIntegration.update({
      where: { id: row.id },
      data: { lastDeliveredAt: new Date(), lastDeliveryError: null },
    });
    return { delivered: true };
  } catch (err) {
    const message = err instanceof IntegrationError ? err.message : `Couldn't post to Slack: ${err.message}`;
    await prisma.slackIntegration.update({ where: { id: row.id }, data: { lastDeliveryError: message } }).catch(() => {});
    return { delivered: false, error: message, cause: err };
  }
}

// Re-sends the test message to the saved webhook. Throws on failure.
export async function sendTestMessage(deps) {
  const row = await currentRow();
  if (!row) throw new IntegrationError(ERROR_CODES.NOT_CONNECTED, 'Slack isn\'t connected.', 404);
  const result = await deliver(row, { text: TEST_MESSAGE }, deps);
  if (!result.delivered) throw result.cause;
  return getSlackStatus();
}

// Called by alert evaluation with the alerts it just created. Never throws.
// Returns { sent, alerts, error? } or { sent: false, skipped: reason }.
export async function notifyNewAlerts(alerts, deps) {
  if (alerts.length === 0) return { sent: false, skipped: 'no_new_alerts' };
  try {
    const row = await currentRow();
    if (!row) return { sent: false, skipped: 'not_configured' };
    const result = await deliver(row, buildAlertMessage(alerts), deps);
    return result.delivered ? { sent: true, alerts: alerts.length } : { sent: false, error: result.error };
  } catch (err) {
    console.error('Slack notification failed:', err);
    return { sent: false, error: err.message };
  }
}
