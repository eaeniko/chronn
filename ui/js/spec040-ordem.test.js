// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 040, parte 2 (US 040.3 e 040.4): pôr os timers e os grupos na ordem (a alça M1, soltar noutro
// grupo do espaço G1, "Subir" e "Descer", Alt+↑ e Alt+↓) e "Usados por último" (O1). As contas saem dos
// módulos; o arrastar roda com um DOM de mentira, e os tratadores do Painel saem da fonte dele.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ordem from './arrastar.js';
import * as uso from './ordem-uso.js';
import { listaDoPainel, htmlDoMenuTimer, htmlDoMenuGrupo } from './espacos.js';
import { htmlPainel, campoOrdemTimers } from './ajustes.js';
import { DICIONARIOS, TEXTOS, definirIdioma } from './textos.js';

const fonte = (nome) => readFileSync(new URL(nome, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const PAINEL = fonte('./painel.js');
const CSS = fonte('../css/app.css');

const t = (id, nome, x = {}) => ({ id, nome, cor: '#7b88ff', rodando: false, trechos: [], sessoes: [], ajustes: [], ajuste_ms: 0, zerado_em: null, ultimo_uso: null, ...x });
/** Trabalho: Site (1, 2, 3), Suporte (4), Vazio e o "Sem grupo" (5, 7); Pessoal: Casa (6). */
const estado = (config = {}) => ({
  espacos: [
    { id: 1, nome: 'Trabalho', cor: '#7b88ff', ordem: 0, arquivado: false },
    { id: 2, nome: 'Pessoal', cor: '#2fd19b', ordem: 1, arquivado: false },
  ],
  grupos: [
    { id: 10, nome: 'Site', cor: '#7b88ff', espaco_id: 1, timers: [t(1, 'Textos'), t(2, 'Loja'), t(3, 'Blog')] },
    { id: 20, nome: 'Suporte', cor: '#7b88ff', espaco_id: 1, timers: [t(4, 'Chamados')] },
    { id: 40, nome: 'Vazio', cor: '#7b88ff', espaco_id: 1, timers: [] },
    { id: null, nome: 'Sem grupo', cor: '#8b8e98', espaco_id: 1, timers: [t(5, 'Emails'), t(7, 'Notas')] },
    { id: 30, nome: 'Casa', cor: '#2fd19b', espaco_id: 2, timers: [t(6, 'Horta')] },
  ],
  config,
});
const ids = (s, g = 10) => s.grupos.find((x) => x.id === g)?.timers.map((x) => x.id);

// ---- as contas ----

test('spec 040 (US 040.3): as contas da ordem: onde cai, um lugar por vez, as pontas e a rolagem', () => {
  assert.deepEqual(ordem.naNovaOrdem([1, 2, 3], 3, 1), [3, 1, 2]);
  assert.deepEqual(ordem.naNovaOrdem([1, 2, 3], 1, 3), [2, 1, 3]);
  assert.deepEqual(ordem.naNovaOrdem([1, 2, 3], 1, null), [2, 3, 1]);
  assert.deepEqual(ordem.naNovaOrdem([1, 2, 3], 2, 2), [1, 2, 3]);
  assert.deepEqual(ordem.naNovaOrdem([1, 2, 3], 9, 2), [1, 9, 2, 3], 'o que vem de outro grupo entra no lugar');
  assert.deepEqual(ordem.umPasso([1, 2, 3], 2, -1), [2, 1, 3]);
  assert.deepEqual(ordem.umPasso([1, 2, 3], 2, 1), [1, 3, 2]);
  assert.equal(ordem.umPasso([1, 2, 3], 1, -1), null);
  assert.equal(ordem.umPasso([1, 2, 3], 3, 1), null);
  const c = [{ id: 1, topo: 0, base: 40 }, { id: 2, topo: 44, base: 84 }];
  assert.deepEqual(ordem.ondeCai(c, 10), { antesDe: 1, linha: 0 });
  assert.deepEqual(ordem.ondeCai(c, 30), { antesDe: 2, linha: 42 });
  assert.deepEqual(ordem.ondeCai(c, 70), { antesDe: null, linha: 84 });
  // só os vãos à vista: o mais perto entre eles, ou nenhum
  assert.deepEqual(ordem.ondeCai(c, 5, 4, 60), { antesDe: 2, linha: 42 });
  assert.equal(ordem.ondeCai(c, 20, 4, 38), null);
  assert.equal(ordem.ondeCai([], 20), null);
  assert.ok(ordem.rolagemPerto(5, 0, 300) < 0);
  assert.equal(ordem.rolagemPerto(150, 0, 300), 0);
  assert.ok(ordem.rolagemPerto(299, 0, 300) > 0);
});

test('spec 040 (US 040.3): a ordem aparece na tela antes do núcleo; de outro grupo, o timer sai de lá', () => {
  const s = estado();
  assert.deepEqual(ordem.listaDoTimer(s, 2), { tipo: 'timer', grupoId: 10, espacoId: 1, ids: [1, 2, 3] });
  assert.deepEqual(ordem.listaDoTimer(s, 7), { tipo: 'timer', grupoId: null, espacoId: 1, ids: [5, 7] });
  assert.equal(ordem.listaDoTimer(s, 99), null);
  assert.deepEqual(ordem.listaDoGrupo(s, 20), { tipo: 'grupo', espacoId: 1, ids: [10, 20, 40] });
  assert.equal(ordem.listaDoGrupo(s, null), null, 'o "Sem grupo" não se arrasta');
  const a = ordem.comAOrdem(s, ordem.listaDoTimer(s, 3), [3, 1, 2]);
  assert.deepEqual([ids(a), ids(s)], [[3, 1, 2], [1, 2, 3]], 'o de antes fica, para voltar se o núcleo recusar');
  // para o Suporte, no topo; e os dois do "Sem grupo" vão embora: ele some da tela, como no núcleo
  const b = ordem.comAOrdem(s, ordem.listaDoLugar(s, 20, 1), [2, 4]);
  assert.deepEqual([ids(b), ids(b, 20)], [[1, 3], [2, 4]]);
  const c = ordem.comAOrdem(s, ordem.listaDoLugar(s, 40, 1), [5, 7]);
  assert.deepEqual([ids(c, 40), ids(c, null), c.grupos.map((g) => g.id)], [[5, 7], undefined, [10, 20, 40, 30]]);
  // um timer que chegou no meio, fora dos ids, não some
  assert.deepEqual(ids(ordem.comAOrdem(s, ordem.listaDoTimer(s, 1), [2, 1])), [2, 1, 3]);
  const g = ordem.comAOrdem(s, ordem.listaDoGrupo(s, 20), [20, 40, 10]);
  assert.deepEqual(g.grupos.map((x) => x.id), [20, 40, 10, null, 30], 'o "Sem grupo" e o outro espaço ficam no lugar');
  assert.deepEqual(ordem.comandoDaOrdem(ordem.listaDoTimer(s, 7), [7, 5]), ['ordenar_timers', { grupo_id: null, espaco_id: 1, ids: [7, 5] }]);
  assert.deepEqual(ordem.comandoDaOrdem(ordem.listaDoGrupo(s, 10), [20, 10]), ['ordenar_grupos', { espaco_id: 1, ids: [20, 10] }]);
});

test('spec 040 (US 040.3): um estado atrasado não desfaz a ordem que ainda está sendo gravada', () => {
  const com = (...v) => ({ config: { v }, grupos: [{ id: 10, espaco_id: 1, timers: v.map((id) => ({ id })) }] });
  const lista = (s) => ordem.listaDoTimer(s, 1);
  const p = ordem.criarOrdemPendente();
  const s0 = com(1, 2, 3, 4);
  assert.equal(p.aplicar(s0), s0, 'nada pendente');
  const [um, s1] = p.comecar(s0, lista(s0), [2, 1, 3, 4]);
  const [dois, s2] = p.comecar(s1, lista(s1), [2, 3, 1, 4]);
  assert.deepEqual([ids(s1), ids(s2)], [[2, 1, 3, 4], [2, 3, 1, 4]]);
  // o estado do 1º passo chega depois do 2º: a tela fica no 2º
  const atrasado = com(2, 1, 3, 4);
  const naTela = p.aplicar(atrasado);
  assert.deepEqual(ids(naTela), [2, 3, 1, 4]);
  assert.equal(p.acabou(um, true, naTela), naTela, 'o 1º gravou, o 2º ainda não');
  assert.deepEqual(ids(p.aplicar(atrasado)), [2, 3, 1, 4]);
  // o 2º foi recusado: volta a ordem do núcleo, sem mexer no resto do estado
  const volta = p.acabou(dois, false, naTela);
  assert.deepEqual(ids(volta), [2, 1, 3, 4]);
  assert.equal(volta.config, naTela.config);
  assert.equal(p.aplicar(atrasado), atrasado, 'acabou');
});

test('spec 040 (US 040.3): duas ordens indo ao mesmo tempo, em grupos diferentes: nenhuma desfaz a outra', () => {
  const p = ordem.criarOrdemPendente();
  const s0 = estado();
  // o 1 vai para o Suporte e, logo depois, o Site (sem ele) troca de ordem
  const [um, s1] = p.comecar(s0, ordem.listaDoLugar(s0, 20, 1), [4, 1]);
  const [dois, s2] = p.comecar(s1, ordem.listaDoTimer(s1, 3), [3, 2]);
  const vejo = (s) => [ids(s), ids(s, 20)];
  assert.deepEqual(vejo(s2), [[3, 2], [4, 1]]);
  assert.deepEqual(vejo(p.aplicar(estado())), [[3, 2], [4, 1]], 'um estado de antes das duas: o 1 não volta ao Site');
  // a segunda recusada: só ela volta
  assert.deepEqual(vejo(p.acabou(dois, false, s2)), [[2, 3], [4, 1]]);
  assert.equal(p.acabou(um, true, s2), s2);
  // a primeira gravada e a segunda recusada, sem um estado novo no meio
  const q = ordem.criarOrdemPendente();
  const [a, x1] = q.comecar(s0, ordem.listaDoLugar(s0, 20, 1), [4, 1]);
  const [b, x2] = q.comecar(x1, ordem.listaDoTimer(x1, 3), [3, 2]);
  q.acabou(a, true, x2);
  assert.deepEqual(vejo(q.acabou(b, false, x2)), [[2, 3], [4, 1]]);
  // o grupo que saiu da tela não leva o timer junto
  const sem = { ...s0, grupos: s0.grupos.filter((g) => g.id !== 20) };
  assert.equal(ordem.comAOrdem(sem, ordem.listaDoLugar(s0, 20, 1), [4, 1]), sem);
});

// ---- a alça, o ⋯ e as teclas ----

const alcasDe = (h) => [...h.matchAll(/data-alca="(\w+)" data-id="(\d+)"/g)].map((m) => `${m[1]} ${m[2]}`);

test('spec 040 (US 040.3): a alça só com para onde ir; fora do teclado e do leitor de tela', () => {
  const s = estado();
  const h = listaDoPainel(s, 1, 0, new Set(), null);
  assert.deepEqual(alcasDe(h), ['grupo 10', 'timer 1', 'timer 2', 'timer 3', 'grupo 20', 'timer 4', 'grupo 40', 'timer 5', 'timer 7']);
  // o único timer do único grupo do espaço: nada a ordenar
  assert.deepEqual(alcasDe(listaDoPainel(s, 2, 0, new Set(), null)), []);
  // o único do grupo, só com o "Sem grupo" por perto: o timer vai para lá; o grupo não tem com quem trocar
  const dois = { ...s, grupos: [s.grupos[1], s.grupos[3]] };
  assert.deepEqual(alcasDe(listaDoPainel(dois, 1, 0, new Set(), null)), ['timer 4', 'timer 5', 'timer 7']);
  for (const a of h.match(/<span class="alca"[^>]*>/g)) {
    assert.match(a, /aria-hidden="true"/);
    assert.doesNotMatch(a, /tabindex/);
  }
  assert.match(CSS, /\.alca \{[^}]*position: absolute; left: calc\(-1 \* var\(--e-borda\)\);[^}]*opacity: 0;[^}]*touch-action: none;/);
  assert.match(CSS, /\.alca \{[^}]*\*\/[^}]*width: 1\.75rem; padding-right: calc\(1\.75rem - var\(--e-borda\)\);/);
  assert.match(CSS, /\.kl:hover > \.alca, \.kl:focus-visible > \.alca, \.gh:hover > \.alca, \.gh:has\(:focus-visible\) > \.alca \{ opacity: 1; \}/);
});

