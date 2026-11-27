// Manual check against the real services (not part of npm test): node tests/live.smoke.js "<address>"
import { checkAddress } from '../src/check.js';
import { checkCottbus } from '../src/cottbus.js';

const r = await checkAddress(process.argv[2] ?? 'Pariser Platz 1, 10117 Berlin');
console.log(JSON.stringify({ place: r.place, times: r.times, errors: r.errors }));
const c = await checkCottbus(r.place);
for (const s of c.samples) console.log(s.date, String(s.minutes).padStart(4), s.estimated ? 'est' : '   ', s.line, '@', s.boardAt);
console.log('errors:', c.errors);
