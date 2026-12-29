import React, { useRef, useState } from 'react';
import {
  BarChart3, BarChartHorizontal, ChartArea, ChartBarDecreasing, ChartLine, ChartNoAxesCombined, ChartNoAxesGantt, ChartPie, ClipboardPaste, Donut, Gauge, Link2, LoaderCircle, Radar, Plus, Sparkles, X,
} from 'lucide-react';
import type { BlockConfig, RubricItem } from '../../types';
import { SectionHeaderBanner } from '../SectionHeaderBanner';
import { EditDock, DockButton, DockCheck, DockGroup, DockSegmented, DockSlider } from '../EditDock';
import {
  BulkBar, EditableCell, NumCell, NumHeader, PillSelectCell, RowMenuFor, TableHint, useRowOps, type PillOption,
} from '../table/NotionTable';
import { stripRefTags } from '../../utils/refs';
import {
  CHART_COLOR_IDS, CHART_HEIGHT, MAX_SERIES, chartColor, chartData, chartHeightMm, fmtChart, hasOwnOrder, hasToken, isPie, isSingle, newChartId, paretoRows, parseChartNumber,
  pieSeriesOf, pieSlices, ringColor, tokenNumber, type ChartColor, type ChartKind, type ChartLayout, type ChartPalette, type ChartRow, type ChartSeries,
  type ChartSort, type ChartTargetMode,
} from '../../utils/chart';
import { resolveTokens } from '../../utils/fields';
import { ChartPlot } from './ChartPlot';
import { ChartDataModal } from './ChartDataModal';
import './chart-block.css';

/* =====================================================================
   Módulo Gráfico: una tabla de datos y varias formas de dibujarla
   (barras, líneas, áreas, torta, toroide). Cambiar de tipo no toca los
   datos. Pueden ser propios o tomarse de los rubros del informe.
   ===================================================================== */

interface Props {
  block: BlockConfig;
  rubrics?: RubricItem[];
  numberIndex?: number | null;
  label?: string;
  /** Está en una fila de columnas, al lado de otro módulo */
  inRow?: boolean;
  isEditing?: boolean;
  onUpdateConfig?: (patch: Partial<BlockConfig>) => void;
  onStartEditing?: () => void;
}

const icon = (el: React.ReactNode, title: string) => <span className="rp-chart-kind" title={title}>{el}</span>;
const KINDS: { value: ChartKind; label: React.ReactNode }[] = [
  { value: 'hbar', label: icon(<BarChartHorizontal />, 'Barras horizontales') },
  { value: 'vbar', label: icon(<BarChart3 />, 'Barras verticales') },
  { value: 'line', label: icon(<ChartLine />, 'Líneas') },
  { value: 'area', label: icon(<ChartArea />, 'Áreas') },
  { value: 'combo', label: icon(<ChartNoAxesCombined />, 'Barras + línea') },
  { value: 'pie', label: icon(<ChartPie />, 'Torta') },
  { value: 'donut', label: icon(<Donut />, 'Toroide') },
  { value: 'pareto', label: icon(<ChartBarDecreasing className="rp-chart-turn" />, 'Pareto: las causas que más pesan') },
  { value: 'waterfall', label: icon(<ChartNoAxesGantt className="rp-chart-turn" />, 'Cascada: de un valor inicial al final') },
  { value: 'gauge', label: icon(<Gauge />, 'Medidor') },
  { value: 'rings', label: icon(<LoaderCircle />, 'Anillos') },
  { value: 'radar', label: icon(<Radar />, 'Radar') },
];

