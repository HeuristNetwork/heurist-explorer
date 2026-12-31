/**
 * @file TimelineLayerPanel.js
 * @brief Renders the timeline's document bands as a layer panel, mirroring the map layer panel.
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

import { $HR } from '#shared/ui';
import { CONTROLS_LOCKED, sourceAction, showDataAction } from '#shared/ui/documents/SourceActions.js';
import { showTimelineMessage } from './timelineMessages.js';

/** Tooltip of a Workspace band whose query has `$X$` values not defined yet. */
const PARAMETERS_REQUIRED = "Click 'Show data' to define parameters for query";

/**
 * Renders the active document's bands as layer-panel rows.
 *
 * Band rows retain record actions when no dated items were found.
 */
export class TimelineLayerPanel {
  /**
   * @param {object} options Panel dependencies, assigned directly onto the instance
   *        (`api`, `container`, `editingEnabled`, etc.), matching the map `LayerPanel` shape.
   */
  constructor(options) { Object.assign(this, options); }

  /**
   * Render the band list.
   *
   * @param {Array<object>} layers Bands of the active document, in the layer-panel shape
   *        returned by `TimelineDocumentApplication#getLayers`.
   * @returns {void}
   */
  render(layers) {
    this.container.replaceChildren();
    const report = (error) => showTimelineMessage(error, { error: true });
    for (const layer of layers) {
      const empty = layer.loadState === 'loaded' && layer.count === 0;
      const row = element('div', 'heurist-map-layer-row');
      row.dataset.layerId = layer.id;
      row.classList.toggle('heurist-map-layer-empty', empty);
      row.classList.toggle('heurist-map-layer-active-datasource', layer.activeDataSource);
      const header = element('div', 'heurist-map-layer-header');
      const main = element('div', 'heurist-map-row-main');
      let control;
      if (layer.loadState === 'loading') {
        control = element('span', 'heurist-map-spinner');
        control.title = $HR('Loading band');
      } else if (layer.loadState === 'error') {
        control = sourceAction('fa-solid fa-triangle-exclamation', layer.error?.message || 'Retry loading band', () => this.api.reloadLayer(layer.id), report);
      } else {
        control = element('input', 'h-checkbox');
        control.type = 'checkbox';
        control.checked = layer.visible;
        const locked = this.api.areControlsLocked?.() === true;
        control.disabled = locked || layer.parametersRequired || (empty && layer.id !== 'current-results');
        if (locked) control.title = $HR(CONTROLS_LOCKED);
        control.setAttribute('aria-label', `${$HR('Show')} ${layer.title}`);
        control.addEventListener('change', () => Promise.resolve(this.api.setLayerVisibility(layer.id, control.checked)).catch(report));
      }
      const block = element('span', 'heurist-map-layer-title-block');
      const title = element('span', 'heurist-map-layer-title');
      // the band of the current result has a title of the module (French: 27q3 review 6)
      title.textContent = layer.id === 'current-results' ? $HR(layer.title) : layer.title;
      title.title = layer.loadState === 'loaded' ? `${layer.count} ${$HR('timeline items')}` : $HR('Band has not been loaded');
      if (empty) title.title = $HR(layer.partial ? 'No timeline items found in the loaded results.' : 'No timeline items found.');
      if (empty && layer.options?.dataSource) title.title += ` ${$HR('Records are still available through Show Data.')}`;
      if (layer.parametersRequired) title.title = $HR(PARAMETERS_REQUIRED);
      if (layer.parametersRequired && control.tagName === 'INPUT') control.title = $HR(PARAMETERS_REQUIRED);
      block.append(title);
      if (layer.partial) {
        const warning = element('small', 'heurist-map-layer-partial-warning');
        warning.textContent = $HR('Partial load: only part of the result set was loaded.');
        block.append(warning);
      }
      main.append(control, block);
      const actions = element('span', 'heurist-map-row-actions');
      if (this.api.getHostCapabilities().showDatasource && layer.options?.dataSource) actions.append(showDataAction(this.api, layer.id, report));
      // also an empty band: it may have records now (plan 42)
      if (this.api.getHostCapabilities().refresh && layer.loadState === 'loaded') {
        actions.append(sourceAction('fa-solid fa-arrows-rotate', 'Refresh', () => this.api.reloadLayer(layer.id), report));
      }
      if (this.editingEnabled && layer.recordId) actions.append(sourceAction('fa-solid fa-pencil', 'Edit layer', () => this.api.requestEditLayer(layer.id), report));
      if (this.api.getHostCapabilities().explorerWorkspace && layer.options?.dataSource) {
        if (layer.workspaceEntry) actions.append(sourceAction('fa-regular fa-circle-xmark', 'Remove from workspace', () => this.api.removeLayerFromWorkspace(layer.id), report));
        else actions.append(sourceAction('fa-regular fa-object-group', 'Add to workspace', () => this.api.addLayerToWorkspace(layer.id), report));
      }
      // the current Query Source of Explorer, also an empty band or one with an error (plan 21a §8)
      if (this.api.getHostCapabilities().sourceFieldsEditing && layer.activeDataSource && layer.options?.dataSource
        && (layer.id === 'current-results' || layer.workspaceEntry)) {
        actions.append(sourceAction('fa-solid fa-pencil', 'Edit time fields', () => this.api.editSourceFields(), report));
      }
      header.append(main, actions);
      row.append(header);
      this.container.append(row);
    }
  }
}
/**
 * Create an element with the given tag and class name.
 *
 * @param {string} tag Element tag name.
 * @param {string} className CSS class name.
 * @returns {HTMLElement} The created element.
 */
function element(tag, className) { const node = document.createElement(tag); node.className = className; return node; }
