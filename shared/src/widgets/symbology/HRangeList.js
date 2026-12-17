/**
 * @file HRangeList.js
 * @brief The ranges / categories of one field (plan 17 §5, shared with the crosstabs, plan 27q2 §13.1): one row per range
 *        with a remove action and its value — an enum field: the term picker (several terms = one merged category);
 *        a text field: one exact text; other fields: from `<>` to — plus the columns of the user (the thematic editor: symbol preview, reset, legend;
 *        the crosstabs: the label of the range). Taken out of HThematicMapEditor; no new inputs (createHInput enum and
 *        text boxes as before).
 *
 * The ranges are `[{value, ...}]` in the syntax of rangeDefinitions.js; the list changes them in place.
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

import { HBaseWidget } from '../HBaseWidget.js';
import { createHInput } from '../form/inputs/createHInput.js';
import { $HR } from '../../ui/i18n/HResource.js';
import { HMsg } from '../../ui/HMsg.js';
import { TermSource } from '../../data/valueSources/localSources.js';
import { formatRange, parseRange } from '../../data/ranges/rangeDefinitions.js';
import './HRangeList.css';

/** The rows of the ranges of one field. */
export class HRangeList extends HBaseWidget {
  /**
   * @param {HTMLElement} container
   * @param {object} options
   * @param {Array<{value: string}>} options.ranges The ranges, changed in place.
   * @param {boolean} [options.enumField] Categories of terms (a term picker), else intervals / values (from <> to).
   * @param {boolean} [options.textField] Categories of a text field: one exact text per range (`text: true`).
   * @param {{source: object, browse: (() => Promise<number[]>)|null}|null} [options.recordField] Categories of records
   *        (createRecordRangeField): a picker of records, with Browse when the host has a record manager.
   * @param {(range: object, previous: string) => void} [options.onValues] Other terms / records were chosen in a range.
   * @param {object} [options.dbdefs] HDbDefs (the terms).
   * @param {number} [options.vocabulary] Vocabulary of the enum field.
   * @param {(row: HTMLElement, range: object, index: number) => Node[]} [options.extras] More columns of a row.
   * @param {boolean} [options.sortable] Rows can be dragged by a handle (or moved with the Up / Down keys on it).
   * @param {() => void} [options.onChange] A value changed, a range was moved or removed.
   * @returns {HRangeList}
   */
  attach(container, options = {}) {
    super.attach(container, options);
    this.inputs = [];
    return this;
  }

  /** @returns {HRangeList} */
  render() {
    void this._destroyInputs();
    this.container.classList.add('h-thematic-range-list');
    const ranges = this.options.ranges || [];
    const vocabulary = this.options.enumField ? Number(this.options.vocabulary) || 0 : 0;
    this.container.replaceChildren(...ranges.map((range, index) => this._row(range, index, vocabulary)));
    if (!ranges.length) {
      const note = document.createElement('div');
      note.className = 'h-thematic-empty h-muted';
      note.textContent = $HR('No ranges');
      this.container.append(note);
    }
    this.state = 'rendered';
    if (this.options.recordField) void this._loadTitles();
    return this;
  }

  /**
   * Show other ranges (or the same after a change of the field).
   *
   * @param {Array<object>} ranges
   * @param {{enumField?: boolean, textField?: boolean, vocabulary?: number}} [field]
   * @returns {HRangeList}
   */
  setRanges(ranges, field = {}) {
    this.options = { ...this.options, ranges, ...field };
    return this.render();
  }

  /**
   * Move a range to another place (2026-12-16); the order is the order of the legend.
   *
   * @param {number} from
   * @param {number} to Its new index.
   * @returns {boolean} `false` when nothing moved.
   */
  moveRange(from, to) {
    const ranges = this.options.ranges || [];
    const target = Math.max(0, Math.min(ranges.length - 1, to));
    if (from < 0 || from >= ranges.length || from === target) return false;
    ranges.splice(target, 0, ...ranges.splice(from, 1));
    this.render();
    this.options.onChange?.();
    return true;
  }

  /** @returns {Promise<void>} */
  async destroy() {
    await this._destroyInputs();
    await super.destroy();
  }

  /** @private One row. */
  _row(range, index, vocabulary) {
    const row = document.createElement('div');
    row.className = 'h-thematic-range';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'heurist-icon-button h-thematic-link h-thematic-range-remove';
    remove.title = $HR('Remove range');
    remove.setAttribute('aria-label', remove.title);
    remove.innerHTML = '<span class="fa-solid fa-circle-minus" aria-hidden="true"></span>';
    remove.addEventListener('click', () => {
      this.options.ranges.splice(index, 1);
      this.render();
      this.options.onChange?.();
    });
    const values = document.createElement('div');
    values.className = 'h-thematic-range-values';
    const parsed = parseRange(range.value);
    const recordField = this.options.recordField || null;
    if (recordField) values.classList.add('is-record');
    if (recordField || (vocabulary && this.options.dbdefs)) {
      const selected = parsed.kind === 'list' ? parsed.values : (parsed.value ? [parsed.value] : []);
      const input = createHInput('enum', values, {
        source: recordField ? recordField.source : new TermSource(this.options.dbdefs, vocabulary),
        ...(recordField?.browse ? { actions: [{ id: 'browse', icon: 'fa-table', title: 'Browse', run: () => void this._browse(range, input) }] } : {}),
        // no clear button: the row has its own remove action
        mode: 'select', multiple: true, suppressLabel: true, clearButton: false, value: selected.map(Number)
      });
      values.addEventListener('h-input-change', () => this._setValues(range, input, input.getValue()));
      this.inputs.push(input);
    } else if (this.options.textField) {
      // a text field: one exact value, as a category (no list, no interval; 2026-12-08)
      values.classList.add('is-text');
      const text = textBox(range.text === true ? String(range.value ?? '') : (parsed.kind === 'value' ? parsed.value : String(range.value ?? '')));
      text.addEventListener('input', () => {
        range.value = text.value.trim();
        range.text = true;
        this.options.onChange?.();
      });
      values.append(text);
    } else {
      const from = textBox(parsed.kind === 'interval' ? parsed.min : (parsed.kind === 'list' ? parsed.values.join(',') : parsed.value || ''));
      const to = textBox(parsed.kind === 'interval' ? parsed.max : '');
      const sync = () => {
        range.value = formatRange(from.value, to.value);
        this.options.onChange?.();
      };
      from.addEventListener('input', sync);
      to.addEventListener('input', sync);
      const separator = document.createElement('span');
      separator.className = 'h-thematic-range-separator';
      separator.textContent = '<>';
      values.append(from, separator, to);
    }
    if (this.options.sortable && this.options.ranges.length > 1) row.append(this._moveHandle(row, index));
    row.append(remove, values, ...(this.options.extras?.(row, range, index) || []));
    return row;
  }

