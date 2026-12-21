/**
 * @file HFilterBuilderItem.js
 * @brief One flat field criterion row in the Filter Builder (field · operator · value).
 *
 * Framework-free re-implementation of the legacy `heurist.searchBuilderItem`
 * (`hclient/widgets/search/searchBuilderItem.js`), scoped to M3: a single field
 * predicate on one record type. Layout mirrors the legacy row:
 *   [field selector] [× remove] [operator] [ value column ]
 * The value column stacks multiple values; a value conjunction selector sits in
 * front of the 2nd value and a static AND/OR label in front of the 3rd+.
 * Emits/consumes the `FieldRow` shape from `src/utils/queryModel.js`.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-explorer
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { HBaseWidget } from '#shared/widgets/HBaseWidget.js';
import { createHInput } from '#shared/widgets/form/inputs/createHInput.js';
import { UserGroupSource, RecordTitleSource, TagSource } from '#shared/data/valueSources/index.js';
import { extentToWkt, isExtent, roundExtent } from '#shared/utils';
import { $HR } from '#shared/ui';
import { emptyFieldRow } from '../../utils/queryModel.js';
import { HEADER_KEYWORDS } from '#shared/data/query/queryPredicates.js';
import { str, kindFor, operatorsFor, operatorByKey, operatorForToken } from '../../utils/vocabHelpers.js';

const HEADER_LABELS = {
  title: 'Title', url: 'URL', notes: 'Notes', added: 'Date added',
  modified: 'Date modified', ids: 'Record ID', owner: 'Owner',
  addedby: 'Creator', access: 'Visibility', tag: 'Tags', user: 'Bookmarked by',
  // the "<record type> records" row of a linked branch
  exists: 'records'
};
const MULTI_INPUTS = ['text', 'term', 'record', 'tag', 'tags', 'linkedrecord'];
/** Record lines shown at most; more: *Show all (N)* opens the record manager with the list (plan 03a). */
export const RECORD_LINES_SHOWN = 10;
/** Enum sub-parts (`f:<id>:<part>`): the value is a text of the term, not its id. */
const ENUM_PART_LABELS = {
  term: 'Term', label: 'Term', code: 'Code', conceptid: 'Concept ID', concept: 'Concept ID', desc: 'Description'
};
/**
 * Enum outputs picked in the field tree that become a sub-part; "term" (also the leaf
 * of an enum field while "enum fields" is off) is the field itself with the term picker.
 */
export const ENUM_PICK_PARTS = ['code', 'conceptid', 'desc'];
/** Sub-parts compared as a whole value: only "is" / "is not" (2026-10-17). */
const ENUM_EXACT_PARTS = ['code', 'conceptid', 'concept'];
/**
 * Operators left out with `fixedField` (a condition on the values of one field, plan 33):
 * counts, is set / is empty, and word searches (they work on the whole record text).
 */
const FIXED_FIELD_EXCLUDED = ['op.count', 'op.is_set', 'op.is_empty', 'op.all_words', 'op.any_word', 'op.no_words'];
/** Field kinds whose value can be asked in the Filter Form (and the relation type). */
const ASK_KINDS = ['text', 'number', 'date', 'enum', 'geo', 'exists', 'tag'];

/** One flat field criterion row (field · operator · value) in the Filter Builder. */
export class HFilterBuilderItem extends HBaseWidget {
  /**
   * @param {{dbdefs:object, vocabulary:object, lang:string,
   *          onChange?:Function, onRequestFieldPick?:Function, scopeRtyId?:(number|string),
   *          relationVocabRoots?:(() => number[]), allowParameters?:(() => boolean),
   *          askByDefault?:(() => boolean), fixedField?:boolean}} deps
   *        `fixedField`: the field is set by the owner (`setField`): no field button, no remove, and
   *        only operators that compare values (FIXED_FIELD_EXCLUDED left out) - the value condition
   *        of the Actions tool (plan 33).
   *        `browseRecords` (the host's record manager, plan 03a): Browse in the record pickers and
   *        *Show all* of a long record list.
   */
  constructor({ dbdefs, vocabulary, lang = 'eng', onChange, onRequestFieldPick,
    selectExtent, scopeRtyId = '', relationVocabRoots = null, apiClient = null,
    allowParameters = null, askByDefault = null, fixedField = false, browseRecords = null } = {}) {
    super();
    this._fixedField = fixedField === true;
    this._browseRecords = typeof browseRecords === 'function' ? browseRecords : null;
    // "Ask the user" toggles (values become Filter Form inputs) and their default for a new field
    this._allowParameters = allowParameters || (() => false);
    this._askByDefault = askByDefault || (() => false);
    // records API: titles of linked records for "<record type> records is …"
    this.apiClient = apiClient;
    // vocabulary roots for a relation-type row of a related branch (set by LinkPanel)
    this._relationVocabRoots = relationVocabRoots;
    this.dbdefs = dbdefs;
    this.vocab = vocabulary;
    this.lang = lang;
    this._onChange = onChange || (() => {});
    this._onRequestFieldPick = onRequestFieldPick || null;
    this.scopeRtyId = scopeRtyId;
    this.selectExtent = selectExtent;
    this.row = emptyFieldRow();
    this._valueWidgets = [];
  }

