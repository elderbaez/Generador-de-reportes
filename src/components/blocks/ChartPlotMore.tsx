import React, { useMemo } from 'react';
import {
  MUTED_COLOR, axisFormatter, chartColor, fmtChart, niceScale, paretoRows, pieSeriesOf, waterSteps, withUnit,
  type ChartRow, type NiceScale, ringColor,
} from '../../utils/chart';
import { GlassRingArc } from '../GlassRingArc';
import { BAR_MAX, FS, Hatch, barPath, color, textW, wrap, type PlotProps } from './chartDraw';

/* =====================================================================
   Barras + línea, Pareto, cascada, medidor y radar.
   Barras y línea comparten SIEMPRE el mismo eje: con dos escalas distintas
   el cruce entre ambas no significa nada y se lee como si significara.
   ===================================================================== */

type W = (t: string, size?: number, weight?: number) => number;
const useW = (box: PlotProps['box']): W => useMemo(() => (t, size = FS, weight = 500) => textW(t, box.font, size, weight), [box.font, box.v]);
const isPct = (u: string) => u.trim() === '%';

/** Marco con columnas: eje a la izquierda, grilla y nombres abajo (en renglones o inclinados) */
function frame(o: { labels: string[]; W: number; H: number; scale: NiceScale; tick: (v: number) => string; padT: number; right?: number; w: W }) {
  const { labels, scale, tick, w, H } = o;
  const n = Math.max(1, labels.length);
  const X0 = Math.max(...scale.ticks.map((t) => w(tick(t), 9))) + 8, X1 = o.W - Math.max(8, o.right ?? 0);
  const band = (X1 - X0) / n;
  const cx = (i: number) => X0 + band * (i + 0.5);
  const room = Math.max(8, band - 6);
  const tilt = Math.max(0, ...labels.flatMap((l) => l.split(/\s+/).map((t) => w(t)))) > room;
  const every = tilt ? Math.max(1, Math.ceil(13 / band)) : 1;
  const lines = labels.map((l) => (tilt ? wrap(l, Math.min(H * 0.34, 96), 1, w) : wrap(l, room, 3, w)));
  const padB = 6 + (tilt ? Math.max(0, ...lines.flat().map((t) => w(t))) * 0.71 + 9 : Math.max(1, ...lines.map((l) => l.length)) * 11.5 + 1);
  const Y0 = H - padB;
  const Y = (v: number) => Y0 - ((v - scale.min) / (scale.max - scale.min)) * (Y0 - o.padT);
  const el = (
    <>
      {scale.ticks.map((t) => (
        <g key={t}>
          <line x1={X0} x2={X1} y1={Y(t)} y2={Y(t)} className={t === 0 ? 'rp-chart-axis' : 'rp-chart-grid'} />
          <text x={X0 - 6} y={Y(t) + 3.2} textAnchor="end" className="rp-chart-tick">{tick(t)}</text>
        </g>
      ))}
      {lines.map((ls, i) => (i % every ? null : tilt
        ? <text key={i} transform={`translate(${cx(i) + 3} ${Y0 + 11}) rotate(-45)`} textAnchor="end" className="rp-chart-lbl">{ls[0]}</text>
        : ls.map((t, j) => <text key={`${i}-${j}`} x={cx(i)} y={Y0 + 14 + j * 11.5} textAnchor="middle" className="rp-chart-lbl">{t}</text>)))}
    </>
  );
  return { X0, X1, Y0, Y, band, cx, el };
}
/** Letra con la que entran todos los valores, o 0 si no entran */
const fitSize = (texts: string[], slot: number, w: W) => {
  const widest = Math.max(0, ...texts.map((t) => w(t, FS, 700)));
  return [FS, 9, 8].find((z) => (widest * z) / FS + 1 <= slot) ?? 0;
};
const Svg: React.FC<{ W: number; H: number; title: string; children: React.ReactNode }> = ({ W, H, title, children }) => (
  <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="rp-chart-svg" role="img" aria-label={title}>{children}</svg>
);
const Unit: React.FC<{ unit: string }> = ({ unit }) => (unit && !isPct(unit) ? <span className="rp-chart-unit">En {unit}</span> : null);
const tickOf = (scale: NiceScale, unit: string) => {
  const f = axisFormatter(Math.max(Math.abs(scale.min), Math.abs(scale.max)), scale.step);
  return (v: number) => (isPct(unit) ? `${f(v)}%` : f(v));
};
const ticksFor = (H: number) => Math.max(2, Math.min(6, Math.round(H / 42)));

