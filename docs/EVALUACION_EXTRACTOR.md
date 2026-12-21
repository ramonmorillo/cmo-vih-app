# Evaluación del CMO Clinical Extractor en CMO-VIH Pro (diciembre de 2026)

> **Aviso.** Banco **sintético** redactado por el equipo de desarrollo (34 casos ficticios; ninguna historia real). Mide la mecánica del extractor, **no** su validez clínica. La validación clínica con casos reales desidentificados está **[PENDIENTE: protocolo y revisión por farmacéutico/infectólogo]**.

## Alcance y garantías
- Se añade `assets/extractor/adapter.js` (16 variables, declarativo) sobre el núcleo común DS 0.4.0 (`assets/cmo-ds/`).
- **No se modifican** `config.js` (pesos y automatismos), `cmo-engine.js` (puntos de corte 7/15, prioridad automática por embarazo) ni `ai-module.js` (extractor anterior, conservado como línea base): los tres siguen fijados por hash (`tests/fixtures/clinical.sha256.json`).
- Toda extracción es una **propuesta pendiente de validación profesional**; solo lo verde con evidencia explícita es confirmable en bloque. Derivadas, manuales y no evaluables nunca son verdes.
- Local, sin red ni almacenamiento persistente; la fecha de referencia se pasa como parámetro.

## Cobertura por variable
| Resolución | Variables |
|---|---|
| Extraíble | embarazo, edad, índice de complejidad (numérico), adherencia al TAR / concomitante, hospitalización (ventana de 6 meses), depresión, uso de sustancias, deterioro neurocognitivo, fragilidad, carga viral |
| Derivable (máx. ámbar) | comorbilidades (≥2 distintas afirmadas), polifarmacia por lista de medicamentos |
| Manual / entrevista | calidad de vida, vulnerabilidad socioeconómica, objetivos farmacológicos de comorbilidades (el modelo no define criterio operativo ni instrumento) |

## Resultados (`npm run eval:extractor`)
| Conjunto | Versión | Sensibilidad | VPP | F1 | FN | FP | Firmes correctas/esperadas | Firmes indebidas | Valor erróneo | Errores puntuación | Prioridad sobreestimada | ms/caso |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Dev (12) | extractor anterior (ai-module) | 82,4 % (14/17) | 93,3 % | 87,5 | 3 | 1 | 8/12 | 4 | 2 | 6 | 0 | 0,80 |
| Dev (12) | CMO Clinical Extractor | 100,0 % (17/17) | 100,0 % | 100,0 | 0 | 0 | 10/12 | 0 | 0 | 0 | 0 | 4,83 |
| Eval (22) | extractor anterior (ai-module) | 61,9 % (26/42) | 96,3 % | 75,4 | 16 | 1 | 18/30 | 6 | 2 | 7 | 1 | 0,06 |
| Eval (22) | CMO Clinical Extractor | 95,2 % (40/42) | 100,0 % | 97,6 | 2 | 0 | 24/30 | 0 | 0 | 0 | 0 | 0,92 |
| Total (34) | extractor anterior (ai-module) | 67,8 % (40/59) | 95,2 % | 79,2 | 19 | 2 | 26/42 | 10 | 4 | 13 | 1 | 0,05 |
| Total (34) | CMO Clinical Extractor | 96,6 % (57/59) | 100,0 % | 98,3 | 2 | 0 | 34/42 | 0 | 0 | 0 | 0 | 0,52 |

Definiciones: la referencia codifica cada variable como valor de opción, `review` (dudoso, derivado, solo familiar) o sin información. «Firme» = verde con valor; ámbar/rojo = revisión; gris = sin información. Los ms/caso incluyen la compilación inicial de expresiones y no miden rendimiento.

## Lectura crítica (interpretación, no dato)
1. **Lo robusto:** 0 propuestas firmes indebidas, 0 errores de valor/puntuación y 0 sobreestimación de prioridad en este banco, frente a 10 firmes indebidas, 13 errores de puntuación y 1 sobreestimación del extractor anterior (p. ej., una sola comorbilidad leída como «<2», calidad de vida inferida de «fatiga», objetivos de comorbilidad con umbrales de HbA1c/PA ajustados al caso de ejemplo, positivos en antecedentes familiares).
2. **Sesgo de la referencia:** la escribió el mismo equipo que el adaptador. El banco de evaluación no es ciego, y la sensibilidad/VPP del 96,6 %/100 % no debe leerse como rendimiento esperado en práctica real.
3. **Correcciones posteriores a la primera ejecución (transparencia):**
   - Referencia D09 (antecedentes familiares): la había codificado como «sin información»; la convención del banco es `review` para menciones solo familiares. Se corrigió la referencia, no el adaptador.
   - Adaptador: tras la primera ejecución, el caso E04 (conjunto de evaluación) reveló que «deseo gestacional» no se detectaba; se añadió la regla (propone embarazo **en revisión**, no firme). Por ello el conjunto *eval* no es estrictamente ciego.
   - Antes de la evaluación se corrigieron, en desarrollo, la lectura de «Varón de N años con VIH» y el consumo ocasional/prefragilidad.