  /**
   * Attach the widget to its container.
   *
   * @param {HTMLElement} container Container element.
   * @param {object} [options] Widget options.
   * @returns {HFilterBuilderItem} This instance, for chaining.
   */
  attach(container, options = {}) {
    super.attach(container, options);
    return this;
  }

  /**
   * Render the field selector, remove button, operator select, and value column.
   *
   * @returns {HFilterBuilderItem} This instance, for chaining.
   * @throws {Error} When the widget has not been attached yet.
   */
  render() {
    if (!this.container) throw new Error('HFilterBuilderItem must be attached before render');
    this.container.classList.add('h-fbitem');
    this.container.replaceChildren();

    // field selector button
    this._fieldBtn = document.createElement('button');
    this._fieldBtn.type = 'button';
    this._fieldBtn.className = 'h-btn h-fbitem-field';
    this._fieldBtn.addEventListener('click', () => this._onRequestFieldPick?.(this, this._fieldBtn));

    // remove (between field selector and operator, per legacy)
    const remove = mkbtn('×', 'heurist-icon-button h-fbitem-remove', () => {
      this.destroy();
      this._onChange({ removed: true });
    });
    remove.title = $HR('Remove this search token');

    // operator (borderless)
    this._opSel = document.createElement('select');
    this._opSel.className = 'h-select h-fbitem-op';
    this._opSel.addEventListener('change', () => {
      const wasCount = this.row.op === 'op.count';
      // a record list stays when the operator changes between "equals" and "not equals" (plan 03a)
      const keepList = this._inputOf(this.row.op) === 'linkedrecord' && this._inputOf(this._opSel.value) === 'linkedrecord';
      this.row.op = this._opSel.value;
      // where an operator negates ("is not"), the picked operator alone decides negation:
      // drop a "-" prefix read from the query (a date keeps it - it is a negative year)
      if (this._operators().some((op) => op.token === '-')) this.row.negate = false;
      if (wasCount !== (this.row.op === 'op.count')) {
        // a count and a field value are different things (a number vs a date,
        // WKT, text …) - never carry one over as the other
        this.row.values = [''];
        this.row.geoExtent = null;
      } else if (!keepList && operatorByKey(this.vocab, this.row.kind, this.row.op)?.input !== 'range') {
        this.row.values = [this.row.values[0] ?? ''];
      }
      this._renderValues();
      this._emit();
    });

    // value column
    this._valuesHost = document.createElement('div');
    this._valuesHost.className = 'h-fbitem-values';

    this.container.append(this._fieldBtn, remove, this._opSel, this._valuesHost);
    if (this._fixedField) {
      this._fieldBtn.hidden = true;
      remove.hidden = true;
    }

    this._syncField();
    this._renderOperators();
    this._renderValues();
    this.state = 'rendered';
    return this;
  }

  // -------------------------------------------------------------- row model ---

  /** @returns {import('../../utils/queryModel.js').FieldRow} */
  getRowModel() {
    return { ...this.row, values: this.row.values.map((v) => String(v ?? '')) };
  }

  /** @param {import('../../utils/queryModel.js').FieldRow} row */
  setRowModel(row) {
    this.row = { ...emptyFieldRow(), ...row };
    if (typeof this.row.dty === 'number' || /^\d+$/.test(String(this.row.dty))) {
      const fieldType = this.dbdefs?.fieldType?.(this.scopeRtyId, this.row.dty)
        || this.dbdefs?.fieldGlobal?.(this.row.dty)?.type;
      if (fieldType) this.row.kind = kindFor(this.vocab, fieldType);
      // f:20:code - a term's label / code / concept id / description: a text value
      if (ENUM_PART_LABELS[this.row.enumField]) this.row.kind = 'text';
      else this.row.enumField = null;
    } else if (HEADER_KEYWORDS[this.row.dty]) {
      // header keywords have a fixed kind (dates, record ids, tags …)
      this.row.kind = kindFor(this.vocab, null, this.row.dty);
    }
    if (!Array.isArray(this.row.values) || !this.row.values.length) this.row.values = [''];
    if (this.isRendered) {
      this._syncField();
      this._renderOperators();
      this._renderValues();
    }
    return this;
  }

  /**
   * Called by the field-tree pick.
   *
   * @param {{dty:(number|string), fieldType?:string, rel?:boolean, term?:string}} pick `term`: the
   *        enum output of an "enum fields" leaf (term, code, conceptid, desc; internalid = the term id).
   * @returns {void}
   */
  setField({ dty, fieldType, rel = false, term = null }) {
    this.row.dty = dty;
    this.row.selected = true;
    this.row.rel = rel;
    const isHeader = typeof dty === 'string' && !/^\d+$/.test(dty) && dty !== 'anyfield' && dty !== 'reltype';
    this.row.kind = dty === 'exists' ? 'exists' : dty === 'reltype' ? 'term' : isHeader
      ? kindFor(this.vocab, null, HEADER_KEYWORDS[dty] ? dty : null)
      : kindFor(this.vocab, fieldType || this.dbdefs?.fieldType?.(null, dty) || 'freetext');
    this.row.enumField = this.row.kind === 'enum' && ENUM_PICK_PARTS.includes(term) ? term : null;
    if (this.row.enumField) this.row.kind = 'text';
    // "<record type> records" keeps "exists" as its default ("is" needs a picked record)
    this.row.op = dty === 'exists' ? 'op.exists' : this._operators()[0]?.i18nKey || null;
    this.row.negate = false;
    this.row.values = [''];
    this.row.geoExtent = null;
    this.row.placeholderIds = [];
    this.row.ask = this._askByDefault() ? [true, true] : [];
    if (this.isRendered) {
      this._syncField();
      this._renderOperators();
      this._renderValues();
    }
    this._emit();
  }

