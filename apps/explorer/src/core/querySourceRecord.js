/**
 * @file querySourceRecord.js
 * @brief Query Source record fields of a DataSource (save from the Query Source editor), and the
 *        short structure of the Quick editor (plan 21a).
 *
 * Port of `_saveDatasourceAsSource` of the legacy wrapper
 * (heurist hclient/modules/explorer/HeuristModuleExplorer.js) to the write
 * format of the new record API (plan 14): `details` keyed by field id, arrays of
 * values, `[]` clears a field. Only the fields the Query Source editor owns are
 * given, so an update (PATCH) keeps every other field of the record (summary,
 * creators, licence...).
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

import { $HR } from '#shared/ui';
import { lostQueryParameters } from '#shared/data/queryParameters.js';
import { normalizeNetwork } from '#shared/widgets/storymap/networkSettings.js';

/** Title of a source saved without one. */
export const DEFAULT_SOURCE_TITLE = 'New Query Source';

/**
 * Fields of a Query Source record for a DataSource.
 *
 * @param {object} source DataSource (`title`, `request: {q, rules}`, `presentation: {filterForm, data, map, timeline}`).
 * @param {object} dbdefs HDbDefs (`dbconst`: field ids and the Yes/No terms).
 * @returns {{title: string, details: Object<string, Array>}} Title and `details` of the record.
 * @throws {Error} When a definition the source needs is missing, or the query is the filled one of a Filter Form search
 *         (it would replace the saved query with its parameters).
 */
export function querySourceDetails(source, dbdefs) {
  const id = (name) => Number(dbdefs?.dbconst?.(name)) || 0;
  const details = {};
  const put = (name, values) => {
    const fieldId = id(name);
    if (fieldId > 0) details[String(fieldId)] = values;
  };
  const request = source?.request || {};
  const presentation = source?.presentation || {};
  if (request.q != null && lostQueryParameters(request.q, presentation.filterForm)) {
    throw new Error($HR('The query has lost the parameters of its Filter Form and is not saved. Open the Query Source again from the list.'));
  }

  const title = String(source?.title || '').trim() || DEFAULT_SOURCE_TITLE;
  put('DT_NAME', [title]);
  if (request.q != null) put('DT_QUERY_STRING', [json(request.q)]);
  if (request.rules != null) Object.assign(details, settingsDetails(source, dbdefs, ['rules']));
  if (presentation.filterForm != null) {
    if (!(id('DT_FILTER_FORM') > 0)) throw new Error('DT_FILTER_FORM is required to save the Filter Form layout');
    put('DT_FILTER_FORM', [json(presentation.filterForm)]);
  } else {
    put('DT_FILTER_FORM', []);
  }
  if (Array.isArray(presentation.data?.fields)) put('DT_TABLE_FIELDS', [json(presentation.data.fields)]);
  Object.assign(details, settingsDetails(source, dbdefs, ['map', 'timeline']));
  return { title, details };
}

/** Settings of a Query Source changed from the modules (Data, Graph: rules; Data: column fields; Map; Timeline). */
export const SETTING_KINDS = Object.freeze(['rules', 'data', 'map', 'timeline']);

/**
 * Fields of a Query Source record for some of its presentation settings; never its name, query or Filter Form
 * (*Apply and Save* of the modules, plan 21a §8).
 *
 * @param {object} source DataSource.
 * @param {object} dbdefs HDbDefs.
 * @param {Array<'rules'|'data'|'map'|'timeline'>} [kinds] Which settings.
 * @returns {Object<string, Array>} `details` of the record.
 * @throws {Error} When a definition the settings need is missing.
 */
