import React from 'react';
import { resolveTokens } from '../../utils/fields';
import { BlockConfig } from '../../types';
import { SectionHeaderBanner } from '../SectionHeaderBanner';
import { EditDock, DockCheck } from '../EditDock';
import type { TocEntry } from '../../utils/toc';
import type { BlockPart } from '../../utils/photoPagination';
import './toc-block.css';

/* =====================================================================
   Índice: se arma solo con los títulos de sección (y, si se quiere, los
   títulos # y ## de los textos) y la hoja en que cae cada uno.
   No se configura: se inserta y listo. El aspecto lo da el tema.
   ===================================================================== */

interface Props {
  block: BlockConfig;
  entries: TocEntry[];
  /** Tramo del índice que va en esta hoja, si no entra en una sola */
  part?: BlockPart;
  isEditing?: boolean;
  onUpdateConfig?: (patch: Partial<BlockConfig>) => void;
  onStartEditing?: () => void;
}

export const TocBlock: React.FC<Props> = ({ block, entries, part, isEditing = false, onUpdateConfig, onStartEditing }) => (
  <div className="rp-toc-block px-5 py-2">
    <SectionHeaderBanner
      numberIndex={null}
      title={block.title}
      continuation={!!part && part.index > 0}
      showContinuation={block.showContinuationTitle !== false}
      isEditing={isEditing}
      showTitle={block.showTitle ?? true}
      onUpdateTitle={(t) => onUpdateConfig?.({ title: t })}
      onToggleShowTitle={() => onUpdateConfig?.({ showTitle: !(block.showTitle ?? true) })}
      onStartEditing={onStartEditing}
    />
    <ol className="rp-toc">
      {entries.length === 0 && <li className="rp-toc-empty">El índice se completa solo con los títulos de las secciones.</li>}
      {entries.slice(part?.from ?? 0, part?.to).map((e) => (
        <li key={e.key} data-text-chunk={`${block.id}|${e.key}`} className={`rp-toc-row rp-toc-row--${e.level === 0 ? 'main' : 'sub'}`}>
          {e.num != null && <span className="rp-toc-num">{e.num}.</span>}
          <span className="rp-toc-title">{resolveTokens(e.title)}</span>
          <span className="rp-toc-dots" aria-hidden />
          <span className="rp-toc-page">{Math.max(1, e.page)}</span>
        </li>
      ))}
    </ol>
    {isEditing && (
      <EditDock slot="options">
        <DockCheck
          label="Incluir los títulos (# y ##) de los textos"
          checked={block.tocHeadings !== false}
          onChange={() => onUpdateConfig?.({ tocHeadings: block.tocHeadings === false })}
        />
        <span className="dock-label">Se actualiza solo: títulos de sección y número de hoja</span>
      </EditDock>
    )}
  </div>
);
