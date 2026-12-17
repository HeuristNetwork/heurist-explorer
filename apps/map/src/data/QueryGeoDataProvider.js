/**
 * @file QueryGeoDataProvider.js
 * @brief Loads record and query GeoJSON from the public map API, including paging, POST
 *        fallback, validation, and cancellation.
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

import { HeuristApiError } from '#shared/api';
import { activeNetwork } from '#shared/widgets/storymap/networkSettings.js';

const DEFAULT_LIMIT = 1000;
const MAX_LIMIT = 5000;

/** Loads GeoJSON from the public `/map` endpoints, with paging, POST fallback, and validation. */
export class QueryGeoDataProvider {
  /** @param {{apiClient: object}} options Heurist API client. */
  constructor({ apiClient }) {
    this.apiClient = apiClient;
  }

  /**
   * Load GeoJSON for one Heurist record.
   *
   * @param {number|string} recordId Heurist record ID.
   * @param {object} [options] Load options.
   * @param {boolean} [options.simplify=false] Request simplified geometry.
   * @param {Array<string>|null} [options.geoFields] Restrict to specific geo field paths.
   * @param {object|null} [options.network] Network on the map (networkSettings.js): the places by role of the record.
   * @param {string} [options.geoOutputMode='records'] `'records'` or `'features'` output shape.
   * @param {object|null} [options.extent] Viewport bounds to restrict results to; see `normalizeExtent`.
   * @param {AbortSignal} [options.signal] Abort signal for cancellation.
   * @returns {Promise<object>} Validated GeoJSON `FeatureCollection` with a `meta` object; `when: true` asks for the
   *   time spans of the records (`properties.when`, filter by the timeline range, plan 41 §4); `story: true` the places
   *   by role and the Animation and Styles of story elements (`properties.story`, plan 27q4 §12).
   * @throws {TypeError} When `recordId` is not a positive integer.
   * @throws {HeuristApiError} When the response is not a valid GeoJSON `FeatureCollection`.
   */
  async getRecord(recordId, {
    simplify = false,
    geoFields = null,
    network = null,
    geoOutputMode = 'records',
    extent = null,
    signal
  } = {}) {
    const id = requireRecordId(recordId);
    const normalizedExtent = normalizeExtent(extent);
    const response = await this.apiClient.get(`/map/${id}`, {
      query: {
        simplify,
        when: true,
        story: true,
        geoOutputMode: normalizeOutputMode(geoOutputMode),
        ...(Array.isArray(geoFields) && geoFields.length ? { geofields: geoFields.join(',') } : {}),
        ...networkParams(network, true),
        ...(normalizedExtent ? { extent: normalizedExtent } : {})
      },
      signal
    });
    return validateGeoJsonResponse(response);
  }