export const ChartBlock: React.FC<Props> = ({ block, rubrics = [], numberIndex, label, inRow = false, isEditing = false, onUpdateConfig, onStartEditing }) => {
  const set = (patch: Partial<BlockConfig>) => onUpdateConfig?.(patch);
  const [modal, setModal] = useState<null | 'datos' | 'guia'>(null);
  const kind = block.chartKind ?? 'hbar';
  const pie = isPie(kind);
  const single = isSingle(kind);
  const bars = kind === 'hbar' || kind === 'vbar';
  const isLine = kind === 'line' || kind === 'area';
  // Sin memo: también depende de los datos del informe (@), que no llegan por props
  const data = chartData(block, rubrics);
  const target = block.chartTargetRef ? tokenNumber(block.chartTargetRef) ?? undefined : block.chartTarget;
  const drawn: BlockConfig = { ...block, chartTarget: target, chartTargetLabel: resolveTokens(block.chartTargetLabel ?? ''), chartTotalLabel: resolveTokens(block.chartTotalLabel ?? '') };
  const series = block.chartSeries ?? [];
  const rows = block.chartRows ?? [];
  const height = chartHeightMm(block, rubrics);
  const caption = block.chartCaption ?? '';
  const hasData = data.rows.some((r) => data.series.some((s) => r.values[s.id] != null));
  const pieInfo = pie && hasData ? pieSlices(block, data) : null;
  const drawable = hasData && (!pieInfo || pieInfo.slices.length > 0)
    && (kind !== 'pareto' || paretoRows(block, data, 80).rows.length > 0) && (kind !== 'radar' || data.rows.length >= 3);
  // Barras + línea no usa el 100 %: ahí el acumulado no tendría sentido
  const combo = kind === 'combo';
  const comboLine = data.series.length < 2 ? 'accum' : block.chartCombo ?? 'accum';
  const layout: ChartLayout = block.chartLayout ?? 'group';
  const targetOn = target != null;
  const fill = inRow && block.chartFill !== false;

  const addSeries = () => set({ chartSeries: [...series, { id: newChartId('cs'), name: `Serie ${series.length + 1}` }] });

  return (
    <div className={`rp-chart-block relative px-5 py-2${fill ? ' is-fill' : ''}`}>
      <SectionHeaderBanner
        numberIndex={numberIndex}
        title={block.title}
        isEditing={isEditing}
        showTitle={block.showTitle ?? true}
        onUpdateTitle={(t) => set({ title: t })}
        onToggleShowTitle={() => set({ showTitle: !(block.showTitle ?? true) })}
        onStartEditing={onStartEditing}
      />

      {isEditing && !data.fromRubrics && <ChartEditor block={block} series={series} rows={rows} set={set} />}
      {isEditing && data.fromRubrics && (
        <div className="rp-chart-note no-print"><Link2 /> Los datos salen del módulo de Rubros: se actualizan solos cuando cambiás los avances.</div>
      )}

      <figure className="rp-chart">
        {drawable ? <ChartPlot block={drawn} data={data} heightMm={height} fill={fill} /> : (
          <div className="rp-chart-empty no-print" onDoubleClick={onStartEditing}><BarChart3 /> {hasData && kind === 'radar' ? 'Un radar necesita al menos 3 categorías' : data.fromRubrics ? 'El informe no tiene rubros para graficar' : 'Sin datos: doble clic para cargarlos o pegarlos de Excel'}</div>
        )}
        {!!pieInfo?.negatives && isEditing && (
          <div className="rp-chart-note no-print">Una torta no puede mostrar valores negativos: {pieInfo.negatives === 1 ? 'hay uno que no se dibuja' : `hay ${pieInfo.negatives} que no se dibujan`}.</div>
        )}
        {block.chartShowTable && drawable && <DataTable data={data} />}
        {(isEditing || !!label || !!stripRefTags(caption)) && (
          <figcaption className="rp-caption rp-chart-caption">
            {label && <b className="rp-chart-label">{label}</b>}
            {label && (stripRefTags(caption) || isEditing) ? ' - ' : ''}
            <EditableCell value={isEditing ? caption : stripRefTags(caption)} onCommit={(v) => set({ chartCaption: v })} isEditing={isEditing}
              row={0} col={0} placeholder="Pie del gráfico" className="rp-chart-capcell" />
          </figcaption>
        )}
      </figure>

      {isEditing && (
        <EditDock slot="options">
          <DockGroup label="Tipo">
            <DockSegmented<ChartKind> value={kind} options={KINDS} onChange={(v) => set({ chartKind: v })} />
          </DockGroup>
          <DockGroup label="Datos">
            <DockSegmented<'own' | 'rubrics'> value={data.fromRubrics ? 'rubrics' : 'own'} onChange={(v) => set({ chartSource: v })}
              options={[{ value: 'own', label: 'Propios' }, { value: 'rubrics', label: 'De los rubros' }]} />
          </DockGroup>
          {data.fromRubrics ? (
            <DockCheck label="Incluir subrubros" checked={!!block.chartRubricsAll} onChange={() => set({ chartRubricsAll: !block.chartRubricsAll })} />
          ) : (
            <DockGroup>
              <DockButton variant="primary" onClick={() => setModal('datos')} title="Pegar una tabla de Excel o cargar un CSV"><ClipboardPaste /> Datos</DockButton>
              <DockButton onClick={() => setModal('guia')} title="Instrucciones para que una IA prepare la tabla"><Sparkles /> Guía IA</DockButton>
              <DockButton onClick={addSeries} disabled={series.length >= MAX_SERIES} title="Otra columna de valores (por ejemplo, Programado y Real)"><Plus /> Agregar serie</DockButton>
              <label className="dock-group" title="Unidad de los valores: %, m³, MPa, Gs., personas…">
                <span className="dock-label">Unidad</span>
                <input type="text" className="dock-input rp-chart-short" value={block.chartUnit ?? ''} placeholder="%, m³…" onChange={(e) => set({ chartUnit: e.target.value })} />
              </label>
            </DockGroup>
          )}
          {bars && data.series.length > 1 && (
            <DockGroup label="Series">
              <DockSegmented<ChartLayout> value={layout} onChange={(v) => set({ chartLayout: v })}
                options={[{ value: 'group', label: 'Agrupadas' }, { value: 'stack', label: 'Apiladas' }, { value: 'stack100', label: 'Al 100 %' }]} />
            </DockGroup>
          )}
          {combo && data.series.length > 1 && (
            <>
              <DockGroup label="La línea es">
                <DockSegmented<'accum' | 'last'> value={comboLine} onChange={(v) => set({ chartCombo: v })}
                  options={[{ value: 'accum', label: 'El acumulado' }, { value: 'last', label: 'La última serie' }]} />
              </DockGroup>
            </>
          )}
          {single && data.series.length > 1 && (
            <label className="dock-group">
              <span className="dock-label">Serie</span>
              <select className="dock-input" value={pieSeriesOf(block, data.series)?.id} onChange={(e) => set({ chartPieSeries: e.target.value })}>
                {data.series.map((s) => <option key={s.id} value={s.id} style={{ color: '#0f172a' }}>{s.name}</option>)}
              </select>
            </label>
          )}
          {(bars || isLine || combo || kind === 'gauge' || kind === 'pareto') && !(layout === 'stack100' && bars && data.series.length > 1) && (
            <DockGroup label={kind === 'pareto' ? 'Corte (%)' : kind === 'gauge' ? 'Meta' : 'Línea de meta'}>
              <input type="text" inputMode="decimal" className="dock-input rp-chart-short" placeholder={kind === 'pareto' ? '80' : kind === 'gauge' ? 'sin meta' : 'sin línea'} data-mention="num" key={`${block.chartTargetRef ?? ''}|${target}`}
                defaultValue={target == null ? '' : String(target).replace('.', ',')}
                title={block.chartTargetRef ? `Sale de un dato del informe: ${block.chartTargetRef}` : 'Un número, o @ para tomarlo de un dato del informe'}
                onFocus={(e) => { if (block.chartTargetRef) e.target.value = block.chartTargetRef; e.target.select(); }}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                onBlur={(e) => {
                  const t = e.target.value.trim();
                  const ref = hasToken(t) && tokenNumber(t) != null ? t : undefined;
                  const v = (ref ? tokenNumber(ref) : hasToken(t) ? null : parseChartNumber(t)) ?? undefined;
                  if (ref !== block.chartTargetRef || v !== block.chartTarget) set({ chartTarget: v, chartTargetRef: ref });
                  e.target.value = v == null ? '' : String(v).replace('.', ',');
                }} />
              {targetOn && kind !== 'pareto' && (
                <>
                  {!combo && <DockSegmented<ChartTargetMode> value={block.chartTargetMode ?? 'none'} onChange={(v) => set({ chartTargetMode: v })}
                    options={[{ value: 'none', label: 'Meta' }, { value: 'min', label: 'Mínimo' }, { value: 'max', label: 'Máximo' }]} />}
                  <input type="text" className="dock-input" placeholder="nombre" title="Nombre de la línea, por ejemplo «fck de proyecto»"
                    value={block.chartTargetLabel ?? ''} onChange={(e) => set({ chartTargetLabel: e.target.value })} />
                </>
              )}
            </DockGroup>
          )}
          {kind === 'rings' && data.rows.length > 1 && (
            <label className="dock-group" title="El anillo elegido va más grande que los demás">
              <span className="dock-label">Destacar</span>
              <select className="dock-input" value={data.rows.some((r) => r.id === block.chartHighlight) ? block.chartHighlight : ''} onChange={(e) => set({ chartHighlight: e.target.value || undefined })}>
                <option value="" style={{ color: '#0f172a' }}>Ninguno</option>
                {data.rows.map((r) => <option key={r.id} value={r.id} style={{ color: '#0f172a' }}>{r.label || 'Sin nombre'}</option>)}
              </select>
            </label>
          )}
          {kind === 'waterfall' && (
            <label className="dock-group" title="La primera fila es el punto de partida; las demás suman o restan. Esta barra se calcula sola.">
              <span className="dock-label">Barra final</span>
              <input type="text" className="dock-input" value={block.chartTotalLabel ?? ''} placeholder="Total" onChange={(e) => set({ chartTotalLabel: e.target.value })} />
            </label>
          )}
          {!hasOwnOrder(kind) && <DockGroup label="Orden">
            <DockSegmented<ChartSort> value={block.chartSort ?? 'none'} onChange={(v) => set({ chartSort: v })}
              options={[{ value: 'none', label: 'Tabla' }, { value: 'desc', label: 'Mayor a menor' }, { value: 'asc', label: 'Menor a mayor' }]} />
          </DockGroup>}
          <DockCheck label="Valores" checked={block.chartShowValues !== false} onChange={() => set({ chartShowValues: block.chartShowValues === false })} />
          <DockCheck label="Tabla debajo" checked={!!block.chartShowTable} onChange={() => set({ chartShowTable: !block.chartShowTable })} />
          {(bars || isLine || combo || kind === 'radar') && data.unit.trim() === '%' && (
            <DockCheck label="Escala hasta 100 %" checked={block.chartFull100 ?? data.fromRubrics} onChange={() => set({ chartFull100: !(block.chartFull100 ?? data.fromRubrics) })} />
          )}
          {kind === 'line' && <DockCheck label="Eje desde cero" checked={block.chartZero !== false} onChange={() => set({ chartZero: block.chartZero === false })} />}
          {pie && <DockCheck label="Juntar las menores en «Otros»" checked={block.chartGroupOthers !== false} onChange={() => set({ chartGroupOthers: block.chartGroupOthers === false })} />}
          <DockGroup label="Colores">
            <DockSegmented<ChartPalette> value={block.chartPalette ?? 'theme'} onChange={(v) => set({ chartPalette: v })}
              options={[{ value: 'theme', label: 'Del tema' }, { value: 'vivid', label: 'Vivos' }]} />
          </DockGroup>
          {inRow && <DockCheck label="Llenar el alto de la fila" checked={fill} onChange={() => set({ chartFill: fill ? false : undefined })} />}
          <DockSlider label={fill ? 'Alto mínimo' : 'Alto'} value={Math.round(height)} min={CHART_HEIGHT.min} max={CHART_HEIGHT.max} step={1} unit="mm" onChange={(v) => set({ chartHeightMm: v })} />
          <label className="dock-group" title="Numera el gráfico como figura. Vacío = sin número.">
            <span className="dock-label">Numerar como</span>
            <input type="text" list="chart-prefix" className="dock-input" value={block.chartPrefix ?? ''} placeholder="sin numerar" onChange={(e) => set({ chartPrefix: e.target.value })} />
            <datalist id="chart-prefix">{['Figura', 'Gráfico', 'Cuadro'].map((x) => <option key={x} value={x} />)}</datalist>
          </label>
        </EditDock>
      )}
      {modal && (
        <ChartDataModal series={series} rows={rows} initialTab={modal} onClose={() => setModal(null)}
          onApply={(s, r, unit) => set({
            // Los colores elegidos se conservan por posición
            chartSeries: s.map((x, i) => ({ ...x, color: series[i]?.color })), chartRows: r,
            ...(unit !== undefined ? { chartUnit: unit } : {}), chartPieSeries: undefined,
          })} />
      )}
    </div>
  );
};

