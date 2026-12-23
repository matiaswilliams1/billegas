// Animación de entrada: sale cada vez que se abre la app y no tiene botón para saltarla (así se pidió).
// El video va mudo; el contador y la firma se escriben encima para que se lean nítidos en cualquier pantalla.

// En qué segundo entra cada parte y cuántos millones suma: 20 monedas y después casas, ganado y mansiones. Va al compás del video.
const ENTRA = [...Array(20)].map((_, i) => [i < 5 ? 0.64 + i * 0.2 : 1.1 + i * 0.08, 0.5]).concat([
  [3.08, 2.5], [3.22, 2.5], [3.32, 1.5], [3.68, 2.5], [3.76, 2.5], [3.9, 1.5],
  [4.19, 10], [4.33, 7], [4.43, 3], [4.49, 1], [4.55, 3], [4.57, 1.5], [4.61, 1.5]]);
const TARDA = 0.2, CAE_LOGO = 5.67, META = 50e6;
const avance = (t, t0) => { const k = Math.min(1, Math.max(0, (t - t0) / TARDA)); return k * k * (3 - 2 * k); };
export const plata = (t) => Math.round(ENTRA.reduce((s, [t0, millones]) => s + millones * avance(t, t0), 0) * 100) * 1e4;

function mostrar() {
  const intro = document.getElementById('intro'), app = document.getElementById('app');
  let recarga = null;
  try { recarga = sessionStorage.getItem('billegas.recarga'); sessionStorage.removeItem('billegas.recarga'); } catch { /* sin permiso para guardar: se muestra */ }
  if (recarga) { intro.remove(); return; } // la app se recargó sola (al entrar, al actualizar): no se repite

  const forma = window.innerWidth > window.innerHeight ? 'ancho' : 'alto', archivo = `./intro/${forma}.mp4`;
  intro.classList.add(`intro--${forma}`);
  intro.innerHTML = `<div class="intro__escena">
    <video class="intro__video" muted playsinline poster="./intro/${forma}-inicio.webp"></video>
    <div class="intro__cuenta"><span><i></i></span><b>$0</b></div>
    <p class="intro__firma">Creado y Desarrollado por <b>Matías D Núñez W.</b></p>
  </div>`;
  const video = intro.querySelector('video'), cuenta = intro.querySelector('.intro__cuenta'), barra = cuenta.querySelector('i'), numero = cuenta.querySelector('b');
  video.muted = true; // sin sonido, el celular deja que arranque solo
  const medir = () => intro.style.setProperty('--a', `${Math.min(window.innerWidth, window.innerHeight * (forma === 'alto' ? 9 / 16 : 16 / 9))}px`);
  medir();
  window.addEventListener('resize', medir);
  app.inert = true;

  let viva = true;
  const salir = () => {
    if (!viva) return;
    viva = false;
    window.removeEventListener('resize', medir);
    app.inert = false;
    intro.classList.add('intro--sale');
    setTimeout(() => intro.remove(), 500);
    // El video queda guardado para que la próxima vez abra de una, también sin internet.
    navigator.serviceWorker?.ready.then(async () => {
      // La primera vez, la app puede terminar de instalarse después de la animación: sin esperar esto, el video no quedaría guardado.
      if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
      if (!(await caches.match(archivo))) await fetch(archivo);
    }).catch(() => {});
  };
  const seguir = () => {
    if (!viva) return;
    const t = video.currentTime, pesos = plata(t);
    numero.textContent = `$${pesos.toLocaleString('es-CO')}`;
    barra.style.width = `${pesos / META * 100}%`;
    const golpe = Math.max(0, ...ENTRA.map(([t0]) => (t > t0 ? 1 - (t - t0) / TARDA : 0)));
    cuenta.style.transform = `translateX(-50%) scale(${1 + golpe * 0.05})`;
    cuenta.classList.toggle('intro__cuenta--ya', t > CAE_LOGO);
    requestAnimationFrame(seguir);
  };
  // Sin video (ahorro de batería, mala señal o «menos movimiento»): la última imagen, con el logo y la firma.
  const quieta = () => {
    if (!viva || cuenta.hidden) return;
    cuenta.hidden = true;
    video.poster = `./intro/${forma}-final.webp`;
    video.removeAttribute('src');
    video.load(); // suelta el cuadro donde se trabó y deja ver la imagen
    setTimeout(salir, 2600);
  };
  const empezar = () => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { quieta(); return; }
    video.addEventListener('ended', salir);
    video.addEventListener('error', quieta);
    video.src = archivo;
    video.play().then(seguir, quieta);
    // Con mala señal: si entre arrancar y trabarse ya se perdieron 4 segundos, muestra la última imagen y sigue.
    const desde = Date.now(), vigila = setInterval(() => {
      if (!viva) clearInterval(vigila);
      else if (Date.now() - desde - video.currentTime * 1000 > 4000) quieta();
    }, 250);
    setTimeout(salir, 16000); // pase lo que pase, la app se abre
  };
  if (document.hidden) document.addEventListener('visibilitychange', empezar, { once: true }); else empezar();
}

if (globalThis.document) mostrar();
