import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { BlockConfig } from '../../types';
import {
  axisFormatter, chartColor, fmtChart, isPie, niceScale, pieSeriesOf, pieSlices, withUnit, type ChartData, type ChartRow,
} from '../../utils/chart';

/* =====================================================================
   Dibujo del módulo Gráfico (SVG a tamaño real: 1 unidad = 1 px CSS, así
   la letra mide lo mismo a todo el ancho que en una columna angosta).
   ===================================================================== */

const PX_MM = 96 / 25.4;
const FS = 10; // letra del gráfico (7,5 pt)
const BAR_MAX = 24;

let ctx: CanvasRenderingContext2D | null = null;
const textW = (t: string, font: string, size = FS, weight = 500) => {
  ctx ??= document.createElement('canvas').getContext('2d');
  if (!ctx) return t.length * size * 0.56;
  ctx.font = `${weight} ${size}px ${font}`;
  return ctx.measureText(t).width;
};

/** Parte un texto en renglones que entren en `max`; el último se corta con «…» */
function wrap(text: string, max: number, lines: number, w: (t: string) => number): string[] {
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
function barPath(x: number, y: number, w: number, h: number, dir: 'r' | 'l' | 'u' | 'd' | 'none') {
  const r = Math.min(4, (dir === 'u' || dir === 'd' ? w : h) / 2, dir === 'u' || dir === 'd' ? h : w);
  const X = x + w, Y = y + h;
  if (dir === 'r') return `M${x} ${y}H${X - r}Q${X} ${y} ${X} ${y + r}V${Y - r}Q${X} ${Y} ${X - r} ${Y}H${x}Z`;
  if (dir === 'l') return `M${X} ${y}H${x + r}Q${x} ${y} ${x} ${y + r}V${Y - r}Q${x} ${Y} ${x + r} ${Y}H${X}Z`;
  if (dir === 'u') return `M${x} ${Y}V${y + r}Q${x} ${y} ${x + r} ${y}H${X - r}Q${X} ${y} ${X} ${y + r}V${Y}Z`;
  if (dir === 'd') return `M${x} ${y}V${Y - r}Q${x} ${Y} ${x + r} ${Y}H${X - r}Q${X} ${Y} ${X} ${Y - r}V${y}Z`;
  return `M${x} ${y}H${X}V${Y}H${x}Z`;
}

const color = (c: string) => ({ ['--c' as string]: c });

interface Props { block: BlockConfig; data: ChartData; heightMm: number }

export const ChartPlot: React.FC<Props> = ({ block, data, heightMm }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 733, font: 'sans-serif', v: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // offsetWidth no cambia con el zoom de la vista
    const read = () => {
      const w = el.offsetWidth, font = getComputedStyle(el).fontFamily;
      if (w) setBox((b) => (b.w === w && b.font === font ? b : { w, font, v: b.v }));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    let live = true;
    document.fonts?.ready.then(() => { if (live) setBox((b) => ({ ...b, v: b.v + 1 })); });
    return () => { live = false; ro.disconnect(); };
  }, []);

  // Color del papel (los temas lo cambian): separa puntos y números de lo que tienen detrás
  useLayoutEffect(() => {
    let el: HTMLElement | null = ref.current;
    let bg = '';
    while (el && !bg) {
      const c = getComputedStyle(el).backgroundColor;
      if (c && !/^rgba\(.*,\s*0(\.\d+)?\)$|transparent|\/\s*0/.test(c)) bg = c;
      el = el.classList.contains('a4-sheet') ? null : el.parentElement;
    }
    ref.current?.style.setProperty('--paper', bg || '#fff');
  });

  const H = heightMm * PX_MM;
  return (
    <div ref={ref} className="rp-chart-plot">
      {isPie(block.chartKind) ? <Pie block={block} data={data} H={H} W={box.w} /> : <Axes block={block} data={data} H={H} box={box} />}
    </div>
  );
};

/* ---------- Torta y toroide ---------- */

