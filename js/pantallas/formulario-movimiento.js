// ============================================================
// Formulario de un movimiento (se usa en Agregar y al editar).
// ============================================================

import { obtener } from '../datos.js';
import { valorEnMes } from '../plan.js';
import { campoMonto, leerCampoMonto, cambiarMonedaCampo } from '../ui.js';
import { MONEDAS, monedaDe, dinero, convertir, valorMoneda, montoParaCampo } from '../monedas.js';
import { hoy, mesDe, leerMonto, escapar, nombreMes, pesos } from '../util.js';
import {
  TIPOS_CUENTA, cuentasActivas, nombreCuenta, ultimaCuentaUsada, estadoCuenta, ordenCuentas,
} from '../cuentas.js';
import { primerMesCuota, valorCuota } from '../cuotas.js';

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

/** Texto chico bajo el nombre de la cuenta: tipo y, si se conoce, cuánto tiene disponible. */
function detalleChip(datos, c) {
  if (c.archivada) return `${TIPOS_CUENTA[c.tipo].nombre} · archivada`;
  const e = estadoCuenta(datos, c, hoy());
  const pesos = (monto) => dinero(monto, monedaDe(c)); // en la moneda de la cuenta
  if (c.tipo === 'deuda') return e.saldo === null ? 'Deuda' : `Deuda · debes ${pesos(e.debes)}`;
  if (c.tipo === 'porCobrar') return e.saldo === null ? 'Me deben' : `Me deben · ${pesos(e.teDeben)}`;
  const { disponible } = e;
  if (disponible === null) return TIPOS_CUENTA[c.tipo].nombre;
  return `${TIPOS_CUENTA[c.tipo].nombre} · ${c.tipo === 'credito' ? 'cupo ' : ''}${pesos(disponible)}`;
}

/**
 * Qué cuentas se pueden elegir. Un gasto se paga con una cuenta normal; un ingreso también puede
 * quedar en "me deben" (aún no te lo pagan); en un traspaso entran todas, también las deudas.
 */
function sirveParaTipo(cuenta, tipo) {
  if (tipo === 'traspaso') return true;
  if (cuenta.tipo === 'deuda') return false;
  return cuenta.tipo !== 'porCobrar' || tipo === 'ingreso';
}

/**
 * Botones para elegir una cuenta o tarjeta. `campo`: 'cuenta', 'desde' o 'hacia'.
 * `permitirSin`: al editar un movimiento antiguo que no tenía cuenta, se puede dejar así.
 */
function opcionesCuenta(elegida, permitirSin, campo = 'cuenta', tipo = 'traspaso') {
  const datos = obtener();
  const activas = cuentasActivas(datos).filter((c) => sirveParaTipo(c, tipo)).sort(ordenCuentas);
  if (!activas.length && !elegida) {
    return `<p class="suave chica">Si agregas tus cuentas y tarjetas en <a href="#ajustes">Ajustes</a>, podrás elegir con cuál fue.</p>`;
  }
  const botonCuenta = (c) => `
    <label class="chip gris chip-cuenta">
      <input type="radio" name="${campo}" value="${c.id}" ${c.id === elegida ? 'checked' : ''}
             data-tipo-cuenta="${c.tipo}" data-corte="${c.diaCorte || ''}" data-pago="${c.diaPago || ''}"
             data-moneda="${monedaDe(c)}">
      <span>${escapar(nombreCuenta(c))}<small>${detalleChip(datos, c)}</small></span>
    </label>`;
  // Una cuenta archivada se muestra solo si este movimiento ya la usa
  const archivada = datos.cuentas.find((c) => c.id === elegida && c.archivada);
  return `
    <div class="grupo-chips">
      ${activas.map(botonCuenta).join('')}
      ${archivada ? botonCuenta(archivada) : ''}
      ${permitirSin ? `
        <label class="chip gris chip-cuenta">
          <input type="radio" name="${campo}" value="-" ${elegida ? '' : 'checked'}>
          <span>Sin cuenta</span>
        </label>` : ''}
    </div>`;
}

