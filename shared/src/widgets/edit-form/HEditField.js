/**
 * @file HEditField.js
 * @brief One field of an edit form (plan 14a; was HRecordField of plan 14 §6):
 *        label, the value inputs (several for a repeatable field), "hidden from
 *        the public" per value, translations of a multilingual field and the
 *        issues of a check or a save.
 *
 * The inputs are the shared HInput classes (createHInput) without their own
 * label. A repeatable field (max values 0 or more than 1) has an "add value"
 * button; a multilingual field has a Translate button instead, and its
 * translations are shown as language chips that open a small popup to edit them.
 *
 * A special field (query, filter form, expansion rules, symbology...: the host
 * gives a `special` definition) shows a readable value, then "Edit" (the special
 * editor of the host, with its icon and tooltip), "Show raw" (a small link shown on
 * mouse over, toggles a text area with the stored (JSON) value), clear and "hidden
 * from the public" (shown for a value, as the value tools of other fields). A `json` field is the raw text area, checked as JSON. A special
 * `list` field is a repeatable field edited as a whole (field codes of a Query Source):
 * one box, its raw text has one value per line.
 *
 * The field definition is a normalised field of editFormSchema.js (a record
 * structure field has the same properties).
 *
 * A repeatable field with more values than `valueLimit` makes the inputs of the
 * first ones only, then "Show all values (N)" (plan 23 §4.4); the other values stay
 * in the state (getState, validate) until they are shown.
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
import { FORM_FIELD_CLASS, FORM_LABEL_CLASS } from '../form/formLayout.js';
import { RectypeSource, TermSource } from '../../data/valueSources/localSources.js';
import { cssWidth } from '../../data/editFormSchema.js';
import { closePopover } from '../popover/popover.js';
import { openTextTranslationDialog } from '../translation/HTextTranslationDialog.js';
import { openTranslationDialog } from '../translation/HTranslationDialog.js';
import { HMsg } from '../../ui/HMsg.js';
import { $HR } from '../../ui/i18n/HResource.js';
import './HEditField.css';

/** Languages offered for translations when the host gives none (3-letter codes). */
/** Side by side / Show HTML of the text popup, kept between openings on the page. */
const textDialogState = {};

export const DEFAULT_LANGUAGES = Object.freeze(['ENG', 'FRE', 'GER', 'SPA', 'ITA', 'POR', 'DUT', 'RUS', 'CHI', 'JPN', 'ARA']);

/** Field types without values to edit here. */
const NO_INPUT_TYPES = new Set(['separator']);

/** Numeric field types (min / maxValue checks). */
const NUMERIC_TYPES = new Set(['integer', 'float', 'year']);

/** Text field types (maxLength / pattern checks). */
const TEXT_TYPES = new Set(['freetext', 'blocktext', 'url']);

/** Editor of the values of one field. */
export class HEditField extends HBaseWidget {
  /**
   * @param {HTMLElement} container Field host.
   * @param {object} options
   * @param {object} options.field Normalised field (editFormSchema.js) or record structure field.
   * @param {{values: Array<object>, translations: Array<object>}} [options.state] Initial values.
   * @param {object} [options.apiClient] HeuristApiClient (record pointer titles).
   * @param {object} [options.dbdefs] HDbDefs (vocabularies).
   * @param {string[]} [options.languages] Language codes offered for translations.
   * @param {Function} [options.selectExtent] Map extent picker of geo fields (host).
   * @param {Function} [options.selectGeometry] Map drawing of geo feature fields (host).
   * @param {Function} [options.geoDrawOptions] `(field) → object|null` more options of the map of a geo field
   *        (`imageUrl`: the image shown in the extent of a map image layer).
   * @param {Function} [options.editRecord] Edit the record of a pointer field (host): `(id) → {saved, record}`.
   * @param {Function} [options.viewRecord] View the record of a pointer field (host): `(id)`.
   * @param {Function} [options.browseRecords] Record manager of pointer fields (host, plan 21): `(options) → Promise<number[]|null>`.
   * @param {Function} [options.createRecordBrowser] The record manager kept by this field (2026-11-03): `(request, field)
   *        → {open, destroy}|null`; one per request (select / select_multi), destroyed with the field.
   * @param {Function} [options.addRecord] New record of a pointer field (host, plan 21): `(rectypeId) → Promise<{saved, recordId}>`.
   * @param {Function} [options.fileUrl] Link to view a file of a file field.
   * @param {Function} [options.editFile] Edit button of file fields (host file editor): `(id) → Promise<{saved, record}>`.
   * @param {{baseUrl: string, database: string}} [options.fileViewer] File fields: show the file below the input.
   * @param {boolean} [options.allowHidden=true] Show the "hidden from the public" switch.
   * @param {boolean} [options.readOnly] Display only (also `field.readOnly`).
   * @param {{json?: boolean, list?: boolean, describe?: Function, edit?: Function, editLabel?: string, icon?: string, title?: string, actions?: Array<object>}|null} [options.special] Special field:
   *        `describe(value, context)` readable text, `edit(value, context)` resolves with the new
   *        value (undefined: cancelled), `icon` (Font Awesome class) and `title` (tooltip) of its
   *        Edit button, `editLabel` its caption (default "Edit"; "Select" for a `list` of fields),
   *        `json` the raw value must be JSON; `actions`
   *        (`[{label, icon?, title?, primary?, iconOnly?, run(value, context, button)}]`) several editors instead of `edit`,
   *        or `actionsFor(context)` returning them for the record (type) being edited.
   * @param {object} [options.context] Passed to `describe`/`edit`: `{field, getValue(name), setValue(name, value)}`.
   * @param {object} [options.relationships] Relmarker fields (plan 22): the record editor's service
   *        (`ensureRecord`, `create`, `remove`, `load`, `fits`, `changed`); see HInputRelmarker.
   * @param {number} [options.valueLimit] Inputs made at once for a repeatable field (0: all; plan 23).
   * @returns {HEditField} This field.
   */
  attach(container, options = {}) {
    super.attach(container, options);
    this.field = options.field;
    this._setEntries(options.state);
    this._rows = [];
    this._pending = []; // values past valueLimit, without inputs yet
    this._moreLine = null;
    return this;
  }

  /** @returns {string} Name of the field in the form (the dty of a record field). */
  get name() {
    return String(this.field.name ?? this.field.dty);
  }

  /** @returns {boolean} Whether the field may have several values. */
  get isRepeatable() {
    return !this.field.multilang && !this.isList && !this.isMultiChoice && (this.field.max === 0 || this.field.max > 1);
  }

  /**
   * Whether the values of a term field with several values are chosen in one input (plan 29):
   * a checkbox list (`mode: 'checkbox'`) or a multiple picker (`multiple: true`).
   *
   * @returns {boolean}
   */
  get isMultiChoice() {
    const field = this.field;
    return (field.type === 'enum' || field.type === 'relationtype') && !field.multilang
      && (field.max === 0 || field.max > 1) && (field.mode === 'checkbox' || field.multiple === true);
  }

  /**
   * Whether the relationships of a repeatable relmarker field are edited in the relations
   * mode of the record manager (one-to-many, plan 24): the service gives `manage`.
   *
   * @returns {boolean}
   */
  get isManagedRelmarker() {
    return this.field.type === 'relmarker' && this.isRepeatable && typeof this.options.relationships?.manage === 'function';
  }

  /** @returns {boolean} Whether the values are edited as one list (special `list`: one value per line). */
  get isList() {
    return this.options.special?.list === true;
  }

  /** @returns {boolean} Whether the values cannot be changed. */
  get isReadOnly() {
    return Boolean(this.options.readOnly || this.field.readOnly);
  }

  /** @returns {boolean} Whether the order of the values can be changed (as legacy: not relmarker, 2026-12-08). */
  get isSortable() {
    return this.isRepeatable && !this.isReadOnly && this.field.type !== 'relmarker';
  }

