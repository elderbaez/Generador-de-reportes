/** El diccionario tarda en armarse: corre aparte para no congelar la pantalla. */
import { createChecker, WordResult } from './check';

const ctx = self as unknown as { postMessage: (m: unknown) => void; onmessage: (e: MessageEvent) => void };
let check: ((w: string) => WordResult) | null = null;

ctx.onmessage = (e) => {
  const m = e.data as { aff?: string; dic?: string; id?: number; words?: string[] };
  try {
    if (m.aff && m.dic) { check = createChecker(m.aff, m.dic); return; }
    ctx.postMessage({ id: m.id, results: m.words!.map((w) => [w, check!(w)]) });
  } catch (err) {
    ctx.postMessage({ id: m.id, error: String(err) });
  }
};
