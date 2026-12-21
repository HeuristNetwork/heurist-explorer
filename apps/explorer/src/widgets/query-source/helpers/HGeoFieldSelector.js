/**
 * @file HGeoFieldSelector.js
 * @brief The popup *Geographic fields* of a Query Source (2-1161): the geographic fields of the records and, with
 *        *Network on map* (plan 27q4 §24), the transition and end places, their connection and the symbology by role —
 *        the fields of the Animation and styles form of a story map (storyMapStyles.js) without the animation; plus the
 *        output mode and the viewport / zoom options.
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
import { HEditForm } from '#shared/widgets/edit-form/HEditForm.js';
import { activeNetwork } from '#shared/widgets/storymap/networkSettings.js';
import { NETWORK_NOTE, networkFormValues, networkFromValues, storyStylesFields } from '#shared/widgets/storymap/storyMapStyles.js';
import { $HR, HMsg } from '#shared/ui';
import { storyStylesSpecials } from '../../../tools/storymap/storyStylesEditors.js';
import { normalizeFieldDescriptors } from './fieldPathUtils.js';
import { DefaultFieldsBlock, missingOwnFields } from './DefaultFieldsBlock.js';
import { hintsShown } from './helperHints.js';
import './QuerySourceHelpers.css';

const RT_PLACE = '3-1009';
const DT_GEO_OBJECT = '2-28';
const NO_TYPE = 'The query has no record type: its fields cannot be listed';

/** Hints of the options under the form (plan 43). */
const FEATURES_HINT = 'Off: all places of a record are one object on the map. On: each linked place is a separate object, its popup shows how it is linked, and thematic maps can use the fields of the linked record.';
const EXTENT_HINT = 'Only the records in the visible part of the map are loaded, again after each move or zoom. Use it for very large results. The zoom limits say at which zoom levels the layer is shown.';

/** Geographic fields, network on the map and viewport / zoom options of a Query Source. */
export class HGeoFieldSelector extends HBaseWidget {
  /**
   * @param {object} options
   * @param {object} options.dbdefs HDbDefs (required).
   * @param {boolean} [options.viewportOptions=true] *Load dynamically by map extent* and the zoom inputs (the record
   *        editor has them as fields).
   * @param {boolean} [options.networkAvailable=true] False: the record type has no field for the network settings, so
   *        *Network on map* is shown disabled.
   * @param {function(object|null, object): Promise<object|null>} [options.editSymbology] Symbology editor.
   * @param {object} [options.services] Services of HEditForm.
   * @param {*} [options.query] Query of the source (the records of the thematic maps).
   * @param {string[]} [options.defaults] Default codes of the configuration for this query (plan 43).
   */
  constructor({ dbdefs, viewportOptions = true, networkAvailable = true, editSymbology = null, services = null, query = null,
    defaults = [] } = {}) {
    super();
    if (!dbdefs) throw new TypeError('HGeoFieldSelector requires dbdefs');
    this.dbdefs = dbdefs;
    this.viewportOptions = viewportOptions !== false;
    this.networkAvailable = networkAvailable !== false;
    this.editSymbology = editSymbology;
    this.services = services;
    this.query = query;
    this.recordTypeId = null;
    this.form = null;
    this.profile = { geoFields: [], network: null };
    this.defaultFields = new DefaultFieldsBlock({
      dbdefs, kind: 'geo', defaults, onUse: (codes) => this._useOwnFields(codes)
    });
    this.networkOn = false;
    this.mapOptions = { dynamicRequests: false, minZoom: null, maxZoom: null, geoOutputMode: 'records' };
  }

  /**
   * @param {number} recordTypeId Record type of the query.
   * @returns {HGeoFieldSelector} this, for chaining.
   */
  setRecordType(recordTypeId) {
    this.recordTypeId = Number(recordTypeId) || null;
    return this;
  }

  /**
   * Set the profile; before render().
   *
   * @param {object} [profile] Map presentation profile (`geoFields`, `network`, `dynamicRequests`, `minZoom`, `maxZoom`, `geoOutputMode`).
   * @returns {HGeoFieldSelector} this, for chaining.
   */
  setMapProfile(profile = {}) {
    this.profile = {
      geoFields: normalizeFieldDescriptors(profile.geoFields || [], this.dbdefs).map((item) => item.field),
      network: profile.network ?? null
    };
    this.networkOn = this.networkAvailable && activeNetwork(this.profile.network) !== null;
    const shown = this.defaultFields.open(this.profile.geoFields);
    if (!this.networkOn) this.profile.geoFields = shown;
    this.mapOptions = {
      dynamicRequests: profile.dynamicRequests === true,
      minZoom: finiteOrNull(profile.minZoom),
      maxZoom: finiteOrNull(profile.maxZoom),
      geoOutputMode: profile.geoOutputMode === 'features' ? 'features' : 'records'
    };
    return this;
  }

