// Billega$ — arranque: service worker, modo, módulos, store, sincronización, barra y navegación dinámica.
import * as store from './data/store.js';
import * as sync from './data/sync.js';
import * as auth from './data/auth.js';
import * as registro from './modulos/registro.js';
import { iniciarRouter, alCambiarRuta, repintar, atras } from './ui/router.js';
import { html, montar, icono, $, $$, toast, delegar } from './ui/ui.js';

// Pantallas y módulos se cargan por separado con import(): si uno falla, el resto de la app sigue.
const PANTALLAS = [
  'entrada', 'inicio', 'ajustes', 'cuentas', 'clientes', 'prestamos', 'prestamo-form', 'prestamo-acciones',
  'registrar', 'importar', 'guia', 'movimientos', 'inventario',
];
const MODULOS = ['personal', 'prestamos', 'compraventa'];
const SIN_MARCO = new Set(['entrada', 'guia']); // pantallas completas: sin barra ni navegación

const CLASE_PILL = {
  local: 'off', sincronizado: 'ok', pendiente: 'pendiente', subiendo: 'pendiente',
  'sin-conexion': 'off', reconectar: 'error', 'otra-cuenta': 'error', error: 'error', 'actualizar-app': 'error',
};

let pestanaActual = null, tituloVisible = '';
let firmaNav = '';

document.addEventListener('touchstart', () => {}, { passive: true }); // sin esto, iPhone no muestra el toque (:active)

function registrarSW() {
  if (!('serviceWorker' in navigator)) return;
  const habiaControlador = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').catch((e) => console.error('No se pudo registrar el service worker:', e?.message));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!habiaControlador) return; // primera instalación: nada que actualizar
    toast('Hay una versión nueva de Billega$', { duracion: 15000, accion: { texto: 'Actualizar', alTocar: () => location.reload() } });
  });
}

function pintarEsqueleto(conIndicador) {
  montar($('#barra'), html`
    <div class="barra__in">
      <button type="button" class="btn btn--texto btn--icono" id="btn-atras" aria-label="Volver" hidden>${icono('atras')}</button>
      <span class="logo" id="logo" aria-label="Billega$">Billega<b>$</b></span>
      <h1 class="barra__titulo" id="titulo-barra"></h1>
      ${conIndicador ? html`<button type="button" class="pill pill--off" id="indicador"></button>
      <a class="btn btn--texto btn--icono n-boton-ajustes" id="btn-ajustes" href="#/ajustes" aria-label="Ajustes">${icono('engranaje', { tam: 24 })}</a>` : ''}
    </div>
    <nav class="pestanas" id="pestanas" aria-label="Pantallas"></nav>`);
  $('#btn-atras').addEventListener('click', () => atras());
}

// La hoja «Anotar» se carga al tocar: si falla, la app sigue y se avisa.
async function abrirAnotar() {
  try { await (await import('./screens/registrar.js')).abrirRegistrar(); }
  catch (e) { console.error('Anotar:', e?.message); toast('No se pudo abrir «Anotar». Intenta de nuevo', { tipo: 'error' }); }
}

// Pestañas arriba: Mi negocio, Cuentas e Inventario (si vende). Abajo, un solo botón: «Anotar». Ajustes, en el engranaje.
function pintarNav() {
  if (!store.listo()) return;
  const secs = registro.secciones(store.datos());
  const firma = JSON.stringify(secs);
  if (firma !== firmaNav) { // si nada cambió, no se repinta
    firmaNav = firma;
    montar($('#pestanas'), html`${secs.map((s) => html`<a class="pestana" href="#/${s.ruta}" data-seccion="${s.id}">${s.texto}</a>`)}`);
    montar($('#nav'), html`<button type="button" class="btn btn--primario btn--bloque nav__anotar" data-anotar>+ Anotar</button>`);
  }
  marcarNav(secs);
}

