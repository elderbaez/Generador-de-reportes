import React, { useEffect, useState } from 'react';

const ENTRY = /assets\/index-[\w-]+\.js/;
const CHECK_MS = 5 * 60_000;

/**
 * El navegador puede quedarse con la versión anterior del programa (pestaña abierta o copia
 * guardada). Compara el archivo principal cargado con el publicado y ofrece actualizar.
 */
export const UpdateNotice: React.FC<{ onSave: () => void }> = ({ onSave }) => {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const mine = [...document.scripts].map((s) => ENTRY.exec(s.src)?.[0]).find(Boolean);
    if (!mine) return; // en desarrollo no hay archivo con versión
    let last = 0;
    const check = async () => {
      if (document.hidden || Date.now() - last < CHECK_MS) return;
      last = Date.now();
      try {
        // 'reload' además deja al día la copia guardada, así al recargar entra la nueva
        const res = await fetch(location.pathname, { cache: 'reload' });
        const live = res.ok ? ENTRY.exec(await res.text())?.[0] : null;
        if (live && live !== mine) setShow(true);
      } catch { /* sin conexión: se prueba más tarde */ }
    };
    check();
    const timer = setInterval(check, CHECK_MS);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, []);

  if (!show) return null;
  return (
    <div className="no-print fixed bottom-4 right-4 z-[1250] max-w-[380px] bg-[#0b455b] text-white rounded-xl shadow-2xl ring-1 ring-white/15 px-4 py-3 text-xs flex items-start gap-3" role="status">
      <div className="flex-1">
        <div className="font-bold text-[12.5px]">Hay una versión nueva del programa</div>
        <div className="text-slate-200 mt-0.5">Estás usando la anterior. Guardá tu informe antes de actualizar y volvé a abrirlo después.</div>
        <div className="flex gap-4 mt-2 text-[11px] font-semibold text-[#f4c84a]">
          <button type="button" onClick={onSave} className="hover:underline cursor-pointer">Guardar informe</button>
          <button type="button" onClick={() => location.reload()} className="hover:underline cursor-pointer">Actualizar ahora</button>
        </div>
      </div>
      <button type="button" onClick={() => setShow(false)} className="text-slate-300 hover:text-white text-base leading-none cursor-pointer" aria-label="Cerrar">×</button>
    </div>
  );
};
