import React, { useMemo, useRef, useState } from 'react';
import { Plus, IndentIncrease, IndentDecrease, Sparkles, Diamond, CalendarCheck } from 'lucide-react';
import { BlockConfig, ProjectData, RubricItem } from '../../types';
import { ContinuationTitle, SectionHeaderBanner } from '../SectionHeaderBanner';
import { EditDock, DockButton, DockGroup, DockSegmented, DockCheck, DockSlider } from '../EditDock';
import {
  EditableCell, NumberCell, PillSelectCell, type PillOption, useRowOps, NumHeader, CodeCell, RowMenuFor, BulkBar, TableHint, fmtEs,
} from '../table/NotionTable';
import { CsvImportButton } from '../table/CsvImport';
import { stripRefTags } from '../../utils/refs';
import {
  GanttTask, GanttRow, GanttScale, GanttColumns, GanttDensity, GanttColor, GanttPeriod, GANTT_COLORS, GANTT_MM, GANTT_CSV_FIELDS,
  ganttRowsFor, buildScale, barOf, posOf, plannedAt, fmtShort, ganttTaskFromCsv, markGroups, newTaskId,
  exampleTasks, toDate, addDays, periodStartOf, closePeriod, buildRows,
} from '../../utils/gantt';
import { resolveTokens } from '../../utils/fields';
import { pageWmm } from '../../utils/pageSetup';
import './gantt-block.css';

/* =====================================================================
   Módulo Cronograma: diagrama de Gantt con tareas, subtareas, hitos,
   avance real sobre lo programado y línea en la fecha de toma de datos.
   Se edita en una tabla arriba del gráfico, o se importa de Excel /
   Project (CSV o tabla pegada). Si es largo, sigue en las hojas siguientes
   repitiendo la escala de tiempo.
   ===================================================================== */

interface Props {
  block: BlockConfig;
  data?: ProjectData;
  rubrics?: RubricItem[];
  numberIndex?: number | null;
  label?: string;
  part?: { from: number; to: number; index: number; count: number };
  isEditing?: boolean;
  onUpdateConfig?: (patch: Partial<BlockConfig>) => void;
  onStartEditing?: () => void;
}

const COLS: Record<GanttColumns, { key: string; label: string; mm: number }[]> = {
  name: [{ key: 'name', label: 'Tarea', mm: 52 }],
  dates: [{ key: 'name', label: 'Tarea', mm: 46 }, { key: 'start', label: 'Inicio', mm: 12.5 }, { key: 'end', label: 'Fin', mm: 12.5 }, { key: 'dur', label: 'Días', mm: 8 }],
  full: [
    { key: 'name', label: 'Tarea', mm: 42 }, { key: 'start', label: 'Inicio', mm: 12 }, { key: 'end', label: 'Fin', mm: 12 },
    { key: 'dur', label: 'Días', mm: 7.5 }, { key: 'plan', label: 'Prog.', mm: 9 }, { key: 'prog', label: 'Real', mm: 9 },
  ],
};
/** Columna "avance del período" (vista completa): le saca su ancho al nombre */
const PER_MM = 9;
const PERIOD_LABEL: Record<GanttPeriod, string> = { week: 'Sem.', '2weeks': 'Per.', month: 'Mes', custom: 'Per.' };

/** Relleno de avance: lo ejecutado hasta el período anterior lleno y lo del período rayado */
const Fill: React.FC<{ r: GanttRow; period: boolean }> = ({ r, period }) => {
  const p = Math.min(100, r.prog ?? 0);
  const prev = period && r.prev != null ? Math.min(p, r.prev) : null;
  return (
    <i className="rp-bar-fill" style={{ width: `${p}%` }}>
      {prev != null && p - prev > 0.05 && <i className="rp-gantt-per" style={{ left: `${(prev / Math.max(p, 0.001)) * 100}%` }} />}
    </i>
  );
};

