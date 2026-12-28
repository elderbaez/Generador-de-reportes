/* =====================================================================
   Indicadores del contrato (plazo, financiero, físico): de dónde sale cada
   valor. Lo usan el módulo de contrato y los datos {plazo}, {avance_fisico}…
   ===================================================================== */
import type { BlockConfig, ContractBind, ContractIndicator, IndicatorSourceMode, ProjectData, RubricItem } from '../types';
import { toIsoDate, type ReportProgress } from './fields';
import { rubricsTotal } from './rubrics';

export const DEFAULT_CONTRACT_INDICATORS: ContractIndicator[] = [
  {
    id: 'ci-time',
    label: 'Plazo transcurrido',
    value: 20.0,
    color: 'var(--rp-ind-1)',
    sourceMode: 'calc',
    calc: { type: 'time_dates' },
    bind: 'timeProgress',
    reference: true,
  },
  {
    id: 'ci-fin',
    label: 'Avance financiero',
    value: 15.0,
    color: 'var(--rp-ind-2)',
    sourceMode: 'bind',
    bind: 'financialProgress',
  },
  {
    id: 'ci-fis',
    label: 'Avance físico',
    value: 16.5,
    color: 'var(--rp-ind-3)',
    sourceMode: 'bind',
    bind: 'physicalProgress',
    primary: true,
  },
];

export const BIND_LABEL: Record<ContractBind, string> = {
  contract: 'Contrato',
  contractor: 'Contratista',
  contractValue: 'Monto',
  startDate: 'Fecha de O.I.S.',
  endDate: 'Fecha fin prevista',
  reportDate: 'Fecha toma de muestra',
  measurement: 'Medición',
  measurementPct: '% medido',
};

export const OPERAND_LABELS: Record<string, string> = {
  contractValue: 'Monto (PYG)',
  measurement: 'Medición (PYG)',
  timeProgress: 'Plazo (%)',
  financialProgress: 'Financiero (%)',
  physicalProgress: 'Físico (%)',
};


/** Hoy en formato aaaa-mm-dd según el reloj del equipo (toISOString da la fecha UTC: de noche ya es "mañana") */
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Calcula una expresión con números, + - * / y paréntesis (sin eval: no ejecuta código).
 * Devuelve NaN si la expresión está mal escrita.
 */
export function calcExpression(src: string): number {
  const t = src.replace(/\s+/g, '');
  let i = 0;
  const peek = () => t[i];
  const num = (): number => {
    const m = /^\d+(?:\.\d+)?|^\.\d+/.exec(t.slice(i));
    if (!m) throw new Error('número');
    i += m[0].length;
    return Number(m[0]);
  };
  const factor = (): number => {
    if (peek() === '-') { i++; return -factor(); }
    if (peek() === '+') { i++; return factor(); }
    if (peek() === '(') {
      i++;
      const v = expr();
      if (peek() !== ')') throw new Error(')');
      i++;
      return v;
    }
    return num();
  };
  const term = (): number => {
    let v = factor();
    while (peek() === '*' || peek() === '/') { const op = t[i++]; const r = factor(); v = op === '*' ? v * r : v / r; }
    return v;
  };
  const expr = (): number => {
    let v = term();
    while (peek() === '+' || peek() === '-') { const op = t[i++]; const r = term(); v = op === '+' ? v + r : v - r; }
    return v;
  };
  try {
    if (!t) return NaN;
    const v = expr();
    return i === t.length ? v : NaN;
  } catch {
    return NaN;
  }
}

export const digits = (s: string) => Number(String(s || '').replace(/[^\d,]/g, '').replace(',', '.')) || 0;

export const isoToDmy = (iso: string) => {
  const p = (iso || '').split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : iso || '';
};

/**
 * Calcula el porcentaje de plazo transcurrido a partir de las fechas:
 * - Fecha de inicio (O.I.S.)
 * - Fecha fin prevista (Contractual)
 * - Fecha de toma de muestra / corte (Informe)
 */
export function calcTimeProgressFromDates(
  startDateStr: string,
  endDateStr: string,
  sampleDateStr: string
): { percent: number; elapsedDays: number; totalDays: number } {
  if (!startDateStr || !endDateStr) {
    return { percent: 0, elapsedDays: 0, totalDays: 0 };
  }
  const start = new Date(startDateStr).getTime();
  const end = new Date(endDateStr).getTime();
  const sample = sampleDateStr ? new Date(sampleDateStr).getTime() : Date.now();

  if (isNaN(start) || isNaN(end) || end <= start) {
    return { percent: 0, elapsedDays: 0, totalDays: 0 };
  }

  const msPerDay = 1000 * 60 * 60 * 24;
  const totalDays = Math.max(1, Math.round((end - start) / msPerDay));
  const elapsedDays = Math.round((sample - start) / msPerDay);
  const clampedElapsed = Math.max(0, elapsedDays);

  const percent = Math.round((clampedElapsed / totalDays) * 1000) / 10;
  return { percent, elapsedDays, totalDays };
}

