import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

/* =====================================================================
   Deshacer / rehacer de todo el informe (Ctrl+Z · Ctrl+Y o Ctrl+Shift+Z).

   El historial guarda fotos del estado (comparten los datos que no cambiaron, así
   que pesan poco). No se usa el deshacer del navegador para el texto con formato:
   se pierde en cuanto el programa toca el contenido (una ficha, una tabla, una cita).

   Qué cuenta como un paso:
   - Escribir seguido se junta en un paso; una pausa o cambiar de cuadro abre otro.
   - Un arrastre (ancho de columna, deslizador, color) es un solo paso.
   - Lo que el programa ajusta solo, sin que nadie toque nada, se suma al paso anterior.
   ===================================================================== */

const MAX = 100;
const PAUSE = 900;       // ms sin escribir que cierran un paso
const LONGEST = 5000;    // ms que puede durar un paso escribiendo de corrido
const FIELD = 'input,textarea,[contenteditable="true"],[contenteditable=""]';
const NOT_TEXT = /^(range|color|checkbox|radio|file|button|submit|reset)$/;
const same = <T extends object>(a: T, b: T) => (Object.keys(a) as (keyof T)[]).every((k) => a[k] === b[k]);

const textField = (n: EventTarget | null): HTMLElement | null => {
  const el = (n as HTMLElement | null)?.closest?.(FIELD) as HTMLElement | null;
  return el && !(el instanceof HTMLInputElement && NOT_TEXT.test(el.type)) ? el : null;
};
const contentOf = (el: HTMLElement) => (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : el.textContent || '');

