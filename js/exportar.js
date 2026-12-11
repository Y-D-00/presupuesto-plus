// ============================================================
// Exportar todo a un archivo de Excel con varias pestañas:
// Movimientos, Resumen por mes, Plan vs real, Cuentas, Cuotas,
// Plan y Objetivos.
//
// Los montos van como números (se pueden sumar en Excel). Todo lo
// que dice "pesos" está en pesos chilenos; los movimientos en dólares
// o euros traen además su moneda y su monto original.
// ============================================================

import { mesDe, sumarMeses, nombreMes } from './util.js';
import { describirMovimiento } from './movimientos.js';
import { TIPOS_CUENTA, nombreCuenta, cuentasActivas, estadoCuenta, resumenCuentas, ordenCuentas } from './cuentas.js';
import { MONEDAS, MONEDAS_EXTRANJERAS, monedaDe, aPesos } from './monedas.js';
import { valorCuota, cuotasPorPagar } from './cuotas.js';
import { resumenDelMes, progresoObjetivos } from './calculos.js';
import { planDelMes } from './plan.js';
import { crearXlsx } from './xlsx.js';

const pesos = (v) => ({ v, estilo: 'pesos' });
const decimal = (v) => (v === null || v === undefined || v === '' ? '' : { v, estilo: 'decimal' });
const fecha = (v) => ({ v, estilo: 'fecha' });
const mes = (v) => (v ? { v, estilo: 'mes' } : '');
const titulo = (v) => ({ v, estilo: 'titulo' });
const negrita = (v) => ({ v, estilo: 'negrita' });
const total = (v) => ({ v, estilo: 'pesosNegrita' });

// ---------- Movimientos ----------

function hojaMovimientos(datos) {
  const cuenta = (id) => datos.cuentas.find((c) => c.id === id);
  const filas = [['Fecha', 'Tipo', 'Categoría o cuentas', 'Detalle', 'Monto (pesos)', 'Cuenta', 'Tipo de cuenta', 'Banco',
    'Cuenta destino', 'Moneda', 'Monto en moneda', 'Cuotas', 'Valor cuota (pesos)', 'Primera cuota']];
  const ordenados = [...datos.movimientos].sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.creado || 0) - (b.creado || 0));
  for (const m of ordenados) {
    const { tipo, nombre } = describirMovimiento(datos, m);
    const traspaso = m.tipo === 'traspaso';
    const origen = cuenta(traspaso ? m.desdeId : m.cuentaId);
    const destino = traspaso ? cuenta(m.haciaId) : null;
    // Monto en dólares o euros, si lo hubo (en un traspaso, el de origen o, si no, el de destino)
    let otra = ['', ''];
    if (m.montoMoneda) otra = [m.moneda, m.montoMoneda];
    else if (m.montoDesde) otra = [monedaDe(origen), m.montoDesde];
    else if (m.montoHacia) otra = [monedaDe(destino), m.montoHacia];
    filas.push([
      fecha(m.fecha), tipo, nombre, m.detalle && m.detalle !== tipo ? m.detalle : '', pesos(m.monto),
      origen ? nombreCuenta(origen) : '', origen ? TIPOS_CUENTA[origen.tipo].nombre : '', origen?.banco || '',
      destino ? nombreCuenta(destino) : '',
      otra[0], decimal(otra[1]),
      m.cuotas || '', m.cuotas ? pesos(valorCuota(m, m.cuotas)) : '', mes(m.primerMes),
    ]);
  }
  return { nombre: 'Movimientos', filas };
}

// ---------- Resumen por mes y plan vs real ----------

/**
 * Meses del resumen: desde el mes de inicio del presupuesto (igual que en la app) hasta este mes.
 * Sin mes de inicio, desde el primer movimiento.
 */
export function mesesDelLibro(datos, fechaHoy) {
  const desde = datos.mesInicio || datos.movimientos.map((m) => mesDe(m.fecha)).sort()[0];
  if (!desde) return [];
  const lista = [];
  for (let m = desde, hasta = mesDe(fechaHoy); m <= hasta; m = sumarMeses(m, 1)) lista.push(m);
  return lista;
}

