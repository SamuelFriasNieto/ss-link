import { readFileSync } from 'node:fs';
import { soundPacing } from '../../../packages/systems/nds/src/sound-pacing';
for (const p of process.argv.slice(2)) console.log(p.split('/').pop(), soundPacing(new Uint8Array(readFileSync(p))) ? 'reconoce el programa de sonido' : 'NO lo reconoce');
