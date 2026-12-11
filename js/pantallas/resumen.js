// ============================================================
// Pantalla Resumen: el mes (cuánto puedes gastar, categorías,
// gastos fijos y ahorro), la vista del año con su gráfico y la
// vista de cuentas (cuánto tienes disponible, total y por banco).
// ============================================================

import { obtener, guardar } from '../datos.js';
import { resumenDelMes, ahorroConfirmado, vistaAnual, gastoPorAsignacion, planVsReal } from '../calculos.js';
import { agregarMovimiento, describirMovimiento } from '../movimientos.js';
import { estado, selectorMes, avisar, abrirHoja, errorHoja, redibujar } from '../ui.js';
import {
  pesos, pesosCorto, hoy, mesDe, nombreMes, nombreMesCorto, sumarMeses, escapar,
} from '../util.js';
import { formularioMovimiento, conectarFormulario, leerFormularioMovimiento } from './formulario-movimiento.js';
import { TIPOS_CUENTA, gastoPorCuenta, resumenCuentas, nombreCuenta, estadoCuenta } from '../cuentas.js';
import { MONEDAS, monedaDe, dinero, aPesos } from '../monedas.js';
import { ofrecerCubrir } from './cubrir.js';
import { cuotasPorPagar } from '../cuotas.js';
import { avisosVencimiento, textoPlazo, fechaLarga } from '../alarmas.js';

// 'mes', 'anio' o 'cuentas'
let vista = 'mes';

const porcentaje = (parte, total) => (total > 0 ? Math.max(0, Math.min(100, Math.round((parte / total) * 100))) : 0);

function selectorVista() {
  return `
    <div class="segmentado botones tres" role="tablist" aria-label="Vista">
      <button type="button" role="tab" data-accion="vista-mes" aria-selected="${vista === 'mes'}">Mes</button>
      <button type="button" role="tab" data-accion="vista-anio" aria-selected="${vista === 'anio'}">Año</button>
      <button type="button" role="tab" data-accion="vista-cuentas" aria-selected="${vista === 'cuentas'}">Cuentas</button>
    </div>`;
}

// ---------- Vista de cuentas ----------

/** Dólares o euros: debajo de la cifra, cuánto es en pesos al valor de hoy. */
function equivalenteEnPesos(monto, moneda) {
  if (moneda === 'CLP') return '';
  const valor = aPesos(obtener(), monto, moneda);
  return valor === null ? '' : `<small class="suave equivalente-fila">≈ ${pesos(valor)}</small>`;
}

function filaCuentaDisponible(f) {
  const c = f.cuenta;
  const moneda = monedaDe(c);
  const pesos = (monto) => dinero(monto, moneda); // en la moneda de la cuenta
  const tipo = TIPOS_CUENTA[c.tipo].nombre + (moneda === 'CLP' ? '' : ` · ${MONEDAS[moneda].nombre}`);
  let detalle = tipo;
  let cifra = '<span class="suave chica">Sin saldo</span>';
  if (f.saldo !== null && c.tipo === 'credito') {
    detalle = `${tipo} · usado ${pesos(f.usado)}${f.cupo ? ` de ${pesos(f.cupo)}` : ''}`;
    cifra = f.disponible === null
      ? '<span class="suave chica">Sin cupo anotado</span>'
      : `<span class="monto-fila ${f.disponible < 0 ? 'negativo' : ''}"><small class="suave">Disp.</small> ${pesos(f.disponible)}${equivalenteEnPesos(f.disponible, moneda)}</span>`;
  } else if (f.saldo !== null) {
    cifra = `<span class="monto-fila ${f.saldo < 0 ? 'negativo' : ''}">${pesos(f.saldo)}${equivalenteEnPesos(f.saldo, moneda)}</span>`;
  }
  return `
    <li>
      <span><strong>${escapar(nombreCuenta(c))}</strong><small>${detalle}</small></span>
      ${cifra}
    </li>`;
}

/** Compras en cuotas que aún tienen cuotas por pagar, y cuánto suman los próximos meses. */
function tarjetaCuotas(datos) {
  const c = cuotasPorPagar(datos, hoy(), 6);
  if (!c.compras.length) return '';
  const mayor = Math.max(...c.porMes.map((x) => x.monto), 1);
  return `
    <section class="tarjeta">
      <div class="fila"><h2>Cuotas por pagar</h2><strong>${pesos(c.total)}</strong></div>
      <p class="nota sin-margen">Lo que falta pagar de tus compras en cuotas, contando la cuota de este mes.</p>
      <ul class="lista cuentas-disponible">
        ${c.compras.map((x) => {
          const m = x.movimiento;
          const cuenta = datos.cuentas.find((k) => k.id === m.cuentaId);
          return `
          <li>
            <span><strong>${escapar(describirMovimiento(datos, m).nombre)}${m.detalle ? ` · ${escapar(m.detalle)}` : ''}</strong>
              <small>Quedan ${x.restantes} de ${m.cuotas} cuotas de ${pesos(x.valorCuota)} · hasta ${nombreMes(x.ultimoMes)}${cuenta ? ` · ${escapar(nombreCuenta(cuenta))}` : ''}</small></span>
            <span class="monto-fila">${pesos(x.pendiente)}</span>
          </li>`;
        }).join('')}
      </ul>
      <div class="subtitulo">Cuotas de los próximos meses</div>
      <ul class="lista grafico-asignaciones">
        ${c.porMes.map((x) => `
          <li role="img" aria-label="${nombreMes(x.mes)}: ${pesos(x.monto)}">
            <div class="fila"><span>${nombreMes(x.mes)}</span><span><strong>${pesos(x.monto)}</strong></span></div>
            <div class="barra-asignacion"><span style="width:${x.monto ? Math.max(2, Math.round((x.monto / mayor) * 100)) : 0}%"></span></div>
          </li>`).join('')}
      </ul>
    </section>`;
}

