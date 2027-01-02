import test from 'node:test';
import assert from 'node:assert/strict';
import {
  queryParameterNames, describeQueryParameters, resolveQueryParameters, queryWithoutParameters, parameterOperatorLabel
} from '../src/data/queryParameters.js';

test('multiple query paths with the same detail type retain distinct parameters', () => {
  const query = [{ t: '10' }, { 'f:1': '$X1$' },
    { 'lt:240': [{ t: '48' }, { 'f:1': '$X2$' }] }];
  assert.deepEqual(queryParameterNames(query), ['X1', 'X2']);
  assert.deepEqual(resolveQueryParameters(query, { X1: 'John', X2: 'Athens' }).q,
    [{ t: '10' }, { 'f:1': 'John' },
      { 'lt:240': [{ t: '48' }, { 'f:1': 'Athens' }] }]);
  assert.deepEqual(resolveQueryParameters(query, {}).q, [{ t: '10' }]);
  assert.deepEqual(query, [{ t: '10' }, { 'f:1': '$X1$' },
    { 'lt:240': [{ t: '48' }, { 'f:1': '$X2$' }] }]);
});

test('blank scalar omits predicate while NULL remains literal', () => {
  const query = [{ t: '10' }, { 'f:1': '$X1$' }, { 'f:20': 'NULL' }];
  assert.deepEqual(resolveQueryParameters(query, {}).q,
    [{ t: '10' }, { 'f:20': 'NULL' }]);
});

test('range endpoints may be supplied independently', () => {
  const query = [{ t: '10' }, { 'f:20': '$X1$<>$X2$' }];
  assert.deepEqual(resolveQueryParameters(query, { X1: 10 }).q,
    [{ t: '10' }, { 'f:20': '>=10' }]);
  assert.deepEqual(resolveQueryParameters(query, { X2: 20 }).q,
    [{ t: '10' }, { 'f:20': '<=20' }]);
  assert.deepEqual(resolveQueryParameters(query, { X1: 10, X2: 20 }).q,
    [{ t: '10' }, { 'f:20': '10<>20' }]);
});

test('fixed range endpoint is part of the query, not the layout', () => {
  const query = [{ 'f:20': '10<>$X3$' }];
  const descriptors = describeQueryParameters(query, { fieldGlobal: () =>
    ({ type: 'integer', name: 'Age' }) });
  assert.deepEqual(descriptors.X3.fixedValue, { from: '10', to: null });
  assert.deepEqual(resolveQueryParameters(query, { X3: 30 }).q,
    [{ 'f:20': '10<>30' }]);
});

test('labels take the record structure name (rst_DisplayName), else the base field name', () => {
  const dbdefs = {
    fieldGlobal: () => ({ type: 'freetext', name: 'Name / title' }),
    field: (rty, dty) => (Number(rty) === 12 && Number(dty) === 1 ? { name: 'Place name' } : null),
    rectypeName: (id) => ({ 10: 'Person', 12: 'Place' }[id] || '')
  };
  const descriptors = describeQueryParameters([{ t: '10,12' }, { 'f:1': '$X1$' },
    { 'lt:240': [{ t: '48' }, { 'f:1': '$X2$' }] }], dbdefs);
  assert.equal(descriptors.X1.label, 'Place name');
  assert.equal(descriptors.X2.label, 'Name / title');
});

test('date overlap and containment operators expose one two-ended parameter', () => {
  const dbdefs = { fieldGlobal: () => ({ type: 'date', name: 'Date' }) };
  for (const value of ['<>$DateFrom$/$DateTo$', '><$DateFrom$/$DateTo$']) {
    const descriptors = describeQueryParameters([{ 'f:20': value }], dbdefs);
    assert.equal(descriptors.DateFrom.range, true);
    assert.equal(descriptors.DateFrom.endInput, 'DateTo');
    assert.equal(descriptors.DateTo.range, undefined);
  }
});

test('numeric descriptions distinguish integer and floating-point inputs', () => {
  const integer = describeQueryParameters([{ 'f:20': '$Value$' }], {
    fieldGlobal: () => ({ type: 'integer', name: 'Count' })
  });
  const float = describeQueryParameters([{ 'f:21': '$Value$' }], {
    fieldGlobal: () => ({ type: 'float', name: 'Score' })
  });
  assert.equal(integer.Value.integer, true);
  assert.equal(float.Value.integer, false);
});