/* ---------- Barras + línea ---------- */

export const Combo: React.FC<PlotProps> = ({ block, data, H, box }) => {
  const w = useW(box);
  const { rows, unit, decimals } = data;
  const accum = data.series.length < 2 || (block.chartCombo ?? 'accum') === 'accum';
  const bars = accum ? data.series : data.series.slice(0, -1);
  const v = (r: ChartRow, id: string) => r.values[id] ?? null;
  const lines = (accum ? data.series : data.series.slice(-1)).map((s) => {
    const k = data.series.indexOf(s);
    // El acumulado llega hasta el último dato cargado: lo que falta no se da por cero
    const end = rows.reduce((a, r, i) => (v(r, s.id) != null ? i : a), -1);
    let acc = 0;
    return {
      id: s.id, name: accum ? (bars.length > 1 ? `${s.name} acumulado` : 'Acumulado') : s.name, color: chartColor(block.chartPalette, k, s.color),
      pts: rows.map((r, i) => { if (!accum) return v(r, s.id); if (i > end) return null; acc += v(r, s.id) ?? 0; return +acc.toPrecision(12); }),
    };
  });
  const showValues = block.chartShowValues !== false;
  const target = block.chartTarget;
  const nums = [0, ...rows.flatMap((r) => bars.map((s) => v(r, s.id))), ...lines.flatMap((l) => l.pts), target].filter((x): x is number => x != null);
  let hi = Math.max(...nums);
  const lo = Math.min(...nums);
  if ((block.chartFull100 ?? data.fromRubrics) && lo >= 0 && hi <= 100) hi = 100;
  const scale = niceScale(lo, hi, ticksFor(H));
  const tName = (block.chartTargetLabel || 'Meta').trim(), tValue = target != null ? withUnit(fmtChart(target, decimals), unit) : '';
  const f = frame({
    labels: rows.map((r) => r.label), W: box.w, H, scale, tick: tickOf(scale, unit), padT: 19, w,
    right: target != null ? Math.min(box.w * 0.2, Math.max(w(tName, 9, 700), w(tValue, 9, 700)) + 8) : 0,
  });
  const th = Math.max(1.5, Math.min(BAR_MAX, (f.band * 0.74 - 2 * (bars.length - 1)) / bars.length));
  const num = (x: number) => fmtChart(x, decimals);
  const size = fitSize(rows.flatMap((r) => bars.map((s) => (v(r, s.id) == null ? '' : num(v(r, s.id)!)))), bars.length === 1 ? f.band : th + 2, w);
  const tip = (l: string, name: string, x: number) => `${l} · ${name}: ${withUnit(num(x), unit)}`;
  const barColor = (k: number, r: ChartRow) => chartColor(block.chartPalette, k, (data.series.length === 1 && r.color) || data.series[k].color);
  // Con una sola barra y su acumulado, la línea va en color de texto para no confundirse con las barras
  const plain = accum && bars.length === 1;
  const ends: number[] = [];
  return (
    <>
      <div className="rp-chart-legend">
        <Unit unit={unit} />
        {bars.map((s, k) => <span key={s.id}><i className="rp-chart-key" style={color(chartColor(block.chartPalette, k, s.color))} />{s.name}</span>)}
        {lines.map((l) => <span key={l.id}><i className={`rp-chart-key ${plain ? 'is-cum' : 'is-line'}`} style={color(l.color)} />{l.name}</span>)}
      </div>
      <Svg W={box.w} H={H} title={block.title}>
        {f.el}
        {rows.map((r, i) => bars.map((s, k) => {
          const x = v(r, s.id);
          if (x == null) return null;
          const y0 = f.Y(Math.max(0, x)), h = f.Y(Math.min(0, x)) - y0;
          return (
            <path key={`${r.id}-${s.id}`} d={barPath(f.cx(i) - (th * bars.length + 2 * (bars.length - 1)) / 2 + k * (th + 2), y0, th, h, h ? (x >= 0 ? 'u' : 'd') : 'none')}
              className="rp-chart-mark" style={color(barColor(k, r))}><title>{tip(r.label, s.name, x)}</title></path>
          );
        }))}
        {target != null && (
          <>
            <line x1={f.X0} x2={f.X1} y1={f.Y(target)} y2={f.Y(target)} className="rp-chart-target" />
            {[tName, tValue].map((t, j) => <text key={j} x={f.X1 + 5} y={f.Y(target) + (j ? 9.5 : -1.5)} className="rp-chart-tlabel">{t}</text>)}
          </>
        )}
        {lines.map((l) => {
          const pts = l.pts.map((x, i) => (x == null ? null : { x: f.cx(i), y: f.Y(x), v: x, i }));
          const d = pts.map((p, i) => (p ? `${i && pts[i - 1] ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}` : '')).join('');
          return (
            <g key={l.id} style={color(l.color)}>
              <path d={d} className={plain ? 'rp-chart-cum' : 'rp-chart-line'} />
              {pts.map((p) => p && <circle key={p.i} cx={p.x} cy={p.y} r={4} className={plain ? 'rp-chart-cumdot' : 'rp-chart-dot'}><title>{tip(rows[p.i].label, l.name, p.v)}</title></circle>)}
            </g>
          );
        })}
        {/* Los números van últimos, por encima de la línea */}
        {showValues && size > 0 && rows.map((r, i) => bars.map((s, k) => {
          const x = v(r, s.id);
          if (x == null) return null;
          const bx = f.cx(i) - (th * bars.length + 2 * (bars.length - 1)) / 2 + k * (th + 2) + th / 2;
          let y = x >= 0 ? f.Y(x) - 4 : f.Y(x) + size + 1;
          // Si la línea pasa por la punta de la barra, el número sube por encima del punto
          lines.forEach((l) => { const q = l.pts[i]; if (q != null && x >= 0 && Math.abs(bx - f.cx(i)) < th && f.Y(q) > y - size - 4 && f.Y(q) < y + 8) y = f.Y(q) - 8; });
          return <text key={`${r.id}-${s.id}`} x={bx} y={y} textAnchor="middle" className="rp-chart-val" style={{ fontSize: size }}>{num(x)}</text>;
        }))}
        {showValues && lines.map((l) => {
          const all = l.pts.map((x, i) => (x == null ? null : { v: x, i })).filter((p) => p != null);
          // Un solo acumulado lleva todos sus números si entran; el primero coincide con su barra
          const list = plain && size > 0 && fitSize(all.map((p) => num(p.v)), f.band, w) ? all.slice(1) : all.slice(-1);
          return list.map((p) => {
            const y = f.Y(p.v) - 8;
            const bar = bars.length === 1 ? v(rows[p.i], bars[0].id) : null;
            if (bar != null && Math.abs(f.Y(bar) - 4 - y) < 11) return null;
            let ty = y;
            if (!plain) {
              // Último dato de cada línea: arriba del punto, o abajo si otra línea termina justo encima; si choca con algo, no va
              const dot = f.Y(p.v);
              if (lines.some((o) => { const q = o.id !== l.id ? o.pts[p.i] : null; return q != null && f.Y(q) <= dot && dot - f.Y(q) < 24; })) ty = dot + 16;
              const hit = ends.some((e) => Math.abs(e - ty) < 11)
                || bars.some((s) => { const q = v(rows[p.i], s.id); return q != null && (Math.abs(f.Y(q) - 4 - ty) < 13 || (ty > dot && f.Y(q) < ty)); });
              if (hit) return null;
              ends.push(ty);
            }
            return <text key={`${l.id}-${p.i}`} x={f.cx(p.i)} y={ty} textAnchor="middle" className="rp-chart-val">{num(p.v)}</text>;
          });
        })}
      </Svg>
    </>
  );
};