  /**
   * Load one page of GeoJSON for a Heurist query.
   *
   * @param {object} options Search options.
   * @param {*} options.query Heurist query (string or object); required.
   * @param {number} [options.limit=DEFAULT_LIMIT] Page size, capped at `MAX_LIMIT`.
   * @param {number} [options.offset=0] Page offset.
   * @param {boolean} [options.simplify=false] Request simplified geometry.
   * @param {Array<string>|null} [options.geoFields] Restrict to specific geo field paths.
   * @param {object|null} [options.network] Network on the map (networkSettings.js): the places by role of each record.
   * @param {string} [options.geoOutputMode='records'] `'records'` or `'features'` output shape.
   * @param {object|null} [options.extent] Viewport bounds to restrict results to; see `normalizeExtent`.
   * @param {'auto'|'get'|'post'} [options.method='auto'] `'auto'` posts for object queries, geo-field
   *   selections, or long query strings; otherwise GETs.
   * @param {AbortSignal} [options.signal] Abort signal for cancellation.
   * @returns {Promise<object>} Validated GeoJSON `FeatureCollection` with a `meta` object.
   * @throws {TypeError} When `query` is empty.
   * @throws {HeuristApiError} When the response is not a valid GeoJSON `FeatureCollection`.
   */
  async search({
    query,
    limit = DEFAULT_LIMIT,
    offset = 0,
    simplify = false,
    geoFields = null,
    network = null,
    geoOutputMode = 'records',
    extent = null,
    method = 'auto',
    signal
  }) {
    if (query === undefined || query === null || query === '') {
      throw new TypeError('A Heurist query is required');
    }

    const normalizedLimit = normalizeLimit(limit);
    const normalizedOffset = normalizeOffset(offset);
    const normalizedExtent = normalizeExtent(extent);
    const normalizedOutputMode = normalizeOutputMode(geoOutputMode);
    const hasGeoFields = Array.isArray(geoFields) && geoFields.length > 0;
    const usePost = method === 'post'
      || (method === 'auto' && (hasGeoFields || Boolean(activeNetwork(network)) || shouldUsePost(query)));

    const response = usePost
      ? await this.apiClient.post('/map', {
          body: {
            query,
            limit: normalizedLimit,
            offset: normalizedOffset,
            simplify: Boolean(simplify),
            when: true,
            story: true,
            geoOutputMode: normalizedOutputMode,
            ...(normalizedExtent ? { extent: normalizedExtent } : {}),
            ...(hasGeoFields ? { geofields: geoFields } : {}),
            ...networkParams(network)
          },
          signal
        })
      : await this.apiClient.get('/map', {
          query: {
            q: query,
            limit: normalizedLimit,
            offset: normalizedOffset,
            simplify: Boolean(simplify),
            when: true,
            story: true,
            geoOutputMode: normalizedOutputMode,
            ...(normalizedExtent ? { extent: normalizedExtent } : {}),
            ...(hasGeoFields ? { geofields: geoFields } : {}),
            ...networkParams(network)
          },
          signal
        });

    return validateGeoJsonResponse(response);
  }

  /**
   * Load every API page for a query and merge them into one FeatureCollection.
   *
   * @param {object} options Search options; see `search`, plus:
   * @param {number} [options.maxPages=100] Safety cap on the number of pages fetched.
   * @param {number|null} [options.maxFeatures] Stop once this many features have been collected.
   * @returns {Promise<{type: 'FeatureCollection', features: Array<object>, meta: object}>} Merged FeatureCollection.
   * @throws {HeuristApiError} When the safety page limit is exceeded before the query completes.
   */
  async searchAll({
    query,
    limit = DEFAULT_LIMIT,
    simplify = false,
    geoFields = null,
    network = null,
    geoOutputMode = 'records',
    extent = null,
    method = 'auto',
    signal,
    maxPages = 100,
    maxFeatures = null
  }) {
    const pageSize = normalizeLimit(limit);
    const featureLimit = normalizeFeatureLimit(maxFeatures);
    const features = [];
    let offset = 0;
    let page = 0;
    let latestMeta = {};
    const linkedRecords = new Map();
    const paths = {};
    let complete = false;
    let truncatedByFeatureLimit = false;

    while (page < maxPages) {
      throwIfAborted(signal);

      if (featureLimit != null && features.length >= featureLimit) {
        complete = true;
        break;
      }

      const response = await this.search({
        query,
        limit: pageSize,
        offset,
        simplify,
        geoFields,
        network,
        geoOutputMode,
        extent,
        method,
        signal
      });

      const remaining = featureLimit == null
        ? response.features.length
        : Math.max(0, featureLimit - features.length);
      const accepted = featureLimit == null
        ? response.features
        : response.features.slice(0, remaining);
      if (accepted.length < response.features.length) {
        truncatedByFeatureLimit = true;
      }
      features.push(...accepted);
      latestMeta = response.meta || {};
      for (const record of response.meta?.records || []) {
        const id = Number(record?.rec_ID);
        if (Number.isInteger(id) && id > 0) linkedRecords.set(id, record);
      }
      Object.assign(paths, response.meta?.paths || {});
      page += 1;

      const total = Number(latestMeta.totalRecords ?? latestMeta.total);
      const received = response.features.length;
      const returnedRecords = Number(latestMeta.returnedRecords);
      const recordStep = Number.isFinite(returnedRecords) && returnedRecords >= 0
        ? returnedRecords
        : received;
      offset += recordStep;

      if ((featureLimit != null && features.length >= featureLimit)
        || recordStep === 0
        || (Number.isFinite(total) && offset >= total)) {
        complete = true;
        break;
      }
    }

    if (!complete && page >= maxPages) {
      throw new HeuristApiError(
        `GeoJSON search exceeded the safety limit of ${maxPages} pages`
      );
    }

    const totalRecords = Number(latestMeta.totalRecords ?? latestMeta.total);
    return {
      type: 'FeatureCollection',
      features,
      meta: {
        ...latestMeta,
        ...(linkedRecords.size ? { records: [...linkedRecords.values()] } : {}),
        ...(Object.keys(paths).length ? { paths } : {}),
        offset: 0,
        limit: pageSize,
        returnedFeatures: features.length,
        isPartial: truncatedByFeatureLimit
          || (Number.isFinite(totalRecords) ? offset < totalRecords : Boolean(latestMeta.isPartial))
      }
    };
  }
}

