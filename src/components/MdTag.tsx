import React from 'react';
import {
  AlertCircle, CheckCircle2, Clock, Code, Hourglass, Info, Lightbulb, Loader, OctagonAlert, Quote, Search, TriangleAlert,
} from 'lucide-react';
import './table/notion-table.css';

/* =====================================================================
   Fichas y recuadros del texto (Markdown extendido, sigue siendo texto):

     =={!atencion} Revisar la junta==      ficha en el renglón
     > [!advertencia]                      recuadro de uno o más párrafos
     > No cargar la losa antes de los 28 días.

   Los avisos de GitHub que escriben los LLM ([!NOTE], [!WARNING]…) también valen.
   Usan los mismos colores que las fichas de estado de las tablas (nt-pill).
   ===================================================================== */

export interface MdTagDef { key: string; label: string; cls: string; icon?: React.ComponentType<{ className?: string }>; group: 'aviso' | 'estado' | 'impacto' }

export const MD_TAGS: MdTagDef[] = [
  { key: 'nota', label: 'Información', cls: 'ejecucion', icon: Info, group: 'aviso' },
  { key: 'atencion', label: 'Atención', cls: 'aguardando', icon: TriangleAlert, group: 'aviso' },
  { key: 'advertencia', label: 'Advertencia', cls: 'observado', icon: OctagonAlert, group: 'aviso' },
  { key: 'peligro', label: 'Peligro', cls: 'vencido', icon: AlertCircle, group: 'aviso' },
  { key: 'ok', label: 'Conforme', cls: 'resuelto', icon: CheckCircle2, group: 'aviso' },
  { key: 'idea', label: 'Sugerencia', cls: 'idea', icon: Lightbulb, group: 'aviso' },
  { key: 'cita', label: 'Cita', cls: 'cita', icon: Quote, group: 'aviso' },
  { key: 'codigo', label: 'Código', cls: 'codigo', icon: Code, group: 'aviso' },
  { key: 'analisis', label: 'En análisis', cls: 'analisis', icon: Search, group: 'estado' },
  { key: 'pendiente', label: 'Pendiente', cls: 'pendiente', icon: Clock, group: 'estado' },
  { key: 'ejecucion', label: 'En ejecución', cls: 'ejecucion', icon: Loader, group: 'estado' },
  { key: 'aguardando', label: 'Aguardando', cls: 'aguardando', icon: Hourglass, group: 'estado' },
  { key: 'resuelto', label: 'Resuelto', cls: 'resuelto', icon: CheckCircle2, group: 'estado' },
  { key: 'vencido', label: 'Vencido', cls: 'vencido', icon: AlertCircle, group: 'estado' },
  { key: 'critico', label: 'Crítico', cls: 'critico', group: 'impacto' },
  { key: 'alto', label: 'Alto', cls: 'alto', group: 'impacto' },
  { key: 'medio', label: 'Medio', cls: 'medio', group: 'impacto' },
  { key: 'bajo', label: 'Bajo', cls: 'bajo', group: 'impacto' },
];

const ALIAS: Record<string, string> = {
  note: 'nota', info: 'nota', informacion: 'nota', important: 'atencion', importante: 'atencion', warning: 'advertencia',
  caution: 'peligro', danger: 'peligro', tip: 'idea', sugerencia: 'idea', conforme: 'ok', quote: 'cita', code: 'codigo',
};
export function mdTagOf(word: string | null | undefined): MdTagDef | undefined {
  const k = (word || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return MD_TAGS.find((t) => t.key === (ALIAS[k] ?? k));
}

/** "{!atencion} texto" → la ficha y su texto */
export function splitTag(v: string): { tag: MdTagDef; text: string } | null {
  const m = /^\{!([\p{L}]+)\}\s*(?=\S)/u.exec(v);
  const tag = m && mdTagOf(m[1]);
  return tag ? { tag, text: v.slice(m![0].length) } : null;
}
/** Primer renglón de un recuadro: "[!atencion]" (lo que siga en el renglón es parte del texto) */
export function splitCallout(src: string): { tag: MdTagDef; text: string } | null {
  const m = /^\s*\[!([\p{L}]+)\][ \t]*\n?/u.exec(src);
  const tag = m && mdTagOf(m[1]);
  return tag ? { tag, text: src.slice(m![0].length) } : null;
}

export const tagClass = (t: MdTagDef) => `rp-md-tag nt-pill status ${t.cls}`;
export const calloutClass = (t: MdTagDef) => `rp-md-callout is-${t.cls}`;

/** Ficha en el renglón */
export const MdTag: React.FC<{ tag: MdTagDef; children: React.ReactNode }> = ({ tag, children }) => (
  <mark className={tagClass(tag)} data-tag={tag.key}>{tag.icon && <tag.icon />}{children}</mark>
);
/** Recuadro de párrafos */
export const MdCallout: React.FC<{ tag: MdTagDef; children: React.ReactNode }> = ({ tag, children }) => (
  <blockquote className={calloutClass(tag)} data-tag={tag.key}>
    {tag.icon && <span className="rp-md-co-ic" contentEditable={false} suppressContentEditableWarning><tag.icon /></span>}
    {children}
  </blockquote>
);
