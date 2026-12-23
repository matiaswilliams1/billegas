// «Mi negocio»: el Capital General y la cartera con todos los que deben.
import { registrarPantalla, ir, repintar } from '../ui/router.js';
import { html, montar, delegar, boton, cifra, fila, toast, toqueRepetido } from '../ui/ui.js';
import * as store from '../data/store.js';
import * as sync from '../data/sync.js';
import { estadoGuia } from '../data/esquema.js';
import { hoy, formatoCorto } from '../core/fechas.js';
import { formatoPesos as $p } from '../core/dinero.js';
import { capitalTotal } from '../core/capital.js';
import { quienMeDebe } from '../core/clientes.js';
import { estadoPrestamo, cuotasQueDebe } from '../core/prestamos.js';
import { valorInventario } from '../core/inventario.js';
import { abrirFormCuenta } from './cuentas.js';
import { abrirFormPrestamo } from './prestamo-form.js';
import { abrirAbono, noPago } from './prestamo-acciones.js';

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

// La línea corta de cada deudor.
export function lineaCliente(datos, persona, hoyF) {
  if (persona.items.some((i) => i.noPagoHoy)) return 'No abonó hoy';
  if (persona.diasAtraso > 0) {
    const n = persona.items.filter((i) => i.diasAtraso > 0).reduce((s, i) => {
      const p = datos.prestamos.find((x) => x.id === i.id);
      return s + (p && !p.abierto && !p.fiado ? cuotasQueDebe(estadoPrestamo(p, datos.pagos, hoyF)) : 0);
    }, 0);
    return n > 0 ? `Debe ${n} cuota${n === 1 ? '' : 's'}` : `Atrasado ${persona.diasAtraso} día${persona.diasAtraso === 1 ? '' : 's'}`;
  }
  const prox = persona.items.map((i) => i.fecha).filter((f) => f && f >= hoyF).sort()[0];
  if (!prox) return 'Al día';
  return prox === hoyF ? 'Le toca pagar hoy' : `Al día · paga el ${formatoCorto(prox)}`;
}

function tarjetaCapital(d, h) {
  const { total, filas } = filasCapital(d, h);
  const hayProductos = d.productos.some((p) => !p.deleted);
  return html`<div class="pila pila--chica"><section class="billete" aria-label="Capital General">
    <div class="billete__rotulo">Capital General</div>
    ${cifra(total, { tam: 'xl', signo: total < 0 })}
    <dl class="billete__pie">${filas.map(([n, v]) => html`<div><dt>${n}</dt><dd>${$p(v)}</dd></div>`)}</dl>
  </section>
  ${hayProductos ? html`<p class="bi-merc">Mercancía en inventario: ${$p(valorInventario(d))} (no se suma)</p>` : ''}</div>`;
}

// Lo que se le puede cobrar hoy: lo vencido más la cuota de hoy, sin contar a quien ya dijo que no.
export function deHoy(datos, persona, hoyF) {
  return persona.items.map((i) => {
    const p = datos.prestamos.find((x) => x.id === i.id);
    if (!p) return null;
    const est = estadoPrestamo(p, datos.pagos, hoyF);
    const toca = p.abierto || p.fiado ? !!p.fechaCobro && p.fechaCobro <= hoyF : est.aCobrarHoy > 0;
    return toca && est.marcaHoy?.tipo !== 'nopago' ? p.id : null;
  }).filter(Boolean);
}

function filaCliente(d, p, h, hoyIds) {
  return html`<div class="bi-cliente${hoyIds.length ? ' bi-cliente--hoy' : ''}" data-nombre="${sinTildes(p.nombre)}">
    <a class="bi-fila__cab" href="#/cliente?id=${p.clienteId}">
      <span class="bi-fila__l1"><strong>${p.nombre}</strong>${cifra(p.total, { tam: 's' })}</span>
      <span class="${p.diasAtraso > 0 || p.items.some((i) => i.noPagoHoy) ? 'bi-atraso' : 'texto-2'}">${lineaCliente(d, p, h)}</span>
    </a>
    ${hoyIds.length ? html`<div class="bi-botones">
      ${boton('Abonó', { attrs: { 'data-accion': 'abono', 'data-id': p.clienteId, 'aria-label': `${p.nombre} abonó` } })}
      ${boton('No abonó', { variante: 'secundario', attrs: { 'data-accion': 'nopago', 'data-ids': hoyIds.join(' '), 'aria-label': `${p.nombre} no abonó` } })}
    </div>` : ''}
  </div>`;
}

registrarPantalla('inicio', {
  titulo: 'Mi negocio',
  pestaña: 'inicio',
  vivo: true,
  render(cont) {
    const d = store.datos(), h = hoy();
    const vacia = !d.cuentas.some((c) => !c.archivada) && !d.prestamos.length;
    let quitarSync = null;
    if (vacia) {
      if (estadoGuia(store.ajustes(), d) === 'mostrar') {
        // Aparato nuevo con Google: se espera la primera copia para no preguntar lo que ya está guardado.
        if (localStorage.getItem('billegas.modo') === 'local' || ['sincronizado', 'pendiente'].includes(sync.estado().tipo)) { ir('guia'); return undefined; }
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
      const filas = q.personas.map((p) => ({ p, ids: deHoy(d, p, h) })).sort((a, b) => !!b.ids.length - !!a.ids.length);
      const deben = new Set(q.personas.map((p) => p.clienteId));
      const sinDeuda = d.clientes.filter((c) => !deben.has(c.id)).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
      montar(cont, html`<div class="pila pila--grande">
        ${tarjetaCapital(d, h)}
        <section class="pila pila--chica">
          <h2 class="seccion-titulo">Cartera general · ${n} ${n === 1 ? 'cliente' : 'clientes'} · ${$p(q.total)}</h2>
          ${n > 8 ? html`<input type="search" class="campo__control" data-buscar placeholder="Buscar cliente" aria-label="Buscar cliente" value="${busqueda}">` : ''}
          ${n ? html`<div class="lista">${filas.map(({ p, ids }) => filaCliente(d, p, h, ids))}</div>`
            : html`<p class="texto-2">Nadie te debe.</p>${boton('Nuevo préstamo', { bloque: true, attrs: { 'data-accion': 'prestamo' } })}`}
          ${sinDeuda.length ? html`<details class="detalles bi-otras"><summary>Ver clientes que no deben (${sinDeuda.length})</summary>
            <div class="lista">${sinDeuda.map((c) => fila({ titulo: c.nombre, ruta: `cliente?id=${c.id}` }))}</div></details>` : ''}
        </section>
      </div>`);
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
        else if (a === 'abono') await abrirAbono(el.dataset.id, { soloHoy: true });
        else if (a === 'nopago') {
          if (el.disabled || toqueRepetido(ev)) return;
          el.disabled = true; // evita doble toque mientras se guarda
          try { for (const id of el.dataset.ids.split(' ')) await noPago(id); } finally { el.disabled = false; }
        }
      } catch (e) { console.error('Mi negocio:', e?.message); toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' }); }
    });
    return () => { quitarClics(); quitarSync?.(); cont.removeEventListener('input', alBuscar); };
  },
});