/* ---------- Tabla que va en la hoja, debajo del gráfico ---------- */
const DataTable: React.FC<{ data: ReturnType<typeof chartData> }> = ({ data }) => (
  <div className="nt-wrap rp-table rp-chart-table">
    <table className="nt-tbl">
      <colgroup><col style={{ width: `${Math.max(24, 60 - data.series.length * 8)}%` }} />{data.series.map((s) => <col key={s.id} />)}</colgroup>
      <thead><tr><th className="left">Categoría</th>{data.series.map((s) => <th key={s.id}>{s.name}{data.unit ? ` (${data.unit})` : ''}</th>)}</tr></thead>
      <tbody>
        {data.rows.map((r) => (
          <tr key={r.id}><td className="nt-main">{r.label}</td>{data.series.map((s) => <td key={s.id} className="num rp-num">{r.values[s.id] == null ? '—' : fmtChart(r.values[s.id]!, data.decimals)}</td>)}</tr>
        ))}
      </tbody>
    </table>
  </div>
);

/* ---------- Tabla de edición (mismo kit que las demás tablas) ---------- */
const NAMES = ['1', '2', '3', '4', '5', '6', '7', '8'];
const colorOptions = (palette: ChartPalette | undefined, auto: string): PillOption<ChartColor | 'auto'>[] =>
  [{ value: 'auto' as const, label: 'Automático', v: auto }, ...CHART_COLOR_IDS.map((id, i) => ({ value: id, label: `Color ${NAMES[i]}`, v: chartColor(palette, i) }))]
    .map(({ value, label, v }) => ({
      value, label,
      render: () => <span className="rp-chart-swatch" style={{ background: v }} />,
      menu: () => <><span className="rp-chart-swatch" style={{ background: v }} />{label}</>,
    }));

