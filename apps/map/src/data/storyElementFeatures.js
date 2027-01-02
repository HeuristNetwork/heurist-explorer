/**
 * @file storyElementFeatures.js
 * @brief Story elements in an ordinary map layer (plan 27q4 §12): `/map` with `story=1` gives a story element one
 *        feature with `properties.story = {begin, transition, end, settings}` (its places by role and the text of its
 *        field Animation and Styles 2-1090). Here that feature becomes the features of the story map — the places by
 *        role, the line of *Connect the places* and its arrows (`elementFeatures`) — with the settings of the element
 *        over those of the layer (the layer's own 2-1090, `storyStyles`). The symbology of a role (with its thematic
 *        maps) goes into `properties._style` of the feature (normalised, the layer symbol as default); the resolver
 *        uses it instead of the layer style. Without any settings: the places only, no line.
 *        The same for any record of a Query Source with a network (`network`, plan 27q4 §24).
 *
 *   const geoJson = expandStoryFeatures(response, { storyStyles: layer.storyStyles, symbol: layer.style.symbol });
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-map
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { elementFeatures } from '#shared/widgets/storymap/storyMapModel.js';
import { DRAWN_ROLES, combinedThematicSymbology, effectiveMap, elementMapSettings } from '#shared/widgets/storymap/storyMapPatterns.js';
import { activeNetwork } from '#shared/widgets/storymap/networkSettings.js';
import { arrowStyle, turnedArrows } from '#shared/widgets/storymap/storyMapBinding.js';
import { detectGeometryTypes } from '../utils/geometryTypes.js';
import { normalizeLayerStyle } from '../utils/normalizeLayerStyle.js';

/** @returns {boolean} A plain object. */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** The symbology role of a feature role: arrows and the line use the line, the element's own geometry the begin. */
const symbologyRole = (role) => (role === 'arrow' ? 'line' : (role === 'place' ? 'begin' : role));

/** Properties of an individual feature that belong to its place, not to its record. */
const PLACE_PROPERTIES = Object.freeze(['_role', '_settings', '_geoRecordID', '_geoRecordTypeID', '_geoFieldID', '_path']);

/**
 * Whether a GeoJSON has features with places by role: `properties.story`, or `_role` of an individual feature.
 *
 * @param {object} geoJson
 * @returns {boolean}
 */
export function hasStoryFeatures(geoJson) {
  return Array.isArray(geoJson?.features)
    && geoJson.features.some((feature) => isObject(feature?.properties?.story) || Boolean(feature?.properties?._role));
}

/** The element of elementFeatures for the properties of a record and its places by role. */
const elementOf = (properties, places) => ({
  id: properties.rec_ID,
  title: properties.rec_Title,
  rectype: properties.rec_RecTypeID,
  places: { begin: places.begin || [], transition: places.transition || [], end: places.end || [] }
});

/**
 * The features of a GeoJSON with each story element feature replaced by its places by role, its connecting line and
 * arrows. Other features stay as they are. Every new feature keeps the properties of the element (rec_ID, title,
 * `when`), so selection, popup and the time filter act on the element.
 *
 * With the `network` of a Query Source (27q4 §24) any record is such an element. With *Individual Linked Map Features*
 * the features of the places come one by one (`_role`): they stay as they are — the linked record, its path in the
 * popup and its thematic values — and get the symbology of their role; the lines and arrows of the record are added.
 *
 * @param {object} geoJson FeatureCollection of `/map` (story=1).
 * @param {object} [options]
 * @param {string|object|null} [options.storyStyles] The layer's field Animation and Styles (2-1090): the defaults.
 * @param {object} [options.symbol] Normalised layer symbol: the default of the role symbologies.
 * @param {object|null} [options.network] Network of the Query Source: over the layer's defaults, under the own settings
 *        of a story element.
 * @returns {object} The same collection when it has no story elements, else a new one with `roleStyles` (the legend,
 *          roleStyleSummary).
 */
