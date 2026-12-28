import type { RubricItem } from '../types';

const clampPct = (v: unknown) => Math.max(0, Math.min(100, Number(v) || 0));

/**
 * % efectivo y cantidad de rubros de cada fila, en una sola pasada. Un grupo vale el
 * promedio de sus rubros (los que le siguen hasta el próximo grupo, sin contar comentarios);
 * si no tiene ninguno, conserva su propio porcentaje. Los comentarios valen 0.
 */
export function rubricStats(rubrics: RubricItem[]): { pct: number[]; kids: number[] } {
  const pct: number[] = new Array(rubrics.length).fill(0);
  const kids: number[] = new Array(rubrics.length).fill(0);
  let groupIdx = -1, sum = 0, n = 0;
  const closeGroup = () => {
    if (groupIdx < 0) return;
    pct[groupIdx] = n > 0 ? Math.round((sum / n) * 10) / 10 : clampPct(rubrics[groupIdx].percent);
    kids[groupIdx] = n;
  };
  rubrics.forEach((r, i) => {
    if (r.group && !r.comment) { closeGroup(); groupIdx = i; sum = 0; n = 0; return; }
    pct[i] = r.comment ? 0 : clampPct(r.percent);
    if (!r.comment && groupIdx >= 0) { sum += pct[i]; n++; }
  });
  closeGroup();
  return { pct, kids };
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
