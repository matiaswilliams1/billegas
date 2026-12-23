// Billega$ — pantalla de entrada: Google o modo local (pieza 4).
import { registrarPantalla } from '../ui/router.js';
import { html, montar, boton, delegar, toast, $, recargar } from '../ui/ui.js';
import * as auth from '../data/auth.js';

function entrarYArrancar() {
  // Arranque limpio: la app lee el modo guardado y abre su base de datos.
  history.replaceState(null, '', `${location.pathname}${location.search}#/inicio`);
  recargar();
}

export const comoInstalar = () => html`<p class="texto-3 pequeno entrada__instalar">${window.innerWidth >= 1000
  ? 'Para instalarla en este computador: en Chrome o Edge, toca el ícono de instalar, al final de la barra de la dirección.'
  : 'Para instalarla: en iPhone, toca Compartir y luego «Agregar a pantalla de inicio». En Android, abre el menú del navegador y toca «Instalar app».'}</p>`;

registrarPantalla('entrada', {
  titulo: 'Bienvenido',
  vivo: false,
  render(cont) {
    const hayGoogle = auth.disponible();
    montar(cont, html`
      <div class="entrada">
        <div class="billete">
          <div class="logo logo--grande"><img src="./icons/logo.svg" alt="Billega$"></div>
          <p class="entrada__frase">Quién te debe, cuánto y cuándo</p>
        </div>

        <div class="pila">
          ${boton('Entrar con Google', { bloque: true, attrs: { 'data-accion': 'google', disabled: !hayGoogle } })}
          ${hayGoogle ? '' : html`<p class="campo__ayuda centro">El inicio con Google aún no está configurado</p>`}
          ${boton('Probar sin cuenta', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'local' } })}
          <p class="campo__ayuda centro">Sin cuenta, todo queda solo en este celular o computador.</p>
        </div>

        <div class="tarjeta tarjeta--plana pila pila--chica">
          <p class="negrita">Tus datos son tuyos</p>
          <p class="texto-2 pequeno">Tus datos se guardan en tu propio Google Drive. Nadie más los ve.</p>
          ${hayGoogle ? '' : html`<p class="texto-2 pequeno">Mientras tanto, el modo de prueba guarda todo solo en este celular o computador y funciona completo, también sin internet.</p>`}
        </div>

        ${comoInstalar()}
      </div>`);

    return delegar(cont, 'click', '[data-accion]', async (ev, el) => {
      if (el.disabled) return;
      if (el.dataset.accion === 'local') {
        localStorage.setItem('billegas.modo', 'local');
        entrarYArrancar();
      } else if (el.dataset.accion === 'google') {
        el.disabled = true;
        try {
          await auth.iniciarSesion();
          entrarYArrancar();
        } catch (e) {
          el.disabled = false;
          toast('No se pudo entrar con Google. Intenta de nuevo', { tipo: 'error' });
          console.error('Inicio de sesión:', e?.message);
        }
      }
    });
  },
});
