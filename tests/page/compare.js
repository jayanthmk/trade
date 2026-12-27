// node tests/page/compare.js a.json b.json : exit 1 and list every tab whose rows or markup differ
const fs = require('fs'); const [A, B] = process.argv.slice(2).map(f => JSON.parse(fs.readFileSync(f)));
let bad = 0, n = 0;
for (const id of Object.keys(A)) { for (const t of new Set([...Object.keys(A[id].tabs), ...Object.keys(B[id].tabs)])) {
  n++; const a = A[id].tabs[t], b = B[id].tabs[t];
  if (!a || !b || a.h !== b.h || a.rows !== b.rows) { bad++; console.log('DIFF', id, t, a ? a.rows + '/' + a.h : '-', b ? b.rows + '/' + b.h : '-'); } }
  if (JSON.stringify(A[id].errors) !== JSON.stringify(B[id].errors)) { bad++; console.log('ERRORS differ', id, A[id].errors.length, B[id].errors.length); } }
console.log(`page fingerprint: ${n - bad} of ${n} views identical` + (bad ? `, ${bad} DIFFER` : '')); process.exit(bad ? 1 : 0);
