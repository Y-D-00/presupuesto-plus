// ============================================================
// Funcionar sin internet.
// Este archivo guarda una copia de la app en el teléfono.
// Solo guarda los ARCHIVOS de la app, nunca tus datos.
//
// IMPORTANTE: cada vez que se publica un cambio, hay que subir
// el número de VERSION para que el teléfono descargue la copia nueva.
// ============================================================

const VERSION = 'v1.8';
const NOMBRE_COPIA = `presupuesto-plus-${VERSION}`;

const ARCHIVOS = [
  './',
  'index.html',
  'estilos.css',
  'manifest.webmanifest',
  'js/app.js',
  'js/datos.js',
  'js/util.js',
  'js/ui.js',
  'js/plan.js',
  'js/respaldo.js',
  'js/movimientos.js',
  'js/calculos.js',
  'js/cuentas.js',
  'js/cuotas.js',
  'js/monedas.js',
  'js/xlsx.js',
  'js/exportar.js',
  'js/alarmas.js',
  'js/tema.js',
  'js/pantallas/resumen.js',
  'js/pantallas/ajustes.js',
  'js/pantallas/objetivos.js',
  'js/pantallas/agregar.js',
  'js/pantallas/cubrir.js',
  'js/pantallas/movimientos.js',
  'js/pantallas/formulario-movimiento.js',
  'fuentes/montserrat.woff2',
  'iconos/icono-180.png',
  'iconos/icono-192.png',
  'iconos/icono-512.png',
];

// Al instalar: descarga y guarda todos los archivos de esta versión.
// { cache: 'reload' } pide cada archivo directo a internet, sin usar copias
// viejas que el navegador pudiera tener guardadas (así no se mezclan versiones).
self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(NOMBRE_COPIA)
      .then((copia) => copia.addAll(ARCHIVOS.map((archivo) => new Request(archivo, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

// Al activar: borra las copias de versiones ANTERIORES de la app (tus datos no están ahí).
self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((nombres) => Promise.all(
        nombres
          .filter((n) => n.startsWith('presupuesto-plus-') && n !== NOMBRE_COPIA)
          .map((n) => caches.delete(n))
      ))
      .then(() => self.clients.claim())
  );
});

// Al abrir la app: usa la copia guardada; si falta algo, lo pide a internet.
// Lo que se pide a otros sitios (el valor del dólar) no se guarda: siempre va a internet.
self.addEventListener('fetch', (evento) => {
  if (evento.request.method !== 'GET') return;
  if (new URL(evento.request.url).origin !== self.location.origin) return;
  evento.respondWith(
    caches.match(evento.request, { ignoreSearch: true })
      .then((guardado) => guardado || fetch(evento.request))
  );
});
