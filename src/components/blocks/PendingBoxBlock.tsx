import React, { useMemo, useRef, useState } from 'react';
import { Plus, Search, Clock, Loader, Hourglass, CheckCircle2, AlertCircle } from 'lucide-react';
import { PendingItem, ImpactLevel, PendingStatus } from '../../types';
import { SectionHeaderBanner } from '../SectionHeaderBanner';
import { EditDock, DockButton, DockColumns } from '../EditDock';
import { CsvImportButton } from '../table/CsvImport';
import { CsvField, normalizeText } from '../../utils/csv';
import type { BlockPart } from '../../utils/photoPagination';
import {
  EditableCell, SuggestCell, PillSelectCell, PillOption, StatusPill,
  useRowOps, NumHeader, NumCell, RowMenuFor, BulkBar, TableHint, newRowId,
  useColumnSort, SortHeader, dateSortValue,
} from '@/src/components/table/NotionTable';

const IMPACT: PillOption<ImpactLevel>[] = [
  { value: 'CRÍTICO', label: 'CRÍTICO', cls: 'critico' },
  { value: 'ALTO', label: 'ALTO', cls: 'alto' },
  { value: 'MEDIO', label: 'MEDIO', cls: 'medio' },
  { value: 'BAJO', label: 'BAJO', cls: 'bajo' },
];

const STATUS_DEF: [PendingStatus, string, React.ComponentType<{ className?: string }>][] = [
  ['En análisis', 'analisis', Search],
  ['Pendiente', 'pendiente', Clock],
  ['En ejecución', 'ejecucion', Loader],
  ['Aguardando respuesta', 'aguardando', Hourglass],
  ['Resuelto', 'resuelto', CheckCircle2],
  ['Vencido', 'vencido', AlertCircle],
];
const STATUS: PillOption<PendingStatus>[] = STATUS_DEF.map(([value, cls, icon]) => ({
  value,
  label: value,
  // "wrap": si el texto no entra en la columna (ej. "Aguardando respuesta") pasa a 2 líneas
  render: () => <StatusPill cls={`${cls} wrap`} icon={icon}>{value}</StatusPill>,
  menu: () => <StatusPill cls={cls} icon={icon}>{value}</StatusPill>,
}));

const PENDING_CSV_FIELDS: CsvField[] = [
  { key: 'description', label: 'Descripción', keywords: ['descripcion', 'pendencia', 'pendiente', 'situacion', 'asunto', 'detalle', 'description'] },
  { key: 'responsible', label: 'Responsable', keywords: ['responsable', 'encargado', 'responsible'] },
  { key: 'deadline', label: 'Plazo', keywords: ['plazo', 'fecha', 'vencimiento', 'limite', 'deadline'] },
  { key: 'impact', label: 'Impacto', keywords: ['impacto', 'prioridad', 'criticidad', 'impact'] },
  { key: 'status', label: 'Estado', keywords: ['estado', 'situacion actual', 'status'] },
];

const PENDING_COLS = [
  { key: 'num', label: 'N.º', w: 7 },
  { key: 'description', label: 'Descripción', w: 37 },
  { key: 'responsible', label: 'Responsable', w: 17 },
  { key: 'deadline', label: 'Plazo', w: 11 },
  { key: 'impact', label: 'Impacto', w: 11 },
  { key: 'status', label: 'Estado', w: 17 },
];

type SortKey = 'description' | 'responsible' | 'deadline' | 'impact' | 'status';
const IMPACT_RANK: Record<string, number> = { 'CRÍTICO': 0, 'ALTO': 1, 'MEDIO': 2, 'BAJO': 3 };
const STATUS_RANK: Record<string, number> = Object.fromEntries(STATUS_DEF.map(([v], i) => [v, i]));

