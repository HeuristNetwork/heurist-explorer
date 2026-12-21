/**
 * Default geographic and time fields of a Query Source (plan 43).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { fieldCodePath, fieldPathCode, fieldPathTitle } from '../src/data/fieldPathCodes.js';
import {
  defaultSourceFields, findFieldPaths, initialLinkedTypes, normalizeSourceSettings, singleRecordType
} from '../src/data/defaultSourceFields.js';

// Person 10, Place 12, Organisation 4, Life event 48
const STRUCTURES = {
  10: [[1, 'freetext'], [9, 'date'], [134, 'resource'], [155, 'relmarker'], [200, 'resource'], [16, 'resource']],
  12: [[28, 'geo'], [10, 'date'], [300, 'resource']],
  4: [[28, 'geo'], [134, 'resource']],
  48: [[9, 'date'], [240, 'resource'], [134, 'resource']]
};
const TARGETS = { 134: [12], 155: [4, 10], 240: [10], 300: [12], 16: [12, 4] };
const dbdefs = {
  fields: (rty) => (STRUCTURES[rty] || []).map(([id, type]) => ({ id, type })),
  fieldGlobal: (id) => ({ ...(TARGETS[id] ? { targetTypes: TARGETS[id] } : {}) }),
  localId: (kind, code) => ({ '3-1009': 12, '9-24': 48, '2-10': 10 }[code] || 0)
};
const settings = (geo, time = []) => ({
  geo: { linked: geo.length > 0, types: geo }, time: { linked: time.length > 0, types: time }
});

test('Person > Place: direct links to the selected type only', () => {
  const { geo, time } = defaultSourceFields(dbdefs, 't:10', settings([12]));
  assert.deepEqual(geo, ['10:lt134:12:28', '10:lt16:12:28']);
  assert.deepEqual(time, [], 'time fields are a list of their own');
});

test('Person > Life event > Place only when both are selected; the event points to the person', () => {
  assert.deepEqual(findFieldPaths(dbdefs, 10, { kind: 'geo', types: [48] }), []);
  assert.deepEqual(findFieldPaths(dbdefs, 10, { kind: 'geo', types: [48, 12] }),
    ['10:lt134:12:28', '10:lt16:12:28', '10:lf240:48:lt134:12:28']);
  assert.deepEqual(defaultSourceFields(dbdefs, [{ t: '10' }], settings([12, 48], [48])).time, ['10:9', '10:lf240:48:9'],
    'no dates of places');
});

test('events at the birth place are events of others: incoming links only from the record itself', () => {
  const codes = findFieldPaths(dbdefs, 10, { kind: 'time', types: [12, 48] });
  assert.equal(codes.some((code) => /:lt\d+:12:lf/.test(code)), false);
  assert.ok(codes.includes('10:lf240:48:9'));
});

test('own fields are always used, linked ones are added; no linked field found gives own fields', () => {
  const old = { ...settings([], [48]), own: false };
  assert.deepEqual(defaultSourceFields(dbdefs, 't:10', old).time, ['10:9', '10:lf240:48:9'], 'the former setting is ignored');
  assert.deepEqual(defaultSourceFields(dbdefs, 't:10', settings([48])).geo, []);
  assert.deepEqual(defaultSourceFields(dbdefs, 't:12', settings([12])).geo, [], 'the own type is no linked type');
  assert.deepEqual(defaultSourceFields(dbdefs, 't:10', settings([], [])), { geo: [], time: [] });
});

test('relationship fields are followed in either direction (r); all types for the List view, without incoming links', () => {
  assert.deepEqual(findFieldPaths(dbdefs, 10, { kind: 'geo', types: [4] }), ['10:r155:4:28', '10:lt16:4:28']);
  const all = findFieldPaths(dbdefs, 10, { kind: 'geo' });
  assert.ok(all.includes('10:r155:4:lt134:12:28'));
  assert.equal(all.some((code) => code.includes(':lf')), false);
  assert.equal(all.some((code) => code.includes('300')), false, 'a place in a place: the type is already in the path');
  assert.deepEqual(findFieldPaths(dbdefs, 10, { kind: 'time', maxDepth: 0 }), ['10:9']);
});

test('the one record type of a query; linked types inside it do not count', () => {
  assert.equal(singleRecordType('t:10 f:1:abc'), 10);
  assert.equal(singleRecordType('[{"t":"10"},{"lt134":[{"t":"12"}]}]'), 10);
  assert.equal(singleRecordType({ q: { t: 10 } }), 10);
  assert.equal(singleRecordType('t:2-10', dbdefs), 10);
  assert.equal(singleRecordType('t:10,12'), 0);
  assert.equal(singleRecordType([{ t: '10,12' }, { lt134: [{ t: '4' }] }]), 0);
  assert.equal(singleRecordType([{ ids: '1,2' }]), 0);
  assert.equal(singleRecordType([{ any: [{ t: '10' }, { t: '12' }] }]), 0);
  assert.equal(singleRecordType(null), 0);
});

test('settings: wrong values are replaced, first types from the concept codes', () => {
  assert.deepEqual(normalizeSourceSettings({ own: false, geo: { linked: true, types: ['12', 0, 12, 'a'] } }),
    { geo: { linked: true, types: [12] }, time: { linked: false, types: [] } });
  assert.deepEqual(initialLinkedTypes(dbdefs, 'geo'), [12, 48]);
  assert.deepEqual(initialLinkedTypes(dbdefs, 'time'), [48]);
});

test('codes to path steps and back, titles with the record types', () => {
  for (const code of ['10:28', '10:lt134:12:28', '10:lf240:48:lt134:12:28', '10:r155.3001.3002:4:28', '10:r155.3001:4:rel11']) {
    assert.equal(fieldPathCode(fieldCodePath(code), 10), code);
  }
  for (const code of ['28', 'rec_Title', '10:lt134:12', '10:lt134:12:rel11', '10:x1:12:28']) assert.equal(fieldCodePath(code), null, code);
  const names = { 28: 'Location', 134: 'Birth place', 16: 'Seat', 240: 'Participant' };
  const named = {
    ...dbdefs, fieldName: () => '', rectypeName: (id) => ({ 12: 'Place', 48: 'Life event' })[id] || '',
    fieldGlobal: (id) => ({ ...dbdefs.fieldGlobal(id), name: names[id] })
  };
  assert.equal(fieldPathTitle('10:lf240:48:lt134:12:28', named), '« Life event · Participant > Birth place > Location');
  assert.equal(fieldPathTitle('10:lt16:12:28', named), 'Seat (Place) > Location');
});
