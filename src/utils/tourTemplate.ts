import type { BlockConfig, MarkupItem, ProjectData } from '../types';
import type { ReportTemplate } from './templateManager';
import { DEFAULT_PENDINGS, DEFAULT_PROJECT_DATA, DEFAULT_RUBRICS } from './defaultData';
import { exampleTasks } from './gantt';

/* =====================================================================
   Guía del programa: un informe de verdad que explica cada módulo usando
   el módulo mismo. Es lo que se ve la primera vez que se abre la web y
   queda siempre a mano en la ventana de bienvenida ("Nuevo").
   Al agregar una función al programa, sumarla acá.
   ===================================================================== */

export const TOUR_ID = 'builtin-guia';

const blk = (id: string, type: BlockConfig['type'], title: string, extra: Partial<BlockConfig> = {}): BlockConfig =>
  ({ id: `guia-${id}`, type, title, pageIndex: 0, enabled: true, order: 0, ...extra });
/** Explicación que va antes de un módulo de muestra (sin barra de título propia) */
const say = (id: string, textContent: string, extra: Partial<BlockConfig> = {}) => blk(id, 'text', 'Explicación', { showTitle: false, textContent, ...extra });
/** Capítulo: título grande dentro del texto (entra en el índice sin número; los módulos sí van numerados) */
const chapter = (id: string, title: string, textContent: string) => blk(id, 'text', title, { showTitle: false, textContent: `# ${title}\n${textContent}`, forceNewPage: true });

/* ---------- Dibujos de muestra (propios: se ven sin conexión) ---------- */

