// Guía de primeros pasos: deja la app lista con la plata, los préstamos y los productos de la persona.
import * as store from '../data/store.js';
import { NEGOCIOS_GUIA } from '../data/esquema.js';
import { registrarPantalla, ir } from '../ui/router.js';
import { html, montar, delegar, boton, cifra, fila, campoDinero, campoTexto, segmentado, errorCampo, mostrarErrores, $, $$ } from '../ui/ui.js';
import { revisarPesos, formatoPesos } from '../core/dinero.js';
import { hoy } from '../core/fechas.js';
import { normalizarNombre } from '../core/nota.js';
import { saldosCuentas } from '../core/capital.js';
import { estadoPrestamo, calcularTotal, recargoEscogido } from '../core/prestamos.js';
import { formatoTelefono } from '../core/clientes.js';
import { estadoProducto } from '../core/inventario.js';
import { listaBancos, iconoBanco, iniciales, abrirFormCuenta, alEnviar } from './cuentas.js';
import { abrirYaMeDebia } from './importar.js';
import { abrirFormProducto } from './inventario.js';
import { descargarRecordatorio } from './ajustes.js';
import { comoInstalar } from './entrada.js';
import { recorrido } from '../ui/recorrido.js';

// Id fijo por nombre: la misma cuenta creada en dos celulares es una sola al unirlos.
export const idCuentaGuia = (nombre) => `cta-guia-${normalizarNombre(nombre).replace(/\s+/g, '-')}`;

const PASOS = 5;
const filaBanco = (i) => html`<div class="pila pila--chica" data-banco>
  ${campoTexto({ nombre: `banco${i}`, etiqueta: 'Banco', placeholder: 'Ej. Bancolombia, Nequi', attrs: { list: 'bancos-co', autocomplete: 'off', maxlength: '40' } })}
  ${campoDinero({ nombre: `saldo${i}`, etiqueta: '¿Cuánto hay ahí?' })}
</div>`;

async function asegurarNegocio(clave) {
  const [id, nombre] = NEGOCIOS_GUIA[clave];
  const r = store.obtener('negocios', id);
  if (!r || r.deleted) await store.fijar('negocios', id, { nombre });
}

const siguiente = (n) => ir('guia', { paso: n + 1 });
const botonSeguir = (texto = 'Seguir', variante = 'primario') => boton(texto, { tipo: 'submit', bloque: true, variante });
const agregar = (texto, variante = 'secundario') => boton(texto, { variante, bloque: true, attrs: { 'data-accion': 'agregar' } });

// ---------- Paso 1: la plata ----------

function paso1(d) {
  const cuentas = saldosCuentas(d).filter((x) => !x.cuenta.archivada);
  const titulo = '¿Cuánta plata tienes hoy?';
  const texto = 'De aquí sale tu Capital General. Son 5 pasos cortos: lo que no sepas, déjalo en blanco.';
  if (cuentas.length) {
    return {
      titulo, texto, vivo: true,
      contenido: html`<div class="lista">${cuentas.map(({ cuenta: c, saldo }) => fila({
        titulo: c.nombre,
        subtitulo: c.saldoPorPoner ? 'Falta poner cuánto tienes' : '',
        derecha: c.saldoPorPoner ? '' : cifra(saldo, { tam: 's' }),
        avatar: iconoBanco(c.nombre) || (c.tipo === 'efectivo' ? '$' : iniciales(c.nombre)),
        attrs: { 'data-accion': 'abrir', 'data-id': c.id },
      }))}</div>
      ${agregar('Agregar otro banco')}`,
      pie: botonSeguir(),
      abrir: (id) => abrirFormCuenta({ id }),
      agregar: () => abrirFormCuenta({ tipo: 'banco' }),
      enviar: () => siguiente(1),
    };
  }
  let n = 0;
  return {
    titulo, texto,
    contenido: html`${campoDinero({ nombre: 'efectivo', etiqueta: 'En efectivo' })}
      <div class="pila" data-bancos>${filaBanco(n)}</div>
      ${boton('Agregar otro banco', { variante: 'texto', attrs: { 'data-accion': 'banco' } })}
      ${listaBancos()}`,
    pie: botonSeguir(),
    masBanco(form) {
      const caja = document.createElement('div');
      montar(caja, filaBanco(++n));
      $('[data-bancos]', form).append(...caja.children);
      form.elements[`banco${n}`].focus();
    },
    async enviar(v, form) {
      const nuevas = [];
      const nombres = new Set(['efectivo']);
      // En blanco no es $0: queda por poner.
      const cuenta = (nombre, tipo, input) => {
        const r = revisarPesos(input.value);
        if (r.aviso) { errorCampo(input, r.aviso); return false; }
        const vacio = !String(input.value).trim();
        nuevas.push({ nombre, tipo, saldoInicial: vacio ? 0 : r.valor || 0, ...(vacio ? { saldoPorPoner: true } : {}) });
        return true;
      };
      if (!cuenta('Efectivo', 'efectivo', form.elements.efectivo)) return;
      for (const caja of $$('[data-banco]', form)) {
        const [campo, saldo] = $$('input', caja);
        const nombre = campo.value.trim();
        if (!nombre) { if (saldo.value.trim()) { errorCampo(campo, '¿Cuál banco es?'); return; } continue; }
        if (nombres.has(normalizarNombre(nombre))) { errorCampo(campo, 'Ya escribiste esa cuenta'); return; }
        nombres.add(normalizarNombre(nombre));
        if (!cuenta(nombre, 'banco', saldo)) return;
      }
      for (const c of nuevas) {
        const id = idCuentaGuia(c.nombre);
        const r = store.obtener('cuentas', id);
        if (!r || r.deleted) await store.fijar('cuentas', id, { ...c, archivada: false });
      }
      siguiente(1);
    },
  };
}

