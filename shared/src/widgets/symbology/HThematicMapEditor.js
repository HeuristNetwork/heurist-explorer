/**
 * @file HThematicMapEditor.js
 * @brief Thematic map editor of a map layer (plan 17 §5). Port of
 *        hclient/widgets/editing/mapThemesEditor.js, in its layout: the renderers
 *        and the settings of the selected one at the top; its fields on the left
 *        (with the field tree to add one); the ranges/categories of the selected
 *        field on the right.
 *
 * A renderer: `{title, active, showInLegend, symbol, fields: [{code, title, ranges: [{value, symbol}]}]}`.
 * Only one renderer is active by default. Symbols inherit: built-in → layer parent →
 * layer symbol → renderer base symbol → range symbol; each is stored sparse. The
 * result is the whole DT_SYMBOLOGY value: the layer symbol unchanged, plus the
 * renderers (`{symbol, thematic}`).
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
import { HFieldTree } from '../field-tree/HFieldTree.js';
import { HValueCombo } from '../picker/HValueCombo.js';
import { RectypeSource } from '../../data/valueSources/localSources.js';
import { HMsg } from '../../ui/HMsg.js';
import { $HR } from '../../ui/i18n/HResource.js';
import { fieldPathCode, fieldCodeLabel, fieldPathTitle } from '../../data/fieldPathCodes.js';
import { formatRange, isIntervalType, isTextType, parseRange } from '../../data/ranges/rangeDefinitions.js';
import { DEFAULT_MAP_SYMBOL } from '../../symbology/normalizeMapSymbol.js';
import {
  buildSymbology, colourGradient, effectiveSymbol, individualColours, numberGradient, splitSymbology
} from '../../symbology/symbology.js';
import { renderSymbolPreview } from '../../symbology/symbolPreview.js';
import {
  MAX_CATEGORY_VALUES, THEMATIC_FIELD_TYPES, fieldCodeDty, fieldCodeType, fieldValues, isRecordType, layerRecordTypes
} from '../../symbology/thematicFields.js';
import { singleRecordType } from '../../data/defaultSourceFields.js';
import { HSymbolEditor } from './HSymbolEditor.js';
import { openRangeGenerator } from './HRangeGenerator.js';
import { HRangeList } from './HRangeList.js';
import { createRecordRangeField } from './recordRangeField.js';
import './HThematicMapEditor.css';

/** Storage key of the copied field (Copy / Paste of a field section, 2026-12-24); shared by all frames of one origin. */
const CLIPBOARD_KEY = 'heurist.thematicFieldClipboard';

/** The copied field when the browser storage is not available. */
let clipboardFallback = null;

/** Editor of the thematic renderers of one map layer. */
export class HThematicMapEditor extends HBaseWidget {
  /**
   * Edit the thematic maps of a layer in a dialog.
   *
   * @param {*} value Stored DT_SYMBOLOGY (symbol, `{symbol, thematic}`, legacy array or JSON text).
   * @param {object} options
   * @param {object} options.api HeuristApiClient (record types and values of the layer).
   * @param {object} options.dbdefs HDbDefs (fields, terms).
   * @param {Array|object|string} options.query Query of the layer.
   * @param {object} [options.parentSymbol] Effective parent of the layer symbol.
   * @param {Function} [options.iconUrl] `(rectypeId) → url` for record type icon previews.
   * @param {object} [options.files] Registered image files of the symbol editor (HSymbolEditor option `files`).
   * @param {Function} [options.browseRecords] Record manager of the host (ranges by record): `(options) → Promise<number[]|null>`.
   * @returns {Promise<object|null>} The value to store, or null on Cancel.
   */
  static open(value, options = {}) {
    const host = document.createElement('div');
    const editor = new HThematicMapEditor().attach(host, { ...options, value });
    editor.render();
    return new Promise((resolve) => {
      const id = `h-thematic-editor-${Date.now()}`;
      let finished = false;
      const finish = async (save) => {
        if (finished) return;
        if (save) {
          const problem = editor.validate();
          if (problem) {
            HMsg.showMsgErr?.(problem);
            return;
          }
        }
        finished = true;
        const result = save ? editor.getValue() : null;
        HMsg.closeMsgDlg(id);
        await editor.destroy();
        resolve(result);
      };
      const dialog = HMsg.showMsgDlg(host, {
        dialogId: id,
        title: $HR('Define thematic mapping'),
        preventClose: true,
        buttons: [
          { label: $HR('Save'), class: 'h-btn h-btn-primary', onClick: () => void finish(true) },
          { label: $HR('Cancel'), class: 'h-btn', onClick: () => void finish(false) }
        ]
      });
      dialog?.classList.add('h-thematic-editor-dialog');
      dialog?.addEventListener('close', () => { if (!finished) { finished = true; void editor.destroy(); resolve(null); } }, { once: true });
    });
  }

  /**
   * @param {HTMLElement} container Host.
   * @param {object} options See `open`, plus `value`.
   * @returns {HThematicMapEditor} This editor.
   */
  attach(container, options = {}) {
    super.attach(container, options);
    const parts = splitSymbology(options.value);
    this.layerSymbol = parts.symbol || {};
    this.renderers = parts.thematic.map(normalizeRenderer);
    this.current = this.renderers.length ? 0 : -1;
    this.currentField = this.renderers[0]?.fields?.length ? 0 : -1;
    this.layerEffective = effectiveSymbol(this.layerSymbol, effectiveSymbol({}, options.parentSymbol || DEFAULT_MAP_SYMBOL));
    this.recordTypes = null;
    this.fieldTree = null;
    this.rangeRows = null;
    return this;
  }

