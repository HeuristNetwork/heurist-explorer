import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom, flush } from './helpers/fakeDom.js';

installFakeDom();
globalThis.Node ??= globalThis.HTMLElement;
globalThis.queueMicrotask ??= (fn) => Promise.resolve().then(fn);
const { HSymbolEditor } = await import('../src/widgets/symbology/HSymbolEditor.js');
const { HImageFilterEditor } = await import('../src/widgets/symbology/HImageFilterEditor.js');
const { HThematicMapEditor } = await import('../src/widgets/symbology/HThematicMapEditor.js');
const symbology = await import('../src/symbology/symbology.js');
const normalize = await import('../src/symbology/normalizeMapSymbol.js');
const { effectiveSymbol, sparseSymbol } = symbology;

test('HSymbolEditor shows the effective symbol; unchanged it saves nothing new', async () => {
  const parent = effectiveSymbol({ color: '#0000ff' });
  const shown = effectiveSymbol({ weight: 7 }, parent);
  const editor = new HSymbolEditor().attach(document.createElement('div'), { mode: 'symbol', value: shown, parentSymbol: parent });
  editor.render();
  await flush();
  const value = editor.getValue();
  assert.equal(value.color, '#0000ff');
  assert.equal(value.weight, 7);
  assert.equal(value.stroke, true, 'Yes/No as a boolean');
  assert.deepEqual(sparseSymbol(value, parent), { weight: 7 });
  // the icon URL field is shown only for the Image icon source
  assert.equal(editor.form.getFieldWidget('iconUrl').container.hidden, true);
  await editor.destroy();
});

test('HSymbolEditor range mode has the legend caption; gradient mode the from/to pairs', async () => {
  const range = new HSymbolEditor().attach(document.createElement('div'), { mode: 'range', value: { legendLabel: 'Small' } });
  range.render();
  assert.equal(range.getValue().legendLabel, 'Small');
  const gradient = new HSymbolEditor().attach(document.createElement('div'), { mode: 'gradient', value: { fillColor1: '#ff0000', iconSize2: 20 } });
  gradient.render();
  assert.deepEqual(gradient.getValue(), { fillColor1: '#ff0000', iconSize2: 20 });
  await range.destroy();
  await gradient.destroy();
});

test('HImageFilterEditor keeps the filters that differ from neutral, with units', async () => {
  const editor = new HImageFilterEditor().attach(document.createElement('div'), { value: { blur: '2px', brightness: '1' } });
  editor.render();
  assert.deepEqual(editor.getValue(), { blur: '2px' });
  assert.equal(editor.cssFilter(), 'blur(2px)');
  editor.reset();
  assert.deepEqual(editor.getValue(), {});
  await editor.destroy();
});

test('HThematicMapEditor keeps the layer symbol, drops empty ranges and fields, labels enum ranges', async () => {
  const dbdefs = {
    fieldGlobal: (dty) => ({ 1109: { type: 'integer', name: 'Population' }, 20: { type: 'enum', name: 'Gender', vocabulary: 500 } })[dty] || null,
    vocabRoot: (dty) => (Number(dty) === 20 ? 500 : 0),
    termLabel: (id) => ({ 414: 'Male', 415: 'Female' })[id] || '',
    termTree: () => ({ internalid: 500, children: [] }),
    rectypes: () => []
  };
  const value = {
    symbol: { color: '#111111' },
    thematic: [
      { title: 'Population', active: true, symbol: '', fields: [{ code: '10:1109', title: 'Population', ranges: [{ value: '1<>5', symbol: { color: '#00ff00' } }, { value: '', symbol: '' }] }] },
      { title: 'Gender', fields: [{ code: '10:20', title: 'Gender', ranges: [{ value: '414', symbol: '' }] }, { code: '10:1109', title: 'Empty', ranges: [] }] }
    ]
  };
  const editor = new HThematicMapEditor().attach(document.createElement('div'), { value, dbdefs });
  editor.render();
  await flush();
  assert.equal(editor.validate(), null);
  const result = editor.getValue();
  assert.deepEqual(result.symbol, { color: '#111111' });
  assert.deepEqual(result.thematic[0].fields[0].ranges, [{ value: '1<>5', symbol: { color: '#00ff00' } }]);
  assert.equal(result.thematic[1].fields.length, 1, 'a field without ranges is dropped');
  assert.deepEqual(result.thematic[1].fields[0].ranges, [{ value: '414', symbol: { legendLabel: 'Male' } }]);

  editor.renderers.push({ title: 'Nothing', active: false, symbol: '', fields: [] });
  assert.match(editor.validate(), /needs at least one field/);
  await editor.destroy();
});

