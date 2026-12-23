// «Ruta de cobro»: a quién visitar hoy, en orden, con una sola visita abierta.
import * as store from '../data/store.js';
import { registrarPantalla, repintar } from '../ui/router.js';
import { html, boton, cifra, fila, icono, listaVacia, toast } from '../ui/ui.js';
import { hoy } from '../core/fechas.js';
import { formatoPesos as $p } from '../core/dinero.js';
import { quienMeDebe, ordenarPorRuta } from '../core/clientes.js';
import { textoPromesa } from '../core/promesa.js';
import { cobroDeHoy, motivoCobro, botonesCobro, anotarCobro, abonosDeHoy } from './inicio.js';
import { pintar, hojaForm } from './cuentas.js';
import { enlaceMapa, lugarMapa, abrirDireccion } from './clientes.js';
import { avisoConDeshacer } from './inventario.js';
import { abrirCierre } from './cierre.js';

const enOrden = (datos) => ordenarPorRuta((datos.clientes || []).filter((c) => !c.deleted), datos.ajustes?.rutaOrden, (c) => c.id, (c) => c.createdAt);

/** Las visitas de hoy en orden. `ids`: lo que falta por anotar; vacío = ya visitado. */
export function rutaDeHoy(datos, hoyF) {
  const personas = new Map(quienMeDebe(datos, hoyF).personas.map((p) => [p.clienteId, p]));
  const marcados = new Set(datos.pagos.filter((g) => !g.deleted && g.fecha === hoyF && (g.tipo === 'pago' || g.tipo === 'nopago')).map((g) => g.prestamoId));
  // En una cuenta sin cuotas, anotar para cuándo quedó también es haber pasado.
  const anotado = (p) => marcados.has(p.id) || (!!(p.abierto || p.fiado) && !!p.promesa?.en && hoy(new Date(p.promesa.en)) === hoyF);
  return enOrden(datos).flatMap((c) => {
    const hechos = new Set(datos.prestamos.filter((p) => !p.deleted && p.clienteId === c.id && anotado(p)).map((p) => p.id));
    const persona = personas.get(c.id) || { clienteId: c.id, items: [], diasAtraso: 0 };
    const cobro = cobroDeHoy(datos, persona, hoyF);
    const ids = cobro.ids.filter((id) => !hechos.has(id));
    if (!ids.length && !hechos.size) return [];
    return [{ id: c.id, nombre: c.nombre, direccion: String(c.direccion || '').trim(), lugar: lugarMapa(c), persona, cobro, ids }];
  });
}

/** La escogida si le falta; si no, la que sigue después de ella; si no, la primera que falte. */
export function paradaAbierta(ruta, escogida) {
  const i = ruta.findIndex((r) => r.id === escogida);
  const sigue = i < 0 ? null : ruta.slice(i).find((r) => r.ids.length);
  return (sigue || ruta.find((r) => r.ids.length))?.id ?? null;
}

/** `lugar` 0: antes de otras[0]; k: después de otras[k-1]. Los demás no se mueven entre sí. */
export function moverParada(orden, id, otras, lugar) {
  const out = orden.filter((x) => x !== id);
  out.splice(lugar > 0 ? out.indexOf(otras[lugar - 1]) + 1 : out.indexOf(otras[0]), 0, id);
  return out;
}

let escogida = null;
let ver = null; // la que se acaba de tocar: se deja a la vista
let enfocar = null; // el número que se acaba de cambiar: recupera el foco