// ---------- Paso 2: cómo presta ----------

function paso2() {
  const aj = store.ajustes();
  const recargo = recargoEscogido(aj) && aj.moraDefecto.porcentaje > 0 ? aj.moraDefecto.porcentaje : '';
  const coma = (n) => String(n ?? '').replace('.', ',');
  const pct = (s) => (s ? Number(s.replace(',', '.')) : null);
  return {
    titulo: '¿Cómo prestas casi siempre?',
    texto: 'Así cada préstamo nuevo sale casi lleno. En cada uno lo puedes cambiar.',
    contenido: html`
      <div class="pila pila--chica">
        ${campoTexto({ nombre: 'ganancia', etiqueta: '¿Cuánto ganas por préstamo? (%)', valor: coma(aj.porcentajeDefecto), placeholder: 'Ej: 20', attrs: { inputmode: 'decimal' } })}
        <p class="bi-linea texto-2" data-ejemplo aria-live="polite"></p>
      </div>
      ${segmentado({ nombre: 'frecuencia', etiqueta: '¿Cada cuánto te pagan?', valor: aj.frecuenciaDefecto || 'diaria', opciones: [{ valor: 'diaria', texto: 'Diario' }, { valor: 'semanal', texto: 'Semanal' }, { valor: 'quincenal', texto: 'Quincenal' }, { valor: 'mensual', texto: 'Mensual' }] })}
      <div data-saltar>${segmentado({ nombre: 'saltar', etiqueta: '¿Cobras domingos y festivos?', valor: aj.saltarDefecto || 'ninguno', opciones: [{ valor: 'ninguno', texto: 'Sí' }, { valor: 'domingos', texto: 'Domingos no' }, { valor: 'ambos', texto: 'Ninguno de los dos' }] })}</div>
      ${campoTexto({ nombre: 'recargo', etiqueta: 'Recargo si se atrasan (%)', valor: coma(recargo), placeholder: '0', ayuda: 'Se cobra cada mes sobre lo que falte. En blanco, no se cobra.', attrs: { inputmode: 'decimal' } })}`,
    pie: botonSeguir(),
    alCambiar(form) {
      $('[data-saltar]', form).hidden = form.elements.frecuencia.value !== 'diaria';
      const escrito = pct(form.elements.ganancia.value.trim());
      const p = escrito >= 0 && escrito !== null ? escrito : 20;
      const frase = `prestas $100.000 y te devuelven ${formatoPesos(calcularTotal({ entregado: 100000, porcentaje: p }))}.`;
      $('[data-ejemplo]', form).textContent = form.elements.ganancia.value.trim() ? `Si ${frase.replace(' y te', ', te')}` : `Con 20: ${frase}`;
    },
    async enviar(v, form) {
      const ganancia = pct(v.ganancia), mora = pct(v.recargo);
      const errores = {};
      const mal = 'Escribe solo el número, por ejemplo 20';
      if (ganancia !== null && !(ganancia >= 0 && Number.isFinite(ganancia))) errores.ganancia = mal;
      if (mora !== null && !(mora >= 0 && Number.isFinite(mora))) errores.recargo = mal;
      else if (mora > 100) errores.recargo = 'El recargo va de 0 a 100';
      mostrarErrores(form, errores);
      if (Object.keys(errores).length) return;
      await store.guardarAjustes({
        porcentajeDefecto: ganancia, frecuenciaDefecto: v.frecuencia,
        saltarDefecto: v.frecuencia === 'diaria' ? v.saltar || aj.saltarDefecto : 'ninguno',
        moraDefecto: { porcentaje: mora || 0, base: 'saldo', periodicidad: 'mensual' }, moraElegida: true,
      });
      siguiente(2);
    },
  };
}

