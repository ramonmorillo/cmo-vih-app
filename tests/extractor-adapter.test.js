import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {evaluate, legacy, current, levelOf} from '../scripts/eval-extractor.js';
import {GOLD, REFERENCE_DATE} from './fixtures/extractor-gold.js';
import {extract, analyzeUncertainty, buildInterview} from '../assets/cmo-ds/cmo-clinical-extractor.js';
import {adapter, withCase} from '../assets/extractor/adapter.js';
import {FIELD_DEFINITIONS} from '../assets/modules/config.js';
import {evaluateCase} from '../assets/modules/cmo-engine.js';

const run = (t, o = {}) => extract(t, adapter, {referenceDate: REFERENCE_DATE, ...o});

test('banco sintético: ≥30 casos, conjuntos dev/eval separados, ids únicos', () => {
  assert.ok(GOLD.length >= 30); assert.equal(new Set(GOLD.map(c => c.id)).size, GOLD.length);
  assert.ok(GOLD.filter(c => c.set === 'dev').length >= 10 && GOLD.filter(c => c.set === 'eval').length >= 15);
});
for (const set of ['dev', 'eval']) test(`evaluación (${set}): sin firmes indebidas, sin errores de valor/puntuación y mejor sensibilidad que el extractor anterior`, () => {
  const cs = GOLD.filter(c => c.set === set), a = evaluate(legacy, cs).t, b = evaluate(current, cs).t;
  assert.equal(b.unsafe, 0); assert.equal(b.wrongValue, 0); assert.equal(b.scoring, 0); assert.equal(b.priorityDiff, 0);
  assert.ok(b.tp >= a.tp && b.fp <= a.fp);
});
test('regresión: el motor original evaluateCase da lo mismo para las respuestas de referencia (instantánea)', () => {
  const snap = JSON.parse(fs.readFileSync(new URL('./fixtures/calc-snapshot.json', import.meta.url), 'utf8'));
  for (const c of GOLD) assert.deepEqual(levelOf(Object.entries(c.gold).filter(([, g]) => g !== 'review')), snap[c.id], c.id);
});
test('las propuestas usan solo valores de opción de config.js', () => {
  for (const c of GOLD) for (const v of Object.values(run(c.text).variables)) for (const p of v.proposals) if (p.value != null && typeof p.value !== 'object')
    assert.ok(FIELD_DEFINITIONS.find(f => f.id === v.id).optionKeys.includes(p.value), `${c.id}/${v.id}: ${p.value}`);
});
test('«15 años con VIH» no es la edad; la edad se lee de «varón/mujer de N años»', () => {
  assert.equal(run('Paciente con VIH desde hace 15 años.').variables.ageBand.status, 'grey');
  assert.equal(run('Varón de 52 años con VIH.').variables.ageBand.value, 'over50');
  assert.notEqual(run('Mujer, 50 años.').variables.ageBand.status, 'green');
});
test('negación con enumeración; antecedentes familiares no se atribuyen al paciente', () => {
  const r = run('No presenta depresión ni deterioro cognitivo, aunque sí fragilidad.').variables;
  assert.equal(r.depression.value, 'no'); assert.equal(r.neurocognitive.value, 'no'); assert.equal(r.frailty.value, 'yes');
  assert.notEqual(run('Madre con depresión.').variables.depression.status, 'green');
});
test('la ausencia de información nunca es un valor seguro', () => {
  const r = run('Varón, en seguimiento.').variables;
  for (const id of ['viralLoad', 'depression', 'hospitalization', 'adherenceArt', 'substanceUse', 'frailty']) assert.equal(r[id].status, 'grey', id);
});
test('carga viral: «<N» indetectable; cuantificada sin umbral del modelo ⇒ revisión', () => {
  assert.equal(run('Carga viral <20 copias/mL.').variables.viralLoad.value, 'undetectable');
  assert.notEqual(run('Carga viral 1200 copias/mL.').variables.viralLoad.status, 'green');
  assert.equal(run('Carga viral indetectable.').variables.viralLoad.value, 'undetectable');
});
test('hospitalización: ventana de 6 meses; sin periodo ⇒ revisión', () => {
  assert.equal(run('Ingreso hospitalario hace 2 meses.').variables.hospitalization.value, 'recent');
  assert.equal(run('Ingreso hospitalario hace 3 años.').variables.hospitalization.value, 'none');
  assert.notEqual(run('Sin ingresos hospitalarios.').variables.hospitalization.status, 'green');
});
test('adherencia al TAR y a la medicación concomitante se separan', () => {
  const r = run('Mala adherencia al TAR. Buena adherencia a la medicación concomitante.').variables;
  assert.equal(r.adherenceArt.value, 'suboptimal'); assert.equal(r.adherenceConcomitant.value, 'good');
});
test('variables manuales (calidad de vida, objetivos, socioeconómica) nunca son verdes ni confirmables en bloque', () => {
  const r = run('Calidad de vida afectada. HTA mal controlada. Aislamiento social.');
  for (const v of Object.values(r.variables)) if (v.resolution === 'manual') { assert.notEqual(v.status, 'green', v.id); assert.equal(v.batchConfirmable, false, v.id); }
});
test('determinismo', () => { const t = 'Varón de 68 años. Diabetes e hipertensión. Toma 9 medicamentos.'; assert.deepEqual(run(t).variables, run(t).variables); });
test('entrevista local y análisis de incertidumbre con el motor original', () => {
  const res = run('Mujer de 40 años. Carga viral indetectable.'); assert.ok(buildInterview(res, adapter).items.length > 0);
  const confirmed = Object.fromEntries(Object.values(res.variables).filter(v => v.status === 'green').map(v => [v.id, v.value]));
  const u = analyzeUncertainty(withCase(evaluateCase), confirmed);
  assert.equal(typeof u.reliable, 'boolean'); if (!u.reliable) assert.ok(u.reason);
});
test('privacidad: sin red, almacenamiento persistente, consola ni reloj en el adaptador', () => {
  const src = fs.readFileSync(new URL('../assets/extractor/adapter.js', import.meta.url), 'utf8');
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|indexedDB|console\.|new Date\(|Date\.now/.test(src));
});
test('el motor, la configuración y el extractor anterior siguen fijados por hash', () => {
  const frozen = JSON.parse(fs.readFileSync(new URL('./fixtures/clinical.sha256.json', import.meta.url), 'utf8'));
  for (const [file, hash] of Object.entries(frozen)) assert.equal(crypto.createHash('sha256').update(fs.readFileSync(new URL(`../assets/modules/${file}`, import.meta.url))).digest('hex'), hash, file);
});
