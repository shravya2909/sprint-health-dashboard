import { prisma } from '../db.js';

// Only one org exists for now. Every query is still scoped by org id so that
// adding real multi-org support later means changing how this id is resolved
// (e.g. from the authenticated user), not rewriting queries.
const DEFAULT_ORG_NAME = process.env.ORG_NAME || 'Default Organization';

let orgIdPromise = null;

export function getOrgId() {
  if (!orgIdPromise) {
    orgIdPromise = prisma.organization
      .upsert({
        where: { name: DEFAULT_ORG_NAME },
        create: { name: DEFAULT_ORG_NAME },
        update: {},
        select: { id: true },
      })
      .then((org) => org.id)
      .catch((err) => {
        orgIdPromise = null; // retry on the next request (e.g. DB was down)
        throw err;
      });
  }
  return orgIdPromise;
}