  /** @returns {HEditField} This field. */
  render() {
    if (!this.container) throw new Error('HEditField must be attached before render');
    const field = this.field;
    this.clearListeners();
    this.container.replaceChildren();
    // a field of the form layout (labelPos / inputPos of the form, formLayout.js)
    this.container.className = `h-edit-field ${FORM_FIELD_CLASS}`;
    this.container.dataset.name = this.name;
    if (field.dty) this.container.dataset.dty = String(field.dty);
    this.container.classList.toggle('is-required', field.req === 'required');
    // display width (characters or a CSS length, any input type): the input, and in flow
    // mode the whole card (HEditField.css)
    const width = this._displayWidth();
    this.container.classList.toggle('has-display-width', Boolean(width));
    if (width) this.container.style.setProperty('--h-field-width', width);
    else this.container.style.removeProperty?.('--h-field-width');
    // label colour and weight by requirement (plan 18): required, recommended, optional
    this.container.classList.toggle('is-recommended', field.req === 'recommended');

    const header = document.createElement('div');
    header.className = `h-edit-field-header ${FORM_LABEL_CLASS}`;
    const label = document.createElement('label');
    label.className = 'h-edit-field-label';
    label.textContent = field.label;
    header.append(label);
    this.labelElement = label;
    // Cancel of a reorder (as legacy): under the label, after the values were dragged (2026-12-08)
    this._savedOrder = null;
    this.reorderCancel = null;
    if (this.isSortable) {
      this.reorderCancel = document.createElement('button');
      this.reorderCancel.type = 'button';
      this.reorderCancel.className = 'h-btn h-btn-small h-compact h-edit-field-reorder-cancel h-i18n';
      this.reorderCancel.textContent = $HR('Cancel');
      this.reorderCancel.title = $HR('Cancel reorder');
      this.reorderCancel.hidden = true;
      this.listen(this.reorderCancel, 'click', () => this._restoreOrder());
      header.append(this.reorderCancel);
    }
    // Add a value / Translate: after the input of the last value (HInput#setActions, plan 18)
    this.actionButtons = [];
    this.addButton = null;
    this.container.append(header);

    this.valuesHost = document.createElement('div');
    this.valuesHost.className = 'h-edit-field-values';
    this.container.append(this.valuesHost);

    if (NO_INPUT_TYPES.has(field.type)) {
      const note = document.createElement('div');
      note.className = 'h-edit-field-note h-i18n';
      note.textContent = $HR('Relationships are not edited in this editor yet');
      this.valuesHost.append(note);
    } else {
      if (!this._entries.length) this._entries.push({ value: null, hidden: false });
      const limit = this._valueLimit();
      const shown = limit && this._entries.length > limit ? this._entries.slice(0, limit) : this._entries;
      this._pending = this._entries.slice(shown.length);
      this._moreLine = null;
      for (const entry of shown) this._addRow(entry);
      this._renderMore();
      this._renderActions();
    }

    this.translationsHost = null;
    this._translationRows = [];
    if (field.multilang) {
      // the translations: values of their own with the language code (plan 25)
      this.translationsHost = document.createElement('div');
      this.translationsHost.className = 'h-edit-field-translations';
      // shown with the switch "Show translations" next to the language icon (whole form)
      this.showTranslations = this.options.showTranslations === true;
      this.translationsHost.hidden = !this.showTranslations;
      this.container.append(this.translationsHost);
      this._renderTranslations();
    }

    if (field.help) {
      const help = document.createElement('div');
      help.className = 'h-edit-field-help';
      help.textContent = field.help;
      this.container.append(help);
    }
    if (typeof field.helpPicture === 'function') {
      // samples for the chosen value (how places are connected, plan 27q4 §24): shown and hidden with the help text
      const picture = document.createElement('div');
      picture.className = 'h-edit-field-help h-edit-field-help-picture';
      const show = () => {
        const content = field.helpPicture(this.getValue());
        picture.replaceChildren(...(content ? [content] : []));
        picture.hidden = !content;
      };
      this.container.append(picture);
      show();
      this.listen(this.container, 'h-input-change', show);
    }
    this.issuesHost = document.createElement('div');
    this.issuesHost.className = 'h-edit-field-issues';
    this.container.append(this.issuesHost);
    this.state = 'rendered';
    return this;
  }

  /**
   * Current values.
   *
   * @returns {{values: Array<{value: *, hidden: boolean, geoType?: string}>, translations: Array<object>}}
   */
  getState() {
    // a drawn geometry brings its type (p, l, pl...); a stored one keeps its type
    const entryOf = (row) => ({
      ...row.entry,
      value: row.input.getValue(),
      hidden: row.entry.hidden,
      ...(row.input.geoType ? { geoType: row.input.geoType } : {}),
      // a file value: the file chosen now (its URL: the image of a map image layer, 2026-12-08)
      ...(row.input.file !== undefined ? { file: row.input.file } : {}),
      // a relmarker value: the relationship shown (created or changed in the input)
      ...(row.input.getRelation ? { relation: row.input.getRelation() } : {})
    });
    // the stored order: shown values, values not shown yet, then the added ones
    const values = [
      ...this._rows.filter((row) => !row.added).map(entryOf),
      ...this._pending.map((entry) => ({ ...entry })),
      ...this._rows.filter((row) => row.added).map(entryOf)
    ].filter((entry) => !isEmpty(entry.value));
    // a list field: one value per line of its text; a multiple choice: one value per term
    const listed = this.isList
      ? values.flatMap((entry) => listLines(entry.value).map((value) => ({ value, hidden: false })))
      : this.isMultiChoice
        ? values.flatMap((entry) => (Array.isArray(entry.value) ? entry.value : [entry.value])
          .filter((value) => !isEmpty(value)).map((value) => ({ value, hidden: false })))
        : values;
    return { values: listed, translations: this._translationState() };
  }

  /**
   * Replace all values and translations (the inputs are made again).
   *
   * @param {{values: Array<object>, translations?: Array<object>}} state New state.
   * @returns {Promise<void>} Completion after the inputs are replaced.
   */
  async setState(state) {
    closePopover();
    for (const row of this._rows) await row.input.destroy();
    for (const row of this._translationRows || []) await row.input.destroy();
    this._rows = [];
    this._translationRows = [];
    this._setEntries(state);
    if (this.container) this.render();
  }

  /** @returns {*} First value of the field (null when empty). */
  getValue() {
    return this.getState().values[0]?.value ?? null;
  }

  /**
   * Replace the first value (special editors change related fields this way).
   *
   * @param {*} value New value.
   * @returns {void}
   */
  setValue(value) {
    const row = this._rows[0];
    if (!row) return;
    row.input.setValue(this.isList && Array.isArray(value) ? value.join('\n') : value);
    this._syncSpecial(row);
    this._changed();
  }

  /**
   * Check the values: a required field needs one, and every input its own rules
   * (number range, text length and pattern, JSON).
   *
   * @returns {string[]} Error messages.
   */
  validate() {
    const field = this.field;
    const errors = [];
    for (const row of this._rows) errors.push(...row.input.validate().map((message) => $HR(message)));
    const values = this.getState().values.map((entry) => entry.value);
    if (this.options.special?.json || field.type === 'json') {
      for (const value of values) {
        if (!isJson(String(value ?? '').trim())) errors.push($HR('The raw value is not valid JSON'));
      }
    }
    if (NUMERIC_TYPES.has(field.type)) {
      for (const value of values) {
        const number = Number(value);
        if (!Number.isFinite(number)) errors.push($HR('Enter a number'));
        else if (field.minValue !== null && field.minValue !== undefined && number < field.minValue) errors.push(`${$HR('The smallest value is')} ${field.minValue}`);
        else if (field.maxValue !== null && field.maxValue !== undefined && number > field.maxValue) errors.push(`${$HR('The largest value is')} ${field.maxValue}`);
      }
    }
    if (TEXT_TYPES.has(field.type) && !this.options.special) {
      const pattern = patternOf(field.pattern);
      for (const value of values) {
        const text = String(value ?? '');
        if (field.maxLength > 0 && text.length > field.maxLength) errors.push(`${$HR('At most this number of characters:')} ${field.maxLength}`);
        if (pattern && !pattern.test(text)) errors.push(field.patternMessage || $HR('The value has characters that are not allowed'));
      }
    }
    // not for relmarker: relationships can be added only after the first save of a record (plan 22)
    if (field.req === 'required' && !NO_INPUT_TYPES.has(field.type) && field.type !== 'relmarker' && !values.length) {
      errors.push($HR('A value is required'));
    }
    return [...new Set(errors)];
  }