  /** @returns {HThematicMapEditor} This editor. */
  render() {
    if (!this.container) throw new Error('HThematicMapEditor must be attached before render');
    this.container.className = 'h-widget h-thematic-editor';
    this.container.replaceChildren();
    this.top = element('div', 'h-thematic-top');
    this.fieldsPane = element('div', 'h-thematic-fields');
    this.rangesPane = element('div', 'h-thematic-ranges');
    this.container.append(this.top, this.fieldsPane, this.rangesPane);
    this._renderTop();
    this._renderFields();
    this._renderRanges();
    this.state = 'rendered';
    return this;
  }

  /**
   * The value to store: the layer symbol and the renderers (ranges without a value
   * dropped, fields without ranges dropped, enum ranges with a legend caption).
   *
   * @returns {object} DT_SYMBOLOGY value.
   */
  getValue() {
    const renderers = this.renderers.map(({ hideInLegend: _older, showInLegend, ...renderer }, index) => ({
      ...renderer,
      title: String(renderer.title || '').trim() || `${$HR('Renderer')} ${index + 1}`,
      active: renderer.active === true,
      ...(showInLegend === true ? { showInLegend: true } : {}),
      symbol: isFilled(renderer.symbol) ? renderer.symbol : '',
      fields: renderer.fields
        .map((field) => ({ ...field, ranges: this._finalRanges(field) }))
        .filter((field) => field.ranges.length)
    }));
    return buildSymbology(this.layerSymbol, renderers);
  }

  /**
   * Check before Save (legacy doAction): every renderer has a field with ranges, titles differ.
   *
   * @returns {string|null} The problem, or null.
   */
  validate() {
    const titles = new Set();
    for (let index = 0; index < this.renderers.length; index++) {
      const renderer = this.renderers[index];
      const title = String(renderer.title || '').trim().toLowerCase();
      if (title && titles.has(title)) {
        this._selectRenderer(index);
        return $HR('Thematic renderer titles must differ');
      }
      titles.add(title);
      if (!renderer.fields.some((field) => this._finalRanges(field).length)) {
        this._selectRenderer(index);
        return `${$HR('Thematic renderer')} "${renderer.title || index + 1}": ${$HR('needs at least one field with ranges/categories')}`;
      }
    }
    return null;
  }

  /** Remove the inputs and the field tree. */
  async destroy() {
    await this._destroyRangeInputs();
    await this.scopeCombo?.destroy();
    this.scopeCombo = null;
    this.fieldTree?.destroy?.();
    this.fieldTree = null;
    await super.destroy();
  }

  // ---------------------------------------------------------------- renderers ---

  /** Renderers list (left) and the settings of the selected renderer (right). */
  _renderTop() {
    const list = element('div', 'h-thematic-list-pane');
    const heading = sectionHeading('Thematic renderers', 'Add renderer', () => this._addRenderer());
    this.rendererList = element('div', 'h-thematic-list');
    this.rendererList.setAttribute('role', 'listbox');
    list.append(heading, this.rendererList);
    this.settings = element('div', 'h-thematic-settings');
    this.top.replaceChildren(list, this.settings);
    this._renderRendererList();
    this._renderSettings();
  }

  /** The renderers, the selected one marked. */
  _renderRendererList() {
    this.rendererList.replaceChildren(...this.renderers.map((renderer, index) => {
      const item = listItem(renderer.title || `${$HR('Renderer')} ${index + 1}`, index === this.current,
        () => this._selectRenderer(index), () => this._deleteRenderer(index));
      if (renderer.active) item.classList.add('is-active');
      return item;
    }));
    if (!this.renderers.length) this.rendererList.append(emptyNote('No thematic renderers'));
  }

  /** Title, Active by default, base symbol of the selected renderer; or the explanation. */
  _renderSettings() {
    const renderer = this.renderers[this.current];
    if (!renderer) {
      this.settings.replaceChildren(helpBox('Add a thematic renderer', [
        'A thematic renderer styles layer features according to their attribute values.',
        'A layer can have several renderers, for example one showing population, another a category or status, another chronology. One renderer is displayed at a time; users switch between the default symbology of the layer and its renderers.'
      ]));
      return;
    }
    const title = document.createElement('input');
    title.type = 'text';
    title.className = 'h-input h-thematic-title';
    title.value = renderer.title || '';
    title.setAttribute('aria-label', $HR('Title'));
    this.listen(title, 'input', () => {
      renderer.title = title.value;
      this._renderRendererList();
    });
    const active = document.createElement('input');
    active.type = 'checkbox';
    active.className = 'h-checkbox';
    active.checked = renderer.active === true;
    this.listen(active, 'change', () => {
      for (const other of this.renderers) other.active = false;
      renderer.active = active.checked;
      this._renderRendererList();
    });
    // off: only the radio button is in the legend, not the symbols of the ranges (2027-01-02, was Hide in legend)
    const shown = document.createElement('input');
    shown.type = 'checkbox';
    shown.className = 'h-checkbox h-thematic-show-in-legend';
    shown.checked = renderer.showInLegend === true;
    this.listen(shown, 'change', () => { renderer.showInLegend = shown.checked; });
    const shownHelp = element('span', 'h-thematic-help-inline h-muted');
    shownHelp.textContent = $HR('The ranges of this thematic map are listed in the legend. Users can select the map in any case.');
    const activeHelp = element('span', 'h-thematic-help-inline h-muted');
    activeHelp.textContent = $HR('Only one renderer can be active by default. If none is active, the layer opens with its default symbology.');

    const preview = symbolButton($HR('Click to edit symbol'), () => void this._editBaseSymbol());
    renderSymbolPreview(preview, this._rendererBase(renderer), this._previewOptions());
    const reset = linkButton('×', $HR('Reset to inherited symbology'), () => {
      renderer.symbol = '';
      this._refreshPreviews();
    });

    this.settings.replaceChildren(
      settingRow('Title', title),
      settingRow('Active by default', active, activeHelp),
      settingRow('Show in legend', shown, shownHelp),
      settingRow('Base symbol', preview, reset)
    );
    this.basePreview = preview;
  }