/** Ahorro real: lo que tienes y te deben, menos lo que debes. */
function tarjetaAhorroReal(r) {
  if (!r.listaDeudas.length && !r.listaPorCobrar.length && !r.hayCredito) return '';
  const fila = (texto, monto, signo) => `
    <li><span>${texto}</span><span class="monto-fila">${signo}${pesos(monto)}</span></li>`;
  return `
    <section class="tarjeta verde">
      <div class="etiqueta">Tu ahorro real</div>
      <div class="cifra-grande ${r.ahorroReal < 0 ? 'negativo' : ''}">${pesos(r.ahorroReal)}</div>
      <p class="nota sin-margen">Lo que tienes y te deben, menos lo que debes (tarjetas y deudas).</p>
      <ul class="lista cuentas-disponible">
        ${fila('Tu plata', r.tuPlata, '')}
        ${r.listaPorCobrar.length ? fila('Te deben', r.porCobrar, '+ ') : ''}
        ${r.hayCredito ? fila('Usado en tarjetas', r.usadoTarjetas, '− ') : ''}
        ${r.listaDeudas.length ? fila('Deudas', r.deudas, '− ') : ''}
      </ul>
    </section>`;
}

function filaDeuda(f) {
  const c = f.cuenta;
  const moneda = monedaDe(c);
  const pesos = (monto) => dinero(monto, moneda); // en la moneda de la deuda
  const debo = c.tipo === 'deuda';
  const detalle = [
    c.banco ? escapar(c.banco) : '',
    debo && c.cuotaMensual ? `cuota ${pesos(c.cuotaMensual)}${c.diaPago ? ` el día ${c.diaPago}` : ''}` : '',
    debo && f.cuotasRestantes ? `quedan ≈ ${f.cuotasRestantes} cuota${f.cuotasRestantes === 1 ? '' : 's'}` : '',
  ].filter(Boolean).join(' · ');
  const monto = f.saldo === null ? null : (debo ? f.debes : f.teDeben);
  const terminada = monto !== null && monto <= 0;
  return `
    <li class="fila-deuda">
      <div class="fila">
        <span><strong>${escapar(nombreCuenta(c))}</strong>${detalle ? `<small>${detalle}</small>` : ''}</span>
        ${monto === null ? '<span class="suave chica">Sin monto</span>' : `<span class="monto-fila">${pesos(monto)}${equivalenteEnPesos(monto, moneda)}</span>`}
      </div>
      ${terminada
        ? `<p class="nota sin-margen">${debo ? '¡Pagada! Puedes archivarla en Ajustes.' : '¡Te pagaron todo! Puedes archivarla en Ajustes.'}</p>`
        : `<button type="button" class="boton chico secundario" data-accion="${debo ? 'pagar-deuda' : 'cobrar'}" data-id="${c.id}">
            ${debo ? 'Pagar cuota' : 'Me pagaron'}</button>`}
    </li>`;
}

function tarjetaDeudas(r) {
  const bloque = (titulo, total, lista) => (lista.length ? `
    <section class="tarjeta">
      <div class="fila"><h2>${titulo}</h2><strong>${pesos(total)}</strong></div>
      <ul class="lista">${lista.map(filaDeuda).join('')}</ul>
    </section>` : '');
  return bloque('Deudas', r.deudas, r.listaDeudas) + bloque('Te deben', r.porCobrar, r.listaPorCobrar);
}

/** Hoja para pagar una cuota de una deuda o anotar que te pagaron: es un traspaso ya preparado. */
function hojaDeuda(id) {
  const datos = obtener();
  const cuenta = datos.cuentas.find((c) => c.id === id);
  if (!cuenta) return;
  const debo = cuenta.tipo === 'deuda';
  const e = estadoCuenta(datos, cuenta, hoy());
  const monto = debo ? (cuenta.cuotaMensual || 0) : Math.max(0, e.teDeben || 0);
  abrirHoja({
    titulo: debo ? `Pagar ${escapar(nombreCuenta(cuenta))}` : `Te pagaron: ${escapar(nombreCuenta(cuenta))}`,
    cuerpo: formularioMovimiento(debo ? { tipo: 'traspaso', haciaId: id, monto } : { tipo: 'traspaso', desdeId: id, monto }),
    botones: [{ texto: debo ? 'Registrar pago' : 'Registrar lo que te pagaron', accion: 'guardar' }],
  }, (accion, form) => {
    let traspaso;
    try {
      traspaso = agregarMovimiento(datos, leerFormularioMovimiento(form));
    } catch (error) {
      errorHoja(error.message);
      return false;
    }
    if (guardar()) avisar(debo ? `Pago de ${pesos(traspaso.monto)} registrado.` : `Registrado: te pagaron ${pesos(traspaso.monto)}.`);
    else avisar('No se pudo guardar. Revisa el espacio del teléfono.');
    redibujar();
    setTimeout(() => ofrecerCubrir(traspaso), 0);
    return true;
  });
  conectarFormulario(document.querySelector('#hoja form'));
  document.activeElement?.blur();
}

