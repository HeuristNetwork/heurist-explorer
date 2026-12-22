/**
 * @file tween.test.js
 * @brief The time of an animation step: it ends even when its animation frames are cancelled by another library.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-map
 * @since       8.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { tween } from '../../src/engine/leaflet/tween.js';

test('tween: the step ends when no animation frame comes (Leaflet cancelled it, story places editor 2026-12-22)', async () => {
  const before = globalThis.requestAnimationFrame;
  // the first frame runs, every later one is lost
  let frames = 0;
  globalThis.requestAnimationFrame = (callback) => {
    if (++frames === 1) setTimeout(() => callback(globalThis.performance.now()), 5);
    return frames;
  };
  try {
    const values = [];
    await tween(200, (t) => values.push(t), null);
    assert.equal(values.at(-1), 1, 'the end state');
    assert.ok(values.length > 2, 'the timer gave the frames between');
  } finally {
    globalThis.requestAnimationFrame = before;
  }
});

test('tween: an abort jumps to the end', async () => {
  const before = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = () => 0;
  try {
    const controller = new AbortController();
    const values = [];
    const done = tween(10000, (t) => values.push(t), controller.signal);
    controller.abort();
    await done;
    assert.deepEqual(values, [1]);
  } finally {
    globalThis.requestAnimationFrame = before;
  }
});
