// ============================================================
// Datos: guarda y lee todo lo que ingresas, SOLO en este teléfono.
//
// Los datos viven en el almacenamiento del navegador, separados de
// los archivos de la app. Por eso, al actualizar la app tus datos
// no se tocan. Cada copia de datos lleva un número de "versión":
// si en el futuro cambia la forma de guardar, la función `adaptar`
// convierte los datos antiguos al formato nuevo, sin borrarlos.
// ============================================================

const CLAVE = 'presupuestoPlus.datos';
export const VERSION_DATOS = 1;

/**
 * Forma de los datos (versión 1):
 *
 * mesInicio   'AAAA-MM' — primer mes desde el que se cuenta el ahorro.
 * ingresos    ingresos esperados   [{ id, nombre, desde, hasta, valores, ajustes }]
 * fijos       gastos fijos         [{ id, nombre, desde, hasta, valores, ajustes }]  (valores incluyen "dia")
 * categorias  categorías variables [{ id, nombre, desde, hasta, valores, ajustes }]
 * metaAhorro  { valores, ajustes }
 *   - valores: [{ desde:'AAAA-MM', monto, dia? }]  cambios que rigen desde ese mes en adelante
 *   - ajustes: { 'AAAA-MM': { monto, dia? } }      cambio solo para ese mes
 *   - desde / hasta: mes en que el ítem empieza / deja de existir (hasta = null si sigue vigente)
 * movimientos [{ id, creado, tipo:'gasto'|'ingreso'|'traspaso', fecha:'AAAA-MM-DD', monto, detalle,
 *                categoriaId | fijoId | ingresoId (o null si es "Otro ingreso"),
 *                cuentaId (opcional: con qué cuenta o tarjeta se pagó o dónde llegó),
 *                desdeId, haciaId (solo traspasos: de qué cuenta sale y a cuál llega),
 *                moneda, montoMoneda, tasa, montoDesde, montoHacia (en dólares o euros; monto va en pesos, ver monedas.js),
 *                cuotas, primerMes:'AAAA-MM' (solo compras en cuotas; monto = total a pagar) }]
 * cuentas     [{ id, nombre, tipo:'debito'|'credito'|'efectivo'|'ahorro', banco, ultimos4,
 *                (también 'deuda' | 'porCobrar': deudas y lo que te deben, ver cuentas.js)
 *                diaCorte, diaPago, cupo (solo crédito), cuotaMensual, diaPago (deuda, opcionales), archivada,
 *                moneda ('USD' | 'EUR'; si no está, pesos),
 *                vence ('AAAA-MM', opcional: vencimiento impreso en tarjetas de débito y crédito),
 *                saldoInicial, fechaSaldo, momentoSaldo (opcional: saldo anotado y cuándo;
 *                en crédito es negativo = lo usado) }]
 * objetivos   [{ id, nombre, meta, inicial, fechaLimite:'AAAA-MM', porcentaje }]
 * tema        'claro' | 'oscuro' — colores elegidos (si viene otro, por ejemplo 'pastel' de Mi Presupuesto, queda 'claro')
 */
export function datosVacios() {
  return {
    version: VERSION_DATOS,
    mesInicio: null,
    ingresos: [],
    fijos: [],
    categorias: [],
    metaAhorro: { valores: [], ajustes: {} },
    movimientos: [],
    cuentas: [],
    monedas: {},   // valor del dólar y del euro: { USD: { valor, fecha, fuente }, EUR: {...} }
    objetivos: [
      { id: 'emergencia', nombre: 'Fondo de emergencia', meta: 0, inicial: 0, fechaLimite: null, porcentaje: 0 },
      { id: 'viaje', nombre: 'Viaje', meta: 0, inicial: 0, fechaLimite: null, porcentaje: 0 },
      { id: 'compra', nombre: 'Compra grande', meta: 0, inicial: 0, fechaLimite: null, porcentaje: 0 },
    ],
    tema: 'claro',
  };
}

/** Convierte datos de versiones antiguas al formato actual. */
export function adaptar(datos) {
  if (!datos || typeof datos !== 'object') throw new Error('El archivo no contiene datos válidos.');
  const base = datosVacios();
  const resultado = { ...base, ...datos };
  // (Aquí se agregarán pasos como: if (resultado.version === 1) { ...; resultado.version = 2; })
  if (resultado.version > VERSION_DATOS) {
    throw new Error('Estos datos son de una versión más nueva de la app. Actualiza la app primero.');
  }
  resultado.version = VERSION_DATOS;
  if (!['claro', 'oscuro'].includes(resultado.tema)) resultado.tema = 'claro';
  return resultado;
}

let datos = null;
let puedeGuardar = true;

/** Lee los datos guardados (o crea datos vacíos la primera vez). */
export function cargar() {
  try {
    const texto = localStorage.getItem(CLAVE);
    datos = texto ? adaptar(JSON.parse(texto)) : datosVacios();
  } catch (error) {
    console.error(error);
    puedeGuardar = false;
    datos = datosVacios();
  }
  return datos;
}

/** Devuelve los datos en memoria. */
export function obtener() {
  return datos ?? cargar();
}

/** Guarda los datos en el teléfono. Devuelve true si funcionó. */
export function guardar() {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(datos));
    puedeGuardar = true;
    return true;
  } catch (error) {
    console.error(error);
    puedeGuardar = false;
    return false;
  }
}

/** Reemplaza todos los datos (al importar un respaldo) y los guarda. */
export function reemplazar(nuevos) {
  datos = adaptar(nuevos);
  return guardar();
}

export function sePuedeGuardar() {
  return puedeGuardar;
}

/** Pide al navegador que no borre los datos aunque falte espacio. */
export async function pedirAlmacenamientoPersistente() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      return await navigator.storage.persist();
    }
  } catch { /* no disponible: no pasa nada */ }
  return false;
}
