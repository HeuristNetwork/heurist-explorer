/**
 * @file initHeuristTimeline.js
 * @brief Initializes the timeline runtime and binds it to the host container.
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

import { HeuristApiClient, createModuleRequestMonitor } from "#shared/api";
import { applyBaseStyle } from "#shared/ui/baseStyle.js";
import { createHostAdapter } from "./host/createHostAdapter.js";
import { validateTimelineConfig } from "./validateTimelineConfig.js";
import { applyTimelineSettings } from "./timelineConfig.js";
import { showTimelineMessage } from "./ui/timelineMessages.js";

/**
 * Initializes the timeline application for the supplied container and runtime settings.
 *
 * @param {object} config - Timeline runtime configuration.
 * @returns {Promise<object>} A promise resolving to the public timeline API.
 * @throws {Error} If the config is invalid or the required DOM container is missing.
 */
export async function initHeuristTimeline(config) {
  const { config: safeConfig, container } = validateTimelineConfig(config);
  const host = createHostAdapter(safeConfig.host);
  // the options of the user (2027-01-01, as in the other modules); without them the defaults
  if (safeConfig.loadPreferencesOnInit && typeof host?.loadPreferences === "function") {
    try {
      const saved = await host.loadPreferences();
      if (saved) applyTimelineSettings(safeConfig, saved);
    } catch { /* the defaults */ }
  }
  // Base style settings of Explorer (runtime.baseStyle, 2026-11-20); kept when there are none (a direct module in
  // Explorer's own page)
  applyBaseStyle(document, config.baseStyle, { removeEmpty: false });
  // the styles of #heurist-timeline also apply to a directly mounted container (direct.js)
  container.classList.add("heurist-timeline-host");

  const [
    { TimelineDocumentApplication },
    { TemporalDataProvider },
    { VisTimelineEngine },
    { HeuristTimelinePublicApi },
    { TimelineToolbar },
  ] = await Promise.all([
    import("./core/TimelineDocumentApplication.js"),
    import("./data/TemporalDataProvider.js"),
    import("./engine/vis/VisTimelineEngine.js"),
    import("./host/HeuristTimelinePublicApi.js"),
    import("./ui/TimelineToolbar.js"),
  ]);

  const apiClient = new HeuristApiClient({
    apiBaseUrl: safeConfig.apiBaseUrl,
    database: safeConfig.database,
    accessToken: safeConfig.accessToken,
    headers: safeConfig.requestHeaders,
    // trace and stop of running queries in Explorer
    requestMonitor: createModuleRequestMonitor(config.host?.bridge, "timeline"),
  });

  const application = new TimelineDocumentApplication({
    apiClient,
    container,
    config: safeConfig,
    engine: new VisTimelineEngine(),
    host,
    provider: new TemporalDataProvider({ apiClient }),
  });

  const api = new HeuristTimelinePublicApi(application);
  api.addEventListener('heurist-timeline-error', (event) => {
    showTimelineMessage(event.detail?.error || event.detail?.message, { error: true });
  });
  api.addEventListener('heurist-timeline-warning', (event) => {
    showTimelineMessage(event.detail?.message);
  });
  api.addEventListener('heurist-timeline-message', (event) => {
    showTimelineMessage(event.detail?.message, { title: 'Timeline' });
  });

  const toolbar = new TimelineToolbar({
    api,
    settings: safeConfig.settings,
    language: safeConfig.language,
    strictCentury: () => application.config.behaviour?.strictCentury === true,
  });
  toolbar.mount(container);

  const { TimelineControlPanel } = await import('./ui/TimelineControlPanel.js');
  const panel = new TimelineControlPanel({ api, container, options: safeConfig.ui });
  application.controlPanel = panel;
  const ready = application.initialize().then(() => { panel.mount(); return api; });
  api.setReadyPromise(ready);

  const originalDestroy = api.destroy.bind(api);
  api.destroy = () => {
    toolbar.destroy();
    panel.destroy();
    return originalDestroy();
  };

  // not for a directly mounted timeline (several can share a page; direct.js returns the API)
  if (config.exposeGlobal !== false) globalThis.heuristTimeline = api;
  return ready;
}