  /** @private The terms / records chosen in a row. */
  _setValues(range, input, value) {
    const previous = range.value;
    const chosen = Array.isArray(value) ? value : (value == null ? [] : [value]);
    // a typed list of record ids is one item of the picker: its ids
    const ids = [...new Set(chosen.flatMap((item) => String(item).split(',')).map((item) => item.trim()).filter(Boolean))];
    range.value = formatRange(ids);
    if (ids.length !== chosen.length) {
      input.setValue(ids.map(Number));
      if (this.options.recordField) void this._loadTitles();
    }
    this.options.onValues?.(range, previous);
    this.options.onChange?.();
  }

  /** @private Records selected in the record manager are added to a range. */
  async _browse(range, input) {
    let ids;
    try {
      ids = await this.options.recordField.browse();
      if (ids.length) await this.options.recordField.source.fetchLabels(ids);
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
      return;
    }
    if (!ids.length || !this.inputs.includes(input)) return;
    const value = [...new Set([...input.getValue().map(Number), ...ids])];
    input.setValue(value);
    this._setValues(range, input, value);
  }

  /** @private The titles of the records of all ranges (one request), then shown in the pickers. */
  async _loadTitles() {
    const inputs = this.inputs;
    const ids = inputs.flatMap((input) => input.getValue() || []).map(Number).filter((id) => id > 0);
    if (!ids.length) return;
    try {
      await this.options.recordField?.source.fetchLabels([...new Set(ids)]);
    } catch {
      return; // the ids are shown
    }
    if (this.inputs !== inputs) return;
    for (const input of inputs) input.setValue(input.getValue());
  }

  /**
   * @private The drag handle of a row. The row is draggable only from it, so the text selection in the inputs keeps
   * working; the Up / Down keys move the range one place.
   */
  _moveHandle(row, index) {
    // not a <button>: Firefox does not start a drag from a button
    const handle = document.createElement('span');
    handle.setAttribute('role', 'button');
    handle.tabIndex = 0;
    handle.className = 'heurist-icon-button h-thematic-link h-thematic-range-move';
    handle.title = $HR('Drag to re-arrange values (or Up / Down keys)');
    handle.setAttribute('aria-label', handle.title);
    handle.innerHTML = '<span class="fa-solid fa-grip-vertical" aria-hidden="true"></span>';
    handle.addEventListener('pointerdown', () => { row.draggable = true; });
    handle.addEventListener('pointerup', () => { row.draggable = false; });
    handle.addEventListener('keydown', (event) => {
      const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
      if (!step) return;
      event.preventDefault();
      if (this.moveRange(index, index + step)) {
        this.container.children[index + step]?.querySelector('.h-thematic-range-move')?.focus();
      }
    });

    row.addEventListener('dragstart', (event) => {
      if (!row.draggable) return;
      this._dragIndex = index;
      event.dataTransfer?.setData?.('text/plain', '');
      if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
      row.classList.add('is-dragging');
    });
    row.addEventListener('dragend', () => {
      row.draggable = false;
      row.classList.remove('is-dragging');
      this._dragIndex = null;
      this._clearDropMarks();
    });
    row.addEventListener('dragover', (event) => {
      if (this._dragIndex == null) return;
      event.preventDefault();
      this._clearDropMarks();
      if (this._dragIndex !== index) row.classList.add(dropAfter(row, event) ? 'is-drop-after' : 'is-drop-before');
    });
    row.addEventListener('drop', (event) => {
      const from = this._dragIndex;
      if (from == null) return;
      event.preventDefault();
      this._dragIndex = null;
      this._clearDropMarks();
      if (from === index) return;
      const to = index + (dropAfter(row, event) ? 1 : 0);
      this.moveRange(from, from < to ? to - 1 : to);
    });
    return handle;
  }

  /** @private Remove the drop marks of the rows. */
  _clearDropMarks() {
    for (const row of this.container.children) row.classList.remove('is-drop-before', 'is-drop-after');
  }

  /** @private Remove the term pickers. */
  async _destroyInputs() {
    const inputs = this.inputs || [];
    this.inputs = [];
    for (const input of inputs) await input.destroy?.();
  }
}

/** Whether the pointer is in the lower half of the row. */
function dropAfter(row, event) {
  const box = row.getBoundingClientRect();
  return event.clientY > box.top + box.height / 2;
}

/** A text box of a range bound. */
function textBox(value) {
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'h-input h-thematic-range-bound';
  input.value = value ?? '';
  return input;
}
