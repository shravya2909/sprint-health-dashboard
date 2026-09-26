import { useState } from 'react';
import { CheckCircle2, Link2, Loader2, RefreshCw } from 'lucide-react';
import {
  fetchIntegration,
  connectIntegration,
  chooseIntegrationTeam,
  disconnectIntegration,
  syncIntegration,
} from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { timeAgo } from '../../lib/format';
import { INTEGRATION_PROVIDERS, PROVIDER_ORDER } from '../../lib/integrationProviders';
import { ConnectedStatus, DisconnectControl, SettingsSection } from './formParts';
import { ErrorNotice } from '../ui/Notice';
import { TextLines } from '../ui/Skeleton';
import { BTN_PRIMARY, BTN_SECONDARY, INPUT, FIELD_LABEL } from '../../lib/uiClasses';

function describeSync(stats, provider) {
  if (!stats) return null;
  const noun = provider.sprintNoun;
  const unit = stats.sprintUnit || (stats.sprintType === 'kanban' ? 'periods' : noun.plural);
  const parts = [
    `${stats.importedCount} tickets across ${stats.sprintCount} ${unit}`,
    `${stats.inserted} new, ${stats.updated} updated`,
  ];
  if (stats.openInCurrentCycle) {
    parts.push(`${stats.openInCurrentCycle} open in the current ${noun.singular}, counted once it ends`);
  }
  if (stats.openSkipped) parts.push(`${stats.openSkipped} still open, counted once finished`);
  return parts.join(' · ');
}

