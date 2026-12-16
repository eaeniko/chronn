// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 008 (US 008.4): o clique no dock sempre pega. O dock trocava o `innerHTML` inteiro a cada
// `estado-mudou`: o botão trocado entre o apertar e o soltar não gerava o clique, e o hover, a dica
// e o foco se perdiam. Os testes do redesenho (redesenho.js) usam uma raiz de mentira, em que cada
// troca do `innerHTML` cria botões novos; os do desenho do dock montam as funções dele a partir da
// fonte, como os do recolhido (spec017-018-icones.test.js), e desenham em dois instantes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { criarRedesenho, chaveDoDesenho, TETO_APERTADO_MS } from './redesenho.js';
import {
  relogioDoRecolhido,
  relogio,
  timersParaDock,
  textoDosDeFora,
  esperaVoce,
  dicaDoLembrete,
  etiquetaComposta,
  REUNIAO,
  TRABALHO,
} from './formato.js';
import {
  esc,
  varsDaCor,
  botaoPlay,
  botaoEncerrar,
  botaoReuniao,
  msDoTimer,
  podeEncerrar,
  usarAtividades,
  esperaAppAtual,
  htmlEtiqueta,
  atividadePorId,
  linhaDivisao,
  tituloDoTempo,
  htmlDaPergunta,
  perguntaGrande,
  usarEsperaApp,
} from './componentes.js';
import {
  pontoDoEspaco,
  nomeDoGrupo,
  espacoNoRecolhido,
  pontoRecolhido,
  espacoEmTexto,
  abaDoDock,
  gruposDaAba,
  htmlAbasDoDock,
  idDaAbaDoDock,
  ID_PAINEL_DO_DOCK,
  totalDoDock,
  quadradinhoDaAba,
  dicaPausarTudoDoDock,
  textoSemTimers,
} from './espacos.js';
import { marcaDeTeste } from './nome.js';
import { TEXTOS } from './textos.js';
import { icone, iconeDaEtiqueta } from './icones.js';
import { recentesDoDock, naFaixa } from './recentes.js';

const fonte = (nome) => readFileSync(new URL(nome, import.meta.url), 'utf8');

// ---- o redesenho, com uma raiz de mentira ----

/** Os `data-*` de um trecho de tag, como o `dataset` ("data-pg-sempre" → `pgSempre`). */
function dataset(attrs) {
  const d = {};
  for (const [, k, v] of attrs.matchAll(/\bdata-([\w-]+)="([^"]*)"/g)) d[k.replace(/-(\w)/g, (_, c) => c.toUpperCase())] = v;
  return d;
}

/**
 * A página de mentira: o documento (com o foco), a janela e a raiz do dock. Cada troca do
 * `innerHTML` da raiz cria botões novos (objetos novos, como o navegador faz) e uma lista nova que
 * rola; `trocas` conta as trocas.
 */
function pagina() {
  const doc = Object.assign(new EventTarget(), { activeElement: null, focada: true, hasFocus: () => doc.focada });
  const janela = new EventTarget();
  let html = '';
  let botoes = [];
  let lista = null;
  const raiz = {
    className: '',
    trocas: 0,
    get innerHTML() {
      return html;
    },
    set innerHTML(v) {
      html = v;
      raiz.trocas += 1;
      botoes = [...v.matchAll(/<button\b([^>]*)>/g)].map((m) => {
        const b = { dataset: dataset(m[1]), focus: () => (doc.activeElement = b) };
        return b;
      });
      // a lista e os atributos dela (spec 038: o painel da aba decide se a rolagem fica)
      const attrs = v.match(/<div class="dx-lista"([^>]*)>/)?.[1];
      lista = attrs === undefined ? null : { scrollTop: 0, getAttribute: (k) => attrs.match(new RegExp(`\\b${k}="([^"]*)"`))?.[1] ?? null };
    },
    querySelectorAll: (sel) => {
      assert.equal(sel, '[data-acao]');
      return botoes.filter((b) => b.dataset.acao !== undefined);
    },
    querySelector: (sel) => {
      assert.equal(sel, '.dx-lista');
      return lista;
    },
    contains: (el) => botoes.includes(el),
    botao: (acao, timer) => botoes.find((b) => b.dataset.acao === acao && (timer === undefined || b.dataset.timer === String(timer))),
  };
  return { doc, janela, raiz };
}

