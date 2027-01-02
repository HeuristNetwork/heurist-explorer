/**
 * @file storyMapBinding.js
 * @brief The map of a story map (plan 27q1 §6, §15; plan 27q4 §5): the background map document, the places of the story
 *        and of the current element as inline GeoJSON layers (one layer per role — begin, transition, end, line — each
 *        with its symbology), and the animation of the current element: the flight, then the steps of its preset
 *        (fade, style, draw the line, follow the path, morph), each run by the Map module (`animateLayer`). The layers go into the active map document (only its layers are drawn). Works over the
 *        public API of a Map module (HeuristMapPublicApi): `addLayer`, `removeLayer`, `getActiveMapDocument`,
 *        `loadMapDocuments`, `activateMapDocument`, `flyTo`, `animateLayer` (without it: the flight only); the caller gives a function that returns that API (the Map
 *        module of Explorer, or the map instance chosen on a website page), so a map mounted later is found too.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-client-core
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { $HR } from '../../ui/i18n/HResource.js';
import { featureBounds } from './storyMapModel.js';
import { combinedThematicSymbology, animationSteps, elementSteps, hiddenScopes, normalizeSymbology } from './storyMapPatterns.js';

/** The layers of the current element: one per role (`place` = the element's own geometry, part of the begin scope). */
const ELEMENT_LAYERS = Object.freeze(['line', 'arrow', 'begin', 'transition', 'end', 'place']);

/** The layers of a step scope. */
const SCOPE_LAYERS = Object.freeze({
  begin: ['begin', 'place'], transition: ['transition'], end: ['end'], line: ['line', 'arrow'], all: ELEMENT_LAYERS
});

/** The arrow at a line end (review 2026-11-30): this Font Awesome icon points to the north-east (45°). */
const ARROW_ICON = Object.freeze({ font: 'fa-location-arrow', bearing: 45 });

/** @returns {boolean} A plain object. */
const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Only the colour of a symbol (a thematic range of the line may also set its weight or dashes). */
const colourOnly = (symbol) => (isPlainObject(symbol) && symbol.color ? { color: symbol.color } : {});

/**
 * The style of the arrows: the icon in the colour of the line, the default icon size of the map. The colour as the
 * line is drawn (2026-12-07, as the moving symbol of Follow the path): its own colour, else — with a line symbology —
 * the colour the map gives the line (none set here), else the default line colour; the colours of its thematic maps
 * apply to the arrows too (only the colours).
 *
 * @param {object|null} line The line symbology (a symbol, or `{symbol, thematic}`), best after combinedThematicSymbology.
 * @returns {object} A symbol, or `{symbol, thematic}` when the line has thematic maps.
 */
export function arrowStyle(line) {
  const own = isPlainObject(line?.symbol) ? line.symbol : (isPlainObject(line) && !('symbol' in line) && !line.thematic ? line : {});
  const color = own.color || (isPlainObject(line) ? null : DEFAULT_LINE_STYLE.color);
  const symbol = { iconType: 'iconfont', iconFont: ARROW_ICON.font, ...(color ? { color } : {}) };
  const thematic = (Array.isArray(line?.thematic) ? line.thematic : (isPlainObject(line?.thematic) ? [line.thematic] : []))
    .filter(isPlainObject)
    .map((theme) => ({
      ...theme,
      symbol: colourOnly(theme.symbol),
      fields: (Array.isArray(theme.fields) ? theme.fields : []).map((field) => ({
        ...field,
        ranges: (Array.isArray(field?.ranges) ? field.ranges : []).map((range) => ({ ...range, symbol: colourOnly(range?.symbol) }))
      }))
    }));
  return thematic.length ? { symbol, thematic } : symbol;
}

/** The arrow features with the turn of the icon (`iconRotate`, degrees) and its tip on the end of the line. */
export const turnedArrows = (features) => features.map((feature) => ({
  ...feature,
  properties: { ...feature.properties, iconRotate: (Number(feature.properties?.bearing) || 0) - ARROW_ICON.bearing, iconTip: ARROW_ICON.bearing }
}));

