// ============================================================
// Pantalla Agregar: registrar un ingreso o gasto en pocos toques.
// ============================================================

import { obtener, guardar } from '../datos.js';
import { agregarMovimiento, describirMovimiento } from '../movimientos.js';
import { avisar, redibujar } from '../ui.js';
import { pesos, hoy, nombreMes } from '../util.js';
import { valorCuota } from '../cuotas.js';
import { dinero } from '../monedas.js';
import { formularioMovimiento, conectarFormulario, leerFormularioMovimiento } from './formulario-movimiento.js';
import { ofrecerCubrir } from './cubrir.js';

// Se recuerdan el tipo y la fecha mientras la app está abierta, para registrar varios seguidos.
const recordado = { tipo: 'gasto', fecha: null };

export function dibujarAgregar() {
  return `
    <form id="form-agregar" class="tarjeta" novalidate>
      ${formularioMovimiento({ tipo: recordado.tipo, fecha: recordado.fecha || hoy() })}
      <div class="hoja-error" role="alert"></div>
      <button type="submit" class="boton ancho">Guardar</button>
    </form>`;
}

export function alMostrarAgregar(pantalla) {
  const form = pantalla.querySelector('#form-agregar');
  conectarFormulario(form);
  form.addEventListener('submit', (evento) => {
    evento.preventDefault();
    const datos = obtener();
    try {
      const movimiento = agregarMovimiento(datos, leerFormularioMovimiento(form));
      if (!guardar()) { avisar('No se pudo guardar. Revisa el espacio del teléfono.'); return; }
      recordado.tipo = movimiento.tipo;
      recordado.fecha = movimiento.fecha === hoy() ? null : movimiento.fecha;
      const { tipo, nombre } = describirMovimiento(datos, movimiento);
      // En dólares o euros: "US$25,99 ($26.746)"
      const monto = movimiento.montoMoneda
        ? `${dinero(movimiento.montoMoneda, movimiento.moneda)} (${pesos(movimiento.monto)})` : pesos(movimiento.monto);
      const textos = {
        ingreso: `Ingreso guardado: ${monto} de ${nombre}.`,
        gasto: movimiento.cuotas
          ? `Compra guardada: ${movimiento.cuotas} cuotas de ${pesos(valorCuota(movimiento, movimiento.cuotas))} en ${nombre}, desde ${nombreMes(movimiento.primerMes)}.`
          : `Gasto guardado: ${monto} en ${nombre}.`,
        traspaso: `${tipo} guardado: ${pesos(movimiento.monto)}, ${nombre}.`,
      };
      avisar(textos[movimiento.tipo]);
      redibujar();
      ofrecerCubrir(movimiento);
    } catch (error) {
      form.querySelector('.hoja-error').textContent = error.message;
    }
  });
}
