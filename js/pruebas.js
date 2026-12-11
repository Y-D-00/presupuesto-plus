// ============================================================
// Pruebas de las reglas de cálculo.
// Se ejecutan abriendo pruebas.html. Usan datos de EJEMPLO
// inventados para la prueba; no leen ni tocan tus datos reales.
// ============================================================

import { datosVacios, adaptar, VERSION_DATOS } from './datos.js';
import { pesos, leerMonto, sumarMeses, diasDelMes } from './util.js';
import {
  valorEnMes, planDelMes, cambiarDesde, cambiarSoloMes, quitarCambioMes, eliminarDesde, agregarItem,
} from './plan.js';
import { limpiarMovimiento, movimientosDelMes, describirMovimiento, agregarMovimiento, actualizarMovimiento } from './movimientos.js';
import { crearRespaldo, leerRespaldo, movimientosACSV } from './respaldo.js';
import {
  limpiarCuenta, agregarCuenta, actualizarCuenta, quitarCuenta, nombreCuenta, ultimaCuentaUsada, gastoPorCuenta,
  saldoCuenta, estadoCuenta, resumenCuentas, faltanteEnCuenta, cuentasParaCubrir, movimientosDeCuenta,
  agregarDeuda,
} from './cuentas.js';
import {
  mesesEntre, diasQueQuedan, totalesDelMes, categoriasDelMes, puedoGastar, estadoFijos,
  ahorroConfirmado, resumenDelMes, vistaAnual, sumaPorcentajes, progresoObjetivos, gastoPorAsignacion, planVsReal,
} from './calculos.js';
import { primerMesCuota, valorCuota, gastosDelMes, cuotasPorPagar } from './cuotas.js';
import {
  dinero, leerMontoMoneda, formatoAlEscribir, fijarValorMoneda, faltaActualizar, actualizarValores, convertir,
} from './monedas.js';
import { crc32, columna, fechaExcel, crearXlsx } from './xlsx.js';
import { hojasDelLibro, mesesDelLibro } from './exportar.js';
import { fechaVencimiento, fechasDeAviso, avisosVencimiento, textoPlazo, calendarioVencimientos, venceCorto } from './alarmas.js';

// ---------- Mini herramienta de pruebas ----------

const resultados = [];
let grupoActual = '';

function grupo(nombre) { grupoActual = nombre; }

const pendientes = [];
function prueba(nombre, fn) {
  const registro = { grupo: grupoActual, nombre, ok: true };
  resultados.push(registro);
  const fallo = (error) => { registro.ok = false; registro.error = error.message; };
  try {
    const resultado = fn();
    // Pruebas que esperan algo (por ejemplo, una respuesta simulada de internet)
    if (resultado instanceof Promise) pendientes.push(resultado.catch(fallo));
  } catch (error) {
    fallo(error);
  }
}

function igual(obtenido, esperado, texto = '') {
  const a = JSON.stringify(obtenido);
  const b = JSON.stringify(esperado);
  if (a !== b) throw new Error(`${texto ? texto + ': ' : ''}se esperaba ${b} y se obtuvo ${a}`);
}

function lanzaError(fn, parteDelMensaje) {
  try { fn(); } catch (error) {
    if (!error.message.includes(parteDelMensaje)) throw new Error(`mensaje inesperado: "${error.message}"`);
    return;
  }
  throw new Error('se esperaba un error y no hubo');
}

// ---------- Datos de ejemplo ----------

const item = (id, nombre, monto, extra = {}) => ({
  id, nombre, desde: '2026-10', hasta: null,
  valores: [{ desde: '2026-10', monto, ...extra }], ajustes: {},
});

let contador = 0;
const mov = (tipo, fecha, monto, extra = {}) => ({
  id: `m${++contador}`, creado: contador, tipo, fecha, monto, detalle: '', ...extra,
});

/**
 * Ejemplo: sueldo $1.000.000; arriendo $400.000 (día 5) y luz $30.000 (día 20);
 * categorías: supermercado $200.000, salidas $100.000, transporte $50.000.
 * "Hoy" en las pruebas es el 7 de diciembre de 2026.
 */
function ejemplo() {
  const d = datosVacios();
  d.mesInicio = '2026-10';
  d.ingresos = [item('sueldo', 'Sueldo', 1000000)];
  d.fijos = [item('arriendo', 'Arriendo', 400000, { dia: 5 }), item('luz', 'Luz', 30000, { dia: 20 })];
  d.categorias = [
    item('super', 'Supermercado', 200000),
    item('salidas', 'Salidas', 100000),
    item('transporte', 'Transporte', 50000),
  ];
  d.movimientos = [
    // Septiembre (antes del mes de inicio: no cuenta para el ahorro confirmado)
    mov('ingreso', '2026-09-01', 999999, { ingresoId: 'sueldo' }),
    // Octubre: ahorro +300.000
    mov('ingreso', '2026-10-01', 1000000, { ingresoId: 'sueldo' }),
    mov('gasto', '2026-10-05', 400000, { fijoId: 'arriendo' }),
    mov('gasto', '2026-10-10', 300000, { categoriaId: 'super' }),
    // Noviembre: ahorro −50.000
    mov('ingreso', '2026-11-01', 500000, { ingresoId: null }),
    mov('gasto', '2026-11-05', 400000, { fijoId: 'arriendo' }),
    mov('gasto', '2026-11-12', 150000, { categoriaId: 'salidas' }),
    // Diciembre (mes en curso)
    mov('ingreso', '2026-12-01', 1000000, { ingresoId: 'sueldo' }),
    mov('gasto', '2026-12-02', 50000, { categoriaId: 'super' }),
    mov('gasto', '2026-12-03', 130000, { categoriaId: 'salidas' }), // se pasa por 30.000
  ];
  return d;
}

const HOY = '2026-12-07';

// ---------- Pruebas ----------

grupo('Formato y fechas');
prueba('Pesos chilenos sin decimales y con puntos', () => {
  igual(pesos(1234567), '$1.234.567');
  igual(pesos(0), '$0');
  igual(pesos(1500.6), '$1.501');
  igual(pesos(-100000), '−$100.000', 'negativo');
});
prueba('Leer montos escritos con puntos o signo $', () => {
  igual(leerMonto('$ 12.500'), 12500);
  igual(leerMonto(''), 0);
});
prueba('Sumar y restar meses cruzando el año', () => {
  igual(sumarMeses('2026-12', 1), '2027-01');
  igual(sumarMeses('2027-01', -1), '2026-12');
  igual(mesesEntre('2026-12', '2027-04'), 4);
});
prueba('Días de cada mes, incluido febrero bisiesto', () => {
  igual(diasDelMes('2026-12'), 31);
  igual(diasDelMes('2027-02'), 28);
  igual(diasDelMes('2028-02'), 29);
});
prueba('Días que quedan incluyen hoy', () => {
  igual(diasQueQuedan('2026-12', HOY), 25, '7 al 31 de diciembre');
  igual(diasQueQuedan('2026-12', '2026-12-31'), 1, 'último día');
  igual(diasQueQuedan('2026-11', HOY), 0, 'mes pasado');
  igual(diasQueQuedan('2027-01', HOY), 31, 'mes futuro');
});

grupo('Ahorro del mes = ingresos recibidos − todos los gastos');
prueba('Diciembre: 1.000.000 − (50.000 + 130.000) = 820.000', () => {
  const t = totalesDelMes(ejemplo(), '2026-12');
  igual(t.ingresos, 1000000);
  igual(t.gastos, 180000);
  igual(t.ahorro, 820000);
});
prueba('Los gastos fijos registrados también se restan', () => {
  igual(totalesDelMes(ejemplo(), '2026-10').ahorro, 300000);
});
prueba('El ahorro puede ser negativo', () => {
  igual(totalesDelMes(ejemplo(), '2026-11').ahorro, -50000);
});
prueba('Los ingresos ESPERADOS no cuentan, solo los recibidos', () => {
  igual(totalesDelMes(ejemplo(), '2027-01').ingresos, 0);
});
prueba('Un exceso en una categoría reduce el ahorro', () => {
  const d = ejemplo();
  const antes = totalesDelMes(d, '2026-12').ahorro;
  d.movimientos.push(mov('gasto', '2026-12-04', 10000, { categoriaId: 'salidas' }));
  igual(totalesDelMes(d, '2026-12').ahorro, antes - 10000);
});

grupo('Categorías: presupuestado, gastado y restante');
prueba('Restante y exceso de cada categoría', () => {
  const c = categoriasDelMes(ejemplo(), '2026-12');
  igual(c.map((x) => [x.nombre, x.presupuesto, x.gastado, x.restante, x.excedida, x.exceso]), [
    ['Supermercado', 200000, 50000, 150000, false, 0],
    ['Salidas', 100000, 130000, -30000, true, 30000],
    ['Transporte', 50000, 0, 50000, false, 0],
  ]);
});
prueba('Gastar exactamente el presupuesto no es exceso', () => {
  const d = ejemplo();
  d.movimientos.push(mov('gasto', '2026-12-05', 50000, { categoriaId: 'transporte' }));
  const t = categoriasDelMes(d, '2026-12').find((x) => x.id === 'transporte');
  igual([t.restante, t.excedida], [0, false]);
});

