/**
 * @file tween.js
 * @brief The time of one animation step of the Map (story map, plan 27q4 §5.2): `update(t)` for t from 0 to 1 in
 *        animation frames, eased; an abort jumps to the end.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-map
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

/** @returns {number} Ease in and out. */
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2);

/** A frame that does not come within this time (ms) is run by a timer. */
const FRAME_WAIT = 50;

/**
 * Run `update(t)` for t from 0 to 1 over the duration (requestAnimationFrame); an abort jumps to 1. Each frame also
 * has a timer: Leaflet cancels its own animation frames by their number, which may be the number of ours (the map in
 * drawing mode, story places editor 2026-12-22: the animation stopped after one frame and never ended).
 *
 * @param {number} duration ms
 * @param {(t: number) => void} update
 * @param {AbortSignal|null} signal
 * @returns {Promise<void>}
 */
export function tween(duration, update, signal) {
  return new Promise((resolve) => {
    const ms = Math.max(0, Number(duration) || 0);
    const raf = globalThis.requestAnimationFrame;
    if (!ms || signal?.aborted || typeof raf !== 'function') {
      update(1);
      resolve();
      return;
    }
    const start = globalThis.performance?.now?.() ?? Date.now();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      update(1);
      resolve();
    };
    signal?.addEventListener('abort', finish, { once: true });
    const clock = () => globalThis.performance?.now?.() ?? Date.now();
    const frame = (now) => {
      if (done) return;
      const t = Math.min(1, (now - start) / ms);
      if (t >= 1) {
        finish();
        return;
      }
      update(ease(t));
      next();
    };
    // the next frame by requestAnimationFrame, else by the timer (whichever comes first)
    const next = () => {
      let ran = false;
      const run = () => {
        if (ran) return;
        ran = true;
        clearTimeout(timer);
        frame(clock());
      };
      const timer = setTimeout(run, FRAME_WAIT);
      raf(run);
    };
    next();
  });
}
