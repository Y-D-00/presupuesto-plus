// ============================================================
// Piezas de pantalla que se usan en varias partes de la app:
// el mes que se está mirando, el selector de mes, los avisos
// y la "hoja" que sube desde abajo con formularios.
// ============================================================

import { hoy, mesDe, nombreMes, leerMonto, escapar } from './util.js';

/** Mes que se está mirando en Resumen, Movimientos y Ajustes. */
export const estado = { mes: mesDe(hoy()) };

export function selectorMes() {
  return `
    <div class="selector-mes">
      <button type="button" data-accion="mes-anterior" aria-label="Mes anterior">‹</button>
      <span>${nombreMes(estado.mes)}</span>
      <button type="button" data-accion="mes-siguiente" aria-label="Mes siguiente">›</button>
    </div>`;
}

/** Pide volver a dibujar la pantalla actual (después de guardar algo). */
export function redibujar() {
  document.dispatchEvent(new CustomEvent('redibujar'));
}

// ---------- Avisos ----------

let temporizadorAviso;
export function avisar(texto) {
  const aviso = document.getElementById('aviso');
  aviso.textContent = texto;
  aviso.classList.add('visible');
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => aviso.classList.remove('visible'), 2800);
}

// ---------- Campos de formulario ----------

export function campoTexto(nombre, etiqueta, valor = '', extra = '') {
  return `
    <div class="campo">
      <label for="campo-${nombre}">${etiqueta}</label>
      <input id="campo-${nombre}" name="${nombre}" type="text" value="${escapar(valor)}" autocomplete="off" ${extra}>
    </div>`;
}

/** `mostrarCero`: escribe "0" en vez de dejar el campo vacío (para saldos que son exactamente 0). */
export function campoMonto(nombre, etiqueta, valor = 0, mostrarCero = false) {
  const texto = valor || (mostrarCero && valor === 0) ? Number(valor).toLocaleString('es-CL') : '';
  return `
    <div class="campo">
      <label for="campo-${nombre}">${etiqueta}</label>
      <div class="con-signo">
        <span aria-hidden="true">$</span>
        <input id="campo-${nombre}" name="${nombre}" type="text" inputmode="numeric" class="monto"
               value="${texto}" placeholder="0" autocomplete="off">
      </div>
    </div>`;
}

export function campoDia(nombre, etiqueta, valor = '') {
  return `
    <div class="campo">
      <label for="campo-${nombre}">${etiqueta}</label>
      <input id="campo-${nombre}" name="${nombre}" type="number" inputmode="numeric"
             min="1" max="31" value="${escapar(valor)}" placeholder="1 a 31">
    </div>`;
}

// Mientras se escribe un monto, se agregan los puntos de miles: 12500 → 12.500
document.addEventListener('input', (evento) => {
  const campo = evento.target;
  if (!campo.classList?.contains('monto')) return;
  const numero = leerMonto(campo.value);
  campo.value = numero ? numero.toLocaleString('es-CL') : '';
});

// ---------- Hoja que sube desde abajo ----------

const hoja = document.getElementById('hoja');
let manejadorHoja = null;

/**
 * Abre la hoja con un formulario.
 * botones: [{ texto, accion, clase }]
 * alTocar(accion, formulario): devuelve true para cerrar la hoja.
 */
export function abrirHoja({ titulo, cuerpo, botones }, alTocar) {
  hoja.innerHTML = `
    <form method="dialog" class="hoja-contenido" novalidate>
      <div class="hoja-encabezado">
        <h2>${titulo}</h2>
        <button type="button" class="cerrar" data-hoja="cerrar" aria-label="Cerrar">✕</button>
      </div>
      ${cuerpo}
      <div class="hoja-error" role="alert"></div>
      <div class="hoja-botones">
        ${botones.map((b) => `<button type="button" class="boton ancho ${b.clase || ''}" data-hoja="${b.accion}">${b.texto}</button>`).join('')}
      </div>
    </form>`;
  manejadorHoja = alTocar;
  hoja.showModal();
  hoja.querySelector('input, select')?.focus({ preventScroll: true });
}

export function cerrarHoja() {
  if (hoja.open) hoja.close();
  manejadorHoja = null;
}

/** Muestra un error dentro de la hoja abierta. */
export function errorHoja(texto) {
  const caja = hoja.querySelector('.hoja-error');
  if (caja) caja.textContent = texto;
}

hoja.addEventListener('click', (evento) => {
  // Tocar fuera de la hoja la cierra
  if (evento.target === hoja) { cerrarHoja(); return; }
  const boton = evento.target.closest('[data-hoja]');
  if (!boton) return;
  const accion = boton.dataset.hoja;
  if (accion === 'cerrar') { cerrarHoja(); return; }
  if (manejadorHoja && manejadorHoja(accion, hoja.querySelector('form'))) cerrarHoja();
});

// "Ir" en el teclado del iPhone (o Enter) = tocar el botón principal
hoja.addEventListener('keydown', (evento) => {
  if (evento.key !== 'Enter' || evento.target.tagName !== 'INPUT') return;
  evento.preventDefault();
  hoja.querySelector('.hoja-botones [data-hoja]')?.click();
});
hoja.addEventListener('submit', (evento) => evento.preventDefault());
