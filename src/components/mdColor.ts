/* =====================================================================
   Colores del texto (Markdown extendido, ver RichText):

     ==resaltado==                          amarillo (el de siempre)
     =={!verde} resaltado==                 otro color de la lista
     =={!#ffd0e0} resaltado==               un color propio
     <color=rojo>texto</color>              color de letra; también <color=#0a7d4b>
   ===================================================================== */

export type PaintKind = 'mark' | 'color';
export interface MdColor { key: string; label: string; value: string }

/** Fondos claros: se leen bien con letra oscura, también impresos */
export const MARK_COLORS: MdColor[] = [
  { key: 'amarillo', label: 'Amarillo', value: '#fde68a' },
  { key: 'naranja', label: 'Naranja', value: '#fed7aa' },
  { key: 'rojo', label: 'Rojo', value: '#fecaca' },
  { key: 'rosa', label: 'Rosa', value: '#fbcfe8' },
  { key: 'violeta', label: 'Violeta', value: '#ddd6fe' },
  { key: 'celeste', label: 'Celeste', value: '#bae6fd' },
  { key: 'verde', label: 'Verde', value: '#bbf7d0' },
  { key: 'gris', label: 'Gris', value: '#e2e8f0' },
];
/** Tonos oscuros: contrastan con la hoja blanca. "tema" sigue al color principal del informe */
export const TEXT_COLORS: MdColor[] = [
  { key: 'tema', label: 'Color del tema', value: 'var(--rp-primary, #0b455b)' },
  { key: 'rojo', label: 'Rojo', value: '#c62828' },
  { key: 'naranja', label: 'Naranja', value: '#c2570c' },
  { key: 'mostaza', label: 'Mostaza', value: '#a16207' },
  { key: 'verde', label: 'Verde', value: '#15803d' },
  { key: 'celeste', label: 'Celeste', value: '#0284c7' },
  { key: 'azul', label: 'Azul', value: '#1d4ed8' },
  { key: 'violeta', label: 'Violeta', value: '#7c3aed' },
  { key: 'rosa', label: 'Rosa', value: '#be185d' },
  { key: 'gris', label: 'Gris', value: '#64748b' },
];
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const ALIAS: Record<string, string> = { red: 'rojo', orange: 'naranja', yellow: 'amarillo', green: 'verde', blue: 'azul', purple: 'violeta', pink: 'rosa', gray: 'gris', grey: 'gris', morado: 'violeta' };

/** Clave o #hex → color de CSS; undefined si no se conoce */
export function colorOf(kind: PaintKind, key: string | undefined): string | undefined {
  const k = (key || '').toLowerCase();
  if (HEX.test(k)) return k;
  const n = ALIAS[k] ?? k;
  const list = kind === 'mark' ? MARK_COLORS : TEXT_COLORS;
  return (list.find((c) => c.key === n) ?? (n === 'azul' ? MARK_COLORS.find((c) => c.key === 'celeste') : n === 'amarillo' ? TEXT_COLORS.find((c) => c.key === 'mostaza') : undefined))?.value;
}