export function settingsDetails(source, dbdefs, kinds = SETTING_KINDS) {
  const id = (name) => Number(dbdefs?.dbconst?.(name)) || 0;
  const details = {};
  const put = (name, values) => {
    const fieldId = id(name);
    if (fieldId > 0) details[String(fieldId)] = values;
  };
  const presentation = source?.presentation || {};
  if (kinds.includes('rules')) {
    const rules = [source?.request?.rules ?? []].flat();
    put('DT_EXPANSION_RULES', rules.length ? [json(rules)] : []);
  }
  if (kinds.includes('data')) {
    const fields = presentation.data?.fields || [];
    put('DT_TABLE_FIELDS', fields.length ? [json(fields)] : []);
  }
  if (kinds.includes('timeline')) put('DT_TIMELINE_FIELDS', fieldCodes(presentation.timeline?.fields));
  if (!kinds.includes('map')) return details;

  const map = presentation.map || {};
  put('DT_GEO_FIELDS', fieldCodes(map.geoFields));
  // the network on the map (plan 27q4 §24): the field Animation and Styles of the Query Source
  const network = normalizeNetwork(map.network);
  const stylesField = id('DT_ANIMATION_STYLES');
  const fields = dbdefs?.fields?.(id('RT_QUERY_SOURCE'));
  const hasStyles = stylesField > 0 && (!Array.isArray(fields) || fields.some((field) => Number(field.id) === stylesField));
  if (network && !hasStyles) throw new Error('The field Animation and Styles (2-1090) is required in the record type Query Data Source to save the network on map');
  if (hasStyles) put('DT_ANIMATION_STYLES', network ? [json(network)] : []);
  const yes = id('TRM_YES');
  const no = id('TRM_NO');
  if (!(yes > 0) || !(no > 0)) throw new Error('Query Source Yes/No term definitions are not available');
  put('DT_IS_LOADED_BY_EXTENT', [String(map.dynamicRequests === true ? yes : no)]);
  put('DT_GEO_OUTPUTMODE', [String(map.geoOutputMode === 'features' ? yes : no)]);
  put('DT_MINIMUM_ZOOM_LEVEL', zoom(map.minZoom));
  put('DT_MAXIMUM_ZOOM_LEVEL', zoom(map.maxZoom));
  return details;
}

/** @returns {string} The value as JSON text (strings as given). */
function json(value) {
  return typeof value === 'string' ? value : JSON.stringify(value == null ? [] : value);
}

/** @returns {string[]} Field codes of a field list (`'12'`, `{field}`, `{code}`). */
function fieldCodes(value) {
  return (Array.isArray(value) ? value : [])
    .map((item) => (typeof item === 'string' || typeof item === 'number'
      ? String(item) : String(item?.field || item?.code || '')))
    .filter(Boolean);
}

/** @returns {string[]} One zoom level, or none (clears the field). */
function zoom(value) {
  if (value === null || value === undefined || value === '') return [];
  const number = Number(value);
  return Number.isFinite(number) ? [String(number)] : [];
}

/** Fields of the Quick editor of a Query Source, in their order (plan 21a, Artem 2026-11-30). */
const QUICK_FIELDS = Object.freeze([
  'DT_NAME', 'DT_QUERY_STRING', 'DT_FILTER_FORM', 'DT_EXPANSION_RULES',
  'DT_GEO_FIELDS', 'DT_ANIMATION_STYLES', 'DT_GEO_OUTPUTMODE', 'DT_IS_LOADED_BY_EXTENT', 'DT_MINIMUM_ZOOM_LEVEL',
  'DT_MAXIMUM_ZOOM_LEVEL', 'DT_TIMELINE_FIELDS', 'DT_TABLE_FIELDS'
]);

/**
 * Fields of the Quick editor that are not shown (Artem, 2026-12-19): they only carry the settings given by the Query
 * Source editor and the modules. The dialog of the geographic fields sets loading by extent and the zoom limits.
 */
const QUICK_HIDDEN = Object.freeze(['DT_IS_LOADED_BY_EXTENT', 'DT_MINIMUM_ZOOM_LEVEL', 'DT_MAXIMUM_ZOOM_LEVEL']);

/**
 * Edit structure of the Quick editor of a Query Source (plan 21a): one group with the
 * essential fields (name, query, expansion rules, geographic, time and column fields; the filter form, geo output mode and
 * network (2-1090) are hidden special fields, loading by extent and zoom limits are `managed`), then the other required
 * fields, so that a new record can be saved. The values of every other field are kept on
 * save (`buildRecordBody`).
 *
 * @param {{rty: number, groups: Array<object>}} structure Full edit structure of RT_QUERY_SOURCE.
 * @param {object} dbdefs HDbDefs (`dbconst`).
 * @returns {{rty: number, groups: Array<object>}} The short structure.
 */
export function quickEditStructure(structure, dbdefs) {
  const order = QUICK_FIELDS.map((code) => Number(dbdefs?.dbconst?.(code)) || 0).filter((id) => id > 0);
  const fields = (structure?.groups || []).flatMap((group) => group.children || []).filter((field) => field.dty);
  const byId = new Map(fields.map((field) => [Number(field.dty), field]));
  const hidden = new Set(QUICK_HIDDEN.map((code) => Number(dbdefs?.dbconst?.(code)) || 0));
  const children = order.map((id) => byId.get(id)).filter(Boolean)
    .map((field) => (hidden.has(Number(field.dty)) ? { ...field, managed: true } : field));
  const required = fields.filter((field) => field.req === 'required' && !order.includes(Number(field.dty)));
  return {
    ...structure,
    groups: [{ id: null, kind: null, type: 'group', label: null, help: '', children: [...children, ...required] }]
  };
}