/** Validate a response is a GeoJSON `FeatureCollection` with a `meta` object, throwing a `HeuristApiError` otherwise. */
function validateGeoJsonResponse(value) {
  if (!value || value.type !== 'FeatureCollection' || !Array.isArray(value.features)) {
    throw new HeuristApiError(
      'The map API returned an invalid GeoJSON FeatureCollection'
    );
  }

  if (!value.meta || typeof value.meta !== 'object') {
    throw new HeuristApiError('The map API response is missing its meta object');
  }

  return value;
}

/**
 * Request parameters of the network of a Query Source (plan 27q4 §24): the places by role of each record; the begin
 * places are `geofields`.
 *
 * @param {object|null} network Network settings.
 * @param {boolean} [joined=false] Lists as text (GET).
 * @returns {object} Empty without an active network.
 */
function networkParams(network, joined = false) {
  const active = activeNetwork(network);
  if (!active) return {};
  const list = (codes) => (joined ? codes.join(',') : codes);
  const { transition, end } = active.places;
  return {
    network: true,
    ...(transition.length ? { transitionfields: list(transition) } : {}),
    ...(end.length ? { endfields: list(end) } : {})
  };
}

/** Whether a query should be sent via POST: object queries, or long query strings. */
function shouldUsePost(query) {
  return typeof query === 'object' || String(query).length > 1500;
}

/** Normalize a page-size limit to a positive integer, capped at `MAX_LIMIT`. */
function normalizeLimit(value) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) {
    return DEFAULT_LIMIT;
  }
  return Math.min(number, MAX_LIMIT);
}

/** Normalize an optional total-feature cap to a positive integer capped at `MAX_LIMIT`, or `null`. */
function normalizeFeatureLimit(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? Math.min(number, MAX_LIMIT) : null;
}

/** Normalize a page offset to a non-negative integer, defaulting to `0`. */
function normalizeOffset(value) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 ? number : 0;
}

/** Normalize a geo output mode to `'features'` or `'records'` (the default). */
function normalizeOutputMode(value) {
  return String(value || '').toLowerCase() === 'features' ? 'features' : 'records';
}

/**
 * Normalize engine-neutral viewport bounds without changing the stored query.
 *
 * @param {object|null} value Bounds with `west`/`south`/`east`/`north` properties.
 * @returns {{west: number, south: number, east: number, north: number}|null} Clamped bounds, or `null` when invalid.
 */
export function normalizeExtent(value) {
  if (!value || typeof value !== 'object') return null;
  const west = Number(value.west);
  const south = Number(value.south);
  const east = Number(value.east);
  const north = Number(value.north);
  if (![west, south, east, north].every(Number.isFinite)) return null;
  return {
    west: clamp(west, -180, 180),
    south: clamp(south, -90, 90),
    east: clamp(east, -180, 180),
    north: clamp(north, -90, 90)
  };
}

/** Clamp a number to `[min, max]`. */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** Normalize a value to a positive integer record id, or throw a `TypeError`. */
function requireRecordId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) {
    throw new TypeError('Record ID must be a positive integer');
  }
  return id;
}

/** Throw the abort signal's reason (or a generic `AbortError`) when it has already fired. */
function throwIfAborted(signal) {
  if (signal?.aborted) {
    throw signal.reason instanceof Error
      ? signal.reason
      : new DOMException('The request was aborted', 'AbortError');
  }
}