/* ---------- Pareto ---------- */

export const Pareto: React.FC<PlotProps> = ({ block, data, H, box }) => {
  const w = useW(box);
  const cut = Math.max(1, Math.min(100, block.chartTarget ?? 80));
  const { rows, total } = paretoRows(block, data, cut);
  const { unit, decimals } = data;
  const scale = { min: 0, max: 100, step: 20, ticks: H < 170 ? [0, 50, 100] : [0, 20, 40, 60, 80, 100] };
  const own = pieSeriesOf(block, data.series)?.color;
  const base = chartColor(block.chartPalette, 0, own);
  const tLabel = `${fmtChart(cut, Number.isInteger(cut) ? 0 : 1)} %`;
  const f = frame({ labels: rows.map((r) => r.label), W: box.w, H, scale, tick: (v) => `${v}%`, padT: 19, right: w('Corte', 9, 700) + 10, w });
  const th = Math.min(46, f.band * 0.7);
  const val = (r: (typeof rows)[number]) => fmtChart(r.value, decimals);
  const size = block.chartShowValues === false ? 0 : fitSize(rows.map(val), f.band, w);
  const cumSize = block.chartShowValues === false ? 0 : fitSize(rows.map((r) => `${fmtChart(r.cum)}%`), f.band, w);
  const vital = rows.filter((r) => r.vital).length;
  return (
    <>
      <div className="rp-chart-legend">
        <span><i className="rp-chart-key" style={color(base)} />{vital === 1 ? 'La causa que suma' : `Las ${vital} que suman`} el {fmtChart(rows[vital - 1]?.cum ?? 0)} %</span>
        {vital < rows.length && <span><i className="rp-chart-key" style={color(MUTED_COLOR)} />El resto</span>}
        <span><i className="rp-chart-key is-cum" />Acumulado</span>
        <span className="rp-chart-unit">% del total: {withUnit(fmtChart(total, decimals), unit)}</span>
      </div>
      <Svg W={box.w} H={H} title={block.title}>
        {f.el}
        {rows.map((r, i) => (
          <path key={r.id} d={barPath(f.cx(i) - th / 2, f.Y(r.share), th, f.Y0 - f.Y(r.share), 'u')} className="rp-chart-mark"
            style={color(r.color ? chartColor(block.chartPalette, 0, r.color) : r.vital ? base : MUTED_COLOR)}>
            <title>{`${r.label}: ${withUnit(val(r), unit)} · ${fmtChart(r.share, 1)} % · acumulado ${fmtChart(r.cum, 1)} %`}</title>
          </path>
        ))}
        <line x1={f.X0} x2={f.X1} y1={f.Y(cut)} y2={f.Y(cut)} className="rp-chart-target" />
        <text x={f.X1 + 5} y={f.Y(cut) - 1.5} className="rp-chart-tlabel">Corte</text>
        <text x={f.X1 + 5} y={f.Y(cut) + 9.5} className="rp-chart-tlabel">{tLabel}</text>
        <path d={rows.map((r, i) => `${i ? 'L' : 'M'}${f.cx(i).toFixed(1)} ${f.Y(r.cum).toFixed(1)}`).join('')} className="rp-chart-cum" />
        {rows.map((r, i) => <circle key={r.id} cx={f.cx(i)} cy={f.Y(r.cum)} r={f.band < 14 ? 2.5 : 4} className="rp-chart-cumdot" />)}
        {size > 0 && rows.map((r, i) => <text key={r.id} x={f.cx(i)} y={f.Y(r.share) - (i ? 4 : 8)} textAnchor="middle" className="rp-chart-val" style={{ fontSize: size }}>{val(r)}</text>)}
        {cumSize > 0 && rows.map((r, i) => {
          if (!i) return null;
          const y = f.Y(r.cum) - 8;
          // Si la línea de corte lo tacha, se escribe encima de ella
          const c = f.Y(cut);
          return <text key={r.id} x={f.cx(i)} y={c < y + 2 && c > y - 10 ? c - 3 : y} textAnchor="middle" className="rp-chart-val is-soft" style={{ fontSize: Math.min(9, cumSize) }}>{fmtChart(r.cum)}%</text>;
        })}
      </Svg>
    </>
  );
};

