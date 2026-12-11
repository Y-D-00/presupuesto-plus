// ============================================================
// Pantalla Ajustes: el plan de cada mes y el respaldo de datos.
// ============================================================

import { obtener, guardar, reemplazar } from '../datos.js';
import {
  planDelMes, agregarItem, cambiarDesde, cambiarSoloMes, quitarCambioMes,
  eliminarDesde, movimientosDelItem, cambiarMeta, valorEnMes,
} from '../plan.js';
import { crearRespaldo, leerRespaldo, movimientosACSV, entregarArchivo } from '../respaldo.js';
import {
  estado, selectorMes, avisar, abrirHoja, errorHoja, redibujar,
  campoTexto, campoMonto, campoDia,
} from '../ui.js';
import { pesos, nombreMes, leerMonto, escapar, hoy, mesDe } from '../util.js';
import { TEMAS, aplicarTema, temaValido } from '../tema.js';
import {
  TIPOS_CUENTA, ORDEN_TIPOS, nombreCuenta, agregarCuenta, actualizarCuenta, quitarCuenta,
  reactivarCuenta, movimientosDeCuenta, estadoCuenta, esDeuda, agregarDeuda, ordenCuentas, cuentasActivas,
} from '../cuentas.js';

export const VERSION_APP = '1.5';

const SECCIONES = {
  ingresos: {
    titulo: 'Ingresos esperados', singular: 'ingreso', color: 'durazno',
    etiquetaMonto: 'Monto esperado', vacio: 'Aún no agregas ingresos.',
    eliminado: 'Ingreso eliminado',
  },
  fijos: {
    titulo: 'Gastos fijos', singular: 'gasto fijo', color: 'lila',
    etiquetaMonto: 'Monto', vacio: 'Aún no agregas gastos fijos.', conDia: true,
    eliminado: 'Gasto fijo eliminado',
  },
  categorias: {
    titulo: 'Categorías y presupuestos', singular: 'categoría', color: 'verde',
    etiquetaMonto: 'Presupuesto del mes', vacio: 'Aún no agregas categorías.',
    eliminado: 'Categoría eliminada',
  },
};

// ---------- Dibujo ----------

function detalleCuenta(c) {
  return [
    TIPOS_CUENTA[c.tipo].nombre,
    c.banco ? escapar(c.banco) : '',
    c.tipo === 'credito' ? `Corte día ${c.diaCorte} · Pago día ${c.diaPago}` : '',
    c.tipo === 'deuda' && c.cuotaMensual ? `Cuota ${pesos(c.cuotaMensual)}${c.diaPago ? ` el día ${c.diaPago}` : ''}` : '',
  ].filter(Boolean).join(' · ');
}

/** Lo que se muestra a la derecha: el saldo (o el disponible de una tarjeta). */
function cifraCuenta(c) {
  const e = estadoCuenta(obtener(), c, hoy());
  if (e.saldo === null) return '<span class="suave chica">Sin saldo</span>';
  if (c.tipo === 'deuda') return `<span class="monto-fila"><small class="suave">Debes</small> ${pesos(e.debes)}</span>`;
  if (c.tipo === 'porCobrar') return `<span class="monto-fila"><small class="suave">Te deben</small> ${pesos(e.teDeben)}</span>`;
  if (c.tipo === 'credito') {
    return e.disponible === null
      ? `<span class="monto-fila"><small class="suave">Usado</small> ${pesos(e.usado)}</span>`
      : `<span class="monto-fila"><small class="suave">Disp.</small> ${pesos(e.disponible)}</span>`;
  }
  return `<span class="monto-fila">${pesos(e.saldo)}</span>`;
}

function filaCuenta(c) {
  return `
    <li>
      <button type="button" class="fila-boton" data-accion="editar-cuenta" data-id="${c.id}">
        <span>
          <strong>${escapar(nombreCuenta(c))}</strong>
          <small>${detalleCuenta(c)}</small>
        </span>
        ${c.archivada ? '' : cifraCuenta(c)}
      </button>
    </li>`;
}