const svg = (w: number, h: number, body: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}`;

const WALL = `
<rect width="1200" height="750" fill="#cfe3ee"/><rect y="610" width="1200" height="140" fill="#a89a86"/>
<rect x="90" y="110" width="1020" height="510" fill="#e6ddcf"/><rect x="90" y="110" width="1020" height="46" fill="#b9b2a6"/>
<rect x="90" y="156" width="54" height="464" fill="#c9c2b6"/><rect x="1056" y="156" width="54" height="464" fill="#c9c2b6"/>
<rect x="250" y="250" width="230" height="200" fill="#6f8fa3" stroke="#fff" stroke-width="14"/><path d="M365 250v200M250 350h230" stroke="#fff" stroke-width="8"/>
<rect x="800" y="290" width="160" height="330" fill="#7a5a3f" stroke="#5e432d" stroke-width="10"/><circle cx="935" cy="460" r="8" fill="#e5c15d"/>
<path d="M480 450l38 34-12 30 46 34-8 28 40 40" fill="none" stroke="#4a4239" stroke-width="6" stroke-linejoin="round"/>`;

const COLUMNS = `
<rect width="1200" height="750" fill="#dbe7ee"/><rect y="600" width="1200" height="150" fill="#b59f80"/>
<rect x="120" y="130" width="960" height="70" fill="#9aa3aa"/>
${[170, 420, 670, 920].map((x) => `<rect x="${x}" y="200" width="86" height="400" fill="#aeb6bc"/><rect x="${x + 58}" y="200" width="28" height="400" fill="#98a1a8"/><rect x="${x - 26}" y="586" width="138" height="34" fill="#8b949b"/>`).join('')}
<path d="M120 130V60M200 130V50M280 130V62M360 130V50M440 130V60M520 130V48M600 130V60M680 130V50M760 130V62M840 130V50M920 130V60M1000 130V50M1080 130V60" stroke="#7b4a2e" stroke-width="7"/>`;

/* Las fotos anotadas se guardan con las marcas ya dibujadas + el original + las marcas editables:
   acá es igual, con el mismo dibujo a mano en SVG */
const WALL_MARKS = `<g fill="none" stroke="#ef4444" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="548" cy="535" rx="92" ry="112"/><path d="M745 372L640 470M646 432L638 472L678 466"/></g>
<rect x="662" y="296" width="176" height="66" rx="10" fill="#172033" fill-opacity=".88"/><text x="750" y="344" font-family="Arial,sans-serif" font-size="42" font-weight="700" fill="#facc15" text-anchor="middle">Fisura</text>`;
const COLUMNS_MARKS = `<g stroke="#facc15" stroke-width="8" stroke-linecap="round"><path d="M213 560H463M213 538V582M463 538V582"/></g>
<rect x="258" y="484" width="160" height="56" rx="8" fill="#172033" fill-opacity=".88"/><text x="338" y="525" font-family="Arial,sans-serif" font-size="36" font-weight="700" fill="#facc15" text-anchor="middle">4,20 m</text>
${[[213, 1], [463, 2]].map(([x, n]) => `<circle cx="${x}" cy="330" r="36" fill="#ef4444" stroke="#fff" stroke-width="6"/><text x="${x}" y="344" font-family="Arial,sans-serif" font-size="40" font-weight="800" fill="#fff" text-anchor="middle">${n}</text>`).join('')}`;

const PLAN = svg(1200, 620, `
<rect width="1200" height="620" fill="#fff"/><g fill="none" stroke="#22303a" stroke-width="12"><path d="M90 80H1110V540H90Z"/><path d="M480 80V330M480 430V540M480 300H760M860 300H1110M760 300V540" /></g>
<g fill="none" stroke="#7d8b95" stroke-width="3"><path d="M480 330A100 100 0 0 1 380 430H480M760 300A100 100 0 0 1 860 400V300"/><path d="M200 74V86M380 74V86M850 74V86M1010 74V86" stroke="#22303a" stroke-width="16"/></g>
<g font-family="Arial,sans-serif" fill="#22303a" text-anchor="middle"><g font-size="30" font-weight="700"><text x="280" y="300">SALA DE REUNIONES</text><text x="620" y="190">DEPÓSITO</text><text x="930" y="190">OFICINA</text><text x="620" y="430">HALL</text><text x="930" y="440">SANITARIOS</text></g>
<g font-size="17"><text x="280" y="330">24,60 m² · piso cerámico</text><text x="620" y="218">9,80 m²</text><text x="930" y="218">12,40 m²</text><text x="620" y="458">11,20 m²</text><text x="930" y="468">8,90 m² · bajada Ø 110</text></g></g>
<g stroke="#7d8b95" stroke-width="2" font-family="Arial,sans-serif"><path d="M90 585H1110M90 573V597M480 573V597M760 573V597M1110 573V597"/><g stroke="none" fill="#22303a" font-size="19" text-anchor="middle"><text x="285" y="578">6,00</text><text x="620" y="578">4,30</text><text x="935" y="578">5,40</text></g></g>`);

const mk = (id: string, kind: MarkupItem['kind'], x1: number, y1: number, x2: number, y2: number, extra: Partial<MarkupItem> = {}): MarkupItem =>
  ({ id: `guia-m-${id}`, kind, x1, y1, x2, y2, color: '#ef4444', width: 4, ...extra });

const chartRows = (rows: [string, ...number[]][]) => rows.map(([label, ...v], i) => ({ id: `r${i}`, label, values: Object.fromEntries(v.map((x, k) => [`s${k}`, x])) }));
const chartSeries = (...names: string[]) => names.map((name, i) => ({ id: `s${i}`, name }));

const STEPS_SVG = `<svg viewBox="0 0 640 96" width="100%" font-family="inherit">
${[['1', 'Elegí', 'una plantilla'], ['2', 'Completá', 'con doble clic'], ['3', 'Exportá', 'en PDF']].map(([n, a, b], i) => `
  <g transform="translate(${i * 216} 6)">
    <rect width="208" height="84" rx="12" fill="var(--rp-row-group, #f1f5f9)" stroke="var(--rp-line, #cbd5e1)"/>
    <circle cx="38" cy="42" r="20" fill="var(--rp-primary, #0b455b)"/>
    <text x="38" y="49" font-size="20" font-weight="800" fill="#fff" text-anchor="middle">${n}</text>
    <text x="70" y="39" font-size="17" font-weight="800" fill="var(--rp-text, #172033)">${a}</text>
    <text x="70" y="59" font-size="13" fill="var(--rp-text, #172033)">${b}</text>
  </g>`).join('')}