grupo('Puedes gastar (total y por día)');
prueba('Suma solo lo que queda en categorías no excedidas: 150.000 + 50.000', () => {
  igual(puedoGastar(ejemplo(), '2026-12', HOY).total, 200000);
});
prueba('El exceso de una categoría NO descuenta de las otras', () => {
  const d = ejemplo();
  d.movimientos.push(mov('gasto', '2026-12-06', 500000, { categoriaId: 'salidas' }));
  igual(puedoGastar(d, '2026-12', HOY).total, 200000);
});
prueba('Los gastos fijos no cambian cuánto puedes gastar', () => {
  const d = ejemplo();
  d.movimientos.push(mov('gasto', '2026-12-05', 400000, { fijoId: 'arriendo' }));
  igual(puedoGastar(d, '2026-12', HOY).total, 200000);
});
prueba('Por día = 200.000 / 25 días = 8.000', () => {
  igual(puedoGastar(ejemplo(), '2026-12', HOY), { total: 200000, dias: 25, porDia: 8000 });
});
prueba('Por día se redondea hacia abajo (sin decimales)', () => {
  igual(puedoGastar(ejemplo(), '2026-12', '2026-12-29').porDia, Math.floor(200000 / 3));
});
prueba('En un mes terminado, por día es 0', () => {
  igual(puedoGastar(ejemplo(), '2026-11', HOY).porDia, 0);
});

grupo('Estado de los gastos fijos');
prueba('Sin pago: atrasado si pasó el día, pendiente si no ha llegado', () => {
  const f = estadoFijos(ejemplo(), '2026-12', HOY);
  igual(f.map((x) => [x.nombre, x.estado]), [['Arriendo', 'atrasado'], ['Luz', 'pendiente']]);
});
prueba('Con pago registrado en el mes: pagado', () => {
  const d = ejemplo();
  d.movimientos.push(mov('gasto', '2026-12-06', 410000, { fijoId: 'arriendo' }));
  const a = estadoFijos(d, '2026-12', HOY)[0];
  igual([a.estado, a.pagado], ['pagado', 410000]);
});
prueba('El mismo día de pago todavía es pendiente', () => {
  igual(estadoFijos(ejemplo(), '2026-12', '2026-12-05')[0].estado, 'pendiente');
});
prueba('Mes terminado sin pago: atrasado; mes futuro: pendiente', () => {
  igual(estadoFijos(ejemplo(), '2026-11', HOY)[1].estado, 'atrasado');
  igual(estadoFijos(ejemplo(), '2027-01', HOY)[0].estado, 'pendiente');
});
prueba('Día 31 en febrero se cobra el último día del mes', () => {
  const d = ejemplo();
  d.fijos[0].valores[0].dia = 31;
  igual(estadoFijos(d, '2027-02', HOY)[0].dia, 28);
});

grupo('Ahorro confirmado (meses terminados)');
prueba('Octubre (+300.000) + noviembre (−50.000) = 250.000', () => {
  const a = ahorroConfirmado(ejemplo(), HOY);
  igual(a.total, 250000);
  igual(a.meses.map((m) => m.mes), ['2026-10', '2026-11']);
});
prueba('El mes en curso no se incluye (es provisional)', () => {
  const r = resumenDelMes(ejemplo(), '2026-12', HOY);
  igual([r.situacion, r.provisional], ['en curso', true]);
  igual(resumenDelMes(ejemplo(), '2026-11', HOY).provisional, false);
});
prueba('Los meses antes del mes de inicio no cuentan', () => {
  const d = ejemplo();
  d.mesInicio = '2026-11';
  igual(ahorroConfirmado(d, HOY).total, -50000);
});
prueba('Sin mes de inicio, el ahorro confirmado es 0', () => {
  const d = ejemplo();
  d.mesInicio = null;
  igual(ahorroConfirmado(d, HOY).total, 0);
});

grupo('Objetivos');
function conObjetivos(d) {
  d.objetivos = [
    { id: 'emergencia', nombre: 'Fondo de emergencia', meta: 1000000, inicial: 100000, fechaLimite: '2027-04', porcentaje: 50 },
    { id: 'viaje', nombre: 'Viaje', meta: 300000, inicial: 0, fechaLimite: '2026-11', porcentaje: 30 },
    { id: 'compra', nombre: 'Compra grande', meta: 50000, inicial: 10000, fechaLimite: null, porcentaje: 20 },
  ];
  return d;
}
prueba('Objetivo = inicial + ahorro confirmado × porcentaje', () => {
  const p = progresoObjetivos(conObjetivos(ejemplo()), HOY);
  igual(p.objetivos.map((o) => o.actual), [100000 + 125000, 75000, 10000 + 50000]);
});
prueba('Si el ahorro confirmado es negativo, solo cuenta el ahorro inicial', () => {
  const d = conObjetivos(ejemplo());
  d.mesInicio = '2026-11';
  const p = progresoObjetivos(d, HOY);
  igual(p.objetivos.map((o) => o.actual), [100000, 0, 10000]);
});
prueba('Los porcentajes deben sumar 100%', () => {
  const d = conObjetivos(ejemplo());
  igual(progresoObjetivos(d, HOY).porcentajesOk, true);
  d.objetivos[2].porcentaje = 10;
  igual(sumaPorcentajes(d.objetivos), 90);
  igual(progresoObjetivos(d, HOY).porcentajesOk, false);
});
prueba('Cuánto falta al mes: 775.000 / 5 meses (dic a abr) = 155.000', () => {
  const o = progresoObjetivos(conObjetivos(ejemplo()), HOY).objetivos[0];
  igual([o.falta, o.mesesRestantes, o.faltaAlMes], [775000, 5, 155000]);
});
prueba('Falta al mes se redondea hacia arriba para alcanzar la meta', () => {
  const d = conObjetivos(ejemplo());
  d.objetivos[0].fechaLimite = '2027-02'; // 3 meses
  igual(progresoObjetivos(d, HOY).objetivos[0].faltaAlMes, Math.ceil(775000 / 3));
});
prueba('Fecha límite pasada sin llegar a la meta: vencido', () => {
  const o = progresoObjetivos(conObjetivos(ejemplo()), HOY).objetivos[1];
  igual([o.vencido, o.mesesRestantes, o.faltaAlMes], [true, 0, 225000]);
});
prueba('Meta alcanzada: completado, falta 0 y avance 100%', () => {
  const o = progresoObjetivos(conObjetivos(ejemplo()), HOY).objetivos[2];
  igual([o.completado, o.falta, o.avance], [true, 0, 100]);
});

grupo('Resumen y vista anual');
prueba('Resumen de diciembre: presupuestado, gastado y alertas', () => {
  const r = resumenDelMes(ejemplo(), '2026-12', HOY);
  igual([r.presupuestado, r.gastadoCategorias, r.excedidas.map((c) => c.nombre)],
    [350000, 180000, ['Salidas']]);
  igual([r.ingresosEsperados, r.fijosPlaneados], [1000000, 430000]);
});
prueba('Gastos de una categoría eliminada siguen restando del ahorro', () => {
  const d = ejemplo();
  eliminarDesde(d, 'categorias', 'transporte', '2026-12');
  d.movimientos.push(mov('gasto', '2026-12-04', 7000, { categoriaId: 'transporte' }));
  const r = resumenDelMes(d, '2026-12', HOY);
  igual([r.otrosGastos, r.ahorro], [7000, 813000]);
});
prueba('Vista anual 2026: totales del año', () => {
  const v = vistaAnual(ejemplo(), 2026, HOY);
  igual(v.meses.length, 12);
  igual([v.ingresos, v.gastos, v.ahorro], [3499999, 1430000, 2069999]);
  igual([v.meses[10].situacion, v.meses[11].situacion], ['terminado', 'en curso']);
});

prueba('Gráfico "¿En qué gastaste?": de mayor a menor, con fijos y porcentajes', () => {
  const d = ejemplo();
  d.movimientos.push(mov('gasto', '2026-12-05', 400000, { fijoId: 'arriendo' }));
  const r = resumenDelMes(d, '2026-12', HOY);
  const g = gastoPorAsignacion(r);
  // Total diciembre: 400.000 + 130.000 + 50.000 = 580.000 (sin montos en cero)
  igual(g.map((i) => [i.nombre, i.monto, i.tipo, i.parte]), [
    ['Arriendo', 400000, 'fijo', 69],
    ['Salidas', 130000, 'categoria', 22],
    ['Supermercado', 50000, 'categoria', 9],
  ]);
});
prueba('Gráfico: lo de categorías eliminadas aparece como "Otros"', () => {
  const d = ejemplo();
  eliminarDesde(d, 'categorias', 'transporte', '2026-12');
  d.movimientos.push(mov('gasto', '2026-12-04', 7000, { categoriaId: 'transporte' }));
  const g = gastoPorAsignacion(resumenDelMes(d, '2026-12', HOY));
  igual(g[g.length - 1], { nombre: 'Otros', monto: 7000, tipo: 'otro', parte: 4 });
  igual(g.reduce((s, i) => s + i.monto, 0), 187000);
});

