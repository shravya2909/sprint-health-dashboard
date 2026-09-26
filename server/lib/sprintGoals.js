import { ValidationError } from './records.js';

export const GOAL_STATUSES = ['met', 'partially_met', 'not_met'];
export const MAX_GOAL_LENGTH = 1000;

const EDITABLE_FIELDS = ['sprintGoal', 'goalMet'];

// Validates a PATCH /api/sprints/:sprintId body and returns the Prisma update
// data. Only the fields present in the body are changed:
//   sprintGoal: string | null   — blank strings clear the goal
//   goalMet:    'met' | 'partially_met' | 'not_met' | null (null = not assessed)
export function validateSprintPatch(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
  const unknown = Object.keys(body).filter((k) => !EDITABLE_FIELDS.includes(k));
  if (unknown.length > 0) {
    throw new ValidationError(`Unknown field(s): ${unknown.join(', ')}. Editable fields: ${EDITABLE_FIELDS.join(', ')}.`);
  }
  if (!EDITABLE_FIELDS.some((k) => k in body)) {
    throw new ValidationError(`Nothing to update. Send at least one of: ${EDITABLE_FIELDS.join(', ')}.`);
  }

  const data = {};
  if ('sprintGoal' in body) {
    const { sprintGoal } = body;
    if (sprintGoal !== null && typeof sprintGoal !== 'string') {
      throw new ValidationError('sprintGoal must be a string or null.');
    }
    const trimmed = sprintGoal?.trim() ?? '';
    if (trimmed.length > MAX_GOAL_LENGTH) {
      throw new ValidationError(`sprintGoal is too long (max ${MAX_GOAL_LENGTH} characters).`);
    }
    data.sprintGoal = trimmed || null;
  }
  if ('goalMet' in body) {
    const { goalMet } = body;
    if (goalMet !== null && !GOAL_STATUSES.includes(goalMet)) {
      throw new ValidationError(`goalMet must be one of ${GOAL_STATUSES.join(', ')}, or null.`);
    }
    data.goalMet = goalMet;
  }
  return data;
}
