import Segmented from '../ui/Segmented';
import { STATUS_LABELS, TYPE_LABELS } from '../../lib/badgeStyles';
import { TICKET_STATUSES, TICKET_TYPES } from '../../lib/useTicketFilters';

// Controls for useTicketFilters. Status options with no tickets are disabled;
// type options only appear for types present in the list.
export default function TicketFilters({ filters }) {
  const statusOptions = [
    { value: 'all', label: 'All', count: filters.statusCounts.all },
    ...TICKET_STATUSES.map((s) => ({
      value: s,
      label: STATUS_LABELS[s],
      count: filters.statusCounts[s],
      disabled: filters.statusCounts[s] === 0 && filters.status !== s,
    })),
  ];
  const typeOptions = [
    { value: 'all', label: 'All types' },
    ...TICKET_TYPES.filter((k) => filters.typeCounts[k] > 0 || filters.type === k).map((k) => ({
      value: k,
      label: TYPE_LABELS[k],
      count: filters.typeCounts[k],
    })),
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented label="Filter by status" options={statusOptions} value={filters.status} onChange={filters.setStatus} size="sm" />
      <Segmented label="Filter by type" options={typeOptions} value={filters.type} onChange={filters.setType} size="sm" />
      {filters.active && (
        <button onClick={filters.reset} className="text-xs text-zinc-500 underline-offset-2 transition-colors hover:text-white hover:underline">
          Clear filters
        </button>
      )}
    </div>
  );
}