grupo('Plan vs real');
prueba('Diciembre: lo planeado contra lo registrado', () => {
  const g = Object.fromEntries(planVsReal(resumenDelMes(ejemplo(), '2026-12', HOY)).map((f) => [f.id, [f.plan, f.real, f.diferencia, f.estado]]));
  // Plan: ingresos 1.000.000; fijos 430.000; categorías 350.000 → gastos 780.000; ahorro 220.000
  igual(g.ingresos, [1000000, 1000000, 0, 'igual']);
  igual(g.fijos, [430000, 0, -430000, 'mejor']);
  igual(g.variables, [350000, 180000, -170000, 'mejor']);
  igual(g.gastos, [780000, 180000, -600000, 'mejor']);
  igual(g.ahorro, [220000, 820000, 600000, 'mejor']);
});
prueba('Gastar más de lo planeado o recibir menos es "peor"', () => {
  const g = Object.fromEntries(planVsReal(resumenDelMes(ejemplo(), '2026-11', HOY)).map((f) => [f.id, [f.real, f.diferencia, f.estado]]));
  // Noviembre: llegaron 500.000 de 1.000.000; categorías 150.000 de 350.000; fijos 400.000 de 430.000
  igual(g.ingresos, [500000, -500000, 'peor']);
  igual(g.ahorro, [-50000, -270000, 'peor']);
  const d = ejemplo();
  d.movimientos.push(mov('gasto', '2026-11-20', 250000, { categoriaId: 'super' }));
  const v = Object.fromEntries(planVsReal(resumenDelMes(d, '2026-11', HOY)).map((f) => [f.id, [f.real, f.diferencia, f.estado]]));
  igual(v.variables, [400000, 50000, 'peor']);
});
prueba('Vista anual: gasto planeado por mes y hasta hoy', () => {
  const v = vistaAnual(ejemplo(), 2026, HOY);
  igual([v.meses[8].gastoPlan, v.meses[9].gastoPlan, v.meses[11].gastoPlan], [0, 780000, 780000]);
  // Octubre a diciembre ya empezaron (3 meses × 780.000); el plan rige desde octubre
  igual(v.gastoPlanHastaHoy, 2340000);
  igual(vistaAnual(ejemplo(), 2027, HOY).gastoPlanHastaHoy, 0);
});

grupo('Plan mensual (cambios por mes)');
prueba('Cambio desde un mes no toca los meses anteriores', () => {
  const s = item('x', 'X', 100);
  cambiarDesde(s, { monto: 200 }, '2027-01');
  igual([valorEnMes(s, '2026-12').monto, valorEnMes(s, '2027-01').monto, valorEnMes(s, '2027-06').monto], [100, 200, 200]);
});
prueba('Cambio solo para un mes', () => {
  const s = item('x', 'X', 100);
  cambiarSoloMes(s, { monto: 50 }, '2026-11');
  igual([valorEnMes(s, '2026-11').monto, valorEnMes(s, '2026-11').soloEsteMes, valorEnMes(s, '2026-12').monto], [50, true, 100]);
  quitarCambioMes(s, '2026-11');
  igual(valorEnMes(s, '2026-11').monto, 100);
});
prueba('Un cambio "desde" en el mismo mes reemplaza el cambio "solo este mes"', () => {
  const s = item('x', 'X', 100);
  cambiarSoloMes(s, { monto: 50 }, '2026-12');
  cambiarDesde(s, { monto: 80 }, '2026-12');
  igual([valorEnMes(s, '2026-12').monto, valorEnMes(s, '2026-12').soloEsteMes], [80, false]);
});
prueba('Eliminar desde un mes conserva los meses anteriores', () => {
  const d = ejemplo();
  eliminarDesde(d, 'categorias', 'salidas', '2027-01');
  igual(planDelMes(d, '2026-12').categorias.length, 3);
  igual(planDelMes(d, '2027-01').categorias.length, 2);
});
prueba('Un ítem nuevo sin movimientos se borra por completo', () => {
  const d = ejemplo();
  const nuevo = agregarItem(d, 'categorias', { nombre: 'Nueva', monto: 1 }, '2027-01');
  eliminarDesde(d, 'categorias', nuevo.id, '2027-01');
  igual(d.categorias.length, 3);
});

grupo('Movimientos y respaldo');
prueba('Un movimiento necesita monto y categoría', () => {
  lanzaError(() => limpiarMovimiento({ tipo: 'gasto', fecha: HOY, monto: 0, categoriaId: 'super' }), 'monto');
  lanzaError(() => limpiarMovimiento({ tipo: 'gasto', fecha: HOY, monto: 10 }), 'categoría');
  igual(limpiarMovimiento({ tipo: 'ingreso', fecha: HOY, monto: 10.4 }).ingresoId, null);
});
prueba('Movimientos del mes, del más nuevo al más antiguo', () => {
  igual(movimientosDelMes(ejemplo(), '2026-12').map((m) => m.fecha), ['2026-12-03', '2026-12-02', '2026-12-01']);
});
prueba('El respaldo se recupera idéntico', () => {
  const d = ejemplo();
  igual(leerRespaldo(crearRespaldo(d)), d);
});
prueba('Se rechaza un archivo que no es respaldo de la app', () => {
  lanzaError(() => leerRespaldo('{"a":1}'), 'no es un respaldo');
  lanzaError(() => leerRespaldo('texto'), 'no es un respaldo');
});
prueba('Datos sin tema o con el tema Pastel quedan en Claro', () => {
  const { tema, ...antiguos } = datosVacios();
  igual(adaptar(antiguos).tema, 'claro');
  igual(adaptar({ ...datosVacios(), tema: 'pastel' }).tema, 'claro');
  igual(leerRespaldo(crearRespaldo({ ...datosVacios(), tema: 'oscuro' })).tema, 'oscuro');
});
prueba('Acepta un respaldo de Mi Presupuesto (versión sencilla)', () => {
  const sencillo = JSON.stringify({ app: 'mi-presupuesto', exportado: '2026-12-08', ...ejemplo(), tema: 'pastel' });
  const d = leerRespaldo(sencillo);
  igual([d.movimientos.length, d.categorias.length, d.tema], [ejemplo().movimientos.length, 3, 'claro']);
  igual(JSON.parse(crearRespaldo(d)).app, 'presupuesto-plus');
  lanzaError(() => leerRespaldo(JSON.stringify({ app: 'otra-app' })), 'no es un respaldo');
});
prueba('Datos de una versión futura no se cargan (para no dañarlos)', () => {
  lanzaError(() => adaptar({ ...datosVacios(), version: VERSION_DATOS + 1 }), 'versión más nueva');
});
prueba('CSV con punto y coma, comillas escapadas y tildes', () => {
  const d = ejemplo();
  d.movimientos = [mov('gasto', '2026-12-02', 5000, { categoriaId: 'super', detalle: 'Pan; "light"' })];
  igual(movimientosACSV(d), '﻿Fecha;Tipo;Categoría;Detalle;Monto;Cuenta;Tipo de cuenta;Banco;Cuotas;Valor cuota;Primera cuota;Moneda;Monto en moneda\r\n2026-12-02;Gasto;Supermercado;"Pan; ""light""";5000;;;;;;;;\r\n');
});