test('HThematicMapEditor: freetext ranges are exact texts; Individual colours; Generate off over 100 values (2026-12-08)', async () => {
  const dbdefs = {
    fieldGlobal: (dty) => ({ 30: { type: 'freetext', name: 'City' }, 31: { type: 'freetext', name: 'Name' } })[dty] || null,
    vocabRoot: () => 0,
    termLabel: () => '',
    rectypes: () => []
  };
  // aggregate op=values: 3 cities; 101 names (more than 100)
  const api = {
    get: async (path, { query }) => {
      if (query.field === '30') return { values: [{ value: 'Paris, France', count: 2 }, { value: 'Lyon', count: 1 }, { value: 'Nice', count: 1 }] };
      if (query.field === '31') return { values: Array.from({ length: Number(query.limit) }, (_, index) => ({ value: `n${index}`, count: 1 })) };
      return { values: [] };
    }
  };
  const ranges = Array.from({ length: 26 }, (_, index) => ({ value: index ? `City ${index}` : 'Paris, France', text: true, symbol: '' }));
  const value = { thematic: [{ title: 'Cities', active: true, symbol: '', fields: [{ code: '10:30', title: 'City', ranges }, { code: '10:31', title: 'Name', ranges: [] }] }] };
  const editor = new HThematicMapEditor().attach(document.createElement('div'), { value, dbdefs, api, query: [{ t: '10' }] });
  editor.render();
  await flush();
  const generate = () => editor.rangesPane.querySelectorAll('button').find((node) => node.textContent === 'Generate ranges...');
  assert.equal(generate().disabled, false, '3 values: ranges can be generated');
  editor.rangesPane.querySelectorAll('button').find((node) => node.textContent === 'Individual colours').click();
  const field = editor.renderers[0].fields[0];
  assert.equal(field.ranges[0].symbol.fillColor, field.ranges[0].symbol.color, 'fill and stroke');
  assert.notEqual(field.ranges[1].symbol.fillColor, field.ranges[0].symbol.fillColor);
  assert.equal(field.ranges[25].symbol.fillColor, field.ranges[0].symbol.fillColor, 'the 26th = the 1st');
  const result = editor.getValue();
  assert.deepEqual(result.thematic[0].fields[0].ranges[0], { value: 'Paris, France', text: true, symbol: { fillColor: field.ranges[0].symbol.fillColor, color: field.ranges[0].symbol.color } });

  editor._selectField(1);
  await flush();
  assert.equal(generate().disabled, true, '101 values: disabled');
  assert.match(generate().title, /more than 100/);
  await editor.destroy();
});

test('HSymbolEditor on HEditForm: icon source shows its field; stored 1/0 are booleans; gradient columns', async () => {
  const editor = new HSymbolEditor().attach(document.createElement('div'), { mode: 'symbol', value: { iconType: 'url', iconUrl: 'a.png', stroke: '0', fill: 1 } });
  editor.render();
  await flush();
  assert.equal(editor.form.getFieldWidget('iconUrl').container.hidden, false);
  assert.equal(editor.form.getFieldWidget('iconFont').container.hidden, true);
  assert.deepEqual([editor.getValue().stroke, editor.getValue().fill], [false, true]);
  await editor.form.setValue('iconType', 'iconfont');
  assert.equal(editor.form.getFieldWidget('iconUrl').container.hidden, true);
  assert.equal('iconUrl' in editor.getValue(), false, 'a hidden field is not in the value');
  assert.equal(editor.previews.length, 3, 'a preview per group slot');
  await editor.destroy();

  const gradient = new HSymbolEditor().attach(document.createElement('div'), { mode: 'gradient' });
  gradient.render();
  assert.ok(gradient.container.querySelector('.has-columns'), 'from/to in two columns');
  await gradient.destroy();
});