// Las fichas de préstamo y cliente cuelgan de «Mi negocio»; lo que no es de ningún botón, del engranaje.
const SECCION_DE = { prestamos: 'inicio', clientes: 'inicio' };
function marcarNav(secs) {
  const sec = secs.find((s) => s.id === (SECCION_DE[pestanaActual] || pestanaActual));
  if (document.activeElement?.classList?.contains('pestana')) document.activeElement.blur(); // R6 #11: el botón tocado antes no se queda marcado junto al nuevo
  $$('.pestana').forEach((a) => { if (sec && a.dataset.seccion === sec.id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const mas = $('#btn-ajustes');
  if (sec) mas?.removeAttribute('aria-current'); else mas?.setAttribute('aria-current', 'page');
  $('#titulo-barra').textContent = tituloVisible;
}

function pintarIndicador(est) {
  const b = $('#indicador');
  if (!b || !est) return;
  const local = est.tipo === 'local'; // en modo local no se muestra la píldora: el texto vive en Ajustes
  b.hidden = local; b.style.display = local ? 'none' : '';
  b.className = `pill pill--${CLASE_PILL[est.tipo] || 'off'}`;
  const mensaje = est.mensaje || '';
  // En celular solo cabe una palabra corta: el mensaje largo va en title y aria-label.
  const corto = { local: 'Prueba', sincronizado: '✓', pendiente: est.pendientes ? String(est.pendientes) : '…', subiendo: '…', 'sin-conexion': 'Sin señal', reconectar: 'Drive', 'otra-cuenta': 'Cuenta', error: 'Error', 'actualizar-app': 'Actualizar' }[est.tipo] ?? '';
  const largo = document.createElement('span'); largo.className = 'pill__largo'; largo.textContent = mensaje;
  const cortoEl = document.createElement('span'); cortoEl.className = 'pill__corto'; cortoEl.textContent = corto;
  b.replaceChildren(largo, cortoEl);
  const ultima = est.ultima ? `Última sincronización: ${new Date(est.ultima).toLocaleString('es-CO', { timeZone: 'America/Bogota' })}` : '';
  b.title = [mensaje, ultima].filter(Boolean).join(' · ');
  b.setAttribute('aria-label', mensaje);
  b.disabled = est.tipo === 'local';
}

function conectarRutas() {
  alCambiarRuta(({ nombre, def, titulo }) => {
    document.body.dataset.pantalla = nombre;
    document.body.classList.toggle('sin-shell', SIN_MARCO.has(nombre));
    const tieneAtras = !!def.atras;
    const atrasBtn = $('#btn-atras'); const logo = $('#logo'); const tit = $('#titulo-barra');
    if (!atrasBtn) return;
    atrasBtn.hidden = !tieneAtras;
    logo.hidden = tieneAtras;
    $('#pestanas').hidden = tieneAtras;
    tituloVisible = tieneAtras ? (titulo || '') : ''; // en las principales el nombre ya está en la pestaña
    tit.textContent = tituloVisible;
    document.title = nombre === 'inicio' || !titulo ? 'Billega$' : `${titulo} · Billega$`;
    pestanaActual = def.pestaña;
    pintarNav();
  });
}

function mostrarFallo(mensaje) { // mensaje: texto o lista de párrafos
  montar($('#vista'), html`
    <div class="pantalla"><div class="vacia">
      <div class="vacia__titulo">No pudimos abrir Billega$</div>
      ${[].concat(mensaje).map((m) => html`<p class="vacia__texto">${m}</p>`)}
      <button type="button" class="btn btn--primario">Volver a intentar</button>
    </div></div>`);
  $('#vista .btn').addEventListener('click', () => location.reload());
}

async function cargarTodo() {
  const pedidos = [
    ...PANTALLAS.map((n) => [`screens/${n}`, import(`./screens/${n}.js`)]),
    ...MODULOS.map((n) => [`modulos/${n}`, import(`./modulos/${n}.js`)]),
    ['ui/ayuda', import('./ui/ayuda.js')],
  ];
  const res = await Promise.allSettled(pedidos.map(([, p]) => p));
  res.forEach((r, i) => { if (r.status === 'rejected') console.error('No se pudo cargar', pedidos[i][0], r.reason?.message); });
  const ayuda = res[res.length - 1];
  if (ayuda.status === 'fulfilled') { try { ayuda.value.instalarAyuda(); } catch (e) { console.error('Ayuda:', e?.message); } }
}

async function arrancar() {
  registrarSW();
  const modo = localStorage.getItem('billegas.modo');
  let perfil = null;
  if (modo === 'local') perfil = 'local';
  else if (modo === 'google') { const s = auth.sesionGuardada(); if (s?.email) perfil = `g:${s.email}`; }

  await cargarTodo();
  pintarEsqueleto(!!perfil);
  conectarRutas();

  if (!perfil) { // sin modo elegido: solo la pantalla de entrada
    if (location.hash !== '#/entrada') history.replaceState(null, '', `${location.pathname}${location.search}#/entrada`);
    window.addEventListener('hashchange', () => { if (location.hash !== '#/entrada') location.hash = '#/entrada'; });
    iniciarRouter({ inicial: 'entrada' });
    return;
  }

  try {
    await store.iniciar({ perfil });
  } catch (e) {
    console.error('No se pudo abrir el almacenamiento:', e?.message);
    document.body.classList.add('sin-shell');
    const aviso = e?.name === 'BaseBloqueada' ? ['Billega$ está abierta en otra pestaña: ciérrala y vuelve a intentar.']
      : /versión más nueva/.test(e?.message || '') ? [e.message, 'Cierra y vuelve a abrir la app para que se actualice.']
      : ['No pudimos abrir tus datos en este aparato.', 'Si estás en una ventana privada, ábrela en una normal.'];
    mostrarFallo(aviso);
    return;
  }

  import('./screens/clientes.js').then((m) => m.soltarFotosHuerfanas()).catch(() => {});
  sync.iniciar();
  pintarIndicador(sync.estado());
  sync.suscribir(pintarIndicador);
  $('#indicador').addEventListener('click', () => {
    sync.sincronizar({ interactivo: true }).catch(() => toast('No se pudo sincronizar. Intenta de nuevo', { tipo: 'error' }));
  });

  const aplicarLetra = () => document.documentElement.classList.toggle('letra-grande', !!store.ajustes()?.letraGrande);
  aplicarLetra();
  delegar($('#nav'), 'click', '[data-anotar]', abrirAnotar);
  pintarNav();
  let pendiente = null;
  store.suscribir(({ tipo }) => {
    if (tipo === 'ya-borrado') toast('Esto ya se había borrado', { tipo: 'error', fijo: true });
    aplicarLetra();
    clearTimeout(pendiente);
    pendiente = setTimeout(() => { pintarNav(); repintar(); }, 120);
  });

  iniciarRouter({ inicial: 'inicio' });
}

arrancar().catch((e) => {
  console.error('Error de arranque:', e?.message);
  document.body.classList.add('sin-shell');
  mostrarFallo('Ocurrió un error al arrancar. Tus datos no se tocaron.');
});
