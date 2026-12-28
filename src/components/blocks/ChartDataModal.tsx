import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, FileText, ClipboardPaste, Sparkles, Check, Upload, Copy, AlertTriangle, Pencil } from 'lucide-react';
import { CHART_AI_PROMPT, chartToText, fmtChart, decimalsOf, parseChartText, type ChartRow, type ChartSeries } from '../../utils/chart';
import '../table/csv-import.css';
import './scurve-data-modal.css';

/* Pegar o cargar la tabla del gráfico: primera columna, categorías; las demás, series. */

interface Props {
  series: ChartSeries[];
  rows: ChartRow[];
  initialTab?: 'datos' | 'guia';
  onApply: (series: ChartSeries[], rows: ChartRow[], unit?: string) => void;
  onClose: () => void;
}

export const ChartDataModal: React.FC<Props> = ({ series, rows, initialTab = 'datos', onApply, onClose }) => {
  const [tab, setTab] = useState(initialTab);
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [transpose, setTranspose] = useState(false);
  const [keepTotals, setKeepTotals] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [over, setOver] = useState(false);
  const parsed = useMemo(() => parseChartText(text, { transpose, keepTotals }), [text, transpose, keepTotals]);
  const ok = !!parsed && parsed.rows.length > 0;

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);

  const loadFile = (file: File) => {
    setMsg(null);
    if (/\.(xlsx|xlsm|xls|ods)$/i.test(file.name)) {
      setMsg('Los archivos de Excel no se leen directo: seleccioná las celdas en Excel, copialas (Ctrl+C) y pegalas aquí.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => { setText(String(reader.result ?? '')); setFileName(file.name); };
    reader.readAsText(file);
  };
  const copyPrompt = async () => {
    try { await navigator.clipboard.writeText(CHART_AI_PROMPT); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch { setMsg('No pude copiar automáticamente: seleccioná el texto de la guía y copialo a mano.'); }
  };
  const dec = parsed ? decimalsOf(parsed.rows.flatMap((r) => Object.values(r.values)).filter((v): v is number => v != null)) : 0;

  return createPortal(
    <div className="csvi-overlay no-print" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="csvi-modal scdm" role="dialog" aria-label="Datos del gráfico">
        <div className="csvi-head">
          <div>
            <div className="csvi-eyebrow">Gráfico</div>
            <h2>Datos del gráfico</h2>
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
              Copiá la tabla de Excel y pegala: la <b>primera columna</b> son las categorías (rubros, meses, causas…) y <b>cada columna de números</b> es
              una serie. Con encabezados, las series toman su nombre.
            </div>
            <label
              className={`csvi-drop${over ? ' over' : ''}${fileName ? ' loaded' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setOver(true); }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f) loadFile(f); }}
            >
              {fileName ? <FileText className="csvi-drop-ic" /> : <Upload className="csvi-drop-ic" />}
              <div>
                <b>{fileName ?? 'Arrastrá un archivo .csv o .txt'}</b>
                <span>{fileName ? 'clic para cambiarlo' : 'o hacé clic para elegirlo — o pegá la tabla abajo'}</span>
              </div>
              <input type="file" accept=".csv,.txt,.tsv,.xlsx,.xls,text/csv,text/plain" style={{ display: 'none' }}
                onChange={(e) => { const f = e.target.files?.[0]; if (f) loadFile(f); e.target.value = ''; }} />
            </label>
            {msg && <div className="scdm-warn"><AlertTriangle /> {msg}</div>}
            <textarea className="csvi-paste scdm-text" data-no-mention spellCheck={false} value={text}
              placeholder={'Pegá aquí las celdas copiadas, por ejemplo:\n\nMes\tProgramado\tReal\nEnero\t12,5\t11\nFebrero\t18\t16,4\n…'}
              onChange={(e) => { setText(e.target.value); setFileName(null); }} />
            <div className="scdm-row">
              {rows.length > 0 && (
                <button type="button" className="csvi-link" onClick={() => { setText(chartToText(series, rows)); setFileName(null); }}>
                  <Pencil /> Cargar los datos actuales para editarlos como texto
                </button>
              )}
            </div>
            <div className="csvi-options">
              <label className="csvi-check"><input type="checkbox" checked={transpose} onChange={() => setTranspose(!transpose)} /><span>Las series están en filas (dar vuelta la tabla)</span></label>
              {!!parsed?.totalRows && (
                <label className="csvi-check"><input type="checkbox" checked={!keepTotals} onChange={() => setKeepTotals(!keepTotals)} /><span>Omitir la fila de total</span></label>
              )}
            </div>
            {parsed && parsed.warnings.length > 0 && (
              <ul className="scdm-warns">{parsed.warnings.map((x, i) => <li key={i}><AlertTriangle /> {x}</li>)}</ul>
            )}
            {ok && (
              <div className="csvi-preview">
                <div className="csvi-preview-scroll">
                  <table>
                    <thead><tr><th>Categoría</th>{parsed!.series.map((s) => <th key={s.id}>{s.name}{parsed!.unit ? ` (${parsed!.unit})` : ''}</th>)}</tr></thead>
                    <tbody>
                      {parsed!.rows.slice(0, 8).map((r) => (
                        <tr key={r.id}><td className="mapped">{r.label}</td>{parsed!.series.map((s) => <td key={s.id} className="mapped">{r.values[s.id] == null ? <span className="csvi-empty">sin dato</span> : fmtChart(r.values[s.id]!, dec)}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {parsed!.rows.length > 8 && <div className="csvi-more">… y {parsed!.rows.length - 8} filas más</div>}
              </div>
            )}
          </div>
        ) : (
          <div className="csvi-body scdm-guide">
            <div className="csvi-hint">¿Tu planilla tiene otro formato? Pasásela a una IA (ChatGPT, Claude, Gemini…) con estas instrucciones, y pegá su respuesta en la otra pestaña.</div>
            <div className="scdm-row">
              <button type="button" className="csvi-primary" onClick={copyPrompt}>{copied ? <Check /> : <Copy />} {copied ? 'Copiado' : 'Copiar instrucciones para la IA'}</button>
            </div>
            {msg && <div className="scdm-warn"><AlertTriangle /> {msg}</div>}
            <pre className="scdm-prompt">{CHART_AI_PROMPT}</pre>
          </div>
        )}
        <div className="csvi-foot">
          <span className="csvi-summary">
            {ok ? <><b>{parsed!.rows.length}</b> categorías · <b>{parsed!.series.length}</b> {parsed!.series.length === 1 ? 'serie' : 'series'}</> : 'Los datos actuales no cambian hasta que los uses.'}
          </span>
          <div className="csvi-foot-right">
            <button type="button" className="csvi-primary" disabled={!ok} onClick={() => { onApply(parsed!.series, parsed!.rows, parsed!.unit); onClose(); }}><Check /> Usar estos datos</button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