test('descriptions include record type, field name, and geo field id', () => {
  const query = [{ t: '10' }, { 'geo:28': '$X1$' },
    { 'lt:240': [{ t: '48' }, { 'f:1': '$X2$' }] }];
  const dbdefs = {
    rectypeName: (id) => ({ 10: 'Person', 48: 'Place' })[id],
    fieldGlobal: (id) => ({ 28: { type: 'geo', name: 'Location' },
      1: { type: 'freetext', name: 'Full name' } })[id]
  };
  const parameters = describeQueryParameters(query, dbdefs);
  assert.equal(parameters.X1.pathLabel, 'Person.Location');
  assert.equal(parameters.X1.fieldId, 28);
  assert.equal(parameters.X2.pathLabel, 'Place.Full name');
});


test('geographic parameters remain geo field predicates', () => {
  const query = [{ t: '10' }, { 'geo:28': '$X1$' }];
  const extent = { west: 10, south: -5, east: 20, north: 8 };
  assert.deepEqual(resolveQueryParameters(query, { X1: extent }), {
    q: [{ t: '10' }, { 'geo:28': 'POLYGON((10 -5,20 -5,20 8,10 8,10 -5))' }],
    extent: null
  });
});

test('ranges picked from a list fill the template; several become an OR group', async () => {
  const { resolveQueryParameters: resolve, describeQueryParameters: describe, splitRangeValue } =
    await import('../src/data/queryParameters.js');
  const layout = { version: 1, groups: [{ id: 'main', children: [
    { input: 'D', mode: 'checkbox', groupBy: 'decade' },
    { input: 'N', mode: 'radio', ranges: 5 },
    { input: 'F', mode: 'select', groupBy: 'year' }
  ] }] };
  const query = [{ 'f:10': '<>$D$/$D_to$' }, { 'f:3': '$N$<>$N_to$' }, { 'f:11': '$F$' }];
  assert.deepEqual(resolve(query, { D: ['1990/1999'], N: '-5/10', F: '1850/1850' }, layout).q,
    [{ 'f:10': '<>1990/1999' }, { 'f:3': '-5<>10' }, { 'f:11': '1850/1850' }]);
  assert.deepEqual(resolve(query, { D: ['1990/1999', '-0500/-0491'] }, layout).q,
    [{ any: [{ 'f:10': '<>1990/1999' }, { 'f:10': '<>-0500/-0491' }] }]);
  assert.deepEqual(resolve(query, { D: [], N: '', F: null }, layout).q, []);
  // any other operator: the picked range replaces it
  const single = { version: 1, groups: [{ id: 'main', children: [
    { input: 'A', mode: 'select', groupBy: 'year' }, { input: 'B', mode: 'radio', ranges: 5 }
  ] }] };
  assert.deepEqual(resolve([{ 'f:10': '>$A$' }, { 'f:3': '=$B$' }], { A: '1990/1999', B: '0/100' }, single).q,
    [{ 'f:10': '1990/1999' }, { 'f:3': '0<>100' }]);
  assert.deepEqual(splitRangeValue('-5/10'), ['-5', '10']);
  assert.equal(splitRangeValue('1850'), null);
  // the operator decides how a date span counts
  assert.equal(describe([{ 'f:10': '><$D$/$D_to$' }]).D.rangeOperator, '><');
  assert.equal(describe([{ 'f:10': '<>$D$/$D_to$' }]).D.rangeOperator, '<>');
});

test('a list of terms with nothing picked ([]) leaves no condition and drops its linked branch', () => {
  const query = [{ t: '10' }, { 'f:20': '$A$' }, { 'lt:240': [{ t: '48' }, { 'f:237': '$B$' }] }];
  assert.deepEqual(resolveQueryParameters(query, { A: [], B: [] }).q, [{ t: '10' }]);
  assert.deepEqual(resolveQueryParameters(query, { A: [''], B: [5410, 5411] }).q,
    [{ t: '10' }, { 'lt:240': [{ t: '48' }, { 'f:237': '5410,5411' }] }]);
});

test('linked facet request: main query without the branch, and the branch path with its other values', async () => {
  const { linkedFacetRequest } = await import('../src/data/queryParameters.js');
  const query = [{ t: '10' }, { 'f:1': '$N$' }, { 'lt:240': [{ t: '48' }, { 'f:237': '$X1$' }, { 'f:10': '$D$' }] }];
  assert.deepEqual(linkedFacetRequest(query, { N: 'Rossi', D: '' }, null, 'X1'),
    { q: [{ t: '10' }, { 'f:1': 'Rossi' }], via: [{ 'lt:240': [{ t: '48' }] }] });
  assert.deepEqual(linkedFacetRequest(query, { N: '', D: '1900' }, null, 'X1'),
    { q: [{ t: '10' }], via: [{ 'lt:240': [{ t: '48' }, { 'f:10': '1900' }] }] }, 'other values of the branch stay on the path');
  // two levels
  const deep = [{ t: '10' }, { 'lt:240': [{ t: '48' }, { 'lt:241': [{ t: '12' }, { 'f:26': '$C$' }] }] }];
  assert.deepEqual(linkedFacetRequest(deep, {}, null, 'C'),
    { q: [{ t: '10' }], via: [{ 'lt:240': [{ t: '48' }] }, { 'lt:241': [{ t: '12' }] }] });
  // top level, or inside an any group: no path
  assert.equal(linkedFacetRequest(query, {}, null, 'N'), null);
  assert.equal(linkedFacetRequest([{ any: [{ 'lt:240': [{ 'f:237': '$X1$' }] }] }], {}, null, 'X1'), null);
});