test('spec 040 (US 040.3): "Subir" e "Descer" no ⋯, com a tecla ao lado e apagados na ponta; só no Painel', () => {
  const s = estado();
  const h = htmlDoMenuTimer({ id: 1, nome: 'Textos' }, { i: 0, n: 3 });
  const itens = (x, k) => [...x.matchAll(new RegExp(`data-${k}="(\\w+)"`, 'g'))].map((m) => m[1]);
  assert.deepEqual(itens(h, 'mt'), ['editar', 'mover', 'subir', 'descer', 'arquivar', 'apagar']);
  assert.match(h, /data-mt="subir"[^>]* disabled aria-keyshortcuts="Alt\+ArrowUp">Subir<kbd aria-hidden="true">Alt\+↑<\/kbd>/);
  assert.match(h, /data-mt="descer" data-timer="1" aria-keyshortcuts="Alt\+ArrowDown">Descer</);
  assert.deepEqual(itens(htmlDoMenuTimer({ id: 1, nome: 'Textos' }), 'mt'), ['editar', 'mover', 'arquivar', 'apagar'], 'fora do Painel, o de sempre');
  assert.deepEqual(itens(htmlDoMenuTimer({ id: 1, nome: 'Textos' }, { i: 0, n: 1 }), 'mt'), ['editar', 'mover', 'arquivar', 'apagar'], 'sozinho no grupo');
  const g = htmlDoMenuGrupo(s, s.grupos[2], { i: 2, n: 3 });
  assert.deepEqual(itens(g, 'mg'), ['renomear', 'editar', 'subir', 'descer', 'mover', 'arquivar', 'apagar']);
  assert.match(g, /data-mg="descer"[^>]* disabled/);
  assert.doesNotMatch(g, /data-mg="subir"[^>]* disabled/);
  for (const id of ['pt-BR', 'en']) {
    const d = DICIONARIOS[id];
    for (const k of ['arrastarOrdem', 'ordemTimersRotulo', 'ordemTimersDica', 'ordemTimersDicaUso', 'subir', 'descer']) assert.ok(d[k], `${id}: ${k}`);
    assert.match(d.lugarNaLista('Loja', 1, 3), /^Loja: 1 (de|of) 3$/);
    assert.ok(d.arrastarOutroEspaco('Mover').includes('⋯ → Mover'), id);
  }
});