</svg>`;

function blocks(): BlockConfig[] {
  const list: BlockConfig[] = [
    blk('cover', 'cover', 'Portada', {
      showTitle: false, coverLayout: 'classic', coverKicker: 'Guía de inicio', coverTitle: 'Generador de Reportes',
      coverSubtitle: 'Un informe que explica el programa usando sus propios módulos',
      coverMeta: [
        { id: 'm1', label: 'Para qué sirve', value: 'Informes de obra, actas, memorandos, carteles y más' },
        { id: 'm2', label: 'Dónde funciona', value: 'En el navegador, sin instalar nada' },
        { id: 'm3', label: 'Cómo se entrega', value: 'PDF, impresión o archivo HTML' },
      ],
      coverNote: 'Los datos de esta guía son inventados. Podés tocar y cambiar todo: es un informe común.',
    }),

    /* ---- Inicio ---- */
    blk('toc', 'toc', 'Qué hay en esta guía', { forceNewPage: true }),

    chapter('start', 'Primeros pasos', `Todo lo que ves en estas hojas se hizo con el programa. **Hacé doble clic en cualquier parte** para ver cómo está armada: abajo aparece un panel con sus opciones.`),
    blk('steps', 'html', 'Tres pasos', { showTitle: false, htmlCode: STEPS_SVG, htmlPrefix: '' }),
    say('how', `| Si querés… | Hacé esto |
