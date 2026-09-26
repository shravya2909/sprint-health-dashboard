import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronsUpDown, CornerDownLeft, LayoutGrid, Plus, Search, Upload, Users } from 'lucide-react';
import Dialog from '../ui/Dialog';
import NewTeamDialog from '../org/NewTeamDialog';
import Kbd from '../ui/Kbd';
import { MOD_KEY } from '../../lib/platform';
import { SprintTypeBadge } from '../ui/Badge';
import { ORG_PATH, UPLOAD_PATH, teamPath } from '../../lib/paths';
import { SEVERITY_COLORS } from '../../lib/chartColors';

// Command palette for moving around: every team (with its worst active alert,
// so trouble is one keystroke away), plus the overview and upload pages.
// Opens from the nav button, ⌘K / Ctrl+K, or "/".
//
// teams: from GET /api/teams. alerts: active org alerts (for the severity dots).
export default function TeamSwitcher({ teams, alerts = [], currentTeamId }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const current = teams.find((t) => t.id === currentTeamId);

  useEffect(() => {
    function onKeyDown(e) {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setOpen(true);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="group flex h-8 min-w-0 max-w-[16rem] items-center gap-2 rounded border border-white/10 bg-white/[0.02] pl-2.5 pr-1.5 text-[13px] text-zinc-300 transition-colors hover:border-white/20 hover:bg-white/5 hover:text-white"
        aria-haspopup="dialog"
        aria-label="Switch team"
      >
        <Users className="h-3.5 w-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
        <span className="truncate font-medium">{current ? current.name : 'Jump to team…'}</span>
        <span className="ml-auto hidden items-center gap-0.5 pl-2 sm:flex">
          <Kbd>{MOD_KEY}</Kbd>
          <Kbd>K</Kbd>
        </span>
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-zinc-600 sm:hidden" aria-hidden="true" />
      </button>
      {open && (
        <Palette
          teams={teams}
          alerts={alerts}
          currentTeamId={currentTeamId}
          onClose={() => setOpen(false)}
          onGo={(item) => {
            setOpen(false);
            if (item.to) navigate(item.to);
            else setCreating(true);
          }}
        />
      )}
      <NewTeamDialog open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

const SEVERITY_ORDER = { critical: 0, warning: 1 };

function Palette({ teams, alerts, currentTeamId, onClose, onGo }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef(null);

  const worstAlertByTeam = useMemo(() => {
    const map = new Map();
    for (const a of alerts) {
      const prev = map.get(a.teamId);
      if (!prev || SEVERITY_ORDER[a.severity] < SEVERITY_ORDER[prev]) map.set(a.teamId, a.severity);
    }
    return map;
  }, [alerts]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pages = [
      { id: 'overview', label: 'Overview', hint: 'All teams', icon: LayoutGrid, to: ORG_PATH },
      { id: 'upload', label: 'Upload CSV', hint: 'Import sprint data', icon: Upload, to: UPLOAD_PATH },
      { id: 'new-team', label: 'New team', hint: 'To sync from a tracker', icon: Plus },
    ];
    const teamItems = teams.map((t) => ({
      id: t.id,
      label: t.name,
      team: t,
      to: teamPath(t.id),
      severity: worstAlertByTeam.get(t.id),
    }));
    const match = (item) => !q || item.label.toLowerCase().includes(q);
    return [
      ...teamItems.filter(match).map((i) => ({ ...i, section: 'Teams' })),
      ...pages.filter(match).map((i) => ({ ...i, section: 'Go to' })),
    ];
  }, [teams, query, worstAlertByTeam]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  function onKeyDown(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && items[active]) {
      e.preventDefault();
      onGo(items[active]);
    }
  }

  let lastSection = null;
  return (
    <Dialog open onClose={onClose} width="max-w-lg">
      <div className="-mx-5 -mt-4" onKeyDown={onKeyDown}>
        <div className="flex items-center gap-2 border-b border-white/10 px-4">
          <Search className="h-4 w-4 text-zinc-500" aria-hidden="true" />
          <input
            data-autofocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            placeholder="Search teams…"
            aria-label="Search teams and pages"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={items[active] ? `palette-${items[active].id}` : undefined}
            className="h-12 w-full bg-transparent text-sm text-white placeholder:text-zinc-600 focus:outline-none"
          />
          <Kbd>Esc</Kbd>
        </div>
        <ul id="palette-list" ref={listRef} role="listbox" className="max-h-80 overflow-y-auto p-1.5">
          {items.length === 0 && <li className="px-3 py-8 text-center text-sm text-zinc-500">No teams match "{query}".</li>}
          {items.map((item, i) => {
            const header = item.section !== lastSection ? item.section : null;
            lastSection = item.section;
            const Icon = item.icon;
            return (
              <li key={`${item.section}-${item.id}`} role="none">
                {header && <p className="px-2.5 pb-1 pt-2.5 text-[10px] font-medium uppercase tracking-wider text-zinc-600">{header}</p>}
                <button
                  id={`palette-${item.id}`}
                  data-index={i}
                  role="option"
                  aria-selected={i === active}
                  onMouseMove={() => setActive(i)}
                  onClick={() => onGo(item)}
                  className={`flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm transition-colors ${
                    i === active ? 'bg-white/[0.08] text-white' : 'text-zinc-300'
                  }`}
                >
                  {Icon ? (
                    <Icon className="h-4 w-4 text-zinc-500" aria-hidden="true" />
                  ) : (
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: item.severity ? SEVERITY_COLORS[item.severity] : 'rgba(255,255,255,0.15)' }}
                      title={item.severity ? `Active ${item.severity} alert` : 'No active alerts'}
                    />
                  )}
                  <span className="truncate">{item.label}</span>
                  {item.team && item.team.id === currentTeamId && <span className="text-[11px] text-zinc-600">current</span>}
                  <span className="ml-auto flex items-center gap-2">
                    {item.team && <SprintTypeBadge sprintType={item.team.sprintType} />}
                    {item.hint && <span className="text-xs text-zinc-600">{item.hint}</span>}
                    {i === active && <CornerDownLeft className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {teams.length === 0 && (
          <p className="border-t border-white/10 px-4 py-2.5 text-xs text-zinc-500">No teams yet. Upload a CSV to create them.</p>
        )}
      </div>
    </Dialog>
  );
}
