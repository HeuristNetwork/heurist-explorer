import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom, flush } from '../../../shared/test/helpers/fakeDom.js';

const document = installFakeDom();
const VOCAB = JSON.parse(readFileSync(new URL('../src/utils/queryVocabulary.json', import.meta.url), 'utf8'));
const { HFilterBuilderItem, RECORD_LINES_SHOWN } = await import('../src/widgets/filter-builder/HFilterBuilderItem.js');
const { composeQuery, emptyFieldRow } = await import('../src/utils/queryModel.js');

const dbdefs = {
  fieldName: () => '',
  fieldGlobal: () => null,
  fieldType: () => 'freetext',
  vocabRoot: () => 0,
  termTree: () => null
};

/** API stand-in: records by id; every request is kept. */
function api() {
  const requests = [];
  return {
    requests,
    async get(path, { query }) {
      requests.push(query);
      const ids = String(query.q.find((part) => part.ids)?.ids || '').split(',').filter(Boolean);
      return { records: ids.map((id) => ({ rec_ID: id, rec_Title: `Record ${id}` })), pagination: { total: ids.length } };
    }
  };
}

/** A rendered Record ID row (equals) with the given values. */
function recordIdRow(values, deps = {}) {
  const host = document.createElement('div');
  document.body.append(host);
  const changes = [];
  const item = new HFilterBuilderItem({ dbdefs, vocabulary: VOCAB, scopeRtyId: 10, onChange: (event) => changes.push(event), ...deps });
  item.attach(host).render();
  item.setRowModel(emptyFieldRow({ dty: 'ids', kind: 'number', selected: true, op: 'op.equals', values, valueConj: 'any' }));
  return { item, host, changes };
}

test('Record ID equals / not equals: a record list (plan 03a); other operators and no API: the number input', () => {
  const client = api();
  const { item, host } = recordIdRow(['151'], { apiClient: client });
  assert.equal(item._inputOf('op.equals'), 'linkedrecord');
  assert.equal(item._inputOf('op.not_equals'), 'linkedrecord');
  assert.equal(item._inputOf('op.gt'), 'number');
  assert.ok(host.querySelector('.h-value-combo'), 'a record picker');
  const plain = recordIdRow(['151']);
  assert.equal(plain.item._inputOf('op.equals'), 'number');
  assert.equal(plain.host.querySelector('.h-value-combo'), null);
});

test('a long list: the first lines, Show all (N) and Remove all; titles with one request; values joined by OR', async () => {
  const client = api();
  const values = Array.from({ length: 12 }, (_, index) => String(100 + index));
  const { host, item } = recordIdRow(values, { apiClient: client, browseRecords: async () => null });
  await flush();
  assert.equal(host.querySelectorAll('.h-value-combo').length, RECORD_LINES_SHOWN);
  assert.equal(host.querySelector('.h-fbitem-showall').textContent, 'Show all (12)');
  assert.ok(host.querySelector('.h-fbitem-removeall'));
  assert.equal(client.requests.length, 1, 'one request for the titles of the shown lines');
  assert.equal(client.requests[0].q[0].ids.split(',').length, RECORD_LINES_SHOWN);
  assert.ok(!host.querySelector('select.h-fbitem-conj'), 'no AND / OR choice');
  assert.ok(host.querySelector('.h-fbitem-conjlabel'));
  assert.deepEqual(composeQuery({ rtyId: 10, conjunction: 'all', sort: [], rows: [item.getRowModel()] }, VOCAB),
    [{ t: '10' }, { ids: values.join(',') }]);
  host.querySelector('.h-fbitem-removeall').click();
  assert.deepEqual(item.getRowModel().values, ['']);
});

test('+ puts the new value first; an ID list item adds its records in place of its line, known ones skipped', () => {
  const client = api();
  const { host, item } = recordIdRow(['151', '152'], { apiClient: client });
  host.querySelector('.h-fbitem-addval').click();
  assert.deepEqual(item.getRowModel().values, ['', '151', '152']);
  item._addRecords(['152', '153', '154'], 0);
  assert.deepEqual(item.getRowModel().values, ['153', '154', '151', '152']);
});

test('equals -> not equals keeps the list; Show all gives the list to the record manager and takes the result', async () => {
  const client = api();
  const asked = [];
  const browseRecords = async (options) => {
    asked.push(options);
    return [7, 8];
  };
  const values = Array.from({ length: 11 }, (_, index) => String(200 + index));
  const { host, item } = recordIdRow(values, { apiClient: client, browseRecords });
  const select = host.querySelector('.h-fbitem-op');
  select.value = 'op.not_equals';
  select.dispatchEvent(new Event('change'));
  assert.equal(item.getRowModel().values.length, 11);
  await item._openList();
  assert.equal(asked[0].selectMode, 'select_multi');
  assert.deepEqual(asked[0].recordTypes, [10]);
  assert.equal(asked[0].allowAddition, false);
  assert.deepEqual(asked[0].collection.ids, values.map(Number));
  assert.deepEqual(item.getRowModel().values, ['7', '8']);
  assert.deepEqual(composeQuery({ rtyId: 10, conjunction: 'all', sort: [], rows: [item.getRowModel()] }, VOCAB),
    [{ t: '10' }, { ids: '-7,8' }]);
  // Browse: the picked records (7, 8 again) are in the list already
  await item._browse();
  assert.deepEqual(item.getRowModel().values, ['7', '8'], 'known records are skipped');
  assert.equal(asked[1].collection, undefined, 'Browse is the ordinary multi select');
});

test('a record of the list is not offered again by the picker of another line, and not added twice', async () => {
  const client = {
    async get() {
      return { records: [{ rec_ID: '151', rec_Title: 'A' }, { rec_ID: '152', rec_Title: 'B' }, { rec_ID: '153', rec_Title: 'C' }],
        pagination: { total: 3 } };
    }
  };
  const { item } = recordIdRow(['151', '', '152'], { apiClient: client });
  const line = item._lineSource(item._recordSource(), 1);
  const result = await line.load({ text: '' });
  assert.deepEqual(result.items.map((entry) => entry.value), [153], 'the records of the other lines are left out');
  assert.equal(result.total, 1);
  assert.equal(line.labelFor(151), 'A', 'labels come from the shared source');
  // the picker of the line with 151 still offers 151 (its own value)
  assert.deepEqual((await item._lineSource(item._recordSource(), 0).load({})).items.map((entry) => entry.value), [151, 153]);
  // a stale pick of a record already in the list: the line keeps its value
  const widget = item._valueWidgets[1];
  widget.setValue(152);
  widget.container.dispatchEvent(new Event('h-input-change', { bubbles: true }));
  assert.deepEqual(item.getRowModel().values, ['151', '', '152']);
  assert.equal(widget.getValue(), null);
});

test('a new record type of the filter: the record pickers list records of that type (new source, lines again)', () => {
  const client = api();
  const { host, item } = recordIdRow(['151'], { apiClient: client });
  const before = item._recordSource();
  const combo = host.querySelector('.h-value-combo');
  item.setScope(10);
  assert.equal(host.querySelector('.h-value-combo'), combo, 'the same type: nothing changes');
  item.setScope(12);
  assert.notEqual(host.querySelector('.h-value-combo'), combo, 'the lines are rendered again');
  const after = item._recordSource();
  assert.notEqual(after, before);
  assert.equal(after.rtyId, '12');
  assert.deepEqual(item.getRowModel().values, ['151'], 'the values stay');
});