// ---------- Paso 3: quién debe ----------

function paso3(d) {
  const h = hoy();
  const deudas = d.prestamos.filter((p) => (p.estado || 'activo') === 'activo')
    .map((p) => ({ p, saldo: estadoPrestamo(p, d.pagos, h).saldo }))
    .filter((x) => x.saldo > 0)
    .sort((a, b) => String(b.p.createdAt).localeCompare(String(a.p.createdAt)));
  const renglon = ({ p, saldo }) => {
    const c = d.clientes.find((x) => x.id === p.clienteId);
    const nombre = c?.nombre || 'Cliente';
    const corregible = p.importado && !d.pagos.some((g) => g.prestamoId === p.id);
    return fila({
      titulo: nombre, subtitulo: c?.telefono ? formatoTelefono(c.telefono) : 'Falta su celular',
      derecha: cifra(saldo, { tam: 's' }), avatar: iniciales(nombre),
      attrs: corregible ? { 'data-accion': 'abrir', 'data-id': p.id } : undefined,
    });
  };
  const hay = deudas.length > 0;
  return {
    titulo: '¿Quién te debe hoy?',
    texto: 'Anota a cada persona y lo que le falta por pagarte. Esto no descuenta plata de tus cuentas.',
    vivo: true,
    contenido: hay
      ? html`${agregar('Agregar a otra persona')}
        <p class="negrita">Te deben ${formatoPesos(deudas.reduce((s, x) => s + x.saldo, 0))}</p>
        <div class="lista">${deudas.map(renglon)}</div>`
      : html`${agregar('Agregar a quien te debe', 'primario')}
        <div class="pila pila--chica">
          ${boton('Pegar mi lista', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'importar' } })}
          <p class="campo__ayuda centro">Si ya la tienes en un chat o en notas, cópiala y pégala.</p>
        </div>`,
    pie: hay ? botonSeguir() : botonSeguir('Nadie me debe todavía', 'texto'),
    abrir: (id) => abrirYaMeDebia({ id }),
    agregar: () => abrirYaMeDebia(),
    enviar: () => siguiente(3),
  };
}

// ---------- Paso 4: productos ----------

function paso4(d, estado) {
  const productos = d.productos.filter((p) => !p.archivado).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const guardarVende = async (vende) => {
    if (vende) await asegurarNegocio('compraventa');
    await store.guardarAjustes({ modulos: { prestamos: true, compraventa: vende } });
  };
  if (!productos.length && !estado.vende) {
    return {
      titulo: '¿También vendes productos?',
      texto: 'Ropa, perfumes, comida, lo que sea. Si no vendes, la app queda más sencilla.',
      vivo: true,
      contenido: '',
      pie: html`${boton('Sí, vendo', { bloque: true, attrs: { 'data-accion': 'vendo' } })}
        ${botonSeguir('No, solo presto', 'secundario')}`,
      async vendo() { estado.vende = true; await guardarVende(true); estado.pintar(); await abrirFormProducto(); },
      async enviar() { await guardarVende(false); siguiente(4); },
    };
  }
  return {
    titulo: '¿Qué productos tienes?',
    texto: 'Con lo que te cuesta y a cómo lo vendes, la app te dice cuánto ganas.',
    vivo: true,
    contenido: html`${agregar('Agregar un producto')}
      ${productos.length ? html`<div class="lista">${productos.map((p) => fila({
        titulo: p.nombre, subtitulo: `Tienes ${Math.max(0, estadoProducto(p, d.movInventario).unidades)}`,
        derecha: p.precio > 0 ? html`<span class="negrita">${formatoPesos(p.precio)}</span>` : '',
        avatar: p.nombre.trim().charAt(0).toUpperCase(),
        attrs: { 'data-accion': 'abrir', 'data-id': p.id },
      }))}</div>` : ''}`,
    pie: botonSeguir(),
    abrir: (id) => abrirFormProducto({ id }),
    agregar: () => abrirFormProducto(),
    async enviar() { await guardarVende(true); siguiente(4); },
  };
}

// ---------- Paso 5: recordatorio ----------