function seccionCuentas(datos) {
  const orden = (a, b) => ORDEN_TIPOS.indexOf(a.tipo) - ORDEN_TIPOS.indexOf(b.tipo)
    || a.nombre.localeCompare(b.nombre, 'es');
  const normales = datos.cuentas.filter((c) => !esDeuda(c));
  const activas = normales.filter((c) => !c.archivada).sort(orden);
  const archivadas = normales.filter((c) => c.archivada).sort(orden);
  return `
    <section class="tarjeta">
      <h2>Cuentas y tarjetas</h2>
      <p class="nota sin-margen">Valen para todos los meses. Al registrar un gasto o ingreso eliges con cuál fue.
        Anota el saldo de hoy de cada una y la app lo irá actualizando.</p>
      ${activas.length
        ? `<ul class="lista">${activas.map(filaCuenta).join('')}</ul>`
        : '<p class="suave">Aún no agregas cuentas. Agrega tus tarjetas de débito y crédito, tu efectivo y tus ahorros.</p>'}
      ${archivadas.length ? `
        <details class="archivadas">
          <summary>Archivadas (${archivadas.length})</summary>
          <ul class="lista">${archivadas.map(filaCuenta).join('')}</ul>
        </details>` : ''}
      <button type="button" class="boton chico secundario" data-accion="agregar-cuenta">+ Agregar cuenta o tarjeta</button>
    </section>`;
}

function seccionDeudas(datos) {
  const deudas = datos.cuentas.filter(esDeuda);
  const activas = deudas.filter((c) => !c.archivada).sort(ordenCuentas);
  const archivadas = deudas.filter((c) => c.archivada).sort(ordenCuentas);
  return `
    <section class="tarjeta">
      <h2>Deudas y lo que te deben</h2>
      <p class="nota sin-margen">Créditos, préstamos y plata que te deben. Para pagar una cuota o anotar que te pagaron,
        usa Agregar › Traspaso (o los botones de Resumen › Cuentas).</p>
      ${activas.length
        ? `<ul class="lista">${activas.map(filaCuenta).join('')}</ul>`
        : '<p class="suave">Aún no anotas deudas ni plata que te deban.</p>'}
      ${archivadas.length ? `
        <details class="archivadas">
          <summary>Archivadas (${archivadas.length})</summary>
          <ul class="lista">${archivadas.map(filaCuenta).join('')}</ul>
        </details>` : ''}
      <div class="botones-fila">
        <button type="button" class="boton chico secundario" data-accion="agregar-deuda" data-tipo="deuda">+ Deuda</button>
        <button type="button" class="boton chico secundario" data-accion="agregar-deuda" data-tipo="porCobrar">+ Me deben</button>
      </div>
    </section>`;
}

function seccion(tipo, items) {
  const s = SECCIONES[tipo];
  const total = items.reduce((suma, i) => suma + i.monto, 0);
  const filas = items.length
    ? `<ul class="lista">${items.map((i) => `
        <li>
          <button type="button" class="fila-boton" data-accion="editar" data-tipo="${tipo}" data-id="${i.id}">
            <span>
              <strong>${escapar(i.nombre)}</strong>
              ${s.conDia || i.soloEsteMes ? `<small>${[
                s.conDia ? `Día ${i.dia}` : '',
                i.soloEsteMes ? '<em>Cambiado solo este mes</em>' : '',
              ].filter(Boolean).join(' · ')}</small>` : ''}
            </span>
            <span class="monto-fila">${pesos(i.monto)}</span>
          </button>
        </li>`).join('')}
      </ul>`
    : `<p class="suave">${s.vacio}</p>`;

  return `
    <section class="tarjeta ${s.color}">
      <div class="fila"><h2>${s.titulo}</h2>${items.length ? `<strong>${pesos(total)}</strong>` : ''}</div>
      ${filas}
      <button type="button" class="boton chico secundario" data-accion="agregar" data-tipo="${tipo}">+ Agregar ${s.singular}</button>
    </section>`;
}