test('HSymbolEditor Yes/No radios show the stored boolean', async () => {
  const editor = new HSymbolEditor().attach(document.createElement('div'), { mode: 'symbol', value: { stroke: true, fill: '0' } });
  editor.render();
  await flush();
  const checked = (name) => editor.form.getFieldWidget(name)._rows[0].input.choices.filter((radio) => radio.checked).map((radio) => radio.value);
  assert.deepEqual(checked('stroke'), ['true']);
  assert.deepEqual(checked('fill'), ['false']);
  await editor.destroy();
});

test('symbol image file (2026-12-10): the key is stored, the URL is built when drawn; file and URL replace each other', () => {
  const { symbolImageUrl } = symbology;
  const context = { baseUrl: 'https://h.org/heurist/', database: 'db1' };
  assert.equal(symbolImageUrl({ iconFile: 'abc123', iconUrl: 'x.png' }, context), 'https://h.org/heurist/api/db1/files/abc123/web');
  assert.equal(symbolImageUrl({ iconUrl: 'x.png' }, context), 'x.png');
  assert.equal(symbolImageUrl({ iconFile: 'abc123' }, {}), null, 'no database: no file URL');
  // a local image of the other kind replaces the inherited one
  const parent = effectiveSymbol({ iconType: 'url', iconUrl: 'x.png' });
  const withFile = effectiveSymbol({ iconFile: 'abc123' }, parent);
  assert.equal(withFile.iconFile, 'abc123');
  assert.equal('iconUrl' in withFile, false);
  assert.deepEqual(sparseSymbol({ ...parent, iconUrl: undefined, iconFile: 'abc123' }, parent), { iconFile: 'abc123' });
  const withUrl = effectiveSymbol({ iconUrl: 'y.png' }, effectiveSymbol({ iconType: 'url', iconFile: 'abc123' }));
  assert.equal(withUrl.iconUrl, 'y.png');
  assert.equal('iconFile' in withUrl, false);
  assert.equal(normalize.normalizeMapSymbol({ iconUrl: 'y.png' }, { iconType: 'url', iconFile: 'abc123' }).iconFile, null);
});

test('HSymbolEditor with files: the picker shows the stored file; a chosen file stores its key, not the id or a URL', async () => {
  const requests = [];
  const files = {
    database: 'db1',
    baseUrl: 'https://h.org/heurist/',
    apiClient: {
      async get(path) {
        requests.push(path);
        if (path === '/files/oldkey') return { records: [{ rec_ID: 5, rec_Title: 'old.png', rec_Hash: 'oldkey' }] };
        if (path === '/files/7') return { records: [{ rec_ID: 7, rec_Title: 'new.svg', rec_Hash: 'newkey' }] };
        return { records: [], pagination: { total: 0 } };
      }
    }
  };
  const editor = new HSymbolEditor().attach(document.createElement('div'), {
    mode: 'symbol', value: { iconType: 'url', iconFile: 'oldkey' }, files
  });
  editor.render();
  await flush();
  await flush();
  assert.ok(requests.includes('/files/oldkey'), 'the stored file is read by its key');
  assert.equal(editor.form.getValue('iconFile'), 5, 'the picker shows it');
  assert.equal(editor.getValue().iconFile, 'oldkey');
  await editor.form.setValue('iconFile', 7);
  await editor.whenSettled();
  const value = editor.getValue();
  assert.equal(value.iconFile, 'newkey');
  assert.equal('iconUrl' in value, false);
  // an external URL replaces the file
  await editor.form.setValue('iconUrl', 'https://x.org/a.png');
  assert.equal(editor.getValue().iconFile, undefined);
  assert.equal(editor.getValue().iconUrl, 'https://x.org/a.png');
  await editor.destroy();

  // without files: no picker, the stored key is kept
  const plain = new HSymbolEditor().attach(document.createElement('div'), { mode: 'symbol', value: { iconType: 'url', iconFile: 'oldkey' } });
  plain.render();
  await flush();
  assert.equal(plain.form.getFieldWidget('iconFile'), null);
  assert.equal(plain.getValue().iconFile, 'oldkey');
  await plain.destroy();
});

