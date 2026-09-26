import { useMemo, useRef, useState } from 'react';
import { fetchTeams, importSprintData, inferColumnMapping, inferValueMapping } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { parseCsvFile, pickMappedColumns, MAX_FILE_BYTES, MAX_ROWS } from '../../lib/csv';
import {
  CONFIDENCE,
  MAPPING_TIER,
  MATCH_SOURCE,
  SOURCE_CONFIDENCE,
  distinctValues,
  mergeAiFields,
  mergeAiValues,
  suggestColumns,
  suggestStatus,
  suggestType,
  suggestValues,
} from '../../lib/mapping';
import { FIELD_DEFS } from '../../lib/fields';
import { emptyTeamSetup, teamSetupError, toNewTeamsPayload } from '../../lib/teamSetup';

export const STEP = {
  UPLOAD: 'upload',
  CHOOSE: 'choose',
  INFERRING: 'inferring',
  COLUMNS: 'columns',
  INFERRING_VALUES: 'inferring_values',
  VALUES: 'values',
  DONE: 'done',
};

// Index for the progress indicator (Upload, Columns, Values, Done).
export const STEP_INDEX = { upload: 0, choose: 0, inferring: 1, columns: 1, inferring_values: 2, values: 2, done: 3 };

const initialFile = { name: '', headers: [], rows: [], malformedRows: 0 };
const initialColumns = { columnMap: {}, sources: {}, confidence: {}, explanations: {}, tier: null, aiError: '' };
const initialValues = {
  statusMap: {},
  typeMap: {},
  statusConfidence: {},
  typeConfidence: {},
  statusExplanations: {},
  typeExplanations: {},
  tier: null,
  aiError: '',
};

// Heuristic sources (name-matching or its post-failure fallback) don't carry
// their own confidence, so it's derived from the match type.
function confidenceFromSources(sources) {
  const confidence = {};
  for (const { key } of FIELD_DEFS) confidence[key] = SOURCE_CONFIDENCE[sources[key]] ?? CONFIDENCE.NONE;
  return confidence;
}

function fileProblem(file) {
  if (!file.name.toLowerCase().endsWith('.csv')) return 'That isn’t a .csv file. Export your tickets as CSV and try again.';
  if (file.size === 0) return 'This file is empty.';
  if (file.size > MAX_FILE_BYTES) {
    const mb = (n) => Math.round(n / (1024 * 1024));
    return `This file is ${mb(file.size)} MB; the limit is ${mb(MAX_FILE_BYTES)} MB. Split it and import the parts one after another.`;
  }
  return null;
}

