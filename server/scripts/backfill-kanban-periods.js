// One-off backfill: rebuilds reporting periods for every kanban team that isn't
// synced from an issue tracker, from its tickets' completion dates. Scrum teams
// are untouched. Safe to re-run.
//
//   npm run db:backfill-periods

import 'dotenv/config';
import { prisma } from '../db.js';
import { backfillKanbanPeriods } from '../lib/kanbanPeriods.js';

try {
  const results = await backfillKanbanPeriods();
  if (results.length === 0) {
    console.log('No CSV-imported kanban teams found; nothing to backfill.');
  }
  const n = (count, one, many) => `${count} ${count === 1 ? one : many}`;
  for (const r of results) {
    console.log(
      `${r.team}: ${n(r.periodCount, 'period', 'periods')}, ${n(r.movedCount, 'ticket', 'tickets')} moved, ` +
        `${n(r.removedDuplicateCount, 'duplicate copy', 'duplicate copies')} removed, ` +
        `${n(r.removedSprintCount, 'empty sprint', 'empty sprints')} removed, ` +
        `${n(r.undatedCount, 'ticket', 'tickets')} without a completion date left in place`
    );
  }
} catch (err) {
  console.error('Backfill failed:', err);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
