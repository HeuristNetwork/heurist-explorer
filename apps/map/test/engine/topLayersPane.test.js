import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../../src/engine/LeafletMapAdapter.js', import.meta.url), 'utf8');

test('layers with the option aboveDrawing are above the drawing and below the edit handles', () => {
  const zIndex = (name) => Number(source.match(new RegExp(`createPane\\(${name}\\)\\.style\\.zIndex = '(\\d+)'`))?.[1]);
  assert.ok(zIndex('TOP_LAYERS_PANE') > zIndex('DRAWING_PANE'));
  assert.ok(zIndex('TOP_LAYERS_PANE') < 600);
  assert.match(source, /options\?\.aboveDrawing === true \? this\.map\.getPane\(TOP_LAYERS_PANE\)/);
});