  /** Add a renderer with a new title and select it. */
  _addRenderer() {
    let number = this.renderers.length + 1;
    const taken = new Set(this.renderers.map((renderer) => String(renderer.title || '').toLowerCase()));
    while (taken.has(`${$HR('Renderer')} ${number}`.toLowerCase())) number++;
    this.renderers.push({ title: `${$HR('Renderer')} ${number}`, active: false, symbol: '', fields: [] });
    this._selectRenderer(this.renderers.length - 1);
    this.settings.querySelector('.h-thematic-title')?.select?.();
  }

  /** Delete a renderer after confirmation. */
  _deleteRenderer(index) {
    const renderer = this.renderers[index];
    if (!renderer) return;
    HMsg.showMsgDlg(`${$HR('Delete thematic renderer')} "${renderer.title || index + 1}"?`, {
      dialogId: 'h-thematic-confirm',
      title: $HR('Delete'),
      buttons: () => {
        this.renderers.splice(index, 1);
        this._selectRenderer(Math.min(index, this.renderers.length - 1));
      }
    });
  }

  /** Select a renderer: its settings, fields and first field. */
  _selectRenderer(index) {
    this.current = index >= 0 && index < this.renderers.length ? index : -1;
    const renderer = this.renderers[this.current];
    this.currentField = renderer?.fields?.length ? 0 : -1;
    this._renderRendererList();
    this._renderSettings();
    this._renderFields();
    this._renderRanges();
  }

  /** Edit the base symbol of the selected renderer (inherits the layer symbol). */
  async _editBaseSymbol() {
    const renderer = this.renderers[this.current];
    if (!renderer) return;
    const result = await HSymbolEditor.open(isFilled(renderer.symbol) ? renderer.symbol : {}, {
      mode: 'symbol',
      parentSymbol: this.layerEffective,
      iconUrl: this.options.iconUrl,
      rectypeId: this._previewRectype(),
      files: this.options.files || null
    });
    if (result == null) return;
    renderer.symbol = isFilled(result) ? result : '';
    this._refreshPreviews();
  }

  // ------------------------------------------------------------------- fields ---

  /** Fields of the selected renderer, and the field tree to add one. */
  _renderFields() {
    const renderer = this.renderers[this.current];
    this.fieldsPane.hidden = !renderer;
    if (!renderer) return;
    // copy / paste of the ranges of a field: Begin, Transition, End and Line maps often share them (2026-12-24)
    const copy = linkButton('', $HR('Copy field ranges'), () => this._copyField(), 'fa-copy');
    copy.disabled = !this._field();
    const paste = linkButton('', $HR('Paste field ranges'), () => this._pasteField(), 'fa-paste');
    paste.disabled = !readClipboard();
    this.pasteButton = paste;
    const heading = sectionHeading('Fields', 'Add field', () => this._showFieldSelection(true), [copy, paste]);
    this.fieldList = element('div', 'h-thematic-list');
    this.fieldList.replaceChildren(...renderer.fields.map((field, index) => listItem(
      field.title || fieldCodeLabel(field.code, this.options.dbdefs), index === this.currentField,
      () => this._selectField(index), () => this._removeField(index))));
    if (!renderer.fields.length) this.fieldList.append(emptyNote('No fields'));
    this.selectionPanel = element('div', 'h-thematic-field-selection');
    this.fieldsPane.replaceChildren(heading, this.fieldList, this.selectionPanel);
    this._showFieldSelection(!renderer.fields.length);
  }

  /** Show or hide the record type selector and the field tree. */
  _showFieldSelection(show) {
    if (!this.selectionPanel) return;
    this.selectionPanel.hidden = !show;
    if (!show) return;
    this.selectionPanel.replaceChildren(emptyNote('Loading'));
    void this._loadRecordTypes().then((types) => this._renderFieldSelection(types));
  }

  /** Record types of the layer (once). */
  async _loadRecordTypes() {
    if (this.recordTypes) return this.recordTypes;
    const dbdefs = this.options.dbdefs;
    // the query names its record type: no request (2027-01-02)
    const single = singleRecordType(this.options.query, dbdefs);
    let types = single ? [{ id: single, label: dbdefs?.rectypeName?.(single) || String(single), count: 0 }] : [];
    if (!types.length && this.options.api && this.options.query) {
      try {
        types = await layerRecordTypes(this.options.api, this.options.query);
      } catch {
        types = [];
      }
    }
    if (!types.length) {
      // no layer query (or it failed): every record type
      types = (dbdefs?.rectypes?.() || []).map((type) => ({ id: Number(type.id), label: type.name || String(type.id), count: 0 }));
    }
    this.recordTypes = types;
    this.scopeRectype ??= types[0]?.id || null;
    return types;
  }