const showNum = (v: number | null | undefined) => (v == null ? '' : v.toLocaleString('de-DE', { maximumFractionDigits: 6 }));

const ChartEditor: React.FC<{ block: BlockConfig; series: ChartSeries[]; rows: ChartRow[]; set: (p: Partial<BlockConfig>) => void }> = ({ block, series, rows, set }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ rowId: string; index: number; rect: DOMRect } | null>(null);
  const setRows = (r: ChartRow[]) => set({ chartRows: r });
  const patchRow = (id: string, p: Partial<ChartRow>) => setRows(rows.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const patchSeries = (id: string, p: Partial<ChartSeries>) => set({ chartSeries: series.map((s) => (s.id === id ? { ...s, ...p } : s)) });
  const ops = useRowOps<ChartRow>({
    rows, onChange: setRows, isEditing: true, idPrefix: 'cr', rootRef,
    createRow: () => ({ id: newChartId('cr'), label: '', values: {} }),
  });
  const pie = isPie(block.chartKind);
  // Con una sola serie el color puede ir por categoría (destacar una barra, elegir porciones)
  const single = isSingle(block.chartKind);
  const byRow = single || series.length === 1;
  const slices = pie ? new Map(pieSlices({ ...block, chartGroupOthers: false }, chartData(block)).slices.map((s) => [s.id, s.color])) : null;
  // Mismo orden y cantidad que en el dibujo: de ahí sale el color automático de cada anillo
  const ringData = block.chartKind === 'rings' ? chartData(block) : null;
  const rings = ringData?.rows.filter((r) => r.values[pieSeriesOf(block, ringData.series)?.id ?? ''] != null).map((r) => r.id);
  return (
    <div ref={rootRef} className="nt-root rp-chart-editor no-print">
      {block.chartKind === 'waterfall' && <div className="rp-chart-note">La primera fila es el punto de partida; las demás suman o restan (con signo −). La barra final se calcula sola.</div>}
      <TableHint />
      <BulkBar ops={ops} noun={['fila', 'filas']} />
      <div className="rp-chart-edscroll">
        <div className="nt-wrap">
          <table className="nt-tbl nt-editing">
            <colgroup><col style={{ width: 54 }} /><col style={{ width: series.length > 4 ? '24%' : '38%' }} />{series.map((s) => <col key={s.id} />)}{byRow && <col style={{ width: 46 }} />}</colgroup>
            <thead>
              <tr>
                <th><NumHeader ops={ops} isEditing count={rows.length} /></th>
                <th className="left">Categoría</th>
                {series.map((s, k) => (
                  <th key={s.id} className="rp-chart-sth">
                    <div>
                      {!single && (
                        <PillSelectCell<ChartColor | 'auto'> value={s.color ?? 'auto'} options={colorOptions(block.chartPalette, chartColor(block.chartPalette, k))} row={0} col={2 + k}
                          isEditing caption={`Color de ${s.name}`} onChange={(v) => patchSeries(s.id, { color: v === 'auto' ? undefined : v })} />
                      )}
                      <EditableCell value={s.name} row={0} col={2 + k} isEditing placeholder="Serie" onCommit={(v) => patchSeries(s.id, { name: v })} />
                      {series.length > 1 && (
                        <button type="button" title={`Quitar la serie «${s.name}»`} aria-label={`Quitar la serie ${s.name}`}
                          onClick={() => set({ chartSeries: series.filter((x) => x.id !== s.id), chartRows: rows.map((r) => { const { [s.id]: _, ...values } = r.values; const { [s.id]: _r, ...refs } = r.refs ?? {}; return { ...r, values, refs: Object.keys(refs).length ? refs : undefined }; }) })}><X /></button>
                      )}
                    </div>
                  </th>
                ))}
                {byRow && <th>Color</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id} data-row-id={r.id} className={`${ops.selected.has(r.id) ? 'row-selected' : ''}${ops.dragOverId === r.id ? ' drag-over' : ''}`} {...ops.dragProps(r.id)}>
                  <NumCell ops={ops} id={r.id} index={i} isEditing onOpenMenu={(rect) => setMenu({ rowId: r.id, index: i, rect })} />
                  <td><EditableCell value={r.label} row={i + 1} col={1} isEditing placeholder="Nombre…" onCommit={(v) => patchRow(r.id, { label: v })} /></td>
                  {series.map((s, k) => (
                    <td key={s.id} className={`num${r.refs?.[s.id] ? ' rp-chart-linked' : ''}${r.refs?.[s.id] && tokenNumber(r.refs[s.id]) == null ? ' is-bad' : ''}`} data-mention="num"
                      title={!r.refs?.[s.id] ? undefined : tokenNumber(r.refs[s.id]) == null ? 'Este dato no es un número: no se puede graficar' : `Sale de un dato del informe: ${r.refs[s.id]}`}>
                      <EditableCell value={r.refs?.[s.id] ?? showNum(r.values[s.id])} row={i + 1} col={2 + k} isEditing placeholder="—"
                        normalize={(t) => (hasToken(t) ? t.trim() : showNum(parseChartNumber(t)))}
                        onCommit={(t) => {
                          const { [s.id]: _, ...rest } = r.refs ?? {};
                          const refs = hasToken(t) ? { ...rest, [s.id]: t } : rest;
                          patchRow(r.id, { values: { ...r.values, [s.id]: hasToken(t) ? tokenNumber(t) : parseChartNumber(t) }, refs: Object.keys(refs).length ? refs : undefined });
                        }} />
                    </td>
                  ))}
                  {byRow && (
                    <td className="num">
                      <PillSelectCell<ChartColor | 'auto'> value={r.color ?? 'auto'} row={i + 1} col={2 + series.length} isEditing caption="Color"
                        options={colorOptions(block.chartPalette, slices?.get(r.id) ?? (rings ? ringColor(block.chartPalette, rings.indexOf(r.id), rings.length) : chartColor(block.chartPalette, 0, series[0]?.color)))}
                        onChange={(v) => patchRow(r.id, { color: v === 'auto' ? undefined : v })} />
                    </td>
                  )}
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={2 + series.length + (byRow ? 1 : 0)}><div className="nt-empty">Sin datos todavía</div></td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <button type="button" className="rp-chart-addrow" onClick={() => ops.addRow(rows.length - 1)}><Plus /> Agregar fila</button>
      <RowMenuFor ops={ops} menu={menu} onClose={() => setMenu(null)} noun="fila" />
    </div>
  );
};