test('HThematicMapEditor: Show in legend is stored, also with Active by default; the older Hide in legend is dropped (2027-01-02)', async () => {
  const fields = () => [{ code: '10:1109', title: 'Population', ranges: [{ value: '1<>5', symbol: '' }] }];
  const dbdefs = { fieldGlobal: () => ({ type: 'integer', name: 'Population' }), vocabRoot: () => 0, rectypes: () => [] };
  const value = { thematic: [{ title: 'A', active: false, fields: fields() }, { title: 'B', active: true, hideInLegend: true, showInLegend: true, fields: fields() }] };
  const editor = new HThematicMapEditor().attach(document.createElement('div'), { value, dbdefs });
  editor.render();
  await flush();
  const shown = () => editor.settings.querySelector('.h-thematic-show-in-legend');
  assert.deepEqual(editor.getValue().thematic.map((item) => item.showInLegend), [undefined, true]);
  shown().checked = true;
  shown().dispatchEvent(new Event('change'));
  assert.deepEqual(editor.getValue().thematic.map((item) => item.showInLegend), [true, true]);
  assert.equal(editor.getValue().thematic.some((item) => 'hideInLegend' in item), false);
  const active = editor.settings.querySelectorAll('input').find((node) => node.type === 'checkbox' && node !== shown());
  active.checked = true;
  active.dispatchEvent(new Event('change'));
  assert.deepEqual([shown().checked, Boolean(shown().disabled)], [true, false]);
  const [first] = editor.getValue().thematic;
  assert.deepEqual([first.active, first.showInLegend], [true, true]);
  await editor.destroy();
});

test('HThematicMapEditor: full path heading; Copy / Paste of field ranges (2026-12-24)', async () => {
  const { fieldHeading, matchClipboardField } = await import('../src/widgets/symbology/HThematicMapEditor.js');
  const names = { 1089: 'Story element list', 1213: 'Origin', 1216: 'Nation' };
  const dbdefs = {
    fieldGlobal: (dty) => (names[dty] ? { type: 'enum', name: names[dty], targetTypes: [100] } : null),
    fieldName: (rty, dty) => names[dty] || '', rectypeName: (id) => ({ 100: 'Nation', 1118: 'Story element' })[id] || '',
    vocabRoot: () => 0, termLabel: () => '', rectypes: () => [], field: () => null, dbconst: () => 0
  };
  assert.equal(fieldHeading('100:lf1089:1118:1213', dbdefs), 'Nation > « Story element · Story element list > Origin');
  assert.equal(fieldHeading('rec_Title', dbdefs), 'Title');

  const fields = [{ code: '100:1216' }, { code: '1118:1213' }, { code: '100:lf1089:1118:1213' }];
  assert.deepEqual(matchClipboardField(fields, { code: '100:lf1089:1118:1213' }), { index: 2, exact: true });
  assert.deepEqual(matchClipboardField(fields.slice(0, 2), { code: '100:lf1089:1118:1213' }), { index: 1, exact: false });
  assert.deepEqual(matchClipboardField([{ code: '100:lf1089:1118:1213' }], { code: '1118:1213' }), { index: 0, exact: false });
  assert.equal(matchClipboardField([{ code: '100:1216' }, { code: '11213' }], { code: '1213' }), null);

  const ranges = [{ value: '13276', symbol: { color: '#e80294', legendLabel: 'Franks' } }];
  const value = { thematic: [
    { title: 'Begin', fields: [{ code: '100:lf1089:1118:1213', title: 'Nation', ranges }] },
    { title: 'End', fields: [] }
  ] };
  const editor = new HThematicMapEditor().attach(document.createElement('div'), { value, dbdefs });
  editor.render();
  await flush();
  assert.equal(editor.rangesPane.querySelector('.h-thematic-field-title').title, '100:lf1089:1118:1213');
  editor._copyField();
  assert.equal(editor.pasteButton.disabled, false);
  editor._selectRenderer(1);
  editor._pasteField();
  const pasted = editor.renderers[1].fields;
  assert.deepEqual(pasted.map((field) => [field.code, field.title, field.ranges[0].value]), [['100:lf1089:1118:1213', 'Nation', '13276']]);
  pasted[0].ranges[0].symbol.color = '#000000';
  assert.equal(editor.renderers[0].fields[0].ranges[0].symbol.color, '#e80294', 'a copy, not the same ranges');
  // Replace: the field keeps its code and label
  editor.renderers[1].fields = [{ code: '1118:1213', title: 'Origin', ranges: [] }];
  editor._putPastedField(0, { code: '100:lf1089:1118:1213', title: 'Nation', ranges });
  assert.deepEqual(editor.renderers[1].fields.map((field) => [field.code, field.title, field.ranges.length]), [['1118:1213', 'Origin', 1]]);
  await editor.destroy();
});

