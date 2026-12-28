/**
 * @file StoryPlacesEditor.js
 * @brief Story places editor (plan 27q5): the begin, transition and end places of the story elements in one full screen
 *        dialog — on the left the element, its places in three lists (drag to reorder or to another list, + / −, palette and thematic map
 *        per role), the context (the whole story, neighbour places by geometry type), Connect and Animation (with a
 *        playback of the element's animation); on the right a Map in drawing mode for
 *        the selected place, with the other places of the element around it. Everything stays in memory until Save:
 *        new Place records, changed locations, order, removed values, the element's own styles (field 2-1090).
 *
 *   const editor = new StoryPlacesEditor({ apiClient, dbdefs, service, settings, story, mountMap });
 *   const { saved, elementId } = await editor.open(elementId);   // resolves when it is closed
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

import wellknown from 'wellknown';
import { $HR, HMsg } from '#shared/ui';
import { RecordEditClient } from '#shared/data/RecordEditClient.js';
import { HValueCombo } from '#shared/widgets/picker/HValueCombo.js';
import { HValuePicker } from '#shared/widgets/picker/HValuePicker.js';
import { createHInput } from '#shared/widgets/form/inputs/createHInput.js';
import {
  confirmLeave, createSourceHeader, openFullScreenHost, togglePresentationList
} from '#shared/widgets/presentation/presentationShell.js';
import { PATH_ROLES, elementFeatures, featureBounds, storyPlaceFields } from '#shared/widgets/storymap/storyMapModel.js';
import { ELEMENT_MAP_FIELD, effectiveMap, elementMapSettings } from '#shared/widgets/storymap/storyMapPatterns.js';
import { ANIMATION_TERMS, CONNECT_TERMS, elementStylesValue } from '#shared/widgets/storymap/storyMapStyles.js';
import { DEFAULT_ELEMENT_STYLE, STORY_STYLE, StoryMapBinding, roleStyle, turnedArrows } from '#shared/widgets/storymap/storyMapBinding.js';
import './StoryPlacesEditor.css';

/** Captions of the roles: the lists and the names of new Place records. */
const ROLE_LABELS = Object.freeze({ begin: 'Begin', transition: 'Transition', end: 'End' });
const ROLE_NAMES = Object.freeze({ begin: 'Begin', transition: 'Path', end: 'End' });

/** Most neighbour places read. */
const NEIGHBOURS_LIMIT = 500;

/** The geometry types of the neighbour places selector (review 4, 2026-12-22): the places of one type are shown. */
const NEIGHBOUR_TYPES = Object.freeze({
  point: ['Point', 'MultiPoint'], line: ['LineString', 'MultiLineString'], polygon: ['Polygon', 'MultiPolygon']
});
const NEIGHBOUR_TERMS = Object.freeze([
  { id: 'point', label: 'Points' }, { id: 'line', label: 'Polylines' }, { id: 'polygon', label: 'Polygons' }
]);

/** The last picture of a played animation stays this long (ms) before the places come back. */
const PLAY_END_PAUSE = 1000;

/** @returns {Promise<void>} After `ms`, or at once when the signal is aborted. */
function pause(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener?.('abort', () => {
      clearTimeout(timer);
      resolve();
    }, { once: true });
  });
}

/** Longest title of a place in a list (the rest in its tip). */
const TITLE_LENGTH = 40;

/** Concept code of Place (neighbour places of an element with geo fields only). */
const PLACE_TYPE = '3-1009';

/** @returns {HTMLElement} */
function element(tag, className = '', parent = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  parent?.append(node);
  return node;
}

/** An icon button of the panel. */
function iconButton(icon, title, run, parent = null) {
  const button = element('button', 'h-btn h-btn-small h-btn-icon', parent);
  button.type = 'button';
  button.title = $HR(title);
  button.setAttribute('aria-label', $HR(title));
  element('i', `fa-solid ${icon}`, button).setAttribute('aria-hidden', 'true');
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    void run(button);
  });
  return button;
}

/** The record id of a pointer value (`"96"` or `{id}`). */
function pointerId(value) {
  const id = Number(value && typeof value === 'object' ? (value.id ?? value.value ?? value.rec_ID) : value);
  return Number.isInteger(id) && id > 0 ? id : 0;
}

/** The WKT of a geo value (`{geo: {type, wkt}}`, `{wkt}` or text). */
function geoWkt(value) {
  if (value && typeof value === 'object') return String(value.geo?.wkt ?? value.wkt ?? '').trim();
  return String(value ?? '').trim();
}

/** The GeoJSON geometry of a WKT, null when it can not be read. */
function wktGeometry(wkt) {
  if (!wkt) return null;
  try {
    return wellknown.parse(wkt) || null;
  } catch {
    return null;
  }
}

/** A drawing of the Map (`{wkt, geojson}`) as a geometry. */
function drawingGeometry(drawing) {
  const value = drawing?.geojson;
  if (!value) return null;
  if (value.type === 'Feature') return value.geometry || null;
  if (value.type === 'FeatureCollection') {
    const geometries = (value.features || []).map((feature) => feature.geometry).filter(Boolean);
    return geometries.length === 1 ? geometries[0] : { type: 'GeometryCollection', geometries };
  }
  return value;
}

/** A title without formatting tags. */
const plainTitle = (text) => String(text ?? '').replace(/<[^>]*>/g, '').trim();

/** A title shortened for a list. */
function shortTitle(text) {
  const plain = plainTitle(text);
  return plain.length > TITLE_LENGTH ? `${plain.slice(0, TITLE_LENGTH - 1)}…` : plain;
}

/** An inline GeoJSON source of features. */
const inline = (features) => ({ type: 'inline-geojson', data: { type: 'FeatureCollection', features } });

/**
 * The places of story elements as features of their records (`placeRecords` of StoryMapService; the own geometry of an
 * element: the element itself). A place used by several elements once; large ones first, so the small ones stay above.
 *
 * @param {Array<object>} elements Elements of the story.
 * @returns {Array<object>} Features with `rec_ID`, `rec_Title`, `rec_RecTypeID`.
 */
export function storyPlaceFeatures(elements) {
  const found = new Map();
  const add = (geometry, record) => {
    const key = `${record.id}:${JSON.stringify(geometry)}`;
    if (!geometry || found.has(key)) return;
    const bounds = featureBounds([{ geometry }]);
    found.set(key, {
      size: bounds ? (bounds.east - bounds.west) * (bounds.north - bounds.south) : 0,
      feature: { type: 'Feature', id: `story-${found.size + 1}`, geometry, properties: {
        rec_ID: record.id, rec_Title: plainTitle(record.title), rec_RecTypeID: record.rectype || null } }
    });
  };
  for (const item of elements) {
    const own = { id: Number(item.id), title: item.title, rectype: item.rectype };
    const before = found.size;
    let places = 0;
    for (const role of PATH_ROLES) {
      (item.places?.[role] || []).forEach((geometry, index) => {
        places++;
        add(geometry, item.placeRecords?.[role]?.[index] || own);
      });
    }
    if (!places && found.size === before) for (const geometry of item.geo || []) add(geometry, own);
  }
  return [...found.values()].sort((a, b) => b.size - a.size).map((entry) => entry.feature);
}

