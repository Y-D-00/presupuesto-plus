// ============================================================
// Pantalla Movimientos: lista del mes, con opción de editar y borrar.
// ============================================================

import { obtener, guardar } from '../datos.js';
import {
  movimientosDelMes, describirMovimiento, actualizarMovimiento, borrarMovimiento,
} from '../movimientos.js';
import { estado, selectorMes, avisar, abrirHoja, errorHoja, redibujar } from '../ui.js';
import { pesos, nombreMes, escapar, fechaCorta } from '../util.js';
import { nombreCuenta } from '../cuentas.js';
import { monedaDe, dinero } from '../monedas.js';
import { gastosDelMes, valorCuota } from '../cuotas.js';
import { totalesDelMes } from '../calculos.js';
import { formularioMovimiento, conectarFormulario, leerFormularioMovimiento } from './formulario-movimiento.js';
import { ofrecerCubrir } from './cubrir.js';

// Ícono, color y signo de cada movimiento en la lista
function aspecto(m) {
  if (m.tipo === 'ingreso') return { color: 'durazno', signo: '+' };
  if (m.tipo === 'traspaso') return { color: 'gris', signo: '' };
  return { color: m.fijoId ? 'lila' : 'verde', signo: '−' };
}

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

function nombreDia(fecha) {
  const [a, m, d] = fecha.split('-').map(Number);
  return `${DIAS[new Date(a, m - 1, d).getDay()]} ${fechaCorta(fecha)}`;
}

/** Texto chico con el monto en dólares o euros (el monto grande va en pesos). */
function enOtraMoneda(datos, m) {
  const moneda = (id) => monedaDe(datos.cuentas.find((c) => c.id === id));
  if (m.montoMoneda) return ` · ${dinero(m.montoMoneda, m.moneda)}`;
  const partes = [];
  if (m.montoDesde) partes.push(`salió ${dinero(m.montoDesde, moneda(m.desdeId))}`);
  if (m.montoHacia) partes.push(`llegó ${dinero(m.montoHacia, moneda(m.haciaId))}`);
  return partes.length ? ` · ${partes.join(', ')}` : '';
}

export function dibujarMovimientos() {
  const datos = obtener();
  const lista = movimientosDelMes(datos, estado.mes);
  // Los totales cuentan las cuotas de este mes (no el total de las compras en cuotas)
  const { ingresos, gastos } = totalesDelMes(datos, estado.mes);
  const cuotasDelMes = gastosDelMes(datos, estado.mes).filter((g) => g.cuota);

  if (!lista.length && !cuotasDelMes.length) {
    return `${selectorMes()}
      <section class="tarjeta vacio">
        <div class="dibujo" aria-hidden="true">${datos.tema === 'pastel' ? '🌷' : '🧾'}</div>
        <h2>Sin movimientos</h2>
        <p>Aún no hay ingresos ni gastos en ${nombreMes(estado.mes)}.</p>
        <a class="boton" href="#agregar">Agregar uno</a>
      </section>`;
  }

  // Agrupar por día
  const grupos = [];
  for (const m of lista) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.fecha === m.fecha) ultimo.items.push(m);
    else grupos.push({ fecha: m.fecha, items: [m] });
  }

  return `
    ${selectorMes()}
    <section class="mini-cifras totales-mes">
      <div class="durazno"><span class="suave">Ingresos</span><strong>${pesos(ingresos)}</strong></div>
      <div class="lila"><span class="suave">Gastos</span><strong>${pesos(gastos)}</strong></div>
    </section>
    ${cuotasDelMes.length ? `
      <h3 class="dia">Cuotas de este mes</h3>
      <section class="tarjeta lista-movimientos">
        <ul class="lista">
          ${cuotasDelMes.map((g) => {
            const cuenta = datos.cuentas.find((c) => c.id === g.cuentaId);
            return `
            <li>
              <button type="button" class="fila-boton" data-accion="editar-movimiento" data-id="${g.id}">
                <span class="icono-tipo verde numero" aria-hidden="true">${g.cuota}/${g.cuotas}</span>
                <span>
                  <strong>${escapar(describirMovimiento(datos, g).nombre)}</strong>
                  <small>Cuota ${g.cuota} de ${g.cuotas}${cuenta ? ` · ${escapar(nombreCuenta(cuenta))}` : ''} · compra del ${fechaCorta(g.fecha)}${g.detalle ? ` · ${escapar(g.detalle)}` : ''}</small>
                </span>
                <span class="monto-fila gasto">−${pesos(g.monto)}</span>
              </button>
            </li>`;
          }).join('')}
        </ul>
      </section>` : ''}
    ${grupos.map((g) => `
      <h3 class="dia">${nombreDia(g.fecha)}</h3>
      <section class="tarjeta lista-movimientos">
        <ul class="lista">
          ${g.items.map((m) => {
            const { tipo, nombre } = describirMovimiento(datos, m);
            const cuenta = datos.cuentas.find((c) => c.id === m.cuentaId);
            const { color, signo } = aspecto(m);
            return `
            <li>
              <button type="button" class="fila-boton" data-accion="editar-movimiento" data-id="${m.id}">
                <span class="icono-tipo ${color}" aria-hidden="true">${m.tipo === 'traspaso' ? '⇄' : signo}</span>
                <span>
                  <strong>${escapar(nombre)}</strong>
                  <small>${tipo}${cuenta ? ` · ${escapar(nombreCuenta(cuenta))}` : ''}${enOtraMoneda(datos, m)}${m.cuotas
                    ? ` · ${m.cuotas} cuotas de ${pesos(valorCuota(m, m.cuotas))} desde ${nombreMes(m.primerMes)}` : ''}${m.detalle && m.detalle !== tipo ? ` · ${escapar(m.detalle)}` : ''}</small>
                </span>
                <span class="monto-fila ${m.tipo} ${m.cuotas ? 'en-cuotas' : ''}">${signo}${pesos(m.monto)}</span>
              </button>
            </li>`;
          }).join('')}
        </ul>
      </section>`).join('')}`;
}

function hojaEditar(id) {
  const datos = obtener();
  const movimiento = datos.movimientos.find((m) => m.id === id);
  if (!movimiento) return;

  abrirHoja({
    titulo: 'Editar movimiento',
    cuerpo: formularioMovimiento(movimiento),
    botones: [
      { texto: 'Guardar cambios', accion: 'guardar' },
      { texto: 'Borrar movimiento', accion: 'borrar', clase: 'peligro' },
    ],
  }, (accion, form) => {
    if (accion === 'borrar') {
      if (!window.confirm(`¿Borrar este movimiento de ${pesos(movimiento.monto)}? No se puede deshacer.`)) return false;
      borrarMovimiento(datos, id);
      if (guardar()) avisar('Movimiento borrado.');
      redibujar();
      return true;
    }
    let actualizado;
    try {
      actualizado = actualizarMovimiento(datos, id, leerFormularioMovimiento(form));
    } catch (error) {
      errorHoja(error.message);
      return false;
    }
    if (guardar()) avisar('Cambios guardados.');
    else avisar('No se pudo guardar. Revisa el espacio del teléfono.');
    redibujar();
    // Después de cerrar esta hoja, si la cuenta quedó en negativo se pregunta cómo cubrirlo
    setTimeout(() => ofrecerCubrir(actualizado), 0);
    return true;
  });
  conectarFormulario(document.querySelector('#hoja form'));
  document.activeElement?.blur(); // al editar no se abre el teclado de inmediato
}

export function alTocarMovimientos(accion, boton) {
  if (accion === 'editar-movimiento') hojaEditar(boton.dataset.id);
}