test('spec 040 (US 040.3): Alt+↑ e Alt+↓, e nada num campo de texto (o renomear do grupo)', () => {
  const tecla = (tagName, x = {}) => ordem.passoDaTecla({ altKey: true, key: 'ArrowDown', target: { tagName }, ...x });
  assert.deepEqual(['BUTTON', 'DIV', 'INPUT', 'TEXTAREA', 'SELECT'].map((n) => tecla(n)), [1, 1, 0, 0, 0]);
  assert.equal(tecla('DIV', { key: 'ArrowUp' }), -1);
  assert.deepEqual([{ altKey: false }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { key: 'ArrowLeft' }].map((x) => tecla('DIV', x)), [0, 0, 0, 0, 0]);
});

// ---- o arrastar, com um DOM de mentira ----

/**
 * A lista do Painel de mentira: cada grupo com um cabeçalho de 30 px e linhas de 40, um embaixo do outro.
 * `fechados`: os ids fechados; `altura`: quanto da lista está à vista. Devolve o arrastar e o mouse; `soltos` e `acabou` contam o que ele fez.
 */
function bancada({ fechados = [], ver = () => estado(), altura = 430 } = {}) {
  const classes = () => {
    const c = new Set();
    return { add: (...x) => x.forEach((v) => c.add(v)), remove: (...x) => x.forEach((v) => c.delete(v)), contains: (x) => c.has(x) };
  };
  const el = (topo, altura, x = {}) => ({ dataset: {}, classList: classes(), getBoundingClientRect: () => ({ top: topo - lista.scrollTop, bottom: topo + altura - lista.scrollTop, left: 20, width: 400 }), ...x });
  const ouvintes = {};
  const quem = (nome) => ({ addEventListener: (ev, f) => (ouvintes[`${nome} ${ev}`] ??= []).push(f), removeEventListener: () => {} });
  const lista = { ...quem('lista'), scrollTop: 0, classList: classes(), getBoundingClientRect: () => ({ top: 0, bottom: altura }), setPointerCapture: () => r.capturas++ };
  const r = { capturas: 0 };
  let y = 0;
  const secoes = [];
  const alcas = {};
  for (const g of ver().grupos) {
    const linhas = fechados.includes(g.id) ? [] : g.timers;
    const sec = el(y, 30 + 40 * linhas.length, { dataset: { casa: String(g.id ?? ''), casaEspaco: String(g.espaco_id) } });
    const daSecao = (tipo, id, pai) => {
      const a = { dataset: { alca: tipo, id: String(id) }, parentElement: pai };
      a.closest = (sel) => (sel === '.alca' ? a : sel === '.grp' ? sec : null);
      return a;
    };
    alcas[`g${g.id}`] = daSecao('grupo', g.id, null);
    const kl = linhas.map((x, i) => el(y + 30 + 40 * i, 40, { dataset: { timer: String(x.id) } }));
    linhas.forEach((x, i) => (alcas[x.id] = daSecao('timer', x.id, kl[i])));
    sec.querySelectorAll = () => kl;
    secoes.push(sec);
    y += 30 + 40 * linhas.length;
  }
  lista.querySelectorAll = () => secoes;
  const criados = [];
  const doc = {
    ...quem('doc'),
    createElement: () => {
      const small = { textContent: '' };
      const e = { ...el(0, 30), style: {}, small, setAttribute: () => {}, querySelector: () => small, remove: () => (e.fora = true) };
      criados.push(e);
      return e;
    },
    body: { append: () => {} },
  };
  const janela = { ...quem('janela'), innerWidth: 900, requestAnimationFrame: (f) => ((r.quadro = f), 1), cancelAnimationFrame: () => {} };
  Object.assign(r, { soltos: [], acabou: 0, lista, secoes, criados });
  r.arrastar = ordem.ligarArrastar({ lista, lerSnap: ver, aoSoltar: (l, id, v) => r.soltos.push([l.tipo, l.grupoId, id, v]), aoAcabar: () => r.acabou++, doc, janela });
  const soltar = (nome, ev) => (ouvintes[nome] ?? []).forEach((f) => f(ev));
  const ev = (clientY, x = {}) => ({ button: 0, pointerId: 1, clientX: 30, clientY, preventDefault() {}, stopPropagation() {}, ...x });
  r.pegar = (quem, x) => soltar('lista pointerdown', ev(0, { target: alcas[quem], ...x }));
  r.ir = (yy, x) => soltar('janela pointermove', ev(yy, x));
  r.largar = () => soltar('janela pointerup', ev(0));
  r.tecla = (key) => soltar('doc keydown', ev(0, { key }));
  r.sairDaJanela = () => soltar('janela blur');
  r.traco = () => criados.find((e) => e.className === 'arr-traco' && !e.fora);
  r.etiqueta = () => criados.find((e) => e.className === 'arr-et' && !e.fora);
  return r;
}
// Site 0–150 (linhas 30, 70 e 110), Suporte 150–220 (190), Vazio 220–250, Sem grupo 250–360 (280 e 320), Casa 360–430

