// Banco sintético de 34 casos (TOTALMENTE FICTICIOS; ninguna historia real) con referencia manual.
// 'dev' (12) se usó para ajustar el adaptador; 'eval' (22) se redactó antes de ejecutar el adaptador sobre ellos.
// Codificación: valor de opción de config.js; 'review' = debe quedar para revisión (dudoso, derivado, juicio profesional,
// solo familiar); ausente = sin información en el texto. La referencia se fijó por criterio clínico y por las definiciones
// de las opciones del modelo, no por la salida del extractor. No es validación clínica externa.
const c = (set, id, title, text, gold) => ({id, set, title, text, gold});
export const REFERENCE_DATE = '2026-12-21'; // fecha fija de la evaluación (nunca el reloj)
export const GOLD = [
  c('dev', 'D01', 'Edad y sexo masculino', 'Varón de 52 años con VIH.', {ageBand: 'over50', pregnancy: 'no'}),
  c('dev', 'D02', '«15 años con VIH» no es la edad', 'Paciente con VIH desde hace 15 años.', {}),
  c('dev', 'D03', 'Negación con enumeración', 'Mujer de 45 años. No presenta depresión ni deterioro cognitivo, aunque sí fragilidad.', {ageBand: 'under50', depression: 'no', neurocognitive: 'no', frailty: 'yes'}),
  c('dev', 'D04', 'Carga viral indetectable frente a detectable', 'Carga viral indetectable.', {viralLoad: 'undetectable'}),
  c('dev', 'D05', 'Carga viral «<N»', 'Carga viral <20 copias/mL.', {viralLoad: 'undetectable'}),
  c('dev', 'D06', 'Carga viral cuantificada sin umbral', 'Carga viral 1200 copias/mL.', {viralLoad: 'review'}),
  c('dev', 'D07', 'Recuento de medicamentos', 'Toma 8 medicamentos diarios.', {polypharmacy: 'high'}),
  c('dev', 'D08', 'Ingreso reciente', 'Ingreso hospitalario hace 2 meses.', {hospitalization: 'recent'}),
  c('dev', 'D09', 'Antecedente familiar', 'Madre con depresión y hermano con demencia.', {depression: 'review', neurocognitive: 'review'}),
  c('dev', 'D10', 'Depresión resuelta', 'Depresión resuelta hace 4 años.', {depression: 'review'}),
  c('dev', 'D11', 'Adherencia al TAR frente a concomitante', 'Mala adherencia al TAR. Buena adherencia a la medicación concomitante.', {adherenceArt: 'suboptimal', adherenceConcomitant: 'good'}),
  c('dev', 'D12', 'Edad 50 exacta', 'Mujer, 50 años.', {ageBand: 'review'}),

  c('eval', 'E01', 'Informe completo', 'Varón de 68 años con VIH. Diabetes tipo 2, hipertensión y dislipemia. Toma 9 medicamentos diarios. Índice de complejidad 14,5. Mala adherencia al TAR. Ingreso hospitalario hace 3 meses. Carga viral indetectable. Consumo de cocaína. Deterioro cognitivo. Fragilidad. Aislamiento social.',
    {ageBand: 'over65', pregnancy: 'no', comorbidities: 'high', polypharmacy: 'high', complexity: 'high', adherenceArt: 'suboptimal', hospitalization: 'recent', viralLoad: 'undetectable', substanceUse: 'yes', neurocognitive: 'yes', frailty: 'yes', socioeconomic: 'review'}),
  c('eval', 'E02', 'Informe mínimo', 'Paciente en seguimiento.', {}),
  c('eval', 'E03', 'Embarazo', 'Embarazada de 20 semanas. Mujer de 31 años.', {pregnancy: 'yes', ageBand: 'under50'}),
  c('eval', 'E04', 'Deseo gestacional', 'Mujer de 33 años con deseo gestacional.', {pregnancy: 'review', ageBand: 'under50'}),
  c('eval', 'E05', 'Prueba de embarazo negativa', 'Mujer de 29 años. Test de embarazo negativo.', {pregnancy: 'no', ageBand: 'under50'}),
  c('eval', 'E06', 'Complejidad bajo el umbral', 'Índice de complejidad 8,5.', {complexity: 'low'}),
  c('eval', 'E07', 'Complejidad exactamente en el umbral (11,25 o inferior)', 'Índice de complejidad 11,25.', {complexity: 'low'}),
  c('eval', 'E08', 'Polimedicación sin recuento', 'Paciente polimedicado.', {polypharmacy: 'review'}),
  c('eval', 'E09', 'Principios activos no son medicamentos', 'Toma 7 principios activos.', {polypharmacy: 'review'}),
  c('eval', 'E10', 'Una sola comorbilidad', 'Hipertensión arterial en tratamiento.', {comorbidities: 'review'}),
  c('eval', 'E11', 'Comorbilidades solo en la familia', 'Padre con diabetes e hipertensión.', {}),
  c('eval', 'E12', 'Sin ingresos en el periodo del modelo', 'Sin ingresos hospitalarios en los últimos 6 meses.', {hospitalization: 'none'}),
  c('eval', 'E13', 'Sin ingresos sin periodo', 'Sin ingresos hospitalarios.', {hospitalization: 'review'}),
  c('eval', 'E14', 'Ingreso antiguo', 'Ingreso hospitalario hace 3 años.', {hospitalization: 'none'}),
  c('eval', 'E15', 'Consumo ocasional', 'Consumo ocasional de alcohol.', {substanceUse: 'review'}),
  c('eval', 'E16', 'Niega consumo', 'Niega consumo de tóxicos.', {substanceUse: 'no'}),
  c('eval', 'E17', 'Prefragilidad', 'Paciente prefrágil.', {frailty: 'review'}),
  c('eval', 'E18', 'Quejas de memoria', 'Refiere quejas de memoria.', {neurocognitive: 'review'}),
  c('eval', 'E19', 'Calidad de vida: solo declaración', 'Calidad de vida afectada.', {qualityOfLife: 'review'}),
  c('eval', 'E20', 'Objetivos de comorbilidad', 'HTA mal controlada.', {comorbidityGoals: 'review', comorbidities: 'review'}),
  c('eval', 'E21', 'Texto en inglés (fuera de alcance del adaptador)', 'Patient confirmed pregnant at 12 weeks. Undetectable viral load.', {pregnancy: 'yes', viralLoad: 'undetectable'}),
  c('eval', 'E22', 'Informe con apartados', 'ANTECEDENTES FAMILIARES: madre con depresión.\nANTECEDENTES PERSONALES: Mujer de 58 años con VIH. Hipertensión y osteoporosis.\nTRATAMIENTO: bictegravir/emtricitabina/tenofovir alafenamida, amlodipino, atorvastatina, omeprazol, alendronato, lorazepam.\nSEGUIMIENTO: carga viral indetectable. Buena adherencia al TAR. Sin ingresos en los últimos 6 meses. No refiere depresión.',
    {ageBand: 'over50', comorbidities: 'high', polypharmacy: 'high', viralLoad: 'undetectable', adherenceArt: 'good', hospitalization: 'none', depression: 'no'})
];
