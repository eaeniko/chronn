// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// D51: o clique na janela principal que some quando um estado novo chega no meio dele. D52: o foco da
// pergunta que mudava de resposta.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { criarEspera, chaveDaTela, trocarDesenho, esquecerDesenhos } from './espera.js';
import { TETO_APERTADO_MS } from './redesenho.js';
import * as componentes from './componentes.js';

const PAINEL = readFileSync(new URL('./painel.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const evento = (tipo, extra = {}) => Object.assign(new Event(tipo), extra);

function montar() {
  const doc = Object.assign(new EventTarget(), { activeElement: null });
  const janela = new EventTarget();
  let agora = 0;
  let fila = [];
  const t = { doc, janela, desenhos: 0 };
  t.andar = (ms) => {
    agora += ms;
    const vencidos = fila.filter((x) => x.quando <= agora);
    fila = fila.filter((x) => x.quando > agora);
    for (const x of vencidos) x.f();
  };
  t.espera = criarEspera({
    desenhar: () => (t.desenhos += 1),
    doc,
    janela,
    relogio: () => agora,
    agendar: (f, ms) => {
      const x = { f, quando: agora + ms };
      fila.push(x);
      return x;
    },
    cancelar: (x) => (fila = fila.filter((y) => y !== x)),
  });
  return t;
}
const botao = { matches: (s) => s.includes('button') };
const campo = { matches: () => false };

test('D51: com o mouse apertado, os estados novos esperam o soltar e viram um desenho só, depois do clique', () => {
  const t = montar();
  t.espera.pedir();
  assert.equal(t.desenhos, 1, 'solto, desenha na hora');
  t.doc.dispatchEvent(evento('pointerdown'));
  t.espera.pedir();
  t.andar(40);
  t.espera.pedir();
  assert.equal(t.desenhos, 1);
  t.janela.dispatchEvent(evento('pointerup'));
  assert.equal(t.desenhos, 1, 'o clique vem antes do desenho');
  t.andar(0);
  assert.equal(t.desenhos, 2);
  t.andar(TETO_APERTADO_MS * 2);
  assert.equal(t.desenhos, 2, 'o teto não desenha de novo');
});

test('D51: o soltar que nunca chega não prende a tela', () => {
  const t = montar();
  t.doc.dispatchEvent(evento('pointerdown'));
  t.andar(500);
  t.espera.pedir();
  t.andar(TETO_APERTADO_MS - 500);
  assert.equal(t.desenhos, 1);
  assert.equal(t.espera.apertado(), false);
  // o mouse que volta a andar sem botão apertado também solta
  t.doc.dispatchEvent(evento('pointerdown'));
  t.espera.pedir();
  t.doc.dispatchEvent(evento('pointermove', { buttons: 0 }));
  t.andar(0);
  assert.equal(t.desenhos, 2);
});

test('D51: o Espaço num botão espera a tecla subir; num campo de texto, não', () => {
  const t = montar();
  t.doc.activeElement = botao;
  t.doc.dispatchEvent(evento('keydown', { key: ' ' }));
  t.espera.pedir();
  assert.equal(t.desenhos, 0);
  t.doc.dispatchEvent(evento('keyup', { key: ' ' }));
  t.andar(0);
  assert.equal(t.desenhos, 1);
  t.doc.activeElement = campo;
  t.doc.dispatchEvent(evento('keydown', { key: ' ' }));
  t.espera.pedir();
  assert.equal(t.desenhos, 2);
});

test('D51: na janela principal, o estado novo e a volta do minuto passam pela espera', () => {
  const aoMudar = PAINEL.slice(PAINEL.indexOf('\naoMudar((s) => {'), PAINEL.indexOf('}, erroDoEstado);'));
  assert.match(aoMudar, /\n  espera\.pedir\(\);/);
  assert.doesNotMatch(aoMudar, /\n  desenhar\(\);/);
  assert.match(PAINEL, /if \(minuto !== minutoDesenhado && !espera\.apertado\(\) && !arrastar\.ativo\(\)\)/);
});

test('D52: a faixa refeita devolve o foco à mesma resposta da mesma pergunta; noutra pergunta, a nenhuma', () => {
  const pergunta = (id) => ({
    id,
    tipo: 'sessao_nova',
    texto: 'Em qual timer contar?',
    sessao_id: `s${id}`,
    opcoes: [['ligar:1', 'Contar em Cliente Alfa'], ['outro', 'Escolher o timer…'], ['nao', 'Não contar']],
  });
  /** Os `dataset` dos botões da faixa, na ordem. */
  const botoes = (p, depois) =>
    [...componentes.htmlDaFaixaDaPergunta(p, depois).matchAll(/<button\b([^>]*)>/g)].map(([, a]) =>
      Object.fromEntries([...a.matchAll(/\bdata-(\w+)="([^"]*)"/g)].map(([, k, v]) => [k, v])),
    );
  const antes = botoes(pergunta(1), 0);
  assert.equal(antes[2].valor, 'nao');
  const { botaoDaMesmaResposta } = componentes;
  // a segunda pergunta chega ("+1"): o foco fica no "Não contar", e no "Escolher o timer…"
  assert.equal(botaoDaMesmaResposta(antes[2], botoes(pergunta(1), 1)), 2);
  assert.equal(botaoDaMesmaResposta(antes[1], botoes(pergunta(1), 1)), 1);
  // outra pergunta, ou a resposta que saiu: nenhum botão
  assert.equal(botaoDaMesmaResposta(antes[2], botoes(pergunta(2), 0)), -1);
  assert.equal(botaoDaMesmaResposta(antes[0], botoes({ ...pergunta(1), opcoes: [['nao', 'Não contar']] }, 0)), -1);
  // o foco que estava na própria faixa segue nela
  assert.equal(botaoDaMesmaResposta({ rotulo: 'x' }, botoes(pergunta(1), 0)), -1);
  assert.match(PAINEL, /destino === 'pergunta' \? \(mesmo \?\? el\)/);
  assert.match(readFileSync(new URL('../index.html', import.meta.url), 'utf8'), /id="perguntas" tabindex="-1" aria-describedby="pergunta-texto"/);
  assert.match(PAINEL, /setAttribute\('id', 'pergunta-texto'\)/);
});

test('US 041.1: com o desenho igual, o DOM não é tocado; os números que andam sozinhos não contam', () => {
  const el = {
    trocas: 0,
    dentro: '',
    get innerHTML() {
      return this.dentro;
    },
    set innerHTML(v) {
      this.dentro = v;
      this.trocas += 1;
    },
  };
  const linha = (tempo, dica, play = 'play') =>
    `<div class="kl"><span class="tm mono" data-tempo="1" title="${dica}">${tempo}</span><button data-acao="${play}" title="Começar">▶</button></div><div class="clk mono" data-relogio="1">0:${tempo.slice(0, 2)}<span>:${tempo.slice(-2)}</span></div>`;
  assert.equal(trocarDesenho(el, linha('10:01', 'desde 9h')), true);
  assert.equal(trocarDesenho(el, linha('10:01', 'desde 9h')), false);
  assert.equal(trocarDesenho(el, linha('11:59', 'desde 9h01')), false, 'só o relógio andou');
  assert.equal(el.trocas, 1);
  assert.equal(trocarDesenho(el, linha('11:59', 'desde 9h01', 'pausar')), true, 'o botão mudou');
  // a visão escondida foi esvaziada, ou o DOM foi mexido por fora: troca de novo
  el.innerHTML = '';
  assert.equal(trocarDesenho(el, linha('11:59', 'desde 9h01', 'pausar')), true);
  esquecerDesenhos();
  assert.equal(trocarDesenho(el, linha('11:59', 'desde 9h01', 'pausar')), true);
  // a dica de outro elemento e o texto comum contam
  assert.notEqual(chaveDaTela('<b title="a">x</b>'), chaveDaTela('<b title="b">x</b>'));
  assert.notEqual(chaveDaTela('<b>x</b>'), chaveDaTela('<b>y</b>'));
});