/** Os relógios de mentira: `andar(ms)` passa o tempo e roda o que venceu. */
function relogios() {
  let agora = 0;
  let fila = [];
  return {
    relogio: () => agora,
    agendar: (f, ms = 0) => {
      const t = { f, quando: agora + Math.max(0, ms) };
      fila.push(t);
      return t;
    },
    cancelar: (t) => (fila = fila.filter((x) => x !== t)),
    andar(ms) {
      agora += ms;
      for (;;) {
        const t = fila.filter((x) => x.quando <= agora).sort((a, b) => a.quando - b.quando)[0];
        if (!t) break;
        fila = fila.filter((x) => x !== t);
        t.f();
      }
    },
  };
}

/** Um dock de mentira com o redesenho: `estado` é o desenho de agora; `depois` conta as voltas. */
function dock(html) {
  const p = pagina();
  const r = relogios();
  const d = { ...p, ...r, estado: { classe: 'exp', html }, depois: 0 };
  d.redesenho = criarRedesenho({
    raiz: p.raiz,
    montar: () => d.estado,
    depois: () => (d.depois += 1),
    rolavel: '.dx-lista',
    doc: p.doc,
    janela: p.janela,
    relogio: r.relogio,
    agendar: r.agendar,
    cancelar: r.cancelar,
  });
  return d;
}

const linha = (id, acao, tempo) =>
  `<div class="dx-r"><span class="nm">Timer ${id}</span><span class="t mono" data-tempo="${id}" title="desde hoje 09:00">${tempo}</span><button class="p" data-acao="${acao}" data-timer="${id}" title="x">▶</button></div>`;
const desenho = (tempo, acao = 'play', extra = '') => `${extra}<div class="dx-lista" data-tauri-drag-region="false">${linha(1, acao, tempo)}${linha(2, 'play', '0:00:00')}</div>`;
const pergunta = (id) => `<div class="dx-ask"><div class="ask-t">Pergunta ${id}</div><button data-acao="responder" data-pergunta="${id}" data-valor="sim">Sim</button><button data-acao="responder" data-pergunta="${id}" data-valor="nao">Não</button></div>`;
const evento = (tipo, extra = {}) => Object.assign(new Event(tipo), extra);

test('spec 008 (US 008.4): o mesmo estado duas vezes não troca os nós (o botão é o mesmo objeto)', () => {
  const d = dock(desenho('0:05:00'));
  d.redesenho.pedir();
  assert.equal(d.raiz.trocas, 1);
  assert.equal(d.raiz.className, 'exp');
  const botao = d.raiz.botao('play', 1);
  d.redesenho.pedir();
  assert.equal(d.raiz.trocas, 1, 'o mesmo HTML não toca no DOM');
  assert.equal(d.raiz.botao('play', 1), botao, 'o mesmo objeto');
  // só os números andaram (o `andar` cuida deles): o DOM fica, e o `depois` roda (os números novos)
  d.estado = { classe: 'exp', html: desenho('0:05:07') };
  d.redesenho.pedir();
  assert.equal(d.raiz.trocas, 1);
  assert.equal(d.raiz.botao('play', 1), botao);
  assert.equal(d.depois, 3, 'o depois roda a cada pedido');
  // a etapa mudou (o mesmo HTML, outra classe): redesenha
  d.estado = { classe: 'rec', html: desenho('0:05:07') };
  d.redesenho.pedir();
  assert.equal(d.raiz.trocas, 2);
  assert.equal(d.raiz.className, 'rec');
  // um botão mudou: redesenha, e a lista fica rolada onde estava
  d.raiz.querySelector('.dx-lista').scrollTop = 120;
  d.estado = { classe: 'rec', html: desenho('0:05:08', 'pausar') };
  d.redesenho.pedir();
  assert.equal(d.raiz.trocas, 3);
  assert.notEqual(d.raiz.botao('pausar', 1), botao);
  assert.equal(d.raiz.querySelector('.dx-lista').scrollTop, 120);
});