  /**
   * Show the issues of a save (server) or of validate().
   *
   * @param {Array<{index?: number|null, severity?: string, message: string}>} issues Issues of this field.
   * @returns {void}
   */
  setIssues(issues = []) {
    if (!this.issuesHost) return;
    this.issuesHost.replaceChildren();
    const list = issues || [];
    this.container.classList.toggle('has-error', list.some((issue) => issue.severity !== 'warning'));
    this.container.classList.toggle('has-warning', list.length > 0 && list.every((issue) => issue.severity === 'warning'));
    for (const issue of list) {
      const item = document.createElement('div');
      item.className = `h-edit-field-issue is-${issue.severity === 'warning' ? 'warning' : 'error'}`;
      const position = Number.isInteger(issue.index) && this._valueCount() > 1 ? ` (${$HR('value')} ${issue.index + 1})` : '';
      item.textContent = String(issue.message || '') + position;
      this.issuesHost.append(item);
    }
  }

  /** Move the focus to the first value. */
  focus({ select = false } = {}) {
    const control = this._rows[0]?.input?.control;
    control?.focus?.();
    // the whole value selected, so that typing replaces it (the name of a new Query Source, 2026-12-14)
    if (select) control?.select?.();
  }

  /** @returns {Promise<void>} Completion after the inputs are removed. */
  async destroy() {
    closePopover();
    for (const row of this._rows) await row.input.destroy();
    for (const row of this._translationRows || []) await row.input.destroy();
    this._rows = [];
    this._translationRows = [];
    // the record managers kept by this field
    for (const browser of this._browsers?.values() || []) await browser?.destroy?.();
    this._browsers = null;
    await super.destroy();
  }

  /**
   * The record manager for a Browse of this field: kept per request (types, filter, select / select_multi) when the
   * host can keep it (createRecordBrowser), else opened each time (browseRecords).
   *
   * @param {object} request Manager options.
   * @returns {Promise<number[]|null>}
   */
  async _browse(request) {
    if (typeof this.options.createRecordBrowser === 'function') {
      const key = JSON.stringify(request);
      this._browsers ||= new Map();
      if (!this._browsers.has(key)) this._browsers.set(key, this.options.createRecordBrowser(request, this.field) || null);
      const browser = this._browsers.get(key);
      if (browser) return browser.open();
    }
    return this.options.browseRecords(request, this.field);
  }

  /** @returns {string} CSS width of the inputs ('' when the field has none; not for special fields). */
  _displayWidth() {
    return this.options.special || NO_INPUT_TYPES.has(this.field.type) || this.field.type === 'relmarker' ? '' : cssWidth(this.field.width);
  }

  /** Copy the values and translations of a state. */
  _setEntries(state) {
    const source = state || { values: [], translations: [] };
    this._entries = (source.values || []).map((entry) => ({ ...entry }));
    this._translations = (source.translations || []).map((entry) => ({ ...entry }));
    // a list field: all values in one text, one per line
    if (this.isList && this._entries.length) {
      const text = this._entries.map((entry) => String(entry.value ?? '').trim()).filter(Boolean).join('\n');
      this._entries = text ? [{ value: text, hidden: false }] : [];
    }
    // a multiple choice: all values in one input
    if (this.isMultiChoice && this._entries.length) {
      this._entries = [{ value: this._entries.map((entry) => entry.value), hidden: false }];
    }
  }

  /**
   * Add one value row. The input carries its value tools (plan 18): the remove /
   * clear icon (removes the value when the field has several, otherwise clears it)
   * and the "hidden from the public" eye; the field only answers their events.
   */
  _addRow(entry, { before = null } = {}) {
    const row = { entry };
    row.element = document.createElement('div');
    row.element.className = 'h-edit-field-value';
    const host = document.createElement('div');
    host.className = 'h-edit-field-input';
    row.element.append(host);
    // before "Show all values" (or a given row); else at the end
    const anchor = before || this._moreLine;
    if (anchor) anchor.before(row.element);
    else this.valuesHost.append(row.element);
    row.input = createHInput(inputType(this.field, this.options.special), host, this._inputOptions(entry));
    if (this.field.maxLength > 0 && row.input.control && 'maxLength' in row.input.control) {
      row.input.control.maxLength = this.field.maxLength;
    }
    // the limits on the number spinner too (HInputNumeric sets them only for its sliders)
    if (NUMERIC_TYPES.has(this.field.type) && row.input.control?.type === 'number') {
      const range = numberRange(this.field);
      if (range.min !== undefined) row.input.control.min = String(range.min);
      if (range.max !== undefined) row.input.control.max = String(range.max);
      if (range.step !== undefined) row.input.control.step = String(range.step);
    }
    // display width of the input; the value tools come beside it
    const width = this._displayWidth();
    if (width) {
      host.classList.add('has-display-width');
      host.style.setProperty('--h-field-width', width);
    }
    // a special field has its own clear and visibility buttons
    if (this.options.special) this._renderSpecial(row, host);
    else {
      row.removeButton = row.input.clearButton || null;
      row.hiddenButton = row.input.visibilityButton || null;
    }
    this.listen(host, 'h-input-remove', (event) => {
      event.stopPropagation();
      this._removeRow(row);
    });
    this.listen(host, 'h-input-visibility-change', (event) => {
      event.stopPropagation();
      row.entry.hidden = event.detail?.hidden === true;
      this._syncHidden(row);
      this._changed();
    });
    if (row.hiddenButton) this._syncHidden(row);
    if (this.isSortable) this._renderMoveHandle(row);
    if (this.isReadOnly) {
      row.input.setReadOnly(true);
      // shown for a hidden value only (HInput#_syncClearButton, _syncSpecial)
      if (row.hiddenButton) row.hiddenButton.disabled = true;
      this._syncSpecial(row);
    }
    const index = before ? this._rows.findIndex((item) => item.element === before) : -1;
    if (index >= 0) this._rows.splice(index, 0, row);
    else this._rows.push(row);
    this._syncRows();
    return row;
  }

  /**
   * The drag icon of a value (legacy "Drag to re-arrange values", 2026-12-08): shown on hover when the field has
   * several values with inputs. The row is draggable only from this icon (text selection in the inputs keeps
   * working); Up / Down keys on the icon move the value one place.
   */
  _renderMoveHandle(row) {
    const handle = toolButton('fa-up-down', 'h-edit-field-move');
    handle.classList.add('h-i18n');
    handle.title = $HR('Drag to re-arrange values (or Up / Down keys)');
    handle.setAttribute('aria-label', handle.title);
    row.moveHandle = handle;
    row.element.append(handle);
    this.listen(handle, 'pointerdown', () => { row.element.draggable = true; });
    this.listen(handle, 'pointerup', () => { row.element.draggable = false; });
    this.listen(handle, 'keydown', (event) => {
      const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
      if (!step) return;
      event.preventDefault();
      this._moveRow(row, this._rows.indexOf(row) + step);
      handle.focus();
    });
    this.listen(row.element, 'dragstart', (event) => {
      // the drag of a value of this field only (not of a text inside an input)
      if (!row.element.draggable) return;
      this._dragRow = row;
      event.dataTransfer?.setData?.('text/plain', '');
      if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
      row.element.classList.add('is-dragging');
    });
    this.listen(row.element, 'dragend', () => {
      row.element.draggable = false;
      row.element.classList.remove('is-dragging');
      this._dragRow = null;
      this._clearDropMarks();
    });
    this.listen(row.element, 'dragover', (event) => {
      if (!this._dragRow || this._dragRow === row) return;
      event.preventDefault();
      const after = dropAfter(row.element, event);
      this._clearDropMarks();
      row.element.classList.add(after ? 'is-drop-after' : 'is-drop-before');
    });
    this.listen(row.element, 'drop', (event) => {
      const dragged = this._dragRow;
      if (!dragged || dragged === row) return;
      event.preventDefault();
      const after = dropAfter(row.element, event);
      this._clearDropMarks();
      const from = this._rows.indexOf(dragged);
      let to = this._rows.indexOf(row) + (after ? 1 : 0);
      if (from < to) to -= 1;
      this._moveRow(dragged, to);
    });
  }

