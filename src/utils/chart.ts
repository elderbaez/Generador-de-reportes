/* =====================================================================
   Módulo Gráfico: datos, colores, escala y lectura de tablas pegadas.
   Todo es puro (sin React). Una tabla = categorías (filas) × series
   (columnas); el tipo de gráfico solo cambia cómo se dibuja.
   ===================================================================== */
import type { BlockConfig, RubricItem } from '../types';
import { detectDecimal, detectDelimiter, normalizeNumber, normalizeText, splitCsv, type CsvDecimal } from './csv';
import { rubricStats } from './rubrics';
import { resolveTokens } from './fields';

export type ChartKind = 'hbar' | 'vbar' | 'line' | 'area' | 'pie' | 'donut' | 'combo' | 'pareto' | 'waterfall' | 'gauge' | 'rings' | 'radar';
export type ChartLayout = 'group' | 'stack' | 'stack100';
export type ChartSort = 'none' | 'desc' | 'asc';
export type ChartColor = 'c1' | 'c2' | 'c3' | 'c4' | 'c5' | 'c6' | 'c7' | 'c8';
export type ChartPalette = 'theme' | 'vivid';
/** min: el valor no debería bajar de la línea; max: no debería pasarla; none: solo referencia */
export type ChartTargetMode = 'none' | 'min' | 'max';

export interface ChartSeries { id: string; name: string; color?: ChartColor }
export interface ChartRow { id: string; label: string; values: Record<string, number | null>; /** Valores que salen de un dato del informe: serie → «{avance_fisico}» */ refs?: Record<string, string>; color?: ChartColor; muted?: boolean }

export const MAX_SERIES = 8;
/** Porciones de una torta antes de juntar las menores en «Otros» */
export const MAX_SLICES = 7;
export const CHART_HEIGHT = { min: 30, max: 230, def: 65 };

let n = 0;
export const newChartId = (p: string) => `${p}-${Date.now().toString(36)}-${(n++).toString(36)}`;

/* ---------- Colores ---------- */

/** «Tema»: salen de las variables del tema (más tonos fijos para completar). «Vivos»: paleta fija, fácil de distinguir. */
const PALETTES: Record<ChartPalette, string[]> = {
  theme: [
    'var(--rp-primary, #0b455b)', 'var(--rp-ind-2, #c99326)', 'color-mix(in srgb, var(--rp-ind-1, #1f6487) 55%, #7fd6ff)',
    '#a0522d', '#2fa87c', '#6b4fb0', '#d9779f', '#7c8794',
  ],
  vivid: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
};
export const CHART_COLOR_IDS: ChartColor[] = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'];
export const chartColor = (palette: ChartPalette | undefined, slot: number, own?: ChartColor) => {
  const list = PALETTES[palette ?? 'theme'];
  return list[own ? CHART_COLOR_IDS.indexOf(own) : slot % list.length];
};
/** Anillos: cada uno con su color, los mismos de los indicadores del contrato. Si son muchos o vienen de los rubros, uno solo. */
export const ringColor = (palette: ChartPalette | undefined, i: number, count: number, own?: ChartColor) => {
  if (own || palette === 'vivid' || count > 8) return chartColor(palette, count > 8 ? 0 : i, own);
  return ['var(--rp-ind-1, #1f6487)', 'var(--rp-ind-2, #c99326)', 'var(--rp-ind-3, #5a9a3c)'][i] ?? chartColor(palette, i);
};
export const MUTED_COLOR = '#a3acb8';

/* ---------- Números ---------- */

