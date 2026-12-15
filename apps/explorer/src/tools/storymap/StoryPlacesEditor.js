/**
 * @file StoryPlacesEditor.js
 * @brief Story places editor (plan 27q5): the begin, transition and end places of the story elements in one full screen
 *        dialog — on the left the element, its places in three lists (drag to reorder, + / −, palette per role),
 *        Connect, Animation and the context (the whole story, neighbour places); on the right a Map in drawing mode for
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
import { createHInput } from '#shared/widgets/form/inputs/createHInput.js';
import {
  confirmLeave, createSourceHeader, openFullScreenHost, togglePresentationList
} from '#shared/widgets/presentation/presentationShell.js';
import { PATH_ROLES, elementFeatures, featureBounds, storyPlaceFields } from '#shared/widgets/storymap/storyMapModel.js';
import { ELEMENT_MAP_FIELD, effectiveMap, elementMapSettings } from '#shared/widgets/storymap/storyMapPatterns.js';
import { ANIMATION_TERMS, CONNECT_TERMS, elementStylesValue } from '#shared/widgets/storymap/storyMapStyles.js';
import { DEFAULT_ELEMENT_STYLE, STORY_STYLE, roleStyle, turnedArrows } from '#shared/widgets/storymap/storyMapBinding.js';
import './StoryPlacesEditor.css';

/** Captions of the roles: the lists and the names of new Place records. */
const ROLE_LABELS = Object.freeze({ begin: 'Begin', transition: 'Transition', end: 'End' });
const ROLE_NAMES = Object.freeze({ begin: 'Begin', transition: 'Path', end: 'End' });

/** Most neighbour places shown. */
const NEIGHBOURS_LIMIT = 500;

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

/** A title shortened for a list. */
function shortTitle(text) {
  const plain = String(text ?? '').replace(/<[^>]*>/g, '').trim();
  return plain.length > TITLE_LENGTH ? `${plain.slice(0, TITLE_LENGTH - 1)}…` : plain;
}

