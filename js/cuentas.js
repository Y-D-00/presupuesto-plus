// ============================================================
// Cuentas y tarjetas: dónde está tu plata y con qué pagas.
//
// Cada movimiento puede indicar su cuenta (cuentaId). Así se
// puede ver cuánto gastaste con crédito, con débito, en efectivo…
//
// Por seguridad solo se guardan los ÚLTIMOS 4 dígitos de una
// tarjeta (para distinguir dos tarjetas del mismo banco), nunca
// el número completo.
//
// SALDO: la persona anota cuánto tiene hoy en una cuenta (o cuánto
// ha usado de una tarjeta de crédito). Desde ese momento la app lo
// actualiza con cada gasto, ingreso y traspaso de esa cuenta.
// En crédito el saldo se guarda en negativo (lo que debes) y el
// disponible es el cupo menos lo usado.
// ============================================================

import { nuevoId, hoy } from './util.js';
import { gastosDelMes } from './cuotas.js';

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
export function limpiarCuenta({ nombre, tipo, banco, ultimos4, diaCorte, diaPago, cupo }) {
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
    const cupoEntero = Math.round(Number(cupo) || 0);
    if (cupoEntero > 0) limpio.cupo = cupoEntero;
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

/**
 * Anota el saldo de hoy de una cuenta. `monto`: lo que tienes (o, en crédito, lo que has usado).
 * null quita el saldo. undefined no cambia nada.
 */
export function fijarSaldo(cuenta, monto, ahora = new Date()) {
  if (monto === undefined) return;
  if (monto === null || monto === '') {
    delete cuenta.saldoInicial;
    delete cuenta.fechaSaldo;
    delete cuenta.momentoSaldo;
    return;
  }
  const entero = Math.round(Number(monto) || 0);
  cuenta.saldoInicial = cuenta.tipo === 'credito' ? -entero : entero;
  cuenta.fechaSaldo = hoy(ahora);
  cuenta.momentoSaldo = ahora.getTime();
}

/** `campos.saldoHoy` (opcional): saldo de hoy, o lo usado si es de crédito. */
export function agregarCuenta(datos, campos, ahora = new Date()) {
  const limpio = limpiarCuenta(campos);
  revisarRepetida(datos, limpio, null);
  const cuenta = { id: nuevoId(), ...limpio, archivada: false };
  fijarSaldo(cuenta, campos.saldoHoy ?? undefined, ahora);
  datos.cuentas.push(cuenta);
  return cuenta;
}

export function actualizarCuenta(datos, id, campos, ahora = new Date()) {
  const cuenta = datos.cuentas.find((c) => c.id === id);
  if (!cuenta) throw new Error('Esa cuenta ya no existe.');
  const limpio = limpiarCuenta(campos);
  revisarRepetida(datos, limpio, id);
  // Si deja de ser de crédito, se borran sus días de corte, de pago y su cupo
  delete cuenta.diaCorte;
  delete cuenta.diaPago;
  delete cuenta.cupo;
  Object.assign(cuenta, limpio);
  fijarSaldo(cuenta, campos.saldoHoy, ahora);
  return cuenta;
}

const usaCuenta = (m, id) => m.cuentaId === id || m.desdeId === id || m.haciaId === id;

/** Cuántos movimientos usan una cuenta (incluye traspasos desde o hacia ella). */
export function movimientosDeCuenta(datos, id) {
  return datos.movimientos.filter((m) => usaCuenta(m, id)).length;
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
  const gastos = gastosDelMes(datos, mes); // en compras en cuotas, la cuota de ese mes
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

// ---------- Saldos y disponible ----------

/** Cuánto cambia el saldo de una cuenta con un movimiento (+ entra plata, − sale). */
export function efectoEnCuenta(m, id) {
  if (m.tipo === 'traspaso') return (m.haciaId === id ? m.monto : 0) - (m.desdeId === id ? m.monto : 0);
  if (m.cuentaId !== id) return 0;
  return m.tipo === 'ingreso' ? m.monto : -m.monto;
}

// Un movimiento cuenta para el saldo si es posterior al momento en que se anotó el saldo.
// Si es del mismo día, se mira si se registró antes o después de anotarlo.
const despuesDelSaldo = (m, c) => m.fecha > c.fechaSaldo
  || (m.fecha === c.fechaSaldo && (m.creado || 0) > c.momentoSaldo);

/** Saldo de hoy (los movimientos con fecha futura aún no cuentan). null si no se anotó saldo. */
export function saldoCuenta(datos, cuenta, fechaHoy) {
  if (cuenta.saldoInicial === undefined) return null;
  return datos.movimientos
    .filter((m) => m.fecha <= fechaHoy && usaCuenta(m, cuenta.id) && despuesDelSaldo(m, cuenta))
    .reduce((suma, m) => suma + efectoEnCuenta(m, cuenta.id), cuenta.saldoInicial);
}

/**
 * Estado de una cuenta hoy.
 * Débito, efectivo y ahorro: disponible = saldo.
 * Crédito: usado = lo que debes; disponible = cupo − usado (null si no se anotó el cupo).
 */
export function estadoCuenta(datos, cuenta, fechaHoy) {
  const saldo = saldoCuenta(datos, cuenta, fechaHoy);
  if (saldo === null) return { saldo: null, disponible: null };
  if (cuenta.tipo !== 'credito') return { saldo, disponible: saldo };
  return { saldo, usado: -saldo, cupo: cuenta.cupo || 0, disponible: cuenta.cupo ? cuenta.cupo + saldo : null };
}

const ordenCuentas = (a, b) => ORDEN_TIPOS.indexOf(a.tipo) - ORDEN_TIPOS.indexOf(b.tipo)
  || a.nombre.localeCompare(b.nombre, 'es');

/**
 * Cuánto tienes hoy: en total y separado por banco.
 * tuPlata: débito + efectivo + ahorro. cupoDisponible y usadoTarjetas: tarjetas de crédito.
 * sinSaldo: cuentas a las que aún no se les anota el saldo (no se suman).
 */
export function resumenCuentas(datos, fechaHoy) {
  const total = { tuPlata: 0, cupoDisponible: 0, usadoTarjetas: 0, hayCredito: false };
  const bancos = new Map();
  const sinSaldo = [];
  for (const cuenta of cuentasActivas(datos).sort(ordenCuentas)) {
    const estado = estadoCuenta(datos, cuenta, fechaHoy);
    const nombreGrupo = cuenta.tipo === 'efectivo' ? 'Efectivo' : (cuenta.banco || 'Sin banco');
    if (!bancos.has(nombreGrupo)) bancos.set(nombreGrupo, { banco: nombreGrupo, tuPlata: 0, cupoDisponible: 0, cuentas: [] });
    const grupo = bancos.get(nombreGrupo);
    grupo.cuentas.push({ cuenta, ...estado });
    if (cuenta.tipo === 'credito') total.hayCredito = true;
    if (estado.saldo === null) { sinSaldo.push(cuenta); continue; }
    if (cuenta.tipo === 'credito') {
      total.usadoTarjetas += estado.usado;
      if (estado.disponible !== null) {
        total.cupoDisponible += estado.disponible;
        grupo.cupoDisponible += estado.disponible;
      }
    } else {
      total.tuPlata += estado.saldo;
      grupo.tuPlata += estado.saldo;
    }
  }
  const alFinal = (nombre) => (nombre === 'Sin banco' ? 2 : nombre === 'Efectivo' ? 1 : 0);
  const lista = [...bancos.values()].sort((a, b) => alFinal(a.banco) - alFinal(b.banco)
    || a.banco.localeCompare(b.banco, 'es'));
  return { ...total, bancos: lista, sinSaldo };
}

/** Cuánto falta en una cuenta que quedó en negativo (0 si no falta). No aplica a crédito. */
export function faltanteEnCuenta(datos, id, fechaHoy) {
  const cuenta = datos.cuentas.find((c) => c.id === id);
  if (!cuenta || cuenta.tipo === 'credito') return 0;
  const saldo = saldoCuenta(datos, cuenta, fechaHoy);
  return saldo !== null && saldo < 0 ? -saldo : 0;
}

/**
 * Cuentas con las que se puede cubrir lo que falta: ahorros y tarjetas de crédito primero,
 * después las demás con saldo. Las de crédito sin cupo anotado también aparecen.
 */
export function cuentasParaCubrir(datos, id, fechaHoy) {
  const prioridad = { ahorro: 0, credito: 1, debito: 2, efectivo: 3 };
  return cuentasActivas(datos)
    .filter((c) => c.id !== id)
    .map((cuenta) => ({ cuenta, disponible: estadoCuenta(datos, cuenta, fechaHoy).disponible }))
    .filter((o) => (o.disponible === null ? o.cuenta.tipo === 'credito' : o.disponible > 0))
    .sort((a, b) => prioridad[a.cuenta.tipo] - prioridad[b.cuenta.tipo]
      || a.cuenta.nombre.localeCompare(b.cuenta.nombre, 'es'));
}