/** Wait, or stop at once when the animation is aborted. */
const wait = (ms, signal) => new Promise((resolve) => {
  if (!(ms > 0) || signal?.aborted) {
    resolve();
    return;
  }
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => {
    clearTimeout(timer);
    resolve();
  }, { once: true });
});

/** Line of a path when the settings have no line symbology. */
export const DEFAULT_LINE_STYLE = Object.freeze({ color: '#d7301f', weight: 3, opacity: 0.9 });

/** Places of the current element when the settings have no element symbology. */
export const DEFAULT_ELEMENT_STYLE = Object.freeze({ color: '#d7301f', fillColor: '#fc8d59', weight: 2, fillOpacity: 0.6 });

/** Places of the whole story (map.keep): quieter than the current element. */
export const STORY_STYLE = Object.freeze({ color: '#777777', fillColor: '#bbbbbb', weight: 1, opacity: 0.7, fillOpacity: 0.4 });

/**
 * The style of the features of one role: the symbology of the role (the element's own geometry: the begin one; arrows:
 * the line colour), else the common one, all its thematic maps in force (no legend to choose one), else the default style. The same for the
 * current element and for the kept ones (27q4 §15).
 *
 * @param {string} role `line`, `arrow`, `begin`, `transition`, `end`, `place`.
 * @param {object} symbology By role (normalizeSymbology).
 * @returns {object}
 */
export function roleStyle(role, symbology) {
  const of = (name) => combinedThematicSymbology(symbology?.[name] ?? symbology?.common);
  if (role === 'line') return of('line') || DEFAULT_LINE_STYLE;
  if (role === 'arrow') return arrowStyle(of('line'));
  return of(role === 'place' ? 'begin' : role) || DEFAULT_ELEMENT_STYLE;
}

/** Whether a feature is a polygon (Polygon, MultiPolygon). */
const isPolygon = (feature) => /Polygon$/.test(feature?.geometry?.type || '');

/** Whether a feature is a polygon of a role. */
const isPolygonOf = (feature, role) => feature?.properties?.role === role && isPolygon(feature);

/**
 * The shapes the begin polygons take in a morph, in their order (27q4 §26, §27): each polygon transition, then all end
 * polygons together. Transitions that are not polygons are skipped.
 *
 * @param {Array<object>} features Features of the element.
 * @returns {Array<Array<object>>} The polygon features of each change; empty without a begin polygon.
 */
export function morphTargets(features) {
  const list = features || [];
  if (!list.some((feature) => isPolygonOf(feature, 'begin'))) return [];
  const ends = list.filter((feature) => isPolygonOf(feature, 'end'));
  return [...list.filter((feature) => isPolygonOf(feature, 'transition')).map((feature) => [feature]), ...(ends.length ? [ends] : [])];
}

/** An inline GeoJSON source of features. */
const inline = (features) => ({ type: 'inline-geojson', data: { type: 'FeatureCollection', features } });

/** The map of a story map over a Map public API. */
export class StoryMapBinding {
  /**
   * @param {object} options
   * @param {() => (object|null|Promise<object|null>)} options.getMap The Map public API (null: no map yet).
   * @param {object} [options.settings] Normalised story map settings (`map`).
   * @param {string|function(): string} [options.title] Title of the layers ("StoryMap: <name>", 27q3 review 6); a
   *        function is read when a layer is added.
   * @param {boolean} [options.lockControls] The panel of the map is disabled while a story is shown (a website page,
   *        plan 44; the author in Explorer needs it).
   */
  constructor({ getMap, settings = null, title = 'Story', lockControls = false }) {
    this.getMap = getMap;
    this.lockControls = lockControls === true;
    this.map = settings?.map || {};
    this.title = title;
    this.layers = { story: null, line: null, arrow: null, begin: null, transition: null, end: null, place: null };
    // the animation of the current element: aborted by the next element or by clear
    this._animation = null;
    // counts clear / clearStory: a layer added while one ran is removed at once (8a, 2026-12-03)
    this._clears = 0;
    // counts showStory: an older call does not keep its layer
    this._storyTurn = 0;
    // the activation of the background that runs now: `{api, id, promise}` (27q4 §20)
    this._background = null;
    // the document of the background shown (undefined: not shown yet); the map whose documents are switched off
    this._documentId = undefined;
    this._off = null;
    // keep `past` (27q4 §15): the elements shown in the story layer (null = all)
    this._keptIds = [];
    // the layers hidden by setStoryVisible(false): `{background: layer ids}`, null when shown
    this._hidden = null;
  }

