/* =====================================================================
   En qué pedazos se puede cortar cada módulo para repartirlo entre hojas:
   filas de una tabla, renglones, ítems de una lista… Lo que no aparece acá
   (mapa, clima, firmas, encabezado…) va siempre entero.

   Cada pedazo se dibuja con data-text-chunk="idBloque|clave", así App mide
   su alto real; mientras no esté medido se usa la estimación (`est`, mm).
   ===================================================================== */
import type { BlockConfig, ObservationsData, PendingItem, RubricItem } from '../types';
import { splitMdChunks, CHUNK_GAP_MM, estimateChunkMm } from './mdChunks';
import { visibleRubricRows } from './rubrics';
import { summaryRows } from './scurve';
import { DOC_GAP_MM, docRows, estimateDocContentMm } from './docLayout';
import { buildToc } from './toc';

export interface Unit {
  key: string;
  est: number;
  /** Espacio antes (mm) cuando no es el primero de la hoja */
  gap?: number;
  /** No cortar justo después (un título o un grupo no quedan solos al pie) */
  keep?: boolean;
  /** Cabecera que se vuelve a dibujar si la hoja empieza en este pedazo (índice en la lista) */
  headIdx?: number;
}

export interface BlockUnits {
  units: Unit[];
  /** Estimaciones de lo que rodea a los pedazos: arriba en la 1.ª hoja, arriba en las otras y abajo */
  head0: number;
  headN: number;
  tail: number;
  /** Si entra entero en una hoja no se corta: pasa completo a la siguiente */
  whole: boolean;
  /** Cuántos pedazos como mínimo tienen que entrar para empezar en la hoja actual */
  minFirst: number;
}

const PAD = 4.2;
const TITLE = 9.5;
export const CONT_TITLE_MM = 5.2;
const THEAD = 6.5;

const linesOf = (text: string | undefined, perLine: number) => Math.max(1, Math.ceil((text || '').length / perLine));

/** Trozos de un texto Markdown; una tabla que entra en una hoja va entera */
function mdUnits(md: string, fits: (keys: Unit[]) => boolean): Unit[] {
  const chunks = splitMdChunks(md);
  const units: Unit[] = chunks.map((c) => ({
    key: c.key, est: estimateChunkMm(c), gap: CHUNK_GAP_MM[c.kind], keep: c.keep || c.kind === 'heading' || /^\s{0,3}#{1,6}\s/.test(c.src) || /^\s*(tabla|cuadro)\s*:/i.test(c.src),
  }));
  for (let i = 0; i < chunks.length; i++) {
    if (chunks[i].table?.role !== 'head') continue;
    let j = i + 1;
    while (j < chunks.length && chunks[j].table?.role === 'row') j++;
    if (fits(units.slice(i, j))) for (let k = i; k < j - 1; k++) units[k].keep = true;
    else if (!chunks[i].table!.noHead) for (let k = i + 1; k < j; k++) units[k].headIdx = i;
    i = j - 1;
  }
  return units;
}

export interface UnitsCtx {
  rubrics: RubricItem[];
  pendings: PendingItem[];
  observations?: ObservationsData;
  blocks: BlockConfig[];
  /** ¿Entran juntos en una hoja vacía? (con los altos medidos) */
  fits: (blockId: string, units: Unit[]) => boolean;
}

