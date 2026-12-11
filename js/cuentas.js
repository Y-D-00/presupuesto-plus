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
//
// DEUDAS Y "ME DEBEN" se guardan como cuentas especiales:
// - Una deuda (crédito de consumo, préstamo de alguien…) tiene saldo
//   negativo: lo que debes. Pagar una cuota es un traspaso desde tu
//   cuenta hacia la deuda.
// - "Me deben" tiene saldo positivo: lo que te deben. Cuando te pagan,
//   es un traspaso desde "me deben" hacia tu cuenta.
// - Ahorro real = tu plata + lo que te deben − lo usado en tarjetas − tus deudas.
// ============================================================

import { nuevoId, hoy } from './util.js';
import { gastosDelMes } from './cuotas.js';
import { MONEDAS, monedaDe, redondear, aPesos, valorMoneda, valorObligatorio, convertirMontos } from './monedas.js';

export const TIPOS_CUENTA = {
  debito: { nombre: 'Débito', ejemplo: 'Cuenta corriente, cuenta vista o RUT' },
  credito: { nombre: 'Crédito', ejemplo: 'Tarjeta de crédito' },
  efectivo: { nombre: 'Efectivo', ejemplo: 'Billetera' },
  ahorro: { nombre: 'Ahorro', ejemplo: 'Cuenta de ahorro o depósito' },
  deuda: { nombre: 'Deuda', ejemplo: 'Crédito de consumo, préstamo' },
  porCobrar: { nombre: 'Me deben', ejemplo: 'Préstamo a alguien, pago pendiente' },
};

// Cuentas normales (con plata), en el orden en que se muestran
export const ORDEN_TIPOS = ['debito', 'credito', 'efectivo', 'ahorro'];
// Deudas y lo que te deben
export const TIPOS_DEUDA = ['deuda', 'porCobrar'];
const ORDEN_TODOS = [...ORDEN_TIPOS, ...TIPOS_DEUDA];
export const ordenTipo = (tipo) => ORDEN_TODOS.indexOf(tipo);
export const esDeuda = (cuenta) => TIPOS_DEUDA.includes(cuenta.tipo);
// En estas el saldo se guarda en negativo (lo que debes)
const SALDO_NEGATIVO = ['credito', 'deuda'];

const diaValido = (dia) => Number.isInteger(dia) && dia >= 1 && dia <= 31;

/** Revisa y ordena los campos de una cuenta. Lanza un error con explicación si falta algo. */
export function limpiarCuenta({ nombre, tipo, banco, ultimos4, diaCorte, diaPago, cupo, cuotaMensual, moneda, vence }) {
  const sinDigitos = tipo === 'efectivo' || TIPOS_DEUDA.includes(tipo);
  const limpio = {
    nombre: String(nombre || '').trim(),
    tipo,
    banco: tipo === 'efectivo' ? '' : String(banco || '').trim(),
    ultimos4: sinDigitos ? '' : String(ultimos4 || '').trim(),
  };
  // Moneda: solo se guarda si no es pesos
  const enMoneda = MONEDAS[moneda] ? moneda : 'CLP';
  if (enMoneda !== 'CLP') limpio.moneda = enMoneda;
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
    const cupoRedondo = redondear(cupo, enMoneda);
    if (cupoRedondo > 0) limpio.cupo = cupoRedondo;
  }
  // Vencimiento impreso en la tarjeta (débito o crédito), como 'AAAA-MM'. Opcional. Ver alarmas.js
  if (['debito', 'credito'].includes(tipo) && vence) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(vence)) throw new Error('Elige el mes y año de vencimiento de la tarjeta (o déjalo vacío).');
    limpio.vence = vence;
  }
  if (tipo === 'deuda') {
    // Opcionales: cuánto pagas al mes y qué día (para proponer el pago y estimar cuántas cuotas quedan)
    const cuota = redondear(cuotaMensual, enMoneda);
    if (cuota > 0) limpio.cuotaMensual = cuota;
    if (diaPago !== undefined && diaPago !== '' && diaPago !== null) {
      limpio.diaPago = Number(diaPago);
      if (!diaValido(limpio.diaPago)) throw new Error('El día de pago debe ser un número entre 1 y 31 (o déjalo vacío).');
    }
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
  const redondo = redondear(monto, monedaDe(cuenta));
  cuenta.saldoInicial = SALDO_NEGATIVO.includes(cuenta.tipo) ? -redondo : redondo;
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
  if (monedaDe(limpio) !== monedaDe(cuenta) && movimientosDeCuenta(datos, id)) {
    throw new Error('No se puede cambiar la moneda de una cuenta que ya tiene movimientos. '
      + 'Agrega una cuenta nueva en la otra moneda.');
  }
  delete cuenta.moneda;
  // Si deja de ser de crédito (o deuda), se borran sus días de corte, de pago, su cupo y su cuota
  delete cuenta.diaCorte;
  delete cuenta.diaPago;
  delete cuenta.cupo;
  delete cuenta.cuotaMensual;
  delete cuenta.vence;
  Object.assign(cuenta, limpio);
  fijarSaldo(cuenta, campos.saldoHoy, ahora);
  return cuenta;
}

