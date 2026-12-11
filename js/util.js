// ============================================================
// Utilidades: formato de pesos, fechas y meses.
// Los meses se escriben como texto 'AAAA-MM' (ej: '2026-12')
// y las fechas como 'AAAA-MM-DD' (ej: '2026-12-04').
// ============================================================

const formatoCLP = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** 1234567 → "$1.234.567"   ·   -100000 → "−$100.000" */
export function pesos(monto) {
  const redondeado = Math.round(monto || 0);
  const texto = formatoCLP.format(Math.abs(redondeado));
  return redondeado < 0 ? `−${texto}` : texto;
}

/** Montos cortos para ejes de gráficos: 1250000 → "$1,3M", 450000 → "$450 mil" */
export function pesosCorto(monto) {
  const signo = monto < 0 ? '−' : '';
  const valor = Math.abs(monto);
  if (valor >= 1000000) {
    return `${signo}$${(valor / 1000000).toLocaleString('es-CL', { maximumFractionDigits: 1 })}M`;
  }
  if (valor >= 1000) return `${signo}$${Math.round(valor / 1000)} mil`;
  return `${signo}$${Math.round(valor)}`;
}

/** Convierte lo que escribe la persona ("12.500", "$ 12500") en número entero. */
export function leerMonto(texto) {
  const limpio = String(texto ?? '').replace(/[^\d]/g, '');
  return limpio ? parseInt(limpio, 10) : 0;
}

const dosDigitos = (n) => String(n).padStart(2, '0');

/** Fecha de hoy según el reloj del teléfono, como 'AAAA-MM-DD'. */
export function hoy(ahora = new Date()) {
  return `${ahora.getFullYear()}-${dosDigitos(ahora.getMonth() + 1)}-${dosDigitos(ahora.getDate())}`;
}

/** '2026-12-04' → '2026-12' */
export function mesDe(fecha) {
  return fecha.slice(0, 7);
}

/** Suma (o resta) meses: sumarMeses('2026-12', 1) → '2027-01' */
export function sumarMeses(mes, cantidad) {
  const [a, m] = mes.split('-').map(Number);
  const total = a * 12 + (m - 1) + cantidad;
  return `${Math.floor(total / 12)}-${dosDigitos((total % 12) + 1)}`;
}

/** Cantidad de meses entre dos meses: mesesEntre('2026-12', '2027-02') → 2 */
export function mesesEntre(desde, hasta) {
  const [a1, m1] = desde.split('-').map(Number);
  const [a2, m2] = hasta.split('-').map(Number);
  return (a2 - a1) * 12 + (m2 - m1);
}

/** Cantidad de días que tiene un mes: '2027-02' → 28 */
export function diasDelMes(mes) {
  const [a, m] = mes.split('-').map(Number);
  return new Date(a, m, 0).getDate();
}

const NOMBRES_MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** '2026-12' → 'diciembre 2026' */
export function nombreMes(mes) {
  const [a, m] = mes.split('-').map(Number);
  return `${NOMBRES_MES[m - 1]} ${a}`;
}

/** '2026-12' → 'dic' */
export function nombreMesCorto(mes) {
  return NOMBRES_MES[Number(mes.slice(5, 7)) - 1].slice(0, 3);
}

/** '2026-12-04' → '4 dic' */
export function fechaCorta(fecha) {
  return `${Number(fecha.slice(8, 10))} ${nombreMesCorto(fecha)}`;
}

/** Identificador único para cada dato que se crea. */
export function nuevoId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/** Evita que un texto escrito por la persona se interprete como código en la página. */
export function escapar(texto) {
  return String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
