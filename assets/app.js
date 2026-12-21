import { APP_VERSION, EXAMPLE_CASE, FIELD_DEFINITIONS, SECTION_LABEL_KEYS } from './modules/config.js';
import { mountExtractorPanel } from './cmo-ds/cmo-extractor-panel.js';
import { adapter as extractorAdapter, withCase } from './extractor/adapter.js';
import { createEmptyField } from './modules/case-model.js';
import { evaluateCase } from './modules/cmo-engine.js';
import { reviewSummary, sanitizeImportedRecord, scoringView } from './modules/review-gate.js';
import { createReport, reportToText, reportToHtml } from './cmo-ds/cmo-report.js';
import { reportToPdf } from './cmo-ds/cmo-pdf.js';
import { copyText, download, guardUnsaved, printHtml, safeFilename, toast } from './cmo-ds/cmo-flow.js';
import { buildReportInput, toolVersion } from './modules/report-adapter.js';
import {
  applyImportedRecord,
  createDefaultState,
  duplicateCurrentCase,
  hasCaseData,
  loadState,
  markCaseClean,
  parseCsvImport,
  parseJsonImport,
  resetCase,
  saveState,
  setInterventionStatus,
  setNewCaseModal,
  setPlan,
  setOverride,
  setSavedCases,
  setWizardMode,
  setWizardStage,
  updateClinician,
  updateField,
  updateNarrative,
  updatePatientLabel,
  updateSavedCasesFilters,
  updateUi
} from './modules/data-layer.js';
import { buildSavedCaseRecord, createCaseId, hydrateStateFromSavedCase } from './modules/case-model.js';
import {
  deleteSavedCase,
  getCaseStorageMode,
  getSavedCase,
  initializeCaseStorage,
  listSavedCases,
  upsertSavedCase
} from './modules/case-storage.js';
import {
  buildCsvExport,
  buildStructuredReport,
  downloadBlob
} from './modules/export-layer.js';
import { loadLocale, t } from './modules/i18n.js';
import { renderApp } from './modules/ui.js';

let state = createDefaultState();

function recomputeAnalysis() {
  state.patientCase.toolVersion = APP_VERSION;
  state.patientCase.version = APP_VERSION;
  state.patientCase.language = state.locale;
  // El motor puntúa solo lo confirmado por el profesional (ver modules/review-gate.js).
  state.analysis = evaluateCase(scoringView(state.patientCase), t);
  state.analysis.review = reviewSummary(state.patientCase, state.analysis);
}

function render() {
  renderApp(state);
  bindEvents();
}

function persistAndRender() {
  recomputeAnalysis();
  state = saveState(state);
  render();
}

function renderOnly() {
  recomputeAnalysis();
  render();
}

async function refreshSavedCases(error = null) {
  try {
    const items = await listSavedCases();
    state = setSavedCases(state, items, getCaseStorageMode(), error);
  } catch (storageError) {
    state = setSavedCases(state, [], getCaseStorageMode(), storageError.message);
  }
}

function applyFieldUpdate(fieldId, value, source = 'manual', status = 'confirmed', evidence = t('common.clinicianEntered')) {
  state = updateField(state, fieldId, {
    value,
    source,
    status,
    evidence,
    clinicianConfirmed: source === 'manual' || status === 'confirmed'
  });
}

function handleManualChange(event) {
  const fieldId = event.target.dataset.fieldId;
  if (!fieldId) return;
  applyFieldUpdate(fieldId, event.target.value || '', 'manual', event.target.value ? 'confirmed' : 'missing', event.target.value ? t('common.clinicianConfirmed') : '');
  persistAndRender();
}

function goToStage(stageId) {
  state = setWizardStage(state, stageId);
  state = saveState(state);
  render();
}

function chooseMode(mode) {
  state = setWizardMode(state, mode);
  goToStage(mode === 'manual' ? 'review' : 'narrative');
}

function handlePatientLabelChange(event) {
  state = updatePatientLabel(state, event.target.value.trim());
  persistAndRender();
}