4. **Límite de idioma:** el caso E21 (inglés) no se detecta (2 FN). El léxico del núcleo es español; el inglés y el portugués de la interfaz **[PENDIENTE]**. El adaptador no propone nada en esos idiomas (no inventa); mientras tanto debe mantenerse el extractor anterior para ellos, con sus limitaciones.
5. **Coste de la prudencia:** 34/42 variables con valor esperado se proponen en verde; el resto queda en ámbar y requiere confirmación.

## Supuestos a validar clínicamente
- **Edad:** «mayor de 50» = >50 y «mayor de 65» = >65; la edad exacta de 50 queda en revisión (el modelo no la define) **[PENDIENTE]**.
- **Comorbilidades «relevantes»:** el modelo no enumera cuáles; se cuentan comorbilidades crónicas comunes distintas afirmadas (≥2 ⇒ alto, siempre ámbar); una sola ⇒ revisión **[PENDIENTE: lista de comorbilidades relevantes]**.
- **Polifarmacia:** recuento declarado de medicamentos (≥6) o lista de medicamentos crónicos activos distintos; los principios activos declarados quedan en revisión (el modelo cuenta medicamentos).
- **Índice de complejidad:** solo con valor numérico explícito; el modelo no nombra el instrumento **[PENDIENTE: confirmar índice]**. Valor = 11,25 ⇒ bajo («11,25 o inferior»).
- **Carga viral:** «indetectable» y «<N copias» ⇒ indetectable; una cifra cuantificada sin «<» queda en revisión porque el modelo no define el umbral **[PENDIENTE: umbral del laboratorio]**. El extractor anterior la daba como detectable firme.
- **Hospitalización:** ventana de 6 meses; sin periodo explícito ⇒ revisión.
- **Calidad de vida, objetivos de comorbilidad y vulnerabilidad socioeconómica:** sin criterio operativo en el modelo ⇒ solo evidencia y entrevista, nunca verde **[PENDIENTE: instrumento/criterio]**.
- **Sexo masculino ⇒ sin embarazo:** derivado, ámbar; confirmar si sexo registrado y género difieren.
- Diccionario de fármacos: **[PENDIENTE: revisión por farmacéutico de hospital]**.

## Limitaciones
- Sin integración aún en la interfaz (`ui.js`/`app.js` siguen usando `ai-module.js`): el panel «Extracción asistida de información clínica» queda **[PENDIENTE]**.
- Texto libre en español; no se evalúan tablas pegadas ni OCR.
- Pruebas: `npm test` (84/84: 68 previas + 16 nuevas). Sin validación clínica externa.

## Reproducir
```bash
npm test
npm run eval:extractor      # añadir -v para ver los errores por caso
node scripts/make-snapshot.mjs   # solo si cambia el banco de referencia
```

## Interfaz: panel «Extracción asistida de información clínica»
Integrado con el componente común del DS (`src/cmo-ds/cmo-extractor-panel.js` + `.css`, clases `.cmo-xp*`, sin `!important`) sobre el adaptador de esta herramienta. Sustituye el cuadro de texto y el botón «Analizar» de la etapa de texto por el panel; las decisiones se escriben con `updateField` (origen `ai`, `clinicianConfirmed:true` solo tras confirmar/corregir), por lo que el motor y la puerta de revisión existentes no cambian. El texto pegado ya no se guarda en el estado del caso (antes `patientCase.narrative` se persistía en el borrador local); `ai-module.js` se conserva para sus pruebas de regresión pero la interfaz ya no lo invoca. Los cambios de estado dentro del panel no vuelven a dibujar la etapa (para no destruirlo).
- Confirmar / corregir / rechazar / deshacer / limpiar; icono + texto de estado (✔ ⚠ ✖ ○, sin porcentajes); evidencia con la expresión localizada; «Pregunta sugerida» por variable no firme; entrevista farmacéutica sugerida (reglas locales); análisis de incertidumbre con el algoritmo ORIGINAL (si no es fiable, lo dice).
- Nunca sobrescribe un dato manual sin confirmación explícita; la confirmación en bloque solo incorpora propuestas explícitas ya revisadas; manuales y derivadas nunca son confirmables en bloque.
- El texto pegado se borra al analizar y no se guarda; el contenido dinámico se escapa. **[PENDIENTE]** evaluación de usabilidad con farmacéuticos.