test('spec 008 (US 008.4): com o mouse apertado no dock, um estado novo só redesenha ao soltar, depois do clique', () => {
  const d = dock(desenho('0:05:00'));
  d.redesenho.pedir();
  const botao = d.raiz.botao('play', 1);
  d.doc.dispatchEvent(evento('pointerdown'));
  d.andar(300);
  d.estado = { classe: 'exp', html: desenho('0:05:01', 'play', pergunta(7)) };
  d.redesenho.pedir();
  d.andar(200);
  assert.equal(d.raiz.trocas, 1, 'apertado: espera');
  assert.equal(d.raiz.botao('play', 1), botao);
  // um movimento com o botão apertado não solta
  d.doc.dispatchEvent(evento('pointermove', { buttons: 1 }));
  d.redesenho.pedir();
  assert.equal(d.raiz.trocas, 1);
  // o soltar: o clique (que vem logo depois, no mesmo evento) ainda acha o botão de antes
  d.janela.dispatchEvent(evento('pointerup'));
  assert.equal(d.raiz.trocas, 1, 'o clique vem antes do redesenho');
  assert.ok(d.raiz.contains(botao));
  d.andar(0);
  assert.equal(d.raiz.trocas, 2, 'uma vez, ao soltar');
  assert.ok(d.raiz.botao('responder'));
  d.andar(5_000);
  assert.equal(d.raiz.trocas, 2, 'uma vez só');
  // o pointercancel, o mouse que anda sem botão (o soltar se perdeu) e a janela que perde o foco
  // também soltam
  for (const [alvo, ev] of [['janela', evento('pointercancel')], ['doc', evento('pointermove', { buttons: 0 })], ['janela', evento('blur')]]) {
    const antes = d.raiz.trocas;
    d.doc.dispatchEvent(evento('pointerdown'));
    d.estado = { classe: 'exp', html: desenho(`0:0${antes}:00`, antes % 2 ? 'pausar' : 'play') };
    d.redesenho.pedir();
    assert.equal(d.raiz.trocas, antes, ev.type);
    d[alvo].dispatchEvent(ev);
    d.andar(0);
    assert.equal(d.raiz.trocas, antes + 1, ev.type);
  }
  // sem nada pendente, o soltar não redesenha
  d.doc.dispatchEvent(evento('pointerdown'));
  d.janela.dispatchEvent(evento('pointerup'));
  d.andar(0);
  assert.equal(d.raiz.trocas, 5);
});

test('spec 008 (US 008.4): apertado por mais de 1,5 s (o arrastar da janela), desenha do mesmo jeito', () => {
  assert.equal(TETO_APERTADO_MS, 1500);
  const d = dock(desenho('0:05:00'));
  d.redesenho.pedir();
  // o arrastar pelo data-tauri-drag-region: o pointerup pode nunca chegar à página
  d.doc.dispatchEvent(evento('pointerdown'));
  d.andar(100);
  d.estado = { classe: 'exp', html: desenho('0:05:01', 'pausar') };
  d.redesenho.pedir();
  d.andar(1_399);
  assert.equal(d.raiz.trocas, 1, 'antes do teto, espera');
  d.andar(1);
  assert.equal(d.raiz.trocas, 2, 'no teto, desenha');
  // ainda "apertado" depois do teto: o estado novo desenha na hora
  d.estado = { classe: 'exp', html: desenho('0:05:02', 'play') };
  d.redesenho.pedir();
  assert.equal(d.raiz.trocas, 3);
  // e o soltar que chega tarde não desenha de novo
  d.janela.dispatchEvent(evento('pointerup'));
  d.andar(0);
  assert.equal(d.raiz.trocas, 3);
});

