// ============================================================
// Cubrir una cuenta que quedó en negativo.
//
// Si un gasto (o traspaso) deja una cuenta de débito, efectivo o
// ahorro bajo cero, la app pregunta de dónde sale la plata que
// falta (por ejemplo, de tus ahorros o de la tarjeta de crédito)
// y registra un traspaso por esa diferencia. No es un gasto nuevo.
// ============================================================

import { obtener, guardar } from '../datos.js';
import { agregarMovimiento } from '../movimientos.js';
import { abrirHoja, errorHoja, avisar, redibujar } from '../ui.js';
import { pesos, hoy, escapar } from '../util.js';
import { TIPOS_CUENTA, nombreCuenta, faltanteEnCuenta, cuentasParaCubrir } from '../cuentas.js';
import { monedaDe, dinero } from '../monedas.js';

/** Cuenta de la que salió plata con este movimiento (o null). */
function cuentaQueBaja(m) {
  if (m.tipo === 'gasto') return m.cuentaId || null;
  if (m.tipo === 'traspaso') return m.desdeId;
  return null;
}

/** Si el movimiento dejó su cuenta en negativo, abre la hoja para cubrirlo. Devuelve true si la abrió. */
export function ofrecerCubrir(movimiento) {
  if (!movimiento) return false;
  const datos = obtener();
  const id = cuentaQueBaja(movimiento);
  const fecha = hoy();
  const falta = id ? faltanteEnCuenta(datos, id, fecha) : 0;
  if (!falta) return false;

  const cuenta = datos.cuentas.find((c) => c.id === id);
  const pesos = (monto) => dinero(monto, monedaDe(cuenta)); // en la moneda de la cuenta (las opciones usan la misma)
  const nombre = escapar(nombreCuenta(cuenta));
  const opciones = cuentasParaCubrir(datos, id, fecha);
  const detalle = (o) => (o.disponible === null
    ? TIPOS_CUENTA[o.cuenta.tipo].nombre
    : `${TIPOS_CUENTA[o.cuenta.tipo].nombre} · ${o.cuenta.tipo === 'credito' ? 'cupo ' : ''}${pesos(o.disponible)}`);

  abrirHoja({
    titulo: 'Falta plata en esta cuenta',
    cuerpo: `
      <p>Con este movimiento, <strong>${nombre}</strong> queda en <strong class="negativo">${pesos(-falta)}</strong>.</p>
      ${opciones.length ? `
        <div class="campo">
          <label>¿De dónde sale lo que falta?</label>
          <div class="grupo-chips">
            ${opciones.map((o) => `
              <label class="chip gris chip-cuenta">
                <input type="radio" name="cubrirCon" value="${o.cuenta.id}">
                <span>${escapar(nombreCuenta(o.cuenta))}<small>${detalle(o)}</small></span>
              </label>`).join('')}
          </div>
        </div>
        <p class="suave chica">Se registrará un traspaso de ${pesos(falta)} hacia ${nombre}. No cuenta como gasto nuevo.</p>`
      : `<p class="suave">No tienes otra cuenta con saldo para cubrirlo. Revisa los saldos en Ajustes › Cuentas y tarjetas.</p>`}`,
    botones: opciones.length
      ? [{ texto: `Cubrir ${pesos(falta)}`, accion: 'cubrir' }, { texto: 'Ahora no', accion: 'no', clase: 'secundario' }]
      : [{ texto: 'Entendido', accion: 'no', clase: 'secundario' }],
  }, (accion, form) => {
    if (accion !== 'cubrir') return true;
    const desdeId = form.querySelector('[name=cubrirCon]:checked')?.value;
    if (!desdeId) { errorHoja('Elige con qué cuenta lo cubres.'); return false; }
    let traspaso;
    try {
      traspaso = agregarMovimiento(datos, {
        // Con fecha de hoy, para que se descuente bien en las dos cuentas
        tipo: 'traspaso', fecha, monto: falta, desdeId, haciaId: id, detalle: 'Para cubrir saldo negativo',
      });
    } catch (error) {
      errorHoja(error.message);
      return false;
    }
    const desde = datos.cuentas.find((c) => c.id === desdeId);
    if (guardar()) avisar(`Listo: ${pesos(falta)} de ${nombreCuenta(desde)} a ${nombreCuenta(cuenta)}.`);
    else avisar('No se pudo guardar. Revisa el espacio del teléfono.');
    redibujar();
    return true;
  });
  document.activeElement?.blur();
  return true;
}
