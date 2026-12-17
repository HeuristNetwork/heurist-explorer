/**
 * @file networkSettings.js
 * @brief The network on the map of a Query Source (plan 27q4 §24): transition and end places, connection and symbology
 *        by role, kept in the field Animation and Styles (2-1090) of the Query Source as JSON
 *        `{places: {transition, end}, connect, symbology}`. The begin places stay in the geographic fields (2-1161,
 *        `geoFields`). `network: false` = switched off, its values are kept. Pure functions, used by the editors of
 *        Explorer, the DataSource of a Query Source and the Map; the form values are in storyMapStyles.js.
 *
 *   const network = normalizeNetwork(storedText);          // null: none
 *   if (activeNetwork(network)) …                          // null: none or switched off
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

import { elementMapSettings } from './storyMapPatterns.js';

/** The connection of a new network. */
export const DEFAULT_NETWORK_CONNECT = 'path';

/** @returns {boolean} A plain object. */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * The network settings of a stored value.
 *
 * @param {string|string[]|object|null} value Value of field 2-1090 of a Query Source (JSON), or the settings.
 * @returns {{network?: false, places: {transition: string[], end: string[]}, connect: string, symbology: object}|null}
 *          Null when the source has no network.
 */
export function normalizeNetwork(value) {
  let stored = [value ?? ''].flat()[0];
  if (typeof stored === 'string') {
    try {
      stored = stored.trim().startsWith('{') ? JSON.parse(stored) : null;
    } catch {
      stored = null;
    }
  }
  if (!isObject(stored) || !Object.keys(stored).length) return null;
  const own = elementMapSettings(stored);
  const { mover: _mover, ...symbology } = own.symbology || {};
  return {
    ...(stored.network === false ? { network: false } : {}),
    places: { transition: own.places?.transition || [], end: own.places?.end || [] },
    connect: own.connect ?? DEFAULT_NETWORK_CONNECT,
    symbology
  };
}

/**
 * @param {*} value Stored value or settings.
 * @returns {object|null} The settings (normalizeNetwork), null when there is no network or it is switched off.
 */
export function activeNetwork(value) {
  const network = normalizeNetwork(value);
  return network && network.network !== false ? network : null;
}