  /** Remove the drop marks of the rows. */
  _clearDropMarks() {
    for (const item of this._rows) item.element.classList.remove('is-drop-before', 'is-drop-after');
  }

  /**
   * Move a value to another place (drag icon): the inputs and the DOM in the new order; the field is changed and
   * Cancel shows. All values have inputs here (no drag icons while some wait for "Show all values").
   *
   * @param {object} row The row moved.
   * @param {number} index Its new place.
   * @returns {void}
   */
  _moveRow(row, index) {
    const from = this._rows.indexOf(row);
    const to = Math.max(0, Math.min(this._rows.length - 1, index));
    if (from < 0 || from === to || this._pending.length) return;
    if (!this._savedOrder) this._savedOrder = [...this._rows];
    this._rows.splice(from, 1);
    this._rows.splice(to, 0, row);
    this._placeRows();
    if (this.reorderCancel) this.reorderCancel.hidden = false;
    this._changed();
  }

  /** Cancel of a reorder: the order of the values before the first move (later added values at the end). */
  _restoreOrder() {
    const saved = (this._savedOrder || []).filter((row) => this._rows.includes(row));
    const added = this._rows.filter((row) => !saved.includes(row));
    this._rows = [...saved, ...added];
    this._savedOrder = null;
    this._placeRows();
    if (this.reorderCancel) this.reorderCancel.hidden = true;
    this._changed();
  }

  /** Put the value rows in the DOM in the order of `_rows` (before "Show all values"); one order for getState. */
  _placeRows() {
    for (const item of this._rows) {
      item.added = false;
      if (this._moreLine) this._moreLine.before(item.element);
      else this.valuesHost.append(item.element);
    }
    this._syncRows();
  }

  /** @returns {number} Inputs made at once (0: all): `valueLimit` for a repeatable field. */
  _valueLimit() {
    const limit = Math.floor(Number(this.options.valueLimit));
    return this.isRepeatable && limit > 0 ? limit : 0;
  }

  /** @returns {number} Values of the field: with inputs and not shown yet. */
  _valueCount() {
    return this._rows.length + this._pending.length;
  }

  /** "Show all values (N)" after the inputs while some values have none. */
  _renderMore() {
    if (!this._pending.length) return;
    this._moreLine = document.createElement('div');
    this._moreLine.className = 'h-edit-field-more';
    const link = document.createElement('a');
    link.href = '#';
    link.textContent = `${$HR('Show all values')} (${this._valueCount()})`;
    this.listen(link, 'click', (event) => {
      event.preventDefault();
      this._showPending();
    });
    this._moreLine.append(link);
    this.valuesHost.append(this._moreLine);
  }

  /** Make the inputs of the values not shown yet, after the shown ones (before added values). */
  _showPending() {
    const pending = this._pending;
    this._pending = [];
    const before = this._rows.find((row) => row.added)?.element || null;
    for (const entry of pending) this._addRow(entry, { before });
    this._moreLine?.remove();
    this._moreLine = null;
    this._syncRows();
  }

  /**
   * Special field: readable value, "Edit" (the host's editors; "Select" for a list of
   * fields, or the special's `editLabel`), "Show raw" (the text input, hidden at first),
   * clear and visibility. A click on the readable value opens the main editor.
   */
  _renderSpecial(row, host) {
    const special = this.options.special;
    row.element.classList.add('is-special');
    const box = document.createElement('div');
    box.className = 'h-edit-field-special';
    row.summary = document.createElement('div');
    row.summary.className = 'h-edit-field-special-summary';
    // Edit (the host's editors), Show raw, then clear and visibility (2026-10-18)
    const buttons = document.createElement('div');
    buttons.className = 'h-edit-field-special-buttons';
    const raw = document.createElement('button');
    raw.type = 'button';
    raw.className = 'h-input-raw-toggle h-i18n';
    raw.textContent = $HR('Show raw');
    raw.title = $HR('Show the stored value');
    host.hidden = true;
    this.listen(raw, 'click', () => {
      row.rawOpen = !row.rawOpen;
      raw.textContent = row.rawOpen ? $HR('Hide raw') : $HR('Show raw');
      raw.setAttribute('aria-expanded', String(row.rawOpen));
      this._syncRaw(row);
    });
    row.rawHost = host;
    row.rawOpen = false;
    // values of this and of another field together, read only, in place of the raw input (special `rawText`, 2027-01-02)
    if (typeof special.rawText === 'function') {
      row.rawView = document.createElement('textarea');
      row.rawView.className = 'h-input h-edit-field-special-raw-view';
      row.rawView.rows = 6;
      row.rawView.readOnly = true;
      row.rawView.hidden = true;
      row.element.append(row.rawView);
    }
    // several editors (symbology: Style, Thematic maps), or the one Edit
    const listed = typeof special.actionsFor === 'function' ? special.actionsFor(this.options.context || {}) : special.actions;
    const actions = Array.isArray(listed)
      ? listed
      : (typeof special.edit === 'function' ? [{ label: special.editLabel || (special.list ? 'Select' : 'Edit'), icon: special.icon, title: special.title, primary: true, run: special.edit }] : []);
    // a click on the readable value opens the main editor, as its button (2026-11-22)
    let mainButton = null;
    let runMain = null;
    if (!this.isReadOnly) {
      for (const action of actions) {
        if (typeof action?.run !== 'function') continue;
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = `h-btn h-btn-small h-edit-field-special-edit${action.primary ? ' h-btn-primary' : ''}`;
        // with an icon: in a narrow field only the icon is shown (HEditField.css, 2026-12-22)
        if (action.icon) {
          edit.classList.add('has-icon');
          edit.append(iconElement(action.icon));
        }
        // an icon only (the ▾ of a query field, plan 27n1 §4)
        if (!action.iconOnly) {
          const caption = document.createElement('span');
          caption.className = 'h-edit-field-special-caption h-i18n';
          caption.textContent = $HR(action.label || 'Edit');
          edit.append(caption);
        }
        if (action.title) {
          edit.title = $HR(action.title);
          // the name of a button whose caption may be hidden
          if (action.iconOnly || action.icon) edit.setAttribute('aria-label', edit.title);
        }
        const run = async (target) => {
          try {
            // the clicked element: an action that opens a list next to it
            const next = await action.run(row.input.getValue(), this.options.context || {}, target);
            if (next === undefined) return;
            row.input.setValue(this.isList && Array.isArray(next) ? next.join('\n') : next);
            this._syncSpecial(row);
            this._changed();
          } catch (error) {
            this.setIssues([{ severity: 'error', message: error?.message || String(error) }]);
          }
        };
        this.listen(edit, 'click', () => run(edit));
        buttons.append(edit);
        if (!mainButton || (action.primary && !mainButton.classList.contains('h-btn-primary'))) {
          mainButton = edit;
          runMain = run;
        }
      }
    }
    if (mainButton) {
      row.summary.classList.add('is-clickable');
      if (mainButton.title) row.summary.title = mainButton.title;
      this.listen(row.summary, 'click', () => runMain(row.summary));
    }
    buttons.append(raw, ...this._specialTools(row));
    box.append(row.summary, buttons);
    row.element.prepend(box);
    // the raw text: readable value again on change; JSON checked on blur
    this.listen(host, 'h-input-change', () => this._syncSpecial(row));
    this.listen(host, 'focusout', () => this._checkJson(row));
    this._syncSpecial(row);
  }