const Pie: React.FC<{ block: BlockConfig; data: ChartData; H: number; W: number }> = ({ block, data, H, W }) => {
  const { slices, total } = pieSlices(block, data);
  const donut = block.chartKind === 'donut';
  const narrow = W < 420;
  const size = Math.min(H, narrow ? W : W * 0.5);
  const c = size / 2, R = c - 20, r0 = donut ? R * 0.6 : 0;
  const { unit, decimals } = data;
  const isPct = unit.trim() === '%' && Math.abs(total - 100) < 0.51;
  const at = (a: number, r: number) => `${(c + r * Math.sin(a)).toFixed(2)} ${(c - r * Math.cos(a)).toFixed(2)}`;
  let acc = 0;
  const arcs = slices.map((s) => {
    const a0 = acc * 2 * Math.PI;
    acc += s.share;
    return { s, a0, a1: acc * 2 * Math.PI };
  });
  const pct = (v: number) => `${fmtChart(v * 100, v < 0.0995 && v * 100 % 1 > 0.05 ? 1 : 0)} %`;
  const arc = (a0: number, a1: number) => {
    if (slices.length === 1) {
      const ring = (r: number) => `M${c} ${c - r}A${r} ${r} 0 1 1 ${c - 0.01} ${c - r}Z`;
      return ring(R) + (donut ? ring(r0) : '');
    }
    // Separación pareja de 2 px entre porciones
    const g1 = Math.min(1 / R, (a1 - a0) / 3), g0 = donut ? Math.min(1 / r0, (a1 - a0) / 3) : 0;
    const big = a1 - a0 > Math.PI ? 1 : 0;
    const mid = (a0 + a1) / 2, inner = Math.min(R * 0.3, 1 / Math.max(0.05, Math.sin(Math.min(Math.PI / 2, (a1 - a0) / 2))));
    return donut
      ? `M${at(a0 + g1, R)}A${R} ${R} 0 ${big} 1 ${at(a1 - g1, R)}L${at(a1 - g0, r0)}A${r0} ${r0} 0 ${big} 0 ${at(a0 + g0, r0)}Z`
      : `M${at(a0 + g1, R)}A${R} ${R} 0 ${big} 1 ${at(a1 - g1, R)}L${at(mid, inner)}Z`;
  };
  const totalTxt = withUnit(fmtChart(total, decimals), unit);
  return (
    <div className={`rp-chart-pie${narrow ? ' is-narrow' : ''}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={block.title}>
        {arcs.map(({ s, a0, a1 }) => (
          <path key={s.id} d={arc(a0, a1)} fillRule="evenodd" className="rp-chart-mark" style={color(s.color)}>
            <title>{`${s.label}: ${withUnit(fmtChart(s.value, decimals), unit)} · ${pct(s.share)}`}</title>
          </path>
        ))}
        {block.chartShowValues !== false && arcs.filter(({ s }) => s.share >= 0.035).map(({ s, a0, a1 }) => {
          const m = (a0 + a1) / 2;
          const x = c + (R + 6) * Math.sin(m), y = c - (R + 9) * Math.cos(m);
          return <text key={s.id} x={x} y={y + 3.5} textAnchor={Math.abs(Math.sin(m)) < 0.25 ? 'middle' : Math.sin(m) > 0 ? 'start' : 'end'} className="rp-chart-val"
            style={{ fontSize: 9 }}>{fmtChart(s.share * 100, 0)}%</text>;
        })}
        {donut && (
          <g textAnchor="middle">
            <text x={c} y={c + 2} className="rp-chart-total" style={{ fontSize: Math.min(20, (r0 * 1.75) / Math.max(4, totalTxt.length * 0.58)) }}>{totalTxt}</text>
            <text x={c} y={c + 15} className="rp-chart-lbl" style={{ fontSize: 8.5 }}>{pieSeriesOf(block, data.series)?.name.slice(0, 18) || 'Total'}</text>
          </g>
        )}
      </svg>
      {/* La lista hace de referencia y de tabla: nombre, valor y porcentaje */}
      <ul className="rp-chart-list">
        {slices.map((s) => (
          <li key={s.id}>
            <i className="rp-chart-key" style={color(s.color)} />
            <span>{s.label}</span>
            <b>{withUnit(fmtChart(s.value, decimals), unit)}</b>
            {!isPct && <em>{pct(s.share)}</em>}
          </li>
        ))}
      </ul>
    </div>
  );
};

/* ---------- Barras, líneas y áreas ---------- */

const Axes: React.FC<{ block: BlockConfig; data: ChartData; H: number; box: { w: number; font: string; v: number } }> = ({ block, data, H, box }) => {
  const { series, rows, unit, decimals } = data;
  const W = box.w;
  const w = useMemo(() => (t: string, size = FS, weight = 500) => textW(t, box.font, size, weight), [box.font, box.v]);
  const kind = block.chartKind ?? 'hbar';
  const horizontal = kind === 'hbar';
  const isLine = kind === 'line' || kind === 'area';
  const layout = isLine || series.length < 2 ? 'group' : block.chartLayout ?? 'group';
  const stacked = layout !== 'group';
  const full = layout === 'stack100';
  const showValues = block.chartShowValues !== false;
  const target = full ? undefined : block.chartTarget;
  const tMode = block.chartTargetMode ?? 'none';

  const val = (r: ChartRow, id: string) => {
    const v = r.values[id];
    if (v == null) return null;
    if (!full) return v;
    const sum = series.reduce((a, s) => a + Math.abs(r.values[s.id] ?? 0), 0);
    return sum ? (v / sum) * 100 : 0;
  };
  const nums = rows.flatMap((r) => (stacked
    ? [series.reduce((a, s) => a + Math.max(0, val(r, s.id) ?? 0), 0), series.reduce((a, s) => a + Math.min(0, val(r, s.id) ?? 0), 0)]
    : series.map((s) => val(r, s.id)).filter((v): v is number => v != null)));
  if (target != null) nums.push(target);
  const percentScale = full || (block.chartFull100 ?? data.fromRubrics);
  let lo = Math.min(...nums, Infinity), hi = Math.max(...nums, -Infinity);
  if (!isFinite(lo)) { lo = 0; hi = 1; }
  // Las barras y las áreas siempre arrancan de cero; las líneas pueden acercarse
  if (!(kind === 'line' && block.chartZero === false)) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
  if (percentScale && lo >= 0 && hi <= 100) { lo = 0; hi = 100; }
  const scale = niceScale(lo, hi, horizontal ? Math.max(3, Math.min(6, Math.round(W / 130))) : Math.max(2, Math.min(6, Math.round(H / 42))));
  const axisF = axisFormatter(Math.max(Math.abs(scale.min), Math.abs(scale.max)), scale.step);
  const axisUnit = full ? '%' : unit;
  const tick = (v: number) => (axisUnit.trim() === '%' ? `${axisF(v)}%` : axisF(v));
  const fmt = (v: number) => (axisUnit.trim() === '%' ? `${fmtChart(v, full ? 0 : decimals)}%` : fmtChart(v, decimals));
  const colorOf = (k: number, r?: ChartRow) => chartColor(block.chartPalette, k, (series.length === 1 && r?.color) || series[k]?.color);
  const misses = (v: number) => target != null && ((tMode === 'min' && v < target) || (tMode === 'max' && v > target));
  const anyMiss = rows.some((r) => (stacked ? misses(series.reduce((a, s) => a + (val(r, s.id) ?? 0), 0)) : series.some((s) => { const v = val(r, s.id); return v != null && misses(v); })));
  const tName = (block.chartTargetLabel || (tMode === 'min' ? 'Mínimo' : tMode === 'max' ? 'Máximo' : 'Meta')).trim();
  const tValue = target != null ? withUnit(fmtChart(target, Math.max(decimals, Number.isInteger(target) ? 0 : 1)), unit) : '';
  const tip = (r: ChartRow, k: number, v: number) => `${r.label}${series.length > 1 ? ` · ${series[k].name}` : ''}: ${withUnit(fmtChart(v, decimals), unit)}`;
  const total = (r: ChartRow) => series.reduce((a, s) => a + (r.values[s.id] ?? 0), 0);
  const n = Math.max(1, rows.length);

  // Lo que no cumple va rayado: se distingue aunque el tema use rojo en las series o se imprima en gris
  const hatch = `chart-miss-${block.id}`;
  let body: React.ReactNode;

  if (horizontal) {
    /* ---- Barras horizontales ---- */
    const bars = stacked ? 1 : series.length;
    // Con el valor escrito en cada punta, los números del eje sobran
    const axisH = showValues && !stacked ? 2 : 16;
    const padT = target != null ? 15 : 2;
    const band = (H - padT - axisH) / n;
    const lines = Math.max(1, Math.min(2, Math.floor(band / 11.5)));
    const longest = Math.max(0, ...rows.map((r) => w(r.label)));
    const labelMax = Math.min(W * 0.36, 230);
    const wrapped = rows.map((r) => wrap(r.label, Math.min(longest + 1, labelMax), lines, w));
    const L = Math.max(0, ...wrapped.flat().map((t) => w(t))) + 10;
    const ends = rows.flatMap((r) => (stacked ? [full ? '' : fmt(total(r))] : series.map((s) => { const v = val(r, s.id); return v == null ? '' : fmt(v); })));
    const valW = showValues ? Math.max(0, ...ends.map((t) => w(t, FS, 700))) + 8 : 6;
    const X0 = L + (scale.min < 0 && showValues ? valW : 0), X1 = W - Math.max(valW, axisH > 2 ? w(tick(scale.max)) / 2 + 1 : 0);
    const X = (v: number) => X0 + ((v - scale.min) / (scale.max - scale.min)) * (X1 - X0);
    const gap = 2;
    const th = Math.max(1.5, Math.min(BAR_MAX, (band * 0.72 - gap * (bars - 1)) / bars));
    const size = Math.min(FS, Math.max(6.5, th + 2));
    const track = percentScale && bars === 1 && !stacked;
    body = (
      <>
        {!track && scale.ticks.map((t) => <line key={t} x1={X(t)} x2={X(t)} y1={padT} y2={H - axisH} className={t === 0 ? 'rp-chart-axis' : 'rp-chart-grid'} />)}
        {axisH > 2 && scale.ticks.map((t) => <text key={t} x={X(t)} y={H - 3} textAnchor="middle" className="rp-chart-tick">{tick(t)}</text>)}
        {rows.map((r, i) => {
          const mid = padT + band * (i + 0.5);
          const top = mid - (th * bars + gap * (bars - 1)) / 2;
          let pos = 0, neg = 0;
          return (
            <g key={r.id}>
              {wrapped[i].map((t, j) => (
                <text key={j} x={L - 8} y={mid + 3.5 + (j - (wrapped[i].length - 1) / 2) * 11.5} textAnchor="end" className="rp-chart-lbl"
                  style={band < 11 ? { fontSize: Math.max(5.5, band * 0.85) } : undefined}>{t}</text>
              ))}
              {track && <rect x={X(0)} y={top} width={X(100) - X(0)} height={th} rx={Math.min(4, th / 2)} className="rp-chart-track" />}
              {series.map((s, k) => {
                const v = val(r, s.id);
                if (v == null) return null;
                const a = stacked ? (v >= 0 ? pos : neg) : 0;
                if (stacked) { if (v >= 0) pos += v; else neg += v; }
                const x0 = X(Math.min(a, a + v)), x1 = X(Math.max(a, a + v));
                const later = stacked && series.slice(k + 1).some((q) => { const z = val(r, q.id) ?? 0; return v >= 0 ? z > 0 : z < 0; });
                const bw = Math.max(0, x1 - x0 - (later ? gap : 0));
                const bx = v < 0 && later ? x0 + gap : x0;
                const y = stacked ? top : top + k * (th + gap);
                const inTxt = stacked ? fmt(v) : '';
                const miss = !stacked && misses(v);
                return (
                  <g key={s.id}>
                    <path d={barPath(bx, y, bw, th, later || !bw ? 'none' : v >= 0 ? 'r' : 'l')} className={`rp-chart-mark${miss ? ' is-miss' : ''}`} style={{ ...color(colorOf(k, r)), ...(miss ? { fill: `url(#${hatch})` } : {}) }}>
                      <title>{tip(r, k, r.values[s.id]!)}</title>
                    </path>
                    {showValues && !stacked && (
                      <text x={v >= 0 ? x1 + 5 : x0 - 5} y={y + th / 2 + size * 0.35} textAnchor={v >= 0 ? 'start' : 'end'} className="rp-chart-val" style={{ fontSize: size }}>{fmt(v)}</text>
                    )}
                    {showValues && stacked && th >= 11 && bw >= w(inTxt, 9, 700) + 8 && (
                      <text x={bx + bw / 2} y={y + th / 2 + 3.2} textAnchor="middle" className="rp-chart-in" style={{ ...color(colorOf(k)), fontSize: 9 }}>{inTxt}</text>
                    )}
                  </g>
                );
              })}
              {showValues && stacked && !full && <text x={X(pos) + 5} y={mid + 3.5} className="rp-chart-val">{fmt(total(r))}</text>}
            </g>
          );
        })}
        <line x1={X(Math.max(0, scale.min))} x2={X(Math.max(0, scale.min))} y1={padT} y2={H - axisH} className="rp-chart-axis" />
        {target != null && (() => {
          const t = `${tName}: ${tValue}`, half = w(t, 9, 700) / 2;
          return (
            <>
              <line x1={X(target)} x2={X(target)} y1={padT - 2} y2={H - axisH} className="rp-chart-target" />
              <text x={Math.max(half, Math.min(W - half, X(target)))} y={9} textAnchor="middle" className="rp-chart-tlabel">{t}</text>
            </>
          );
        })()}
      </>
    );
  } else {
    /* ---- Barras verticales, líneas y áreas ---- */
    const ticksW = Math.max(...scale.ticks.map((t) => w(tick(t), 9))) + 8;
    const tLines = target != null ? [tName, tValue] : [];
    const tW = target != null ? Math.min(W * 0.2, Math.max(...tLines.map((t) => w(t, 9, 700))) + 8) : 0;
    const last = isLine && series.length > 1 && series.length <= 4;
    const X0 = ticksW, X1 = W - Math.max(tW, 8);
    const band = (X1 - X0) / n;
    const gapB = 2;
    const bars = stacked ? 1 : Math.max(1, series.length);
    const th = Math.max(1.5, Math.min(BAR_MAX, (band * 0.74 - gapB * (bars - 1)) / bars));
    // En líneas los puntos van de borde a borde
    const inset = isLine ? Math.min(band / 2, 26) : 0;
    const step = isLine && n > 1 ? (X1 - X0 - inset * 2) / (n - 1) : band;
    const cx = (i: number) => (isLine ? (n > 1 ? X0 + inset + i * step : (X0 + X1) / 2) : X0 + band * (i + 0.5));

    // Etiquetas de abajo: en renglones; si las palabras no entran, inclinadas; si hay demasiadas, salteadas
    const room = Math.max(8, step - 6);
    const word = Math.max(0, ...rows.flatMap((r) => r.label.split(/\s+/).map((t) => w(t))));
    const tilt = word > room && !(isLine && step < 13);
    const flat = !tilt && word <= room;
    const every = flat ? 1 : tilt ? Math.max(1, Math.ceil(13 / step)) : Math.max(1, Math.ceil((word + 8) / step));
    const maxTilt = Math.min(H * 0.34, 96);
    const labels = rows.map((r) => (flat ? wrap(r.label, room, 3, w) : wrap(r.label, tilt ? maxTilt : room * every + 40, 1, w)));
    const padB = 6 + (tilt ? Math.max(0, ...labels.flat().map((t) => w(t))) * 0.71 + 9 : Math.max(1, ...labels.map((l) => l.length)) * 11.5 + 1);
    const padT = showValues ? (isLine ? 19 : 15) : 7;
    const Y0 = H - padB;
    const Y = (v: number) => Y0 - ((v - scale.min) / (scale.max - scale.min)) * (Y0 - padT);
    // Un valor que cae sobre la línea de meta se escribe justo encima de ella
    const clear = (y: number, size: number) => (target != null && Y(target) < y + 2 && Y(target) > y - size - 1 ? Y(target) - 3 : y);
    const base = Y(Math.max(scale.min, Math.min(scale.max, 0)));
    // El % ya está en el eje: acá sobra y ocupa lugar
    const num = (v: number) => fmtChart(v, full ? 0 : decimals);
    const widest = Math.max(0, ...rows.flatMap((r) => (stacked ? [w(num(total(r)), FS, 700)] : series.map((s) => { const v = val(r, s.id); return v == null ? 0 : w(num(v), FS, 700); }))));
    const slot = stacked || isLine ? step : bars === 1 ? band : th + gapB;
    // Todos los valores o ninguno: si no entran con letra más chica, quedan el eje y la tabla
    const vSize = [FS, 9, 8].find((z) => (widest * z) / FS + 1 <= slot) ?? 0;
    const valuesOn = showValues && vSize > 0 && !(isLine && series.length > 1);

    body = (
      <>
        {scale.ticks.map((t) => (
          <g key={t}>
            <line x1={X0} x2={X1} y1={Y(t)} y2={Y(t)} className={t === 0 ? 'rp-chart-axis' : 'rp-chart-grid'} />
            <text x={X0 - 6} y={Y(t) + 3.2} textAnchor="end" className="rp-chart-tick">{tick(t)}</text>
          </g>
        ))}
        {rows.map((r, i) => (i % every === 0 ? (
          tilt
            ? <text key={r.id} transform={`translate(${cx(i) + 3} ${Y0 + 11}) rotate(-45)`} textAnchor="end" className="rp-chart-lbl">{labels[i][0]}</text>
            : labels[i].map((t, j) => <text key={`${r.id}-${j}`} x={cx(i)} y={Y0 + 14 + j * 11.5} textAnchor="middle" className="rp-chart-lbl">{t}</text>)
        ) : null))}

        {!isLine && rows.map((r, i) => {
          const left = cx(i) - (th * bars + gapB * (bars - 1)) / 2;
          let pos = 0, neg = 0;
          return (
            <g key={r.id}>
              {series.map((s, k) => {
                const v = val(r, s.id);
                if (v == null) return null;
                const a = stacked ? (v >= 0 ? pos : neg) : 0;
                if (stacked) { if (v >= 0) pos += v; else neg += v; }
                const y0 = Y(Math.max(a, a + v)), y1 = Y(Math.min(a, a + v));
                const later = stacked && series.slice(k + 1).some((q) => { const z = val(r, q.id) ?? 0; return v >= 0 ? z > 0 : z < 0; });
                const bh = Math.max(0, y1 - y0 - (later ? gapB : 0));
                const by = later && v >= 0 ? y0 + gapB : y0;
                const x = stacked ? left : left + k * (th + gapB);
                const inTxt = stacked ? fmt(v) : '';
                return (
                  <g key={s.id}>
                    <path d={barPath(x, by, th, bh, later || !bh ? 'none' : v >= 0 ? 'u' : 'd')} className={`rp-chart-mark${!stacked && misses(v) ? ' is-miss' : ''}`} style={{ ...color(colorOf(k, r)), ...(!stacked && misses(v) ? { fill: `url(#${hatch})` } : {}) }}>
                      <title>{tip(r, k, r.values[s.id]!)}</title>
                    </path>
                    {valuesOn && !stacked && <text x={x + th / 2} y={v >= 0 ? clear(y0 - 4, vSize) : y1 + vSize + 1} textAnchor="middle" className="rp-chart-val" style={{ fontSize: vSize }}>{num(v)}</text>}
                    {showValues && stacked && bh >= 12 && th >= w(inTxt, 8, 700) + 3 && (
                      <text x={x + th / 2} y={by + bh / 2 + 3} textAnchor="middle" className="rp-chart-in" style={{ ...color(colorOf(k)), fontSize: 8 }}>{inTxt}</text>
                    )}
                  </g>
                );
              })}
              {valuesOn && stacked && !full && <text x={cx(i)} y={Y(pos) - 4} textAnchor="middle" className="rp-chart-val" style={{ fontSize: vSize }}>{num(total(r))}</text>}
            </g>
          );
        })}

        {target != null && (
          <>
            <line x1={X0} x2={X1} y1={Y(target)} y2={Y(target)} className="rp-chart-target" />
            {tLines.map((t, j) => <text key={j} x={X1 + 5} y={Y(target) + (j ? 9.5 : -1.5)} className="rp-chart-tlabel">{t}</text>)}
          </>
        )}

        {isLine && (() => {
          const drawn: number[] = [];
          return series.map((s, k) => {
            const pts = rows.map((r, i) => { const v = val(r, s.id); return v == null ? null : { x: cx(i), y: Y(v), v, r }; });
            // Un dato que falta corta la línea: no se inventa el tramo
            const runs: NonNullable<(typeof pts)[number]>[][] = [];
            pts.forEach((p, i) => { if (!p) return; if (i && pts[i - 1]) runs[runs.length - 1].push(p); else runs.push([p]); });
            const real = pts.filter((p) => p != null);
            const end = real[real.length - 1];
            const dots = step >= 11 || real.length === 1;
            const endOk = last && showValues && end && !drawn.some((y) => Math.abs(y - end.y) < 11);
            if (endOk) drawn.push(end.y);
            return (
              <g key={s.id} style={color(colorOf(k))}>
                {runs.map((run, j) => {
                  const d = run.map((p, q) => `${q ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');
                  return (
                    <React.Fragment key={j}>
                      {kind === 'area' && run.length > 1 && <path d={`${d}L${run[run.length - 1].x} ${base}L${run[0].x} ${base}Z`} className="rp-chart-area" />}
                      <path d={d} className="rp-chart-line" />
                    </React.Fragment>
                  );
                })}
                {real.map((p) => (dots || p === end || misses(p.v)) && (
                  <circle key={p.r.id} cx={p.x} cy={p.y} r={4} className={`rp-chart-dot${misses(p.v) ? ' is-miss' : ''}`}><title>{tip(p.r, k, p.r.values[s.id]!)}</title></circle>
                ))}
                {valuesOn && real.map((p) => <text key={p.r.id} x={p.x} y={clear(p.y - 8, vSize)} textAnchor="middle" className="rp-chart-val" style={{ fontSize: vSize }}>{num(p.v)}</text>)}
                {!valuesOn && showValues && end && (endOk || series.length === 1) && (
                  <text x={Math.min(end.x, W - w(fmt(end.v), FS, 700) / 2 - 1)} y={real.length > 1 && real[real.length - 2].y < end.y - 6 && end.y + 17 < Y0 ? end.y + 16 : end.y - 8} textAnchor="middle" className="rp-chart-val">{fmt(end.v)}</text>
                )}
              </g>
            );
          });
        })()}
      </>
    );
  }

  // El color de «no cumple» nunca va solo: tiene su explicación escrita
  const missKey = anyMiss && !stacked;
  const legend = series.length > 1 || missKey;
  return (
    <>
      {(legend || (!horizontal && unit && unit.trim() !== '%')) && (
        <div className="rp-chart-legend">
          {!horizontal && unit && unit.trim() !== '%' && <span className="rp-chart-unit">En {unit}</span>}
          {series.length > 1 && series.map((s, k) => <span key={s.id}><i className={isLine ? 'rp-chart-key is-line' : 'rp-chart-key'} style={color(colorOf(k))} />{s.name}</span>)}
          {missKey && <span><i className="rp-chart-key is-miss" />{tMode === 'min' ? `No llega al ${tName.toLowerCase()}` : `Supera el ${tName.toLowerCase()}`}</span>}
        </div>
      )}
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="rp-chart-svg" role="img" aria-label={block.title}>
        {missKey && (
          <defs>
            <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" className="rp-chart-hatch-bg" /><rect width="2" height="6" className="rp-chart-hatch" />
            </pattern>
          </defs>
        )}
        {body}
      </svg>
      {horizontal && unit && unit.trim() !== '%' && <div className="rp-chart-unit is-foot">En {unit}</div>}
    </>
  );
};
