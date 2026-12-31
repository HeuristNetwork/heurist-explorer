/**
 * @file crosstabChart.js
 * @brief The chart of a crosstab (plan 27q2 §7): Chart.js 4, loaded only when a chart is shown (its own chunk). Rows are
 *        the labels; one dataset per column (bar, stacked bar, horizontal bar, line); a pie / doughnut shows the row
 *        totals; a heat map (plugin `chartjs-chart-matrix`, plan 41 §4) shows rows × columns as cells coloured by value.
 *        Colours: a categorical palette, texts and grid in the colours of the page (`--h-*` variables).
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

/** Categorical colours of the datasets and slices. */
export const CHART_PALETTE = Object.freeze([
  '#4e79a7', '#f28e2b', '#e15759', '#76b7b2', '#59a14f', '#edc948', '#b07aa1', '#ff9da7', '#9c755f', '#bab0ac',
  '#1f77b4', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#7f7f7f', '#bcbd22', '#17becf', '#aec7e8'
]);

let loading = null;

/** Chart.js with the parts a crosstab uses (registered once). */
function loadChart() {
  loading ||= Promise.all([import('chart.js'), import('chartjs-chart-matrix')]).then(([module, matrix]) => {
    const { Chart, BarController, LineController, PieController, DoughnutController, BarElement, LineElement, PointElement,
      ArcElement, CategoryScale, LinearScale, Legend, Tooltip, Title, Filler } = module;
    Chart.register(BarController, LineController, PieController, DoughnutController, BarElement, LineElement, PointElement,
      ArcElement, CategoryScale, LinearScale, Legend, Tooltip, Title, Filler, matrix.MatrixController, matrix.MatrixElement);
    return Chart;
  }).catch((error) => {
    loading = null;
    throw error;
  });
  return loading;
}

/**
 * The Chart.js configuration of a crosstab chart.
 *
 * @param {string} type bar | stackedBar | horizontalBar | line | pie | doughnut | heatmap.
 * @param {{labels: string[], datasets: Array<{label: string, data: Array<number|null>}>}} data crosstabChartData.
 * @param {object} [options]
 * @param {string} [options.title]
 * @param {number[]} [options.totals] Row totals (the slices of a pie / doughnut).
 * @param {string} [options.totalsLabel]
 * @param {{text?: string, grid?: string}} [options.colors] Colours of texts and grid.
 * @param {(index: number, datasetIndex: number) => void} [options.onClick] A bar / point / slice / cell: row index,
 *        dataset (= column) index.
 * @param {(index: number, datasetIndex: number) => boolean} [options.canClick] Whether a click on it does something:
 *        only there the cursor is a pointer.
 * @returns {object}
 */
export function crosstabChartConfig(type, data, { title = '', totals = null, totalsLabel = '', colors = {}, onClick = null,
  canClick = () => true } = {}) {
  if (type === 'heatmap') return heatmapConfig(data, { title, colors, onClick, canClick });
  const round = type === 'pie' || type === 'doughnut';
  const datasets = round
    ? [{ label: totalsLabel, data: totals || data.datasets[0]?.data || [],
      backgroundColor: data.labels.map((label, index) => CHART_PALETTE[index % CHART_PALETTE.length]) }]
    : data.datasets.map((dataset, index) => {
      const color = CHART_PALETTE[index % CHART_PALETTE.length];
      return { ...dataset, backgroundColor: type === 'line' ? `${color}33` : color, borderColor: color, borderWidth: type === 'line' ? 2 : 0,
        fill: false, tension: 0.2 };
    });
  const text = colors.text || '#333';
  const grid = colors.grid || 'rgba(0,0,0,0.1)';
  const axis = (stacked) => ({ stacked, ticks: { color: text }, grid: { color: grid } });
  const stacked = type === 'stackedBar';
  return {
    type: round ? type : (type === 'line' ? 'line' : 'bar'),
    data: { labels: data.labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      indexAxis: type === 'horizontalBar' ? 'y' : 'x',
      plugins: {
        legend: { display: round || datasets.length > 1 || Boolean(datasets[0]?.label), labels: { color: text } },
        title: { display: Boolean(title), text: title, color: text },
        tooltip: { enabled: true },
        canvasBackground: { color: colors.background || '#fff' }
      },
      ...(round ? {} : { scales: { x: axis(stacked), y: { ...axis(stacked), beginAtZero: true } } }),
      ...clickHandlers(onClick, canClick, (item) => [item.index, item.datasetIndex])
    },
    plugins: [CANVAS_BACKGROUND]
  };
}

/**
 * The click of a chart and the pointer cursor over what can be clicked.
 *
 * @param {Function|null} onClick (row, column).
 * @param {Function} canClick (row, column).
 * @param {(item: object) => number[]|null} cellOf Row and column of a chart element.
 * @returns {{onClick?: Function, onHover?: Function}}
 */
function clickHandlers(onClick, canClick, cellOf) {
  if (!onClick) return {};
  const target = (elements) => {
    const cell = elements?.[0] ? cellOf(elements[0]) : null;
    return cell && canClick(...cell) ? cell : null;
  };
  return {
    onClick: (event, elements) => {
      const cell = target(elements);
      if (cell) onClick(...cell);
    },
    onHover: (event, elements, chart) => {
      if (chart?.canvas) chart.canvas.style.cursor = target(elements) ? 'pointer' : '';
    }
  };
}

/**
 * Fills the canvas with the page background before the chart is drawn: the PNG export is not transparent (a viewer
 * shows a transparent PNG on black, the texts were invisible).
 */
