// Alerting on top of trend detection (trends.js). evaluateAlerts() runs the
// trend engine for every team and reconciles the result with stored alerts.
//
// An alert is OPEN until its trend stops firing (resolved_at set). It's
// ACTIVE (shown in the bell / signals feeds) while open and not acknowledged.
//
//   trend firing, no open alert         -> create one
//   trend firing, open alert exists     -> refresh its label/details/severity
//                                          in place, acknowledged or not (no
//                                          duplicate, and an acknowledged alert
//                                          stays quiet while the trend continues)
//   open alert, trend no longer firing  -> resolve it
//
// So the same trend only alerts again after it has resolved and re-triggered.
//
// Only risk trends (severity 'warning' in trends.js) become alerts; positive
// trends (e.g. stable velocity) are shown on the dashboard but never alert.
//
// Evaluation is trigger-based: after a CSV import, after an integration sync,
// and via POST /api/alerts/evaluate. There's no scheduler yet.

import { prisma } from '../db.js';
import { detectTrends, TREND_CONFIG, TREND_SEVERITY, DEFAULT_TREND_WINDOW } from './trends.js';
import { getOrgTeamSummaries } from './queries.js';
import { notifyNewAlerts } from '../notifications/slack.js';

export const ALERT_SEVERITIES = ['critical', 'warning']; // most severe first
export const SEVERITY_RANK = Object.fromEntries(ALERT_SEVERITIES.map((s, i) => [s, i]));

// Minimum streak that fires each trend (from TREND_CONFIG). A trend that runs
// ESCALATE_AFTER sprints past its trigger becomes critical.
const TRIGGER_STREAK = {
  carryover: (c) => c.carryoverRiseStreak,
  bug_ratio: (c) => c.bugRatioRiseStreak,
  velocity: (c) => c.velocityDropStreak,
  goal: (c) => c.goalMissStreak,
};
export const ESCALATE_AFTER = 2;

export function alertSeverity(flag, config = TREND_CONFIG) {
  const trigger = TRIGGER_STREAK[flag.kind]?.(config) ?? Infinity;
  return flag.streak >= trigger + ESCALATE_AFTER ? 'critical' : 'warning';
}

// flag (from detectTrends) -> the fields an alert stores.
export function alertFromFlag(flag, { window, sprintType } = {}) {
  return {
    trendType: flag.kind,
    severity: alertSeverity(flag),
    label: flag.title,
    details: { detail: flag.detail, streak: flag.streak, sprints: flag.sprints, window, sprintType },
  };
}

// Key-order-independent: Postgres jsonb doesn't preserve object key order, so
// a plain JSON.stringify comparison would see every stored alert as changed.
function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}
const sameJson = (a, b) => stableStringify(a) === stableStringify(b);

// Pure reconciliation for one team (see alerts.test.js).
// openAlerts: this team's open alerts, acknowledged or not
//             [{ id, trendType, severity, label, details }]
// flags:        detectTrends(...).flags
// Returns { create: [alertData], update: [{ id, data }], resolve: [id] }.
export function planAlertChanges(openAlerts, flags, context = {}) {
  const firing = new Map();
  for (const flag of flags) {
    if (flag.severity !== TREND_SEVERITY.WARNING) continue;
    firing.set(flag.kind, alertFromFlag(flag, context));
  }

  const plan = { create: [], update: [], resolve: [] };
  const seen = new Set();
  for (const alert of openAlerts) {
    const next = firing.get(alert.trendType);
    // Defensive: if duplicates ever exist, keep the first and resolve the rest.
    if (!next || seen.has(alert.trendType)) {
      plan.resolve.push(alert.id);
      continue;
    }
    seen.add(alert.trendType);
    if (alert.severity !== next.severity || alert.label !== next.label || !sameJson(alert.details, next.details)) {
      plan.update.push({ id: alert.id, data: { severity: next.severity, label: next.label, details: next.details } });
    }
  }
  for (const [kind, data] of firing) {
    if (!seen.has(kind)) plan.create.push(data);
  }
  return plan;
}

const activeWhere = { acknowledgedAt: null, resolvedAt: null };
const openWhere = { resolvedAt: null };