export function dibujarAjustes() {
  const datos = obtener();
  const plan = planDelMes(datos, estado.mes);
  const mes = nombreMes(estado.mes);

  return `
    <p class="suave intro">Este es tu plan para <strong>${mes}</strong>. Usa las flechas para ver o cambiar otro mes.</p>
    ${selectorMes()}
    ${seccion('ingresos', plan.ingresos)}
    ${seccion('fijos', plan.fijos)}
    ${seccion('categorias', plan.categorias)}

    <section class="tarjeta rosado">
      <div class="fila"><h2>Meta de ahorro mensual</h2><strong>${pesos(plan.metaAhorro)}</strong></div>
      ${plan.metaSoloEsteMes ? '<p class="suave"><em>Cambiada solo este mes</em></p>' : ''}
      <button type="button" class="boton chico secundario" data-accion="meta">Cambiar meta</button>
    </section>

    <section class="tarjeta">
      <h2>Mes de inicio del ahorro</h2>
      <p class="suave">El ahorro confirmado se suma desde este mes.</p>
      <div class="fila">
        <strong>${datos.mesInicio ? nombreMes(datos.mesInicio) : 'Se fija al guardar tu primer dato'}</strong>
        ${datos.mesInicio ? '<button type="button" class="boton chico secundario" data-accion="mes-inicio">Cambiar</button>' : ''}
      </div>
    </section>

    ${seccionCuentas(datos)}
    ${seccionDeudas(datos)}

    <section class="tarjeta">
      <h2>Apariencia</h2>
      <p class="suave">Elige los colores de la app.</p>
      <div class="temas" role="group" aria-label="Tema de colores">
        ${TEMAS.map((t) => `
          <button type="button" class="tema-opcion" data-accion="tema" data-tema="${t.id}"
                  aria-pressed="${temaValido(datos.tema) === t.id}">
            <span class="tema-muestra" style="background:${t.fondo}" aria-hidden="true">
              ${t.muestras.map((c) => `<i style="background:${c}"></i>`).join('')}
            </span>
            <span>${t.nombre}</span>
          </button>`).join('')}
      </div>
    </section>

    <section class="tarjeta">
      <h2>Respaldo de datos</h2>
      <p class="suave">Tus datos están solo en este teléfono. Guarda un respaldo de vez en cuando
        (por ejemplo en Archivos o iCloud Drive) por si cambias o pierdes el teléfono.</p>
      <div class="botones-columna">
        <button type="button" class="boton ancho lila" data-accion="exportar">Exportar respaldo</button>
        <button type="button" class="boton ancho secundario" data-accion="importar">Importar respaldo</button>
        <button type="button" class="boton ancho verde" data-accion="csv">Exportar movimientos (CSV)</button>
      </div>
    </section>

    <p class="suave pie">Presupuesto+ · versión ${VERSION_APP}<br>Tus datos se guardan solo en este teléfono.</p>`;
}

// ---------- Acciones ----------

function guardarYAvisar(texto) {
  if (guardar()) avisar(texto);
  else avisar('No se pudo guardar. Revisa el espacio del teléfono.');
  redibujar();
}

/** Lee y revisa los campos del formulario. Devuelve null si hay un error. */
function leerFormulario(form, tipo, idActual) {
  const s = SECCIONES[tipo];
  const nombre = form.nombre.value.trim();
  if (!nombre) { errorHoja('Escribe un nombre.'); return null; }

  const datos = obtener();
  const repetido = datos[tipo].some((i) => i.id !== idActual
    && i.nombre.toLowerCase() === nombre.toLowerCase() && valorEnMes(i, estado.mes));
  if (repetido) { errorHoja(`Ya existe un ${s.singular} llamado "${nombre}".`); return null; }

  const valores = { nombre, monto: leerMonto(form.monto.value) };
  if (s.conDia) {
    const dia = Number(form.dia.value);
    if (!Number.isInteger(dia) || dia < 1 || dia > 31) { errorHoja('El día de pago debe ser un número entre 1 y 31.'); return null; }
    valores.dia = dia;
  }
  return valores;
}

