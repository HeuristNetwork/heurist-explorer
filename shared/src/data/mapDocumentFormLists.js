/**
 * @file mapDocumentFormLists.js
 * @brief The list of the map documents for the configuration forms of Map and Timeline (plan 44; it was in the Map).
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

import { MapDocumentListProvider } from './MapDocumentListProvider.js';
import { RecordTypeProvider } from './RecordTypeProvider.js';

/**
 * The list of the section Map documents (`termsSource: mapDocuments` of the form) and the record type of the map
 * documents (the record picker of *Allowed map documents*).
 *
 * @param {{apiClient?: object|null}} [context] Heurist API client.
 * @returns {Promise<{terms: {mapDocuments: Array<{id: number, label: string}>}, fields: Object<string, object>}>}
 */
export async function mapDocumentFormLists({ apiClient = null } = {}) {
  let documents = [];
  let typeId = 0;
  if (apiClient?.get) {
    try {
      const result = await new MapDocumentListProvider({ apiClient, recordTypes: new RecordTypeProvider({ apiClient }) }).search();
      documents = result?.items || [];
      typeId = Number(result?.recordTypeId) || 0;
    } catch {
      documents = []; // the list cannot be read: the section shows no documents
    }
  }
  return {
    terms: { mapDocuments: documents.map((item) => ({ id: Number(item.id), label: item.title || `Map document ${item.id}` })) },
    fields: typeId > 0 ? { 'options.mapDocuments.allowed': { targetTypes: [typeId] } } : {}
  };
}
