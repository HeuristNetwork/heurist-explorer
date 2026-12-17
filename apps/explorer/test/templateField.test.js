import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();
const { hasField, withTemplateSelector } = await import('../src/core/templateField.js');
const { RecordEditorHost } = await import('../src/core/RecordEditorHost.js');
const { fieldsToDetails, recordFieldValues } = await import('#shared/data/recordEditValues.js');

const STRUCTURE = { rty: 25, groups: [{ id: 1, children: [
  { dty: 1, type: 'freetext', label: 'Name' }, { dty: 922, type: 'freetext', label: 'Template', max: 1 }
] }] };
const REPORTS = [{ value: '210054', label: 'Record card', file: 'card' }, { value: '210056', label: 'Team', file: 'team' }];
const field = (structure) => structure.groups[0].children[1];
const select = (value, options = {}) => withTemplateSelector(STRUCTURE, {
  dty: 922, reports: REPORTS, record: value == null ? null : { details: { 922: [value] } }, ...options
});

/** Value saved without a change. */
const saved = (value, options) => {
  const structure = select(value, options);
  return fieldsToDetails(recordFieldValues({ details: { 922: [value] } }, structure), structure)['922'];
};

test('the template field is a list of reports; popup modes for a Map Layer only', () => {
  const plain = field(select(null));
  assert.equal(plain.type, 'enum');
  assert.deepEqual(plain.terms.map((term) => term.id), ['210054', '210056']);
  assert.deepEqual(field(select(null, { popupModes: true })).terms.map((term) => term.id),
    ['none', 'basic', 'builtin', 'standard', '210054', '210056']);
  assert.equal(field(STRUCTURE).type, 'freetext', 'the cached structure is not changed');
  assert.equal(hasField(STRUCTURE, 922), true);
  assert.equal(hasField(STRUCTURE, 923), false);
});

test('a stored template name keeps its value and shows the title of its report', () => {
  assert.deepEqual(field(select('card.tpl')).terms.map((term) => [term.id, term.label]), [['card.tpl', 'Record card'], ['210056', 'Team']]);
  assert.ok(field(select('other.tpl')).terms.some((term) => term.id === 'other.tpl'), 'unknown value');
  for (const value of ['card.tpl', 'card', 'other.tpl', 'none', '210054']) assert.deepEqual(saved(value), [value]);
  assert.deepEqual(saved({ value: 'card.tpl', hidden: true }), [{ value: 'card.tpl', hidden: true }]);
});

test('a website stores the template file name', () => {
  assert.deepEqual(field(select(null, { storeFile: true })).terms.map((term) => term.id), ['card.tpl', 'team.tpl']);
  assert.deepEqual(saved('card', { storeFile: true }), ['card']);
});

test('the record editor gives the selector for any record type, a text input when the reports can not be read', async () => {
  const codes = { DT_SMARTY_TEMPLATE: 922, RT_MAP_LAYER: 25, RT_CMS_HOME: 51 };
  const dbdefs = { dbconst: (name) => codes[name] ?? null };
  const host = new RecordEditorHost({ apiClient: { get: async () => ({}), request: async () => ({}) }, baseUrl: 'http://localhost/h/', database: 'x', getDbDefs: () => dbdefs, ensureDbDefs: async () => dbdefs });
  const previous = globalThis.fetch;
  const item = { id: '210054', title: 'Record card', file: 'card.tpl', isCardView: true };
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ records: [], meta: { items: { 210054: item } } }) });
  try {
    const ids = async (rty) => field(await host._templateSelector({ ...STRUCTURE, rty }, null, dbdefs)).terms.map((term) => term.id);
    assert.deepEqual(await ids(25), ['none', 'basic', 'builtin', 'standard', '210054']);
    assert.deepEqual(await ids(10), ['210054']);
    assert.deepEqual(await ids(51), ['card.tpl']);
    globalThis.fetch = async () => { throw new Error('offline'); };
    assert.equal(await host._templateSelector(STRUCTURE, null, dbdefs), STRUCTURE);
  } finally {
    globalThis.fetch = previous;
  }
});
