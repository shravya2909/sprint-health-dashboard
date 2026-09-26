import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractJson, sanitizeFields, sanitizeValueMapping } from './ai.js';

const HEADERS = ['Team', 'Issue Key', 'Points', 'State'];

test('extractJson finds the object even with prose or a code fence around it', () => {
  assert.deepEqual(extractJson('{"a":1}'), { a: 1 });
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('Sure, here you go:\n{"a":1}\nHope that helps!'), { a: 1 });
  assert.throws(() => extractJson('no object here'));
});

test('sanitizeFields keeps a column only if it is a real, unclaimed header', () => {
  const parsed = {
    fields: {
      team: { column: 'Team', confidence: 'high', reason: 'Exact name match.' },
      ticket_id: { column: 'Issue Key', confidence: 'high', reason: 'Looks like a ticket key.' },
      story_points: { column: 'Points', confidence: 'medium', reason: 'Numeric column.' },
      // Two fields claiming the same header: only the first should win.
      status: { column: 'State', confidence: 'high', reason: 'Workflow state.' },
      type: { column: 'State', confidence: 'high', reason: 'Also plausible.' },
      // Not a real header.
      assignee: { column: 'Owner', confidence: 'high', reason: 'Made up.' },
      date_completed: { column: null, confidence: 'low', reason: 'No date column in this file.' },
    },
  };
  const { fields } = sanitizeFields(parsed, HEADERS);

  assert.equal(fields.team.column, 'Team');
  assert.equal(fields.status.column, 'State');
  assert.equal(fields.type.column, null); // 'State' was already claimed by status
  // The model said "high" for both, but once its claim is discarded (column
  // taken / not a real header), that confidence no longer applies.
  assert.equal(fields.type.confidence, 'low');
  assert.equal(fields.assignee.column, null); // 'Owner' isn't a header in this file
  assert.equal(fields.assignee.confidence, 'low');
  assert.equal(fields.date_completed.reason, 'No date column in this file.');
  // sprint wasn't in the model's response at all, but every target field must
  // still come back with a shape the review screen can render.
  assert.deepEqual(fields.sprint, { column: null, confidence: 'low', reason: '' });
});

test('sanitizeFields falls back to a safe confidence and empty reason on bad input', () => {
  const { fields } = sanitizeFields({ fields: { team: { column: 'Team', confidence: 'extremely sure' } } }, HEADERS);
  assert.equal(fields.team.column, 'Team');
  assert.equal(fields.team.confidence, 'medium'); // matched a column, so not the "low" no-match default
  assert.equal(fields.team.reason, '');

  const { fields: empty } = sanitizeFields({}, HEADERS);
  for (const key of ['team', 'sprint', 'ticket_id', 'story_points', 'status', 'type', 'assignee', 'date_completed']) {
    assert.deepEqual(empty[key], { column: null, confidence: 'low', reason: '' });
  }
});

test('sanitizeValueMapping only accepts one of the allowed normalized values', () => {
  const parsed = {
    Done: { value: 'done', confidence: 'high', reason: 'Finished.' },
    "Won't Fix": { value: 'dropped', confidence: 'high', reason: 'Cancelled, not completed.' },
    Doing: { value: 'not_a_real_value', confidence: 'high', reason: 'Bad value from the model.' },
  };
  const result = sanitizeValueMapping(parsed, ['Done', "Won't Fix", 'Doing', 'Untouched'], ['done', 'carried_over', 'dropped']);

  assert.equal(result.Done.value, 'done');
  assert.equal(result["Won't Fix"].value, 'dropped');
  assert.equal(result.Doing.value, null); // rejected: not one of the allowed values
  assert.equal(result.Doing.confidence, 'low'); // no accepted value -> low, not whatever the model said
  // A raw value the model never mentioned still gets a full, safe shape.
  assert.deepEqual(result.Untouched, { value: null, confidence: 'low', reason: '' });
});
