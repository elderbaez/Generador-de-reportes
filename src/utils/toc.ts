import { stripColorMarks } from '../components/mdColor';
import type { BlockConfig } from '../types';
import type { TextPart } from './photoPagination';
import { splitMdChunks } from './mdChunks';
import { stripRefTags } from './refs';

export interface TocEntry { key: string; level: 0 | 1; num?: number; title: string; page: number }

const clean = (t: string) => stripRefTags(stripColorMarks(t).replace(/^\d+[.\-)]\s*/, '').replace(/[*_`~=]+/g, '').trim());

/** Entradas del índice (también las usa el paginador para repartirlo entre hojas) */
export function buildToc(
  blocks: BlockConfig[], numberOf: (id: string) => number | null, textParts: Record<string, TextPart[]> | undefined,
  coverOffset: number, withHeadings: boolean,
): TocEntry[] {
  const out: TocEntry[] = [];
  const ordered = blocks
    .filter((b) => b.enabled && !['header', 'footer', 'cover', 'toc'].includes(b.type))
    .slice()
    .sort((a, b) => (a.pageIndex !== b.pageIndex ? a.pageIndex - b.pageIndex : a.order - b.order));
  for (const b of ordered) {
    const titled = b.showTitle !== false;
    if (titled) out.push({ key: b.id, level: 0, num: numberOf(b.id) ?? undefined, title: clean(b.title), page: b.pageIndex + 1 - coverOffset });
    if (withHeadings && b.type === 'text' && b.textContent) {
      const chunks = splitMdChunks(b.textContent);
      const parts = textParts?.[b.id] ?? [{ page: b.pageIndex, from: 0, to: chunks.length }];
      chunks.forEach((c, i) => {
        const m = /^\s{0,3}(#{1,2})\s+(.*?)\s*#*\s*$/.exec(c.src);
        if (!m) return; // (el primer trozo siempre figura como 'block': se mira el texto)
        const part = parts.find((p) => i >= p.from && i < p.to) ?? parts[0];
        // Sin título de sección, los títulos del texto pasan a ser entradas principales
        out.push({ key: `${b.id}|${i}`, level: titled ? 1 : 0, title: clean(m[2]), page: (part?.page ?? b.pageIndex) + 1 - coverOffset });
      });
    }
  }
  return out;
}
