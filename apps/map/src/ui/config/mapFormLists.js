/**
 * @file mapFormLists.js
 * @brief The lists of the map configuration form (map documents, base maps) and the record type
 *        of the map documents, read without a running map: heurist-explorer's inline form of the
 *        CMS designer runs it through the map's configuration entry (2026-12-02).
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
import { getDefaultBaseMaps } from "../../basemaps/defaultBasemaps.js";
import { MapDocumentListProvider } from "#shared/data/MapDocumentListProvider.js";
import { RecordTypeProvider } from "#shared/data/RecordTypeProvider.js";

/**
 * The lists of the Map documents and Base maps sections (`termsSource` of the form) and the
 * record type of the map documents; the running map gives the same with
 * `configurationTerms` / `configurationFields`.
 *
 * @param {{apiClient?: object|null}} [context] Heurist API client (the map documents).
 * @returns {Promise<{terms: {mapDocuments: Array<{id: number, label: string}>, baseMaps: Array<{id: string, label: string}>},
 *          fields: Object<string, object>}>}
 */
export async function mapFormLists({ apiClient = null } = {}) {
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
    terms: {
      mapDocuments: documents.map((item) => ({ id: Number(item.id), label: item.title || `Map document ${item.id}` })),
      baseMaps: getDefaultBaseMaps().map((item) => ({ id: String(item.id), label: item.title || String(item.id) })),
    },
    fields: typeId > 0 ? { "options.mapDocuments.allowed": { targetTypes: [typeId] } } : {},
  };
}