  /**
   * Clear and "hidden from the public" of a special field (the raw text input has no
   * value tools): the same icons and behaviour as HInput's value tools.
   *
   * @returns {HTMLButtonElement[]} The buttons.
   */
  _specialTools(row) {
    const tools = [];
    if (this.field.clearable !== false || this.isRepeatable) {
      row.removeButton = toolButton('fa-xmark', 'h-form-input-clear');
      row.removeButton.title = $HR('Clear the value');
      row.removeButton.setAttribute('aria-label', row.removeButton.title);
      this.listen(row.removeButton, 'click', () => {
        this._removeRow(row);
        this._syncSpecial(row);
      });
      tools.push(row.removeButton);
    }
    if (this.options.allowHidden !== false) {
      row.hiddenButton = toolButton('fa-eye', 'h-form-input-visibility');
      this.listen(row.hiddenButton, 'click', () => {
        row.entry.hidden = !row.entry.hidden;
        this._syncHidden(row);
        this._changed();
      });
      tools.push(row.hiddenButton);
    }
    return tools;
  }

  /** Show a JSON error of a raw value at once (on blur). */
  _checkJson(row) {
    const json = this.options.special?.json || this.field.type === 'json';
    const text = String(row.input.getValue() ?? '').trim();
    this.setIssues(json && text && !isJson(text)
      ? [{ severity: 'error', message: $HR('The raw value is not valid JSON') }] : []);
  }

  /** Readable value of a special field. */
  _syncSpecial(row) {
    if (!row?.summary) return;
    const value = row.input.getValue();
    let text = '';
    if (value !== null && value !== undefined && String(value).trim() !== '') {
      try {
        text = this.options.special.describe?.(value, this.options.context || {}) || '';
      } catch {
        text = '';
      }
      if (!text) text = shorten(value);
    } else {
      // what other fields add (the network of a Query Source without own geographic fields)
      text = this.options.special.describeEmpty?.(this.options.context || {}) || '';
    }
    row.summary.textContent = text || $HR('Not defined');
    row.summary.classList.toggle('is-empty', !text);
    // clear and visibility only for a value (read only: the eye of a hidden value only)
    const present = !isEmpty(value);
    if (row.removeButton) row.removeButton.hidden = !present || this.isReadOnly;
    if (row.hiddenButton) row.hiddenButton.hidden = !present || (this.isReadOnly && !row.entry.hidden);
    this._syncRaw(row);
  }

  /** The raw input, or the read only text of the special (`rawText`; null: the input), while *Show raw* is on. */
  _syncRaw(row) {
    if (!row?.rawHost) return;
    const text = row.rawOpen && row.rawView
      ? this.options.special.rawText(row.input.getValue(), this.options.context || {}) ?? null : null;
    row.rawHost.hidden = !row.rawOpen || text !== null;
    if (!row.rawView) return;
    row.rawView.hidden = text === null;
    row.rawView.value = text ?? '';
  }

  /** Remove a value row (the last row only empties). */
  _removeRow(row) {
    if (this._valueCount() === 1) {
      row.input.setValue(null);
      row.entry.hidden = false;
      this._syncHidden(row);
    } else {
      void row.input.destroy();
      row.element.remove();
      this._rows = this._rows.filter((item) => item !== row);
    }
    this._syncRows();
    this._changed();
  }

  /** Options of the input of one value, by field type. */
  _inputOptions(entry) {
    const field = this.field;
    const options = { value: entry.value ?? null, suppressLabel: true, label: field.label };
    // raw (JSON) text of a special field: no value tools (it is shown on request only)
    if (this.options.special) return { ...options, multiline: true, rows: 6, clearButton: false };
    // a setting that always has a value: no clear button (and no value tools)
    if (field.clearable === false && !this.isRepeatable) {
      // the actions slot all the same, so the controls align (not before a checkbox, plan 29)
      const checkbox = field.type === 'boolean' && field.mode === 'checkbox';
      return { ...options, clearButton: false, actionsSlot: !checkbox, readOnly: this.isReadOnly, ...this._typeOptions(entry) };
    }
    // remove / clear and the eye beside the input, the field's Add / Translate after them
    Object.assign(options, {
      valueTools: true,
      removable: false,
      // also read only: the eye keeps its place (disabled, shown only for a hidden value);
      // not for a relationship (plan 22)
      visibilityToggle: this.options.allowHidden !== false && field.type !== 'relmarker' && !field.transient,
      valueHidden: entry.hidden === true,
      readOnly: this.isReadOnly
    });
    return { ...options, ...this._typeOptions(entry) };
  }

  /** Input options of the field type. */
  _typeOptions(entry) {
    const field = this.field;
    const options = {};
    switch (field.type) {
      case 'blocktext':
        return {
          ...options,
          multiline: true,
          rows: Math.min(12, Math.max(3, field.rows || field.height || 3)),
          // text / wysiwyg / codeeditor (plan 25); the CMS script and CSS fields: code only
          ...(this.options.richText ? { richText: this._richTextOptions() } : {})
        };
      case 'json':
        return { ...options, multiline: true, rows: Math.min(20, Math.max(3, field.rows || 6)) };
      case 'url':
        return { ...options, inputType: 'url' };
      case 'integer':
      case 'year':
        return { ...options, integer: true, ...numberRange(field) };
      case 'float':
        return { ...options, ...numberRange(field) };
      case 'date':
        return { ...options, allowLegacyText: true };
      case 'boolean':
        // `mode` checkbox: unchecked is false (settings, plan 29); select: empty, Yes, No
        return { ...options, mode: field.mode === 'checkbox' ? 'checkbox' : 'select' };
      case 'enum':
      case 'relationtype':
        return { ...options, ...this._choiceOptions() };
      case 'resource':
        return {
          ...options,
          apiClient: this.options.apiClient,
          targetTypes: field.targetTypes,
          valueLabel: entry.label || '',
          valueRectype: entry.rectype || null,
          // record type icon of the chosen record
          iconBase: this.options.fileViewer || null,
          editRecord: this.options.editRecord,
          editReadOnly: field.editReadOnly === true,
          viewRecord: this.options.viewRecord,
          // rst_PointerMode and the record manager (plan 21 §5)
          dbdefs: this.options.dbdefs,
          pointerMode: field.pointerMode || 'dropdown_add',
          browseFilter: field.browseFilter || '',
          showBrowse: true,
          showAdd: field.showAdd !== false,
          ...(field.filterThreshold ? { filterThreshold: Number(field.filterThreshold) } : {}),
          browseRecords: typeof this.options.browseRecords === 'function'
            ? (request) => this._browsePointer(entry, request) : undefined,
          addRecord: typeof this.options.addRecord === 'function'
            ? (rectypeId) => this.options.addRecord(rectypeId, { fieldId: field.dty }) : undefined
        };
      case 'file':
        return {
          ...options,
          // replace mode (a registered file's own content, plan 20 §10.11): the current file of the field
          file: entry.file || field.file || null,
          replace: field.replace === true,
          // the image of a user or group (plan 20 Phase 4d): changed at once
          entityImage: field.entityImage || null,
          // files of a type only, e.g. `[{'f:29': 'image/*'}]` (a symbol image, 2026-12-10)
          fileQuery: field.fileQuery || [],
          fileUrl: this.options.fileUrl,
          apiClient: this.options.apiClient,
          editFile: this.options.editFile,
          // a click on the thumbnail shows the file below the input (plan 21)
          fileViewer: this.options.fileViewer || null,
          // the record manager of registered files (plan 21), kept by the input when the host can (2026-11-03)
          browseRecords: this.options.browseRecords,
          createRecordBrowser: typeof this.options.createRecordBrowser === 'function'
            ? (request) => this.options.createRecordBrowser(request, this.field) : undefined,
          fileRecordType: Number(this.options.dbdefs?.dbconst?.('RT_REGISTERED_FILE')) || 0
        };
      case 'relmarker':
        // relationships (plan 22): created and deleted by the input with the editor's service
        return {
          ...options,
          relation: entry.relation || null,
          field,
          relationships: this.options.relationships || null,
          // one-to-many (plan 24): the relationships are shown here, changed in the manager
          managed: this.isManagedRelmarker,
          apiClient: this.options.apiClient,
          dbdefs: this.options.dbdefs,
          iconBase: this.options.fileViewer || null,
          editRecord: this.options.editRecord,
          viewRecord: this.options.viewRecord,
          browseRecords: this.options.browseRecords,
          addRecord: this.options.addRecord
        };
      case 'geo':
        // extent: a bounding box; feature: a geometry (record values; drawing comes later)
        return {
          ...options,
          geoKind: field.geoKind === 'extent' ? 'extent' : 'feature',
          selectExtent: this.options.selectExtent,
          selectGeometry: this.options.selectGeometry,
          // more options of the map, read when it opens: the image of a map image layer (2026-12-08)
          drawOptions: typeof this.options.geoDrawOptions === 'function' ? () => this.options.geoDrawOptions(field) : null
        };
      default:
        // a password field (a user account, plan 20 Phase 4d): the text is not shown
        return field.inputType === 'password' ? { ...options, inputType: 'password' } : options;
    }
  }

