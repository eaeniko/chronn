// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// D61 e D62: os diálogos do primeiro uso, com uma página de mentira (só o que o `abrirDialogo` usa).
import test from 'node:test';
import assert from 'node:assert/strict';

class Elemento extends EventTarget {
  constructor(partes = {}) {
    super();
    Object.assign(this, { partes, disabled: false, style: {}, dataset: {}, isConnected: true, innerHTML: '', atributos: {} });
  }
  querySelector(sel) {
    return this.partes[sel] ?? null;
  }
  querySelectorAll() {
    return [];
  }
  getAttribute(k) {
    return this.atributos[k] ?? null;
  }
  setAttribute(k, v) {
    this.atributos[k] = v;
  }
  removeAttribute(k) {
    delete this.atributos[k];
  }
  matches() {
    return false;
  }
  focus() {}
  remove() {
    naTela = naTela.filter((x) => x !== this);
  }
}

/** Os diálogos na tela, do mais velho ao mais novo. */
let naTela = [];
const pedidos = [];
const documento = Object.assign(new EventTarget(), {
  activeElement: null,
  documentElement: { lang: 'pt-BR', dataset: {} },
  contains: () => false,
  querySelector: () => null,
  querySelectorAll: () => [],
  body: { append: (el) => naTela.push(el) },
  createElement() {
    const form = new Elemento({ '[type="submit"]': new Elemento(), '[data-cancelar]': new Elemento() });
    return new Elemento({ form, '.dlg-erro': new Elemento() });
  },
});
globalThis.document = documento;
globalThis.HTMLElement = Elemento;
globalThis.window = Object.assign(new EventTarget(), {
  __TAURI__: { core: { invoke: async (nome) => (pedidos.push(nome), null) }, event: { listen: async () => () => {} } },
});

const { pronto } = await import('./primeiro-uso.js');
const { abrirDialogo } = await import('./editar.js');
const espera = (ms) => new Promise((k) => setTimeout(k, ms));
const daTela = () => naTela.at(-1)?.partes.form;
const esc = () => documento.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key: 'Escape' }));

test('D61: o "Fazer o tour" do fim do primeiro uso abre o tour; o "Agora não", não', async () => {
  let tours = 0;
  documento.addEventListener('pedir-tour', () => (tours += 1));
  pronto({});
  daTela().dispatchEvent(new Event('submit', { cancelable: true }));
  await espera(0);
  assert.equal(naTela.length, 0, 'o diálogo saiu');
  assert.deepEqual([tours, pedidos], [1, []]);
  pronto({});
  daTela().partes['[data-cancelar]'].dispatchEvent(new Event('click'));
  await espera(0);
  assert.deepEqual([tours, pedidos], [1, ['marcar_tour_visto']]);
});

test('D62: com o "Pular" esperando o núcleo, o Esc não fecha o passo para o seguinte abrir sozinho', async () => {
  let seguir;
  let fechou = 0;
  const h = abrirDialogo({
    titulo: 'Passo 2',
    corpo: '',
    cancelar: 'Pular',
    aoEnviar: () => {},
    aoCancelar: () => new Promise((ok) => (seguir = ok)),
    aoFechar: () => (fechou += 1),
  });
  const pular = h.form.partes['[data-cancelar]'];
  pular.dispatchEvent(new Event('click'));
  esc();
  assert.equal(fechou, 0);
  assert.equal(pular.disabled, true);
  seguir();
  await espera(0);
  assert.equal(pular.disabled, false);
  // o botão desligado perdeu o foco: com o diálogo ainda na tela, ele volta
  let focos = 0;
  pular.focus = () => (focos += 1);
  documento.activeElement = pular;
  pular.dispatchEvent(new Event('click'));
  documento.activeElement = documento.body;
  seguir();
  await espera(0);
  assert.equal(focos, 1);
  documento.activeElement = null;
  // sem nada esperando, o Esc fecha como sempre
  esc();
  assert.equal(fechou, 1);
});