/** Campos de un traspaso: de qué cuenta sale la plata y a cuál llega. */
function camposTraspaso(m) {
  const datos = obtener();
  const usadas = [m.desdeId, m.haciaId].filter(Boolean);
  const cuantas = new Set([...cuentasActivas(datos).map((c) => c.id), ...usadas]).size;
  if (cuantas < 2) {
    return `<p class="suave">Para mover plata entre cuentas necesitas al menos dos.
      <a href="#ajustes">Agrégalas en Ajustes</a>.</p>`;
  }
  return `
    <div class="campo">
      <label>¿De dónde sale la plata?</label>
      ${opcionesCuenta(m.desdeId || '', false, 'desde')}
    </div>
    <div class="campo">
      <label>¿A dónde llega?</label>
      ${opcionesCuenta(m.haciaId || '', false, 'hacia')}
    </div>
    <p class="suave chica">Un traspaso no es gasto ni ingreso: solo mueve plata entre tus cuentas.
      Para pagar la tarjeta de crédito, elige tu cuenta y luego la tarjeta.</p>`;
}

/** Campos de cuotas (solo se muestran en gastos de una categoría pagados con tarjeta de crédito). */
function camposCuotas(m) {
  const cuotas = m.cuotas || 1;
  return `
    <div class="campo-cuotas" hidden>
      <div class="dos-columnas">
        <div class="campo">
          <label for="campo-cuotas">Cuotas</label>
          <input id="campo-cuotas" name="cuotas" type="number" inputmode="numeric" min="1" max="60" value="${cuotas}">
        </div>
        <div class="campo solo-cuotas" ${cuotas > 1 ? '' : 'hidden'}>
          <label for="campo-primer-mes">Primera cuota</label>
          <input id="campo-primer-mes" name="primerMes" type="month" value="${m.primerMes || ''}" ${m.primerMes ? 'data-tocado="true"' : ''}>
        </div>
      </div>
      <p class="suave chica texto-cuotas"></p>
    </div>`;
}

/**
 * Muestra u oculta las cuotas según el tipo, la cuenta (de crédito) y la categoría, propone
 * el mes de la primera cuota con la fecha de corte y explica cuánto será cada cuota.
 */
function actualizarCuotas(form) {
  const caja = form.querySelector('.campo-cuotas');
  if (!caja) return;
  const tipo = form.querySelector('[name=tipo]:checked').value;
  const cuenta = form.querySelector('[name=cuenta]:checked');
  const destino = form.querySelector('[name=destino]:checked')?.value || '';
  const visible = tipo === 'gasto' && cuenta?.dataset.tipoCuenta === 'credito' && !destino.startsWith('f:')
    && (cuenta.dataset.moneda || 'CLP') === 'CLP';
  caja.hidden = !visible;
  const n = Math.round(Number(form.cuotas.value)) || 1;
  const conCuotas = visible && n > 1;
  form.querySelector('.solo-cuotas').hidden = !conCuotas;
  const texto = caja.querySelector('.texto-cuotas');
  if (!visible) return;
  if (!conCuotas) { texto.textContent = 'Deja 1 si la compra es sin cuotas.'; return; }
  const mes = form.primerMes;
  if (!mes.dataset.tocado && cuenta.dataset.corte) {
    mes.value = primerMesCuota(form.fecha.value || hoy(), Number(cuenta.dataset.corte), Number(cuenta.dataset.pago));
  }
  const monto = leerMonto(form.monto.value);
  texto.textContent = monto >= n
    ? `${n} cuotas de ${pesos(valorCuota({ monto, cuotas: n }, n))}${mes.value ? `, la primera en ${nombreMes(mes.value)}` : ''}. En Monto va el total que pagarás, con intereses.`
    : 'En Monto escribe el total que pagarás, con intereses.';
}

// ---------- Monedas ----------

const monedaElegida = (form, nombre) => form.querySelector(`[name=${nombre}]:checked`)?.dataset.moneda || null;

/**
 * El monto va en la moneda de la cuenta elegida (en un traspaso, la de origen). Si el traspaso es
 * entre monedas distintas, aparece "¿Cuánto llegó?". En dólares o euros se muestra cuánto es en pesos.
 */