test('spec 008 (revisão final): o Espaço e o Enter num botão do dock seguram o desenho até soltar a tecla', () => {
  const d = dock(desenho('0:05:00'));
  d.redesenho.pedir();
  for (const tecla of [' ', 'Enter']) {
    const antes = d.raiz.trocas;
    // a tecla apertada no ▶ com o foco: o clique do Espaço só sai ao soltar a tecla
    const botao = d.raiz.botao('play', 1);
    botao.focus();
    d.doc.dispatchEvent(evento('keydown', { key: tecla }));
    d.estado = { classe: 'exp', html: desenho('0:05:01', antes % 2 ? 'play' : 'pausar', pergunta(antes)) };
    d.redesenho.pedir();
    d.andar(300);
    assert.equal(d.raiz.trocas, antes, `${JSON.stringify(tecla)}: apertada, espera`);
    // outra tecla solta não conta
    d.doc.dispatchEvent(evento('keyup', { key: 'Shift' }));
    d.andar(0);
    assert.equal(d.raiz.trocas, antes);
    // o soltar: o clique (logo depois do keyup) ainda acha o botão de antes; o desenho sai depois
    d.doc.dispatchEvent(evento('keyup', { key: tecla }));
    assert.ok(d.raiz.contains(botao), 'o clique vem antes do redesenho');
    d.andar(0);
    assert.equal(d.raiz.trocas, antes + 1, `${JSON.stringify(tecla)}: uma vez, ao soltar`);
  }
  // a tecla segurada (as repetições) não estica o teto
  d.raiz.querySelectorAll('[data-acao]')[0].focus();
  const antes = d.raiz.trocas;
  d.doc.dispatchEvent(evento('keydown', { key: ' ' }));
  d.estado = { classe: 'exp', html: desenho('0:05:02', 'play') };
  d.redesenho.pedir();
  d.andar(1_000);
  d.doc.dispatchEvent(evento('keydown', { key: ' ', repeat: true }));
  d.andar(499);
  assert.equal(d.raiz.trocas, antes);
  d.andar(1);
  assert.equal(d.raiz.trocas, antes + 1, 'no teto, desenha');
  d.doc.dispatchEvent(evento('keyup', { key: ' ' }));
  d.andar(0);
  // a janela que perde o foco com a tecla apertada também solta
  d.raiz.querySelectorAll('[data-acao]')[0].focus();
  d.doc.dispatchEvent(evento('keydown', { key: 'Enter' }));
  d.estado = { classe: 'exp', html: desenho('0:05:03', 'pausar') };
  d.redesenho.pedir();
  assert.equal(d.raiz.trocas, antes + 1);
  d.janela.dispatchEvent(evento('blur'));
  d.andar(0);
  assert.equal(d.raiz.trocas, antes + 2);
  // o Espaço fora de um botão do dock (nenhum foco nele) e as outras teclas não seguram nada
  d.doc.activeElement = null;
  d.doc.dispatchEvent(evento('keydown', { key: ' ' }));
  d.estado = { classe: 'exp', html: desenho('0:05:04', 'play') };
  d.redesenho.pedir();
  assert.equal(d.raiz.trocas, antes + 3);
  d.doc.dispatchEvent(evento('keyup', { key: ' ' }));
  d.raiz.querySelectorAll('[data-acao]')[0].focus();
  d.doc.dispatchEvent(evento('keydown', { key: 'Tab' }));
  d.estado = { classe: 'exp', html: desenho('0:05:05', 'pausar') };
  d.redesenho.pedir();
  assert.equal(d.raiz.trocas, antes + 4);
});