function parada(h, r, i, faltan, abierta) {
  const promesa = r.persona.items.find((x) => x.promesa)?.promesa;
  const donde = r.direccion || 'Punto guardado en el mapa';
  const cab = html`<span class="bi-fila__l1"><strong>${r.nombre}</strong>${cifra(r.cobro.valor, { tam: 's' })}</span>`;
  return html`<li class="rt-parada${abierta ? ' rt-parada--abierta' : ''}" data-parada="${r.id}">
    ${faltan.length > 1 ? html`<button type="button" class="rt-num" data-accion="puesto" data-id="${r.id}" aria-label="${r.nombre} va en el puesto ${i + 1}. Cambiar">${i + 1}</button>` : html`<span class="rt-num">${i + 1}</span>`}
    ${!abierta ? html`<button type="button" class="rt-caja" data-accion="abrir" data-id="${r.id}">${cab}${r.lugar ? html`<span class="texto-2">${donde}</span>` : ''}</button>`
    : html`<div class="rt-caja">
      <a class="bi-fila__cab" href="#/cliente?id=${r.id}"><span class="bi-fila__txt">${cab}
        <span class="${r.persona.diasAtraso > 0 ? 'bi-atraso' : 'texto-2'}">${motivoCobro(r.persona, r.cobro)}${promesa ? ` · ${textoPromesa(promesa, h)}` : ''}</span></span></a>
      <button type="button" class="rt-dir" data-accion="direccion" data-id="${r.id}">${r.lugar ? html`<span>${donde}</span>${icono('editar', { tam: 20 })}` : '+ Agregar dirección'}</button>
      ${r.lugar ? html`<a class="btn btn--secundario btn--bloque" data-llegar target="_blank" rel="noopener" href="${enlaceMapa([r.lugar])}">${icono('mapa', { tam: 20 })}Cómo llegar</a>` : ''}
      ${botonesCobro({ id: r.id, nombre: r.nombre }, r.ids)}
    </div>`}
  </li>`;
}

/** Hoja para escoger después de quién va: devuelve el lugar (ver moverParada) o null. */
function preguntarPuesto(nombre, i, otras) {
  return hojaForm({
    titulo: `¿Después de quién va ${nombre}?`,
    contenido: html`<div class="pila"><p class="texto-2">Ahora va en el puesto ${i + 1}.</p>
      ${[null, ...otras].map((o, k) => (k === i ? '' : boton(`${k + 1}. ${o ? `Después de ${o.nombre}` : 'De primero'}`, { variante: 'secundario', bloque: true, attrs: { 'data-lugar': k } })))}</div>`,
  }, (el, cerrar) => el.addEventListener('click', (ev) => { const b = ev.target.closest('[data-lugar]'); if (b) cerrar(Number(b.dataset.lugar)); }));
}

function resumen(d, h, faltan, visitadas) {
  const conDir = faltan.filter((r) => r.lugar).map((r) => r.lugar);
  const sinDir = faltan.length - conDir.length;
  const total = faltan.length + visitadas.length;
  const entro = abonosDeHoy(d, h);
  return html`<section class="rt-resumen">
    <div class="rt-resumen__l"><h2>${faltan.length === 1 ? 'Te falta 1 visita' : `Te faltan ${faltan.length} visitas`}</h2>${cifra(faltan.reduce((s, r) => s + r.cobro.valor, 0), { tam: 'l' })}</div>
    ${visitadas.length ? html`<div class="rt-barra" aria-hidden="true"><span style="width:${Math.round((visitadas.length / total) * 100)}%"></span></div>
    <p class="texto-2">Llevas ${visitadas.length} de ${total}${entro > 0 ? ` · recogiste ${$p(entro)}` : ''}</p>` : ''}
    ${conDir.length > 1 ? html`<a class="btn btn--secundario btn--bloque" data-mapa target="_blank" rel="noopener" href="${enlaceMapa(conDir)}">${icono('mapa', { tam: 20 })}${conDir.length > 10 ? 'Ver las próximas 10 en el mapa' : 'Ver la ruta en el mapa'}</a>
    ${sinDir ? html`<p class="texto-3 pequeno">${sinDir === 1 ? '1 no tiene dirección y no sale en el mapa.' : `${sinDir} no tienen dirección y no salen en el mapa.`}</p>` : ''}` : ''}
  </section>`;
}

function filaVisitada(d, h, r) {
  const abono = abonosDeHoy(d, h, r.id);
  const promesa = r.persona.items.find((x) => x.promesa)?.promesa;
  const subtitulo = abono > 0 ? `Abonó ${$p(abono)}${r.cobro.valor > 0 ? ` · faltan ${$p(r.cobro.valor)}` : ''}` : promesa ? textoPromesa(promesa, h) : 'No abonó';
  return fila({ titulo: r.nombre, subtitulo, avatar: abono > 0 ? '✓' : '✕', ruta: `cliente?id=${r.id}` });
}

