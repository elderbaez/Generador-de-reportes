/* =====================================================================
   Curva S por fechas: lectura flexible de datos, interpolación y eje de tiempo.
   Todo es puro (sin React) para poder probarlo y reutilizarlo.

   Una "serie" es una lista de puntos (fecha, avance ACUMULADO en %). El programado y
   el real tienen sus propias fechas: no hace falta que coincidan.
   ===================================================================== */
import type { SCurvePoint } from '../types';
import { detectDecimal, detectDelimiter, normalizeNumber, normalizeText, splitCsv, type CsvDecimal } from './csv';

const DAY = 86400000;

/* ---------- Fechas ---------- */

const MONTHS: Record<string, number> = {
  ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8,
  sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12,
};
export const MONTH_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const pad = (n: number) => String(n).padStart(2, '0');
const valid = (y: number, m: number, d: number) => {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** Convierte un texto de fecha a aaaa-mm-dd (acepta dd/mm/aaaa, aaaa-mm-dd, "2 jun 2025", serie de Excel). null si no es fecha. */
export function parseDate(raw: string | number | null | undefined): string | null {
  if (raw == null) return null;
  let s = String(raw).trim().replace(/\s+\d{1,2}:\d{2}(:\d{2})?(\s*[ap]\.?m\.?)?$/i, '').replace(/T.*$/, '');
  if (!s) return null;
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
  if (m) return valid(+m[1], +m[2], +m[3]) ? iso(+m[1], +m[2], +m[3]) : null;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(s);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return valid(y, +m[2], +m[1]) ? iso(y, +m[2], +m[1]) : null;
  }
  s = s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  m = /^(\d{1,2})[\s\-/.]+(?:de\s+)?([a-z]{3,})\.?[\s\-/.]+(?:de\s+)?(\d{2}|\d{4})$/.exec(s);
  if (m) {
    const mo = MONTHS[m[2].slice(0, 3)];
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return mo && valid(y, mo, +m[1]) ? iso(y, mo, +m[1]) : null;
  }
  // Número de serie de Excel (días desde 1899-12-30)
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const n = Math.floor(+s);
    if (n >= 30000 && n <= 60000) {
      const d = new Date(Date.UTC(1899, 11, 30) + n * DAY);
      return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
  }
  return null;
}

