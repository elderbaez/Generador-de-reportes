import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, FileText, ClipboardPaste, Sparkles, Check, Upload, Download, Copy, AlertTriangle, Pencil } from 'lucide-react';
import type { SCurvePeriodItem, SCurvePoint } from '../../types';
import { downloadText, normalizeText } from '../../utils/csv';
import { fmtNum, newRowId } from '../table/NotionTable';
import { fmtDate, parsePeriodsText, parseSeriesText, periodsToCsv, seriesToCsv, toDays, type ParseOptions } from '../../utils/scurve';
import { SCURVE_AI_PROMPT, SCURVE_EXAMPLE_CSV } from '../../utils/scurveGuide';
import '../table/csv-import.css';
import './scurve-data-modal.css';

interface Props {
  planned: SCurvePoint[];
  actual: SCurvePoint[];
  /** Datos por período (Mes 1, Mes 2…) que tiene ahora el bloque */
  periods: SCurvePeriodItem[];
  /** Cómo está cargado ahora: define qué se ofrece editar como texto */
  mode: 'periods' | 'series';
  onApply: (planned: SCurvePoint[], actual: SCurvePoint[]) => void;
  /** La tabla no traía fechas: se carga por períodos */
  onApplyPeriods: (rows: SCurvePeriodItem[]) => void;
  onClose: () => void;
  initialTab?: 'datos' | 'guia';
}

type Apply = 'all' | 'actual' | 'planned';

const rangeOf = (pts: SCurvePoint[]) =>
  pts.length ? `${fmtDate(pts[0].date)} → ${fmtDate(pts[pts.length - 1].date)}` : '—';
const lastOf = (pts: SCurvePoint[]) => (pts.length ? `${pts[pts.length - 1].value.toFixed(1).replace('.', ',')} %` : '—');

