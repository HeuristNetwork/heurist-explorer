import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();
globalThis.Node ??= globalThis.HTMLElement;
const { storyStylesSpecials, storyStylesSpecial, describeSymbol } = await import('../src/tools/storymap/storyStylesEditors.js');
const { storyStylesFields } = await import('#shared/widgets/storymap/storyMapStyles.js');

test('the symbology roles: Style and Thematic map, the moving symbol the style only (27q4 §12)', () => {
  const fields = storyStylesFields();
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