  /**
   * Change the row's scope record type (affects field-name resolution). The record pickers of Record ID and
   * "<type> records is" list the records of the new type (2026-12-14): new source, lines rendered again.
   *
   * @param {number|string} rtyId Scope record type id.
   * @returns {void}
   */
  setScope(rtyId) {
    const changed = String(this.scopeRtyId ?? '') !== String(rtyId ?? '');
    this.scopeRtyId = rtyId;
    if (!changed) return;
    this._records = null;
    if (this.isRendered && this._inputOf(this.row.op) === 'linkedrecord') this._renderValues();
  }

  /** Open the shared field picker for this condition. */
  openFieldPicker() {
    this._onRequestFieldPick?.(this, this._fieldBtn);
  }

  // ---------------------------------------------------------------- private ---

  /**
   * Refresh the field selector button's label from the current row's field.
   *
   * @private
   * @returns {void}
   */
  _syncField() {
    const d = this.row.dty;
    let label;
    if (d === 'reltype') label = $HR('Relation type');
    else if (this.row.rel && /^\d+$/.test(String(d))) {
      const relRty = this.dbdefs?.dbconst?.('RT_RELATION') ?? 1;
      label = `${$HR('Relationship')} · ${this.dbdefs?.fieldName?.(relRty, d) || `field ${d}`}`;
    }
    else if (d === 'anyfield' || d === '' || d == null) label = this.row.selected ? $HR('Any field') : $HR('Select field');
    else if (typeof d === 'string' && !/^\d+$/.test(d)) label = $HR(HEADER_LABELS[d] || d);
    else {
      label = this.dbdefs?.fieldName?.(this.scopeRtyId, d) || this.dbdefs?.fieldGlobal?.(d)?.name || `field ${d}`;
      if (this.row.enumField) label += ` · ${$HR(ENUM_PART_LABELS[this.row.enumField] || this.row.enumField)}`;
    }
    // label and caret apart: a long field name is cut with an ellipsis, the caret stays
    const text = document.createElement('span');
    text.className = 'h-fbitem-field-label';
    text.textContent = label;
    const caret = document.createElement('span');
    caret.className = 'h-caret h-fbitem-field-caret';
    caret.setAttribute('aria-hidden', 'true');
    this._fieldBtn.replaceChildren(text, caret);
    this._fieldBtn.title = label;
  }

  /**
   * Rebuild the operator select's options for the row's current field kind, reconciling its value.
   *
   * @private
   * @returns {void}
   */
  _renderOperators() {
    const list = this._operators();
    this._opSel.replaceChildren();
    for (let index = 0; index < list.length; index++) {
      const op = list[index];
      if (index > 0 && (op.i18nKey === 'op.is_set' || op.i18nKey === 'op.exists'
        || (op.i18nKey === 'op.count' && !list.some((entry) => entry.i18nKey === 'op.is_set')))) {
        const separator = document.createElement('option');
        separator.disabled = true;
        separator.textContent = '────────';
        this._opSel.append(separator);
      }
      const o = document.createElement('option');
      o.value = op.i18nKey;
      // tags: "is set" / "is empty" read as exists / missing
      const tagWord = this.row.kind === 'tag' && { 'op.is_set': 'exists', 'op.is_empty': 'missing' }[op.i18nKey];
      o.textContent = tagWord ? $HR(tagWord)
        : op.i18nKey === 'op.count' ? $HR('count of values')
        : op.i18nKey === 'op.exists' ? $HR('exists')
          : op.i18nKey === 'op.missing' ? $HR('missing')
            : str(this.vocab, this.lang, op.i18nKey);
      this._opSel.append(o);
    }
    if (!this.row.op || !list.some((o) => o.i18nKey === this.row.op)) {
      this.row.op = this._reconcileOp(list);
    }
    this._opSel.value = this.row.op || (list[0]?.i18nKey ?? '');
  }

  /**
   * Terms offered by a term/enum value picker: the field's vocabulary, or for the
   * relation type of a related branch the relmarker's vocabulary. With several
   * vocabularies (branch of unknown relmarker) each root is kept as a heading term.
   *
   * @private
   * @returns {Array<{id:number,label:string,depth:number}>}
   */
  _termOptions() {
    const roots = this.row.dty === 'reltype'
      ? (this._relationVocabRoots?.() || [])
      : [this.dbdefs?.vocabRoot?.(this.row.dty) || 0].filter(Boolean);
    if (roots.length === 1) return flattenTerms(this.dbdefs.termTree(roots[0])).slice(1);
    return roots.flatMap((root) => flattenTerms(this.dbdefs.termTree(root)));
  }

