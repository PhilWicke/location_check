// Manual check against the real services (not part of npm test): node tests/live.smoke.js
import { checkAddress } from '../src/check.js';

const r = await checkAddress(process.argv[2] ?? 'Pariser Platz 1, 10117 Berlin');
console.log(JSON.stringify(r, null, 2));