test('HThematicMapEditor: ranges by record for pointer fields and the Record ID (2026-12-17)', async () => {
  const dbdefs = {
    fieldGlobal: (dty) => (Number(dty) === 134 ? { type: 'resource', name: 'Place', targetTypes: [12] } : null),
    vocabRoot: () => 0, termLabel: () => 'a term', rectypes: () => [], field: () => null, dbconst: () => 0, localId: () => 0
  };
  const titles = { 2: 'Osaka', 96: 'Berlin', 97: '<i>Paris</i>' };
  const requests = [];
  const api = {
    get: async (path, { query }) => {
      requests.push(query);
      if (query.field === 'rectype') return { values: [{ value: 48, label: 'Event', count: 3 }] };
      if (query.field === '134') return { values: [{ value: 96, label: 'Berlin', count: 2 }], total: 1 };
      return { records: Object.entries(titles).map(([id, title]) => ({ rec_ID: id, rec_Title: title })) };
    }
  };
  const browsed = [];
  const browseRecords = async (request) => { browsed.push(request); return [96, 97, 2]; };
  const ranges = [{ value: '96', symbol: { color: '#ff0000', legendLabel: 'Berlin' } }];
  const value = { thematic: [{ title: 'Places', active: true, fields: [{ code: '48:134', title: 'Place', ranges }, { code: 'rec_ID', title: 'Record', ranges: [{ value: '2', symbol: '' }] }] }] };
  const editor = new HThematicMapEditor().attach(document.createElement('div'), { value, dbdefs, api, browseRecords, query: [{ t: '48' }, { sortby: 't' }] });
  editor.render();
  await flush();
  const field = editor.renderers[0].fields[0];
  await editor._addRecords();
  assert.deepEqual(field.ranges.map((range) => range.value), ['96', '97', '2'], 'one range per record, 96 is used already');
  assert.deepEqual([browsed[0].selectMode, browsed[0].recordTypes], ['select_multi', [12]]);
  await flush();

  // Browse of a row adds to its range; the automatic caption is made again
  await editor.rangeRows._browse(field.ranges[0], editor.rangeRows.inputs[0]);
  assert.equal(field.ranges[0].value, '96,97,2');
  const stored = editor.getValue().thematic[0].fields;
  assert.deepEqual(stored[0].ranges[0], { value: '96,97,2', symbol: { color: '#ff0000', legendLabel: 'Berlin, Paris, Osaka' } });

  editor._selectField(1);
  await flush();
  const { source } = editor._recordField(editor.renderers[0].fields[1]);
  const { items } = await source.load({ text: '' });
  assert.deepEqual(requests.at(-1).q, [{ t: '48' }, { sortby: 't' }], 'the records of the layer');
  assert.equal(items.length, 3);
  // a typed list of ids is one item of the picker
  editor.rangeRows._setValues(editor.renderers[0].fields[1].ranges[0], editor.rangeRows.inputs[0], [2, '96,97']);
  assert.equal(editor.renderers[0].fields[1].ranges[0].value, '2,96,97');
  await editor.destroy();
});

test('thematic maps of a parameterized Query Source: no $X$ in the query, its record type without a request (2027-01-02)', async () => {
  const { SymbologyService } = await import('../src/symbology/SymbologyService.js');
  let given = null;
  const service = new SymbologyService({
    api: {}, loadDbDefs: async () => ({}), loadEditors: async () => ({ editThematicMaps: async (value, options) => { given = options; return null; } })
  });
  await service.edit(null, { kind: 'thematic', query: [{ t: '48' }, { 'f:237': '$X1$' }, { 'lf:240': [{ t: '10' }, { 'f:1': '$X7$' }] }] });
  assert.deepEqual(given.query, [{ t: '48' }]);

  const requests = [];
  const editor = new HThematicMapEditor().attach(document.createElement('div'), {
    value: null, query: given.query, api: { get: async (...args) => { requests.push(args); return {}; } },
    dbdefs: { rectypeName: () => 'Life event', rectypes: () => [{ id: 1, name: 'Other' }] }
  });
  assert.deepEqual(await editor._loadRecordTypes(), [{ id: 48, label: 'Life event', count: 0 }]);
  assert.equal(editor.scopeRectype, 48);
  assert.equal(requests.length, 0);
});
