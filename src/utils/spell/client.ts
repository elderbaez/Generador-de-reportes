import affUrl from '../../assets/dict/es-PY.aff?url';
import dicUrl from '../../assets/dict/es-PY.dic?url';
import type { WordResult } from './check';

const cache = new Map<string, WordResult>();
let worker: Promise<Worker> | null = null;
let seq = 0;

/** El diccionario (850 KB) se baja recién la primera vez que se abre el corrector. */
const getWorker = () => (worker ??= (async () => {
  const [aff, dic] = await Promise.all([affUrl, dicUrl].map(async (u) => {
    const r = await fetch(u);
    if (!r.ok) throw new Error(`diccionario ${r.status}`);
    return r.text();
  }));
  const w = new Worker(new URL('./spell.worker.ts', import.meta.url), { type: 'module' });
  w.postMessage({ aff, dic });
  return w;
})().catch((e) => { worker = null; throw e; }));

/** Revisa palabras en minúscula (las ya vistas salen de memoria). */
export async function checkWords(words: string[]): Promise<Map<string, WordResult>> {
  const pending = words.filter((w) => !cache.has(w));
  if (pending.length) {
    const w = await getWorker();
    const id = ++seq;
    await new Promise<void>((resolve, reject) => {
      const done = () => { w.removeEventListener('message', onMsg); w.removeEventListener('error', onErr); };
      const onMsg = (e: MessageEvent) => {
        if (e.data.id !== id) return;
        done();
        if (e.data.error) { reject(new Error(e.data.error)); return; }
        (e.data.results as [string, WordResult][]).forEach(([k, r]) => cache.set(k, r));
        resolve();
      };
      const onErr = () => { done(); w.terminate(); worker = null; reject(new Error('corrector')); };
      w.addEventListener('message', onMsg);
      w.addEventListener('error', onErr);
      w.postMessage({ id, words: pending });
    });
  }
  return cache;
}

const KEY = 'a4_report_spell_words_v1';
export const loadOwnWords = (): string[] => {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
};
export const saveOwnWords = (words: string[]) => { try { localStorage.setItem(KEY, JSON.stringify(words)); } catch { /* sin lugar: vale para esta sesión */ } };