  /** Record type choice (several types) and the field tree of the chosen type. */
  _renderFieldSelection(types) {
    const panel = this.selectionPanel;
    if (!panel) return;
    const scope = element('div', 'h-thematic-scope');
    void this.scopeCombo?.destroy();
    this.scopeCombo = null;
    if (types.length > 1) {
      const label = element('div', 'h-thematic-scope-label');
      label.textContent = $HR('Record types in layer');
      // the shared record type picker (27q3 §17.4): the types of the layer with their counts
      const host = element('div', 'h-thematic-scope-picker');
      this.scopeCombo = new HValueCombo().attach(host, {
        source: new RectypeSource(this.options.dbdefs, {
          ids: types.map((type) => Number(type.id)),
          counts: Object.fromEntries(types.filter((type) => type.count).map((type) => [String(type.id), type.count]))
        }),
        multiple: false,
        value: Number(this.scopeRectype || types[0].id),
        onChange: (value) => {
          if (!(Number(value) > 0)) return;
          this.scopeRectype = Number(value);
          this.fieldTree?.setRecordType(this.scopeRectype);
          this._refreshPreviews();
        }
      }).render();
      label.append(host);
      scope.append(label);
    } else if (types.length === 1) {
      scope.textContent = `${$HR('Layer record type')}: ${types[0].label}`;
    }
    const treeHost = element('div', 'h-thematic-tree');
    panel.replaceChildren(scope, treeHost);
    if (!this.options.dbdefs || !this.scopeRectype) {
      treeHost.append(emptyNote('No record types'));
      return;
    }
    this.fieldTree?.destroy?.();
    this.fieldTree = new HFieldTree({ dbdefs: this.options.dbdefs });
    this.fieldTree.mount(treeHost, {
      rtyId: this.scopeRectype,
      selectableTypes: THEMATIC_FIELD_TYPES,
      hideUnselectable: true,
      // fields with values only: no "Any field" (a freetext leaf of queries, 2026-12-08)
      valuesOnly: true,
      // the records themselves as categories: Record ID, and the pointer fields (2026-12-17)
      recordLeaves: true,
      includeHeaders: false,
      showSort: false,
      maxDepth: 2
    }, (path) => this._addField(path));
  }

  /** Add a field from the tree to the selected renderer (once). */
  _addField(path) {
    const renderer = this.renderers[this.current];
    const code = fieldPathCode(path, this.scopeRectype);
    if (!renderer || !code) return;
    const existing = renderer.fields.findIndex((field) => field.code === code);
    if (existing >= 0) {
      this._selectField(existing);
      return;
    }
    const dty = fieldCodeDty(code);
    const name = path.at(-1)?.label || (dty ? this.options.dbdefs?.fieldGlobal?.(dty)?.name || String(dty) : $HR(fieldCodeLabel(code, this.options.dbdefs)));
    renderer.fields.push({ code, title: name, ranges: [] });
    this.currentField = renderer.fields.length - 1;
    this._renderFields();
    this._showFieldSelection(false);
    this._renderRanges();
  }

  /** Remove a field from the selected renderer. */
  _removeField(index) {
    const renderer = this.renderers[this.current];
    if (!renderer) return;
    renderer.fields.splice(index, 1);
    this.currentField = Math.min(this.currentField, renderer.fields.length - 1);
    this._renderFields();
    this._renderRanges();
  }

  /** Select a field: its ranges on the right. */
  _selectField(index) {
    this.currentField = index;
    this._renderFields();
    this._showFieldSelection(false);
    this._renderRanges();
  }

  /** Copy the selected field (code, label, ranges as stored) for Paste in this or another thematic map. */
  _copyField() {
    const field = this._field();
    if (!field) return;
    writeClipboard({ code: field.code, title: field.title || '', ranges: this._finalRanges(field) });
    if (this.pasteButton) this.pasteButton.disabled = false;
  }

  /**
   * Paste the copied field into the selected renderer: a new field, or the ranges of a field with the same code
   * (Replace) or with a code that ends with the other one (Replace or Add new).
   */
  _pasteField() {
    const renderer = this.renderers[this.current];
    const copied = readClipboard();
    if (!renderer || !copied) return;
    const match = matchClipboardField(renderer.fields, copied);
    if (!match) {
      this._putPastedField(-1, copied);
      return;
    }
    const target = renderer.fields[match.index];
    const name = target.title || fieldCodeLabel(target.code, this.options.dbdefs);
    const close = () => HMsg.closeMsgDlg('h-thematic-confirm');
    const buttons = [
      { label: 'Replace', class: 'h-btn h-btn-primary', onClick: () => { close(); this._putPastedField(match.index, copied); } },
      ...(match.exact ? [] : [{ label: 'Add new', class: 'h-btn', onClick: () => { close(); this._putPastedField(-1, copied); } }]),
      { label: 'Cancel', class: 'h-btn', onClick: close }
    ];
    const text = match.exact
      ? `${$HR('Replace ranges of')} "${name}"?`
      : `${$HR('Replace')} "${name}" ${$HR('or add new?')}`;
    HMsg.showMsgDlg(text, { dialogId: 'h-thematic-confirm', title: $HR('Paste field ranges'), buttons });
  }

  /**
   * Put the copied ranges into a field (index ≥ 0: it keeps its code and label) or into a new field, and select it.
   *
   * @param {number} index Field of the selected renderer, or -1 for a new one.
   * @param {object} copied The copied field.
   */
  _putPastedField(index, copied) {
    const renderer = this.renderers[this.current];
    if (!renderer) return;
    const ranges = normalizeRenderer({ fields: [structuredClone(copied)] }).fields[0].ranges;
    if (index >= 0 && renderer.fields[index]) {
      renderer.fields[index].ranges = ranges;
      this.currentField = index;
    } else {
      renderer.fields.push({ code: String(copied.code), title: String(copied.title || ''), ranges });
      this.currentField = renderer.fields.length - 1;
    }
    this._renderFields();
    this._showFieldSelection(false);
    this._renderRanges();
  }