export const toDays = (isoDate: string): number => {
  const [y, m, d] = isoDate.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / DAY;
};
export const fromDays = (days: number): string => {
  const d = new Date(Math.round(days) * DAY);
  return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
};
/** 02/06/2025 */
export const fmtDate = (isoDate: string): string => {
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
};
/** 02/06/25 */
export const fmtDateShort = (isoDate: string): string => {
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y.slice(2)}`;
};

/* ---------- Series ---------- */

export const sortPoints = (pts: SCurvePoint[]): SCurvePoint[] =>
  [...pts].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

/** Valor de la serie en una fecha (interpolación lineal; fuera del rango, el extremo más cercano). */
export function valueAt(points: SCurvePoint[], days: number): number | null {
  if (points.length === 0) return null;
  const pts = sortPoints(points);
  const t = (p: SCurvePoint) => toDays(p.date);
  if (days <= t(pts[0])) return pts[0].value;
  const last = pts[pts.length - 1];
  if (days >= t(last)) return last.value;
  let lo = 0, hi = pts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (t(pts[mid]) <= days) lo = mid; else hi = mid;
  }
  const a = pts[lo], b = pts[hi];
  const span = t(b) - t(a);
  return span <= 0 ? b.value : a.value + ((b.value - a.value) * (days - t(a))) / span;
}

/* ---------- Eje de tiempo sin etiquetas encimadas ---------- */

export interface TimeTick { days: number; label: string }

/**
 * Elige marcas del eje X que entren en `maxLabels` sin tocarse: mensual, cada 2, 3, 6 meses o anual
 * (o por semanas si el rango es corto). Las marcas caen en el día 1 del mes.
 */
export function timeTicks(t0: number, t1: number, maxLabels: number): TimeTick[] {
  const max = Math.max(2, Math.floor(maxLabels));
  const span = Math.max(1, t1 - t0);
  const fmtMonth = (y: number, mo: number) => `${MONTH_SHORT[mo - 1]} ${String(y).slice(2)}`;

  if (span / 7 <= max && span < 70) {
    const step = span / 7 <= max / 2 ? 7 : 14;
    const out: TimeTick[] = [];
    for (let t = t0; t <= t1 + 0.001; t += step) out.push({ days: t, label: fmtDateShort(fromDays(t)).slice(0, 5) });
    return out;
  }
  const start = new Date(t0 * DAY);
  const y0 = start.getUTCFullYear(), m0 = start.getUTCMonth(); // 0-11
  for (const step of [1, 2, 3, 6, 12, 24, 60]) {
    const ticks: TimeTick[] = [];
    // Alinea a múltiplos del paso desde enero, así los trimestres y semestres caen en meses "redondos"
    let idx = y0 * 12 + m0;
    if (step > 1) idx = Math.ceil(idx / step) * step;
    for (; ; idx += step) {
      const y = Math.floor(idx / 12), mo = (idx % 12) + 1;
      const days = Date.UTC(y, mo - 1, 1) / DAY;
      if (days > t1 + 0.001) break;
      if (days >= t0 - 0.001) ticks.push({ days, label: step >= 12 ? String(y) : fmtMonth(y, mo) });
    }
    if (ticks.length <= max && (ticks.length >= 2 || step >= 60)) return ticks;
  }
  return [{ days: t0, label: fmtDateShort(fromDays(t0)) }, { days: t1, label: fmtDateShort(fromDays(t1)) }];
}

/** Elige qué etiquetas mostrar (en orden) para que no se pisen: ancho estimado + separación mínima. */
export function thinLabels(xs: number[], widths: number[], gap = 6): boolean[] {
  const keep = xs.map(() => false);
  let lastRight = -Infinity;
  let lastIdx = -1;
  xs.forEach((x, i) => {
    const left = x - widths[i] / 2;
    if (left >= lastRight + gap) { keep[i] = true; lastRight = x + widths[i] / 2; lastIdx = i; }
  });
  // La última etiqueta importa (es el cierre): si choca con la anterior, se saca la anterior
  const n = xs.length - 1;
  if (n >= 0 && !keep[n]) {
    const left = xs[n] - widths[n] / 2;
    while (lastIdx >= 0 && xs[lastIdx] + widths[lastIdx] / 2 + gap > left) { keep[lastIdx] = false; lastIdx--; while (lastIdx >= 0 && !keep[lastIdx]) lastIdx--; }
    keep[n] = true;
  }
  return keep;
}

/* ---------- Tabla resumen ---------- */

export type TableStep = 'week' | 'month' | 'quarter' | 'all';

export interface SummaryRow { date: string; planned: number | null; actual: number | null; isCut: boolean }

/** Fecha del último dato real (el "corte"), si hay. */
export const cutDate = (actual: SCurvePoint[]): string | null =>
  actual.length ? sortPoints(actual)[actual.length - 1].date : null;

export function summaryRows(planned: SCurvePoint[], actual: SCurvePoint[], step: TableStep): SummaryRow[] {
  const all = [...planned, ...actual];
  if (all.length === 0) return [];
  const dates = new Set<string>();
  const sp = sortPoints(planned), sa = sortPoints(actual);
  const cut = cutDate(actual);
  const first = sortPoints(all)[0].date;
  const lastPlan = sp.length ? sp[sp.length - 1].date : sortPoints(all)[all.length - 1].date;

  if (step === 'all') {
    all.forEach((p) => dates.add(p.date));
  } else {
    const t0 = toDays(first), t1 = toDays(lastPlan);
    if (step === 'week') {
      for (let t = t0; t <= t1; t += 7) dates.add(fromDays(t));
    } else {
      const months = step === 'month' ? 1 : 3;
      const s = new Date(t0 * DAY);
      let idx = s.getUTCFullYear() * 12 + s.getUTCMonth();
      for (; ; idx += 1) {
        // último día de cada mes
        const y = Math.floor(idx / 12), mo = idx % 12;
        const end = Date.UTC(y, mo + 1, 0) / DAY;
        if ((mo + 1) % months === 0 || months === 1) { if (end >= t0 && end <= t1) dates.add(fromDays(end)); }
        if (end > t1) break;
      }
    }
    dates.add(first);
    dates.add(lastPlan);
    if (cut) dates.add(cut);
  }
  return [...dates].sort().map((date) => {
    const t = toDays(date);
    const beforeCut = !!cut && date <= cut && sa.length > 0;
    return {
      date,
      planned: sp.length ? valueAt(sp, t) : null,
      actual: beforeCut ? valueAt(sa, t) : null,
      isCut: date === cut,
    };
  });
}

/* ---------- Lectura de tablas (pegadas o de archivo) ---------- */

export interface ParseOptions {
  /** 'auto': si crece siempre es acumulado; si no, se suma por período */
  accumulate?: 'auto' | 'cumulative' | 'period';
  /** 'auto': si todo cabe en 0–1 son fracciones (0,52 = 52 %) */
  scale?: 'auto' | 'fraction' | 'percent';
}

export interface ParsedSeries {
  planned: SCurvePoint[];
  actual: SCurvePoint[];
  warnings: string[];
  /** Qué diseño de tabla se reconoció (para mostrarlo al usuario) */
  layout: 'long' | 'wide' | 'none';
  /** Cómo se interpretaron los valores */
  scaleUsed: 'fraction' | 'percent';
  accumulateUsed: { planned: 'cumulative' | 'period' | null; actual: 'cumulative' | 'period' | null };
}

const PLAN_KW = ['program', 'planif', 'previst', 'plan', 'base', 'cronograma', 'contrat', 'teoric', 'proyect'];
const REAL_KW = ['real', 'ejecut', 'actual', 'medid', 'avance fisico', 'obra'];
const SERIES_COL_KW = ['serie', 'tipo', 'curva', 'series'];

const roleOf = (label: string): 'planned' | 'actual' | null => {
  const t = normalizeText(label);
  const hasReal = REAL_KW.some((k) => t.includes(k));
  const hasPlan = PLAN_KW.some((k) => t.includes(k));
  // "Avance real" vs "Avance programado": la palabra de real/plan gana; si trae ambas, "real" (más específica)
  if (hasReal && !hasPlan) return 'actual';
  if (hasPlan && !hasReal) return 'planned';
  if (hasReal && hasPlan) return t.indexOf('real') >= 0 || t.indexOf('ejecut') >= 0 ? 'actual' : 'planned';
  return null;
};

const numOf = (raw: string, dec: CsvDecimal): number | null => {
  const t = normalizeNumber(raw, dec);
  if (!t || !/^-?\d*\.?\d+$/.test(t)) return null;
  return Number(t);
};

let uidN = 0;
const pid = () => `scp-${Date.now().toString(36)}-${(uidN++).toString(36)}`;

export function parseSeriesText(text: string, opts: ParseOptions = {}): ParsedSeries {
  const empty = (warn: string): ParsedSeries => ({
    planned: [], actual: [], warnings: [warn], layout: 'none', scaleUsed: 'percent', accumulateUsed: { planned: null, actual: null },
  });
  if (!text.trim()) return empty('No hay datos para leer.');
  const delim = detectDelimiter(text);
  const rows = splitCsv(text, delim);
  if (rows.length < 2) return empty('Hace falta al menos una fila de datos.');
  return parseSeriesRows(rows, delim === ',' ? '.' : undefined, opts, text);
}

export function parseSeriesRows(rows: string[][], _hint: string | undefined, opts: ParseOptions = {}, rawText = ''): ParsedSeries {
  const warnings: string[] = [];
  const empty = (warn: string): ParsedSeries => ({
    planned: [], actual: [], warnings: [warn], layout: 'none', scaleUsed: 'percent', accumulateUsed: { planned: null, actual: null },
  });
  const ncols = Math.max(...rows.map((r) => r.length));

  // ¿Hay encabezado? La primera fila tiene algún texto que no es número ni fecha
  const isNumLike = (c: string) => /^-?[\d.,\s]+%?$/.test(c.trim());
  const header = rows[0].some((c) => c.trim() && !isNumLike(c) && parseDate(c) == null) ? rows[0] : null;
  const data = header ? rows.slice(1) : rows;
  const head = (c: number) => (header ? header[c] ?? '' : '');

  // Decimal: se mira solo lo que no son fechas
  const decimal: CsvDecimal = detectDecimal(
    data.map((r) => r.map((c) => (parseDate(c) ? '' : c))),
    (rawText ? detectDelimiter(rawText) : ';') as never,
  );

  type Col = { i: number; dates: number; nums: number; texts: number; filled: number };
  const cols: Col[] = Array.from({ length: ncols }, (_, i) => {
    let dates = 0, nums = 0, texts = 0, filled = 0;
    data.forEach((r) => {
      const c = (r[i] ?? '').trim();
      if (!c) return;
      filled++;
      if (parseDate(c)) dates++;
      else if (numOf(c, decimal) != null) nums++;
      else texts++;
    });
    return { i, dates, nums, texts, filled };
  });
  const isDate = (c: Col) => c.filled > 0 && c.dates / c.filled >= 0.6;
  const isNum = (c: Col) => c.filled > 0 && !isDate(c) && c.nums / c.filled >= 0.6;
  const isText = (c: Col) => c.filled > 0 && !isDate(c) && !isNum(c);

  const dateCols = cols.filter(isDate);
  if (dateCols.length === 0) {
    return empty('No encontré fechas. Cada punto necesita una fecha (por ejemplo 15/03/2026 o 2026-03-15). Si tus datos son por mes sin fecha, hace falta una columna de período (Mes 1, Mes 2…) y otra de avance.');
  }

  // Columnas de valores: se descartan las que cuentan 1, 2, 3… (número de fila)
  const isCounter = (c: Col) => {
    const v = data.map((r) => numOf((r[c.i] ?? '').trim(), decimal)).filter((x): x is number => x != null);
    return v.length >= 3 && v.every((x, k) => k === 0 || x - v[k - 1] === 1) && Number.isInteger(v[0]) && v[0] <= 1 && !/%|avance|real|prog|plan/i.test(head(c.i));
  };
  const valueCols = cols.filter((c) => isNum(c) && !isCounter(c));
  if (valueCols.length === 0) return empty('Encontré fechas pero ningún valor de avance (números). Revisá las columnas.');

  const hasPct = data.some((r) => r.some((c) => /%/.test(c)));

  type Raw = { date: string; v: number };
  const collect = (dateCol: number, valCol: number, filter?: (r: string[]) => boolean): Raw[] => {
    const out: Raw[] = [];
    data.forEach((r) => {
      if (filter && !filter(r)) return;
      const d = parseDate((r[dateCol] ?? '').trim());
      const v = numOf((r[valCol] ?? '').trim(), decimal);
      if (d && v != null) out.push({ date: d, v });
    });
    return out;
  };

  let rawPlanned: Raw[] = [];
  let rawActual: Raw[] = [];
  let layout: ParsedSeries['layout'] = 'wide';

  const textCols = cols.filter(isText);
  const serieCol = textCols.find((c) => SERIES_COL_KW.some((k) => normalizeText(head(c.i)).includes(k)))
    ?? (dateCols.length === 1 && valueCols.length === 1 ? textCols.find((c) => new Set(data.map((r) => (r[c.i] ?? '').trim()).filter(Boolean)).size <= 4) : undefined);

  if (serieCol && dateCols.length >= 1 && valueCols.length >= 1) {
    // Formato largo: serie ; fecha ; valor
    layout = 'long';
    const dc = dateCols[0].i, vc = valueCols[0].i;
    const labels = [...new Set(data.map((r) => (r[serieCol.i] ?? '').trim()).filter(Boolean))];
    labels.forEach((lab, k) => {
      const role = roleOf(lab) ?? (k === 0 ? 'planned' : 'actual');
      const pts = collect(dc, vc, (r) => (r[serieCol.i] ?? '').trim() === lab);
      if (role === 'planned' && rawPlanned.length === 0) rawPlanned = pts;
      else if (role === 'actual' && rawActual.length === 0) rawActual = pts;
      else warnings.push(`La serie “${lab}” no se usó (solo hay Programado y Real).`);
    });
  } else {
    // Formato ancho: cada columna de valores usa la columna de fechas a su izquierda (o la primera)
    const pairs = valueCols.map((vc) => {
      const left = [...dateCols].reverse().find((d) => d.i < vc.i);
      return { vc, dc: left ?? dateCols[0] };
    });
    let planned: typeof pairs[number] | undefined;
    let actual: typeof pairs[number] | undefined;
    pairs.forEach((p) => {
      const role = roleOf(head(p.vc.i));
      if (role === 'planned' && !planned) planned = p;
      else if (role === 'actual' && !actual) actual = p;
    });
    const rest = pairs.filter((p) => p !== planned && p !== actual);
    // Sin rol claro: el primero es el programado y el siguiente el real
    if (!planned && rest.length) planned = rest.shift();
    if (!actual && rest.length) actual = rest.shift();
    if (rest.length) warnings.push(`Hay ${rest.length} columna(s) de valores de más que no se usaron.`);
    if (planned) rawPlanned = collect(planned.dc.i, planned.vc.i);
    if (actual) rawActual = collect(actual.dc.i, actual.vc.i);
  }

  if (rawPlanned.length === 0 && rawActual.length === 0) return empty('No pude armar ningún punto (fecha + valor). Revisá el formato.');

  // Escala: fracciones (0–1) o porcentaje (0–100)
  const maxAll = Math.max(0, ...rawPlanned.map((p) => p.v), ...rawActual.map((p) => p.v));
  const scaleUsed: 'fraction' | 'percent' =
    opts.scale === 'fraction' ? 'fraction' : opts.scale === 'percent' ? 'percent'
    : (!hasPct && maxAll <= 1.0001 && maxAll > 0 ? 'fraction' : 'percent');
  const k = scaleUsed === 'fraction' ? 100 : 1;

  const finish = (raw: Raw[], label: string): { pts: SCurvePoint[]; used: 'cumulative' | 'period' | null } => {
    if (raw.length === 0) return { pts: [], used: null };
    // Mismo día repetido: queda el último
    const byDate = new Map<string, number>();
    raw.forEach((r) => byDate.set(r.date, r.v * k));
    let pts = [...byDate.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, value]) => ({ date, value }));
    const nondecreasing = pts.every((p, i) => i === 0 || p.value >= pts[i - 1].value - 0.01);
    // Un acumulado casi nunca repite el mismo valor: si hay uno o dos valores distintos de cero, son avances por período
    const distinctNonZero = new Set(pts.map((p) => Math.round(p.value * 1000)).filter((v) => v > 0)).size;
    const looksPerPeriod = pts.length >= 4 && distinctNonZero > 0 && distinctNonZero <= 2;
    const used: 'cumulative' | 'period' =
      opts.accumulate === 'cumulative' ? 'cumulative' : opts.accumulate === 'period' ? 'period'
      : nondecreasing && !looksPerPeriod ? 'cumulative' : 'period';
    if (used === 'period') {
      let acc = 0;
      pts = pts.map((p) => { acc = Math.min(100, acc + p.value); return { ...p, value: acc }; });
      warnings.push(`${label}: los valores se sumaron período a período para obtener el acumulado.`);
    } else if (!nondecreasing) {
      warnings.push(`${label}: el acumulado baja en algún punto (revisá si son valores por período).`);
    }
    if (pts.some((p) => p.value > 100.5)) warnings.push(`${label}: hay valores sobre 100 %.`);
    return {
      pts: pts.map((p) => ({ id: pid(), date: p.date, value: Math.round(Math.max(0, Math.min(100, p.value)) * 1000) / 1000 })),
      used,
    };
  };
  const pl = finish(rawPlanned, 'Programado');
  const ac = finish(rawActual, 'Real');
  if (pl.pts.length === 0) warnings.push('No se encontró la serie Programado.');
  if (ac.pts.length === 0) warnings.push('No se encontró la serie Real (se puede cargar después).');
  return { planned: pl.pts, actual: ac.pts, warnings, layout, scaleUsed, accumulateUsed: { planned: pl.used, actual: ac.used } };
}

/* ---------- Tablas por período, sin fechas (Mes 1, Mes 2…) ---------- */

export interface ParsedPeriods {
  /** Avance DEL período en % (no acumulado) */
  rows: { period: string; planned: number | null; actual: number | null }[];
  warnings: string[];
  scaleUsed: 'fraction' | 'percent';
}

/** Lee período + programado + real cuando la tabla no trae fechas. null si no parece una tabla así. */
export function parsePeriodsText(text: string, opts: ParseOptions = {}): ParsedPeriods | null {
  if (!text.trim()) return null;
  const delim = detectDelimiter(text);
  const all = splitCsv(text, delim).map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
  if (!all.length) return null;
  const ncols = Math.max(...all.map((r) => r.length));
  const isNumLike = (c: string) => /^-?[\d.,\s]+%?$/.test(c);
  // Encabezado: ninguna celda es un número (una fila de datos siempre trae alguno)
  const header = all[0].some(Boolean) && !all[0].some((c) => c && isNumLike(c)) ? all[0] : null;
  const data = header ? all.slice(1) : all;
  if (!data.length) return null;
  const head = (i: number) => normalizeText(header?.[i] ?? '');
  const decimal = detectDecimal(data, delim as never);
  const col = (i: number) => data.map((r) => numOf(r[i] ?? '', decimal));
  const cols = Array.from({ length: ncols }, (_, i) => i);
  const numeric = cols.filter((i) => {
    const filled = data.filter((r) => r[i]).length;
    return filled > 0 && col(i).filter((v) => v != null).length / filled >= 0.6;
  });
  const textCol = cols.find((i) => !numeric.includes(i) && data.some((r) => r[i]));
  const isCounter = (i: number) => {
    const v = col(i).filter((x): x is number => x != null);
    return v.length >= 2 && v[0] <= 1 && v.every((x, k) => k === 0 || x - v[k - 1] === 1);
  };
  const counter = numeric.find((i) => isCounter(i) && !roleOf(head(i)));
  const periodCol = textCol ?? counter;
  if (periodCol === undefined) return null;
  const values = numeric.filter((i) => i !== counter);
  if (!values.length) return null;

  // Si hay columna del mes y acumulada para la misma serie, se usa la del mes
  const pick = (role: 'planned' | 'actual') => {
    const c = values.filter((i) => roleOf(head(i)) === role);
    return c.find((i) => !head(i).includes('acum')) ?? c.at(0);
  };
  let pc: number | undefined = pick('planned');
  let ac: number | undefined = pick('actual');
  const rest = values.filter((i) => roleOf(head(i)) === null && !/desv|difer/.test(head(i)));
  if (pc === undefined) pc = rest.shift();
  if (ac === undefined) ac = rest.shift();

  const warnings: string[] = [];
  const raw = [pc, ac].map((i) => (i === undefined ? data.map(() => null) : col(i)));
  const max = Math.max(0, ...raw.flat().map((v) => v ?? 0));
  const sums = raw.map((c) => c.reduce<number>((a, v) => a + (v ?? 0), 0));
  const hasPct = data.some((r) => r.some((c) => /%/.test(c)));
  const scaleUsed: 'fraction' | 'percent' = opts.scale === 'fraction' || opts.scale === 'percent' ? opts.scale
    : !hasPct && max > 0 && max <= 1.0001 && (max > 0.9 || sums[0] <= 1.05) ? 'fraction' : 'percent';
  const k = scaleUsed === 'fraction' ? 100 : 1;

  let planCum: boolean | null = null;
  const perPeriod = raw.map((c, s) => {
    const i = s ? ac : pc;
    if (i === undefined) return c;
    const v = c.map((x) => (x == null ? null : x * k));
    const known = v.filter((x): x is number => x != null);
    const grows = known.every((x, j) => j === 0 || x >= known[j - 1] - 0.01);
    // Creciente y con suma mayor a 100 % solo puede ser un acumulado; el real sigue lo que se vio en el programado
    const cum = opts.accumulate === 'cumulative' || (opts.accumulate !== 'period'
      && (head(i).includes('acum') || (!/mes|period|semana/.test(head(i)) && grows && (sums[s] * k > 100.5 || (s === 1 && planCum === true)))));
    if (s === 0) planCum = cum;
    if (!cum) return v;
    warnings.push(`${s ? 'Real' : 'Programado'}: los valores se leyeron como acumulados y se calculó el avance de cada período.`);
    let prev = 0;
    return v.map((x) => { if (x == null) return null; const d = x - prev; prev = x; return Math.round(d * 10000) / 10000; });
  });
  if (pc === undefined) warnings.push('No se encontró la serie Programado.');
  if (ac === undefined || perPeriod[1].every((v) => v == null)) warnings.push('No se encontró la serie Real (se puede cargar después).');
  const rows = data
    .map((r, j) => ({ period: r[periodCol] ?? '', planned: perPeriod[0][j], actual: perPeriod[1][j] }))
    .filter((r) => r.period && !/^(total|suma)/i.test(r.period) && (r.planned != null || r.actual != null))
    .map((r) => (/^\d+$/.test(r.period) ? { ...r, period: `Mes ${r.period}` } : r));
  return rows.length ? { rows, warnings, scaleUsed } : null;
}

/* ---------- Salida: el formato recomendado (el que le pedimos a la IA) ---------- */

export const SCURVE_CSV_HEADER = 'serie;fecha;avance_acumulado';

/** Datos actuales en el formato largo recomendado, listo para editar y volver a cargar. */
export function seriesToCsv(planned: SCurvePoint[], actual: SCurvePoint[]): string {
  const f = (pts: SCurvePoint[], name: string) => sortPoints(pts).map((p) => `${name};${p.date};${String(Math.round(p.value * 100) / 100).replace('.', ',')}`);
  return [SCURVE_CSV_HEADER, ...f(planned, 'programado'), ...f(actual, 'real')].join('\n');
}

/** Cantidad de filas que tendrá la tabla resumen (para estimar la altura del bloque). */
export function summaryRowCount(planned: SCurvePoint[] | undefined, actual: SCurvePoint[] | undefined, step: TableStep | undefined): number {
  return summaryRows(planned ?? [], actual ?? [], step ?? 'quarter').length;
}

export const PERIODS_CSV_HEADER = 'periodo;programado_mes;real_mes';

export function periodsToCsv(rows: { period: string; plannedPercent: number; actualPercent?: number }[]): string {
  const n = (v?: number) => (v == null ? '' : String(Math.round(v * 100) / 100).replace('.', ','));
  return [PERIODS_CSV_HEADER, ...rows.map((r) => `${r.period};${n(r.plannedPercent)};${n(r.actualPercent)}`)].join('\n');
}