registrarPantalla('ruta', {
  titulo: 'Ruta de cobro',
  pestaña: 'inicio',
  atras: 'inicio',
  vivo: true,
  render(cont) {
    const d = store.datos(), h = hoy();
    const ruta = rutaDeHoy(d, h);
    const faltan = ruta.filter((r) => r.ids.length);
    const visitadas = ruta.filter((r) => !r.ids.length);
    const abierta = paradaAbierta(ruta, escogida);
    const entro = abonosDeHoy(d, h);
    const cambiarPuesto = async (id) => {
      const i = faltan.findIndex((r) => r.id === id);
      const otras = faltan.filter((r) => r.id !== id);
      const lugar = await preguntarPuesto(faltan[i].nombre, i, otras);
      if (lugar === null) return;
      const antes = store.ajustes().rutaOrden || [];
      enfocar = id;
      try {
        await store.guardarAjustes({ rutaOrden: moverParada(enOrden(store.datos()).map((c) => c.id), id, otras.map((r) => r.id), lugar) });
        avisoConDeshacer(`${faltan[i].nombre} va en el puesto ${lugar + 1}`, () => store.guardarAjustes({ rutaOrden: antes }));
      } catch (e) { console.error('Ruta de cobro:', e?.message); toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' }); }
    };
    const anotar = async (el, ev) => {
      try { await anotarCobro(ev, el); }
      catch (e) { console.error('Ruta de cobro:', e?.message); toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' }); }
    };

    pintar(cont, !ruta.length ? listaVacia({ titulo: 'Hoy no tienes a quién visitar', texto: 'El día que a alguien le toque pagar, sale aquí.', accion: { texto: 'Ir a Mi negocio', ruta: 'inicio' } })
      : html`<div class="pila rt">
      ${faltan.length ? html`${resumen(d, h, faltan, visitadas)}
      <ol class="rt-lista">${faltan.map((r, i) => parada(h, r, i, faltan, r.id === abierta))}</ol>
      ${faltan.length > 1 ? html`<p class="texto-3 pequeno centro">¿Quieres cambiar el orden? Toca el número.</p>` : ''}`
      : html`<div class="vacia rt-fin"><img src="./icons/chonchito.webp" alt=""><div class="vacia__titulo">¡Terminaste la ruta!</div>
        <p class="vacia__texto">${entro > 0 ? `Hoy recogiste ${$p(entro)}.` : 'Hoy nadie abonó.'}</p>${boton('Cuadrar caja', { attrs: { 'data-accion': 'cuadrar' } })}</div>`}
      ${visitadas.length ? html`<section class="pila pila--chica"><h2 class="seccion-titulo">Ya visitaste · ${visitadas.length}</h2><div class="lista">${visitadas.map((r) => filaVisitada(d, h, r))}</div></section>` : ''}
    </div>`, {
      abrir: (el) => { escogida = ver = el.dataset.id; repintar(); },
      direccion: (el) => abrirDireccion(el.dataset.id),
      puesto: (el) => cambiarPuesto(el.dataset.id),
      abono: anotar,
      nopago: anotar,
      cuadrar: () => abrirCierre(),
    });

    if (ver || enfocar) {
      const tocada = ver, numero = enfocar;
      ver = enfocar = null;
      // En el cuadro siguiente la pantalla ya reemplazó a la anterior.
      requestAnimationFrame(() => {
        if (tocada) {
          const li = cont.querySelector(`[data-parada="${tocada}"]`);
          li?.querySelector('a.bi-fila__cab')?.focus({ preventScroll: true });
          li?.scrollIntoView({ block: 'nearest' });
        }
        if (numero) cont.querySelector(`button.rt-num[data-id="${numero}"]`)?.focus({ preventScroll: true });
      });
    }
  },
});
