// Adaptador CMO-VIH para el CMO Clinical Extractor (núcleo común, DS 0.4.0).
// Propone los valores de opción de config.js (p. ej. 'over50', 'high', 'suboptimal'). No asigna puntos: el único motor es
// evaluateCase() (cmo-engine.js, sin cambios). La ausencia de información NUNCA se propone como «No»/valor seguro.
// Alcance de idioma: texto clínico en ESPAÑOL. El inglés y el portugués no están cubiertos por el léxico del núcleo
// [PENDIENTE: ampliar]; en esos idiomas el adaptador no propone nada (no inventa), y debe mantenerse el extractor anterior.
// Donde el modelo no define un criterio operativo (calidad de vida, objetivos de comorbilidad, vulnerabilidad
// socioeconómica) la variable es «manual»: se muestra la evidencia y no se propone valor firme.
import {FIELD_DEFINITIONS} from '../modules/config.js';
import {evidenceOf, contextOf as coreContextOf, evalWindow} from '../cmo-ds/cmo-extractor-core.js';

export const ADAPTER_VERSION = '1.0.0';
const NUM_WORDS = {un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, ningun: 0, ninguno: 0, ninguna: 0, cero: 0};
const NUM = '(\\d+|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|cero|ningun|ninguno|ninguna)';
const toNumber = s => { if (s == null) return null; const k = String(s).trim(); if (k in NUM_WORDS) return NUM_WORDS[k]; const n = Number(k.replace(',', '.')); return Number.isFinite(n) ? n : null; };
const sentenceText = (doc, i) => { const s = doc.sentenceAt(i); return doc.t.slice(s.start, s.end); };
const fn = f => (m, doc, opts) => f(m, doc, opts, sentenceText(doc, m.index));
const rev = (reason, value = null) => ({review: true, value, reason});
const ok = (value, reason) => ({value, reason});

/** Periodo respecto a los últimos `months` meses (expresiones relativas y, con fecha de referencia, fechas absolutas). */
const IN6 = /(ultimos (?:6|seis) meses|ultimo semestre|ultimos? (?:1|2|3|4|5|un|dos|tres|cuatro|cinco) meses?|este semestre|recient\w+|(?:hace|desde hace) (?:\d+|un|una|dos|tres|cuatro|cinco|seis) (?:semanas?|meses|mes|dias?)(?! de evolucion))/;
const OUT6 = /(hace (?:(?:7|8|9|10|11|12|\d{2,}|siete|ocho|nueve|diez|once|doce) meses|(?:\d+|un|dos|tres|cuatro|cinco|diez) anos?)|en (?:19|20)\d\d|anos previos|anos anteriores|previamente|en el pasado)/;
function periodOf(doc, m, opts, s, months) {
  const c = coreContextOf(doc, m.index, m.index + m[0].length, {referenceDate: opts.referenceDate});
  if (c.date) { const w = evalWindow(c.date, months, opts.referenceDate); if (w === 'in' || w === 'out') return w; }
  if (OUT6.test(s)) return 'out';
  return IN6.test(s) ? 'in' : 'unknown';
}

// Edad actual. «15 años de evolución» o «VIH desde hace 20 años» no son edades.
const AGE_RE = /(?:\bedad\s*(?:de|:|=)?\s*(\d{1,3})\b|\b(?:varon|mujer|hombre|paciente|senor|senora|adulto|adulta)\s*,?\s*(?:de\s+)?(\d{1,3})\s*(?:anos|a)\b(?!\s*(?:de|desde|tras|despues))|\b(\d{1,3})\s*anos\s+de\s+edad\b|\b(\d{1,3})\s*(?:anos|a)\s*,?\s*(?:varon|mujer|hombre)\b|\bde\s+(\d{1,3})\s+anos\b(?!\s*(?:de|desde|tras|despues)))/;
const ageOf = m => toNumber(m.slice(1).find(Boolean));