/**
 * Agrega una deuda o algo que te deben. `campos.saldoHoy`: cuánto debes (o te deben) en total hoy.
 * `campos.prestamo` (opcional): { cuentaId, monto } si es un préstamo nuevo. En una deuda, la
 * plata que llegó a tu cuenta; en "me deben", la que salió de tu cuenta. Se registra como traspaso.
 */
export function agregarDeuda(datos, campos, ahora = new Date()) {
  const debo = campos.tipo === 'deuda';
  if (!TIPOS_DEUDA.includes(campos.tipo)) throw new Error('Elige si es una deuda o algo que te deben.');
  const moneda = MONEDAS[campos.moneda] ? campos.moneda : 'CLP';
  const total = redondear(campos.saldoHoy, moneda);
  if (total <= 0) throw new Error(debo ? 'Escribe cuánto debes en total (con intereses).' : 'Escribe cuánto te deben.');
  const p = campos.prestamo;
  const monto = p ? redondear(p.monto, moneda) : 0;
  if (p) {
    if (!p.cuentaId) throw new Error(debo ? 'Elige a qué cuenta llegó la plata.' : 'Elige de qué cuenta salió la plata.');
    if (monedaDe(datos.cuentas.find((c) => c.id === p.cuentaId)) !== moneda) {
      throw new Error(`La cuenta debe estar en ${MONEDAS[moneda].nombre.toLowerCase()}, igual que ${debo ? 'la deuda' : 'el préstamo'}.`);
    }
    if (moneda !== 'CLP') valorObligatorio(datos, moneda); // se revisa antes de crear nada
    if (monto <= 0) throw new Error(debo ? 'Escribe cuánto te prestaron.' : 'Escribe cuánto prestaste.');
    if (monto > total) {
      throw new Error(debo ? 'Lo que te prestaron no puede ser más que el total que pagarás.'
        : 'Lo que prestaste no puede ser más de lo que te deben.');
    }
  }
  // El saldo se anota un segundo antes del traspaso, para que el traspaso cuente encima
  const antes = new Date(ahora.getTime() - 1000);
  const cuenta = agregarCuenta(datos, { ...campos, saldoHoy: total - monto }, antes);
  if (monto) {
    datos.movimientos.push({
      id: nuevoId(), creado: ahora.getTime(),
      ...convertirMontos(datos, {
        tipo: 'traspaso', fecha: hoy(ahora), monto,
        detalle: debo ? 'Préstamo recibido' : 'Préstamo entregado',
        desdeId: debo ? cuenta.id : p.cuentaId,
        haciaId: debo ? p.cuentaId : cuenta.id,
      }),
    });
  }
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
    if (!cuenta || !(cuenta.tipo in porTipo)) { porTipo.sinCuenta += m.monto; continue; }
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

/**
 * Cuánto cambia el saldo de una cuenta con un movimiento (+ entra plata, − sale), en la moneda
 * de la cuenta: si el movimiento guarda un monto en otra moneda, se usa ese.
 */
export function efectoEnCuenta(m, id) {
  if (m.tipo === 'traspaso') {
    return (m.haciaId === id ? (m.montoHacia ?? m.monto) : 0) - (m.desdeId === id ? (m.montoDesde ?? m.monto) : 0);
  }
  if (m.cuentaId !== id) return 0;
  const monto = m.montoMoneda ?? m.monto;
  return m.tipo === 'ingreso' ? monto : -monto;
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
  const bruto = saldoCuenta(datos, cuenta, fechaHoy);
  if (bruto === null) return { saldo: null, disponible: null };
  const saldo = redondear(bruto, monedaDe(cuenta)); // evita restos como 0,30000000000000004
  const r = (x) => redondear(x, monedaDe(cuenta));
  if (cuenta.tipo === 'deuda') {
    const debes = -saldo;
    const cuotasRestantes = cuenta.cuotaMensual && debes > 0
      ? Math.ceil(Number((debes / cuenta.cuotaMensual).toFixed(6))) : null;
    return { saldo, debes, disponible: null, cuotasRestantes };
  }
  if (cuenta.tipo === 'porCobrar') return { saldo, teDeben: saldo, disponible: null };
  if (cuenta.tipo !== 'credito') return { saldo, disponible: saldo };
  return { saldo, usado: -saldo, cupo: cuenta.cupo || 0, disponible: cuenta.cupo ? r(cuenta.cupo + saldo) : null };
}

export const ordenCuentas = (a, b) => ordenTipo(a.tipo) - ordenTipo(b.tipo)
  || a.nombre.localeCompare(b.nombre, 'es');

/**
 * Cuánto tienes hoy: en total y separado por banco.
 * tuPlata: débito + efectivo + ahorro. cupoDisponible y usadoTarjetas: tarjetas de crédito.
 * deudas / porCobrar: lo que debes y lo que te deben (con su lista).
 * ahorroReal = tuPlata + porCobrar − usadoTarjetas − deudas.
 * Todos los totales van en PESOS: las cuentas en dólares o euros se convierten con el valor de hoy.
 * sinSaldo: cuentas a las que aún no se les anota el saldo (no se suman).
 * sinValor: cuentas en otra moneda cuyo valor en pesos aún no se sabe (no se suman).
 */
export function resumenCuentas(datos, fechaHoy) {
  const total = { tuPlata: 0, cupoDisponible: 0, usadoTarjetas: 0, hayCredito: false, deudas: 0, porCobrar: 0 };
  const bancos = new Map();
  const sinSaldo = [];
  const sinValor = [];
  const listaDeudas = [];
  const listaPorCobrar = [];
  for (const cuenta of cuentasActivas(datos).sort(ordenCuentas)) {
    const estado = estadoCuenta(datos, cuenta, fechaHoy);
    const moneda = monedaDe(cuenta);
    const enPesos = (monto) => aPesos(datos, monto, moneda);
    const sinValorConocido = estado.saldo !== null && valorMoneda(datos, moneda) === null;
    if (esDeuda(cuenta)) {
      (cuenta.tipo === 'deuda' ? listaDeudas : listaPorCobrar).push({ cuenta, ...estado });
      if (estado.saldo === null) { sinSaldo.push(cuenta); continue; }
      if (sinValorConocido) { sinValor.push(cuenta); continue; }
      if (cuenta.tipo === 'deuda') total.deudas += enPesos(estado.debes);
      else total.porCobrar += enPesos(estado.teDeben);
      continue;
    }
    const nombreGrupo = cuenta.tipo === 'efectivo' ? 'Efectivo' : (cuenta.banco || 'Sin banco');
    if (!bancos.has(nombreGrupo)) bancos.set(nombreGrupo, { banco: nombreGrupo, tuPlata: 0, cupoDisponible: 0, cuentas: [] });
    const grupo = bancos.get(nombreGrupo);
    grupo.cuentas.push({ cuenta, ...estado });
    if (cuenta.tipo === 'credito') total.hayCredito = true;
    if (estado.saldo === null) { sinSaldo.push(cuenta); continue; }
    if (sinValorConocido) { sinValor.push(cuenta); continue; }
    if (cuenta.tipo === 'credito') {
      total.usadoTarjetas += enPesos(estado.usado);
      if (estado.disponible !== null) {
        total.cupoDisponible += enPesos(estado.disponible);
        grupo.cupoDisponible += enPesos(estado.disponible);
      }
    } else {
      total.tuPlata += enPesos(estado.saldo);
      grupo.tuPlata += enPesos(estado.saldo);
    }
  }
  const alFinal = (nombre) => (nombre === 'Sin banco' ? 2 : nombre === 'Efectivo' ? 1 : 0);
  const lista = [...bancos.values()].sort((a, b) => alFinal(a.banco) - alFinal(b.banco)
    || a.banco.localeCompare(b.banco, 'es'));
  return {
    ...total,
    ahorroReal: total.tuPlata + total.porCobrar - total.usadoTarjetas - total.deudas,
    bancos: lista,
    listaDeudas,
    listaPorCobrar,
    sinSaldo,
    sinValor,
  };
}

/** Cuánto falta en una cuenta que quedó en negativo (0 si no falta). No aplica a crédito. */
export function faltanteEnCuenta(datos, id, fechaHoy) {
  const cuenta = datos.cuentas.find((c) => c.id === id);
  if (!cuenta || !['debito', 'efectivo', 'ahorro'].includes(cuenta.tipo)) return 0;
  const saldo = saldoCuenta(datos, cuenta, fechaHoy);
  return saldo !== null && saldo < 0 ? -saldo : 0;
}

/**
 * Cuentas con las que se puede cubrir lo que falta: ahorros y tarjetas de crédito primero,
 * después las demás con saldo. Las de crédito sin cupo anotado también aparecen.
 * Solo cuentas en la misma moneda.
 */
export function cuentasParaCubrir(datos, id, fechaHoy) {
  const prioridad = { ahorro: 0, credito: 1, debito: 2, efectivo: 3 };
  const moneda = monedaDe(datos.cuentas.find((c) => c.id === id));
  return cuentasActivas(datos)
    .filter((c) => c.id !== id && !esDeuda(c) && monedaDe(c) === moneda)
    .map((cuenta) => ({ cuenta, disponible: estadoCuenta(datos, cuenta, fechaHoy).disponible }))
    .filter((o) => (o.disponible === null ? o.cuenta.tipo === 'credito' : o.disponible > 0))
    .sort((a, b) => prioridad[a.cuenta.tipo] - prioridad[b.cuenta.tipo]
      || a.cuenta.nombre.localeCompare(b.cuenta.nombre, 'es'));
}
