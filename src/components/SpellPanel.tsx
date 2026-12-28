import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookPlus, Check, EyeOff, Loader2, LocateFixed, SpellCheck, Trash2, Undo2, X } from 'lucide-react';
import { checkWords, loadOwnWords, saveOwnWords } from '../utils/spell/client';
import type { WordResult } from '../utils/spell/check';
import { findRepeats, mapTexts, removeRepeat, replaceWord, ReportTexts, stripAccents, tokenize } from '../utils/spell/text';
import './spell-panel.css';

interface Issue {
  key: string;
  kind: 'word' | 'repeat';
  word: string; // en minúscula
  shown: string;
  count: number;
  before: string;
  after: string;
  suggestions: string[];
}
interface Props {
  texts: ReportTexts;
  onApply: (next: ReportTexts) => void;
  onClose: () => void;
}

/* ---------- Palabras en la hoja: se subrayan sin tocar el contenido (CSS Highlight) ---------- */

type Spot = { range: Range } | { field: HTMLTextAreaElement };
const highlights = () => (typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined' ? CSS.highlights : null);

/** Dónde aparece cada palabra en las hojas (y en los campos que se están editando) */
function scanSheets(): Map<string, Spot[]> {
  const spots = new Map<string, Spot[]>();
  const add = (k: string, s: Spot) => { const l = spots.get(k); if (l) l.push(s); else spots.set(k, [s]); };
  document.querySelectorAll('.a4-sheet').forEach((sheet) => {
    const tw = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const text = n.nodeValue || '';
      const el = n.parentElement;
      if (text.trim().length < 3 || !el || el.closest('style, script, textarea, pre, code, .katex, .no-print')) continue;
      const mark = (k: string, from: number, len: number) => {
        const range = document.createRange();
        range.setStart(n!, from); range.setEnd(n!, from + len);
        add(k, { range });
      };
      for (const t of tokenize(text)) mark(t.word.toLowerCase(), t.index, t.word.length);
      for (const r of findRepeats(text)) mark(`${r.word.toLowerCase()} ${r.word.toLowerCase()}`, r.index, r.length);
    }
    sheet.querySelectorAll('textarea').forEach((field) => {
      for (const t of tokenize(field.value)) add(t.word.toLowerCase(), { field });
      for (const r of findRepeats(field.value)) add(`${r.word.toLowerCase()} ${r.word.toLowerCase()}`, { field });
    });
  });
  return spots;
}