function hojaAgregar(tipo) {
  const s = SECCIONES[tipo];
  const mes = nombreMes(estado.mes);
  abrirHoja({
    titulo: `Agregar ${s.singular}`,
    cuerpo: `
      ${campoTexto('nombre', 'Nombre')}
      ${campoMonto('monto', s.etiquetaMonto)}
      ${s.conDia ? campoDia('dia', 'Día de pago') : ''}
      <p class="suave">Se aplicará desde ${mes} en adelante.</p>`,
    botones: [{ texto: 'Agregar', accion: 'agregar' }],
  }, (accion, form) => {
    const valores = leerFormulario(form, tipo, null);
    if (!valores) return false;
    agregarItem(obtener(), tipo, valores, estado.mes);
    guardarYAvisar(`"${valores.nombre}" agregado.`);
    return true;
  });
}

function hojaEditar(tipo, id) {
  const s = SECCIONES[tipo];
  const datos = obtener();
  const item = datos[tipo].find((i) => i.id === id);
  const valor = valorEnMes(item, estado.mes);
  const mes = nombreMes(estado.mes);

  const botones = [
    { texto: `Guardar desde ${mes} en adelante`, accion: 'desde' },
    { texto: `Guardar solo para ${mes}`, accion: 'solo', clase: 'lila' },
  ];
  if (valor.soloEsteMes) botones.push({ texto: 'Volver al monto general', accion: 'quitar', clase: 'secundario' });
  botones.push({ texto: `Eliminar desde ${mes}`, accion: 'eliminar', clase: 'peligro' });

  abrirHoja({
    titulo: `Editar ${s.singular}`,
    cuerpo: `
      ${campoTexto('nombre', 'Nombre', item.nombre)}
      ${campoMonto('monto', s.etiquetaMonto, valor.monto)}
      ${s.conDia ? campoDia('dia', 'Día de pago', valor.dia) : ''}
      <p class="suave">Si cambias el nombre, cambia en todos los meses.</p>`,
    botones,
  }, (accion, form) => {
    if (accion === 'eliminar') {
      const usados = movimientosDelItem(datos, tipo, id, estado.mes);
      let pregunta = `¿Eliminar "${item.nombre}" desde ${mes}? Los meses anteriores no cambian.`;
      if (usados) pregunta += `\n\nTiene ${usados} movimiento(s) desde ese mes: se conservan, pero aparecerán como "${s.eliminado}".`;
      if (!window.confirm(pregunta)) return false;
      eliminarDesde(datos, tipo, id, estado.mes);
      guardarYAvisar(`"${item.nombre}" eliminado desde ${mes}.`);
      return true;
    }
    if (accion === 'quitar') {
      quitarCambioMes(item, estado.mes);
      guardarYAvisar('Se volvió al monto general.');
      return true;
    }
    const valores = leerFormulario(form, tipo, id);
    if (!valores) return false;
    const { nombre, ...montos } = valores;
    item.nombre = nombre;
    if (accion === 'solo') cambiarSoloMes(item, montos, estado.mes);
    else cambiarDesde(item, montos, estado.mes);
    guardarYAvisar(accion === 'solo' ? `Cambio guardado solo para ${mes}.` : `Cambio guardado desde ${mes}.`);
    return true;
  });
}

function hojaMeta() {
  const datos = obtener();
  const plan = planDelMes(datos, estado.mes);
  const mes = nombreMes(estado.mes);
  const botones = [
    { texto: `Guardar desde ${mes} en adelante`, accion: 'desde' },
    { texto: `Guardar solo para ${mes}`, accion: 'solo', clase: 'lila' },
  ];
  if (plan.metaSoloEsteMes) botones.push({ texto: 'Volver a la meta general', accion: 'quitar', clase: 'secundario' });

  abrirHoja({
    titulo: 'Meta de ahorro mensual',
    cuerpo: `${campoMonto('monto', '¿Cuánto quieres ahorrar al mes?', plan.metaAhorro)}
      <p class="suave">Es una referencia para comparar con tu ahorro; no cambia cuánto puedes gastar.</p>`,
    botones,
  }, (accion, form) => {
    if (accion === 'quitar') {
      quitarCambioMes(datos.metaAhorro, estado.mes);
      guardarYAvisar('Se volvió a la meta general.');
      return true;
    }
    cambiarMeta(datos, leerMonto(form.monto.value), estado.mes, accion === 'solo');
    guardarYAvisar('Meta de ahorro guardada.');
    return true;
  });
}