  /** @returns {string} The places kept on the map: `none`, `past` (the elements before the current one), `all`. */
  get keepMode() {
    const keep = this.map.keep;
    if (keep === true) return 'past';
    return keep === 'past' || keep === 'all' ? keep : 'none';
  }

  /**
   * The background map: a map document is loaded (when the map does not list it yet) and activated. The story layers
   * go into the active document, so this comes before the story. A call while the same document is being activated
   * waits for it (a second activation would abort the first one); a call replaced by one for another document waits
   * for that one.
   *
   * Without a map document, or when it is not found, all map documents are switched off (Artem, 2026-12-18); without a
   * story they are on again.
   *
   * @param {{mapDocument: number|null}|null} background `map.background` of the settings.
   * @param {{story?: boolean, reload?: boolean}} [options] `story`: a story is shown (else a map without a background
   *        stays as it is); `reload`: the document is read again also when it is active (Reload the story, 2026-12-24).
   * @returns {Promise<void>}
   */
  async showBackground(background, { story = true, reload = false } = {}) {
    const id = Number(background?.mapDocument) || 0;
    this._documentId = id || null;
    const api = await this._api();
    if (!api || typeof api.activateMapDocument !== 'function') return;
    if (!id) {
      // a background that is being activated would switch them on again
      await this._background?.promise?.catch(() => {});
      if (this._documentId == null) await this._switchOff(api, story);
      return;
    }
    const running = this._background?.api === api ? this._background : null;
    if (running?.id === id && !reload) {
      await running.promise;
      return;
    }
    if (!running && !reload && Number(api.getActiveMapDocument?.()?.id) === id) {
      await this._switchOff(api, false);
      return;
    }
    const own = { api, id, promise: null };
    this._background = own;
    own.promise = this._activateBackground(own, { force: Boolean(running) || reload });
    try {
      await own.promise;
    } finally {
      if (this._background === own) this._background = null;
    }
  }

  /**
   * @private Switch the map documents of the map off (only their layers are hidden; the places of the story stay), or on
   * again when the story map switched them off.
   *
   * @param {object} api
   * @param {boolean} off
   */
  async _switchOff(api, off) {
    const hidden = this._off;
    if (hidden && (hidden !== api || !off)) {
      this._off = null;
      // the map before may be closed already (own map)
      await Promise.resolve().then(() => hidden.setMapDocumentHidden?.(false)).catch(() => {});
    }
    if (!off || this._off === api) return;
    this._off = api;
    await api.setMapDocumentHidden?.(true);
  }

  /**
   * @private List (when needed) and activate the map document of `own`.
   * @param {{api: object, id: number}} own The entry of `_background`.
   * @param {{force: boolean}} options `force`: another activation runs, also the active document is activated again.
   */
  async _activateBackground(own, { force }) {
    const { api, id } = own;
    const replaced = () => this._background !== own;
    const listed = () => (api.getMapDocuments?.() || []).some((item) => Number(item.id) === id);
    if (!listed()) await api.loadMapDocuments?.(null, { activateFirst: false });
    if (!listed()) {
      console.warn(`Story map: map document ${id} is not available`);
      await this._notFound(own);
      return;
    }
    // the layers of the story stay in the document they were added to
    await this._removeStory(api);
    if (!replaced()) {
      try {
        await api.activateMapDocument(id, { force });
      } catch (error) {
        // replaced by another activation (a newer background, the user, the map was closed): not an error
        if (error?.name !== 'AbortError') {
          await this._notFound(own);
          throw error;
        }
      }
      // an activation shows the document
      if (!replaced() && this._documentId === id) await this._switchOff(api, false);
    }
    if (replaced() && this._background?.api === api) await this._background.promise;
  }

