import React, { useLayoutEffect, useRef } from 'react';

type Props = Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'rows'> & {
  value: string;
  onChange: (value: string) => void;
};

/**
 * Campo de un solo párrafo que crece hacia abajo con el texto: se ve siempre todo
 * lo que se escribe, como va a quedar en la hoja. Enter no agrega renglones.
 */
export const GrowText: React.FC<Props> = ({ value, onChange, onKeyDown, className = '', ...rest }) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fit = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };
  useLayoutEffect(fit, [value]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // El ancho cambia con las columnas de fotos, y el alto con la fuente al terminar de cargar
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => { if (el.clientWidth !== w) { w = el.clientWidth; fit(); } });
    ro.observe(el);
    document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, []);
  return (
    <textarea
      {...rest}
      ref={ref}
      rows={1}
      value={value}
      className={`block resize-none overflow-hidden ${className}`}
      onChange={(e) => onChange(e.target.value.replace(/\s*\r?\n\s*/g, ' '))}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.key === 'Enter') e.preventDefault();
      }}
    />
  );
};