function handleGateAction(event) {
  const { fieldId, gateAction } = event.currentTarget.dataset;
  if (!state.patientCase.fields[fieldId]) return;
  if (gateAction === 'confirm') {
    state = updateField(state, fieldId, { clinicianConfirmed: true, status: 'confirmed' });
    toast(t('gate.confirmedToast'));
  } else {
    state = updateField(state, fieldId, { value: '', status: 'missing', source: 'manual', evidence: '', suggestedValue: '', needsReview: false, clinicianConfirmed: false });
    toast(t('gate.discardedToast'));
  }
  persistAndRender();
}

function handleLoadExample() {
  // El ejemplo (ficticio) se coloca en el cuadro del panel; el texto no se guarda en el estado.
  const box = document.querySelector('#extractorPanel .cmo-xp__text');
  if (box) { box.value = EXAMPLE_CASE.narrative; box.focus(); }
}

let extractorPanel = null;
function mountAssistant() {
  const host = document.getElementById('extractorPanel');
  if (!host) { extractorPanel = null; return; }
  const labelled = { ...extractorAdapter, variables: extractorAdapter.variables.map((v) => ({ ...v, label: t(`fields.${v.id}`) })) };
  const def = (id) => FIELD_DEFINITIONS.find((f) => f.id === id);
  const confirmedValue = (id) => { const f = state.patientCase.fields[id]; return f && f.value && (f.clinicianConfirmed || f.source === 'manual') ? f.value : ''; };
  const write = (id, payload) => { state = updateField(state, id, payload); recomputeAnalysis(); state = saveState(state); };
  extractorPanel = mountExtractorPanel(host, {
    adapter: labelled, uncertaintyAdapter: () => withCase(evaluateCase),
    referenceDate: () => new Date().toISOString().slice(0, 10),
    dimensionLabels: Object.fromEntries(Object.entries(SECTION_LABEL_KEYS).map(([k, key]) => [k, t(key)])),
    optionsOf: (id) => { const d = def(id); return d ? { type: 'choice', options: d.optionKeys.map((k) => ({ value: k, label: t(d.optionLabelKeys[k]) })) } : null; },
    get: confirmedValue,
    // Sin render(): volver a dibujar la etapa destruiría el panel y sus decisiones.
    set: (id, value) => { const d = def(id); if (!d || !d.optionKeys.includes(value)) return { ok: false, message: 'Valor no válido para esta variable.' }; write(id, { value, status: 'confirmed', source: 'ai', clinicianConfirmed: true }); return { ok: true }; },
    clear: (id) => write(id, { ...createEmptyField(), updatedAt: null }),
    snapshot: (id) => ({ ...state.patientCase.fields[id] }),
    restore: (id, snap) => write(id, snap && snap.value ? snap : { ...createEmptyField() }),
    confirmed: () => Object.fromEntries(FIELD_DEFINITIONS.map((d) => [d.id, confirmedValue(d.id)]).filter(([, v]) => v)),
  });
}

function handleImport() {
  const importType = document.getElementById('importType').value;
  const raw = document.getElementById('importInput').value.trim();
  if (!raw) {
    toast(t('inputs.importEmpty'), { type: 'warn' });
    return;
  }
  try {
    const record = importType === 'json' ? parseJsonImport(raw) : parseCsvImport(raw);
    const { clean, rejected } = sanitizeImportedRecord(record);
    if (!Object.keys(clean).length) {
      toast(`${t('inputs.importError')}: ${t('gate.importNothingValid')}`, { type: 'error' });
      return;
    }
    state = applyImportedRecord(state, clean, 'import');
    state = updateUi(state, { importType });
    persistAndRender();
    toast(rejected.length ? t('gate.importRejected', { count: rejected.length, fields: rejected.join(', ') }) : t('gate.importOk'), { type: rejected.length ? 'warn' : 'info' });
  } catch (error) {
    toast(`${t('inputs.importError')}: ${error instanceof SyntaxError ? t('gate.importNotJson') : error.message}`, { type: 'error' });
  }
}

function handleOverride() {
  state = setOverride(state, {
    enabled: document.getElementById('overrideEnabled').checked,
    level: document.getElementById('overrideLevel').value,
    reason: document.getElementById('overrideReason').value.trim()
  });
  persistAndRender();
}

function handleClinicianUpdate() {
  state = updateClinician(state, {
    name: document.getElementById('clinicianName').value,
    center: document.getElementById('centerName').value
  });
  persistAndRender();
}