grupo('Cuentas y tarjetas');
function conCuentas() {
  const d = ejemplo();
  d.cuentas = [
    { id: 'cte', nombre: 'Cuenta corriente', tipo: 'debito', banco: 'Banco Uno', ultimos4: '', archivada: false },
    { id: 'visa', nombre: 'Visa', tipo: 'credito', banco: 'Banco Uno', ultimos4: '1234', diaCorte: 20, diaPago: 5, archivada: false },
    { id: 'billetera', nombre: 'Billetera', tipo: 'efectivo', banco: '', ultimos4: '', archivada: false },
  ];
  d.movimientos.find((m) => m.fecha === '2026-12-02').cuentaId = 'visa';     // super 50.000
  d.movimientos.find((m) => m.fecha === '2026-12-03').cuentaId = 'cte';      // salidas 130.000
  d.movimientos.push(mov('gasto', '2026-12-04', 8000, { categoriaId: 'transporte', cuentaId: 'billetera' }));
  d.movimientos.push(mov('gasto', '2026-12-05', 20000, { categoriaId: 'super', cuentaId: 'visa' }));
  d.movimientos.find((m) => m.fecha === '2026-12-01').cuentaId = 'cte';      // sueldo
  return d;
}
prueba('Revisar los datos de una cuenta', () => {
  igual(limpiarCuenta({ nombre: ' Visa ', tipo: 'credito', banco: 'Banco Uno', ultimos4: '1234', diaCorte: '20', diaPago: '5' }),
    { nombre: 'Visa', tipo: 'credito', banco: 'Banco Uno', ultimos4: '1234', diaCorte: 20, diaPago: 5 });
  lanzaError(() => limpiarCuenta({ nombre: '', tipo: 'debito' }), 'nombre');
  lanzaError(() => limpiarCuenta({ nombre: 'X', tipo: 'otra' }), 'tipo');
  lanzaError(() => limpiarCuenta({ nombre: 'X', tipo: 'debito', ultimos4: '12' }), '4 números');
  lanzaError(() => limpiarCuenta({ nombre: 'X', tipo: 'credito', diaCorte: 40, diaPago: 5 }), 'corte');
  lanzaError(() => limpiarCuenta({ nombre: 'X', tipo: 'credito', diaCorte: 20 }), 'pago');
  // El efectivo no tiene banco ni dígitos
  igual(limpiarCuenta({ nombre: 'Billetera', tipo: 'efectivo', banco: 'B', ultimos4: '9999' }),
    { nombre: 'Billetera', tipo: 'efectivo', banco: '', ultimos4: '' });
});
prueba('Dos tarjetas del mismo nombre se distinguen por sus últimos 4 dígitos', () => {
  const d = conCuentas();
  lanzaError(() => agregarCuenta(d, { nombre: 'visa', tipo: 'credito', ultimos4: '1234', diaCorte: 1, diaPago: 10 }), 'Ya tienes');
  const otra = agregarCuenta(d, { nombre: 'Visa', tipo: 'credito', ultimos4: '9876', diaCorte: 1, diaPago: 10 });
  igual([nombreCuenta(otra), d.cuentas.length], ['Visa ····9876', 4]);
});
prueba('Cambiar una tarjeta de crédito a débito borra sus días de corte y pago', () => {
  const d = conCuentas();
  actualizarCuenta(d, 'visa', { nombre: 'Visa débito', tipo: 'debito', banco: 'Banco Uno', ultimos4: '1234' });
  const c = d.cuentas.find((x) => x.id === 'visa');
  igual([c.tipo, c.nombre, 'diaCorte' in c, 'diaPago' in c], ['debito', 'Visa débito', false, false]);
});
prueba('Quitar una cuenta con movimientos la archiva; sin movimientos la elimina', () => {
  const d = conCuentas();
  d.cuentas.push({ id: 'nueva', nombre: 'Nueva', tipo: 'ahorro', banco: '', ultimos4: '', archivada: false });
  igual(quitarCuenta(d, 'visa'), 'archivada');
  igual(d.cuentas.find((c) => c.id === 'visa').archivada, true);
  igual(quitarCuenta(d, 'nueva'), 'eliminada');
  igual(d.cuentas.map((c) => c.id), ['cte', 'visa', 'billetera']);
});
prueba('Se propone la última cuenta usada (activa) para cada tipo de movimiento', () => {
  const d = conCuentas();
  igual(ultimaCuentaUsada(d, 'gasto'), 'visa');     // el gasto creado más recientemente
  igual(ultimaCuentaUsada(d, 'ingreso'), 'cte');
  d.cuentas.find((c) => c.id === 'visa').archivada = true;
  igual(ultimaCuentaUsada(d, 'gasto'), 'billetera');
  igual(ultimaCuentaUsada(ejemplo(), 'gasto'), '');  // sin cuentas: nada
  const sinUso = conCuentas();
  sinUso.movimientos.forEach((m) => { delete m.cuentaId; });
  igual(ultimaCuentaUsada(sinUso, 'gasto'), '');  // hay cuentas pero nunca se usaron: nada
});
prueba('Gastos del mes por tipo de cuenta y por cuenta', () => {
  const g = gastoPorCuenta(conCuentas(), '2026-12');
  // Diciembre: super 50.000 (Visa), salidas 130.000 (cte), transporte 8.000 (billetera), super 20.000 (Visa)
  igual(g.total, 208000);
  igual(g.porTipo, { debito: 130000, credito: 70000, efectivo: 8000, ahorro: 0, sinCuenta: 0 });
  igual(g.cuentas.map((c) => [c.nombre, c.monto]), [['Cuenta corriente', 130000], ['Visa ····1234', 70000], ['Billetera', 8000]]);
  igual(gastoPorCuenta(conCuentas(), '2026-11').porTipo.sinCuenta, 550000);
});
prueba('El movimiento guarda su cuenta y el CSV la muestra', () => {
  igual(limpiarMovimiento({ tipo: 'gasto', fecha: HOY, monto: 5, categoriaId: 'super', cuentaId: 'visa' }).cuentaId, 'visa');
  igual('cuentaId' in limpiarMovimiento({ tipo: 'gasto', fecha: HOY, monto: 5, categoriaId: 'super' }), false);
  const d = conCuentas();
  d.movimientos = [mov('gasto', '2026-12-02', 5000, { categoriaId: 'super', cuentaId: 'visa' })];
  igual(movimientosACSV(d).split('\r\n')[1], '2026-12-02;Gasto;Supermercado;;5000;Visa ····1234;Crédito;Banco Uno;;;;;');
});
prueba('Datos sin cuentas (versión anterior) quedan con la lista vacía', () => {
  const { cuentas, ...antiguos } = datosVacios();
  igual(adaptar(antiguos).cuentas, []);
});

grupo('Saldos, cupos y traspasos');
// "Hoy" es el 7 de diciembre a las 12:00. Se anota el saldo en ese momento.
const MEDIODIA = new Date(2026, 11, 7, 12, 0, 0);
function conSaldos() {
  const d = conCuentas();
  d.movimientos = [];
  actualizarCuenta(d, 'cte', { nombre: 'Cuenta corriente', tipo: 'debito', banco: 'Banco Uno', saldoHoy: 500000 }, MEDIODIA);
  actualizarCuenta(d, 'visa', { nombre: 'Visa', tipo: 'credito', banco: 'Banco Uno', ultimos4: '1234', diaCorte: 20, diaPago: 5,
    cupo: 1000000, saldoHoy: 300000 }, MEDIODIA);
  actualizarCuenta(d, 'billetera', { nombre: 'Billetera', tipo: 'efectivo', saldoHoy: 20000 }, MEDIODIA);
  d.cuentas.push({ id: 'ahorro', nombre: 'Ahorro', tipo: 'ahorro', banco: 'Banco Dos', ultimos4: '', archivada: false,
    saldoInicial: 800000, fechaSaldo: HOY, momentoSaldo: MEDIODIA.getTime() });
  return d;
}
const momento = (h) => new Date(2026, 11, 7, h, 0, 0).getTime();
const cuenta = (d, id) => d.cuentas.find((c) => c.id === id);

