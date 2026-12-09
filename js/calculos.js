// ============================================================
// Reglas de cálculo. Todas reciben los datos y la fecha de "hoy"
// para poder probarlas con ejemplos (ver pruebas.html).
//
// REGLAS:
// - Ahorro del mes = ingresos recibidos − todos los gastos registrados.
// - Puedes gastar = suma de lo que queda en las categorías NO excedidas.
//   Por día = eso dividido por los días que quedan del mes, incluido hoy.
// - Categoría excedida: alerta; el exceso reduce el ahorro (porque es un gasto más).
// - Ahorro confirmado = suma del ahorro de los meses TERMINADOS desde el mes de
//   inicio (los negativos restan). El mes en curso es provisional.
// - Cada objetivo = ahorro inicial + max(0, ahorro confirmado) × su porcentaje.
//   Los porcentajes deben sumar 100%.
// - Plan vs real: lo planeado es lo de Ajustes (ingresos esperados, gastos fijos
//   y presupuestos de categorías); lo real es lo registrado en Movimientos.
//   Ahorro planeado = ingresos esperados − (fijos + presupuestos).
// ============================================================

import { mesDe, sumarMeses, diasDelMes } from './util.js';
import { planDelMes } from './plan.js';

const sumar = (lista, campo = 'monto') => lista.reduce((s, x) => s + (x[campo] || 0), 0);

/** Cantidad de meses entre dos meses: mesesEntre('2026-12', '2027-02') → 2 */
export function mesesEntre(desde, hasta) {
  const [a1, m1] = desde.split('-').map(Number);
  const [a2, m2] = hasta.split('-').map(Number);
  return (a2 - a1) * 12 + (m2 - m1);
}

/** Días que quedan del mes, incluido hoy. Mes pasado: 0. Mes futuro: todos. */
export function diasQueQuedan(mes, hoy) {
  const mesHoy = mesDe(hoy);
  if (mes < mesHoy) return 0;
  if (mes > mesHoy) return diasDelMes(mes);
  return diasDelMes(mes) - Number(hoy.slice(8, 10)) + 1;
}

/** Ingresos recibidos, gastos y ahorro de un mes. */
export function totalesDelMes(datos, mes) {
  const delMes = datos.movimientos.filter((m) => mesDe(m.fecha) === mes);
  const ingresos = sumar(delMes.filter((m) => m.tipo === 'ingreso'));
  const gastosLista = delMes.filter((m) => m.tipo === 'gasto');
  const gastosFijos = sumar(gastosLista.filter((m) => m.fijoId));
  const gastos = sumar(gastosLista);
  return {
    ingresos,
    gastos,
    gastosFijos,
    gastosVariables: gastos - gastosFijos,
    ahorro: ingresos - gastos,
  };
}

/** Presupuestado, gastado y restante de cada categoría del mes. */
export function categoriasDelMes(datos, mes) {
  const plan = planDelMes(datos, mes);
  return plan.categorias.map((c) => {
    const gastado = sumar(datos.movimientos.filter((m) => m.tipo === 'gasto'
      && m.categoriaId === c.id && mesDe(m.fecha) === mes));
    const restante = c.monto - gastado;
    return {
      id: c.id,
      nombre: c.nombre,
      presupuesto: c.monto,
      gastado,
      restante,
      excedida: restante < 0,
      exceso: restante < 0 ? -restante : 0,
    };
  });
}

/** Cuánto puedes gastar en el mes (total y por día). */
export function puedoGastar(datos, mes, hoy) {
  const total = categoriasDelMes(datos, mes)
    .filter((c) => !c.excedida)
    .reduce((s, c) => s + c.restante, 0);
  const dias = diasQueQuedan(mes, hoy);
  return { total, dias, porDia: dias > 0 ? Math.floor(total / dias) : 0 };
}

/**
 * Estado de cada gasto fijo del mes:
 * 'pagado' si tiene un pago registrado ese mes; si no, 'atrasado' si ya pasó
 * su día de pago (o el mes terminó), y 'pendiente' si todavía no llega.
 */
