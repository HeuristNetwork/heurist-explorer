/**
 * @file storyElementFeatures.js
 * @brief Story elements in an ordinary map layer (plan 27q4 §12): `/map` with `story=1` gives a story element one
 *        feature with `properties.story = {begin, transition, end, settings}` (its places by role and the text of its
 *        field Animation and Styles 2-1090). Here that feature becomes the features of the story map — the places by
 *        role, the line of *Connect the places* and its arrows (`elementFeatures`) — with the settings of the element
 *        over those of the layer (the layer's own 2-1090, `storyStyles`). The symbology of a role (with its thematic
 *        maps) goes into `properties._style` of the feature (normalised, the layer symbol as default); the resolver
 *        uses it instead of the layer style. Without any settings: the places only, no line.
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
import { combinedThematicSymbology, effectiveMap, elementMapSettings } from '#shared/widgets/storymap/storyMapPatterns.js';
import { arrowStyle, turnedArrows } from '#shared/widgets/storymap/storyMapBinding.js';
import { normalizeLayerStyle } from '../utils/normalizeLayerStyle.js';

/** @returns {boolean} A plain object. */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/** The symbology role of a feature role: arrows and the line use the line, the element's own geometry the begin. */
const symbologyRole = (role) => (role === 'arrow' ? 'line' : (role === 'place' ? 'begin' : role));

/**
 * Whether a GeoJSON has story element features (`properties.story`).
 *
 * @param {object} geoJson
 * @returns {boolean}
 */
export function hasStoryFeatures(geoJson) {
  return Array.isArray(geoJson?.features) && geoJson.features.some((feature) => isObject(feature?.properties?.story));
}

/**
 * The features of a GeoJSON with each story element feature replaced by its places by role, its connecting line and
 * arrows. Other features stay as they are. Every new feature keeps the properties of the element (rec_ID, title,
 * `when`), so selection, popup and the time filter act on the element.
 *
 * @param {object} geoJson FeatureCollection of `/map` (story=1).
 * @param {object} [options]
 * @param {string|object|null} [options.storyStyles] The layer's field Animation and Styles (2-1090): the defaults.
 * @param {object} [options.symbol] Normalised layer symbol: the default of the role symbologies.
 * @returns {object} The same collection when it has no story elements, else a new one.
 */
export function expandStoryFeatures(geoJson, { storyStyles = null, symbol = null } = {}) {
  if (!hasStoryFeatures(geoJson)) return geoJson;
  const layerMap = elementMapSettings(storyStyles);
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
  const features = [];
  for (const feature of geoJson.features) {
    const story = feature?.properties?.story;
    if (!isObject(story)) {
      features.push(feature);
      continue;
    }
    const { story: _story, ...properties } = feature.properties;
    const map = effectiveMap(layerMap, elementMapSettings(story.settings));
    const element = {
      id: properties.rec_ID,
      title: properties.rec_Title,
      rectype: properties.rec_RecTypeID,
      places: { begin: story.begin || [], transition: story.transition || [], end: story.end || [] }
    };
    const parts = elementFeatures(element, { connect: map.connect || 'none' });
    const arrows = turnedArrows(parts.filter((part) => part.properties.role === 'arrow'));
    let index = 0;
    for (const part of parts.map((item) => (item.properties.role === 'arrow' ? arrows.shift() : item))) {
      const role = part.properties.role;
      const style = styleOf(map.symbology?.[symbologyRole(role)], role);
      index += 1;
      features.push({
        type: 'Feature',
        id: `${feature.id ?? properties.rec_ID}:${role}:${index}`,
        geometry: part.geometry,
        properties: { ...part.properties, ...properties, ...(style ? { _style: style } : {}) }
      });
    }
  }
  return { ...geoJson, features };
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