prueba('Al anotar el saldo de una tarjeta de crédito se guarda lo usado en negativo y su cupo', () => {
  const d = conSaldos();
  const visa = cuenta(d, 'visa');
  igual([visa.saldoInicial, visa.cupo, visa.fechaSaldo], [-300000, 1000000, HOY]);
  igual(estadoCuenta(d, visa, HOY), { saldo: -300000, usado: 300000, cupo: 1000000, disponible: 700000 });
  igual(estadoCuenta(d, cuenta(d, 'cte'), HOY), { saldo: 500000, disponible: 500000 });
});
prueba('El saldo se actualiza solo con los movimientos posteriores a cuando se anotó', () => {
  const d = conSaldos();
  d.movimientos.push(
    mov('gasto', '2026-12-06', 99999, { categoriaId: 'super', cuentaId: 'cte' }),                  // día anterior: ya estaba en el saldo
    { ...mov('gasto', HOY, 11111, { categoriaId: 'super', cuentaId: 'cte' }), creado: momento(9) },  // hoy, antes de anotarlo
    { ...mov('gasto', HOY, 40000, { categoriaId: 'super', cuentaId: 'cte' }), creado: momento(15) }, // hoy, después
    { ...mov('ingreso', HOY, 100000, { ingresoId: null, cuentaId: 'cte' }), creado: momento(16) },
    mov('gasto', '2026-12-20', 70000, { categoriaId: 'super', cuentaId: 'cte' }),                  // futuro: aún no cuenta
  );
  igual(saldoCuenta(d, cuenta(d, 'cte'), HOY), 500000 - 40000 + 100000);
  igual(saldoCuenta(d, cuenta(d, 'cte'), '2026-12-20'), 560000 - 70000);  // al llegar esa fecha, sí
});
prueba('Comprar con la tarjeta de crédito baja su disponible', () => {
  const d = conSaldos();
  d.movimientos.push(mov('gasto', '2026-12-08', 50000, { categoriaId: 'super', cuentaId: 'visa' }));
  igual(estadoCuenta(d, cuenta(d, 'visa'), '2026-12-08').disponible, 650000);
  igual(estadoCuenta(d, cuenta(d, 'visa'), '2026-12-08').usado, 350000);
});
prueba('Pagar la tarjeta es un traspaso: baja la cuenta corriente y libera cupo, sin ser gasto', () => {
  const d = conSaldos();
  d.movimientos.push(mov('traspaso', '2026-12-08', 300000, { desdeId: 'cte', haciaId: 'visa' }));
  igual(saldoCuenta(d, cuenta(d, 'cte'), '2026-12-08'), 200000);
  igual(estadoCuenta(d, cuenta(d, 'visa'), '2026-12-08').disponible, 1000000);
  igual(gastoPorCuenta(d, '2026-12').total, 0);
  igual(totalesDelMes(d, '2026-12'), { ingresos: 0, gastos: 0, gastosFijos: 0, gastosVariables: 0, ahorro: 0 });
  igual(describirMovimiento(d, d.movimientos[0]), { tipo: 'Pago de tarjeta', nombre: 'Cuenta corriente → Visa ····1234' });
  igual(movimientosDeCuenta(d, 'visa'), 1);   // por eso se archiva en vez de borrarse
});
prueba('Revisar los datos de un traspaso', () => {
  igual(limpiarMovimiento({ tipo: 'traspaso', fecha: HOY, monto: '5000', desdeId: 'cte', haciaId: 'ahorro', cuentaId: 'x' }),
    { tipo: 'traspaso', fecha: HOY, monto: 5000, detalle: '', desdeId: 'cte', haciaId: 'ahorro' });
  lanzaError(() => limpiarMovimiento({ tipo: 'traspaso', fecha: HOY, monto: 5, haciaId: 'a' }), 'sale');
  lanzaError(() => limpiarMovimiento({ tipo: 'traspaso', fecha: HOY, monto: 5, desdeId: 'a' }), 'llega');
  lanzaError(() => limpiarMovimiento({ tipo: 'traspaso', fecha: HOY, monto: 5, desdeId: 'a', haciaId: 'a' }), 'distintas');
  lanzaError(() => limpiarMovimiento({ tipo: 'otro', fecha: HOY, monto: 5 }), 'traspaso');
});
prueba('Total disponible y separado por banco', () => {
  const d = conSaldos();
  d.cuentas.push({ id: 'nueva', nombre: 'Cuenta vista', tipo: 'debito', banco: 'Banco Dos', ultimos4: '', archivada: false });
  const r = resumenCuentas(d, HOY);
  igual([r.tuPlata, r.cupoDisponible, r.usadoTarjetas], [500000 + 20000 + 800000, 700000, 300000]);
  igual(r.bancos.map((b) => [b.banco, b.tuPlata, b.cupoDisponible, b.cuentas.length]),
    [['Banco Dos', 800000, 0, 2], ['Banco Uno', 500000, 700000, 2], ['Efectivo', 20000, 0, 1]]);
  igual(r.sinSaldo.map((c) => c.nombre), ['Cuenta vista']);   // sin saldo anotado: no se suma
});
prueba('Si una cuenta queda en negativo, se sabe cuánto falta y con qué cubrirlo', () => {
  const d = conSaldos();
  d.movimientos.push(mov('gasto', '2026-12-08', 26000, { categoriaId: 'super', cuentaId: 'billetera' }));
  igual(faltanteEnCuenta(d, 'billetera', '2026-12-08'), 6000);
  igual(faltanteEnCuenta(d, 'cte', '2026-12-08'), 0);
  igual(faltanteEnCuenta(d, 'visa', '2026-12-08'), 0);   // el crédito no "queda en negativo": usa cupo
  igual(cuentasParaCubrir(d, 'billetera', '2026-12-08').map((o) => [o.cuenta.id, o.disponible]),
    [['ahorro', 800000], ['visa', 700000], ['cte', 500000]]);
  d.movimientos.push(mov('traspaso', '2026-12-08', 6000, { desdeId: 'ahorro', haciaId: 'billetera' }));
  igual(faltanteEnCuenta(d, 'billetera', '2026-12-08'), 0);
});
prueba('Cambiar el saldo de una cuenta lo vuelve a anotar desde ese momento; vacío lo quita', () => {
  const d = conSaldos();
  d.movimientos.push({ ...mov('gasto', HOY, 30000, { categoriaId: 'super', cuentaId: 'cte' }), creado: momento(13) });
  actualizarCuenta(d, 'cte', { nombre: 'Cuenta corriente', tipo: 'debito', saldoHoy: 450000 }, new Date(2026, 11, 7, 14, 0, 0));
  igual(saldoCuenta(d, cuenta(d, 'cte'), HOY), 450000);   // el gasto de las 13:00 ya estaba incluido
  actualizarCuenta(d, 'cte', { nombre: 'Cuenta corriente', tipo: 'debito' });   // sin saldoHoy: no cambia
  igual(saldoCuenta(d, cuenta(d, 'cte'), HOY), 450000);
  actualizarCuenta(d, 'cte', { nombre: 'Cuenta corriente', tipo: 'debito', saldoHoy: null });
  igual([saldoCuenta(d, cuenta(d, 'cte'), HOY), 'fechaSaldo' in cuenta(d, 'cte')], [null, false]);
  const nueva = agregarCuenta(d, { nombre: 'Caja', tipo: 'efectivo', saldoHoy: 0 }, MEDIODIA);
  igual(saldoCuenta(d, nueva, HOY), 0);   // saldo cero es un saldo, no "sin saldo"
});
prueba('El CSV muestra los traspasos con la cuenta de origen y la de destino', () => {
  const d = conSaldos();
  d.movimientos.push(mov('traspaso', '2026-12-08', 6000, { desdeId: 'ahorro', haciaId: 'billetera' }));
  igual(movimientosACSV(d).split('\r\n')[1], '2026-12-08;Traspaso;Ahorro → Billetera;;6000;Ahorro;Ahorro;Banco Dos;;;;;');
});

grupo('Compras en cuotas');
// Compra de $300.000 en 3 cuotas con la Visa (corte 20, pago 5) el 8 de diciembre: 1ª cuota en enero.
function conCuotas() {
  const d = conSaldos();
  d.movimientos.push(mov('gasto', '2026-12-08', 300000,
    { categoriaId: 'super', cuentaId: 'visa', cuotas: 3, primerMes: '2027-01' }));
  return d;
}
prueba('El mes de la primera cuota sale de la fecha de corte y el día de pago', () => {
  igual(primerMesCuota('2026-12-08', 20, 5), '2027-01');   // antes del corte: estado de diciembre, se paga el 5 de enero
  igual(primerMesCuota('2026-12-20', 20, 5), '2027-01');   // el mismo día del corte todavía entra
  igual(primerMesCuota('2026-12-25', 20, 5), '2027-02');   // después del corte: estado de enero, se paga en febrero
  igual(primerMesCuota('2026-12-03', 5, 25), '2026-12');   // corte 5 y pago 25: se paga el mismo mes
  igual(primerMesCuota('2026-12-10', 5, 25), '2027-01');
});
prueba('Las cuotas suman exactamente el total (la primera lleva los pesos que sobran)', () => {
  const m = { monto: 100000, cuotas: 3 };
  igual([valorCuota(m, 1), valorCuota(m, 2), valorCuota(m, 3)], [33334, 33333, 33333]);
});
prueba('Cada cuota cuenta como gasto en su mes, no el total en el mes de la compra', () => {
  const d = conCuotas();
  igual(totalesDelMes(d, '2026-12').gastos, 0);
  igual(['2027-01', '2027-02', '2027-03', '2027-04'].map((mes) => totalesDelMes(d, mes).gastos), [100000, 100000, 100000, 0]);
  igual(categoriasDelMes(d, '2027-02').find((c) => c.id === 'super').gastado, 100000);
  igual(gastosDelMes(d, '2027-03')[0].cuota, 3);
  igual(gastoPorCuenta(d, '2027-01').porTipo.credito, 100000);
});
prueba('El cupo de la tarjeta baja por el total el día de la compra', () => {
  const d = conCuotas();
  igual(estadoCuenta(d, cuenta(d, 'visa'), '2026-12-08').disponible, 700000 - 300000);
});
prueba('Revisar los datos de una compra en cuotas', () => {
  const base = { tipo: 'gasto', fecha: '2026-12-08', monto: 300000, categoriaId: 'super' };
  igual(limpiarMovimiento({ ...base, cuotas: '3', primerMes: '2027-01' }).cuotas, 3);
  igual('cuotas' in limpiarMovimiento({ ...base, cuotas: 1, primerMes: '2027-01' }), false);   // 1 cuota = sin cuotas
  lanzaError(() => limpiarMovimiento({ ...base, categoriaId: null, fijoId: 'arriendo', cuotas: 3, primerMes: '2027-01' }), 'gastos fijos');
  lanzaError(() => limpiarMovimiento({ ...base, cuotas: 3, primerMes: '2026-11' }), 'antes del mes');
  lanzaError(() => limpiarMovimiento({ ...base, cuotas: 3 }), 'primera cuota');
  lanzaError(() => limpiarMovimiento({ ...base, cuotas: 61, primerMes: '2027-01' }), 'entre 1 y 60');
});
prueba('Cuotas por pagar: cuántas quedan, cuánto falta y cuánto suman los próximos meses', () => {
  const d = conCuotas();
  // Otra compra de octubre: 6 cuotas de $100.000 desde noviembre (ya se pagó la de noviembre)
  d.movimientos.push(mov('gasto', '2026-10-10', 600000, { categoriaId: 'salidas', cuentaId: 'visa', cuotas: 6, primerMes: '2026-11' }));
  const r = cuotasPorPagar(d, HOY, 6);
  igual(r.compras.map((c) => [c.movimiento.monto, c.pagadas, c.restantes, c.pendiente, c.proximoMes, c.ultimoMes]), [
    [300000, 0, 3, 300000, '2027-01', '2027-03'],
    [600000, 1, 5, 500000, '2026-12', '2027-04'],
  ]);
  igual(r.total, 800000);
  igual(r.porMes.map((x) => x.monto), [100000, 200000, 200000, 200000, 100000, 0]);
  igual(cuotasPorPagar(d, '2027-05-01').compras.length, 0);   // todo pagado
});
prueba('El CSV muestra el total de la compra, sus cuotas, el valor de cada una y el mes de la primera', () => {
  const d = conCuotas();
  igual(movimientosACSV(d).split('\r\n')[1], '2026-12-08;Gasto;Supermercado;;300000;Visa ····1234;Crédito;Banco Uno;3;100000;2027-01;;');
});

