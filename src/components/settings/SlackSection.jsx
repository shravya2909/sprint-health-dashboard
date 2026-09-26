import { useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { fetchSlackIntegration, connectSlack, sendSlackTest, disconnectSlack } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { timeAgo } from '../../lib/format';
import { ConnectedStatus, DisconnectControl, SettingsSection } from './formParts';
import Notice, { ErrorNotice } from '../ui/Notice';
import { TextLines } from '../ui/Skeleton';
import { BTN_PRIMARY, BTN_SECONDARY, INPUT, FIELD_LABEL } from '../../lib/uiClasses';

// Settings → Integrations → Slack. One org-wide Incoming Webhook: new alerts
// from every team are posted to it (not just this team's).
export default function SlackSection() {
  const { data: slack, error, loading, reload } = useApi(fetchSlackIntegration, []);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(null); // null | 'connecting' | 'testing'
  const [actionError, setActionError] = useState(null);
  const [testedAt, setTestedAt] = useState(null);

  async function connect(e) {
    e.preventDefault();
    setBusy('connecting');
    setActionError(null);
    try {
      await connectSlack(webhookUrl);
      setWebhookUrl('');
      setEditing(false);
      reload();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(null);
    }
  }

  async function test() {
    setBusy('testing');
    setActionError(null);
    try {
      await sendSlackTest();
      setTestedAt(new Date().toISOString());
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(null);
      reload();
    }
  }

  let body;
  if (loading && !slack && !error) {
    body = <TextLines lines={2} className="mt-4" />;
  } else if (error) {
    body = <ErrorNotice error={error} />;
  } else if (slack?.connected && !editing) {
    const delivered = timeAgo(slack.lastDeliveredAt);
    body = (
      <div className="mt-4">
        <ConnectedStatus
          label="Slack"
          detail={slack.webhookHint}
          status={delivered ? `last message ${delivered}` : 'no messages yet'}
        >
          <button className={BTN_SECONDARY} onClick={test} disabled={Boolean(busy)}>
            {busy === 'testing' ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Send className="mr-1.5 h-3.5 w-3.5" />}
            {busy === 'testing' ? 'Sending…' : 'Send test message'}
          </button>
        </ConnectedStatus>
        {testedAt && !actionError && <p className="mt-2 text-xs text-emerald-400">Test message sent. Check your Slack channel.</p>}
        {!actionError && slack.lastDeliveryError && (
          <Notice tone="error" className="mt-3">
            <span className="font-medium">Last delivery failed.</span> {slack.lastDeliveryError}
          </Notice>
        )}
        <ErrorNotice error={actionError} />
        <p className="mt-3 text-xs text-zinc-500">
          New alerts from every team are posted here. Each alert is posted once, never again on re-checks.{' '}
          <button className="underline decoration-white/20 underline-offset-2 hover:text-white" onClick={() => setEditing(true)}>
            Use a different webhook
          </button>
        </p>
        <DisconnectControl
          label="Slack"
          consequence="Alerts stop being posted; the stored webhook is deleted."
          onDisconnect={async () => {
            await disconnectSlack();
            setTestedAt(null);
            reload();
          }}
        />
      </div>
    );
  } else {
    body = (
      <form onSubmit={connect} className="mt-4">
        <label className={FIELD_LABEL} htmlFor="slack-webhook-url">
          Incoming Webhook URL
        </label>
        <input
          id="slack-webhook-url"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={webhookUrl}
          onChange={(e) => setWebhookUrl(e.target.value)}
          placeholder="https://hooks.slack.com/services/…"
          className={`${INPUT} mt-1.5 font-mono`}
        />
        <p className="mt-1.5 text-xs text-zinc-500">
          Posts new alerts from every team to one Slack channel. Create a webhook in Slack (Apps → Incoming Webhooks →
          Add to Slack, then pick a channel) and paste its URL. Testing sends "Sprint Health Dashboard connected ✅"; the
          webhook is saved only if that works, and it's stored encrypted.
        </p>
        <ErrorNotice error={actionError} />
        <div className="mt-4 flex justify-end gap-3">
          {editing && (
            <button type="button" className={BTN_SECONDARY} onClick={() => setEditing(false)} disabled={Boolean(busy)}>
              Cancel
            </button>
          )}
          <button type="submit" className={BTN_PRIMARY} disabled={Boolean(busy) || !webhookUrl.trim()}>
            {busy === 'connecting' && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            {busy === 'connecting' ? 'Testing…' : 'Test connection'}
          </button>
        </div>
      </form>
    );
  }

  return (
    <SettingsSection id="slack-heading" title="Slack alerts" description="Org-wide: applies to every team, not just this one.">
      {body}
    </SettingsSection>
  );
}
