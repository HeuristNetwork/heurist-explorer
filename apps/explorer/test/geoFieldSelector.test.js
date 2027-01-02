/**
 * Popup *Geographic fields* of a Query Source (plan 27q4 §24): the begin places only, or all fields of the network.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();
globalThis.Node ??= globalThis.HTMLElement;
const { HTimeFieldSelector } = await import('../src/widgets/query-source/helpers/HTimeFieldSelector.js');
const { HGeoFieldSelector } = await import('../src/widgets/query-source/helpers/HGeoFieldSelector.js');

const dbdefs = {
  fields: () => [], fieldGlobal: (id) => ({ name: `F${id}`, type: 'geo' }), dbconst: () => 0, localId: () => 0, rectypeName: () => ''
};
const NETWORK = { places: { transition: [], end: ['10:lt134:12:28'] }, connect: 'arc', symbology: { line: { color: '#ff0000' } } };

/** The popup with a profile, rendered. */
function open(profile, options = {}) {
  const editor = new HGeoFieldSelector({ dbdefs, ...options });
  editor.setRecordType(10).setMapProfile(profile);
  editor.attach(document.createElement('div')).render();
  const shown = () => [...editor.form.fields.values()].filter((field) => !field.container.hidden).map((field) => field.name);
  return { editor, shown };
}

test('without network: the begin places only; switched on: all fields, the individual symbologies when ticked', () => {
  const { editor, shown } = open({ geoFields: ['10:28'], geoOutputMode: 'features', dynamicRequests: true });
  assert.deepEqual(shown(), ['begin']);
  assert.deepEqual(editor.getMapProfile(), { geoFields: ['10:28'], network: null, dynamicRequests: true, minZoom: null, maxZoom: null, geoOutputMode: 'features' });
  editor.headerButtons()[0].onChange(true);
  assert.deepEqual(shown(), ['begin', 'transition', 'end', 'connect', 'commonSymbology', 'individualSymbology']);
  editor.form.fields.get('individualSymbology').setValue(true);
  editor.form._applyVisibility();
  assert.deepEqual(shown().slice(-4), ['beginSymbology', 'transitionSymbology', 'endSymbology', 'lineSymbology']);
  editor.form.fields.get('individualSymbology').setValue(false);
  editor.form._applyVisibility();
  assert.equal(shown().length, 6);
  assert.equal(editor._dynamic.input.disabled, true, 'all places of a record are needed');
  assert.equal(editor._features.input.disabled === true, false, 'individual features are independent of the network');
  assert.equal(editor.getMapProfile().network.connect, 'path');
  assert.equal(editor.getMapProfile().geoOutputMode, 'features');
});

test('a stored network: shown; switched off its values are kept', () => {
  const { editor, shown } = open({ geoFields: ['10:28'], network: JSON.stringify(NETWORK) });
  assert.equal(shown().length, 10, 'a line symbology is defined: Individual symbology is ticked');
  assert.deepEqual(editor.getMapProfile().network, NETWORK);
  editor.setNetworkOn(false);
  assert.deepEqual(shown(), ['begin']);
  assert.deepEqual(editor.getMapProfile().network, { network: false, ...NETWORK });
});

test('the record type without the field 2-1090: the switch is disabled', () => {
  const { editor } = open({ geoFields: ['10:28'] }, { networkAvailable: false });
  assert.equal(editor.headerButtons()[0].disabled, true);
  editor.setNetworkOn(true);
  assert.equal(editor.getMapProfile().network, null);
});

// ------------------------------------------------------------ default fields (plan 43)

const DEFAULTS = ['10:28', '10:lt134:12:28'];
const defs = {
  ...dbdefs,
  fields: (rty) => (rty === 10 ? [{ id: 9, type: 'date' }, { id: 28, type: 'geo' }, { id: 134, type: 'resource' }] : [{ id: 10, type: 'date' }]),
  fieldGlobal: (id) => ({ name: `F${id}`, type: { 9: 'date', 10: 'date', 134: 'resource' }[id] || 'geo', ...(id === 134 ? { targetTypes: [12] } : {}) }),
  rectypeName: (id) => ({ 10: 'Person', 12: 'Place' })[id] || '', parentLinks: () => []
};

test('geographic fields: defaults are shown while nothing is selected; a selection replaces them', () => {
  const { editor } = open({ geoFields: [] }, { dbdefs: defs, defaults: DEFAULTS });
  const block = editor.defaultFields.element;
  const linked = editor.defaultFields.linkedElement;
  const use = block.querySelector('button');
  assert.equal(block.children[0].children[0], use, 'the button is at the left');
  assert.equal(block.children[0].children[1].textContent, 'F28', 'own fields only');
  assert.equal(linked.hidden, false);
  assert.match(linked.textContent, /: F134 > F28$/);
  assert.deepEqual(editor.getMapProfile().geoFields, [], 'nothing stored, nothing selected: stays empty');
  editor.form.fields.get('begin').setValue(['10:28']);
  assert.equal(linked.hidden, true);
  assert.equal(block.hidden, false);
  assert.deepEqual(editor.getMapProfile().geoFields, ['10:28']);
  editor.form.fields.get('begin').setValue([]);
  assert.equal(linked.hidden, false);
  use.click();
  assert.deepEqual(editor.getMapProfile().geoFields, ['10:28'], 'Use own fields: without the linked ones');
  editor.form.fields.get('begin').setValue(['10:lt134:12:28']);
  use.click();
  use.click();
  assert.deepEqual(editor.getMapProfile().geoFields, ['10:lt134:12:28', '10:28'], 'added to the selected ones, once');
});