  /** @returns {object} The current map presentation profile (`geoFields`, `network` and the viewport / zoom options). */
  getMapProfile() {
    const values = this.form ? this.form.getValues() : networkFormValues(this.profile.geoFields, this.profile.network);
    const selected = [values.begin ?? []].flat().map(String).filter(Boolean);
    return {
      // with a network empty begin places are every own place, not the defaults
      geoFields: this.networkOn ? selected : this.defaultFields.result(selected),
      // without a field for them the stored settings stay as they are
      network: this.networkAvailable ? networkFromValues(values, this.networkOn) : this.profile.network,
      ...this.mapOptions
    };
  }

  /** @returns {string} Hint of the dialog (plan 43). */
  get hint() {
    return 'The places of the selected fields are shown on the Map: geographic fields of the records themselves, or of linked records, such as the birth place of a person.';
  }

  /** The hints of the form and of the options, with the hint of the dialog. */
  setHintsShown(on) {
    this.form?.setFieldHelpVisible(on);
    for (const hint of this._optionHints || []) hint.hidden = !on;
  }

  /** @returns {Array<object>} Controls of the dialog header: *Network on map*. */
  headerButtons() {
    return [{
      checkbox: true,
      label: 'Network on map',
      title: this.networkAvailable
        ? 'Connect the places of each record: transition and end places, lines and arrows'
        : 'Add the field Animation and Styles (2-1090) to the record type Query Data Source to use the network',
      checked: this.networkOn,
      disabled: !this.networkAvailable,
      onChange: (on) => this.setNetworkOn(on)
    }];
  }

  /**
   * Show the fields of the network, or only the begin places. The values stay while the dialog is open.
   *
   * @param {boolean} on
   * @returns {void}
   */
  setNetworkOn(on) {
    const kept = this.networkOn ? [] : this.getMapProfile().geoFields;
    this.networkOn = on === true && this.networkAvailable;
    // the stored defaults become begin places: an empty list has another meaning in a network
    if (this.networkOn && kept.length) this.form?.fields.get('begin')?.setValue(kept);
    this.form?.setShowOptional(this.networkOn);
    this._syncOptions();
  }

  /** @returns {HGeoFieldSelector} this, for chaining. */
  render() {
    if (!this.container) throw new Error('HGeoFieldSelector must be attached before render');
    this.container.className = 'h-qse-helper h-qse-geo-form';
    this.container.replaceChildren();

    this._note = document.createElement('div');
    this._note.className = 'h-muted h-qse-geo-note';
    this._note.textContent = $HR(NETWORK_NOTE);
    const toolbar = document.createElement('div');
    toolbar.className = 'h-qse-helper-toolbar';
    const auto = document.createElement('button');
    auto.type = 'button';
    auto.className = 'h-btn h-btn-small';
    auto.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i> ' + $HR('Auto select Place→Location');
    auto.title = $HR('Find a link to Place and select its Location field');
    auto.addEventListener('click', () => this._autoSelectPlaceLocation());
    toolbar.append(auto);

    const body = document.createElement('div');
    this.container.append(toolbar, this._note, this.defaultFields.render(this.recordTypeId), body);
    this.form = new HEditForm().attach(body, {
      ...(this.services || {}),
      dbdefs: this.services?.dbdefs || this.dbdefs,
      form: { format: 'heurist-edit-form/1', groups: [{ id: 'network', type: 'group', children: storyStylesFields() }] },
      values: networkFormValues(this.profile.geoFields, this.profile.network),
      labelPos: 'inline',
      allowHidden: false,
      showOptional: this.networkOn,
      keepOptional: true,
      onChange: () => this._syncDefaults(),
      specialEditors: storyStylesSpecials({
        dbdefs: this.dbdefs, rectypeId: () => this.recordTypeId, editSymbology: this.editSymbology,
        query: () => this.query, noType: NO_TYPE
      })
    });
    this.form.render();
    this._renderOptions();
    this._syncOptions();
    this.setHintsShown(hintsShown());
    this.state = 'rendered';
    return this;
  }