function handleImportTypeChange(event) {
  state = updateUi(state, { importType: event.target.value });
  persistAndRender();
}

function closeNewCaseModal(shouldPersist = false) {
  state = setNewCaseModal(state, false);
  if (shouldPersist) {
    persistAndRender();
    return;
  }
  renderOnly();
}

async function saveCurrentCase({ asNew = false, forceUpdate = false } = {}) {
  const existingSavedCase = state.savedCases.items.find((item) => item.caseId === state.patientCase.caseId);

  if (forceUpdate && !existingSavedCase) {
    toast(t('savedCases.updateMissing'));
    return;
  }

  if (asNew) {
    state = duplicateCurrentCase(state);
    if (!state.patientCase.pseudonymizedPatientLabel) {
      state.patientCase.pseudonymizedPatientLabel = t('savedCases.copyLabel', { caseId: state.patientCase.caseId });
    }
  }

  recomputeAnalysis();
  const record = buildSavedCaseRecord(state);
  await upsertSavedCase(record);
  state = markCaseClean(state);
  state = saveState(state);
  await refreshSavedCases();
  render();
  toast(existingSavedCase && !asNew ? t('savedCases.updatedMessage', { caseId: record.caseId }) : t('savedCases.savedMessage', { caseId: record.caseId }));
}

async function startFreshCase(shouldSaveCurrentCase) {
  let savedCaseId = null;

  if (shouldSaveCurrentCase && hasCaseData(state.patientCase)) {
    await saveCurrentCase();
    savedCaseId = state.patientCase.caseId;
  }

  state = resetCase(state);
  state = markCaseClean(state);
  state = saveState(state);
  await refreshSavedCases();
  render();

  if (savedCaseId) {
    toast(t('newCase.savedMessage', { id: savedCaseId }));
  }
}

function handleNewCaseClick() {
  if (state.ui.unsavedChanges && hasCaseData(state.patientCase)) {
    state = setNewCaseModal(state, true);
    renderOnly();
    return;
  }

  startFreshCase(false);
}

// Informe único (cmo-report/1): el texto, la copia, la impresión y el PDF se generan de la misma estructura y en el idioma de la interfaz.
const currentReport = () => createReport(buildReportInput(state, state.analysis, t, { version: toolVersion() }));
const reportFile = (ext) => `${safeFilename('cmo-vih', state.patientCase.pseudonymizedPatientLabel || 'caso', state.patientCase.caseId)}.${ext}`;

function exportSummary() {
  if (!state.analysis) return;
  download(reportFile('txt'), reportToText(currentReport()));
  toast(t('exports.textDone'));
}

function exportPdf() {
  if (!state.analysis) return;
  download(reportFile('pdf'), reportToPdf(currentReport()), 'application/pdf');
  toast(t('exports.pdfDone'));
}

async function copyToClinicalRecord() {
  if (!state.analysis) return;
  const ok = await copyText(reportToText(currentReport()));
  toast(ok ? t('exports.copySuccess') : t('exports.copyError'), { type: ok ? 'info' : 'error' });
}

function exportJson() {
  if (!state.analysis) return;
  downloadBlob(`cmo-vih-${state.patientCase.caseId}.json`, JSON.stringify(buildStructuredReport(state, state.analysis, t), null, 2), 'application/json;charset=utf-8');
}

function exportCsv() {
  if (!state.analysis) return;
  downloadBlob('cmo-vih-research.csv', buildCsvExport(state, state.analysis), 'text/csv;charset=utf-8');
}

function printReport() {
  if (!state.analysis) return;
  const report = currentReport();
  printHtml(reportToHtml(report), report.title, state.locale);
}

function handleInterventionStatus(event) {
  state = setInterventionStatus(state, event.target.dataset.interventionId, event.target.value);
  persistAndRender();
}

function handlePlanChange(event) {
  // Sin volver a dibujar: el re-render quitaría el foco del campo.
  state = setPlan(state, { [event.target.id === 'planNextReview' ? 'nextReview' : 'notes']: event.target.value });
  state = saveState(state);
}

