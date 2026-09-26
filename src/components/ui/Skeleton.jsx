import { CARD } from '../../lib/uiClasses';

// Loading placeholders shaped like the content they stand in for, so a page
// doesn't jump when its data arrives.

export function Skeleton({ className = '', style }) {
  return <div className={`animate-shimmer rounded ${className}`} style={style} aria-hidden="true" />;
}

export function TextLines({ lines = 3, className = '' }) {
  const widths = ['w-full', 'w-11/12', 'w-4/5', 'w-2/3'];
  return (
    <div className={`space-y-2 ${className}`} aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={`h-3.5 ${i === lines - 1 ? 'w-2/3' : widths[i % 3]}`} />
      ))}
    </div>
  );
}

export function StatRowSkeleton({ count = 3 }) {
  const cols = { 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-4', 5: 'sm:grid-cols-5' }[count] || 'sm:grid-cols-3';
  return (
    <div className={`grid grid-cols-2 gap-3 ${cols}`}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`${CARD} p-5`}>
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-4 h-7 w-20" />
          <Skeleton className="mt-3 h-3 w-16" />
        </div>
      ))}
    </div>
  );
}

export function ChartSkeleton({ height = 'h-72' }) {
  return (
    <div className={`${CARD} p-5`}>
      <Skeleton className="h-3.5 w-28" />
      <Skeleton className="mt-2 h-3 w-56" />
      <div className={`mt-6 flex items-end gap-3 ${height}`}>
        {[55, 70, 40, 85, 60, 75, 50, 65].map((h, i) => (
          <Skeleton key={i} className="flex-1" style={{ height: `${h}%` }} />
        ))}
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 5 }) {
  return (
    <div className={`${CARD} p-5`}>
      <Skeleton className="h-3.5 w-24" />
      <div className="mt-4 space-y-3">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex gap-4">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="h-4 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function HeaderSkeleton({ withTabs = false }) {
  return (
    <div>
      <Skeleton className="h-3 w-40" />
      <Skeleton className="mt-3 h-6 w-56" />
      {withTabs && (
        <div className="mt-5 flex gap-5 border-b border-white/10 pb-2">
          <Skeleton className="h-3.5 w-16" />
          <Skeleton className="h-3.5 w-12" />
          <Skeleton className="h-3.5 w-14" />
        </div>
      )}
    </div>
  );
}

// Page-shaped skeletons.
export function DashboardSkeleton({ label }) {
  return (
    <div className="space-y-6" aria-busy="true" aria-label={label}>
      <HeaderSkeleton withTabs />
      <StatRowSkeleton count={3} />
      <ChartSkeleton />
      <TableSkeleton />
    </div>
  );
}

export function DrilldownSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading sprint">
      <HeaderSkeleton />
      <div className={`${CARD} p-5`}>
        <Skeleton className="h-9 w-28" />
        <Skeleton className="mt-4 h-2 w-full" />
        <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className={`${CARD} h-40 p-4`}>
          <TextLines lines={3} />
        </div>
        <div className={`${CARD} h-40 p-4`}>
          <TextLines lines={3} />
        </div>
      </div>
      <TableSkeleton rows={6} />
    </div>
  );
}

export function GridSkeleton({ label, count = 6 }) {
  return (
    <div className="space-y-6" aria-busy="true" aria-label={label}>
      <HeaderSkeleton withTabs />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className={`${CARD} p-4`}>
            <Skeleton className="h-4 w-32" />
            <Skeleton className="mt-2 h-3 w-40" />
            <Skeleton className="mt-5 h-8 w-full" />
            <Skeleton className="mt-4 h-2 w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function OrgSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading org overview">
      <HeaderSkeleton />
      <StatRowSkeleton count={4} />
      <TableSkeleton rows={4} />
      <ChartSkeleton height="h-56" />
    </div>
  );
}