function paso5() {
  const aj = store.ajustes();
  const guardarHora = async (form) => { const h = form.elements.hora.value; if (h) await store.guardarAjustes({ horaRecordatorio: h }); };
  return {
    titulo: '¿Te recuerdo anotar cada día?',
    texto: 'Escoge la hora y toca «Agregar a mi calendario». Si no quieres aviso, toca «Listo».',
    contenido: html`
      <div class="pila pila--chica">
        ${campoTexto({ nombre: 'hora', etiqueta: 'Hora del recordatorio', tipo: 'time', valor: aj.horaRecordatorio || '' })}
        ${boton('Agregar a mi calendario', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'ics' } })}
      </div>
      <label class="rc-letra"><span class="negrita">Letra grande</span><input type="checkbox" name="letraGrande" ${aj.letraGrande ? 'checked' : ''}></label>
      <p class="texto-3 pequeno">${localStorage.getItem('billegas.modo') === 'google'
        ? 'Tus datos se guardan solos en tu Google Drive.'
        : 'Tus datos quedan solo en este celular o computador. De vez en cuando guarda una copia, en Ajustes.'}</p>
      ${comoInstalar()}`,
    pie: botonSeguir('Listo, muéstrame cómo se usa'),
    async ics(form) { await guardarHora(form); descargarRecordatorio(); },
    async alMarcar(el) {
      if (el.name !== 'letraGrande') return;
      await store.guardarAjustes({ letraGrande: el.checked });
      document.documentElement.classList.toggle('letra-grande', el.checked);
    },
    async enviar(v, form) {
      await guardarHora(form);
      if (store.ajustes().guia !== 'descartada') await store.guardarAjustes({ guia: 'hecha' });
      ir('inicio');
      recorrido();
    },
  };
}

const ARMAR = [paso1, paso2, paso3, paso4, paso5];

registrarPantalla('guia', {
  titulo: 'Empecemos',
  pestaña: 'inicio',
  vivo: false, // tiene campos a medio escribir: no se repinta sola
  async render(cont, params) {
    const pedido = Number(params?.paso);
    const n = Number.isInteger(pedido) && pedido >= 1 && pedido <= PASOS ? pedido : 1;
    const resuelta = ['hecha', 'descartada'].includes(store.ajustes().guia);
    if (n > 1 && !resuelta) await store.guardarAjustes({ guia: n });
    await asegurarNegocio('prestamos'); // los préstamos se anotan en este negocio

    const estado = { vende: false };
    let paso;
    const pintar = () => {
      paso = ARMAR[n - 1](store.datos(), estado);
      montar(cont, html`<form class="n-guia" novalidate>
        ${n === 1 ? html`<img class="n-guia__logo" src="./icons/logo.svg" alt="Billega$">` : ''}
        <div class="n-guia__arriba">
          ${n > 1 ? boton('', { variante: 'texto', icono: 'atras', attrs: { 'data-accion': 'volver', 'aria-label': 'Volver' } }) : ''}
          <div class="n-guia__barra" role="progressbar" aria-label="Avance de la guía" aria-valuemin="1" aria-valuemax="${PASOS}" aria-valuenow="${n}"><span style="width:${(n / PASOS) * 100}%"></span></div>
          <span class="n-guia__cuenta">${n} de ${PASOS}</span>
        </div>
        <div class="n-guia__cab">
          <div><h1>${paso.titulo}</h1><p class="texto-2">${paso.texto}</p></div>
          <img src="./icons/chonchito.webp" alt="">
        </div>
        ${paso.contenido}
        <div class="n-guia__pie">${paso.pie}</div>
      </form>`);
      const form = $('form', cont);
      paso.alCambiar?.(form);
      form.addEventListener('input', () => paso.alCambiar?.(form));
      form.addEventListener('change', (ev) => { paso.alCambiar?.(form); paso.alMarcar?.(ev.target); });
      alEnviar(form, (v) => paso.enviar(v, form));
    };
    pintar();
    estado.pintar = pintar;

    // Las listas se repintan si cambian los datos (p. ej. «Deshacer»); los pasos con campos, no.
    const quitarDatos = store.suscribir(() => { if (paso.vivo) pintar(); });
    const quitarClics = delegar(cont, 'click', '[data-accion]', async (ev, el) => {
      const a = el.dataset.accion;
      const form = $('form', cont);
      if (a === 'volver') ir('guia', { paso: n - 1 });
      else if (a === 'importar') ir('importar');
      else if (a === 'banco') paso.masBanco(form);
      else if (a === 'ics') await paso.ics(form);
      else if (a === 'vendo') await paso.vendo();
      else {
        await (a === 'abrir' ? paso.abrir(el.dataset.id) : paso.agregar());
        if (!cont.isConnected) return;
        pintar();
        $('[data-accion="agregar"]', cont)?.focus({ preventScroll: true });
      }
    });
    return () => { quitarDatos(); quitarClics(); };
  },
});