// Step 1: the provider's credential form (fields come from integrationProviders.js).
function CredentialsForm({ teamId, provider, onValidated, onCancel, reconnecting }) {
  const [values, setValues] = useState(() => Object.fromEntries(provider.fields.map((f) => [f.name, ''])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const complete = provider.fields.every((f) => values[f.name].trim());

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await connectIntegration(teamId, { provider: provider.id, ...values });
      setValues(Object.fromEntries(provider.fields.map((f) => [f.name, ''])));
      onValidated(result);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-3">
      {provider.fields.map((field, i) => {
        const id = `${provider.id}-${field.name}`;
        return (
          <div key={field.name}>
            <label className={FIELD_LABEL} htmlFor={id}>
              {field.label}
            </label>
            <input
              id={id}
              type={field.type}
              autoComplete="off"
              spellCheck={false}
              value={values[field.name]}
              onChange={(e) => setValues((v) => ({ ...v, [field.name]: e.target.value }))}
              placeholder={field.placeholder}
              className={`${INPUT} mt-1.5 ${field.mono ? 'font-mono' : ''}`}
              autoFocus={i === 0}
            />
          </div>
        );
      })}
      <p className="text-xs text-zinc-500">
        {reconnecting ? 'Re-enter your credentials to finish connecting. ' : ''}
        {provider.help} Credentials are stored encrypted on the server and never shown again.
      </p>
      <ErrorNotice error={error} />
      <div className="flex justify-end gap-3 pt-1">
        <button type="button" className={BTN_SECONDARY} onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className={BTN_PRIMARY} disabled={busy || !complete}>
          {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
          {busy ? 'Checking…' : 'Validate'}
        </button>
      </div>
    </form>
  );
}

// Steps 2 + 3: pick the remote team/project, then confirm (which also runs the first sync).
function RemotePicker({ teamId, provider, account, remoteTeams, cadenceDays, onConnected, onCancel }) {
  const [selected, setSelected] = useState(remoteTeams.length === 1 ? remoteTeams[0].id : '');
  const [busy, setBusy] = useState(null); // null | 'connecting' | 'syncing'
  const [error, setError] = useState(null);
  const choice = remoteTeams.find((t) => t.id === selected);
  const noun = provider.remoteNoun;

  async function confirm() {
    setBusy('connecting');
    setError(null);
    try {
      await chooseIntegrationTeam(teamId, selected);
    } catch (err) {
      setError(err);
      setBusy(null);
      return;
    }
    // First sync. A failure here is recorded on the integration and shown in
    // the connected panel, so the connection itself still succeeds.
    setBusy('syncing');
    await syncIntegration(teamId).catch(() => {});
    onConnected();
  }

  return (
    <div className="mt-4">
      <p className="text-sm text-zinc-400">
        Credentials accepted{account?.name ? ` (${provider.id === 'linear' ? 'signed in as ' : ''}${account.name})` : ''}.
        Which {provider.label} {noun} should feed this dashboard team?
      </p>
      <fieldset className="mt-3 max-h-80 divide-y divide-white/10 overflow-y-auto rounded border border-white/10">
        <legend className="sr-only">
          {provider.label} {noun}
        </legend>
        {remoteTeams.map((t) => (
          <label key={t.id} className="flex cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-white/[0.03]">
            <input
              type="radio"
              name={`${provider.id}-remote`}
              value={t.id}
              checked={selected === t.id}
              onChange={() => setSelected(t.id)}
              className="accent-white"
            />
            <span className="text-sm text-zinc-200">{t.name}</span>
            {t.key && <code className="rounded border border-white/10 bg-white/5 px-1.5 text-[11px] text-zinc-400">{t.key}</code>}
            <span className="ml-auto truncate text-xs text-zinc-500">
              {typeof t.usesCycles === 'boolean' ? (t.usesCycles ? 'Uses cycles' : 'No cycles') : t.detail || ''}
            </span>
          </label>
        ))}
      </fieldset>
      {choice && <p className="mt-3 text-xs text-zinc-500">{provider.remoteHelp(choice, cadenceDays)}</p>}
      <ErrorNotice error={error} />
      <div className="mt-4 flex justify-end gap-3">
        <button type="button" className={BTN_SECONDARY} onClick={onCancel} disabled={Boolean(busy)}>
          Cancel
        </button>
        <button type="button" className={BTN_PRIMARY} onClick={confirm} disabled={Boolean(busy) || !selected}>
          {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
          {busy === 'connecting' ? 'Connecting…' : busy === 'syncing' ? 'Running first sync…' : 'Connect and sync'}
        </button>
      </div>
    </div>
  );
}

function ConnectedPanel({ teamId, integration, provider, onChanged }) {
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState(null);

  async function syncNow() {
    setSyncing(true);
    setSyncError(null);
    try {
      await syncIntegration(teamId);
    } catch (err) {
      setSyncError(err);
    } finally {
      setSyncing(false);
      onChanged();
    }
  }

  const synced = timeAgo(integration.lastSyncedAt);
  // A fresh error from this click wins; otherwise show the last recorded failure.
  const error = syncError || (integration.lastSyncError ? new Error(integration.lastSyncError) : null);
  const detail = [integration.externalAccount, integration.externalTeamName].filter(Boolean).join(' / ');

  return (
    <div className="mt-4">
      <ConnectedStatus label={provider.label} detail={detail} status={synced ? `last synced ${synced}` : 'not synced yet'}>
        <button className={BTN_PRIMARY} onClick={syncNow} disabled={syncing}>
          {syncing ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
          {syncing ? 'Syncing…' : 'Sync now'}
        </button>
      </ConnectedStatus>

      {!error && integration.lastSyncStats && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-zinc-500">
          <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0 text-emerald-400" />
          Last sync: {describeSync(integration.lastSyncStats, provider)}.
        </p>
      )}
      <ErrorNotice error={error} prefix="Last sync failed." />

      <DisconnectControl
        label={provider.label}
        consequence="Synced tickets stay on the dashboard; the stored credentials are deleted."
        onDisconnect={async () => {
          await disconnectIntegration(teamId);
          onChanged();
        }}
      />
    </div>
  );
}

// Team settings → Integrations → issue tracker sync. One connection per
// dashboard team, from any provider in integrationProviders.js.
export default function IntegrationsSection({ teamId, cadenceDays }) {
  const { data: integration, error, loading, reload } = useApi((opts) => fetchIntegration(teamId, opts), [teamId]);
  // Local wizard state: null | { providerId } (form) | { providerId, account, remoteTeams } (picker)
  const [wizard, setWizard] = useState(null);

  async function cancelPending() {
    setWizard(null);
    // Drop the half-finished connection (validated credentials, nothing picked).
    if (integration?.status === 'pending' || wizard?.remoteTeams) {
      await disconnectIntegration(teamId).catch(() => {});
    }
    reload();
  }

  function finishConnecting() {
    setWizard(null);
    reload();
  }

  // After a reload mid-connection the server knows which provider was pending.
  const pendingProviderId = integration?.status === 'pending' ? integration.provider : null;
  const activeProvider = INTEGRATION_PROVIDERS[wizard?.providerId || pendingProviderId || integration?.provider];

  let body;
  if (loading && integration === null && !error) {
    body = <TextLines lines={2} className="mt-4" />;
  } else if (error) {
    body = <ErrorNotice error={error} />;
  } else if (wizard?.remoteTeams) {
    body = (
      <RemotePicker
        teamId={teamId}
        provider={activeProvider}
        account={wizard.account}
        remoteTeams={wizard.remoteTeams}
        cadenceDays={cadenceDays}
        onConnected={finishConnecting}
        onCancel={cancelPending}
      />
    );
  } else if (wizard?.providerId || pendingProviderId) {
    body = (
      <CredentialsForm
        key={activeProvider.id}
        teamId={teamId}
        provider={activeProvider}
        reconnecting={Boolean(pendingProviderId) && !wizard}
        onValidated={(result) => setWizard({ providerId: activeProvider.id, ...result })}
        onCancel={cancelPending}
      />
    );
  } else if (integration?.status === 'connected' && activeProvider) {
    body = <ConnectedPanel teamId={teamId} integration={integration} provider={activeProvider} onChanged={reload} />;
  } else {
    body = (
      <div className="mt-4">
        <p className="text-sm text-zinc-500">
          Pull work straight from your issue tracker instead of exporting CSVs. You can still import CSVs; they merge
          with synced data.
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          {PROVIDER_ORDER.map((id) => (
            <button key={id} className={BTN_SECONDARY} onClick={() => setWizard({ providerId: id })}>
              <Link2 className="mr-1.5 h-3.5 w-3.5" />
              Connect {INTEGRATION_PROVIDERS[id].label}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <SettingsSection id="integrations-heading" title="Issue tracker sync">
      {body}
    </SettingsSection>
  );
}