/**
 * Evalúa una fórmula de texto que puede contener variables del proyecto como @monto, @medicion, etc.
 * Soporta operaciones con fechas convirtiéndolas a número de días.
 */
export function evaluateFormula(formula: string, data: ProjectData, rubrics?: RubricItem[]): { value: number; detail: string } {
  if (!formula) return { value: 0, detail: '' };

  const msPerDay = 1000 * 60 * 60 * 24;
  const toDays = (dateStr: string) => {
    if (!dateStr) return 0;
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? 0 : Math.floor(d.getTime() / msPerDay);
  };

  const vars: Record<string, number> = {
    '@monto': digits(data.contractValue),
    '@medicion': digits(data.measurement),
    '@plazo': Number(data.timeProgress) || 0,
    '@financiero': Number(data.financialProgress) || 0,
    '@fisico': Number(data.physicalProgress) || 0,
    '@inicio': toDays(data.startDate),
    '@fin': toDays(data.endDate || ''),
    '@toma_de_muestra': toDays(data.reportDate),
    '@hoy': toDays(todayIso()),
    '@rubros': rubricsTotal(rubrics)?.value ?? 0,
  };

  // Alias
  vars['@avance_fisico'] = vars['@fisico'];
  vars['@avance_financiero'] = vars['@financiero'];
  vars['@fecha_inicio'] = vars['@inicio'];
  vars['@fecha_fin'] = vars['@fin'];
  vars['@fecha_informe'] = vars['@toma_de_muestra'];

  const labels: Record<string, string> = {
    '@inicio': isoToDmy(data.startDate),
    '@fin': isoToDmy(data.endDate || ''),
    '@toma_de_muestra': isoToDmy(data.reportDate),
    '@hoy': isoToDmy(todayIso()),
    '@fecha_inicio': isoToDmy(data.startDate),
    '@fecha_fin': isoToDmy(data.endDate || ''),
    '@fecha_informe': isoToDmy(data.reportDate),
  };

  // Campos personalizados del proyecto
  for (const f of data.fields || []) {
    if (!f.key) continue;
    const key = `@${f.key.toLowerCase()}`;
    const iso = toIsoDate(f.value);
    if (iso) {
      vars[key] = toDays(iso);
      labels[key] = isoToDmy(iso);
    } else {
      vars[key] = digits(f.value);
    }
  }

  let processed = formula.toLowerCase();
  // Ordenar por longitud descendente para evitar problemas con nombres que contienen otros (@fin / @financiero)
  const sortedKeys = Object.keys(vars).sort((a, b) => b.length - a.length);
  const keyRe = (key: string) => new RegExp(key.replace('@', '\\@') + '(?![\\w])', 'gi');

  for (const key of sortedKeys) {
    processed = processed.replace(keyRe(key), `(${vars[key]})`);
  }

  // Lo que quede fuera de números, operadores y paréntesis no se calcula
  const sanitized = processed.replace(/,/g, '.').replace(/[^0-9+\-*/().\s]/g, '');
  const result = calcExpression(sanitized);
  if (!isFinite(result)) return { value: 0, detail: 'Error en fórmula' };
  const finalVal = Math.round(result * 10) / 10;

  // Detalle con los valores reales (para revisar la fórmula)
  let displayDetail = formula;
  for (const key of sortedKeys) {
    const displayVal = labels[key] || vars[key].toLocaleString('es-PY', { maximumFractionDigits: 1 });
    displayDetail = displayDetail.replace(keyRe(key), displayVal);
  }
  return { value: finalVal, detail: displayDetail };
}

/**
 * Determina el valor efectivo de un indicador y su detalle según su modo:
 * - 'manual': valor ingresado in situ.
 * - 'bind': vinculado a campo de datos generales.
 * - 'calc': calculado dinámicamente según fórmulas (fechas, medición o rubros).
 */
