// Billega$ — ajustes: cuenta de Google, letra grande, inventario, recordatorio y copias.
import { registrarPantalla, ir } from '../ui/router.js';
import { recorrido } from '../ui/recorrido.js';
import { html, montar, delegar, boton, fila, campoTexto, abrirHoja, confirmar, toast, $, recargar } from '../ui/ui.js';
import * as store from '../data/store.js';
import * as auth from '../data/auth.js';
import { hoy, sumarDias } from '../core/fechas.js';
import { generarICS, horasDeAviso } from '../core/ics.js';
import { descargarArchivo } from '../ui/descargar.js';
import { modulosEfectivos } from '../data/esquema.js';

const VERSION_APP = '8'; // la misma de sw.js: r12-etiquetas.test.js lo revisa

/** El archivo del recordatorio diario, para abrirlo con el calendario. También lo usa la guía. */
export function descargarRecordatorio() {
  const aj = store.ajustes();
  if (!aj.horaRecordatorio) { toast('Primero elige la hora del recordatorio', { tipo: 'error' }); return; }
  // La principal va primero: conserva el mismo evento si ya lo habías agregado.
  const horas = [aj.horaRecordatorio, ...horasDeAviso(aj).filter((x) => x !== aj.horaRecordatorio)];
  descargarArchivo('billegas-recordatorio.ics', generarICS(horas, hoy()), 'text/calendar;charset=utf-8');
  toast('Abre el archivo para agregarlo a tu calendario', { tipo: 'ok' });
}