/** The story places editor (one per opening). */
export class StoryPlacesEditor {
  /**
   * @param {object} options
   * @param {object} options.apiClient API client of Explorer (writes).
   * @param {object} options.dbdefs HDbDefs.
   * @param {import('#shared/widgets/storymap/storyMapService.js').StoryMapService} options.service Reads of the story.
   * @param {object} options.settings Normalised settings of the story map (applied now).
   * @param {{source: object, elements: Array<object>}} options.story The story shown (HStoryMap).
   * @param {function(HTMLElement): Promise<object>} options.mountMap Mount the Map (drawing mode); its public API.
   * @param {function(number): Promise<{saved: boolean}>} [options.editRecord] Explorer's record editor (the pen).
   * @param {function(object|null, object): Promise<object|null>} [options.editSymbology] Symbology editor (palette).
   */
  constructor({ apiClient, dbdefs, service, settings, story, mountMap, editRecord = null, editSymbology = null }) {
    this.apiClient = apiClient;
    this.dbdefs = dbdefs;
    this.service = service;
    this.settings = settings;
    this.story = story;
    this.mountMap = mountMap;
    this.editRecord = editRecord;
    this.editSymbology = editSymbology;
    this.client = new RecordEditClient({ apiClient });
    // the elements read: id → state (their changes stay while another element is shown)
    this.states = new Map();
    this.state = null;
    this.current = null;
    this.layers = { element: null, storyLines: null, storyPlaces: null, neighbours: null };
    // the features of the neighbour places by record id, those of the whole story by feature id
    this.neighbours = new Map();
    this.storyPlaces = new Map();
    this.showStory = false;
    // the geometry type of the neighbour places shown (null: none)
    this.neighbourType = null;
    // the playback of the element's animation (review 4): its binding over the map, whether it runs
    this.player = null;
    this._playing = null;
    this.saved = false;
    this._keys = 0;
    this._turn = 0;
    this._elementTurn = 0;
    this._storyTurn = 0;
    this._neighboursTurn = 0;
  }

  /**
   * Open the editor on a story element.
   *
   * @param {number} elementId
   * @returns {Promise<{saved: boolean, elementId: number}>} When it is closed: whether something was saved, the element
   *          shown last.
   */
  async open(elementId) {
    this.closed = new Promise((resolve) => { this._resolve = resolve; });
    this._render();
    try {
      this.map = await this.mountMap(this.mapHost);
      this._listen();
      await this.map.beginDrawing({ mode: 'full', allowMultiple: false, hostActions: true, editOnLoad: true });
      await this._selectElement(Number(elementId));
    } catch (error) {
      HMsg.showMsgErr?.(`${$HR('The places editor could not be opened')}: ${error?.message || error}`);
      await this._destroy();
    }
    return this.closed;
  }

  /**
   * Close (Save | Discard | Cancel first when something is not saved).
   *
   * @returns {Promise<boolean>} False when the user stays.
   */
  async close() {
    await this._capture();
    const ok = await confirmLeave({ dirty: this._dirty(), save: () => this.save(), message: 'The places have been changed. Save changes?' });
    if (!ok) return false;
    await this._destroy();
    return true;
  }

  // ------------------------------------------------------------------ layout

  /** @private The dialog: header, the panel on the left, the map. */
  _render() {
    this.host = openFullScreenHost('h-storyplaces-host');
    this.header = createSourceHeader({ title: $HR('Story places editor'), closeTitle: 'Close the places editor', onClose: () => void this.close() });
    const body = element('div', 'h-storyplaces-body');
    this.panel = element('div', 'h-storyplaces-panel h-compact', body);
    this.mapHost = element('div', 'h-storyplaces-map', body);
    this.host.append(this.header.element, body);

    // the story element: Go to as in the toolbar of the story, the pen opens its record
    const top = element('div', 'h-storyplaces-element', this.panel);
    const comboHost = element('div', 'h-storyplaces-combo', top);
    this.combo = new HValueCombo().attach(comboHost, {
      source: {
        load: async () => {
          const items = (this.story?.elements || []).map((item) => ({ value: Number(item.id), label: this._elementLabel(item) }));
          return { items, total: items.length, complete: true };
        },
        labelFor: (value) => {
          const item = (this.story?.elements || []).find((entry) => Number(entry.id) === Number(value));
          return item ? this._elementLabel(item) : '';
        }
      },
      emptyLabel: $HR('Story element'),
      placeholder: $HR('Story element'),
      onChange: (value) => {
        if (value != null && Number(value) !== this.state?.id) void this._selectElement(Number(value));
      }
    }).render();
    this.penButton = iconButton('fa-pen', 'Edit the record of the story element', () => this._editElement(), top);
    this.penButton.hidden = typeof this.editRecord !== 'function';

    this.listsHost = element('div', 'h-storyplaces-lists', this.panel);

    // the context: the whole story, the neighbour places (review 4: above Connect and Animation)
    const context = element('div', 'h-storyplaces-context', this.panel);
    // its title (review 5, 2026-12-22), as the titles of the lists
    const contextHead = element('div', 'h-storyplaces-role-head', context);
    element('span', 'h-storyplaces-role-title h-i18n', contextHead).textContent = $HR('Find places from context');
    const checks = element('div', 'h-storyplaces-checks', context);
    const wholeLabel = element('label', 'h-storyplaces-check', checks);
    this.wholeStory = element('input', '', wholeLabel);
    this.wholeStory.type = 'checkbox';
    element('span', 'h-i18n', wholeLabel).textContent = $HR('The whole story');
    wholeLabel.title = $HR('The places of all story elements in grey');
    this.wholeStory.addEventListener('change', () => {
      this.showStory = this.wholeStory.checked;
      void this._drawStory();
    });
    // the neighbour places of a geometry type (review 4: a selector, was a checkbox of points) and the refresh
    this.neighboursInput = this._enumInput('Neighbour places', NEIGHBOUR_TERMS, (value) => void this._setNeighbourType(value), {
      parent: context, emptyLabel: 'None', title: 'The places in the current extent of the map (at most 500)'
    });
    this.neighboursRefresh = iconButton('fa-arrows-rotate', 'Read the neighbour places in the current extent again',
      () => this._readNeighbours(), this.neighboursInput.row);
    this.neighboursRefresh.disabled = true;
    this.neighboursNote = element('div', 'h-storyplaces-note', context);
    // the neighbour places as a list: the picked one is selected on the map
    this.neighboursList = element('div', 'h-storyplaces-neighbours', context);
    this.neighboursList.hidden = true;
    this.neighboursPicker = new HValuePicker().attach(this.neighboursList, {
      source: {
        load: async () => {
          const items = this._neighbourItems();
          return { items, total: items.length, complete: true };
        }
      },
      filterThreshold: 10,
      maxRows: NEIGHBOURS_LIMIT,
      onPick: (item) => void this._pickNeighbour(item.value),
      // a double click: the place in the centre of the map (review 4)
      onActivate: (item) => void this._centreNeighbour(item.value)
    }).render();

    // Connect the places and Animation: the element's own (empty = as the story map); ▶ plays the animation
    this.stylesHost = element('div', 'h-storyplaces-styles', this.panel);
    this.connectInput = this._enumInput('Connect the places', CONNECT_TERMS, (value) => this._setOwn('connect', value));
    this.animationInput = this._enumInput('Animation', ANIMATION_TERMS, (value) => this._setOwn('animation', value));
    this.playButton = iconButton('fa-play', 'Play the animation of this story element', () => this._togglePlay(), this.animationInput.row);
    this.durationInput = this._durationInput();

    const footer = element('div', 'h-storyplaces-footer', this.panel);
    this.saveButton = element('button', 'h-btn h-btn-primary', footer);
    this.saveButton.type = 'button';
    this.saveButton.textContent = $HR('Save');
    this.saveButton.addEventListener('click', () => void this.save());
    const closeButton = element('button', 'h-btn', footer);
    closeButton.type = 'button';
    closeButton.textContent = $HR('Close');
    closeButton.addEventListener('click', () => void this.close());
  }