  /** @private The output mode, loading by extent and the zoom limits under the form. */
  _renderOptions() {
    const box = document.createElement('div');
    box.className = 'h-qse-helper-options h-qse-geo-options';
    this._features = checkbox($HR('Individual Linked Map Features'));
    this._dynamic = checkbox($HR('Load dynamically by map extent'));
    this._min = numberInput(0, 22);
    this._max = numberInput(0, 22);
    const featureRow = document.createElement('div');
    featureRow.className = 'h-qse-helper-option-row';
    featureRow.append(this._features.wrap);
    const dynamicRow = document.createElement('div');
    dynamicRow.className = 'h-qse-helper-option-row';
    dynamicRow.append(
      this._dynamic.wrap,
      labelled($HR('Minimum zoom'), this._min),
      labelled($HR('Maximum zoom'), this._max)
    );
    dynamicRow.hidden = !this.viewportOptions;
    const hints = [FEATURES_HINT, EXTENT_HINT].map((text) => {
      const hint = document.createElement('div');
      hint.className = 'h-qse-option-hint h-muted';
      hint.textContent = $HR(text);
      return hint;
    });
    this._optionHints = this.viewportOptions ? hints : hints.slice(0, 1);
    box.append(featureRow, hints[0], dynamicRow, ...(this.viewportOptions ? [hints[1]] : []));
    this.container.append(box);
    this._features.input.checked = this.mapOptions.geoOutputMode === 'features';
    this._dynamic.input.checked = this.mapOptions.dynamicRequests;
    this._min.value = this.mapOptions.minZoom ?? '';
    this._max.value = this.mapOptions.maxZoom ?? '';
    for (const input of [this._features.input, this._dynamic.input, this._min, this._max]) {
      input.addEventListener('change', () => this._readOptions());
    }
  }

  _readOptions() {
    this.mapOptions = {
      dynamicRequests: this._dynamic.input.checked,
      minZoom: finiteOrNull(this._min.value),
      maxZoom: finiteOrNull(this._max.value),
      geoOutputMode: this._features.input.checked ? 'features' : 'records'
    };
  }

  /** @private The default fields of linked records are shown while nothing is selected, without a network. */
  _syncDefaults() {
    if (this.form) this.defaultFields.show(!this._selected().length && !this.networkOn);
  }

  /** @private @returns {string[]} The selected (begin) fields of the form. */
  _selected() {
    return [this.form?.getValues().begin ?? []].flat().map(String).filter(Boolean);
  }

  /** @private *Use own fields*: added to the selected ones. */
  _useOwnFields(codes) {
    const selected = this._selected();
    const missing = missingOwnFields(codes, selected);
    if (missing.length) this.form?.fields.get('begin')?.setValue([...selected, ...missing]);
  }

  /** @private The note and the extent option follow *Network on map* (a network needs every place of a record). */
  _syncOptions() {
    this._syncDefaults();
    if (!this._dynamic) return;
    this._note.hidden = !this.networkOn;
    this._dynamic.input.disabled = this.networkOn;
    this._dynamic.wrap.title = this.networkOn ? $HR('Not used with the network on map: it needs all places of a record') : '';
  }

  _autoSelectPlaceLocation() {
    const rootRty = Number(this.recordTypeId);
    const placeRty = Number(this.dbdefs.localId?.('rty', RT_PLACE));
    const geoDty = Number(this.dbdefs.localId?.('dty', DT_GEO_OBJECT));
    if (!(rootRty > 0) || !(placeRty > 0) || !(geoDty > 0)) {
      HMsg.showMsgFlash?.($HR('Place or Location definition is not available in this database'));
      return;
    }

    let code = '';
    if (rootRty === placeRty) {
      code = `${rootRty}:${geoDty}`;
    } else {
      const pointer = this.dbdefs.fields(rootRty).find((field) => {
        if (!['resource', 'relmarker'].includes(field.type)) return false;
        const targets = this.dbdefs.fieldGlobal(field.id)?.targetTypes || [];
        return targets.map(Number).includes(placeRty);
      });
      // a pointer is followed with lt, a relationship with r (either direction)
      if (pointer) code = `${rootRty}:${pointer.type === 'relmarker' ? 'r' : 'lt'}${pointer.id}:${placeRty}:${geoDty}`;
    }

    if (!code) {
      HMsg.showMsgFlash?.($HR('No Place link was found in this query record type'));
      return;
    }
    const codes = this.getMapProfile().geoFields;
    if (!codes.includes(code)) this.form?.fields.get('begin')?.setValue([...codes, code]);
  }

  /** Tear down the form and the widget itself. */
  async destroy() {
    await this.form?.destroy();
    this.form = null;
    await super.destroy();
  }
}

function finiteOrNull(value) { const n = Number(value); return value === '' || value == null || !Number.isFinite(n) ? null : n; }
function numberInput(min, max) { const i = document.createElement('input'); i.type = 'number'; i.className = 'h-input h-qse-zoom'; i.min = String(min); i.max = String(max); return i; }
function labelled(text, input) { const l = document.createElement('label'); l.className = 'h-qse-option'; l.append(document.createTextNode(text + ' '), input); return l; }
function checkbox(text) { const wrap = document.createElement('label'); wrap.className = 'h-qse-option'; const input = document.createElement('input'); input.type = 'checkbox'; wrap.append(input, document.createTextNode(' ' + text)); return { wrap, input }; }