function dibujarCuentas() {
  const datos = obtener();
  const r = resumenCuentas(datos, hoy());
  if (!r.bancos.length && !r.listaDeudas.length && !r.listaPorCobrar.length) {
    return `
      <section class="tarjeta vacio">
        <div class="dibujo" aria-hidden="true">🏦</div>
        <h2>Aún no tienes cuentas</h2>
        <p>Agrega tus cuentas y tarjetas con su saldo de hoy para ver cuánto tienes disponible.</p>
        <a class="boton" href="#ajustes">Ir a Ajustes</a>
      </section>`;
  }
  return `
    ${tarjetaAhorroReal(r)}
    <section class="tarjeta rosado">
      <div class="etiqueta">Tu plata disponible hoy</div>
      <div class="cifra-grande ${r.tuPlata < 0 ? 'negativo' : ''}">${pesos(r.tuPlata)}</div>
      <p class="nota sin-margen">Suma de tus cuentas de débito, efectivo y ahorro.</p>
      ${r.hayCredito ? `
        <div class="mini-cifras">
          <div><span class="suave">Cupo disponible en tarjetas</span><strong>${pesos(r.cupoDisponible)}</strong></div>
          <div><span class="suave">Usado en tarjetas</span><strong>${pesos(r.usadoTarjetas)}</strong></div>
        </div>` : ''}
    </section>
    ${r.bancos.map((b) => {
      const conSaldo = b.cuentas.filter((f) => f.saldo !== null);
      const tienePlata = conSaldo.some((f) => f.cuenta.tipo !== 'credito');
      const tieneCupo = conSaldo.some((f) => f.cuenta.tipo === 'credito' && f.disponible !== null);
      return `
      <section class="tarjeta">
        <div class="fila"><h2>${escapar(b.banco)}</h2>${tienePlata ? `<strong>${pesos(b.tuPlata)}</strong>` : ''}</div>
        <ul class="lista cuentas-disponible">${b.cuentas.map(filaCuentaDisponible).join('')}</ul>
        ${tienePlata && tieneCupo ? `<p class="nota">Además, ${pesos(b.cupoDisponible)} de cupo disponible en tarjetas.</p>` : ''}
      </section>`;
    }).join('')}
    ${tarjetaDeudas(r)}
    ${tarjetaCuotas(datos)}
    ${r.sinSaldo.length ? `
      <p class="nota">${r.sinSaldo.length === 1 ? 'Una cuenta no tiene' : `${r.sinSaldo.length} cuentas no tienen`} saldo anotado y no se suma.
        Anótalo en <a href="#ajustes">Ajustes › Cuentas y tarjetas</a>.</p>` : ''}
    ${r.sinValor.length ? `
      <p class="nota">Falta el valor del dólar o del euro, así que ${r.sinValor.length === 1 ? 'una cuenta no se suma' : `${r.sinValor.length} cuentas no se suman`}
        a los totales. Abre la app con internet o anótalo en <a href="#ajustes">Ajustes › Monedas</a>.</p>` : ''}
    ${datos.cuentas.some((c) => !c.archivada && monedaDe(c) !== 'CLP') ? `
      <p class="nota">Los totales están en pesos: las cuentas en dólares o euros se suman al valor de hoy.</p>` : ''}
    <p class="nota">Para mover plata entre cuentas o pagar la tarjeta, usa Agregar › Traspaso.
      Las deudas y lo que te deben se agregan en Ajustes.</p>`;
}

// ---------- Vista del mes ----------

function tarjetaPuedesGastar(r) {
  if (r.situacion === 'terminado') return '';
  return `
    <section class="tarjeta rosado">
      <div class="etiqueta">${r.situacion === 'futuro' ? 'Podrás gastar ese mes' : 'Puedes gastar este mes'}</div>
      <div class="cifra-grande">${pesos(r.puedoGastar.total)}</div>
      <div class="mini-cifras">
        <div><span class="suave">Por día</span><strong>${pesos(r.puedoGastar.porDia)}</strong></div>
        <div><span class="suave">Días que quedan</span><strong>${r.puedoGastar.dias}</strong></div>
      </div>
      <p class="nota">Es lo que queda en tus categorías que no se han pasado del presupuesto.</p>
    </section>`;
}

function tarjetaAhorro(r, confirmado) {
  const meta = r.metaAhorro;
  const avance = porcentaje(r.ahorro, meta);
  let textoMeta = '';
  if (meta > 0) {
    if (r.ahorro < meta) textoMeta = `${avance}% de tu meta de ${pesos(meta)}.`;
    else if (r.provisional) textoMeta = `Por ahora superas tu meta de ${pesos(meta)}.`;
    else textoMeta = `¡Meta cumplida! Tu meta era ${pesos(meta)}.`;
  }
  return `
    <section class="tarjeta verde">
      <div class="fila">
        <div class="etiqueta">Ahorro del mes</div>
        <span class="estado ${r.provisional ? 'pendiente' : 'pagado'}">${r.provisional ? 'Provisional' : 'Confirmado'}</span>
      </div>
      <div class="cifra-grande ${r.ahorro < 0 ? 'negativo' : ''}">${pesos(r.ahorro)}</div>
      ${meta > 0 ? `<div class="barra verde" role="img" aria-label="${avance}% de la meta"><span style="width:${avance}%"></span></div>` : ''}
      <p class="nota">${textoMeta || 'Puedes definir una meta de ahorro en Ajustes.'}</p>
      <div class="mini-cifras">
        <div><span class="suave">Ingresos recibidos</span><strong>${pesos(r.ingresos)}</strong>
          <small>de ${pesos(r.ingresosEsperados)} esperados</small></div>
        <div><span class="suave">Gastos</span><strong>${pesos(r.gastos)}</strong>
          <small>${pesos(r.gastosFijos)} fijos</small></div>
      </div>
      ${r.situacion === 'en curso' ? `<p class="nota">Ahorro confirmado hasta el mes pasado: <strong>${pesos(confirmado)}</strong></p>` : ''}
    </section>`;
}