/** Vista previa de las dos curvas, en miniatura. */
const Preview: React.FC<{ planned: SCurvePoint[]; actual: SCurvePoint[] }> = ({ planned, actual }) => {
  const all = [...planned, ...actual];
  if (!all.length) return null;
  const ts = all.map((p) => toDays(p.date));
  const t0 = Math.min(...ts), t1 = Math.max(...ts, t0 + 1);
  const W = 520, H = 110, P = 6;
  const path = (pts: SCurvePoint[]) =>
    pts.map((p, i) => `${i ? 'L' : 'M'}${(P + ((toDays(p.date) - t0) / (t1 - t0)) * (W - 2 * P)).toFixed(1)} ${(H - P - (Math.min(100, p.value) / 100) * (H - 2 * P)).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="scdm-prev" preserveAspectRatio="none">
      {[0, 50, 100].map((v) => <line key={v} x1={P} x2={W - P} y1={H - P - (v / 100) * (H - 2 * P)} y2={H - P - (v / 100) * (H - 2 * P)} stroke="#e2e8f0" strokeDasharray="3 3" />)}
      {planned.length > 0 && <path d={path(planned)} fill="none" stroke="#0b455b" strokeWidth="2" />}
      {actual.length > 0 && <path d={path(actual)} fill="none" stroke="#059669" strokeWidth="2.5" />}
    </svg>
  );
};

export const SCurveDataModal: React.FC<Props> = ({ planned, actual, periods, mode, onApplyPeriods, onApply, onClose, initialTab = 'datos' }) => {
  const [tab, setTab] = useState<'datos' | 'guia'>(initialTab);
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [accumulate, setAccumulate] = useState<NonNullable<ParseOptions['accumulate']>>('auto');
  const [scale, setScale] = useState<NonNullable<ParseOptions['scale']>>('auto');
  const [apply, setApply] = useState<Apply>('all');
  const [copied, setCopied] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [fileMsg, setFileMsg] = useState<string | null>(null);
  const hasSeries = planned.length > 0 || actual.length > 0;
  const hasCurrent = mode === 'series' ? hasSeries : periods.length > 0;

  // Primero se buscan fechas; si no hay, se lee como tabla por períodos
  const { parsed, per } = useMemo(() => {
    if (!text.trim()) return { parsed: null, per: null };
    const parsed = parseSeriesText(text, { accumulate, scale });
    return { parsed, per: parsed.layout === 'none' ? parsePeriodsText(text, { accumulate, scale }) : null };
  }, [text, accumulate, scale]);
  const nPlan = per ? per.rows.filter((r) => r.planned != null).length : parsed?.planned.length ?? 0;
  const nReal = per ? per.rows.filter((r) => r.actual != null).length : parsed?.actual.length ?? 0;
  // «Solo el Real / Programado» combina con lo que ya hay cargado de la misma forma
  const canMerge = per ? mode === 'periods' && periods.length > 0 : hasSeries;

  // Con la tabla pegada, se sugiere lo que corresponde: si solo trae el Real, se actualiza solo el Real
  useEffect(() => {
    if (!parsed) return;
    const hasReal = per ? periods.some((p) => p.actualPercent != null) : actual.length > 0;
    if (!canMerge) setApply('all');
    else if (nPlan === 0 && nReal > 0) setApply('actual');
    else if (nReal === 0 && nPlan > 0) setApply(hasReal ? 'planned' : 'all');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nPlan, nReal, canMerge]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  const loadFile = (file: File) => {
    setFileMsg(null);
    if (/\.(xlsx|xlsm|xls|ods)$/i.test(file.name)) {
      setFileMsg('Los archivos de Excel no se leen directo. En Excel seleccioná las columnas de fecha y avance, copialas (Ctrl+C) y pegalas aquí; o usá la Guía para IA.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      setText(typeof ev.target?.result === 'string' ? ev.target.result : '');
      setFileName(file.name);
    };
    reader.readAsText(file);
  };

  const canApply = (apply !== 'planned' && nReal > 0) || (apply !== 'actual' && nPlan > 0);

  const doApply = () => {
    if (!parsed || !canApply) return;
    if (per) {
      const rows = per.rows.map((r) => ({ ...r, key: normalizeText(r.period) }));
      if (apply === 'all') {
        onApplyPeriods(rows.map((r) => ({ id: newRowId('sc'), period: r.period, plannedPercent: r.planned ?? 0, plannedCumulative: 0, actualPercent: r.actual ?? undefined })));
      } else {
        // Se combina por nombre de período; si ninguno coincide, por orden
        const byName = periods.some((p) => rows.some((r) => r.key === normalizeText(p.period)));
        const used = new Set<number>();
        const merged = periods.map((p, i) => {
          const j = byName ? rows.findIndex((r) => r.key === normalizeText(p.period)) : i;
          const r = rows[j];
          if (!r) return p; // lo que la tabla no menciona queda como estaba
          used.add(j);
          return apply === 'actual' ? { ...p, actualPercent: r.actual ?? undefined } : { ...p, plannedPercent: r.planned ?? 0 };
        });
        const extra = rows.filter((r, j) => !used.has(j) && (apply === 'actual' ? r.actual : r.planned) != null)
          .map((r) => ({ id: newRowId('sc'), period: r.period, plannedPercent: apply === 'planned' ? r.planned ?? 0 : 0, plannedCumulative: 0, actualPercent: apply === 'actual' ? r.actual ?? undefined : undefined }));
        onApplyPeriods([...merged, ...extra]);
      }
      onClose();
      return;
    }
    if (apply === 'all') onApply(parsed.planned, parsed.actual);
    else if (apply === 'actual') onApply(planned, parsed.actual);
    else onApply(parsed.planned, actual);
    onClose();
  };

  const copyPrompt = async () => {
    try { await navigator.clipboard.writeText(SCURVE_AI_PROMPT); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch { setFileMsg('No pude copiar automáticamente: seleccioná el texto de la guía y copialo a mano.'); }
  };

  const layoutLabel = parsed?.layout === 'long' ? 'Formato largo (serie · fecha · valor)' : parsed?.layout === 'wide' ? 'Columnas de fecha y valor' : '';

  return createPortal(
    <div className="csvi-overlay no-print" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="csvi-modal scdm" role="dialog" aria-label="Datos de la Curva S">
        <div className="csvi-head">
          <div>
            <div className="csvi-eyebrow">Curva S</div>
            <h2>Datos del Programado y del Real</h2>
          </div>
          <button type="button" className="csvi-close" onClick={onClose} title="Cerrar (Esc)"><X /></button>
        </div>

        <div className="csvi-tabs">
          <button type="button" className={tab === 'datos' ? 'on' : ''} onClick={() => setTab('datos')}><ClipboardPaste /> Pegar o cargar datos</button>
          <button type="button" className={tab === 'guia' ? 'on' : ''} onClick={() => setTab('guia')}><Sparkles /> Guía para IA</button>
        </div>

        {tab === 'datos' ? (
          <div className="csvi-body">
            <div className="csvi-hint">
              Pegá tu tabla como esté: se reconoce sola. <b>Con fechas</b>, el Programado y el Real pueden tener fechas distintas
              (dd/mm/aaaa, aaaa-mm-dd o fechas de Excel). <b>Sin fechas</b>, alcanza con período + programado + real (Mes 1, Mes 2…).
              Acepta porcentajes 0–100 o fracciones 0–1, y avance acumulado o por período.
            </div>

            <label
              className={`csvi-drop${dragOver ? ' over' : ''}${fileName ? ' loaded' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files?.[0]; if (f) loadFile(f); }}
            >
              {fileName ? <FileText className="csvi-drop-ic" /> : <Upload className="csvi-drop-ic" />}
              <div>
                <b>{fileName ?? 'Arrastrá un archivo .csv o .txt'}</b>
                <span>{fileName ? 'clic para cambiarlo' : 'o hacé clic para elegirlo — o pegá la tabla abajo'}</span>
              </div>
              <input type="file" accept=".csv,.txt,.tsv,.xlsx,.xls,text/csv,text/plain" style={{ display: 'none' }}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) loadFile(f); e.target.value = ''; }} />
            </label>
            {fileMsg && <div className="scdm-warn"><AlertTriangle /> {fileMsg}</div>}

            <textarea
              className="csvi-paste scdm-text"
              placeholder={'Pegá aquí las celdas copiadas de Excel o Google Sheets, por ejemplo:\n\nCierre semanal\tAvance acumulado\t\tAvance real: fecha\tAvance real\n02/06/2025\t0%\t\t02/06/2025\t0%\n…'}
              value={text}
              onChange={(e) => { setText(e.target.value); setFileName(null); }}
              spellCheck={false}
            />
            <div className="scdm-row">
              {hasCurrent && (
                <button type="button" className="csvi-link" onClick={() => { setText(mode === 'series' ? seriesToCsv(planned, actual) : periodsToCsv(periods)); setFileName(null); }}>
                  <Pencil /> Cargar los datos actuales para editarlos como texto
                </button>
              )}
            </div>

            <div className="csvi-options">
              <label>
                <span>Los valores son</span>
                <select value={accumulate} onChange={(e) => setAccumulate(e.target.value as typeof accumulate)}>
                  <option value="auto">Auto · detectar acumulado o por período</option>
                  <option value="cumulative">Avance acumulado</option>
                  <option value="period">Avance por período (se suma)</option>
                </select>
              </label>
              <label>
                <span>Escala</span>
                <select value={scale} onChange={(e) => setScale(e.target.value as typeof scale)}>
                  <option value="auto">Auto · {parsed ? ((per ?? parsed).scaleUsed === 'fraction' ? 'fracción 0–1' : 'porcentaje 0–100') : '0–1 o 0–100'}</option>
                  <option value="percent">Porcentaje 0–100</option>
                  <option value="fraction">Fracción 0–1 (0,52 = 52 %)</option>
                </select>
              </label>
            </div>

            {per && (
              <div className="scdm-result">
                <div className="scdm-layout">Formato reconocido: <b>Tabla por períodos, sin fechas</b>{mode === 'series' && ' · el gráfico pasará a «Por períodos»'}</div>
                <div className="scdm-cards">
                  {([['plan', 'Programado', nPlan, 'planned'], ['real', 'Real', nReal, 'actual']] as const).map(([cls, label, count, key]) => (
                    <div key={cls} className={`scdm-card ${cls}`}>
                      <span>{label}</span>
                      <b>{count} períodos</b>
                      <small>{count ? `${per.rows[0].period} → ${per.rows.filter((r) => r[key] != null).at(-1)?.period} · suma ${fmtNum(per.rows.reduce((a, r) => a + (r[key] ?? 0), 0))} %` : '—'}</small>
                    </div>
                  ))}
                </div>
                {per.warnings.length > 0 && (
                  <ul className="scdm-warns">{per.warnings.map((w, i) => <li key={i}><AlertTriangle /> {w}</li>)}</ul>
                )}
              </div>
            )}
            {parsed && !per && (
              <div className="scdm-result">
                {layoutLabel && <div className="scdm-layout">Formato reconocido: <b>{layoutLabel}</b>{mode === 'periods' && ' · el gráfico pasará a «Por fechas»'}</div>}
                <div className="scdm-cards">
                  <div className="scdm-card plan">
                    <span>Programado</span>
                    <b>{parsed.planned.length} puntos</b>
                    <small>{rangeOf(parsed.planned)} · llega a {lastOf(parsed.planned)}</small>
                  </div>
                  <div className="scdm-card real">
                    <span>Real</span>
                    <b>{parsed.actual.length} puntos</b>
                    <small>{rangeOf(parsed.actual)} · llega a {lastOf(parsed.actual)}</small>
                  </div>
                </div>
                <Preview planned={parsed.planned} actual={parsed.actual} />
                {parsed.warnings.length > 0 && (
                  <ul className="scdm-warns">{parsed.warnings.map((w, i) => <li key={i}><AlertTriangle /> {w}</li>)}</ul>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="csvi-body scdm-guide">
            <div className="csvi-hint">
              ¿Tu planilla tiene otro formato o muchas columnas? Pasásela a una IA con estas instrucciones y te devolverá un CSV listo para pegar.
              Funciona con ChatGPT, Claude, Gemini u otras.
            </div>
            <ol className="scdm-steps">
              <li><b>Copiá las instrucciones</b> con el botón de abajo.</li>
              <li>Pegalas en la IA y <b>adjuntá tu planilla</b> (o pegá sus celdas al final del mensaje).</li>
              <li>La IA responde con un bloque de texto. <b>Copialo</b>, volvé a la pestaña <i>Pegar o cargar datos</i> y pegalo.</li>
              <li>Revisá la vista previa (puntos y fechas) y pulsá <b>Usar estos datos</b>.</li>
            </ol>
            <div className="scdm-row">
              <button type="button" className="csvi-primary" onClick={copyPrompt}>{copied ? <Check /> : <Copy />} {copied ? 'Copiado' : 'Copiar instrucciones para la IA'}</button>
              <button type="button" className="csvi-link" onClick={() => downloadText('curva-s-ejemplo.csv', SCURVE_EXAMPLE_CSV)}><Download /> Descargar ejemplo del formato</button>
              <button type="button" className="csvi-link" onClick={() => { setText(SCURVE_EXAMPLE_CSV); setFileName(null); setTab('datos'); }}>Probar con el ejemplo</button>
            </div>
            <div className="scdm-sub">Instrucciones que se copian</div>
            <pre className="scdm-prompt">{SCURVE_AI_PROMPT}</pre>
            <div className="scdm-sub">Si la IA no logra armarlo</div>
            <p className="scdm-p">
              Las instrucciones le piden que <b>no invente datos</b> y que te diga qué falta (por ejemplo, cuál columna es la fecha del real).
              Respondele esa pregunta y volvé a pedirle el CSV. Mientras tanto también podés pegar directo las columnas de Excel: la
              aplicación reconoce fechas y valores sola.
            </p>
          </div>
        )}

        <div className="csvi-foot">
          <span className="csvi-summary">
            {tab === 'datos' && parsed ? <>{per ? `${per.rows.length} períodos leídos` : `${nPlan + nReal} puntos leídos`}</> : 'Los datos actuales no cambian hasta que los uses.'}
          </span>
          <div className="csvi-foot-right">
            {tab === 'datos' && canMerge && (nPlan > 0 || nReal > 0) && (
              <div className="csvi-seg">
                <button type="button" className={apply === 'all' ? 'on' : ''} onClick={() => setApply('all')}>Reemplazar todo</button>
                <button type="button" className={apply === 'actual' ? 'on' : ''} disabled={nReal === 0} onClick={() => setApply('actual')} title="Mantiene el Programado actual">Solo el Real</button>
                <button type="button" className={apply === 'planned' ? 'on' : ''} disabled={nPlan === 0} onClick={() => setApply('planned')} title="Mantiene el Real actual">Solo el Programado</button>
              </div>
            )}
            <button type="button" className="csvi-primary" disabled={!canApply} onClick={doApply}><Check /> Usar estos datos</button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