  /** @private The background of `own` can not be shown: no map document (the places go into the active one, hidden). */
  async _notFound(own) {
    if (this._background !== own || this._documentId !== own.id) return;
    this._documentId = null;
    await this._switchOff(own.api, true);
  }

  /**
   * The time filter of the background map (plan 41 §4): only its features whose time overlaps the range are shown;
   * the places of the story have no time and stay.
   *
   * @param {{start: string, end: string}|null} range null shows all.
   * @returns {Promise<void>}
   */
  async setTimeFilter(range) {
    const api = await this._api();
    if (!api || typeof api.setTimeFilter !== 'function') return;
    try {
      api.setTimeFilter(range?.start ? { start: range.start, end: range.end || range.start } : null);
      this._timeFiltered = Boolean(range?.start);
    } catch (error) {
      console.warn('Story map: time filter', error);
    }
  }

  /**
   * The places of the story that stay while the elements change (map.keep): `all` — every element in grey; `past`
   * (27q4 §15) — every element in its own styles (the symbology of its roles, as when it is current), shown only up
   * to the current element by keepUpTo.
   *
   * @param {Array<object>} features Features of all elements (`story_ID`, `role`).
   * @param {object} [options]
   * @param {(storyId: number) => object|null} [options.symbologyOf] The symbology by role of an element (effectiveMap),
   *        default the story map's.
   * @returns {Promise<void>}
   */
  async showStory(features, { symbologyOf = null } = {}) {
    const turn = ++this._storyTurn;
    // a new story: nothing kept until its current element is set
    this._keptIds = [];
    const api = await this._api();
    if (!api || turn !== this._storyTurn) return;
    await this._remove(api, 'story');
    const mode = this.keepMode;
    // polygons only while their element is current (27q4 §31): kept ones came back after a morph, and a polygon that
    // begins several elements was drawn once per element until its fill was opaque
    const kept = (features || []).filter((feature) => !isPolygon(feature));
    if (mode === 'none' || !kept.length) return;
    const past = mode === 'past';
    const source = past ? inline(this._styledFeatures(kept, symbologyOf)) : inline(kept);
    const layer = await this._add(api, `${this._title()} (${$HR(past ? 'earlier places' : 'all places')})`, source,
      past ? DEFAULT_ELEMENT_STYLE : STORY_STYLE, { startHidden: past });
    // a newer story while it was added: this one goes (as showElement)
    if (turn !== this._storyTurn) {
      await this._drop(api, layer);
      return;
    }
    this.layers.story = layer;
    if (past) await this._animate(api, layer, { action: 'filter', ids: this._keptIds });
    // added while the start info hides the story (setStoryVisible)
    else if (this._hidden) await this._animate(api, layer, { action: 'hide' });
  }

  /**
   * Keep `past` (27q4 §15): only the elements before the current one in the story layer (one layer per story; a change
   * of the current element only filters it — also while the list is scrolled).
   *
   * @param {Array<number>} storyIds The elements to show.
   * @returns {Promise<void>}
   */
  async keepUpTo(storyIds) {
    if (this.keepMode !== 'past') return;
    this._keptIds = [...(storyIds || [])];
    const api = await this._api();
    if (api && this.layers.story) await this._animate(api, this.layers.story, { action: 'filter', ids: this._keptIds });
  }