async function handleSavedCaseAction(event) {
  const button = event.target.closest('[data-saved-case-action]');
  if (!button) return;

  const action = button.dataset.savedCaseAction;
  const caseId = button.dataset.caseId;
  if (!caseId) return;

  if (action === 'delete') {
    if (!window.confirm(t('savedCases.confirmDelete', { caseId }))) {
      return;
    }
    await deleteSavedCase(caseId);
    await refreshSavedCases();
    if (state.patientCase.caseId === caseId) {
      state = resetCase(state);
      state = markCaseClean(state);
      state = saveState(state);
    }
    render();
    return;
  }

  const record = await getSavedCase(caseId);
  if (!record) {
    toast(t('savedCases.notFound', { caseId }));
    return;
  }

  if (action === 'open') {
    if (record.language && record.language !== state.locale) {
      await loadLocale(record.language);
    }
    state = hydrateStateFromSavedCase(state, record);
    state = setWizardMode(state, record.inputSource === 'text' ? 'ai' : 'manual');
    state = setWizardStage(state, 'stratify');
    recomputeAnalysis();
    state = markCaseClean(state);
    state = saveState(state);
    await refreshSavedCases();
    render();
    return;
  }

  if (action === 'duplicate') {
    const duplicateTimestamp = new Date().toISOString();
    const duplicateRecord = {
      ...record,
      caseId: createCaseId(),
      createdAt: duplicateTimestamp,
      updatedAt: duplicateTimestamp,
      pseudonymizedPatientLabel: record.pseudonymizedPatientLabel
        ? `${record.pseudonymizedPatientLabel} (${t('savedCases.copySuffix')})`
        : t('savedCases.copyLabel', { caseId: record.caseId }),
      analysis: record.analysis ? {
        ...record.analysis,
        traceability: {
          ...record.analysis.traceability,
          timestamp: duplicateTimestamp,
          version: APP_VERSION
        }
      } : null,
      traceability: {
        ...record.traceability,
        createdAt: duplicateTimestamp,
        updatedAt: duplicateTimestamp
      }
    };
    await upsertSavedCase(duplicateRecord);
    await refreshSavedCases();
    render();
    toast(t('savedCases.duplicatedMessage', { caseId: duplicateRecord.caseId }));
    return;
  }

  if (action === 'export') {
    downloadBlob(`cmo-vih-saved-case-${record.caseId}.json`, JSON.stringify(record, null, 2), 'application/json;charset=utf-8');
  }
}

function handleSavedCasesFilterChange() {
  state = updateSavedCasesFilters(state, {
    caseId: document.getElementById('savedCaseIdSearch')?.value || '',
    patientLabel: document.getElementById('savedPatientSearch')?.value || '',
    sortBy: document.getElementById('savedCasesSort')?.value || 'updatedDesc'
  });
  state = saveState(state);
  render();
}

