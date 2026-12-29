import React, { useMemo, useRef, useState } from 'react';
import { RubricItem } from '../../types';
import { SectionHeaderBanner } from '../SectionHeaderBanner';
import { Plus, Layers, MessageSquareText, CornerDownRight } from 'lucide-react';
import { EditDock, DockColumns, DockButton, DockCheck } from '../EditDock';
import {
  EditableCell, NumberCell, useRowOps, NumHeader, CodeCell, RowMenuFor, BulkBar, TableHint, newRowId, fmtEs,
} from '../table/NotionTable';
import { hasWeights, rubricStats, zeroHiddenRows } from '../../utils/rubrics';
import type { BlockPart } from '../../utils/photoPagination';
import { CsvImportButton } from '../table/CsvImport';
import { RUBRIC_CSV_FIELDS, rubricFromCsv, detectRubricType } from '@/src/utils/csv';

interface SituationBlockProps {
  blockId: string;
  /** Tramo de filas que va en esta hoja, si la tabla se reparte en varias */
  part?: BlockPart;
  showContinuation?: boolean;
  rubrics: RubricItem[];
  title?: string;
  numberIndex?: number | null;
  showTitle?: boolean;
  isEditing?: boolean;
  onUpdateTitle?: (title: string) => void;
  onToggleShowTitle?: () => void;
  onUpdateRubrics?: (rubrics: RubricItem[]) => void;
  hiddenCols?: string[];
  onChangeColumns?: (hidden: string[] | undefined) => void;
  onStartEditing?: () => void;
  /** Ocultar en la hoja los rubros y grupos con avance 0 % */
  hideZero?: boolean;
  onToggleHideZero?: () => void;
}