/* ---------- Cascada ---------- */

export const Waterfall: React.FC<PlotProps> = ({ block, data, H, box }) => {
  const w = useW(box);
  const steps = waterSteps(block, data);
  const { unit, decimals } = data;
  const all = [0, ...steps.flatMap((s) => [s.from, s.to])];
  const scale = niceScale(Math.min(...all), Math.max(...all), ticksFor(H));
  const f = frame({ labels: steps.map((s) => s.label), W: box.w, H, scale, tick: tickOf(scale, unit), padT: 17, w });
  const th = Math.min(46, f.band * 0.66);
  const base = chartColor(block.chartPalette, 0, pieSeriesOf(block, data.series)?.color);
  const UP = 'var(--rp-real, #059669)', DOWN = 'var(--rp-obs-critical, #dc2626)';
  const txt = (s: (typeof steps)[number]) => `${s.kind === 'up' ? '+' : ''}${fmtChart(s.value, decimals)}`;
  const size = block.chartShowValues === false ? 0 : fitSize(steps.map(txt), f.band, w);
  const has = (k: string) => steps.some((s) => s.kind === k);
  return (
    <>
      <div className="rp-chart-legend">
        <Unit unit={unit} />
        {has('up') && <span><i className="rp-chart-key" style={color(UP)} />Suma (+)</span>}
        {has('down') && <span><i className="rp-chart-key" style={color(DOWN)} />Resta (−)</span>}
      </div>
      <Svg W={box.w} H={H} title={block.title}>
        {f.el}
        {steps.map((s, i) => {
          const top = f.Y(Math.max(s.from, s.to)), h = f.Y(Math.min(s.from, s.to)) - top;
          const c = s.color ? chartColor(block.chartPalette, 0, s.color) : s.kind === 'up' ? UP : s.kind === 'down' ? DOWN : base;
          return (
            <g key={s.id}>
              {i < steps.length - 1 && <line x1={f.cx(i) + th / 2} x2={f.cx(i + 1) - th / 2} y1={f.Y(s.to)} y2={f.Y(s.to)} className="rp-chart-link" />}
              <path d={barPath(f.cx(i) - th / 2, top, th, Math.max(1, h), h < 2 ? 'none' : s.to >= s.from ? 'u' : 'd')} className="rp-chart-mark" style={color(c)}>
                <title>{`${s.label}: ${withUnit(txt(s), unit)}${s.kind === 'up' || s.kind === 'down' ? ` · queda en ${withUnit(fmtChart(s.to, decimals), unit)}` : ''}`}</title>
              </path>
              {size > 0 && <text x={f.cx(i)} y={top - 4} textAnchor="middle" className="rp-chart-val" style={{ fontSize: size }}>{txt(s)}</text>}
            </g>
          );
        })}
      </Svg>
    </>
  );
};