const COMORB = /\b(?:diabetes(?: mellitus)?(?: tipo (?:1|2|i|ii))?|dm ?2|dm ?1|hipertension(?: arterial)?|hta|dislipemia|dislipidemia|hipercolesterolemia|cardiopatia(?: isquemica)?|infarto|ictus|insuficiencia cardiaca|enfermedad cardiovascular|enfermedad renal(?: cronica)?|insuficiencia renal|erc|hepatopatia|cirrosis|esteatosis hepatica|higado graso|epoc|asma|obesidad|osteoporosis|neoplasia|cancer|linfoma|tuberculosis)\b/;
const NORM_C = s => s.replace(/\s+/g, ' ').replace(/^(?:diabetes.*|dm ?\d)$/, 'diabetes').replace(/^(?:hipertension.*|hta)$/, 'hipertension').replace(/^(?:dislipemia|dislipidemia|hipercolesterolemia)$/, 'dislipemia').replace(/^(?:insuficiencia renal|erc|enfermedad renal.*)$/, 'enfermedad renal').replace(/^(?:esteatosis hepatica|higado graso|hepatopatia)$/, 'hepatopatia');

const RULES = {
  pregnancy: [
    {id: 'pregnancy.1', ignoreNegation: true, description: 'Prueba de embarazo negativa', re: /\b(?:test|prueba) de embarazo negativ[oa]\b/, value: 'no'},
    {id: 'pregnancy.2', description: 'Embarazo/gestación actual', re: /\b(?:embarazada|gestante|embarazo|gestacion|gestacional|puerperio|posparto|postparto|lactancia|desea quedarse embarazada)\b/, value: fn((m, doc, o, s) => /(deseo|desea|planific|busqueda|plan de|futuro|riesgo de)/.test(s) ? rev('Planificación/deseo gestacional: el modelo puntúa el embarazo; verificar situación actual', 'yes') : 'yes'), whenNegated: 'no'}],
  ageBand: [
    {id: 'ageBand.1', re: AGE_RE, ignoreNegation: true, description: 'Edad explícita',
      value: m => { const n = ageOf(m); if (n === null || n > 120) return rev('Edad fuera de rango plausible'); if (n === 50) return rev('Edad 50: el modelo distingue «menor de 50» / «mayor de 50» sin definir 50 exacto', 'under50'); return ok(n > 65 ? 'over65' : n > 50 ? 'over50' : 'under50', `Edad ${n} años`); }}],
  comorbidities: [
    {id: 'comorbidities.1', ignoreNegation: true, description: 'Sin comorbilidades', re: /\b(?:sin (?:otras )?comorbilidades|sin antecedentes (?:medicos )?de interes|no refiere comorbilidades|ninguna comorbilidad)\b/, value: rev('Ausencia de comorbilidades declarada: el modelo no define «relevantes»; confirmar', 'low')}],
  polypharmacy: [
    {id: 'polypharmacy.1', ignoreNegation: true, description: 'Recuento declarado de medicamentos', re: new RegExp('\\b(?:(mas de|menos de|al menos)\\s+)?' + NUM + '\\s+(?:(?:en total|diarios?|cronicos?)\\s+)?(medicamentos|farmacos|medicaciones|principios activos|pastillas)(?:\\s+(?:cronic[oa]s|en total|diarios?|al dia))?\\b'),
      value: m => { const n = toNumber(m[2]); if (m[3] === 'principios activos') return rev(`${n} principios activos: el modelo cuenta medicamentos (≥6); verificar asociaciones`, n >= 6 ? 'high' : 'low'); if (m[1] === 'mas de') return n >= 5 ? ok('high', `Más de ${n} medicamentos`) : rev(`«${m[0]}»: no permite decidir ≥6`); if (m[1] === 'menos de') return n <= 6 ? ok('low', `Menos de ${n} medicamentos`) : rev(`«${m[0]}»: no permite decidir <6`); if (m[1] === 'al menos') return n >= 6 ? ok('high', `Al menos ${n} medicamentos`) : rev(`«${m[0]}»: no permite decidir ≥6`); return ok(n >= 6 ? 'high' : 'low', `${n} medicamentos declarados`); }},
    {id: 'polypharmacy.2', description: 'Término de polimedicación', whenNegated: 'review', re: /\b(?:polimedicad[oa]|polimedicacion|polifarmacia)\b/, value: rev('Polimedicación mencionada sin recuento: el modelo exige ≥6 medicamentos; verificar', 'high')}],
  complexity: [
    {id: 'complexity.1', ignoreNegation: true, description: 'Índice de complejidad con valor numérico', re: /\b(?:indice de complejidad(?: farmacoterapeutic[oa])?|complejidad farmacoterapeutica|complejidad(?: del tratamiento)?)\b\s*(?:\(?\s*(?:mrci|ict)\s*\)?\s*)?(?:de|=|:|es|resulta|obtenido)?\s*(\d{1,3}(?:[.,]\d{1,2})?)\b(?!\s*(?:%|anos|meses))/,
      value: m => { const n = Number(m[1].replace(',', '.')); if (!Number.isFinite(n) || n < 0 || n > 200) return rev('Valor del índice fuera de rango plausible'); return ok(n > 11.25 ? 'high' : 'low', `Índice de complejidad ${m[1]} (umbral del modelo 11,25)`); }},
    {id: 'complexity.2', ignoreNegation: true, description: 'Complejidad mencionada sin valor', re: /\b(?:regimen|tratamiento|pauta) (?:muy |altamente )?complej[oa]\b/, reviewOnly: true}],
  adherenceArt: [
    {id: 'adherenceArt.1', description: 'Adherencia subóptima al TAR', whenNegated: 'good', re: /\b(?:(?:mala|baja|escasa|irregular|deficiente|suboptima|pobre) adherencia(?: (?:al|a su) (?:tar|tratamiento antirretroviral|tratamiento))?|adherencia (?:suboptima|insuficiente|baja|mala)(?: (?:al|a su) (?:tar|tratamiento antirretroviral))?|incumplimiento(?: (?:del |de su )?(?:tar|tratamiento antirretroviral))?|(?:no toma|no tomo) correctamente (?:el |su )?(?:tar|tratamiento antirretroviral)|olvido(?:s)? (?:de )?(?:tomas|dosis)|omit(?:e|io|ido) (?:\w+ ){0,3}dosis)\b/,
      value: fn((m, doc, o, s) => /\b(?:tar|antirretroviral\w*|art|biktarvy|dovato|triumeq|genvoya|descovy|truvada|juluca|symtuza|dolutegravir|bictegravir|cabotegravir|lenacapavir)\b/.test(s) ? 'suboptimal' : rev('Adherencia deficiente sin referencia explícita al TAR; el modelo la separa de la medicación concomitante', 'suboptimal')), exclude: /\bconcomitante/},
    {id: 'adherenceArt.2', description: 'Buena adherencia al TAR', whenNegated: 'review', re: /\b(?:(?:buena|correcta|adecuada|optima|excelente) adherencia|adherencia (?:buena|correcta|adecuada|optima|excelente)|adherente)\b/,
      value: fn((m, doc, o, s) => /\b(?:tar|antirretroviral\w*|art|biktarvy|dovato|triumeq|genvoya|descovy|truvada|juluca|symtuza|dolutegravir|bictegravir)\b/.test(s) && !/concomitante/.test(s) ? 'good' : rev('Adherencia buena sin referencia explícita al TAR (o referida a otra medicación)', 'good'))}],
  adherenceConcomitant: [
    {id: 'adherenceConcomitant.1', description: 'Adherencia subóptima a medicación concomitante', whenNegated: 'review', re: /\b(?:(?:mala|baja|escasa|irregular|deficiente) adherencia|adherencia (?:suboptima|insuficiente|baja|mala)|no toma|olvida|dificultad(?:es)? para tomar)\b[^.;]{0,60}\b(?:medicacion concomitante|medicacion habitual no antirretroviral|otros medicamentos|resto de (?:la )?medicacion|medicacion no antirretroviral)\b|\bmedicacion concomitante\b[^.;]{0,60}\b(?:mala|baja|irregular|deficiente|suboptima|insuficiente) adherencia\b/, value: 'suboptimal'},
    {id: 'adherenceConcomitant.2', description: 'Buena adherencia a medicación concomitante', whenNegated: 'review', re: /\b(?:buena|correcta|adecuada|optima) adherencia\b[^.;]{0,60}\b(?:medicacion concomitante|otros medicamentos|resto de (?:la )?medicacion|medicacion no antirretroviral)\b|\bmedicacion concomitante\b[^.;]{0,60}\b(?:buena|correcta|adecuada|optima) adherencia\b/, value: 'good'}],
  hospitalization: [
    {id: 'hospitalization.1', ignoreNegation: true, ignoreTemporal: true, description: 'Ingreso hospitalario', re: /\b(?:ingreso hospitalario|hospitalizacion|hospitalizado|hospitalizada|ingresad[oa]|ingreso por|ingreso en)\b(?! (?:de dia|programad))/,
      value: fn((m, doc, o, s) => { if (/\b(?:sin|no (?:ha )?(?:tenido|presentado|requerido|precisado)|niega|ningun)\b[^.;]{0,30}$/.test(s.slice(0, m.index - (doc.sentenceAt(m.index).start)))) return undefined; const p = periodOf(doc, m, o, s, 6); return p === 'in' ? ok('recent', 'Ingreso en los últimos 6 meses') : p === 'out' ? ok('none', 'Ingreso fuera de los últimos 6 meses') : rev('Ingreso mencionado sin fecha: el modelo evalúa los últimos 6 meses', 'recent'); })},
    {id: 'hospitalization.2', ignoreNegation: true, ignoreTemporal: true, description: 'Sin ingresos', re: /\b(?:sin (?:ingresos?|hospitalizaciones?)(?: hospitalari[oa]s?)?|no (?:ha )?(?:tenido|presentado|requerido|precisado) (?:ingresos?|hospitalizaciones?)(?: hospitalari[oa]s?)?|niega (?:ingresos?|hospitalizaciones?)|ningun ingreso(?: hospitalario)?)\b/,
      value: fn((m, doc, o, s) => /(ultimos (?:6|seis|12|doce) meses|ultimo (?:semestre|ano)|este ano|desde (?:la )?(?:ultima|anterior) (?:revision|consulta)|(?:6|seis|12|doce) meses)/.test(s) ? ok('none', 'Sin ingresos en el periodo del modelo') : rev('Sin ingresos: periodo no especificado (el modelo evalúa los últimos 6 meses)', 'none'))}],
  qualityOfLife: [
    {id: 'qualityOfLife.1', description: 'Calidad de vida afectada (declaración)', whenNegated: 'review', re: /\b(?:calidad de vida (?:afectada|disminuida|reducida|deteriorada|mala|pobre)|limitacion funcional)\b/, value: 'affected'},
    {id: 'qualityOfLife.2', description: 'Calidad de vida conservada (declaración)', whenNegated: 'review', re: /\bcalidad de vida (?:conservada|buena|normal|adecuada|preservada)\b/, value: 'normal'},
    {id: 'qualityOfLife.3', ignoreNegation: true, description: 'Síntoma indirecto: no equivale a calidad de vida afectada sin instrumento', re: /\b(?:fatiga frecuente|cansancio frecuente|astenia|insomnio|dificultad para dormir|poca motivacion|desanimad[oa]|bajo de animo|desmotivad[oa])\b/, reviewOnly: true}],
  depression: [
    {id: 'depression.1', description: 'Depresión', whenNegated: 'no', re: /\b(?:depresion|sindrome depresivo|trastorno depresivo|episodio depresivo|sintomas depresivos|depresivo|depresiva|distimia)\b/, value: 'yes'}],
  substanceUse: [
    {id: 'substanceUse.1', description: 'Consumo de alcohol u otras sustancias', whenNegated: 'no', re: /\b(?:abuso de (?:alcohol|sustancias|drogas)|consumo (?:problematico|de riesgo|perjudicial|activo|habitual|diario|excesivo) de (?:alcohol|sustancias|drogas|toxicos)|consumo de (?:cocaina|heroina|metanfetaminas?|cristal|cannabis|marihuana|drogas|toxicos|opioides)|consumo (?:ocasional|esporadico|social|moderado|puntual|leve) de (?:alcohol|cannabis|marihuana|drogas|sustancias)|usuari[oa] de drogas(?: parenterales| intravenosas)?|udvp|adiccion|dependencia (?:del|al) alcohol|alcoholismo|(?:cocaina|heroina|marihuana|cannabis|metanfetaminas?)|chemsex|policonsumo)\b/,
      value: fn((m, doc, o, s) => /(ocasional|esporadic|social|exconsumidor|abstinente|en programa de metadona|dejo|desde hace \w+ anos sin)/.test(s) ? rev('Consumo ocasional, previo o en abstinencia: el modelo puntúa el uso de sustancias; confirmar si es actual', 'yes') : 'yes')},
    {id: 'substanceUse.2', ignoreNegation: true, description: 'Niega consumo', re: /\b(?:niega (?:consumo|el consumo|abuso|habito)(?: de)?(?: alcohol| toxicos| drogas| sustancias)?|sin (?:consumo|abuso) de (?:alcohol|toxicos|drogas|sustancias)|no consume (?:alcohol|drogas|toxicos|sustancias)|no (?:consume|consumo) (?:de )?(?:alcohol|drogas|toxicos|sustancias)|abstemio)\b/, value: 'no'}],
  neurocognitive: [
    {id: 'neurocognitive.1', description: 'Deterioro neurocognitivo', whenNegated: 'no', re: /\b(?:deterioro (?:neuro)?cognitiv[oa]|trastorno neurocognitivo|demencia|hand|alteracion(?:es)? cognitiv[oa]s?)\b/, value: 'yes'},
    {id: 'neurocognitive.2', ignoreNegation: true, description: 'Quejas cognitivas subjetivas: no equivalen a deterioro', re: /\b(?:quejas (?:de )?(?:memoria|cognitivas)|olvidos|perdida de memoria|dificultad(?:es)? de concentracion)\b/, reviewOnly: true}],
  frailty: [
    {id: 'frailty.1', description: 'Fragilidad', whenNegated: 'no', re: /\b(?:pre-?fragilidad|pre-?fragil|fragilidad|fragil|sindrome de fragilidad)\b/, value: fn((m, doc, o, s) => /(riesgo de fragilidad|prefragil|pre-fragil|prefragilidad|cribado de fragilidad|escala)/.test(s) ? rev('Riesgo/prefragilidad/instrumento: el modelo puntúa fragilidad presente; confirmar', 'yes') : 'yes')}],
  socioeconomic: [
    {id: 'socioeconomic.1', description: 'Situación social desfavorable', whenNegated: 'review', re: /\b(?:aislamiento social|sin apoyo (?:familiar|social)|ausencia de apoyo (?:familiar|social)|inestabilidad financiera|dificultades economicas|situacion economica (?:precaria|dificil)|sinhogarismo|sin hogar|sin techo|inseguridad (?:habitacional|economica)|desemplead[oa]|riesgo de exclusion|precariedad|vive en la calle)\b/, value: 'vulnerable'},
    {id: 'socioeconomic.2', ignoreNegation: true, description: 'Indicador indirecto: verificar situación socioeconómica', re: /\b(?:vive sol[oa]|trabajador(?:a)? social|trabajo social|pension no contributiva|migrante|sin papeles|situacion administrativa irregular)\b/, reviewOnly: true}],
  viralLoad: [
    {id: 'viralLoad.1', ignoreNegation: true, description: 'Carga viral indetectable (expresión explícita)', re: /\b(?:carga viral|cv|rna vih|arn vih|cv-vih)\b[^.;\n]{0,40}?\b(?:indetectable|no detectable|suprimida|suprimido)\b/, value: 'undetectable'},
    {id: 'viralLoad.2', ignoreNegation: true, description: 'Carga viral por debajo del límite de cuantificación', re: /\b(?:carga viral|cv|rna vih|arn vih|cv-vih)\b[^.;\n]{0,25}?(?:<|menor de|inferior a)\s*\d{1,4}(?:\s*(?:copias?|cop)(?:\/ml)?)?/, value: ok('undetectable', 'Resultado «<N»: por debajo del límite de cuantificación del ensayo, por definición no cuantificable (el modelo no define otro umbral)')},
    {id: 'viralLoad.3', description: 'Carga viral detectable (expresión explícita)', whenNegated: 'review', re: /\b(?:carga viral|cv|rna vih|arn vih|cv-vih)\b[^.;\n]{0,40}?\b(?:detectable|replicacion activa|viremia(?: persistente)?|rebote virologico)\b|\b(?:viremia|fracaso virologico|rebote virologico)\b/, value: fn((m, doc, o, s) => /indetectable|no detectable/.test(m[0]) ? undefined : 'detectable')},
    {id: 'viralLoad.4', ignoreNegation: true, description: 'Carga viral numérica sin «<»: el umbral de detectabilidad depende del laboratorio', re: /\b(?:carga viral|cv|rna vih|arn vih|cv-vih)\b[^.;\n<]{0,25}?(?<![<>])\b(\d{2,7})\s*(?:copias?|cop)(?:\/ml)?\b/,
      value: m => rev(`Carga viral cuantificada (${m[1]} copias/mL): el modelo no define el umbral; confirmar si se considera detectable [PENDIENTE: umbral del laboratorio]`, 'detectable')}],
  comorbidityGoals: [
    {id: 'comorbidityGoals.1', description: 'Comorbilidad mal controlada (declaración)', whenNegated: 'review', re: /\b(?:(?:diabetes|dm ?2|hta|hipertension(?: arterial)?|dislipemia|dislipidemia|hipercolesterolemia|comorbilidades?)\b[^.;]{0,20}\b(?:mal controlad[oa]s?|no controlad[oa]s?|descompensad[oa]s?|sin control|control (?:insuficiente|deficiente|subóptimo|suboptimo)|fuera de objetivo)|objetivos? (?:terapeuticos? |farmacologicos? )?(?:de (?:las )?comorbilidades? )?no alcanzados?)/, value: 'notAchieved'},
    {id: 'comorbidityGoals.2', description: 'Comorbilidad bien controlada (declaración)', whenNegated: 'review', re: /\b(?:(?:diabetes|dm ?2|hta|hipertension(?: arterial)?|dislipemia|dislipidemia|hipercolesterolemia|comorbilidades?)\b[^.;]{0,20}\b(?:bien controlad[oa]s?|controlad[oa]s?|estable|en objetivo|compensad[oa]s?)|objetivos? (?:terapeuticos? |farmacologicos? )?(?:de (?:las )?comorbilidades? )?alcanzados?)/, value: 'achieved'}]
};