function tarjetaCategorias(r) {
  if (!r.categorias.length) return '';
  const filas = r.categorias.map((c) => {
    const uso = porcentaje(c.gastado, c.presupuesto);
    return `
      <li class="categoria">
        <div class="fila">
          <strong>${escapar(c.nombre)}</strong>
          ${c.excedida
            ? `<span class="excedida">Excedida por ${pesos(c.exceso)}</span>`
            : `<span>Quedan <strong>${pesos(c.restante)}</strong></span>`}
        </div>
        <div class="barra ${c.excedida ? 'excedida' : ''}" role="img" aria-label="Usado ${c.excedida ? 'más del 100' : uso}%">
          <span style="width:${c.excedida ? 100 : uso}%"></span>
        </div>
        <div class="suave">Gastado ${pesos(c.gastado)} de ${pesos(c.presupuesto)}</div>
      </li>`;
  }).join('');

  return `
    <section class="tarjeta">
      <h2>Categorías</h2>
      <p class="nota sin-margen">Gastado ${pesos(r.gastadoCategorias)} de ${pesos(r.presupuestado)}</p>
      <ul class="lista">${filas}</ul>
      ${r.otrosGastos ? `<p class="nota">Además hay ${pesos(r.otrosGastos)} en categorías eliminadas.</p>` : ''}
    </section>`;
}

// ---------- Plan vs real ----------

// Frase que explica la diferencia, según si el mes ya terminó.
function fraseDiferencia(f, terminado) {
  const monto = pesos(Math.abs(f.diferencia));
  if (f.diferencia === 0) return f.plan === 0 ? 'Sin plan para este mes' : 'Justo lo planeado';
  if (f.tipo === 'ingreso') {
    if (f.diferencia > 0) return `Recibiste ${monto} más de lo esperado`;
    return terminado ? `Recibiste ${monto} menos de lo esperado` : `Faltan ${monto} por recibir`;
  }
  if (f.tipo === 'gasto') {
    if (f.diferencia > 0) return `Te pasaste del plan por ${monto}`;
    return terminado ? `Gastaste ${monto} menos de lo planeado` : `Llevas ${monto} menos de lo planeado`;
  }
  return f.diferencia > 0 ? `${monto} más de lo planeado` : `${monto} menos de lo planeado`;
}

// Barra tipo "bala": lo real (relleno) y una marca donde está lo planeado.
function barraPlan(f) {
  if (f.tipo === 'ahorro' || (f.plan <= 0 && f.real <= 0)) return '';
  const tope = Math.max(f.plan, f.real);
  const real = Math.round((Math.max(0, f.real) / tope) * 100);
  const plan = Math.round((f.plan / tope) * 100);
  return `
    <div class="barra-plan ${f.estado === 'peor' && f.tipo === 'gasto' ? 'sobre' : ''}" aria-hidden="true">
      <span class="real" style="width:${real}%"></span>
      ${f.plan > 0 ? `<i class="marca-plan" style="left:${plan}%"></i>` : ''}
    </div>`;
}

function tarjetaPlanVsReal(r) {
  const filas = planVsReal(r);
  if (filas.every((f) => f.plan === 0)) return '';
  const terminado = r.situacion === 'terminado';
  const SIMBOLO = { mejor: '✓', peor: '!', igual: '=' };
  return `
    <section class="tarjeta">
      <div class="fila">
        <h2>Plan vs real</h2>
        ${r.provisional ? '<span class="estado pendiente">Provisional</span>' : ''}
      </div>
      <p class="nota sin-margen">Lo que planeaste en Ajustes contra lo que registraste.${r.situacion === 'en curso' ? ' El mes no ha terminado: lo real todavía puede cambiar.' : ''}</p>
      <ul class="lista plan-real">
        ${filas.map((f) => `
          <li class="${f.id === 'gastos' || f.id === 'ahorro' ? 'destacada' : ''}" role="group" aria-label="${f.nombre}: planeado ${pesos(f.plan)}, real ${pesos(f.real)}. ${fraseDiferencia(f, terminado)}">
            <div class="fila">
              <strong>${f.nombre}</strong>
              <span class="cifras"><small class="suave">Plan</small> ${pesos(f.plan)} <small class="suave">· Real</small> <strong>${pesos(f.real)}</strong></span>
            </div>
            ${barraPlan(f)}
            <div class="diferencia ${f.estado}"><b aria-hidden="true">${SIMBOLO[f.estado]}</b> ${fraseDiferencia(f, terminado)}</div>
          </li>`).join('')}
      </ul>
      <div class="leyenda"><span><i class="muestra real-plan"></i>Real</span><span><i class="muestra meta"></i>Planeado</span></div>
    </section>`;
}

