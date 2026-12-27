// Page lint (CI): catches undefined names (a missing helper = a ReferenceError at click time), duplicate declarations and dead keys across the concatenated js/ files.
//   cat js/*.js > /tmp/page_all.js && npx eslint@9 --config tests/page/eslint.config.js /tmp/page_all.js     (needs `npm i globals`)
const globals = require('globals');
module.exports = [{ files: ['**/*.js'], languageOptions: { ecmaVersion: 2023, sourceType: 'script', globals: { ...globals.browser, ApexCharts: 'readonly' } },
  rules: { 'no-undef': 'error', 'no-redeclare': 'error', 'no-dupe-keys': 'error', 'no-const-assign': 'error', 'no-dupe-args': 'error', 'no-unsafe-negation': 'error', 'use-isnan': 'error', 'valid-typeof': 'error', 'no-unsafe-finally': 'error', 'getter-return': 'error' } }];