// Runs trend detection for every team in the org and applies the plan.
// Each team is reconciled in its own transaction under an advisory lock, so a
// sync and an import finishing at the same moment can't both create the same
// alert. Alerts created in this run (and only those) are then sent to Slack,
// if a webhook is configured. Returns { teams, created, updated, resolved,
// notifications }.
export async function evaluateAlerts(orgId, { now = new Date(), notify = notifyNewAlerts } = {}) {
  const summaries = await getOrgTeamSummaries(orgId);
  const totals = { teams: summaries.length, created: 0, updated: 0, resolved: 0 };
  const createdAlerts = [];

  for (const summary of summaries) {
    const { flags, window } = detectTrends(summary.sprintStats, {
      window: DEFAULT_TREND_WINDOW,
      sprintType: summary.sprintType,
    });

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`alerts:${summary.teamId}`}))`;
      const open = await tx.alert.findMany({
        where: { teamId: summary.teamId, ...openWhere },
        orderBy: { createdAt: 'asc' },
        select: { id: true, trendType: true, severity: true, label: true, details: true },
      });
      const plan = planAlertChanges(open, flags, { window, sprintType: summary.sprintType });

      if (plan.create.length > 0) {
        const rows = await tx.alert.createManyAndReturn({
          data: plan.create.map((a) => ({ ...a, teamId: summary.teamId, createdAt: now })),
        });
        createdAlerts.push(...rows.map((row) => ({ ...row, team: summary.team })));
      }
      for (const { id, data } of plan.update) await tx.alert.update({ where: { id }, data });
      if (plan.resolve.length > 0) {
        await tx.alert.updateMany({ where: { id: { in: plan.resolve } }, data: { resolvedAt: now } });
      }
      totals.created += plan.create.length;
      totals.updated += plan.update.length;
      totals.resolved += plan.resolve.length;
    });
  }
  // Notifications go out after the transactions commit, and never throw.
  totals.notifications = await notify(sortAlerts(createdAlerts.map((a) => ({ ...a, createdAt: a.createdAt.toISOString() }))));
  return totals;
}

// Never lets alert evaluation break the action that triggered it (an import or
// a sync that already succeeded). Returns the totals, or null on failure.
export async function evaluateAlertsSafely(orgId) {
  try {
    return await evaluateAlerts(orgId);
  } catch (err) {
    console.error('Alert evaluation failed:', err);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const ALERT_STATUSES = ['active', 'acknowledged', 'resolved', 'all'];

const STATUS_WHERE = {
  active: activeWhere,
  acknowledged: { acknowledgedAt: { not: null } },
  resolved: { resolvedAt: { not: null }, acknowledgedAt: null },
  all: {},
};

function serializeAlert(a) {
  return {
    id: a.id,
    teamId: a.teamId,
    team: a.team?.name ?? null,
    trendType: a.trendType,
    severity: a.severity,
    label: a.label,
    details: a.details,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
    acknowledgedAt: a.acknowledgedAt ? a.acknowledgedAt.toISOString() : null,
    acknowledgedBy: a.acknowledgedBy,
    resolvedAt: a.resolvedAt ? a.resolvedAt.toISOString() : null,
    status: a.acknowledgedAt ? 'acknowledged' : a.resolvedAt ? 'resolved' : 'active',
  };
}

// Severity first (critical before warning), then newest first.
export function sortAlerts(alerts) {
  return [...alerts].sort(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
      new Date(b.createdAt) - new Date(a.createdAt) ||
      a.id.localeCompare(b.id)
  );
}

export const MAX_ALERTS = 500;

// filters: { teamId?, severity?, status = 'active' }
export async function listAlerts(orgId, { teamId, severity, status = 'active' } = {}) {
  const rows = await prisma.alert.findMany({
    where: {
      team: { orgId },
      ...(teamId ? { teamId } : {}),
      ...(severity ? { severity } : {}),
      ...STATUS_WHERE[status],
    },
    include: { team: { select: { name: true } } },
    orderBy: { createdAt: 'desc' },
    take: MAX_ALERTS,
  });
  return sortAlerts(rows.map(serializeAlert));
}

// Marks an alert acknowledged (idempotent). Returns null if it isn't in the org.
export async function acknowledgeAlert(orgId, alertId, acknowledgedBy = null, now = new Date()) {
  const existing = await prisma.alert.findFirst({ where: { id: alertId, team: { orgId } } });
  if (!existing) return null;
  const row = existing.acknowledgedAt
    ? await prisma.alert.findUnique({ where: { id: alertId }, include: { team: { select: { name: true } } } })
    : await prisma.alert.update({
        where: { id: alertId },
        data: { acknowledgedAt: now, acknowledgedBy },
        include: { team: { select: { name: true } } },
      });
  return serializeAlert(row);
}
