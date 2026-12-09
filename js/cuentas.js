// ============================================================
// Cuentas y tarjetas: dónde está tu plata y con qué pagas.
//
// Cada movimiento puede indicar su cuenta (cuentaId). Así se
// puede ver cuánto gastaste con crédito, con débito, en efectivo…
//
// Por seguridad solo se guardan los ÚLTIMOS 4 dígitos de una
// tarjeta (para distinguir dos tarjetas del mismo banco), nunca
// el número completo.
// ============================================================

import { nuevoId, mesDe } from './util.js';

export const TIPOS_CUENTA = {
  debito: { nombre: 'Débito', ejemplo: 'Cuenta corriente, cuenta vista o RUT' },
  credito: { nombre: 'Crédito', ejemplo: 'Tarjeta de crédito' },
  efectivo: { nombre: 'Efectivo', ejemplo: 'Billetera' },
  ahorro: { nombre: 'Ahorro', ejemplo: 'Cuenta de ahorro o depósito' },
};

// Orden en que se muestran los tipos
export const ORDEN_TIPOS = ['debito', 'credito', 'efectivo', 'ahorro'];

const diaValido = (dia) => Number.isInteger(dia) && dia >= 1 && dia <= 31;

/** Revisa y ordena los campos de una cuenta. Lanza un error con explicación si falta algo. */
export function limpiarCuenta({ nombre, tipo, banco, ultimos4, diaCorte, diaPago }) {
  const limpio = {
    nombre: String(nombre || '').trim(),
    tipo,
    banco: tipo === 'efectivo' ? '' : String(banco || '').trim(),
    ultimos4: tipo === 'efectivo' ? '' : String(ultimos4 || '').trim(),
  };
  if (!limpio.nombre) throw new Error('Escribe un nombre para la cuenta.');
  if (!TIPOS_CUENTA[tipo]) throw new Error('Elige el tipo de cuenta.');
  if (limpio.ultimos4 && !/^\d{4}$/.test(limpio.ultimos4)) {
    throw new Error('Los últimos dígitos deben ser exactamente 4 números (o déjalo vacío).');
  }
  if (tipo === 'credito') {
    limpio.diaCorte = Number(diaCorte);
    limpio.diaPago = Number(diaPago);
    if (!diaValido(limpio.diaCorte)) throw new Error('El día de corte (facturación) debe ser un número entre 1 y 31.');
    if (!diaValido(limpio.diaPago)) throw new Error('El día de pago (vencimiento) debe ser un número entre 1 y 31.');
  }
  return limpio;
}

/** Nombre corto para mostrar: "Visa ····1234". */
export function nombreCuenta(cuenta) {
  if (!cuenta) return 'Sin cuenta';
  return cuenta.ultimos4 ? `${cuenta.nombre} ····${cuenta.ultimos4}` : cuenta.nombre;
}

/** Cuentas que se pueden usar en movimientos nuevos (no archivadas). */
export function cuentasActivas(datos) {
  return datos.cuentas.filter((c) => !c.archivada);
}

function revisarRepetida(datos, limpio, idActual) {
  const repetida = cuentasActivas(datos).some((c) => c.id !== idActual
    && c.nombre.toLowerCase() === limpio.nombre.toLowerCase()
    && (c.ultimos4 || '') === limpio.ultimos4);
  if (repetida) {
    throw new Error(`Ya tienes una cuenta "${nombreCuenta(limpio)}". Si es otra tarjeta, agrega sus últimos 4 dígitos.`);
  }
}

export function agregarCuenta(datos, campos) {
  const limpio = limpiarCuenta(campos);
  revisarRepetida(datos, limpio, null);
  const cuenta = { id: nuevoId(), ...limpio, archivada: false };
  datos.cuentas.push(cuenta);
  return cuenta;
}

export function actualizarCuenta(datos, id, campos) {
  const cuenta = datos.cuentas.find((c) => c.id === id);
  if (!cuenta) throw new Error('Esa cuenta ya no existe.');
  const limpio = limpiarCuenta(campos);
  revisarRepetida(datos, limpio, id);
  // Si deja de ser de crédito, se borran sus días de corte y pago
  delete cuenta.diaCorte;
  delete cuenta.diaPago;
  Object.assign(cuenta, limpio);
  return cuenta;
}

/** Cuántos movimientos usan una cuenta. */
export function movimientosDeCuenta(datos, id) {
  return datos.movimientos.filter((m) => m.cuentaId === id).length;
}

/**
 * Quita una cuenta. Si tiene movimientos, se ARCHIVA (no aparece para movimientos
 * nuevos, pero la historia la conserva). Si no tiene, se elimina.
 * Devuelve 'archivada' o 'eliminada'.
 */
export function quitarCuenta(datos, id) {
  const cuenta = datos.cuentas.find((c) => c.id === id);
  if (!cuenta) throw new Error('Esa cuenta ya no existe.');
  if (movimientosDeCuenta(datos, id)) {
    cuenta.archivada = true;
    return 'archivada';
  }
  datos.cuentas = datos.cuentas.filter((c) => c.id !== id);
  return 'eliminada';
}

export function reactivarCuenta(datos, id) {
  const cuenta = datos.cuentas.find((c) => c.id === id);
  if (cuenta) cuenta.archivada = false;
}

/**
 * Cuenta del último movimiento de ese tipo que usó una cuenta activa (para proponerla de nuevo).
 * Si nunca se ha usado ninguna, no propone nada: es mejor que la persona elija.
 */
export function ultimaCuentaUsada(datos, tipo) {
  const activas = new Set(cuentasActivas(datos).map((c) => c.id));
  const ultimo = datos.movimientos
    .filter((m) => m.tipo === tipo && activas.has(m.cuentaId))
    .sort((a, b) => (b.creado || 0) - (a.creado || 0) || b.fecha.localeCompare(a.fecha))[0];
  return ultimo?.cuentaId ?? '';
}

/**
 * Gastos de un mes según con qué se pagó.
 * porTipo: total de crédito, débito, efectivo, ahorro y "sin cuenta".
 * cuentas: cada cuenta con gastos ese mes, de mayor a menor.
 */
export function gastoPorCuenta(datos, mes) {
  const gastos = datos.movimientos.filter((m) => m.tipo === 'gasto' && mesDe(m.fecha) === mes);
  const porTipo = { debito: 0, credito: 0, efectivo: 0, ahorro: 0, sinCuenta: 0 };
  const porCuenta = new Map();
  for (const m of gastos) {
    const cuenta = datos.cuentas.find((c) => c.id === m.cuentaId);
    if (!cuenta) { porTipo.sinCuenta += m.monto; continue; }
    porTipo[cuenta.tipo] += m.monto;
    porCuenta.set(cuenta.id, (porCuenta.get(cuenta.id) || 0) + m.monto);
  }
  const cuentas = [...porCuenta].map(([id, monto]) => {
    const c = datos.cuentas.find((x) => x.id === id);
    return { id, nombre: nombreCuenta(c), tipo: c.tipo, banco: c.banco, monto };
  }).sort((a, b) => b.monto - a.monto || a.nombre.localeCompare(b.nombre, 'es'));
  return { total: gastos.reduce((s, m) => s + m.monto, 0), porTipo, cuentas };
}