grupo('Deudas, lo que te deben y ahorro real');
// Crédito de consumo (a las 13:00, después de anotar los saldos): te prestan $3.000.000 a la Cuenta corriente
// y pagarás $3.600.000 en 36 cuotas de $100.000.
function conDeudas() {
  const d = conSaldos();
  agregarDeuda(d, { nombre: 'Crédito consumo', tipo: 'deuda', banco: 'Banco Uno', saldoHoy: 3600000,
    cuotaMensual: 100000, diaPago: 10, prestamo: { cuentaId: 'cte', monto: 3000000 } }, new Date(2026, 11, 7, 13, 0, 0));
  agregarDeuda(d, { nombre: 'Préstamo a Juan', tipo: 'porCobrar', saldoHoy: 50000,
    prestamo: { cuentaId: 'billetera', monto: 50000 } }, new Date(2026, 11, 7, 13, 0, 0));
  return d;
}
const porNombre = (d, nombre) => d.cuentas.find((c) => c.nombre === nombre);

prueba('Un préstamo nuevo sube el saldo de tu cuenta y queda como deuda, sin ser ingreso', () => {
  const d = conDeudas();
  const credito = porNombre(d, 'Crédito consumo');
  igual(saldoCuenta(d, cuenta(d, 'cte'), HOY), 500000 + 3000000);
  igual(estadoCuenta(d, credito, HOY), { saldo: -3600000, debes: 3600000, disponible: null, cuotasRestantes: 36 });
  igual(describirMovimiento(d, d.movimientos[0]), { tipo: 'Préstamo recibido', nombre: 'Crédito consumo → Cuenta corriente' });
  igual(totalesDelMes(d, '2026-12').ingresos, 0);
});
prueba('Pagar una cuota de la deuda es un traspaso: baja tu cuenta y lo que debes', () => {
  const d = conDeudas();
  const credito = porNombre(d, 'Crédito consumo');
  d.movimientos.push(mov('traspaso', '2026-12-10', 100000, { desdeId: 'cte', haciaId: credito.id }));
  igual(saldoCuenta(d, cuenta(d, 'cte'), '2026-12-10'), 3400000);
  igual(estadoCuenta(d, credito, '2026-12-10').debes, 3500000);
  igual(estadoCuenta(d, credito, '2026-12-10').cuotasRestantes, 35);
  igual(describirMovimiento(d, d.movimientos.at(-1)).tipo, 'Pago de deuda');
  igual(totalesDelMes(d, '2026-12').gastos, 0);
});
prueba('Lo que te deben: prestar baja tu cuenta; cuando te pagan, vuelve', () => {
  const d = conDeudas();
  const juan = porNombre(d, 'Préstamo a Juan');
  igual([saldoCuenta(d, cuenta(d, 'billetera'), HOY), estadoCuenta(d, juan, HOY).teDeben], [20000 - 50000, 50000]);
  d.movimientos.push(mov('traspaso', '2026-12-09', 50000, { desdeId: juan.id, haciaId: 'billetera' }));
  igual([saldoCuenta(d, cuenta(d, 'billetera'), '2026-12-09'), estadoCuenta(d, juan, '2026-12-09').teDeben], [20000, 0]);
  igual(describirMovimiento(d, d.movimientos.at(-1)).tipo, 'Te pagaron');
});
prueba('Un ingreso que aún no te pagan cuenta como ingreso y queda en "me deben"', () => {
  const d = conDeudas();
  const juan = porNombre(d, 'Préstamo a Juan');
  d.movimientos.push(mov('ingreso', '2026-12-08', 200000, { ingresoId: null, cuentaId: juan.id }));
  igual(totalesDelMes(d, '2026-12').ingresos, 200000);
  igual(estadoCuenta(d, juan, '2026-12-08').teDeben, 250000);
});
prueba('Ahorro real = tu plata + lo que te deben − tarjetas − deudas; las deudas no van por banco', () => {
  const r = resumenCuentas(conDeudas(), HOY);
  // tu plata: cte 3.500.000 + billetera −30.000 + ahorro 800.000 = 4.270.000
  igual([r.tuPlata, r.porCobrar, r.usadoTarjetas, r.deudas], [4270000, 50000, 300000, 3600000]);
  igual(r.ahorroReal, 4270000 + 50000 - 300000 - 3600000);
  igual([r.listaDeudas.map((f) => f.cuenta.nombre), r.listaPorCobrar.map((f) => f.cuenta.nombre)], [['Crédito consumo'], ['Préstamo a Juan']]);
  igual(r.bancos.map((b) => b.banco), ['Banco Dos', 'Banco Uno', 'Efectivo']);
  igual(r.bancos.find((b) => b.banco === 'Banco Uno').cuentas.length, 2);   // la deuda del Banco Uno no aparece aquí
});
prueba('Las deudas no se ofrecen para cubrir una cuenta en negativo', () => {
  const d = conDeudas();
  igual(faltanteEnCuenta(d, 'billetera', HOY), 30000);
  igual(cuentasParaCubrir(d, 'billetera', HOY).map((o) => o.cuenta.id), ['ahorro', 'visa', 'cte']);
  igual(faltanteEnCuenta(d, porNombre(d, 'Crédito consumo').id, HOY), 0);
});
prueba('Revisar los datos de una deuda o de lo que te deben', () => {
  const d = conSaldos();
  lanzaError(() => agregarDeuda(d, { nombre: 'X', tipo: 'deuda', saldoHoy: 0 }), 'cuánto debes');
  lanzaError(() => agregarDeuda(d, { nombre: 'X', tipo: 'porCobrar', saldoHoy: '' }), 'cuánto te deben');
  lanzaError(() => agregarDeuda(d, { nombre: 'X', tipo: 'deuda', saldoHoy: 100, prestamo: { cuentaId: 'cte', monto: 200 } }), 'no puede ser más');
  lanzaError(() => agregarDeuda(d, { nombre: 'X', tipo: 'deuda', saldoHoy: 100, prestamo: { monto: 50 } }), 'llegó la plata');
  lanzaError(() => agregarDeuda(d, { nombre: 'X', tipo: 'deuda', saldoHoy: 100, diaPago: 40 }), 'día de pago');
  // Una deuda antigua, sin préstamo nuevo: solo se anota lo que debes
  const antigua = agregarDeuda(d, { nombre: 'Tío Pedro', tipo: 'deuda', saldoHoy: 80000 }, MEDIODIA);
  igual([estadoCuenta(d, antigua, HOY).debes, estadoCuenta(d, antigua, HOY).cuotasRestantes, d.movimientos.length], [80000, null, 0]);
  igual([antigua.ultimos4, 'cuotaMensual' in antigua], ['', false]);
});

grupo('Varias monedas');
// Cuenta en dólares con US$500 y valor del dólar $1.000 (euro $1.100)
function conDolares() {
  const d = conSaldos();
  fijarValorMoneda(d, 'USD', 1000, 'manual', HOY);
  fijarValorMoneda(d, 'EUR', 1100, 'manual', HOY);
  d.cuentas.push({ id: 'usd', nombre: 'Cuenta dólares', tipo: 'ahorro', banco: 'Banco Dos', ultimos4: '', moneda: 'USD',
    archivada: false, saldoInicial: 500, fechaSaldo: HOY, momentoSaldo: MEDIODIA.getTime() });
  return d;
}

