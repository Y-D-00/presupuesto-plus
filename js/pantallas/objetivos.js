// ============================================================
// Pantalla Objetivos: fondo de emergencia, viaje y compra grande.
// Cada objetivo = ahorro inicial + max(0, ahorro confirmado) × su %.
// ============================================================

import { obtener, guardar } from '../datos.js';
import { progresoObjetivos, totalesDelMes } from '../calculos.js';
import { asegurarMesInicio } from '../plan.js';
import {
  avisar, abrirHoja, errorHoja, redibujar, campoTexto, campoMonto,
} from '../ui.js';
import { pesos, hoy, mesDe, nombreMes, leerMonto, escapar } from '../util.js';

const COLORES = ['lila', 'durazno', 'verde'];

function textoPlazo(o) {
  if (!o.meta) return 'Toca "Editar" para definir la meta.';
  if (o.completado) return '¡Meta alcanzada!';
  if (!o.fechaLimite) return `Te faltan ${pesos(o.falta)}. Define una fecha límite para saber cuánto ahorrar al mes.`;
  if (o.vencido) return `La fecha límite (${nombreMes(o.fechaLimite)}) ya pasó. Te faltan ${pesos(o.falta)}.`;
  const meses = o.mesesRestantes === 1 ? '1 mes' : `${o.mesesRestantes} meses`;
  return `Te faltan ${pesos(o.falta)}: <strong>${pesos(o.faltaAlMes)} al mes</strong> durante ${meses} (hasta ${nombreMes(o.fechaLimite)}).`;
}

function tarjetaObjetivo(o, i) {
  // Cuánto tendría que ahorrar en total al mes para que, con su %, llegue a este objetivo
  const totalAlMes = o.porcentaje > 0 && o.faltaAlMes > 0 && !o.vencido
    ? Math.ceil(o.faltaAlMes / (o.porcentaje / 100)) : 0;
  return `
    <section class="tarjeta objetivo">
      <div class="fila">
        <h2>${escapar(o.nombre)}</h2>
        <button type="button" class="boton chico secundario" data-accion="editar-objetivo" data-id="${o.id}">Editar</button>
      </div>
      <div class="fila">
        <span class="cifra-media">${pesos(o.actual)}</span>
        <span class="suave">${o.meta ? `de ${pesos(o.meta)}` : 'sin meta'}</span>
      </div>
      <div class="barra ${COLORES[i % 3]}" role="img" aria-label="${o.avance}% de la meta"><span style="width:${o.avance}%"></span></div>
      <div class="fila suave"><span>${o.avance}% logrado</span><span>Recibe el ${o.porcentaje}% del ahorro</span></div>
      <p class="plazo ${o.vencido ? 'excedida' : ''}">${textoPlazo(o)}</p>
      ${totalAlMes ? `<p class="nota">Como recibe el ${o.porcentaje}% de tu ahorro, necesitas ahorrar en total unos ${pesos(totalAlMes)} al mes.</p>` : ''}
      <p class="nota">Ahorro inicial: ${pesos(o.inicial)}</p>
    </section>`;
}

export function dibujarObjetivos() {
  const datos = obtener();
  const hoyTexto = hoy();
  const p = progresoObjetivos(datos, hoyTexto);
  const enCurso = totalesDelMes(datos, mesDe(hoyTexto)).ahorro;

  return `
    <section class="tarjeta lila">
      <div class="etiqueta">Ahorro confirmado</div>
      <div class="cifra-grande ${p.confirmado < 0 ? 'negativo' : ''}">${pesos(p.confirmado)}</div>
      <p class="nota">Suma del ahorro de los meses terminados${datos.mesInicio ? ` desde ${nombreMes(datos.mesInicio)}` : ''}.
        ${p.confirmado < 0 ? 'Como es negativo, por ahora no se reparte entre los objetivos.' : 'Se reparte entre tus objetivos según sus porcentajes.'}</p>
      <p class="nota">Este mes (provisional): <strong>${pesos(enCurso)}</strong>. Se sumará cuando termine el mes.</p>
    </section>

    ${p.porcentajesOk ? '' : `
      <div class="alerta" role="alert">Los porcentajes suman ${p.sumaPorcentajes}%. Deben sumar 100% para repartir todo tu ahorro.</div>`}

    ${p.objetivos.map(tarjetaObjetivo).join('')}

    <section class="tarjeta">
      <div class="fila"><h2>Reparto del ahorro</h2><strong class="${p.porcentajesOk ? '' : 'excedida'}">${p.sumaPorcentajes}%</strong></div>
      <ul class="lista">
        ${p.objetivos.map((o) => `<li><span>${escapar(o.nombre)}</span><strong>${o.porcentaje}%</strong></li>`).join('')}
      </ul>
      <button type="button" class="boton ancho lila" data-accion="porcentajes">Cambiar porcentajes</button>
    </section>`;
}