|---|---|
| Empezar un informe | Botón **Nuevo**: elegís una plantilla con miniatura |
| Cambiar algo | **Doble clic** sobre el módulo; **Listo** para terminar |
| Volver atrás | **Ctrl+Z** deshace y **Ctrl+Y** rehace, en cualquier módulo |
| Agregar un módulo | Pasá el mouse entre dos módulos y tocá **+ Insertar bloque aquí** |
| Poner dos módulos lado a lado | Pasá el mouse por el costado de un módulo y tocá el **+** |
| Cambiar el orden | Panel **Editar**, arrastrando los módulos de la lista |
| Empezar en otra hoja | **Hoja nueva**, en el panel del módulo |
| Volver a esta guía | Botón **Nuevo** → **Guía del programa** |`),
    blk('spell', 'observations', 'Ortografía', { showTitle: false, obsStyle: 'info', obsLabel: 'Revisá la ortografía',
      obsNotes: 'El botón **Ortografía** revisa todo el informe: subraya en la hoja las palabras dudosas y las corregís con un clic desde el panel.' }),
    blk('save', 'observations', 'Guardar', { showTitle: false, obsStyle: 'warning', obsLabel: 'Guardá tu trabajo',
      obsNotes: 'El informe no se guarda solo. Antes de cerrar la página usá el botón del **disquete**: descarga un archivo .json con todo, que después abrís con el botón de la **carpeta**.' }),
    blk('pages', 'observations', 'Hojas', { showTitle: false, obsStyle: 'info', obsLabel: 'Las hojas se acomodan solas',
      obsNotes: 'Cuando algo no entra, sigue en la hoja siguiente: las tablas repiten su encabezado, los textos se cortan entre párrafos y los números de hoja, figuras y el índice se actualizan.' }),

    /* ---- Contrato y avance ---- */
    chapter('c-contract', 'Contrato y avance', 'Los datos del contrato se cargan una vez en **Datos generales**, dentro del panel **Editar**, y se repiten donde haga falta. El plazo se calcula con las fechas; los indicadores también pueden escribirse a mano o salir de una fórmula.'),
    blk('metrics', 'contract_metrics', 'Contrato e indicadores', { showTitle: false }),
    blk('rubrics', 'situation', 'Rubros de obra', { rubricsItems: DEFAULT_RUBRICS.slice(0, 8) }),
    say('rubrics-tip', 'Los rubros se pueden **pegar desde Excel** o importar de un CSV, aunque el número venga pegado al nombre («3.1 Techo»). Si la planilla trae el peso de cada rubro, los promedios se ponderan. Las filas se arrastran, se seleccionan en grupo y se duplican; así funcionan todas las tablas del programa. En **Columnas** elegís cuáles se ven.'),
    blk('pending', 'pending', 'Pendencias', { pendingsItems: DEFAULT_PENDINGS }),

    /* ---- Planificación ---- */
    chapter('c-plan', 'Curva S y cronograma', 'La Curva S compara lo programado con lo ejecutado. Acepta meses iguales para las dos series, o fechas distintas para cada una. En **Datos** pegás tu planilla, y la **Guía IA** te da un texto para que una inteligencia artificial la deje en el formato correcto.'),
    blk('scurve', 'scurve', 'Curva S', { showTable: false }),
    say('gantt-tip', 'El cronograma muestra el avance de cada tarea, los hitos y la línea de la fecha del informe. También puede marcar la **ruta crítica** y armarse a partir de los rubros.'),
    blk('gantt', 'gantt', 'Cronograma', { ganttTasks: exampleTasks().filter((t) => !['Contra incendio y señales débiles', 'Restauración arquitectónica', 'Demoliciones internas'].includes(t.name)), ganttScale: 'month', ganttShowToday: true, ganttShowProgress: true, ganttCaption: 'Cronograma de ejemplo', ganttPrefix: 'Figura' }),

    /* ---- Gráficos ---- */
    chapter('c-charts', 'Gráficos', 'Una sola tabla alimenta **doce tipos de gráfico**: barras horizontales y verticales, líneas, áreas, barras + línea, torta, toroide, Pareto, cascada, medidor, anillos y radar. Cambiás de tipo con un clic, sin volver a cargar nada. Estos son algunos:'),
    blk('combo', 'chart', 'Barras + línea', { chartKind: 'combo', chartUnit: '%', chartHeightMm: 58, chartSeries: chartSeries('Avance del mes'), chartCaption: 'El acumulado se calcula solo', chartPrefix: 'Figura',
      chartRows: chartRows([['Octubre', 8], ['Noviembre', 14], ['Diciembre', 11], ['Enero', 19], ['Febrero', 23], ['Marzo', 25]]) }),
    blk('pareto', 'chart', 'Pareto', { chartKind: 'pareto', chartUnit: 'días', chartHeightMm: 58, chartSeries: chartSeries('Días perdidos'), chartCaption: 'Qué causas explican los atrasos', chartPrefix: 'Figura',
      chartRows: chartRows([['Lluvia', 21], ['Materiales', 13], ['Permisos', 6], ['Equipos', 3], ['Otros', 2]]) }),
    blk('donut', 'chart', 'Toroide', { rowWith: 'guia-pareto', chartKind: 'donut', chartUnit: '%', chartHeightMm: 58, chartSeries: chartSeries('Costo'), chartCaption: 'Cómo se reparte un total', chartPrefix: 'Figura',
      chartRows: chartRows([['Mano de obra', 38], ['Materiales', 41], ['Equipos', 14], ['Gastos', 7]]) }),
    blk('water', 'chart', 'Cascada', { chartKind: 'waterfall', chartUnit: 'millones', chartHeightMm: 58, chartTotalLabel: 'Actual', chartSeries: chartSeries('Monto'), chartCaption: 'Del contrato original al actual', chartPrefix: 'Figura',
      chartRows: chartRows([['Original', 18500], ['Adenda 1', 2300], ['Descuentos', -900]]) }),
    blk('radar', 'chart', 'Radar', { rowWith: 'guia-water', chartKind: 'radar', chartHeightMm: 58, chartSeries: chartSeries('Visita 1', 'Visita 2'), chartCaption: 'Calificación por criterios', chartPrefix: 'Figura',
      chartRows: chartRows([['Seguridad', 6, 8], ['Orden', 5, 9], ['Calidad', 7, 8], ['Plazo', 4, 6], ['Papeles', 8, 9]]) }),
    blk('gauges', 'chart', 'Medidores', { chartKind: 'gauge', chartUnit: '%', chartTarget: 60, chartTargetMode: 'min', chartHeightMm: 44, chartSeries: chartSeries('Avance'), chartCaption: 'Lo que no llega al mínimo sale rayado', chartPrefix: 'Figura',
      chartRows: chartRows([['Estructura', 78], ['Instalaciones', 42], ['Terminaciones', 64]]) }),
    blk('rings', 'chart', 'Anillos', { chartKind: 'rings', chartUnit: '%', chartHeightMm: 36, chartHighlight: 'guia-ring-3', chartSeries: chartSeries('Valor'), chartCaption: 'Indicadores de un vistazo, con uno destacado', chartPrefix: 'Figura',
      chartRows: chartRows([['Plazo transcurrido', 27.8], ['Avance financiero', 12.1], ['Avance físico', 14.6]]).map((r, i) => ({ ...r, id: `guia-ring-${i + 1}` })) }),

    /* ---- Imágenes ---- */
    chapter('c-photos', 'Fotos, planos y mapas', 'Cargá varias fotos juntas: se numeran, se ordenan por nombre de archivo y se reparten en 1 a 4 columnas. Con **Anotar** les ponés flechas, cotas, textos, marcadores y un pixelado para tapar caras o patentes. Las marcas se pueden volver a editar.'),
    blk('photos', 'photos', 'Fotos anotadas', { photoColumns: 2, photoHeightMm: 46, photoPrefix: 'Foto', photos: [
      { id: 'guia-ph-1', src: svg(1200, 750, WALL + WALL_MARKS), originalSrc: svg(1200, 750, WALL), caption: 'Fisura señalada con elipse, flecha y texto.', markup: [
        mk('e', 'ellipse', 0.38, 0.565, 0.533, 0.862), mk('a', 'arrow', 0.62, 0.496, 0.533, 0.626), mk('t', 'text', 0.555, 0.4, 0.555, 0.4, { text: 'Fisura', color: '#facc15', fontSize: 30, textBg: true }),
      ] },
      { id: 'guia-ph-2', src: svg(1200, 750, COLUMNS + COLUMNS_MARKS), originalSrc: svg(1200, 750, COLUMNS), caption: 'Columnas con cota y marcadores numerados.', markup: [
        mk('d', 'dim', 0.177, 0.747, 0.386, 0.747, { color: '#facc15', width: 3, fontSize: 26, text: '4,20 m' }), mk('n1', 'marker', 0.177, 0.44, 0.177, 0.44, { num: 1, fontSize: 30 }), mk('n2', 'marker', 0.386, 0.44, 0.386, 0.44, { num: 2, fontSize: 30 }),
      ] },
    ] }),
    say('doc-tip', 'Los **planos y documentos** se insertan desde un PDF o una imagen, enteros o recortados. La **lupa** amplía un detalle sin perder de vista el conjunto.'),
    blk('doc', 'document', 'Planos y documentos', { docMaxHeightMm: 56, docPrefix: 'Plano', docShowCaption: true, docItems: [
      { id: 'guia-doc-1', kind: 'image', src: PLAN, pageW: 1200, pageH: 620, caption: 'Planta de ejemplo con un detalle ampliado', markup: [
        mk('z', 'magnifier', 0.7, 0.65, 0.85, 0.79, { width: 3, magnifier: { calloutX: 0.09, calloutY: 0.565, shape: 'rect', zoom: 2, guide: true } }),
      ] },
    ] }),
    say('map-tip', 'El **mapa** ubica la obra con coordenadas UTM o latitud y longitud, en vista de calles, satélite o topográfica. Necesita conexión a internet.'),
    blk('map', 'map', 'Mapa de ubicación', { mapCoordMode: 'geo', mapEast: '-57,5759', mapNorth: '-25,2637', mapZoom: 15, mapHeightMm: 46, mapLabel: 'Obra', mapShowCoords: true, mapShowScale: true, mapShowNorth: true, mapCaption: 'Ubicación de ejemplo', mapPrefix: 'Figura' }),

    /* ---- Textos ---- */
    chapter('c-text', 'Textos, fórmulas y diagramas', `El texto acepta **negrita**, *cursiva*, ++subrayado++, ==resaltado== en =={!verde} varios== =={!celeste} colores==, <color=rojo>letras de color</color>, títulos, listas, citas y tablas. Podés pegar directamente la respuesta de una inteligencia artificial: el formato se conserva.

