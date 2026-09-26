// CSV mapping suggestions: which header feeds which field (by name, no API
// call), and which normalized status/type each raw value means. Both the
// auto-map and the "map it myself" flows start from these; auto-map then
// always sends the guess to the AI (api.inferColumnMapping /
// api.inferValueMapping) to confirm, correct or improve it.

import { FIELD_DEFS } from './fields.js';

// How sure a suggestion is, shown in the review UI.
//   high   — exact name / clear keyword, or the AI is confident (green)
//   medium — fuzzy match, or the AI has a reasonable guess (amber)
//   low    — the AI is largely guessing (orange): worth a close look
//   manual — chosen by the user
//   none   — nothing matched
export const CONFIDENCE = { HIGH: 'high', MEDIUM: 'medium', LOW: 'low', MANUAL: 'manual', NONE: 'none' };

// How a field's column was chosen.
export const MATCH_SOURCE = { EXACT: 'exact', FUZZY: 'fuzzy', AI: 'ai', MANUAL: 'manual', NONE: 'none' };

// Which tier produced the column suggestions. AI is the primary path for
// auto-map (it always confirms/corrects the heuristic's guess); AI_FAILED is
// the fallback when that call fails, and MANUAL is "map it myself" (name
// matching only, nothing sent to AI).
export const MAPPING_TIER = { AI: 'ai', AI_FAILED: 'ai_failed', MANUAL: 'manual' };

export const SOURCE_CONFIDENCE = {
  [MATCH_SOURCE.EXACT]: CONFIDENCE.HIGH,
  [MATCH_SOURCE.FUZZY]: CONFIDENCE.MEDIUM,
  [MATCH_SOURCE.AI]: CONFIDENCE.MEDIUM,
  [MATCH_SOURCE.MANUAL]: CONFIDENCE.MANUAL,
  [MATCH_SOURCE.NONE]: CONFIDENCE.NONE,
};

// Converts the AI's own high/medium/low confidence (it judges each mapping
// itself, given the heuristic's guess and the sample data) to the same scale
// the review screen already uses for everything else.
const AI_LEVEL_TO_CONFIDENCE = { high: CONFIDENCE.HIGH, medium: CONFIDENCE.MEDIUM, low: CONFIDENCE.LOW };
export const confidenceFromAiLevel = (level) => AI_LEVEL_TO_CONFIDENCE[level] || CONFIDENCE.LOW;

// ---------------------------------------------------------------------------
// Columns
// ---------------------------------------------------------------------------

export const FIELD_ALIASES = {
  team: ['team', 'team name', 'squad', 'group'],
  sprint: ['sprint', 'sprint name', 'iteration', 'cycle'],
  ticket_id: ['ticket', 'ticket id', 'issue', 'issue key', 'issue id', 'key', 'id'],
  story_points: ['points', 'story points', 'estimate', 'sp'],
  status: ['status', 'state'],
  type: ['type', 'issue type', 'work item type', 'category'],
  assignee: ['assignee', 'owner', 'assigned to'],
  date_completed: ['completed', 'date completed', 'completed date', 'resolved', 'resolved date', 'resolution date', 'done date', 'closed date'],
};

// A match at or above this score is trusted without asking the AI.
const CONFIDENT_THRESHOLD = 0.8;
// Below this, a header isn't even offered.
const SUGGEST_THRESHOLD = 0.6;

// Case-insensitive, ignoring spaces, underscores and hyphens.
export const normalizeHeader = (s) => (s ?? '').toString().toLowerCase().replace(/[\s_-]+/g, '');

const tokenize = (s) =>
  (s ?? '')
    .toString()
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

function bigrams(s) {
  const out = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out;
}

// Sørensen–Dice coefficient over character bigrams, 0..1.
function diceSimilarity(a, b) {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const counts = new Map();
  for (const g of bigrams(b)) counts.set(g, (counts.get(g) || 0) + 1);
  let overlap = 0;
  for (const g of bigrams(a)) {
    const n = counts.get(g);
    if (n) {
      overlap++;
      counts.set(g, n - 1);
    }
  }
  return (2 * overlap) / (a.length - 1 + b.length - 1);
}