const MANUAL = new Set(['qualityOfLife', 'socioeconomic', 'comorbidityGoals']);
const DERIVABLE = new Set(['comorbidities', 'polypharmacy']);
const IV = {
  pregnancy: ['clinical', '¿Está embarazada?', 'Criterio automático de prioridad 1.'],
  ageBand: ['other', 'Confirme la edad actual.', 'Rangos del modelo: ≤50, >50, >65.'],
  comorbidities: ['clinical', '¿Cuántas comorbilidades relevantes tiene (≥2)?', 'El modelo no enumera cuáles son «relevantes» [PENDIENTE].'],
  polypharmacy: ['clinical', '¿Cuántos medicamentos toma de forma habitual (≥6)?', 'Recuento de medicamentos, no de principios activos.'],
  complexity: ['clinical', 'Indique el índice de complejidad farmacoterapéutica (umbral 11,25).', 'El modelo no nombra el instrumento [PENDIENTE: confirmar índice].'],
  adherenceArt: ['adherence', 'Valore la adherencia al TAR con el método de su servicio [PENDIENTE: el modelo no nombra instrumento].', 'Distinta de la adherencia a la medicación concomitante.'],
  adherenceConcomitant: ['adherence', 'Valore la adherencia a la medicación concomitante [PENDIENTE: instrumento].', 'Distinta de la adherencia al TAR.'],
  hospitalization: ['clinical', '¿Ha tenido algún ingreso hospitalario en los últimos 6 meses?', 'Ventana del modelo: 6 meses.'],
  qualityOfLife: ['wellbeing', 'Valore la calidad de vida con el instrumento de su servicio [PENDIENTE: el modelo no nombra instrumento].', 'Sin criterio operativo en el modelo.'],
  depression: ['mentalHealth', '¿Presenta actualmente síntomas o diagnóstico de depresión?', 'Presencia actual.'],
  substanceUse: ['mentalHealth', '¿Consume alcohol u otras sustancias de forma problemática?', 'El modelo no define umbral de consumo [PENDIENTE].'],
  neurocognitive: ['function', '¿Hay deterioro neurocognitivo diagnosticado o sospechado?', 'Presencia.'],
  frailty: ['function', '¿Se ha evaluado la fragilidad? ¿Con qué resultado?', 'El modelo no nombra instrumento [PENDIENTE].'],
  socioeconomic: ['socialSupport', '¿Tiene dificultades sociales o económicas, o falta de apoyo?', 'Juicio profesional/trabajo social.'],
  viralLoad: ['clinical', 'Indique la última carga viral y su fecha.', 'Detectable/indetectable según el laboratorio.'],
  comorbidityGoals: ['clinical', '¿Se alcanzan los objetivos farmacológicos de las comorbilidades?', 'El modelo no define los objetivos [PENDIENTE].']
};
const WINDOW = {hospitalization: 6};