- **Fórmulas:** la resistencia a compresión es $f_c = \\frac{P}{A}$, y también pueden ir centradas:

$$ M_{max} = \\frac{q \\cdot L^2}{8} $$

- **Citas que se renumeran solas:** «ver [[ref:guia-ph-1]]» o «según la [[ref:guia-pareto]]». Si movés los módulos, el número cambia.
- **Fichas y recuadros:** marcá unas palabras como =={!atencion} atención==, =={!ok} conforme== o =={!critico} crítico==, o encerrá párrafos enteros en un recuadro.
- **Datos del informe:** escribí **@** para insertar la obra, el contrato o la fecha. Por ejemplo, la fecha de este informe es {fecha}. También podés crear tus propios campos.`),
    blk('diagram', 'diagram', 'Diagrama', { diagramCode: 'flowchart LR\n  A[Contratista presenta] --> B{Fiscalización revisa}\n  B -- Aprueba --> C[Certificado]\n  B -- Observa --> A', diagramCaption: 'Se escribe en texto y se dibuja solo', diagramPrefix: 'Figura', diagramMaxHeightMm: 60 }),
    say('html-tip', 'Si necesitás algo que no está, el módulo **HTML / SVG** muestra cualquier dibujo que le pidas a una inteligencia artificial. Los tres pasos del principio de esta guía están hechos así.'),

    /* ---- Control ---- */
    chapter('c-control', 'Clima, ensayos y firmas', 'Módulos para el seguimiento diario y el cierre del informe. El **clima** puede traer la lluvia y las condiciones de cada día según la ubicación de la obra.'),
    blk('weather', 'weather', 'Clima de la semana', { weatherMode: 'week' }),
    blk('specs', 'specs', 'Especificaciones y ensayos', { specsItems: [
      { id: 'e1', item: '1', description: 'Resistencia del hormigón', specification: 'H-25 a 28 días', resultOrStatus: 'Conforme', notes: '27,4 MPa' },
      { id: 'e2', item: '2', description: 'Compactación de subrasante', specification: '≥ 95 % Proctor', resultOrStatus: 'Observado', notes: 'Repetir en un punto' },
      { id: 'e3', item: '3', description: 'Recubrimiento de armaduras', specification: '≥ 3 cm', resultOrStatus: 'No conforme', notes: 'Corregir separadores' },
    ] }),
    blk('obs', 'observations', 'Observaciones y avisos', { obsStyle: 'success', obsLabel: 'Ocho estilos', obsNotes: 'Nota, cita, código, lista, información, advertencia, crítico y conforme, como este.' }),
    blk('sign', 'signatures', 'Firmas', { signaturesItems: [
      { id: 'f1', roleTitle: 'Contratista', name: 'Nombre y apellido' }, { id: 'f2', roleTitle: 'Fiscalización', name: 'Nombre y apellido' }, { id: 'f3', roleTitle: 'Dirección de obra', name: 'Nombre y apellido' },
    ] }),

    /* ---- Estilo y entrega ---- */
    chapter('c-style', 'Estilo, plantillas y entrega', `