/** Pedazos de un bloque, o null si va entero */
export function blockUnits(block: BlockConfig, ctx: UnitsCtx): BlockUnits | null {
  const titled = block.showTitle !== false;
  const title = titled ? TITLE : 0;
  const cont = titled && block.showContinuationTitle !== false ? CONT_TITLE_MM : 0;
  const table = (units: Unit[], extraHead = 0): BlockUnits | null => units.length
    ? { units, head0: PAD + title + extraHead + THEAD, headN: PAD + cont + THEAD, tail: 0.5, whole: true, minFirst: 3 }
    : null;

  switch (block.type) {
    case 'text': {
      const md = block.textContent || '';
      if (!md.trim()) return null;
      return { units: mdUnits(md, (u) => ctx.fits(block.id, u)), head0: 3.6 + title, headN: 3.6, tail: 3.6, whole: false, minFirst: 1 };
    }
    case 'situation': {
      const all = block.rubricsItems ?? ctx.rubrics;
      const rows = visibleRubricRows(all, !!block.hideZeroRubrics);
      return table(rows.map((i, k) => ({
        key: all[i].id,
        est: linesOf(all[i].description, all[i].comment ? 100 : 48) * 3.7 + 2.4,
        // Un grupo no queda separado de su primer rubro, ni un comentario del rubro que comenta
        keep: !!all[i].group || !!all[rows[k + 1]]?.comment,
      })));
    }
    case 'pending':
      return table((block.pendingsItems ?? ctx.pendings).map((p) => ({
        key: p.id, est: Math.max(linesOf(p.description, 50), linesOf(p.responsible, 20)) * 3.7 + 2.4,
      })));
    case 'specs':
      return table((block.specsItems ?? []).map((s) => ({
        key: s.id, est: Math.max(linesOf(s.description, 44), linesOf(s.specification, 26), linesOf(s.notes, 28)) * 3.7 + 2.4,
      })));
    case 'scurve': {
      if (block.showTable === false) return null;
      const keys = block.scurveMode === 'series'
        ? summaryRows(block.scurvePlanned ?? [], block.scurveActual ?? [], block.scurveTableStep ?? 'quarter').map((r) => r.date)
        : (block.scurveData ?? []).map((p) => p.id);
      const KPI: Record<string, number> = { cards: 31, strip: 16, rings: 38, panel: 33 };
      const kpi = block.showIndicators !== false ? KPI[block.kpiVariant ?? 'cards'] ?? 31 : 0;
      return table(keys.map((key) => ({ key, est: 6.1 })), kpi + (block.scurveChartHeightMm ?? 52) + 13);
    }
    case 'observations': {
      const md = (block.obsNotes !== undefined ? block.obsNotes : ctx.observations?.notes) || '';
      if (!md.trim()) return null;
      const style = block.obsStyle ?? 'note';
      const units = style === 'code' || style === 'list'
        ? obsLines(md, style).map((l, i) => ({ key: `l${i}`, est: linesOf(l, 120) * 4.5 + (style === 'list' ? 2.4 : 0) }))
        : mdUnits(md, (u) => ctx.fits(block.id, u));
      return { units, head0: PAD + title + 9, headN: PAD + cont + 5, tail: 5, whole: true, minFirst: 2 };
    }
    case 'toc': {
      const entries = buildToc(ctx.blocks, () => null, undefined, 0, block.tocHeadings !== false);
      if (!entries.length) return null;
      return {
        units: entries.map((e) => ({ key: e.key, est: e.level ? 4.3 : 4.6, gap: e.level ? 1.2 : 2.4 })),
        head0: PAD + title + 1, headN: PAD + cont + 1, tail: 2.1, whole: true, minFirst: 3,
      };
    }
    case 'document': {
      const rows = docRows(block.docItems ?? []);
      if (!rows.length) return null;
      const maxH = block.docMaxHeightMm ?? 150;
      return {
        units: rows.map((r) => ({
          key: r[0].id,
          est: estimateDocContentMm(r.map((it, i) => (i ? it : { ...it, rowBreak: false })), maxH, block.docShowCaption ?? false) - 6,
          gap: DOC_GAP_MM,
        })),
        head0: PAD + title, headN: PAD + cont, tail: 2.1, whole: true, minFirst: 1,
      };
    }
    default:
      return null;
  }
}

/** Renglones de las observaciones en estilo código (todos) o lista (sin vacíos ni viñetas) */
export const obsLines = (notes: string, style: 'code' | 'list'): string[] => {
  if (!notes) return [];
  const ls = notes.split('\n');
  return style === 'code' ? ls : ls.map((l) => l.replace(/^\s*(?:[-*•·]|\d+[.)])\s+/, '')).filter((l) => l.trim());
};
