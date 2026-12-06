const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const source = fs.readFileSync(require('node:path').join(__dirname, '../lib/sync.ts'), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const scope = { exports: {}, require: () => ({}) };
vm.runInNewContext(code + '\nexports.parse = parseAdpResults;', scope);
const parse = scope.exports.parse;
for (const [status, accepted, rejected, perLine] of [[201, 9, 0, 201], [409, 0, 9, 409], [207, 1, 1, 400]]) {
  const results = parse({ status, body: { accepted, rejected, results: [{ sourceRef: 'DEL-1', status: perLine }] } });
  assert.equal(results.get('DEL-1').status, perLine);
}
const alternate = parse({ status: 207, body: { accepted: ['DEL-OK'], rejected: [{ sourceRef: 'DEL-BAD', error: 'Unknown employee' }] } });
assert.equal(alternate.get('DEL-OK').status, 201);
assert.equal(alternate.get('DEL-BAD').status, 400);
console.log('ADP numeric counts, duplicate retry, partial response and alternate result arrays PASS');
