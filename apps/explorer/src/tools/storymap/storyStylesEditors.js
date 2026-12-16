/**
 * @file storyStylesEditors.js
 * @brief The *Animation and styles* editors of a story map in Explorer (plan 27q4 §11): the special editors of the
 *        form fields (geographic fields of the story element type, symbology) used inline by the Story map editor, and
 *        the popup of the field *Animation and Styles* (2-1090) of one story element in the record editor — the same
 *        fields (storyMapStyles.js), each empty one meaning the value of the story map.
 *
 * @project     Heurist academic knowledge management system
 * @package     heurist-explorer
 *
 * @link        https://HeuristNetwork.org
 * @copyright   (C) 2024 onwards Heurist Network
 * @author      Artem Osmakov   <osmakov@gmail.com>
 * @author      Ian Johnson <ian.johnson.heurist@gmail.com>
 * @license     https://www.gnu.org/licenses/gpl-3.0.txt GNU License 3.0
 * @since       8.0
 */

import { $HR, HMsg } from '#shared/ui';
import { HEditForm } from '#shared/widgets/edit-form/HEditForm.js';
import { elementMapSettings } from '#shared/widgets/storymap/storyMapPatterns.js';
import {
  INHERIT_NOTE, describeElementStyles, elementStylesValue, storyStylesFields, stylesFormValues, stylesFromValues
} from '#shared/widgets/storymap/storyMapStyles.js';
import { fieldCodeLabel } from '#shared/data/fieldPathCodes.js';
import { HGeoFieldSelector } from '../../widgets/query-source/helpers/HGeoFieldSelector.js';
import { showHelperDialog } from '../../widgets/query-source/helpers/showHelperDialog.js';
import './storyStylesEditors.css';

/** Concept code of the field Animation and Styles of a story element. */
export const STORY_STYLES_FIELD = '2-1090';

/** Concept code of the record type Story element (the fields of the thematic maps of a Map layer's 2-1090). */
export const STORY_ELEMENT_TYPE = '1414-100';

/** The note of the dialog of a Map layer. */
const LAYER_NOTE = 'Story elements of this layer are drawn with these values; an element with its own values in Animation and Styles uses them. Animation and its duration are used only by story maps.';

/** The hints of the fields shown in the dialog (review 9, 2026-12-12: hidden at first, kept for the page session). */
let hintsShown = false;