// 1.0 exact (after normalization); 0.75..0.95 when every alias word appears in
// the header ("Sprint Name" vs "sprint"); otherwise string similarity.
function scoreAgainstAlias(header, alias) {
  const h = normalizeHeader(header);
  const a = normalizeHeader(alias);
  if (!h || !a) return 0;
  if (h === a) return 1;
  const headerTokens = tokenize(header);
  if (tokenize(alias).every((t) => headerTokens.includes(t))) {
    // "id" and "sp" appear inside too many unrelated headers to trust on containment.
    if (a.length <= 2) return 0.65;
    return 0.75 + 0.2 * (a.length / h.length);
  }
  return diceSimilarity(h, a);
}

export function scoreHeaderForField(header, fieldKey) {
  return (FIELD_ALIASES[fieldKey] || []).reduce((best, alias) => Math.max(best, scoreAgainstAlias(header, alias)), 0);
}

// Best one-to-one assignment of headers to fields, by name alone.
// -> { columnMap: { field: header }, sources: { field: MATCH_SOURCE }, allRequiredConfident }
export function suggestColumns(headers) {
  const candidates = [];
  for (const field of FIELD_DEFS) {
    for (const header of headers) {
      const score = scoreHeaderForField(header, field.key);
      if (score >= SUGGEST_THRESHOLD) candidates.push({ field: field.key, header, score });
    }
  }
  // Greedy: the strongest pairs claim their header first, so an exact "Key"
  // match for ticket_id beats a weak "Sprint ID" containment match.
  candidates.sort((x, y) => y.score - x.score);
  const columnMap = {};
  const scores = {};
  const used = new Set();
  for (const { field, header, score } of candidates) {
    if (columnMap[field] || used.has(header)) continue;
    columnMap[field] = header;
    scores[field] = score;
    used.add(header);
  }

  const sources = {};
  for (const { key } of FIELD_DEFS) {
    const score = scores[key];
    sources[key] = score === undefined ? MATCH_SOURCE.NONE : score === 1 ? MATCH_SOURCE.EXACT : MATCH_SOURCE.FUZZY;
  }
  // Only always-required fields count: Sprint / Date Completed depend on the
  // teams' ways of working, which the review step checks later.
  const allRequiredConfident = FIELD_DEFS.filter((f) => f.required).every((f) => (scores[f.key] ?? 0) >= CONFIDENT_THRESHOLD);
  return { columnMap, sources, allRequiredConfident };
}

// Turns the AI's per-field confirm-or-correct response into what the review
// screen needs. The AI was given the heuristic's guess plus the sample data
// and asked to make the final call, so its column choice is authoritative
// here — this just validates it (a column can't be claimed twice) and carries
// its confidence and plain-English reason through.
// aiFields: { field: { column: header | null, confidence: 'high'|'medium'|'low', reason } }
export function mergeAiFields(aiFields) {
  const columnMap = {};
  const sources = {};
  const confidence = {};
  const explanations = {};
  const used = new Set();
  for (const { key } of FIELD_DEFS) {
    const entry = aiFields[key] || {};
    if (entry.column && !used.has(entry.column)) {
      columnMap[key] = entry.column;
      used.add(entry.column);
      sources[key] = MATCH_SOURCE.AI;
    } else {
      sources[key] = MATCH_SOURCE.NONE;
    }
    confidence[key] = confidenceFromAiLevel(entry.confidence);
    explanations[key] = entry.reason || '';
  }
  return { columnMap, sources, confidence, explanations };
}

// Same idea for the status/type value-normalization AI-confirm step.
// aiMap: { rawValue: { value: normalized | null, confidence, reason } }
export function mergeAiValues(rawValues, aiMap) {
  const valueMap = {};
  const confidence = {};
  const explanations = {};
  for (const raw of rawValues) {
    const entry = aiMap[raw] || {};
    valueMap[raw] = entry.value || '';
    confidence[raw] = confidenceFromAiLevel(entry.confidence);
    explanations[raw] = entry.reason || '';
  }
  return { valueMap, confidence, explanations };
}

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------

// Distinct non-empty values of one column, sorted.
export function distinctValues(rows, column) {
  if (!column) return [];
  const seen = new Set();
  for (const row of rows) {
    const val = (row[column] ?? '').toString().trim();
    if (val) seen.add(val);
  }
  return [...seen].sort((a, b) => a.localeCompare(b));
}

