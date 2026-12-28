import nspell from 'nspell';
import { EXTRA_WORDS, LIKELY_ACCENT } from './words';

export interface WordResult { ok: boolean; suggestions: string[] }

const plain = (w: string) => w.normalize('NFD').replace(/[\u0300\u0301\u0308](?!\u0303)/g, '').normalize('NFC');
const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);

/** Errores de oído y de tilde: s/z/c, b/v, g/j, y/ll, h, n/ñ y vocales con o sin acento */
const SWAPS: Record<string, string[]> = {
  s: ['z', 'c', 'x'], z: ['s', 'c'], c: ['s', 'z'], x: ['s'], b: ['v'], v: ['b'], g: ['j'], j: ['g'], y: ['ll'], n: ['ñ'], ñ: ['n'],
  a: ['á'], e: ['é'], i: ['í'], o: ['ó'], u: ['ú', 'ü'], á: ['a'], é: ['e'], í: ['i'], ó: ['o'], ú: ['u'], ü: ['u'], h: [''],
};
const swaps = (w: string): string[] => {
  const out: string[] = [];
  for (let i = 0; i < w.length; i++) {
    for (const r of SWAPS[w[i]] ?? []) out.push(w.slice(0, i) + r + w.slice(i + 1));
    if (w[i] === 'n' && /[bp]/.test(w[i + 1] ?? '')) out.push(`${w.slice(0, i)}m${w.slice(i + 1)}`); // inpermeable
    if (w.startsWith('ll', i)) out.push(`${w.slice(0, i)}y${w.slice(i + 2)}`);
  }
  if (/^[aeiouáéíóú]/.test(w)) out.push(`h${w}`);
  return out;
};

export function createChecker(aff: string, dic: string) {
  const sp = nspell(aff, dic);
  const extra = new Set(EXTRA_WORDS);
  const right = (w: string) => extra.has(w) || sp.correct(w) || sp.correct(cap(w));
  return (word: string): WordResult => {
    const w = word.toLowerCase();
    if (Object.hasOwn(LIKELY_ACCENT, w)) return { ok: false, suggestions: [LIKELY_ACCENT[w]] };
    if (right(w) || sp.correct(word)) return { ok: true, suggestions: [] };
    const found: string[] = [];
    const add = (x: string) => { const l = x.toLowerCase(); if (!found.includes(l) && !l.includes(' ')) found.push(l); };
    const one = swaps(w);
    // Primero lo que solo cambia en la tilde; después lo que suena igual; al final, lo parecido
    one.filter((x) => plain(x) === plain(w) && right(x)).forEach(add);
    one.filter(right).forEach(add);
    if (!found.length && w.length <= 24) {
      for (const x of one) { if (found.length >= 4) break; swaps(x).filter(right).forEach(add); }
    }
    if (found.length < 4) sp.suggest(w).forEach(add);
    return { ok: false, suggestions: found.slice(0, 4) };
  };
}
