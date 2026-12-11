// ============================================================
// Respaldo: exportar e importar todos tus datos, y exportar
// los movimientos a CSV (para abrir en Excel o Numbers).
// ============================================================

import { adaptar } from './datos.js';
import { hoy } from './util.js';
import { describirMovimiento } from './movimientos.js';
import { TIPOS_CUENTA, nombreCuenta } from './cuentas.js';
import { monedaDe } from './monedas.js';
import { valorCuota } from './cuotas.js';

const MARCA = 'presupuesto-plus';
// También acepta respaldos de la versión sencilla, para traer tus datos.
const MARCAS_ACEPTADAS = [MARCA, 'mi-presupuesto'];

/** Texto del archivo de respaldo (JSON). */
export function crearRespaldo(datos) {
  return JSON.stringify({ app: MARCA, exportado: hoy(), ...datos }, null, 2);
}

/** Lee un archivo de respaldo y devuelve datos listos para usar (o lanza un error con explicación). */
export function leerRespaldo(texto) {
  let contenido;
  try {
    contenido = JSON.parse(texto);
  } catch {
    throw new Error('El archivo no es un respaldo válido.');
  }
  if (!contenido || !MARCAS_ACEPTADAS.includes(contenido.app)) {
    throw new Error('Este archivo no es un respaldo de Presupuesto+ ni de Mi Presupuesto.');
  }
  const { app, exportado, ...datos } = contenido;
  const resultado = adaptar(datos);
  for (const lista of ['ingresos', 'fijos', 'categorias', 'movimientos', 'objetivos', 'cuentas']) {
    if (!Array.isArray(resultado[lista])) throw new Error('El respaldo está incompleto o dañado.');
  }
  return resultado;
}

function celda(valor) {
  const texto = String(valor ?? '');
  return /[;"\n\r]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

/** [moneda, monto] de un movimiento en dólares o euros (vacío si fue en pesos). */
function enOtraMoneda(datos, m) {
  const moneda = (id) => monedaDe(datos.cuentas.find((c) => c.id === id));
  let par = null;
  if (m.montoMoneda) par = [m.moneda, m.montoMoneda];
  else if (m.montoDesde) par = [moneda(m.desdeId), m.montoDesde];
  else if (m.montoHacia) par = [moneda(m.haciaId), m.montoHacia];
  return par ? [par[0], String(par[1]).replace('.', ',')] : ['', ''];
}

/** Texto CSV con todos los movimientos, separados por punto y coma. */
export function movimientosACSV(datos) {
  const filas = [['Fecha', 'Tipo', 'Categoría', 'Detalle', 'Monto', 'Cuenta', 'Tipo de cuenta', 'Banco',
    'Cuotas', 'Valor cuota', 'Primera cuota', 'Moneda', 'Monto en moneda']];
  const ordenados = [...datos.movimientos].sort((a, b) => a.fecha.localeCompare(b.fecha));
  for (const m of ordenados) {
    const { tipo, nombre } = describirMovimiento(datos, m);
    // En un traspaso, la cuenta es la de donde sale la plata (la de destino va en la categoría)
    const cuenta = datos.cuentas.find((c) => c.id === (m.cuentaId ?? m.desdeId));
    filas.push([m.fecha, tipo, nombre, m.detalle || '', Math.round(m.monto),
      cuenta ? nombreCuenta(cuenta) : '', cuenta ? TIPOS_CUENTA[cuenta.tipo].nombre : '', cuenta?.banco || '',
      // Compras en cuotas: Monto es el total; aquí van el número de cuotas, su valor y el mes de la primera
      m.cuotas || '', m.cuotas ? valorCuota(m, m.cuotas) : '', m.primerMes || '',
      // Monto siempre va en pesos; si fue en dólares o euros, aquí va el monto original (con coma decimal)
      ...enOtraMoneda(datos, m)]);
  }
  // El carácter inicial (BOM) hace que Excel muestre bien los tildes y la ñ.
  return '﻿' + filas.map((f) => f.map(celda).join(';')).join('\r\n') + '\r\n';
}

function esIPhone() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/**
 * Entrega un archivo a la persona.
 * En iPhone abre el menú "Compartir" (desde ahí: "Guardar en Archivos").
 * En el computador lo descarga.
 */
export async function entregarArchivo(nombre, contenido, tipo, { abrirDirecto = false } = {}) {
  // contenido: texto (respaldo, CSV, calendario) o bytes (Excel)
  // abrirDirecto: no usar el menú Compartir (el calendario lo abre Safari con "Agregar todo")
  const archivo = new File([contenido], nombre, { type: tipo });
  if (!abrirDirecto && esIPhone() && navigator.canShare && navigator.canShare({ files: [archivo] })) {
    try {
      await navigator.share({ files: [archivo], title: nombre });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return; // la persona cerró el menú
    }
  }
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(archivo);
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 10000);
}
