/**
 * @file mergedItems.js
 * @brief Compact mode (*Merge close items*, plan 44 D): vis-timeline draws items that are close at the current zoom as
 *        one item, a cluster. Here: which records a cluster stands for, and its text.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-timeline
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { formatTimelineDate, timelineDateUnit } from "../../ui/timelineDates.js";

/**
 * The ids of the items a cluster stands for.
 *
 * @param {{data?: {uiItems?: Array<{id: string}>}}} cluster Cluster of vis-timeline.
 * @returns {Array<string>}
 */
export function clusterItemIds(cluster) {
  return (cluster?.data?.uiItems || []).map((item) => item.id);
}

/**
 * Replaces the clusters of a selection by their items: a cluster exists only at one zoom, its items stay selected
 * after a zoom. A cluster added (Ctrl + click) to a selection that has all its items already takes them out.
 *
 * @param {Array<string>} ids Selected ids: items and clusters.
 * @param {Array<object>} clusters Clusters shown now.
 * @returns {Array<string>} Ids of items only.
 */
export function expandClusters(ids, clusters) {
  const byId = new Map((clusters || []).map((cluster) => [cluster.id, clusterItemIds(cluster)]));
  const items = new Set(ids.filter((id) => !byId.has(id)));

  for (const id of ids) {
    const members = byId.get(id);
    if (!members) continue;
    const taken = members.every((member) => items.has(member));
    members.forEach((member) => (taken ? items.delete(member) : items.add(member)));
  }

  return [...items];
}

/**
 * Tooltip of a cluster: its first and last date, as exact as the time between them asks for (at least the year).
 *
 * @param {{min: number, max: number}} data Data of the cluster.
 * @param {string} [language] Language code (3 letters).
 * @returns {string} E.g. `1347 – 1352`; one date when both are the same.
 */
export function clusterDates({ min, max }, language = "eng") {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return "";
  const unit = timelineDateUnit(max - min);
  const exact = ["millennia", "centuries", "decades"].includes(unit) || max === min ? "years" : unit;
  const first = formatTimelineDate(new Date(min), exact, language);
  const last = formatTimelineDate(new Date(max), exact, language);
  return first === last ? first : `${first} – ${last}`;
}