function actualizarMoneda(form) {
  const datos = obtener();
  const traspaso = form.querySelector('[name=tipo]:checked').value === 'traspaso';
  const moneda = traspaso
    ? (monedaElegida(form, 'desde') || monedaElegida(form, 'hacia') || 'CLP')
    : (monedaElegida(form, 'cuenta') || 'CLP');
  const campo = form.monto;
  const antes = campo.dataset.moneda || 'CLP';
  if (antes !== moneda) {
    // Si el monto lo propuso la app (no lo escribiste tú), se convierte a la nueva moneda
    const valor = leerCampoMonto(campo);
    const convertido = !campo.dataset.tocado && valor ? convertir(datos, valor, antes, moneda) : null;
    cambiarMonedaCampo(campo, moneda, convertido);
  }

  const llega = form.querySelector('.campo-llega');
  if (llega) {
    const monedaHacia = monedaElegida(form, 'hacia');
    const distinta = traspaso && monedaElegida(form, 'desde') && monedaHacia && monedaHacia !== moneda;
    llega.hidden = !distinta;
    if (distinta) {
      cambiarMonedaCampo(form.montoLlega, monedaHacia);
      llega.querySelector('label').textContent = `¿Cuánto llegó en ${MONEDAS[monedaHacia].nombre.toLowerCase()}?`;
      if (!form.montoLlega.dataset.tocado) {
        const propuesto = convertir(datos, leerCampoMonto(campo), moneda, monedaHacia);
        form.montoLlega.value = propuesto ? montoParaCampo(propuesto, monedaHacia) : '';
      }
    }
  }

  const equivalente = form.querySelector('.equivalente');
  if (traspaso || moneda === 'CLP') { equivalente.hidden = true; return; }
  // Al editar se usa el valor de la moneda con que se guardó el movimiento
  const caja = form.querySelector('.monto-grande');
  const tasa = caja.dataset.monedaTasa === moneda && Number(caja.dataset.tasa)
    ? Number(caja.dataset.tasa) : valorMoneda(datos, moneda);
  const singular = MONEDAS[moneda].singular;
  equivalente.hidden = false;
  equivalente.textContent = tasa
    ? `≈ ${pesos(leerCampoMonto(campo) * tasa)} en pesos (1 ${singular} = $${tasa.toLocaleString('es-CL', { maximumFractionDigits: 2 })})`
    : `Falta el valor del ${singular} en pesos: anótalo en Ajustes › Monedas.`;
}