export function getIndicatorEffectiveValue(
  it: ContractIndicator,
  data: ProjectData,
  rubrics?: RubricItem[]
): { value: number; detail?: string; mode: IndicatorSourceMode } {
  const mode: IndicatorSourceMode = it.sourceMode ?? (it.calc ? 'calc' : it.bind ? 'bind' : 'manual');

  if (mode === 'calc' && it.calc) {
    if (it.calc.type === 'time_dates') {
      const s = it.calc.startDate || data.startDate || '';
      const e = it.calc.endDate || data.endDate || '';
      const m = it.calc.sampleDate || data.reportDate || todayIso();
      // Sin fechas no se inventa un plazo: se avisa y queda el valor cargado en Datos generales
      if (!s || !e) {
        return { value: Math.max(0, Math.min(100, Number(data.timeProgress) || 0)), detail: !s ? 'falta inicio' : 'falta fin', mode: 'calc' };
      }
      const res = calcTimeProgressFromDates(s, e, m);
      return {
        value: Math.max(0, Math.min(100, res.percent)),
        detail: `${res.elapsedDays}/${res.totalDays} d`,
        mode: 'calc',
      };
    }
    if (it.calc.type === 'financial_measure') {
      const total = digits(data.contractValue);
      const meas = digits(data.measurement);
      const pct = total > 0 ? Math.round(((meas / total) * 100) * 10) / 10 : 0;
      return {
        value: Math.max(0, Math.min(100, pct)),
        detail: 'Medición/Contrato',
        mode: 'calc',
      };
    }
    if (it.calc.type === 'rubrics_physical') {
      const total = rubricsTotal(rubrics);
      if (total) {
        const avg = Math.round(total.value * 10) / 10;
        return {
          value: Math.max(0, Math.min(100, avg)),
          detail: `${total.count} rubros${total.weighted ? ' (ponderado)' : ''}`,
          mode: 'calc',
        };
      }
      return {
        value: Math.max(0, Math.min(100, Number(data.physicalProgress) || 0)),
        detail: 'Sin rubros',
        mode: 'calc',
      };
    }
    if (it.calc.type === 'custom') {
      if (it.calc.formula) {
        const res = evaluateFormula(it.calc.formula, data, rubrics);
        return { value: Math.max(0, Math.min(100, res.value)), detail: it.calc.formula, mode: 'calc' };
      }
      const valA = it.calc.opA === 'contractValue' ? digits(data.contractValue) :
                 it.calc.opA === 'measurement' ? digits(data.measurement) :
                 it.calc.opA === 'timeProgress' ? Number(data.timeProgress) || 0 :
                 it.calc.opA === 'financialProgress' ? Number(data.financialProgress) || 0 :
                 it.calc.opA === 'physicalProgress' ? Number(data.physicalProgress) || 0 :
                 Number(it.calc.opA) || 0;
      const valB = it.calc.opB === 'contractValue' ? digits(data.contractValue) :
                 it.calc.opB === 'measurement' ? digits(data.measurement) :
                 it.calc.opB === 'timeProgress' ? Number(data.timeProgress) || 0 :
                 it.calc.opB === 'financialProgress' ? Number(data.financialProgress) || 0 :
                 it.calc.opB === 'physicalProgress' ? Number(data.physicalProgress) || 0 :
                 Number(it.calc.opB) || 0;
      const pct = valB !== 0 ? Math.round(((valA / valB) * 100) * 10) / 10 : 0;
      const labelA = OPERAND_LABELS[it.calc.opA as string] || it.calc.opA || '?';
      const labelB = OPERAND_LABELS[it.calc.opB as string] || it.calc.opB || '?';
      return {
        value: Math.max(0, Math.min(100, pct)),
        detail: `${labelA} / ${labelB}`,
        mode: 'calc',
      };
    }
  }

  if (mode === 'bind' && it.bind) {
    if (it.bind === 'measurementPct') {
      const total = digits(data.contractValue);
      const meas = digits(data.measurement);
      const pct = total > 0 ? Math.round(((meas / total) * 100) * 10) / 10 : 0;
      return { value: Math.max(0, Math.min(100, pct)), detail: 'Monto medido', mode: 'bind' };
    }
    if (it.bind === 'rubrics') {
      const total = rubricsTotal(rubrics);
      if (total) {
        const avg = Math.round(total.value * 10) / 10;
        return { value: Math.max(0, Math.min(100, avg)), detail: 'Tabla rubros', mode: 'bind' };
      }
      return { value: Math.max(0, Math.min(100, Number(data.physicalProgress) || 0)), mode: 'bind' };
    }
    return {
      value: Math.max(0, Math.min(100, Number(data[it.bind]) || 0)),
      detail: BIND_LABEL[it.bind as ContractBind] || it.bind,
      mode: 'bind',
    };
  }

  return {
    value: Math.max(0, Math.min(100, Number(it.value) || 0)),
    mode: 'manual',
  };
}

/**
 * Plazo y avances tal como los muestra el módulo de contrato, para que @plazo o @avance físico
 * den el mismo número. Sin módulo (o sin ese indicador) quedan los de Datos generales.
 */
export function reportProgress(blocks: BlockConfig[], data: ProjectData, rubrics: RubricItem[]): ReportProgress {
  const b = blocks.find((x) => x.enabled && x.type === 'contract_metrics');
  if (!b) return {};
  const rows = blocks.find((x) => x.enabled && x.type === 'situation')?.rubricsItems ?? rubrics;
  const list = b.contractIndicators ?? DEFAULT_CONTRACT_INDICATORS;
  const plain = (t: string) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const find = (re: RegExp, sources: string[]) => {
    const it = list.find((x) => re.test(plain(x.label)))
      ?? list.find((x) => sources.includes((x.sourceMode ?? (x.calc ? 'calc' : 'bind')) === 'calc' ? x.calc?.type ?? '' : x.bind ?? ''));
    return it ? getIndicatorEffectiveValue(it, data, rows).value : undefined;
  };
  return {
    plazo: find(/plazo|tiempo/, ['time_dates', 'timeProgress']),
    avance_financiero: find(/financ/, ['financial_measure', 'measurementPct', 'financialProgress']),
    avance_fisico: find(/fisic/, ['rubrics_physical', 'rubrics', 'physicalProgress']),
  };
}
