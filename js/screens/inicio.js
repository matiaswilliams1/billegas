// «Mi negocio»: el Capital General y la cartera con todos los que deben.
import { registrarPantalla, ir, repintar } from '../ui/router.js';
import { html, montar, delegar, boton, cifra, fila, toast, toqueRepetido } from '../ui/ui.js';
import * as store from '../data/store.js';
import * as sync from '../data/sync.js';
import { estadoGuia } from '../data/esquema.js';
import { hoy, formatoCorto } from '../core/fechas.js';
import { formatoPesos as $p } from '../core/dinero.js';
import { textoPromesa } from '../core/promesa.js';
import { capitalTotal } from '../core/capital.js';
import { quienMeDebe } from '../core/clientes.js';
import { estadoPrestamo, cuotasQueDebe } from '../core/prestamos.js';
import { valorInventario } from '../core/inventario.js';
import { abrirFormCuenta, iniciales } from './cuentas.js';
import { abrirFormPrestamo } from './prestamo-form.js';
import { abrirAbono, noPago, abrirPromesa } from './prestamo-acciones.js';

const sinTildes = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let busqueda = '';

// Las filas del Capital General salen de las mismas cuentas que el total: siempre suman exacto.
export function filasCapital(datos, hoyF) {
  const cap = capitalTotal(datos, hoyF);
  const de = (f) => cap.cuentas.detalle.filter(f).reduce((s, c) => s + c.saldo, 0);
  const inversion = cap.cuentas.detalle.some((c) => c.tipo === 'inversion');
  return {
    total: cap.total,
    filas: [
      ['Efectivo', de((c) => c.tipo === 'efectivo')],
      ['Bancos', de((c) => c.tipo !== 'efectivo' && c.tipo !== 'inversion')],
      ...(inversion ? [['Inversión', cap.inversiones]] : []),
      ['Cartera', cap.cartera.total],
    ],
  };
}

// Lo que entró hoy en abonos: de todos o de un solo cliente.
export function abonosDeHoy(datos, hoyF, clienteId = null) {
  const suyos = new Set(datos.prestamos.filter((p) => !p.deleted && (!clienteId || p.clienteId === clienteId)).map((p) => p.id));
  return datos.pagos.filter((g) => !g.deleted && g.tipo === 'pago' && g.fecha === hoyF && suyos.has(g.prestamoId)).reduce((s, g) => s + g.valor, 0);
}

// Lo que se le puede cobrar hoy: lo vencido más la cuota de hoy, sin contar a quien ya dijo que no.
export function cobroDeHoy(datos, persona, hoyF) {
  const r = { ids: [], valor: 0, cuotas: 0 };
  let sinCuotas = false;
  for (const i of persona.items) {
    const p = datos.prestamos.find((x) => x.id === i.id);
    if (!p) continue;
    const est = estadoPrestamo(p, datos.pagos, hoyF);
    const abierto = p.abierto || p.fiado;
    const toca = abierto ? !!p.fechaCobro && p.fechaCobro <= hoyF && i.promesa?.estado !== 'espera' : est.aCobrarHoy > 0;
    if (!toca || est.marcaHoy?.tipo === 'nopago') continue;
    r.ids.push(p.id);
    r.valor += abierto ? est.saldo : est.aCobrarHoy;
    if (abierto) sinCuotas = true; else r.cuotas += cuotasQueDebe(est);
  }
  if (sinCuotas) r.cuotas = 0; // mezclado con un fiado, «debe N cuotas» no explicaría el valor
  return r;
}

// Por qué hay que cobrarle, sin el valor.
export function motivoCobro(persona, cobro) {
  const n = cobro.cuotas, dias = persona.diasAtraso;
  if (!(dias > 0)) return 'Le toca hoy';
  return n > 0 ? `Debe ${n} cuota${n === 1 ? '' : 's'}` : `Atrasado ${dias} día${dias === 1 ? '' : 's'}`;
}

export const botonesCobro = ({ id, nombre }, ids) => html`<div class="bi-botones">
      ${boton('Abonó', { attrs: { 'data-accion': 'abono', 'data-id': id, 'aria-label': `${nombre} abonó` } })}
      ${boton('No abonó', { variante: 'secundario', attrs: { 'data-accion': 'nopago', 'data-ids': ids.join(' '), 'aria-label': `${nombre} no abonó` } })}
    </div>`;

export async function anotarCobro(ev, el) {
  if (el.dataset.accion === 'abono') { await abrirAbono(el.dataset.id, { soloHoy: true }); return; }
  if (el.disabled || toqueRepetido(ev)) return;
  el.disabled = true; // evita doble toque mientras se guarda
  try {
    const sinCuotas = []; // todas en una sola pregunta, no una por cuenta
    for (const id of el.dataset.ids.split(' ')) {
      const p = store.obtener('prestamos', id);
      if (p?.fiado || p?.abierto) sinCuotas.push(id); else await noPago(id);
    }
    if (sinCuotas.length) await abrirPromesa(sinCuotas);
  } finally { el.disabled = false; }
}

