import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();
globalThis.Node ??= globalThis.HTMLElement;
const { geoFieldsSpecial, storyStylesSpecials, storyStylesSpecial, describeSymbol } = await import('../src/tools/storymap/storyStylesEditors.js');
const { storyAnimationFields, storyStylesFields } = await import('#shared/widgets/storymap/storyMapStyles.js');

test('the symbology roles: Style and Thematic map, the moving symbol the style only (27q4 §12)', () => {
  const fields = [...storyStylesFields(), ...storyAnimationFields()];
  const special = (name) => fields.find((field) => field.name === name).special;
  assert.equal(special('moverSymbology'), 'symbol');
  for (const name of ['beginSymbology', 'transitionSymbology', 'endSymbology', 'lineSymbology']) assert.equal(special(name), 'symbology');
  const specials = storyStylesSpecials({ dbdefs: {}, rectypeId: () => 100 });
  assert.deepEqual(specials.symbology.actions.map((action) => action.label), ['Style', 'Thematic map']);
  assert.equal(typeof specials.symbol.edit, 'function');
});

test('Thematic map opens the thematic editor with the records of the element type', async () => {
  const calls = [];
  const editSymbology = async (value, options) => {
    calls.push(options);
    return { symbol: { color: '#ff0000' }, thematic: [{ title: 'T', active: true, fields: [] }] };
  };
  const specials = storyStylesSpecials({ dbdefs: {}, rectypeId: () => 100, editSymbology });
  const thematic = specials.symbology.actions.find((action) => action.label === 'Thematic map');
  const value = await thematic.run(JSON.stringify({ color: '#ff0000' }));
  assert.deepEqual(calls[0], { kind: 'thematic', query: [{ t: '100' }] });
  assert.deepEqual(JSON.parse(value).thematic.length, 1);
  assert.match(describeSymbol(JSON.parse(value)), /1 thematic maps/);
  const style = specials.symbology.actions.find((action) => action.label === 'Style');
  await style.run('');
  assert.deepEqual(calls[1], { complete: true });
});

test('the field of a Map layer: its story elements are of the type Story element', () => {
  const special = storyStylesSpecial({ dbdefs: { dbconst: (code) => (code === 'RT_MAP_LAYER' ? 25 : 0), localId: () => 100 } });
  assert.equal(typeof special.edit, 'function');
});

/** Person (10): own Location 28, pointer 134 to Place (12) with Location 28. */
const treeDefs = {
  fields: (rty) => (rty === 10
    ? [{ id: 1, name: 'Name', type: 'freetext' }, { id: 28, name: 'Location', type: 'geo' }, { id: 134, name: 'Birth place', type: 'resource' }]
    : [{ id: 28, name: 'Location', type: 'geo' }]),
  fieldGlobal: (id) => ({ 28: { name: 'Location', type: 'geo' }, 134: { name: 'Birth place', type: 'resource', targetTypes: [12] } })[id],
  rectypeName: (id) => ({ 10: 'Person', 12: 'Place' })[id],
  fieldName: () => '',
  linkedRectypes: () => [],
  pointerFieldsBetween: () => [],
  dbconst: () => 0,
  localId: () => 0
};

test('geographic fields: a dropdown with marks, each click changes the value (27q4 §24)', () => {
  const special = geoFieldsSpecial({ dbdefs: treeDefs, rectypeId: () => 10 });
  assert.equal(special.list, true);
  assert.equal(special.describe('10:28\n10:lt134:12:28'), 'Location, Birth place > Location');
  const button = document.createElement('button');
  document.body.append(button);
  const set = [];
  const result = special.actions[0].run('10:lt134:12:28\n10:lt99:7:28', { field: { name: 'end' }, setValue: (name, value) => set.push([name, value]) }, button);
  assert.equal(result, undefined);
  const list = [...document.body.querySelectorAll('.h-fbtree-leaf')];
  assert.deepEqual(list.map((row) => row._fbPath.length), [2, 1, 2], 'the list: a selected field that is not in it first (plan 43)');
  const [, tree] = document.body.querySelectorAll('.h-fbtree-view');
  tree.click();
  const rows = [...document.body.querySelectorAll('.h-fbtree-leaf')];
  assert.equal(rows.length, 2, 'the tree: the folder of the marked field is open');
  const own = rows.find((row) => row._fbPath.length === 1);
  const linked = rows.find((row) => row._fbPath.length === 2);
  assert.equal(linked.getAttribute('aria-pressed'), 'true');
  assert.equal(own.getAttribute('aria-pressed'), 'false');
  own.click();
  assert.deepEqual(set.at(-1), ['end', ['10:lt134:12:28', '10:lt99:7:28', '10:28']], 'added last; a field not in the tree stays');
  linked.click();
  assert.deepEqual(set.at(-1), ['end', ['10:lt99:7:28', '10:28']]);
  document.body.querySelectorAll('.h-fbtree-view')[0].click();
  special.actions[0].run('', { field: { name: 'end' } }, document.createElement('div'));
  assert.equal(document.body.querySelectorAll('.h-fbtree').length, 0, 'a second click on the button or the input closes it');
});