/* ---------- Medidor ---------- */

export const Gauges: React.FC<PlotProps> = ({ block, data, H, box }) => {
  const w = useW(box);
  const s = pieSeriesOf(block, data.series);
  const rows = data.rows.filter((r) => r.values[s?.id ?? ''] != null);
  const { unit, decimals } = data;
  const target = block.chartTarget, mode = block.chartTargetMode ?? 'none';
  const vals = rows.map((r) => r.values[s.id]!);
  const top = Math.max(...vals, target ?? 0);
  const max = isPct(unit) && top <= 100 ? 100 : niceScale(0, Math.max(top, 0) || 1, 4).max;
  // Cuántos por renglón: los que dejan el medidor más grande
  const under = target != null ? 38 : 27;
  const radius = (cols: number) => Math.min(box.w / cols / 2 - 10, H / Math.ceil(rows.length / cols) - under - 6, 95);
  const cols = rows.reduce((best, _, i) => (radius(i + 1) > radius(best) + 0.5 ? i + 1 : best), 1);
  const R = Math.max(12, radius(cols)), T = R * 0.24;
  const cw = box.w / cols, ch = H / Math.ceil(rows.length / cols);
  const miss = (v: number) => target != null && ((mode === 'min' && v < target) || (mode === 'max' && v > target));
  const hatch = `chart-miss-${block.id}`;
  const tName = (block.chartTargetLabel || (mode === 'min' ? 'Mínimo' : mode === 'max' ? 'Máximo' : 'Meta')).trim();
  const anyMiss = vals.some(miss);
  return (
    <>
      {anyMiss && <div className="rp-chart-legend"><span><i className="rp-chart-key is-miss" />{mode === 'min' ? `No llega al ${tName.toLowerCase()}` : `Supera el ${tName.toLowerCase()}`}</span></div>}
      <Svg W={box.w} H={H} title={block.title}>
        {anyMiss && <Hatch id={hatch} />}
        {rows.map((r, i) => {
          const v = vals[i];
          const inRow = Math.floor(i / cols) === Math.floor((rows.length - 1) / cols) ? rows.length - Math.floor(i / cols) * cols : cols;
          const cx = (box.w - inRow * cw) / 2 + cw * ((i % cols) + 0.5);
          const cy = ch * Math.floor(i / cols) + Math.max(0, (ch - R - under - 4) / 2) + R + 3;
          const at = (q: number, rad: number) => `${(cx - rad * Math.cos(q * Math.PI)).toFixed(2)} ${(cy - rad * Math.sin(q * Math.PI)).toFixed(2)}`;
          const q = Math.max(0, Math.min(1, v / max));
          const txt = isPct(unit) ? `${fmtChart(v, decimals)}%` : withUnit(fmtChart(v, decimals), unit);
          const name = wrap(r.label, cw - 12, 1, (t) => w(t, FS, 600))[0] ?? '';
          const small = Math.min(8, R * 0.2);
          return (
            <g key={r.id}>
              <title>{`${r.label}: ${withUnit(fmtChart(v, decimals), unit)}`}</title>
              <path d={`M${at(0, R - T / 2)}A${R - T / 2} ${R - T / 2} 0 0 1 ${at(1, R - T / 2)}`} className="rp-chart-gtrack" strokeWidth={T} />
              {q > 0 && <path d={`M${at(0, R)}A${R} ${R} 0 0 1 ${at(q, R)}L${at(q, R - T)}A${R - T} ${R - T} 0 0 0 ${at(0, R - T)}Z`} className="rp-chart-garc rp-chart-mark"
                style={{ ...color(chartColor(block.chartPalette, 0, r.color ?? s.color)), ...(miss(v) ? { fill: `url(#${hatch})` } : {}) }} />}
              {target != null && target >= 0 && target <= max && ['rp-chart-gmark is-under', 'rp-chart-gmark'].map((cls) => {
                const [x1, y1] = at(target / max, R + 3).split(' '), [x2, y2] = at(target / max, R - T - 3).split(' ');
                return <line key={cls} x1={x1} y1={y1} x2={x2} y2={y2} className={cls} />;
              })}
              <text x={cx} y={cy - 2} textAnchor="middle" className="rp-chart-total" style={{ fontSize: Math.min(R * 0.36, ((R - T) * 1.8) / Math.max(3, txt.length * 0.58)) }}>{txt}</text>
              <text x={cx - R + T / 2} y={cy + small + 3} textAnchor="middle" className="rp-chart-tick" style={{ fontSize: small }}>0</text>
              <text x={cx + R - T / 2} y={cy + small + 3} textAnchor="middle" className="rp-chart-tick" style={{ fontSize: small }}>{axisFormatter(max, max / 4)(max)}</text>
              <text x={cx} y={cy + 22} textAnchor="middle" className="rp-chart-lbl" style={{ fontWeight: 600 }}>{name}</text>
              {target != null && <text x={cx} y={cy + 33} textAnchor="middle" className="rp-chart-tick">{tName}: {withUnit(fmtChart(target, Math.max(decimals, Number.isInteger(target) ? 0 : 1)), unit)}</text>}
            </g>
          );
        })}
      </Svg>
    </>
  );
};