### Tema
El botón **Tema** cambia colores, fuentes, forma, logo y marca de agua de todo el informe a la vez. Hay temas muy distintos entre sí, podés guardar los tuyos y, en **Avanzado**, escribir reglas propias o pedírselas a una inteligencia artificial.

### Hoja
En **Tema → Hoja** elegís A4, Carta, Oficio, A3 o una medida propia, vertical u horizontal, y los márgenes. Los módulos se reacomodan.

### Plantillas
En **Plantillas** guardás un informe como modelo para volver a usarlo. Queda en este navegador; para llevarlo a otra computadora, descargalo como archivo. Al volver a entrar se abre la última plantilla que usaste.

### Entrega
| Opción | Cuándo conviene |
|---|---|
| **PDF del programa** | Sale igual en cualquier equipo, y el texto se puede buscar |
| **Impresión del sistema** | Para mandar directo a la impresora |
| **Vista para compartir** | Para guardar el PDF desde un iPhone o iPad |
| **HTML** | Un archivo que se abre en cualquier navegador |

Al exportar elegís la **calidad de las fotos**: la recomendada baja el peso para poder mandarlo por correo, sin tocar el informe original.`),
    blk('end', 'observations', 'Para empezar', { showTitle: false, obsStyle: 'info', obsLabel: 'Ahora te toca', obsNotes: 'Tocá **Nuevo** y elegí una plantilla. Si querés ver un informe de obra ya completo, tocá **Ejemplo**.' }),
    blk('footer', 'footer', 'Pie de página', { showTitle: false }),
  ];
  return list.map((b, i) => ({ ...b, order: i }));
}

export function getTourTemplate(): ReportTemplate {
  const projectData: ProjectData = {
    ...DEFAULT_PROJECT_DATA,
    director: 'GUÍA DE INICIO',
    project: 'GENERADOR DE REPORTES',
    reportTitle: 'TODO LO QUE PODÉS HACER',
    // Fecha fija: así el plazo y el cronograma de muestra siempre quedan a mitad de camino
    reportDate: '2026-12-11',
    footerLeft: 'Generador de Reportes',
    footerRight: 'Guía de inicio · datos de ejemplo',
  };
  return {
    id: TOUR_ID,
    name: 'Guía del programa',
    category: 'Guía',
    description: 'Un informe que muestra y explica cada módulo: gráficos, fotos anotadas, planos, cronograma, textos, temas y PDF.',
    isBuiltIn: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    data: {
      projectData, rubrics: DEFAULT_RUBRICS, pendings: DEFAULT_PENDINGS, photos: [],
      observations: { notes: '', showSignatures: false, directorSignTitle: '', directorSignName: '', supervisorSignTitle: '', supervisorSignName: '', contractorSignTitle: '', contractorSignName: '' },
      blocks: blocks(), photoColumns: 2, photoHeightMm: 52,
    },
  };
}
