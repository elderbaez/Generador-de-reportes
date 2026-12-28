import type { RubricItem } from '../types';

const clampPct = (v: unknown) => Math.max(0, Math.min(100, Number(v) || 0));

const weightOf = (r: RubricItem) => Math.max(0, Number(r.weight) || 0);
export const hasWeights = (rubrics: RubricItem[]) => rubrics.some((r) => !r.comment && weightOf(r) > 0);

/**
 * % efectivo y cantidad de rubros de cada fila, en una sola pasada. Un grupo vale el
 * promedio de sus rubros (los que le siguen hasta el próximo grupo, sin contar comentarios);
 * si hay pesos cargados, el promedio es ponderado y un rubro sin peso no cuenta;
 * si no tiene ninguno, conserva su propio porcentaje. Los comentarios valen 0.
 */
export function rubricStats(rubrics: RubricItem[]): { pct: number[]; kids: number[] } {
  const pct: number[] = new Array(rubrics.length).fill(0);
  const kids: number[] = new Array(rubrics.length).fill(0);
  let groupIdx = -1, sum = 0, n = 0, wsum = 0, w = 0;
  const closeGroup = () => {
    if (groupIdx < 0) return;
    pct[groupIdx] = n > 0 ? Math.round((w > 0 ? wsum / w : sum / n) * 10) / 10 : clampPct(rubrics[groupIdx].percent);
    kids[groupIdx] = n;
  };
  rubrics.forEach((r, i) => {
    if (r.group && !r.comment) { closeGroup(); groupIdx = i; sum = 0; n = 0; wsum = 0; w = 0; return; }
    pct[i] = r.comment ? 0 : clampPct(r.percent);
    if (!r.comment && groupIdx >= 0) { sum += pct[i]; n++; wsum += pct[i] * weightOf(r); w += weightOf(r); }
  });
  closeGroup();
  return { pct, kids };
}

/**
 * Avance general de la tabla. Sin pesos: promedio simple de los rubros (los grupos no cuentan).
 * Con pesos: ponderado, contando también los grupos que no tienen rubros adentro.
 */
export function rubricsTotal(rubrics: RubricItem[] = []): { value: number; count: number; weighted: boolean } | null {
  const { pct, kids } = rubricStats(rubrics);
  const all = rubrics.map((r, i) => ({ r, pct: pct[i], leaf: !r.comment && !(r.group && kids[i] > 0) }));
  const weighted = all.filter((x) => x.leaf && weightOf(x.r) > 0);
  if (weighted.length) {
    const w = weighted.reduce((a, x) => a + weightOf(x.r), 0);
    return { value: weighted.reduce((a, x) => a + x.pct * weightOf(x.r), 0) / w, count: weighted.length, weighted: true };
  }
  const plain = all.filter((x) => !x.r.comment && !x.r.group);
  return plain.length ? { value: plain.reduce((a, x) => a + x.pct, 0) / plain.length, count: plain.length, weighted: false } : null;
}

/** Filas en 0 % que no van a la hoja. Un comentario sigue al rubro de arriba: si ese se oculta, él también. */
export function zeroHiddenRows(rubrics: RubricItem[], pct: number[], hideZero: boolean): Set<number> {
  const out = new Set<number>();
  if (!hideZero) return out;
  let prevHidden = false;
  rubrics.forEach((r, i) => {
    const h = r.comment ? prevHidden : pct[i] <= 0;
    if (h) out.add(i);
    if (!r.comment) prevHidden = h;
  });
  return out;
}

/** Índices (en la lista completa) de las filas que se ven en la hoja, en orden. */
export function visibleRubricRows(rubrics: RubricItem[], hideZero: boolean): number[] {
  const hidden = zeroHiddenRows(rubrics, rubricStats(rubrics).pct, hideZero);
  return rubrics.map((_, i) => i).filter((i) => !hidden.has(i));
}

/**
 * En la versión anterior el gráfico solo mostraba el ítem, y era común escribir ahí el nombre
 * ("1. Obras previas") dejando la descripción de relleno ("Rubro 1"). Al abrir esos informes se
 * separa: ítem "1", descripción "Obras previas". Una descripción propia nunca se pisa.
 */
export function splitItemNames<T extends RubricItem>(rubrics: T[]): T[] {
  return rubrics.map((r) => {
    const m = /^\s*(\d+(?:\.\d+)*)[.)\-–]?\s+(\D.*)$/.exec(r.item || '');
    if (!m || !/^(?:rubro\s*[\d.]*)?$/i.test((r.description || '').trim())) return r;
    return { ...r, item: m[1], description: m[2].trim() };
  });
}
