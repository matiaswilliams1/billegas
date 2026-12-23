// Importar la nota: pegar, revisar en tabla editable y guardar solo al confirmar.
// Aquí también vive «Ya me debía»: la importación de una sola persona.
import * as store from '../data/store.js';
import {
  html, $, montar, toast, celebrar, boton, campoArea, crudo, campoTexto, campoDinero, campoFecha, segmentado, confirmar, mostrarErrores,
} from '../ui/ui.js';
import { registrarPantalla, ir } from '../ui/router.js';
import { formatoPesos, formatoMiles, leerPesos } from '../core/dinero.js';
import { hoy, esFechaValida, formatoCorto, sumarDias } from '../core/fechas.js';
import { calcularPorcentaje, fechaCierre } from '../core/prestamos.js';
import { analizarNota, prestamoDesdeFila, cuentaDesdeFila, normalizarNombre, moraImportar } from '../core/nota.js';
import { pintar, TIPOS_CUENTA, hojaForm, alEnviar, pausa } from './cuentas.js';
import { avisoConDeshacer } from './inventario.js';
import { camposDireccion, cambioDireccion } from './clientes.js';
import * as anotar from '../core/anotar.js';

registrarPantalla('importar', { titulo: 'Pegar mi lista', pestaña: 'ajustes', atras: 'ajustes', vivo: false, render: paso1 });

function paso1(cont, _params, textoPrevio = '') {
  pintar(cont, html`
    <div class="pila pila--grande">
      <div>
        <h2>Pegar mi lista de préstamos</h2>
        <p class="texto-2">Copia el texto de tu nota con las cuentas y los préstamos. Antes de guardar nada vas a poder revisarlo y corregirlo.</p>
      </div>
      ${campoArea({ nombre: 'nota', etiqueta: 'Tu lista', valor: textoPrevio, filas: 14, placeholder: 'EFECTIVO: $500.000\nDiarios\nPréstamo Ana: $300.000 📅 $20k' })}
      ${boton('Leer lista', { bloque: true, attrs: { 'data-accion': 'leer' } })}
    </div>`, {
    leer: () => {
      const texto = $('textarea', cont)?.value || '';
      if (!texto.trim()) { toast('Pega primero el texto de tu nota.', { tipo: 'info' }); return; }
      let res;
      try { res = analizarNota(texto, { hoy: hoy() }); } catch (e) { toast('No pude leer la nota. Revisa el texto.', { tipo: 'error' }); return; }
      if (!res.cuentas.length && !res.prestamos.length) {
        toast('No encontré cuentas ni préstamos en ese texto.', { tipo: 'error' });
        return;
      }
      paso2(cont, res, texto);
    },
  });
}

const FRECUENCIAS = [
  { valor: '', texto: 'Sin definir' }, { valor: 'diaria', texto: 'Diaria' }, { valor: 'semanal', texto: 'Semanal' },
  { valor: 'quincenal', texto: 'Quincenal' }, { valor: 'mensual', texto: 'Mensual' },
];

