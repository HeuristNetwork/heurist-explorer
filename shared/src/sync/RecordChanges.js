/**
 * @file RecordChanges.js
 * @brief The records changed, added and deleted in editors, collected until the last editor closes (plan 42 §1).
 *
 * One editor can save many records (stepping through a page, New, Dupe, nested editors). The editors cover the modules,
 * so one `recordschange` event after the last one closes is enough. Changes made without an editor are sent together
 * after a short delay.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-client-core
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { normalizeIds } from './selection.js';

/** Wait before the event, ms: several writes, or an editor that opens another one, give one event. */
const CHANGES_DELAY = 300;

/**
 * Add changes to a list with one entry per record: added then changed = added, added then deleted = nothing.
 *
 * @param {Map<number, string>} list Record id => `changed`, `added` or `deleted`.
 * @param {'changed'|'added'|'deleted'} kind
 * @param {Array<number>} ids Record ids.
 * @returns {void}
 */
export function noteChanges(list, kind, ids) {
  for (const id of normalizeIds(ids)) {
    const before = list.get(id);
    if (kind === 'deleted' && before === 'added') list.delete(id);
    else if (kind !== 'changed' || !before) list.set(id, kind);
  }
}

/**
 * @param {Map<number, string>} list See noteChanges().
 * @returns {{changed: Array<number>, added: Array<number>, deleted: Array<number>}} Record ids by kind.
 */
export function changesByKind(list) {
  const result = { changed: [], added: [], deleted: [] };
  for (const [id, kind] of list) result[kind].push(id);
  return result;
}

/**
 * How the list of records of a result changed. Both totals tell what the ids cannot: a changed record that matches
 * only now, a deleted one of another page.
 *
 * @param {object} options
 * @param {Map<number, string>} options.changes Changes since the result was loaded.
 * @param {Array<number>|null} options.matching The changed and added records that match the query now, null = not known.
 * @param {Array<number>} options.shown The changed records in the shown result.
 * @param {number|null} [options.before] Number of records when the result was loaded, null = not known.
 * @param {number|null} [options.total] Number of records now, null = not known.
 * @returns {{added: number, removed: number}}
 */
export function resultDifference({ changes, matching, shown, before = null, total = null }) {
  const { added: created, deleted } = changesByKind(changes);
  let added = 0;
  let removed = 0;
  if (matching) {
    const match = new Set(matching);
    const inResult = new Set(shown);
    added = created.filter((id) => match.has(id) && !inResult.has(id)).length;
    removed = [...inResult].filter((id) => changes.has(id) && !match.has(id)).length;
  } else {
    removed = deleted.filter((id) => shown.includes(id)).length;
  }
  if (Number.isFinite(before) && Number.isFinite(total)) {
    const rest = total - (before + added - removed);
    if (rest > 0) added += rest;
    else removed -= rest;
  }
  return { added, removed };
}

/** Collects record changes; sends `recordschange` ({changed, added, deleted}: record ids). */
export class RecordChanges extends EventTarget {
  /** @param {{delay?: number}} [options] Wait before the event, ms. */
  constructor({ delay = CHANGES_DELAY } = {}) {
    super();
    this.delay = delay;
    this._list = new Map();
    this._open = 0;
    this._timer = null;
  }

  /**
   * Records were written.
   *
   * @param {'changed'|'added'|'deleted'} kind
   * @param {Array<number>} ids Record ids.
   * @returns {void}
   */
  note(kind, ids) {
    noteChanges(this._list, kind, ids);
    this._schedule();
  }

  /** An editor opens: no event until end(). */
  begin() {
    this._open += 1;
    clearTimeout(this._timer);
  }

  /** An editor closed. */
  end() {
    this._open = Math.max(0, this._open - 1);
    this._schedule();
  }

  /**
   * The changes not sent yet; they are not sent afterwards.
   *
   * @returns {{changed: Array<number>, added: Array<number>, deleted: Array<number>}} Record ids by kind.
   */
  take() {
    clearTimeout(this._timer);
    const changes = changesByKind(this._list);
    this._list.clear();
    return changes;
  }

  /** Drop the waiting changes. */
  destroy() {
    this.take();
  }

  /** @private */
  _schedule() {
    clearTimeout(this._timer);
    if (this._open || !this._list.size) return;
    this._timer = setTimeout(() => {
      this.dispatchEvent(new CustomEvent('recordschange', { detail: this.take() }));
    }, this.delay);
  }
}
