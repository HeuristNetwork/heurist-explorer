/**
 * @file SymbologyService.js
 * @brief Opens the symbology editors for a host (Explorer record editor, Map module)
 *        and saves the symbology of a Map Layer record (plan 17 §6). Replaces the
 *        legacy host bridge `editSymbology` (HeuristModuleViewer._editSymbology,
 *        _saveLayerSymbology), with its rules:
 * - the style editor keeps the thematic renderers of the value;
 * - a complete value (Map configuration default/selection symbology) keeps its icon type;
 * - Save writes DT_SYMBOLOGY with `PATCH /records/{id}` (srv write API, plan 14).
 *
 * The editors are loaded on first use (one lazy chunk).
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

import { queryWithoutParameters } from '../data/queryParameters.js';
import { RecordEditClient } from '../data/RecordEditClient.js';
import { buildSymbology, effectiveSymbol, parseSymbology, splitSymbology } from './symbology.js';
import { DEFAULT_MAP_SYMBOL } from './normalizeMapSymbol.js';

/** Symbology editing for a host. */
export class SymbologyService {
  /**
   * @param {object} options
   * @param {object} options.api HeuristApiClient.
   * @param {Function} [options.loadDbDefs] Resolves with HDbDefs (thematic maps, saving).
   * @param {Function} [options.iconUrl] `(rectypeId) → url` of record type icons (previews).
   * @param {Function} [options.loadEditors] Loads the editors module (tests); default the lazy chunk.
   * @param {object} [options.files] Registered image files of the Image icon (2026-12-10): `database`, `baseUrl`;
   *        optional `browseRecords`, `createRecordBrowser` (the record manager of files). The API client is `api`.
   * @param {Function} [options.browseRecords] Record manager of the host, for the ranges by record of thematic maps
   *        (2026-12-17): `(options) → Promise<number[]|null>`.
   */
  constructor({ api, loadDbDefs = null, iconUrl = null, loadEditors = null, files = null, browseRecords = null } = {}) {
    this.browseRecords = browseRecords;
    this.api = api;
    this.loadDbDefs = loadDbDefs;
    this.iconUrl = iconUrl;
    this.files = files && api ? { apiClient: api, ...files } : null;
    this._loadEditors = loadEditors || (() => import('../widgets/symbology/symbologyEditors.js'));
  }

  /**
   * Edit a symbology value.
   *
   * @param {*} value Stored value.
   * @param {object} [options]
   * @param {'style'|'thematic'|'image'} [options.kind='style'] Symbol editor, thematic maps or image filters.
   * @param {'symbol'|'draw'|'range'} [options.mode='symbol'] Mode of the symbol editor.
   * @param {object} [options.parentSymbol] Effective parent symbol (symbol mode).
   * @param {Array|object|string} [options.query] Layer query (thematic maps, record type previews); a parameterized one is
   *        used as with an empty Filter Form.
   * @param {boolean} [options.complete=false] A complete value (configuration): keep the icon type.
   * @param {number} [options.rectypeId] Record type of the record type icon preview.
   * @returns {Promise<object|null>} The new value, or null on Cancel.
   */
  async edit(value, { kind = 'style', mode = 'symbol', parentSymbol = null, query = null, complete = false, rectypeId = null } = {}) {
    const editors = await this._loadEditors();
    const current = parseSymbology(value);
    if (kind === 'image') return editors.editImageFilter(current || {});
    if (kind === 'thematic') {
      const dbdefs = await this.loadDbDefs?.();
      return editors.editThematicMaps(current, {
        api: this.api, dbdefs, query: queryWithoutParameters(query), parentSymbol, iconUrl: this.iconUrl, files: await this._files(dbdefs),
        browseRecords: this.browseRecords
      });
    }
    if (mode === 'draw') return editors.editSymbol(current || {}, { mode: 'draw' });
    const parent = parentSymbol || DEFAULT_MAP_SYMBOL;
    const result = await editors.editSymbol(current, {
      mode: 'symbol', parentSymbol: parent, iconUrl: this.iconUrl, rectypeId, files: await this._files()
    });
    if (result == null) return null;
    if (!complete) return result;
    // a configuration value is complete: an icon type equal to the parent's is kept
    const parts = splitSymbology(result);
    const symbol = parts.symbol || {};
    if (!Object.hasOwn(symbol, 'iconType')) symbol.iconType = effectiveSymbol({}, parent).iconType || 'rectype';
    return buildSymbology(symbol, parts.thematic);
  }

  /**
   * Options of the image file picker: `files` with the definitions (the type of registered files, for the
   * record manager), when the host gives them.
   *
   * @param {object} [dbdefs] Definitions loaded already.
   * @returns {Promise<object|null>}
   */
  async _files(dbdefs = null) {
    if (!this.files) return null;
    const defs = dbdefs || (this.files.browseRecords ? await this.loadDbDefs?.().catch(() => null) : null);
    return { ...this.files, dbdefs: defs || null };
  }

  /**
   * Save the symbology of a Map Layer record (its DT_SYMBOLOGY field).
   *
   * @param {number|string} recordId Map Layer record id.
   * @param {object} value Symbology value.
   * @returns {Promise<{record: object, issues: Array<object>}>} The saved record.
   * @throws {Error} When the field cannot be resolved or the save fails.
   */
  async saveLayerSymbology(recordId, value) {
    const dbdefs = await this.loadDbDefs?.();
    const dty = Number(dbdefs?.dbconst?.('DT_SYMBOLOGY')) || 0;
    if (!dty) throw new Error('DT_SYMBOLOGY is not defined in this database');
    const client = new RecordEditClient({ apiClient: this.api });
    const text = value && typeof value === 'object' && Object.keys(value).length ? JSON.stringify(value) : '';
    return client.patch(recordId, { details: { [dty]: text ? [text] : [] } }, { fields: 'rec_ID,rec_Title,rec_Modified' });
  }
}
