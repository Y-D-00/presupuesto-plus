// ============================================================
// Formulario de un movimiento (se usa en Agregar y al editar).
// ============================================================

import { obtener } from '../datos.js';
import { valorEnMes } from '../plan.js';
import { campoMonto } from '../ui.js';
import { hoy, mesDe, leerMonto, escapar, nombreMes } from '../util.js';
import { TIPOS_CUENTA, ORDEN_TIPOS, cuentasActivas, nombreCuenta, ultimaCuentaUsada } from '../cuentas.js';

function chip(valor, texto, color, elegido, monto) {
  return `
    <label class="chip ${color}">
      <input type="radio" name="destino" value="${valor}" data-monto="${monto || 0}" ${valor === elegido ? 'checked' : ''}>
      <span>${texto}</span>
    </label>`;
}

/** Valor del botón elegido para un movimiento: 'c:id', 'f:id', 'i:id' o 'i:' (otro ingreso). */
export function destinoDe(m) {
  if (!m) return '';
  if (m.tipo === 'ingreso') {
    // Movimiento guardado, o uno nuevo que ya indica qué ingreso es
    return m.id || m.ingresoId !== undefined ? `i:${m.ingresoId || ''}` : '';
  }
  if (m.fijoId) return `f:${m.fijoId}`;
  if (m.categoriaId) return `c:${m.categoriaId}`;
  return ''; // movimiento nuevo: nada elegido todavía
}

/** Botones para elegir categoría, gasto fijo o ingreso, según el tipo y el mes. */
function opciones(tipo, mes, elegido) {
  const datos = obtener();
  const vigentes = (lista) => datos[lista]
    .map((i) => ({ ...i, valor: valorEnMes(i, mes) }))
    .filter((i) => i.valor);

  // Si se edita un movimiento cuyo ítem ya no existe ese mes, se muestra igual para no perderlo.
  const extra = (prefijo, lista, eliminado) => {
    if (!elegido.startsWith(prefijo) || elegido === 'i:') return '';
    const id = elegido.slice(2);
    if (vigentes(lista).some((i) => i.id === id)) return '';
    const nombre = datos[lista].find((i) => i.id === id)?.nombre ?? eliminado;
    return chip(elegido, escapar(nombre), 'gris', elegido, 0);
  };

  if (tipo === 'ingreso') {
    const ingresos = vigentes('ingresos');
    return `
      <div class="grupo-chips">
        ${ingresos.map((i) => chip(`i:${i.id}`, escapar(i.nombre), 'durazno', elegido, i.valor.monto)).join('')}
        ${extra('i:', 'ingresos', 'Ingreso eliminado')}
        ${chip('i:', 'Otro ingreso', 'durazno', elegido, 0)}
      </div>`;
  }

  const categorias = vigentes('categorias');
  const fijos = vigentes('fijos');
  const pagados = new Set(datos.movimientos
    .filter((m) => m.fijoId && mesDe(m.fecha) === mes).map((m) => m.fijoId));

  if (!categorias.length && !fijos.length && !elegido) {
    return `<p class="suave">No hay categorías ni gastos fijos para ${nombreMes(mes)}.
      <a href="#ajustes">Agrégalos en Ajustes</a>.</p>`;
  }
  return `
    ${categorias.length || elegido.startsWith('c:') ? `
      <div class="subtitulo">Categorías</div>
      <div class="grupo-chips">
        ${categorias.map((c) => chip(`c:${c.id}`, escapar(c.nombre), 'verde', elegido, 0)).join('')}
        ${extra('c:', 'categorias', 'Categoría eliminada')}
      </div>` : ''}
    ${fijos.length || elegido.startsWith('f:') ? `
      <div class="subtitulo">Gastos fijos</div>
      <div class="grupo-chips">
        ${fijos.map((f) => chip(`f:${f.id}`, escapar(f.nombre) + (pagados.has(f.id) ? ' ✓' : ''), 'lila', elegido, f.valor.monto)).join('')}
        ${extra('f:', 'fijos', 'Gasto fijo eliminado')}
      </div>` : ''}`;
}

const textoCuenta = (tipo) => (tipo === 'ingreso' ? '¿Dónde lo recibiste?' : '¿Con qué pagaste?');

/**
 * Botones para elegir la cuenta o tarjeta.
 * `permitirSin`: al editar un movimiento antiguo que no tenía cuenta, se puede dejar así.
 */
function opcionesCuenta(elegida, permitirSin) {
  const datos = obtener();
  const activas = cuentasActivas(datos).sort((a, b) =>
    ORDEN_TIPOS.indexOf(a.tipo) - ORDEN_TIPOS.indexOf(b.tipo) || a.nombre.localeCompare(b.nombre, 'es'));
  if (!activas.length && !elegida) {
    return `<p class="suave chica">Si agregas tus cuentas y tarjetas en <a href="#ajustes">Ajustes</a>, podrás elegir con cuál fue.</p>`;
  }
  const botonCuenta = (c) => `
    <label class="chip gris chip-cuenta">
      <input type="radio" name="cuenta" value="${c.id}" ${c.id === elegida ? 'checked' : ''}>
      <span>${escapar(nombreCuenta(c))}<small>${TIPOS_CUENTA[c.tipo].nombre}${c.archivada ? ' · archivada' : ''}</small></span>
    </label>`;
  // Una cuenta archivada se muestra solo si este movimiento ya la usa
  const archivada = datos.cuentas.find((c) => c.id === elegida && c.archivada);
  return `
    <div class="grupo-chips">
      ${activas.map(botonCuenta).join('')}
      ${archivada ? botonCuenta(archivada) : ''}
      ${permitirSin ? `
        <label class="chip gris chip-cuenta">
          <input type="radio" name="cuenta" value="-" ${elegida ? '' : 'checked'}>
          <span>Sin cuenta</span>
        </label>` : ''}
    </div>`;
}