export const variables = FIELD_DEFINITIONS.map(f => ({
  id: f.id, label: f.id, dimension: f.section, kind: f.optionKeys.length === 2 && f.optionKeys.includes('yes') ? 'boolean' : 'select',
  resolution: MANUAL.has(f.id) ? 'manual' : DERIVABLE.has(f.id) ? 'derivable' : 'extractable',
  interview: {category: IV[f.id][0], question: IV[f.id][1], why: IV[f.id][2]}, windowMonths: WINDOW[f.id], rules: RULES[f.id] || []
}));

// ---- Comorbilidad (≥2 distintas afirmadas → high; 1 → low en revisión) ------------------------------------------------
function comorbidityProposals(doc, api, opts) {
  const seen = new Map();
  for (const m of doc.t.matchAll(new RegExp(COMORB.source, 'g'))) {
    const c = coreContextOf(doc, m.index, m.index + m[0].length, {referenceDate: opts.referenceDate});
    const s = sentenceText(doc, m.index);
    if (c.family || c.negated || c.uncertain || c.noInfo || c.resolved) continue;
    if (/\b(?:mal|no|bien)?\s*controlad[oa]|riesgo (?:cardiovascular )?de|cribado|prevencion/.test(s) && /riesgo de|cribado|prevencion/.test(s)) continue;
    seen.set(NORM_C(m[0]), m);
  }
  if (!seen.size) return [];
  const list = [...seen.entries()], first = list[0][1];
  const ev = evidenceOf(doc, first.index, first.index + first[0].length, null);
  const sup = list.map(x => ({text: x[0], rule: 'comorbilidad afirmada'}));
  if (seen.size >= 2) return [api.derived('comorbidities', {rule: 'comorbidities.recuento', value: 'high', evidence: ev, reason: `${seen.size} comorbilidades distintas afirmadas: ${list.map(x => x[0]).join(', ')} (derivado; el modelo no define cuáles son «relevantes» [PENDIENTE]).`, supporting: sup})];
  return [api.derived('comorbidities', {rule: 'comorbidities.una', value: 'low', review: true, evidence: ev, reason: `Una sola comorbilidad documentada (${list[0][0]}): «<2» es el mínimo según el texto; otras no mencionadas no se pueden descartar.`, supporting: sup})];
}

