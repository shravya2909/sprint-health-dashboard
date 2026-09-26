import { useMemo, useState } from 'react';

export const TICKET_STATUSES = ['done', 'carried_over', 'dropped'];
export const TICKET_TYPES = ['feature', 'bug', 'tech_debt', 'other'];

// Status + type filtering for a ticket list, with a count per option so empty
// filters are visible before you click them. Each control's counts respect the
// other control, so a number always matches what clicking would show.
export function useTicketFilters(tickets) {
  const [status, setStatus] = useState('all');
  const [type, setType] = useState('all');

  return useMemo(() => {
    const byStatus = (t) => status === 'all' || t.status === status;
    const byType = (t) => type === 'all' || t.type === type;
    const count = (pred) => tickets.filter(pred).length;
    return {
      status,
      type,
      setStatus,
      setType,
      filtered: tickets.filter((t) => byStatus(t) && byType(t)),
      statusCounts: {
        all: count(byType),
        ...Object.fromEntries(TICKET_STATUSES.map((s) => [s, count((t) => t.status === s && byType(t))])),
      },
      typeCounts: {
        all: count(byStatus),
        ...Object.fromEntries(TICKET_TYPES.map((k) => [k, count((t) => t.type === k && byStatus(t))])),
      },
      active: status !== 'all' || type !== 'all',
      reset: () => {
        setStatus('all');
        setType('all');
      },
    };
  }, [tickets, status, type]);
}