function hojaMesInicio() {
  const datos = obtener();
  abrirHoja({
    titulo: 'Mes de inicio del ahorro',
    cuerpo: `
      <div class="campo">
        <label for="campo-inicio">Mes</label>
        <input id="campo-inicio" name="inicio" type="month" value="${datos.mesInicio}" max="${mesDe(hoy())}">
      </div>
      <p class="suave">El ahorro de cada mes terminado, desde este mes, se suma a tu ahorro confirmado.</p>`,
    botones: [{ texto: 'Guardar', accion: 'guardar' }],
  }, (accion, form) => {
    const valor = form.inicio.value;
    if (!/^\d{4}-\d{2}$/.test(valor)) { errorHoja('Elige un mes.'); return false; }
    if (valor > mesDe(hoy())) { errorHoja('El mes de inicio no puede ser futuro.'); return false; }
    datos.mesInicio = valor;
    guardarYAvisar(`Mes de inicio: ${nombreMes(valor)}.`);
    return true;
  });
}

// ---------- Cuentas y tarjetas ----------

function formularioCuenta(c = {}) {
  const tipo = c.tipo || 'debito';
  // Saldo de hoy (ya actualizado con los movimientos). En crédito: lo usado.
  const e = c.id ? estadoCuenta(obtener(), c, hoy()) : { saldo: null };
  const tieneSaldo = e.saldo !== null;
  const saldo = tieneSaldo && tipo !== 'credito' ? e.saldo : 0;
  const usado = tieneSaldo && tipo === 'credito' ? e.usado : 0;
  const bancos = [...new Set(obtener().cuentas.map((x) => x.banco).filter(Boolean))].sort();
  return `
    ${campoTexto('nombre', 'Nombre', c.nombre || '', 'placeholder="Ej: Visa, Cuenta RUT, Billetera"')}
    <div class="campo">
      <label>Tipo</label>
      <div class="grupo-chips" role="radiogroup" aria-label="Tipo de cuenta">
        ${ORDEN_TIPOS.map((t) => `
          <label class="chip gris">
            <input type="radio" name="tipoCuenta" value="${t}" ${t === tipo ? 'checked' : ''}>
            <span>${TIPOS_CUENTA[t].nombre}</span>
          </label>`).join('')}
      </div>
    </div>
    <div class="solo-banco" ${tipo === 'efectivo' ? 'hidden' : ''}>
      ${campoTexto('banco', 'Banco <span class="suave">(opcional)</span>', c.banco || '', 'list="lista-bancos" placeholder="Ej: Banco Estado"')}
      <datalist id="lista-bancos">${bancos.map((b) => `<option value="${escapar(b)}">`).join('')}</datalist>
      ${campoTexto('ultimos4', 'Últimos 4 dígitos <span class="suave">(opcional)</span>', c.ultimos4 || '',
        'inputmode="numeric" maxlength="4" placeholder="Ej: 1234"')}
      <p class="suave chica">Sirven para distinguir dos tarjetas del mismo banco. Nunca escribas el número completo.</p>
    </div>
    <div class="solo-saldo" ${tipo === 'credito' ? 'hidden' : ''}>
      ${campoMonto('saldoHoy', 'Saldo hoy <span class="suave">(opcional)</span>', saldo, tieneSaldo && tipo !== 'credito')}
      <p class="suave chica">Lo que tienes hoy en esta cuenta. Desde ahora la app lo actualiza con cada gasto, ingreso y traspaso.</p>
    </div>
    <div class="solo-credito" ${tipo === 'credito' ? '' : 'hidden'}>
      <div class="dos-columnas">
        ${campoMonto('cupo', 'Cupo total', c.cupo || 0)}
        ${campoMonto('usadoHoy', 'Usado hoy', usado, tieneSaldo && tipo === 'credito')}
      </div>
      <p class="suave chica">"Usado hoy" es lo que debes hoy en la tarjeta (facturado y por facturar). Así la app calcula tu cupo disponible.</p>
      <div class="dos-columnas">
        ${campoDia('diaCorte', 'Día de corte', c.diaCorte || '')}
        ${campoDia('diaPago', 'Día de pago', c.diaPago || '')}
      </div>
      <p class="suave chica">El corte (facturación) define en qué mes se cobra cada compra o cuota. El pago es el día de vencimiento del estado de cuenta.</p>
    </div>`;
}

