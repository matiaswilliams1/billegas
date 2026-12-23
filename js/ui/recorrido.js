// Recorrido: señala en la pantalla de verdad para qué sirve cada cosa.
import { html, montar, boton, $ } from './ui.js';

// `donde`: se señala el primero de la lista que exista y se vea.
export const PARADAS = [
  { donde: ['.billete'], titulo: 'Tu Capital General', texto: 'Todo lo que tienes: efectivo, bancos y cartera, que es lo que te deben. Se actualiza solo con lo que anotes.' },
  { donde: ['a.bi-frase'], titulo: 'Tu ruta de cobro', texto: 'Toca aquí y ves a quién visitar hoy, en orden, con su dirección y el mapa.' },
  { donde: ['.bi-botones', '.bi-cliente', '.bi-inicio > section'], titulo: '¿Te pagaron?', texto: 'El día que a alguien le toca pagar salen dos botones. Si te pagó, toca «Abonó» y confirma cuánto. Si no, toca «No abonó».' },
  { donde: ['.bi-fila__cab'], titulo: 'Toca el nombre', texto: 'Ahí ves lo que debe y le escribes por WhatsApp: el mensaje ya sale escrito.' },
  { donde: ['.nav__anotar'], titulo: '+ Anotar', texto: 'Para todo lo demás: lo que prestas, lo que gastas y otra plata que te entre.' },
  { donde: ['[data-seccion="cuentas"]'], titulo: 'Cuentas', texto: 'Cuánto hay en efectivo y en cada banco. Con «Cuadrar caja» revisas que no falte plata.' },
  { donde: ['[data-seccion="inventario"]'], titulo: 'Inventario', texto: 'Tus productos: cuántos te quedan y cuánto ganas con cada uno.' },
  { donde: ['#btn-ajustes'], titulo: 'Ajustes', texto: 'La letra grande, una copia de tus datos y esta guía, para verla otra vez cuando quieras.' },
];

const HUECO = 12, MARGEN = 8, AIRE = 6;
let abierto = false;

const seVe = (el) => !!el && el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0;
const buscar = (p) => p.donde.map((s) => [...document.querySelectorAll(s)].find(seVe)).find(Boolean);
const cuadro = () => new Promise((r) => requestAnimationFrame(() => r()));

