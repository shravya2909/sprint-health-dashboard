import { Router } from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { prisma } from '../db.js';
import { getOrgId } from '../lib/org.js';
import { getSprintDetail } from '../lib/queries.js';
import { isUuid } from './validate.js';
import { STATUS_VALUES, TYPE_VALUES } from '../lib/records.js';

const MODEL = 'claude-sonnet-4-6';

export const anthropic = process.env.ANTHROPIC_API_KEY
  ? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  : null;

const router = Router();

// Turns an Anthropic SDK error into a short message users can act on, instead
// of the raw "401 {"type":"error",...}" string.
export function describeAnthropicError(err) {
  const status = err?.status;
  if (status === 401 || status === 403) {
    return 'The Anthropic API rejected the server\'s API key. Check ANTHROPIC_API_KEY in .env and restart the backend.';
  }
  if (status === 429) return 'The Anthropic API is rate-limiting requests. Wait a minute and try again.';
  if (status === 529 || status === 503) return 'The Anthropic API is overloaded right now. Try again in a minute.';
  if (status >= 500) return 'The Anthropic API had an error. Try again in a minute.';
  if (err instanceof Anthropic.APIConnectionError) {
    return "Couldn't reach the Anthropic API. Check the server's network connection.";
  }
  if (status === 400) return `The Anthropic API rejected the request: ${err?.error?.error?.message || 'bad request'}.`;
  return 'The AI request failed. Try again.';
}

function requireAnthropic(req, res, next) {
  if (!anthropic) {
    return res.status(500).json({
      error: 'ANTHROPIC_API_KEY is not set on the server. Add it to your .env file and restart the backend.',
    });
  }
  next();
}

// ---------------------------------------------------------------------------
// POST /api/sprint-summary  { sprintId }
// Prompt and model call are unchanged; sprint data now comes from the database
// instead of the request body, and the result is cached on the sprint row.
// ---------------------------------------------------------------------------

function buildPrompt({ team, sprint, sprintType, stats, tickets }) {
  const { committed, completed, completionPct, carriedOverCount, droppedCount, byType } = stats;

  const ticketLines = tickets
    .map((t) => `${t.ticket_id} (${t.status}, ${t.type}, ${t.story_points}pt)`)
    .join('; ');

  // Kanban teams have no sprints; their tickets are grouped into fixed-length
  // reporting periods by completion date.
  const heading = sprintType === 'kanban' ? `Reporting period (kanban team, work grouped by completion date): ${sprint}` : `Sprint: ${sprint}`;
  return `${heading}
Team: ${team}
Committed: ${committed} points
Completed: ${completed} points (${Math.round(completionPct)}%)
Carried over: ${carriedOverCount} tickets
Dropped: ${droppedCount} tickets
Points by type: feature=${byType.feature}, bug=${byType.bug}, tech_debt=${byType.tech_debt}, other=${byType.other}
Tickets: ${ticketLines || 'none'}`;
}

const SYSTEM_PROMPT = `You write terse, direct sprint health summaries for engineering managers, based on structured sprint data they provide.

Rules:
- 2-3 sentences only.
- Reference actual numbers from the data given.
- Say what went well, what didn't, and flag any trend or risk visible in the data (e.g. a high proportion of bug points, chronic carryover, a low completion rate).
- Be specific and direct. Never use generic filler like "great job team" or vague encouragement.
- Do not restate the raw numbers back verbatim as a list — synthesize them into an assessment.`;

router.post('/sprint-summary', requireAnthropic, async (req, res) => {
  const { sprintId } = req.body || {};
  if (!isUuid(sprintId)) {
    return res.status(400).json({ error: 'Missing required field: sprintId.' });
  }

  const detail = await getSprintDetail(await getOrgId(), sprintId);
  if (!detail) return res.status(404).json({ error: 'Sprint not found.' });

  try {
    const message = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 300,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: buildPrompt({
            team: detail.team.name,
            sprint: detail.sprint.name,
            sprintType: detail.team.sprintType,
            stats: detail.stats,
            tickets: detail.tickets,
          }),
        },
      ],
    });

    const summary = message.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('\n')
      .trim();

    const saved = await prisma.sprint.update({
      where: { id: sprintId },
      data: { aiSummary: summary, aiSummaryGeneratedAt: new Date() },
      select: { aiSummary: true, aiSummaryGeneratedAt: true },
    });

    res.json({ summary: saved.aiSummary, generatedAt: saved.aiSummaryGeneratedAt.toISOString() });
  } catch (err) {
    console.error('Anthropic API call failed:', err);
    res.status(502).json({ error: describeAnthropicError(err) });
  }
});

