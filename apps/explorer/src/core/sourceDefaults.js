/**
 * @file sourceDefaults.js
 * @brief Default geographic and time fields (plan 43) in a DataSource: given to Map, Timeline and Export at run time
 *        under keys of their own, so that they never look like selected fields, and written into a new Query Source.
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

import { defaultSourceFields } from '#shared/data/defaultSourceFields.js';
import { activeNetwork } from '#shared/widgets/storymap/networkSettings.js';

/**
 * Whether the configuration gives any linked default field (without it nothing differs from "own fields").
 *
 * @param {object|null} settings `sourceDefaults` of the configuration.
 * @returns {boolean}
 */
export function hasSourceDefaults(settings) {
  return ['geo', 'time'].some((kind) => settings?.[kind]?.linked === true && settings[kind].types?.length > 0);
}

/**
 * Default fields a DataSource would use: only for a kind without selected fields. With *Network on map* empty begin
 * places have their own meaning, so there are no defaults.
 *
 * @param {object|null} source DataSource.
 * @param {object|null} dbdefs HDbDefs.
 * @param {object|null} settings `sourceDefaults` of the configuration.
 * @returns {{geo: string[], time: string[]}}
 */
export function missingFields(source, dbdefs, settings) {
  const { map, timeline } = source?.presentation || {};
  const defaults = defaultSourceFields(dbdefs, source?.request?.q ?? null, settings);
  const empty = (...lists) => !lists.some((list) => (Array.isArray(list) ? list.length > 0 : Boolean(list)));
  return {
    geo: empty(map?.geoFields, map?.geofields) && !activeNetwork(map?.network) ? defaults.geo : [],
    time: empty(timeline?.fields, timeline?.timefields, timeline?.timeFields) ? defaults.time : []
  };
}

/**
 * A DataSource for Map, Timeline or Export, with the defaults in `presentation.map.defaultGeoFields` and
 * `presentation.timeline.defaultFields`. The source given is not changed.
 *
 * @param {object|null} source DataSource.
 * @param {object|null} dbdefs HDbDefs.
 * @param {object|null} settings `sourceDefaults` of the configuration.
 * @returns {object|null}
 */
export function withRuntimeDefaults(source, dbdefs, settings) {
  const { geo, time } = missingFields(source, dbdefs, settings);
  if (!geo.length && !time.length) return source;
  const presentation = { ...(source.presentation || {}) };
  if (geo.length) presentation.map = { ...(presentation.map || {}), defaultGeoFields: geo };
  if (time.length) presentation.timeline = { ...(presentation.timeline || {}), defaultFields: time };
  return { ...source, presentation };
}

/**
 * A DataSource sent back by a module, without the run-time defaults.
 *
 * @param {object|null} source DataSource.
 * @returns {object|null}
 */
export function withoutRuntimeDefaults(source) {
  const { map, timeline } = source?.presentation || {};
  if (!map?.defaultGeoFields && !timeline?.defaultFields) return source;
  const presentation = { ...source.presentation };
  for (const [name, key] of [['map', 'defaultGeoFields'], ['timeline', 'defaultFields']]) {
    if (!presentation[name]?.[key]) continue;
    const { [key]: _removed, ...rest } = presentation[name];
    presentation[name] = rest;
  }
  return { ...source, presentation };
}

/**
 * A new Query Source with the defaults as its selected fields: they are saved in the record (decided 2026-12-20).
 *
 * @param {object|null} source DataSource.
 * @param {object|null} dbdefs HDbDefs.
 * @param {object|null} settings `sourceDefaults` of the configuration.
 * @returns {object|null}
 */
export function withSavedDefaults(source, dbdefs, settings) {
  const { geo, time } = missingFields(source, dbdefs, settings);
  if (!geo.length && !time.length) return source;
  const presentation = { ...(source.presentation || {}) };
  if (geo.length) presentation.map = { ...(presentation.map || {}), geoFields: geo };
  if (time.length) presentation.timeline = { ...(presentation.timeline || {}), fields: time };
  return { ...source, presentation };
}
