import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, FileText, ClipboardPaste, Sparkles, Check, Upload, Download, Copy, AlertTriangle, Pencil } from 'lucide-react';
import type { SCurvePoint } from '../../types';
import { downloadText } from '../../utils/csv';
import { fmtDate, parseSeriesText, seriesToCsv, toDays, type ParseOptions } from '../../utils/scurve';
import { SCURVE_AI_PROMPT, SCURVE_EXAMPLE_CSV } from '../../utils/scurveGuide';
import '../table/csv-import.css';
import './scurve-data-modal.css';

interface Props {
  planned: SCurvePoint[];
  actual: SCurvePoint[];
  onApply: (planned: SCurvePoint[], actual: SCurvePoint[]) => void;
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

export const SCurveDataModal: React.FC<Props> = ({ planned, actual, onApply, onClose, initialTab = 'datos' }) => {
  const [tab, setTab] = useState<'datos' | 'guia'>(initialTab);
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [accumulate, setAccumulate] = useState<NonNullable<ParseOptions['accumulate']>>('auto');
  const [scale, setScale] = useState<NonNullable<ParseOptions['scale']>>('auto');
  const [apply, setApply] = useState<Apply>('all');
  const [copied, setCopied] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [fileMsg, setFileMsg] = useState<string | null>(null);
  const hasCurrent = planned.length > 0 || actual.length > 0;

  const parsed = useMemo(() => (text.trim() ? parseSeriesText(text, { accumulate, scale }) : null), [text, accumulate, scale]);

  // Con la tabla pegada, se sugiere lo que corresponde: si solo trae el Real, se actualiza solo el Real
  useEffect(() => {
    if (!parsed) return;
    if (parsed.planned.length === 0 && parsed.actual.length > 0) setApply('actual');
    else if (parsed.actual.length === 0 && parsed.planned.length > 0) setApply(hasCurrent && actual.length > 0 ? 'planned' : 'all');
    else if (apply !== 'all' && parsed.planned.length > 0 && parsed.actual.length > 0 && !hasCurrent) setApply('all');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed?.planned.length, parsed?.actual.length]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  const loadFile = (file: File) => {
    setFileMsg(null);
    if (/\.(xlsx|xlsm|xls|ods)$/i.test(file.name)) {
      setFileMsg('Los archivos de Excel no se leen directo. En Excel selecciona las columnas de fecha y avance, cópialas (Ctrl+C) y pégalas aquí; o usa la Guía para IA.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      setText(typeof ev.target?.result === 'string' ? ev.target.result : '');
      setFileName(file.name);
    };
    reader.readAsText(file);
  };

  const canApply = !!parsed && ((apply === 'all' && (parsed.planned.length > 0 || parsed.actual.length > 0))
    || (apply === 'actual' && parsed.actual.length > 0) || (apply === 'planned' && parsed.planned.length > 0));

  const doApply = () => {
    if (!parsed || !canApply) return;
    if (apply === 'all') onApply(parsed.planned, parsed.actual);
    else if (apply === 'actual') onApply(planned, parsed.actual);
    else onApply(parsed.planned, actual);
    onClose();
  };

  const copyPrompt = async () => {
    try { await navigator.clipboard.writeText(SCURVE_AI_PROMPT); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch { setFileMsg('No pude copiar automáticamente: selecciona el texto de la guía y cópialo a mano.'); }
  };

  const layoutLabel = parsed?.layout === 'long' ? 'Formato largo (serie · fecha · valor)' : parsed?.layout === 'wide' ? 'Columnas de fecha y valor' : '';

  return createPortal(
    <div className="csvi-overlay no-print" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="csvi-modal scdm" role="dialog" aria-label="Datos de la Curva S">
        <div className="csvi-head">
          <div>
            <div className="csvi-eyebrow">Curva S por fechas</div>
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
              Cada serie tiene <b>sus propias fechas</b>: no hace falta que el Programado y el Real coincidan. Acepta columnas copiadas de Excel
              (<b>fecha + avance</b>, con una o dos columnas de fechas), CSV, y el formato recomendado <b>serie ; fecha ; avance_acumulado</b>.
              Entiende <b>dd/mm/aaaa</b>, <b>aaaa-mm-dd</b> y fechas de Excel, porcentajes 0–100 o fracciones 0–1, y acumulado o por período.
            </div>

            <label
              className={`csvi-drop${dragOver ? ' over' : ''}${fileName ? ' loaded' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files?.[0]; if (f) loadFile(f); }}
            >
              {fileName ? <FileText className="csvi-drop-ic" /> : <Upload className="csvi-drop-ic" />}
              <div>
                <b>{fileName ?? 'Arrastra un archivo .csv o .txt'}</b>
                <span>{fileName ? 'clic para cambiarlo' : 'o haz clic para elegirlo — o pega la tabla abajo'}</span>
              </div>
              <input type="file" accept=".csv,.txt,.tsv,.xlsx,.xls,text/csv,text/plain" style={{ display: 'none' }}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) loadFile(f); e.target.value = ''; }} />
            </label>
            {fileMsg && <div className="scdm-warn"><AlertTriangle /> {fileMsg}</div>}

            <textarea
              className="csvi-paste scdm-text"
              placeholder={'Pega aquí las celdas copiadas de Excel o Google Sheets, por ejemplo:\n\nCierre semanal\tAvance acumulado\t\tAvance real: fecha\tAvance real\n02/06/2025\t0%\t\t02/06/2025\t0%\n…'}
              value={text}
              onChange={(e) => { setText(e.target.value); setFileName(null); }}
              spellCheck={false}
            />
            <div className="scdm-row">
              {hasCurrent && (
                <button type="button" className="csvi-link" onClick={() => { setText(seriesToCsv(planned, actual)); setFileName(null); }}>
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
                  <option value="auto">Auto · {parsed ? (parsed.scaleUsed === 'fraction' ? 'fracción 0–1' : 'porcentaje 0–100') : '0–1 o 0–100'}</option>
                  <option value="percent">Porcentaje 0–100</option>
                  <option value="fraction">Fracción 0–1 (0,52 = 52 %)</option>
                </select>
              </label>
            </div>

            {parsed && (
              <div className="scdm-result">
                {layoutLabel && <div className="scdm-layout">Formato reconocido: <b>{layoutLabel}</b></div>}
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
              ¿Tu planilla tiene otro formato o muchas columnas? Pásasela a una IA con estas instrucciones y te devolverá un CSV listo para pegar.
              Funciona con ChatGPT, Claude, Gemini u otras.
            </div>
            <ol className="scdm-steps">
              <li><b>Copia las instrucciones</b> con el botón de abajo.</li>
              <li>Pégalas en la IA y <b>adjunta tu planilla</b> (o pega sus celdas al final del mensaje).</li>
              <li>La IA responde con un bloque de texto. <b>Cópialo</b>, vuelve a la pestaña <i>Pegar o cargar datos</i> y pégalo.</li>
              <li>Revisa la vista previa (puntos y fechas) y pulsa <b>Usar estos datos</b>.</li>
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
              Respóndele esa pregunta y vuelve a pedirle el CSV. Mientras tanto también puedes pegar directo las columnas de Excel: la
              aplicación reconoce fechas y valores sola.
            </p>
          </div>
        )}

        <div className="csvi-foot">
          <span className="csvi-summary">
            {tab === 'datos' && parsed ? <>{parsed.planned.length + parsed.actual.length} puntos leídos</> : 'Los datos actuales no cambian hasta que los uses.'}
          </span>
          <div className="csvi-foot-right">
            {tab === 'datos' && parsed && (parsed.planned.length > 0 || parsed.actual.length > 0) && (
              <div className="csvi-seg">
                <button type="button" className={apply === 'all' ? 'on' : ''} onClick={() => setApply('all')}>Reemplazar todo</button>
                <button type="button" className={apply === 'actual' ? 'on' : ''} disabled={parsed.actual.length === 0} onClick={() => setApply('actual')} title="Mantiene el Programado actual">Solo el Real</button>
                <button type="button" className={apply === 'planned' ? 'on' : ''} disabled={parsed.planned.length === 0} onClick={() => setApply('planned')} title="Mantiene el Real actual">Solo el Programado</button>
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