export function estadoFijos(datos, mes, hoy) {
  const mesHoy = mesDe(hoy);
  const diaHoy = Number(hoy.slice(8, 10));
  return planDelMes(datos, mes).fijos.map((f) => {
    const pagos = datos.movimientos.filter((m) => m.tipo === 'gasto'
      && m.fijoId === f.id && mesDe(m.fecha) === mes);
    const diaPago = Math.min(f.dia, diasDelMes(mes)); // ej: día 31 en febrero = último día
    let estado;
    if (pagos.length) estado = 'pagado';
    else if (mes < mesHoy || (mes === mesHoy && diaHoy > diaPago)) estado = 'atrasado';
    else estado = 'pendiente';
    return { id: f.id, nombre: f.nombre, monto: f.monto, dia: diaPago, pagado: sumar(pagos), estado };
  });
}

/** Ahorro confirmado: suma del ahorro de los meses terminados desde el mes de inicio. */
export function ahorroConfirmado(datos, hoy) {
  const mesHoy = mesDe(hoy);
  const meses = [];
  if (datos.mesInicio) {
    for (let mes = datos.mesInicio; mes < mesHoy; mes = sumarMeses(mes, 1)) {
      meses.push({ mes, ahorro: totalesDelMes(datos, mes).ahorro });
    }
  }
  return { total: sumar(meses, 'ahorro'), meses };
}

/** Todo lo que muestra el Resumen de un mes. */
export function resumenDelMes(datos, mes, hoy) {
  const plan = planDelMes(datos, mes);
  const totales = totalesDelMes(datos, mes);
  const categorias = categoriasDelMes(datos, mes);
  const idsCategorias = new Set(categorias.map((c) => c.id));
  // Gastos de categorías que ya no existen ese mes (siguen contando en el ahorro)
  const otrosGastos = sumar(datos.movimientos.filter((m) => m.tipo === 'gasto' && !m.fijoId
    && mesDe(m.fecha) === mes && !idsCategorias.has(m.categoriaId)));
  const mesHoy = mesDe(hoy);

  return {
    mes,
    situacion: mes < mesHoy ? 'terminado' : mes === mesHoy ? 'en curso' : 'futuro',
    provisional: mes >= mesHoy,
    ...totales,
    ingresosEsperados: sumar(plan.ingresos),
    fijosPlaneados: sumar(plan.fijos),
    presupuestado: sumar(categorias, 'presupuesto'),
    gastadoCategorias: sumar(categorias, 'gastado'),
    metaAhorro: plan.metaAhorro,
    categorias,
    excedidas: categorias.filter((c) => c.excedida),
    otrosGastos,
    fijos: estadoFijos(datos, mes, hoy),
    puedoGastar: puedoGastar(datos, mes, hoy),
  };
}

/**
 * Cuánto se gastó en cada categoría y gasto fijo del mes, de mayor a menor
 * (para el gráfico "¿En qué gastaste?"). Lo que no calza con ninguna
 * asignación vigente (por ejemplo, de una categoría eliminada) va a "Otros".
 * `parte` es el porcentaje del gasto total del mes.
 */
export function gastoPorAsignacion(r) {
  const items = [
    ...r.categorias.map((c) => ({ nombre: c.nombre, monto: c.gastado, tipo: 'categoria' })),
    ...r.fijos.map((f) => ({ nombre: f.nombre, monto: f.pagado, tipo: 'fijo' })),
  ];
  const otros = r.gastos - sumar(items, 'monto');
  if (otros > 0) items.push({ nombre: 'Otros', monto: otros, tipo: 'otro' });
  return items
    .filter((i) => i.monto > 0)
    .sort((a, b) => b.monto - a.monto || a.nombre.localeCompare(b.nombre, 'es'))
    .map((i) => ({ ...i, parte: r.gastos > 0 ? Math.round((i.monto / r.gastos) * 100) : 0 }));
}

/**
 * Plan vs real de un mes, a partir del resumen del mes.
 * Cada fila dice si lo real quedó 'mejor', 'peor' o 'igual' que lo planeado:
 * en ingresos y ahorro, más es mejor; en gastos, menos es mejor.
 */