interface PendingBoxBlockProps {
  blockId: string;
  pendings: PendingItem[];
  title?: string;
  numberIndex?: number | null;
  showTitle?: boolean;
  isEditing?: boolean;
  /** Tramo de filas que va en esta hoja, si la tabla se reparte en varias */
  part?: BlockPart;
  showContinuation?: boolean;
  onUpdateTitle?: (title: string) => void;
  onToggleShowTitle?: () => void;
  onUpdatePendings?: (pendings: PendingItem[]) => void;
  onStartEditing?: () => void;
  hiddenCols?: string[];
  onChangeColumns?: (hidden: string[] | undefined) => void;
}

export const PendingBoxBlock: React.FC<PendingBoxBlockProps> = ({
  blockId,
  pendings,
  title = 'PENDENCIAS Y SITUACIONES RELEVANTES',
  numberIndex,
  showTitle = true,
  isEditing = false,
  part,
  showContinuation = true,
  onUpdateTitle,
  onToggleShowTitle,
  onUpdatePendings,
  onStartEditing,
  hiddenCols,
  onChangeColumns,
}) => {
  // El N.º lleva la selección y el menú de fila: editando se ve siempre
  const show = (k: string) => !hiddenCols?.includes(k) || (k === 'num' && isEditing);
  const cols = PENDING_COLS.filter((c) => c.key === 'description' || show(c.key));
  // Lo que dejan las columnas ocultas lo toma la descripción
  const descW = 100 - cols.reduce((a, c) => a + (c.key === 'description' ? 0 : c.w), 0);
  const rootRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ rowId: string; index: number; rect: DOMRect } | null>(null);

  const isCont = !isEditing && !!part && part.index > 0;
  // Con su índice en la lista completa (la numeración sigue en las hojas siguientes)
  const rows = pendings.map((p, idx) => ({ p, idx })).slice(isEditing ? 0 : part?.from ?? 0, isEditing ? undefined : part?.to);

  const update = (rows: PendingItem[]) => onUpdatePendings?.(rows);

  const ops = useRowOps<PendingItem>({
    rows: pendings,
    onChange: update,
    isEditing,
    idPrefix: 'pending',
    rootRef,
    createRow: () => ({
      id: newRowId('pending'),
      description: '',
      responsible: '',
      deadline: '',
      impact: 'MEDIO',
      status: 'Pendiente',
    }),
  });

  // Ordenar por columna: clic en el título (impacto va de crítico a bajo; estado, en el orden del flujo)
  const { sortKey, sortDir, sortBy } = useColumnSort<PendingItem, SortKey>({
    rows: pendings,
    onChange: update,
    getValue: (p, key) => {
      switch (key) {
        case 'deadline': return dateSortValue(p.deadline);
        case 'impact': return IMPACT_RANK[p.impact] ?? 9;
        case 'status': return STATUS_RANK[p.status] ?? 99;
        default: return (p[key] || '').trim();
      }
    },
  });
  const sh = (key: SortKey, label: string) => (
    <SortHeader label={label} isEditing={isEditing} dir={sortKey === key ? sortDir : null} onSort={() => sortBy(key)} />
  );

  const responsibles = useMemo(() => pendings.map((p) => p.responsible || ''), [pendings]);
  const change = (id: string, patch: Partial<PendingItem>) =>
    update(pendings.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  return (
    <section ref={rootRef} className="nt-root px-5 py-2 shrink-0">
      <SectionHeaderBanner
        numberIndex={numberIndex}
        title={title}
        isEditing={isEditing}
        showTitle={showTitle}
        onUpdateTitle={onUpdateTitle}
        onToggleShowTitle={onToggleShowTitle}
        onStartEditing={onStartEditing}
        continuation={isCont}
        showContinuation={showContinuation}
      />

      {isEditing && (
        <>
          <EditDock slot="options">
            <DockButton variant="primary" onClick={() => ops.addRow(pendings.length - 1)}>
              <Plus /> Agregar pendencia
            </DockButton>
            <CsvImportButton<PendingItem>
              fields={PENDING_CSV_FIELDS}
              templateName="pendencias"
              title="pendencias"
              sampleRows={[['Definir detalle de junta de dilatación', 'Proyectista', '15/03/2027', 'Alto', 'Pendiente']]}
              toRow={(rec) => (rec.description ? {
                id: newRowId('pending'),
                description: rec.description,
                responsible: rec.responsible,
                deadline: rec.deadline,
                impact: IMPACT.find((o) => normalizeText(rec.impact || '').startsWith(normalizeText(o.value)))?.value ?? 'MEDIO',
                status: STATUS_DEF.find(([v]) => normalizeText(v) === normalizeText(rec.status || ''))?.[0] ?? 'Pendiente',
              } : null)}
              onImport={(rows, mode) => update(mode === 'append' ? [...pendings, ...rows] : rows)}
            />
            <DockColumns columns={PENDING_COLS.filter((c) => c.key !== 'description')} hidden={hiddenCols} onChange={onChangeColumns} />
          </EditDock>
          <TableHint sortable />
          <BulkBar ops={ops} />
        </>
      )}

      <div
        className="nt-wrap rp-table">
        <table className={`nt-tbl${isEditing ? ' nt-editing' : ''}`}>
          <colgroup>
            {cols.map((c) => <col key={c.key} style={{ width: `${c.key === 'description' ? descW : c.w}%` }} />)}
          </colgroup>
          <thead>
            <tr>
              {show('num') && <th style={hiddenCols?.includes('num') ? { opacity: 0.4 } : undefined}><NumHeader ops={ops} isEditing={isEditing} count={pendings.length} /></th>}
              <th className="left">{sh('description', 'Descripción de la Situación / Pendencia')}</th>
              {show('responsible') && <th className="left">{sh('responsible', 'Responsable')}</th>}
              {show('deadline') && <th>{sh('deadline', 'Plazo')}</th>}
              {show('impact') && <th>{sh('impact', 'Impacto')}</th>}
              {show('status') && <th>{sh('status', 'Estado')}</th>}
            </tr>
          </thead>
          <tbody>
            {pendings.length === 0 ? (
              <tr><td colSpan={cols.length} className="nt-empty">No hay pendencias registradas.</td></tr>
            ) : rows.map(({ p, idx }) => (
              <tr
                key={p.id}
                data-text-chunk={`${blockId}|${p.id}`}
                className={`${ops.selected.has(p.id) ? 'row-selected ' : ''}${ops.dragOverId === p.id ? 'drag-over' : ''}`}
                {...ops.dragProps(p.id)}
              >
                {show('num') && <NumCell ops={ops} id={p.id} index={idx} isEditing={isEditing}
                  onOpenMenu={(rect) => setMenu({ rowId: p.id, index: idx, rect })} />}
                <td>
                  <EditableCell value={p.description} row={idx} col={0} isEditing={isEditing} multiline
                    placeholder="Describir la pendencia…" onCommit={(v) => change(p.id, { description: v })} />
                </td>
                {show('responsible') && <td className="nt-main">
                  <SuggestCell value={p.responsible} row={idx} col={1} isEditing={isEditing}
                    suggestions={responsibles} caption="Responsables"
                    onCommit={(v) => change(p.id, { responsible: v })} />
                </td>}
                {show('deadline') && <td className="nt-soft" style={{ textAlign: 'center', fontFamily: 'var(--rp-font-num)' }}>
                  <EditableCell value={p.deadline} row={idx} col={2} isEditing={isEditing}
                    placeholder="dd/mm/aaaa" onCommit={(v) => change(p.id, { deadline: v })} />
                </td>}
                {show('impact') && <td style={{ textAlign: 'center' }}>
                  <PillSelectCell value={p.impact} options={IMPACT} isEditing={isEditing} row={idx} col={3}
                    caption="Impacto" onChange={(v) => change(p.id, { impact: v })} />
                </td>}
                {show('status') && <td style={{ textAlign: 'center' }}>
                  <PillSelectCell value={p.status} options={STATUS} isEditing={isEditing} row={idx} col={4}
                    caption="Estado" onChange={(v) => change(p.id, { status: v })} />
                </td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <RowMenuFor ops={ops} menu={menu} onClose={() => setMenu(null)} noun="pendencia" />
    </section>
  );
};