function hojaResumen(datos, fechaHoy, meses) {
  const filas = [['Mes', 'Ingresos esperados', 'Ingresos', 'Gastos fijos planeados', 'Gastos fijos',
    'Presupuesto categorías', 'Gastado en categorías', 'Total gastos', 'Ahorro', 'Meta de ahorro', 'Estado']];
  const suma = { ingresosEsperados: 0, ingresos: 0, fijosPlaneados: 0, gastosFijos: 0, presupuestado: 0,
    gastosVariables: 0, gastos: 0, ahorro: 0, metaAhorro: 0 };
  for (const m of meses) {
    const r = resumenDelMes(datos, m, fechaHoy);
    for (const k of Object.keys(suma)) suma[k] += r[k];
    filas.push([mes(m), pesos(r.ingresosEsperados), pesos(r.ingresos), pesos(r.fijosPlaneados), pesos(r.gastosFijos),
      pesos(r.presupuestado), pesos(r.gastosVariables), pesos(r.gastos), pesos(r.ahorro), pesos(r.metaAhorro),
      r.situacion === 'terminado' ? 'Terminado' : 'En curso']);
  }
  if (meses.length) {
    filas.push([negrita('Total'), total(suma.ingresosEsperados), total(suma.ingresos), total(suma.fijosPlaneados),
      total(suma.gastosFijos), total(suma.presupuestado), total(suma.gastosVariables), total(suma.gastos),
      total(suma.ahorro), total(suma.metaAhorro), '']);
  }
  return { nombre: 'Resumen por mes', filas };
}

function hojaPlanVsReal(datos, fechaHoy, meses) {
  const filas = [['Mes', 'Tipo', 'Nombre', 'Planeado', 'Real', 'Diferencia', 'Estado']];
  for (const m of meses) {
    const r = resumenDelMes(datos, m, fechaHoy);
    for (const c of r.categorias) {
      filas.push([mes(m), 'Categoría', c.nombre, pesos(c.presupuesto), pesos(c.gastado), pesos(c.restante),
        c.excedida ? 'Excedida' : 'Dentro del presupuesto']);
    }
    for (const f of r.fijos) {
      const estados = { pagado: 'Pagado', atrasado: 'Atrasado', pendiente: 'Pendiente' };
      filas.push([mes(m), 'Gasto fijo', f.nombre, pesos(f.monto), pesos(f.pagado), pesos(f.monto - f.pagado), estados[f.estado]]);
    }
    if (r.otrosGastos) filas.push([mes(m), 'Otros', 'Categorías eliminadas', '', pesos(r.otrosGastos), '', '']);
  }
  return { nombre: 'Plan vs real', filas };
}

// ---------- Cuentas, deudas y ahorro real ----------

function hojaCuentas(datos, fechaHoy) {
  const filas = [['Nombre', 'Tipo', 'Banco o persona', 'Últimos 4', 'Moneda', 'Saldo hoy (en su moneda)',
    'Cupo', 'Disponible', 'Saldo en pesos']];
  for (const c of cuentasActivas(datos).sort(ordenCuentas)) {
    const e = estadoCuenta(datos, c, fechaHoy);
    const moneda = monedaDe(c);
    // Saldo con signo: en crédito y deudas, negativo = lo que debes
    const enPesos = e.saldo === null ? null : aPesos(datos, e.saldo, moneda);
    const valor = (v) => (v === null || v === undefined ? '' : moneda === 'CLP' ? pesos(v) : decimal(v));
    filas.push([nombreCuenta(c), TIPOS_CUENTA[c.tipo].nombre, c.banco || '', c.ultimos4 || '', MONEDAS[moneda].nombre,
      e.saldo === null ? 'Sin saldo' : valor(e.saldo),
      c.tipo === 'credito' && c.cupo ? valor(c.cupo) : '',
      c.tipo === 'credito' ? valor(e.disponible) : '',
      enPesos === null ? '' : pesos(enPesos)]);
  }
  const r = resumenCuentas(datos, fechaHoy);
  filas.push([]);
  filas.push([titulo('Totales en pesos'), titulo('')]);
  filas.push(['Tu plata (débito, efectivo y ahorro)', pesos(r.tuPlata)]);
  if (r.hayCredito) {
    filas.push(['Cupo disponible en tarjetas', pesos(r.cupoDisponible)]);
    filas.push(['Usado en tarjetas', pesos(-r.usadoTarjetas)]);
  }
  if (r.listaPorCobrar.length) filas.push(['Te deben', pesos(r.porCobrar)]);
  if (r.listaDeudas.length) filas.push(['Deudas', pesos(-r.deudas)]);
  filas.push([negrita('Ahorro real'), total(r.ahorroReal)]);
  if (r.sinSaldo.length) filas.push([`No se suman (sin saldo anotado): ${r.sinSaldo.map(nombreCuenta).join(', ')}`]);
  if (r.sinValor.length) filas.push([`No se suman (falta el valor de la moneda): ${r.sinValor.map(nombreCuenta).join(', ')}`]);
  const valores = MONEDAS_EXTRANJERAS.filter((m) => datos.monedas?.[m]);
  if (valores.length) {
    filas.push([]);
    filas.push([titulo('Valor de las monedas'), titulo('Pesos'), titulo('Fecha'), titulo('Origen')]);
    for (const m of valores) {
      const v = datos.monedas[m];
      filas.push([`1 ${MONEDAS[m].singular}`, decimal(v.valor), fecha(v.fecha), v.fuente === 'manual' ? 'Escrito por ti' : v.fuente]);
    }
  }
  return { nombre: 'Cuentas', filas };
}