// Gráfico de barras horizontales: cuánto se fue a cada asignación, de mayor a menor.
function tarjetaEnQueGastaste(r) {
  const items = gastoPorAsignacion(r);
  if (!items.length) return '';
  const mayor = items[0].monto;
  const TIPO = { categoria: 'Categoría', fijo: 'Gasto fijo', otro: 'Otros gastos' };
  return `
    <section class="tarjeta">
      <h2>¿En qué gastaste?</h2>
      <p class="nota sin-margen">Total ${pesos(r.gastos)} en ${nombreMes(r.mes)}</p>
      <ul class="lista grafico-asignaciones">
        ${items.map((i) => `
          <li role="img" aria-label="${escapar(i.nombre)}: ${pesos(i.monto)}, ${i.parte}% del gasto">
            <div class="fila">
              <span><strong>${escapar(i.nombre)}</strong> <small class="suave">${TIPO[i.tipo]}</small></span>
              <span><strong>${pesos(i.monto)}</strong> <small class="suave">${i.parte}%</small></span>
            </div>
            <div class="barra-asignacion tipo-${i.tipo}"><span style="width:${Math.max(2, Math.round((i.monto / mayor) * 100))}%"></span></div>
          </li>`).join('')}
      </ul>
    </section>`;
}

// Gastos del mes según con qué se pagaron: crédito, débito, efectivo… y cada cuenta.
function tarjetaPorCuenta(datos, mes) {
  if (!datos.cuentas.length) return '';
  const g = gastoPorCuenta(datos, mes);
  if (!g.total) return '';
  const tipos = [
    ['credito', TIPOS_CUENTA.credito.nombre], ['debito', TIPOS_CUENTA.debito.nombre],
    ['efectivo', TIPOS_CUENTA.efectivo.nombre], ['ahorro', TIPOS_CUENTA.ahorro.nombre], ['sinCuenta', 'Sin cuenta'],
  ].filter(([id]) => id === 'credito' || id === 'debito' || g.porTipo[id] > 0);
  const mayor = g.cuentas[0]?.monto || 1;
  return `
    <section class="tarjeta">
      <h2>¿Con qué pagaste?</h2>
      <p class="nota sin-margen">Gastos de ${nombreMes(mes)} según la cuenta o tarjeta.</p>
      <div class="mini-cifras por-tipo">
        ${tipos.map(([id, nombre]) => `
          <div><span class="suave">${nombre}</span><strong>${pesos(g.porTipo[id])}</strong>
            <small>${Math.round((g.porTipo[id] / g.total) * 100)}% del gasto</small></div>`).join('')}
      </div>
      ${g.cuentas.length ? `
        <ul class="lista grafico-asignaciones">
          ${g.cuentas.map((c) => `
            <li role="img" aria-label="${escapar(c.nombre)}: ${pesos(c.monto)}">
              <div class="fila">
                <span><strong>${escapar(c.nombre)}</strong> <small class="suave">${TIPOS_CUENTA[c.tipo].nombre}${c.banco ? ` · ${escapar(c.banco)}` : ''}</small></span>
                <span><strong>${pesos(c.monto)}</strong></span>
              </div>
              <div class="barra-asignacion"><span style="width:${Math.max(2, Math.round((c.monto / mayor) * 100))}%"></span></div>
            </li>`).join('')}
        </ul>` : ''}
      ${g.porTipo.sinCuenta ? `<p class="nota">${pesos(g.porTipo.sinCuenta)} son gastos sin cuenta asignada (puedes asignarla editándolos en Movimientos).</p>` : ''}
    </section>`;
}

const NOMBRE_ESTADO = { pagado: 'Pagado', pendiente: 'Pendiente', atrasado: 'Atrasado' };

function tarjetaFijos(r) {
  if (!r.fijos.length) return '';
  const pagado = r.fijos.reduce((s, f) => s + f.pagado, 0);
  return `
    <section class="tarjeta">
      <h2>Gastos fijos</h2>
      <p class="nota sin-margen">Pagado ${pesos(pagado)} de ${pesos(r.fijosPlaneados)}</p>
      <ul class="lista">
        ${r.fijos.map((f) => `
          <li>
            <span>
              <strong>${escapar(f.nombre)}</strong>
              <small class="suave bloque">Día ${f.dia} · ${pesos(f.estado === 'pagado' ? f.pagado : f.monto)}</small>
            </span>
            <span class="acciones-fijo">
              <span class="estado ${f.estado}">${f.estado === 'atrasado' ? '! ' : f.estado === 'pagado' ? '✓ ' : ''}${NOMBRE_ESTADO[f.estado]}</span>
              ${f.estado !== 'pagado' ? `<button type="button" class="boton chico" data-accion="pagar" data-id="${f.id}">Pagar</button>` : ''}
            </span>
          </li>`).join('')}
      </ul>
    </section>`;
}