  /**
   * Rich editors of this blocktext: the CMS script / CSS fields and the JSON fields
   * (configuration, page translations) get the code editor only; WYSIWYG would wrap
   * JSON with HTML in paragraphs.
   */
  _richTextOptions() {
    const constant = (name) => Number(this.options.dbdefs?.dbconst?.(name)) || 0;
    const dty = Number(this.field.dty) || 0;
    const script = dty > 0 && dty === constant('DT_CMS_SCRIPT');
    const style = dty > 0 && dty === constant('DT_CMS_CSS');
    const json = dty > 0 && (dty === constant('DT_CONFIGURATION') || dty === constant('DT_CMS_PAGE_TRANSLATIONS'));
    const codeLanguage = script ? 'javascript' : style ? 'css' : json ? 'json' : 'html';
    return { ...this.options.richText, codeOnly: script || style || json, codeLanguage };
  }

  /**
   * Choices of an enum field: the static `terms` of the form, or the vocabulary of
   * the database. A unique choice among a few flat terms is an inline radio group
   * (plan 18) unless the field sets `mode`.
   */
  _choiceOptions() {
    const field = this.field;
    let choices;
    let items;
    if (field.source === 'rectypes') {
      // a record type selector (27q3 §17.4): the shared picker with grouped / hide without records; the types of
      // `rectypeIds` (default all), `rectypeCounts` and `rectypeMarks` after the names
      const source = new RectypeSource(this.options.dbdefs, {
        ids: Array.isArray(field.rectypeIds) ? field.rectypeIds : null,
        counts: field.rectypeCounts || null,
        marks: field.rectypeMarks || null,
        hideEmpty: field.hideEmpty === true
      });
      return {
        source,
        mode: 'select',
        ...(this.isMultiChoice ? { multiple: true } : {}),
        ...(field.emptyLabel ? { emptyLabel: field.emptyLabel } : {})
      };
    }
    if (Array.isArray(field.terms)) {
      // marks, disabled and a tooltip of a term are kept (the query choices: [filter] [parametrized], review 7)
      const terms = field.terms.map((term) => ({
        id: term.id, label: term.label, depth: term.depth || 1,
        ...(term.marks?.length ? { marks: term.marks } : {}), ...(term.disabled ? { disabled: true } : {}),
        ...(term.title ? { title: term.title } : {})
      }));
      // text ids stay text; numeric ids (a list of term ids) as numbers
      const numeric = terms.length > 0 && terms.every((term) => typeof term.id === 'number');
      choices = { terms, numeric };
      items = terms.map((term) => ({ ...term, depth: (term.depth || 1) - 1 }));
    } else {
      const source = new TermSource(this.options.dbdefs, field.vocabulary);
      choices = { source };
      items = source.items();
    }
    const mode = field.mode === 'radio' && this.isRepeatable ? 'select'
      : field.mode || (!this.isRepeatable && isSmallFlatVocabulary(items) ? 'radio' : 'select');
    return {
      ...choices,
      mode,
      // several values in one picker (plan 29)
      ...(this.isMultiChoice ? { multiple: true } : {}),
      // label of the empty choice (a configuration value where null has a meaning, plan 29)
      ...(field.emptyLabel ? { emptyLabel: field.emptyLabel } : {}),
      // the search row of the picker from this number of entries (query choices: 10, review 7)
      ...(field.filterThreshold ? { filterThreshold: Number(field.filterThreshold) } : {}),
      ...(mode === 'radio' || mode === 'checkbox' ? { orientation: 'inline', radioStyle: 'standard', countsMode: 'none' } : {})
    };
  }

  /** Add button (repeatable), or the language icon and the switch "Show translations" (multilingual). */
  _renderActions() {
    this.actionButtons = [];
    if (this.field.multilang) {
      if (!this.isReadOnly) {
        const translate = document.createElement('button');
        translate.type = 'button';
        translate.className = 'heurist-icon-button h-edit-field-translate';
        translate.append(iconElement('fa-language'));
        translate.title = $HR('Translations of the value');
        translate.setAttribute('aria-label', translate.title);
        // the popup with all the languages: rich text (blocktext) or single-line
        this.listen(translate, 'click', () => void (this.field.type === 'blocktext'
          ? this._openTextDialog(this._freeLanguages()[0] || '')
          : this._openTranslationDialog()));
        this.actionButtons.push(translate);
      }
      // the translation rows of the whole form (HEditForm hears the event); also read only
      this.translationsToggle = document.createElement('button');
      this.translationsToggle.type = 'button';
      this.translationsToggle.className = 'heurist-icon-button h-edit-field-translations-toggle';
      this.listen(this.translationsToggle, 'click', () => {
        const show = !this.showTranslations;
        this.setShowTranslations(show);
        this.container.dispatchEvent(new CustomEvent('h-translations-toggle', { bubbles: true, detail: { show } }));
      });
      this._syncTranslationsToggle();
      this.actionButtons.push(this.translationsToggle);
      this._syncRows();
      return;
    }
    if (this.isReadOnly) return;
    if (this.isManagedRelmarker) {
      // on its own line above the relationships (plan 24 review)
      const line = document.createElement('div');
      line.className = 'h-edit-field-manage-line';
      line.append(this._manageButton());
      this.valuesHost.prepend(line);
    } else if (this.isRepeatable) {
      this.addButton = document.createElement('button');
      this.addButton.type = 'button';
      this.addButton.className = 'heurist-icon-button h-edit-field-add';
      this.addButton.append(iconElement('fa-plus'));
      this.addButton.title = $HR('Add a value');
      this.addButton.setAttribute('aria-label', this.addButton.title);
      this.listen(this.addButton, 'click', () => {
        const row = this._addRow({ value: null, hidden: false });
        row.added = true;
        if (this.field.type === 'relmarker') {
          // a relationship: its popup at once; cancelled, the new row goes again
          void row.input.openAddDialog?.().then((created) => {
            if (!created && this._rows.includes(row) && this._rows.length > 1) this._removeRow(row);
          });
          return;
        }
        row.input.control?.focus?.();
      });
      this.actionButtons.push(this.addButton);
    }
    this._syncRows();
  }