/** Muestra u oculta los campos según el tipo elegido. */
function conectarFormularioCuenta() {
  const form = document.querySelector('#hoja form');
  form.addEventListener('change', (evento) => {
    if (evento.target.name !== 'tipoCuenta') return;
    const tipo = evento.target.value;
    form.querySelector('.solo-banco').hidden = tipo === 'efectivo';
    form.querySelector('.solo-credito').hidden = tipo !== 'credito';
    form.querySelector('.solo-saldo').hidden = tipo === 'credito';
  });
  form.addEventListener('input', () => { form.querySelector('.hoja-error').textContent = ''; });
  // Se recuerda el saldo mostrado: si no se cambia, no se vuelve a anotar.
  for (const campo of [form.saldoHoy, form.usadoHoy]) campo.dataset.original = campo.value;
}

/**
 * Saldo escrito en el formulario: número, null (vacío = sin saldo) o undefined (no se tocó).
 * Si cambió el tipo de cuenta, se lee siempre.
 */
function leerSaldo(campo, tipoCambio) {
  const texto = campo.value.trim();
  if (!tipoCambio && texto === campo.dataset.original) return undefined;
  if (!texto) return null;
  const numero = leerMonto(texto);
  return texto.startsWith('-') ? -numero : numero;
}

function leerFormularioCuenta(form, tipoAnterior) {
  const tipo = form.querySelector('[name=tipoCuenta]:checked')?.value;
  const tipoCambio = tipoAnterior !== undefined && tipo !== tipoAnterior;
  return {
    nombre: form.nombre.value,
    tipo,
    banco: form.banco.value,
    ultimos4: form.ultimos4.value,
    diaCorte: form.diaCorte.value,
    diaPago: form.diaPago.value,
    cupo: leerMonto(form.cupo.value),
    saldoHoy: leerSaldo(tipo === 'credito' ? form.usadoHoy : form.saldoHoy, tipoCambio),
  };
}

// ---------- Deudas y lo que te deben ----------

const TEXTOS_DEUDA = {
  deuda: {
    titulo: 'Deuda', ejemplo: 'Ej: Crédito de consumo, Préstamo de Ana', quien: '¿Con quién? <span class="suave">(banco o persona, opcional)</span>',
    monto: '¿Cuánto debes en total hoy?', ayudaMonto: 'Todo lo que te falta pagar, con intereses (por ejemplo, 36 cuotas de $100.000 = $3.600.000).',
    nuevo: 'Es un préstamo que recibí ahora', cuenta: '¿A qué cuenta llegó la plata?', recibido: '¿Cuánto te prestaron?',
  },
  porCobrar: {
    titulo: 'Lo que te deben', ejemplo: 'Ej: Préstamo a Juan, Pago de un cliente', quien: '¿Quién? <span class="suave">(opcional)</span>',
    monto: '¿Cuánto te deben hoy?', ayudaMonto: '',
    nuevo: 'Le presté plata ahora', cuenta: '¿De qué cuenta salió la plata?', recibido: '¿Cuánto prestaste?',
  },
};