  // ------------------------------------------------------------------- ranges ---

  /** The ranges/categories of the selected field, with the toolbar. */
  _renderRanges() {
    void this._destroyRangeInputs();
    const renderer = this.renderers[this.current];
    const field = renderer?.fields?.[this.currentField];
    if (!renderer) {
      this.rangesPane.replaceChildren();
      return;
    }
    if (!field) {
      this.rangesPane.replaceChildren(helpBox('Add fields to this renderer', [
        'Fields determine how attribute values change the appearance of map features. Define ranges or categories for a field, then the symbol to use for matching values.',
        'A renderer may use several fields: for example Country can control colour, Population symbol size and City type the marker icon; these changes are combined.'
      ]));
      return;
    }
    const title = element('h3', 'h-thematic-field-title');
    title.textContent = fieldHeading(field.code, this.options.dbdefs);
    title.title = field.code;
    const label = document.createElement('input');
    label.type = 'text';
    label.className = 'h-input';
    label.value = field.title || '';
    this.listen(label, 'input', () => {
      field.title = label.value;
      const item = this.fieldList?.children?.[this.currentField];
      const text = item?.querySelector('.h-thematic-item-title');
      if (text) text.textContent = label.value || fieldCodeLabel(field.code, this.options.dbdefs);
    });
    const toolbar = element('div', 'h-thematic-toolbar');
    const generate = button('Generate ranges...', () => void this._generateRanges());
    toolbar.append(
      button('Add range', () => this._addRange()),
      ...(this._recordField(field)?.browse ? [button('Add records...', () => void this._addRecords())] : []),
      generate,
      button('Remove all ranges', () => this._removeAllRanges()),
      button('Symbol gradient...', () => void this._applyGradient(), 'h-thematic-gradient'),
      button('Individual colours', () => this._applyIndividualColours())
    );
    void this._checkValueCount(field, generate);
    this.rangeList = element('div', 'h-thematic-range-list');
    const mode = element('div', 'h-thematic-mode h-muted');
    mode.textContent = `${$HR('Mode')}: ${$HR('Ranges / categories')}`;
    this.rangesPane.replaceChildren(title, settingRow('Label', label), mode, toolbar, this.rangeList);
    this._renderRangeRows();
  }

  /** One row per range (HRangeList): value (term or from/to), then symbol preview, edit, reset and legend caption. */
  _renderRangeRows() {
    const field = this._field();
    if (!field || !this.rangeList) return;
    const type = fieldCodeType(field.code, this.options.dbdefs);
    const textField = isTextType(type);
    const recordField = this._recordField(field);
    const enumField = !textField && !isRecordType(type) && !isIntervalType(type);
    const vocabulary = enumField ? this.options.dbdefs?.vocabRoot?.(fieldCodeDty(field.code)) : 0;
    const extras = (row, range) => {
      const preview = symbolButton($HR('Click to edit symbol'), () => void this._editRangeSymbol(range, preview));
      renderSymbolPreview(preview, this._rangeSymbol(range), this._previewOptions());
      const reset = linkButton('×', $HR('Reset to inherited symbology'), () => {
        range.symbol = '';
        renderSymbolPreview(preview, this._rangeSymbol(range), this._previewOptions());
      });
      const caption = element('span', 'h-thematic-range-caption h-muted');
      caption.textContent = isFilled(range.symbol) && range.symbol.legendLabel ? range.symbol.legendLabel : '';
      row._caption = caption;
      row._preview = preview;
      row._range = range;
      return [preview, reset, caption];
    };
    const onValues = (range, previous) => this._dropOldCaption(field, range, previous);
    const options = { ranges: field.ranges, sortable: true, enumField, textField, recordField, vocabulary, dbdefs: this.options.dbdefs, extras, onValues };
    if (this.rangeRows?.container === this.rangeList) this.rangeRows.setRanges(field.ranges, options);
    else this.rangeRows = new HRangeList().attach(this.rangeList, options).render();
  }

  /**
   * The records of a field whose categories are records (Record ID, pointer field; 2026-12-17), once per field code.
   *
   * @param {object} field Thematic field.
   * @returns {{source: object, browse: Function|null}|null} Null for other fields and without the API.
   */
  _recordField(field) {
    if (!field || !this.options.api || !isRecordType(fieldCodeType(field.code, this.options.dbdefs))) return null;
    this.recordFields ??= new Map();
    if (!this.recordFields.has(field.code)) {
      this.recordFields.set(field.code, createRecordRangeField({
        code: field.code, api: this.options.api, dbdefs: this.options.dbdefs, query: this.options.query,
        layerTypes: async () => (await this._loadRecordTypes()).map((type) => Number(type.id)),
        browseRecords: this.options.browseRecords || null
      }));
    }
    return this.recordFields.get(field.code);
  }

  /** One range per record selected in the record manager; a record that is in a range already is skipped. */
  async _addRecords() {
    const field = this._field();
    const records = this._recordField(field);
    if (!records?.browse) return;
    let ids;
    try {
      ids = await records.browse();
    } catch (error) {
      HMsg.showMsgErr?.(error?.message || String(error));
      return;
    }
    const used = new Set(field.ranges.flatMap((range) => rangeIds(range.value)));
    const added = ids.map(String).filter((id) => !used.has(id));
    if (!added.length) return;
    field.ranges.push(...added.map((value) => ({ value, symbol: '' })));
    if (this._field() === field) this._renderRangeRows();
  }