  /** Operators available for the selected field. */
  _operators() {
    // relation types are matched only positively (`r` has no negation)
    if (this.row.dty === 'reltype') return [{ token: '', input: 'term', i18nKey: 'op.is' }];
    // bookmarked by: a user id, login name or "current"
    if (this.row.dty === 'user') return [{ token: '', input: 'text', i18nKey: 'op.is' }];
    // a term's code / concept id is one whole value
    if (ENUM_EXACT_PARTS.includes(this.row.enumField)) {
      return [
        { token: '=', input: 'text', i18nKey: 'op.is' },
        { token: '-', input: 'text', i18nKey: 'op.is_not' }
      ];
    }
    const list = operatorsFor(this.vocab, this.row.kind)
      .filter((op) => !this.row.rel || op.i18nKey !== 'op.count');   // relf has no count form
    if (['owner', 'access', 'addedby'].includes(this.row.dty)) {
      return [
        { token: '', input: 'text', i18nKey: 'op.is' },
        { token: '-', input: 'text', i18nKey: 'op.is_not' }
      ];
    }
    const noNull = ['ids', 'title', 'added', 'modified', 'addedby', 'owner', 'access', 'anyfield'].includes(this.row.dty);
    // hidden operators (ends with: no index can serve it) stay only for a loaded query using one
    const shown = list.filter((op) => (!noNull || !['op.is_set', 'op.is_empty'].includes(op.i18nKey))
      && (/^\d+$/.test(String(this.row.dty)) || op.i18nKey !== 'op.count')
      && (!this._fixedField || !FIXED_FIELD_EXCLUDED.includes(op.i18nKey))
      && (!op.hidden || op.i18nKey === this.row.op));
    // Record ID equals / not equals: a list of picked records (plan 03a); other operators: a number
    if (this.row.dty === 'ids' && this.apiClient) {
      return shown.map((op) => (['op.equals', 'op.not_equals'].includes(op.i18nKey) ? { ...op, input: 'linkedrecord' } : op));
    }
    return shown;
  }

  /**
   * Value input of an operator of the row: the vocabulary's, for Record ID the one of `_operators()`
   * (`linkedrecord` for equals / not equals, plan 03a).
   *
   * @private
   * @param {?string} opKey Operator i18nKey.
   * @returns {string} Input kind; `none` for an operator on the whole field.
   */
  _inputOf(opKey) {
    const opDef = operatorByKey(this.vocab, this.row.kind, opKey) || { input: 'text' };
    if (opDef.whole) return 'none';
    if (this.row.dty === 'ids') {
      return this._operators().find((entry) => entry.i18nKey === opKey)?.input || opDef.input || 'text';
    }
    return opDef.input || 'text';
  }

  /** Pick an operator i18nKey from a raw token carried over by parseQuery. */
  _reconcileOp(list) {
    // a plain "-" prefix ("-415", "-1,6") is the operator whose token is "-" (is not,
    // not equals, does not contain): show it and let it, not the flag, negate
    const negation = this.row.negate && !this.row.opToken && list.find((op) => op.token === '-');
    if (negation) {
      this.row.negate = false;
      return negation.i18nKey;
    }
    if (this.row.opToken != null) {
      return operatorForToken(this.vocab, this.row.kind, this.row.opToken, list);
    }
    return list[0]?.i18nKey ?? null;
  }

  /**
   * Localized, upper-cased AND/OR word for the row's current value conjunction.
   *
   * @private
   * @returns {string}
   */
  _conjWord() {
    const key = this.row.valueConj === 'all' ? 'phrase.and' : 'phrase.or';
    return (str(this.vocab, this.lang, key).trim() || this.row.valueConj).toUpperCase();
  }

  /**
   * Rebuild the value column for the row's current operator (none/range/single/multi-value).
   *
   * @private
   * @returns {void}
   */
  _renderValues() {
    const opDef = operatorByKey(this.vocab, this.row.kind, this.row.op) || { input: 'text' };
    const input = this._inputOf(this.row.op);
    if (opDef.whole) this.row.placeholderIds = [];
    for (const widget of this._valueWidgets) void widget.destroy();
    this._valueWidgets = [];
    this._valuesHost.replaceChildren();

    if (input === 'none') return;

    if (input === 'range') {
      if (this.row.values.length < 2) this.row.values = [this.row.values[0] || '', ''];
      const line = valRow();
      line.classList.add('h-fbitem-range');
      const kind = this.row.kind === 'date' ? 'date' : 'number';
      line.append(
        conjSlot(),
        this._askToggle(0),
        this._askedValue(0, () => this._valueControl(kind, 0, $HR('from'))),
        Object.assign(document.createElement('span'), { className: 'h-fbitem-rangesep', textContent: '–' }),
        this._askToggle(1),
        this._askedValue(1, () => this._valueControl(kind, 1, $HR('to')))
      );
      this._valuesHost.append(line);
      return;
    }

    if (input === 'count') {
      const line = valRow();
      line.append(conjSlot(), this._askToggle(0), this._askedValue(0, () => {
        const control = this._valueControl('text', 0, $HR('Use >N, <N or <>N where N is count'));
        control.title = $HR('Use >N, <N or <>N where N is count');
        control.classList.add('h-fbitem-count');
        return control;
      }));
      this._valuesHost.append(line);
      return;
    }

    // an asked value is one Filter Form input: no further values beside it
    const asked = this._canAsk() && this.row.ask?.[0] === true;
    if (asked) this.row.values = [this.row.values[0] ?? ''];
    const multiOk = MULTI_INPUTS.includes(input) && !asked;
    // a record list: the first lines only, the whole list in the record manager (plan 03a)
    const records = input === 'linkedrecord';
    const shown = records ? Math.min(this.row.values.length, RECORD_LINES_SHOWN) : this.row.values.length;
    this._pendingLabels = [];
    for (let i = 0; i < shown; i++) {
      const line = valRow();
      line.append(this._conjPrefix(i, multiOk, input));
      // several fixed values: no "Ask the user" (one parameter can not stand for one of them)
      line.append(this.row.values.length === 1 ? this._askToggle(0) : askSlot());
      line.append(this._askedValue(i, () => this._valueControl(input, i)));
      if (this.row.values.length > 1) {
        line.append(mkbtn('−', 'heurist-icon-button h-fbitem-delval', () => {
          this.row.values.splice(i, 1);
          this._renderValues();
          this._emit();
        }));
      }
      this._valuesHost.append(line);
    }
    if (records && this.row.values.length > RECORD_LINES_SHOWN) this._valuesHost.append(this._moreLine());
    // the titles of the shown records: one request
    if (records) this._loadLabels();
  }