  /**
   * @private The features of the elements with the style of their role in `properties._symbology` (the Map module
   * normalises it), as showElement draws them: arrows turned, all thematic maps of a role in force.
   */
  _styledFeatures(features, symbologyOf) {
    const base = this.map.symbology || normalizeSymbology(this.map);
    return features.map((feature) => {
      const role = feature.properties?.role || 'place';
      const symbology = symbologyOf?.(feature.properties?.story_ID) || base;
      const item = role === 'arrow' ? turnedArrows([feature])[0] : feature;
      return { ...item, properties: { ...item.properties, _symbology: roleStyle(role, symbology) } };
    });
  }

  /**
   * The current element: its places by role and its line; then its animation (plan 27q4 §5): the flight and the steps
   * of the preset. A new element stops a running animation (its layers are replaced).
   *
   * @param {Array<object>} features elementFeatures of the element.
   * @param {object} [options]
   * @param {number} [options.duration] Animation duration (ms): of the flight and of the path / morph step each; 0 = no
   *        animation. Default `map.duration`.
   * @param {object} [options.animation] The element's own animation (`{preset, steps?}`, plan 27q4 §10), else
   *        `map.animation`.
   * @param {object} [options.map] The map settings of this element (effectiveMap: its own values over those of the
   *        story map, plan 27q4 §11): animation, flight and symbology by role; default the story map's.
   * @returns {Promise<void>} Resolves when the animation has run (or was stopped).
   */
  async showElement(features, { duration, animation: own = null, map: elementMap = null } = {}) {
    this._animation?.abort();
    const animation = new AbortController();
    this._animation = animation;
    const api = await this._api();
    if (!api) return;
    if (!animation.signal.aborted) this._lock(api, true);
    await Promise.all(ELEMENT_LAYERS.map((key) => this._remove(api, key)));
    if (animation.signal.aborted) return;
    const animated = typeof api.animateLayer === 'function';
    const map = elementMap || this.map;
    const symbology = map.symbology || normalizeSymbology(map);
    const chosen = own || map.animation;
    const steps = elementSteps(chosen, animationSteps(chosen, duration ?? map.duration ?? 1500), features);
    // the polygon transitions of a morph are shapes of the begin polygon on its way: not drawn as places (27q4 §26)
    const shapes = new Set(animated && steps.some((step) => step.action === 'morph') ? morphTargets(features).flat() : []);
    const byRole = (role) => (features || []).filter((feature) => (feature.properties?.role || 'place') === role
      && !(role === 'transition' && shapes.has(feature)));
    // the roles that appear later are added hidden (2026-12-07: they were shown, then hidden — a flash before the animation)
    const later = new Set(animated ? [...hiddenScopes(steps)].flatMap((scope) => SCOPE_LAYERS[scope] || SCOPE_LAYERS.all) : []);
    // the line below the places
    for (const role of ELEMENT_LAYERS) {
      const found = byRole(role);
      if (!found.length) continue;
      const style = roleStyle(role, symbology);
      const title = role === 'line' || role === 'arrow' ? `${this._title()} (${$HR('path')})` : this._title();
      const layer = await this._add(api, title, inline(role === 'arrow' ? turnedArrows(found) : found), style,
        { startHidden: later.has(role) });
      // a newer element started while this layer was added (the first story: two calls at once, 8a 2026-12-03):
      // the layer is removed, else the newer call overwrites it here and it stays on the map
      if (animation.signal.aborted) {
        await this._drop(api, layer);
        return;
      }
      this.layers[role] = layer;
    }
    // the scopes that appear later start hidden (again: a Map module without `startHidden` shows them when added)
    if (animated) {
      const hidden = [...hiddenScopes(steps)].flatMap((scope) => this._scopeLayers(scope));
      await Promise.all(hidden.map((layer) => this._animate(api, layer, { action: 'hide' })));
    }
    for (const step of steps) {
      if (animation.signal.aborted) return;
      if (step.action === 'fly') {
        await this._fly(api, features, step.duration, animated && steps.length > 1 ? animation.signal : null);
        continue;
      }
      if (!animated) continue;
      if (step.action === 'morph') {
        await this._morph(api, features, step, animation.signal);
        continue;
      }
      // the moving symbol of Follow the path has its own symbology (27q4 §11)
      const run = step.action === 'follow_path' && symbology.mover ? { ...step, style: symbology.mover } : step;
      await Promise.all(this._scopeLayers(step.scope || 'all').map((layer) => this._animate(api, layer, run, animation.signal)));
    }
  }