  /** The label of a term or record of a field. */
  _categoryLabel(field, id) {
    const records = this._recordField(field);
    if (records) return records.source.labelFor(id);
    return isRecordType(fieldCodeType(field.code, this.options.dbdefs)) ? '' : this.options.dbdefs?.termLabel?.(id) || '';
  }

  /** The legend caption made of the chosen terms / records. */
  _autoCaption(field, value) {
    return rangeIds(value).map((id) => this._categoryLabel(field, id)).filter(Boolean).join(', ');
  }

  /** Other terms / records in a range: the caption made of the old ones goes (a new one is made on Save). */
  _dropOldCaption(field, range, previous) {
    if (!isFilled(range.symbol) || !range.symbol.legendLabel || range.symbol.legendLabel !== this._autoCaption(field, previous)) return;
    const { legendLabel, ...symbol } = range.symbol;
    range.symbol = Object.keys(symbol).length ? symbol : '';
    const row = [...(this.rangeList?.children || [])].find((item) => item._range === range);
    if (row?._caption) row._caption.textContent = '';
  }

  /** Add an empty range. */
  _addRange() {
    const field = this._field();
    if (!field) return;
    field.ranges.push({ value: '', symbol: '' });
    this._renderRangeRows();
  }

  /** Replace the ranges with generated ones (keeping the symbols of equal values). */
  async _generateRanges() {
    const field = this._field();
    if (!field) return;
    if (!this.options.api) {
      HMsg.showMsgErr?.($HR('Values of the layer are not available'));
      return;
    }
    const ranges = await openRangeGenerator({
      code: field.code, api: this.options.api, dbdefs: this.options.dbdefs, query: this.options.query
    });
    if (!ranges) return;
    const symbols = new Map(field.ranges.map((range) => [String(range.value), range.symbol]));
    field.ranges = ranges.map((range) => ({
      value: range.value, ...(range.text ? { text: true } : {}), symbol: symbols.get(String(range.value)) || ''
    }));
    this._renderRangeRows();
  }

  /**
   * The number of values of a category field (enum, freetext; 2026-12-08): with more than MAX_CATEGORY_VALUES,
   * Generate ranges is disabled (one range per value). Read once per field code; intervals are not checked.
   *
   * @param {object} field The selected field.
   * @param {HTMLButtonElement} generate The Generate ranges button.
   * @returns {Promise<void>}
   */
  async _checkValueCount(field, generate) {
    if (!this.options.api || isIntervalType(fieldCodeType(field.code, this.options.dbdefs))) return;
    this.valueCounts ??= new Map();
    if (!this.valueCounts.has(field.code)) {
      this.valueCounts.set(field.code, fieldValues(this.options.api, field.code, this.options.query, { limit: MAX_CATEGORY_VALUES + 1 })
        .then((values) => values.length, () => 0));
    }
    generate.disabled = true;
    const count = await this.valueCounts.get(field.code);
    // another field was selected meanwhile: its own toolbar has its own check
    if (generate.isConnected === false) return;
    const tooMany = count > MAX_CATEGORY_VALUES;
    generate.disabled = tooMany;
    generate.title = tooMany ? $HR('Too many values (more than 100) to generate ranges') : '';
  }

  /** Remove every range of the field after confirmation. */
  _removeAllRanges() {
    const field = this._field();
    if (!field?.ranges.length) return;
    HMsg.showMsgDlg($HR('Are you sure?'), {
      dialogId: 'h-thematic-confirm',
      title: $HR('Remove all ranges'),
      buttons: () => {
        field.ranges = [];
        this._renderRangeRows();
      }
    });
  }

  /** Spread from/to symbol values over the ranges (legacy "Symbol gradient..."). */
  async _applyGradient() {
    const field = this._field();
    const count = field?.ranges?.length || 0;
    if (!count) return;
    const gradient = await HSymbolEditor.open({}, { mode: 'gradient' });
    if (!gradient) return;
    const positive = (value) => Number.isFinite(Number(value)) && Number(value) > 0;
    const series = {
      fillColor: gradient.fillColor1 && gradient.fillColor2 ? colourGradient(gradient.fillColor1, gradient.fillColor2, count) : [],
      color: gradient.strokeColor1 && gradient.strokeColor2 ? colourGradient(gradient.strokeColor1, gradient.strokeColor2, count) : [],
      fillOpacity: positive(gradient.fillOpacity1) || positive(gradient.fillOpacity2)
        ? numberGradient(gradient.fillOpacity1 || 0, gradient.fillOpacity2 || 0, count) : [],
      opacity: positive(gradient.strokeOpacity1) || positive(gradient.strokeOpacity2)
        ? numberGradient(gradient.strokeOpacity1 || 0, gradient.strokeOpacity2 || 0, count) : [],
      iconSize: positive(gradient.iconSize1) || positive(gradient.iconSize2)
        ? numberGradient(gradient.iconSize1 || 0, gradient.iconSize2 || 0, count, { round: 0 }) : []
    };
    field.ranges.forEach((range, index) => {
      const symbol = isFilled(range.symbol) ? { ...range.symbol } : {};
      for (const [key, values] of Object.entries(series)) if (values.length) symbol[key] = values[index];
      range.symbol = symbol;
    });
    this._renderRangeRows();
  }