// ---------------------------------------------------------------------------
// POST /api/infer-mapping  { headers, sampleRows }
// ---------------------------------------------------------------------------

// Target fields for CSV column inference. Kept in sync with src/lib/fields.js.
const MAPPING_FIELDS = [
  { key: 'team', required: true, description: 'Name of the team that owns the ticket.' },
  { key: 'sprint', required: false, description: 'Sprint / iteration / cycle name the ticket belongs to. Kanban exports often have none: use null rather than guessing.' },
  { key: 'ticket_id', required: true, description: 'Unique ticket or issue identifier, e.g. "PROJ-123".' },
  { key: 'story_points', required: true, description: 'Numeric effort estimate (story points).' },
  { key: 'status', required: true, description: 'Workflow status, e.g. Done, In Progress, Cancelled.' },
  { key: 'type', required: true, description: 'Kind of work, e.g. Story, Bug, Task, Tech Debt.' },
  { key: 'assignee', required: false, description: 'Person the ticket is assigned to.' },
  { key: 'date_completed', required: false, description: 'Date the ticket was completed/resolved/closed. Needed for kanban teams, whose work is grouped by completion date.' },
];

// The AI is now the primary decision-maker for every field, not a fallback
// used only when the name-based heuristic is unsure. It's given the
// heuristic's guess and asked to confirm, correct or improve it, and must
// explain each decision in plain language so the review screen can show why.
const MAPPING_SYSTEM_PROMPT = `You confirm, correct or improve a heuristic column mapping for a CSV export of engineering tickets (Jira, Linear, etc.), matching CSV columns to a fixed set of target fields.

Respond with ONLY a single JSON object — no prose, no markdown, no code fences. The object must have exactly this shape:
{
  "fields": {
    "<target_field>": { "column": "<exact CSV header>" | null, "confidence": "high" | "medium" | "low", "reason": "<one short sentence>" },
    ...
  }
}

Rules:
- "fields" must contain every target field key listed below.
- "column" must be a CSV header string exactly as given (same case and spacing), or null if no column fits.
- Each CSV header may be used for at most one target field.
- You're given a heuristic best guess made from column names alone. Confirm it when it's right, correct it when it's wrong. Use the sample row values, not just header names, to judge (e.g. which column actually holds numbers, which holds short unique codes).
- "confidence": "high" when the header name and sample values clearly match the field, "medium" when it's a reasonable guess a person should glance at, "low" when you're largely guessing.
- "reason" is always required, even for a confident match, in one short plain-English sentence a non-technical person can understand (e.g. "Matched 'Issue Type' because its values — Bug, Story, Task — map to your ticket types."). If you set "column" to null, say briefly why nothing fit.`;

function buildMappingPrompt(headers, sampleRows, heuristicMapping) {
  const fieldLines = MAPPING_FIELDS.map(
    (f) => `- ${f.key}${f.required ? ' (required)' : ' (optional)'}: ${f.description}`
  ).join('\n');

  const truncate = (v) => {
    const s = (v ?? '').toString();
    return s.length > 80 ? `${s.slice(0, 80)}…` : s;
  };
  const rowLines = sampleRows
    .map((row, i) => `Row ${i + 1}: ${JSON.stringify(Object.fromEntries(headers.map((h) => [h, truncate(row?.[h])])))}`)
    .join('\n');

  const guessLines = MAPPING_FIELDS.map((f) => `- ${f.key}: ${heuristicMapping[f.key] ? `"${heuristicMapping[f.key]}"` : 'no confident match'}`).join(
    '\n'
  );

  return `Target fields:
${fieldLines}

Heuristic best guess (from matching column names alone — may be wrong or incomplete):
${guessLines}

CSV headers: ${JSON.stringify(headers)}

Sample rows:
${rowLines || '(none)'}`;
}