  /**
   * The line after the shown records of a long list: *Show all (N)* (the record manager with the list) and
   * *Remove all*.
   *
   * @private
   * @returns {HTMLElement}
   */
  _moreLine() {
    const line = valRow();
    line.classList.add('h-fbitem-more');
    line.append(conjSlot(), askSlot());
    const links = document.createElement('span');
    links.className = 'h-fbitem-more-links';
    if (this._browseRecords) {
      const all = mkbtn(`${$HR('Show all')} (${this.row.values.length})`, 'h-fbitem-morelink h-fbitem-showall', () => void this._openList());
      all.title = $HR('Show and edit the whole list in the record manager');
      links.append(all);
    } else {
      const more = document.createElement('span');
      more.textContent = `+ ${this.row.values.length - RECORD_LINES_SHOWN} ${$HR('more')}`;
      links.append(more);
    }
    const clear = mkbtn($HR('Remove all'), 'h-fbitem-morelink h-fbitem-removeall', () => {
      this.row.values = [''];
      this._renderValues();
      this._emit();
    });
    links.append(clear);
    line.append(links);
    return line;
  }

  /**
   * Record source of the record lines (one per row and scope type): title and ID search, ID lists, `#id` marks.
   *
   * @private
   * @returns {RecordTitleSource}
   */
  _recordSource() {
    const scope = this._scopeType();
    if (!this._records || this._recordsScope !== scope) {
      this._recordsScope = scope;
      this._records = new RecordTitleSource(this.apiClient, {
        rtyId: scope,
        byId: true,
        idListLabel: (ids) => `${$HR('Add')} ${ids.length} ${$HR('records')}: ${ids.slice(0, 10).join(', ')}${ids.length > 10 ? ', …' : ''}`
      });
    }
    return this._records;
  }

  /**
   * @param {number} index Value line.
   * @returns {Set<string>} Records of the list in the other lines (also those not shown).
   */
  _usedByOtherLines(index) {
    return new Set(this.row.values.filter((value, i) => i !== index).map((value) => String(value ?? '').trim()).filter(Boolean));
  }

  /**
   * The record source of one line: the shared source without the records of the other lines (no duplicates in the
   * list); the item of a typed ID list stays.
   *
   * @private
   * @param {RecordTitleSource} source Shared source of the row.
   * @param {number} index Value line.
   * @returns {object} Value source.
   */
  _lineSource(source, index) {
    return new Proxy(source, {
      get: (target, prop) => {
        if (prop === 'load') {
          return async (...args) => {
            const result = await target.load(...args);
            const used = this._usedByOtherLines(index);
            const items = (result?.items || []).filter((item) => item.idList || !used.has(String(item.value)));
            return { ...result, items, total: Math.max(0, (Number(result?.total) || 0) - (result.items.length - items.length)) };
          };
        }
        const value = Reflect.get(target, prop, target);
        return typeof value === 'function' ? value.bind(target) : value;
      }
    });
  }

  /** @returns {number|null} Record type of the filter or branch, null for any. */
  _scopeType() {
    return Number(this.scopeRtyId) > 0 ? Number(this.scopeRtyId) : null;
  }

  /**
   * Load the titles of the record lines just rendered with one request, then show them.
   *
   * @private
   * @returns {void}
   */
  _loadLabels() {
    const pending = this._pendingLabels || [];
    this._pendingLabels = [];
    if (!pending.length || !this.apiClient) return;
    void this._recordSource().fetchLabels(pending.map(([, id]) => id)).then(() => {
      for (const [widget, id] of pending) {
        if (this._valueWidgets.includes(widget)) widget.setValue(id);
      }
    }).catch(() => {});
  }