  /** Give each range its own colour, fill and stroke (INDIVIDUAL_COLOURS in a loop; 2026-12-08). */
  _applyIndividualColours() {
    const field = this._field();
    const colours = individualColours(field?.ranges?.length || 0);
    if (!colours.length) return;
    field.ranges.forEach((range, index) => {
      range.symbol = { ...(isFilled(range.symbol) ? range.symbol : {}), fillColor: colours[index], color: colours[index] };
    });
    this._renderRangeRows();
  }

  /** Edit the symbol of one range (inherits the renderer's base symbol). */
  async _editRangeSymbol(range, preview) {
    const renderer = this.renderers[this.current];
    if (!renderer) return;
    const result = await HSymbolEditor.open(isFilled(range.symbol) ? range.symbol : {}, {
      mode: 'range',
      parentSymbol: this._rendererBase(renderer),
      iconUrl: this.options.iconUrl,
      rectypeId: this._previewRectype(),
      files: this.options.files || null
    });
    if (result == null) return;
    range.symbol = isFilled(result) ? result : '';
    this._renderRangeRows();
    preview?.focus?.();
  }

  /** Ranges to store: with a value; categories get a legend caption (term labels, record titles). */
  _finalRanges(field) {
    const type = fieldCodeType(field.code, this.options.dbdefs);
    const textField = isTextType(type);
    const categories = !textField && !isIntervalType(type);
    return (field.ranges || [])
      .filter((range) => String(range?.value ?? '').trim() !== '')
      .map((range) => {
        const symbol = isFilled(range.symbol) ? { ...range.symbol } : {};
        if (categories && !symbol.legendLabel) {
          const caption = this._autoCaption(field, range.value);
          if (caption) symbol.legendLabel = caption;
        }
        // a text field: one exact text (not a list or an interval), its own legend label
        return {
          value: String(range.value).trim(), ...(textField ? { text: true } : {}), symbol: Object.keys(symbol).length ? symbol : ''
        };
      });
  }

  // ------------------------------------------------------------------ helpers ---

  /** @returns {object|null} The selected field. */
  _field() {
    return this.renderers[this.current]?.fields?.[this.currentField] || null;
  }

  /** Effective base symbol of a renderer. */
  _rendererBase(renderer) {
    return effectiveSymbol(isFilled(renderer?.symbol) ? renderer.symbol : {}, this.layerEffective);
  }

  /** Effective symbol of a range of the selected renderer. */
  _rangeSymbol(range) {
    return effectiveSymbol(isFilled(range?.symbol) ? range.symbol : {}, this._rendererBase(this.renderers[this.current]));
  }

  /** Record type of the record type icon in the previews. */
  _previewRectype() {
    return this.scopeRectype || this.recordTypes?.[0]?.id || 12;
  }

  /** Options of the previews. */
  _previewOptions() {
    return { iconUrl: this.options.iconUrl, rectypeId: this._previewRectype(), files: this.options.files || null };
  }

  /** Redraw the base and range previews (after a symbol of a parent changed). */
  _refreshPreviews() {
    const renderer = this.renderers[this.current];
    if (this.basePreview && renderer) renderSymbolPreview(this.basePreview, this._rendererBase(renderer), this._previewOptions());
    for (const row of this.rangeList?.children || []) {
      if (row._preview) renderSymbolPreview(row._preview, this._rangeSymbol(row._range), this._previewOptions());
    }
  }

  /** Remove the range rows (their term pickers). */
  async _destroyRangeInputs() {
    const rows = this.rangeRows;
    this.rangeRows = null;
    await rows?.destroy();
  }
}

/** A stored renderer with its parts as arrays (symbol kept as stored: object or ''). */
function normalizeRenderer(renderer) {
  const value = renderer && typeof renderer === 'object' ? renderer : {};
  return {
    ...value,
    title: String(value.title ?? ''),
    active: value.active === true,
    showInLegend: value.showInLegend === true,
    symbol: isFilled(value.symbol) ? value.symbol : (parseObject(value.symbol) || ''),
    fields: (Array.isArray(value.fields) ? value.fields : []).map((field) => ({
      ...field,
      code: String(field?.code ?? ''),
      title: String(field?.title ?? ''),
      ranges: (Array.isArray(field?.ranges) ? field.ranges : []).map((range) => ({
        ...range,
        value: Array.isArray(range?.value) ? formatRange(range.value)
          : (range?.min != null && range?.max != null ? formatRange(range.min, range.max) : String(range?.value ?? '')),
        symbol: isFilled(range?.symbol) ? range.symbol : (parseObject(range?.symbol) || '')
      }))
    }))
  };
}

/**
 * The whole path of a field code in words, its record type first (2026-12-24):
 * `100:lf1089:1118:1213` → `Nation > « Story element · Story element list > Origin`.
 *
 * @param {string} code Field code.
 * @param {object} [dbdefs] Database definitions.
 * @returns {string} The heading of the field.
 */
export function fieldHeading(code, dbdefs) {
  const path = fieldPathTitle(code, dbdefs);
  const root = String(code ?? '').split(':');
  const type = root.length > 1 && /^\d+$/.test(root[0]) ? dbdefs?.rectypeName?.(Number(root[0])) : '';
  return type ? `${type} > ${path}` : path;
}

/**
 * The field of a renderer that matches a copied field: the same code, or one code ends with the other
 * (`100:lf1089:1118:1213` and `1118:1213`).
 *
 * @param {Array<object>} fields Fields of the renderer.
 * @param {object} copied The copied field.
 * @returns {{index: number, exact: boolean}|null} The first match, an equal code first.
 */