function formularioDeuda(c, tipo) {
  const t = TEXTOS_DEUDA[tipo];
  const e = c.id ? estadoCuenta(obtener(), c, hoy()) : { saldo: null };
  const monto = e.saldo === null ? 0 : (tipo === 'deuda' ? e.debes : e.teDeben);
  const cuentas = cuentasActivas(obtener()).filter((x) => !esDeuda(x)).sort(ordenCuentas);
  return `
    <input type="hidden" name="tipoCuenta" value="${tipo}">
    ${campoTexto('nombre', 'Nombre', c.nombre || '', `placeholder="${t.ejemplo}"`)}
    ${campoTexto('banco', t.quien, c.banco || '')}
    ${campoMonto('saldoHoy', t.monto, monto, e.saldo !== null)}
    ${t.ayudaMonto ? `<p class="suave chica">${t.ayudaMonto}</p>` : ''}
    ${tipo === 'deuda' ? `
      <div class="dos-columnas">
        ${campoMonto('cuotaMensual', 'Cuota mensual <span class="suave">(opcional)</span>', c.cuotaMensual || 0)}
        ${campoDia('diaPago', 'Día de pago <span class="suave">(opcional)</span>', c.diaPago || '')}
      </div>` : ''}
    ${c.id || !cuentas.length ? '' : `
      <label class="casilla"><input type="checkbox" name="esNuevo"> ${t.nuevo}</label>
      <div class="solo-prestamo" hidden>
        <div class="campo">
          <label>${t.cuenta}</label>
          <div class="grupo-chips">
            ${cuentas.map((x) => `
              <label class="chip gris chip-cuenta">
                <input type="radio" name="cuentaPrestamo" value="${x.id}">
                <span>${escapar(nombreCuenta(x))}<small>${TIPOS_CUENTA[x.tipo].nombre}</small></span>
              </label>`).join('')}
          </div>
        </div>
        ${campoMonto('montoPrestamo', t.recibido)}
        <p class="suave chica">${tipo === 'deuda'
          ? 'La app sumará esa plata al saldo de la cuenta (no es un ingreso: es prestado).'
          : 'La app restará esa plata del saldo de la cuenta (no es un gasto: te la van a devolver).'}</p>
      </div>`}`;
}

function conectarFormularioDeuda() {
  const form = document.querySelector('#hoja form');
  form.addEventListener('input', () => { form.querySelector('.hoja-error').textContent = ''; });
  form.addEventListener('change', (evento) => {
    if (evento.target.name === 'esNuevo') form.querySelector('.solo-prestamo').hidden = !evento.target.checked;
  });
  form.saldoHoy.dataset.original = form.saldoHoy.value;
}

function leerFormularioDeuda(form) {
  const campos = {
    nombre: form.nombre.value,
    tipo: form.tipoCuenta.value,
    banco: form.banco.value,
    cuotaMensual: form.cuotaMensual ? leerMonto(form.cuotaMensual.value) : 0,
    diaPago: form.diaPago ? form.diaPago.value : '',
    saldoHoy: leerSaldo(form.saldoHoy, false),
  };
  if (form.esNuevo?.checked) {
    campos.prestamo = {
      cuentaId: form.querySelector('[name=cuentaPrestamo]:checked')?.value || '',
      monto: leerMonto(form.montoPrestamo.value),
    };
  }
  return campos;
}

function hojaAgregarDeuda(tipo) {
  abrirHoja({
    titulo: tipo === 'deuda' ? 'Agregar deuda' : 'Agregar lo que te deben',
    cuerpo: formularioDeuda({}, tipo),
    botones: [{ texto: 'Agregar', accion: 'agregar' }],
  }, (accion, form) => {
    try {
      const cuenta = agregarDeuda(obtener(), leerFormularioDeuda(form));
      guardarYAvisar(`"${nombreCuenta(cuenta)}" agregada.`);
      return true;
    } catch (error) {
      errorHoja(error.message);
      return false;
    }
  });
  conectarFormularioDeuda();
}

function hojaAgregarCuenta() {
  abrirHoja({
    titulo: 'Agregar cuenta o tarjeta',
    cuerpo: formularioCuenta(),
    botones: [{ texto: 'Agregar', accion: 'agregar' }],
  }, (accion, form) => {
    try {
      const cuenta = agregarCuenta(obtener(), leerFormularioCuenta(form));
      guardarYAvisar(`"${nombreCuenta(cuenta)}" agregada.`);
      return true;
    } catch (error) {
      errorHoja(error.message);
      return false;
    }
  });
  conectarFormularioCuenta();
}