  /**
   * Add records to the list: new ones first (in sight), records already there and empty lines left out.
   *
   * @private
   * @param {Array<number|string>} ids Record IDs.
   * @param {number} [replace=-1] Index of the line that picked them (an ID list item), removed.
   * @returns {void}
   */
  _addRecords(ids, replace = -1) {
    const values = this.row.values.map((value) => String(value ?? ''));
    if (replace >= 0) values.splice(replace, 1);
    const kept = values.filter((value) => value !== '');
    const have = new Set(kept);
    const fresh = [];
    for (const id of (ids || []).map((value) => String(Number(value)))) {
      if (Number(id) > 0 && !have.has(id)) {
        have.add(id);
        fresh.push(id);
      }
    }
    this.row.values = [...fresh, ...kept];
    if (!this.row.values.length) this.row.values = [''];
    this._renderValues();
    this._emit();
  }

  /**
   * Browse in the record picker: the record manager of the scope type, several records (plan 03a).
   *
   * @private
   * @returns {Promise<void>}
   */
  async _browse() {
    const ids = await this._browseRecords?.({
      selectMode: 'select_multi',
      recordTypes: this._scopeType() ? [this._scopeType()] : [],
      title: $HR('Select records')
    });
    if (Array.isArray(ids) && ids.length) this._addRecords(ids);
  }

  /**
   * *Show all*: the record manager with the whole list, edited with the collection checkboxes; Apply gives
   * the new list (plan 03a). Values that are not record IDs (a parameter) are kept.
   *
   * @private
   * @returns {Promise<void>}
   */
  async _openList() {
    const values = this.row.values.map((value) => String(value ?? '').trim()).filter(Boolean);
    const ids = values.filter((value) => /^\d+$/.test(value)).map(Number);
    const others = values.filter((value) => !/^\d+$/.test(value));
    const result = await this._browseRecords?.({
      selectMode: 'select_multi',
      recordTypes: this._scopeType() ? [this._scopeType()] : [],
      allowAddition: false,
      collection: { ids },
      title: $HR('Records of the filter')
    });
    if (!Array.isArray(result)) return;
    this.row.values = [...others, ...result.map(String)];
    if (!this.row.values.length) this.row.values = [''];
    this._renderValues();
    this._emit();
  }

  /**
   * Whether the row's values may be asked in the Filter Form: parameters are allowed and
   * a field of an askable kind is chosen.
   *
   * @private
   * @returns {boolean}
   */
  _canAsk() {
    if (!this._allowParameters()) return false;
    const d = this.row.dty;
    if (d === '' || d == null || (d === 'anyfield' && !this.row.selected)) return false;
    return ASK_KINDS.includes(this.row.kind) || d === 'reltype';
  }

  /**
   * The "Ask the user" toggle in front of value `index` (an empty cell when values can not
   * be asked). Pressed: the value is an input of the Filter Form, its control is hidden.
   *
   * @private
   * @param {number} index Value index (0, or 1 for a range's end).
   * @returns {HTMLElement}
   */
  _askToggle(index) {
    if (!this._canAsk()) return askSlot();
    const on = this.row.ask?.[index] === true;
    const toggle = mkbtn('', 'h-btn h-fbitem-ask', () => {
      this.row.ask = [...(this.row.ask || [])];
      this.row.ask[index] = !on;
      this._renderValues();
      this._emit();
    });
    toggle.innerHTML = `${$HR('Ask the')}<br>${$HR('user')}`;
    toggle.setAttribute('aria-pressed', on ? 'true' : 'false');
    toggle.title = on ? $HR('Asked in the Filter Form; click to enter a fixed value')
      : $HR('Let the user enter this value in the Faceted search / Filter Form');
    return toggle;
  }

  /**
   * The value control, or an empty cell while the value is asked in the Filter Form
   * (the fixed value is kept for when the toggle is switched back).
   *
   * @private
   * @param {number} index Value index.
   * @param {function(): HTMLElement} make Builds the control.
   * @returns {HTMLElement}
   */
  _askedValue(index, make) {
    if (this._canAsk() && this.row.ask?.[index] === true) {
      const cell = document.createElement('span');
      cell.className = 'h-fbitem-asked';
      return cell;
    }
    return make();
  }

  /**
   * Fixed-width cell in front of value `index`:
   *   0  -> the "add value" button (multi inputs only)
   *   1  -> the AND/OR selector
   *   2+ -> a static AND/OR label
   * A record list (`linkedrecord`) has the OR label only: one record cannot be two.
   */
  _conjPrefix(index, multiOk = false, input = '') {
    if (index === 0) {
      const slot = conjSlot();
      if (multiOk) {
        // the new value is the first line, beside the button (plan 03a)
        const add = mkbtn('+', 'heurist-icon-button h-fbitem-addval', () => {
          this.row.values.unshift('');
          this._renderValues();
          this._emit();
          this._focusFirstValue();
        });
        add.title = $HR('Add another value');
        slot.append(add);
      }
      return slot;
    }

    // several picked linked records are always alternatives (one record cannot be two)
    if (index >= 1 && (this.row.kind === 'exists' || input === 'linkedrecord')) {
      this.row.valueConj = 'any';
      const lbl = document.createElement('span');
      lbl.className = 'h-fbitem-conjlabel';
      lbl.textContent = this._conjWord();
      return lbl;
    }

    if (index === 1) {
      const sel = document.createElement('select');
      sel.className = 'h-select h-fbitem-conj';
      for (const [val, key] of [['any', 'phrase.or'], ['all', 'phrase.and']]) {
        const o = document.createElement('option');
        o.value = val;
        o.textContent = (str(this.vocab, this.lang, key).trim() || val).toUpperCase();
        sel.append(o);
      }
      sel.value = this.row.valueConj;
      sel.addEventListener('change', () => {
        this.row.valueConj = sel.value;
        this._renderValues();
        this._emit();
      });
      return sel;
    }

    const lbl = document.createElement('span');
    lbl.className = 'h-fbitem-conjlabel';
    lbl.textContent = this._conjWord();
    return lbl;
  }