export function matchClipboardField(fields, copied) {
  const code = String(copied?.code ?? '');
  if (!code || !Array.isArray(fields)) return null;
  const exact = fields.findIndex((field) => String(field?.code ?? '') === code);
  if (exact >= 0) return { index: exact, exact: true };
  const index = fields.findIndex((field) => {
    const other = String(field?.code ?? '');
    return Boolean(other) && (code.endsWith(`:${other}`) || other.endsWith(`:${code}`));
  });
  return index >= 0 ? { index, exact: false } : null;
}

/** The copied field, or null. */
function readClipboard() {
  try {
    const text = globalThis.localStorage?.getItem(CLIPBOARD_KEY);
    if (text) {
      const value = JSON.parse(text);
      return value?.code && Array.isArray(value.ranges) ? value : null;
    }
  } catch {
    // storage not available: the copy of this frame
  }
  return clipboardFallback;
}

/** Keep the copied field. */
function writeClipboard(value) {
  clipboardFallback = value;
  try {
    globalThis.localStorage?.setItem(CLIPBOARD_KEY, JSON.stringify(value));
  } catch {
    // storage not available or full: the copy of this frame only
  }
}

/** The ids of a category range. */
function rangeIds(value) {
  const parsed = parseRange(value);
  return parsed.kind === 'list' ? parsed.values : (parsed.value ? [parsed.value] : []);
}

/** Whether a symbol is a non-empty object. */
function isFilled(symbol) {
  return Boolean(symbol) && typeof symbol === 'object' && !Array.isArray(symbol) && Object.keys(symbol).length > 0;
}

/** A symbol stored as JSON text. */
function parseObject(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const parsed = JSON.parse(value);
    return isFilled(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Create an element with a class. */
function element(tag, className) {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

/** Section heading with an "add" action and optional more buttons after it. */
function sectionHeading(title, addLabel, onAdd, extras = []) {
  const heading = element('div', 'h-thematic-heading');
  const text = element('strong', 'h-i18n');
  text.textContent = $HR(title);
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'h-btn h-thematic-add';
  add.innerHTML = '<span class="fa-solid fa-circle-plus" aria-hidden="true"></span>';
  add.append(` ${$HR(addLabel)}`);
  add.addEventListener('click', onAdd);
  if (!extras.length) {
    heading.append(text, add);
    return heading;
  }
  const actions = element('span', 'h-thematic-heading-actions');
  actions.append(add, ...extras);
  heading.append(text, actions);
  return heading;
}

/** A list item with a delete action. */
function listItem(text, selected, onSelect, onDelete) {
  const item = element('div', `h-thematic-item${selected ? ' is-selected' : ''}`);
  item.setAttribute('role', 'option');
  item.setAttribute('aria-selected', String(selected));
  item.tabIndex = 0;
  const title = element('span', 'h-thematic-item-title');
  title.textContent = text;
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'heurist-icon-button h-thematic-item-delete';
  remove.title = $HR('Delete');
  remove.setAttribute('aria-label', remove.title);
  remove.innerHTML = '<span class="fa-solid fa-xmark" aria-hidden="true"></span>';
  remove.addEventListener('click', (event) => {
    event.stopPropagation();
    onDelete();
  });
  item.addEventListener('click', onSelect);
  item.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect();
    }
  });
  item.append(title, remove);
  return item;
}

/** A settings row: label and controls. */
function settingRow(label, ...controls) {
  const row = element('div', 'h-thematic-setting');
  const caption = element('span', 'h-thematic-setting-label h-i18n');
  caption.textContent = $HR(label);
  const body = element('span', 'h-thematic-setting-body');
  body.append(...controls);
  row.append(caption, body);
  return row;
}

/** A clickable symbol preview. */
function symbolButton(title, onClick) {
  const preview = document.createElement('button');
  preview.type = 'button';
  preview.className = 'h-thematic-symbol';
  preview.title = title;
  preview.setAttribute('aria-label', title);
  preview.addEventListener('click', onClick);
  return preview;
}

/** A small text button. */
function linkButton(text, title, onClick, icon = '') {
  const link = document.createElement('button');
  link.type = 'button';
  link.className = 'heurist-icon-button h-thematic-link';
  link.textContent = text;
  if (icon) {
    const glyph = document.createElement('span');
    glyph.className = `fa-solid ${icon}`;
    glyph.setAttribute('aria-hidden', 'true');
    link.append(glyph);
  }
  link.title = title;
  link.setAttribute('aria-label', title);
  link.addEventListener('click', onClick);
  return link;
}

/** A toolbar button. */
function button(label, onClick, className = '') {
  const node = document.createElement('button');
  node.type = 'button';
  node.className = `h-btn h-btn-small h-i18n ${className}`.trim();
  node.textContent = $HR(label);
  node.addEventListener('click', onClick);
  return node;
}

/** A muted note of an empty list. */
function emptyNote(text) {
  const note = element('div', 'h-thematic-empty h-muted');
  note.textContent = $HR(text);
  return note;
}

/** An explanation box: a heading and paragraphs. */
function helpBox(heading, paragraphs) {
  const box = element('div', 'h-thematic-help');
  const title = element('strong', 'h-thematic-help-title');
  title.textContent = $HR(heading);
  box.append(title, ...paragraphs.map((text) => {
    const paragraph = document.createElement('p');
    paragraph.textContent = $HR(text);
    return paragraph;
  }));
  return box;
}
