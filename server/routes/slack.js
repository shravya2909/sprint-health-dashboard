import { Router } from 'express';
import { getSlackStatus, connectSlack, disconnectSlack, sendTestMessage } from '../notifications/slack.js';

const router = Router();

// GET /api/slack-integration
// -> { connected: false } | { connected: true, webhookHint, connectedAt, lastDeliveredAt, lastDeliveryError }
// The webhook URL itself is never returned.
router.get('/slack-integration', async (req, res) => {
  res.json(await getSlackStatus());
});

// POST /api/slack-integration  { webhookUrl }
// Posts "Sprint Health Dashboard connected ✅" to the webhook; saves it only if
// Slack accepts the message. Replaces any existing destination (one per org).
router.post('/slack-integration', async (req, res) => {
  res.status(201).json(await connectSlack(req.body?.webhookUrl));
});

// POST /api/slack-integration/test — re-sends the test message to the saved webhook.
router.post('/slack-integration/test', async (req, res) => {
  res.json(await sendTestMessage());
});

// DELETE /api/slack-integration
router.delete('/slack-integration', async (req, res) => {
  const removed = await disconnectSlack();
  if (!removed) return res.status(404).json({ error: "Slack isn't connected." });
  res.json({ disconnected: true });
});

export default router;