/** An inline GeoJSON source of features. */
const inline = (features) => ({ type: 'inline-geojson', data: { type: 'FeatureCollection', features } });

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
    this.layers = { element: null, story: null, neighbours: null };
    this.neighbours = new Map();
    this.showStory = false;
    this.saved = false;
    this._keys = 0;
    this._turn = 0;
    this._elementTurn = 0;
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

    // Connect the places and Animation: the element's own (empty = as the story map)
    this.stylesHost = element('div', 'h-storyplaces-styles', this.panel);
    this.connectInput = this._enumInput('Connect the places', CONNECT_TERMS, (value) => this._setOwn('connect', value));
    this.animationInput = this._enumInput('Animation', ANIMATION_TERMS, (value) => this._setOwn('animation', value));

    // the context: the whole story, the neighbour places
    const context = element('div', 'h-storyplaces-context', this.panel);
    const wholeLabel = element('label', 'h-storyplaces-check', context);
    this.wholeStory = element('input', '', wholeLabel);
    this.wholeStory.type = 'checkbox';
    element('span', 'h-i18n', wholeLabel).textContent = $HR('The whole story');
    wholeLabel.title = $HR('The places of all story elements in grey');
    this.wholeStory.addEventListener('change', () => {
      this.showStory = this.wholeStory.checked;
      void this._drawStory();
    });
    this.neighboursButton = element('button', 'h-btn h-btn-small h-storyplaces-neighbours', context);
    this.neighboursButton.type = 'button';
    this.neighboursButton.addEventListener('click', () => void this._toggleNeighbours());
    this.neighboursNote = element('div', 'h-storyplaces-note', context);
    this._syncNeighboursButton();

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
  _enumInput(label, terms, onChange) {
    const row = element('div', 'h-storyplaces-style-row', this.stylesHost);
    element('span', 'h-storyplaces-style-label h-i18n', row).textContent = $HR(label);
    const host = element('div', 'h-storyplaces-style-input', row);
    const input = createHInput('enum', host, {
      suppressLabel: true,
      multiple: false,
      numeric: false,
      emptyLabel: $HR('(as the story map)'),
      terms: terms.map((term) => ({ id: term.id, label: $HR(term.label), depth: 1 }))
    });
    host.addEventListener('h-input-change', () => {
      if (this._syncing) return;
      onChange([input.getValue()].flat()[0] ?? null);
    });
    return { row, input };
  }

  /** @private The map events: a click on a place of the element selects it, the popup actions, drawing changes. */
  _listen() {
    this.map.addEventListener('heurist-map-feature-click', (event) => {
      const detail = event.detail || {};
      if (detail.layerId === this.layers.element?.id) {
        const key = this._featureKeys?.get(String(detail.featureId));
        const item = key && this._items().find((entry) => entry.key === key);
        if (item) void this._selectItem(item);
      }
    });
    this.map.addEventListener('heurist-map-popup-action', (event) => void this._usePlace(event.detail || {}));
    // a shape drawn, edited (Save of the edit toolbar) or deleted: the line and the lists follow
    this.map.addEventListener('heurist-map-drawing-changed', (event) => {
      if (this._loading || !['created', 'edited', 'deleted', 'cleared'].includes(event.detail?.reason)) return;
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
        if (!place) continue;
        item.title = String(place.rec_Title ?? '');
        item.label = shortTitle(item.title) || `#${item.placeId}`;
        item.placeValues = [place.details?.[item.geoField] ?? []].flat();
        item.wkt = geoWkt(item.placeValues[0]) || null;
        item.geometry = wktGeometry(item.wkt);
      }
    }
    return state;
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
        palette.disabled = !state.ownField || typeof this.editSymbology !== 'function';
        if (!state.ownField) palette.title = $HR('The record type of the story element has no field Animation and Styles');
      }
      if (complex) {
        element('div', 'h-storyplaces-note', box).textContent = $HR('Too complex - edit in the record editor');
      }
      const list = element('ul', 'h-storyplaces-list', box);
      list.dataset.role = role;
      for (const item of state.roles[role]) list.append(this._itemRow(item));
      if (!state.roles[role].length && fields.length) element('li', 'h-storyplaces-empty h-i18n', list).textContent = $HR('No places');
    }
    if (!shown) element('div', 'h-storyplaces-note', this.listsHost).textContent = $HR('The story map defines no places for this story element');
    this.usedNote = element('div', 'h-storyplaces-note h-storyplaces-used', this.listsHost);
    this.usedNote.hidden = true;
    this._syncStyles();
  }

  /** @private One place of a list: drag to reorder within the list, − removes it. */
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
    // within its own list only (27q5 §12)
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

  /** @private The selected place: the one in the drawing. */
  async _selectItem(item, { force = false } = {}) {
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

  /** @private A new place of a role: a new Place record (made on Save) or a new value of a geo field. */
  _newItem(role, field, { title = '', placeId = 0, wkt = null } = {}) {
    if (field.kind === 'geo') {
      this.state.numbers[role] = (this.state.numbers[role] || 0) + 1;
      return this._item({ role, field, label: `${$HR('Place')} ${this.state.numbers[role]}`, wkt });
    }
    const name = title || `${$HR(ROLE_NAMES[role])} ${$HR('for story')} ${String(this.state.title).replace(/<[^>]*>/g, '')}`;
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
    } finally {
      this._syncing = false;
    }
    for (const { row, input } of [this.connectInput, this.animationInput]) {
      input.setReadOnly?.(!this.state.ownField);
      row.title = this.state.ownField ? '' : $HR('The record type of the story element has no field Animation and Styles');
    }
  }

  /** @private Connect or Animation changed: the element's own value (empty = as the story map). */
  _setOwn(key, value) {
    const own = this.state?.own;
    if (!own || !this.state.ownField) return;
    if (key === 'connect') {
      if (value) own.connect = value;
      else delete own.connect;
    } else if (value) {
      own.animation = elementMapSettings({ animation: value }).animation || own.animation;
    } else {
      delete own.animation;
    }
    this.state.ownChanged = true;
    this._markDirty();
    void this._drawElement();
  }

  /** @private The palette of a list: the symbology of the role for this element. */
  async _editSymbology(role) {
    const own = this.state?.own;
    if (!own || !this.state.ownField || !this.editSymbology) return;
    const value = await this.editSymbology(own.symbology?.[role] || null, { complete: true });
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

  /** @private The whole story: the places of the other elements in grey (the story already read). */
  async _drawStory() {
    await this._removeLayer(this.layers.story);
    this.layers.story = null;
    if (!this.showStory || !this.state) return;
    const features = (this.story?.elements || [])
      .filter((item) => Number(item.id) !== this.state.id)
      .flatMap((item) => elementFeatures(item, { connect: effectiveMap(this.settings.map, item.map).connect }))
      .filter((feature) => feature.properties.role !== 'arrow')
      // no popup of the story element (it is no place to use)
      .map((feature) => ({ ...feature, properties: { title: feature.properties.rec_Title || '', role: feature.properties.role } }));
    if (features.length) this.layers.story = await this._addLayer($HR('The whole story'), features, STORY_STYLE, { popup: false });
  }

  /** @private Neighbour places: show (read in the current extent) / hide. */
  async _toggleNeighbours() {
    if (this.layers.neighbours) {
      await this._removeLayer(this.layers.neighbours);
      this.layers.neighbours = null;
      this.neighboursNote.textContent = '';
      this._syncNeighboursButton();
      return;
    }
    const bounds = this.map.getViewState?.()?.bounds;
    const types = this._placeTypes();
    if (!bounds || !types.length) return;
    this.neighboursButton.disabled = true;
    try {
      const answer = await this.service.get('/map', {
        q: [{ t: types.join(',') }, { geo: { west: bounds.west, south: bounds.south, east: bounds.east, north: bounds.north } }],
        limit: NEIGHBOURS_LIMIT
      });
      const features = (answer?.features || []).filter((feature) => feature?.geometry?.type === 'Point');
      this.neighbours = new Map(features.map((feature) => [Number(feature.properties?.rec_ID), feature]));
      this.layers.neighbours = features.length ? await this._addLayer($HR('Neighbour places'), features, {}, { popup: true }) : null;
      const total = Number(answer?.meta?.totalRecords) || features.length;
      this.neighboursNote.textContent = !features.length ? $HR('No places in this extent')
        : (total > features.length ? $HR('The first {n} places of {total}').replace('{n}', String(features.length)).replace('{total}', String(total)) : '');
    } catch (error) {
      HMsg.showMsgFlash?.(`${$HR('The neighbour places could not be read')}: ${error?.message || error}`, { showDelay: 3000 });
    } finally {
      this.neighboursButton.disabled = false;
      this._syncNeighboursButton();
    }
  }

  /** @private The caption of Neighbour places. */
  _syncNeighboursButton() {
    const shown = Boolean(this.layers.neighbours);
    this.neighboursButton.replaceChildren();
    element('i', 'fa-solid fa-location-dot', this.neighboursButton).setAttribute('aria-hidden', 'true');
    element('span', 'h-i18n', this.neighboursButton).textContent = $HR(shown ? 'Hide neighbour places' : 'Show neighbour places');
    this.neighboursButton.title = $HR(shown ? 'Hide the places around' : 'The places in the current extent of the map (points, at most 500)');
    this.neighboursButton.classList.toggle('is-active', shown);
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
  async _usePlace({ action, recordId, title }) {
    const role = PATH_ROLES.includes(action) ? action : null;
    if (!role || !this.state) return;
    const fields = this.state.fields[role].fields;
    const feature = this.neighbours.get(Number(recordId));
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
   * for no popup.
   */
  async _addLayer(title, features, style, { popup = true } = {}) {
    if (!this.map) return null;
    const documentId = this.map.getActiveMapDocument?.()?.id ?? null;
    const layer = await Promise.resolve(this.map.addLayer({
      title, visible: true, selectable: false, source: inline(features), style: { ...style },
      ...(popup ? {} : { options: { popup: { enabled: false } } })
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

  // ------------------------------------------------------------------ record editor, save

  /** @private The pen: the record editor of the element; its changes here are saved (or discarded) first. */
  async _editElement() {
    const state = this.state;
    if (!state || typeof this.editRecord !== 'function') return;
    await this._capture();
    if (state.dirty && !(await confirmLeave({ dirty: true, save: () => this.save(), message: 'The places have been changed. Save changes?' }))) return;
    const result = await this.editRecord(state.id);
    if (!result?.saved) return;
    this.saved = true;
    // read again with the changes of the record editor
    this.states.delete(state.id);
    await this._selectElement(state.id);
  }

  /**
   * Save the changes of every element: (1) the new Place records, (2) the changed locations of Place records, (3) the
   * fields of the element (whole value lists in the order of the places) and its field Animation and Styles.
   *
   * @returns {Promise<boolean>} False when something could not be saved.
   */
  async save() {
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
    const map = this.map;
    this.map = null;
    await Promise.resolve(map?.destroy?.()).catch(() => {});
    await this.combo?.destroy?.();
    this.combo = null;
    this.host?.remove();
    this.host = null;
    this._resolve?.({ saved: this.saved, elementId: this.state?.id || 0 });
  }
}