test('spec 040 (US 040.3): arrastar um timer dentro do grupo: o traço mostra onde cai, e soltar grava', () => {
  const b = bancada();
  b.pegar(3);
  b.ir(35);
  assert.equal(b.traco().style.top, '29px', 'antes do primeiro');
  assert.match(b.etiqueta().innerHTML, /class="timer"[^>]*><\/i><b>Blog<\/b>/);
  assert.equal(b.secoes[0].classList.contains('arr-alvo'), false, 'o próprio grupo não acende');
  b.largar();
  assert.deepEqual(b.soltos, [['timer', 10, 3, [3, 1, 2]]]);
  assert.equal(b.acabou, 1, 'e o desenho que esperou sai');
  assert.equal(b.traco(), undefined);
  assert.equal(b.lista.classList.contains('arrastando'), false);
  // solto onde estava: nada a gravar
  const c = bancada();
  c.pegar(2);
  c.ir(80);
  c.largar();
  assert.deepEqual(c.soltos, []);
});

test('spec 040 (G1): soltar em outro grupo do espaço leva o timer para lá, no lugar; fechado ou vazio, no topo', () => {
  const b = bancada();
  b.pegar(1);
  b.ir(285);
  assert.equal(b.secoes[3].classList.contains('arr-alvo'), true, 'o grupo que vai receber acende');
  b.ir(345);
  b.largar();
  assert.deepEqual(b.soltos, [['timer', null, 1, [5, 7, 1]]], 'no fim do "Sem grupo"');
  assert.equal(b.secoes[3].classList.contains('arr-alvo'), false);
  const vazio = bancada();
  vazio.pegar(1);
  vazio.ir(235);
  assert.equal(vazio.traco().hidden, true, 'sem linhas, o grupo inteiro acende');
  assert.equal(vazio.secoes[2].classList.contains('arr-alvo'), true);
  vazio.largar();
  assert.deepEqual(vazio.soltos, [['timer', 40, 1, [1]]]);
  const fechado = bancada({ fechados: [null] });
  fechado.pegar(4);
  fechado.ir(260);
  fechado.largar();
  assert.deepEqual(fechado.soltos, [['timer', null, 4, [4, 5, 7]]]);
});

test('spec 040 (G1): em outro espaço não cai, e a etiqueta diz o caminho', () => {
  const b = bancada();
  b.pegar(1);
  b.ir(400);
  assert.equal(b.etiqueta().small.textContent, `Outro espaço: use ⋯ → ${TEXTOS.moverPara}`);
  assert.equal(b.traco().hidden, true);
  b.largar();
  assert.deepEqual(b.soltos, []);
  assert.equal(b.acabou, 1);
  const g = bancada();
  g.pegar('g10');
  g.ir(395);
  assert.equal(g.etiqueta().small.textContent, `Outro espaço: use ⋯ → ${TEXTOS.moverParaOutroEspaco}`);
  g.largar();
  assert.deepEqual(g.soltos, []);
});

