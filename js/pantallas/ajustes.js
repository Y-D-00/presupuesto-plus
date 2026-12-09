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

export const VERSION_APP = '1.1.1';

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