export function planVsReal(r) {
  const gastoPlan = r.fijosPlaneados + r.presupuestado;
  const filas = [
    { id: 'ingresos', nombre: 'Ingresos', tipo: 'ingreso', plan: r.ingresosEsperados, real: r.ingresos },
    { id: 'fijos', nombre: 'Gastos fijos', tipo: 'gasto', plan: r.fijosPlaneados, real: r.gastosFijos },
    { id: 'variables', nombre: 'Categorías', tipo: 'gasto', plan: r.presupuestado, real: r.gastosVariables },
    { id: 'gastos', nombre: 'Total de gastos', tipo: 'gasto', plan: gastoPlan, real: r.gastos },
    { id: 'ahorro', nombre: 'Ahorro', tipo: 'ahorro', plan: r.ingresosEsperados - gastoPlan, real: r.ahorro },
  ];
  return filas.map((f) => {
    const diferencia = f.real - f.plan;
    const masEsMejor = f.tipo !== 'gasto';
    let estado = 'igual';
    if (diferencia !== 0) estado = (diferencia > 0) === masEsMejor ? 'mejor' : 'peor';
    return { ...f, diferencia, estado };
  });
}

/** Ingresos, gastos y ahorro de cada mes de un año, más los totales. */
export function vistaAnual(datos, anio, hoy) {
  const mesHoy = mesDe(hoy);
  const meses = [];
  for (let n = 1; n <= 12; n += 1) {
    const mes = `${anio}-${String(n).padStart(2, '0')}`;
    const t = totalesDelMes(datos, mes);
    const plan = planDelMes(datos, mes);
    meses.push({
      mes,
      ingresos: t.ingresos,
      gastos: t.gastos,
      ahorro: t.ahorro,
      meta: plan.metaAhorro,
      gastoPlan: sumar(plan.fijos) + sumar(plan.categorias),
      situacion: mes < mesHoy ? 'terminado' : mes === mesHoy ? 'en curso' : 'futuro',
    });
  }
  return {
    meses,
    ingresos: sumar(meses, 'ingresos'),
    gastos: sumar(meses, 'gastos'),
    ahorro: sumar(meses, 'ahorro'),
    meta: sumar(meses, 'meta'),
    // Para comparar plan vs real solo cuentan los meses que ya empezaron
    gastoPlanHastaHoy: sumar(meses.filter((m) => m.situacion !== 'futuro'), 'gastoPlan'),
  };
}

/** Suma de los porcentajes asignados a los objetivos. */
export function sumaPorcentajes(objetivos) {
  return objetivos.reduce((s, o) => s + (Number(o.porcentaje) || 0), 0);
}

/** Avance de cada objetivo. */
export function progresoObjetivos(datos, hoy) {
  const confirmado = ahorroConfirmado(datos, hoy).total;
  const repartible = Math.max(0, confirmado);
  const mesHoy = mesDe(hoy);
  const objetivos = datos.objetivos.map((o) => {
    const actual = Math.round((o.inicial || 0) + repartible * ((Number(o.porcentaje) || 0) / 100));
    const falta = Math.max(0, (o.meta || 0) - actual);
    let mesesRestantes = null;
    let faltaAlMes = null;
    let vencido = false;
    if (o.fechaLimite) {
      mesesRestantes = Math.max(0, mesesEntre(mesHoy, o.fechaLimite) + 1); // contando el mes actual
      vencido = mesesRestantes === 0 && falta > 0;
      faltaAlMes = mesesRestantes > 0 ? Math.ceil(falta / mesesRestantes) : falta;
    }
    return {
      ...o,
      actual,
      falta,
      mesesRestantes,
      faltaAlMes,
      vencido,
      completado: o.meta > 0 && falta === 0,
      avance: o.meta > 0 ? Math.min(100, Math.round((actual / o.meta) * 100)) : 0,
    };
  });
  const suma = sumaPorcentajes(datos.objetivos);
  return { confirmado, repartible, sumaPorcentajes: suma, porcentajesOk: suma === 100, objetivos };
}