// Pulls the JSON object out of the model's reply even if it wrapped it in
// a code fence or added stray text despite instructions.
export function extractJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('No JSON object in model response.');
  return JSON.parse(text.slice(start, end + 1));
}

const AI_CONFIDENCE_VALUES = new Set(['high', 'medium', 'low']);

// Drops anything that isn't a real header or would reuse a header, so the
// frontend can trust the result. Every field always gets a confidence and a
// reason, even when the model left one or both out.
export function sanitizeFields(parsed, headers) {
  const headerSet = new Set(headers);
  const used = new Set();
  const fields = {};
  for (const { key } of MAPPING_FIELDS) {
    const entry = parsed?.fields?.[key] || {};
    const proposed = typeof entry.column === 'string' ? entry.column : null;
    let column = null;
    let rejected = false;
    if (proposed && headerSet.has(proposed) && !used.has(proposed)) {
      column = proposed;
      used.add(column);
    } else if (proposed) {
      rejected = true; // the model named a header that doesn't exist or is already taken
    }
    // A rejected column means the model's own confidence was about a claim we
    // just discarded, so it can't be trusted for the null we're reporting instead.
    const confidence = rejected ? 'low' : AI_CONFIDENCE_VALUES.has(entry.confidence) ? entry.confidence : column ? 'medium' : 'low';
    const reason = typeof entry.reason === 'string' && entry.reason.trim() ? entry.reason.trim().slice(0, 240) : '';
    fields[key] = { column, confidence, reason };
  }
  return { fields };
}

router.post('/infer-mapping', requireAnthropic, async (req, res) => {
  const { headers, sampleRows, heuristicMapping } = req.body || {};
  if (!Array.isArray(headers) || headers.length === 0 || !headers.every((h) => typeof h === 'string')) {
    return res.status(400).json({ error: 'Missing required field: headers (array of strings).' });
  }
  if (headers.length > 200) {
    return res.status(400).json({ error: 'Too many headers (max 200).' });
  }
  const rows = Array.isArray(sampleRows) ? sampleRows.slice(0, 5) : [];
  const guess = heuristicMapping && typeof heuristicMapping === 'object' ? heuristicMapping : {};

  try {
    const message = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 1500,
      system: MAPPING_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: buildMappingPrompt(headers, rows, guess) }],
    });

    const text = message.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('\n');

    let parsed;
    try {
      parsed = extractJson(text);
    } catch (err) {
      console.error('Could not parse mapping response:', text);
      return res.status(502).json({ error: `AI returned an unreadable mapping: ${err.message}` });
    }

    res.json(sanitizeFields(parsed, headers));
  } catch (err) {
    console.error('Anthropic API call failed:', err);
    res.status(502).json({ error: describeAnthropicError(err) });
  }
});

// ---------------------------------------------------------------------------
// POST /api/infer-value-mapping  { status: { values, guesses }, type: { values, guesses } }
// AI-confirm step for the status/type value normalization screen: given each
// raw value found in the file and the heuristic's keyword-based guess, the
// model confirms or corrects it and explains why in plain language.
// ---------------------------------------------------------------------------