  /** @private A select of the panel (createHInput enum, plan 27q5 §6: no new inputs). */
  _enumInput(label, terms, onChange, { parent = this.stylesHost, emptyLabel = '(as the story map)', title = '' } = {}) {
    const row = element('div', 'h-storyplaces-style-row', parent);
    if (title) row.title = $HR(title);
    element('span', 'h-storyplaces-style-label h-i18n', row).textContent = $HR(label);
    const host = element('div', 'h-storyplaces-style-input', row);
    const input = createHInput('enum', host, {
      suppressLabel: true,
      multiple: false,
      numeric: false,
      emptyLabel: $HR(emptyLabel),
      terms: terms.map((term) => ({ id: term.id, label: $HR(term.label), depth: 1 }))
    });
    host.addEventListener('h-input-change', () => {
      if (this._syncing) return;
      onChange([input.getValue()].flat()[0] ?? null);
    });
    return { row, input };
  }

  /**
   * @private Animation duration of the element (review 5, 2026-12-22): createHInput integer, as the field of the
   * Animation and Styles form (0–20000 ms); empty = as the story map.
   */
  _durationInput() {
    const row = element('div', 'h-storyplaces-style-row', this.stylesHost);
    element('span', 'h-storyplaces-style-label h-i18n', row).textContent = $HR('Animation duration (ms)');
    const host = element('div', 'h-storyplaces-style-input', row);
    const input = createHInput('integer', host, { suppressLabel: true, integer: true });
    const control = host.querySelector('input');
    if (control) {
      control.placeholder = $HR('(as the story map)');
      control.min = '0';
      control.max = '20000';
      control.step = '100';
    }
    host.addEventListener('h-input-change', () => {
      if (this._syncing) return;
      const value = Number(input.getValue());
      this._setOwn('duration', input.getValue() == null || !Number.isFinite(value) ? null : Math.min(20000, Math.max(0, Math.round(value))));
    });
    return { row, input };
  }

  /** @private The map events: a click on a place of the element selects it, the popup actions, drawing changes. */
  _listen() {
    this.map.addEventListener('heurist-map-feature-click', (event) => {
      const detail = event.detail || {};
      // a click stops the playback (as Play of the story)
      if (this._playing) {
        void this._stopPlay();
        return;
      }
      // the feature of the popup opened next (its action gives the record only)
      this._clicked = detail;
      if (detail.layerId === this.layers.element?.id) {
        const key = this._featureKeys?.get(String(detail.featureId));
        const item = key && this._items().find((entry) => entry.key === key);
        if (item) void this._selectItem(item);
      }
    });
    this.map.addEventListener('heurist-map-selection-changed', (event) => this._syncNeighbour(event.detail?.selection));
    this.map.addEventListener('heurist-map-popup-action', (event) => void this._usePlace(event.detail || {}));
    // a shape drawn, edited (Save of the edit toolbar) or deleted: the line and the lists follow
    this.map.addEventListener('heurist-map-drawing-changed', (event) => {
      if (this._loading || this._playing || !['created', 'edited', 'deleted', 'cleared'].includes(event.detail?.reason)) return;
      void this._capture().then(() => this._drawElement());
    });
  }

  // ------------------------------------------------------------------ elements

  /** @private The label of an element in the selector: its title, a dot when it has unsaved changes. */
  _elementLabel(item) {
    const title = String(item.title || `#${item.id}`).replace(/<[^>]*>/g, '');
    return this.states.get(Number(item.id))?.dirty ? `● ${title}` : title;
  }

  /** @private Show an element: read it when it was not read, its places in the lists, the first begin place selected. */
  async _selectElement(id) {
    await this._stopPlay({ restore: false });
    await this._capture();
    const turn = ++this._turn;
    let state = this.states.get(id);
    if (!state) {
      this.host.classList.add('h-storyplaces-loading');
      try {
        state = await this._loadState(id);
      } catch (error) {
        HMsg.showMsgErr?.(`${$HR('The story element could not be read')}: ${error?.message || error}`);
        return;
      } finally {
        this.host?.classList.remove('h-storyplaces-loading');
      }
      if (!this.host) return;
      this.states.set(id, state);
    }
    if (turn !== this._turn) return;
    this.state = state;
    this.current = null;
    this.combo.setValue(id);
    this.header.setTitle(`${$HR('Story places editor')}: ${String(state.title).replace(/<[^>]*>/g, '')}`);
    this._syncStyles();
    this._setPopupActions();
    this._renderLists();
    const first = PATH_ROLES.map((role) => state.roles[role][0]).find(Boolean) || null;
    await this._selectItem(first, { force: true });
    await this._drawStory();
    await this._fitElement();
  }

  /** @private Read an element and its places (`/records`, the Place records of its pointer fields at once). */
  async _loadState(id) {
    const answer = await this.service.get('/records', { q: `ids:${id}`, fields: '_all', limit: 1 });
    const record = answer?.records?.[0];
    if (!record) throw new Error($HR('Record not found'));
    const rectype = Number(record.rec_RecTypeID) || 0;
    const details = record.details || {};
    const ownField = this._ownField(rectype);
    const own = ownField ? elementMapSettings(details[ownField]) : {};
    const fields = storyPlaceFields(effectiveMap(this.settings.map, own).places, rectype);
    const state = {
      id, rectype, title: String(record.rec_Title ?? `#${id}`), details, ownField, own, fields,
      roles: { begin: [], transition: [], end: [] }, dirtyFields: new Set(), ownChanged: false, dirty: false
    };
    const placeIds = new Set();
    for (const role of PATH_ROLES) {
      let number = 0;
      for (const field of fields[role].fields) {
        for (const value of [details[field.field] ?? []].flat()) {
          if (field.kind === 'geo') {
            const wkt = geoWkt(value);
            if (!wkt) continue;
            state.roles[role].push(this._item({ role, field, label: `${$HR('Place')} ${++number}`, wkt }));
          } else {
            const placeId = pointerId(value);
            if (!placeId) continue;
            placeIds.add(placeId);
            state.roles[role].push(this._item({ role, field, placeId, label: `#${placeId}` }));
          }
        }
      }
      state.numbers = { ...(state.numbers || {}), [role]: number };
    }
    if (placeIds.size) {
      const geoFields = [...new Set(PATH_ROLES.flatMap((role) => fields[role].fields.filter((field) => field.kind === 'pointer').map((field) => field.geoField)))];
      const places = await this.service.get('/records', {
        q: `ids:${[...placeIds].join(',')}`, fields: `rec_ID,rec_Title,rec_RecTypeID,${geoFields.join(',')}`, limit: placeIds.size
      });
      const byId = new Map((places?.records || []).map((item) => [Number(item.rec_ID), item]));
      for (const item of PATH_ROLES.flatMap((role) => state.roles[role])) {
        if (item.kind !== 'pointer') continue;
        const place = byId.get(item.placeId);
        if (place) this._setPlace(item, place);
      }
    }
    return state;
  }

  /** @private The title and the location of an item from its Place record (the first value of its geo field). */
  _setPlace(item, place) {
    item.title = String(place.rec_Title ?? '');
    item.label = shortTitle(item.title) || `#${item.placeId}`;
    item.placeValues = [place.details?.[item.geoField] ?? []].flat();
    item.valuesUnknown = false;
    item.wkt = geoWkt(item.placeValues[0]) || null;
    item.geometry = wktGeometry(item.wkt);
    item.changed = false;
  }

  /** @private A new item of a list. */
  _item({ role, field, label, wkt = null, placeId = 0, isNew = false }) {
    return {
      key: `p${++this._keys}`, role, kind: field.kind, field: field.field, path: field.path, placeType: field.placeType,
      geoField: field.geoField, placeId, isNew, label, title: label, wkt, geometry: wktGeometry(wkt), placeValues: [],
      changed: false, drawnWkt: null
    };
  }

