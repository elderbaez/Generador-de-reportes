import { PERIODS_CSV_HEADER, SCURVE_CSV_HEADER } from './scurve';

/**
 * Guía para que cualquier persona le pase su planilla a una IA (ChatGPT, Claude, Gemini…)
 * y reciba los datos listos para pegar en el módulo de Curva S.
 */

export const SCURVE_EXAMPLE_CSV = `${SCURVE_CSV_HEADER}
programado;2026-01-05;0
programado;2026-01-12;2,4
programado;2026-01-19;5,1
programado;2026-02-02;11,8
programado;2026-03-02;30,5
programado;2026-06-01;100
real;2026-01-05;0
real;2026-01-14;1,9
real;2026-01-21;4,3
real;2026-02-04;9,6`;

export const SCURVE_AI_PROMPT = `Necesito que conviertas los datos de mi planilla (te la adjunto o la pego debajo) al formato CSV que usa mi generador de informes para dibujar una CURVA S: el avance ACUMULADO "programado" y el "real" a lo largo del tiempo.

FORMATO DE SALIDA (obligatorio, sin excepciones)
- Texto CSV, UTF-8, separador punto y coma ( ; ), una línea por punto.
- La primera línea es exactamente: ${SCURVE_CSV_HEADER}
- serie: solo "programado" o "real" (en minúsculas).
- fecha: AAAA-MM-DD (por ejemplo 2026-03-15). Sin hora y sin texto.
- avance_acumulado: porcentaje ACUMULADO de 0 a 100, con coma decimal (por ejemplo 52,47) y sin el signo %.
- Dentro de cada serie, ordenado por fecha de menor a mayor y sin fechas repetidas.

REGLAS
1. Programado y Real pueden tener fechas DISTINTAS. No las alinees, no inventes puntos y no interpoles: copia cada punto con su propia fecha.
2. Si la planilla muestra el avance como fracción (0,5247 = 52,47 %), multiplica por 100.
3. Si la planilla trae avance POR PERÍODO (semanal o mensual) en vez de acumulado, suma período a período hasta obtener el acumulado.
4. Si hay fórmulas, usa los valores calculados, no las fórmulas.
5. Ignora filas vacías, títulos, totales y los puntos "real" que todavía no tienen dato (fechas futuras).
6. Si el libro tiene varias hojas o varias curvas, usa la del avance físico general; si no está claro cuál, pregúntame antes de seguir.
7. Antes de responder verifica: las fechas son válidas, ningún acumulado baja de un punto al siguiente y el programado termina cerca de 100.

SI LA PLANILLA NO TIENE FECHAS (solo "Mes 1", "Mes 2", "Enero"…)
- No inventes fechas. Usa este otro formato, con una línea por período:
- La primera línea es exactamente: ${PERIODS_CSV_HEADER}
- programado_mes y real_mes: avance DE ESE período en % (no acumulado), con coma decimal. Si un período todavía no tiene real, déjalo vacío.

SI NO PUEDES CONSEGUIRLO
No inventes datos. Dime con precisión qué falta o qué es ambiguo (por ejemplo: "no sé cuál columna es la fecha del real") y hazme una pregunta concreta.

CÓMO RESPONDER
Devuelve SOLO un bloque de código con el CSV, sin comentarios dentro. Debajo escribe una línea de resumen: cuántos puntos programados y cuántos reales hay, y el rango de fechas de cada serie.

EJEMPLO DEL RESULTADO ESPERADO
${SCURVE_EXAMPLE_CSV}

Mis datos:
(adjunta la planilla o pega aquí las celdas)`;
