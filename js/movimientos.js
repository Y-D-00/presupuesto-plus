// ============================================================
// Movimientos: cada ingreso o gasto que registras.
// ============================================================

import { nuevoId, mesDe } from './util.js';
import { asegurarMesInicio } from './plan.js';

/** Revisa y ordena los campos de un movimiento. Lanza un error con explicación si falta algo. */
export function limpiarMovimiento({ tipo, fecha, monto, detalle, categoriaId, fijoId, ingresoId, cuentaId }) {
  if (tipo !== 'gasto' && tipo !== 'ingreso') throw new Error('Elige si es gasto o ingreso.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) throw new Error('Elige una fecha.');
  const montoEntero = Math.round(Number(monto) || 0);
  if (montoEntero <= 0) throw new Error('Escribe un monto mayor que cero.');

  const resultado = { tipo, fecha, monto: montoEntero, detalle: String(detalle || '').trim() };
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
  return resultado;
}

export function agregarMovimiento(datos, campos) {
  const movimiento = { id: nuevoId(), creado: Date.now(), ...limpiarMovimiento(campos) };
  datos.movimientos.push(movimiento);
  asegurarMesInicio(datos);
  return movimiento;
}

export function actualizarMovimiento(datos, id, campos) {
  const indice = datos.movimientos.findIndex((m) => m.id === id);
  if (indice < 0) throw new Error('Ese movimiento ya no existe.');
  const anterior = datos.movimientos[indice];
  datos.movimientos[indice] = { id, creado: anterior.creado, ...limpiarMovimiento(campos) };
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
  if (m.tipo === 'ingreso') {
    if (!m.ingresoId) return { tipo: 'Ingreso', nombre: 'Otro ingreso' };
    return { tipo: 'Ingreso', nombre: buscar('ingresos', m.ingresoId) ?? 'Ingreso eliminado' };
  }
  if (m.fijoId) return { tipo: 'Gasto fijo', nombre: buscar('fijos', m.fijoId) ?? 'Gasto fijo eliminado' };
  return { tipo: 'Gasto', nombre: buscar('categorias', m.categoriaId) ?? 'Categoría eliminada' };
}