function dibujarMes() {
  const datos = obtener();
  const hoyTexto = hoy();
  const vencimientos = avisosVencimiento(datos, hoyTexto).map((a) => `
    <a class="alerta aviso-tarjeta" role="alert" href="#ajustes">💳 Tu tarjeta <strong>${escapar(nombreCuenta(a.cuenta))}</strong>
      ${textoPlazo(a.dias)} (${fechaLarga(a.fechaVence)}).
      ${a.vencida ? 'Si ya tienes la nueva, anota su vencimiento en Ajustes.' : 'Pide la renovación a tu banco.'}</a>`).join('');
  const sinPlan = !datos.categorias.length && !datos.ingresos.length && !datos.fijos.length;
  if (sinPlan && !datos.movimientos.length) {
    return `
      ${vencimientos}
      <section class="tarjeta">
        <h2>Empieza aquí</h2>
        <p class="suave">La app está vacía. Para ver tu resumen, primero completa en Ajustes:</p>
        <ol class="pasos">
          <li>Tus ingresos esperados</li>
          <li>Tus gastos fijos y su día de pago</li>
          <li>Tus categorías con su presupuesto</li>
        </ol>
        <a class="boton ancho" href="#ajustes">Ir a Ajustes</a>
      </section>`;
  }

  const r = resumenDelMes(datos, estado.mes, hoyTexto);
  const confirmado = ahorroConfirmado(datos, hoyTexto).total;
  const alertas = r.excedidas.map((c) => `
    <div class="alerta" role="alert">⚠ Te pasaste en <strong>${escapar(c.nombre)}</strong> por ${pesos(c.exceso)}. Ese exceso reduce tu ahorro.</div>`).join('');
  const vacioMes = !r.categorias.length && !r.fijos.length && !r.ingresos && !r.gastos;

  return `
    ${vencimientos}
    ${selectorMes()}
    ${vacioMes ? `<section class="tarjeta vacio"><h2>Sin datos para ${nombreMes(estado.mes)}</h2>
      <p>Este mes no tiene plan ni movimientos.</p></section>` : `
      ${alertas}
      ${tarjetaPuedesGastar(r)}
      ${tarjetaAhorro(r, confirmado)}
      ${tarjetaPlanVsReal(r)}
      ${tarjetaCategorias(r)}
      ${tarjetaFijos(r)}
      ${tarjetaEnQueGastaste(r)}
      ${tarjetaPorCuenta(datos, estado.mes)}`}`;
}

// ---------- Vista del año ----------

function grafico(anual) {
  const ancho = 340;
  const alto = 190;
  const izq = 50;  // espacio para los montos del eje
  const abajo = 22; // espacio para los meses
  const arriba = 8;
  const valores = anual.meses.flatMap((m) => (m.situacion === 'futuro' ? [m.meta] : [m.ahorro, m.meta]));
  let max = Math.max(0, ...valores);
  const min = Math.min(0, ...valores);
  if (max === 0 && min === 0) max = 1;
  const altoPlot = alto - arriba - abajo;
  const y = (v) => arriba + ((max - v) / (max - min)) * altoPlot;
  const paso = (ancho - izq) / 12;
  const anchoBarra = Math.min(16, paso - 6);

  // Líneas guía: 0, máximo y mínimo
  const guias = [...new Set([max, 0, min].filter((v, i) => i === 1 || v !== 0))];
  const lineas = guias.map((v) => `
    <line x1="${izq}" x2="${ancho}" y1="${y(v)}" y2="${y(v)}" class="${v === 0 ? 'eje' : 'guia'}"/>
    <text x="${izq - 6}" y="${y(v) + 4}" text-anchor="end" class="texto-eje">${pesosCorto(v)}</text>`).join('');

  const radio = 4;
  const barras = anual.meses.map((m, i) => {
    const centro = izq + paso * i + paso / 2;
    const x = centro - anchoBarra / 2;
    let barra = '';
    if (m.situacion !== 'futuro' && m.ahorro !== 0) {
      const y0 = y(0);
      const y1 = y(m.ahorro);
      const h = Math.abs(y1 - y0);
      const r = Math.min(radio, h, anchoBarra / 2);
      // Barra con la punta redondeada (arriba si es positiva, abajo si es negativa)
      const d = m.ahorro > 0
        ? `M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + anchoBarra - r} Q${x + anchoBarra},${y1} ${x + anchoBarra},${y1 + r} V${y0} Z`
        : `M${x},${y0} V${y1 - r} Q${x},${y1} ${x + r},${y1} H${x + anchoBarra - r} Q${x + anchoBarra},${y1} ${x + anchoBarra},${y1 - r} V${y0} Z`;
      barra = `<path d="${d}" class="barra-ahorro ${m.ahorro > 0 ? 'positivo' : 'negativo'} ${m.situacion === 'en curso' ? 'provisional' : ''}"/>`;
    }
    const meta = m.meta > 0
      ? `<line x1="${centro - paso / 2 + 3}" x2="${centro + paso / 2 - 3}" y1="${y(m.meta)}" y2="${y(m.meta)}" class="marca-meta"/>`
      : '';
    const descripcion = `${nombreMes(m.mes)}: ${m.situacion === 'futuro' ? 'sin datos aún' : `ahorro ${pesos(m.ahorro)}${m.situacion === 'en curso' ? ' (provisional)' : ''}`}${m.meta > 0 ? `, meta ${pesos(m.meta)}` : ''}`;
    return `
      <g class="mes-grafico" tabindex="0" role="img" aria-label="${descripcion}" data-texto="${descripcion}">
        <rect x="${centro - paso / 2}" y="0" width="${paso}" height="${alto}" class="zona-toque"/>
        ${barra}${meta}
        <text x="${centro}" y="${alto - 6}" text-anchor="middle" class="texto-eje ${m.situacion === 'en curso' ? 'actual' : ''}">${nombreMesCorto(m.mes).charAt(0).toUpperCase()}</text>
      </g>`;
  }).join('');

  return `
    <div class="grafico">
      <svg viewBox="0 0 ${ancho} ${alto}" role="group" aria-label="Ahorro por mes">${lineas}${barras}</svg>
      <div class="globo" role="status" aria-live="polite"></div>
    </div>
    <div class="leyenda">
      <span><i class="muestra positivo"></i>Ahorro</span>
      <span><i class="muestra negativo"></i>Ahorro negativo</span>
      <span><i class="muestra meta"></i>Meta</span>
    </div>`;
}

