/**
 * @file siteCrosstabs.js
 * @brief The website element Crosstabs (plan 27q2 §10), a lazy chunk: the stored crosstab (a Presentation set of kind
 *        Crosstab) as HCrosstab. On the page it is a member of PageSync: it counts the records of its sources
 *        (`settings.from`: its own query, Saved filter links, Filter widgets, other modules); with *A click shows the
 *        records* a click on a count sends the records of the cell on as `module:<id>`. The visitor level is the lower
 *        of the element (`settings.level`) and the crosstab. Labels of terms, record types and fields come from the
 *        definitions of the database (read once per page, as the Filter widget). Its own records (presentation-sources.md):
 *        `settings.query` (a crosstab published from Explorer with the records shown there), else the query of the
 *        crosstab; parameters get the values of the page URL (`v.<NAME>=`, a link from another page). Only records of the
 *        record type of the crosstab are counted (HCrosstab).
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-website
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { $HR, extendLocale, getActiveLanguage, getAssetBaseUrl } from '#shared/ui';
import { HeuristApiClient } from '#shared/api';
import { HDbDefs } from '#shared/data/HDbDefs.js';
import { fieldCodeLabel } from '#shared/data/fieldPathCodes.js';
import { HCrosstab } from '#shared/widgets/crosstabs/HCrosstab.js';
import { CrosstabService } from '#shared/widgets/crosstabs/crosstabService.js';
import { crosstabCellClick } from '#shared/widgets/crosstabs/crosstabModel.js';
import { cmsInstanceRecords } from '#shared/site/cmsRecords.js';
import { CMS_FILTER_LIMITS, normalizeCmsFilterValues } from '#shared/site/cmsSavedFilter.js';
import { askedParameters, CrosstabParams, ownCount } from '#shared/widgets/crosstabs/crosstabParams.js';
import { crosstabsAutoLimit } from '#shared/widgets/crosstabs/crosstabsConfiguration.js';
// the source header (.heurist-source-header) as the other modules
import '#shared/ui/heurist-module.css';
import './siteCrosstabs.css';

/** The definitions by database and language (labels of terms, record types and fields). */
const DEFINITIONS = new Map();

/**
 * Mount crosstabs.
 *
 * @param {HTMLElement} host Host of the instance.
 * @param {object} instance Instance configuration (`settings.preset`, `settings.from`, `settings.level`,
 *        `settings.cellClick`, `settings.query`).
 * @param {object} config The configuration block of the page.
 * @param {object} options
 * @param {(source: object) => *} [options.sendRecords] Cell click *Show data*: send a DataSource on (PageSync.showData).
 * @param {(ids: number[]) => *} [options.sendSelection] Cell click *Selection*: select records (PageSync.selectRecords).
 * @returns {Promise<{widget: HCrosstab, api: object}|null>} null when the crosstab can not be read; `api`: the member of
 *          PageSync (`setQuery`, `applyPageRequest`) and `destroy`.
 */