// The CSV import as a state machine:
//   upload → choose method → (AI inference) → columns → (AI inference) → values → done
// Auto and manual both start from name matching (lib/mapping.js). Auto-map
// always sends that guess to the AI to confirm, correct or improve — for
// column mapping and again for status/type value normalization — so the
// heuristic is a fast first draft, not the final answer. "Map it myself"
// skips the AI and uses name matching alone.
export function useImportFlow() {
  const [step, setStep] = useState(STEP.UPLOAD);
  const [file, setFile] = useState(initialFile);
  const [fileError, setFileError] = useState('');
  const [parsing, setParsing] = useState(false);
  const [columns, setColumns] = useState(initialColumns);
  const [values, setValues] = useState(initialValues);
  const [teamSetups, setTeamSetups] = useState({});
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState(null);
  const [result, setResult] = useState(null);
  const inferAbort = useRef(null);

  // Existing teams decide how rows are grouped (scrum vs kanban) and which
  // teams need setting up. Refetched after every import, so "import another
  // file" knows about teams the last one created.
  const teamsReq = useApi(fetchTeams, [], { cacheKey: 'teams', refreshOn: 'data' });
  const existingTeams = teamsReq.data;
  const teamListUnavailable = Boolean(teamsReq.error && !teamsReq.data);

  const { columnMap } = columns;

  // Teams named in the file, matched to existing teams by name (the merge key).
  const teamsInFile = useMemo(() => {
    if (!columnMap.team) return [];
    const byName = new Map((existingTeams || []).map((t) => [t.name, t]));
    const names = new Set();
    for (const r of file.rows) {
      const name = (r[columnMap.team] ?? '').toString().trim();
      if (name) names.add(name);
    }
    return [...names].sort((a, b) => a.localeCompare(b)).map((name) => ({ name, existing: byName.get(name) || null }));
  }, [file.rows, columnMap.team, existingTeams]);

  const newTeamNames = teamsInFile.filter((t) => !t.existing).map((t) => t.name);
  const setupFor = (name) => teamSetups[name] || emptyTeamSetup();
  const teamsReady = (existingTeams !== null || teamListUnavailable) && newTeamNames.every((n) => !teamSetupError(setupFor(n)));
  const sprintTypesInFile = [...new Set(teamsInFile.map((t) => (t.existing ? t.existing.sprintType : setupFor(t.name).sprintType)).filter(Boolean))];
  const syncedTeamsInFile = teamsInFile.map((t) => t.existing).filter((t) => t?.syncProvider);

  const statusValues = useMemo(() => distinctValues(file.rows, columnMap.status), [file.rows, columnMap.status]);
  const typeValues = useMemo(() => distinctValues(file.rows, columnMap.type), [file.rows, columnMap.type]);

  async function handleFile(f) {
    const problem = fileProblem(f);
    if (problem) return setFileError(problem);
    setParsing(true);
    try {
      const parsed = await parseCsvFile(f);
      if (parsed.headers.length === 0) return setFileError("Couldn't find a header row in this CSV.");
      if (parsed.rows.length === 0) return setFileError('This CSV has a header row but no data rows.');
      if (parsed.rows.length > MAX_ROWS) {
        return setFileError(`This CSV has ${parsed.rows.length.toLocaleString()} rows; the limit is ${MAX_ROWS.toLocaleString()} per import. Split it into smaller files.`);
      }
      setFileError('');
      setFile({ name: f.name, headers: parsed.headers, rows: parsed.rows, malformedRows: parsed.malformedRows });
      setStep(STEP.CHOOSE);
    } catch {
      setFileError("Couldn't read this CSV. Check it opens in a spreadsheet app and try again.");
    } finally {
      setParsing(false);
    }
  }

  function chooseManual() {
    const named = suggestColumns(file.headers);
    setColumns({ ...initialColumns, columnMap: named.columnMap, sources: named.sources, confidence: confidenceFromSources(named.sources), tier: MAPPING_TIER.MANUAL });
    setStep(STEP.COLUMNS);
  }

  // Auto-map: the heuristic's guess is always sent to the AI, which confirms,
  // corrects or improves every field and explains each choice. If the AI call
  // fails, fall back to the heuristic's guess alone rather than blocking.
  async function chooseAuto() {
    const named = suggestColumns(file.headers);
    const controller = new AbortController();
    inferAbort.current = controller;
    setStep(STEP.INFERRING);
    try {
      const ai = await inferColumnMapping(file.headers, file.rows, named.columnMap, { signal: controller.signal });
      const merged = mergeAiFields(ai.fields);
      setColumns({ ...merged, tier: MAPPING_TIER.AI, aiError: '' });
    } catch (err) {
      if (err.name === 'AbortError') return;
      setColumns({
        ...initialColumns,
        columnMap: named.columnMap,
        sources: named.sources,
        confidence: confidenceFromSources(named.sources),
        tier: MAPPING_TIER.AI_FAILED,
        aiError: err.message,
      });
    }
    setStep(STEP.COLUMNS);
  }

  function cancelInference() {
    inferAbort.current?.abort();
    setStep(step === STEP.INFERRING_VALUES ? STEP.COLUMNS : STEP.CHOOSE);
  }

  function setColumn(field, header) {
    setColumns((prev) => ({
      ...prev,
      columnMap: { ...prev.columnMap, [field]: header },
      sources: { ...prev.sources, [field]: header ? MATCH_SOURCE.MANUAL : MATCH_SOURCE.NONE },
      confidence: { ...prev.confidence, [field]: header ? CONFIDENCE.MANUAL : CONFIDENCE.NONE },
      explanations: { ...prev.explanations, [field]: '' },
    }));
  }

  // Same AI-confirm step for status/type values: the keyword heuristic guesses
  // first, then the AI confirms, corrects and explains each raw value.
  async function goToValues() {
    const statusGuess = suggestValues(statusValues, suggestStatus);
    const typeGuess = suggestValues(typeValues, suggestType);
    setImportError(null);

    if (statusValues.length === 0 && typeValues.length === 0) {
      setValues(initialValues);
      setStep(STEP.VALUES);
      return;
    }

    const controller = new AbortController();
    inferAbort.current = controller;
    setStep(STEP.INFERRING_VALUES);
    try {
      const ai = await inferValueMapping(
        { statusValues, statusGuesses: statusGuess.valueMap, typeValues, typeGuesses: typeGuess.valueMap },
        { signal: controller.signal }
      );
      const status = mergeAiValues(statusValues, ai.status || {});
      const type = mergeAiValues(typeValues, ai.type || {});
      setValues({
        statusMap: status.valueMap,
        statusConfidence: status.confidence,
        statusExplanations: status.explanations,
        typeMap: type.valueMap,
        typeConfidence: type.confidence,
        typeExplanations: type.explanations,
        tier: MAPPING_TIER.AI,
        aiError: '',
      });
    } catch (err) {
      if (err.name === 'AbortError') return;
      setValues({
        ...initialValues,
        statusMap: statusGuess.valueMap,
        statusConfidence: statusGuess.confidence,
        typeMap: typeGuess.valueMap,
        typeConfidence: typeGuess.confidence,
        tier: MAPPING_TIER.AI_FAILED,
        aiError: err.message,
      });
    }
    setStep(STEP.VALUES);
  }

  const setValue = (kind) => (raw, value) =>
    setValues((prev) => ({
      ...prev,
      [`${kind}Map`]: { ...prev[`${kind}Map`], [raw]: value },
      [`${kind}Confidence`]: { ...prev[`${kind}Confidence`], [raw]: value ? CONFIDENCE.MANUAL : CONFIDENCE.NONE },
      [`${kind}Explanations`]: { ...prev[`${kind}Explanations`], [raw]: '' },
    }));

  async function runImport() {
    setImporting(true);
    setImportError(null);
    try {
      const res = await importSprintData({
        rows: pickMappedColumns(file.rows, columnMap),
        columnMap,
        statusMap: values.statusMap,
        typeMap: values.typeMap,
        newTeams: toNewTeamsPayload(Object.fromEntries(newTeamNames.map((n) => [n, setupFor(n)])), newTeamNames),
      });
      setResult(res);
      setStep(STEP.DONE);
    } catch (err) {
      setImportError(err);
    } finally {
      setImporting(false);
    }
  }

  function reset() {
    inferAbort.current?.abort();
    setStep(STEP.UPLOAD);
    setFile(initialFile);
    setFileError('');
    setColumns(initialColumns);
    setValues(initialValues);
    setTeamSetups({});
    setImportError(null);
    setResult(null);
  }

  return {
    step,
    setStep,
    file,
    fileError,
    parsing,
    columns,
    values,
    result,
    importing,
    importError,
    existingTeams: existingTeams || [],
    teamListUnavailable,
    teamsInFile,
    teamSetups,
    setTeamSetup: (name, setup) => setTeamSetups((prev) => ({ ...prev, [name]: setup })),
    teamsReady,
    sprintTypesInFile,
    syncedTeamsInFile,
    statusValues,
    typeValues,
    handleFile,
    chooseAuto,
    chooseManual,
    cancelInference,
    setColumn,
    goToValues,
    setStatusValue: setValue('status'),
    setTypeValue: setValue('type'),
    runImport,
    reset,
  };
}