test('spec 040 (US 040.3): só cai onde o traço mostra: longe da lista, ou sem lugar à vista, não cai', () => {
  // a lista mostra até o meio do Suporte (os 200 primeiros px)
  const b = bancada({ altura: 200 });
  b.pegar(1);
  b.ir(225);
  assert.deepEqual([b.traco().hidden, b.traco().style.top], [false, '179px'], 'um pouco abaixo: o último lugar à vista');
  for (const longe of [240, -40]) {
    b.ir(longe);
    assert.equal(b.traco().hidden, true);
    assert.equal(b.etiqueta().small.textContent, '', 'não é outro espaço');
  }
  b.largar();
  assert.deepEqual(b.soltos, []);
  const c = bancada({ altura: 200 });
  c.pegar(1);
  c.ir(225);
  c.largar();
  assert.deepEqual(c.soltos, [['timer', 20, 1, [1, 4]]]);
  // um grupo: rolada até o meio do Site, nenhum vão entre os grupos à vista
  const g = bancada({ altura: 100 });
  g.lista.scrollTop = 20;
  g.pegar('g20');
  g.ir(50);
  assert.equal(g.traco().hidden, true);
  g.largar();
  assert.deepEqual(g.soltos, []);
  // com um espaço só na aba, embaixo dos grupos é o fim, e não outro espaço
  const so = { ...estado(), grupos: estado().grupos.filter((x) => x.espaco_id === 1) };
  const f = bancada({ ver: () => so, altura: 800 });
  f.pegar('g10');
  f.ir(700);
  assert.deepEqual([f.etiqueta().small.textContent, f.traco().style.top], ['', '249px']);
  f.largar();
  assert.deepEqual(f.soltos, [['grupo', undefined, 10, [20, 40, 10]]]);
});

test('spec 040 (US 040.3): arrastar um grupo, só entre os do espaço dele; o "Sem grupo" fica sempre no fim', () => {
  const b = bancada();
  b.pegar('g40');
  b.ir(10);
  assert.match(b.etiqueta().innerHTML, /class="grupo"[^>]*><\/i><b>Vazio<\/b>/);
  b.largar();
  assert.deepEqual(b.soltos, [['grupo', undefined, 40, [40, 10, 20]]]);
  const f = bancada();
  f.pegar('g10');
  f.ir(300);
  assert.equal(f.traco().style.top, '249px', 'antes do "Sem grupo"');
  f.largar();
  assert.deepEqual(f.soltos, [['grupo', undefined, 10, [20, 40, 10]]]);
});

test('spec 040 (US 040.3): perto da borda, a lista rola pelo tempo: a mesma velocidade em 60 e em 144 Hz', () => {
  const rolou = (hz) => {
    const b = bancada();
    b.pegar(1);
    b.ir(425);
    for (let i = 0; i <= hz; i++) b.quadro((i * 1000) / hz);
    return b.lista.scrollTop;
  };
  const [a, c] = [rolou(60), rolou(144)];
  assert.ok(a > 300 && Math.abs(a - c) <= 2, `${a} e ${c}`);
});

test('spec 040 (US 040.3): Esc e a janela sem foco cancelam; um clique na alça não arrasta, e a lista espera desde o apertar', async () => {
  for (const cancela of [(b) => b.tecla('Escape'), (b) => b.sairDaJanela(), (b) => b.arrastar.cancelar()]) {
    const b = bancada();
    b.pegar(3);
    b.ir(35);
    cancela(b);
    assert.equal(b.arrastar.ativo(), false);
    b.largar();
    assert.deepEqual([b.soltos, b.acabou, b.traco(), b.etiqueta()], [[], 1, undefined, undefined]);
  }
  const b = bancada();
  assert.equal(b.arrastar.ativo(), false);
  b.pegar(3, { button: 2 });
  assert.equal(b.arrastar.ativo(), false, 'o botão direito');
  b.pegar(3);
  assert.equal(b.arrastar.ativo(), true, 'apertou, ainda sem mover');
  b.ir(2);
  assert.equal(b.criados.length, 0);
  assert.equal(b.capturas, 0, 'o clique na alça chega à linha');
  b.largar();
  assert.deepEqual([b.arrastar.ativo(), b.acabou], [false, 0]);
  await new Promise((ok) => setTimeout(ok, 5));
  assert.equal(b.acabou, 1);
  // o soltar que se perdeu fora da janela: o mouse volta sem botão apertado
  b.pegar(3);
  b.ir(35);
  assert.equal(b.capturas, 1);
  b.ir(60, { buttons: 0 });
  assert.deepEqual([b.arrastar.ativo(), b.soltos], [false, []]);
});

test('spec 040 (US 040.3): o que mudou no meio do arrastar vale: o timer arquivado não volta, e o que chegou não some', () => {
  let s = estado();
  const some = bancada({ ver: () => s });
  some.pegar(3);
  some.ir(35);
  s = { ...s, grupos: s.grupos.map((g) => ({ ...g, timers: g.timers.filter((x) => x.id !== 3) })) };
  some.largar();
  assert.deepEqual(some.soltos, []);
  s = estado();
  const chega = bancada({ ver: () => s });
  chega.pegar(3);
  chega.ir(35);
  s = estado();
  s.grupos[0].timers.unshift(t(8, 'Novo'));
  chega.largar();
  assert.deepEqual(chega.soltos, [['timer', 10, 3, [8, 3, 1, 2]]]);
});

