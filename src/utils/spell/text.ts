import type { BlockConfig, ObservationsData, PendingItem, PhotoItem, ProjectData, RubricItem } from '../../types';

/** Lo que se revisa del informe */
export interface ReportTexts {
  projectData: ProjectData;
  rubrics: RubricItem[];
  pendings: PendingItem[];
  photos: PhotoItem[];
  observations: ObservationsData;
  blocks: BlockConfig[];
}

// Solo estos campos son texto escrito por la persona. El resto (ids, estados, colores,
// códigos, fechas, HTML, Mermaid) no se lee ni se toca.
const TEXT_KEYS = new Set([
  'description', 'caption', 'text', 'project', 'reportTitle', 'director', 'contract', 'footerLeft', 'footerRight', 'notes', 'specification',
  'roleTitle', 'institution', 'label', 'value', 'title', 'name', 'left', 'center', 'right',
  'textSubtitle', 'textContent', 'coverKicker', 'coverTitle', 'coverSubtitle', 'coverNote', 'htmlCaption',
  'chartCaption', 'chartTotalLabel', 'chartTargetLabel', 'ganttCaption', 'mapLabel', 'mapCaption', 'diagramCaption',
  'obsNotes', 'obsLabel', 'obsAttribution',
]);
const SKIP_KEYS = new Set(['weatherLocation', 'weatherWeek', 'crop', 'calc', 'values', 'layout']);

/** Recorre los textos del informe y devuelve una copia con los que `fn` cambió (o el mismo objeto). */
export function mapTexts<T>(root: T, fn: (text: string, path: string) => string, path = ''): T {
  const walk = (node: unknown, p: string, key: string): unknown => {
    if (typeof node === 'string') return TEXT_KEYS.has(key) && node ? fn(node, p) : node;
    if (!node || typeof node !== 'object' || SKIP_KEYS.has(key)) return node;
    if (Array.isArray(node)) {
      let out: unknown[] | null = null;
      node.forEach((v, i) => {
        // Con el id en la ruta, deshacer sigue funcionando aunque se reordene la lista
        const id = v && typeof v === 'object' && 'id' in v ? String((v as { id: unknown }).id) : String(i);
        const n = walk(v, `${p}/${id}`, '');
        if (n !== v) { out ??= [...node]; out[i] = n; }
      });
      return out ?? node;
    }
    let out: Record<string, unknown> | null = null;
    // El nombre de quien firma no es una palabra de diccionario
    const signer = 'roleTitle' in node;
    for (const [k, v] of Object.entries(node)) {
      if (signer && k === 'name') continue;
      const n = walk(v, `${p}/${k}`, k);
      if (n !== v) { out ??= { ...(node as Record<string, unknown>) }; out[k] = n; }
    }
    return out ?? node;
  };
  return walk(root, path, '') as T;
}

// Partes que no son prosa: código, fórmulas, enlaces, correos, {campos}, [[citas]], etiquetas y archivos
const MASK = /```[\s\S]*?```|`[^`\n]*`|\$\$[\s\S]*?\$\$|\$(?=\S)[^$\n]*[\\^_=][^$\n]*\$|\\[([][\s\S]*?\\[)\]]|\[\[[^\]]*\]\]|\[!\p{L}+\]|\{[^{}\n]*\}|<[^<>\n]+>|\]\([^)\n]*\)|(?:https?:\/\/|www\.)\S+|\S+@\S+|[\p{L}\d_-]+\.(?:\p{L}{2,4})(?![\p{L}])(?=[\s,;)]|$)/gu;
const mask = (t: string) => t.replace(MASK, (m) => {
  // "obra.Se" (falta el espacio) no es un archivo
  const ext = /\.(\p{L}+)$/u.exec(m);
  if (ext && !/[@/<>{}$`[\]]/.test(m) && !/^(pdf|docx?|xlsx?|csv|json|html?|jpe?g|png|svg|dwg|dxf|txt|zip|com|org|net|gov|py|ar|uy|es|io|css|js|kmz|kml|mpp|xml)$/i.test(ext[1])) return m;
  return ' '.repeat(m.length);
});

const WORD = /(?<![\p{L}\p{M}\d@/])[\p{L}\p{M}]{3,}(?![\p{L}\p{M}\d@/])/gu;
const DUP = /(?<![\p{L}\p{M}\d])([\p{L}\p{M}]{2,})[ \t\u00a0]+(\1)(?![\p{L}\p{M}\d])/giu;

export interface Token { word: string; index: number; /** Mayúscula en medio de la oración o sigla: puede ser un nombre propio */ proper: boolean }

export function tokenize(text: string): Token[] {
  const t = mask(text);
  const mixed = /\p{Ll}/u.test(t);
  const out: Token[] = [];
  for (const m of t.matchAll(WORD)) {
    const word = m[0];
    const upper = word === word.toUpperCase();
    if (upper && word.length <= 4) continue; // siglas: LPN, MOPC
    const start = /(?:^|[.!?:;\n|•*#>«"“(¿¡–—-])[\s*#_]*$/u.test(t.slice(Math.max(0, m.index - 12), m.index));
    const proper = upper ? mixed : /^\p{Lu}/u.test(word) && !start;
    out.push({ word, index: m.index, proper });
  }
  return out;
}

/** Palabras repetidas seguidas: "de de" */
export function findRepeats(text: string): { index: number; length: number; word: string }[] {
  return [...mask(text).matchAll(DUP)]
    .filter((m) => m[2] === m[2].toLowerCase())
    .map((m) => ({ index: m.index, length: m[0].length, word: m[1] }));
}

/** La corrección con las mayúsculas del original */
const likeCase = (from: string, to: string) => {
  if (from.length > 1 && from === from.toUpperCase()) return to.toUpperCase();
  return /^\p{Lu}/u.test(from) ? to.charAt(0).toUpperCase() + to.slice(1) : to;
};

export function replaceWord(text: string, word: string, to: string): string {
  let out = text;
  for (const t of tokenize(text).reverse()) {
    if (t.word.toLowerCase() !== word) continue;
    out = out.slice(0, t.index) + likeCase(t.word, to) + out.slice(t.index + t.word.length);
  }
  return out;
}

export function removeRepeat(text: string, word: string): string {
  let out = text;
  for (const r of findRepeats(text).reverse()) {
    if (r.word.toLowerCase() === word) out = out.slice(0, r.index) + r.word + out.slice(r.index + r.length);
  }
  return out;
}

export const stripAccents = (w: string) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
