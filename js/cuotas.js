// ============================================================
// Compras en cuotas con tarjeta de crédito.
//
// Una compra en cuotas se registra UNA vez, con el TOTAL que vas a
// pagar (con intereses), el número de cuotas y el mes de la primera.
// - El cupo de la tarjeta baja por el total el día de la compra.
// - En tu presupuesto, cada cuota cuenta como gasto en su mes
//   (no el total en el mes de la compra).
//
// Mes de la primera cuota (lo propone la app con la fecha de corte):
// - Compras hasta el día de corte entran en el estado de cuenta de ese
//   mes; las posteriores, en el del mes siguiente.
// - Ese estado de cuenta se paga en el siguiente día de pago.
// ============================================================

import { mesDe, sumarMeses, mesesEntre } from './util.js';

/** Mes en que se paga la primera cuota de una compra hecha en `fecha`. */
export function primerMesCuota(fecha, diaCorte, diaPago) {
  const dia = Number(fecha.slice(8, 10));
  const mesCorte = dia <= diaCorte ? mesDe(fecha) : sumarMeses(mesDe(fecha), 1);
  return diaPago > diaCorte ? mesCorte : sumarMeses(mesCorte, 1);
}

/** Valor de la cuota número `n` (1, 2, …). Si no es exacto, la primera lleva los pesos que sobran. */
export function valorCuota(m, n) {
  const base = Math.floor(m.monto / m.cuotas);
  return n === 1 ? m.monto - base * (m.cuotas - 1) : base;
}

/** Mes de la última cuota. */
export function ultimoMesCuota(m) {
  return sumarMeses(m.primerMes, m.cuotas - 1);
}

/**
 * Gastos que cuentan en un mes: los gastos normales con fecha de ese mes, más las
 * cuotas que se pagan ese mes (cada una con su `monto`, su número `cuota` y el total `cuotas`).
 */
export function gastosDelMes(datos, mes) {
  const lista = [];
  for (const m of datos.movimientos) {
    if (m.tipo !== 'gasto') continue;
    if (!m.cuotas) {
      if (mesDe(m.fecha) === mes) lista.push(m);
      continue;
    }
    const n = mesesEntre(m.primerMes, mes) + 1;
    if (n >= 1 && n <= m.cuotas) lista.push({ ...m, monto: valorCuota(m, n), cuota: n, total: m.monto });
  }
  return lista;
}

/**
 * Compras en cuotas que todavía tienen cuotas por pagar, desde el mes de hoy
 * (la cuota de este mes cuenta como por pagar).
 * porMes: lo que suman las cuotas en cada uno de los próximos `meses` meses.
 */
export function cuotasPorPagar(datos, fechaHoy, meses = 6) {
  const mesHoy = mesDe(fechaHoy);
  const compras = datos.movimientos
    .filter((m) => m.tipo === 'gasto' && m.cuotas && ultimoMesCuota(m) >= mesHoy)
    .map((m) => {
      const primeraPendiente = Math.max(1, mesesEntre(m.primerMes, mesHoy) + 1);
      let pendiente = 0;
      for (let n = primeraPendiente; n <= m.cuotas; n += 1) pendiente += valorCuota(m, n);
      return {
        movimiento: m,
        valorCuota: valorCuota(m, m.cuotas),
        pagadas: primeraPendiente - 1,
        restantes: m.cuotas - primeraPendiente + 1,
        pendiente,
        proximoMes: sumarMeses(m.primerMes, primeraPendiente - 1),
        ultimoMes: ultimoMesCuota(m),
      };
    })
    .sort((a, b) => a.ultimoMes.localeCompare(b.ultimoMes) || b.pendiente - a.pendiente);
  const porMes = [];
  for (let i = 0; i < meses; i += 1) {
    const mes = sumarMeses(mesHoy, i);
    porMes.push({ mes, monto: gastosDelMes(datos, mes).filter((g) => g.cuota).reduce((s, g) => s + g.monto, 0) });
  }
  return { compras, total: compras.reduce((s, c) => s + c.pendiente, 0), porMes };
}