// «Mi negocio» se pinta después de cambiar la dirección: se espera unos segundos como máximo.
async function pintado() {
  for (let i = 0; i < 80; i++) {
    if (document.body.dataset.pantalla === 'inicio' && $('#vista .bi-inicio, #vista .vacia')) {
      await cuadro(); await cuadro(); // el router sube la pantalla en el cuadro siguiente
      return true;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}

export async function recorrido() {
  if (abierto) return;
  abierto = true;
  const paradas = (await pintado()) ? PARADAS.filter(buscar) : [];
  if (!paradas.length) { abierto = false; return; }

  const dlg = document.createElement('dialog');
  dlg.className = 'recorrido';
  dlg.setAttribute('aria-label', 'Cómo se usa');
  montar(dlg, html`<div class="recorrido__luz"></div>
    <div class="recorrido__tarjeta">
      <div aria-live="polite" aria-atomic="true">
        <p class="recorrido__cuenta"></p>
        <h2 class="recorrido__titulo"></h2>
        <p class="recorrido__texto"></p>
      </div>
      <div class="recorrido__botones">
        ${boton('Saltar', { variante: 'texto', attrs: { 'data-saltar': true } })}
        ${boton('Siguiente', { attrs: { 'data-sigue': true, autofocus: true } })}
      </div>
    </div>`);
  const luz = $('.recorrido__luz', dlg), tarjeta = $('.recorrido__tarjeta', dlg), sigue = $('[data-sigue]', dlg), saltar = $('[data-saltar]', dlg);
  let n = 0, pendiente = 0;
  const hashInicial = location.hash;

  function colocar() {
    const el = buscar(paradas[n]);
    if (!el) return;
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const vw = dlg.clientWidth, vh = dlg.clientHeight;
    tarjeta.style.width = `${Math.min(360, vw - 2 * HUECO)}px`;
    const alto = tarjeta.offsetHeight, ancho = tarjeta.offsetWidth;
    let r = el.getBoundingClientRect();
    const cabeAbajo = () => r.bottom + AIRE + HUECO + alto <= vh - MARGEN;
    const cabeArriba = () => r.top - AIRE - HUECO - alto >= MARGEN;
    // Si centrado no queda sitio, se sube lo señalado hasta debajo de la barra (si está fija).
    if (!cabeAbajo() && !cabeArriba() && !el.closest('#barra, #nav')) {
      const barra = $('#barra'), techo = getComputedStyle(barra).position === 'sticky' ? barra.offsetHeight : 0;
      window.scrollBy({ top: r.top - techo - AIRE - MARGEN, behavior: 'instant' });
      r = el.getBoundingClientRect();
    }
    let top, fin = r.bottom + AIRE;
    if (cabeAbajo()) top = r.bottom + AIRE + HUECO;
    else if (cabeArriba()) top = r.top - AIRE - HUECO - alto;
    else { // más alto que la pantalla: la tarjeta abajo y la luz llega hasta ella
      top = vh - MARGEN - alto;
      fin = Math.min(fin, top - HUECO);
    }
    const x = Math.max(2, r.left - AIRE), y = Math.max(2, r.top - AIRE);
    Object.assign(luz.style, { left: `${x}px`, top: `${y}px`, width: `${Math.min(vw - 2, r.right + AIRE) - x}px`, height: `${Math.min(vh - 2, fin) - y}px` });
    tarjeta.style.left = `${Math.max(HUECO, Math.min(r.left + r.width / 2 - ancho / 2, vw - HUECO - ancho))}px`;
    tarjeta.style.top = `${Math.max(MARGEN, top)}px`;
  }

  function mostrar(i) {
    n = i;
    const ultima = n === paradas.length - 1;
    $('.recorrido__cuenta', dlg).textContent = `${n + 1} de ${paradas.length}`;
    $('.recorrido__titulo', dlg).textContent = paradas[n].titulo;
    $('.recorrido__texto', dlg).textContent = paradas[n].texto;
    sigue.textContent = ultima ? 'Listo' : 'Siguiente';
    saltar.hidden = ultima;
    colocar();
    sigue.focus({ preventScroll: true });
  }

  // La pantalla se repinta sola y reemplaza los nodos: se vuelve a buscar y a colocar.
  const recolocar = () => { cancelAnimationFrame(pendiente); pendiente = requestAnimationFrame(colocar); };
  const ojo = new MutationObserver(recolocar);
  const alCambiarRuta = () => { if (location.hash !== hashInicial) cerrar(); };
  function cerrar() {
    if (!dlg.isConnected) return;
    ojo.disconnect();
    cancelAnimationFrame(pendiente);
    window.removeEventListener('resize', recolocar);
    window.removeEventListener('hashchange', alCambiarRuta);
    document.documentElement.classList.remove('recorrido-abierto');
    dlg.close();
    dlg.remove();
    abierto = false;
    if (location.hash === hashInicial) window.scrollTo({ top: 0, behavior: 'instant' }); // se termina donde se empezó: arriba
  }

  saltar.addEventListener('click', cerrar);
  sigue.addEventListener('click', () => { if (n === paradas.length - 1) cerrar(); else mostrar(n + 1); });
  dlg.addEventListener('close', cerrar); // Escape
  window.addEventListener('resize', recolocar);
  window.addEventListener('hashchange', alCambiarRuta);
  ojo.observe($('#app'), { childList: true, subtree: true });
  document.documentElement.classList.add('recorrido-abierto');
  document.body.append(dlg);
  dlg.showModal();
  mostrar(0);
}
