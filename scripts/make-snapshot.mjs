// Genera tests/fixtures/calc-snapshot.json con el motor ORIGINAL (evaluateCase) para las respuestas de referencia.
import fs from 'node:fs';
import {GOLD} from '../tests/fixtures/extractor-gold.js';
import {levelOf} from './eval-extractor.js';
const snap = {};
for (const c of GOLD) snap[c.id] = levelOf(Object.entries(c.gold).filter(([, g]) => g !== 'review'));
fs.writeFileSync(new URL('../tests/fixtures/calc-snapshot.json', import.meta.url), JSON.stringify(snap, null, 1) + '\n');