  /** @private The field Animation and Styles (2-1090) of a type, 0 when the type has none. */
  _ownField(rectype) {
    const id = Number(this.dbdefs?.localId?.('dty', ELEMENT_MAP_FIELD)) || 0;
    return id && this.dbdefs?.field?.(rectype, id) ? id : 0;
  }

  /** @private The items of the element shown. */
  _items() {
    return this.state ? PATH_ROLES.flatMap((role) => this.state.roles[role]) : [];
  }

  /** @private Whether an element has unsaved changes. */
  _dirty() {
    return [...this.states.values()].some((state) => state.dirty);
  }

  /** @private A change of the element shown: the dot in the selector. */
  _markDirty(field = null) {
    if (!this.state) return;
    if (field) this.state.dirtyFields.add(field);
    if (!this.state.dirty) {
      this.state.dirty = true;
      void this.combo?.markStale?.();
      this.combo?.setValue(this.state.id);
    }
  }

  // ------------------------------------------------------------------ lists

  /** @private The three lists (only the roles with fields; a complex one says so). */
  _renderLists() {
    this.listsHost.replaceChildren();
    const state = this.state;
    let shown = 0;
    for (const role of PATH_ROLES) {
      const { fields, complex } = state.fields[role];
      if (!fields.length && !complex) continue;
      shown++;
      const box = element('div', `h-storyplaces-role h-storyplaces-role-${role}`, this.listsHost);
      const head = element('div', 'h-storyplaces-role-head', box);
      element('span', 'h-storyplaces-role-title h-i18n', head).textContent = $HR(`${ROLE_LABELS[role]} places`);
      if (fields.length) {
        iconButton('fa-plus', 'Add a place', (button) => this._addPlace(role, button), head);
        const palette = iconButton('fa-palette', 'Symbology of these places (this story element)', () => this._editSymbology(role), head);
        // the thematic maps of the role (review 4), as the field Animation and Styles in the record editor
        const thematic = iconButton('fa-chart-simple', 'Open thematic maps editor', () => this._editSymbology(role, { thematic: true }), head);
        for (const button of [palette, thematic]) {
          button.disabled = !state.ownField || typeof this.editSymbology !== 'function';
          if (!state.ownField) button.title = $HR('The record type of the story element has no field Animation and Styles');
        }
      }
      if (complex) {
        element('div', 'h-storyplaces-note', box).textContent = $HR('Too complex - edit in the record editor');
      }
      const list = element('ul', 'h-storyplaces-list', box);
      list.dataset.role = role;
      if (fields.length) this._acceptPlaces(box, role);
      for (const item of state.roles[role]) list.append(this._itemRow(item));
      if (!state.roles[role].length && fields.length) element('li', 'h-storyplaces-empty h-i18n', list).textContent = $HR('No places');
    }
    if (!shown) element('div', 'h-storyplaces-note', this.listsHost).textContent = $HR('The story map defines no places for this story element');
    this.usedNote = element('div', 'h-storyplaces-note h-storyplaces-used', this.listsHost);
    this.usedNote.hidden = true;
    this._syncStyles();
  }

  /**
   * @private A list accepts the places of the other lists (2026-12-28): dropped on a place = before it, elsewhere in
   * the list (its title, the space below) = at the end.
   */
  _acceptPlaces(box, role) {
    const accepts = () => this._dragged && this._dragged.role !== role;
    const mark = (row, on) => {
      for (const node of box.querySelectorAll('.is-drop-before')) node.classList.remove('is-drop-before');
      row?.classList.add('is-drop-before');
      box.classList.toggle('is-drop', on);
    };
    box.addEventListener('dragover', (event) => {
      if (!accepts()) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      mark(event.target.closest('.h-storyplaces-item'), true);
    });
    box.addEventListener('dragleave', (event) => {
      if (!box.contains(event.relatedTarget)) mark(null, false);
    });
    box.addEventListener('drop', (event) => {
      if (!accepts()) return;
      event.preventDefault();
      mark(null, false);
      const key = event.target.closest('.h-storyplaces-item')?.dataset.key;
      const dragged = this._dragged;
      this._dragged = null;
      void this._moveToRole(dragged, role, this.state.roles[role].find((item) => item.key === key) || null);
    });
  }

  /** @private One place of a list: drag to reorder or to another list, the pen opens its Place record, − removes it. */
  _itemRow(item) {
    const row = element('li', 'h-storyplaces-item');
    row.dataset.key = item.key;
    row.draggable = true;
    row.classList.toggle('is-current', item === this.current);
    row.classList.toggle('is-empty', !item.wkt);
    element('i', 'fa-solid fa-grip-vertical h-storyplaces-grip', row).setAttribute('aria-hidden', 'true');
    const label = element('span', 'h-storyplaces-item-label', row);
    label.textContent = item.label + (item.isNew ? ` (${$HR('new')})` : '');
    row.title = item.title + (item.wkt ? '' : ` — ${$HR('no location yet: draw it on the map')}`);
    if (item.kind === 'pointer' && typeof this.editRecord === 'function') {
      const pen = iconButton('fa-pen', item.placeId ? 'Edit the Place record' : 'A new place: save it first', () => this._editPlace(item), row);
      pen.disabled = !item.placeId;
    }
    iconButton('fa-minus', item.kind === 'pointer' ? 'Remove the place from the story element (the Place record stays)' : 'Remove this location', () => this._removeItem(item), row);
    row.addEventListener('click', () => void this._selectItem(item));
    row.addEventListener('dragstart', (event) => {
      this._dragged = item;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', item.key);
      row.classList.add('is-dragged');
    });
    row.addEventListener('dragend', () => {
      this._dragged = null;
      row.classList.remove('is-dragged');
    });
    // within its own list; from another list: _acceptPlaces
    row.addEventListener('dragover', (event) => {
      if (this._dragged?.role !== item.role || this._dragged === item) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
    });
    row.addEventListener('drop', (event) => {
      if (this._dragged?.role !== item.role || this._dragged === item) return;
      event.preventDefault();
      this._move(this._dragged, item);
    });
    return row;
  }

  /** @private Put a dragged place before (from below) or after (from above) the place it was dropped on. */
  _move(dragged, target) {
    const list = this.state.roles[dragged.role];
    const from = list.indexOf(dragged);
    const to = list.indexOf(target);
    if (from < 0 || to < 0) return;
    list.splice(from, 1);
    list.splice(to, 0, dragged);
    for (const item of list) this._markDirty(item.field);
    this._renderLists();
    void this._drawElement();
  }

  /**
   * @private Move a place to another list, before `target` or at the end. The list needs a field of the same kind: a
   * pointer to the same type of place, or an own location of the element; a place is never converted.
   */
  async _moveToRole(item, role, target = null) {
    const state = this.state;
    const field = state.fields[role].fields.find((entry) => entry.kind === item.kind && entry.field !== item.field
      && entry.placeType === item.placeType && entry.geoField === item.geoField);
    if (!field) {
      HMsg.showMsgFlash?.($HR('This place can not be moved to this list: the list has no field for it'), { showDelay: 3000 });
      return;
    }
    await this._stopPlay();
    await this._capture();
    const from = state.roles[item.role];
    const index = from.indexOf(item);
    if (index < 0 || state !== this.state) return;
    from.splice(index, 1);
    this._markDirty(item.field);
    // a place not named by the user gets the name of its new list
    if (item.kind === 'geo') {
      state.numbers[role] = (state.numbers[role] || 0) + 1;
      item.title = item.label = `${$HR('Place')} ${state.numbers[role]}`;
    } else if (item.isNew && item.title === this._newPlaceName(item.role)) {
      item.title = this._newPlaceName(role);
      item.label = shortTitle(item.title);
    }
    item.role = role;
    item.field = field.field;
    item.path = field.path;
    const list = state.roles[role];
    const at = target ? list.indexOf(target) : -1;
    list.splice(at < 0 ? list.length : at, 0, item);
    this._markDirty(item.field);
    this._renderLists();
    void this._showUsed(this.current);
    await this._drawElement();
  }

