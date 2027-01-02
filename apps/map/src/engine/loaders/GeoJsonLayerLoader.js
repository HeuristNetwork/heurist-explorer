/**
 * @file GeoJsonLayerLoader.js
 * @brief Loads query, record, or inline GeoJSON sources and produces normalized
 *        engine-neutral runtime layers.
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

import { normalizeGeoJson } from '../../utils/normalizeGeoJson.js';
import { detectGeometryTypes } from '../../utils/geometryTypes.js';
import {
  applyThematicAttributes,
  collectThematicRecordIds,
  getAllThematicFieldCodes
} from '../../thematic/thematicAttributes.js';
import { applyFeatureSymbologies, expandStoryFeatures, featureStyleThematicCodes } from '../../data/storyElementFeatures.js';

/** Loads Heurist query, record, and inline GeoJSON MapLayers. */
export class GeoJsonLayerLoader {
  /**
   * @param {object} options Loader dependencies.
   * @param {object} options.queryGeoData Provider used to load query/record GeoJSON.
   * @param {object|null} [options.thematicAttributes] Provider used to load thematic attribute values.
   */
  constructor({ queryGeoData, thematicAttributes = null }) {
    this.queryGeoData = queryGeoData;
    this.thematicAttributes = thematicAttributes;
  }

  /**
   * Load a query, record, or inline GeoJSON MapLayer, enriching thematic attributes where applicable.
   *
   * @param {object} mapLayer Normalized public MapLayer.
   * @param {object} context Layer-loading context (`reference`, `viewport`, `signal`, `application`).
   * @returns {Promise<object>} Engine-neutral runtime GeoJSON layer.
   * @throws {Error} When the source type is not `'heurist-query'`, `'record'`, or `'inline-geojson'`.
   */
  async load(mapLayer, context) {
    const source = mapLayer.source;
    let geoJson;

    switch (source.type) {
      case 'heurist-query':
        // The host wrapper has already reduced old/new search responses to an
        // effective query. This loader owns only map execution: /map paging,
        // the configured feature ceiling, and optional viewport extent.
        geoJson = await this.queryGeoData.searchAll({
          query: source.query,
          extent: context.viewport,
          limit: source.limit || mapLayer.options?.maxAllowedFeatures || 1000,
          maxFeatures: source.limit || mapLayer.options?.maxAllowedFeatures || 1000,
          simplify: source.simplify === true,
          geoFields: source.geoFields,
          network: source.network ?? null,
          geoOutputMode: source.geoOutputMode,
          signal: context.signal
        });
        break;
      case 'record':
        geoJson = await this.queryGeoData.getRecord(source.recordId, {
          simplify: source.simplify === true,
          geoFields: source.geoFields,
          network: source.network ?? null,
          geoOutputMode: source.geoOutputMode,
          signal: context.signal
        });
        break;
      case 'inline-geojson':
        geoJson = source.data;
        break;
      default:
        throw new Error(`Unsupported GeoJSON source type "${source.type}"`);
    }

    // story elements (`properties.story`, /map story=1) and records with a network: their places, line and styles
    // (plan 27q4 §12, §24)
    if (source.type !== 'inline-geojson') {
      geoJson = expandStoryFeatures(geoJson, {
        storyStyles: mapLayer.storyStyles ?? null, symbol: mapLayer.style?.symbol ?? null, network: source.network ?? null
      });
    } else {
      // own styles of inline features: the places a story map keeps (27q4 §15)
      geoJson = applyFeatureSymbologies(geoJson, mapLayer.style?.symbol ?? null);
    }

    // the styles by role for the legend (27q4 §24.5)
    const roleStyles = geoJson?.roleStyles ?? null;
    const id = context.reference.id ?? `map-layer-${context.reference.recordId}`;
    const normalizedGeoJson = normalizeGeoJson(geoJson, {
      layerId: id,
      sourceType: mapLayer.source.type
    });

    // inline features of records too: the thematic maps of a story map's role symbology (plan 27q4 §12)
    if (source.type === 'heurist-query' || source.type === 'record' || source.type === 'inline-geojson') {
      await this.enrichThematicAttributes(mapLayer, normalizedGeoJson, context);
    }

    return createGeoJsonRuntimeLayer(mapLayer, context, normalizedGeoJson, { normalized: true, roleStyles });
  }

  /**
   * Load thematic attributes without making geometry loading depend on enrichment success.
   *
   * @param {object} mapLayer Normalized public MapLayer.
   * @param {object} geoJson Normalized GeoJSON to enrich in place.
   * @param {object} context Layer-loading context.
   * @returns {Promise<object>} The (possibly enriched) `geoJson`, unchanged when enrichment is skipped or fails.
   * @throws {Error} When the thematic attribute request is aborted.
   */
  async enrichThematicAttributes(mapLayer, geoJson, context) {
    // the codes of the layer's thematic maps and of the own styles of story element features
    const fieldCodes = [...new Set([...getAllThematicFieldCodes(mapLayer.style), ...featureStyleThematicCodes(geoJson, getAllThematicFieldCodes)])];
    const recordIds = collectThematicRecordIds(geoJson);
    if (!fieldCodes.length || !recordIds.length || !this.thematicAttributes) return geoJson;

    try {
      const response = await this.thematicAttributes.load({
        recordIds,
        fieldCodes,
        signal: context.signal
      });
      applyThematicAttributes(geoJson, response);
    } catch (error) {
      if (isAbortError(error) || context.signal?.aborted) throw error;
      const message = `Thematic attributes could not be loaded for layer \"${mapLayer.title || context.reference.id}\"`;
      console.warn(message, error);
      context.application?.dispatch?.('heurist-map-warning', {
        code: 'thematic-attributes-unavailable',
        message,
        layerId: context.reference.id ?? null,
        error: serializeError(error)
      });
    }
    return geoJson;
  }
}