test('spec 008 (US 008.4): o botão com o foco volta a ter o foco depois do redesenho', () => {
  const d = dock(desenho('0:05:00', 'play', pergunta(7)));
  d.redesenho.pedir();
  // o "Não" da pergunta 7 com o foco; uma pergunta nova entra em cima
  d.raiz.querySelectorAll('[data-acao]').find((b) => b.dataset.valor === 'nao').focus();
  d.estado = { classe: 'exp', html: desenho('0:05:01', 'play', pergunta(8) + pergunta(7)) };
  d.redesenho.pedir();
  assert.equal(d.raiz.trocas, 2);
  const f = d.doc.activeElement;
  assert.ok(d.raiz.contains(f), 'um botão do desenho novo');
  assert.deepEqual([f.dataset.acao, f.dataset.pergunta, f.dataset.valor], ['responder', '7', 'nao']);
  // o ▶ com o foco vira o ⏸ do mesmo timer (o Enter no teclado): o foco fica nele
  d.raiz.botao('play', 2).focus();
  d.estado = { classe: 'exp', html: `<div class="dx-lista">${linha(1, 'play', '0:05:01')}${linha(2, 'pausar', '0:00:01')}</div>` };
  d.redesenho.pedir();
  assert.equal(d.doc.activeElement, d.raiz.botao('pausar', 2));
  // o botão que sumiu: o foco não vai para outro
  d.estado = { classe: 'exp', html: `<div class="dx-lista">${linha(1, 'play', '0:05:01')}</div>` };
  d.redesenho.pedir();
  assert.ok(!d.raiz.contains(d.doc.activeElement));
  // com a janela do dock sem o foco, o foco não volta (poderia tirá-lo de outro app)
  d.estado = { classe: 'exp', html: desenho('0:05:01') };
  d.redesenho.pedir();
  d.raiz.botao('play', 1).focus();
  d.doc.focada = false;
  d.estado = { classe: 'exp', html: desenho('0:05:01', 'pausar') };
  d.redesenho.pedir();
  assert.ok(!d.raiz.contains(d.doc.activeElement));
  d.doc.focada = true;
  // o foco fora do dock (nenhum botão): nada muda
  d.doc.activeElement = null;
  d.estado = { classe: 'exp', html: desenho('0:05:01', 'play', pergunta(9)) };
  d.redesenho.pedir();
  assert.equal(d.doc.activeElement, null);
  d.doc.activeElement = null;
  d.estado = { classe: 'exp', html: desenho('0:05:01') };
  d.redesenho.pedir();
  assert.equal(d.doc.activeElement, null);
});

test('spec 008 (US 008.4): a chave do desenho deixa de fora só os números que o andar troca', () => {
  const a = `<div class="dtot" title="tempo contado 1h 05min">hoje <b class="mono" data-total-dia>1h 05min</b></div><span class="t mono" data-hm="3" title="desde hoje 09:00">1:05</span>`;
  const b = `<div class="dtot" title="tempo contado 1h 06min">hoje <b class="mono" data-total-dia>1h 06min</b></div><span class="t mono" data-hm="3" title="desde ontem 09:00">1:06</span>`;
  assert.equal(chaveDoDesenho(a), chaveDoDesenho(b));
  const at = (t) => `<div class="dx-at" data-divisao="3" data-chave="${t} trabalho" title="Por atividade, ${t}"><span><i style="--a:#5b8def"></i>${t} trabalho</span><em>·</em><span>1min reunião</span></div><button data-acao="play" data-timer="3"></button>`;
  assert.equal(chaveDoDesenho(at('5min')), chaveDoDesenho(at('6min')));
  // o resto conta: o nome, o botão, a classe
  assert.notEqual(chaveDoDesenho(a), chaveDoDesenho(a.replace('data-hm="3"', 'data-hm="4"')));
  assert.notEqual(chaveDoDesenho(at('5min')), chaveDoDesenho(at('5min').replace('"play"', '"pausar"')));
  assert.notEqual(chaveDoDesenho(a), chaveDoDesenho(a.replace('class="dtot"', 'class="dtot x"')));
  // a cor de uma atividade na sublinha conta: o andarAtividades só troca a sublinha quando o texto
  // dela muda, e a cor nova ficaria velha
  assert.notEqual(chaveDoDesenho(at('5min')), chaveDoDesenho(at('5min').replace('--a:#5b8def', '--a:#e86bd0')));
});

// ---- o desenho do dock, montado da fonte ----

const DOCK = fonte('dock.js');
const trecho = (de, ate) => {
  const i = DOCK.indexOf(de);
  const j = DOCK.indexOf(ate, i);
  assert.ok(i >= 0 && j > i, `dock.js: ${de}`);
  return DOCK.slice(i, j);
};

