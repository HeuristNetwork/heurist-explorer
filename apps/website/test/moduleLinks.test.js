/**
 * Links between the modules of a page in the designer (plan 27l1 §3.8-3.9): the fields On selection of the section
 * Records and selection (values, result, issues), setInstance with `records.select`, the rows of the dialog Module links.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();
const { CmsRecordDocument } = await import('#shared/site/cmsEdit.js');
const { recordsForm, recordsIssues, recordsResult, recordsValues } = await import('../src/designer/widgetForms.js');
const { moduleLinkRows, moduleLinksTable } = await import('../src/designer/moduleLinks.js');

const RULES = [{ query: { t: '5', 'lt:15': [] }, levels: [], name: 'Places' }];
const SOURCES = [{ id: 'links', label: 'Links' }, { id: 'module:m1', label: 'Module: Map (b)' }];
const SELECTIONS = [{ id: 'select:d1', label: 'Data (a)' }, { id: 'select:m1', label: 'Map (b)' }];
const FILTERS = { f1: { kind: 'widget', type: 'filter' }, f2: { kind: 'widget', type: 'filter' } };

test('recordsForm: one source in Records from, its module or rule shown by showWhen', () => {
  const fields = recordsForm({ type: 'data', sources: SOURCES, selections: SELECTIONS }).groups[0].children;
  const byName = (name) => fields.find((field) => field.name === name);
  assert.deepEqual(byName('recordsFrom').terms.map((term) => term.id), ['own', 'page', 'module', 'select']);
  assert.deepEqual(byName('dataModule').showWhen, { recordsFrom: 'module' });
  assert.deepEqual(byName('selectModule').terms.map((term) => term.id), ['select:d1', 'select:m1']);
  assert.deepEqual(byName('selLevel').showWhen, { recordsFrom: 'select' });
  assert.equal(byName('query').label, 'Own query');
  assert.equal(byName('filterWidget'), undefined, 'one Filter widget at most: no selector');
  const two = recordsForm({ type: 'data', sources: [...SOURCES, { id: 'filter:f1', label: 'F1' }, { id: 'filter:f2', label: 'F2' }] });
  const widget = two.groups[0].children.find((field) => field.name === 'filterWidget');
  assert.deepEqual(widget.terms.map((term) => term.id), ['all', 'filter:f1', 'filter:f2']);
  const plain = recordsForm({ type: 'data' }).groups[0].children.find((field) => field.name === 'recordsFrom');
  assert.deepEqual(plain.terms.map((term) => term.id), ['own', 'page'], 'no modules: no module choices');
  assert.equal(recordsForm({ type: 'recordview', selections: SELECTIONS }).groups[0].children.some((field) => field.name === 'selRules'), false);
});

test('recordsValues / recordsResult: each choice and back; several stored sources read as one', () => {
  const instance = { type: 'data', records: { from: ['links', 'select:d1'], select: { d1: { rules: RULES, level: 1 } } } };
  const values = recordsValues(instance, {});
  assert.equal(values.recordsFrom, 'select');
  assert.equal(values.selectModule, 'select:d1');
  assert.deepEqual(JSON.parse(values.selRules), RULES);
  assert.deepEqual(recordsResult(values, 'data', {}).records, { from: ['select:d1'], select: { d1: { rules: RULES, level: 1 } } },
    'the first source only');
  assert.deepEqual(recordsResult({ recordsFrom: 'module', dataModule: 'module:m1', query: '', selection: true }, 'data', {}),
    { records: { from: ['module:m1'] }, selection: true, dataSource: null });
  assert.deepEqual(recordsResult({ recordsFrom: 'module', dataModule: 'module:m1', query: '[{"t":"10"}]' }, 'data', {}),
    { records: { from: ['own', 'module:m1'] }, selection: true, dataSource: { query: [{ t: '10' }] } }, 'records at start');
  assert.deepEqual(recordsResult({ recordsFrom: 'page', filterWidget: 'all', query: '' }, 'data', FILTERS).records, null, 'the default');
  assert.deepEqual(recordsResult({ recordsFrom: 'page', filterWidget: 'filter:f2', query: '' }, 'data', FILTERS).records,
    { from: ['links', 'filter:f2'] });
  assert.equal(recordsValues({ type: 'data', records: { from: ['links', 'filter:f2'] } }, FILTERS).filterWidget, 'filter:f2');
  assert.equal(recordsValues({ type: 'data' }, FILTERS).filterWidget, 'all');
  assert.deepEqual(recordsResult({ recordsFrom: 'own', query: '[{"t":"10"}]' }, 'data', {}).records, { from: ['own'] });
  assert.equal(recordsValues({ type: 'data', records: { from: ['own', 'module:m1'] }, dataSource: { query: [{ t: '1' }] } }).query, '[{"t":"1"}]');
});

test('recordsIssues: Own query only needs a query, a module is required, the rule is optional', () => {
  assert.equal(recordsIssues({ recordsFrom: 'own', query: '' }, 'data')[0].field, 'query');
  assert.deepEqual(recordsIssues({ recordsFrom: 'page', query: '' }, 'data'), [], 'the query is optional');
  assert.equal(recordsIssues({ recordsFrom: 'page', query: 'not json' }, 'data')[0].field, 'query');
  assert.equal(recordsIssues({ recordsFrom: 'module', query: '' }, 'data')[0].field, 'dataModule');
  assert.deepEqual(recordsIssues({ recordsFrom: 'select', selectModule: 'select:d1', selRules: '' }, 'data'), [], 'no rule: the selected records');
  assert.equal(recordsIssues({ recordsFrom: 'select', selRules: '' }, 'data')[0].field, 'selectModule');
  assert.deepEqual(recordsIssues({ recordsFrom: 'select', selectModule: 'select:d1', selRules: JSON.stringify(RULES) }, 'data'), []);
});

test('Selection in a module without a rule: the selected records, or the stored query on the selection (2026-12-05)', () => {
  assert.deepEqual(recordsResult({ recordsFrom: 'select', selectModule: 'select:d1', selRules: '', query: '' }, 'data', {}).records,
    { from: ['select:d1'], select: { d1: { query: [{ ids: '$SELECTED$' }] } } });
  const stored = [{ t: '10' }, { ids: '$SELECTED$' }];
  const values = recordsValues({ type: 'map', records: { from: ['select:d1'], select: { d1: { query: stored } } } }, {});
  assert.equal(values.recordsFrom, 'select');
  assert.equal(values.selRules, '');
  assert.deepEqual(recordsResult(values, 'map', {}).records, { from: ['select:d1'], select: { d1: { query: stored } } },
    'kept on Apply');
  assert.deepEqual(recordsResult({ ...values, selRules: JSON.stringify(RULES), selLevel: '1' }, 'map', {}).records.select,
    { d1: { rules: RULES, level: 1 } }, 'a rule replaces it');
});

test('setInstance keeps records.select', () => {
  const doc = new CmsRecordDocument({
    config: JSON.stringify({ schema: 'heurist-cms/4', instances: { d2: { kind: 'module', type: 'data' } } }) });
  doc.setInstance('d2', { records: { from: ['select:d1'], select: { d1: { query: [{ ids: '$SELECTED$' }] } } }, selection: false });
  assert.deepEqual(doc.instance('d2').records, { from: ['select:d1'], select: { d1: { query: [{ ids: '$SELECTED$' }] } } });
  doc.setInstance('d2', { records: { from: ['links'], select: {} } });
  assert.deepEqual(doc.instance('d2').records, { from: ['links'] });
});

test('moduleLinkRows: sources, actions On selection and sharing per module; the table with pens', () => {
  const instances = {
    d1: { kind: 'module', type: 'data' },
    d2: { kind: 'module', type: 'data', selection: false, records: { from: ['module:m1', 'select:d1'], select: { d1: { rules: RULES, level: 1 } } } },
    m1: { kind: 'module', type: 'map', records: { from: ['own'] }, dataSource: { query: [{ t: '10' }] } },
    w1: { kind: 'widget', type: 'menu' }
  };
  const items = [['d1', 'Data (a)'], ['d2', 'Data (b)'], ['m1', 'Map (c)'], ['w1', 'Menu (d)']]
    .map(([instanceId, name]) => ({ instanceId, nodeId: name, name }));
  const rows = moduleLinkRows(items, instances, [{ id: 'links', label: 'Links' }, { id: 'module:m1', label: 'Module: Map (c)' }]);
  assert.deepEqual(rows.map((row) => row.instanceId), ['d1', 'd2', 'm1']);
  assert.equal(rows[0].from, 'Page search');
  assert.equal(rows[1].from, 'Data of Map (c)');
  assert.equal(rows[1].onSelection, 'Selection in Data (a): Expansion rule (level 1)');
  assert.equal(rows[1].shares, false);
  assert.equal(rows[2].from, 'Own query');
  const plain = moduleLinkRows([{ instanceId: 'm2', nodeId: 'm2', name: 'Map' }],
    { m2: { kind: 'module', type: 'map', records: { from: ['select:d1'], select: { d1: { query: [{ ids: '$SELECTED$' }] } } } } }, []);
  assert.equal(plain[0].onSelection, 'Selection in d1: Selected records', 'no rule');
  const edited = [];
  const table = moduleLinksTable(rows, (row) => edited.push(row.instanceId));
  const pens = table.querySelectorAll('button');
  assert.equal(pens.length, 3);
  pens[1].click();
  assert.deepEqual(edited, ['d2']);
  assert.equal(moduleLinksTable(rows, null).querySelectorAll('button').length, 0, 'read only');
});