/** HTML del formulario. `m` es el movimiento a editar (o datos iniciales). */
export function formularioMovimiento(m = {}) {
  const tipo = m.tipo || 'gasto';
  const fecha = m.fecha || hoy();
  // Movimiento guardado: su cuenta (o ninguna). Nuevo: la última cuenta usada.
  const traspaso = tipo === 'traspaso';
  const tipoBase = traspaso ? 'gasto' : tipo; // lo que se muestra si se cambia a gasto o ingreso
  const cuenta = m.id ? (m.cuentaId || '') : ultimaCuentaUsada(obtener(), tipoBase);
  const permitirSin = Boolean(m.id && !m.cuentaId && !traspaso);
  // Moneda y monto en la moneda de la cuenta (monto se guarda en pesos; ver monedas.js)
  const datos = obtener();
  const monedaDeId = (id) => (id ? monedaDe(datos.cuentas.find((c) => c.id === id)) : null);
  const moneda = (traspaso ? monedaDeId(m.desdeId) || monedaDeId(m.haciaId) : monedaDeId(cuenta)) || 'CLP';
  const monto = m.montoMoneda ?? m.montoDesde ?? m.monto ?? 0;
  const monedaHacia = monedaDeId(m.haciaId);
  const llega = m.id && traspaso && monedaHacia !== monedaDeId(m.desdeId) ? (m.montoHacia ?? m.monto) : 0;
  const opcionTipo = (valor, texto) =>
    `<label><input type="radio" name="tipo" value="${valor}" ${tipo === valor ? 'checked' : ''}><span>${texto}</span></label>`;
  return `
    <div class="segmentado tres" role="radiogroup" aria-label="Tipo de movimiento">
      ${opcionTipo('gasto', 'Gasto')}${opcionTipo('ingreso', 'Ingreso')}${opcionTipo('traspaso', 'Traspaso')}
    </div>
    <div class="monto-grande" data-tasa="${m.tasa || ''}" data-moneda-tasa="${m.moneda || ''}" data-editando="${m.id ? 'true' : ''}">
      ${campoMonto('monto', 'Monto', monto, false, moneda)}
      <p class="suave chica equivalente" hidden></p>
    </div>
    <div class="solo-movimiento" ${traspaso ? 'hidden' : ''}>
      <div class="campo">
        <label>${tipoBase === 'ingreso' ? '¿Qué ingreso es?' : '¿En qué gastaste?'}</label>
        <div class="opciones">${opciones(tipoBase, mesDe(fecha), destinoDe(m))}</div>
      </div>
      <div class="campo campo-cuenta" data-permitir-sin="${permitirSin}">
        <label>${textoCuenta(tipoBase)}</label>
        <div class="opciones-cuenta">${opcionesCuenta(cuenta, permitirSin, 'cuenta', tipoBase)}</div>
      </div>
      ${camposCuotas(m)}
    </div>
    <div class="solo-traspaso" ${traspaso ? '' : 'hidden'}>
      ${camposTraspaso(m)}
      <div class="campo-llega" hidden>
        ${campoMonto('montoLlega', '¿Cuánto llegó?', llega, false, monedaHacia || 'CLP')}
        <p class="suave chica">Escribe lo que realmente llegó: el banco o la casa de cambio usa su propio valor.</p>
      </div>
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
  // Al editar, el monto guardado es tuyo: no se convierte solo si cambias de cuenta
  if (form.querySelector('.monto-grande')?.dataset.editando === 'true') {
    form.monto.dataset.tocado = 'true';
    if (form.montoLlega) form.montoLlega.dataset.tocado = 'true';
  }
  form.addEventListener('input', (evento) => {
    borrarError();
    if (['primerMes', 'monto', 'montoLlega'].includes(evento.target.name)) evento.target.dataset.tocado = 'true';
    actualizarCuotas(form);
    actualizarMoneda(form);
  });
  form.addEventListener('change', (evento) => {
    borrarError();
    const campo = evento.target;
    if (campo.name === 'tipo') {
      const traspaso = campo.value === 'traspaso';
      form.querySelector('.solo-movimiento').hidden = traspaso;
      form.querySelector('.solo-traspaso').hidden = !traspaso;
      if (traspaso) return;
    }
    if (campo.name === 'tipo' || campo.name === 'fecha') {
      const tipo = form.querySelector('[name=tipo]:checked').value;
      if (tipo === 'traspaso') return;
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
      caja.querySelector('.opciones-cuenta').innerHTML = opcionesCuenta(propuesta, permitirSin, 'cuenta', campo.value);
    }
    if (campo.name === 'destino' && !leerMonto(form.monto.value) && (form.monto.dataset.moneda || 'CLP') === 'CLP') {
      const propuesto = Number(campo.dataset.monto);
      if (propuesto > 0) form.monto.value = propuesto.toLocaleString('es-CL');
    }
  });
  // Después de cada cambio se revisan la moneda y las cuotas (va al final, cuando ya se redibujaron las opciones)
  form.addEventListener('change', () => { actualizarMoneda(form); actualizarCuotas(form); });
  actualizarMoneda(form);
  actualizarCuotas(form);
}

/** Lee el formulario y devuelve los campos del movimiento. */
export function leerFormularioMovimiento(form) {
  const tipo = form.querySelector('[name=tipo]:checked').value;
  const destino = form.querySelector('[name=destino]:checked')?.value || '';
  const campos = {
    tipo,
    fecha: form.fecha.value,
    monto: leerCampoMonto(form.monto), // en la moneda de la cuenta
    detalle: form.detalle.value,
  };
  if (tipo === 'traspaso') {
    if (!form.querySelector('[name=desde]')) throw new Error('Para un traspaso necesitas al menos dos cuentas (agrégalas en Ajustes).');
    campos.desdeId = form.querySelector('[name=desde]:checked')?.value || '';
    campos.haciaId = form.querySelector('[name=hacia]:checked')?.value || '';
    if (!form.querySelector('.campo-llega').hidden) campos.montoLlega = leerCampoMonto(form.montoLlega);
    return campos;
  }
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
  const cuotas = form.querySelector('.campo-cuotas');
  if (cuotas && !cuotas.hidden && Number(form.cuotas.value) > 1) {
    campos.cuotas = Number(form.cuotas.value);
    campos.primerMes = form.primerMes.value;
  }
  return campos;
}