export const SpellPanel: React.FC<Props> = ({ texts, onApply, onClose }) => {
  const [own, setOwn] = useState<string[]>(loadOwnWords);
  const [ignored, setIgnored] = useState<Set<string>>(new Set());
  const [results, setResults] = useState<Map<string, WordResult> | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [spots, setSpots] = useState<Map<string, Spot[]>>(new Map());
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [showOwn, setShowOwn] = useState(false);
  const [last, setLast] = useState<{ label: string; changes: Map<string, { from: string; to: string }> } | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const turn = useRef<{ key: string; i: number }>({ key: '', i: -1 });
  const textsRef = useRef(texts);
  textsRef.current = texts;

  // Al escribir se vuelve a revisar, con una pausa corta
  useEffect(() => {
    let off = false;
    const id = setTimeout(async () => {
      const words = new Set<string>();
      mapTexts(textsRef.current, (t) => { tokenize(t).forEach((x) => words.add(x.word.toLowerCase())); return t; });
      try {
        const r = await checkWords([...words]);
        if (off) return;
        setSpots(scanSheets());
        setResults(new Map(r));
        setError(false);
      } catch { if (!off) setError(true); }
    }, results ? 350 : 0);
    return () => { off = true; clearTimeout(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texts.projectData, texts.rubrics, texts.pendings, texts.photos, texts.observations, texts.blocks, retry]);

  const issues = useMemo<Issue[]>(() => {
    if (!results) return [];
    const ownSet = new Set(own);
    const map = new Map<string, Issue>();
    const add = (kind: Issue['kind'], key: string, word: string, shown: string, text: string, at: number, len: number, suggestions: string[]) => {
      const old = map.get(key);
      if (old) { old.count++; return; }
      const flat = (s: string) => s.replace(/[*#_`|]+|\s+/g, ' ');
      map.set(key, { key, kind, word, shown, count: 1, suggestions,
        before: `${at > 38 ? '…' : ''}${flat(text.slice(Math.max(0, at - 38), at)).trimStart()}`,
        after: `${flat(text.slice(at + len, at + len + 38)).trimEnd()}${text.length > at + len + 38 ? '…' : ''}` });
    };
    mapTexts(texts, (text) => {
      for (const t of tokenize(text)) {
        const w = t.word.toLowerCase();
        const r = results.get(w);
        // Lo que está guardado pero no se ve en ninguna hoja no se revisa
        if (!r || r.ok || ownSet.has(w) || ignored.has(w) || !spots.has(w)) continue;
        // Nombre propio o sigla: solo si lo único que falta es una tilde
        if (t.proper && !r.suggestions.some((s) => stripAccents(s) === stripAccents(w))) continue;
        add('word', w, w, t.word, text, t.index, t.word.length, r.suggestions);
      }
      for (const d of findRepeats(text)) {
        const k = `${d.word.toLowerCase()} ${d.word.toLowerCase()}`;
        if (!ignored.has(k) && spots.has(k)) add('repeat', k, d.word.toLowerCase(), text.substr(d.index, d.length), text, d.index, d.length, [d.word.toLowerCase()]);
      }
      return text;
    });
    return [...map.values()];
  }, [texts, results, own, ignored, spots]);

  // Subrayado en la hoja mientras el panel está abierto
  useEffect(() => {
    const h = highlights();
    if (!h) return;
    const ranges = (k: string) => (spots.get(k) ?? []).flatMap((s) => ('range' in s ? [s.range] : []));
    h.set('rp-spell', new Highlight(...issues.flatMap((i) => ranges(i.key))));
    if (current && issues.some((i) => i.key === current)) h.set('rp-spell-now', new Highlight(...ranges(current)));
    else h.delete('rp-spell-now');
  }, [issues, spots, current]);
  useEffect(() => () => { highlights()?.delete('rp-spell'); highlights()?.delete('rp-spell-now'); }, []);

  const locate = useCallback((key: string) => {
    const now = scanSheets();
    setSpots(now);
    const list = now.get(key) ?? [];
    if (!list.length) return;
    const i = turn.current.key === key ? (turn.current.i + 1) % list.length : 0;
    turn.current = { key, i };
    setCurrent(key);
    const s = list[i];
    const el = 'range' in s ? s.range.startContainer.parentElement : s.field;
    el?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
  }, []);

  const apply = (issue: Issue, to: string) => {
    const value = to.trim();
    if (!value) return;
    const changes = new Map<string, { from: string; to: string }>();
    const next = mapTexts(textsRef.current, (t, path) => {
      const n = issue.kind === 'repeat' ? removeRepeat(t, issue.word) : replaceWord(t, issue.word, value);
      if (n !== t) changes.set(path, { from: t, to: n });
      return n;
    });
    if (!changes.size) return;
    onApply(next);
    setLast({ label: `«${issue.shown}» → «${value}»`, changes });
  };

  const undo = () => {
    if (!last) return;
    // Solo se vuelve atrás lo que sigue igual: si después se editó, no se pisa
    onApply(mapTexts(textsRef.current, (t, path) => { const c = last.changes.get(path); return c && c.to === t ? c.from : t; }));
    setLast(null);
  };

  const learn = (w: string) => { const n = [...new Set([...own, w])].sort((a, b) => a.localeCompare(b, 'es')); setOwn(n); saveOwnWords(n); };
  const forget = (w: string) => { const n = own.filter((x) => x !== w); setOwn(n); saveOwnWords(n); };

  return (
    <aside className="sp-panel no-print" aria-label="Revisión ortográfica">
      <header className="sp-head">
        <SpellCheck />
        <div>
          <b>Ortografía</b>
          <span>{error ? 'Sin diccionario' : !results ? 'Cargando diccionario…' : issues.length ? `${issues.length} para revisar` : 'Todo en orden'}</span>
        </div>
        <button type="button" onClick={onClose} title="Cerrar" aria-label="Cerrar"><X /></button>
      </header>

      {last && (
        <div className="sp-undo" role="status">
          <span>{last.label}</span>
          <button type="button" onClick={undo}><Undo2 /> Deshacer</button>
        </div>
      )}

      <div className="sp-body">
        {error ? (
          <div className="sp-empty">
            <p>No se pudo cargar el diccionario. Revisá la conexión.</p>
            <button type="button" className="sp-sug" onClick={() => { setError(false); setRetry((n) => n + 1); }}>Reintentar</button>
          </div>
        ) : !results ? (
          <div className="sp-empty"><Loader2 className="sp-spin" /><p>Revisando el informe…</p></div>
        ) : !issues.length ? (
          <div className="sp-empty"><Check className="sp-ok" /><p>No encontré palabras dudosas en las hojas.</p></div>
        ) : issues.map((it) => {
          const draft = drafts[it.key] ?? '';
          return (
            <article key={it.key} className={`sp-card${current === it.key ? ' on' : ''}`}>
              <button type="button" className="sp-ctx" onClick={() => locate(it.key)} title="Ver en la hoja">
                <span>{it.before}<mark>{it.shown}</mark>{it.after}</span>
                <LocateFixed />
              </button>
              <div className="sp-sugs">
                {it.kind === 'repeat' ? (
                  <button type="button" className="sp-sug" onClick={() => apply(it, it.word)}>Quitar la repetida</button>
                ) : it.suggestions.map((s, i) => (
                  <button type="button" key={s} className={`sp-sug${i ? '' : ' first'}`} onClick={() => apply(it, s)}>{s}</button>
                ))}
                {it.count > 1 && <span className="sp-count" title="Se corrigen todas juntas">{it.count} veces</span>}
              </div>
              <div className="sp-acts">
                {it.kind === 'word' && (
                  <form onSubmit={(e) => { e.preventDefault(); apply(it, draft); }}>
                    <input value={draft} placeholder="Otra…" aria-label={`Corregir ${it.shown} por`} onChange={(e) => setDrafts((d) => ({ ...d, [it.key]: e.target.value }))} />
                    {draft.trim() && <button type="submit" title="Cambiar"><Check /></button>}
                  </form>
                )}
                <button type="button" onClick={() => setIgnored((s) => new Set(s).add(it.key))} title="No marcarla hasta que recargues la página"><EyeOff /> Ignorar</button>
                {it.kind === 'word' && <button type="button" onClick={() => learn(it.word)} title="Está bien escrita: no marcarla más en este navegador"><BookPlus /> Agregar</button>}
              </div>
            </article>
          );
        })}

        {own.length > 0 && (
          <div className="sp-own">
            <button type="button" onClick={() => setShowOwn((v) => !v)} aria-expanded={showOwn}>Mi diccionario ({own.length})</button>
            {showOwn && <ul>{own.map((w) => <li key={w}>{w}<button type="button" onClick={() => forget(w)} title="Quitar" aria-label={`Quitar ${w}`}><Trash2 /></button></li>)}</ul>}
          </div>
        )}
      </div>
      <footer className="sp-foot">Revisa palabras, no gramática. No mira HTML, diagramas ni el texto dentro de las imágenes. Nada sale de tu navegador.</footer>
    </aside>
  );
};
