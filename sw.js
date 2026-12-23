// Billega$ — service worker. Cambiar VERSION en cada publicación (billegas-v4, v5…; también en ajustes.js).
const VERSION = 'billegas-v8';

const ARCHIVOS = [
  './', './index.html', './manifest.webmanifest', './config.js',
  './css/base.css', './css/pantallas.css', './icons/logo.svg', './icons/chonchito.webp',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
  './icons/bancos/addi.png', './icons/bancos/ban100.png', './icons/bancos/bancamia.png', './icons/bancos/banco-agrario.png', './icons/bancos/banco-av-villas.png', './icons/bancos/banco-caja-social.png', './icons/bancos/banco-contactar.png',
  './icons/bancos/banco-coopcentral.png', './icons/bancos/banco-de-bogota.png', './icons/bancos/banco-de-occidente.png', './icons/bancos/banco-falabella.png', './icons/bancos/banco-finandina.png', './icons/bancos/banco-gnb-sudameris.png', './icons/bancos/banco-mundo-mujer.png',
  './icons/bancos/banco-pichincha.png', './icons/bancos/banco-popular.png', './icons/bancos/banco-santander.png', './icons/bancos/banco-serfinanza.png', './icons/bancos/banco-union.png', './icons/bancos/banco-w.png', './icons/bancos/bancoldex.png',
  './icons/bancos/bancolombia.png', './icons/bancos/bancoomeva.png', './icons/bancos/bbva.png', './icons/bancos/bold.png', './icons/bancos/btg-pactual.png', './icons/bancos/cfa.png', './icons/bancos/coink.png',
  './icons/bancos/coltefinanciera.png', './icons/bancos/confiar.png', './icons/bancos/cotrafa.png', './icons/bancos/crezcamos.png', './icons/bancos/dale.png', './icons/bancos/davibank.png', './icons/bancos/daviplata.png',
  './icons/bancos/davivienda.png', './icons/bancos/fna.png', './icons/bancos/jfk.png', './icons/bancos/juriscoop.png', './icons/bancos/lulo-bank.png', './icons/bancos/mercado-pago.png', './icons/bancos/mibanco.png',
  './icons/bancos/movii.png', './icons/bancos/nequi.png', './icons/bancos/nu.png', './icons/bancos/pibank.png', './icons/bancos/plata.png', './icons/bancos/rappipay.png', './icons/bancos/revolut.png',
  './icons/bancos/tuya.png', './icons/bancos/uala.png',
  './js/app.js', './js/intro.js', './intro/alto-inicio.webp', './intro/alto-final.webp', './intro/ancho-inicio.webp', './intro/ancho-final.webp', './js/core/anotar.js', './js/core/bancos.js', './js/core/capital.js', './js/core/cierre.js', './js/core/clientes.js', './js/core/deudas.js',
  './js/core/dinero.js', './js/core/explicaciones.js', './js/core/fechas.js', './js/core/festivos.js', './js/core/ics.js', './js/core/inventario.js', './js/core/movimientos.js',
  './js/core/nota.js', './js/core/perfil.js', './js/core/prestamos.js', './js/core/promesa.js', './js/core/tarjetas.js', './js/core/tasa.js', './js/data/auth.js',
  './js/data/db.js', './js/data/drive.js', './js/data/esquema.js', './js/data/store.js', './js/data/sync.js', './js/data/union.js', './js/modulos/compraventa.js',
  './js/modulos/personal.js', './js/modulos/prestamos.js', './js/modulos/registro.js', './js/screens/ajustes.js', './js/screens/cierre.js', './js/screens/clientes.js', './js/screens/cuentas.js',
  './js/screens/entrada.js', './js/screens/guia.js', './js/screens/importar.js', './js/screens/inicio.js', './js/screens/inventario.js', './js/screens/movimientos.js', './js/screens/prestamo-acciones.js',
  './js/screens/prestamo-form.js', './js/screens/prestamos.js', './js/screens/registrar.js', './js/screens/ruta.js', './js/ui/ayuda.js', './js/ui/descargar.js', './js/ui/recorrido.js', './js/ui/router.js', './js/ui/saldo.js',
  './js/ui/ui.js',
];

self.addEventListener('install', (ev) => {
  ev.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // Todo o nada: si falla un archivo, la versión nueva no se instala y la vieja sigue sirviendo (se reintenta en la próxima visita).
    await cache.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    const nombres = await caches.keys();
    await Promise.all(nombres.filter((n) => n.startsWith('billegas-') && n !== VERSION).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

// El iPhone pide los videos por pedazos: del video guardado se le entrega solo el pedazo que pide.
async function pedazo(req, guardado) {
  const todo = await guardado.blob();
  const [, desde, hasta] = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range')) || ['', '0', ''];
  const a = desde ? Number(desde) : todo.size - Number(hasta), b = desde && hasta ? Math.min(Number(hasta), todo.size - 1) : todo.size - 1;
  return new Response(todo.slice(a, b + 1), { status: 206, headers: { 'Content-Type': todo.type, 'Content-Length': b - a + 1, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${a}-${b}/${todo.size}` } });
}

// Chrome a veces entrega el video completo marcado como pedazo (206), y así no se deja guardar: se marca como completo.
function completo(resp) {
  const [, fin, total] = /^bytes 0-(\d+)\/(\d+)$/.exec(resp.headers.get('Content-Range')) || [];
  return resp.status === 206 && Number(fin) + 1 === Number(total) ? new Response(resp.body, { headers: { 'Content-Type': resp.headers.get('Content-Type') } }) : resp;
}

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Google y demás pasan directo
  if (req.mode === 'navigate') {
    ev.respondWith(fetch(req).catch(async () => (await caches.match('./index.html')) || (await caches.match('./')) || Response.error()));
    return;
  }
  ev.respondWith((async () => {
    const guardado = await caches.match(req, { ignoreSearch: true });
    if (guardado) return req.headers.has('range') ? pedazo(req, guardado) : guardado;
    try {
      // El video cambia sin cambiar de nombre: se confirma con el servidor para no guardar uno viejo. Los pedazos van tal cual (el iPhone los exige).
      const resp = req.headers.has('range') ? await fetch(req) : completo(await fetch(req, { cache: 'no-cache' }));
      if (resp.status === 200) { const c = await caches.open(VERSION); c.put(req, resp.clone()); }
      return resp;
    } catch {
      return Response.error();
    }
  })());
});
