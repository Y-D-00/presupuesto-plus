// ============================================================
// Movimientos: cada ingreso, gasto o traspaso que registras.
//
// Un TRASPASO mueve plata entre dos cuentas tuyas (por ejemplo,
// pagar la tarjeta de crédito desde la cuenta corriente). No es
// gasto ni ingreso: solo cambia los saldos de esas dos cuentas.
// ============================================================

import { nuevoId, mesDe } from './util.js';
import { asegurarMesInicio } from './plan.js';
import { nombreCuenta } from './cuentas.js';
import { MONEDAS_EXTRANJERAS, convertirMontos } from './monedas.js';

/** Revisa y ordena los campos de un movimiento. Lanza un error con explicación si falta algo. */
export function limpiarMovimiento({
  tipo, fecha, monto, detalle, categoriaId, fijoId, ingresoId, cuentaId, desdeId, haciaId, cuotas, primerMes,
  moneda, montoMoneda, tasa, montoDesde, montoHacia,
}) {
  if (!['gasto', 'ingreso', 'traspaso'].includes(tipo)) throw new Error('Elige si es gasto, ingreso o traspaso.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) throw new Error('Elige una fecha.');
  const montoEntero = Math.round(Number(monto) || 0);
  if (montoEntero <= 0) throw new Error('Escribe un monto mayor que cero.');

  const resultado = { tipo, fecha, monto: montoEntero, detalle: String(detalle || '').trim() };
  // Montos en otra moneda (ver monedas.js): monto queda en pesos y estos en dólares o euros
  const enMoneda = {};
  if (moneda !== undefined) {
    if (!MONEDAS_EXTRANJERAS.includes(moneda)) throw new Error('Moneda desconocida.');
    enMoneda.moneda = moneda;
  }
  for (const [campo, valor] of Object.entries({ montoMoneda, tasa, montoDesde, montoHacia })) {
    if (valor === undefined) continue;
    if (!(Number(valor) > 0)) throw new Error('Escribe un monto mayor que cero.');
    enMoneda[campo] = Number(valor);
  }
  if (tipo === 'traspaso') {
    if (!desdeId) throw new Error('Elige de qué cuenta sale la plata.');
    if (!haciaId) throw new Error('Elige a qué cuenta llega la plata.');
    if (desdeId === haciaId) throw new Error('Elige dos cuentas distintas.');
    return { ...resultado, desdeId, haciaId, ...enMoneda };
  }
  Object.assign(resultado, enMoneda);
  if (tipo === 'ingreso') {
    resultado.ingresoId = ingresoId || null; // null = "Otro ingreso"
  } else if (fijoId) {
    resultado.fijoId = fijoId;
  } else if (categoriaId) {
    resultado.categoriaId = categoriaId;
  } else {
    throw new Error('Elige una categoría o un gasto fijo.');
  }
  if (cuentaId) resultado.cuentaId = cuentaId;
  const numeroCuotas = Number(cuotas) || 1;
  if (numeroCuotas > 1) {
    if (tipo !== 'gasto' || !resultado.categoriaId) throw new Error('Las cuotas son solo para compras de una categoría (no para gastos fijos).');
    if (!Number.isInteger(numeroCuotas) || numeroCuotas > 60) throw new Error('El número de cuotas debe ser un número entero entre 1 y 60.');
    if (!/^\d{4}-\d{2}$/.test(primerMes || '')) throw new Error('Elige el mes de la primera cuota.');
    if (primerMes < mesDe(fecha)) throw new Error('La primera cuota no puede ser antes del mes de la compra.');
    if (numeroCuotas > resultado.monto) throw new Error('El monto es muy pequeño para tantas cuotas.');
    resultado.cuotas = numeroCuotas;
    resultado.primerMes = primerMes;
  }
  return resultado;
}

/**
 * `campos.monto` va en la moneda de la cuenta (en un traspaso, la de origen); si el traspaso es
 * entre monedas distintas, `campos.montoLlega` va en la de destino. Ver convertirMontos en monedas.js.
 */
export function agregarMovimiento(datos, campos) {
  const movimiento = { id: nuevoId(), creado: Date.now(), ...limpiarMovimiento(convertirMontos(datos, campos)) };
  datos.movimientos.push(movimiento);
  asegurarMesInicio(datos);
  return movimiento;
}

export function actualizarMovimiento(datos, id, campos) {
  const indice = datos.movimientos.findIndex((m) => m.id === id);
  if (indice < 0) throw new Error('Ese movimiento ya no existe.');
  const anterior = datos.movimientos[indice];
  datos.movimientos[indice] = { id, creado: anterior.creado, ...limpiarMovimiento(convertirMontos(datos, campos, anterior)) };
  return datos.movimientos[indice];
}

export function borrarMovimiento(datos, id) {
  datos.movimientos = datos.movimientos.filter((m) => m.id !== id);
}

/** Movimientos de un mes, del más nuevo al más antiguo. */
export function movimientosDelMes(datos, mes) {
  return datos.movimientos
    .filter((m) => mesDe(m.fecha) === mes)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || (b.creado || 0) - (a.creado || 0));
}

/** Nombre que se muestra para un movimiento: { tipo, nombre }. */
export function describirMovimiento(datos, m) {
  const buscar = (lista, id) => datos[lista].find((i) => i.id === id)?.nombre;
  if (m.tipo === 'traspaso') {
    const cuenta = (id) => datos.cuentas.find((c) => c.id === id);
    const desde = cuenta(m.desdeId);
    const hacia = cuenta(m.haciaId);
    const nombre = (c) => (c ? nombreCuenta(c) : 'Cuenta eliminada');
    let tipo = 'Traspaso';
    if (hacia?.tipo === 'credito') tipo = 'Pago de tarjeta';
    else if (hacia?.tipo === 'deuda') tipo = 'Pago de deuda';
    else if (desde?.tipo === 'deuda') tipo = 'Préstamo recibido';
    else if (hacia?.tipo === 'porCobrar') tipo = 'Préstamo entregado';
    else if (desde?.tipo === 'porCobrar') tipo = 'Te pagaron';
    return { tipo, nombre: `${nombre(desde)} → ${nombre(hacia)}` };
  }
  if (m.tipo === 'ingreso') {
    if (!m.ingresoId) return { tipo: 'Ingreso', nombre: 'Otro ingreso' };
    return { tipo: 'Ingreso', nombre: buscar('ingresos', m.ingresoId) ?? 'Ingreso eliminado' };
  }
  if (m.fijoId) return { tipo: 'Gasto fijo', nombre: buscar('fijos', m.fijoId) ?? 'Gasto fijo eliminado' };
  return { tipo: 'Gasto', nombre: buscar('categorias', m.categoriaId) ?? 'Categoría eliminada' };
}