  /**
   * Focus the control of the first value line; a picker (records, terms) opens its list.
   *
   * @private
   * @returns {void}
   */
  _focusFirstValue() {
    const line = this._valuesHost?.firstElementChild;
    const combo = line?.querySelector('.h-value-combo');
    if (combo) {
      combo.click();
      return;
    }
    line?.querySelector('input, select, textarea')?.focus();
  }

  /**
   * Build one value control (term select, bool select, record input, WKT textarea, or plain input).
   *
   * @private
   * @param {string} input Input kind: `term`, `bool`, `record`, `wkt`, `number`, `date`, or `text`.
   * @param {number} index Index into `this.row.values` this control edits.
   * @param {string} [placeholder=''] Placeholder text for text-like inputs.
   * @returns {HTMLElement}
   */
  _valueControl(input, index, placeholder = '') {
    const set = (v) => { this.row.values[index] = v; this._emit(); };
    const current = this.row.values[index] ?? '';
    if (this.row.dty === 'user' && !placeholder) placeholder = $HR('current, login name or user ID');
    if (this.row.dty === 'tag' && !placeholder) placeholder = $HR('tag text or ID');

    // tags: the current user's tags by owner (personal first); guests type a tag text or ID
    if (this.row.dty === 'tag') {
      const source = new TagSource(this.dbdefs);
      if (source.isAvailable()) {
        const host = document.createElement('div');
        host.className = 'h-fbitem-value-widget';
        const widget = createHInput('enum', host, {
          suppressLabel: true,
          source,
          value: /^\d+$/.test(String(current)) ? Number(current) : null,
          multiple: false,
          emptyLabel: $HR('— select tag —')
        });
        host.addEventListener('h-input-change', () => set(widget.getValue() == null ? '' : String(widget.getValue())));
        this._valueWidgets.push(widget);
        return host;
      }
    }

    if (this.row.dty === 'access') {
      return choiceControl([
        ['', '— select —'], ['viewable', 'viewable'], ['hidden', 'hidden'],
        ['public', 'public'], ['pending', 'pending']
      ], current, set);
    }

    // owner: groups and users; creator / bookmarked by: users - all visible ones from
    // HDbDefs, no server request (V5); guests (nothing visible) type an ID instead
    if (['owner', 'addedby', 'user'].includes(this.row.dty)) {
      const source = new UserGroupSource(this.dbdefs, { groups: this.row.dty === 'owner', everyone: this.row.dty === 'owner' });
      if (this.dbdefs?.hasUserGroups?.() && source.isAvailable()) {
        const host = document.createElement('div');
        host.className = 'h-fbitem-value-widget';
        const widget = createHInput('enum', host, {
          suppressLabel: true,
          source,
          value: /^\d+$/.test(String(current)) ? Number(current) : null,
          emptyLabel: $HR('— select —')
        });
        host.addEventListener('h-input-change', () => set(widget.getValue() == null ? '' : String(widget.getValue())));
        this._valueWidgets.push(widget);
        return host;
      }
    }

    if (['text', 'number', 'date', 'term'].includes(input)) {
      const host = document.createElement('div');
      host.className = 'h-fbitem-value-widget';
      const type = { text: 'text', number: 'numeric', date: 'date', term: 'enum' }[input];
      const terms = input === 'term' ? this._termOptions() : [];
      const widget = createHInput(type, host, {
        suppressLabel: true,
        value: current,
        integer: this.dbdefs?.fieldGlobal?.(this.row.dty)?.type === 'integer',
        terms,
        emptyLabel: $HR('— select —'),
        allowLegacyText: input === 'date',
        placeholder
      });
      host.addEventListener('h-input-change', () => set(widget.getValue() ?? ''));
      this._valueWidgets.push(widget);
      return host;
    }

    if (input === 'term') {
      const sel = document.createElement('select');
      sel.className = 'h-select';
      const root = this.dbdefs?.vocabRoot?.(this.row.dty) || 0;
      const opts = root ? this.dbdefs.termTree(root, { flat: true }) : [];
      const blank = document.createElement('option');
      blank.value = '';
      blank.textContent = $HR('— select —');
      sel.append(blank);
      for (const term of opts) {
        if (!term || term.internalid === root) continue;
        const o = document.createElement('option');
        o.value = String(term.internalid);
        o.textContent = term.term;
        sel.append(o);
      }
      sel.value = current;
      sel.addEventListener('change', () => set(sel.value));
      return sel;
    }

    // a linked record, picked by title (one per value line; + adds alternatives)
    if (input === 'linkedrecord') {
      if (!this.apiClient) {
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'h-input';
        inp.placeholder = $HR('record id');
        inp.value = current;
        inp.addEventListener('input', () => set(inp.value.trim()));
        return inp;
      }
      const host = document.createElement('div');
      host.className = 'h-fbitem-value-widget';
      // one source for all lines: search by title or ID, a typed / pasted ID list (plan 03a);
      // the picker of a line leaves out the records of the other lines
      const source = this._recordSource();
      const selected = /^\d+$/.test(String(current)) ? Number(current) : null;
      const widget = createHInput('enum', host, {
        suppressLabel: true,
        source: this._lineSource(source, index),
        value: selected,
        multiple: false,
        numeric: false,
        emptyLabel: $HR('— select record —'),
        actions: this._browseRecords
          ? [{ id: 'browse', icon: 'fa-table', title: 'Browse', run: () => void this._browse() }] : undefined
      });
      host.addEventListener('h-input-change', () => {
        const value = widget.getValue();
        // the item "Add N records" of an ID list: all of them, in place of this line
        if (/,/.test(String(value ?? ''))) this._addRecords(String(value).split(','), index);
        // a record already in the list is not added again: the line keeps its value
        else if (value != null && this._usedByOtherLines(index).has(String(value))) {
          const kept = String(this.row.values[index] ?? '');
          widget.setValue(/^\d+$/.test(kept) ? Number(kept) : null);
        }
        else set(value == null ? '' : String(value));
      });
      this._valueWidgets.push(widget);
      // a saved condition: its title once known (one request for all lines, _loadLabels)
      if (selected) {
        if (source.labelFor(selected)) widget.setValue(selected);
        else this._pendingLabels?.push([widget, selected]);
      }
      return host;
    }

    if (input === 'bool') {
      const sel = document.createElement('select');
      sel.className = 'h-select';
      for (const [v, label] of [['', '—'], ['1', $HR('yes')], ['0', $HR('no')]]) {
        const o = document.createElement('option');
        o.value = v; o.textContent = label; sel.append(o);
      }
      sel.value = current;
      sel.addEventListener('change', () => set(sel.value));
      return sel;
    }

    if (input === 'record') {
      const wrap = document.createElement('span');
      wrap.className = 'h-fbitem-record';
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'h-input';
      inp.placeholder = $HR('record id(s)');
      inp.value = current;
      inp.addEventListener('input', () => set(inp.value));
      const pick = mkbtn($HR('Pick…'), 'h-btn h-btn-small', null);
      pick.disabled = true;
      pick.title = $HR('Record picker — coming soon');
      wrap.append(inp, pick);
      return wrap;
    }

    if (input === 'wkt') {
      const host = document.createElement('div');
      host.className = 'h-fbitem-value-widget';
      const widget = createHInput('geo', host, {
        suppressLabel: true,
        value: this.row.geoExtent || current,
        selectExtent: this.selectExtent
      });
      host.addEventListener('h-input-change', () => {
        const value = widget.getValue();
        // an extent is kept (and composed) as {west,south,east,north}, rounded
        // to a precision that suits its size; the WKT copy only marks the row as filled
        const extent = isExtent(value) ? roundExtent(value) : null;
        if (extent) widget.setValue(extent);
        this.row.geoExtent = extent;
        set(extent ? extentToWkt(extent) : String(value ?? ''));
      });
      this._valueWidgets.push(widget);
      return host;
    }

    const inp = document.createElement('input');
    inp.className = 'h-input';
    inp.type = input === 'number' ? 'number' : 'text';
    if (input === 'date') inp.placeholder = placeholder || 'YYYY-MM-DD';
    else if (placeholder) inp.placeholder = placeholder;
    inp.value = current;
    inp.addEventListener('input', () => set(inp.value));
    return inp;
  }