  /** @private The selected place: the one in the drawing. */
  async _selectItem(item, { force = false } = {}) {
    // a click on a place while the animation plays: it stops, the places come back with this one selected
    if (this._playing) {
      await this._stopPlay({ restore: false });
      force = true;
    }
    if (!force && item === this.current) return;
    await this._capture();
    this.current = item;
    for (const row of this.listsHost.querySelectorAll('.h-storyplaces-item')) row.classList.toggle('is-current', row.dataset.key === item?.key);
    this._loading = true;
    try {
      await this.map.setDrawing(item?.wkt || null, { clear: true, zoom: false });
      if (item) item.drawnWkt = this.map.getDrawing()?.wkt || null;
    } catch (error) {
      HMsg.showMsgFlash?.(`${$HR('The location could not be drawn')}: ${error?.message || error}`, { showDelay: 3000 });
    } finally {
      this._loading = false;
    }
    await this._drawElement();
    if (item?.geometry) await this._showGeometry(item.geometry);
    void this._showUsed(item);
  }

  /** @private The drawing back into the selected place (its location changed when the drawing differs). */
  async _capture() {
    const item = this.current;
    if (!item || !this.map) return;
    let drawing = null;
    try {
      drawing = this.map.getDrawing();
    } catch {
      return;
    }
    const wkt = drawing?.wkt || null;
    if (wkt === item.drawnWkt) return;
    item.drawnWkt = wkt;
    item.wkt = wkt;
    item.geometry = drawingGeometry(drawing);
    item.changed = true;
    this._markDirty(item.kind === 'geo' ? item.field : null);
    const row = this.listsHost.querySelector(`[data-key="${item.key}"]`);
    row?.classList.toggle('is-empty', !wkt);
  }

  /** @private + of a list: a new place (several fields of the role: a menu of the fields first). */
  async _addPlace(role, anchor) {
    const fields = this.state.fields[role].fields;
    const field = fields.length > 1 ? await this._chooseField(fields, anchor) : fields[0];
    if (!field) return;
    await this._capture();
    const item = this._newItem(role, field);
    this.state.roles[role].push(item);
    this._markDirty(field.field);
    this._renderLists();
    await this._selectItem(item);
    if (!this.current?.wkt) HMsg.showMsgFlash?.($HR('Draw the location of the new place on the map'), { showDelay: 2000 });
  }

  /** @private The name of a new Place record of a role. */
  _newPlaceName(role) {
    return `${$HR(ROLE_NAMES[role])} ${$HR('for story')} ${String(this.state.title).replace(/<[^>]*>/g, '')}`;
  }

  /** @private A new place of a role: a new Place record (made on Save) or a new value of a geo field. */
  _newItem(role, field, { title = '', placeId = 0, wkt = null } = {}) {
    if (field.kind === 'geo') {
      this.state.numbers[role] = (this.state.numbers[role] || 0) + 1;
      return this._item({ role, field, label: `${$HR('Place')} ${this.state.numbers[role]}`, wkt });
    }
    const name = title || this._newPlaceName(role);
    const item = this._item({ role, field, label: shortTitle(name), wkt, placeId, isNew: !placeId });
    item.title = name;
    return item;
  }

  /** @private The field of a new place: a list under the + button. */
  _chooseField(fields, anchor) {
    return new Promise((resolve) => {
      const items = fields.map((field) => ({
        id: field.path,
        title: this.dbdefs?.fieldName?.(this.state.rectype, field.field) || `#${field.field}`,
        note: field.kind === 'pointer' ? (this.dbdefs?.rectypeName?.(field.placeType) || '') : $HR('location')
      }));
      togglePresentationList(anchor, items, { onSelect: (item) => resolve(fields.find((field) => field.path === item.id) || null) });
    });
  }

  /** @private − of a place: the pointer or the value goes from the element (a Place record stays). */
  async _removeItem(item) {
    const list = this.state.roles[item.role];
    const index = list.indexOf(item);
    if (index < 0) return;
    if (item === this.current) {
      this.current = null;
      this._loading = true;
      await this.map.clearDrawing().catch(() => {});
      this._loading = false;
    }
    list.splice(index, 1);
    this._markDirty(item.field);
    this._renderLists();
    await this._selectItem(list[Math.min(index, list.length - 1)] || null, { force: true });
  }

  /** @private "Used by N other records" for a Place record of the selected place (`lt:` query, one count). */
  async _showUsed(item) {
    if (!this.usedNote) return;
    this.usedNote.hidden = true;
    if (item?.kind !== 'pointer' || !item.placeId) return;
    const answer = await this.service.get('/records', { q: `lt:${item.placeId}`, detail: 'ids', limit: 1 }).catch(() => null);
    const others = Math.max(0, (Number(answer?.total) || 0) - 1);
    if (item !== this.current || !others) return;
    this.usedNote.textContent = $HR('The place is used by {n} other records: a change of its location changes it for them too').replace('{n}', String(others));
    this.usedNote.hidden = false;
  }

  // ------------------------------------------------------------------ styles

  /** @private Connect and Animation of the element shown (disabled without the field Animation and Styles). */
  _syncStyles() {
    if (!this.state) return;
    this._syncing = true;
    try {
      this.connectInput.input.setValue(this.state.own.connect ?? null);
      this.animationInput.input.setValue(this.state.own.animation?.preset ?? null);
      this.durationInput.input.setValue(this.state.own.duration ?? null);
    } finally {
      this._syncing = false;
    }
    for (const { row, input } of [this.connectInput, this.animationInput, this.durationInput]) {
      input.setReadOnly?.(!this.state.ownField);
      row.title = this.state.ownField ? '' : $HR('The record type of the story element has no field Animation and Styles');
    }
  }

  /** @private Connect, Animation or its duration changed: the element's own value (empty = as the story map). */
  _setOwn(key, value) {
    const own = this.state?.own;
    if (!own || !this.state.ownField) return;
    void this._stopPlay();
    if (key === 'connect' || key === 'duration') {
      if (value != null && value !== '') own[key] = value;
      else delete own[key];
    } else if (value) {
      own.animation = elementMapSettings({ animation: value }).animation || own.animation;
    } else {
      delete own.animation;
    }
    this.state.ownChanged = true;
    this._markDirty();
    void this._drawElement();
  }

  /**
   * @private The palette of a list: the symbology of the role for this element; `thematic`: its thematic maps (their
   * renderers use fields of the story element type: the query = all records of the type). The places of this editor
   * show the basic style only (no record fields here); the story map draws the thematic maps.
   */
  async _editSymbology(role, { thematic = false } = {}) {
    const own = this.state?.own;
    if (!own || !this.state.ownField || !this.editSymbology) return;
    await this._stopPlay();
    const options = thematic ? { kind: 'thematic', query: [{ t: String(this.state.rectype) }] } : { complete: true };
    const value = await this.editSymbology(own.symbology?.[role] || null, options);
    if (value == null) return;
    const symbology = { ...(own.symbology || {}) };
    if (Object.keys(value).length) symbology[role] = value;
    else delete symbology[role];
    if (Object.keys(symbology).length) own.symbology = symbology;
    else delete own.symbology;
    this.state.ownChanged = true;
    this._markDirty();
    await this._drawElement();
  }

  // ------------------------------------------------------------------ map layers

  /** @private The map settings of the element shown (its own over the story map's). */
  _elementMap() {
    return effectiveMap(this.settings.map, this.state?.own || {});
  }