/* ---------- Anillos (como los indicadores del contrato) ---------- */

export const Rings: React.FC<PlotProps> = ({ block, data, H, box }) => {
  const s = pieSeriesOf(block, data.series);
  const rows = data.rows.filter((r) => r.values[s?.id ?? ''] != null);
  const { unit, decimals } = data;
  const vals = rows.map((r) => r.values[s.id]!);
  const pct = isPct(unit);
  // En % la vuelta entera es 100; en otra unidad, un número redondo que se aclara adentro
  const max = pct ? 100 : niceScale(0, Math.max(...vals, 0) || 1, 4).max;
  const big = rows.findIndex((r) => r.id === block.chartHighlight);
  const size = 9.3;
  const w = (t: string) => textW(t, box.font, size, 800) * 1.02;
  // Cuántos por renglón: los que dejan el anillo más grande sin apretar los nombres
  const plan = (cols: number) => {
    const cw = box.w / cols;
    const lines = rows.map((r) => wrap(r.label.toUpperCase(), cw - 10, 2, w));
    const head = Math.max(1, ...lines.map((l) => l.length)) * 11 + 6;
    return { cols, cw, lines, head, R: Math.min(cw / 2 - 6, (H / Math.ceil(rows.length / cols) - head - 12) / 2, 80) };
  };
  const best = rows.map((_, i) => plan(i + 1)).reduce((a, b) => (b.R > a.R + 0.5 ? b : a));
  const { cols, cw, lines, head } = best;
  const full = Math.max(10, best.R);
  const ch = H / Math.ceil(rows.length / cols);
  return (
    <Svg W={box.w} H={H} title={block.title}>
      {rows.map((r, i) => {
        const line = Math.floor(i / cols);
        const inRow = Math.min(cols, rows.length - line * cols);
        const cx = (box.w - inRow * cw) / 2 + cw * ((i % cols) + 0.5);
        const top = ch * line + Math.max(0, (ch - head - full * 2 - 4) / 2);
        const main = i === big;
        const R = big >= 0 && !main ? full * 0.83 : full;
        const T = R * 0.31, cy = top + head + R + 2;
        const v = vals[i];
        const num = fmtChart(v, decimals);
        const txt = pct ? `${num}%` : num;
        const of = pct ? '' : `de ${withUnit(axisFormatter(max, max / 4)(max), unit)}`;
        const inner = (R - T) * 1.66;
        const fs = Math.min(R * 0.34, (inner * 100) / textW(txt, box.font, 100, 800));
        return (
          <g key={r.id}>
            <title>{`${r.label}: ${withUnit(num, unit)}`}</title>
            {lines[i].map((t, k) => (
              <text key={k} x={cx} y={top + head - 8 - (lines[i].length - 1 - k) * 11} textAnchor="middle" className="rp-chart-lbl rp-chart-ringlbl"
                style={{ fontSize: size, fontWeight: main ? 800 : 700, opacity: big >= 0 && !main ? 0.8 : 1 }}>{t}</text>
            ))}
            <g className="rp-chart-mark rp-chart-ring" transform={`rotate(-90 ${cx} ${cy})`}>
              <GlassRingArc cx={cx} cy={cy} r={R - T / 2} sw={T} value={(Math.max(0, v) / max) * 100}
                color={ringColor(block.chartPalette, i, data.fromRubrics ? 99 : rows.length, r.color ?? (data.fromRubrics ? s.color : undefined))} />
            </g>
            {block.chartShowValues !== false && (
              <>
                <text x={cx} y={cy + (of ? fs * 0.1 : fs * 0.35)} textAnchor="middle" className="rp-chart-total" style={{ fontSize: fs }}>{txt}</text>
                {of && <text x={cx} y={cy + fs * 0.1 + Math.min(10, R * 0.22)} textAnchor="middle" className="rp-chart-tick"
                  style={{ fontSize: Math.min(9, R * 0.18, inner / (of.length * 0.55)) }}>{of}</text>}
              </>
            )}
          </g>
        );
      })}
    </Svg>
  );
};