  /**
   * Show or hide the background map and the kept places (review 9, 2026-12-12: the start info as the first element shows
   * nothing). Hidden are the visible layers of map layer records (the background map document) and the story layer;
   * only the layers hidden here are shown again.
   *
   * @param {boolean} visible
   * @returns {Promise<void>}
   */
  async setStoryVisible(visible) {
    const shown = Boolean(visible);
    if (shown === !this._hidden) return;
    const api = await this._api();
    if (!api) return;
    if (!shown) {
      const own = new Set(Object.values(this.layers).filter(Boolean).map((layer) => String(layer.id)));
      const background = (api.getLayers?.() || [])
        .filter((layer) => layer?.recordId != null && layer.visible !== false && !own.has(String(layer.id)))
        .map((layer) => layer.id);
      this._hidden = { background };
      await Promise.all(background.map((id) => Promise.resolve(api.setLayerVisibility?.(id, false)).catch(() => {})));
      // keep `past`: the caller filters it to none (keepUpTo); keep `all`: hidden
      if (this.layers.story && this.keepMode === 'all') await this._animate(api, this.layers.story, { action: 'hide' });
      return;
    }
    await this._restoreHidden(api);
  }

  /** @private The layers hidden by setStoryVisible again (keep `past`: the story layer by keepUpTo). */
  async _restoreHidden(api) {
    const hidden = this._hidden;
    this._hidden = null;
    if (!hidden) return;
    await Promise.all(hidden.background.map((id) => Promise.resolve(api.setLayerVisibility?.(id, true)).catch(() => {})));
    if (this.layers.story && this.keepMode === 'all') await this._animate(api, this.layers.story, { action: 'show' });
  }

  /** Remove every layer of the story map (and its time filter of the background map); the map documents are on again. */
  async clear() {
    this._clears += 1;
    this._animation?.abort();
    const api = await this._api();
    if (!api) return;
    this._lock(api, false);
    await this._restoreHidden(api);
    await this._switchOff(api, false);
    if (this._timeFiltered) {
      this._timeFiltered = false;
      api.setTimeFilter?.(null);
    }
    await Promise.all(Object.keys(this.layers).map((key) => this._remove(api, key)));
  }

  /** Remove the layers of the story (the background map stays). */
  async clearStory() {
    this._clears += 1;
    this._animation?.abort();
    const api = await this._api();
    if (!api) return;
    this._lock(api, false);
    await this._removeStory(api, { stopped: true });
  }

  /** @private The panel of the map is disabled while a story is shown (option lockControls). */
  _lock(api, locked) {
    if (this.lockControls) api.setControlsLocked?.(locked);
  }

  /**
   * @private The layers of the story off the map, the hidden background shown again.
   *
   * @param {object} api
   * @param {{stopped?: boolean}} [options] `stopped`: the animation is stopped already.
   */
  async _removeStory(api, { stopped = false } = {}) {
    if (!stopped) {
      this._clears += 1;
      this._animation?.abort();
    }
    await this._restoreHidden(api);
    await Promise.all(['story', ...ELEMENT_LAYERS].map((key) => this._remove(api, key)));
  }

  /**
   * @private The flight to the element; with more steps it waits until the map is there (the Map module resolves when
   * the flight starts). No flight and no wait when the map already shows the place (the Map module compares with its
   * view of now, 27q4 §22): e.g. End, or elements at one place.
   */
  async _fly(api, features, duration, signal) {
    const bounds = featureBounds(features);
    if (!bounds || typeof api.flyTo !== 'function') return;
    const flown = await api.flyTo(bounds, { duration, skipSame: true });
    if (signal && flown !== false) await wait(duration, signal);
  }