// La línea corta de cada deudor: [lo que abonó hoy, lo que sigue].
export function lineaCliente(datos, persona, hoyF, cobro = cobroDeHoy(datos, persona, hoyF)) {
  if (persona.items.some((i) => i.noPagoHoy)) return ['', 'No abonó hoy'];
  const abono = abonosDeHoy(datos, hoyF, persona.clienteId);
  const antes = abono > 0 ? `✓ Abonó hoy ${$p(abono)}` : '';
  const promesa = !cobro.ids.length && persona.items.find((i) => i.promesa?.estado === 'espera')?.promesa;
  if (promesa) return [antes, textoPromesa(promesa, hoyF)];
  if (persona.diasAtraso > 0) return [antes, `${motivoCobro(persona, cobro)}${cobro.valor > 0 ? ` · ${$p(cobro.valor)}` : ''}`];
  if (cobro.valor > 0) return [antes, antes ? `faltan ${$p(cobro.valor)}` : `${motivoCobro(persona, cobro)} · ${$p(cobro.valor)}`];
  const prox = persona.items.map((i) => i.fecha).filter((f) => f && f >= hoyF).sort()[0];
  if (!prox) return [antes, antes ? '' : 'Al día'];
  return [antes, `${antes ? '' : 'Al día · '}paga el ${formatoCorto(prox)}`];
}

// Cómo va el día, en una frase. `cobros`: lo que falta cobrarle hoy a cada persona.
export function fraseDelDia(datos, cobros, hoyF) {
  const faltan = cobros.filter((c) => c.valor > 0);
  const valor = faltan.reduce((s, c) => s + c.valor, 0);
  const entro = abonosDeHoy(datos, hoyF);
  const a = `${$p(valor)} a ${faltan.length} ${faltan.length === 1 ? 'persona' : 'personas'}`;
  if (faltan.length) return entro > 0 ? `Hoy recogiste ${$p(entro)}. Te falta cobrar ${a}` : `Hoy te toca cobrar ${a}`;
  return entro > 0 ? `¡Listo lo de hoy! Recogiste ${$p(entro)}` : 'Hoy no te queda nadie por cobrar';
}

// Lo que cambió desde la última vez que se vio la cartera se ilumina un momento.
const DURA_CAMBIO = 1400;
let visto = new Map();
const cambiados = new Map();
function marcarCambios(cont) {
  const ahora = new Map(), t = Date.now();
  for (const el of cont.querySelectorAll('[data-clave]')) {
    const k = el.dataset.clave, texto = el.textContent;
    ahora.set(k, texto);
    if (visto.size && visto.get(k) !== texto) cambiados.set(k, t);
    const paso = t - (cambiados.get(k) ?? -Infinity);
    if (paso >= DURA_CAMBIO) continue;
    el.classList.add('cambio');
    el.style.animationDelay = `-${paso}ms`; // si se vuelve a pintar, sigue donde iba
  }
  visto = ahora;
}

function tarjetaCapital(d, h) {
  const { total, filas } = filasCapital(d, h);
  const hayProductos = d.productos.some((p) => !p.deleted);
  return html`<div class="pila pila--chica"><section class="billete" aria-label="Capital General">
    <img class="capital__chonchito" src="./icons/chonchito.webp" alt="">
    <div class="billete__rotulo">Capital General</div>
    <div class="billete__total${$p(total).length > 11 ? ' billete__total--largo' : ''}" data-clave="total">${cifra(total, { tam: 'xl', signo: total < 0 })}</div>
    <dl class="billete__pie">${filas.map(([n, v]) => html`<div><dt>${n}</dt><dd data-clave="${n}">${$p(v)}</dd></div>`)}</dl>
  </section>
  ${hayProductos ? html`<p class="bi-merc">Mercancía en inventario: ${$p(valorInventario(d))} (no se suma)</p>` : ''}</div>`;
}

function filaCliente(d, p, h, cobro) {
  const hoyIds = cobro.ids;
  const [abono, resto] = lineaCliente(d, p, h, cobro);
  const rojo = p.diasAtraso > 0 || p.items.some((i) => i.noPagoHoy);
  return html`<div class="bi-cliente${hoyIds.length ? ' bi-cliente--hoy' : ''}" data-nombre="${sinTildes(p.nombre)}" data-clave="${p.clave}">
    <a class="bi-fila__cab" href="#/cliente?id=${p.clienteId}">
      <span class="fila__avatar${rojo ? ' fila__avatar--rojo' : ''}" aria-hidden="true">${iniciales(p.nombre)}</span>
      <span class="bi-fila__txt">
        <span class="bi-fila__l1"><strong>${p.nombre}</strong>${cifra(p.total, { tam: 's' })}</span>
        ${rojo ? html`${abono ? html`<span class="bi-abono">${abono}</span>` : ''}<span class="bi-atraso">${resto}</span>`
    : html`<span class="texto-2">${abono ? html`<span class="bi-abono">${abono}</span>` : ''}${abono && resto ? ' · ' : ''}${resto}</span>`}
      </span>
    </a>
    ${hoyIds.length ? botonesCobro({ id: p.clienteId, nombre: p.nombre }, hoyIds) : ''}
  </div>`;
}