/**
 * Build the engine-neutral runtime layer shape shared by every GeoJSON-backed MapLayer.
 *
 * @param {object} mapLayer Normalized public MapLayer.
 * @param {object} context Layer-loading context.
 * @param {object} geoJson Raw or already-normalized GeoJSON.
 * @param {{normalized?: boolean, roleStyles?: object|null}} [options] Pass `normalized: true` when `geoJson` has already
 *        been normalized; `roleStyles`: the styles by role for the legend (expandStoryFeatures).
 * @returns {object} Engine-neutral runtime GeoJSON layer.
 */
export function createGeoJsonRuntimeLayer(mapLayer, context, geoJson, { normalized = false, roleStyles = null } = {}) {
  const id = context.reference.id ?? `map-layer-${context.reference.recordId}`;
  return {
    id,
    recordId: mapLayer.id,
    title: mapLayer.title,
    description: mapLayer.description,
    type: 'geojson',
    visible: mapLayer.visible !== false,
    visibilityMinZoom: mapLayer.options?.effectiveMinZoom ?? mapLayer.options?.minZoom,
    visibilityMaxZoom: mapLayer.options?.effectiveMaxZoom ?? mapLayer.options?.maxZoom,
    selectable: mapLayer.selectable !== false,
    data: normalized
      ? geoJson
      : normalizeGeoJson(geoJson, { layerId: id, sourceType: mapLayer.source.type }),
    resultMeta: normalizeResultMeta(geoJson?.meta),
    geometryTypes: detectGeometryTypes(geoJson),
    roleStyles,
    recordTypeIds: collectRecordTypeIds(geoJson),
    iconContext: createIconContext(context.application?.config),
    style: mapLayer.style,
    popup: normalizePopup(mapLayer.options?.popup, mapLayer.options?.popupTemplate),
    options: mapLayer.options,
    source: mapLayer.source,
    order: context.reference.order ?? 0
  };
}

/** Normalize a layer's popup configuration, merging in an optional report template name. */
function normalizePopup(value, template = null) {
  if (value === false) {
    return { enabled: false };
  }
  const popup = value && typeof value === 'object' ? value : {};
  return {
    enabled: popup.enabled !== false,
    titleField: popup.titleField || null,
    fields: Array.isArray(popup.fields) ? [...popup.fields] : [],
    showRecordId: popup.showRecordId !== false,
    template: typeof template === 'string' && template.trim() ? template : null
  };
}

/** Normalize a GeoJSON response's `meta` block to the runtime layer's `resultMeta` shape. */
function normalizeResultMeta(value) {
  if (!value || typeof value !== 'object') return null;
  const numberOrNull = (item) => {
    const number = Number(item);
    return Number.isFinite(number) && number >= 0 ? number : null;
  };
  return {
    totalRecords: numberOrNull(value.totalRecords ?? value.total),
    returnedRecords: numberOrNull(value.returnedRecords),
    returnedFeatures: numberOrNull(value.returnedFeatures),
    offset: numberOrNull(value.offset) ?? 0,
    limit: numberOrNull(value.limit),
    isPartial: value.isPartial === true
  };
}

/** Whether an error is an `AbortError`. */
function isAbortError(error) {
  return error?.name === 'AbortError';
}

/** Reduce an error to a plain `{name, message}` object safe to include in a dispatched event. */
function serializeError(error) {
  return {
    name: error?.name || 'Error',
    message: error?.message || String(error || 'Unknown error')
  };
}

/**
 * @deprecated Viewports are now sent to /map as the separate extent parameter.
 * @param {*} query Query, returned unchanged.
 * @param {*} bounds Unused.
 * @returns {*} `query`, unchanged.
 */
export function addViewportToQuery(query, bounds) {
  void bounds;
  return query;
}

/** Collect the distinct record-type IDs present across a GeoJSON's features. */
function collectRecordTypeIds(geoJson) {
  const ids = new Set();
  for (const feature of geoJson?.features || []) {
    const value = feature?.properties?.heurist?.recordTypeId ?? feature?.properties?.rec_RecTypeID;
    const id = Number(value);
    if (Number.isInteger(id) && id > 0) ids.add(id);
  }
  return [...ids];
}

/** Build the record-icon base URL/database context from the application config, or `null` when unconfigured. */
function createIconContext(config = {}) {
  const apiBaseUrl = String(config?.apiBaseUrl || '').replace(/\/+$/, '');
  if (!apiBaseUrl || !config?.database) return null;
  const baseUrl = apiBaseUrl.replace(/\/api$/i, '') + '/';
  return { baseUrl, database: String(config.database) };
}
