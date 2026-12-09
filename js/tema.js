// ============================================================
// Temas de color de Presupuesto+: Claro (predeterminado) y Oscuro.
// Los colores de cada tema están en estilos.css; aquí solo se
// elige cuál usar.
// ============================================================

export const TEMAS = [
  { id: 'claro', nombre: 'Claro', fondo: '#F3F4F6', muestras: ['#CDD9E6', '#E1ECE5', '#5F7FA3'] },
  { id: 'oscuro', nombre: 'Oscuro', fondo: '#14171B', muestras: ['#3B5068', '#1E2D26', '#8FB3D9'] },
];

// Copia del tema elegido, solo para pintarlo apenas abre la app (antes de leer los datos).
const CLAVE_RAPIDA = 'presupuestoPlus.tema';

export function temaValido(id) {
  return TEMAS.some((t) => t.id === id) ? id : 'claro';
}

/** Cambia los colores de la app al tema indicado. */
export function aplicarTema(id) {
  const tema = TEMAS.find((t) => t.id === temaValido(id));
  document.documentElement.dataset.tema = tema.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tema.fondo);
  try { localStorage.setItem(CLAVE_RAPIDA, tema.id); } catch { /* no disponible: no pasa nada */ }
}