const VALUE_MAPPING_SYSTEM_PROMPT = `You confirm or correct a heuristic normalization of raw status and type values from a CSV export of engineering tickets, mapping each raw value to one of a fixed set of normalized values.

Respond with ONLY a single JSON object — no prose, no markdown, no code fences, in exactly this shape:
{
  "status": { "<raw value>": { "value": "done" | "carried_over" | "dropped" | null, "confidence": "high" | "medium" | "low", "reason": "<one short sentence>" }, ... },
  "type": { "<raw value>": { "value": "feature" | "bug" | "tech_debt" | "other" | null, "confidence": "high" | "medium" | "low", "reason": "<one short sentence>" }, ... }
}

What the normalized status values mean:
- done: the ticket was finished/shipped/resolved and counts as completed work.
- carried_over: the ticket was not finished when the sprint or period ended (still in progress, blocked, reopened, etc.) and rolls into the next one.
- dropped: the ticket was cancelled, rejected, marked won't-do/won't-fix, or is a duplicate — closed, but not because the work got done.

What the normalized type values mean:
- feature: new functionality or user-facing work (story, enhancement, improvement).
- bug: a fix for something broken or not working as expected.
- tech_debt: refactoring, chores, cleanup, tooling or maintenance work with no new user-facing feature.
- other: anything that doesn't fit the above (e.g. a spike, research or an operational task).

Rules:
- Include every raw value given for "status" and for "type", using the exact raw value string as the key.
- You're given a heuristic best guess from keyword matching. Confirm it when it's right, correct it when it's wrong.
- "value" must be one of that field's listed normalized values, or null only if you genuinely cannot tell what it means.
- "confidence": "high" when the raw value's meaning is unambiguous, "medium" when it's a reasonable inference, "low" when you're largely guessing.
- "reason" is always required, one short plain-English sentence, e.g. "\\"Won't Fix\\" means the ticket was cancelled, not completed."`;

function buildValueMappingPrompt(statusValues, statusGuesses, typeValues, typeGuesses) {
  const section = (label, values, guesses) => {
    if (values.length === 0) return `${label} values: (none)`;
    const lines = values.map((v) => `- "${v}" (heuristic guess: ${guesses[v] || 'unsure'})`).join('\n');
    return `${label} values:\n${lines}`;
  };
  return `${section('Status', statusValues, statusGuesses)}\n\n${section('Type', typeValues, typeGuesses)}`;
}

export function sanitizeValueMapping(parsed, values, allowedValues) {
  const allowed = new Set(allowedValues);
  const result = {};
  for (const raw of values) {
    const entry = parsed?.[raw] || {};
    const proposed = typeof entry.value === 'string' ? entry.value : null;
    let value = null;
    let rejected = false;
    if (proposed && allowed.has(proposed)) {
      value = proposed;
    } else if (proposed) {
      rejected = true; // the model returned something outside the fixed set of normalized values
    }
    const confidence = rejected ? 'low' : AI_CONFIDENCE_VALUES.has(entry.confidence) ? entry.confidence : value ? 'medium' : 'low';
    const reason = typeof entry.reason === 'string' && entry.reason.trim() ? entry.reason.trim().slice(0, 240) : '';
    result[raw] = { value, confidence, reason };
  }
  return result;
}

router.post('/infer-value-mapping', requireAnthropic, async (req, res) => {
  const { status, type } = req.body || {};
  const asValues = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 300) : []);
  const asGuesses = (v) => (v && typeof v === 'object' ? v : {});

  const statusValues = asValues(status?.values);
  const typeValues = asValues(type?.values);
  if (statusValues.length === 0 && typeValues.length === 0) {
    return res.status(400).json({ error: 'Missing required field: status.values or type.values (array of strings).' });
  }
  const statusGuesses = asGuesses(status?.guesses);
  const typeGuesses = asGuesses(type?.guesses);

  try {
    const message = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 2000,
      system: VALUE_MAPPING_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: buildValueMappingPrompt(statusValues, statusGuesses, typeValues, typeGuesses) }],
    });

    const text = message.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('\n');

    let parsed;
    try {
      parsed = extractJson(text);
    } catch (err) {
      console.error('Could not parse value mapping response:', text);
      return res.status(502).json({ error: `AI returned an unreadable mapping: ${err.message}` });
    }

    res.json({
      status: sanitizeValueMapping(parsed?.status, statusValues, STATUS_VALUES),
      type: sanitizeValueMapping(parsed?.type, typeValues, TYPE_VALUES),
    });
  } catch (err) {
    console.error('Anthropic API call failed:', err);
    res.status(502).json({ error: describeAnthropicError(err) });
  }
});

export default router;