  /**
   * @private The other places of the element and its line (the selected place is the drawing): each in the style of
   * its role; a click on one selects it.
   */
  async _drawElement() {
    const turn = ++this._elementTurn;
    const map = this._elementMap();
    const items = this._items();
    const places = Object.fromEntries(PATH_ROLES.map((role) => [role, this.state.roles[role].map((item) => item.geometry).filter(Boolean)]));
    const lines = elementFeatures({ id: this.state.id, places }, { connect: map.connect }).filter((feature) => ['line', 'arrow'].includes(feature.properties.role));
    this._featureKeys = new Map();
    const features = [];
    for (const item of items) {
      if (item === this.current || !item.geometry) continue;
      const id = `place-${item.key}`;
      this._featureKeys.set(id, item.key);
      features.push({ type: 'Feature', id, geometry: item.geometry, properties: { role: item.role, title: item.label, _symbology: roleStyle(item.role, map.symbology) } });
    }
    for (const feature of turnedArrows(lines)) {
      features.push({ ...feature, properties: { ...feature.properties, _symbology: roleStyle(feature.properties.role, map.symbology) } });
    }
    const layer = features.length
      ? await this._addLayer(`${$HR('Places of the story element')}`, features, DEFAULT_ELEMENT_STYLE, { popup: false })
      : null;
    if (turn !== this._elementTurn) {
      await this._removeLayer(layer);
      return;
    }
    await this._removeLayer(this.layers.element);
    this.layers.element = layer;
  }

  /**
   * @private The whole story (as it was read by the story map): the lines of the other elements, and above them their
   * places in grey. The places can be selected and have the popup of a Place record (*Use as … place*).
   */
  async _drawStory() {
    const turn = ++this._storyTurn;
    const old = [this.layers.storyLines, this.layers.storyPlaces];
    this.layers.storyLines = null;
    this.layers.storyPlaces = null;
    this.storyPlaces = new Map();
    for (const layer of old) await this._removeLayer(layer);
    if (turn !== this._storyTurn || !this.showStory || !this.state) return;
    const elements = (this.story?.elements || []).filter((item) => Number(item.id) !== this.state.id);
    const lines = elements
      .flatMap((item) => elementFeatures(item, { connect: effectiveMap(this.settings.map, item.map).connect }))
      .filter((feature) => feature.properties.role === 'line')
      .map((feature) => ({ ...feature, properties: { role: 'line' } }));
    const places = storyPlaceFeatures(elements);
    const linesLayer = lines.length ? await this._addLayer($HR('The whole story'), lines, STORY_STYLE, { popup: false }) : null;
    const placesLayer = places.length ? await this._addLayer($HR('The whole story'), places, STORY_STYLE, { selectable: true }) : null;
    if (turn !== this._storyTurn) {
      await this._removeLayer(linesLayer);
      await this._removeLayer(placesLayer);
      return;
    }
    this.layers.storyLines = linesLayer;
    this.layers.storyPlaces = placesLayer;
    this.storyPlaces = new Map(places.map((feature) => [feature.id, feature]));
    // a new layer is on top: the places of the element go above the story again (the neighbour places are always on top)
    await this._drawElement();
  }

  /** @private The geometry type of the neighbour places chosen (null: None, they go). */
  async _setNeighbourType(type) {
    this.neighbourType = NEIGHBOUR_TYPES[type] ? type : null;
    this.neighboursRefresh.disabled = !this.neighbourType;
    await this._readNeighbours();
  }

  /**
   * @private Neighbour places of the chosen geometry type: read in the current extent, shown on the map and in the
   * list (refresh: again in the new extent); None: hidden. The places of other types are left out after the read.
   */
  async _readNeighbours() {
    const turn = ++this._neighboursTurn;
    this.neighboursNote.textContent = '';
    const geometries = NEIGHBOUR_TYPES[this.neighbourType] || null;
    const bounds = geometries ? this.map?.getViewState?.()?.bounds : null;
    const types = geometries ? this._placeTypes() : [];
    if (!geometries || !bounds || !types.length) {
      this.neighbours = new Map();
      this.neighboursList.hidden = true;
      await this._drawNeighbours();
      return;
    }
    this.neighboursRefresh.disabled = true;
    try {
      const answer = await this.service.get('/map', {
        q: [{ t: types.join(',') }, { geo: { west: bounds.west, south: bounds.south, east: bounds.east, north: bounds.north } }],
        limit: NEIGHBOURS_LIMIT
      });
      if (!this.host || turn !== this._neighboursTurn) return;
      const read = answer?.features || [];
      const features = read.filter((feature) => geometries.includes(feature?.geometry?.type));
      this.neighbours = new Map(features.map((feature) => [Number(feature.properties?.rec_ID), feature]));
      await this._drawNeighbours();
      this.neighboursList.hidden = !features.length;
      await this.neighboursPicker.setValue(null).refresh();
      const total = Number(answer?.meta?.totalRecords) || read.length;
      this.neighboursNote.textContent = !features.length ? $HR('No places of this type in this extent')
        : (total > read.length ? $HR('Of the first {n} places of {total}').replace('{n}', String(read.length)).replace('{total}', String(total)) : '');
    } catch (error) {
      HMsg.showMsgFlash?.(`${$HR('The neighbour places could not be read')}: ${error?.message || error}`, { showDelay: 3000 });
    } finally {
      if (this.neighboursRefresh) this.neighboursRefresh.disabled = !this.neighbourType;
    }
  }

  /**
   * @private The layer of the neighbour places read (none: the layer goes). Points and lines are above all others and
   * the drawing (a polygon of the element would take their clicks); polygons below the drawing (they would cover it).
   */
  async _drawNeighbours() {
    const old = this.layers.neighbours;
    this.layers.neighbours = null;
    await this._removeLayer(old);
    const features = [...this.neighbours.values()];
    if (features.length) {
      this.layers.neighbours = await this._addLayer($HR('Neighbour places'), features, {},
        { selectable: true, onTop: this.neighbourType !== 'polygon' });
    }
  }