/** Dónde queda el cursor al cambiar un texto por otro: al final de lo que cambió */
export function caretAfter(before: string, after: string, was: number): number {
  if (before === after) return Math.min(was, after.length);
  let end = 0;
  const top = Math.min(before.length, after.length);
  while (end < top && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  let start = 0;
  while (start < top - end && before[start] === after[start]) start++;
  return Math.max(start, after.length - end);
}

export function useHistory<T extends object>(state: T, restore: (s: T) => void, opts: { blocked: () => boolean; isLoad?: (from: T, to: T) => boolean; onStep?: (from: T, to: T) => void }) {
  const h = useRef({ past: [] as T[], now: state, next: [] as T[], key: '', at: 0, since: 0, acts: 0, seen: 0, pushes: 0 }).current;
  const live = useRef({ restore, opts });
  live.current = { restore, opts };
  const act = useRef({ key: '', at: 0, down: 0, held: false });
  const focus = useRef<{ el: HTMLElement; text: string; pushes: number } | null>(null);
  const [can, setCan] = useState({ undo: false, redo: false });
  const refresh = () => setCan((c) => (c.undo === !!h.past.length && c.redo === !!h.next.length ? c : { undo: !!h.past.length, redo: !!h.next.length }));

  // Cada vez que cambió algo del informe
  useLayoutEffect(() => {
    if (same(state, h.now)) return;
    const t = Date.now(), a = act.current;
    const key = a.held ? `arrastre ${a.down}` : t - a.at < 150 ? a.key : '';
    const auto = h.seen === h.acts; // nadie tocó nada desde el último paso
    const joined = !!key && key === h.key && (a.held || (t - h.at < PAUSE && t - h.since < LONGEST));
    if (!auto && !joined) {
      h.past.push(h.now);
      if (h.past.length > MAX) h.past.shift();
      h.since = t;
      h.key = key;
    }
    if (!auto) { h.next = []; h.pushes++; }
    h.now = state;
    h.at = t;
    h.seen = h.acts;
    refresh();
  });

  const step = (dir: -1 | 1, keyboard = false) => {
    if (live.current.opts.blocked()) return;
    const el = textField(document.activeElement);
    const rich = !!el?.closest('.rp-md-editor');
    const cell = el && !rich && el.isContentEditable ? el : null;
    // Una celda guarda recién al salir: se confirma, se deshace y se vuelve a entrar
    if (cell) { h.acts++; act.current.key = ''; flushSync(() => cell.blur()); }
    const from = dir < 0 ? h.past : h.next, to = dir < 0 ? h.next : h.past;
    // Abrir otro archivo o plantilla también se deshace, pero no por apretar Ctrl+Z de más después
    // de deshacer cambios: ahí el teclado se detiene (el botón de la barra sí sigue)
    const stop = keyboard && dir < 0 && h.next.length > 0 && !!from.length && !!live.current.opts.isLoad?.(from[from.length - 1], h.now);
    const s = stop ? undefined : from.pop();
    if (s) {
      const prev = h.now;
      const box = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null;
      const was = box?.value ?? '', caret = box?.selectionStart ?? 0;
      to.push(prev);
      h.now = s;
      h.key = '';
      h.seen = h.acts;
      flushSync(() => { live.current.restore(s); refresh(); });
      if (box?.isConnected && box.value !== was) {
        const at = caretAfter(was, box.value, caret);
        try { box.setSelectionRange(at, at); } catch { /* números y fechas no tienen cursor */ }
      }
      live.current.opts.onStep?.(prev, s);
    }
    if (cell?.isConnected && cell.isContentEditable) cell.focus({ preventScroll: true });
    if (el && focus.current?.el === el) focus.current = { el, text: contentOf(el), pushes: h.pushes };
  };
  const stepRef = useRef(step);
  stepRef.current = step;

  useEffect(() => {
    const touched = () => { h.acts++; act.current.key = ''; };
    const down = () => { touched(); act.current.down++; act.current.held = true; };
    const up = () => { act.current.held = false; };
    const onInput = (e: Event) => {
      const el = e.target as HTMLElement;
      const type = (e as InputEvent).inputType || '';
      h.acts++;
      const range = el instanceof HTMLInputElement && /^(range|color|number)$/.test(el.type);
      const kind = range ? 'valor' : /^insert(Text|CompositionText)$/.test(type) ? 'escribe' : /^delete/.test(type) ? 'borra' : '';
      if (el !== lastEl) { lastEl = el; elN++; }
      act.current.key = kind && `${kind} ${elN}`;
      act.current.at = Date.now();
    };
    let lastEl: HTMLElement | null = null, elN = 0;
    const onFocus = (e: FocusEvent) => {
      const el = textField(e.target);
      focus.current = el && { el, text: contentOf(el), pushes: h.pushes };
    };
    /** ¿Lo resuelve el propio cuadro? (editor de código, ventanas, o algo escrito que todavía no se guardó) */
    const own = (t: EventTarget | null) => {
      if (live.current.opts.blocked() || (t as HTMLElement | null)?.closest?.('.ce-ta')) return true;
      const el = textField(t), f = focus.current;
      if (!el || el.closest('.rp-md-editor') || f?.el !== el) return false;
      return f.pushes === h.pushes && contentOf(el) !== f.text;
    };
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const z = (e.ctrlKey || e.metaKey) && !e.altKey;
      const dir = z && k === 'z' ? (e.shiftKey ? 1 : -1) : z && k === 'y' && !e.shiftKey ? 1 : 0;
      if (!dir || e.defaultPrevented || own(e.target)) return;
      e.preventDefault();
      stepRef.current(dir, true);
    };
    // Deshacer desde el menú del navegador, el teclado del iPad o el gesto de tres dedos
    const onBefore = (e: InputEvent) => {
      const dir = e.inputType === 'historyUndo' ? -1 : e.inputType === 'historyRedo' ? 1 : 0;
      if (!dir || !(e.target as HTMLElement)?.closest?.('.rp-md-editor') || live.current.opts.blocked()) return;
      e.preventDefault();
      stepRef.current(dir, true);
    };
    const on = <K extends keyof DocumentEventMap>(t: K, f: (e: DocumentEventMap[K]) => void) => { document.addEventListener(t, f, true); offs.push(() => document.removeEventListener(t, f, true)); };
    const offs: (() => void)[] = [];
    on('pointerdown', down); on('pointerup', up); on('pointercancel', up); on('dragend', up);
    on('change', touched); on('paste', touched); on('drop', () => { touched(); up(); });
    on('input', onInput); on('focusin', onFocus);
    on('beforeinput' as keyof DocumentEventMap, onBefore as (e: Event) => void);
    on('keydown', (e) => { if (!((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key))) touched(); });
    window.addEventListener('keydown', onKey);
    return () => { offs.forEach((f) => f()); window.removeEventListener('keydown', onKey); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { canUndo: can.undo, canRedo: can.redo, undo: () => step(-1), redo: () => step(1) };
}
