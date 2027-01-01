/**
 * @file matchingRecords.js
 * @brief Which of some records are in the result of a query (plan 42 §3, plan 44 review 5).
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-client-core
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

/** More records than this are not looked up (length of the request). */
const MAX_CHECKED_RECORDS = 200;

/**
 * Which of the records match a query now.
 *
 * @param {{get: Function}} apiClient HeuristApiClient.
 * @param {object} request Request of a DataSource (`q`, `filter`).
 * @param {number[]} ids Record ids.
 * @returns {Promise<number[]|null>} Null when it is not known (too many records, a filter in the old text format, an error).
 */
export async function matchingRecords(apiClient, request, ids) {
  if (!ids.length) return [];
  const own = request?.filter;
  if (ids.length > MAX_CHECKED_RECORDS || (own && typeof own !== 'object')) return null;
  const only = { ids: ids.join(',') };
  const filter = own ? [...(Array.isArray(own) ? own : [own]), only] : only;
  try {
    const payload = await apiClient.get('/records', { query: { q: request.q, filter, fields: 'rec_ID', limit: ids.length } });
    return (payload?.records || []).map((record) => Number(record.rec_ID));
  } catch {
    return null;
  }
}
