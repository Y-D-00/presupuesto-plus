// ============================================================
// App: decide qué pantalla mostrar y reacciona a los toques.
// ============================================================

import { cargar, sePuedeGuardar, pedirAlmacenamientoPersistente } from './datos.js';
import { aplicarTema } from './tema.js';
import { sumarMeses } from './util.js';
import { estado, avisar } from './ui.js';
import { dibujarResumen, alMostrarResumen, alTocarResumen } from './pantallas/resumen.js';
import { dibujarAjustes, alTocarAjustes, actualizarMonedasSiFalta } from './pantallas/ajustes.js';
import { dibujarAgregar, alMostrarAgregar } from './pantallas/agregar.js';
import { dibujarMovimientos, alTocarMovimientos } from './pantallas/movimientos.js';
import { dibujarObjetivos, alTocarObjetivos } from './pantallas/objetivos.js';

const pantalla = document.getElementById('pantalla');
const titulo = document.getElementById('titulo-pantalla');

// ---------- Pantallas ----------

const pantallas = {
  resumen: { titulo: 'Resumen', dibujar: dibujarResumen, alMostrar: alMostrarResumen, alTocar: alTocarResumen },
  agregar: { titulo: 'Agregar', dibujar: dibujarAgregar, alMostrar: alMostrarAgregar },
  movimientos: { titulo: 'Movimientos', dibujar: dibujarMovimientos, alTocar: alTocarMovimientos },
  objetivos: { titulo: 'Objetivos', dibujar: dibujarObjetivos, alTocar: alTocarObjetivos },
  ajustes: { titulo: 'Ajustes', dibujar: dibujarAjustes, alTocar: alTocarAjustes },
};

// ---------- Navegación ----------

function rutaActual() {
  const ruta = location.hash.replace('#', '');
  return pantallas[ruta] ? ruta : 'resumen';
}

function mostrar() {
  const ruta = rutaActual();
  titulo.textContent = pantallas[ruta].titulo;
  pantalla.innerHTML = pantallas[ruta].dibujar();
  pantallas[ruta].alMostrar?.(pantalla);
  document.querySelectorAll('.nav-inferior a').forEach((a) => {
    const activo = a.dataset.ruta === ruta;
    a.classList.toggle('activo', activo);
    if (activo) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

pantalla.addEventListener('click', (evento) => {
  const boton = evento.target.closest('[data-accion]');
  if (!boton) return;
  const accion = boton.dataset.accion;
  if (accion === 'mes-anterior') { estado.mes = sumarMeses(estado.mes, -1); mostrar(); return; }
  if (accion === 'mes-siguiente') { estado.mes = sumarMeses(estado.mes, 1); mostrar(); return; }
  pantallas[rutaActual()].alTocar?.(accion, boton);
});

window.addEventListener('hashchange', () => { mostrar(); window.scrollTo(0, 0); });
document.addEventListener('redibujar', mostrar);

// ---------- Funcionar sin internet ----------

function registrarModoSinInternet() {
  if (!('serviceWorker' in navigator)) return;
  // En el computador (vista previa) se desactiva para ver siempre los cambios,
  // salvo que la dirección termine en ?offline=1
  const esVistaPrevia = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (esVistaPrevia && !location.search.includes('offline=1')) return;

  navigator.serviceWorker.register('sw.js').catch((e) => console.error(e));
  // Cuando llega una versión nueva de la app, se recarga una vez para usarla.
  // (La primera vez que se instala no hace falta recargar.)
  const yaEstabaInstalada = Boolean(navigator.serviceWorker.controller);
  let recargado = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!yaEstabaInstalada || recargado) return;
    recargado = true;
    location.reload();
  });
}

// ---------- Inicio ----------

aplicarTema(cargar().tema);
mostrar();
if (!sePuedeGuardar()) avisar('Atención: este navegador no permite guardar datos.');
pedirAlmacenamientoPersistente();
registrarModoSinInternet();
// Si tienes cuentas en dólares o euros, busca el valor de hoy (una vez al día, solo con internet)
actualizarMonedasSiFalta();
window.addEventListener('online', actualizarMonedasSiFalta);