// ---------- Cuotas ----------

function hojaCuotas(datos, fechaHoy) {
  const c = cuotasPorPagar(datos, fechaHoy, 12);
  const filas = [['Fecha de compra', 'Compra', 'Detalle', 'Cuenta', 'Total (pesos)', 'Cuotas', 'Valor cuota', 'Pagadas',
    'Quedan', 'Por pagar', 'Próxima cuota', 'Última cuota']];
  for (const compra of c.compras) {
    const m = compra.movimiento;
    const cuenta = datos.cuentas.find((x) => x.id === m.cuentaId);
    filas.push([fecha(m.fecha), describirMovimiento(datos, m).nombre, m.detalle || '', cuenta ? nombreCuenta(cuenta) : '',
      pesos(m.monto), m.cuotas, pesos(compra.valorCuota), compra.pagadas, compra.restantes, pesos(compra.pendiente),
      mes(compra.proximoMes), mes(compra.ultimoMes)]);
  }
  if (c.compras.length) filas.push([negrita('Total por pagar'), '', '', '', '', '', '', '', '', total(c.total)]);
  filas.push([]);
  filas.push([titulo('Mes'), titulo('Cuotas de ese mes')]);
  for (const p of c.porMes) filas.push([mes(p.mes), pesos(p.monto)]);
  return { nombre: 'Cuotas', filas };
}

// ---------- Plan y objetivos ----------

function hojaPlan(datos, fechaHoy) {
  const actual = mesDe(fechaHoy);
  const plan = planDelMes(datos, actual);
  const filas = [['Mes', 'Tipo', 'Nombre', 'Monto', 'Día']];
  for (const i of plan.ingresos) filas.push([mes(actual), 'Ingreso esperado', i.nombre, pesos(i.monto), i.dia || '']);
  for (const f of plan.fijos) filas.push([mes(actual), 'Gasto fijo', f.nombre, pesos(f.monto), f.dia || '']);
  for (const c of plan.categorias) filas.push([mes(actual), 'Categoría', c.nombre, pesos(c.monto), '']);
  filas.push([mes(actual), 'Meta de ahorro', 'Meta de ahorro', pesos(plan.metaAhorro), '']);
  return { nombre: `Plan ${nombreMes(actual)}`, filas };
}

function hojaObjetivos(datos, fechaHoy) {
  const p = progresoObjetivos(datos, fechaHoy);
  const filas = [['Objetivo', 'Meta', 'Ahorrado', 'Falta', 'Avance', 'Parte del ahorro', 'Fecha límite', 'Falta al mes']];
  for (const o of p.objetivos) {
    filas.push([o.nombre, pesos(o.meta || 0), pesos(o.actual), pesos(o.falta), { v: o.avance / 100, estilo: 'porcentaje' },
      { v: (Number(o.porcentaje) || 0) / 100, estilo: 'porcentaje' }, mes(o.fechaLimite), o.faltaAlMes === null ? '' : pesos(o.faltaAlMes)]);
  }
  filas.push([]);
  filas.push([negrita('Ahorro confirmado (meses terminados)'), total(p.confirmado)]);
  return { nombre: 'Objetivos', filas };
}

/** Todas las pestañas del archivo. */
export function hojasDelLibro(datos, fechaHoy) {
  const meses = mesesDelLibro(datos, fechaHoy);
  return [
    hojaMovimientos(datos),
    hojaResumen(datos, fechaHoy, meses),
    hojaPlanVsReal(datos, fechaHoy, meses),
    hojaCuentas(datos, fechaHoy),
    hojaCuotas(datos, fechaHoy),
    hojaPlan(datos, fechaHoy),
    hojaObjetivos(datos, fechaHoy),
  ];
}

/** El archivo .xlsx listo para guardar o compartir. */
export function archivoExcel(datos, fechaHoy, ahora = new Date()) {
  return crearXlsx(hojasDelLibro(datos, fechaHoy), ahora);
}