  /**
   * "Manage relationships to <types>" (plan 24): the relations mode of the record manager;
   * then the field shows the relationships again.
   */
  _manageButton() {
    const field = this.field;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'h-btn h-btn-small h-edit-field-manage';
    const types = ((field.reverse ? field.sourceTypes : field.targetTypes) || []).map(Number).filter((id) => id > 0);
    const names = types.map((id) => this.options.dbdefs?.rectypeName?.(id) || `#${id}`).join(', ');
    const caption = document.createElement('span');
    caption.textContent = names
      ? `${$HR(field.reverse ? 'Manage relationships from' : 'Manage relationships to')} ${names}`
      : $HR('Manage relationships');
    button.append(iconElement('fa-circle-plus'), caption);
    button.title = caption.textContent;
    this.listen(button, 'click', async () => {
      if (button.disabled) return;
      button.disabled = true;
      try {
        const relations = await this.options.relationships.manage(field);
        if (!Array.isArray(relations)) return;
        await this.setState({ values: relations.map((relation) => ({ value: relation.relId, hidden: false, relation })), translations: [] });
        this.options.relationships.changed?.();
      } catch (error) {
        HMsg.showMsgErr(error?.message || String(error));
      } finally {
        button.disabled = false;
      }
    });
    return button;
  }

  /**
   * Remove icon: removes a value when there are several, clears the last one; Add and
   * Translate in front of the input of the first value only, the other values keep
   * their place (inputs aligned); no Add at the max values.
   */
  _syncRows() {
    const many = this._valueCount() > 1;
    this.container?.classList.toggle('has-actions', (this.actionButtons || []).length > 0);
    for (const [index, row] of this._rows.entries()) {
      row.input.setRemovable?.(many);
      row.input.setActions?.(index === 0 ? this.actionButtons : null);
      // the drag icon: several values, all with inputs (after "Show all values")
      if (row.moveHandle) row.moveHandle.hidden = this._rows.length < 2 || this._pending.length > 0;
    }
    if (this.addButton) this.addButton.hidden = this.field.max > 0 && this._valueCount() >= this.field.max;
  }

  /** Show the state of the "hidden from the public" switch. */
  _syncHidden(row) {
    const hidden = Boolean(row.entry.hidden);
    if (row.input.isValueHidden?.() !== hidden) row.input.setValueHidden?.(hidden);
    row.element.classList.toggle('is-hidden', hidden);
    // the eye of a special field (not a value tool of its input)
    if (row.summary && row.hiddenButton) {
      row.hiddenButton.replaceChildren(iconElement(hidden ? 'fa-eye-slash' : 'fa-eye'));
      row.hiddenButton.classList.toggle('is-hidden', hidden);
      row.hiddenButton.title = hidden ? $HR('Hidden from the public - click to show') : $HR('Visible to the public - click to hide');
      row.hiddenButton.setAttribute('aria-label', row.hiddenButton.title);
      row.hiddenButton.setAttribute('aria-pressed', String(hidden));
      this._syncSpecial(row);
    }
  }

  /** The translations as value rows, each with its language code (plan 25). */
  _renderTranslations() {
    if (!this.translationsHost) return;
    this.translationsHost.replaceChildren();
    this._translationRows = [];
    for (const translation of this._translations) this._addTranslationRow(translation);
  }

  /** @returns {Array<{lang: string, value: string, hidden: boolean}>} The translations (empty ones left out). */
  _translationState() {
    if (!this.translationsHost) return this._translations.map((entry) => ({ ...entry }));
    return this._translationRows
      .map((row) => ({ lang: row.entry.lang, value: row.input.getValue(), hidden: row.entry.hidden === true }))
      .filter((entry) => !isEmpty(entry.value));
  }

  /**
   * One translation: the text input of the field type with the language code before it,
   * the remove action and the "hidden from the public" eye.
   */
  _addTranslationRow(translation) {
    const row = { entry: { lang: String(translation.lang ?? '').toUpperCase(), hidden: translation.hidden === true } };
    row.element = document.createElement('div');
    row.element.className = 'h-edit-field-value h-edit-field-translation';
    const host = document.createElement('div');
    host.className = 'h-edit-field-input';
    row.element.append(host);
    this.translationsHost.append(row.element);
    row.input = createHInput(inputType(this.field, this.options.special), host, {
      ...this._inputOptions({ value: translation.value ?? '', hidden: row.entry.hidden }),
      langCode: row.entry.lang,
      removable: true,
      // the badge opens the popup at this language (rich text: side by side with the value)
      ...(this.isReadOnly ? {} : { openTranslation: (lang) => void this._openTranslation(lang) })
    });
    if (this.field.maxLength > 0 && row.input.control && 'maxLength' in row.input.control) {
      row.input.control.maxLength = this.field.maxLength;
    }
    const width = this._displayWidth();
    if (width) {
      host.classList.add('has-display-width');
      host.style.setProperty('--h-field-width', width);
    }
    this.listen(host, 'h-input-remove', (event) => {
      event.stopPropagation();
      this._removeTranslationRow(row);
      this._changed();
    });
    this.listen(host, 'h-input-visibility-change', (event) => {
      event.stopPropagation();
      row.entry.hidden = event.detail?.hidden === true;
      row.element.classList.toggle('is-hidden', row.entry.hidden);
      this._changed();
    });
    row.element.classList.toggle('is-hidden', row.entry.hidden);
    if (this.isReadOnly) row.input.setReadOnly(true);
    this._translationRows.push(row);
    return row;
  }

  _removeTranslationRow(row) {
    void row.input.destroy();
    row.element.remove();
    this._translationRows = this._translationRows.filter((item) => item !== row);
  }

  /** @returns {string[]} The configured languages of translations (upper case). */
  _languages() {
    return [...new Set([...(this.options.languages?.length ? this.options.languages : DEFAULT_LANGUAGES)]
      .map((code) => String(code).toUpperCase()))];
  }

  /**
   * Language of the value itself (stored without a language code): the first language of the database setting
   * "Languages" (2026-11-02); '' when the host gives no languages.
   *
   * @returns {string}
   */
  _defaultLanguage() {
    return this.options.languages?.length ? String(this.options.languages[0]).toUpperCase() : '';
  }

  /** Languages offered for a new translation: the configured ones without the default and the used ones. */
  _freeLanguages() {
    const used = new Set((this._translationRows || []).map((row) => row.entry.lang));
    const defaultLanguage = this._defaultLanguage();
    return this._languages().filter((code) => code !== defaultLanguage && !used.has(code));
  }

  /**
   * A multilingual text in the popup with all its languages (HTextTranslationDialog, plan 25 / 27c §26): the
   * value of the field is the default language (the first of the database setting, else "Default"), the
   * translations the others (configured and used ones; a row in the default language is still shown). After OK
   * the value is set, translation rows are changed, added or removed (an empty text).
   *
   * @param {string} [lang] Language shown first ('' = the value).
   * @param {{sideBySide?: boolean}} [options] `sideBySide`: side by side for this opening (not remembered).
   * @returns {Promise<void>}
   */
  async _openTextDialog(lang = '', { sideBySide } = {}) {
    const main = this._rows[0];
    if (this.isReadOnly || !main) return;
    const rich = this._richTextOptions();
    const used = this._translationRows.map((row) => row.entry.lang);
    const defaultLanguage = this._defaultLanguage();
    const codes = [...new Set([...this._languages().filter((code) => code !== defaultLanguage), ...used])];
    const texts = { '': String(main.input.getValue() ?? '') };
    for (const row of this._translationRows) texts[row.entry.lang] = String(row.input.getValue() ?? '');
    const result = await openTextTranslationDialog({
      title: this.field.label || 'Edit text',
      texts,
      languages: [{ code: '', label: defaultLanguage || $HR('Default') }, ...codes.map((code) => ({ code, label: code }))],
      language: String(lang ?? '').toUpperCase(),
      translator: this.options.translator || null,
      baseUrl: rich.baseUrl || '',
      insertMedia: rich.insertMedia || null,
      insertRecordLink: rich.insertRecordLink || null,
      codeOnly: rich.codeOnly,
      codeLanguage: rich.codeLanguage,
      originalCode: defaultLanguage,
      remember: textDialogState,
      ...(sideBySide !== undefined ? { sideBySide } : {})
    });
    if (result && this.container) this._applyTexts(result.texts);
  }

