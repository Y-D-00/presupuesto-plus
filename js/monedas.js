// ============================================================
// Monedas: pesos chilenos (los de siempre), dólares y euros.
//
// Cada cuenta tiene su moneda. Su saldo, su cupo y sus movimientos
// se anotan en esa moneda.
//
// Para el presupuesto del mes todo se lleva a pesos: un gasto o
// ingreso en dólares guarda también su monto en pesos, calculado con
// el valor del dólar de ese día. Ese valor queda guardado en el
// movimiento, así el monto en pesos no cambia aunque el dólar suba.
//
// Un traspaso entre monedas distintas (comprar dólares, por ejemplo)
// guarda cuánto salió y cuánto llegó, cada uno en su moneda.
//
// El valor del dólar y del euro se busca en internet una vez al día
// (mindicador.cl: dólar observado del Banco Central de Chile) solo si
// tienes cuentas en esas monedas. Se puede corregir a mano en Ajustes.
// No se envía ningún dato tuyo: solo se pide el valor del día.
// ============================================================

import { pesos, leerMonto } from './util.js';

export const MONEDAS = {
  CLP: { nombre: 'Pesos', singular: 'peso', simbolo: '$', decimales: 0 },
  USD: { nombre: 'Dólares', singular: 'dólar', simbolo: 'US$', decimales: 2 },
  EUR: { nombre: 'Euros', singular: 'euro', simbolo: '€', decimales: 2 },
};
export const MONEDAS_EXTRANJERAS = ['USD', 'EUR'];

/** Moneda de una cuenta (si no dice nada, pesos). */
export const monedaDe = (cuenta) => (cuenta?.moneda && MONEDAS[cuenta.moneda] ? cuenta.moneda : 'CLP');

/** Pesos sin decimales; dólares y euros con centavos. */
export function redondear(monto, moneda = 'CLP') {
  const factor = 10 ** MONEDAS[moneda].decimales;
  return Math.round((Number(monto) || 0) * factor) / factor;
}

/** 1234.5 en dólares → "US$1.234,50" · en pesos → "$1.235" */
export function dinero(monto, moneda = 'CLP') {
  if (moneda === 'CLP') return pesos(monto);
  const valor = redondear(monto, moneda);
  const d = MONEDAS[moneda].decimales;
  const texto = Math.abs(valor).toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
  return `${valor < 0 ? '−' : ''}${MONEDAS[moneda].simbolo}${texto}`;
}

/** Lo que se escribe en un campo de monto → número. En dólares y euros, coma decimal: "1.234,5" → 1234.5 */
export function leerMontoMoneda(texto, moneda = 'CLP') {
  if (moneda === 'CLP') return leerMonto(texto);
  const limpio = String(texto ?? '').replace(/[^\d,]/g, '');
  const [entero, ...resto] = limpio.split(',');
  const decimales = resto.join('').slice(0, MONEDAS[moneda].decimales);
  return redondear(Number(`${entero || 0}.${decimales || 0}`), moneda);
}

/** Texto del campo mientras se escribe: puntos de miles y, en dólares o euros, coma decimal. */
export function formatoAlEscribir(texto, moneda = 'CLP') {
  if (moneda === 'CLP') {
    const numero = leerMonto(texto);
    return numero ? numero.toLocaleString('es-CL') : '';
  }
  let t = String(texto ?? '');
  if (!t.includes(',') && t.endsWith('.')) t = `${t.slice(0, -1)},`; // un punto al final = coma decimal
  t = t.replace(/[^\d,]/g, '');
  if (!t) return '';
  const [entero, ...resto] = t.split(',');
  const parteEntera = entero ? Number(entero).toLocaleString('es-CL') : '0';
  return t.includes(',') ? `${parteEntera},${resto.join('').slice(0, MONEDAS[moneda].decimales)}` : parteEntera;
}

/** Monto guardado → texto inicial del campo (20.5 → "20,5"; 12500 → "12.500"). */
export function montoParaCampo(monto, moneda = 'CLP') {
  return Number(monto).toLocaleString('es-CL', { maximumFractionDigits: MONEDAS[moneda].decimales });
}

// ---------- Valor de cada moneda en pesos ----------

/** Cuántos pesos vale 1 unidad de la moneda (null si aún no se sabe). */
export function valorMoneda(datos, moneda) {
  if (moneda === 'CLP') return 1;
  return datos.monedas?.[moneda]?.valor || null;
}

/** Monto en pesos (null si falta el valor de la moneda). */
export function aPesos(datos, monto, moneda) {
  const valor = valorMoneda(datos, moneda);
  return valor ? Math.round(monto * valor) : null;
}

/** Convierte entre dos monedas pasando por pesos (null si falta un valor). */
export function convertir(datos, monto, desde, hacia) {
  if (desde === hacia) return monto;
  const vd = valorMoneda(datos, desde);
  const vh = valorMoneda(datos, hacia);
  return vd && vh ? redondear((monto * vd) / vh, hacia) : null;
}