/** HTML del formulario. `m` es el movimiento a editar (o datos iniciales). */
export function formularioMovimiento(m = {}) {
  const tipo = m.tipo || 'gasto';
  const fecha = m.fecha || hoy();
  // Movimiento guardado: su cuenta (o ninguna). Nuevo: la última cuenta usada.
  const cuenta = m.id ? (m.cuentaId || '') : ultimaCuentaUsada(obtener(), tipo);
  const permitirSin = Boolean(m.id && !m.cuentaId);
  return `
    <div class="segmentado" role="radiogroup" aria-label="Tipo de movimiento">
      <label><input type="radio" name="tipo" value="gasto" ${tipo === 'gasto' ? 'checked' : ''}><span>Gasto</span></label>
      <label><input type="radio" name="tipo" value="ingreso" ${tipo === 'ingreso' ? 'checked' : ''}><span>Ingreso</span></label>
    </div>
    <div class="monto-grande">${campoMonto('monto', 'Monto', m.monto || 0)}</div>
    <div class="campo">
      <label>${tipo === 'ingreso' ? '¿Qué ingreso es?' : '¿En qué gastaste?'}</label>
      <div class="opciones">${opciones(tipo, mesDe(fecha), destinoDe(m))}</div>
    </div>
    <div class="campo campo-cuenta" data-permitir-sin="${permitirSin}">
      <label>${textoCuenta(tipo)}</label>
      <div class="opciones-cuenta">${opcionesCuenta(cuenta, permitirSin)}</div>
    </div>
    <div class="campo">
      <label for="campo-fecha">Fecha</label>
      <input id="campo-fecha" name="fecha" type="date" value="${fecha}" required>
    </div>
    <div class="campo">
      <label for="campo-detalle">Detalle <span class="suave">(opcional)</span></label>
      <input id="campo-detalle" name="detalle" type="text" maxlength="80" value="${escapar(m.detalle || '')}" autocomplete="off">
    </div>`;
}

/** Hace que el formulario reaccione: cambiar tipo o fecha actualiza las opciones, y elegir un gasto fijo o ingreso propone su monto. */
export function conectarFormulario(form) {
  const borrarError = () => { const caja = form.querySelector('.hoja-error'); if (caja) caja.textContent = ''; };
  form.addEventListener('input', borrarError);
  form.addEventListener('change', (evento) => {
    borrarError();
    const campo = evento.target;
    if (campo.name === 'tipo' || campo.name === 'fecha') {
      const tipo = form.querySelector('[name=tipo]:checked').value;
      const elegido = form.querySelector('[name=destino]:checked')?.value || '';
      const mes = mesDe(form.fecha.value || hoy());
      form.querySelector('.opciones').innerHTML = opciones(tipo, mes, elegido);
      form.querySelector('.opciones').closest('.campo').querySelector('label').textContent =
        tipo === 'ingreso' ? '¿Qué ingreso es?' : '¿En qué gastaste?';
    }
    if (campo.name === 'tipo') {
      // Al cambiar entre gasto e ingreso se propone la cuenta que se usó la última vez para ese tipo
      const caja = form.querySelector('.campo-cuenta');
      const permitirSin = caja.dataset.permitirSin === 'true';
      const actual = form.querySelector('[name=cuenta]:checked')?.value;
      const propuesta = permitirSin ? (actual === '-' ? '' : actual || '') : ultimaCuentaUsada(obtener(), campo.value);
      caja.querySelector('label').textContent = textoCuenta(campo.value);
      caja.querySelector('.opciones-cuenta').innerHTML = opcionesCuenta(propuesta, permitirSin);
    }
    if (campo.name === 'destino' && !leerMonto(form.monto.value)) {
      const propuesto = Number(campo.dataset.monto);
      if (propuesto > 0) form.monto.value = propuesto.toLocaleString('es-CL');
    }
  });
}

/** Lee el formulario y devuelve los campos del movimiento. */
export function leerFormularioMovimiento(form) {
  const tipo = form.querySelector('[name=tipo]:checked').value;
  const destino = form.querySelector('[name=destino]:checked')?.value || '';
  const campos = {
    tipo,
    fecha: form.fecha.value,
    monto: leerMonto(form.monto.value),
    detalle: form.detalle.value,
  };
  const cuenta = form.querySelector('[name=cuenta]:checked')?.value || '';
  const hayCuentas = form.querySelector('[name=cuenta]');
  if (hayCuentas && !cuenta) {
    throw new Error(tipo === 'ingreso' ? 'Elige dónde recibiste este ingreso.' : 'Elige con qué cuenta o tarjeta pagaste.');
  }
  if (cuenta && cuenta !== '-') campos.cuentaId = cuenta;
  if (tipo === 'ingreso') {
    if (!destino.startsWith('i:')) throw new Error('Elige qué ingreso es.');
    campos.ingresoId = destino.slice(2) || null;
  } else if (destino.startsWith('f:')) {
    campos.fijoId = destino.slice(2);
  } else if (destino.startsWith('c:')) {
    campos.categoriaId = destino.slice(2);
  }
  return campos;
}