export const SituationBlock: React.FC<SituationBlockProps> = ({
  blockId,
  part,
  showContinuation = true,
  rubrics,
  title = 'DETALLE DE AVANCE FÍSICO DE OBRAS EN EJECUCIÓN',
  numberIndex,
  showTitle = true,
  isEditing = false,
  onUpdateTitle,
  onToggleShowTitle,
  onUpdateRubrics,
  hideZero = false,
  onToggleHideZero,
  onStartEditing,
  hiddenCols,
  onChangeColumns,
}) => {
  // El Ítem lleva la selección y el menú de fila: editando se ve siempre
  const showItem = isEditing || !hiddenCols?.includes('item');
  const showPct = !hiddenCols?.includes('percent'), showBar = !hiddenCols?.includes('chart');
  const rootRef = useRef<HTMLElement>(null);
  const [menu, setMenu] = useState<{ rowId: string; index: number; rect: DOMRect } | null>(null);
  // El peso se carga y se ve solo editando: en la hoja queda la tabla de siempre
  const weighted = hasWeights(rubrics);
  const showWeight = isEditing && weighted;
  /** Columnas desde la descripción en adelante */
  const restCols = 1 + [showPct, showWeight, showBar].filter(Boolean).length;
  const noWeight = weighted ? rubrics.filter((r, i) => !r.comment && !r.weight && !(r.group && rubrics[i + 1] && !rubrics[i + 1].group)).length : 0;
  const longItems = rubrics.some((r) => (r.item || '').length > 8);
  const isCont = !isEditing && !!part && part.index > 0;

  // % efectivo y cantidad de rubros de cada grupo, y las filas en 0 % que no van a la hoja
  const { effective, zeroHidden, rows } = useMemo(() => {
    const effective = rubricStats(rubrics);
    const zeroHidden = zeroHiddenRows(rubrics, effective.pct, hideZero);
    // En la hoja se sacan; editando se ven atenuadas para poder cambiarlas
    const visible = rubrics.map((_, i) => i).filter((i) => isEditing || !zeroHidden.has(i));
    return { effective, zeroHidden, rows: isEditing || !part ? visible : visible.slice(part.from, part.to) };
  }, [rubrics, hideZero, isEditing, part?.from, part?.to]);

  const update = (rows: RubricItem[]) => {
    // Sincronizar porcentajes de grupos calculados a partir de sus rubros hijos
    const { pct } = rubricStats(rows);
    const synced = rows.map((r, idx) => {
      if (r.comment) return { ...r, percent: 0, group: false };
      return r.group ? { ...r, percent: pct[idx] } : r;
    });
    onUpdateRubrics?.(synced);
  };

  const ops = useRowOps<RubricItem>({
    rows: rubrics,
    onChange: update,
    isEditing,
    idPrefix: 'rubric',
    rootRef,
    createRow: (index) => {
      const prev = rubrics[index - 1] ?? rubrics[rubrics.length - 1];
      let defaultItem = `${index + 1}.0`;
      if (prev && prev.item) {
        const match = prev.item.match(/^(\d+)(?:\.(\d+))?$/);
        if (match) {
          const major = parseInt(match[1], 10);
          const minor = match[2] !== undefined ? parseInt(match[2], 10) : 0;
          defaultItem = prev.group ? `${major}.1` : `${major}.${minor + 1}`;
        }
      }
      const detected = detectRubricType(defaultItem);
      return {
        id: newRowId('rubric'),
        item: defaultItem,
        description: '',
        percent: 0,
        group: detected.group,
        comment: detected.comment,
      };
    },
  });

  const handleRubricChange = (id: string, patch: Partial<RubricItem>) =>
    update(rubrics.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const handleItemChange = (id: string, newItem: string) => {
    const type = detectRubricType(newItem);
    const updated = rubrics.map((r) => {
      if (r.id !== id) return r;
      return {
        ...r,
        item: newItem,
        group: type.group,
        comment: type.comment,
        ...(type.comment ? { percent: 0 } : {}),
      };
    });
    update(updated);
  };

  const handleAddComment = () => {
    const newRow: RubricItem = {
      id: newRowId('rubric'),
      item: '',
      description: '',
      percent: 0,
      group: false,
      comment: true,
    };
    update([...rubrics, newRow]);
  };

  return (
    <section ref={rootRef} className="nt-root px-5 py-2 shrink-0">
      {/* Section Title Banner */}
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

      {/* Opciones de edición → panel flotante (no ocupan lugar en la hoja) */}
      {isEditing && (
        <>
          <EditDock slot="options">
            <DockButton variant="primary" onClick={() => ops.addRow(rubrics.length - 1)}>
              <Plus /> Agregar rubro
            </DockButton>
            <DockButton onClick={handleAddComment}>
              <MessageSquareText /> Agregar comentario
            </DockButton>
            <DockCheck
              label={`Ocultar los de 0 %${hideZero && zeroHidden.size ? ` (${zeroHidden.size})` : ''}`}
              checked={hideZero}
              onChange={() => onToggleHideZero?.()}
            />
            <CsvImportButton<RubricItem>
              fields={RUBRIC_CSV_FIELDS}
              toRow={rubricFromCsv}
              templateName="rubros"
              title="rubros"
              splitCodes
              sampleRows={[
                ['1.0', 'Obras preliminares', '100', 'si'],
                ['1.1', 'Replanteo y nivelación', '100', 'no'],
                ['', 'Nota: Trabajos de topografía culminados', '0', 'comentario'],
              ]}
              onImport={(rows, mode) => update(mode === 'append' ? [...rubrics, ...rows] : rows)}
            />
            <DockColumns columns={[{ key: 'item', label: 'Ítem' }, { key: 'percent', label: 'Avance' }, { key: 'chart', label: 'Gráfico' }]} hidden={hiddenCols} onChange={onChangeColumns} />
            <span className="dock-label">Autodetección: 1.0 (Grupo) · 1.1 (Rubro) · Sin número (Comentario)</span>
            {noWeight > 0 && <span className="dock-label">{noWeight === 1 ? '1 rubro sin peso no cuenta' : `${noWeight} rubros sin peso no cuentan`} en los promedios</span>}
          </EditDock>
          <TableHint first="Ítem" />
          <BulkBar ops={ops} noun={['rubro', 'rubros']} masculine />
        </>
      )}

      <div className="nt-wrap rp-table">
        <table className={`nt-tbl${isEditing ? ' nt-editing' : ''}`}>
          <colgroup>
            {showItem && <col style={{ width: longItems ? '20%' : '9%' }} />}<col style={showBar ? { width: longItems ? '34%' : '45%' } : undefined} />{showPct && <col style={{ width: '12%' }} />}{showWeight && <col style={{ width: '10%' }} />}{showBar && <col />}
          </colgroup>
          <thead>
            <tr>
              {showItem && <th style={hiddenCols?.includes('item') ? { opacity: 0.4 } : undefined}><NumHeader ops={ops} isEditing={isEditing} count={rubrics.length} label="Ítem" /></th>}
              <th className="left">Rubros / Actividades</th>
              {showPct && <th>Avance (%)</th>}
              {showWeight && <th title="Para ponderar los promedios. No sale en la hoja">Peso</th>}
              {showBar && <th className="left">Gráfico de avance físico</th>}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={restCols + (showItem ? 1 : 0)} className="nt-empty">
                {rubrics.length === 0
                  ? 'No se han registrado rubros. Importá un CSV o agregalos con el menú de edición.'
                  : 'Todos los rubros están en 0 % y ocultos.'}
              </td></tr>
            ) : rows.map((idx) => {
              const r = rubrics[idx];
              const val = effective.pct[idx];
              const kids = effective.kids[idx];
              const faded = zeroHidden.has(idx);
              return (
                <tr
                  key={r.id}
                  data-row-id={r.id}
                  data-text-chunk={`${blockId}|${r.id}`}
                  title={faded ? 'Avance 0 %: no se muestra en la hoja' : undefined}
                  style={faded ? { opacity: 0.4 } : undefined}
                  className={`${r.group ? 'nt-row-group' : ''}${ops.selected.has(r.id) ? ' row-selected' : ''}${ops.dragOverId === r.id ? ' drag-over' : ''}`}
                  {...ops.dragProps(r.id)}
                >
                  {showItem && <CodeCell ops={ops} id={r.id} index={idx} isEditing={isEditing} value={r.item || ''}
                    placeholder={r.comment ? '—' : 'Ítem'}
                    onOpenMenu={(rect) => setMenu({ rowId: r.id, index: idx, rect })}
                    onCommit={(v) => handleItemChange(r.id, v)} />}
                  <td colSpan={r.comment ? restCols : undefined}>
                    <div className="flex items-start gap-1.5" style={r.group ? undefined : { paddingLeft: r.comment ? 18 : 8 }}>
                      {r.comment && <CornerDownRight className="w-3 h-3 mt-0.5 shrink-0 text-slate-400" aria-hidden />}
                      <div className="flex-1 min-w-0">
                        <EditableCell
                          value={r.description} row={idx} col={1} isEditing={isEditing} multiline={r.comment}
                          placeholder={r.comment ? 'Comentario u observación sobre el rubro anterior…' : 'Descripción del rubro…'}
                          className={r.comment ? 'italic opacity-75' : ''}
                          onCommit={(v) => handleRubricChange(r.id, { description: v })}
                        />
                      </div>
                    </div>
                  </td>
                  {!r.comment && (
                    <>
                      {showPct && <td className="num" title={r.group && kids > 0 ? `Promedio${weighted ? ' ponderado' : ''} de los ${kids} rubros del grupo` : undefined}>
                        {r.group && kids > 0 ? `${fmtEs(val)}%` : (
                          <NumberCell value={val} row={idx} col={2} isEditing={isEditing} required min={0} max={100}
                            format={(n) => `${fmtEs(n)}%`}
                            onCommit={(v) => handleRubricChange(r.id, { percent: v ?? 0 })} />
                        )}
                      </td>}
                      {showWeight && (
                        <td className="num">
                          {r.group && kids > 0 ? null : (
                            <NumberCell value={r.weight} row={idx} col={3} isEditing min={0} format={(n) => fmtEs(n, 0)}
                              onCommit={(v) => handleRubricChange(r.id, { weight: v })} />
                          )}
                        </td>
                      )}
                      {showBar && <td>
                        <div className="rp-track cmb-bar scb-kp-track relative w-full rounded-full overflow-hidden"
                          style={{ height: r.group ? 8 : 6, backgroundColor: 'var(--rp-track-bg, var(--rp-surface-2))' }}>
                          <i className="rp-bar-fill block h-full rounded-full"
                            style={{ width: `${val}%`, backgroundColor: r.group ? 'var(--rp-bar-main)' : 'var(--rp-bar-sub)' }} />
                        </div>
                      </td>}
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <RowMenuFor
        ops={ops}
        menu={menu}
        onClose={() => setMenu(null)}
        noun="rubro"
        extra={(rowId) => {
          const r = rubrics.find((x) => x.id === rowId);
          return [
            {
              label: r?.group ? 'Quitar como grupo' : 'Marcar como grupo',
              icon: <Layers className="w-3.5 h-3.5" />,
              onClick: () => handleRubricChange(rowId, { group: !r?.group, comment: false }),
            },
            {
              label: r?.comment ? 'Quitar como comentario' : 'Marcar como comentario',
              icon: <MessageSquareText className="w-3.5 h-3.5" />,
              onClick: () => handleRubricChange(rowId, { comment: !r?.comment, group: false }),
            },
          ];
        }}
      />
    </section>
  );
};

