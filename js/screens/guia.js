// Primera vez: cuánta plata hay en efectivo y en bancos, y si también vende productos.
import * as store from '../data/store.js';
import { NEGOCIOS_GUIA } from '../data/esquema.js';
import { registrarPantalla, ir } from '../ui/router.js';
import { html, montar, boton, campoDinero, campoTexto, errorCampo, toast, $, $$ } from '../ui/ui.js';
import { revisarPesos } from '../core/dinero.js';
import { normalizarNombre } from '../core/nota.js';
import { listaBancos } from './cuentas.js';

// Id fijo por nombre: la misma cuenta creada en dos celulares es una sola al unirlos.
export const idCuentaGuia = (nombre) => `cta-guia-${normalizarNombre(nombre).replace(/\s+/g, '-')}`;

const filaBanco = (i) => html`<div class="pila pila--chica" data-banco>
  ${campoTexto({ nombre: `banco${i}`, etiqueta: 'Banco', placeholder: 'Ej. Bancolombia, Nequi', attrs: { list: 'bancos-co', autocomplete: 'off', maxlength: '40' } })}
  ${campoDinero({ nombre: `saldo${i}`, etiqueta: '¿Cuánto hay ahí?' })}
</div>`;

async function guardar(cuentas, vende) {
  for (const c of cuentas) {
    const id = idCuentaGuia(c.nombre);
    if (!store.obtener('cuentas', id)) await store.fijar('cuentas', id, { ...c, archivada: false });
  }
  // Los préstamos y las ventas se anotan en estos negocios.
  for (const clave of vende ? ['prestamos', 'compraventa'] : ['prestamos']) {
    const [id, nombre] = NEGOCIOS_GUIA[clave];
    if (!store.obtener('negocios', id)) await store.fijar('negocios', id, { nombre });
  }
  await store.guardarAjustes({ guia: 'hecha', modulos: { prestamos: true, compraventa: vende } });
}

registrarPantalla('guia', {
  titulo: 'Empecemos',
  pestaña: 'inicio',
  vivo: false, // tiene campos a medio escribir: no se repinta sola
  render(cont) {
    let n = 0;
    montar(cont, html`<div class="n-guia"><form class="pila pila--grande" novalidate>
      <div><h1 class="logo"><img src="./icons/logo.svg" alt="Billega$"></h1><p class="texto-2">¿Cuánta plata tienes hoy? Con esto sale tu Capital General.</p></div>
      ${campoDinero({ nombre: 'efectivo', etiqueta: 'En efectivo' })}
      <div class="pila" data-bancos>${filaBanco(n)}</div>
      ${boton('Agregar otro banco', { variante: 'texto', attrs: { 'data-mas-banco': true } })}
      ${listaBancos()}
      <label class="rc-letra"><span class="negrita">También vendo productos</span><input type="checkbox" name="vende"></label>
      ${boton('Empezar', { tipo: 'submit', bloque: true })}
      ${boton('Pegar mi lista', { variante: 'secundario', bloque: true, attrs: { 'data-nota': true } })}
    </form></div>`);
    const form = $('form', cont);
    let guardando = false;
    $('[data-mas-banco]', form).addEventListener('click', () => {
      const caja = document.createElement('div');
      montar(caja, filaBanco(++n));
      $('[data-bancos]', form).append(...caja.children);
    });
    // «Pegar mi lista» crea las cuentas desde la nota: aquí no se guarda ninguna, para no repetirlas.
    $('[data-nota]', form).addEventListener('click', async () => {
      try { await guardar([], form.elements.vende.checked); ir('importar'); }
      catch (e) { console.error('Primera vez:', e?.message); toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' }); }
    });
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (guardando) return;
      const cuentas = [];
      const nombres = new Set(['efectivo']);
      // En blanco no es $0: queda por poner.
      const cuenta = (nombre, tipo, input) => {
        const r = revisarPesos(input.value);
        if (r.aviso) { errorCampo(input, r.aviso); return false; }
        const vacio = !String(input.value).trim();
        cuentas.push({ nombre, tipo, saldoInicial: vacio ? 0 : r.valor || 0, ...(vacio ? { saldoPorPoner: true } : {}) });
        return true;
      };
      if (!cuenta('Efectivo', 'efectivo', form.elements.efectivo)) return;
      for (const fila of $$('[data-banco]', form)) {
        const [campo, saldo] = $$('input', fila);
        const nombre = campo.value.trim();
        if (!nombre) { if (saldo.value.trim()) { errorCampo(campo, '¿Cuál banco es?'); return; } continue; }
        if (nombres.has(normalizarNombre(nombre))) { errorCampo(campo, 'Ya escribiste esa cuenta'); return; }
        nombres.add(normalizarNombre(nombre));
        if (!cuenta(nombre, 'banco', saldo)) return;
      }
      guardando = true;
      try { await guardar(cuentas, form.elements.vende.checked); ir('inicio'); }
      catch (e) { console.error('Primera vez:', e?.message); toast('No se pudo guardar. Intenta de nuevo', { tipo: 'error' }); }
      finally { guardando = false; }
    });
  },
});