// «última copia en Drive: hoy 8:14 a. m.» (hora de Bogotá).
function ultimaCopia() {
  let iso = null;
  try { iso = localStorage.getItem('billegas.ultimaSync'); } catch { /* sin almacenamiento */ }
  const t = iso ? new Date(iso) : null;
  if (!t || Number.isNaN(t.getTime())) return 'aún no hay copia en Drive';
  const tz = { timeZone: 'America/Bogota' };
  const dia = (x) => x.toLocaleDateString('en-CA', tz);
  const hora = t.toLocaleTimeString('es-CO', { ...tz, hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\u202f|\u00a0/g, ' ').replace(/a\. ?m\./i, 'a. m.').replace(/p\. ?m\./i, 'p. m.');
  const h = hoy();
  if (dia(t) === h) return `última copia en Drive: hoy ${hora}`;
  if (dia(t) === sumarDias(h, -1)) return `última copia en Drive: ayer ${hora}`;
  const fecha = t.toLocaleDateString('es-CO', { ...tz, day: 'numeric', month: 'short' }).replace(' de ', ' ').replace('.', '');
  return `última copia en Drive: ${fecha}, ${hora}`;
}

// La copia trae algo que aquí se borró o cambió: se pregunta, y «volver» se confirma en la misma ventana.
async function preguntarComoCargar({ cambios, fotos }) {
  let modo = null;
  const { cerrada } = abrirHoja({
    titulo: 'Cargar copia',
    contenido: html`<div class="pila" data-paso>
      <p class="texto-2">Esta copia trae cosas que aquí borraste o cambiaste después. ¿Qué hacemos?</p>
      ${boton('Agregar lo que falta', { bloque: true, attrs: { 'data-modo': 'agregar' } })}
      <p class="campo__ayuda">No se borra nada. Lo que borraste o cambiaste se queda como está hoy.</p>
      ${boton('Volver a como estaba en esta copia', { variante: 'secundario', bloque: true, attrs: { 'data-modo': 'volver' } })}
      <p class="campo__ayuda">Lo que hiciste después de la copia se pierde.</p>
    </div>`,
    alAbrir: (el, cerrar) => delegar(el, 'click', '[data-modo]', (ev, b) => {
      if (b.dataset.modo === 'volver') {
        montar($('[data-paso]', el), html`
          <p><strong>${cambios === 1 ? 'Cambia 1 registro' : `Cambian ${cambios} registros`}.</strong> Tus datos quedan como en la copia: lo creado después se borra y lo borrado vuelve.</p>
          ${fotos ? html`<p class="texto-2">Ojo: ${fotos === 1 ? 'se pierde 1 foto' : `se pierden ${fotos} fotos`} de clientes o productos creados después.</p>` : ''}
          <p class="texto-2">Antes se descarga sola una copia de como está hoy.</p>
          ${boton('Sí, volver a la copia', { variante: 'peligro', bloque: true, attrs: { 'data-modo': 'confirmar-volver' } })}
          ${boton('Cancelar', { variante: 'texto', bloque: true, attrs: { 'data-cerrar': true } })}`);
        return;
      }
      modo = b.dataset.modo === 'agregar' ? 'agregar' : 'volver';
      cerrar();
    }),
  });
  await cerrada;
  return modo;
}

registrarPantalla('ajustes', {
  titulo: 'Ajustes',
  pestaña: 'ajustes',
  atras: 'inicio',
  vivo: false, // tiene campos de texto: se repinta a mano
  render(cont) {
    function vista() {
      const d = store.datos();
      const aj = store.ajustes();
      const modo = localStorage.getItem('billegas.modo');
      const sesion = auth.sesionGuardada();
      const interruptor = (clave, titulo, ayuda, activo) => html`<div class="tarjeta">
        <label class="rc-letra"><span><span class="negrita">${titulo}</span><span class="campo__ayuda" style="display:block">${ayuda}</span></span><input type="checkbox" role="switch" data-ajuste="${clave}" aria-label="${titulo}"${activo ? ' checked' : ''}></label>
      </div>`;

      return html`
        <div class="pila pila--grande">
          <section class="pila pila--chica">
            <h2 class="seccion-titulo">Mi cuenta</h2>
            <div class="tarjeta pila">
              ${modo === 'google'
                ? html`<div><div class="negrita">Cuenta de Google</div><div class="texto-2">${sesion?.email || ''}</div><div class="campo__ayuda">Tus datos se guardan en tu Google Drive.</div><div class="texto-2 rc-ultima">Funciona sin internet · ${ultimaCopia()}</div></div>
                       ${boton('Cerrar sesión', { variante: 'secundario', attrs: { 'data-accion': 'cerrar-sesion' } })}`
                : html`<div><div class="negrita">Modo de prueba</div><div class="texto-2">Tus datos están solo en este celular o computador. Guarda una copia de vez en cuando.</div></div>
                       ${boton('Salir del modo de prueba', { variante: 'secundario', attrs: { 'data-accion': 'salir-prueba' } })}`}
            </div>
          </section>

          <section class="pila pila--chica">
            <h2 class="seccion-titulo">Pantalla</h2>
            ${interruptor('letraGrande', 'Letra grande', 'Agranda los textos de toda la app.', aj.letraGrande)}
            ${interruptor('inventario', 'Usar inventario', 'Para los productos que vendes.', modulosEfectivos(aj, d).has('compraventa'))}
          </section>

          <section class="pila pila--chica">
            <h2 class="seccion-titulo">Recordatorio diario</h2>
            <div class="tarjeta pila">
              ${campoTexto({ nombre: 'hora', etiqueta: 'Hora del recordatorio', tipo: 'time', valor: aj.horaRecordatorio || '', attrs: { 'data-ajuste': 'hora' } })}
              ${boton('Agregar a mi calendario', { variante: 'secundario', attrs: { 'data-accion': 'ics' } })}
            </div>
          </section>

          <div class="lista">
            ${fila({ titulo: 'Cómo se usa', subtitulo: 'Un recorrido de un minuto', attrs: { 'data-accion': 'recorrido' } })}
            ${fila({ titulo: 'Guía de primeros pasos', subtitulo: 'Para completar tus datos', attrs: { 'data-accion': 'guia' } })}
            ${fila({ titulo: 'Pegar mi lista', ruta: 'importar' })}
            ${fila({ titulo: 'Ver movimientos', ruta: 'movimientos' })}
          </div>

          <section class="pila pila--chica">
            <h2 class="seccion-titulo">Mis datos</h2>
            <div class="tarjeta pila">
              ${boton('Guardar una copia', { variante: 'secundario', attrs: { 'data-accion': 'exportar' } })}
              ${boton('Recuperar una copia', { variante: 'secundario', attrs: { 'data-accion': 'cargar' } })}
              <input type="file" accept=".json,application/json" class="oculto" data-ajuste="archivo" aria-label="Archivo de copia de seguridad">
              ${boton('Borrar datos de este celular o computador', { variante: 'peligro', attrs: { 'data-accion': 'borrar-datos' } })}
            </div>
          </section>

          <p class="texto-3 pequeno centro">Billega$ · versión ${VERSION_APP}</p>
        </div>`;
    }

    const pintar = () => {
      const y = window.scrollY;
      montar(cont, vista());
      window.scrollTo(0, y);
    };
    pintar();

    const quitarClics = delegar(cont, 'click', '[data-accion]', async (ev, el) => {
      const a = el.dataset.accion;
      try {
        if (a === 'ics') descargarRecordatorio();
        else if (a === 'recorrido') { ir('inicio'); recorrido(); }
        else if (a === 'guia') {
          // Quien llega por aquí ya usa la app: si la deja a medias, «Mi negocio» no lo devuelve a la guía.
          if (store.ajustes().guia !== 'descartada') await store.guardarAjustes({ guia: 'hecha' });
          ir('guia');
        }
        else if (a === 'exportar') {
          descargarArchivo(`billegas-copia-${hoy()}.json`, JSON.stringify(store.exportarCopia(), null, 2), 'application/json');
          toast('Copia descargada', { tipo: 'ok' });
        } else if (a === 'cargar') $('input[data-ajuste="archivo"]', cont).click();
        else if (a === 'cerrar-sesion') {
          const n = store.pendientes();
          const ok = await confirmar({
            titulo: '¿Cerrar sesión?',
            mensaje: n > 0 ? `Tienes ${n} ${n === 1 ? 'cambio que aún no se sube' : 'cambios que aún no se suben'} a Drive. Se quedan en este celular o computador y se subirán cuando vuelvas a entrar.` : 'Tus datos siguen guardados en tu Google Drive y también en este celular o computador.',
            aceptar: 'Cerrar sesión',
          });
          if (!ok) return;
          await auth.cerrarSesion();
          history.replaceState(null, '', `${location.pathname}${location.search}#/entrada`);
          recargar();
        } else if (a === 'salir-prueba') {
          const ok = await confirmar({ titulo: '¿Salir del modo de prueba?', mensaje: 'Tus datos de prueba se quedan en este celular o computador. Puedes volver al modo de prueba cuando quieras.', aceptar: 'Salir' });
          if (!ok) return;
          localStorage.removeItem('billegas.modo');
          history.replaceState(null, '', `${location.pathname}${location.search}#/entrada`);
          recargar();
        } else if (a === 'borrar-datos') {
          const n = store.pendientes();
          const modo = localStorage.getItem('billegas.modo');
          const aviso = modo === 'google'
            ? (n > 0 ? `Atención: ${n} ${n === 1 ? 'cambio aún no se ha subido' : 'cambios aún no se han subido'} a Drive y se perdería. ` : '') + 'Lo que ya está en tu Drive no se toca.'
            : 'En modo de prueba estos son tus únicos datos: se perderán para siempre. Descarga una copia antes (la copia no incluye las fotos).';
          const ok = await confirmar({ titulo: '¿Borrar los datos de este celular o computador?', mensaje: aviso, aceptar: 'Borrar datos', peligro: true });
          if (!ok) return;
          await store.borrarDatosDeEsteAparato();
          recargar();
        }
      } catch (e) {
        console.error('Ajustes:', e?.message);
        toast('Algo salió mal. Intenta de nuevo', { tipo: 'error' });
      }
    });

    const quitarCambios = delegar(cont, 'change', '[data-ajuste]', async (ev, el) => {
      try {
        if (el.dataset.ajuste === 'archivo') {
          const archivo = el.files?.[0];
          el.value = '';
          if (!archivo) return;
          let doc;
          try { doc = JSON.parse(await archivo.text()); } catch { toast('Ese archivo no es una copia de Billega$', { tipo: 'error' }); return; }
          const cmp = store.compararCopia(doc);
          const modo = cmp.traeViejo ? await preguntarComoCargar(cmp) : 'agregar';
          if (modo === 'volver') {
            descargarArchivo(`billegas-antes-de-volver-${hoy()}.json`, JSON.stringify(store.exportarCopia(), null, 2), 'application/json');
            await store.volverACopia(doc);
            toast('Listo: todo quedó como en la copia', { tipo: 'ok', duracion: 6000 });
          } else if (modo === 'agregar') {
            const r = await store.importarCopia(doc);
            toast(r.nuevos ? `Copia cargada: ${r.nuevos === 1 ? '1 registro nuevo' : `${r.nuevos} registros nuevos`}` : 'Copia cargada: no había nada nuevo', { tipo: 'ok' });
          }
          pintar();
        } else if (el.dataset.ajuste === 'letraGrande') {
          await store.guardarAjustes({ letraGrande: el.checked });
          document.documentElement.classList.toggle('letra-grande', el.checked);
        } else if (el.dataset.ajuste === 'inventario') {
          await store.guardarAjustes({ modulos: { prestamos: true, compraventa: el.checked } });
        } else if (el.name === 'hora') {
          await store.guardarAjustes({ horaRecordatorio: el.value || null });
          toast(el.value ? 'Hora guardada' : 'Recordatorio apagado', { tipo: 'ok' });
        }
      } catch (e) {
        console.error('Ajustes:', e?.message);
        toast(/billega|versión/i.test(e?.message) ? e.message : 'No se pudo guardar. Intenta de nuevo', { tipo: 'error' });
      }
    });

    return () => { quitarClics(); quitarCambios(); };
  },
});
