// ============================================================
// Alarmas de vencimiento de tarjetas (débito y crédito).
//
// Cada tarjeta puede guardar su vencimiento: el mes y año impresos
// en el plástico (ej: 01/27 = enero 2027). La tarjeta vale hasta el
// último día de ese mes.
//
// Avisos: 1 mes, 15 días y 5 días antes.
// - Dentro de la app: un aviso en el Resumen desde 1 mes antes.
// - En el Calendario del iPhone: la app crea un archivo de calendario
//   (.ics) con un recordatorio para cada aviso, que suena aunque la
//   app esté cerrada. (Una app web no puede enviar notificaciones
//   sola sin un servidor; el calendario sí.)
// ============================================================

import { nombreCuenta, cuentasActivas } from './cuentas.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const dos = (n) => String(n).padStart(2, '0');
const aFecha = (d) => `${d.getUTCFullYear()}-${dos(d.getUTCMonth() + 1)}-${dos(d.getUTCDate())}`;
const deFecha = (f) => { const [a, m, d] = f.split('-').map(Number); return new Date(Date.UTC(a, m - 1, d)); };

/** Tarjetas que tienen plástico (y por lo tanto vencimiento). */
export const TIENE_VENCIMIENTO = ['debito', 'credito'];

/** 'AAAA-MM' → último día de ese mes: '2027-02' → '2027-02-28' */
export function fechaVencimiento(vence) {
  const [a, m] = vence.split('-').map(Number);
  return aFecha(new Date(Date.UTC(a, m, 0)));
}

/** '2027-01' → '01/27' (como viene impreso en la tarjeta) */
export const venceCorto = (vence) => `${vence.slice(5, 7)}/${vence.slice(2, 4)}`;

/** '2027-01-31' → '31 de enero de 2027' */
export const fechaLarga = (fecha) => {
  const [a, m, d] = fecha.split('-').map(Number);
  return `${d} de ${MESES[m - 1]} de ${a}`;
};

/** Días entre dos fechas 'AAAA-MM-DD' (positivo si `hasta` es después). */
export function diasEntre(desde, hasta) {
  return Math.round((deFecha(hasta) - deFecha(desde)) / 86400000);
}

/** Fechas de los tres avisos: 1 mes antes (mismo día del mes anterior, o su último día), 15 y 5 días antes. */
export function fechasDeAviso(fechaVence) {
  const d = deFecha(fechaVence);
  const ultimoDelMesAnterior = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0)).getUTCDate();
  const unMes = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, Math.min(d.getUTCDate(), ultimoDelMesAnterior)));
  const menos = (dias) => aFecha(new Date(d.getTime() - dias * 86400000));
  return [
    { cuando: '1 mes', fecha: aFecha(unMes) },
    { cuando: '15 días', fecha: menos(15) },
    { cuando: '5 días', fecha: menos(5) },
  ];
}

/**
 * Tarjetas que vencen dentro de un mes (o que ya vencieron y no se ha cambiado la fecha).
 * [{ cuenta, fechaVence, dias, vencida }] — de la que vence antes a la que vence después.
 */
export function avisosVencimiento(datos, fechaHoy) {
  return cuentasActivas(datos)
    .filter((c) => TIENE_VENCIMIENTO.includes(c.tipo) && c.vence)
    .map((cuenta) => {
      const fechaVence = fechaVencimiento(cuenta.vence);
      const dias = diasEntre(fechaHoy, fechaVence);
      return { cuenta, fechaVence, dias, vencida: dias < 0, primerAviso: fechasDeAviso(fechaVence)[0].fecha };
    })
    .filter((a) => fechaHoy >= a.primerAviso)
    .sort((a, b) => a.dias - b.dias);
}

/** Texto del aviso: "vence en 12 días", "vence mañana", "venció hace 3 días"… */
export function textoPlazo(dias) {
  if (dias < -1) return `venció hace ${-dias} días`;
  if (dias === -1) return 'venció ayer';
  if (dias === 0) return 'vence hoy';
  if (dias === 1) return 'vence mañana';
  return `vence en ${dias} días`;
}

// ---------- Archivo de calendario (.ics) ----------

/** Texto seguro para un archivo de calendario. */
const textoIcs = (t) => String(t).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/**
 * Archivo de calendario con un recordatorio (a las 9:00) para cada aviso que aún no pasa.
 * Lanza un error si no hay ninguno (ninguna tarjeta con vencimiento, o ya pasaron todos).
 */
export function calendarioVencimientos(datos, fechaHoy, ahora = new Date()) {
  const sello = ahora.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const eventos = [];
  for (const cuenta of cuentasActivas(datos).filter((c) => TIENE_VENCIMIENTO.includes(c.tipo) && c.vence)) {
    const fechaVence = fechaVencimiento(cuenta.vence);
    const nombre = nombreCuenta(cuenta);
    fechasDeAviso(fechaVence).forEach((aviso, i) => {
      if (aviso.fecha < fechaHoy) return;
      const inicio = aviso.fecha.replace(/-/g, '');
      const fin = aFecha(new Date(deFecha(aviso.fecha).getTime() + 86400000)).replace(/-/g, '');
      const titulo = `Tu tarjeta ${nombre} vence en ${aviso.cuando}`;
      eventos.push([
        'BEGIN:VEVENT',
        // Identificador del recordatorio: si vuelves a importar el archivo, el calendario lo reconoce
        `UID:${cuenta.id}-${cuenta.vence}-${i + 1}@presupuesto-plus`,
        `DTSTAMP:${sello}`,
        `DTSTART;VALUE=DATE:${inicio}`,
        `DTEND;VALUE=DATE:${fin}`,
        `SUMMARY:${textoIcs(titulo)}`,
        `DESCRIPTION:${textoIcs(`Vence el ${fechaLarga(fechaVence)}. Pide la renovación a tu banco. (Recordatorio de Presupuesto+)`)}`,
        'TRANSP:TRANSPARENT',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${textoIcs(titulo)}`,
        'TRIGGER:PT9H', // ese mismo día a las 9:00
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n'));
    });
  }
  if (!eventos.length) {
    throw new Error('No hay recordatorios por crear. Anota el vencimiento (mes y año) de tus tarjetas en Ajustes › Cuentas y tarjetas.');
  }
  return { texto: ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Presupuesto+//Vencimientos//ES', 'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH', ...eventos, 'END:VCALENDAR', ''].join('\r\n'), cantidad: eventos.length };
}