// First matching rule wins, so order matters.
const STATUS_RULES = [
  // "Not Done", "Unresolved": unfinished, whatever else the text says.
  { value: 'carried_over', level: CONFIDENCE.HIGH, pattern: /\b(not[\s-]+(done|complete|completed|resolved|started)|unresolved|incomplete)\b/ },
  // Before "done": Jira's "Closed (Won't Do)" is a closed ticket that was dropped.
  { value: 'dropped', level: CONFIDENCE.HIGH, pattern: /(cancel|\bdrop|won'?t\s*(do|fix)|\bwontfix\b|\breject|\babandon|\bduplicate\b|\bobsolete\b)/ },
  { value: 'done', level: CONFIDENCE.HIGH, pattern: /\b(done|closed|resolved|complete|completed|shipped|released|merged|finished|fixed|accepted)\b/ },
  { value: 'carried_over', level: CONFIDENCE.HIGH, pattern: /(progress|carried|carry|roll(ed)?[\s-]?over|rollover|spill)/ },
  // Plausibly unfinished, but worth a look.
  { value: 'carried_over', level: CONFIDENCE.MEDIUM, pattern: /(block|review|\bopen\b|to\s*do|backlog|wip|reopen|pending|testing|\bqa\b|active|new)/ },
];

const TYPE_RULES = [
  { value: 'bug', level: CONFIDENCE.HIGH, pattern: /\b(bugs?|defects?|hotfix|incident|regression)\b/ },
  { value: 'tech_debt', level: CONFIDENCE.HIGH, pattern: /(tech[\s_-]*debt|techdebt)/ },
  { value: 'feature', level: CONFIDENCE.HIGH, pattern: /\b(features?|stor(y|ies)|user stor(y|ies)|enhancements?|improvements?)\b/ },
  { value: 'tech_debt', level: CONFIDENCE.MEDIUM, pattern: /(refactor|chore|maint|cleanup|tooling|upgrade)/ },
  { value: 'feature', level: CONFIDENCE.MEDIUM, pattern: /\b(epic|initiative)\b/ },
  // Task, spike, research…: real work that isn't one of the named types.
  { value: 'other', level: CONFIDENCE.MEDIUM, pattern: /\S/ },
];

function suggest(raw, rules) {
  const v = raw.trim().toLowerCase();
  const rule = rules.find((r) => r.pattern.test(v));
  return rule ? { value: rule.value, confidence: rule.level } : { value: '', confidence: CONFIDENCE.NONE };
}

export const suggestStatus = (raw) => suggest(raw, STATUS_RULES);
export const suggestType = (raw) => suggest(raw, TYPE_RULES);

// Plain-language meaning of each normalized value, for the mapping screen's
// info icon — someone unfamiliar with sprint terminology won't guess what
// "carried over" means for a ticket.
export const STATUS_VALUE_EXPLANATIONS = {
  done: 'This ticket was finished. It counts toward the sprint’s completed points.',
  carried_over: 'This ticket wasn’t finished when the sprint ended, so it rolls into the next one. A team with a lot of carryover is chronically overcommitting.',
  dropped: 'This ticket was cancelled, rejected, or marked "won’t do" — closed, but not because the work got done. It doesn’t count as completed or carried over.',
};

export const TYPE_VALUE_EXPLANATIONS = {
  feature: 'New functionality or user-facing work — a new capability, story or improvement.',
  bug: 'A fix for something that was broken or not working as expected.',
  tech_debt: 'Work to improve code quality, refactor, or clean up shortcuts taken earlier — no new user-facing feature.',
  other: 'Work that doesn’t fit neatly into feature, bug or tech debt — e.g. a research spike or an operational task.',
};

// { valueMap: { raw: normalized }, confidence: { raw: CONFIDENCE } }
export function suggestValues(rawValues, suggestOne) {
  const valueMap = {};
  const confidence = {};
  for (const raw of rawValues) {
    const s = suggestOne(raw);
    valueMap[raw] = s.value;
    confidence[raw] = s.confidence;
  }
  return { valueMap, confidence };
}
