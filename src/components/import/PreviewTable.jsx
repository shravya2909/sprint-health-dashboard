import { Link } from 'react-router-dom';
import { StatusBadge, TypeBadge } from '../ui/Badge';
import { personPath } from '../../lib/paths';
import { sprintLabel } from '../../lib/units';
import { EMPTY } from '../../lib/format';
import { TABLE_WRAP, TH, TD, TD_BASE, TR, LINK } from '../../lib/uiClasses';

// The first rows of an import as they were stored (after mapping).
export default function PreviewTable({ rows }) {
  return (
    <div className={`${TABLE_WRAP} max-h-96 overflow-y-auto`}>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {['Team', 'Sprint / period', 'Ticket', 'Points', 'Status', 'Type', 'Assignee', 'Completed'].map((label) => (
              <th key={label} className={TH}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className={TR}>
              <td className={TD}>{row.team}</td>
              <td className={TD}>{sprintLabel(row.sprint) ?? EMPTY}</td>
              <td className={`${TD_BASE} font-mono text-[13px] text-white`}>{row.ticket_id}</td>
              <td className={`${TD} tabular`}>{row.story_points}</td>
              <td className={TD}>
                <StatusBadge status={row.status} />
              </td>
              <td className={TD}>
                <TypeBadge type={row.type} />
              </td>
              <td className={TD}>
                {row.assignee && row.teamId ? (
                  <Link to={personPath(row.teamId, row.assignee)} className={`${LINK} hover:text-white`}>
                    {row.assignee}
                  </Link>
                ) : (
                  row.assignee || <span className="text-zinc-600">Unassigned</span>
                )}
              </td>
              <td className={`${TD} tabular`}>{row.date_completed || <span className="text-zinc-700">{EMPTY}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