// ---------- Formularios ----------

function guardarYAvisar(texto) {
  if (guardar()) avisar(texto);
  else avisar('No se pudo guardar. Revisa el espacio del teléfono.');
  redibujar();
}

function hojaObjetivo(id) {
  const datos = obtener();
  const o = datos.objetivos.find((x) => x.id === id);
  if (!o) return;
  abrirHoja({
    titulo: 'Editar objetivo',
    cuerpo: `
      ${campoTexto('nombre', 'Nombre', o.nombre)}
      ${campoMonto('meta', 'Monto meta', o.meta)}
      ${campoMonto('inicial', 'Ahorro inicial (lo que ya tienes para esto)', o.inicial)}
      <div class="campo">
        <label for="campo-limite">Fecha límite (mes)</label>
        <input id="campo-limite" name="limite" type="month" value="${o.fechaLimite || ''}">
      </div>
      <p class="suave">El porcentaje del ahorro se cambia en "Reparto del ahorro".</p>`,
    botones: [
      { texto: 'Guardar', accion: 'guardar' },
      ...(o.fechaLimite ? [{ texto: 'Quitar fecha límite', accion: 'sin-fecha', clase: 'secundario' }] : []),
    ],
  }, (accion, form) => {
    const nombre = form.nombre.value.trim();
    if (!nombre) { errorHoja('Escribe un nombre.'); return false; }
    const limite = form.limite.value;
    if (accion !== 'sin-fecha' && limite && !/^\d{4}-\d{2}$/.test(limite)) { errorHoja('Elige un mes válido.'); return false; }
    o.nombre = nombre;
    o.meta = leerMonto(form.meta.value);
    o.inicial = leerMonto(form.inicial.value);
    o.fechaLimite = accion === 'sin-fecha' ? null : (limite || null);
    asegurarMesInicio(datos);
    guardarYAvisar(`"${nombre}" guardado.`);
    return true;
  });
  document.activeElement?.blur();
}

function hojaPorcentajes() {
  const datos = obtener();
  const campos = datos.objetivos.map((o) => `
    <div class="campo campo-porcentaje">
      <label for="campo-p-${o.id}">${escapar(o.nombre)}</label>
      <div class="con-signo derecha">
        <input id="campo-p-${o.id}" name="p-${o.id}" type="number" inputmode="numeric" min="0" max="100" step="1" value="${o.porcentaje}">
        <span aria-hidden="true">%</span>
      </div>
    </div>`).join('');

  abrirHoja({
    titulo: 'Reparto del ahorro',
    cuerpo: `
      <p class="suave">¿Qué parte de tu ahorro confirmado va a cada objetivo? Deben sumar 100%.</p>
      ${campos}
      <p class="suma-porcentajes">Suma: <strong id="suma-p">${datos.objetivos.reduce((s, o) => s + o.porcentaje, 0)}%</strong></p>`,
    botones: [{ texto: 'Guardar', accion: 'guardar' }],
  }, (accion, form) => {
    const valores = datos.objetivos.map((o) => Number(form[`p-${o.id}`].value || 0));
    if (valores.some((v) => !Number.isInteger(v) || v < 0 || v > 100)) {
      errorHoja('Cada porcentaje debe ser un número entero entre 0 y 100.');
      return false;
    }
    const suma = valores.reduce((s, v) => s + v, 0);
    if (suma !== 100) { errorHoja(`Los porcentajes suman ${suma}%. Deben sumar exactamente 100%.`); return false; }
    datos.objetivos.forEach((o, i) => { o.porcentaje = valores[i]; });
    guardarYAvisar('Reparto guardado.');
    return true;
  });

  // Mostrar la suma mientras se escribe
  const form = document.querySelector('#hoja form');
  form.addEventListener('input', () => {
    const suma = datos.objetivos.reduce((s, o) => s + Number(form[`p-${o.id}`].value || 0), 0);
    const caja = form.querySelector('#suma-p');
    caja.textContent = `${suma}%`;
    caja.classList.toggle('excedida', suma !== 100);
    errorHoja('');
  });
  document.activeElement?.blur();
}

export function alTocarObjetivos(accion, boton) {
  if (accion === 'editar-objetivo') hojaObjetivo(boton.dataset.id);
  if (accion === 'porcentajes') hojaPorcentajes();
}