// Barras = gasto real de cada mes; marca = gasto planeado.
function graficoPlanAnual(anual) {
  const ancho = 340;
  const alto = 170;
  const izq = 50;
  const abajo = 22;
  const arriba = 8;
  const max = Math.max(1, ...anual.meses.map((m) => Math.max(m.gastoPlan, m.situacion === 'futuro' ? 0 : m.gastos)));
  const altoPlot = alto - arriba - abajo;
  const y = (v) => arriba + ((max - v) / max) * altoPlot;
  const paso = (ancho - izq) / 12;
  const anchoBarra = Math.min(16, paso - 6);
  const lineas = [max, 0].map((v) => `
    <line x1="${izq}" x2="${ancho}" y1="${y(v)}" y2="${y(v)}" class="${v === 0 ? 'eje' : 'guia'}"/>
    <text x="${izq - 6}" y="${y(v) + 4}" text-anchor="end" class="texto-eje">${pesosCorto(v)}</text>`).join('');
  const barras = anual.meses.map((m, i) => {
    const centro = izq + paso * i + paso / 2;
    const x = centro - anchoBarra / 2;
    const sobre = m.situacion !== 'futuro' && m.gastoPlan > 0 && m.gastos > m.gastoPlan;
    let barra = '';
    if (m.situacion !== 'futuro' && m.gastos > 0) {
      const y0 = y(0);
      const y1 = y(m.gastos);
      const r = Math.min(4, y0 - y1, anchoBarra / 2);
      const d = `M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + anchoBarra - r} Q${x + anchoBarra},${y1} ${x + anchoBarra},${y1 + r} V${y0} Z`;
      barra = `<path d="${d}" class="barra-gasto ${sobre ? 'sobre' : ''} ${m.situacion === 'en curso' ? 'provisional' : ''}"/>`;
    }
    const marca = m.gastoPlan > 0
      ? `<line x1="${centro - paso / 2 + 3}" x2="${centro + paso / 2 - 3}" y1="${y(m.gastoPlan)}" y2="${y(m.gastoPlan)}" class="marca-meta"/>`
      : '';
    const real = m.situacion === 'futuro' ? 'sin datos aún' : `gastaste ${pesos(m.gastos)}${m.situacion === 'en curso' ? ' (provisional)' : ''}`;
    const descripcion = `${nombreMes(m.mes)}: ${real}${m.gastoPlan > 0 ? `, planeado ${pesos(m.gastoPlan)}${sobre ? ' (sobre el plan)' : ''}` : ''}`;
    return `
      <g class="mes-grafico" tabindex="0" role="img" aria-label="${descripcion}" data-texto="${descripcion}">
        <rect x="${centro - paso / 2}" y="0" width="${paso}" height="${alto}" class="zona-toque"/>
        ${barra}${marca}
        <text x="${centro}" y="${alto - 6}" text-anchor="middle" class="texto-eje ${m.situacion === 'en curso' ? 'actual' : ''}">${nombreMesCorto(m.mes).charAt(0).toUpperCase()}</text>
      </g>`;
  }).join('');
  return `
    <div class="grafico">
      <svg viewBox="0 0 ${ancho} ${alto}" role="group" aria-label="Gasto planeado vs real por mes">${lineas}${barras}</svg>
      <div class="globo" role="status" aria-live="polite"></div>
    </div>
    <div class="leyenda">
      <span><i class="muestra gasto"></i>Dentro del plan</span>
      <span><i class="muestra gasto sobre"></i>Sobre el plan</span>
      <span><i class="muestra meta"></i>Planeado</span>
    </div>`;
}

function tarjetaPlanAnual(anual) {
  if (!anual.meses.some((m) => m.gastoPlan > 0)) return '';
  const real = anual.meses.filter((m) => m.situacion !== 'futuro').reduce((s, m) => s + m.gastos, 0);
  const dif = real - anual.gastoPlanHastaHoy;
  const sobre = anual.meses.filter((m) => m.situacion !== 'futuro' && m.gastoPlan > 0 && m.gastos > m.gastoPlan).length;
  return `
    <section class="tarjeta">
      <h2>Gasto planeado vs real</h2>
      <p class="nota sin-margen">Hasta hoy gastaste ${pesos(real)} de ${pesos(anual.gastoPlanHastaHoy)} planeados${dif > 0 ? `: <strong>${pesos(dif)} sobre el plan</strong>` : dif < 0 ? `: ${pesos(-dif)} menos` : ''}. ${sobre ? `${sobre === 1 ? 'Un mes quedó' : `${sobre} meses quedaron`} sobre el plan.` : ''}</p>
      ${graficoPlanAnual(anual)}
    </section>`;
}