export const GanttBlock: React.FC<Props> = ({ block, data, rubrics = [], numberIndex, label, part, isEditing = false, onUpdateConfig, onStartEditing }) => {
  const tasks = block.ganttTasks ?? [];
  const set = (patch: Partial<BlockConfig>) => onUpdateConfig?.(patch);
  const setTasks = (t: GanttTask[]) => set({ ganttTasks: t });
  const patchTask = (id: string, p: Partial<GanttTask>) => setTasks(tasks.map((t) => (t.id === id ? { ...t, ...p } : t)));

  const showProgress = block.ganttShowProgress !== false;
  const ref = data?.reportDate || '';

  // Todas las filas (para escala y grupos) y las de esta hoja
  // all: todas (escala y colores); shown: las que se dibujan (sin las de 0 % si se ocultan)
  const { all, shown } = useMemo(() => ganttRowsFor(block, rubrics),
    [block.ganttTasks, block.ganttOnlyMain, block.ganttFromRubrics, block.ganttHideZero, block.ganttCritical, block.ganttCritTolerance, rubrics]);

  // Avance del período: rayado sobre la barra, franja en la escala y columna en la vista completa
  const periodOn = showProgress && block.ganttShowPeriod !== false;
  const period: GanttPeriod = block.ganttPeriod ?? 'week';
  const perStart = periodOn ? periodStartOf(block, ref) : null;
  const hasPrev = periodOn && all.some((r) => r.prev != null && !r.milestone);

  const columns: GanttColumns = block.ganttColumns ?? 'dates';
  const cols = COLS[columns]
    .filter((c) => showProgress || (c.key !== 'prog' && c.key !== 'plan'))
    .map((c) => (c.key === 'name' && columns === 'full' && hasPrev ? { ...c, mm: c.mm - PER_MM } : c));
  if (columns === 'full' && hasPrev) cols.push({ key: 'per', label: PERIOD_LABEL[period], mm: PER_MM });
  const leftMm = cols.reduce((a, c) => a + c.mm, 0);
  const density: GanttDensity = block.ganttDensity ?? 'normal';
  const rowMm = GANTT_MM.row[density];
  const critOn = !!block.ganttCritical;
  const CRIT = 'var(--rp-obs-critical, #dc2626)';
  // Lo que calculó la ruta crítica, para la tabla de edición (columna "Crít.")
  const critById = useMemo(() => new Map(all.map((r) => [r.id, r])), [all]);
  const scale = useMemo(() => buildScale(all, block.ganttScale ?? 'auto', block.ganttFrom, block.ganttTo), [all, block.ganttScale, block.ganttFrom, block.ganttTo]);
  const from = isEditing ? 0 : part?.from ?? 0;
  const to = isEditing ? shown.length : part?.to ?? shown.length;
  const rows = shown.slice(from, to);
  const isFirst = isEditing || !part || part.index === 0;
  const isLast = isEditing || !part || part.index === part.count - 1;
  const showToday = block.ganttShowToday !== false && !!scale && !!toDate(ref) && ref >= scale.start && ref <= scale.end;
  // Franja del período en la escala (del corte anterior a la toma de datos, a mitad de día como la línea)
  const band = (() => {
    if (!scale || !perStart || !toDate(ref) || ref < scale.start || perStart > scale.end) return null;
    const half = 100 / scale.span / 2;
    const a = Math.max(0, posOf(scale, perStart) + half), b = Math.min(100, posOf(scale, ref) + half);
    return b > a ? { left: a, width: b - a } : null;
  })();
  const caption = block.ganttCaption ?? '';

  // En escalas largas las etiquetas no entran todas: se escribe una de cada tantas (las líneas quedan)
  const scaleMm = Math.max(20, pageWmm() - 10.6 - leftMm);
  const tickStep = scale?.ticks.length
    ? Math.max(1, ...scale.ticks.slice(1, -1).map((t) => Math.ceil((t.label.length * 1.35 + 1) / ((t.width / 100) * scaleMm))))
    : 1;

  const headerMm = GANTT_MM.head + GANTT_MM.headYears;

  return (
    <div className={`rp-gantt-block relative px-5 py-2${part && part.index > 0 ? ' is-cont' : ''}`}>
      {isFirst && (
        <SectionHeaderBanner
          numberIndex={numberIndex}
          title={block.title}
          isEditing={isEditing}
          showTitle={block.showTitle ?? true}
          onUpdateTitle={(t) => set({ title: t })}
          onToggleShowTitle={() => set({ showTitle: !(block.showTitle ?? true) })}
          onStartEditing={onStartEditing}
        />
      )}
      {!isFirst && block.showTitle !== false && block.showContinuationTitle !== false && <ContinuationTitle title={block.title} />}

      {isEditing && <GanttEditor tasks={tasks} setTasks={setTasks} patchTask={patchTask} critOn={critOn} critById={critById} periodOn={periodOn} />}

      {!scale ? (
        <div className="rp-gantt-empty no-print" onDoubleClick={onStartEditing}>Sin tareas con fechas: doble clic para cargar el cronograma o importarlo de Excel / Project.</div>
      ) : (
        <div className={`rp-gantt is-${density}`} style={{ ['--g-left' as string]: `${leftMm}mm`, ['--g-row' as string]: `${rowMm}mm` }}>
          {/* Encabezado: columnas + escala (años / meses, o meses / semanas) */}
          <div className="rp-gantt-head" style={{ height: `${headerMm}mm` }}>
            <div className="rp-gantt-cols">
              {cols.map((c) => <span key={c.key} className={`rp-gantt-col is-${c.key}`} style={{ width: `${c.mm}mm` }}>{c.label}</span>)}
            </div>
            <div className="rp-gantt-scale">
              <div className="rp-gantt-years" style={{ height: `${GANTT_MM.headYears}mm` }}>
                {scale.years.map((y, i) => <span key={i} style={{ left: `${y.left}%`, width: `${y.width}%` }}>{y.label}</span>)}
              </div>
              <div className="rp-gantt-ticks" style={{ height: `${GANTT_MM.head}mm` }}>
                {scale.ticks.map((t, i) => (
                  <span key={i} className={`${t.strong ? 'is-strong' : ''}${tickStep > 1 ? ' is-sparse' : ''}`} style={{ left: `${t.left}%`, width: `${t.width}%` }}>
                    {i % tickStep === 0 && t.left + t.width * tickStep <= 101 ? t.label : ''}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="rp-gantt-body">
            {/* Líneas de la escala y de la fecha de toma de datos, sobre todas las filas */}
            <div className="rp-gantt-grid" aria-hidden>
              {band && <span className="rp-gantt-period" style={{ left: `${band.left}%`, width: `${band.width}%` }} />}
              {scale.ticks.map((t, i) => <i key={i} className={t.strong ? 'is-strong' : undefined} style={{ left: `${t.left}%` }} />)}
              {showToday && <b className="rp-gantt-today" style={{ left: `${posOf(scale, ref) + 100 / scale.span / 2}%` }} />}
            </div>

            {rows.map((r) => {
              const lv = r.level ?? 0;
              const plan = plannedAt(r, ref);
              const late = showProgress && r.prog != null && plan != null && r.prog + 0.5 < plan;
              const bar = toDate(r.s) && toDate(r.e) ? barOf(scale, r.s, r.e) : null;
              return (
                <div key={r.id}
                  className={`rp-gantt-row lv-${lv}${r.group ? ' is-group' : ''}${r.milestone ? ' is-ms' : ''}${critOn && r.crit ? ' is-crit' : ''}${critOn && r.crit === false ? ' is-noncrit' : ''}`}
                  style={{ height: `${rowMm}mm`, ['--gc' as string]: critOn && r.crit ? CRIT : r.colorV }}>
                  <div className="rp-gantt-cols">
                    {cols.map((c) => (
                      <span key={c.key} className={`rp-gantt-col is-${c.key}`} style={{ width: `${c.mm}mm` }}>
                        {c.key === 'name' && <>{r.code && <em>{r.code}</em>}<span className="t" title={r.name}>{resolveTokens(r.name)}</span></>}
                        {c.key === 'start' && fmtShort(r.s)}
                        {c.key === 'end' && (r.milestone ? '' : fmtShort(r.e))}
                        {c.key === 'dur' && (r.milestone ? '◆' : r.dur || '')}
                        {c.key === 'plan' && (plan != null && !r.milestone ? `${plan} %` : '')}
                        {c.key === 'prog' && (r.prog != null && !r.milestone ? <b className={late ? 'is-late' : undefined}>{Math.round(r.prog)} %</b> : '')}
                        {c.key === 'per' && (r.prog != null && r.prev != null && !r.milestone ? fmtDelta(r.prog - r.prev) : '')}
                      </span>
                    ))}
                  </div>
                  <div className="rp-gantt-track">
                    {bar && (r.milestone ? (
                      <span className="rp-gantt-ms rp-bar-fill" style={{ left: `${bar.left}%` }} title={`${r.name} · ${fmtShort(r.s)}`} />
                    ) : r.group ? (
                      <span className="rp-gantt-sum" style={{ left: `${bar.left}%`, width: `${bar.width}%` }}>
                        {showProgress && r.prog != null && <Fill r={r} period={periodOn} />}
                      </span>
                    ) : (
                      <span className="rp-gantt-bar" style={{ left: `${bar.left}%`, width: `${bar.width}%` }}>
                        {showProgress && r.prog != null && <Fill r={r} period={periodOn} />}
                      </span>
                    ))}
                    {/* Holgura: línea fina desde el fin hasta el fin más tardío posible */}
                    {critOn && block.ganttShowSlack && bar && !r.crit && !r.milestone && !r.group && r.lateEnd && (r.slack ?? 0) > 0 && (() => {
                      const late = barOf(scale, r.s, r.lateEnd!);
                      const a = bar.left + bar.width, b = late.left + late.width;
                      return b > a + 0.1 ? <span className="rp-gantt-slack" style={{ left: `${a}%`, width: `${b - a}%` }} title={`Holgura: ${r.slack} días hábiles`} /> : null;
                    })()}
                    {/* Con solo la columna de nombre, el avance va al lado de la barra */}
                    {bar && columns === 'name' && showProgress && r.prog != null && !r.milestone && (
                      <span className="rp-gantt-pct" style={{ left: `calc(${bar.left + bar.width}% + 1mm)` }}>
                        {Math.round(r.prog)} %{periodOn && r.prev != null && Math.round(r.prog - r.prev) !== 0 && <small> ({fmtDelta(r.prog - r.prev)})</small>}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {isLast && (
            <div className="rp-gantt-legend" style={{ height: `${GANTT_MM.legend}mm` }}>
              <span><i className="lg-plan" />Programado</span>
              {showProgress && !hasPrev && <span><i className="lg-real" />Avance real</span>}
              {hasPrev && <span><i className="lg-real" />Avance {perStart ? `al ${fmtShort(perStart)}` : 'anterior'}</span>}
              {hasPrev && <span><i className="lg-real lg-per" />Avance del período{perStart && toDate(ref) ? ` (${fmtShort(perStart)} – ${fmtShort(ref)})` : ''}</span>}
              <span><i className="lg-sum" />Resumen</span>
              <span><i className="lg-ms" />Hito</span>
              {critOn && <span className="lg-crit-t"><i className="lg-crit" />Ruta crítica</span>}
              {critOn && block.ganttShowSlack && <span><i className="lg-slack" />Holgura</span>}
              {showToday && <span className="lg-today-t"><i className="lg-today" />Toma de datos {fmtShort(ref)}</span>}
              {showProgress && columns === 'full' && <span className="lg-note">Prog. = avance programado a esa fecha · en rojo, lo atrasado</span>}
            </div>
          )}
        </div>
      )}

      {isLast && (isEditing || !!label || !!stripRefTags(caption)) && (
        <div className="rp-caption rp-gantt-caption" style={{ height: `${GANTT_MM.caption}mm` }}>
          {label && <b className="rp-gantt-label">{label}</b>}
          {label && (stripRefTags(caption) || isEditing) ? ' - ' : ''}
          <EditableCell value={isEditing ? caption : stripRefTags(caption)} onCommit={(v) => set({ ganttCaption: v })} isEditing={isEditing}
            row={0} col={0} placeholder="Pie del cronograma" className="rp-gantt-capcell" />
        </div>
      )}

      {isEditing && (
        <EditDock slot="options">
          <DockButton variant="primary" onClick={() => setTasks([...tasks, { id: newTaskId(), name: 'Nueva tarea', start: tasks[tasks.length - 1]?.end ?? ref ?? '2026-01-01', end: addDays(tasks[tasks.length - 1]?.end ?? ref ?? '2026-01-01', 13) }])}>
            <Plus /> Agregar tarea
          </DockButton>
          <CsvImportButton<GanttTask>
            fields={GANTT_CSV_FIELDS}
            toRow={(rec) => ganttTaskFromCsv(rec)}
            templateName="cronograma"
            title="cronograma (Excel, Project…)"
            sampleRows={[['1', 'Obras preliminares', '05/01/2027', '30/01/2027', '20 días', '80', '100', '1'], ['1.1', 'Replanteo', '05/01/2027', '12/01/2027', '6 días', '90', '100', '2']]}
            onImport={(rows, mode) => setTasks(markGroups(mode === 'append' ? [...tasks, ...rows] : rows))}
          />
          {!tasks.length && <DockButton onClick={() => setTasks(exampleTasks())}><Sparkles /> Ejemplo</DockButton>}
          <DockGroup label="Escala">
            <DockSegmented<GanttScale> value={block.ganttScale ?? 'auto'} onChange={(v) => set({ ganttScale: v })}
              options={[{ value: 'auto', label: 'Auto' }, { value: 'week', label: 'Semanas' }, { value: 'month', label: 'Meses' }, { value: 'quarter', label: 'Trim.' }]} />
          </DockGroup>
          <DockGroup label="Columnas">
            <DockSegmented<GanttColumns> value={columns} onChange={(v) => set({ ganttColumns: v })}
              options={[{ value: 'name', label: 'Nombre' }, { value: 'dates', label: 'Fechas' }, { value: 'full', label: 'Completo' }]} />
          </DockGroup>
          <DockGroup label="Filas">
            <DockSegmented<GanttDensity> value={density} onChange={(v) => set({ ganttDensity: v })}
              options={[{ value: 'normal', label: 'Normal' }, { value: 'compact', label: 'Compactas' }]} />
          </DockGroup>
          <DockCheck label="Avance real" checked={showProgress} onChange={() => set({ ganttShowProgress: !showProgress })} />
          {showProgress && (
            <DockCheck label="Avance del período (rayado)" checked={periodOn} onChange={() => set({ ganttShowPeriod: !periodOn })} />
          )}
          {periodOn && (
            <>
              <DockGroup label="Período">
                <DockSegmented<GanttPeriod> value={period} onChange={(v) => set({ ganttPeriod: v, ...(v === 'custom' && !block.ganttPeriodStart && toDate(ref) ? { ganttPeriodStart: addDays(ref, -7) } : {}) })}
                  options={[{ value: 'week', label: '1 sem.' }, { value: '2weeks', label: '2 sem.' }, { value: 'month', label: 'Mes' }, { value: 'custom', label: 'Desde…' }]} />
              </DockGroup>
              {period === 'custom' && (
                <label className="dock-group" title="Comienzo del período (el fin es la fecha de toma de datos del informe)">
                  <span className="dock-label">Desde</span>
                  <input type="date" className="dock-input" value={block.ganttPeriodStart ?? ''} onChange={(e) => set({ ganttPeriodStart: e.target.value || undefined })} />
                </label>
              )}
              <DockButton
                title="Al empezar un período nuevo: el avance de hoy pasa a ser el avance anterior de cada tarea. Después actualizá los % y la fecha de toma de datos."
                onClick={() => set({
                  ganttTasks: closePeriod(tasks, buildRows(tasks, { fromRubrics: !!block.ganttFromRubrics, rubrics }), !!block.ganttFromRubrics),
                  ...(period === 'custom' && toDate(ref) ? { ganttPeriodStart: ref } : {}),
                })}>
                <CalendarCheck /> Cerrar período
              </DockButton>
            </>
          )}
          <DockCheck label="Avance desde los rubros" checked={!!block.ganttFromRubrics} onChange={() => set({ ganttFromRubrics: !block.ganttFromRubrics })} />
          <DockCheck label="Línea de toma de datos" checked={block.ganttShowToday !== false} onChange={() => set({ ganttShowToday: block.ganttShowToday === false })} />
          <DockCheck label="Ruta crítica" checked={critOn} onChange={() => set({ ganttCritical: !critOn })} />
          {critOn && (
            <>
              <DockCheck label="Holgura" checked={!!block.ganttShowSlack} onChange={() => set({ ganttShowSlack: !block.ganttShowSlack })} />
              <DockSlider label="Tolerancia" value={block.ganttCritTolerance ?? 0} min={0} max={10} step={1} unit=" d"
                onChange={(v) => set({ ganttCritTolerance: v })} />
              <span className="dock-label" title="Tareas críticas: de la columna Crítica de Project, de la marca a mano, o calculadas con las predecesoras">
                {(() => {
                  const leaf = all.filter((r) => !r.group && !r.milestone);
                  const c = leaf.filter((r) => r.crit).length, known = leaf.filter((r) => r.crit != null).length;
                  return known ? `${c} críticas de ${leaf.length}` : 'Sin datos: cargá predecesoras o marcalas';
                })()}
              </span>
            </>
          )}
          <DockCheck label="Solo tareas principales" checked={!!block.ganttOnlyMain} onChange={() => set({ ganttOnlyMain: !block.ganttOnlyMain })} />
          <DockCheck
            label={`Ocultar las de 0 %${block.ganttHideZero && all.length > shown.length ? ` (${all.length - shown.length})` : ''}`}
            checked={!!block.ganttHideZero}
            onChange={() => set({ ganttHideZero: !block.ganttHideZero })}
          />
          <label className="dock-group" title="Fecha de comienzo de la escala (vacío = automática)">
            <span className="dock-label">Desde</span>
            <input type="date" className="dock-input" value={block.ganttFrom ?? ''} onChange={(e) => set({ ganttFrom: e.target.value || undefined })} />
          </label>
          <label className="dock-group" title="Fecha de fin de la escala (vacío = automática)">
            <span className="dock-label">Hasta</span>
            <input type="date" className="dock-input" value={block.ganttTo ?? ''} onChange={(e) => set({ ganttTo: e.target.value || undefined })} />
          </label>
          <label className="dock-group" title="Numera el cronograma como figura. Vacío = sin número.">
            <span className="dock-label">Numerar como</span>
            <input type="text" list="gantt-prefix" className="dock-input" value={block.ganttPrefix ?? ''} placeholder="sin numerar" onChange={(e) => set({ ganttPrefix: e.target.value })} />
            <datalist id="gantt-prefix">{['Figura', 'Gráfico', 'Cuadro'].map((x) => <option key={x} value={x} />)}</datalist>
          </label>
        </EditDock>
      )}
    </div>
  );
};

/** +5 % / −2 % (avance del período) */
const fmtDelta = (d: number) => { const v = Math.round(d); return v > 0 ? `+${v} %` : v < 0 ? `−${-v} %` : '0 %'; };

/* ---------- Tabla de edición de tareas (mismo kit que las demás tablas) ---------- */
const COLOR_OPTS: PillOption<GanttColor | 'auto'>[] = [
  { value: 'auto' as const, label: 'Automático', v: 'conic-gradient(var(--rp-primary), var(--rp-ind-2, #d97706), var(--rp-ind-3, #16a34a), var(--rp-primary))' },
  ...GANTT_COLORS.map((c) => ({ value: c.id, label: c.label, v: c.v })),
].map(({ value, label, v }) => ({
  value, label,
  render: () => <span className="g-swatch" style={{ background: v }} />,
  menu: () => <><span className="g-swatch" style={{ background: v }} />{label}</>,
}));

const parsePct = (v: number | undefined) => (v == null ? undefined : Math.round(v * 10) / 10);

const GanttEditor: React.FC<{
  tasks: GanttTask[]; setTasks: (t: GanttTask[]) => void; patchTask: (id: string, p: Partial<GanttTask>) => void;
  critOn?: boolean; critById?: Map<string, GanttRow>; periodOn?: boolean;
}> = ({ tasks, setTasks, patchTask, critOn, critById, periodOn }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ rowId: string; index: number; rect: DOMRect } | null>(null);
  // Al mover, borrar o cambiar la sangría se recalcula qué filas son resumen
  const regroup = (list: GanttTask[]) => setTasks(markGroups(list.map((t) => ({ ...t, group: false }))));
  const ops = useRowOps<GanttTask>({
    rows: tasks,
    onChange: regroup,
    isEditing: true,
    idPrefix: 'task',
    rootRef,
    createRow: (index) => {
      const prev = tasks[index - 1] ?? tasks[0];
      return {
        id: newTaskId(), name: '', start: prev?.start ?? '2026-01-01', end: prev?.end ?? '2026-01-01',
        level: prev?.group ? (prev.level ?? 0) + 1 : prev?.level,
      };
    },
  });
  const canIndent = (i: number, d: number) => {
    const next = (tasks[i]?.level ?? 0) + d;
    return next >= 0 && next <= 2 && (d < 0 || i > 0);
  };
  const indent = (i: number, d: number) =>
    regroup(tasks.map((t, k) => (k === i ? { ...t, level: Math.max(0, Math.min(2, (t.level ?? 0) + d)) } : t)));
  if (!tasks.length) return null;
  let col = 0;
  return (
    <div ref={rootRef} className="nt-root rp-gantt-editor no-print">
      <TableHint first="Cód." />
      <BulkBar ops={ops} noun={['tarea', 'tareas']} />
      <div className="rp-gantt-edscroll">
        <div className="nt-wrap">
          <table className="nt-tbl nt-editing">
            <colgroup>
              <col style={{ width: 54 }} /><col /><col style={{ width: 92 }} /><col style={{ width: 92 }} />
              {periodOn && <col style={{ width: 58 }} />}<col style={{ width: 58 }} /><col style={{ width: 38 }} />
              {critOn && <col style={{ width: 66 }} />}{critOn && <col style={{ width: 62 }} />}
              <col style={{ width: 42 }} />
            </colgroup>
            <thead>
              <tr>
                <th><NumHeader ops={ops} isEditing count={tasks.length} label="Cód." /></th>
                <th className="left">Tarea</th><th>Inicio</th><th>Fin</th>
                {periodOn && <th title="Avance al cierre del período anterior. Lo que sumes en Avance se dibuja rayado">Ant. %</th>}
                <th>Av. %</th>
                <th title="Hito (un día, rombo)">Hito</th>
                {critOn && <th title="Predecesoras como en Project: 3 · 3;5 · 4CC+2d · 7FF-1d (FC, CC, FF, CF). El número es el N.º de Project o el código">Pred.</th>}
                {critOn && <th title="Ruta crítica: automática (calculada), sí o no (a mano)">Crítica</th>}
                <th>Color</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((t, i) => {
                col = 1;
                const r = critById?.get(t.id);
                return (
                  <tr key={t.id} data-row-id={t.id}
                    className={`${t.group ? 'nt-row-group' : ''}${ops.selected.has(t.id) ? ' row-selected' : ''}${ops.dragOverId === t.id ? ' drag-over' : ''}`}
                    {...ops.dragProps(t.id)}>
                    <CodeCell ops={ops} id={t.id} index={i} isEditing value={t.code ?? ''} placeholder={String(i + 1)}
                      onOpenMenu={(rect) => setMenu({ rowId: t.id, index: i, rect })}
                      onCommit={(v) => patchTask(t.id, { code: v || undefined })} />
                    <td>
                      <div style={{ paddingLeft: (t.level ?? 0) * 12 }}>
                        <EditableCell value={t.name} row={i} col={col++} isEditing placeholder="Nombre de la tarea…" onCommit={(v) => patchTask(t.id, { name: v })} />
                      </div>
                    </td>
                    <td><input type="date" className="nt-input" value={t.start} data-nt-cell="true" data-row={i} data-col={col++}
                      onChange={(e) => { const s = e.target.value; if (!s) return; patchTask(t.id, { start: s, end: t.milestone || t.end < s ? s : t.end, days: undefined }); }} /></td>
                    <td><input type="date" className="nt-input" value={t.end} disabled={t.milestone} data-nt-cell={t.milestone ? undefined : 'true'} data-row={i} data-col={col++}
                      onChange={(e) => { const v = e.target.value; if (!v) return; patchTask(t.id, { end: v < t.start ? t.start : v, days: undefined }); }} /></td>
                    {periodOn && (
                      <td className="num"><NumberCell value={t.prevProgress} row={i} col={col++} isEditing min={0} max={100} decimals={0} format={(n) => fmtEs(n, 0, 1)}
                        placeholder={t.group ? 'auto' : '—'} onCommit={(v) => patchTask(t.id, { prevProgress: parsePct(v) })} /></td>
                    )}
                    <td className="num"><NumberCell value={t.progress} row={i} col={col++} isEditing min={0} max={100} decimals={0} format={(n) => fmtEs(n, 0, 1)}
                      placeholder={t.group ? 'auto' : '—'} onCommit={(v) => patchTask(t.id, { progress: parsePct(v) })} /></td>
                    <td className="num"><input type="checkbox" className="accent-[#0b455b]" checked={!!t.milestone} aria-label="Hito"
                      onChange={(e) => patchTask(t.id, { milestone: e.target.checked, end: e.target.checked ? t.start : t.end })} /></td>
                    {critOn && (
                      <td className="num" title={t.uid ? `Esta tarea es la N.º ${t.uid}` : undefined}>
                        <EditableCell value={t.pred ?? ''} row={i} col={col++} isEditing placeholder={t.uid ? `N.º ${t.uid}` : '—'} onCommit={(v) => patchTask(t.id, { pred: v || undefined })} />
                      </td>
                    )}
                    {critOn && (
                      <td className="num" title={r?.slack != null ? `Holgura ${r.slack} d` : undefined}>
                        <PillSelectCell<'auto' | 'si' | 'no'>
                          value={t.critical == null ? 'auto' : t.critical ? 'si' : 'no'} row={i} col={col++} isEditing caption="Ruta crítica"
                          options={[
                            { value: 'auto', label: r?.crit == null ? 'Auto' : r.crit ? 'Auto: sí' : 'Auto: no', cls: `status ${r?.crit ? 'vencido' : 'pendiente'}` },
                            { value: 'si', label: 'Sí', cls: 'status vencido' },
                            { value: 'no', label: 'No', cls: 'status pendiente' },
                          ]}
                          onChange={(v) => patchTask(t.id, { critical: v === 'auto' ? undefined : v === 'si' })} />
                      </td>
                    )}
                    <td className="num"><PillSelectCell<GanttColor | 'auto'> value={t.color ?? 'auto'} options={COLOR_OPTS} row={i} col={col++} isEditing caption="Color"
                      onChange={(v) => patchTask(t.id, { color: v === 'auto' ? undefined : v })} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div className="rp-gantt-editor-hint"><Diamond /> Con «Hacer subtarea» (menú ··· de la fila) la de arriba pasa a ser resumen: su barra abarca a las de abajo y su avance se calcula solo si lo dejás vacío.</div>
      <RowMenuFor ops={ops} menu={menu} onClose={() => setMenu(null)} noun="tarea"
        extra={(id) => {
          const i = tasks.findIndex((t) => t.id === id);
          return [
            ...(canIndent(i, 1) ? [{ label: 'Hacer subtarea', icon: <IndentIncrease />, onClick: () => indent(i, 1) }] : []),
            ...(canIndent(i, -1) ? [{ label: 'Quitar sangría', icon: <IndentDecrease />, onClick: () => indent(i, -1) }] : []),
          ];
        }} />
    </div>
  );
};