// ---- Sexo masculino ⇒ sin embarazo (derivado) ----------------------------------------------------------------------------
function pregnancyFromSex(doc, api, opts) {
  const m = doc.t.match(/\b(?:varon|hombre|sexo masculino|paciente masculino)\b/);
  if (!m || /\bembarazad|gestante|embarazo/.test(doc.t)) return [];
  return [api.derived('pregnancy', {rule: 'pregnancy.sexo', value: 'no', review: false, evidence: evidenceOf(doc, m.index, m.index + m[0].length, null), reason: 'Sexo masculino registrado: sin embarazo (derivado; confirmar si el registro de sexo y el género difieren).'})];
}

export const adapter = {
  id: 'cmo-vih', name: 'CMO-VIH Pro', version: ADAPTER_VERSION,
  vocabulary: ['embarazada', 'hospitalizacion', 'adherencia', 'indetectable', 'detectable', 'polimedicado', 'depresion', 'fragilidad', 'neurocognitivo', 'cognitivo', 'antirretroviral', 'comorbilidades', 'complejidad'],
  variables,
  derive({doc, opts}, api) { return [...comorbidityProposals(doc, api, opts), ...pregnancyFromSex(doc, api, opts)]; },
  fromMeds(meds, api) {
    const out = [], chronic = meds.entries.filter(e => e.status === 'active' && e.regimen !== 'prn');
    const keys = new Set(chronic.map(e => (e.principles || []).slice().sort().join('+')));
    if (keys.size >= 6) out.push(api.derived('polypharmacy', {rule: 'polypharmacy.lista', value: 'high', evidence: evidenceOf(api.doc, chronic[0].start, chronic[0].end, null), reason: `${keys.size} medicamentos crónicos distintos con estado activo (≥6), contados como medicamentos (una asociación = 1) (derivado).`, supporting: chronic.slice(0, 12).map(e => ({text: e.product, rule: 'medicamento crónico'}))}));
    return out;
  },
  uncertainty: null
};

/** Incertidumbre con el motor ORIGINAL evaluateCase(). Con muchas pendientes devuelve reliable:false. */
export function withCase(evaluateCase) {
  const domain = Object.fromEntries(FIELD_DEFINITIONS.map(f => [f.id, f.optionKeys.slice()]));
  const tr = k => k;
  return {...adapter, uncertainty: {domain, levelOrder: [3, 2, 1],
    evaluate: values => {
      const fields = Object.fromEntries(FIELD_DEFINITIONS.map(f => [f.id, values[f.id] ? {value: values[f.id], status: 'confirmed', source: 'manual', clinicianConfirmed: true} : {}]));
      const r = evaluateCase({fields, override: {enabled: false, level: 'auto'}, traceability: {modifications: []}, source: 'manual'}, tr);
      return {score: r.total, level: r.automaticLevel};
    }}};
}
