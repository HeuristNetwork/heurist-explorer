/**
 * Popup *Geographic fields* of a Query Source (plan 27q4 §24): the begin places only, or all fields of the network.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from '../../../shared/test/helpers/fakeDom.js';

installFakeDom();
globalThis.Node ??= globalThis.HTMLElement;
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

test('without network: the begin places only; switched on: the eight fields', () => {
  const { editor, shown } = open({ geoFields: ['10:28'], geoOutputMode: 'features', dynamicRequests: true });
  assert.deepEqual(shown(), ['begin']);
  assert.deepEqual(editor.getMapProfile(), { geoFields: ['10:28'], network: null, dynamicRequests: true, minZoom: null, maxZoom: null, geoOutputMode: 'features' });
  editor.headerButtons()[0].onChange(true);
  assert.deepEqual(shown(), ['begin', 'transition', 'end', 'connect', 'beginSymbology', 'transitionSymbology', 'endSymbology', 'lineSymbology']);
  assert.equal(editor._dynamic.input.disabled, true, 'all places of a record are needed');
  assert.equal(editor._features.input.disabled === true, false, 'individual features are independent of the network');
  assert.equal(editor.getMapProfile().network.connect, 'path');
  assert.equal(editor.getMapProfile().geoOutputMode, 'features');
});

test('a stored network: shown; switched off its values are kept', () => {
  const { editor, shown } = open({ geoFields: ['10:28'], network: JSON.stringify(NETWORK) });
  assert.equal(shown().length, 8);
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