/** Lee lo que se escribe en una celda: 1.250.000 · 1.250,5 · 12,5 · 0.35 · Gs. 1.200 · (300) */
export function parseChartNumber(raw: string, decimal?: CsvDecimal): number | null {
  const t = (raw ?? '').trim();
  // El número y nada más: sin moneda adelante ni unidad atrás («Gs. 1.200», «120 m3»)
  const m = /[.,]?\d[\d.,\s]*/.exec(t.replace(/^[^\d\-−(]*[a-z]\.\s*/i, ''));
  if (!m) return null;
  const neg = /^\(.*\)$/.test(t) || /^[^\d]*[-−]/.test(t);
  let s = m[0].replace(/\s/g, '').replace(/[.,]+$/, '');
  if (decimal) s = normalizeNumber(s, decimal);
  else if (/^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^[1-9]\d{0,2}(,\d{3})+\.\d+$/.test(s) || /^[1-9]\d{0,2}(,\d{3}){2,}$/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(',', '.');
  const v = Number(s);
  return s === '' || isNaN(v) ? null : neg ? -v : v;
}

/** Valor escrito con @: tiene un dato del informe entre llaves */
export const hasToken = (t: string) => /\{[A-Za-z]\w*\}/.test(t || '');
/** Número de un dato («{avance_fisico}» → 14,6). Fechas, nombres y citas no son un número: null */
export function tokenNumber(t: string): number | null {
  const v = resolveTokens(t).trim();
  return /^[^\d\[{]{0,8}\d[\d.,\s]*[^\d/:\[{]{0,10}$/.test(v) ? parseChartNumber(v) : null;
}

/** Decimales que hacen falta para no perder datos (hasta 2) */
export function decimalsOf(values: number[]): number {
  let d = 0;
  for (const v of values) {
    if (Math.abs(v * 10 - Math.round(v * 10)) > 1e-6) return 2;
    if (Math.abs(v - Math.round(v)) > 1e-6) d = 1;
  }
  return d;
}
export const fmtChart = (v: number, decimals = 0) =>
  v.toLocaleString('de-DE', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).replace('-', '−');

/** Etiqueta con unidad: «45 %», «120 m³», «Gs. 1.200» (los símbolos de moneda van adelante) */
export const withUnit = (t: string, unit?: string) => {
  const u = (unit || '').trim();
  if (!u) return t;
  return /^(\$|US\$|USD|Gs\.?|₲|€|R\$|S\/)$/i.test(u) ? `${u} ${t}` : `${t} ${u}`;
};

/** Números del eje: completos hasta 10.000 y después abreviados (20 mil, 1,5 M) */
export function axisFormatter(max: number, step: number): (v: number) => string {
  const by = max >= 1e6 ? 1e6 : max >= 1e4 ? 1e3 : 1;
  const s = step / by;
  const d = Math.min(2, s >= 1 && Number.isInteger(+s.toFixed(6)) ? 0 : Number.isInteger(+(s * 10).toFixed(6)) ? 1 : 2);
  const suffix = by === 1e6 ? ' M' : by === 1e3 ? ' mil' : '';
  return (v) => (v === 0 ? '0' : fmtChart(v / by, d) + suffix);
}

export interface NiceScale { min: number; max: number; step: number; ticks: number[] }
export function niceScale(lo: number, hi: number, count = 5): NiceScale {
  if (lo === hi) { if (hi === 0) hi = 1; else if (hi > 0) lo = Math.min(0, lo); else hi = 0; }
  const raw = (hi - lo) / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw - 1e-12)!;
  const min = Math.floor(lo / step + 1e-9) * step, max = Math.ceil(hi / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let i = 0; min + i * step <= max + step / 1000; i++) ticks.push(+(min + i * step).toPrecision(12));
  return { min, max, step, ticks };
}

/* ---------- Datos que se dibujan ---------- */

export const isPie = (k?: ChartKind) => k === 'pie' || k === 'donut';
/** Los que muestran una sola serie (si hay varias se elige cuál) */
export const isSingle = (k?: ChartKind) => isPie(k) || k === 'pareto' || k === 'waterfall' || k === 'gauge' || k === 'rings';
/** Tienen su propio orden: no se reordenan */
export const hasOwnOrder = (k?: ChartKind) => k === 'pareto' || k === 'waterfall';
const RUBRIC_SERIES: ChartSeries = { id: 'avance', name: 'Avance' };

export interface ChartData { series: ChartSeries[]; rows: ChartRow[]; unit: string; decimals: number; fromRubrics: boolean }

/** Series y filas tal como van en la hoja: origen (propio o rubros) y orden ya resueltos */
export function chartData(b: BlockConfig, rubrics: RubricItem[] = []): ChartData {
  const fromRubrics = b.chartSource === 'rubrics';
  let series = b.chartSeries ?? [];
  let rows = b.chartRows ?? [];
  if (fromRubrics) {
    const { pct } = rubricStats(rubrics);
    const hasGroups = rubrics.some((r) => r.group && !r.comment);
    series = [{ ...RUBRIC_SERIES, color: b.chartSeries?.[0]?.color }];
    rows = rubrics.flatMap((r, i) => (r.comment || (!b.chartRubricsAll && hasGroups && !r.group) ? []
      : [{ id: r.id, label: r.description || r.item, values: { avance: pct[i] } }]));
  }
  // Lo escrito con @ (nombres, series y valores) se cambia por el dato
  series = series.map((s) => ({ ...s, name: resolveTokens(s.name) }));
  rows = rows.map((r) => ({
    ...r, label: resolveTokens(r.label),
    values: r.refs ? { ...r.values, ...Object.fromEntries(Object.entries(r.refs).map(([k, t]) => [k, tokenNumber(t)])) } : r.values,
  }));
  rows = rows.filter((r) => r.label.trim() || series.some((s) => r.values[s.id] != null));
  if (b.chartSort && b.chartSort !== 'none' && !hasOwnOrder(b.chartKind)) {
    const key = (r: ChartRow) => (isSingle(b.chartKind) ? r.values[pieSeriesOf(b, series)?.id ?? ''] ?? 0
      : series.reduce((a, s) => a + (r.values[s.id] ?? 0), 0));
    const dir = b.chartSort === 'asc' ? 1 : -1;
    rows = [...rows].sort((x, y) => dir * (key(x) - key(y)));
  }
  const all = rows.flatMap((r) => series.map((s) => r.values[s.id])).filter((v): v is number => v != null);
  return { series, rows, unit: fromRubrics ? '%' : resolveTokens(b.chartUnit ?? ''), decimals: b.chartDecimals ?? decimalsOf(all), fromRubrics };
}

/** Una torta muestra una sola serie: la elegida, o la primera */
export const pieSeriesOf = (b: BlockConfig, series: ChartSeries[]) => series.find((s) => s.id === b.chartPieSeries) ?? series[0];

export interface Slice { id: string; label: string; value: number; share: number; color: string }
export function pieSlices(b: BlockConfig, d: ChartData): { slices: Slice[]; total: number; negatives: number } {
  const s = pieSeriesOf(b, d.series);
  const all = s ? d.rows.map((r, i) => ({ r, i, v: r.values[s.id] ?? 0 })) : [];
  const pos = all.filter((x) => x.v > 0);
  const total = pos.reduce((a, x) => a + x.v, 0);
  let keep = pos;
  let rest = 0, restN = 0;
  if (b.chartGroupOthers !== false && pos.length > MAX_SLICES) {
    const top = new Set([...pos].sort((x, y) => y.v - x.v).slice(0, MAX_SLICES - 1).map((x) => x.r.id));
    keep = pos.filter((x) => top.has(x.r.id));
    const others = pos.filter((x) => !top.has(x.r.id));
    rest = others.reduce((a, x) => a + x.v, 0);
    restN = others.length;
  }
  const slices = keep.map((x, k) => ({
    id: x.r.id, label: x.r.label, value: x.v, share: x.v / total,
    color: chartColor(b.chartPalette, k, x.r.color),
  }));
  if (restN) slices.push({ id: 'otros', label: `Otros (${restN})`, value: rest, share: rest / total, color: MUTED_COLOR });
  return { slices, total, negatives: all.filter((x) => x.v < 0).length };
}

/* ---------- Pareto y cascada ---------- */

export interface ParetoRow { id: string; label: string; value: number; share: number; cum: number; vital: boolean; color?: ChartColor }
/**
 * De mayor a menor con su acumulado. `vital`: las causas que hacen falta para llegar al corte (80 %).
 * «Otros» va siempre al final, aunque sume mucho.
 */
export function paretoRows(b: BlockConfig, d: ChartData, cut: number): { rows: ParetoRow[]; total: number } {
  const s = pieSeriesOf(b, d.series);
  const pos = (s ? d.rows : []).map((r) => ({ r, v: r.values[s.id] ?? 0 })).filter((x) => x.v > 0);
  const other = (l: string) => /^(los |las )?(demas|otr[oa]s?|resto|varios)\b/.test(normalizeText(l));
  pos.sort((x, y) => Number(other(x.r.label)) - Number(other(y.r.label)) || y.v - x.v);
  const total = pos.reduce((a, x) => a + x.v, 0);
  let acc = 0;
  const rows = pos.map((x) => {
    const before = (acc / total) * 100;
    acc += x.v;
    return { id: x.r.id, label: x.r.label, value: x.v, share: (x.v / total) * 100, cum: (acc / total) * 100, vital: before < cut - 1e-6 && !other(x.r.label), color: x.r.color };
  });
  return { rows, total };
}

export interface WaterStep { id: string; label: string; kind: 'start' | 'up' | 'down' | 'end'; from: number; to: number; value: number; color?: ChartColor }
/** La primera fila es el punto de partida; las demás suman o restan; al final va el resultado */
export function waterSteps(b: BlockConfig, d: ChartData): WaterStep[] {
  const s = pieSeriesOf(b, d.series);
  const rows = (s ? d.rows : []).filter((r) => r.values[s.id] != null);
  let acc = 0;
  const out: WaterStep[] = rows.map((r, i) => {
    const v = r.values[s.id]!, from = i ? acc : 0;
    acc = from + v;
    return { id: r.id, label: r.label, kind: !i ? 'start' : v >= 0 ? 'up' : 'down', from, to: acc, value: v, color: r.color };
  });
  if (out.length > 1) out.push({ id: 'total', label: (b.chartTotalLabel || '').trim() || 'Total', kind: 'end', from: 0, to: acc, value: acc });
  return out;
}

/** Alto del dibujo en mm: el elegido, o uno según el tipo y la cantidad de barras */
export function chartHeightMm(b: BlockConfig, rubrics: RubricItem[] = []): number {
  if (b.chartKind === 'hbar') {
    const d = chartData(b, rubrics);
    const bars = !b.chartLayout || b.chartLayout === 'group' ? Math.max(1, d.series.length) : 1;
    const auto = Math.max(18, d.rows.length * (bars === 1 ? 7 : bars * 4.4 + 3) + 7);
    // Nunca más apretado que lo que hace falta para leer cada fila
    const least = Math.min(CHART_HEIGHT.max, d.rows.length * Math.max(4, bars * 2.2) + 7);
    return Math.max(least, Math.min(CHART_HEIGHT.max, b.chartHeightMm ?? auto));
  }
  if (b.chartHeightMm) return b.chartHeightMm;
  if (b.chartKind === 'gauge') return Math.min(CHART_HEIGHT.max, Math.max(1, Math.ceil(chartData(b, rubrics).rows.length / 4)) * 42);
  if (b.chartKind === 'rings') return Math.min(CHART_HEIGHT.max, Math.max(1, Math.ceil(chartData(b, rubrics).rows.length / 5)) * 36);
  return b.chartKind === 'radar' ? 85 : CHART_HEIGHT.def;
}

export function exampleChart(): Pick<BlockConfig, 'chartSeries' | 'chartRows' | 'chartUnit'> {
  const s = newChartId('cs');
  const row = (label: string, v: number): ChartRow => ({ id: newChartId('cr'), label, values: { [s]: v } });
  return {
    chartSeries: [{ id: s, name: 'Participación' }],
    chartRows: [row('Materiales', 41), row('Mano de obra', 32), row('Equipos', 12), row('Subcontratos', 10), row('Gastos generales', 5)],
    chartUnit: '%',
  };
}

/* ---------- Lectura de una tabla pegada ---------- */

export interface ParsedChart { series: ChartSeries[]; rows: ChartRow[]; unit?: string; warnings: string[]; totalRows: number }

const CURRENCY = '(?:Gs\\.?|US\\$|USD|R\\$|S\\/|[$₲€])';
const NUM_CELL = new RegExp(`^\\(?[-−]?\\s*${CURRENCY}?\\s*[-−]?[.,]?\\d[\\d.,\\s]*\\)?\\s*(?:[^\\d\\s/\\-][^\\s]{0,5})?$`, 'i');
const isNum = (c: string) => NUM_CELL.test(c.trim());

export function parseChartText(text: string, opts: { transpose?: boolean; keepTotals?: boolean } = {}): ParsedChart | null {
  if (!text.trim()) return null;
  const delim = detectDelimiter(text);
  let grid = splitCsv(text, delim).map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
  const width = Math.max(0, ...grid.map((r) => r.length));
  grid = grid.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ''));
  if (opts.transpose) grid = Array.from({ length: width }, (_, i) => grid.map((r) => r[i]));
  if (!grid.length) return null;
  const cols = Array.from({ length: grid[0].length }, (_, i) => i);
  const warnings: string[] = [];

  const numericOver = (rows: string[][]) => cols.filter((i) => {
    const filled = rows.filter((r) => r[i]);
    return filled.length > 0 && filled.filter((r) => isNum(r[i])).length / filled.length >= 0.6;
  });
  const body = grid.length > 1 ? grid.slice(1) : grid;
  const numeric = numericOver(body);
  if (!numeric.length) return { series: [], rows: [], warnings: ['No encontré columnas con números.'], totalRows: 0 };
  const firstText = cols.find((i) => !numeric.includes(i) && body.some((r) => r[i]));
  // Sin columna de texto (años, por ejemplo) la primera columna son las categorías
  const labelCol = firstText ?? (numeric.length > 1 ? numeric[0] : -1);
  const valueCols = numeric.filter((i) => i !== labelCol && (firstText === undefined || i > labelCol));
  if (!valueCols.length) return { series: [], rows: [], warnings: ['Falta una columna de números a la derecha de los nombres.'], totalRows: 0 };
  const lost = cols.filter((i) => i > labelCol && !numeric.includes(i) && body.some((r) => r[i])).length;
  if (lost) warnings.push(`${lost === 1 ? 'Una columna de texto no se usó' : `${lost} columnas de texto no se usaron`}.`);

  // Encabezado: arriba de los números no hay números (o son años sobre valores que no lo parecen)
  const year = (c: string) => /^(19|20)\d{2}$/.test(c);
  const top = valueCols.map((i) => grid[0][i]);
  const hasHeader = grid.length > 1 && (top.some((c) => c && !isNum(c))
    || (top.every(year) && (!grid[0][labelCol] || !body.every((r) => valueCols.every((i) => year(r[i]))))));
  const data = hasHeader ? grid.slice(1) : grid;
  const decimal = detectDecimal(data, delim, valueCols);
  // Sin ninguna coma, «1.250.000» son miles y «0.35» un decimal: lo decide cada número
  const sure = data.some((r) => valueCols.some((i) => /,/.test(r[i])));
  const read = (c: string) => (isNum(c) ? parseChartNumber(c, sure ? decimal : undefined) : null);

  const used = valueCols.slice(0, MAX_SERIES);
  if (valueCols.length > MAX_SERIES) warnings.push(`Hay ${valueCols.length} columnas de números: se usan las primeras ${MAX_SERIES}.`);
  const cells = used.flatMap((i) => data.map((r) => r[i])).filter(Boolean);
  const pct = cells.length > 0 && cells.filter((c) => /%/.test(c)).length / cells.length > 0.5;
  const headUnits = hasHeader ? used.map((i) => /\(([^)]{1,8})\)\s*$/.exec(grid[0][i])?.[1] ?? '') : [];
  const unit = pct ? '%' : headUnits.length && headUnits[0] && headUnits.every((u) => u === headUnits[0]) ? headUnits[0] : undefined;

  const series = used.map((i, k) => {
    let name = hasHeader ? grid[0][i] : '';
    if (unit) name = name.replace(/\s*\([^)]*\)\s*$/, '');
    return { id: newChartId('cs'), name: name || (used.length === 1 ? 'Valor' : `Serie ${k + 1}`) };
  });
  let totalRows = 0;
  const rows: ChartRow[] = [];
  data.forEach((r, j) => {
    const label = labelCol >= 0 ? r[labelCol] : String(j + 1);
    const values = Object.fromEntries(used.map((i, k) => [series[k].id, read(r[i])]));
    if (Object.values(values).every((v) => v == null)) return;
    if (/^(sub)?total(es)?\b|^suma\b/.test(normalizeText(label))) { totalRows++; if (!opts.keepTotals) return; }
    rows.push({ id: newChartId('cr'), label, values });
  });
  return { series, rows, unit, warnings, totalRows };
}

/** La tabla actual como texto, para editarla o llevarla a Excel */
export function chartToText(series: ChartSeries[], rows: ChartRow[]): string {
  const num = (v: number | null | undefined) => (v == null ? '' : String(v).replace('.', ','));
  return [['Categoría', ...series.map((s) => s.name)], ...rows.map((r) => [r.label, ...series.map((s) => num(r.values[s.id]))])]
    .map((r) => r.join('\t')).join('\n');
}

export const CHART_AI_PROMPT = `Necesito que conviertas los datos de mi planilla (te la adjunto o la pego debajo) en una tabla simple para hacer un gráfico.

FORMATO DE SALIDA (obligatorio)
- Texto CSV con punto y coma ( ; ) como separador.
- Primera línea: Categoría;Nombre de la serie 1;Nombre de la serie 2… (hasta ${MAX_SERIES} series; puede ser una sola).
- Una línea por categoría (rubro, mes, material, causa…). La categoría es un texto corto.
- Números con coma decimal, sin separador de miles y sin unidad. Si falta un dato, dejá la celda vacía: no pongas 0.
- No incluyas filas de total ni subtotal.

REGLAS
1. No inventes ni redondees datos. Si hay fórmulas, usá los valores calculados.
2. Todas las series tienen que estar en la misma unidad. Si hay unidades distintas, preguntame cuál usar.
3. Si no está claro qué columnas graficar, preguntame antes de seguir.

CÓMO RESPONDER
Devolvé un bloque de código solo con el CSV y, debajo, una línea con la unidad de los valores.

EJEMPLO
Categoría;Programado;Real
Enero;12,5;11
Febrero;18;16,4
Marzo;22;

Mis datos:
(adjuntá la planilla o pegá aquí las celdas)`;