export function expandStoryFeatures(geoJson, { storyStyles = null, symbol = null, network = null } = {}) {
  if (!hasStoryFeatures(geoJson)) return geoJson;
  const active = activeNetwork(network);
  const layerMap = active
    ? effectiveMap(elementMapSettings(storyStyles), { connect: active.connect, symbology: active.symbology })
    : elementMapSettings(storyStyles);
  const defaults = isObject(symbol) ? { symbol } : {};
  // one normalised style per symbology (the same JSON for many elements)
  const styles = new Map();
  const styleOf = (symbology, role) => {
    if (!isObject(symbology) && role !== 'arrow') return null;
    const key = `${role === 'arrow' ? 'arrow' : 'role'}:${JSON.stringify(symbology ?? null)}`;
    if (!styles.has(key)) {
      // all thematic maps of the role in force (no legend to choose one)
      const source = role === 'arrow' ? arrowStyle(combinedThematicSymbology(symbology) ?? symbol) : combinedThematicSymbology(symbology);
      styles.set(key, normalizeLayerStyle(source, defaults));
    }
    return styles.get(key);
  };
  // the parts of an element (places, lines, arrows), each with its style
  const partsOf = (element, map) => {
    const parts = elementFeatures(element, { connect: map.connect || 'none' });
    const arrows = turnedArrows(parts.filter((part) => part.properties.role === 'arrow'));
    return parts.map((item) => (item.properties.role === 'arrow' ? arrows.shift() : item))
      .map((part) => ({ part, role: part.properties.role, style: styleOf(map.symbology?.[symbologyRole(part.properties.role)], part.properties.role) }));
  };
  const features = [];
  const individual = new Map(); // record → its features by role, in their order
  for (const feature of geoJson.features) {
    const story = feature?.properties?.story;
    if (feature?.properties?._role) {
      const id = feature.properties.rec_ID;
      if (!individual.has(id)) individual.set(id, { begin: [], transition: [], end: [] });
      individual.get(id)[feature.properties._role]?.push(feature);
      continue;
    }
    if (!isObject(story)) {
      features.push(feature);
      continue;
    }
    const { story: _story, ...properties } = feature.properties;
    const map = effectiveMap(layerMap, elementMapSettings(story.settings));
    partsOf(elementOf(properties, story), map).forEach(({ part, role, style }, index) => {
      features.push({
        type: 'Feature',
        id: `${feature.id ?? properties.rec_ID}:${role}:${index + 1}`,
        geometry: part.geometry,
        properties: { ...part.properties, ...properties, ...(style ? { _style: style } : {}) }
      });
    });
  }
  for (const [id, byRole] of individual) {
    const places = [...byRole.begin, ...byRole.transition, ...byRole.end];
    const first = places[0].properties;
    const record = Object.fromEntries(Object.entries(first).filter(([key]) => !PLACE_PROPERTIES.includes(key)));
    const map = effectiveMap(layerMap, elementMapSettings(first._settings));
    const geometries = Object.fromEntries(Object.entries(byRole).map(([role, items]) => [role, items.map((item) => item.geometry)]));
    // the places come first, in the order of the roles: the same order as `places`
    partsOf(elementOf(record, geometries), map).forEach(({ part, role, style }, index) => {
      const place = places[index];
      const { _role: _roleName, _settings: _own, ...own } = place ? place.properties : record;
      features.push({
        type: 'Feature',
        id: place ? place.id : `${id}:${role}:${index + 1}`,
        geometry: part.geometry,
        properties: { ...part.properties, ...own, ...(style ? { _style: style } : {}) }
      });
    });
  }
  const shared = effectiveMap(layerMap).symbology;
  return { ...geoJson, features, roleStyles: roleStyleSummary(features, (role) => styleOf(shared[role], role)) };
}

/**
 * What the legend needs of the styles by role (27q4 §24.5): the styles of the Query Source or of the layer's 2-1090 that
 * are on the map, each once with its roles. Own styles of single story elements are not in it (there may be hundreds),
 * nor the arrows (they follow the line).
 *
 * @param {Array<object>} features Features of expandStoryFeatures.
 * @param {(role: string) => object|null} styleOf The normalised style of a role for the whole layer.
 * @returns {{items: Array<{roles: string[], style: object, geometryTypes: object}>, layerGeometryTypes: object|null}}
 *          `layerGeometryTypes`: the geometries drawn with the style of the layer, null when nothing is.
 */
function roleStyleSummary(features, styleOf) {
  const roleOf = (feature) => symbologyRole(feature.properties?.role);
  const typesOf = (list) => detectGeometryTypes({ type: 'FeatureCollection', features: list });
  const drawn = features.filter((feature) => feature.properties?.role !== 'arrow');
  const items = [];
  for (const role of DRAWN_ROLES) {
    const style = styleOf(role);
    if (!style || !drawn.some((feature) => roleOf(feature) === role && feature.properties._style === style)) continue;
    const item = items.find((other) => other.style === style);
    if (item) item.roles.push(role);
    else items.push({ roles: [role], style });
  }
  for (const item of items) {
    item.geometryTypes = typesOf(drawn.filter((feature) => feature.properties?._style === item.style && item.roles.includes(roleOf(feature))));
  }
  const plain = drawn.filter((feature) => !feature.properties?._style);
  return { items, layerGeometryTypes: plain.length ? typesOf(plain) : null };
}

/**
 * Own styles of inline features (the places a story map keeps, 27q4 §15): a raw symbology in
 * `properties._symbology` (a symbol or `{symbol, thematic}`) becomes the normalised `properties._style` (the layer
 * symbol as default; one object per symbology, as in expandStoryFeatures).
 *
 * @param {object} geoJson FeatureCollection.
 * @param {object} [symbol] Normalised layer symbol.
 * @returns {object} The same collection when no feature has `_symbology`, else a new one.
 */
export function applyFeatureSymbologies(geoJson, symbol = null) {
  const features = Array.isArray(geoJson?.features) ? geoJson.features : [];
  if (!features.some((feature) => feature?.properties?._symbology)) return geoJson;
  const defaults = isObject(symbol) ? { symbol } : {};
  const styles = new Map();
  return {
    ...geoJson,
    features: features.map((feature) => {
      const { _symbology: symbology, ...properties } = feature?.properties || {};
      if (!isObject(symbology)) return feature;
      const key = JSON.stringify(symbology);
      if (!styles.has(key)) styles.set(key, normalizeLayerStyle(symbology, defaults));
      return { ...feature, properties: { ...properties, _style: styles.get(key) } };
    })
  };
}

/**
 * The thematic field codes of the own styles of the features (`_style`), for the thematic attributes request.
 *
 * @param {object} geoJson
 * @param {(style: object) => string[]} codesOf getAllThematicFieldCodes.
 * @returns {string[]}
 */
export function featureStyleThematicCodes(geoJson, codesOf) {
  const seen = new Set();
  const codes = new Set();
  for (const feature of geoJson?.features || []) {
    const style = feature?.properties?._style;
    if (!style || seen.has(style)) continue;
    seen.add(style);
    for (const code of codesOf(style)) codes.add(code);
  }
  return [...codes];
}