registrarPantalla('inicio', {
  titulo: 'Mi negocio',
  pestaña: 'inicio',
  vivo: true,
  render(cont) {
    // Guía a medias: se vuelve al paso donde iba. «replace» para que «atrás» no dé vueltas.
    const paso = store.ajustes().guia;
    if (Number.isInteger(paso)) { location.replace(`#/guia?paso=${paso}`); return undefined; }
    const d = store.datos(), h = hoy();
    const vacia = !d.cuentas.some((c) => !c.archivada) && !d.prestamos.length;
    let quitarSync = null;
    if (vacia) {
      if (estadoGuia(store.ajustes(), d) === 'mostrar') {
        // Aparato nuevo con Google: se espera la primera copia para no preguntar lo que ya está guardado.
        if (localStorage.getItem('billegas.modo') === 'local' || ['sincronizado', 'pendiente'].includes(sync.estado().tipo)) { location.replace('#/guia?paso=1'); return undefined; }
        quitarSync = sync.suscribir((est) => { if (['sincronizado', 'pendiente'].includes(est.tipo)) repintar(); });
      }
      montar(cont, html`<div class="vacia">
        <div class="vacia__titulo">Tu negocio, en una sola parte</div>
        <p class="vacia__texto">Anota a quién le prestas y aquí ves tu capital y quién te debe.</p>
        <div class="pila">
          ${boton('Nuevo préstamo', { bloque: true, attrs: { 'data-accion': 'prestamo' } })}
          ${boton('Agregar mis cuentas', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'cuenta' } })}
          ${boton('Pegar mi lista', { variante: 'texto', bloque: true, attrs: { 'data-accion': 'importar' } })}
        </div></div>`);
    } else {
      const q = quienMeDebe(d, h);
      const n = q.personas.length;
      // Primero quienes hay que cobrar hoy (o están atrasados); el resto conserva el orden de la cartera.
      const filas = q.personas.map((p) => ({ p, cobro: cobroDeHoy(d, p, h) })).sort((a, b) => !!b.cobro.ids.length - !!a.cobro.ids.length);
      const deben = new Set(q.personas.map((p) => p.clienteId));
      const sinDeuda = d.clientes.filter((c) => !deben.has(c.id)).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
      montar(cont, html`<div class="pila bi-inicio">
        <div class="pila bi-lado">
          ${tarjetaCapital(d, h)}
          ${!n ? '' : filas.some((f) => f.cobro.ids.length) || d.pagos.some((g) => g.fecha === h)
            ? html`<a class="bi-frase" href="#/ruta"><span>${fraseDelDia(d, filas.map((f) => f.cobro), h)}</span><span class="bi-frase__ir">Ver ruta</span></a>`
            : html`<p class="bi-frase">${fraseDelDia(d, filas.map((f) => f.cobro), h)}</p>`}
        </div>
        <section class="pila pila--chica">
          <h2 class="seccion-titulo">Cartera general${n ? ` · ${n} ${n === 1 ? 'cliente' : 'clientes'}` : ''}</h2>
          ${n > 8 ? html`<input type="search" class="campo__control" data-buscar placeholder="Buscar cliente" aria-label="Buscar cliente" value="${busqueda}">` : ''}
          ${n ? html`<div class="lista">${filas.map(({ p, cobro }) => filaCliente(d, p, h, cobro))}</div>`
            : html`<p class="texto-2">${abonosDeHoy(d, h) > 0 ? `¡Listo lo de hoy! Recogiste ${$p(abonosDeHoy(d, h))}. Nadie te debe.` : 'Nadie te debe.'}</p>${boton('Nuevo préstamo', { bloque: true, attrs: { 'data-accion': 'prestamo' } })}`}
          ${sinDeuda.length ? html`<details class="detalles bi-otras"><summary>Ver clientes que no deben (${sinDeuda.length})</summary>
            <div class="lista">${sinDeuda.map((c) => fila({ titulo: c.nombre, ruta: `cliente?id=${c.id}` }))}</div></details>` : ''}
        </section>
      </div>`);
      marcarCambios(cont);
    }

    const filtrar = () => {
      const q = sinTildes(busqueda);
      cont.querySelectorAll('[data-nombre]').forEach((f) => { f.hidden = !f.dataset.nombre.includes(q); });
    };
    const buscar = cont.querySelector('[data-buscar]');
    if (!buscar) busqueda = '';
    filtrar();
    const alBuscar = (ev) => { if (ev.target.matches('[data-buscar]')) { busqueda = ev.target.value; filtrar(); } };
    cont.addEventListener('input', alBuscar);

    const quitarClics = delegar(cont, 'click', '[data-accion]', async (ev, el) => {
      const a = el.dataset.accion;
      try {
        if (a === 'prestamo') await abrirFormPrestamo();
        else if (a === 'cuenta') await abrirFormCuenta();
        else if (a === 'importar') ir('importar');
        else if (a === 'abono' || a === 'nopago') await anotarCobro(ev, el);
      } catch (e) { console.error('Mi negocio:', e?.message); toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' }); }
    });
    return () => { quitarClics(); quitarSync?.(); cont.removeEventListener('input', alBuscar); };
  },
});
