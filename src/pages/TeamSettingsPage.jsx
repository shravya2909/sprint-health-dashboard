import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Users } from 'lucide-react';
import { fetchTeamSprints } from '../lib/api';
import { useApi } from '../lib/useApi';
import { ORG_PATH } from '../lib/paths';
import { EYEBROW } from '../lib/uiClasses';
import TeamHeader from '../components/team/TeamHeader';
import TeamDetailsForm from '../components/settings/TeamDetailsForm';
import IntegrationsSection from '../components/settings/IntegrationsSection';
import SlackSection from '../components/settings/SlackSection';
import { PageError } from '../components/ui/PageStatus';
import { DashboardSkeleton } from '../components/ui/Skeleton';

export default function TeamSettingsPage() {
  const { teamId } = useParams();
  // Connecting, syncing or disconnecting changes what's editable, so this
  // follows every data change.
  const { data, error, loading, reload } = useApi((opts) => fetchTeamSprints(teamId, opts), [teamId], {
    cacheKey: `team-sprints:${teamId}`,
    refreshOn: 'data',
  });
  // Kept here, not in the form, because the form remounts with fresh values after a save.
  const [justSaved, setJustSaved] = useState(false);
  const [rebuild, setRebuild] = useState(null);

  if (!data) {
    if (loading) return <DashboardSkeleton label="Loading settings" />;
    return (
      <PageError
        error={error}
        onRetry={reload}
        notFound={{ icon: Users, title: 'Team not found', message: 'It may have been renamed or deleted.', ctaLabel: 'Back to overview', ctaTo: ORG_PATH }}
      />
    );
  }

  const { team } = data;

  return (
    <div className="space-y-6">
      <TeamHeader team={team} crumbs={[{ label: 'Settings' }]} />

      <div className="grid gap-8 lg:grid-cols-[12rem_1fr]">
        <p className="text-sm leading-relaxed text-zinc-500 lg:pt-1">
          How {team.name} works, where its data comes from, and where its alerts go.
        </p>
        <div className="space-y-6">
          {/* Keyed so the form resets to the saved values after a save or sync. */}
          <TeamDetailsForm
            key={`${team.name}-${team.sprintType}-${team.sprintCadenceDays}-${team.syncProvider}`}
            team={team}
            justSaved={justSaved}
            rebuild={rebuild}
            onSaved={({ periods }) => {
              setJustSaved(true);
              setRebuild(periods);
            }}
          />

          <div className="space-y-3" role="group" aria-labelledby="integrations-group-heading">
            <h2 id="integrations-group-heading" className={`${EYEBROW} pt-2`}>
              Integrations
            </h2>
            <IntegrationsSection teamId={team.id} cadenceDays={team.sprintCadenceDays} />
            <SlackSection />
          </div>
        </div>
      </div>
    </div>
  );
}