/** A JSON text → object, null when empty or not JSON. */
function parse(value) {
  if (value && typeof value === 'object') return value;
  try {
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

/**
 * Symbology in words (colours, icon, thematic maps).
 *
 * @param {object|null} symbology
 * @returns {string}
 */
export function describeSymbol(symbology) {
  if (!symbology || typeof symbology !== 'object') return '';
  const symbol = symbology.symbol && typeof symbology.symbol === 'object' ? symbology.symbol : symbology;
  const parts = [];
  if (symbol.color) parts.push(`${$HR('line')} ${symbol.color}`);
  if (symbol.fillColor) parts.push(`${$HR('fill')} ${symbol.fillColor}`);
  if (symbol.iconType || symbol.iconUrl) parts.push(`${$HR('icon')} ${symbol.iconType || ''}`.trim());
  const thematic = Array.isArray(symbology.thematic) ? symbology.thematic.length : 0;
  if (thematic) parts.push(`${thematic} ${$HR('thematic maps')}`);
  return parts.join(', ') || $HR('Symbology defined');
}

/**
 * The special editors of the Animation and styles fields: `geoFields` (HGeoFieldSelector with the field tree of the
 * story element type), `symbol` (the symbol editor of plan 17) and `symbology` (the symbol editor and the thematic
 * maps editor; the renderers use fields of the story element type).
 *
 * @param {object} options
 * @param {object} options.dbdefs HDbDefs.
 * @param {() => number} options.rectypeId The story element type now (0: none chosen yet).
 * @param {function(object|null, object): Promise<object|null>} [options.editSymbology] Symbology editor.
 * @returns {{geoFields: object, symbol: object, symbology: object}}
 */
export function storyStylesSpecials({ dbdefs, rectypeId, editSymbology = null }) {
  const store = (result) => (result == null ? undefined : (Object.keys(result).length ? JSON.stringify(result) : ''));
  const style = async (value) => (editSymbology ? store(await editSymbology(parse(value), { complete: true })) : undefined);
  // the renderers read fields of the story elements: the query = all records of the element type
  const thematic = async (value) => {
    if (!editSymbology) return undefined;
    const type = Number(rectypeId?.()) || 0;
    if (!type) {
      HMsg.showMsgFlash?.($HR('Choose the story elements first'), { showDelay: 2000 });
      return undefined;
    }
    return store(await editSymbology(parse(value), { kind: 'thematic', query: [{ t: String(type) }] }));
  };
  return {
    geoFields: {
      list: true,
      icon: 'fa-map-location-dot',
      title: 'Geographic fields of the story element or of linked records',
      describe: (value) => [value ?? []].flat().filter(Boolean).map((code) => fieldCodeLabel(code, dbdefs) || code).join(', '),
      edit: async (value) => {
        const type = Number(rectypeId?.()) || 0;
        if (!type) {
          HMsg.showMsgFlash?.($HR('Choose the story elements first'), { showDelay: 2000 });
          return undefined;
        }
        const editor = new HGeoFieldSelector({ dbdefs, viewportOptions: false, autoSelect: false, outputMode: false });
        editor.setRecordType(type);
        editor.setMapProfile({ geoFields: [value ?? []].flat().filter(Boolean) });
        const result = await showHelperDialog('Geographic fields', editor, () => editor.getMapProfile());
        return result == null ? undefined : (result.geoFields || []).map(String);
      }
    },
    // the moving symbol (one marker): the symbol editor only
    symbol: {
      json: true,
      icon: 'fa-palette',
      title: 'Edit symbology',
      describe: (value) => describeSymbol(parse(value)),
      edit: style
    },
    // begin, transition, end, line: Style and Thematic map (2026-12-05), as the symbology of a Map layer
    symbology: {
      json: true,
      describe: (value) => describeSymbol(parse(value)),
      actions: [
        { label: 'Style', icon: 'fa-palette', title: 'Open symbology editor', primary: true, run: style },
        { label: 'Thematic map', icon: 'fa-chart-simple', title: 'Open thematic maps editor', run: thematic }
      ]
    }
  };
}

/**
 * The popup of the field Animation and Styles of one story element: the Animation and styles form, every field may be
 * empty (the value of the story map). The older text (`connect: arc; animation: draw_path`) is opened too.
 *
 * @param {string|null} value The field value.
 * @param {object} options
 * @param {object} options.dbdefs HDbDefs.
 * @param {number} options.rectypeId The record type of the story element.
 * @param {function(object|null, object): Promise<object|null>} [options.editSymbology]
 * @param {object} [options.services] Services of HEditForm (RecordEditorHost.formServices).
 * @param {boolean} [options.layer=false] The field of a Map layer: the defaults of its story elements (27q4 §12).
 * @returns {Promise<string|undefined>} The new value ('' = none), undefined on Cancel.
 */
export async function editStoryElementStyles(value, { dbdefs, rectypeId, editSymbology = null, services = null, layer = false }) {
  const own = elementMapSettings(value);
  const host = document.createElement('div');
  host.className = 'h-storymap-styles-dialog';
  const note = document.createElement('div');
  note.className = 'h-storymap-styles-note';
  note.textContent = $HR(layer ? LAYER_NOTE : INHERIT_NOTE);
  const body = document.createElement('div');
  body.className = 'h-storymap-styles-form';
  host.append(note, body);
  const form = new HEditForm().attach(body, {
    ...(services || {}),
    dbdefs: services?.dbdefs || dbdefs,
    form: { format: 'heurist-edit-form/1', groups: [{ id: 'styles', type: 'group', children: storyStylesFields({ inherit: true, element: !layer }) }] },
    values: stylesFormValues(own),
    labelPos: 'inline',
    specialEditors: storyStylesSpecials({ dbdefs, rectypeId: () => rectypeId, editSymbology })
  });
  form.render();
  form.setFieldHelpVisible(hintsShown);
  const result = await new Promise((resolve) => {
    // own dialog id: the geographic fields helper opens its own dialog over this one
    const dialogId = 'h-storymap-styles-dialog';
    const dialog = HMsg.showMsgDlg(host, {
      dialogId,
      title: $HR(layer ? 'Story elements of this layer: connection and styles' : 'Animation and styles of the story element'),
      preventClose: true,
      // Help: the hints of the fields
      headerButtons: [{
        icon: 'fa-circle-question',
        title: 'Show or hide the hints',
        pressed: hintsShown,
        onClick: (button) => {
          hintsShown = !hintsShown;
          form.setFieldHelpVisible(hintsShown);
          button.setAttribute('aria-pressed', hintsShown ? 'true' : 'false');
        }
      }],
      buttons: [
        { label: $HR('Apply'), class: 'h-btn h-btn-primary', onClick: () => { const values = form.getValues(); HMsg.closeMsgDlg(dialogId); resolve(values); } },
        { label: $HR('Cancel'), class: 'h-btn', onClick: () => { HMsg.closeMsgDlg(dialogId); resolve(null); } }
      ],
      onClose: () => resolve(null)
    });
    // the dialog has the width of the form, the form fills it (review 2026-11-30)
    dialog?.classList?.add('h-storymap-styles-shell');
  });
  await form.destroy();
  if (!result) return undefined;
  // own animation steps of the older JSON stay when the select is not changed
  return elementStylesValue(stylesFromValues(result, { inherit: true, previous: own }));
}

/**
 * The special editor of the field Animation and Styles (2-1090) in the record editor.
 *
 * @param {object} options
 * @param {object} options.dbdefs HDbDefs.
 * @param {function(object|null, object): Promise<object|null>} [options.editSymbology]
 * @param {() => Promise<object>} [options.formServices]
 * @returns {object} Special field definition.
 */
export function storyStylesSpecial({ dbdefs, editSymbology = null, formServices = null }) {
  return {
    json: false, // the older text form is kept until the popup writes JSON
    icon: 'fa-wand-magic-sparkles',
    editLabel: 'Edit',
    title: 'Animation and styles of this element on the story map: they replace those of the story map',
    describe: (value) => describeElementStyles(elementMapSettings(value), $HR),
    edit: async (value, context) => {
      const recordType = Number(context?.rectypeId || context?.record?.rec_RecTypeID) || 0;
      // a Map layer (27q4 §12): the defaults of the story elements of the layer, their fields come from Story element
      const layer = recordType > 0 && recordType === (Number(dbdefs?.dbconst?.('RT_MAP_LAYER')) || 0);
      const rectypeId = layer ? Number(dbdefs?.localId?.('rty', STORY_ELEMENT_TYPE)) || 0 : recordType;
      const services = (await formServices?.().catch(() => null)) || null;
      return editStoryElementStyles([value ?? ''].flat()[0], { dbdefs, rectypeId, editSymbology, services, layer });
    }
  };
}