test('stored fields: equal to the defaults are shown as defaults; removed ones give the defaults', () => {
  const saved = open({ geoFields: [...DEFAULTS] }, { dbdefs: defs, defaults: DEFAULTS }).editor;
  assert.equal(saved.defaultFields.linkedElement.hidden, false);
  assert.deepEqual(saved.getMapProfile().geoFields, DEFAULTS, 'Apply without a change keeps the stored value');
  saved.headerButtons()[0].onChange(true);
  assert.equal(saved.defaultFields.linkedElement.hidden, true);
  assert.deepEqual(saved.getMapProfile().geoFields, DEFAULTS, 'with a network they are begin places');
  const own = open({ geoFields: ['10:28'] }, { dbdefs: defs, defaults: DEFAULTS }).editor;
  own.form.fields.get('begin').setValue([]);
  assert.deepEqual(own.getMapProfile().geoFields, DEFAULTS);
});

test('time fields: marks of the list and the rows are one selection', () => {
  const editor = new HTimeFieldSelector({ dbdefs: defs, defaults: ['10:9', '10:lt134:12:10'] });
  editor.setRecordType(10).setValue([{ field: '10:9' }]);
  editor.attach(document.createElement('div')).render();
  const codes = () => editor.getValue().map((item) => item.field);
  const leaves = () => [...editor.container.querySelectorAll('.h-fbtree-leaf')];
  assert.deepEqual(leaves().map((row) => row.getAttribute('aria-pressed')), ['true', 'false']);
  assert.equal(editor.defaultFields.linkedElement.hidden, true);
  leaves()[1].click();
  assert.deepEqual(codes(), ['10:9', '10:lt134:12:10']);
  leaves()[0].click();
  assert.deepEqual(codes(), ['10:lt134:12:10']);
  editor.container.querySelector('.h-qse-helper-icon').click();
  assert.equal(leaves()[1].getAttribute('aria-pressed'), 'false', 'removed in the list: unmarked');
  assert.equal(editor.defaultFields.linkedElement.hidden, false);
  assert.deepEqual(codes(), ['10:9', '10:lt134:12:10'], 'the defaults are restored');
  editor.defaultFields.element.querySelector('button').click();
  assert.deepEqual(codes(), ['10:9'], 'Use own fields');
  assert.equal(leaves()[0].getAttribute('aria-pressed'), 'true');
});

test('a record type without own fields: no button', () => {
  const { editor } = open({ geoFields: [] }, { dbdefs: { ...defs, fields: () => [{ id: 134, type: 'resource' }] } });
  assert.equal(editor.defaultFields.element.querySelector('button'), null);
  assert.equal(editor.defaultFields.linkedElement, null);
});

test('Expand / collapse tree: only in the Tree view, only branches that lead to a date field', () => {
  const treeDefs = {
    ...defs,
    fields: (rty) => ({ 10: [{ id: 9, type: 'date' }, { id: 134, type: 'resource' }, { id: 16, type: 'resource' }], 12: [{ id: 10, type: 'date' }] })[rty]
      || [{ id: 1, type: 'freetext' }],
    fieldGlobal: (id) => ({ name: `F${id}`, ...({ 134: { targetTypes: [12] }, 16: { targetTypes: [4] } })[id] })
  };
  const editor = new HTimeFieldSelector({ dbdefs: treeDefs });
  editor.setRecordType(10).setValue([]);
  editor.attach(document.createElement('div')).render();
  const { tree } = editor;
  const [list, treeView] = [...editor.container.querySelectorAll('.h-fbtree-view')];
  const expand = editor.container.querySelector('.h-fbtree-expand');
  const open = (key) => tree._openKeys.has(key);
  assert.equal(expand.hidden, true, 'List');
  treeView.click();
  assert.equal(expand.hidden, false);
  assert.equal(expand.title, 'Collapse tree', 'opened at the start');
  expand.click();
  assert.equal(expand.title, 'Expand tree');
  assert.equal(open('root:lt:134'), false);
  assert.equal(editor.container.querySelectorAll('.h-fbtree-leaf').length, 1, 'the own field stays');
  expand.click();
  assert.equal(open('root:lt:134'), true);
  assert.equal(open('root:lt:16'), false, 'no date field there');
  assert.equal(editor.container.querySelectorAll('.h-fbtree-leaf').length, 2);
  list.click();
});
