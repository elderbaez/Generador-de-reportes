import React from 'react';
import type { BlockConfig } from '../../types';
import type { ChartData } from '../../utils/chart';

/* Piezas compartidas por todos los dibujos del módulo Gráfico */

export interface PlotProps { block: BlockConfig; data: ChartData; H: number; box: { w: number; font: string; v: number } }

export const PX_MM = 96 / 25.4;
export const FS = 10; // letra del gráfico (7,5 pt)
export const BAR_MAX = 24;

let ctx: CanvasRenderingContext2D | null = null;
export const textW = (t: string, font: string, size = FS, weight = 500) => {
  ctx ??= document.createElement('canvas').getContext('2d');
  if (!ctx) return t.length * size * 0.56;
  ctx.font = `${weight} ${size}px ${font}`;
  return ctx.measureText(t).width;
};

/** Parte un texto en renglones que entren en `max`; el último se corta con «…» */
export function wrap(text: string, max: number, lines: number, w: (t: string) => number): string[] {
  const out: string[] = [];
  let cur = '';
  const words = text.split(/\s+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const next = cur ? `${cur} ${words[i]}` : words[i];
    if (w(next) <= max || !cur) { cur = next; continue; }
    if (out.length === lines - 1) { cur = [cur, ...words.slice(i)].join(' '); break; }
    out.push(cur);
    cur = words[i];
  }
  if (cur) out.push(cur);
  return out.map((l) => {
    if (w(l) <= max) return l;
    let t = l;
    while (t.length > 1 && w(`${t}…`) > max) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
  });
}

/** Barra con la punta redondeada y la base recta */
export function barPath(x: number, y: number, w: number, h: number, dir: 'r' | 'l' | 'u' | 'd' | 'none') {
  const r = Math.min(4, (dir === 'u' || dir === 'd' ? w : h) / 2, dir === 'u' || dir === 'd' ? h : w);
  const X = x + w, Y = y + h;
  if (dir === 'r') return `M${x} ${y}H${X - r}Q${X} ${y} ${X} ${y + r}V${Y - r}Q${X} ${Y} ${X - r} ${Y}H${x}Z`;
  if (dir === 'l') return `M${X} ${y}H${x + r}Q${x} ${y} ${x} ${y + r}V${Y - r}Q${x} ${Y} ${x + r} ${Y}H${X}Z`;
  if (dir === 'u') return `M${x} ${Y}V${y + r}Q${x} ${y} ${x + r} ${y}H${X - r}Q${X} ${y} ${X} ${y + r}V${Y}Z`;
  if (dir === 'd') return `M${x} ${y}V${Y - r}Q${x} ${Y} ${x + r} ${Y}H${X - r}Q${X} ${Y} ${X} ${Y - r}V${y}Z`;
  return `M${x} ${y}H${X}V${Y}H${x}Z`;
}

export const color = (c: string) => ({ ['--c' as string]: c });

/** Rayado de lo que no cumple */
export const Hatch: React.FC<{ id: string }> = ({ id }) => (
  <defs>
    <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="6" height="6" className="rp-chart-hatch-bg" /><rect width="2" height="6" className="rp-chart-hatch" />
    </pattern>
  </defs>
);
