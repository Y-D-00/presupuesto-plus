// ============================================================
// Plan mensual: ingresos esperados, gastos fijos, categorías y
// meta de ahorro.
//
// Cada ítem guarda su historia de valores, para que un cambio
// rija "desde un mes en adelante" sin tocar los meses anteriores,
// y también cambios "solo para un mes".
// ============================================================

import { nuevoId, hoy, mesDe } from './util.js';

export const TIPOS = ['ingresos', 'fijos', 'categorias'];

/** ¿El ítem existe en ese mes? */
export function existeEnMes(item, mes) {
  if (item.desde && mes < item.desde) return false;
  if (item.hasta && mes >= item.hasta) return false;
  return true;
}

/**
 * Valor de un ítem en un mes: { monto, dia?, soloEsteMes } o null si no existe ese mes.
 * Usa el cambio "solo este mes" si hay uno; si no, el último valor vigente.
 */
export function valorEnMes(item, mes) {
  if (!existeEnMes(item, mes)) return null;
  let base = null;
  for (const v of item.valores || []) {
    if (v.desde <= mes && (!base || v.desde >= base.desde)) base = v;
  }
  const ajuste = item.ajustes?.[mes];
  if (!base && !ajuste) return null;
  const { desde, ...resto } = base || {};
  return { monto: 0, ...resto, ...(ajuste || {}), soloEsteMes: Boolean(ajuste) };
}

/** Plan completo de un mes, listo para mostrar y calcular. */
export function planDelMes(datos, mes) {
  const resolver = (lista) => lista
    .map((item) => {
      const valor = valorEnMes(item, mes);
      return valor ? { id: item.id, nombre: item.nombre, ...valor } : null;
    })
    .filter(Boolean);

  const meta = valorEnMes(datos.metaAhorro, mes);
  return {
    ingresos: resolver(datos.ingresos),
    fijos: resolver(datos.fijos),
    categorias: resolver(datos.categorias),
    metaAhorro: meta ? meta.monto : 0,
    metaSoloEsteMes: meta ? meta.soloEsteMes : false,
  };
}

/** La primera vez que se guarda algo, el mes de inicio queda en el mes actual. */
export function asegurarMesInicio(datos, ahora = hoy()) {
  if (!datos.mesInicio) datos.mesInicio = mesDe(ahora);
}

function limpiarValores(valores) {
  const resultado = { monto: Math.max(0, Math.round(Number(valores.monto) || 0)) };
  if (valores.dia !== undefined) resultado.dia = Math.min(31, Math.max(1, Math.round(Number(valores.dia) || 1)));
  return resultado;
}

/** Agrega un ingreso, gasto fijo o categoría que rige desde `mes`. */
export function agregarItem(datos, tipo, { nombre, ...valores }, mes) {
  const item = {
    id: nuevoId(),
    nombre: String(nombre).trim(),
    desde: mes,
    hasta: null,
    valores: [{ desde: mes, ...limpiarValores(valores) }],
    ajustes: {},
  };
  datos[tipo].push(item);
  asegurarMesInicio(datos);
  return item;
}

/**
 * Cambia el valor desde `mes` en adelante. Los meses anteriores quedan igual.
 * (Si ese mismo mes tenía un cambio "solo este mes", se reemplaza por el nuevo valor.)
 */
export function cambiarDesde(item, valores, mes) {
  if (item.ajustes) delete item.ajustes[mes];
  item.valores = (item.valores || []).filter((v) => v.desde < mes);
  item.valores.push({ desde: mes, ...limpiarValores(valores) });
  if (item.desde && mes < item.desde) item.desde = mes;
}

/** Cambia el valor solo para `mes`. */
export function cambiarSoloMes(item, valores, mes) {
  item.ajustes = item.ajustes || {};
  item.ajustes[mes] = limpiarValores(valores);
}

/** Quita el cambio "solo este mes" y vuelve al valor general. */
export function quitarCambioMes(item, mes) {
  if (item.ajustes) delete item.ajustes[mes];
}

/** Campo con el que un movimiento se asocia a cada tipo de ítem. */
const CAMPO_MOVIMIENTO = { ingresos: 'ingresoId', fijos: 'fijoId', categorias: 'categoriaId' };

/** Cuántos movimientos usan este ítem desde `mes` en adelante (o en total si no se da mes). */
export function movimientosDelItem(datos, tipo, id, mes = '') {
  const campo = CAMPO_MOVIMIENTO[tipo];
  return datos.movimientos.filter((m) => m[campo] === id && mesDe(m.fecha) >= mes).length;
}

/**
 * Elimina un ítem desde `mes` en adelante. Los meses anteriores lo conservan.
 * Si nunca existió antes de `mes` y no tiene movimientos, se borra por completo.
 */
export function eliminarDesde(datos, tipo, id, mes) {
  const lista = datos[tipo];
  const item = lista.find((i) => i.id === id);
  if (!item) return;
  if (mes <= item.desde && movimientosDelItem(datos, tipo, id) === 0) {
    datos[tipo] = lista.filter((i) => i.id !== id);
  } else {
    item.hasta = mes;
  }
}

/** Cambia la meta de ahorro (desde un mes o solo ese mes). */
export function cambiarMeta(datos, monto, mes, soloEsteMes) {
  if (soloEsteMes) cambiarSoloMes(datos.metaAhorro, { monto }, mes);
  else cambiarDesde(datos.metaAhorro, { monto }, mes);
  asegurarMesInicio(datos);
}