test('a relation-type parameter lists the terms of its relationship field and keeps a picked branch', async () => {
  const { describeQueryParameters, resolveQueryParameters } = await import('../src/data/queryParameters.js');
  const dbdefs = { fieldGlobal: (id) => ({ 109: { type: 'relmarker', name: 'Person involved' }, 6: { type: 'relationtype' } }[id] || null),
    dbconst: (name) => (name === 'DT_RELATION_TYPE' ? 6 : null), rectypeName: () => '' };
  const query = [{ t: '14' }, { 'related:109': [{ t: '10' }, { r: '$X1$' }] }];
  const parameter = describeQueryParameters(query, dbdefs).X1;
  assert.deepEqual([parameter.type, parameter.fieldId, parameter.predicate, parameter.label], ['enum', 109, 'r', 'Relation type']);
  // without a relationship field: the Relationship record's relation-type field
  assert.equal(describeQueryParameters([{ related: [{ r: '$X1$' }] }], dbdefs).X1.fieldId, 6);
  assert.deepEqual(resolveQueryParameters(query, { X1: '4501' }).q, [{ t: '14' }, { 'related:109': [{ t: '10' }, { r: '4501' }] }]);
  assert.deepEqual(resolveQueryParameters(query, {}).q, [{ t: '14' }], 'left blank: no condition');
});

test('a count of values is a whole number without the field values (2026-10-17)', () => {
  const dbdefs = { fieldGlobal: () => ({ type: 'enum', name: 'Type' }) };
  const { X1 } = describeQueryParameters([{ t: '10' }, { 'fc:5': '$X1$' }], dbdefs);
  assert.equal(X1.type, 'number');
  assert.equal(X1.integer, true);
  assert.equal(X1.fieldId, null);
  assert.equal(X1.countFieldId, 5);
  assert.equal(parameterOperatorLabel(X1), 'count of values');
});

test('operator words beside the Filter Form label; none for "is"', () => {
  const dbdefs = { fieldGlobal: (id) => ({ 1: { type: 'freetext' }, 2: { type: 'date' }, 3: { type: 'enum' }, 4: { type: 'integer' } })[id] };
  const words = (query) => Object.values(describeQueryParameters(query, dbdefs)).map(parameterOperatorLabel);
  assert.deepEqual(words([{ 'f:1': '$A$' }, { 'f:1': '=$B$' }, { 'f:1': '$C$%' }]), ['contains', '', 'starts with']);
  // C: the range's end, never shown on its own
  assert.deepEqual(words([{ 'f:2': '<$A$' }, { 'f:2': '<>$B$/$C$' }]), ['is before', 'falls in or overlaps', '']);
  assert.deepEqual(words([{ 'f:3': '$A$' }, { 'f:3': '-$B$' }, { 'f:4': '$C$' }, { 'f:4': '>=$D$' }]),
    ['', 'is not', '', 'is at least']);
});

test('an enum sub-part parameter (f:20:code) is a text input, not a term list (2026-10-17)', () => {
  const { X1 } = describeQueryParameters([{ 'f:20:code': '$X1$' }], { fieldGlobal: () => ({ type: 'enum', name: 'Type' }) });
  assert.equal(X1.type, 'text');
  assert.equal(X1.fieldId, null);
  assert.equal(X1.enumPart, 'code');
});

test('a parameterized query as with an empty form; other queries as they are (2027-01-02)', () => {
  const template = [{ t: '48' }, { 'f:237': '$X1$' }, { 'lf:240': [{ t: '10' }, { 'f:1': '$X7$' }] }, { sortby: 'f:9' }];
  assert.deepEqual(queryWithoutParameters(template), [{ t: '48' }, { sortby: 'f:9' }]);
  assert.deepEqual(queryWithoutParameters(JSON.stringify(template)), [{ t: '48' }, { sortby: 'f:9' }]);
  const plain = [{ t: '48' }, { 'f:237': '6304' }];
  assert.equal(queryWithoutParameters(plain), plain);
  assert.equal(queryWithoutParameters('t:48'), 't:48');
  assert.equal(queryWithoutParameters(null), null);
});