function bindEvents() {
  document.querySelectorAll('.manual-select').forEach((element) => element.addEventListener('change', handleManualChange));
  document.getElementById('patientLabel')?.addEventListener('change', handlePatientLabelChange);
  mountAssistant();
  document.getElementById('continueToReviewBtn')?.addEventListener('click', () => goToStage('review'));
  document.getElementById('loadExampleBtn')?.addEventListener('click', handleLoadExample);
  document.getElementById('importBtn')?.addEventListener('click', handleImport);
  document.getElementById('importType')?.addEventListener('change', handleImportTypeChange);
  document.getElementById('recalculateBtn')?.addEventListener('click', handleOverride);
  document.getElementById('overrideEnabled')?.addEventListener('change', handleOverride);
  document.getElementById('overrideLevel')?.addEventListener('change', handleOverride);
  document.getElementById('overrideReason')?.addEventListener('change', handleOverride);
  document.getElementById('clinicianName')?.addEventListener('change', handleClinicianUpdate);
  document.getElementById('centerName')?.addEventListener('change', handleClinicianUpdate);
  document.getElementById('summaryExportBtn')?.addEventListener('click', exportSummary);
  document.getElementById('copyRecordBtn')?.addEventListener('click', copyToClinicalRecord);
  document.getElementById('jsonExportBtn')?.addEventListener('click', exportJson);
  document.getElementById('csvExportBtn')?.addEventListener('click', exportCsv);
  document.getElementById('printBtn')?.addEventListener('click', printReport);
  document.getElementById('pdfBtn')?.addEventListener('click', exportPdf);
  document.getElementById('textBtn')?.addEventListener('click', exportSummary);
  document.querySelectorAll('[data-intervention-id]').forEach((element) => element.addEventListener('change', handleInterventionStatus));
  document.getElementById('planNextReview')?.addEventListener('change', handlePlanChange);
  document.getElementById('planNotes')?.addEventListener('change', handlePlanChange);
  document.getElementById('continueToFollowUpBtn')?.addEventListener('click', () => goToStage('followUp'));
  document.getElementById('toolbarExportBtn')?.addEventListener('click', exportJson);
  document.getElementById('newCaseBtn')?.addEventListener('click', handleNewCaseClick);
  document.getElementById('toolbarSaveBtn')?.addEventListener('click', () => saveCurrentCase());
  document.getElementById('saveCurrentCaseBtn')?.addEventListener('click', () => saveCurrentCase());
  document.getElementById('saveAsNewCaseBtn')?.addEventListener('click', () => saveCurrentCase({ asNew: true }));
  document.getElementById('updateExistingCaseBtn')?.addEventListener('click', () => saveCurrentCase({ forceUpdate: true }));
  document.getElementById('saveAndCreateCaseBtn')?.addEventListener('click', () => startFreshCase(true));
  document.getElementById('createWithoutSavingBtn')?.addEventListener('click', () => startFreshCase(false));
  document.getElementById('cancelNewCaseBtn')?.addEventListener('click', () => closeNewCaseModal(false));
  document.getElementById('cancelNewCaseBtnSecondary')?.addEventListener('click', () => closeNewCaseModal(false));
  document.getElementById('newCaseModalBackdrop')?.addEventListener('click', (event) => {
    if (event.target.id === 'newCaseModalBackdrop') {
      closeNewCaseModal(false);
    }
  });
  document.getElementById('localeSelect')?.addEventListener('change', async (event) => {
    state.locale = event.target.value;
    await loadLocale(state.locale);
    persistAndRender();
  });
  document.getElementById('savedCaseIdSearch')?.addEventListener('input', handleSavedCasesFilterChange);
  document.getElementById('savedPatientSearch')?.addEventListener('input', handleSavedCasesFilterChange);
  document.getElementById('savedCasesSort')?.addEventListener('change', handleSavedCasesFilterChange);
  document.getElementById('savedCasesSection')?.addEventListener('toggle', (event) => {
    state = updateUi(state, { savedCasesOpen: event.target.open });
    state = saveState(state);
  });
  document.getElementById('toggleSavedCasesBtn')?.addEventListener('click', () => goToStage('savedCases'));
  document.querySelector('.saved-cases-list')?.addEventListener('click', handleSavedCaseAction);

  document.querySelectorAll('[data-gate-action]').forEach((element) => element.addEventListener('click', handleGateAction));
  document.getElementById('manualRouteBtn')?.addEventListener('click', () => chooseMode('manual'));
  document.getElementById('assistedRouteBtn')?.addEventListener('click', () => chooseMode('ai'));
  document.getElementById('continueToStratifyBtn')?.addEventListener('click', () => goToStage('stratify'));
  document.getElementById('continueToSavedCasesBtn')?.addEventListener('click', () => goToStage('savedCases'));
  document.getElementById('continueToReportBtn')?.addEventListener('click', () => goToStage('report'));
  document.querySelectorAll('.wizard-step:not(:disabled)').forEach((element) =>
    element.addEventListener('click', () => goToStage(element.dataset.stage))
  );
}

async function init() {
  state = loadState();
  await initializeCaseStorage();
  await loadLocale(state.locale || 'en');
  FIELD_DEFINITIONS.forEach((field) => {
    if (!state.patientCase.fields[field.id]) {
      state.patientCase.fields[field.id] = { value: '', status: 'missing', source: 'manual', evidence: '', updatedAt: null, clinicianConfirmed: false };
    }
  });
  recomputeAnalysis();
  await refreshSavedCases();
  render();
}

guardUnsaved(() => Boolean(state.ui?.unsavedChanges) && hasCaseData(state.patientCase));
init();