const num = (s) => { const n = parseFloat(String(s ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
const textoAviso = (a) => (a === 'Falta la cuota' ? 'Falta la cuota: escríbela' : a === 'Fecha no reconocida' ? 'No entendí la fecha' : a);
const opciones = (lista, sel) => lista.map((o) => html`<option value="${o.valor}" ${o.valor === sel ? crudo('selected') : ''}>${o.texto}</option>`);

function leerFila(tr) {
  const g = (c) => tr.querySelector(`[data-c="${c}"]`);
  return {
    incluir: g('incluir').checked,
    nombre: g('nombre').value.trim(),
    tipo: g('tipo')?.value,
    saldo: leerPesos(g('saldo').value) ?? 0,
    ilegible: [g('saldo'), g('cuota')].some((c) => c && c.value.trim() && leerPesos(c.value) === null),
    frecuencia: g('frecuencia')?.value || null,
    cuota: g('cuota') ? (leerPesos(g('cuota').value) || null) : null,
    fechaProxima: g('fecha')?.value || null,
    entregado: g('entregado') ? (leerPesos(g('entregado').value) || 0) : 0,
  };
}

function paso2(cont, res, texto) {
  const d = store.datos();
  const mora = moraImportar(store.ajustes());
  const CADA = { unica: 'una sola vez', semanal: 'cada semana', mensual: 'cada mes' };
  const existentes = new Set(d.cuentas.map((c) => normalizarNombre(c.nombre)));
  const ver = res.verificacion;
  // Si todas las filas de la nota traen la misma frecuencia, el selector «para todos» arranca con esa.
  const frecuencias = new Set((res.prestamos || []).map((x) => x.frecuencia));
  const conFrec = [...frecuencias].filter(Boolean);
  const freqDefecto = frecuencias.size === 1 && conFrec.length ? conFrec[0] : conFrec.length ? '' : store.ajustes().frecuenciaDefecto || 'mensual';
  const vivas = d.cuentas.filter((c) => !c.archivada && !c.deleted);
  const reciente = anotar.cuentaReciente?.(d, 'entra');
  const cuentaIni = vivas.find((c) => c.id === reciente)?.id || (vivas.find((c) => c.tipo === 'efectivo') || vivas[0])?.id || '';

  const raiz = pintar(cont, html`
    <div class="pila pila--grande">
      <div>
        <h2>Revisa lo que encontré</h2>
        <p class="texto-2">Corrige lo que haga falta. Solo se guarda lo marcado y cuando toques «Guardar todo».</p>
      </div>
      <div data-verificacion class="pila pila--chica"></div>

      <div class="rejilla-2 im-todos">
        <label class="campo"><span class="campo__etiqueta">¿Cuándo cobras la próxima?</span><input type="date" class="campo__control" data-todos="fecha" value="${hoy()}" aria-label="¿Cuándo cobras la próxima? (para todos)"></label>
        <label class="campo"><span class="campo__etiqueta">Frecuencia (solo para las filas que no la traen)</span><select class="campo__control" data-todos="frecuencia" aria-label="Frecuencia para todos">${opciones([{ valor: '', texto: 'La de cada fila' }, ...FRECUENCIAS.slice(1)], freqDefecto)}</select></label>
        <label class="campo"><span class="campo__etiqueta">¿Cuánto ganas?</span><select class="campo__control" data-todos="modoGana" aria-label="Cómo se cuenta lo que ganas">
          <option value="fila" selected>Lo escribo en cada fila</option><option value="pct">Un % de ganancia para todos</option></select></label>
        <label class="campo im-pct" data-pct hidden><span class="campo__etiqueta">% de ganancia</span><input class="campo__control" data-todos="pct" inputmode="decimal" placeholder="Ej: 20" aria-label="Porcentaje de ganancia para todos"></label>
        <label class="campo"><span class="campo__etiqueta">Recargo si se atrasan (%)</span><input class="campo__control" data-todos="mora" inputmode="decimal" value="${String(mora.porcentaje).replace('.', ',')}" aria-label="Recargo si se atrasan, en porcentaje, para todos"><span class="texto-3">0 = sin recargo. ${CADA[mora.periodicidad] || 'cada mes'}, sobre ${mora.base === 'total' ? 'el total' : 'el saldo'}.</span></label>
        <label class="campo"><span class="campo__etiqueta">¿A qué cuenta entran los cobros?</span><select class="campo__control" data-todos="cuenta" aria-label="Cuenta donde entran los cobros">${vivas.length ? vivas.map((c) => html`<option value="${c.id}" ${c.id === cuentaIni ? crudo('selected') : ''}>${c.nombre}</option>`) : html`<option value="">Efectivo</option>`}</select></label>
      </div>

      <div class="pila pila--chica">
        <div class="seccion-titulo">Cuentas (${res.cuentas.length})</div>
        ${res.cuentas.length ? html`<div class="p-tabla-scroll"><table class="tabla tabla--editable im-tabla">
          <thead><tr><th>✓</th><th>Nombre</th><th>Tipo</th><th>Saldo</th></tr></thead>
          <tbody>${res.cuentas.map((c, i) => {
            const dup = existentes.has(normalizarNombre(c.nombre));
            return html`<tr data-fila="cuenta" data-i="${i}">
              <td data-etiqueta="Incluir"><input type="checkbox" data-c="incluir" aria-label="Incluir" ${dup ? '' : crudo('checked')}></td>
              <td data-etiqueta="Nombre"><input class="campo__control" data-c="nombre" value="${c.nombre}" aria-label="Nombre de la cuenta">${dup ? html`<div class="texto-3">Ya tienes una cuenta así</div>` : ''}</td>
              <td data-etiqueta="Tipo"><select class="campo__control" data-c="tipo" aria-label="Tipo">${opciones(TIPOS_CUENTA, c.tipo)}</select></td>
              <td data-etiqueta="Saldo"><input class="campo__control" data-c="saldo" data-dinero inputmode="numeric" value="${formatoMiles(c.saldo)}" aria-label="Saldo"></td>
            </tr>`;
          })}</tbody></table></div>` : html`<p class="texto-2">No encontré cuentas.</p>`}
      </div>

      <div class="pila pila--chica">
        <div class="seccion-titulo">Préstamos (${res.prestamos.length})</div>
        ${res.prestamos.length ? html`<div class="p-tabla-scroll"><table class="tabla tabla--editable im-tabla">
          <thead><tr><th>✓</th><th>Cliente</th><th>Saldo</th><th>Frecuencia</th><th>Cuota</th><th>Le entregaste (opcional)</th><th>Próxima fecha</th><th>Observaciones</th></tr></thead>
          <tbody>${res.prestamos.map((f, i) => { const du = f.dudoso || {}; const inv = (k) => (du[k] ? crudo('aria-invalid="true"') : ''); const cl = (k) => `campo__control${du[k] ? ' im-dudoso' : ''}`; return html`<tr data-fila="prestamo" data-i="${i}">
            <td data-etiqueta="Incluir"><input type="checkbox" data-c="incluir" aria-label="Incluir" ${f.incluir ? crudo('checked') : ''}></td>
            <td data-etiqueta="Cliente"><input class="campo__control" data-c="nombre" value="${f.nombreCliente}" aria-label="Cliente"></td>
            <td data-etiqueta="Saldo"><input class="${cl('saldo')}" ${inv('saldo')} data-c="saldo" data-dinero inputmode="numeric" value="${formatoMiles(f.saldo)}" aria-label="Saldo"></td>
            <td data-etiqueta="Frecuencia"><select class="campo__control" data-c="frecuencia" aria-label="Frecuencia">${opciones(FRECUENCIAS, f.frecuencia || '')}</select></td>
            <td data-etiqueta="Cuota"><input class="${cl('cuota')}" ${inv('cuota')} data-c="cuota" data-dinero inputmode="numeric" value="${f.cuota ? formatoMiles(f.cuota) : ''}" aria-label="Cuota"></td>
            <td data-etiqueta="Le entregaste (opcional)"><input class="campo__control" data-c="entregado" data-dinero inputmode="numeric" value="" aria-label="Le entregaste (opcional)" aria-describedby="im-ayuda-ent"><div class="texto-3" id="im-ayuda-ent">Si ya te abonó, escribe solo el capital que falta</div><div class="texto-3 im-falta-ent" role="status"></div></td>
            <td data-etiqueta="Próxima fecha"><input type="date" class="${cl('fecha')}" ${inv('fecha')} data-c="fecha" value="${f.fechaProxima || ''}" aria-label="Próxima fecha" data-vacia="1"></td>
            <td data-etiqueta="Observaciones" class="texto-3">${[...f.avisos.map(textoAviso), f.pagadoHoy ? 'Pagó hoy' : ''].filter(Boolean).map((x, k) => (k < f.avisos.length && (du.cuota || du.fecha || du.saldo) && x !== 'Sin frecuencia' ? html`<div class="im-aviso" role="alert">${x}</div>` : html`<div>${x}</div>`))}</td>
          </tr>`; })}</tbody></table></div>` : html`<p class="texto-2">No encontré préstamos.</p>`}
      </div>

      ${res.ignoradas.length ? html`<details class="detalles"><summary>Líneas que ignoré (${res.ignoradas.length})</summary>
        <div class="pila pila--chica">${res.ignoradas.map((x) => html`<div class="texto-3">Línea ${x.linea}: ${x.texto}</div>`)}</div></details>` : ''}

      <div class="rejilla-2">
        ${boton('Guardar todo', { bloque: true, attrs: { 'data-accion': 'guardar' } })}
        ${boton('Volver a pegar', { variante: 'secundario', bloque: true, attrs: { 'data-accion': 'volver' } })}
      </div>
    </div>`, {
    volver: () => paso1(cont, null, texto),
    guardar: (btn) => guardar(raiz, res, btn),
  });

  // Los campos de dinero de la tabla se formatean al escribir (montar no los toca: pintar ya montó).
  const filas = (tipo) => [...raiz.querySelectorAll(`tr[data-fila="${tipo}"]`)];
  const verificar = () => {
    const sumaP = filas('prestamo').reduce((s, tr) => s + leerFila(tr).saldo, 0);
    const sumaC = filas('cuenta').reduce((s, tr) => s + leerFila(tr).saldo, 0);
    const avisos = [];
    if (ver.clientesNota != null) {
      avisos.push(sumaP === ver.clientesNota
        ? html`<div class="banner banner--info">La suma de préstamos (${formatoPesos(sumaP)}) coincide con la línea CLIENTES de la nota.</div>`
        : html`<div class="banner banner--alerta">La suma de préstamos da ${formatoPesos(sumaP)} y la nota dice ${formatoPesos(ver.clientesNota)}.</div>`);
    }
    if (ver.totalNota != null) {
      avisos.push(sumaP + sumaC === ver.totalNota
        ? html`<div class="banner banner--info">El total (${formatoPesos(sumaP + sumaC)}) coincide con el TOTAL de la nota.</div>`
        : html`<div class="banner banner--alerta">Cuentas más préstamos dan ${formatoPesos(sumaP + sumaC)} y la nota dice ${formatoPesos(ver.totalNota)}.</div>`);
    }
    montar($('[data-verificacion]', raiz), html`${avisos}`);
  };
  raiz.firstElementChild.addEventListener('input', verificar);
  verificar();
  // Fecha que se usa en las filas que no traen la suya: se avisa bajo cada una.
  const pintarDefecto = () => {
    const f = raiz.querySelector('[data-todos="fecha"]')?.value || hoy();
    for (const td of raiz.querySelectorAll('td[data-etiqueta="Próxima fecha"]')) {
      let nota = td.querySelector('.im-defecto');
      if (!nota) { nota = document.createElement('div'); nota.className = 'texto-3 im-defecto'; td.appendChild(nota); }
      nota.textContent = td.querySelector('input')?.value ? '' : `Se usará ${f.split('-').reverse().join('/')}`;
    }
  };
  // «Falta lo que entregaste» solo si no hay ni entregado en la fila ni % para todos.
  const pintarEntregado = () => {
    const pct = raiz.querySelector('[data-todos="modoGana"]')?.value === 'pct' && num(raiz.querySelector('[data-todos="pct"]')?.value) > 0;
    const cx = raiz.querySelector('[data-pct]'); if (cx) cx.hidden = raiz.querySelector('[data-todos="modoGana"]')?.value !== 'pct';
    for (const tr of filas('prestamo')) {
      const av = tr.querySelector('.im-falta-ent');
      if (av) av.textContent = pct || leerFila(tr).entregado > 0 ? '' : 'Si lo dejas vacío, queda con lo que debe';
    }
  };
  raiz.addEventListener('input', () => { pintarDefecto(); pintarEntregado(); });
  raiz.addEventListener('change', pintarEntregado);
  pintarDefecto();
  pintarEntregado();
}

async function guardar(raiz, res, btn) {
  if (btn.disabled) return;
  const fd = raiz.querySelector('[data-todos="fecha"]')?.value;
  const pct = raiz.querySelector('[data-todos="modoGana"]')?.value === 'pct' ? num(raiz.querySelector('[data-todos="pct"]')?.value) : null;
  const recargo = num(raiz.querySelector('[data-todos="mora"]')?.value) ?? 0;
  if (recargo < 0 || recargo > 100) { toast('El recargo va de 0 a 100.', { tipo: 'error' }); return; }
  const extra = {
    mora: { ...moraImportar(store.ajustes()), porcentaje: recargo },
    fechaDefecto: esFechaValida(fd) ? fd : undefined, frecuenciaDefecto: raiz.querySelector('[data-todos="frecuencia"]')?.value || undefined,
    porcentajeGanancia: pct > 0 ? pct : undefined, cuentaId: raiz.querySelector('[data-todos="cuenta"]')?.value || undefined,
  };
  const filasC = [...raiz.querySelectorAll('tr[data-fila="cuenta"]')].map((tr) => ({ ...res.cuentas[+tr.dataset.i], ...leerFila(tr) })).filter((x) => x.incluir);
  const filasP = [...raiz.querySelectorAll('tr[data-fila="prestamo"]')].map((tr) => ({ base: res.prestamos[+tr.dataset.i], ...leerFila(tr) })).filter((x) => x.incluir);
  if (!filasC.length && !filasP.length) { toast('No hay nada marcado para guardar.', { tipo: 'info' }); return; }
  if ([...filasC, ...filasP].some((x) => x.ilegible)) { toast('Hay un valor que no se entiende. Escríbelo en pesos, por ejemplo 50.000.', { tipo: 'error' }); return; }
  if (filasC.some((x) => !x.nombre) || filasP.some((x) => !x.nombre)) { toast('Hay filas marcadas sin nombre. Escríbelo o desmárcalas.', { tipo: 'error' }); return; }

  btn.disabled = true;
  const d = store.datos();
  const ajustes = store.ajustes();
  const hoyF = hoy();
  const mapa = new Map(d.clientes.map((c) => [normalizarNombre(c.nombre), c.id]));
  let nCuentas = 0; let nClientes = 0; let nPrestamos = 0;
  try {
    for (const c of filasC) {
      await store.crear('cuentas', cuentaDesdeFila({ ...c, saldo: c.saldo }));
      nCuentas++;
    }
    for (const f of filasP) {
      const clave = normalizarNombre(f.nombre);
      let clienteId = mapa.get(clave);
      if (!clienteId) {
        const c = await crearCliente(f.nombre);
        clienteId = c.id; mapa.set(clave, clienteId); nClientes++;
      }
      const fila = { ...f.base, nombreCliente: f.nombre, saldo: f.saldo, frecuencia: f.frecuencia, cuota: f.cuota, fechaProxima: f.fechaProxima, entregado: f.entregado };
      await store.crear('prestamos', prestamoDesdeFila(fila, { hoy: hoyF, clienteId, ajustes }, extra));
      nPrestamos++;
    }
  } catch (e) {
    btn.disabled = false;
    toast(`Se guardó solo una parte (${nCuentas} cuentas, ${nPrestamos} préstamos). Revisa antes de repetir para no duplicar.`, { tipo: 'error', duracion: 7000 });
    return;
  }
  celebrar('¡Nota importada!');
  const hecho = [[nCuentas, 'cuenta', 'cuentas'], [nClientes, 'cliente nuevo', 'clientes nuevos'], [nPrestamos, 'préstamo', 'préstamos']]
    .filter(([n]) => n > 0).map(([n, uno, varios]) => `${n} ${n === 1 ? uno : varios}`);
  toast(`Listo: ${hecho.join(', ').replace(/, ([^,]*)$/, ' y $1')}.`, { tipo: 'ok', duracion: 5000 });
  ir('inicio');
}

const crearCliente = (nombre, telefono = '', donde = {}) => store.crear('clientes', { nombre, telefono, cedula: '', direccion: '', fiador: null, notas: '', calificacion: null, ...donde });

// ---------- «Ya me debía» ----------

/** El préstamo de una deuda que ya venía: queda como importado, así que no saca plata de las cuentas. */
export function deudaQueYaVenia({ saldo, frecuencia, cuota, fecha, ganancia }, { hoy: hoyF, clienteId, ajustes = {} }) {
  const abierto = frecuencia === 'abierto';
  const p = prestamoDesdeFila({
    saldo, texto: '', cuota: abierto ? saldo : Math.min(cuota, saldo),
    frecuencia: abierto ? 'mensual' : frecuencia, fechaProxima: fecha || (abierto ? sumarDias(hoyF, 30) : hoyF),
  }, { hoy: hoyF, clienteId, ajustes }, { porcentajeGanancia: ganancia > 0 ? ganancia : undefined });
  // Igual que «cuando pueda» en el formulario de préstamo.
  if (abierto) Object.assign(p, { abierto: true, fechaCobro: fecha || null, saltar: 'ninguno', mora: { porcentaje: 0, base: 'saldo', periodicidad: 'mensual' }, parcial: 'pendiente', exceso: 'adelanta' });
  return p;
}

// Un cliente solo se borra si nada más (deudas, ventas, fotos...) lo nombra.
async function borrarSiSobra(clienteId) {
  if (Object.values(store.datos()).some((l) => Array.isArray(l) && l.some((r) => r.clienteId === clienteId))) return;
  await store.borrar('clientes', clienteId);
}

const textoNum = (n) => (n > 0 ? String(n).replace('.', ',') : '');

export function abrirYaMeDebia({ id = null } = {}) {
  const guardado = id ? store.obtener('prestamos', id) : null;
  const viejo = guardado && { ...guardado }; // copia: al guardar, el registro vivo cambia
  if (id && (!viejo || viejo.deleted)) { toast('No encontramos esa deuda', { tipo: 'error' }); return Promise.resolve(null); }
  const aj = store.ajustes();
  // Al corregir se cuenta desde el día en que se anotó: así una fecha que ya pasó no se corre sola.
  const desde = viejo?.fechaInicio || hoy();
  const cli = viejo ? store.obtener('clientes', viejo.clienteId) : null;
  const frecIni = viejo ? (viejo.abierto ? 'abierto' : viejo.frecuencia) : aj.frecuenciaDefecto || 'diaria';
  const fechaIni = viejo ? (viejo.abierto ? viejo.fechaCobro || '' : viejo.fechaPrimeraCuota) : frecIni === 'diaria' ? desde : '';
  const pctViejo = viejo?.entregado > 0 ? calcularPorcentaje({ entregado: viejo.entregado, totalDevolver: viejo.totalDevolver }) : null;
  const pctIni = textoNum(viejo ? pctViejo : aj.porcentajeDefecto);

  return hojaForm({
    titulo: viejo ? 'Corregir' : '¿Quién te debe?',
    contenido: html`
      <form class="pila" novalidate>
        ${campoTexto({ nombre: 'nombre', etiqueta: 'Nombre', valor: cli?.nombre || '', requerido: true, attrs: { autocomplete: 'off', maxlength: '60' } })}
        ${campoTexto({ nombre: 'telefono', etiqueta: 'Celular, para escribirle por WhatsApp', valor: cli?.telefono || '', tipo: 'tel', placeholder: '300 123 4567' })}
        ${camposDireccion(cli)}
        ${campoDinero({ nombre: 'saldo', etiqueta: '¿Cuánto te debe hoy?', valor: viejo?.totalDevolver ?? null, requerido: true })}
        <div class="ym-frec">${segmentado({ nombre: 'frecuencia', etiqueta: '¿Cada cuánto te paga?', valor: frecIni, opciones: [{ valor: 'diaria', texto: 'Diario' }, { valor: 'semanal', texto: 'Semanal' }, { valor: 'quincenal', texto: 'Quincenal' }, { valor: 'mensual', texto: 'Mensual' }, { valor: 'abierto', texto: 'Cuando pueda' }] })}</div>
        <div data-cuota>${campoDinero({ nombre: 'cuota', etiqueta: '¿Cuánto te paga cada vez?', valor: viejo && !viejo.abierto ? viejo.valorCuota : null, requerido: true })}</div>
        <div class="pila pila--chica">
          ${campoFecha({ nombre: 'fecha', etiqueta: '¿Cuándo le toca pagar?', valor: fechaIni, min: desde })}
          <p class="campo__ayuda" data-ayuda-fecha>Si está atrasado, pon la fecha de hoy.</p>
        </div>
        <p class="bi-linea" data-linea aria-live="polite"></p>
        <details class="detalles"><summary>Más opciones</summary><div class="detalles__cuerpo pila">
          ${campoTexto({ nombre: 'ganancia', etiqueta: '¿Qué parte es ganancia? (%)', valor: pctIni, placeholder: 'Ej: 20', attrs: { inputmode: 'decimal' } })}
        </div></details>
        <div class="hoja__pie">${boton('Guardar', { tipo: 'submit', bloque: true })}</div>
        ${viejo ? boton('Borrar', { variante: 'texto', icono: 'borrar', bloque: true, attrs: { 'data-borra': '1' } }) : ''}
      </form>`,
  }, (el, cerrar) => {
    const form = $('form', el);
    const F = (n) => form.elements.namedItem(n);
    let fechaTocada = !!viejo;

    const leer = () => ({
      saldo: leerPesos(F('saldo').value), frecuencia: F('frecuencia').value,
      cuota: leerPesos(F('cuota').value), fecha: F('fecha').value, ganancia: num(F('ganancia').value),
    });
    const nPagos = (c) => Math.ceil(c.saldo / Math.min(c.cuota, c.saldo));

    const alCambiar = (ev) => {
      const n = ev?.target?.name;
      if (n === 'fecha') fechaTocada = true;
      if (n === 'frecuencia' && !fechaTocada) F('fecha').value = F('frecuencia').value === 'diaria' ? desde : '';
      const c = leer();
      const abierto = c.frecuencia === 'abierto';
      $('[data-cuota]', form).hidden = abierto;
      $('[data-ayuda-fecha]', form).hidden = abierto;
      F('fecha').closest('.campo').querySelector('label').textContent = abierto ? '¿Cuándo quedó de pagarte? (opcional)' : '¿Cuándo le toca pagar?\u00a0*';
      const linea = $('[data-linea]', form);
      linea.textContent = '';
      if (abierto || !(c.saldo > 0 && c.cuota > 0) || nPagos(c) > 1000) return;
      const fin = esFechaValida(c.fecha) && c.fecha >= desde ? fechaCierre(deudaQueYaVenia(c, { hoy: desde, clienteId: '', ajustes: aj })) : null;
      const k = nPagos(c);
      linea.textContent = `${k} pago${k === 1 ? '' : 's'} de ${formatoPesos(Math.min(c.cuota, c.saldo))}${fin ? ` · termina el ${formatoCorto(fin)}` : ''}`;
    };
    form.addEventListener('input', alCambiar);
    form.addEventListener('change', alCambiar);
    alCambiar();

    alEnviar(form, async () => {
      const c = leer();
      const nombre = F('nombre').value.trim();
      const telefono = F('telefono').value.replace(/\D/g, '');
      const donde = { direccion: F('direccion').value, ciudad: F('ciudad').value };
      const abierto = c.frecuencia === 'abierto';
      const errores = {};
      if (!nombre) errores.nombre = 'Escribe el nombre';
      if (!(c.saldo > 0)) errores.saldo = 'Escribe cuánto te debe';
      if (!abierto && !(c.cuota > 0)) errores.cuota = 'Escribe cuánto te paga cada vez';
      else if (!abierto && c.saldo > 0 && nPagos(c) > 1000) errores.cuota = `Revisa: serían ${nPagos(c)} pagos`;
      if (!abierto && !c.fecha) errores.fecha = 'Elige el día';
      else if (c.fecha && !(esFechaValida(c.fecha) && c.fecha >= desde)) errores.fecha = 'Pon hoy o un día que no haya pasado';
      const g = F('ganancia').value.trim();
      if (g && !(c.ganancia >= 0 && !Number.isNaN(Number(g.replace(',', '.'))))) errores.ganancia = 'Escribe solo el número, por ejemplo 20';
      mostrarErrores(form, errores);
      if (Object.keys(errores).length) return;

      const clave = normalizarNombre(nombre);
      const mismo = store.datos().clientes.find((x) => x.id !== viejo?.clienteId && normalizarNombre(x.nombre) === clave);
      let cliente = mismo || (viejo ? cli : null);
      const nuevoCliente = !cliente;
      if (nuevoCliente) cliente = await crearCliente(nombre, telefono, cambioDireccion(null, donde));
      else if (viejo && !mismo) await store.actualizar('clientes', cliente.id, { nombre, telefono, ...cambioDireccion(cliente, donde) });
      else { // al que ya existía solo se le completa lo que le falte
        const falta = { ...(telefono && !cliente.telefono && { telefono }), ...(donde.direccion.trim() && !cliente.direccion && cambioDireccion(cliente, donde)) };
        if (Object.keys(falta).length) await store.actualizar('clientes', cliente.id, falta);
      }
      const p = deudaQueYaVenia(c, { hoy: desde, clienteId: cliente.id, ajustes: aj });

      if (!viejo) {
        const n = await store.crear('prestamos', p);
        avisoConDeshacer(`Anotado: ${cliente.nombre} te debe ${formatoPesos(c.saldo)}`, async () => {
          await store.borrar('prestamos', n.id);
          if (nuevoCliente) await borrarSiSobra(cliente.id);
        });
        cerrar(n.id);
        return;
      }
      // Lo que esta hoja no pregunta se queda como estaba.
      if (!abierto && !viejo.abierto) Object.assign(p, { mora: viejo.mora, saltar: viejo.saltar, parcial: viejo.parcial, exceso: viejo.exceso });
      if (c.saldo === viejo.totalDevolver && g === pctIni) Object.assign(p, { entregado: viejo.entregado, porCompletar: viejo.porCompletar });
      await store.actualizar('prestamos', viejo.id, {
        ...p, abierto, fechaCobro: abierto ? p.fechaCobro : null, cuentaId: viejo.cuentaId, nota: viejo.nota,
        importado: { ...viejo.importado, saldoNota: c.saldo },
      });
      if (viejo.clienteId !== cliente.id) await borrarSiSobra(viejo.clienteId);
      toast('Cambios guardados', { tipo: 'ok' });
      cerrar(viejo.id);
    });

    $('[data-borra]', form)?.addEventListener('click', async () => {
      if (!(await confirmar({ titulo: 'Borrar deuda', mensaje: `¿Borrar lo que te debe ${cli?.nombre || 'esta persona'}?`, aceptar: 'Borrar', peligro: true }))) return;
      await pausa();
      await store.borrar('prestamos', viejo.id);
      await borrarSiSobra(viejo.clienteId);
      toast('Borrado', { tipo: 'ok' });
      cerrar(null);
    });
  });
}