// ---- os tratadores do Painel, da fonte ----

/** O pedaço da ordem do painel.js, com o núcleo de mentira: `recusa` faz o comando falhar. */
function doPainel({ recusa = false, config = {} } = {}) {
  const i = PAINEL.indexOf('const ordemPendente = criarOrdemPendente();');
  const j = PAINEL.indexOf('// ---- renomear o grupo no lugar');
  const k = PAINEL.indexOf('/** `ids` (solto pelo arrastar, spec 040)');
  const codigo = PAINEL.slice(i, j) + PAINEL.slice(k, PAINEL.indexOf('/** O menu do "+ Novo"', k));
  const r = { comandos: [], desenhos: [], anuncios: [], faixas: [], desfeitos: [], focos: [], doTopo: [] };
  const anuncio = { set textContent(v) { r.anuncios.push(v); } };
  let soltar;
  let acabar;
  const dep = {
    ...ordem, ...uso, TEXTOS,
    ligarArrastar: (o) => ((soltar = o.aoSoltar), (acabar = o.aoAcabar), { ativo: () => r.arrastando === true, cancelar: () => {} }),
    $: (sel) => (sel === '#anuncio' ? anuncio : null),
    document: { querySelector: (sel) => ({ scrollIntoView: () => {}, focus: () => r.focos.push(sel) }) },
    mostrarFaixaHooks: () => r.doTopo.push('hooks'),
    mostrarFaixaWsl: () => r.doTopo.push('wsl'),
    agir: async (nome, args) => (r.comandos.push([nome, args]), recusa ? null : { espaco_id: 1 }),
    chamar: (nome, args) => r.desfeitos.push([nome, args]),
    faixa: (...x) => r.faixas.push(x),
    textoDoMovido: (s, nome, x) => `${nome} foi para ${x.grupoId}`,
    DESFAZER_MOVER_MS: 10_000,
    desenhados: r.desenhos,
  };
  // eslint-disable-next-line no-new-func
  const f = new Function('dep', `const { ${Object.keys(dep).join(', ')} } = dep; let snap = dep.inicio; const visao = 'painel'; const lerSnap = () => snap;
    const todosTimers = () => snap.grupos.flatMap((g) => g.timers); const desenhar = () => desenhados.push(snap);\n${codigo}
    return { moverUm, moverPeloMenu, lugarNoPainel, teclaDaOrdem, moverTimer, snap: () => snap };`)({ ...dep, inicio: estado(config) });
  return Object.assign(r, f, { soltar, acabar });
}

test('spec 040 (US 040.3): soltar noutro grupo aparece na hora, grava com o lugar e dá o "Desfazer"', async () => {
  const p = doPainel();
  const lista = ordem.listaDoLugar(p.snap(), 20, 1);
  p.soltar(lista, 1, [4, 1]);
  assert.deepEqual([ids(p.snap()), ids(p.snap(), 20)], [[2, 3], [4, 1]], 'sem esperar o núcleo');
  await new Promise((ok) => setTimeout(ok));
  assert.deepEqual(p.comandos, [['mover_timer', { timer_id: 1, grupo_id: 20, espaco_id: 1, ids: [4, 1] }]]);
  assert.equal(p.faixas[0][0], 'Textos foi para 20');
  assert.equal(p.faixas[0][1], TEXTOS.desfazer);
  p.faixas[0][2]();
  assert.deepEqual(p.desfeitos, [['desfazer_mover', { movido: { espaco_id: 1 } }]]);
  // dentro do grupo, só a ordem, sem faixa
  const q = doPainel();
  q.soltar(ordem.listaDoTimer(q.snap(), 3), 3, [3, 1, 2]);
  await new Promise((ok) => setTimeout(ok));
  assert.deepEqual(q.comandos, [['ordenar_timers', { grupo_id: 10, espaco_id: 1, ids: [3, 1, 2] }]]);
  assert.deepEqual(q.faixas, []);
  // recusado: a tela volta, sem faixa
  const n = doPainel({ recusa: true });
  n.soltar(ordem.listaDoLugar(n.snap(), 20, 1), 1, [4, 1]);
  await new Promise((ok) => setTimeout(ok));
  assert.deepEqual([ids(n.snap()), ids(n.snap(), 20), n.faixas], [[1, 2, 3], [4], []]);
});

test('spec 040 (US 040.3): "Subir" e "Descer" andam um lugar, com o anúncio; recusado, o lugar que ficou', async () => {
  const p = doPainel();
  await p.moverUm('timer', 3, -1);
  assert.deepEqual([ids(p.snap()), p.anuncios], [[1, 3, 2], ['Blog: 2 de 3']]);
  await p.moverUm('grupo', 10, 1);
  assert.deepEqual(p.comandos.at(-1), ['ordenar_grupos', { espaco_id: 1, ids: [20, 10, 40] }]);
  assert.equal(p.anuncios.at(-1), 'Site: 2 de 3');
  // na ponta, nada
  await p.moverUm('timer', 1, -1);
  assert.equal(p.comandos.length, 2);
  assert.deepEqual(p.lugarNoPainel(ordem.listaDoTimer(p.snap(), 3), 3), { i: 1, n: 3 });
  const n = doPainel({ recusa: true });
  await n.moverUm('timer', 3, -1);
  assert.deepEqual(n.anuncios, ['Blog: 2 de 3', 'Blog: 3 de 3']);
  assert.deepEqual(ids(n.snap()), [1, 2, 3]);
});