const CANVAS_BACKGROUND = {
  id: 'canvasBackground',
  beforeDraw(chart, args, options) {
    const { ctx, width, height } = chart;
    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = options?.color || '#fff';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
};

/** Colour of the heat map cells: the first palette colour, from transparent (0) to full (the largest value). */
const HEAT_COLOR = [78, 121, 167];

/**
 * The colour of a heat map cell.
 *
 * @param {number|null} value
 * @param {number} max The largest value of the chart.
 * @returns {string}
 */
export function heatColor(value, max) {
  if (value == null || !(max > 0)) return 'rgba(0,0,0,0)';
  const alpha = 0.08 + 0.92 * Math.max(0, Math.min(1, value / max));
  return `rgba(${HEAT_COLOR.join(',')},${alpha.toFixed(3)})`;
}

/**
 * The Chart.js configuration of a heat map: one cell per row × column (one column without columns), coloured by value,
 * a gradient legend 0 … max above the grid.
 *
 * @param {{labels: string[], datasets: Array<{label: string, data: Array<number|null>}>}} data crosstabChartData.
 * @param {{title?: string, colors?: {text?: string, grid?: string}, onClick?: Function|null,
 *        canClick?: Function}} options
 * @returns {object}
 */
function heatmapConfig(data, { title = '', colors = {}, onClick = null, canClick = () => true }) {
  const columns = data.datasets.map((dataset) => dataset.label || '');
  const cells = [];
  data.datasets.forEach((dataset, c) => {
    dataset.data.forEach((value, r) => cells.push({ x: columns[c], y: data.labels[r], v: value, r, c }));
  });
  const max = Math.max(0, ...cells.map((cell) => Number(cell.v) || 0));
  const text = colors.text || '#333';
  const size = (count, side) => ({ chart }) => Math.max(1, ((chart.chartArea || {})[side] || 0) / Math.max(1, count) - 1);
  return {
    type: 'matrix',
    data: {
      datasets: [{
        label: '',
        data: cells,
        backgroundColor: (context) => heatColor(context.raw?.v ?? null, max),
        borderWidth: 0,
        width: size(columns.length, 'width'),
        height: size(data.labels.length, 'height')
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      layout: { padding: { top: 18 } },
      plugins: {
        legend: { display: false },
        title: { display: Boolean(title), text: title, color: text },
        tooltip: {
          enabled: true,
          callbacks: {
            title: (items) => {
              const raw = items[0]?.raw || {};
              return columns.length > 1 || columns[0] ? `${raw.y} × ${raw.x}` : String(raw.y ?? '');
            },
            label: (item) => String(item.raw?.v ?? '')
          }
        },
        heatLegend: { max, text },
        canvasBackground: { color: colors.background || '#fff' }
      },
      scales: {
        x: { type: 'category', labels: columns, position: 'top', offset: true, ticks: { color: text }, grid: { display: false } },
        y: { type: 'category', labels: data.labels, offset: true, ticks: { color: text }, grid: { display: false } }
      },
      ...clickHandlers(onClick, canClick, (item) => {
        const raw = cells[item.index];
        return raw ? [raw.r, raw.c] : null;
      })
    },
    plugins: [HEAT_LEGEND, CANVAS_BACKGROUND]
  };
}

/** Draws the gradient legend 0 … max of a heat map in the top right corner. */
const HEAT_LEGEND = {
  id: 'heatLegend',
  afterDraw(chart, args, options) {
    const { ctx, chartArea } = chart;
    if (!chartArea || !(options?.max > 0)) return;
    ctx.save();
    ctx.font = '10px sans-serif';
    ctx.textBaseline = 'top';
    const maxText = String(options.max);
    const width = Math.min(100, (chartArea.right - chartArea.left) / 3);
    const right = chartArea.right - ctx.measureText(maxText).width - 4;
    const left = right - width;
    const gradient = ctx.createLinearGradient(left, 0, right, 0);
    gradient.addColorStop(0, heatColor(0, options.max));
    gradient.addColorStop(1, heatColor(options.max, options.max));
    ctx.fillStyle = gradient;
    ctx.fillRect(left, 2, width, 8);
    ctx.fillStyle = options.text || '#333';
    ctx.textAlign = 'right';
    ctx.fillText('0', left - 4, 1);
    ctx.textAlign = 'left';
    ctx.fillText(maxText, right + 4, 1);
    ctx.restore();
  }
};

/**
 * A chart in a canvas.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {object} config crosstabChartConfig.
 * @returns {Promise<{chart: object, update: (config: object) => void, png: () => string, destroy: () => void}>}
 */
export async function createCrosstabChart(canvas, config) {
  const Chart = await loadChart();
  let chart = new Chart(canvas, config);
  return {
    get chart() { return chart; },
    update(next) {
      chart.destroy();
      chart = new Chart(canvas, next);
    },
    png() {
      return chart.toBase64Image('image/png', 1);
    },
    destroy() {
      chart.destroy();
    }
  };
}

/**
 * Texts, grid and background colours of the page (`--h-color-text`, `--h-color-border`, `--h-color-bg`).
 *
 * @param {Element} element
 * @returns {{text: string, grid: string, background: string}}
 */
export function chartColors(element) {
  const style = globalThis.getComputedStyle?.(element);
  const read = (name) => style?.getPropertyValue?.(name)?.trim() || '';
  return {
    text: read('--h-color-text') || '#333',
    grid: read('--h-color-border') || 'rgba(0,0,0,0.1)',
    background: read('--h-color-bg') || '#fff'
  };
}
