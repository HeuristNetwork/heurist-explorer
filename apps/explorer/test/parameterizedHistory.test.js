/**
 * A Filter Form search is reopened from the history (also at start) with its parameters: the filled query never
 * replaces the saved one (2027-01-02).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();
globalThis.Node ??= globalThis.HTMLElement;
const { normalizeDataSource } = await import('#shared/data/DataSource.js');
const { resolveQueryParameters } = await import('#shared/data/queryParameters.js');
const { DataSourceHistory } = await import('../src/core/DataSourceHistory.js');
const { ExplorerApplication } = await import('../src/core/ExplorerApplication.js');
const { querySourceDetails } = await import('../src/core/querySourceRecord.js');
const { QuerySourcePanel } = await import('../src/widgets/query-source/QuerySourcePanel.js');

const TEMPLATE = [{ t: '10' }, { 'f:1': '$X1$' }, { 'lt:240': [{ t: '48' }, { 'f:237': '$X2$' }] }, { sortby: 'f:10' }];
const FORM = { version: 1, groups: [{ id: 'main', children: [{ input: 'X1' }, { input: 'X2' }] }] };
const VALUES = { X1: 'Goya', X2: '' };
const dbdefs = { dbconst: (name) => ({ DT_NAME: 1, DT_QUERY_STRING: 12, DT_FILTER_FORM: 1165, TRM_YES: 5444, TRM_NO: 5442 })[name] || 0 };
const source = (q, reference = { type: 'source', id: 7 }) => normalizeDataSource({
  reference, title: 'Painters', request: { q }, presentation: { filterForm: FORM }
});
const filled = resolveQueryParameters(TEMPLATE, VALUES, FORM).q;

function storage() {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
}

/** Explorer with a history and a panel that records what it is given. */
function explorer(store, saved = null) {
  const application = Object.create(ExplorerApplication.prototype);
  const opened = [];
  Object.assign(application, {
    config: {}, history: new DataSourceHistory({ database: 'demo', storage: store }), isInlineSourceEditor: () => false,
    querySources: { resolveDataSource: async () => saved },
    querySourcePanel: { setDataSource: (value, options) => opened.push([value, options]) }
  });
  return { application, opened };
}

for (const reference of [{ type: 'source', id: 7 }, { type: 'query' }]) {
  test(`reload after a Filter Form search opens the form with the values (${reference.type})`, async () => {
    const store = storage();
    const before = explorer(store).application;
    const panel = new QuerySourcePanel();
    // as the form's onSubmit: the draft's reference with the filled query
    let submit;
    panel.getDraftDataSource = () => source(TEMPLATE, reference);
    panel._execute = (value) => { submit = value; };
    panel._setFilterFormVisible = () => {};
    const { HFilterForm } = await import('#shared/widgets/filter/HFilterForm.js');
    const { attach, render } = HFilterForm.prototype;
    HFilterForm.prototype.attach = function (host, options) { this.given = options; return this; };
    HFilterForm.prototype.render = function () { return this; };
    try {
      panel.formHost = document.createElement('div');
      await panel.openFilterForm({ values: VALUES });
      panel.form.given.onSubmit({ query: { q: filled, extent: null }, values: VALUES });
    } finally { Object.assign(HFilterForm.prototype, { attach, render }); }
    before.querySourcePanel = panel;
    before._addToHistory(normalizeDataSource(submit));

    const { application, opened } = explorer(store);
    await application.activateHistoryEntry(application.history.list()[0]);
    assert.equal(opened.length, 1);
    assert.deepEqual(opened[0][0].request.q, TEMPLATE);
    assert.deepEqual(opened[0][0].presentation.filterForm, FORM);
    assert.equal(opened[0][0].reference.type, reference.type);
    assert.deepEqual(opened[0][1].values, VALUES);
  });
}

test('an old entry with the filled query only opens the saved query', async () => {
  const store = storage();
  const { application, opened } = explorer(store, source(TEMPLATE));
  application.history.add(source(filled));
  await application.activateHistoryEntry(application.history.list()[0]);
  assert.deepEqual(opened[0][0].request.q, TEMPLATE);
});

test('the filled query with the Filter Form is refused by save; the template and a plain query are saved', () => {
  assert.throws(() => querySourceDetails(source(filled), dbdefs), /lost the parameters/);
  assert.deepEqual(JSON.parse(querySourceDetails(source(TEMPLATE), dbdefs).details['12'][0]), TEMPLATE);
  const plain = normalizeDataSource({ reference: { type: 'source', id: 7 }, request: { q: filled } });
  assert.deepEqual(JSON.parse(querySourceDetails(plain, dbdefs).details['12'][0]), filled);
});
