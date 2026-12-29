import React, { useEffect, useRef, useState } from 'react';
import { Ban, Check, Pipette } from 'lucide-react';
import { UiPop } from './UiPop';
import { MARK_COLORS, TEXT_COLORS, colorOf, type PaintKind } from './mdColor';

const KEY = (k: PaintKind) => `a4_report_last_${k}_v1`;
/** Último color usado (lo aplica el botón de la barra con un solo clic) */
export function lastColor(kind: PaintKind): string {
  try { const v = localStorage.getItem(KEY(kind)); if (v && colorOf(kind, v)) return v; } catch { /* sin almacenamiento */ }
  return kind === 'mark' ? 'amarillo' : 'rojo';
}
export const saveLastColor = (kind: PaintKind, v: string) => { try { localStorage.setItem(KEY(kind), v); } catch { /* */ } };

/** Paleta del resaltador o del color de letra */
export const ColorPop: React.FC<{ kind: PaintKind; rect: DOMRect; current?: string; onPick: (key: string | null) => void; onClose: () => void }> = ({ kind, rect, current, onPick, onClose }) => {
  const list = kind === 'mark' ? MARK_COLORS : TEXT_COLORS;
  const own = current?.startsWith('#') ? current : undefined;
  const [hex, setHex] = useState(own ?? (kind === 'mark' ? '#fff3a3' : '#0a7d4b'));
  const inp = useRef<HTMLInputElement>(null);
  const pick = useRef(onPick); pick.current = onPick;
  // "change" del navegador: recién al terminar de elegir (React avisa con cada movimiento)
  useEffect(() => {
    const el = inp.current;
    const done = () => pick.current(el!.value.toLowerCase());
    el?.addEventListener('change', done);
    return () => el?.removeEventListener('change', done);
  }, []);
  return (
    <UiPop anchor={rect} onClose={onClose} className="rp-color-pop" caption={kind === 'mark' ? 'Color del resaltador' : 'Color de letra'}>
      <div className="rp-color-grid" onMouseDown={(e) => { if (e.target !== inp.current) e.preventDefault(); }}>
        {list.map((c) => (
          <button key={c.key} type="button" title={c.label} aria-label={c.label} aria-pressed={current === c.key}
            className={`${kind === 'mark' ? 'is-mark' : 'is-text'}${current === c.key ? ' on' : ''}`} style={kind === 'mark' ? { background: c.value } : { color: c.value }} onClick={() => onPick(c.key)}>
            {kind === 'mark' ? current === c.key && <Check /> : 'A'}
          </button>
        ))}
      </div>
      <div className="rp-color-more" onMouseDown={(e) => { if (e.target !== inp.current) e.preventDefault(); }}>
        <button type="button" onClick={() => onPick(null)}><Ban /> Sin color</button>
        <label title="Elegir cualquier color"><Pipette /> Otro…<i style={{ background: hex }} />
          <input ref={inp} type="color" value={hex} onChange={(e) => setHex(e.target.value)} aria-label="Otro color" />
        </label>
      </div>
    </UiPop>
  );
};