function dibujarAnio() {
  const datos = obtener();
  const anio = Number(estado.mes.slice(0, 4));
  const anual = vistaAnual(datos, anio, hoy());
  const cumplido = porcentaje(anual.ahorro, anual.meta);

  return `
    <div class="selector-mes">
      <button type="button" data-accion="anio-anterior" aria-label="Año anterior">‹</button>
      <span>${anio}</span>
      <button type="button" data-accion="anio-siguiente" aria-label="Año siguiente">›</button>
    </div>
    <section class="tarjeta verde">
      <div class="etiqueta">Ahorro del año</div>
      <div class="cifra-grande ${anual.ahorro < 0 ? 'negativo' : ''}">${pesos(anual.ahorro)}</div>
      ${anual.meta > 0 ? `
        <div class="barra verde" role="img" aria-label="${cumplido}% de la meta anual"><span style="width:${cumplido}%"></span></div>
        <p class="nota">${cumplido}% de la meta del año (${pesos(anual.meta)}).</p>` : ''}
      <div class="mini-cifras">
        <div><span class="suave">Ingresos</span><strong>${pesos(anual.ingresos)}</strong></div>
        <div><span class="suave">Gastos</span><strong>${pesos(anual.gastos)}</strong></div>
      </div>
      <p class="nota">Incluye el mes en curso, que todavía es provisional.</p>
    </section>

    <section class="tarjeta">
      <h2>Ahorro por mes</h2>
      ${grafico(anual)}
    </section>

    ${tarjetaPlanAnual(anual)}

    <section class="tarjeta">
      <h2>Detalle por mes</h2>
      <div class="tabla-envoltura">
        <table class="tabla">
          <thead><tr><th>Mes</th><th>Ingresos</th><th>Gastos</th><th>Ahorro</th><th>Meta</th></tr></thead>
          <tbody>
            ${anual.meses.map((m) => `
              <tr class="${m.situacion}">
                <td>${nombreMesCorto(m.mes)}${m.situacion === 'en curso' ? '*' : ''}</td>
                <td>${m.situacion === 'futuro' ? '–' : pesos(m.ingresos)}</td>
                <td>${m.situacion === 'futuro' ? '–' : pesos(m.gastos)}</td>
                <td class="${m.ahorro < 0 ? 'negativo' : ''}">${m.situacion === 'futuro' ? '–' : pesos(m.ahorro)}</td>
                <td>${m.meta ? pesos(m.meta) : '–'}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <p class="nota">* Mes en curso (provisional).</p>
    </section>`;
}

// ---------- Pantalla ----------

export function dibujarResumen() {
  const datos = obtener();
  const vacia = !datos.categorias.length && !datos.ingresos.length && !datos.fijos.length && !datos.movimientos.length;
  if (vacia) return dibujarMes();
  const vistas = { mes: dibujarMes, anio: dibujarAnio, cuentas: dibujarCuentas };
  return selectorVista() + vistas[vista]();
}

export function alMostrarResumen(pantalla) {
  // Globo con el detalle de cada mes del gráfico (al tocar o pasar el mouse)
  pantalla.querySelectorAll('.grafico').forEach(conectarGrafico);
}

function conectarGrafico(grafico) {
  const globo = grafico.querySelector('.globo');
  const mostrarGlobo = (evento) => {
    const grupo = evento.target.closest('.mes-grafico');
    if (!grupo) return;
    grafico.querySelectorAll('.mes-grafico').forEach((g) => g.classList.toggle('activo', g === grupo));
    globo.textContent = grupo.dataset.texto;
    globo.classList.add('visible');
  };
  grafico.addEventListener('pointerover', mostrarGlobo);
  grafico.addEventListener('click', mostrarGlobo);
  grafico.addEventListener('focusin', mostrarGlobo);
  grafico.addEventListener('pointerleave', () => {
    globo.classList.remove('visible');
    grafico.querySelectorAll('.mes-grafico').forEach((g) => g.classList.remove('activo'));
  });
}

function hojaPagar(fijoId) {
  const datos = obtener();
  const r = resumenDelMes(datos, estado.mes, hoy());
  const fijo = r.fijos.find((f) => f.id === fijoId);
  if (!fijo) return;
  // Fecha propuesta: hoy si es el mes actual; si no, el día de pago de ese mes.
  const fecha = estado.mes === mesDe(hoy()) ? hoy() : `${estado.mes}-${String(fijo.dia).padStart(2, '0')}`;

  abrirHoja({
    titulo: `Pagar ${escapar(fijo.nombre)}`,
    cuerpo: formularioMovimiento({ tipo: 'gasto', fijoId, monto: fijo.monto, fecha }),
    botones: [{ texto: 'Registrar pago', accion: 'pagar' }],
  }, (accion, form) => {
    let pago;
    try {
      pago = agregarMovimiento(datos, leerFormularioMovimiento(form));
    } catch (error) {
      errorHoja(error.message);
      return false;
    }
    if (guardar()) avisar(`Pago de ${fijo.nombre} registrado.`);
    else avisar('No se pudo guardar. Revisa el espacio del teléfono.');
    redibujar();
    setTimeout(() => ofrecerCubrir(pago), 0);
    return true;
  });
  conectarFormulario(document.querySelector('#hoja form'));
  document.activeElement?.blur();
}

export function alTocarResumen(accion, boton) {
  if (accion === 'vista-mes') { vista = 'mes'; redibujar(); }
  if (accion === 'vista-anio') { vista = 'anio'; redibujar(); }
  if (accion === 'vista-cuentas') { vista = 'cuentas'; redibujar(); }
  if (accion === 'anio-anterior') { estado.mes = sumarMeses(estado.mes, -12); redibujar(); }
  if (accion === 'anio-siguiente') { estado.mes = sumarMeses(estado.mes, 12); redibujar(); }
  if (accion === 'pagar') hojaPagar(boton.dataset.id);
  if (accion === 'pagar-deuda' || accion === 'cobrar') hojaDeuda(boton.dataset.id);
}