/* ---------- Radar ---------- */

export const Radar: React.FC<PlotProps> = ({ block, data, H, box }) => {
  const w = useW(box);
  const { rows, series, unit, decimals } = data;
  const nums = rows.flatMap((r) => series.map((s) => r.values[s.id] ?? 0));
  const hi = (block.chartFull100 ?? data.fromRubrics) && Math.max(...nums) <= 100 ? 100 : Math.max(...nums, 0);
  const scale = niceScale(0, hi || 1, 4);
  const tick = tickOf(scale, unit);
  const n = rows.length;
  const labelW = Math.min(box.w * 0.26, 130);
  const lines = rows.map((r) => wrap(r.label, labelW, 2, w));
  const values = block.chartShowValues !== false && series.length === 1;
  const side = Math.max(...lines.flat().map((t) => w(t)));
  const R = Math.max(20, Math.min(H / 2 - (values ? 36 : 26), box.w / 2 - side - 12));
  const cx = box.w / 2, cy = H / 2;
  const at = (i: number, r: number): [number, number] => { const a = (i / n) * 2 * Math.PI; return [cx + r * Math.sin(a), cy - r * Math.cos(a)]; };
  const q = (v: number) => (Math.max(0, v) / scale.max) * R;
  const poly = (rs: number[]) => rs.map((r, i) => at(i, r).map((x) => x.toFixed(1)).join(',')).join(' ');
  const c = (k: number) => color(chartColor(block.chartPalette, k, series[k].color));
  return (
    <>
      {(series.length > 1 || (unit && !isPct(unit))) && (
        <div className="rp-chart-legend">
          <Unit unit={unit} />
          {series.length > 1 && series.map((s, k) => <span key={s.id}><i className="rp-chart-key is-line" style={c(k)} />{s.name}</span>)}
        </div>
      )}
      <Svg W={box.w} H={H} title={block.title}>
        {scale.ticks.slice(1).map((t) => <polygon key={t} points={poly(rows.map(() => q(t)))} className="rp-chart-ring" />)}
        {rows.map((r, i) => <line key={r.id} x1={cx} y1={cy} x2={at(i, R)[0]} y2={at(i, R)[1]} className="rp-chart-ring" />)}
        {series.map((s, k) => {
          // Sin un dato la figura no se cierra por ahí: se dibuja solo el contorno que existe
          const complete = rows.every((r) => r.values[s.id] != null);
          const pts = rows.map((r, i) => (r.values[s.id] == null ? null : at(i, q(r.values[s.id]!))));
          const d = pts.map((p, i) => (p ? `${i && pts[i - 1] ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}` : '')).join('');
          return (
            <g key={s.id} style={c(k)}>
              {complete ? <polygon points={poly(rows.map((r) => q(r.values[s.id]!)))} className="rp-chart-web" />
                : <path d={d + (pts[0] && pts[n - 1] ? `M${pts[n - 1]![0]} ${pts[n - 1]![1]}L${pts[0]![0]} ${pts[0]![1]}` : '')} className="rp-chart-line" />}
              {pts.map((p, i) => p && <circle key={i} cx={p[0]} cy={p[1]} r={4} className="rp-chart-dot"><title>{`${rows[i].label}${series.length > 1 ? ` · ${s.name}` : ''}: ${withUnit(fmtChart(rows[i].values[s.id]!, decimals), unit)}`}</title></circle>)}
            </g>
          );
        })}
        {scale.ticks.slice(1).map((t) => <text key={t} x={cx + 4} y={cy - q(t) + 9} className="rp-chart-tick rp-chart-halo">{tick(t)}</text>)}
        {lines.map((ls, i) => {
          const [x, y] = at(i, R + 10), s = Math.sin((i / n) * 2 * Math.PI), co = Math.cos((i / n) * 2 * Math.PI);
          const v = rows[i].values[series[0].id];
          const all = values && v != null ? [...ls, isPct(unit) ? `${fmtChart(v, decimals)}%` : fmtChart(v, decimals)] : ls;
          const y0 = Math.abs(s) < 0.25 ? (co > 0 ? y - (all.length - 1) * 11.5 : y + 8) : y + 3.5 - ((all.length - 1) * 11.5) / 2 - co * 4;
          return all.map((t, j) => <text key={`${i}-${j}`} x={x} y={y0 + j * 11.5} textAnchor={Math.abs(s) < 0.25 ? 'middle' : s > 0 ? 'start' : 'end'} className={j === ls.length ? 'rp-chart-val' : 'rp-chart-lbl'}>{t}</text>);
        })}
      </Svg>
    </>
  );
};
