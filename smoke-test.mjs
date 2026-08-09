import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const elements = new Map();
const makeElement = (initial = {}) => ({
  value: '',
  checked: false,
  textContent: '',
  innerHTML: '',
  disabled: false,
  classList: { toggle() {} },
  setAttribute() {},
  addEventListener() {},
  appendChild() {},
  ...initial,
});

for (const id of [
  'inputs', 'inputCountLabel', 'addInputBtn', 'searchBtn', 'summary', 'results',
  'errorBox', 'limitCharsToggle', 'limitCharsWrap', 'limitCharsInput',
  'xWordToggle', 'xWordDictWrap', 'maxResults',
]) {
  elements.set(id, makeElement());
}
elements.get('maxResults').value = '5000';
elements.set('input1', makeElement({ value: 'か' }));
elements.set('input2', makeElement({ value: '' }));

const targetDictChecks = [{ value: 'test', checked: true }];
const context = {
  console,
  EMBEDDED_DICT_TEXT: {
    kobuta: 'かみなり\nみなり\nかくさ\nさく',
    general: '', item: '', roma: '', english: '',
  },
  document: {
    getElementById(id) { return elements.get(id) || null; },
    querySelectorAll(selector) {
      if (selector === 'input[name="targetDict"]:checked') return targetDictChecks;
      return [];
    },
    createElement() { return makeElement(); },
  },
};
vm.createContext(context);
vm.runInContext(readFileSync(new URL('./app.js', import.meta.url), 'utf8'), context);

const maps = vm.runInContext(`[
  buildCandidatesBySignature('か', ['かみなり', 'みなり', 'かくさ', 'さく']),
  buildCandidatesBySignature('', ['かみなり', 'みなり', 'かくさ', 'さく'])
]`, context);
const shared = [...maps[0].keys()].filter((signature) => maps[1].has(signature));
const pairs = shared.flatMap((signature) =>
  maps[0].get(signature).flatMap((left) => maps[1].get(signature).map((right) => `${left}・${right}`)),
);

assert.deepEqual(pairs.sort(), ['かくさ・さく', 'かみなり・みなり'].sort());

const normalized = vm.runInContext(`state.inputs = ['か', '']; validateInputs().inputs`, context);
assert.equal(normalized.length, 2);
assert.equal(normalized[0], 'か');
assert.equal(normalized[1], '');

console.log('空欄を含む交代アナグラム検索: OK');