/** O recolhido e o expandido do dock.js, com as dependências dele, num instante `agora` (o `Date.now()` também). */
function desenhosDoDock(snap, agora) {
  const codigo = trecho('const todosTimers =', 'async function agir(') + trecho('const porExtenso =', 'const redesenho = criarRedesenho(');
  const dep = {
    snap,
    Date: { now: () => agora },
    relogioDoRecolhido, relogio, timersParaDock, textoDosDeFora, dicaDoLembrete, etiquetaComposta, esperaVoce, REUNIAO,
    esc, varsDaCor, botaoPlay, botaoEncerrar, botaoReuniao, msDoTimer, podeEncerrar, esperaAppAtual, htmlEtiqueta, atividadePorId, linhaDivisao, tituloDoTempo, htmlDaPergunta, perguntaGrande,
    pontoDoEspaco, nomeDoGrupo, espacoNoRecolhido, pontoRecolhido, espacoEmTexto, marcaDeTeste, TEXTOS, icone, iconeDaEtiqueta,
    // spec 038: as abas do dock e o total da aba
    abaDoDock, gruposDaAba, htmlAbasDoDock, idDaAbaDoDock, ID_PAINEL_DO_DOCK, totalDoDock, quadradinhoDaAba, dicaPausarTudoDoDock, textoSemTimers,
    // spec 038: a faixa "Recentes"
    recentesDoDock, naFaixa,
    desenhar: () => {},
  };
  // eslint-disable-next-line no-new-func
  const montar = new Function('dep', `const { ${Object.keys(dep).join(', ')} } = dep;\n${codigo}\nreturn { recolhido, expandidoHtml };`);
  const f = montar(dep);
  return { recolhido: f.recolhido(agora), expandido: f.expandidoHtml(agora) };
}

const M = 60_000;
const H = 60 * M;
const AGORA = Date.UTC(2026, 11, 15, 13, 0);
usarAtividades([
  { id: TRABALHO, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivada: false },
  { id: REUNIAO, nome: 'Reunião', cor: '#e8a23a', ordem: 1, arquivada: false },
]);
usarEsperaApp(0);

const timer = (id, extra = {}) => ({
  id,
  nome: `Timer ${id}`,
  cor: '#7b88ff',
  rodando: false,
  situacao: null,
  situacao_claude: null,
  manual_atividade_id: null,
  espera_desde: null,
  espera_ultima: null,
  pausado_em: null,
  encerrado: false,
  atividade_padrao_id: TRABALHO,
  trechos: [],
  ajustes: [],
  ajuste_ms: 0,
  sessoes: [],
  zerado_em: null,
  ...extra,
});

/** Um dock com o que muda com o tempo: um ▶ rodando com duas atividades e um zerar, o Claude trabalhando, um lembrete e uma pergunta. */
function snapComTudo() {
  const manual = timer(1, {
    rodando: true,
    situacao: 'manual',
    manual_atividade_id: TRABALHO,
    zerado_em: AGORA - 4 * H,
    trechos: [
      { inicio: AGORA - 3 * H, fim: AGORA - 2 * H, origem: 'manual', atividade_id: REUNIAO },
      { inicio: AGORA - 2 * H, fim: null, origem: 'manual', atividade_id: TRABALHO },
    ],
  });
  const claude = timer(2, { rodando: true, situacao: 'trabalhando', situacao_claude: 'trabalhando', trechos: [{ inicio: AGORA - 20 * M, fim: null, origem: 'claude', atividade_id: TRABALHO }] });
  const lembrete = timer(3, { situacao: 'esperando', situacao_claude: 'esperando', espera_desde: AGORA - 5 * M, espera_ultima: AGORA - 5 * M });
  return {
    agora: AGORA,
    rodando: 2,
    lendo: null,
    escrevendo: false,
    avisos: [],
    config: { dock_botoes: 'dois', espera_dock_min: 30 },
    espacos: [{ id: 1, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivado: false }],
    perguntas: [{ id: 7, tipo: 'inatividade', texto: 'Você ficou 26 min sem mexer no PC. Retomar Timer 1?', opcoes: [['retomar', 'Retomar'], ['nao', 'Deixar pausado']] }],
    grupos: [{ id: 1, nome: 'Clientes', espaco_id: 1, timers: [manual, claude, lembrete] }],
  };
}

