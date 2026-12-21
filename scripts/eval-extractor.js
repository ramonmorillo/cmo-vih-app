// Evaluación reproducible: extractor anterior (ai-module.js) frente al adaptador del CMO Clinical Extractor. npm run eval:extractor
import {FIELD_DEFINITIONS} from '../assets/modules/config.js';
import {evaluateCase} from '../assets/modules/cmo-engine.js';
import {extractFromNarrative} from '../assets/modules/ai-module.js';
import {extract} from '../assets/cmo-ds/cmo-clinical-extractor.js';
import {adapter} from '../assets/extractor/adapter.js';
import {GOLD, REFERENCE_DATE} from '../tests/fixtures/extractor-gold.js';

const tr = k => k;
const weight = (id, value) => FIELD_DEFINITIONS.find(f => f.id === id).weightMap[value] ?? 0;
export const legacy = text => { const r = extractFromNarrative(text, Object.fromEntries(FIELD_DEFINITIONS.map(f => [f.id, {}])), tr); return Object.fromEntries(Object.entries(r.updates).map(([id, u]) => [id, u.needsReview || u.status === 'review' || !u.value ? {kind: 'review'} : {kind: 'firm', value: u.value}])); };
export const current = text => { const res = extract(text, adapter, {referenceDate: REFERENCE_DATE}); return Object.fromEntries(Object.values(res.variables).map(v => [v.id, v.status === 'green' && v.value !== null ? {kind: 'firm', value: v.value} : v.status === 'grey' && !v.excluded.length ? {kind: 'none'} : {kind: 'review'}])); };
const goldOf = g => g === undefined ? {kind: 'none'} : g === 'review' ? {kind: 'review'} : {kind: 'firm', value: g};
const caseOf = recs => ({fields: Object.fromEntries(recs.map(([id, value]) => [id, {value, status: 'confirmed', source: 'manual', clinicianConfirmed: true}])), override: {enabled: false, level: 'auto'}, traceability: {modifications: []}, source: 'manual'});
export const levelOf = recs => { const r = evaluateCase(caseOf(recs), tr); return {total: r.total, level: r.automaticLevel}; };

export function evaluate(fn, cases = GOLD) {
  const t = {tp: 0, fn: 0, fp: 0, correct: 0, goldFirm: 0, conservative: 0, unsafe: 0, wrongValue: 0, scoring: 0, priorityDiff: 0};
  const t0 = performance.now(); const detail = [];
  for (const c of cases) {
    const ext = fn(c.text), errs = [], recG = [], recE = [];
    for (const f of FIELD_DEFINITIONS) {
      const g = goldOf(c.gold[f.id]), e = ext[f.id] || {kind: 'none'};
      if (g.kind !== 'none' && e.kind !== 'none') t.tp++; else if (g.kind !== 'none') { t.fn++; errs.push(`${f.id}: no detectado`); } else if (e.kind !== 'none') { t.fp++; errs.push(`${f.id}: detección sin información en la referencia`); }
      if (g.kind === 'firm') { t.goldFirm++; if (e.kind === 'firm' && e.value === g.value) t.correct++; else if (e.kind === 'firm') { t.wrongValue++; errs.push(`${f.id}: ${e.value} ≠ ${g.value}`); } else if (e.kind === 'review') t.conservative++; }
      else if (e.kind === 'firm') { t.unsafe++; errs.push(`${f.id}: propuesta firme donde la referencia exige revisión o no hay dato`); }
      if (g.kind === 'firm') recG.push([f.id, g.value]);
      if (e.kind === 'firm') { recE.push([f.id, e.value]); if (g.kind !== 'firm' || weight(f.id, e.value) !== weight(f.id, g.value)) t.scoring++; }
    }
    const a = levelOf(recG), b = levelOf(recE);
    if (b.level < a.level) t.priorityDiff++; // nivel numérico menor = más urgente (sobreestimación)
    detail.push({id: c.id, errs});
  }
  return {t, ms: (performance.now() - t0) / cases.length, detail};
}
const f1 = t => { const d = 2 * t.tp + t.fp + t.fn; return d ? (200 * t.tp / d).toFixed(1) : '—'; };
const pct = (a, b) => b ? (100 * a / b).toFixed(1) : '—';
if (import.meta.url === `file://${process.argv[1]}`) {
  const nd = GOLD.filter(c => c.set === 'dev').length, ne = GOLD.filter(c => c.set === 'eval').length;
  const sets = [[`Dev (${nd})`, GOLD.filter(c => c.set === 'dev')], [`Eval (${ne})`, GOLD.filter(c => c.set === 'eval')], [`Total (${GOLD.length})`, GOLD]];
  console.log('| Conjunto | Versión | Sensibilidad | VPP | F1 | FN | FP | Firmes correctas/esperadas | Firmes indebidas | Valor erróneo | Errores puntuación | Prioridad sobreestimada | ms/caso |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const [n, cs] of sets) for (const [l, fn] of [['extractor anterior (ai-module)', legacy], ['CMO Clinical Extractor', current]]) { const r = evaluate(fn, cs), t = r.t;
    console.log(`| ${n} | ${l} | ${pct(t.tp, t.tp + t.fn)} % (${t.tp}/${t.tp + t.fn}) | ${pct(t.tp, t.tp + t.fp)} % | ${f1(t)} | ${t.fn} | ${t.fp} | ${t.correct}/${t.goldFirm} | ${t.unsafe} | ${t.wrongValue} | ${t.scoring} | ${t.priorityDiff} | ${r.ms.toFixed(2)} |`); }
  if (process.argv[2] === '-v') for (const [n, cs] of sets.slice(0, 2)) { const r = evaluate(current, cs); r.detail.filter(d => d.errs.length).forEach(d => console.log(n, d.id, d.errs.join('; '))); }
}
