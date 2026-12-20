/**
 * @file fieldListItems.js
 * @brief Fields of the List view of the field tree (plan 43): geo or date fields up to two links away, with full paths.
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

import { findFieldPaths } from '#shared/data/defaultSourceFields.js';
import { fieldCodePath, fieldPathTitle } from '#shared/data/fieldPathCodes.js';

/**
 * Items for `listItems` of HFieldTree. Selected fields that are not in the list (deeper paths, records that point to
 * this one) come first.
 *
 * @param {object} dbdefs HDbDefs.
 * @param {number} rectypeId Record type of the query.
 * @param {'geo'|'time'} kind Kind of fields.
 * @param {string[]} [selected] Selected codes.
 * @returns {Array<{path: Array<object>, label: string}>}
 */
export function fieldListItems(dbdefs, rectypeId, kind, selected = []) {
  const found = findFieldPaths(dbdefs, rectypeId, { kind });
  // an own field may be stored without its record type
  const others = selected.map((code) => (code.includes(':') ? code : `${rectypeId}:${code}`)).filter((code) => !found.includes(code));
  return [...new Set([...others, ...found])]
    .map((code) => ({ path: fieldCodePath(code, dbdefs), label: fieldPathTitle(code, dbdefs) }))
    .filter((item) => item.path);
}
