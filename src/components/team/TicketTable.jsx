import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUp, ArrowDown, ChevronsUpDown } from 'lucide-react';
import { sprintLabel, sprintUnit } from '../../lib/units';
import { personPath } from '../../lib/paths';
import { StatusBadge, TypeBadge, SourceBadge } from '../ui/Badge';
import { TABLE_WRAP, TH, TD, TD_BASE, TR, LINK } from '../../lib/uiClasses';
import { EMPTY } from '../../lib/format';

// Natural order so "Sprint 2" sorts before "Sprint 10" and "X-9" before "X-10".
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

const COLUMNS = [
  { key: 'ticket_id', label: 'Ticket' },
  { key: 'story_points', label: 'Points', align: 'right' },
  { key: 'status', label: 'Status' },
  { key: 'type', label: 'Type' },
  { key: 'assignee', label: 'Assignee' },
  { key: 'date_completed', label: 'Completed' },
  { key: 'source', label: 'Source' },
];

// teamId: assignee names link to that team's person page.
// showSprint: adds a Sprint (or Period) column, for lists spanning sprints.
// hideAssignee: drops the Assignee column (on a person's own page).
// empty: what to show when the list is empty (e.g. "No tickets match").
export default function TicketTable({ tickets, teamId, showSprint = false, hideAssignee = false, sprintType, empty }) {
  const columns = useMemo(
    () => [
      ...(showSprint ? [{ key: 'sprint', label: sprintUnit(sprintType).One }] : []),
      ...COLUMNS.filter((c) => !(hideAssignee && c.key === 'assignee')),
    ],
    [showSprint, hideAssignee, sprintType]
  );
  const [sort, setSort] = useState({ key: showSprint ? 'sprint' : 'ticket_id', direction: 'asc' });

  const sorted = useMemo(() => {
    const dir = sort.direction === 'asc' ? 1 : -1;
    return [...tickets].sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      // Blanks always sink, whichever way the column is sorted.
      if (av == null || av === '') return bv == null || bv === '' ? 0 : 1;
      if (bv == null || bv === '') return -1;
      const cmp = typeof av === 'number' && typeof bv === 'number' ? av - bv : collator.compare(String(av), String(bv));
      return cmp * dir;
    });
  }, [tickets, sort]);

  const toggleSort = (key) =>
    setSort((prev) => (prev.key === key ? { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' } : { key, direction: 'asc' }));

  if (tickets.length === 0) return empty ?? <p className="py-10 text-center text-sm text-zinc-500">No tickets.</p>;

  return (
    <div className={`${TABLE_WRAP} max-h-[32rem] overflow-y-auto`}>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {columns.map((col) => {
              const isSorted = sort.key === col.key;
              const SortIcon = isSorted ? (sort.direction === 'asc' ? ArrowUp : ArrowDown) : ChevronsUpDown;
              return (
                <th
                  key={col.key}
                  className={`${TH} ${col.align === 'right' ? 'text-right' : ''}`}
                  aria-sort={isSorted ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
                >
                  <button
                    onClick={() => toggleSort(col.key)}
                    className={`inline-flex items-center gap-1 uppercase tracking-wider transition-colors hover:text-zinc-200 ${isSorted ? 'text-zinc-300' : ''}`}
                  >
                    {col.label}
                    <SortIcon className={`h-3 w-3 ${isSorted ? 'text-white' : 'text-zinc-700'}`} aria-hidden="true" />
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((t) => (
            <tr key={t.id} className={TR}>
              {showSprint && <td className={TD}>{sprintLabel(t.sprint)}</td>}
              <td className={`${TD_BASE} font-mono text-[13px] text-white`}>{t.ticket_id}</td>
              <td className={`${TD} text-right tabular`}>{t.story_points}</td>
              <td className={TD}>
                <StatusBadge status={t.status} />
              </td>
              <td className={TD}>
                <TypeBadge type={t.type} />
              </td>
              {!hideAssignee && (
                <td className={TD}>
                  {t.assignee && teamId ? (
                    <Link to={personPath(teamId, t.assignee)} className={`${LINK} hover:text-white`}>
                      {t.assignee}
                    </Link>
                  ) : (
                    t.assignee || <span className="text-zinc-600">Unassigned</span>
                  )}
                </td>
              )}
              <td className={`${TD} tabular`}>{t.date_completed || <span className="text-zinc-700">{EMPTY}</span>}</td>
              <td className={TD}>
                <SourceBadge source={t.source} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
