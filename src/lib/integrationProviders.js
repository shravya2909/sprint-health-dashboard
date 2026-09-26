// UI description of each sync provider. The Integrations section renders the
// same form / picker / status components for every provider from this config;
// add an entry here (plus the server-side provider module) for a new one.

export const INTEGRATION_PROVIDERS = {
  linear: {
    id: 'linear',
    label: 'Linear',
    remoteNoun: 'team', // what the user picks after validating
    sprintNoun: { singular: 'cycle', plural: 'cycles' },
    fields: [
      {
        name: 'apiKey',
        label: 'Linear personal API key',
        type: 'password',
        placeholder: 'lin_api_…',
        mono: true,
      },
    ],
    help: 'Create one in Linear under Settings → Security & access → Personal API keys.',
    remoteHelp: (t, cadenceDays) =>
      t.usesCycles
        ? 'Each Linear cycle becomes a sprint. Unfinished issues count as carried over once their cycle closes.'
        : `This team doesn't use cycles, so finished issues are grouped into ${cadenceDays}-day periods by completion date, and the dashboard team is switched to kanban.`,
  },
  azure_devops: {
    id: 'azure_devops',
    label: 'Azure DevOps',
    remoteNoun: 'project',
    sprintNoun: { singular: 'iteration', plural: 'iterations' },
    fields: [
      {
        name: 'organization',
        label: 'Organization',
        type: 'text',
        placeholder: 'fabrikam or https://dev.azure.com/fabrikam',
      },
      {
        name: 'pat',
        label: 'Personal access token',
        type: 'password',
        placeholder: 'Paste the token',
        mono: true,
      },
    ],
    help: 'Create a token in Azure DevOps under User settings → Personal access tokens, with the Work Items (Read) and Project and Team (Read) scopes. You pick the project in the next step.',
    remoteHelp: (_t, cadenceDays) =>
      `Iterations become sprints. Unfinished work items count as carried over once their iteration ends. If the project doesn't use dated iterations, finished work is grouped into ${cadenceDays}-day periods instead.`,
  },
};

export const PROVIDER_ORDER = ['linear', 'azure_devops'];

export const providerLabel = (id) => INTEGRATION_PROVIDERS[id]?.label || id;