prueba('Montos en dólares y euros: con centavos y coma decimal', () => {
  igual([dinero(1234.5, 'USD'), dinero(-20, 'EUR'), dinero(12500, 'CLP')], ['US$1.234,50', '−€20,00', '$12.500']);
  igual([leerMontoMoneda('1.234,5', 'USD'), leerMontoMoneda('12.500', 'CLP'), leerMontoMoneda('0,999', 'USD')], [1234.5, 12500, 0.99]);
  igual([formatoAlEscribir('1234,567', 'USD'), formatoAlEscribir('20.', 'USD'), formatoAlEscribir('12500', 'CLP')], ['1.234,56', '20,', '12.500']);
  igual(convertir({ monedas: { USD: { valor: 1000 }, EUR: { valor: 1100 } } }, 110, 'EUR', 'USD'), 121);
});
prueba('Un gasto en dólares baja la cuenta en dólares y cuenta en pesos para el presupuesto', () => {
  const d = conDolares();
  const m = agregarMovimiento(d, { tipo: 'gasto', fecha: '2026-12-08', monto: 20.5, categoriaId: 'super', cuentaId: 'usd' });
  igual([m.monto, m.moneda, m.montoMoneda, m.tasa], [20500, 'USD', 20.5, 1000]);
  igual(saldoCuenta(d, cuenta(d, 'usd'), '2026-12-08'), 479.5);
  igual(totalesDelMes(d, '2026-12').gastos, 20500);
});
prueba('Al editar se mantiene el valor del dólar de ese día', () => {
  const d = conDolares();
  const m = agregarMovimiento(d, { tipo: 'gasto', fecha: '2026-12-08', monto: 20, categoriaId: 'super', cuentaId: 'usd' });
  fijarValorMoneda(d, 'USD', 1100, 'manual', '2026-12-09');
  const editado = actualizarMovimiento(d, m.id, { tipo: 'gasto', fecha: '2026-12-08', monto: 30, categoriaId: 'super', cuentaId: 'usd' });
  igual([editado.monto, editado.tasa], [30000, 1000]);
  // Si se cambia a una cuenta en pesos, ya no guarda la otra moneda
  const enPesos = actualizarMovimiento(d, m.id, { tipo: 'gasto', fecha: '2026-12-08', monto: 30000, categoriaId: 'super', cuentaId: 'cte' });
  igual(['moneda' in enPesos, 'montoMoneda' in enPesos, enPesos.monto], [false, false, 30000]);
});
prueba('Sin el valor del dólar no se puede anotar un gasto en dólares', () => {
  const d = conDolares();
  d.monedas = {};
  lanzaError(() => agregarMovimiento(d, { tipo: 'gasto', fecha: HOY, monto: 10, categoriaId: 'super', cuentaId: 'usd' }), 'valor del dólar');
});
prueba('Comprar dólares: sale en pesos de una cuenta y llega en dólares a la otra', () => {
  const d = conDolares();
  lanzaError(() => agregarMovimiento(d, { tipo: 'traspaso', fecha: HOY, monto: 95000, desdeId: 'cte', haciaId: 'usd' }), 'cuánto llegó en dólares');
  const t = agregarMovimiento(d, { tipo: 'traspaso', fecha: HOY, monto: 95000, montoLlega: 100, desdeId: 'cte', haciaId: 'usd' });
  igual([t.monto, t.montoHacia, 'montoDesde' in t], [95000, 100, false]);
  igual([saldoCuenta(d, cuenta(d, 'cte'), HOY), saldoCuenta(d, cuenta(d, 'usd'), HOY)], [500000 - 95000, 600]);
  igual(totalesDelMes(d, '2026-12').ingresos, 0);
});
prueba('Los totales se muestran en pesos; una moneda sin valor no se suma', () => {
  const d = conDolares();
  const r = resumenCuentas(d, HOY);
  // tu plata: cte 500.000 + billetera 20.000 + ahorro 800.000 + US$500 × 1.000
  igual([r.tuPlata, r.bancos.find((b) => b.banco === 'Banco Dos').tuPlata], [1820000, 1300000]);
  d.monedas = {};
  const sinValor = resumenCuentas(d, HOY);
  igual([sinValor.tuPlata, sinValor.sinValor.map((c) => c.id)], [1320000, ['usd']]);
});
prueba('Una cuenta en negativo solo se cubre con cuentas en la misma moneda', () => {
  const d = conDolares();
  d.movimientos.push(mov('gasto', '2026-12-08', 600000, { categoriaId: 'super', cuentaId: 'usd', moneda: 'USD', montoMoneda: 600, tasa: 1000 }));
  igual(faltanteEnCuenta(d, 'usd', '2026-12-08'), 100);
  igual(cuentasParaCubrir(d, 'usd', '2026-12-08').length, 0);
  igual(cuentasParaCubrir(d, 'billetera', HOY).map((o) => o.cuenta.id), ['ahorro', 'visa', 'cte']);
});
prueba('La moneda no se puede cambiar si la cuenta ya tiene movimientos', () => {
  const d = conDolares();
  const nueva = agregarCuenta(d, { nombre: 'Euros', tipo: 'efectivo', moneda: 'EUR', saldoHoy: 50.255 }, MEDIODIA);
  igual([nueva.moneda, nueva.saldoInicial], ['EUR', 50.26]);
  d.movimientos.push(mov('gasto', HOY, 1000, { categoriaId: 'super', cuentaId: 'cte' }));
  lanzaError(() => actualizarCuenta(d, 'cte', { nombre: 'Cuenta corriente', tipo: 'debito', moneda: 'USD' }), 'No se puede cambiar la moneda');
  const enPesos = actualizarCuenta(d, nueva.id, { nombre: 'Euros', tipo: 'efectivo', moneda: 'CLP' });
  igual('moneda' in enPesos, false);
});
prueba('Préstamo en dólares: la cuenta debe estar en la misma moneda', () => {
  const d = conDolares();
  const campos = { nombre: 'Préstamo tío', tipo: 'deuda', moneda: 'USD', saldoHoy: 300, prestamo: { cuentaId: 'cte', monto: 300 } };
  lanzaError(() => agregarDeuda(d, campos), 'debe estar en dólares');
  const deuda = agregarDeuda(d, { ...campos, prestamo: { cuentaId: 'usd', monto: 300 } }, new Date(2026, 11, 7, 13, 0, 0));
  igual([estadoCuenta(d, deuda, HOY).debes, saldoCuenta(d, cuenta(d, 'usd'), HOY)], [300, 800]);
  igual(d.movimientos.at(-1).monto, 300000);   // en pesos, para la lista de movimientos
});
prueba('El valor del día se busca en internet solo si usas otra moneda (y si falla, prueba otro servicio)', async () => {
  const d = conDolares();
  d.monedas = {};
  igual(faltaActualizar(conSaldos(), HOY), false);   // sin cuentas en otra moneda no se busca nada
  igual(faltaActualizar(d, HOY), true);
  const pedidos = [];
  const internetSimulado = async (url) => {
    pedidos.push(url);
    if (url.includes('mindicador')) throw new Error('sin conexión');
    return { ok: true, json: async () => ({ rates: { USD: 0.001, EUR: 0.0008 } }) };
  };
  igual(await actualizarValores(d, HOY, internetSimulado), true);
  igual([pedidos.length, d.monedas.USD, d.monedas.EUR.valor], [2, { valor: 1000, fecha: HOY, fuente: 'open.er-api.com' }, 1250]);
  igual(faltaActualizar(d, HOY), false);
  igual(await actualizarValores(d, HOY, async () => { throw new Error('sin conexión'); }), false);
});

grupo('Exportar a Excel');
/** Lee un zip sin compresión (como el que crea la app) → { nombre: texto } */
function leerZip(bytes) {
  const vista = new DataView(bytes.buffer);
  const archivos = {};
  let i = 0;
  while (vista.getUint32(i, true) === 0x04034b50) {
    const tamano = vista.getUint32(i + 18, true);
    const largoNombre = vista.getUint16(i + 26, true);
    const nombre = new TextDecoder().decode(bytes.slice(i + 30, i + 30 + largoNombre));
    const inicio = i + 30 + largoNombre;
    archivos[nombre] = new TextDecoder().decode(bytes.slice(inicio, inicio + tamano));
    if (crc32(bytes.slice(inicio, inicio + tamano)) !== vista.getUint32(i + 14, true)) throw new Error(`CRC malo en ${nombre}`);
    i = inicio + tamano;
  }
  return archivos;
}