  /**
   * Changed languages of the text popup: '' is the value of the field, others are translations (an empty text
   * removes one).
   *
   * @param {Object<string, string>} texts
   */
  _applyTexts(texts = {}) {
    const changed = Object.entries(texts);
    if (!changed.length) return;
    const main = this._rows[0];
    for (const [code, value] of changed) {
      if (!code) {
        main?.input.setValue(value);
        continue;
      }
      const row = this._translationRows.find((item) => item.entry.lang === code);
      if (row && isEmpty(value)) this._removeTranslationRow(row);
      else if (row) row.input.setValue(value);
      else if (!isEmpty(value)) this._addTranslationRow({ lang: code, value, hidden: false });
    }
    this._changed();
  }

  /**
   * Translations of a single-line value in a popup (HTranslationDialog, plan 25): the value is the original (the
   * default language), the configured languages can be added; after OK the value is set and translation rows
   * are changed, added or removed (left out = removed).
   *
   * @param {string} [lang] Language whose input gets the cursor.
   * @returns {Promise<void>}
   */
  async _openTranslationDialog(lang = '') {
    const main = this._rows[0];
    if (this.isReadOnly || !main) return;
    const translations = {};
    for (const row of this._translationRows) translations[row.entry.lang] = String(row.input.getValue() ?? '');
    const result = await openTranslationDialog({
      title: this.field.label || 'Translations',
      value: String(main.input.getValue() ?? ''),
      translations,
      languages: this._languages(),
      original: this._defaultLanguage(),
      translator: this.options.translator || null,
      maxLength: this.field.maxLength > 0 ? this.field.maxLength : 0,
      language: lang
    });
    if (!result || !this.container) return;
    const texts = { '': result.value };
    for (const lang of Object.keys(translations)) texts[lang] = '';
    this._applyTexts(Object.assign(texts, result.translations));
  }

  /** The badge of a translation row: the popup at that language (rich text: side by side with the value). */
  _openTranslation(lang) {
    return this.field.type === 'blocktext' ? this._openTextDialog(lang, { sideBySide: true }) : this._openTranslationDialog(lang);
  }

  /**
   * Show or hide the translation rows (the switch "Show translations"; HEditForm sets it on every field).
   *
   * @param {boolean} show
   */
  setShowTranslations(show) {
    this.showTranslations = Boolean(show);
    if (this.translationsHost) this.translationsHost.hidden = !this.showTranslations;
    this._syncTranslationsToggle();
  }

  _syncTranslationsToggle() {
    const toggle = this.translationsToggle;
    if (!toggle) return;
    toggle.replaceChildren(iconElement(this.showTranslations ? 'fa-caret-down' : 'fa-caret-right'));
    toggle.title = $HR(this.showTranslations ? 'Hide translations' : 'Show translations');
    toggle.setAttribute('aria-label', toggle.title);
    toggle.setAttribute('aria-pressed', String(this.showTranslations));
  }

  /** Tell the form that a value changed (inputs send h-input-change themselves). */
  _changed() {
    this.container?.dispatchEvent(new CustomEvent('h-input-change', { bubbles: true, detail: { field: this.field } }));
  }

  /**
   * Record manager of a pointer value (plan 21 §5, §9.5): a repeatable field with room
   * for more values selects several records; the first is this value, the others become
   * new values; records the field already has are skipped.
   *
   * @param {object} entry Entry of the value that asks.
   * @param {object} request Manager options of HInputResource.
   * @returns {Promise<number[]|null>} The record for this value, or null.
   */
  async _browsePointer(entry, request = {}) {
    const others = new Set([
      ...this._rows.filter((row) => row.entry !== entry).map((row) => Number(row.input.getValue())),
      // values not shown yet (valueLimit) are values of the field too
      ...this._pending.map((item) => Number(item.value))
    ].filter((id) => id > 0));
    const room = this.field.max > 0 ? this.field.max - this._valueCount() : Infinity;
    const multiple = this.isRepeatable && room > 0 && !this.isReadOnly;
    const ids = await this._browse({ ...request, selectMode: multiple ? 'select_multi' : 'select' });
    const fresh = [...new Set((ids || []).map(Number))].filter((id) => id > 0 && !others.has(id));
    if (!fresh.length) return null;
    const [first, ...rest] = fresh;
    const added = multiple ? rest.slice(0, room) : [];
    this._addValues(added);
    if (added.length) this._changed();
    return [first];
  }

  /**
   * New values from the record manager: inputs up to `valueLimit`, the others wait for "Show all values".
   *
   * @param {number[]} ids Values.
   * @returns {void}
   */
  _addValues(ids) {
    const limit = this._valueLimit();
    for (const id of ids) {
      if (limit && (this._pending.length || this._rows.length >= limit)) this._pending.push({ value: id, hidden: false });
      else this._addRow({ value: id, hidden: false }).added = true;
    }
    // the values without inputs are the newest now: the rows keep their place before them
    if (this._pending.length) for (const row of this._rows) row.added = false;
    this._moreLine?.remove();
    this._moreLine = null;
    this._renderMore();
  }
}

/**
 * createHInput type of a field type. A date field has the temporal editor (Show raw,
 * Edit; plan 19) unless the field sets `temporal: false` or the host gives a special editor.
 *
 * @returns {string} Input type.
 */
export function inputType(field, special = null) {
  if (field.type === 'date' && field.temporal !== false && !special) return 'temporal';
  switch (field.type) {
    case 'freetext':
    case 'blocktext':
    case 'url':
    case 'integer':
    case 'float':
    case 'year':
    case 'date':
    case 'enum':
    case 'relationtype':
    case 'resource':
    case 'file':
    case 'geo':
    case 'boolean':
    case 'color':
    case 'relmarker':
      return field.type;
    default:
      return 'freetext';
  }
}

/** @returns {{min?: number, max?: number, step?: number}} Number input limits of a field (minValue / maxValue). */
function numberRange(field) {
  const range = {};
  if (field.minValue !== null && field.minValue !== undefined) range.min = field.minValue;
  if (field.maxValue !== null && field.maxValue !== undefined) range.max = field.maxValue;
  if (field.step) range.step = field.step;
  return range;
}

/** @returns {RegExp|null} Whole-value expression of a field pattern (null when invalid). */
function patternOf(pattern) {
  if (!pattern) return null;
  try {
    return new RegExp(`^(?:${pattern})$`, 'u');
  } catch {
    return null;
  }
}

/** @returns {string[]} The non-empty lines of a list field's text. */
function listLines(value) {
  return String(value ?? '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

/** @returns {boolean} Whether a text is JSON. */
function isJson(text) {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/** @returns {boolean} Whether a value is empty. */
function isEmpty(value) {
  return value === null || value === undefined || (typeof value === 'string' && value.trim() === '')
    || (Array.isArray(value) && value.length === 0);
}

/** @returns {string} Text cut for a chip. */
function shorten(value) {
  const text = String(value ?? '').replace(/<[^>]*>/g, '').trim();
  return text.length > 40 ? `${text.slice(0, 39)}…` : text;
}

/** Whether a vocabulary is a few terms without hierarchy (shown as radios): at most 5, one level. */
export function isSmallFlatVocabulary(items) {
  const list = Array.isArray(items) ? items : [];
  return list.length > 0 && list.length <= 5 && list.every((item) => !(item.depth > 0));
}

/** A value tool button (clear, visibility) of a special field, styled as HInput's (HInput.css). */
function toolButton(icon, className) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `heurist-icon-button h-form-input-tool ${className}`;
  button.append(iconElement(icon));
  return button;
}

/** @returns {boolean} Whether a drop on a value row goes after it (the pointer in its lower half). */
function dropAfter(element, event) {
  const box = element.getBoundingClientRect?.();
  if (!box || !box.height || !Number.isFinite(event.clientY)) return false;
  return event.clientY > box.top + box.height / 2;
}

/** A Font Awesome icon element. */
function iconElement(icon) {
  const element = document.createElement('span');
  element.className = `fa-solid ${icon}`;
  element.setAttribute('aria-hidden', 'true');
  return element;
}