  /**
   * @private Morph (plan 27q4 §5.2, §26, §27): the begin polygon takes the shapes of the polygon transitions one after
   * another and of the end polygon, each in the duration of the step; then the end polygons are shown and the begin ones
   * hidden. Several begin polygons merge in the first change, several end polygons are split in the last one. Without an end polygon it keeps its last shape and the end fades in; without a begin polygon too.
   */
  async _morph(api, features, step, signal) {
    const targets = morphTargets(features);
    const begin = this.layers.begin;
    if (begin) {
      for (const target of targets) {
        await this._animate(api, begin, {
          ...step, ...(target.length > 1 ? { targets: target.map((feature) => feature.geometry) } : { target: target[0].geometry })
        }, signal);
        if (signal?.aborted) return;
      }
    }
    if (begin && targets.at(-1)?.[0].properties.role === 'end') {
      await this._animate(api, this.layers.end, { action: 'show' });
      await this._animate(api, begin, { action: 'hide' });
      return;
    }
    await this._animate(api, this.layers.end, { action: 'fade_in', duration: step.duration }, signal);
  }

  /** @private The layers of a step scope that the current element has. */
  _scopeLayers(scope) {
    return (SCOPE_LAYERS[scope] || SCOPE_LAYERS.all).map((key) => this.layers[key]).filter(Boolean);
  }

  /** @private One step on one layer by the Map module; a failure does not stop the story. */
  async _animate(api, layer, step, signal = null) {
    if (!layer || typeof api.animateLayer !== 'function') return;
    try {
      await api.animateLayer(layer.id, step, { signal });
    } catch (error) {
      console.warn('Story map: animation step failed', step.action, error);
    }
  }

  /** @private The map API, or null. */
  async _api() {
    try {
      return (await this.getMap?.()) || null;
    } catch {
      return null;
    }
  }

  /** @private The title of the layers now. */
  _title() {
    return String((typeof this.title === 'function' ? this.title() : this.title) || 'Story');
  }

  /**
   * @private A layer in the active document of the map; `startHidden`: added hidden (an animation shows it later).
   * @returns {Promise<{id: string, documentId: *}|null>}
   */
  async _add(api, title, source, style, { startHidden = false } = {}) {
    if (typeof api.addLayer !== 'function') return null;
    // the background map document of the story (review 3, 2026-11-20), else the active one
    const own = this._documentId === undefined ? this.map.background?.mapDocument : this._documentId;
    const documentId = Number(own) || (api.getActiveMapDocument?.()?.id ?? null);
    const clears = this._clears;
    const layer = await api.addLayer({ title, visible: true, selectable: true, source, style: { ...style },
      ...(startHidden ? { options: { startHidden: true } } : {}) },
      documentId != null ? { documentId } : {});
    if (layer?.id == null) return null;
    const added = { id: layer.id, documentId };
    if (clears !== this._clears) {
      // cleared while it was added: it would stay on the map
      await this._drop(api, added);
      return null;
    }
    return added;
  }

  /** @private Remove a layer that is not kept in `this.layers` (it may be gone already). */
  async _drop(api, layer) {
    if (!layer) return;
    await Promise.resolve(api.removeLayer?.(layer.id, layer.documentId != null ? { documentId: layer.documentId } : {})).catch(() => {});
  }

  /** @private Remove one of the layers from its document (it may be gone already). */
  async _remove(api, key) {
    const layer = this.layers[key];
    this.layers[key] = null;
    if (!layer) return;
    try {
      await api.removeLayer?.(layer.id, layer.documentId != null ? { documentId: layer.documentId } : {});
    } catch {
      // removed by the visitor in the map's legend, or its document is gone
    }
  }
}