/** Valor de la moneda, o un error que explica qué hacer si falta. */
export function valorObligatorio(datos, moneda) {
  const valor = valorMoneda(datos, moneda);
  if (!valor) {
    throw new Error(`Falta el valor del ${MONEDAS[moneda].singular} en pesos. Anótalo en Ajustes › Monedas `
      + '(o abre la app con internet para que lo busque).');
  }
  return valor;
}

/** Guarda el valor de una moneda. `fuente`: de dónde salió ('manual' si lo escribiste tú). */
export function fijarValorMoneda(datos, moneda, valor, fuente, fecha) {
  if (!MONEDAS_EXTRANJERAS.includes(moneda)) throw new Error('Moneda desconocida.');
  const numero = Math.round((Number(valor) || 0) * 100) / 100;
  if (numero <= 0) throw new Error(`Escribe cuántos pesos vale un ${MONEDAS[moneda].singular}.`);
  datos.monedas = { ...(datos.monedas || {}), [moneda]: { valor: numero, fecha, fuente } };
}

/** Monedas extranjeras que usan tus cuentas activas. */
export function monedasEnUso(datos) {
  return MONEDAS_EXTRANJERAS.filter((m) => datos.cuentas.some((c) => !c.archivada && c.moneda === m));
}

/** ¿Hay que buscar el valor de hoy? Solo si usas otra moneda y su valor no es de hoy. */
export function faltaActualizar(datos, fechaHoy) {
  return monedasEnUso(datos).some((m) => (datos.monedas?.[m]?.fecha || '') < fechaHoy);
}

// Servicios gratuitos que entregan el valor del día. Si el primero falla, se prueba el segundo.
const FUENTES = [
  { nombre: 'mindicador.cl', url: 'https://mindicador.cl/api',
    leer: (j) => ({ USD: j?.dolar?.valor, EUR: j?.euro?.valor }) },
  { nombre: 'open.er-api.com', url: 'https://open.er-api.com/v6/latest/CLP',
    leer: (j) => ({ USD: j?.rates?.USD && 1 / j.rates.USD, EUR: j?.rates?.EUR && 1 / j.rates.EUR }) },
];

/** Busca el valor del dólar y del euro en internet. Devuelve { fuente, valores } o null si no se pudo. */
export async function buscarValores(buscar = fetch) {
  for (const fuente of FUENTES) {
    try {
      const respuesta = await buscar(fuente.url, { cache: 'no-store' });
      if (!respuesta.ok) continue;
      const valores = fuente.leer(await respuesta.json());
      if (valores.USD > 0 && valores.EUR > 0) return { fuente: fuente.nombre, valores };
    } catch {
      // Sin internet o servicio caído: se prueba el siguiente
    }
  }
  return null;
}

/** Busca y guarda los valores de hoy. Devuelve true si se actualizaron. Nunca lanza error. */
export async function actualizarValores(datos, fechaHoy, buscar = fetch) {
  const resultado = await buscarValores(buscar);
  if (!resultado) return false;
  for (const m of MONEDAS_EXTRANJERAS) fijarValorMoneda(datos, m, resultado.valores[m], resultado.fuente, fechaHoy);
  return true;
}

// ---------- Movimientos en otra moneda ----------

/**
 * Pasa los montos de un movimiento a la forma en que se guardan.
 * Llegan: `monto` en la moneda de la cuenta (en un traspaso, la de origen) y, si el traspaso es
 * entre monedas distintas, `montoLlega` en la moneda de destino.
 * Se guarda: `monto` SIEMPRE en pesos (para el presupuesto) y, además, el monto en la otra moneda:
 * montoMoneda (gasto o ingreso), montoDesde / montoHacia (traspaso), con la moneda y el valor usado.
 * `anterior`: al editar, se mantiene el valor de la moneda que se usó la primera vez.
 */
export function convertirMontos(datos, campos, anterior = null) {
  const moneda = (id) => monedaDe(datos.cuentas.find((c) => c.id === id));
  const { montoLlega, moneda: _m, montoMoneda: _mm, tasa: _t, montoDesde: _md, montoHacia: _mh, ...base } = campos;
  const tasa = (m) => (anterior?.tasa && anterior.moneda === m ? anterior.tasa : valorObligatorio(datos, m));

  if (campos.tipo === 'traspaso') {
    const md = moneda(campos.desdeId);
    const mh = moneda(campos.haciaId);
    if (md === 'CLP' && mh === 'CLP') return base;
    const sale = redondear(campos.monto, md);
    const llega = md === mh ? sale : redondear(montoLlega, mh);
    if (md !== mh && !(llega > 0)) throw new Error(`Escribe cuánto llegó en ${MONEDAS[mh].nombre.toLowerCase()}.`);
    if (md !== 'CLP') base.montoDesde = sale;
    if (mh !== 'CLP') base.montoHacia = llega;
    if (md === 'CLP') base.monto = sale;
    else if (mh === 'CLP') base.monto = llega;
    else {
      const t = tasa(md);
      Object.assign(base, { moneda: md, tasa: t, monto: Math.round(sale * t) });
    }
    return base;
  }

  const m = moneda(campos.cuentaId);
  if (m === 'CLP') return base;
  const original = redondear(campos.monto, m);
  const t = tasa(m);
  return { ...base, moneda: m, montoMoneda: original, tasa: t, monto: Math.round(original * t) };
}
