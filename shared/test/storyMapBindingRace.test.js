/**
 * Story map binding (review item 8a, 2026-12-03): two elements shown at once (the first story) or a clear while a
 * layer is added leave no layer on the map that the binding does not know.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { StoryMapBinding } from '../src/widgets/storymap/storyMapBinding.js';

/** A map whose addLayer waits a little; `onMap` = the layers on the map now. */
function slowMap() {
  const onMap = new Set();
  let serial = 0;
  return {
    onMap,
    getActiveMapDocument: () => ({ id: 'dynamic' }),
    addLayer: async () => {
      const id = `L${++serial}`;
      await new Promise((resolve) => setTimeout(resolve, 5));
      onMap.add(id);
      return { id };
    },
    removeLayer: async (id) => onMap.delete(id)
  };
}

const place = (x) => [{ type: 'Feature', geometry: { type: 'Point', coordinates: [x, 1] }, properties: { role: 'place' } }];

test('two elements at once: one layer stays, the binding knows it; clear removes all', async () => {
  const api = slowMap();
  const binding = new StoryMapBinding({ getMap: () => api, settings: { map: { duration: 0, animation: { steps: [] } } } });
  // the second element while the layer of the first is added
  const first = binding.showElement(place(1));
  await new Promise((resolve) => setTimeout(resolve, 1));
  await Promise.all([first, binding.showElement(place(2))]);
  assert.equal(api.onMap.size, 1);
  assert.ok(api.onMap.has(binding.layers.place.id));
  await binding.clear();
  assert.equal(api.onMap.size, 0);
});

test('two stories at once (map.keep): one story layer', async () => {
  const api = slowMap();
  const binding = new StoryMapBinding({ getMap: () => api, settings: { map: { keep: true } } });
  const first = binding.showStory(place(1));
  await new Promise((resolve) => setTimeout(resolve, 1));
  await Promise.all([first, binding.showStory(place(2))]);
  assert.equal(api.onMap.size, 1);
  await binding.clearStory();
  assert.equal(api.onMap.size, 0);
});

test('a clear while a layer is added: nothing stays', async () => {
  const api = slowMap();
  const binding = new StoryMapBinding({ getMap: () => api, settings: { map: { duration: 0, animation: { steps: [] } } } });
  const shown = binding.showElement(place(1));
  await new Promise((resolve) => setTimeout(resolve, 1));
  await binding.clear();
  await shown;
  assert.equal(api.onMap.size, 0);
});

test('lockControls: the panel of the map is locked while a story is shown, also after its background (plan 44)', async () => {
  const locks = [];
  let active = 'dynamic';
  const api = {
    ...slowMap(),
    getActiveMapDocument: () => ({ id: active }),
    getMapDocuments: () => [{ id: 25 }],
    activateMapDocument: async (id) => { active = id; },
    setControlsLocked: (value) => locks.push(value)
  };
  const settings = { map: { duration: 0, animation: { steps: [] } } };
  const binding = new StoryMapBinding({ getMap: () => api, settings, lockControls: true });
  await binding.showElement(place(1));
  await binding.showBackground({ mapDocument: 25 });
  assert.deepEqual(locks, [true], 'another background does not unlock it');
  await binding.clearStory();
  await binding.showElement(place(1));
  await binding.clear();
  assert.deepEqual(locks, [true, false, true, false]);
  // Explorer: not locked
  locks.length = 0;
  await new StoryMapBinding({ getMap: () => api, settings }).showElement(place(1));
  assert.deepEqual(locks, []);
});