test('spec 040 (US 040.3): Alt+↑ e Alt+↓ na linha e no cabeçalho; o ⋯ devolve o foco; nada no meio de um arrastar', async () => {
  // de onde a tecla vem: uma linha de timer, ou um cabeçalho com o ⋯ do grupo (o "Sem grupo" não tem)
  const tecla = (key, { timer = null, grupo = null, semGrupo = false } = {}) => {
    const alvos = {
      '#grupos .kl[data-timer]': timer && { dataset: { timer: String(timer) } },
      '#grupos .gh': (grupo || semGrupo) && { querySelector: () => (semGrupo ? null : { dataset: { grupo: String(grupo) } }) },
    };
    return { key, altKey: true, usada: false, preventDefault() { this.usada = true; }, target: { tagName: 'DIV', closest: (sel) => alvos[sel] || null } };
  };
  const usou = (p, ...x) => {
    const ev = tecla(...x);
    return [p.teclaDaOrdem(ev), ev.usada];
  };
  const p = doPainel();
  assert.deepEqual(usou(p, 'ArrowUp', { timer: 3 }), [true, true]);
  assert.deepEqual(ids(p.snap()), [1, 3, 2]);
  assert.deepEqual(usou(p, 'ArrowDown', { grupo: 10 }), [true, true]);
  assert.deepEqual(p.snap().grupos.map((g) => g.id), [20, 10, 40, null, 30]);
  assert.deepEqual(usou(p, 'ArrowUp', { semGrupo: true }), [false, false], 'o "Sem grupo" fica no fim');
  assert.deepEqual(usou(p, 'ArrowUp'), [false, false], 'fora da lista');
  p.moverPeloMenu('timer', 3, 'descer');
  assert.deepEqual([ids(p.snap()), p.focos], [[1, 2, 3], ['#grupos [data-acao="menu-timer"][data-timer="3"]']]);
  p.arrastando = true;
  assert.deepEqual(usou(p, 'ArrowUp', { timer: 3 }), [false, false]);
  // "Usados por último": o timer não anda; o grupo, sim
  const u = doPainel({ config: { ordem_timers: 'uso' } });
  assert.deepEqual([usou(u, 'ArrowUp', { timer: 3 }), usou(u, 'ArrowDown', { grupo: 10 })], [[false, false], [true, true]]);
});

test('spec 040 (US 040.3): as faixas do topo esperam o fim do arrastar; o clique na alça do grupo o abre e fecha', () => {
  const p = doPainel();
  p.acabar();
  assert.deepEqual([p.doTopo, p.desenhos.length], [['hooks', 'wsl'], 1]);
  assert.match(PAINEL, /if \(estado\.length\) estadoHooks = estado\[0\];\n  if \(arrastar\.ativo\(\)\) return;/);
  assert.match(PAINEL, /const el = \$\('#faixa-wsl'\);\n  if \(!el \|\| arrastar\.ativo\(\)\) return;/);
  assert.match(PAINEL, /const daAlca = ev\.target\.closest\('\.alca\[data-alca="grupo"\]'\)\?\.parentElement\.querySelector\('\[data-acao="dobrar"\]'\);/);
  // sem segurar o `mousedown`: é ele que fecha o menu aberto quando se pega a alça
  assert.doesNotMatch(fonte('./arrastar.js').slice(fonte('./arrastar.js').indexOf("addEventListener('pointerdown'"), fonte('./arrastar.js').indexOf("addEventListener('pointermove'")), /preventDefault/);
});

test('spec 040 (US 040.3): o Painel não se redesenha debaixo do que está sendo arrastado, nem pela pergunta nem pelo minuto', () => {
  assert.match(PAINEL, /function desenhar\(\) \{\n  if \(!snap \|\| !visao\) return;\n(?:  \/\/[^\n]*\n)*  if \(arrastar\.ativo\(\)\) \{\n    if \(visao === 'painel'\) return;\n    arrastar\.cancelar\(\);\n  \}\n  desenharPerguntas\(\);/);
  assert.match(PAINEL, /!espera\.apertado\(\) && !arrastar\.ativo\(\)\) \{/);
  assert.match(PAINEL, /aoAcabar\(\) \{[^}]*desenhar\(\);/);
});

test('spec 040 (US 040.3): o primeiro uso cria de trás para a frente, para a lista ficar na ordem escrita', () => {
  // (spec 026: a criação mora nos modelos de começo; o teste de lá confere a ordem na lista)
  assert.match(fonte('./modelos-de-comeco.js'), /of faltamCriar\(b\.timers, criados\)\.reverse\(\)\)/);
});

// ---- US 040.4: usados por último ----

const comUso = (timers, ordem_timers = 'uso') => ({ espacos: [], grupos: [{ id: 10, nome: 'Site', espaco_id: 1, timers }, { id: 20, nome: 'Casa', espaco_id: 1, timers: [t(9, 'T9'), t(8, 'T8', { ultimo_uso: 5 })] }], config: { ordem_timers } });
const usado = (id, ultimo_uso) => t(id, `T${id}`, { ultimo_uso });

test('spec 040 (US 040.4): em cada grupo, o que roda, o usado por último e os nunca usados na ordem da pessoa', () => {
  const roda = (id, desde) => t(id, `T${id}`, { ultimo_uso: 100, rodando: true, trechos: [{ inicio: desde, fim: null }] });
  assert.deepEqual(uso.ordenarPorUso([usado(1, null), usado(2, 10), roda(3, 50), usado(4, 30), usado(5, null), roda(6, 40)]).map((x) => x.id), [6, 3, 4, 2, 1, 5]);
  const s = uso.criarOrdemPorUso(() => true).aplicar(comUso([usado(1, 10), usado(2, 20)]));
  assert.deepEqual([ids(s), ids(s, 20), s.grupos.map((g) => g.id)], [[2, 1], [8, 9], [10, 20]], 'os grupos ficam na ordem da pessoa');
  // "A minha", sem o campo e desconhecido: o próprio estado
  for (const v of ['minha', null, 'x']) {
    const minha = comUso([usado(1, 10), usado(2, 20)], v);
    assert.equal(uso.criarOrdemPorUso(() => true).aplicar(minha), minha);
  }
});

