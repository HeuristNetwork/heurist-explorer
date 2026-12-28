/**
 * @file DrawGeometryService.js
 * @brief Engine-neutral WKT and GeoJSON conversion for map drawing.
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

import wellknown from 'wellknown';

const LEGACY_PREFIXES = new Set(['m', 'pl', 'l', 'c', 'r', 'p']);

/** Converts between WKT, legacy Heurist geometry strings, and GeoJSON for the drawing session. */
export class DrawGeometryService {
  /**
   * Parse a drawing value into GeoJSON.
   *
   * @param {*} value GeoJSON object, JSON string, WKT string, legacy-prefixed WKT, or bare coordinate list.
   * @param {{mode?: string}} [options] `mode` selects rectangle interpretation for a 2-point coordinate list.
   * @returns {object|null} Parsed GeoJSON geometry, or `null` for empty input.
   * @throws {Error} When the value is not valid WKT or GeoJSON.
   */
  parse(value, options = {}) {
    if (value == null || value === '') return null;
    if (typeof value === 'object') return clone(value);
    let text = String(value).trim();
    if (!text) return null;
    if (text.startsWith('{') || text.startsWith('[')) return JSON.parse(text);
    const match = text.match(/^(\S{1,2})\s+([\s\S]+)$/);
    if (match && LEGACY_PREFIXES.has(match[1].toLowerCase())) text = match[2];
    const simple = parseSimpleCoordinates(text, options.mode);
    if (simple) return simple;
    const geometry = wellknown.parse(normalizeWkt(text));
    if (!geometry) throw new Error('The supplied geometry is not valid WKT or GeoJSON');
    return geometry;
  }

  /**
   * Serialize a GeoJSON value (or Feature/FeatureCollection) to `{type, wkt, geojson}`.
   *
   * @param {object} geojson GeoJSON geometry, Feature, or FeatureCollection.
   * @returns {{type: string, wkt: string, geojson: object}|null} Serialized geometry, or `null` when empty.
   * @throws {Error} When the geometry cannot be converted to WKT.
   */
  serialize(geojson) {
    const geometry = toGeometry(geojson);
    if (!geometry) return null;
    const wkt = wellknown.stringify(geometry);
    if (!wkt) throw new Error('Cannot convert the drawing to WKT');
    return {
      type: legacyTypeCode(geometry),
      wkt,
      geojson: clone(geojson)
    };
  }
}

/**
 * Normalize the white space of a WKT written on several lines (2026-12-28): wellknown refuses a space or line break
 * after "(" in POINT and LINESTRING, and more than one space between the numbers of a pair.
 *
 * @param {string} text WKT string.
 * @returns {string} The same WKT on one line.
 */
function normalizeWkt(text) {
  return text.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')');
}

/** Parse a whitespace/comma-separated list of bare numeric coordinates into a Point/Polygon/MultiPoint geometry. */
function parseSimpleCoordinates(text, mode) {
  if (/[A-Za-z(){}\[\]]/.test(text)) return null;
  const values = text.replace(/,/g, ' ').trim().split(/\s+/).map(Number);
  if (!values.length || values.some((value) => !Number.isFinite(value)) || values.length % 2) return null;
  const coordinates = [];
  for (let index = 0; index < values.length; index += 2) coordinates.push([values[index], values[index + 1]]);
  if (coordinates.length === 1) return { type: 'Point', coordinates: coordinates[0] };
  if (['rectangle', 'image'].includes(mode) && coordinates.length === 2) {
    const [[x1, y1], [x2, y2]] = coordinates;
    return {
      type: 'Polygon',
      coordinates: [[[x1, y1], [x2, y1], [x2, y2], [x1, y2], [x1, y1]]]
    };
  }
  return { type: 'MultiPoint', coordinates };
}

/** The multi type of each single geometry type (several drawn shapes of one type are stored as one multi geometry). */
const MULTI_TYPES = Object.freeze({ Point: 'MultiPoint', LineString: 'MultiLineString', Polygon: 'MultiPolygon' });

/**
 * The single parts of a geometry as features (2026-12-08): a MultiPolygon becomes its polygons, a MultiLineString its
 * lines, a MultiPoint its points, a GeometryCollection its members. Leaflet makes one layer of a multi geometry with
 * nested coordinates, which Leaflet.draw can not edit (record 13701: "Cannot read properties of null (reading 'lat')");
 * each part is one editable shape.
 *
 * @param {object} geojson GeoJSON geometry, Feature or FeatureCollection.
 * @returns {Array<object>} Features with Point, LineString or Polygon geometries.
 */
export function singleParts(geojson) {
  const parts = [];
  const add = (geometry, properties = {}) => {
    if (!geometry || typeof geometry !== 'object') return;
    if (geometry.type === 'GeometryCollection') {
      for (const member of geometry.geometries || []) add(member, properties);
      return;
    }
    const single = Object.keys(MULTI_TYPES).find((type) => MULTI_TYPES[type] === geometry.type);
    if (single) {
      for (const coordinates of geometry.coordinates || []) parts.push({ type: 'Feature', properties, geometry: { type: single, coordinates } });
      return;
    }
    if (MULTI_TYPES[geometry.type]) parts.push({ type: 'Feature', properties, geometry });
  };
  if (geojson?.type === 'FeatureCollection') for (const feature of geojson.features || []) add(feature?.geometry, feature?.properties || {});
  else if (geojson?.type === 'Feature') add(geojson.geometry, geojson.properties || {});
  else add(geojson);
  return parts;
}

/**
 * Extract a bare geometry from a GeoJSON value, unwrapping Feature/FeatureCollection. As the legacy editor
 * (wellknown.js stringifyMultiWKT, 2026-12-08): shapes are grouped by type, several shapes of one type are one multi
 * geometry (MULTIPOLYGON as stored; was a GEOMETRYCOLLECTION), several types a collection of these groups.
 */
function toGeometry(value) {
  if (!value || typeof value !== 'object') return null;
  if (value.type === 'Feature') return value.geometry || null;
  if (value.type === 'FeatureCollection') {
    const geometries = value.features.map((feature) => feature?.geometry).filter(Boolean);
    if (!geometries.length) return null;
    if (geometries.length === 1) return geometries[0];
    const groups = [];
    for (const type of Object.keys(MULTI_TYPES)) {
      const ofType = geometries.filter((geometry) => geometry.type === type);
      if (ofType.length === 1) groups.push(ofType[0]);
      else if (ofType.length > 1) groups.push({ type: MULTI_TYPES[type], coordinates: ofType.map((geometry) => geometry.coordinates) });
    }
    groups.push(...geometries.filter((geometry) => !MULTI_TYPES[geometry.type]));
    return groups.length === 1 ? groups[0] : { type: 'GeometryCollection', geometries: groups };
  }
  return value.coordinates || value.geometries ? value : null;
}

/** Map a GeoJSON geometry type to its legacy single/double-letter Heurist type code. */
function legacyTypeCode(geometry) {
  if (!geometry) return 'm';
  if (geometry.type === 'Point') return 'p';
  if (geometry.type === 'LineString') return 'l';
  if (geometry.type === 'Polygon') return 'pl';
  return 'm';
}

/** Deep-clone a JSON-safe value, tolerating `null`/`undefined`. */
function clone(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