export async function mountCrosstabs(host, instance, config, { sendRecords = null, sendSelection = null } = {}) {
  const runtime = config.runtime || {};
  const settings = instance.settings || {};
  host.classList.add('h-site-crosstabs');
  const apiBaseUrl = runtime.apiBaseUrl || `${String(runtime.baseUrl || '/').replace(/\/?$/, '/')}api`;
  const service = new CrosstabService({ apiBaseUrl, database: runtime.database || '' });
  const preset = await service.loadPreset(settings.preset).catch(() => null);
  if (!preset) {
    host.textContent = runtime.design ? $HR('Choose a crosstab in the configuration of this element') : '';
    return null;
  }
  const pageLanguage = settings.ui?.language && settings.ui.language !== 'auto' ? settings.ui.language : '';
  const language = config.site?.language || pageLanguage || runtime.language || '';
  // the language of the element (a crosstab published from Explorer): its texts as a direct module (extendLocale)
  if (language && language !== getActiveLanguage()) {
    await extendLocale(language, getAssetBaseUrl()).catch(() => null);
  }
  const dbdefs = await definitions(apiBaseUrl, runtime.database, language);
  const container = document.createElement('div');
  container.className = 'h-site-crosstabs-root';
  // the Filter Form of the records counted (own query or a Saved filter link, reviews 2026-11-23 / 6): at the left of
  // the crosstab (vertical form) or above it (horizontal)
  const paramsHost = document.createElement('div');
  paramsHost.className = 'h-site-crosstabs-params';
  const body = document.createElement('div');
  body.className = 'h-site-crosstabs-body h-crosstab-params-layout';
  body.append(paramsHost, container);
  const header = settings.ui?.showSourceHeader === true ? document.createElement('div') : null;
  if (header) {
    header.className = 'heurist-source-header h-site-crosstabs-header';
    header.textContent = preset.title || '';
  }
  host.replaceChildren(...(header ? [header] : []), body);
  const { from } = cmsInstanceRecords(instance, config.instances || {});
  const widget = new HCrosstab().attach(container, {
    service,
    settings: preset.settings,
    level: settings.level || 'pivot',
    autoLimit: crosstabsAutoLimit(settings),
    language,
    database: runtime.database || '',
    labels: {
      termLabel: (term) => dbdefs?.termLabel?.(term) || '',
      rectypeName: (type) => dbdefs?.rectypeName?.(type) || '',
      userGroupName: (group) => dbdefs?.userGroupName?.(group) || ''
    },
    fieldLabel: (code) => (/^\d+$/.test(String(code)) ? dbdefs?.fieldGlobal?.(Number(code))?.name : fieldCodeLabel(code, dbdefs)) || String(code),
    // Cell click of the element; before 2026-12-18 it was the setting `drill` of the crosstab
    cellClick: crosstabCellClick(settings.cellClick, preset.settings.visitor.drill ? 'data' : 'none'),
    onCellSelect: sendSelection,
    onCellQuery: sendRecords ? (query, title) => sendRecords({ reference: { type: 'query' }, title: title || preset.title, request: { q: query } }) : null,
    emptyText: runtime.design ? 'The crosstab counts the records of the page' : 'No records'
  }).render();
  // the source whose Filter Form is shown: its Filter counts it again (some values are enough, review 6)
  let active = null;
  const count = (source, values) => {
    const own = ownCount(source.query, { values, filterForm: source.filterForm, dbdefs });
    if (own.q == null) widget.clear(own.message || 'No records');
    else void widget.setQuery(own.q);
  };
  const params = new CrosstabParams(paramsHost, {
    dbdefs,
    apiClient: new HeuristApiClient({ apiBaseUrl, database: runtime.database || '' }),
    runtimeMode: 'website',
    layout: body,
    onSubmit: (values) => {
      if (active) count(active, values);
    }
  });
  // its own query first (with the values of the page URL, then of its Filter Form); a search of the page replaces it
  const query = settings.query != null && settings.query !== '' ? settings.query : preset.query;
  if (from.includes('own') && query != null && query !== '') {
    active = { id: preset.id, query, filterForm: preset.settings.filterForm || null };
    const values = urlValues(globalThis.location?.search || '');
    params.show({ id: active.id, query, settings: preset.settings }, values);
    count(active, values);
  }
  const api = {
    widget,
    /** Records of the page (PageSync). */
    setQuery: (q) => {
      active = null;
      params.hide();
      return widget.setQuery(q);
    },
    /**
     * A search of the page (PageSync, review 6): a Saved filter link with parameters shows the Filter Form of its query
     * source (its values filled in), not the one of the own query; other searches hide the form.
     */
    applyPageRequest: (request) => {
      const raw = request?.raw || null;
      const linkQuery = raw?.request?.q ?? null;
      if (linkQuery != null && askedParameters(linkQuery).length) {
        active = { id: `link:${raw.reference?.id ?? ''}`, query: linkQuery, filterForm: raw.presentation?.filterForm || null };
        const values = request.values || {};
        params.show({ id: active.id, query: linkQuery, settings: { filterForm: active.filterForm } }, values);
        count(active, values);
        return Promise.resolve();
      }
      return api.setQuery(request?.dataSource?.request?.q ?? null);
    },
    destroy: () => {
      params.hide();
      return widget.destroy();
    }
  };
  return { widget, api };
}

/**
 * The parameter values of a page URL (`v.<NAME>=`, as the Saved filter links of plan 27j), within the limits.
 *
 * @param {string} search `location.search`.
 * @returns {object} Values by parameter name.
 */
export function urlValues(search) {
  const raw = {};
  for (const [key, value] of new URLSearchParams(String(search || ''))) {
    if (!key.startsWith('v.')) continue;
    const name = key.slice(2);
    raw[name] = Object.hasOwn(raw, name) ? [raw[name]].flat().concat(value) : value;
  }
  const limited = Object.fromEntries(Object.entries(raw).slice(0, CMS_FILTER_LIMITS.values)
    .map(([name, value]) => [name, Array.isArray(value) ? value.slice(0, CMS_FILTER_LIMITS.items) : value]));
  return normalizeCmsFilterValues(limited).values;
}

/** The definitions of the database; null when they can not be read. */
function definitions(apiBaseUrl, database, language) {
  const key = `${database}|${language}`;
  if (!DEFINITIONS.has(key)) {
    const apiClient = new HeuristApiClient({ apiBaseUrl, database });
    DEFINITIONS.set(key, HDbDefs.load(apiClient.buildUrl('/def/snapshot'), { lang: language }).catch((error) => {
      console.warn('Crosstabs: the definitions can not be read', error);
      DEFINITIONS.delete(key);
      return null;
    }));
  }
  return DEFINITIONS.get(key);
}
