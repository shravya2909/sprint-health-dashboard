// Label/tag patterns shared by the issue-tracker providers when inferring a
// ticket's type, so Linear labels and Azure DevOps tags classify alike.

export const BUG_PATTERN = /\b(bug|defect|incident|regression|hotfix)\b/i;
export const TECH_DEBT_PATTERN = /(tech[\s_-]*debt|refactor|chore|maintenance|cleanup)/i;
export const FEATURE_PATTERN = /\b(feature|enhancement|improvement|story)\b/i;