prueba('Letras de columna, fechas de Excel y código de control del zip', () => {
  igual([columna(0), columna(25), columna(26), columna(701), columna(702)], ['A', 'Z', 'AA', 'ZZ', 'AAA']);
  igual([fechaExcel('1900-03-01'), fechaExcel('2026-12-07')], [61, 46363]);
  igual(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});
prueba('El archivo .xlsx tiene sus partes y cada hoja con números, fechas y textos seguros', () => {
  const bytes = crearXlsx([
    { nombre: 'Prueba: [uno]', filas: [['Fecha', 'Texto', 'Monto'], [{ v: '2026-12-07', estilo: 'fecha' }, 'Pan & <"light">', { v: 1500, estilo: 'pesos' }], [null, '', 2.5]] },
    { nombre: 'Dos', filas: [['A']] },
  ]);
  const archivos = leerZip(bytes);
  igual(Object.keys(archivos), ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels',
    'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']);
  igual(archivos['xl/workbook.xml'].includes('<sheet name="Prueba   uno " sheetId="1" r:id="rId1"/>'), true);
  const hoja = archivos['xl/worksheets/sheet1.xml'];
  igual(hoja.includes('<c r="A2" s="4"><v>46363</v></c>'), true, 'fecha');
  igual(hoja.includes('Pan &amp; &lt;&quot;light&quot;&gt;'), true, 'texto');
  igual(hoja.includes('<c r="C2" s="2"><v>1500</v></c>'), true, 'pesos');
  igual(hoja.includes('<row r="3"><c r="C3"><v>2.5</v></c></row>'), true, 'celdas vacías');
  igual(hoja.includes('<c r="A1" s="1" t="inlineStr">'), true, 'encabezado en negrita');
});
prueba('El libro trae todas las pestañas con los datos del presupuesto', () => {
  const d = ejemplo();
  d.movimientos.push(mov('gasto', '2026-12-05', 300000, { categoriaId: 'super', cuotas: 3, primerMes: '2027-01' }));
  const hojas = hojasDelLibro(d, HOY);
  igual(hojas.map((h) => h.nombre), ['Movimientos', 'Resumen por mes', 'Plan vs real', 'Cuentas', 'Cuotas',
    'Plan diciembre 2026', 'Objetivos']);
  igual(mesesDelLibro(d, HOY), ['2026-10', '2026-11', '2026-12']);
  const [movs, resumen, , , cuotas] = hojas;
  igual(movs.filas.length, d.movimientos.length + 1);
  // Diciembre: ingresos 1.000.000 − gastos (50.000 + 130.000; la compra en cuotas parte en enero) = 820.000
  const diciembre = resumen.filas.find((f) => f[0]?.v === '2026-12');
  igual([diciembre[2].v, diciembre[7].v, diciembre[8].v], [1000000, 180000, 820000]);
  igual(resumen.filas.at(-1)[0].v, 'Total');
  igual([cuotas.filas[1][5], cuotas.filas[1][6].v, cuotas.filas[1][9].v], [3, 100000, 300000]);
});
prueba('La pestaña Cuentas muestra cada saldo, los totales en pesos y el ahorro real', () => {
  const d = conSaldos();
  fijarValorMoneda(d, 'USD', 1000, 'manual', HOY);
  d.cuentas.push({ id: 'usd', nombre: 'Dólares', tipo: 'ahorro', banco: '', ultimos4: '', moneda: 'USD',
    archivada: false, saldoInicial: 100.5, fechaSaldo: HOY, momentoSaldo: MEDIODIA.getTime() });
  const hoja = hojasDelLibro(d, HOY).find((h) => h.nombre === 'Cuentas');
  const fila = (nombre) => hoja.filas.find((f) => (f[0]?.v ?? f[0]) === nombre);
  igual([fila('Visa ····1234')[5].v, fila('Visa ····1234')[7].v], [-300000, 700000]);
  igual([fila('Dólares')[4], fila('Dólares')[5], fila('Dólares')[8].v], ['Dólares', { v: 100.5, estilo: 'decimal' }, 100500]);
  // Tu plata: 500.000 + 20.000 + 800.000 + 100.500; ahorro real: menos 300.000 de la tarjeta
  igual([fila('Tu plata (débito, efectivo y ahorro)')[1].v, fila('Ahorro real')[1].v], [1420500, 1120500]);
});

grupo('Vencimiento de tarjetas');
prueba('La tarjeta vale hasta el último día del mes impreso; avisos 1 mes, 15 y 5 días antes', () => {
  igual([fechaVencimiento('2027-01'), fechaVencimiento('2027-02'), fechaVencimiento('2028-02'), venceCorto('2027-01')],
    ['2027-01-31', '2027-02-28', '2028-02-29', '01/27']);
  igual(fechasDeAviso('2027-01-31').map((a) => a.fecha), ['2026-12-31', '2027-01-16', '2027-01-26']);
  igual(fechasDeAviso('2027-03-31')[0].fecha, '2027-02-28');   // febrero no tiene 31
  igual([textoPlazo(12), textoPlazo(1), textoPlazo(0), textoPlazo(-1), textoPlazo(-3)],
    ['vence en 12 días', 'vence mañana', 'vence hoy', 'venció ayer', 'venció hace 3 días']);
});
prueba('El aviso aparece desde 1 mes antes y sigue si ya venció', () => {
  const d = conSaldos();
  actualizarCuenta(d, 'visa', { nombre: 'Visa', tipo: 'credito', banco: 'Banco Uno', ultimos4: '1234', diaCorte: 20, diaPago: 5, cupo: 1000000, vence: '2027-01' });
  actualizarCuenta(d, 'cte', { nombre: 'Cuenta corriente', tipo: 'debito', vence: '2026-12' });
  igual(avisosVencimiento(d, '2026-11-29').map((a) => a.cuenta.id), []);
  igual(avisosVencimiento(d, '2026-11-30').map((a) => [a.cuenta.id, a.dias]), [['cte', 31]]);
  igual(avisosVencimiento(d, '2027-01-05').map((a) => [a.cuenta.id, a.dias, a.vencida]), [['cte', -5, true], ['visa', 26, false]]);
});
prueba('El vencimiento solo se guarda en tarjetas y con mes válido', () => {
  const d = conSaldos();
  lanzaError(() => actualizarCuenta(d, 'cte', { nombre: 'Cuenta corriente', tipo: 'debito', vence: '2027-13' }), 'mes y año');
  igual('vence' in actualizarCuenta(d, 'billetera', { nombre: 'Billetera', tipo: 'efectivo', vence: '2027-01' }), false);
  actualizarCuenta(d, 'cte', { nombre: 'Cuenta corriente', tipo: 'debito', vence: '2027-05' });
  igual('vence' in actualizarCuenta(d, 'cte', { nombre: 'Cuenta corriente', tipo: 'debito', vence: '' }), false);
});
prueba('El archivo de calendario trae un recordatorio a las 9:00 por cada aviso que aún no pasa', () => {
  const d = conSaldos();
  lanzaError(() => calendarioVencimientos(d, HOY), 'No hay recordatorios');
  actualizarCuenta(d, 'visa', { nombre: 'Visa, oro', tipo: 'credito', ultimos4: '1234', diaCorte: 20, diaPago: 5, vence: '2027-01' });
  const { texto, cantidad } = calendarioVencimientos(d, '2027-01-10', new Date(Date.UTC(2027, 0, 10, 12)));
  igual(cantidad, 2);   // el aviso de 1 mes (31 dic) ya pasó
  const lineas = texto.split('\r\n');
  igual([lineas[0], lineas.at(-2)], ['BEGIN:VCALENDAR', 'END:VCALENDAR']);
  igual(lineas.filter((l) => l.startsWith('DTSTART')), ['DTSTART;VALUE=DATE:20270116', 'DTSTART;VALUE=DATE:20270126']);
  igual(lineas.includes('SUMMARY:Tu tarjeta Visa\\, oro ····1234 vence en 15 días'), true);
  igual(lineas.filter((l) => l === 'TRIGGER:PT9H').length, 2);
  igual(lineas.includes('DTSTAMP:20270110T120000Z'), true);
});

// ---------- Mostrar resultados ----------

await Promise.all(pendientes);
const fallidas = resultados.filter((r) => !r.ok);
const caja = document.getElementById('resultados');
const resumen = document.getElementById('resumen-pruebas');
resumen.textContent = fallidas.length
  ? `✗ ${fallidas.length} de ${resultados.length} pruebas fallaron`
  : `✓ Las ${resultados.length} pruebas pasaron`;
resumen.className = fallidas.length ? 'alerta' : 'exito';

let html = '';
let ultimoGrupo = '';
for (const r of resultados) {
  if (r.grupo !== ultimoGrupo) {
    if (ultimoGrupo) html += '</ul></section>';
    html += `<section class="tarjeta"><h2>${r.grupo}</h2><ul class="lista">`;
    ultimoGrupo = r.grupo;
  }
  html += `<li class="${r.ok ? 'ok' : 'mal'}"><span>${r.ok ? '✓' : '✗'} ${r.nombre}</span>${r.ok ? '' : `<small>${r.error}</small>`}</li>`;
}
caja.innerHTML = html + '</ul></section>';