function hojaEditarCuenta(id) {
  const datos = obtener();
  const cuenta = datos.cuentas.find((c) => c.id === id);
  if (!cuenta) return;
  const usados = movimientosDeCuenta(datos, id);
  const botones = [{ texto: 'Guardar cambios', accion: 'guardar' }];
  if (cuenta.archivada) botones.push({ texto: 'Volver a usar', accion: 'reactivar', clase: 'lila' });
  else botones.push({ texto: usados ? 'Archivar' : 'Eliminar', accion: 'quitar', clase: 'peligro' });

  const deuda = esDeuda(cuenta);
  const tituloDeuda = cuenta.tipo === 'deuda' ? 'Editar deuda' : 'Editar lo que te deben';
  abrirHoja({
    titulo: cuenta.archivada ? 'Archivada' : (deuda ? tituloDeuda : 'Editar cuenta o tarjeta'),
    cuerpo: `${deuda ? formularioDeuda(cuenta, cuenta.tipo) : formularioCuenta(cuenta)}
      <p class="suave">${usados ? `Tiene ${usados} movimiento(s).` : 'Aún no tiene movimientos.'}
        ${deuda ? 'Cuando la termines de pagar (o te paguen todo), puedes archivarla.' : ''}</p>`,
    botones,
  }, (accion, form) => {
    if (accion === 'reactivar') {
      reactivarCuenta(datos, id);
      guardarYAvisar(`"${nombreCuenta(cuenta)}" se puede usar de nuevo.`);
      return true;
    }
    if (accion === 'quitar') {
      const pregunta = usados
        ? `¿Archivar "${nombreCuenta(cuenta)}"? Ya no aparecerá al registrar movimientos, pero sus ${usados} movimiento(s) la conservan. Puedes volver a usarla cuando quieras.`
        : `¿Eliminar "${nombreCuenta(cuenta)}"? No tiene movimientos.`;
      if (!window.confirm(pregunta)) return false;
      const resultado = quitarCuenta(datos, id);
      guardarYAvisar(resultado === 'archivada' ? 'Cuenta archivada.' : 'Cuenta eliminada.');
      return true;
    }
    try {
      actualizarCuenta(datos, id, deuda ? leerFormularioDeuda(form) : leerFormularioCuenta(form, cuenta.tipo));
      guardarYAvisar('Cambios guardados.');
      return true;
    } catch (error) {
      errorHoja(error.message);
      return false;
    }
  });
  if (deuda) conectarFormularioDeuda();
  else conectarFormularioCuenta();
  document.activeElement?.blur();
}

function importar() {
  const selector = document.createElement('input');
  selector.type = 'file';
  selector.accept = '.json,application/json';
  selector.addEventListener('change', async () => {
    const archivo = selector.files?.[0];
    if (!archivo) return;
    try {
      const texto = await archivo.text();
      const nuevos = leerRespaldo(texto);
      // Un respaldo antiguo (sin tema) conserva los colores que estás usando ahora.
      if (!('tema' in JSON.parse(texto))) nuevos.tema = obtener().tema;
      const pregunta = 'Esto reemplazará TODOS los datos actuales de la app por los del respaldo. ¿Continuar?';
      if (!window.confirm(pregunta)) return;
      if (reemplazar(nuevos)) { aplicarTema(nuevos.tema); avisar('Respaldo importado.'); }
      else avisar('No se pudo guardar el respaldo en el teléfono.');
      redibujar();
    } catch (error) {
      avisar(error.message);
    }
  });
  selector.click();
}

export function alTocarAjustes(accion, boton) {
  const { tipo, id } = boton.dataset;
  if (accion === 'agregar') hojaAgregar(tipo);
  if (accion === 'editar') hojaEditar(tipo, id);
  if (accion === 'meta') hojaMeta();
  if (accion === 'mes-inicio') hojaMesInicio();
  if (accion === 'agregar-cuenta') hojaAgregarCuenta();
  if (accion === 'agregar-deuda') hojaAgregarDeuda(boton.dataset.tipo);
  if (accion === 'editar-cuenta') hojaEditarCuenta(id);
  if (accion === 'exportar') {
    entregarArchivo(`presupuesto-plus-respaldo-${hoy()}.json`, crearRespaldo(obtener()), 'application/json');
  }
  if (accion === 'importar') importar();
  if (accion === 'tema') {
    const datos = obtener();
    datos.tema = temaValido(boton.dataset.tema);
    aplicarTema(datos.tema);
    guardarYAvisar(`Tema ${TEMAS.find((t) => t.id === datos.tema).nombre} aplicado.`);
  }
  if (accion === 'csv') {
    entregarArchivo(`presupuesto-plus-movimientos-${hoy()}.csv`, movimientosACSV(obtener()), 'text/csv');
  }
}