  /** @private The neighbour places as items of their list, by title. */
  _neighbourItems() {
    return [...this.neighbours].map(([id, feature]) => ({ value: id, label: plainTitle(feature.properties?.rec_Title) || `#${id}` }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }

  /** @private A neighbour place picked in the list: selected on the map, which moves there when it is out of view. */
  async _pickNeighbour(id) {
    const feature = this.neighbours.get(Number(id));
    const layer = this.layers.neighbours;
    if (!feature || !layer) return;
    await Promise.resolve(this.map.selectRecord(layer.id, Number(id))).catch((error) => console.warn('Story places: select', error));
    await this._showGeometry(feature.geometry);
  }

  /**
   * @private A double click in the list: the place in the centre of the map at its zoom now (a place larger than the
   * view: the map shows it whole).
   */
  async _centreNeighbour(id) {
    const feature = this.neighbours.get(Number(id));
    const bounds = feature ? featureBounds([feature]) : null;
    const view = this.map?.getViewState?.();
    if (!bounds || !view?.bounds) return;
    const fits = bounds.east - bounds.west <= view.bounds.east - view.bounds.west
      && bounds.north - bounds.south <= view.bounds.north - view.bounds.south;
    if (!fits || typeof this.map.setView !== 'function') {
      await this._fly(bounds);
      return;
    }
    const center = { latitude: (bounds.south + bounds.north) / 2, longitude: (bounds.west + bounds.east) / 2 };
    await Promise.resolve(this.map.setView(center, view.zoom, { animate: false })).catch(() => {});
  }

  /** @private The list follows the selection of the map: the neighbour place selected there, else none. */
  _syncNeighbour(selection) {
    if (!this.neighboursPicker || this.neighboursList.hidden) return;
    const id = this.layers.neighbours && selection?.layerId === this.layers.neighbours.id ? selection.features?.[0]?.recordId ?? null : null;
    if (id === this.neighboursPicker.getValue()) return;
    this.neighboursPicker.setValue(id);
    this.neighboursList.querySelector('.is-selected')?.scrollIntoView?.({ block: 'nearest' });
  }

  /** @private The types of the places of the element (its pointer fields), else Place. */
  _placeTypes() {
    const types = new Set(PATH_ROLES.flatMap((role) => this.state?.fields[role].fields.filter((field) => field.kind === 'pointer').map((field) => field.placeType) || []));
    if (!types.size) {
      const place = Number(this.dbdefs?.localId?.('rty', PLACE_TYPE)) || 0;
      if (place) types.add(place);
    }
    return [...types];
  }

  /** @private The popup actions of the map: Use as begin / transition / end place, for the roles with fields. */
  _setPopupActions() {
    const actions = PATH_ROLES.filter((role) => this.state.fields[role].fields.length).map((role) => ({
      id: role, icon: 'fa-plus', label: $HR(`Use as ${ROLE_LABELS[role].toLowerCase()} place`),
      title: $HR('Add this place to the story element')
    }));
    this.map.setPopupActions?.(actions);
  }

  /**
   * @private A place of the map used for the element (popup action): a pointer to it (a field of the role that accepts
   * its type), or a copy of its point for a role with geo fields only.
   */
  async _usePlace({ action, recordId, title, layerId }) {
    const role = PATH_ROLES.includes(action) ? action : null;
    if (!role || !this.state) return;
    const fields = this.state.fields[role].fields;
    // a place of the whole story: the feature clicked (a record may have several)
    const inStory = this.layers.storyPlaces && layerId === this.layers.storyPlaces.id;
    const feature = inStory ? this.storyPlaces.get(String(this._clicked?.featureId)) : this.neighbours.get(Number(recordId));
    const type = Number(feature?.properties?.rec_RecTypeID) || 0;
    const pointer = fields.find((field) => field.kind === 'pointer' && (!type || field.placeType === type));
    const geo = fields.find((field) => field.kind === 'geo');
    let wkt = null;
    try {
      wkt = feature?.geometry ? wellknown.stringify(feature.geometry) : null;
    } catch {
      wkt = null;
    }
    let item = null;
    if (pointer) item = this._newItem(role, pointer, { title: String(title || feature?.properties?.rec_Title || `#${recordId}`), placeId: Number(recordId), wkt });
    else if (geo && wkt) item = this._newItem(role, geo, { wkt });
    if (!item) {
      HMsg.showMsgFlash?.($HR('This place can not be used here: its record type is not a target of the field'), { showDelay: 3000 });
      return;
    }
    await this._capture();
    // a Place record of the map: its other locations are read only when its location is changed (Save)
    if (item.kind === 'pointer') item.valuesUnknown = true;
    this.state.roles[role].push(item);
    this._markDirty(item.field);
    this._renderLists();
    await this._selectItem(item);
  }

  /**
   * @private Add an inline layer (its features styled by `_symbology`) to the map document shown now; `popup: false`
   * for no popup, `selectable`: a click selects the record, `onTop`: above the other layers and the drawing.
   */
  async _addLayer(title, features, style, { popup = true, selectable = false, onTop = false } = {}) {
    if (!this.map) return null;
    const documentId = this.map.getActiveMapDocument?.()?.id ?? null;
    const options = { ...(popup ? {} : { popup: { enabled: false } }), ...(onTop ? { aboveDrawing: true } : {}) };
    const layer = await Promise.resolve(this.map.addLayer({
      title, visible: true, selectable, source: inline(features), style: { ...style }, options
    }, documentId != null ? { documentId } : {})).catch((error) => {
      console.warn('Story places: layer', error);
      return null;
    });
    return layer?.id != null ? { id: layer.id, documentId } : null;
  }

  /** @private Remove a layer from its map document (it may be gone already). */
  async _removeLayer(layer) {
    if (!layer || !this.map) return;
    await Promise.resolve(this.map.removeLayer?.(layer.id, layer.documentId != null ? { documentId: layer.documentId } : {})).catch(() => {});
  }

  /** @private The map on all places of the element (the first opening of an element). */
  async _fitElement() {
    const geometries = this._items().map((item) => item.geometry).filter(Boolean);
    const bounds = featureBounds(geometries.map((geometry) => ({ geometry })));
    if (bounds) await this._fly(bounds);
  }

  /** @private The map moves to a place only when it is not in view. */
  async _showGeometry(geometry) {
    const bounds = featureBounds([{ geometry }]);
    const view = this.map?.getViewState?.()?.bounds;
    if (!bounds || !view) return;
    const inside = bounds.west >= view.west && bounds.east <= view.east && bounds.south >= view.south && bounds.north <= view.north;
    if (!inside) await this._fly(bounds);
  }

  /** @private A quick flight to bounds, not closer than a town for one point. */
  async _fly(bounds) {
    const pad = (a, b) => (a === b ? 0.05 : 0);
    const padded = {
      west: bounds.west - pad(bounds.west, bounds.east), east: bounds.east + pad(bounds.west, bounds.east),
      south: bounds.south - pad(bounds.south, bounds.north), north: bounds.north + pad(bounds.south, bounds.north)
    };
    await Promise.resolve(this.map?.flyTo?.(padded, { duration: 0, maxZoom: 12 })).catch(() => {});
  }

  // ------------------------------------------------------------------ playback

  /** @private ▶ / ■ after Animation: play the animation of the element shown, or stop it. */
  async _togglePlay() {
    if (this._playing) {
      await this._stopPlay();
      return;
    }
    if (!this.state || !this.map) return;
    await this._capture();
    const map = this._elementMap();
    const places = Object.fromEntries(PATH_ROLES.map((role) => [role, this.state.roles[role].map((item) => item.geometry).filter(Boolean)]));
    const features = elementFeatures({ id: this.state.id, title: this.state.title, rectype: this.state.rectype, places }, { connect: map.connect });
    if (!features.length) {
      HMsg.showMsgFlash?.($HR('The story element has no places to play'), { showDelay: 2000 });
      return;
    }
    const playing = new AbortController();
    this._playing = playing;
    this._syncPlayButton();
    // the drawing and the layer of the element go while it plays (the places as the story map shows them)
    this._loading = true;
    await Promise.resolve(this.map.clearDrawing?.()).catch(() => {});
    this._loading = false;
    if (this.current) this.current.drawnWkt = null;
    ++this._elementTurn;
    await this._removeLayer(this.layers.element);
    this.layers.element = null;
    // the layers go into the map document shown, not into the background of the story map (it is not shown here)
    this.player ||= new StoryMapBinding({ getMap: () => this.map, settings: { ...this.settings, map: { ...(this.settings?.map || {}), background: null } },
      title: () => $HR('Animation') });
    try {
      await this.player.showElement(features, { map });
      await pause(PLAY_END_PAUSE, playing.signal);
    } catch (error) {
      console.warn('Story places: animation', error);
    }
    if (this._playing === playing) await this._stopPlay();
  }

  /**
   * @private Stop the playback: its layers go; with `restore` the places of the element and the drawing come back
   * (not when the caller draws them itself).
   */
  async _stopPlay({ restore = true } = {}) {
    const playing = this._playing;
    if (!playing) return;
    this._playing = null;
    playing.abort();
    this._syncPlayButton();
    await Promise.resolve(this.player?.clearStory?.()).catch(() => {});
    if (restore && this.map && this.host) await this._selectItem(this.current, { force: true });
  }

  /** @private ▶ while stopped, ■ while it plays. */
  _syncPlayButton() {
    const button = this.playButton;
    if (!button) return;
    const title = $HR(this._playing ? 'Stop the animation' : 'Play the animation of this story element');
    button.title = title;
    button.setAttribute('aria-label', title);
    button.querySelector('i')?.setAttribute('class', `fa-solid ${this._playing ? 'fa-stop' : 'fa-play'}`);
  }

  // ------------------------------------------------------------------ record editor, save

  /**
   * @private The pen: the record editor of the element, with Prev / Next over the elements of the story (item 7,
   * 2026-12-22). Any element may be edited there: the changes of all elements here are saved (or discarded) first, and
   * all are read again after a save.
   */
  async _editElement() {
    const state = this.state;
    if (!state || typeof this.editRecord !== 'function') return;
    await this._stopPlay();
    await this._capture();
    if (this._dirty() && !(await confirmLeave({ dirty: true, save: () => this.save(), message: 'The places have been changed. Save changes?' }))) return;
    const pageIds = (this.story?.elements || []).map((item) => Number(item.id)).filter((id) => id > 0);
    const result = await this.editRecord(state.id, { pageIds });
    if (!result?.saved) return;
    this.saved = true;
    // read again with the changes of the record editor (a discarded change is gone too)
    this.states.clear();
    await this._selectElement(state.id);
  }

  /**
   * @private The pen of a place: the record editor of its Place record. A changed location of this place is saved (or
   * discarded) first; after a save the place is read again in every list.
   */
  async _editPlace(item) {
    const id = item?.placeId;
    if (!id || typeof this.editRecord !== 'function') return;
    await this._capture();
    const changed = this._itemsOfPlace(id).some((entry) => entry.changed);
    if (changed && !(await confirmLeave({ dirty: true, save: () => this.save(), message: 'The places have been changed. Save changes?' }))) return;
    try {
      const result = await this.editRecord(id);
      if (!result?.saved || !this.host) return;
      this.saved = true;
      await this._refreshPlace(id);
    } catch (error) {
      HMsg.showMsgErr?.(`${$HR('The Place record could not be edited')}: ${error?.message || error}`);
    }
  }

  /** @private The items of all elements read that point to a Place record. */
  _itemsOfPlace(id) {
    return [...this.states.values()].flatMap((state) => PATH_ROLES.flatMap((role) => state.roles[role]))
      .filter((item) => item.kind === 'pointer' && item.placeId === id);
  }

  /** @private A Place record changed in the record editor: its title and location in the lists and on the map. */
  async _refreshPlace(id) {
    const items = this._itemsOfPlace(id);
    const geoFields = [...new Set(items.map((item) => item.geoField))];
    const answer = await this.service.get('/records', { q: `ids:${id}`, fields: `rec_ID,rec_Title,rec_RecTypeID,${geoFields.join(',')}`, limit: 1 });
    const place = answer?.records?.[0];
    if (!place || !this.host) return;
    for (const item of items) this._setPlace(item, place);
    const neighbour = this.neighbours.get(id);
    if (neighbour) {
      const geometry = items[0]?.geometry;
      this.neighbours.set(id, {
        ...neighbour, geometry: geometry?.type === 'Point' ? geometry : neighbour.geometry,
        properties: { ...neighbour.properties, rec_Title: String(place.rec_Title ?? '') }
      });
      await this._drawNeighbours();
      await this.neighboursPicker.refresh();
    }
    this._renderLists();
    // the new location in the drawing (the same place may be selected), the line of the element
    await this._selectItem(this.current, { force: true });
  }

  /**
   * Save the changes of every element: (1) the new Place records, (2) the changed locations of Place records, (3) the
   * fields of the element (whole value lists in the order of the places) and its field Animation and Styles.
   *
   * @returns {Promise<boolean>} False when something could not be saved.
   */
  async save() {
    await this._stopPlay();
    await this._capture();
    const changed = [...this.states.values()].filter((state) => state.dirty);
    if (!changed.length) return true;
    this.saveButton.disabled = true;
    let skipped = 0;
    try {
      for (const state of changed) skipped += await this._saveState(state);
    } catch (error) {
      HMsg.showMsgErr?.(`${$HR('The places could not be saved')}: ${error?.message || error}`);
      return false;
    } finally {
      if (this.saveButton) this.saveButton.disabled = false;
    }
    this.saved = true;
    if (skipped) HMsg.showMsgFlash?.($HR('{n} new places without a location were not added').replace('{n}', String(skipped)), { showDelay: 3000 });
    else HMsg.showMsgFlash?.($HR('Saved'), { showDelay: 1000 });
    // the saved elements are read again (their new places have ids now)
    const id = this.state?.id;
    for (const state of changed) this.states.delete(state.id);
    if (this.host && id) await this._selectElement(id);
    return true;
  }

  /** @private Save one element. @returns {Promise<number>} The new places left out (no location). */
  async _saveState(state) {
    const name = Number(this.dbdefs?.dbconst?.('DT_NAME')) || 0;
    let skipped = 0;
    for (const role of PATH_ROLES) {
      const list = state.roles[role];
      for (const item of [...list]) {
        if (item.kind !== 'pointer') continue;
        if (item.isNew) {
          if (!item.wkt) {
            list.splice(list.indexOf(item), 1);
            state.dirtyFields.add(item.field);
            skipped++;
            continue;
          }
          const details = { [item.geoField]: [{ geo: { wkt: item.wkt } }], ...(name ? { [name]: [item.title] } : {}) };
          const saved = await this.client.insert({ rec_ID: 0, rec_RecTypeID: item.placeType, details });
          item.placeId = Number(saved?.record?.rec_ID) || 0;
          if (!item.placeId) throw new Error($HR('The new place record was not created'));
          item.isNew = false;
          item.changed = false;
        } else if (item.changed && item.placeId) {
          if (item.valuesUnknown) {
            const answer = await this.service.get('/records', { q: `ids:${item.placeId}`, fields: `rec_ID,${item.geoField}`, limit: 1 });
            item.placeValues = [answer?.records?.[0]?.details?.[item.geoField] ?? []].flat();
            item.valuesUnknown = false;
          }
          // the first value of the place is its location; other values stay
          const values = item.wkt ? [{ geo: { wkt: item.wkt } }, ...item.placeValues.slice(1)] : item.placeValues.slice(1);
          await this.client.patch(item.placeId, { details: { [item.geoField]: values } }, { fields: 'rec_ID,rec_Modified' });
          item.changed = false;
        }
      }
    }
    // the fields of the element: every value in the order of the lists (a field of two roles: begin first)
    const details = {};
    for (const field of state.dirtyFields) {
      const items = PATH_ROLES.flatMap((role) => state.roles[role]).filter((item) => item.field === field);
      details[field] = items.map((item) => (item.kind === 'pointer' ? String(item.placeId) : (item.wkt ? { geo: { wkt: item.wkt } } : null)))
        .filter((value) => value != null && value !== '0');
    }
    if (state.ownChanged && state.ownField) {
      const value = elementStylesValue(state.own);
      details[state.ownField] = value ? [value] : [];
    }
    if (Object.keys(details).length) await this.client.patch(state.id, { details }, { fields: 'rec_ID,rec_Modified' });
    state.dirty = false;
    state.dirtyFields.clear();
    state.ownChanged = false;
    return skipped;
  }

  /** @private Remove the map and the dialog; resolve `open`. */
  async _destroy() {
    this._playing?.abort();
    this._playing = null;
    await Promise.resolve(this.player?.clearStory?.()).catch(() => {});
    const map = this.map;
    this.map = null;
    await Promise.resolve(map?.destroy?.()).catch(() => {});
    await this.combo?.destroy?.();
    this.combo = null;
    await this.neighboursPicker?.destroy?.();
    this.neighboursPicker = null;
    this.host?.remove();
    this.host = null;
    this._resolve?.({ saved: this.saved, elementId: this.state?.id || 0 });
  }
}
