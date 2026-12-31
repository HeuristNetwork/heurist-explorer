/**
 * @file storyMapTimeline.js
 * @brief The own timeline of a story map (27q3 §12, 2026-11-25): the elements of the shown story as its query, the
 *        current element as its selection. Used by the Story map tool of Explorer and the website element Story map
 *        with its own map (siteStoryMap.js); the timeline is the public API of the Timeline module.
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

/** What a timeline shows: the topic and the elements (a new query or rule gives others for the same topic, 2026-12-18). */
const storyKey = (story, ids) => (story ? `${story.source?.id}:${[...ids].sort((a, b) => a - b).join(',')}` : '');

/**
 * A sync of a story to a timeline.
 *
 * @param {function(): (object|null)} getTimeline The timeline public API (`setQuery`, `setSelection`, `clearSelection`).
 * @returns {{sync: function(object|null, object|null): void, reset: function(): void}} `sync(story, item)`: `story` is
 *          HStoryMap's story (`{source, elements}`), `item` its current item (`{kind, element}`); `reset()`: the next
 *          sync sends the query again (another map or timeline).
 */
export function storyTimelineSync(getTimeline) {
  let shown = '';
  return {
    reset() {
      shown = '';
    },
    sync(story, item = null) {
      const timeline = getTimeline();
      if (!timeline) return;
      const ids = (story?.elements || []).map((entry) => Number(entry.id)).filter((id) => id > 0);
      const key = storyKey(story, ids);
      if (key !== shown) {
        shown = key;
        void Promise.resolve(timeline.setQuery?.(ids.length ? [{ ids: ids.join(',') }] : null))
          .catch((error) => console.warn('Story map: timeline', error));
      }
      const id = item?.kind === 'element' ? Number(item.element?.id) || 0 : 0;
      // the current element in the middle of the timeline, its neighbours beside it (plan 27q4 §5.3)
      void Promise.resolve(id ? timeline.setSelection?.([id], { scroll: true }) : timeline.clearSelection?.()).catch(() => {});
    }
  };
}

/** Id of the band of the story in a timeline that is not the story map's own (addLayer of the Timeline API). */
const STORY_LAYER_ID = 'storymap-story';

/**
 * A sync of a story to a timeline of the host (27q3 review 6: Explorer's Timeline pane when the story map has no own
 * timeline): the elements of the story are a band of their own (`addLayer`), the result of the timeline stays; the
 * current element is selected.
 *
 * @param {function(): (object|null|Promise<object|null>)} getTimeline The timeline public API (`addLayer`,
 *        `removeLayer`, `setSelection`), null: none.
 * @param {function(): string} getTitle Title of the band ("StoryMap: <name>").
 * @param {{fit?: boolean}} [options] `fit`: the timeline zooms to the elements of a new story (a website page, plan 44).
 * @returns {{sync: function(object|null, object|null): Promise<void>, reset: function(): Promise<void>}} `reset()`
 *          removes the band (the own timeline is on, the story is closed).
 */
export function storyTimelineLayer(getTimeline, getTitle, { fit = false } = {}) {
  let shown = '';
  let added = null;
  // a reset during a sync: the sync stops (its band would stay after Close and clear, 8a 2026-12-03)
  let serial = 0;
  const remove = async () => {
    serial += 1;
    const timeline = added;
    added = null;
    shown = '';
    if (timeline) await Promise.resolve(timeline.removeLayer?.(STORY_LAYER_ID)).catch(() => {});
  };
  return {
    reset: remove,
    async sync(story, item = null) {
      const turn = serial;
      const timeline = await Promise.resolve(getTimeline()).catch(() => null);
      if (turn !== serial) return;
      if (!timeline || typeof timeline.addLayer !== 'function') {
        await remove();
        return;
      }
      if (added && added !== timeline) await remove();
      const ids = (story?.elements || []).map((entry) => Number(entry.id)).filter((id) => id > 0);
      const key = storyKey(story, ids);
      if (key !== shown) {
        shown = key;
        if (!ids.length) {
          await remove();
        } else {
          added = timeline;
          await Promise.resolve(timeline.addLayer({ id: STORY_LAYER_ID, title: getTitle(), query: [{ ids: ids.join(',') }], ...(fit ? { fit: true } : {}) }))
            .catch((error) => console.warn('Story map: timeline', error));
        }
      }
      // the current element; the selection of the timeline stays between the elements
      const id = item?.kind === 'element' ? Number(item.element?.id) || 0 : 0;
      if (id && added) void Promise.resolve(timeline.setSelection?.([id], { scroll: true })).catch(() => {});
    }
  };
}

/**
 * Settings of the own map of a story map (27q3 §13, 2026-11-27): no header, no Heurist controls, no map controls.
 * Given as the bootstrap settings of the Map direct entry (also stops the user's saved map preference).
 */
export const OWN_MAP_SETTINGS = Object.freeze({
  options: {
    ui: { enabled: false, showSourceHeader: false },
    nativeControls: { zoom: false, scale: false, bookmark: false, print: false, search: false }
  }
});

/**
 * Settings of the own timeline of a story map (27q3 §13): no header, no control panel.
 */
export const OWN_TIMELINE_SETTINGS = Object.freeze({
  options: {
    ui: { enabled: false, showSourceHeader: false }
  }
});