  /**
   * Notify the owning builder of the row's current model.
   *
   * @private
   * @returns {void}
   */
  _emit() {
    this._onChange({ row: this.getRowModel() });
  }

  /**
   * Clear the row's DOM.
   *
   * @returns {Promise<void>}
   */
  async destroy() {
    for (const widget of this._valueWidgets) await widget.destroy();
    this._valueWidgets = [];
    this.container?.replaceChildren();
    this.container?.classList.remove('h-fbitem');
    await super.destroy();
  }
}

/** Flatten a vocabulary tree to HInput term options `{id, label, depth}`. */
function flattenTerms(root) {
  if (!root) return [];
  const result = [];
  const visit = (term, depth) => {
    result.push({ id: term.internalid, label: term.term, code: term.code, depth });
    for (const child of term.children || []) visit(child, depth + 1);
  };
  visit(root, 0);
  return result;
}

/** Build a labeled button with an optional click handler. */
function mkbtn(text, className, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = text;
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

/** Build one value row's container element. */
function valRow() {
  const d = document.createElement('div');
  d.className = 'h-fbitem-valrow';
  return d;
}

/** Empty cell in the "Ask the user" column (keeps the value controls aligned). */
function askSlot() {
  const s = document.createElement('span');
  s.className = 'h-fbitem-askslot';
  return s;
}

/** Build the fixed-width conjunction-prefix slot element. */
function conjSlot() {
  const s = document.createElement('span');
  s.className = 'h-fbitem-conjslot';
  return s;
}

/** Build a small native dropdown for fixed metadata choices. */
function choiceControl(choices, current, onChange) {
  const select = document.createElement('select');
  select.className = 'h-select';
  for (const [value, label] of choices) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = $HR(label);
    select.append(option);
  }
  select.value = current;
  select.addEventListener('change', () => onChange(select.value));
  return select;
}
