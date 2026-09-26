import { Router } from 'express';
import { getOrgId } from '../lib/org.js';
import { ValidationError } from '../lib/records.js';
import { isUuid } from './validate.js';
import {
  ALERT_SEVERITIES,
  ALERT_STATUSES,
  evaluateAlerts,
  listAlerts,
  acknowledgeAlert,
} from '../lib/alerts.js';

const router = Router();

// GET /api/alerts?teamId=&severity=critical|warning&status=active|acknowledged|resolved|all
// Default status is `active` (not acknowledged, not resolved). Sorted by
// severity, then newest first.
router.get('/alerts', async (req, res) => {
  const { teamId, severity, status = 'active' } = req.query;
  if (teamId !== undefined && !isUuid(teamId)) throw new ValidationError('teamId must be a team id.');
  if (severity !== undefined && !ALERT_SEVERITIES.includes(severity)) {
    throw new ValidationError(`severity must be one of: ${ALERT_SEVERITIES.join(', ')}.`);
  }
  if (!ALERT_STATUSES.includes(status)) throw new ValidationError(`status must be one of: ${ALERT_STATUSES.join(', ')}.`);
  res.json({ alerts: await listAlerts(await getOrgId(), { teamId, severity, status }) });
});

// GET /api/org/alerts — every active alert in the org (the global feed).
router.get('/org/alerts', async (req, res) => {
  const alerts = await listAlerts(await getOrgId(), { status: 'active' });
  res.json({ count: alerts.length, alerts });
});

// PATCH /api/alerts/:alertId/acknowledge  { acknowledgedBy? }
router.patch('/alerts/:alertId/acknowledge', async (req, res) => {
  const { alertId } = req.params;
  const { acknowledgedBy = null } = req.body || {};
  if (acknowledgedBy !== null && (typeof acknowledgedBy !== 'string' || acknowledgedBy.length > 200)) {
    throw new ValidationError('acknowledgedBy must be a string (max 200 characters) or omitted.');
  }
  const alert = isUuid(alertId)
    ? await acknowledgeAlert(await getOrgId(), alertId, acknowledgedBy?.trim() || null)
    : null;
  if (!alert) return res.status(404).json({ error: 'Alert not found.' });
  res.json({ alert });
});

// POST /api/alerts/evaluate — re-runs alert evaluation for every team now.
// Stand-in for a future scheduled job; imports and syncs also trigger it.
router.post('/alerts/evaluate', async (req, res) => {
  res.json(await evaluateAlerts(await getOrgId()));
});

export default router;