/** "{!verde} texto" → color de resaltado y su texto */
export function splitMarkColor(v: string): { key: string; text: string } | null {
  const m = /^\{!(#?[\p{L}\d]+)\}\s*(?=\S)/u.exec(v);
  return m && colorOf('mark', m[1]) ? { key: m[1].toLowerCase(), text: v.slice(m[0].length) } : null;
}
export const openOf = (kind: PaintKind, key: string) => (kind === 'color' ? `<color=${key}>` : key === 'amarillo' ? '==' : `=={!${key}} `);
export const closeOf = (kind: PaintKind) => (kind === 'color' ? '</color>' : '==');
/** Saca las marcas de color y de ficha de un texto (índice, vistas previas) */
export const stripColorMarks = (t: string) => t.replace(/\{!#?[\p{L}\d]+\}\s*/gu, '').replace(/<\/?color(=[^>]*)?>/g, '');

/* ---------- Aplicar en la vista con formato ---------- */

const SEL = { mark: 'mark', color: 'span[data-color]' } as const;
const elOf = (n: Node) => (n.nodeType === 1 ? (n as HTMLElement) : n.parentElement) as HTMLElement;
const blockOf = (n: Node, root: HTMLElement) => (elOf(n).closest('p,li,td,th,h1,h2,h3,h4,h5,h6,blockquote,div') as HTMLElement) ?? root;
const isEmpty = (n: Node) => !(n.textContent || '').trim() && !(n.nodeType === 1 && (n as Element).querySelector('svg,img,br,[data-md-raw]'));

function shell(kind: PaintKind, key: string): HTMLElement {
  const el = document.createElement(kind === 'mark' ? 'mark' : 'span');
  const css = colorOf(kind, key) ?? '';
  if (kind === 'mark') { el.className = 'rp-md-mark'; if (key !== 'amarillo') { el.dataset.color = key; el.style.background = css; } }
  else { el.className = 'rp-md-color'; el.dataset.color = key; el.style.color = css; }
  return el;
}
const unwrap = (el: Element) => { el.querySelector(':scope > svg')?.remove(); el.replaceWith(...Array.from(el.childNodes)); };

function selectText(root: HTMLElement, from: number, to: number) {
  const r = document.createRange();
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let at = 0, open = false;
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const len = (n.nodeValue || '').length;
    if (!open && from < at + len) { r.setStart(n, from - at); open = true; }
    if (open && to <= at + len) { r.setEnd(n, to - at); break; }
    at += len;
  }
  const sel = getSelection(); sel?.removeAllRanges(); sel?.addRange(r);
}

/** Al pintar o despintar, una negrita (u otro tramo igual) puede quedar partida en dos: se vuelve a unir */
function joinTwins(block: HTMLElement, keep: Node[]) {
  block.querySelectorAll('strong,b,em,i,u,s,mark:not([data-tag]),span[data-color]').forEach((e) => {
    const el = e as HTMLElement;
    for (;;) {
      const gap = el.nextSibling?.nodeType === 3 && !(el.nextSibling.nodeValue || '').trim() ? el.nextSibling : null;
      const next = (gap ? gap.nextSibling : el.nextSibling) as HTMLElement | null;
      if (!next || next.nodeType !== 1 || next.nodeName !== el.nodeName || next.dataset.tag || next.dataset.color !== el.dataset.color || keep.includes(next)) return;
      if (gap) el.appendChild(gap);
      el.append(...Array.from(next.childNodes));
      next.remove();
    }
  });
}

/** Color que tiene el texto donde empieza la selección */
export function paintAt(range: Range, kind: PaintKind): string | undefined {
  const at = range.startContainer.nodeType === 3 && !range.collapsed && range.startOffset === (range.startContainer.nodeValue || '').length && range.startContainer.nextSibling
    ? range.startContainer.nextSibling : range.startContainer;
  const el = elOf(at).closest(SEL[kind]) as HTMLElement | null;
  if (!el || el.dataset.tag || !el.closest('.rp-md-editor')) return undefined;
  return el.dataset.color ?? 'amarillo';
}

/** Pinta la selección (letra o fondo) con `key`; null = sin color. Sin selección, toma la palabra del cursor. */
export function paint(root: HTMLElement, range: Range, kind: PaintKind, key: string | null) {
  const sel = getSelection();
  if (range.collapsed) {
    const own = elOf(range.startContainer).closest(SEL[kind]) as HTMLElement | null;
    const n = range.startContainer;
    if (own && root.contains(own) && !own.dataset.tag) range.selectNodeContents(own);
    else if (n.nodeType === 3) {
      const t = n.nodeValue || '';
      let a = range.startOffset, b = a;
      while (a > 0 && /[\p{L}\p{N}]/u.test(t[a - 1])) a--;
      while (b < t.length && /[\p{L}\p{N}]/u.test(t[b])) b++;
      range.setStart(n, a); range.setEnd(n, b);
    }
    if (range.collapsed) {
      if (!key) return;
      const el = shell(kind, key);
      el.textContent = 'texto';
      range.insertNode(el);
      if (!el.nextSibling?.textContent) el.after(document.createTextNode('\u00a0'));
      range.selectNodeContents(el);
      sel?.removeAllRanges(); sel?.addRange(range);
      return;
    }
  }

  // Textos seleccionados, juntados por párrafo, celda o ítem: el color nunca cruza de uno a otro
  const groups: { block: HTMLElement; first: Node; last: Node; a: number; b: number }[] = [];
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (!range.intersectsNode(n) || elOf(n).closest('pre,code,.rp-md-co-ic,.rp-md-check')) continue;
    const len = (n.nodeValue || '').length;
    let a = n === range.startContainer ? range.startOffset : 0, b = n === range.endContainer ? range.endOffset : len;
    const piece = elOf(n).closest('[data-md-raw]');
    if (!piece) {
      const t = (n.nodeValue || '').slice(a, b);
      if (!t) continue;
      if (!t.trim() && !(n as Text).parentElement?.closest('p,li,td,th,h1,h2,h3,h4,h5,h6')) continue;
    } else { a = 0; b = len; }
    const block = blockOf(piece ?? n, root), node = piece ?? n;
    const g = groups[groups.length - 1];
    if (g && g.block === block) { g.last = node; g.b = b; } else groups.push({ block, first: node, last: node, a, b });
  }

  const done: Node[] = [];
  for (const g of groups) {
    const r = document.createRange();
    if (g.first.nodeType === 3) r.setStart(g.first, g.a); else r.setStartBefore(g.first);
    if (g.last.nodeType === 3) r.setEnd(g.last, g.b); else r.setEndAfter(g.last);
    // Los espacios de las puntas quedan afuera
    if (g.first.nodeType === 3) { const t = (g.first.nodeValue || '').slice(g.a, g.first === g.last ? g.b : undefined); if (t.trim()) r.setStart(g.first, g.a + t.length - t.trimStart().length); }
    if (g.last.nodeType === 3) { const from = g.first === g.last ? r.startOffset : 0; const t = (g.last.nodeValue || '').slice(from, g.b); if (t.trim()) r.setEnd(g.last, from + t.trimEnd().length); }
    if (!r.toString().trim()) continue;
    // Una ficha no se parte: se toma entera (el resaltado la reemplaza, el color de letra va adentro o la rodea)
    const chip = (n: Node) => elOf(n).closest('mark[data-tag]');
    const c0 = chip(r.startContainer), c1 = chip(r.endContainer);
    if (kind === 'mark' || c0 !== c1) { if (c0) r.setStartBefore(c0); if (c1) r.setEndAfter(c1); }

    // Si está adentro de un tramo ya pintado, se corta ese tramo alrededor de la selección
    const outer = elOf(r.commonAncestorContainer).closest(SEL[kind]) as HTMLElement | null;
    let mid: DocumentFragment;
    let put: (n: Node) => void;
    if (outer && root.contains(outer)) {
      const tail = document.createRange();
      tail.setStart(r.endContainer, r.endOffset); tail.setEnd(outer, outer.childNodes.length);
      const rest = outer.cloneNode(false) as HTMLElement;
      rest.appendChild(tail.extractContents());
      const m = document.createRange();
      m.setStart(r.startContainer, r.startOffset); m.setEnd(outer, outer.childNodes.length);
      mid = m.extractContents();
      if (!isEmpty(rest)) outer.after(rest);
      put = (n) => { outer.after(n); if (isEmpty(outer)) outer.remove(); };
    } else {
      mid = r.extractContents();
      put = (n) => r.insertNode(n);
    }
    mid.querySelectorAll(SEL[kind]).forEach(unwrap);
    const kids = Array.from(mid.childNodes).filter((k) => k.nodeValue !== '');
    if (key) {
      const el = shell(kind, key);
      el.append(...kids);
      put(el);
      done.push(el);
    } else {
      const f = document.createDocumentFragment();
      f.append(...kids);
      put(f);
      done.push(...kids);
    }
    g.block.querySelectorAll('mark,span[data-color],strong,b,em,i,u,s').forEach((e) => { if (isEmpty(e) && !e.textContent) e.remove(); });
  }
  if (!done.length) return;
  if (!key) {
    // Al unir tramos se mueven los nodos: la selección se guarda por posición en el texto
    const out = document.createRange();
    out.setStart(root, 0); out.setEndBefore(done[0]);
    const from = out.toString().length;
    out.setEndAfter(done[done.length - 1]);
    const to = out.toString().length;
    groups.forEach((g) => joinTwins(g.block, []));
    selectText(root, from, to);
    return;
  }
  groups.forEach((g) => joinTwins(g.block, done));
  // Lugar para seguir escribiendo sin color después del tramo
  const end = done[done.length - 1];
  const after = document.createRange();
  after.selectNodeContents(blockOf(end.parentNode!, root)); after.setStartAfter(end);
  if (!after.toString() && !elOf(end.parentNode!).closest('mark,span[data-color]')) (end as Element).after(document.createTextNode('\u00a0'));
  const out = document.createRange();
  out.setStart(done[0], 0); out.setEnd(end, end.childNodes.length);
  sel?.removeAllRanges(); sel?.addRange(out);
}