test('spec 040 (US 040.4): a lista não muda debaixo do mouse; livre, ou ao trocar de tela, sim', () => {
  let livre = false;
  const o = uso.criarOrdemPorUso(() => livre);
  assert.deepEqual(ids(o.aplicar(comUso([usado(1, 10), usado(2, 20)]))), [2, 1], 'ao abrir');
  // o 1 foi usado, e chegou um timer novo: a ordem fica, e o novo entra no topo
  const novo = [usado(3, null), usado(1, 30), usado(2, 20)];
  const parado = o.aplicar(comUso(novo));
  assert.deepEqual(ids(parado), [3, 2, 1]);
  const refeito = o.refazer(parado);
  assert.deepEqual(ids(refeito), [1, 2, 3], 'trocou de tela');
  assert.equal(uso.mesmaOrdemDosTimers(parado, refeito), false);
  assert.equal(uso.mesmaOrdemDosTimers(refeito, o.aplicar(comUso(novo))), true);
  livre = true;
  assert.deepEqual(ids(o.aplicar(comUso([usado(1, 30), usado(2, 40)]))), [2, 1]);
  // de volta a "A minha", a ordem da pessoa está lá
  assert.deepEqual(ids(o.aplicar(comUso([usado(1, 30), usado(2, 40)], 'minha'))), [1, 2]);
  const doc = (hidden, foco, mouse) => ({ hidden, hasFocus: () => foco, documentElement: { matches: () => mouse } });
  assert.deepEqual([[true, true, true], [false, true, false], [false, false, true], [false, false, false]].map((x) => uso.ninguemMexendo(doc(...x))), [true, false, false, true]);
});

test('spec 040 (US 040.4): a ordem se refaz quando a página fica livre, e ao trocar de tela, de aba e de etapa', () => {
  const ouvintes = {};
  const quem = (nome) => ({ addEventListener: (ev, f) => (ouvintes[`${nome} ${ev}`] = f) });
  const agora = { hidden: false, foco: true, mouse: true };
  const doc = { ...quem('doc'), get hidden() { return agora.hidden; }, hasFocus: () => agora.foco, documentElement: { ...quem('raiz'), matches: () => agora.mouse } };
  let vezes = 0;
  uso.aoFicarLivre(() => vezes++, doc, quem('janela'));
  const depois = (ev, x) => {
    Object.assign(agora, { hidden: false, foco: true, mouse: true }, x);
    const antes = vezes;
    ouvintes[ev]();
    return vezes - antes;
  };
  assert.deepEqual(
    [
      depois('janela blur', { foco: false }), // o mouse ainda em cima
      depois('janela blur', { foco: false, mouse: false }),
      depois('raiz mouseleave', { mouse: false }), // ainda com o foco
      depois('raiz mouseleave', { foco: false, mouse: false }),
      depois('doc visibilitychange', { hidden: true }),
      depois('doc visibilitychange', {}),
    ],
    [0, 1, 0, 1, 1, 0],
  );
  // cada lugar que refaz a ordem, dentro da função dele, e antes de desenhar
  const corpo = (nome, inicio) => {
    const f = fonte(nome);
    const i = f.indexOf(inicio);
    assert.ok(i >= 0, `${nome}: ${inicio}`);
    return f.slice(i, f.indexOf('\n}', i));
  };
  for (const [nome, inicio] of [
    ['./painel.js', 'async function trocarVisao('],
    ['./painel.js', 'async function escolherAba('],
    ['./painel.js', 'aoFicarLivre(() => {'],
    ['./dock.js', 'async function mudarEtapa('],
    ['./dock.js', 'async function escolherAba('],
    ['./dock.js', 'aoFicarLivre(() => {'],
  ]) assert.match(corpo(nome, inicio), /ordemPorUso\.refazer\(snap\)[\s\S]*(desenhar\(\)|espera\.pedir\(\))/, `${nome}: ${inicio}`);
});

test('spec 040 (US 040.4): com "Usados por último", o timer não tem alça, "Subir" nem Alt+↑; o grupo tem. O ajuste no Painel', async () => {
  assert.deepEqual(alcasDe(listaDoPainel(estado({ ordem_timers: 'uso' }), 1, 0, new Set(), null)), ['grupo 10', 'grupo 20', 'grupo 40']);
  const p = doPainel({ config: { ordem_timers: 'uso' } });
  await p.moverUm('timer', 3, -1);
  assert.deepEqual(p.comandos, []);
  assert.equal(p.lugarNoPainel(ordem.listaDoTimer(p.snap(), 3), 3), null);
  assert.deepEqual(p.lugarNoPainel(ordem.listaDoGrupo(p.snap(), 20), 20), { i: 1, n: 3 });
  assert.match(campoOrdemTimers(undefined), /name="ordem_timers" value="minha" checked/);
  assert.match(campoOrdemTimers('uso'), /name="ordem_timers" value="uso" checked/);
  assert.match(htmlPainel({}), /name="ordem_timers"/);
  definirIdioma('en');
  try {
    assert.match(campoOrdemTimers('uso'), /Last used/);
  } finally {
    definirIdioma('pt-BR');
  }
  assert.match(fonte('./painel.js'), /snap = ordemPendente\.aplicar\(ordemPorUso\.aplicar\(s\)\);/);
  assert.match(fonte('./dock.js'), /snap = ordemPorUso\.aplicar\(s\);/);
});
