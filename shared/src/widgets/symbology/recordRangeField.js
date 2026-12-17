/**
 * @file recordRangeField.js
 * @brief Records as categories of a thematic map (2026-12-17): the value source and the Browse of the ranges of a
 *        field whose values are records — the ID of the records of the layer (`rec_ID`) or a pointer field.
 *        The list has the records used in the layer; Browse has every record of the allowed types.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-client-core
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { FieldValueSource, RecordTitleSource } from '../../data/valueSources/FieldValueSource.js';
import { recordTypesDomain } from '../../data/recordDomains.js';
import { stripHtml } from '../../recordview/FieldValueFormatter.js';
import { $HR } from '../../ui/i18n/HResource.js';
import { RECORD_ID_CODE, fieldCodeDty, fieldValuesQuery, layerQueryPredicates } from '../../symbology/thematicFields.js';

/**
 * The records of one thematic field.
 *
 * @param {object} options
 * @param {string} options.code Field code: `rec_ID` or the path code of a pointer field.
 * @param {object} options.api HeuristApiClient.
 * @param {object} options.dbdefs HDbDefs (target types of the pointer field).
 * @param {Array|object|string} options.query Layer query.
 * @param {() => Promise<number[]>} options.layerTypes Record types of the layer.
 * @param {Function|null} [options.browseRecords] Record manager of the host: `(options) → Promise<number[]|null>`.
 * @returns {{source: object, browse: (() => Promise<number[]>)|null}} `source`: value source of the pickers
 *          (`load`, `labelFor`, `fetchLabels`); `browse`: the ids selected in the record manager, `[]` on Cancel.
 */
export function createRecordRangeField({ code, api, dbdefs, query, layerTypes, browseRecords = null }) {
  const own = code === RECORD_ID_CODE;
  const targets = own ? [] : (dbdefs?.fieldGlobal?.(fieldCodeDty(code))?.targetTypes || []).map(Number).filter((id) => id > 0);
  const path = targets.length && dbdefs ? recordTypesDomain(dbdefs, targets).path : undefined;
  // titles of the stored and browsed records, which may be absent from the list
  const titles = new RecordTitleSource(api, { path });
  let list = null;

  /** The list, made on the first opening. */
  const getList = async () => {
    if (list) return list;
    if (own) {
      const predicates = layerQueryPredicates(query);
      list = new RecordTitleSource(api, {
        // a text query can not be combined with the title filter: the record types of the layer
        ...(predicates ? { query: predicates } : { rtyId: await layerTypes() }),
        byId: true,
        idListLabel: (ids) => `${$HR('Add')} ${ids.length} ${$HR('records')}: ${ids.slice(0, 10).join(', ')}${ids.length > 10 ? ', …' : ''}`
      });
    } else {
      const { query: values, error } = fieldValuesQuery(code, query);
      if (error) throw new Error($HR(error));
      list = new FieldValueSource(api, { query: values ?? [], field: fieldCodeDty(code) });
    }
    return list;
  };

  const source = {
    load: async (options) => {
      const result = await (await getList()).load(options);
      return { ...result, items: result.items.map((item) => ({ ...item, label: stripHtml(String(item.label ?? '')) })) };
    },
    invalidate: () => list?.invalidate?.(),
    labelFor: (id) => stripHtml(titles.labelFor(id) || list?.labelFor?.(id) || ''),
    fetchLabels: (ids) => titles.fetchLabels(ids.filter((id) => !source.labelFor(id)))
  };

  const browse = typeof browseRecords === 'function' ? async () => {
    const ids = await browseRecords({ recordTypes: own ? await layerTypes() : targets, selectMode: 'select_multi', allowAddition: false });
    return [...new Set((ids || []).map(Number).filter((id) => id > 0))];
  } : null;

  return { source, browse };
}