test('spec 008 (US 008.4): o HTML do recolhido e do expandido não muda com o tempo, só os números', () => {
  const s = snapComTudo();
  const antes = desenhosDoDock(s, AGORA);
  for (const passo of [1_000, 61_000, 10 * M]) {
    const depois = desenhosDoDock(s, AGORA + passo);
    for (const etapa of ['recolhido', 'expandido']) {
      assert.equal(chaveDoDesenho(depois[etapa]), chaveDoDesenho(antes[etapa]), `${etapa}: o resto é igual (${passo} ms)`);
    }
  }
  // sem a chave, o HTML mudaria: o expandido mostra os segundos, e os dois, os minutos
  assert.notEqual(desenhosDoDock(s, AGORA + 1_000).expandido, antes.expandido);
  const minuto = desenhosDoDock(s, AGORA + 61_000);
  assert.notEqual(minuto.expandido, antes.expandido);
  assert.notEqual(minuto.recolhido, antes.recolhido);
  assert.match(antes.expandido, /data-divisao="1" data-chave="[^"]+"/, 'com a sublinha por atividade');
  assert.match(antes.recolhido, /data-acao="responder" data-pergunta="7"/, 'com a pergunta');
  // o que muda de fato muda a chave: o ▶ pausado
  const pausado = snapComTudo();
  pausado.grupos[0].timers[1] = { ...pausado.grupos[0].timers[1], rodando: false, situacao: null, situacao_claude: null, trechos: [] };
  const outro = desenhosDoDock(pausado, AGORA);
  assert.notEqual(chaveDoDesenho(outro.expandido), chaveDoDesenho(antes.expandido));
  assert.notEqual(chaveDoDesenho(outro.recolhido), chaveDoDesenho(antes.recolhido));
  // a cor nova do Trabalho (os Ajustes), que só aparece na sublinha do timer 1: a chave muda
  usarAtividades([
    { id: TRABALHO, nome: 'Trabalho', cor: '#2bb673', ordem: 0, arquivada: false },
    { id: REUNIAO, nome: 'Reunião', cor: '#e8a23a', ordem: 1, arquivada: false },
  ]);
  try {
    const cor = desenhosDoDock(s, AGORA);
    assert.equal(cor.expandido.split('#2bb673').length, 2, 'a cor nova só na sublinha');
    assert.match(cor.expandido, /data-divisao="1"[^>]*><span><i style="--a:#2bb673">/);
    assert.notEqual(chaveDoDesenho(cor.expandido), chaveDoDesenho(antes.expandido));
  } finally {
    usarAtividades([
      { id: TRABALHO, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivada: false },
      { id: REUNIAO, nome: 'Reunião', cor: '#e8a23a', ordem: 1, arquivada: false },
    ]);
  }
});

test('spec 008 (US 008.4): o dock desenha pelo redesenho, e o andar cuida das dicas das sublinhas', () => {
  // sem os espaços e sem as linhas de comentário: a formatação não conta
  const junto = (t) => t.split('\n').filter((l) => !l.trim().startsWith('//')).join('').replace(/\s+/g, '');
  const dock = junto(DOCK);
  assert.ok(dock.includes(junto("import { criarRedesenho } from './redesenho.js';")));
  assert.ok(dock.includes(junto('function desenhar() { redesenho.pedir(); }')));
  const cria = junto(trecho('const redesenho = criarRedesenho(', 'function desenhar()'));
  assert.ok(cria.includes(junto("rolavel: '.dx-lista',")));
  assert.ok(cria.includes(junto('depois: () => { andar(); vencerAvisos(); },')));
  // ninguém mais troca o HTML do dock
  assert.equal((DOCK.match(/raiz\.innerHTML/g) ?? []).length, 0);
  // a dica da sublinha por atividade anda com os números (o desenho igual fica com a de antes)
  const andar = junto(trecho('function andar()', '// ---- tamanho da janela'));
  assert.match(andar, /\[data-divisao="\$\{t\.id\}"\][^;]*?trocarTitulo\(el,dicaDoTempo\(t,agora,TEXTOS\.porAtividade\)\)/);
});
