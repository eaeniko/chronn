// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 025, parte A1 (US 025.1 e 025.8): o topo da janela principal na direção A ("Lista"): a linha
// 1 mais baixa, com o total do dia grande e sozinho à direita; na linha 2, os espaços como filtro,
// com o total de cada um, e o "Zerar todos" num menu ⋯; as abas da janela e as do dock numa função
// só (a sobra M5 da spec 038), no padrão de abas da WAI-ARIA; a pergunta numa linha, com o sino; e
// os Ajustes com o topo limpo (o Voltar, o título e o "Salvo" no topo).
// Parte A2 (US 025.2 e 025.8): o Painel em lista (uma linha de 44 px por timer, sem o cabeçalho de
// espaço, com o quadradinho do espaço no grupo), a linha do tempo presa embaixo, fora da rolagem da
// lista, e as ações da linha sem depender do hover.
// Parte B1 (US 025.4): os Ajustes com "onde estou" (a seção atual marcada na navegação, com um
// aria-current só) e as ajudas longas numa frase com o "Saiba mais"; a dica nova do Arredondamento.
// Correção da revisão da B1: "longa" é a de mais de ~120 letras (as curtas de duas frases ficam
// inteiras), o "Saiba mais" que não fecha sozinho no redesenho, o resumo com contexto para o leitor
// de tela, a abertura numa seção marcada como o clique e o WSL do diálogo com a ajuda inteira.
// Parte B2 (US 025.5 e 025.6, D36 e D37): o botão ocupado (o rótulo de espera com o spinner depois
// de 150 ms), o esqueleto da primeira pintura e os estados vazios do #vazios do mockup (sem timer
// nenhum, a linha do tempo sem nada contado, o grupo vazio e o painel do timer sem seleção); o
// cartão sem destino sem a linha "sem card ainda" (decisão de 16/12).
// Parte B3 (US 025.7): as microinterações curtas (o diálogo, a troca de visão, a faixa "Desfazer", a
// pergunta respondida e o dock expandindo), todas dentro do "menos movimento" desligado.
// Parte B4 (as sobras das specs 010 e 011): as listas de ligar com busca no padrão combobox da
// WAI-ARIA (o campo, o listbox com nome e as opções com o aria-selected), o primeiro resultado já
// marcado depois de digitar, o Enter que nunca cria um timer que a pessoa não pediu e a barra igual
// à contrabarra na busca.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as espacos from './espacos.js';
import {
  htmlAbas,
  idDaAbaDaJanela,
  idDaAbaDoDock,
  ID_PAINEL_DO_DOCK,
  partesDoTotalDaAba,
  dicaDoTotalDaAba,
  totalDoEspaco,
  totalDoDock,
  topoDaTela,
  htmlDoMenuMais,
  espacoDoBotao,
} from './espacos.js';
import { curto, usarTotal, desdeDeAntes, TRABALHO, REUNIAO } from './formato.js';
import * as componentes from './componentes.js';
import * as ajustes from './ajustes.js';
import {
  esc,
  usarAtividades,
  usarEsperaApp,
  textoDaPergunta,
  opcoesDaPergunta,
  htmlDaFaixaDaPergunta,
  linhaTimer,
  grupoNaLista,
  cabecalhoGrupo,
  etiquetaSituacao,
  etiquetaReuniao,
  marcaAjusteDaLinha,
  botaoMenuTimer,
  botaoReuniao,
  botaoEncerrar,
  botaoPlay,
  tituloDoTempo,
  varsDaCor,
  linhaGrupoVazio,
} from './componentes.js';
import { listaDoPainel, nomeDoGrupo } from './espacos.js';
import { secaoLinhaDoPainel } from './linha.js';
import { visaoCartoes } from './cartoes.js';
import { visaoFoco } from './foco.js';
import { TEXTOS, DICIONARIOS, definirIdioma } from './textos.js';
import { icone } from './icones.js';
import * as icones from './icones.js';
import { PASSOS, PASSOS_ESSENCIAL, MINI_TOURS } from './tour.js';
import * as tour from './tour.js';
import { textoSemTimers } from './espacos.js';
import { DICAS } from './dicas.js';
import * as busca from './busca.js';
import { itensDeLigarSessao, itensDeLigarATimer, corpoLigarATimer } from './editar.js';

const fonte = (nome) => readFileSync(new URL(`./${nome}`, import.meta.url), 'utf8');
const css = (nome) => readFileSync(new URL(`../css/${nome}`, import.meta.url), 'utf8');
const INDEX = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const L1 = INDEX.slice(INDEX.indexOf('<div class="top-l1">'), INDEX.indexOf('<div class="top-l2">'));
const L2 = INDEX.slice(INDEX.indexOf('<div class="top-l2">'), INDEX.indexOf('</header>'));
/** O corpo de uma regra de um CSS (o seletor exato). */
const regra = (arquivo, sel) => {
  const m = css(arquivo).match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`));
  assert.ok(m, `${arquivo}: ${sel}`);
  return m[1];
};

const M = 60_000;
const H = 60 * M;
const AGORA = 12 * H;
usarAtividades([{ id: TRABALHO, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivada: false }]);
usarEsperaApp(0);

const timer = (id, nome, espaco, grupo, trechos = [], extra = {}) => ({
  id,
  nome,
  cor: '#7b88ff',
  grupo_id: grupo,
  espaco_id: espaco,
  rodando: trechos.some((t) => t.fim === null),
  atividade_padrao_id: TRABALHO,
  manual_atividade_id: null,
  situacao: null,
  situacao_claude: null,
  espera_desde: null,
  espera_ultima: null,
  pausado_em: null,
  encerrado: false,
  trechos,
  ajuste_ms: 0,
  ajustes: [],
  sessoes: [],
  zerado_em: 0,
  acumulado_antes: [],
  atividades_ocultas: [],
  ...extra,
});
const tr = (de, ate, origem = 'manual') => ({ inicio: de, fim: ate, origem, atividade_id: TRABALHO });

/**
 * Trabalho (1): Cliente A com o Site novo (o Claude, 9h–agora) e as Reuniões (10h–11h, em
 * paralelo); Pessoal (2): o Inglês (o ▶, 11h30–agora); Velho (3): arquivado. Um timer arquivado com
 * 30 min hoje (só no total geral).
 */
function snapDe(config = {}) {
  return {
    agora: AGORA,
    rodando: 2,
    perguntas: [],
    espacos: [
      { id: 1, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivado: false, real_antes_ms: 0 },
      { id: 2, nome: 'Pessoal', cor: '#e86fa6', ordem: 1, arquivado: false, real_antes_ms: 0 },
      { id: 3, nome: 'Velho', cor: '#888888', ordem: 2, arquivado: true, real_antes_ms: 0 },
    ],
    grupos: [
      {
        id: 100,
        espaco_id: 1,
        nome: 'Cliente A',
        cor: '#111111',
        timers: [timer(10, 'Site novo', 1, 100, [tr(9 * H, null, 'claude')]), timer(11, 'Reuniões', 1, 100, [tr(10 * H, 11 * H)])],
        real_antes_ms: 0,
      },
      { id: null, espaco_id: 2, nome: 'Sem grupo', cor: '#8b8e98', timers: [timer(20, 'Inglês', 2, null, [tr(11 * H + 30 * M, null)])], real_antes_ms: 0 },
    ],
    escondidos_hoje: [timer(90, 'Antigo', 1, null, [tr(7 * H, 7 * H + 30 * M)])],
    atividades: [],
    config: { espaco_aba: null, dock_aba: null, ...config },
  };
}
const umEspaco = () => {
  const s = snapDe();
  return { ...s, espacos: [s.espacos[0]], grupos: s.grupos.filter((g) => g.espaco_id === 1) };
};
/** As opções da janela principal (as do painel.js): o id de cada aba, a visão à vista e o total. */
const daJanela = (painel = 'v-painel') => ({ idDaAba: idDaAbaDaJanela, painel, total: { agora: AGORA } });
/** As do dock (as do dock.js): a linha dx-abas, o id e o painel do dock e o número. */
const doDock = (comSituacao = true) => ({ classe: 'dx-abas', idDaAba: idDaAbaDoDock, painel: ID_PAINEL_DO_DOCK, numero: { agora: AGORA, comSituacao } });
const botoes = (h) => [...h.matchAll(/<button ([^>]*)>(.*?)<\/button>/g)].map((m) => ({ attrs: m[1], conteudo: m[2] }));

// ---- as abas numa função só (a sobra M5 da spec 038) ----

test('spec 025: as abas da janela e as do dock são uma função só (htmlAbas), com as diferenças nas opções', () => {
  assert.equal(espacos.htmlAbasDoDock, undefined, 'a cópia do dock saiu');
  assert.match(fonte('dock.js'), /htmlAbas\(snap, aba, \{ classe: 'dx-abas', idDaAba: idDaAbaDoDock, painel: ID_PAINEL_DO_DOCK, numero: \{ agora, comSituacao: comSituacao\(\) \} \}\)/);
  assert.doesNotMatch(fonte('dock.js'), /htmlAbasDoDock/);
  assert.match(fonte('painel.js'), /htmlAbas\(snap, abaDaTela\(\), \{ \.\.\.opcoes, total: \{ agora: Date\.now\(\) \} \}\)/);
  // sem abas (um espaço só), nada, nas duas
  assert.equal(htmlAbas(umEspaco(), null, daJanela()), '');
  assert.equal(htmlAbas(umEspaco(), null, doDock()), '');
});

test('spec 025: na janela, o padrão de abas da WAI-ARIA: só a escolhida no Tab, com o aria-controls da visão à vista', () => {
  const s = snapDe({ espaco_aba: 1 });
  const h = htmlAbas(s, 1, daJanela('v-cartoes'));
  assert.match(h, /^<div class="abas" role="tablist" aria-label="Espaços">/);
  const b = botoes(h);
  const dica = (id) => esc(totalDoEspaco(s, id, AGORA).dica);
  assert.deepEqual(
    b.map((x) => x.attrs),
    [
      'type="button" role="tab" class="aba" id="aba-todos" data-acao="aba" data-espaco="" aria-selected="false" tabindex="-1"',
      `type="button" role="tab" class="aba on" id="aba-1" data-acao="aba" data-espaco="1" aria-selected="true" aria-controls="v-cartoes" tabindex="0" title="${dica(1)}"`,
      `type="button" role="tab" class="aba" id="aba-2" data-acao="aba" data-espaco="2" aria-selected="false" tabindex="-1" title="${dica(2)}"`,
    ],
    'o arquivado fica fora; "Todos" sem número e sem dica',
  );
  assert.equal(idDaAbaDaJanela(null), 'aba-todos');
  assert.equal(idDaAbaDaJanela(2), 'aba-2');
  // "Todos" escolhida: ela no Tab, com o painel
  assert.match(htmlAbas(snapDe(), null, daJanela()), /id="aba-todos" data-acao="aba" data-espaco="" aria-selected="true" aria-controls="v-painel" tabindex="0">Todos</);
  // a janela não tem o número do dock
  assert.doesNotMatch(h, /ab-n/);
  // o nome escapado
  const comNome = snapDe();
  comNome.espacos[1] = { ...comNome.espacos[1], nome: 'Casa <&> "1"' };
  assert.match(htmlAbas(comNome, null, daJanela()), />Casa &lt;&amp;&gt; &quot;1&quot;<span class="ab-t mono"/);
});

test('spec 025: o total do dia de cada espaço no filtro é o número grande do topo com esse espaço escolhido', () => {
  const s = snapDe();
  const b = botoes(htmlAbas(s, null, daJanela()));
  assert.equal(b[0].conteudo, 'Todos');
  for (const [i, id] of [[1, 1], [2, 2]]) {
    const numero = curto(partesDoTotalDaAba(s, id, AGORA).ms);
    assert.equal(b[i].conteudo, `<i style="--e:${s.espacos[i - 1].cor}" aria-hidden="true"></i>${s.espacos[i - 1].nome}<span class="ab-t mono" data-total-aba="${id}">${numero}</span>`);
    // o mesmo do número grande (o `grande` das partes do topo), com a dica "Só <espaço>" e a do total
    assert.equal(numero, partesDoTotalDaAba(s, id, AGORA).grande);
    assert.deepEqual(totalDoEspaco(s, id, AGORA), { texto: numero, dica: `${TEXTOS.soOEspaco(s.espacos[i - 1].nome)}\n${dicaDoTotalDaAba(s, id, AGORA)}` });
  }
  // nas três escolhas do topo (spec 003), o total do espaço segue o número grande
  for (const modo of ['soma', 'real', 'os_dois']) {
    usarTotal(modo);
    try {
      assert.equal(totalDoEspaco(s, 1, AGORA).texto, partesDoTotalDaAba(s, 1, AGORA).grande, modo);
    } finally {
      usarTotal('os_dois');
    }
  }
  // Trabalho: 3h do Site novo + 1h das Reuniões (a soma); o arquivado de hoje só entra em "Todos"
  assert.equal(totalDoEspaco(s, 1, AGORA).texto, '4h 00min');
  assert.equal(totalDoEspaco(s, 2, AGORA).texto, '30min');
  // o dock tira o total dele da mesma fonte
  const naAbaDoDock = snapDe({ dock_aba: 2 });
  assert.deepEqual(totalDoDock(naAbaDoDock, AGORA), totalDoEspaco(naAbaDoDock, 2, AGORA));
  assert.deepEqual(totalDoDock(s, AGORA), totalDoEspaco(s, null, AGORA));
  // o total de cada espaço anda de 1 em 1 s pelo andar(), sem redesenhar as abas (o `data-` no número)
  const p = fonte('painel.js');
  const andar = p.slice(p.indexOf('function andar()'), p.indexOf('function ligarRelogio()'));
  assert.match(andar, /for \(const el of document\.querySelectorAll\('\[data-total-aba\]'\)\) \{\s*const \{ texto, dica \} = totalDoEspaco\(snap, Number\(el\.dataset\.totalAba\), agora\);\s*trocarTexto\(el, texto\);\s*trocarTitulo\(el\.closest\('\[data-acao="aba"\]'\), dica\);/);
  assert.doesNotMatch(andar, /htmlAbas|\$\('#abas'\)\.innerHTML/);
});

test('spec 025: o dock continua igual (a classe, o id, o painel e o número; sem o total da janela)', () => {
  const s = snapDe({ dock_aba: 1 });
  const h = htmlAbas(s, 1, doDock());
  assert.match(h, /^<div class="dx-abas" role="tablist" aria-label="Espaços">/);
  assert.deepEqual(
    botoes(h).map((x) => x.attrs),
    [
      'type="button" role="tab" class="aba" id="dx-aba-todos" data-acao="aba" data-espaco="" aria-selected="false" tabindex="-1"',
      'type="button" role="tab" class="aba on" id="dx-aba-1" data-acao="aba" data-espaco="1" aria-selected="true" aria-controls="dx-painel" tabindex="0"',
      'type="button" role="tab" class="aba" id="dx-aba-2" data-acao="aba" data-espaco="2" aria-selected="false" tabindex="-1" aria-label="Pessoal: 1 rodando"',
    ],
  );
  assert.match(h, /Pessoal<span class="ab-n" title="Pessoal: 1 rodando" aria-hidden="true">1<\/span><\/button>/);
  assert.doesNotMatch(h, /ab-t|data-total-aba|title="Só/);
  // sem a situação (o `comSituacao` do dock), o número só conta o que roda
  assert.match(htmlAbas(s, 1, doDock(false)), /class="ab-n"/);
});

test('spec 025: na janela, as setas, o Home e o End andam entre as abas e já escolhem, e o foco fica na aba nova', () => {
  const p = fonte('painel.js');
  // o teclado das abas do topo (o abaVizinha do dock): o foco vai para a aba nova antes do desenho
  assert.match(
    p,
    /const aba = ev\.target\.closest\?\.\('#abas \[data-acao="aba"\]'\);\s*if \(aba && snap && !ev\.altKey && !ev\.ctrlKey && !ev\.metaKey\) \{\s*const id = abaVizinha\(snap, espacoDoBotao\(aba\), ev\.key\);\s*if \(id !== undefined\) \{\s*ev\.preventDefault\(\);\s*\$\('#abas'\)\.querySelector\(`\[data-acao="aba"\]\[data-espaco="\$\{id \?\? ''\}"\]`\)\?\.focus\(\);\s*escolherAba\(id\);/,
  );
  // o clique e as setas escolhem pelo mesmo caminho
  assert.match(p, /case 'aba':\s*escolherAba\(espacoDoBotao\(alvo\)\);/);
  // o redesenho das abas só troca o HTML quando muda o que não é número (os totais andam pelo
  // andar()), e devolve o foco à mesma aba
  const topo = p.slice(p.indexOf('function desenharTopoDaAba()'), p.indexOf('function ajustarCabecalho()'));
  assert.match(topo, /const chave = TELAS_COM_ABAS\.includes\(visao\) \? htmlAbas\(snap, abaDaTela\(\), opcoes\) : '';/);
  assert.match(topo, /if \(box\.dataset\.html !== chave\) \{\s*const foco = box\.contains\(document\.activeElement\) \? document\.activeElement\.dataset\.espaco : undefined;/);
  assert.match(topo, /if \(foco !== undefined\) box\.querySelector\(`\[data-acao="aba"\]\[data-espaco="\$\{foco\}"\]`\)\?\.focus\(\);/);
  // a visão à vista é o painel das abas
  assert.match(topo, /const opcoes = \{ idDaAba: idDaAbaDaJanela, painel: `v-\$\{visao\}` \};/);
  assert.match(topo, /el\.setAttribute\('role', 'tabpanel'\);\s*el\.setAttribute\('aria-labelledby', idDaAbaDaJanela\(abaDaTela\(\)\)\);/);
  assert.match(INDEX, /<div class="vis v-painel" id="v-painel" data-v="painel" hidden>/);
  for (const v of ['cartoes', 'linha']) assert.match(INDEX, new RegExp(`id="v-${v}" data-v="${v}"`), v);
});

// ---- a linha 2: o ⋯ com o "Zerar todos" ----

test('spec 025: o "Zerar todos" saiu da linha 2 para um menu ⋯ com um item só, com o texto, a dica e o escopo da aba', () => {
  assert.doesNotMatch(INDEX, /bt-zerar-todos/);
  assert.match(
    L2,
    /<button class="ic mais-topo" id="bt-mais-topo" data-acao="mais-topo" title="Mais ações" data-dica="maisAcoes" aria-label="Mais ações" data-rotulo="maisAcoes" aria-haspopup="menu" aria-expanded="false"><svg class="ico" viewBox="0 0 16 16" aria-hidden="true" data-ic="pontos"><\/svg><\/button>/,
  );
  // na ordem do mockup: "N rodando", "Pausar tudo" e o ⋯ por último
  const ordem = ['id="rodando"', 'id="bt-pausar-tudo"', 'id="bt-mais-topo"'].map((m) => L2.indexOf(m));
  assert.ok(ordem.every((x) => x >= 0) && ordem[0] < ordem[1] && ordem[1] < ordem[2], String(ordem));
  assert.equal(DICIONARIOS['pt-BR'].maisAcoes, 'Mais ações');
  assert.equal(DICIONARIOS.en.maisAcoes, 'More actions');
  // o item: o texto e a dica de hoje, com o escopo da aba (o mesmo objeto do topo)
  const pessoal = topoDaTela(snapDe({ espaco_aba: 2 }), 'painel');
  const h = htmlDoMenuMais(pessoal);
  assert.equal(
    h,
    `<div class="menu-ajuda menu-mais" role="menu" aria-label="Mais ações"><button type="button" role="menuitem" data-mais="zerar-todos" data-espaco="2" title="${esc(TEXTOS.dicaZerarTodosDoEspaco('Pessoal'))}">Zerar todos (Pessoal)</button></div>`,
  );
  const todos = htmlDoMenuMais(topoDaTela(snapDe(), 'painel'));
  assert.match(todos, /data-mais="zerar-todos" data-espaco="" title="Zerar todos: o número de cada timer volta a 0:00 agora\.[^"]*">Zerar todos<\/button>/);
  // o escopo que o clique lê é o do item (espacoDoBotao), e o texto diz o mesmo espaço
  for (const visao of ['painel', 'cartoes', 'linha', 'ajustes', 'foco']) {
    const topo = topoDaTela(snapDe({ espaco_aba: 2 }), visao);
    const item = htmlDoMenuMais(topo).match(/data-espaco="(\d*)"[^>]*>([^<]*)</);
    const escopo = espacoDoBotao({ dataset: { espaco: item[1] } });
    assert.equal(escopo, topo.espaco, visao);
    assert.equal(item[2].includes('(Pessoal)'), escopo === 2, `${visao}: o texto e o clique concordam`);
  }
  definirIdioma('en');
  try {
    assert.match(htmlDoMenuMais(topoDaTela(snapDe({ espaco_aba: 2 }), 'painel')), /aria-label="More actions"><button [^>]*>Reset all \(Pessoal\)<\/button>/);
  } finally {
    definirIdioma('pt-BR');
  }
  // o clique do ⋯ abre o menu pelo abrirMenu de hoje; o item faz o que o "Zerar todos" fazia
  const p = fonte('painel.js');
  assert.match(p, /case 'mais-topo':\s*alternarMenuMais\(alvo\);/);
  assert.match(p, /abrirMenu\(botao, htmlDoMenuMais\(topoDaTela\(snap, visao\)\), 'direita', \(b\) => \{\s*if \(b\.dataset\.mais === 'zerar-todos'\) zerarTodos\(espacoDoBotao\(b\)\);/);
  assert.match(p, /async function zerarTodos\(a\) \{\s*const z = await agir\('zerar_todos', \{ espaco_id: a \}\);\s*if \(z\) \{\s*faixaZerado\(z, textoZeradosDaAba\(snap, a\) \?\? TEXTO_ZERADOS_TODOS\);\s*dicas\.oferecer\('zerar'\);/);
  // o passo do tour e a dica do zerar apontam para o ⋯; o texto do passo diz onde ele mora agora
  // (revisão da parte A1, M4), nos dois idiomas
  assert.equal(PASSOS.find((x) => x.id === 'zerar').alvo, '#bt-mais-topo');
  for (const d of Object.values(DICIONARIOS)) assert.match(d.tour.completo.zerar[1], /“[^”]+”, no ⋯ do topo,|“[^”]+”, in the ⋯ at the top,/);
  assert.equal(DICAS.zerar.alvo(), '#bt-mais-topo');
  // 28 px, o ícone de 14
  assert.match(regra('app.css', '.mais-topo .ico'), /width: var\(--ic-14\); height: var\(--ic-14\);/);
});

// ---- a linha 1: mais baixa, o total grande ----

test('spec 025 (US 025.1): a linha 1 mais baixa, e o total do dia grande, com a data e o real numa linha embaixo', () => {
  const l1 = regra('app.css', '.top-l1');
  assert.match(l1, /padding: var\(--e-2\) 0 \.4375rem;/);
  assert.doesNotMatch(l1, /min-height/);
  // o token novo do total (2.5rem) e o .hero > b do mockup
  assert.match(css('tema.css'), /--f-total: 2\.5rem;/);
  assert.match(regra('app.css', '.day b'), /font-size: var\(--f-total\); font-weight: 700; letter-spacing: -\.035em;/);
  // revisão da parte A1 (I1, I2 e M1): o número em cima e, numa linha só embaixo, alinhada à direita,
  // a data e o real ("Quarta, 16 dez · 4h 23min real"); sem o real, só a data. A linha de baixo
  // nunca fica vazia, e a altura não pula ao trocar de aba. O HTML segue o de hoje (a data, o
  // total, o real), e a grade põe cada um no lugar
  assert.match(L1, /<div class="day"><small id="data"><\/small><b class="mono" id="total-dia">0min<\/b><em class="mono" id="total-sub"><\/em><span class="fora mono" id="total-fora" hidden><span><\/span><\/span><\/div>/);
  assert.match(regra('app.css', '.day'), /display: grid; grid-template-columns: 1fr auto minmax\(0, auto\); grid-template-rows: auto 1rem; align-items: baseline;/);
  assert.match(regra('app.css', '.day b'), /grid-row: 1; grid-column: 1 \/ -1; justify-self: end;/);
  assert.match(regra('app.css', '.day small'), /grid-row: 2; grid-column: 1; justify-self: end;[^}]*font-size: var\(--f-12\);/);
  assert.match(regra('app.css', '.day em'), /grid-row: 2; grid-column: 2; margin-left: \.3125rem;[^}]*font-size: var\(--f-12\);/);
  assert.match(regra('app.css', '.day em:empty'), /display: none;/);
  assert.doesNotMatch(regra('app.css', '.day small'), /position: absolute/);
  // o "· " do real separa a data do real; os rótulos da spec 003 ("real", "a lançar") não têm o
  // ponto, e o CSS põe o mesmo separador antes deles (os textos não mudam)
  assert.match(TEXTOS.subReal('4h 23min'), /^· /);
  assert.match(fonte('painel.js'), /\$\('#total-sub'\)\.classList\.toggle\('rotulo', \[TEXTOS\.rotuloReal, TEXTOS\.rotuloALancar\]\.includes\(partes\.pequeno\)\);/);
  assert.match(regra('app.css', '.day em.rotulo::before'), /content: '· ';/);
  // a linha 2 também, sem a altura mínima de antes
  const l2 = regra('app.css', '.top-l2');
  assert.match(l2, /padding: var\(--e-1\) 0;/);
  assert.doesNotMatch(l2, /min-height/);
});

test('spec 025 (US 025.1): os espaços como filtro (o .esps.forte do mockup): o quadradinho, o total mono e a escolhida no --pn2', () => {
  assert.match(regra('app.css', '.aba'), /min-height: 1\.75rem; padding: 0 var\(--e-3\); border-radius: var\(--r-pill\);[^}]*color: var\(--tx3\);/);
  assert.match(regra('app.css', '.aba.on'), /background: var\(--pn2\); color: var\(--tx\); font-weight: 650;/);
  assert.match(regra('app.css', '.aba i'), /border-radius: var\(--r-xs\);/);
  assert.match(regra('app.css', '.aba .ab-t'), /font-size: var\(--f-14\); color: var\(--tx2\);/);
  assert.match(regra('app.css', '.aba.on .ab-t'), /color: var\(--tx\);/);
});

test('spec 025 (US 025.1): janela estreita: primeiro as ações viram ícone, depois os totais saem do filtro, só então a linha quebra', () => {
  const p = fonte('painel.js');
  const f = p.slice(p.indexOf('function ajustarCabecalho()'), p.indexOf("window.addEventListener('resize', ajustarCabecalho);"));
  assert.match(f, /top\.classList\.remove\('compacta', 'sem-totais'\);/);
  assert.match(f, /const quebrou = \(\) => acoes\.offsetTop > telas\.offsetTop \+ 4;\s*if \(quebrou\(\)\) top\.classList\.add\('compacta'\);\s*if \(quebrou\(\)\) top\.classList\.add\('sem-totais'\);/);
  assert.match(regra('app.css', '.top.sem-totais .aba .ab-t'), /display: none;/);
  // um total de espaço que mudou de largura confere de novo se cabe
  const andar = p.slice(p.indexOf('function andar()'), p.indexOf('function ligarRelogio()'));
  assert.match(andar, /if \(antes\.length !== \(partes\.grande \+ partes\.pequeno\)\.length \|\| larguraDosEspacos !== /);
});

// ---- a pergunta numa linha ----

test('spec 025: a pergunta numa linha, com o sino no coral no começo; o texto e os botões como hoje', () => {
  const perguntas = [
    { id: 7, tipo: 'sessao_nova', texto: 'x', sessao_id: 's9', pasta: 'D:\\Projetos\\api', pasta_curta: 'Projetos\\api', opcoes: [['ligar:3', 'Contar em App mobile'], ['outro', 'Outro timer…'], ['nao', 'Não contar']] },
    { id: 8, tipo: 'volta_inatividade', texto: 'Você ficou fora 25 min.', opcoes: [['retomar', 'Retomar agora'], ['contar', 'Contar o tempo fora']] },
    { id: 9, tipo: 'app_fechado', texto: 'Contar <o tempo>?', opcoes: [['sim', 'Contar'], ['nao', 'Não']] },
    { id: 10, tipo: 'conta_nova', texto: 'De qual espaço é esta conta?', opcoes: [['conta:1:espaco:1', 'Trabalho'], ['conta:1:depois', 'Depois']] },
  ];
  for (const p of perguntas) {
    assert.equal(
      htmlDaFaixaDaPergunta(p, 0),
      `<span class="pg-sino" aria-hidden="true">${icone('sino')}</span><div class="pg-txt">${textoDaPergunta(p)}</div>${opcoesDaPergunta(p)}`,
      p.tipo,
    );
  }
  // as outras na fila: o "+N depois" junto do texto (os botões ficam à direita)
  assert.ok(
    htmlDaFaixaDaPergunta(perguntas[1], 2).includes(`<div class="pg-txt">${textoDaPergunta(perguntas[1])}<small class="pg-mais">${TEXTOS.perguntasDepois(2)}</small></div><div class="o">`),
  );
  assert.match(fonte('painel.js'), /const html = p \? htmlDaFaixaDaPergunta\(p, resto\.length\) : '';/);
  // a faixa neutra e mais baixa (o padding do mockup); o quadrado de 28 px tingido como as etiquetas
  assert.match(regra('app.css', '.pergunta-topo'), /padding: \.375rem var\(--e-borda\);[^}]*background: var\(--pn2\);/);
  assert.match(
    regra('app.css', '.pergunta-topo .pg-sino'),
    /width: 1\.75rem; height: 1\.75rem; border-radius: var\(--r-sm\);[^}]*color: var\(--sinal\); background: color-mix\(in srgb, var\(--sinal\) var\(--chip\), var\(--pn\)\);/,
  );
  assert.match(regra('app.css', '.pergunta-topo .ask-pasta'), /font-size: var\(--f-12\);/);
});

// ---- os Ajustes com o topo limpo ----

test('spec 025 (US 025.1): nos Ajustes, o topo é uma linha: "← Voltar", o título e o "Salvo"; à direita, o ? e o ⚙ marcado', () => {
  // o Voltar, o título e o "Salvo" moram no topo (escondidos fora dos Ajustes)
  assert.match(
    L1,
    /<div class="l1-ajustes"><button type="button" class="aj-voltar" id="bt-voltar" data-acao="voltar"><svg class="ico" viewBox="0 0 16 16" aria-hidden="true" data-ic="voltar"><\/svg><span data-texto="voltarBt">Voltar<\/span><\/button><h2 class="aj-tit" data-texto="ajustesTitulo">Ajustes<\/h2><span class="aj-salvo" role="status" data-texto="salvo">Salvo<\/span><\/div>/,
  );
  // e saíram da tela dos Ajustes (a navegação e o corpo)
  const aj = fonte('ajustes.js');
  assert.doesNotMatch(aj, /aj-voltar|aj-topo|data-aj="voltar"|voltarFn/);
  assert.match(aj, /const el = document\.querySelector\('\.top \.aj-salvo'\);/);
  // o painel marca o topo dos Ajustes, e o Voltar volta à tela de antes (como o ⚙)
  const p = fonte('painel.js');
  assert.match(p, /\$\('\.top'\)\.classList\.toggle\('nos-ajustes', visao === 'ajustes'\);/);
  // revisão da parte A1 (M3): o foco vai para o ⚙, que fica à vista na tela de volta (o Voltar some)
  assert.match(p, /case 'voltar':\s*if \(visao === 'ajustes'\) \{\s*await trocarVisao\(visaoAntes\);\s*(?:\/\/[^\n]*\n\s*)?\$\('#bt-ajustes'\)\?\.focus\(\);\s*\}/);
  assert.match(p, /montarAjustes\(\$\('#v-ajustes'\), \{ lerSnap \}\)\.then\(irPara\);/);
  // somem o logo, o "+ Novo", o total e a linha 2; o ? e o ⚙ vão para a direita
  assert.match(regra('app.css', '.l1-ajustes'), /display: none;/);
  assert.match(
    regra('app.css', '.top.nos-ajustes .logo, .top.nos-ajustes .l1-criar, .top.nos-ajustes .sp, .top.nos-ajustes .day, .top.nos-ajustes .top-l2'),
    /display: none;/,
  );
  assert.match(regra('app.css', '.top.nos-ajustes .l1-ajustes'), /display: flex;/);
  assert.match(regra('app.css', '.top.nos-ajustes .l1-ajuda'), /margin-left: auto;/);
});

// ---- parte A2: o Painel em lista (US 025.2) ----

const SO_TRABALHO = [{ id: TRABALHO, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivada: false }];
/** Roda `f` com a Reunião entre as atividades (o 👥 aparece) e volta à lista de sempre. */
function comReuniao(f) {
  usarAtividades([...SO_TRABALHO, { id: REUNIAO, nome: 'Reunião', cor: '#e8a23a', ordem: 1, arquivada: false }]);
  try {
    return f();
  } finally {
    usarAtividades(SO_TRABALHO);
  }
}
/** O ajuste de hoje (+30 min), feito depois do zerar. */
const AJUSTE = { ajuste_ms: 30 * M, ajustes: [{ id: 1, delta_ms: 30 * M, motivo: 'reunião', atividade_id: TRABALHO, criado_em: 5 * H }] };
/** O "esperando você" desde um minuto atrás. */
const ESPERANDO = { situacao: 'esperando', situacao_claude: 'esperando', espera_desde: AGORA - M, espera_ultima: AGORA - M };
const classeDa = (h) => h.match(/^<div class="([^"]*)"/)[1];
const etiquetaDa = (h) => h.match(/<div class="kx">(.*?)<\/div><span class="sp">/)?.[1] ?? null;

test('spec 025 (US 025.2): no Painel, cada timer é uma linha: o ponto, o nome, uma etiqueta, o vão, o "desde", as ações, o tempo e o ▶', () =>
  comReuniao(() => {
    const t = timer(10, 'Site <novo>', 1, 100, [tr(9 * H, null, 'claude')], { motivo: 'claude', situacao: 'trabalhando', situacao_claude: 'trabalhando' });
    const h = linhaTimer(t, AGORA, false);
    assert.equal(
      h,
      `<div class="kl on" style="${varsDaCor('--c', t.cor)}" data-timer="10" tabindex="0">` +
        '<i class="pt" aria-hidden="true"></i><span class="nm">Site &lt;novo&gt;</span>' +
        `<div class="kx">${etiquetaSituacao(t, AGORA, 18)}</div><span class="sp"></span>` +
        `<span class="desde kd" data-desde-k="10">${esc(desdeDeAntes(t, AGORA, 0))}</span>` +
        `<span class="acs">${botaoMenuTimer(t)}${botaoReuniao(t, 'ka')}${botaoEncerrar(t, 'ka')}</span>` +
        `<span class="tm mono" data-tempo="10"${tituloDoTempo(t, AGORA)}>3:00:00</span>${botaoPlay(t, 'pl')}</div>`,
    );
    // as três ações e o ▶, com o que fazem hoje
    for (const acao of ['menu-timer', 'reuniao', 'encerrar', 'pausar']) assert.match(h, new RegExp(`data-acao="${acao}" data-timer="10"`), acao);
    assert.match(etiquetaDa(h), /^<small class="ksit trabalhando"/);
    // o cartão do Painel saiu
    assert.equal(componentes.cartaoTimer, undefined);
    assert.equal(componentes.desdeNoCartao, undefined);
  }));

test('spec 025 (US 025.2): os estados da linha (rodando, selecionada, zerada), e o tempo anda sem redesenhar a lista', () => {
  const rodando = timer(10, 'Site novo', 1, 100, [tr(9 * H, null)]);
  const parado = timer(11, 'Reuniões', 1, 100, [tr(10 * H, 11 * H)]);
  const zerado = timer(12, 'API de pagamentos', 1, 100, []);
  assert.equal(classeDa(linhaTimer(rodando, AGORA, false)), 'kl on');
  assert.equal(classeDa(linhaTimer(rodando, AGORA, true)), 'kl on sel');
  assert.equal(classeDa(linhaTimer(parado, AGORA, false)), 'kl');
  assert.equal(classeDa(linhaTimer(parado, AGORA, true)), 'kl sel');
  assert.equal(classeDa(linhaTimer(zerado, AGORA, false)), 'kl zero');
  // parado, sem nada para encerrar: o ■ não aparece (o lugar das ações fica reservado pelo CSS)
  assert.doesNotMatch(linhaTimer(parado, AGORA, false), /data-acao="encerrar"/);
  assert.match(linhaTimer(zerado, AGORA, false), /<span class="tm mono" data-tempo="12"[^>]*>0:00:00<\/span><button class="pl" data-acao="play" data-timer="12"/);
  // o tempo e o "desde" andam pelo andar() de hoje (o data-tempo e o data-desde-k), só os textos
  const p = fonte('painel.js');
  const andar = p.slice(p.indexOf('function andar()'), p.indexOf('function ligarRelogio()'));
  assert.match(andar, /for \(const el of document\.querySelectorAll\(`\[data-tempo="\$\{t\.id\}"\]`\)\) \{\s*trocarTexto\(el, relogio\(ms\)\);/);
  assert.match(andar, /for \(const el of document\.querySelectorAll\(`\[data-desde-k="\$\{t\.id\}"\]`\)\) trocarTexto\(/);
  assert.doesNotMatch(andar, /listaDoPainel|\$\('#grupos'\)/);
});

test('spec 025 (US 025.2): a etiqueta da linha junta como o cartão de antes: a reunião e a situação; o ajuste inteiro sozinho, curto com elas', () =>
  comReuniao(() => {
    // a reunião rodando, com o "esperando você" (o coral, spec 017) e o ajuste: as três, o ajuste curto
    const reu = timer(10, 'Site novo', 1, 100, [tr(9 * H, null, 'manual')], { ...AJUSTE, ...ESPERANDO, manual_atividade_id: REUNIAO });
    reu.trechos[0].atividade_id = REUNIAO;
    assert.equal(etiquetaDa(linhaTimer(reu, AGORA, false)), `${etiquetaReuniao(reu, AGORA)}${etiquetaSituacao(reu, AGORA, 18)}${marcaAjusteDaLinha(reu, true)}`);
    assert.match(etiquetaDa(linhaTimer(reu, AGORA, false)), /<\/div><small class="ksit reuniao_esperando"[^]*<span class="s-esperando">esperando você<\/span><\/small><em class="mao"[^>]*>\+30 min<\/em>$/);
    // a situação com o ajuste: a situação (no limite de 18, com o ícone) e o ajuste curto
    const sit = timer(11, 'App mobile', 1, 100, [tr(9 * H, 10 * H, 'claude')], { ...AJUSTE, ...ESPERANDO });
    assert.equal(etiquetaDa(linhaTimer(sit, AGORA, false)), `${etiquetaSituacao(sit, AGORA, 18)}${marcaAjusteDaLinha(sit, true)}`);
    assert.match(etiquetaDa(linhaTimer(sit, AGORA, false)), /^<small class="ksit esperando"/);
    // só o ajuste: a marca inteira ("ajuste +30 min")
    const aj = timer(12, 'Reuniões', 1, 100, [tr(10 * H, 11 * H)], AJUSTE);
    assert.equal(etiquetaDa(linhaTimer(aj, AGORA, false)), marcaAjusteDaLinha(aj));
    assert.match(etiquetaDa(linhaTimer(aj, AGORA, false)), />ajuste \+30 min<\/em>$/);
    // nenhuma: sem a etiqueta
    assert.doesNotMatch(linhaTimer(timer(13, 'Leitura', 2, null, []), AGORA, false), /class="kx"/);
    // o nome sem "Cartao" (a marca é da linha)
    assert.equal(componentes.marcaAjusteCartao, undefined);
  }));

test('spec 025 (US 025.2): as peças da etiqueta numa linha só, com o vão entre elas; a reunião encolhe primeiro, a situação nunca é a cortada', () => {
  assert.match(regra('app.css', '.kl .kx'), /display: flex; align-items: center; gap: var\(--e-1\); flex: 0 1 auto; min-width: 0; overflow: hidden;/);
  assert.doesNotMatch(regra('app.css', '.kl .kx'), /wrap/);
  // com outra peça ao lado, a situação (o coral "esperando você") não encolhe; a reunião encolhe
  // antes do ajuste curto, e fica centrada como as outras (o .kreu de fora vai no flex-start)
  assert.match(regra('app.css', '.kl .kx > .ksit:not(:only-child)'), /flex-shrink: 0;/);
  assert.match(regra('app.css', '.kl .kx > .kreu'), /align-self: center; flex-shrink: 99; padding-inline: 0;/);
  // espremida até o fim, a reunião some sem deixar o toco do fundo (o respiro fica nas peças dela)
  assert.match(regra('app.css', '.kl .kx > .kreu > b'), /padding-left: var\(--e-2\);/);
  assert.match(regra('app.css', '.kl .kx > .kreu > span'), /padding-right: var\(--e-2\);/);
  assert.match(regra('app.css', '.kreu'), /align-self: flex-start;/);
  // com a lista estreita (a 820 px de janela), a reunião ao lado da situação sai inteira (o 👥 aceso
  // nas ações diz que é reunião), sem ficar um toco cortado, e o "· " da situação sai com ela
  assert.match(regra('app.css', '.lst'), /container-type: inline-size;/);
  assert.match(css('app.css'), /@container \(max-width: 38rem\) \{\s*\.kl \.kx > \.kreu:has\(\+ \.ksit\) \{ display: none; \}\s*\.kl \.kx > \.kreu \+ \.ksit > \.mais:first-child \{ display: none; \}\s*\}/);
});

test('spec 025 (US 025.2): o grupo na lista: o cabeçalho de hoje e as linhas; fechado, só o cabeçalho; vazio, o "+ Novo timer em <grupo>"', () => {
  const s = snapDe();
  const g = s.grupos[0];
  assert.equal(
    grupoNaLista(g, AGORA, true, 11, s.espacos[0]),
    `<section class="grp gl" data-casa="100" data-casa-espaco="1">${cabecalhoGrupo(g, AGORA, true, 'gh', s.espacos[0])}${g.timers.map((t) => linhaTimer(t, AGORA, t.id === 11)).join('')}</section>`,
  );
  assert.match(grupoNaLista(g, AGORA, true, 11), /<div class="kl sel" [^>]*data-timer="11" tabindex="0">/);
  assert.equal(grupoNaLista(g, AGORA, false, 11, null), `<section class="grp gl fechado" data-casa="100" data-casa-espaco="1">${cabecalhoGrupo(g, AGORA, false)}</section>`);
  const vazio = { ...g, id: 300, timers: [] };
  assert.equal(grupoNaLista(vazio, AGORA, true), `<section class="grp gl" data-casa="300" data-casa-espaco="1">${cabecalhoGrupo(vazio, AGORA, true)}${linhaGrupoVazio(vazio)}</section>`);
  // o cabeçalho segue o de hoje (a seta, o selo, o ⋯ e o total, com o data-grupo), sem o quadradinho
  // quando não há espaço
  assert.match(cabecalhoGrupo(g, AGORA, true), /<button class="gd" data-acao="dobrar" data-grupo="100" aria-expanded="true">/);
  assert.match(cabecalhoGrupo(g, AGORA, true), /data-acao="menu-grupo" data-grupo="100"/);
  assert.match(cabecalhoGrupo(g, AGORA, true), /data-total-grupo="100"/);
  assert.doesNotMatch(cabecalhoGrupo(g, AGORA, true), /class="qd"/);
});

test('spec 025 (US 025.2): sem o cabeçalho de espaço no Painel; em "Todos", o quadradinho do espaço em cada grupo; os "Sem grupo" como no Foco', () => {
  const s = snapDe();
  const qd = (e) => `<i class="qd" style="--e:${e.cor}" role="img" title="${e.nome}" aria-label="${e.nome}"></i>`;
  // o quadradinho antes do nome, dentro do botão de dobrar (a dica e o nome para o leitor de tela)
  assert.ok(cabecalhoGrupo(s.grupos[0], AGORA, true, 'gh', s.espacos[0]).includes(`${componentes.setaDeDobrar(true)}${qd(s.espacos[0])}<b>Cliente A</b>`));
  // em "Todos", com abas: sem o .esp-h, os grupos na ordem do snapshot, cada um com o quadradinho do
  // seu espaço
  const todos = listaDoPainel(s, null, AGORA, new Set(), 10);
  assert.doesNotMatch(todos, /esp-h|class="esp"|data-total-espaco/);
  // (a alça de arrastar dos timers, spec 040, só com para onde ir: aqui, com outro no grupo)
  assert.equal(todos, s.grupos.map((g) => grupoNaLista(g, AGORA, true, 10, s.espacos.find((e) => e.id === g.espaco_id), { timers: g.timers.length > 1 })).join(''));
  assert.ok(todos.indexOf(qd(s.espacos[0])) < todos.indexOf(qd(s.espacos[1])));
  // numa aba de espaço, sem o quadradinho
  const pessoal = listaDoPainel(s, 2, AGORA, new Set(), null);
  assert.equal(pessoal, grupoNaLista(s.grupos[1], AGORA, true, null, null));
  assert.doesNotMatch(pessoal, /class="qd"/);
  // sem abas (um espaço só), também sem
  assert.doesNotMatch(listaDoPainel(umEspaco(), null, AGORA, new Set(), null), /class="qd"/);
  // o grupo fechado (os fechados de hoje, pela chave)
  assert.match(listaDoPainel(s, null, AGORA, new Set(['100']), null), /^<section class="grp gl fechado" /);
  // sem timers na aba: o texto de hoje
  assert.equal(listaDoPainel({ ...s, grupos: [] }, null, AGORA, new Set(), null), componentes.semTimerNenhum());
  // dois "Sem grupo" de espaços diferentes à vista: "Sem grupo · Pessoal", como no Foco
  const dois = snapDe();
  dois.grupos.splice(1, 0, { id: null, espaco_id: 1, nome: 'Sem grupo', cor: '#8b8e98', timers: [timer(12, 'Leitura', 1, null, [])], real_antes_ms: 0 });
  const h = listaDoPainel(dois, null, AGORA, new Set(), null);
  assert.match(h, /<b>Sem grupo · Trabalho<\/b>/);
  assert.match(h, /<b>Sem grupo · Pessoal<\/b>/);
  assert.equal(nomeDoGrupo(dois, dois.grupos[2]), 'Sem grupo · Pessoal');
  assert.match(listaDoPainel(dois, 2, AGORA, new Set(), null), /<b>Sem grupo<\/b>/);
  // a visão Cartões segue com o cabeçalho de espaço
  assert.match(visaoCartoes(s, AGORA, new Set(), null, null), /class="esp-h"/);
  // o painel.js desenha a lista por ela (o secoesDaAba fica para os Cartões)
  const p = fonte('painel.js');
  assert.match(p, /trocarDesenho\(\$\('#grupos'\), listaDoPainel\(snap, a, agora, fechados, selecionado\)\);/);
  assert.doesNotMatch(p, /secoesDaAba|secaoGrupo/);
  // o renomear no lugar guarda a seta e o quadradinho
  assert.match(p, /caixa\.innerHTML = `\$\{gd\.querySelector\('\.fd'\)\?\.outerHTML \?\? ''\}\$\{gd\.querySelector\('\.qd'\)\?\.outerHTML \?\? ''\}<input class="g-ren"/);
});

test('spec 025 (US 025.2): a linha de 44 px, o tempo numa coluna de largura fixa, e os estados no desenho do mockup', () => {
  const kl = regra('app.css', '.kl');
  assert.match(kl, /display: flex; align-items: center; gap: var\(--e-2\); min-height: 2\.75rem;/);
  assert.match(kl, /border-radius: var\(--r-md\);/);
  // a transição só do fundo (a regra: cor, fundo ou opacidade)
  assert.match(kl, /transition: background-color \.15s;/);
  assert.doesNotMatch(kl, /box-shadow/);
  assert.match(regra('app.css', '.kl .tm'), /min-width: 4\.5rem; text-align: right;/);
  assert.match(regra('app.css', '.kl .nm'), /font-weight: 550;[^}]*overflow: hidden; text-overflow: ellipsis;/);
  assert.match(regra('app.css', '.kl .pt'), /width: \.625rem; height: \.625rem; border-radius: 50%; background: var\(--c\);/);
  assert.match(regra('app.css', '.kl.on'), /background: color-mix\(in srgb, var\(--c\) 9%, var\(--bg\)\);/);
  assert.match(regra('app.css', '.kl.on .pt'), /box-shadow: 0 0 0 3px color-mix\(in srgb, var\(--c\) 30%, transparent\);/);
  assert.match(regra('app.css', '.kl.on .tm'), /color: var\(--tx\);/);
  assert.match(regra('app.css', '.kl.sel'), /box-shadow: inset 0 0 0 1px color-mix\(in srgb, var\(--tx\) 24%, transparent\);/);
  assert.match(regra('app.css', '.kl.zero .tm'), /color: var\(--mu\);/);
  assert.match(regra('app.css', '.kl:focus-visible'), /outline: 2px solid var\(--foco\);/);
  // o cabeçalho do grupo mais leve (o .gh do mockup; o ⋯ de 28 px sem esticar a altura) e o
  // quadradinho do espaço
  assert.match(regra('app.css', '.gl > .gh'), /margin: var\(--e-2\) 0 2px;/);
  assert.match(regra('app.css', '.gl > .gh .ge'), /margin-block: -2px;/);
  assert.match(regra('app.css', '.gh .qd'), /width: \.625rem; height: \.625rem; border-radius: var\(--r-xs\); background: var\(--e\);/);
  // a etiqueta corta com reticências; o "desde ontem" some abaixo de uns 900 px
  assert.match(regra('app.css', '.kl .kx > *'), /min-width: 0; overflow: hidden; text-overflow: ellipsis;/);
  assert.match(css('app.css'), /@media \(max-width: 900px\) \{\s*\.kl \.kd \{ display: none; \}\s*\}/);
  // o .k do cartão saiu do CSS (a visão Cartões usa o .kc)
  assert.doesNotMatch(css('app.css').replace(/\/\*[\s\S]*?\*\//g, ''), /\.k(?![\w-])/);
});

test('spec 025 (US 025.8): as ações da linha escondidas só pela opacidade, com o lugar reservado; à vista no hover, no foco, rodando, selecionada, com o menu aberto e no toque', () => {
  const acs = regra('app.css', '.kl .acs');
  assert.match(acs, /min-width: calc\(3 \* 1\.75rem \+ 4px\); opacity: 0; transition: opacity \.15s;/);
  assert.doesNotMatch(acs, /display: none|visibility|width: 0/);
  // o foco do teclado (na linha ou num botão dela) acende as ações; o do mouse, não (a linha clicada
  // já fica selecionada)
  assert.match(regra('app.css', '.kl:hover .acs, .kl:focus-visible .acs, .kl:has(:focus-visible) .acs, .kl.on .acs, .kl.sel .acs, .kl .acs:has([aria-expanded="true"])'), /opacity: 1;/);
  assert.doesNotMatch(css('app.css'), /\.kl:focus-within|\.gh:focus-within/);
  // no toque, sempre à vista: as da linha, o ⋯ do grupo e as dos Cartões (o ↺ e o ✎, e o ⋯)
  assert.match(css('app.css'), /@media \(hover: none\) \{\s*\.kl \.acs, \.gh \.ge, \.kc \.ac \{ opacity: 1; \}\s*\.kc \.km \{ width: 1\.75rem; opacity: 1; \}\s*\}/);
  // o ⋯ do grupo com o foco do teclado dentro do cabeçalho (o Tab chega nele)
  assert.match(regra('app.css', '.gh:hover .ge, .gh:has(:focus-visible) .ge, .gh .ge[aria-expanded="true"]'), /opacity: 1;/);
  // os botões de 28 px; o ▶ fica sempre à vista (fora das ações)
  for (const sel of ['.kl .km, .kl .ka', '.kl .pl']) assert.match(regra('app.css', sel), /width: 1\.75rem; height: 1\.75rem;/, sel);
  assert.doesNotMatch(regra('app.css', '.kl .pl'), /opacity/);
});

test('spec 025 (US 025.2): a linha do tempo presa embaixo, fora da rolagem da lista; aberta, até 5 timers, e rola por dentro', () => {
  // a coluna da esquerda em duas partes: a lista, que rola sozinha (a rolagem guardada), e a linha do tempo
  assert.match(INDEX, /<div class="esq">\s*<div class="lst" id="grupos" data-rolagem="painel"><\/div>\s*<div id="linha"><\/div>\s*<\/div>/);
  assert.match(regra('app.css', '.esq'), /display: flex; flex-direction: column; min-height: 0;/);
  assert.match(regra('app.css', '.lst'), /flex: 1; min-height: 0; overflow-y: auto;/);
  // o .lista é das listas dos diálogos (dialogo.css): a do Painel não pode usar o nome
  assert.doesNotMatch(INDEX, /class="lista"/);
  assert.doesNotMatch(css('app.css'), /\.esq, \.kv|\.esq \{[^}]*overflow-y: auto/);
  assert.match(regra('app.css', '.lt-painel'), /border-top: 1px solid var\(--ln\);/);
  // seis timers com tempo hoje: a régua presa em cima e as seis linhas, numa área que mostra cinco e rola
  const seis = [{ timers: [1, 2, 3, 4, 5, 6].map((i) => timer(i, `T${i}`, 1, 100, [tr(9 * H, 9 * H + i * M)])) }];
  const h = secaoLinhaDoPainel(seis, 0, AGORA, { mostrar: true, aberta: true });
  assert.match(h, /<div class="tl" data-rolagem="painel-linha"><div class="tl-h"><div><\/div><div class="hrs mono">[^]*<\/div><\/div><div class="tl-g">/);
  assert.equal((h.match(/class="lb"/g) ?? []).length, 6);
  // as 5 linhas a 760 px de altura; na janela baixa (perto dos 560 px da altura mínima), menos, para
  // a lista acima não ficar com 2 timers
  assert.match(regra('app.css', '.tl'), /max-height: min\(calc\(var\(--hrs\) \+ 5 \* \(1rem \+ var\(--e-1\)\)\), calc\(25vh - 4\.375rem\)\); overflow-y: auto;/);
  const px = (vh) => Math.min(17 + 5 * (16 + 4), 0.25 * vh - 70);
  assert.equal(px(760), 117, 'a 760 px, as 5 linhas');
  assert.ok(px(560) < 17 + 3 * 20, `a 560 px, menos de 3 linhas: ${px(560)} px`);
  // o flex: none no .lt-painel não agia (o item do .esq é o #linha)
  assert.doesNotMatch(regra('app.css', '.lt-painel'), /flex:/);
  assert.match(regra('app.css', '.tl-h'), /position: sticky; top: 0;[^}]*background: var\(--bg\);/);
  assert.match(regra('app.css', '.tl-g'), /grid-auto-rows: 1rem;/);
  // a linha do agora acompanha as linhas (dentro da área que rola)
  assert.match(h, /<div class="tl-g">[^]*<div class="nw" style="--p:[^"]+"><\/div><\/div><\/div>/);
  // recolhida, só o cabeçalho; desligada, nada (a lista ocupa a coluna inteira)
  assert.doesNotMatch(secaoLinhaDoPainel(seis, 0, AGORA, { mostrar: true, aberta: false }), /class="tl"/);
  assert.equal(secaoLinhaDoPainel(seis, 0, AGORA, { mostrar: false, aberta: true }), '');
  assert.match(fonte('painel.js'), /trocarDesenho\(\$\('#linha'\), linhaDoPainel\(grupos, agora\)\);/);
});

test('spec 025: o tour e as dicas acham a linha do Painel; o texto do tour fala da linha (pt e en); o mini-tour dos Cartões aponta o .kc', () => {
  const alvo = (lista, id) => lista.find((x) => x.id === id).alvo;
  assert.equal(alvo(PASSOS, 'cartao'), '#grupos .kl');
  assert.equal(alvo(PASSOS, 'etiquetas'), '#grupos .kl .kx');
  assert.equal(alvo(PASSOS_ESSENCIAL, 'cartao'), '#grupos .kl');
  assert.equal(alvo(PASSOS_ESSENCIAL, 'claude'), '#grupos .kl .kx');
  assert.deepEqual(MINI_TOURS.cartoes.map((x) => x.alvo), ['#v-cartoes .kc', '#v-cartoes .kc .ds']);
  // revisão da B2: o cartão sem destino não tem a linha .ds; o passo do card cai no nome do cartão
  assert.equal(MINI_TOURS.cartoes[1].reserva, '#v-cartoes .kc .h');
  assert.equal(DICAS.claude_contando.alvo({ grupos: [{ timers: [{ id: 4, situacao: 'trabalhando' }] }] }), '#grupos .kl[data-timer="4"]');
  for (const [d, palavra] of [[DICIONARIOS['pt-BR'], /linha/], [DICIONARIOS.en, /row/]]) {
    for (const par of [d.tour.completo.cartao, d.tour.essencial.cartao, d.tour.mini.painel.grupos]) {
      assert.match(par.join(' '), palavra, par[0]);
      assert.doesNotMatch(par.join(' '), /cartão|card/i, par[0]);
    }
  }
  // nada mais procura o .k
  for (const f of ['painel.js', 'tour.js', 'dicas.js']) assert.doesNotMatch(fonte(f), /\.k(?![\w-])/, f);
});

test('spec 025 (I2 da revisão final): o relógio do painel do timer no Painel fica menor que o total do dia (o .det do mockup); o do Foco fica', () => {
  const tema = css('tema.css');
  // como no mockup: o 5cqw é da largura do painel do timer (o .fx vira o contêiner), não da janela
  assert.match(tema, /--f-relogio: clamp\(2\.25rem, 5cqw, 2\.75rem\);/);
  assert.match(tema, /--f-relogio-foco: clamp\(3\.5rem, 8vw, 5\.25rem\);/);
  assert.match(regra('app.css', '.fx'), /container-type: inline-size;/);
  assert.match(regra('app.css', '.fx .clk'), /font-size: var\(--f-relogio\); font-weight: 300;/);
  // o --f-relogio só serve o painel do Painel (a visão Foco usa o dela, que segue no vw)
  assert.deepEqual([...css('app.css').matchAll(/var\(--f-relogio\)/g)].length, 1);
  // o que dá em px (1 rem = 16 px; o cqw conta a caixa de conteúdo do .fx: a coluna de 36%, no
  // mínimo 16.25rem, menos os 2 × 20 px do padding): 36 px a 1184 e a 820, abaixo dos 40 px do total
  const coluna = (vw) => Math.max(260, 0.36 * vw) - 40;
  const px = (vw) => Math.round(Math.min(Math.max(36, 0.05 * coluna(vw)), 44));
  assert.deepEqual([px(1184), px(820)], [36, 36]);
  assert.ok(px(1184) < 40 && px(820) < 40);
});

test('spec 025: o secaoGrupo (só dos Cartões) sem o parâmetro morto', () => {
  assert.match(fonte('componentes.js'), /export function secaoGrupo\(grupo, agora, aberto, cartao\) \{/);
  assert.match(fonte('cartoes.js'), /secaoGrupo\(g, agora, !fechados\.has\(chaveGrupo\(g\)\), \(t\) => cartaoGrande\(/);
});

// ---- parte B1: os Ajustes com "onde estou" e o "Saiba mais" (US 025.4, D24 e D26) ----

/** Um snapshot mínimo para desenhar os Ajustes inteiros (`htmlDosAjustes`). */
const SNAP_AJUSTES = {
  idioma: 'pt-BR',
  dia_inicio: 0,
  leitura_app: null,
  contas: [],
  espacos: [{ id: 1, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivado: false }],
  grupos: [],
  atividades: [{ id: 1, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivada: false }],
  config: {
    idioma: 'pt-BR', tema: 'sistema', dock_modo: 'sempre', dock_botoes: 'um', dock_situacao: true, dock_espaco: 'timer',
    espera_dock_min: 30, espera_app_min: 0, pausado_dock_min: 10, ao_fechar: 'perguntar', ao_minimizar: 'perguntar',
    programas_claude: ['claude'], pastas_ignoradas: [], zerar_na_virada: false, uso_s: 180, inatividade_s: 600, sessao_parada_s: 600,
    arredondamento_min: 5, conversa_nova: 'confirmar', painel_linha: true, total_topo: 'os_dois', atualizar_auto: true, contar_copia: true,
    modo_dev: false, dicas_ligadas: true, varios_play: false, parar_play_claude: false, religar_hooks: false,
  },
};

/** `f()` no idioma `id`, e de volta ao português. */
function noIdioma(id, f) {
  definirIdioma(id);
  try {
    return f();
  } finally {
    definirIdioma('pt-BR');
  }
}

/**
 * Os Ajustes inteiros e as ajudas que só aparecem às vezes: o "Ao minimizar" com o dock só nas
 * perguntas, o "Apagar o perfil de teste", a leitura do app falhando e o WSL com uma distro.
 */
const ajustesCompletos = () =>
  [
    ajustes.htmlDosAjustes(SNAP_AJUSTES),
    ajustes.campoAoMinimizar('perguntar', 'perguntas'),
    ajustes.htmlApagarPerfil(true),
    ajustes.htmlLeituraApp({ estado: 'falhando', desde: 9 * H }, 0),
    ajustes.htmlWsl([{ nome: 'Ubuntu', estado: 'ligada' }], true),
  ].join('\n');

/**
 * As ajudas dos Ajustes com mais de uma frase ou mais de ~120 letras em português, como eram até a
 * parte A (pt, en). Nenhuma palavra delas pode se perder. As de até `CURTA` letras (pt) ficam
 * inteiras à vista; as outras são as longas, com o "Saiba mais".
 */
const AJUDAS_DE_HOJE = {
  idiomaDica: ['Vale na hora, em todas as janelas. Os nomes que você deu (timers, grupos, espaços, atividades) ficam como estão.', 'Applies right away, in every window. The names you gave (timers, groups, spaces, activities) stay as they are.'],
  esperaSecaoDica: ['Quanto tempo o "esperando você" fica à vista depois que o Claude termina (ou "segundo plano", com uma tarefa ainda rodando), com o ▶ e o ■ no dock recolhido, e quanto tempo o timer pausado fica no dock recolhido, com o ▶ para retomar. Só a tela muda: a contagem do tempo segue igual.', 'How long “waiting for you” stays visible after Claude finishes (or “background”, with a task still running), with ▶ and ■ on the collapsed dock, and how long a paused timer stays on the collapsed dock, with ▶ to resume. Only the screen changes: time counting stays the same.'],
  temposSecaoDica: ['Modo desenvolvedor. A inatividade vai de 1 a 30 min; os outros, de 1 min a 24 h.', 'Developer mode. Inactivity goes from 1 to 30 min; the others, from 1 min to 24 h.'],
  atividadesSecaoDica: ['O tipo de cada hora de um timer. O Claude trabalhando, a leitura e o ▶ usam a atividade padrão do timer (no editar, em "Mais opções"); o botão de reunião, ao lado do ▶, conta como Reunião. Arquivar a Reunião tira esse botão dos timers.', 'The kind of each hour of a timer. Claude working, reading and ▶ use the timer’s default activity (in the editor, under “More options”); the meeting button, next to ▶, counts as Meeting. Archiving Meeting removes that button from the timers.'],
  arquivadosDica: ['Saem das listas e não contam tempo novo. As horas ficam no histórico.', 'They leave the lists and count no new time. The hours stay in the history.'],
  backupsSecaoDica: ['Uma cópia do banco na primeira abertura de cada dia e a cada 6 h com o app aberto. Ficam as 14 mais recentes.', 'A copy of the database on the first launch of each day and every 6 h with the app open. The 14 most recent are kept.'],
  mostrarLinhaNoPainelDica: ['A linha de hoje, por timer, no fim do Painel. A tela “Linha do tempo” fica como está.', 'Today’s timeline, per timer, at the end of the Dashboard. The “Timeline” screen stays as it is.'],
  dockSituacaoDica: ['Claude trabalhando, você lendo (ou escrevendo na sessão) ou esperando você. Uma sessão que terminou aparece como lembrete, mesmo com o timer parado, pelo tempo de "Esperando você".', 'Claude working, you reading (or writing in the session) or waiting for you. A session that finished shows as a reminder, even with the timer stopped, for the “Waiting for you” time.'],
  zerarNaViradaDica: ['No corte do dia, todos os timers voltam a 0:00. Desligado, cada timer só volta a 0:00 pelo ↺ Zerar (ou pelo "Zerar todos", no topo). O total do dia e o relatório seguem por dia de qualquer jeito.', 'At the day cutoff, every timer goes back to 0:00. Off, each timer only goes back to 0:00 with ↺ Reset (or “Reset all”, at the top). The day total and the report go by day either way.'],
  variosPlayDica: ['Desligado (o padrão), o ▶ num timer pausa o ▶ dos outros, para nenhum ▶ esquecido contar em dobro. O Claude e a sua leitura seguem contando em cada timer.', 'Off (the default), ▶ on one timer pauses the ▶ on the others, so a forgotten ▶ never counts twice. Claude and your reading keep counting on each timer.'],
  playParaComClaudeDica: ['Só no timer da sessão, e não na reunião. Desligado (o padrão), o ▶ é seu: para no ⏸, no ■ ou depois do tempo sem mouse e teclado.', 'Only on the session’s timer, and not for meetings. Off (the default), the ▶ is yours: it stops with ⏸, ■ or after the time without mouse and keyboard.'],
  dockTelaCheiaDica: ['Com um jogo ou um vídeo em tela cheia no monitor dele, o dock some e volta na saída. Uma pergunta que nasce nessa hora espera a saída. Com o jogo em outro monitor, o dock continua à vista.', 'With a full-screen game or video on its monitor, the dock hides and comes back when you leave. A question that comes up meanwhile waits until you leave. With the game on another monitor, the dock stays in view.'],
  religarHooksDica: ['Quando outro programa tirar os hooks do Chronn do settings.json do Windows ou de uma distro ligada, o Chronn os liga de novo em alguns segundos e avisa no dock.', 'When another program removes Chronn’s hooks from the settings.json in Windows or in a connected distro, Chronn puts them back within a few seconds and tells you in the dock.'],
  atualizarAutoDica: ['Uma vez por dia, ao abrir o app. A busca e a contagem abaixo são o único uso da internet do Chronn.', 'Once a day, when the app opens. This check and the count below are the only things Chronn uses the internet for.'],
  contarCopiaDica: ['Uma vez por semana e a cada versão nova, o Chronn baixa do GitHub um arquivo vazio. O número de downloads diz quantas cópias estão em uso; nada identifica você nem esta cópia. Só com a busca automática ligada.', 'Once a week and on each new version, Chronn downloads an empty file from GitHub. The download count tells how many copies are in use; nothing identifies you or this copy. Only with automatic update checks on.'],
  modoDevDica: ['Mostra a seção Tempos. Ao desligar, os tempos voltam aos padrões.', 'Shows the Times section. Turning it off sets the times back to the defaults.'],
  aoMinimizarDica: ['Bandeja: como fechar, a janela sai da memória. Abrir o dock: minimiza e mostra o dock. Barra de tarefas: só minimiza.', 'Tray: like closing, the window leaves memory. Open the dock: minimizes and shows the dock. Taskbar: just minimizes.'],
  aoMinimizarDicaEscondido: ['Bandeja: como fechar, a janela sai da memória. Dock (escondido): com o dock só nas perguntas, só minimiza. Barra de tarefas: só minimiza.', 'Tray: like closing, the window leaves memory. Dock (hidden): with the dock only for questions, it just minimizes. Taskbar: just minimizes.'],
  conversaNovaDica: ['Confirmar sempre: a sessão já conta no timer da regra e o dock pergunta se está certo (Certo, Outro timer…, + Novo timer…); sem resposta, fica na regra. Usar a regra direto: só o aviso "Ligada a … pela pasta". Uma sessão continuada (o mesmo nome, na mesma pasta) segue o timer da anterior sem perguntar.', 'Always confirm: the session already counts in the rule’s timer and the dock asks if that’s right (OK, Another timer…, + New timer…); with no answer, it stays on the rule. Use the rule directly: only the notice “Linked to … by folder”. A continued session (same name, same folder) follows the previous one’s timer without asking.'],
  dockEspacoDica: ['Só o timer: um ponto na cor do timer, e o espaço na dica dele. Espaço em texto: o nome do espaço em cima do nome do timer. Cor do espaço: o ponto na cor do espaço. Só faz diferença com 2 ou mais espaços; com um só, as três ficam iguais a "Só o timer". O dock expandido não muda.', 'Timer only: one dot in the timer’s color, with the space in its tooltip. Space as text: the space name above the timer name. Space color: the dot in the space’s color. Only matters with 2 or more spaces; with just one, all three look like “Timer only”. The expanded dock doesn’t change.'],
  dockModoDica: ['Só quando houver uma pergunta: o dock fica escondido e aparece sozinho com uma pergunta (sessão nova do Claude, programa ou site novo, volta depois de um tempo sem mexer no PC, app fechado), sem tirar o foco do que você está fazendo; respondida, ele some de novo. As perguntas aparecem também na janela principal. Para ver o dock a qualquer hora: "Mostrar o dock agora", no ícone da bandeja.', 'Only when there’s a question: the dock stays hidden and shows up on its own with a question (a new Claude session, a new program or site, coming back after a while away from the PC, the app was closed), without taking focus from what you’re doing; once answered, it hides again. Questions also show in the main window. To see the dock at any time: “Show the dock now”, on the tray icon.'],
  totalTopoDica: ['Vale no topo, nos espaços e nos grupos. A soma é o que você lança; o tempo real conta uma vez só a hora em que dois timers (ou duas atividades) rodaram juntos. Com “Os dois”, o tempo real aparece ao lado quando é diferente.', 'Applies to the top, the spaces and the groups. The sum is what you log; real time counts only once the time when two timers (or two activities) ran together. With “Both”, real time shows next to it when it’s different.'],
  programasClaudeDica: ['Um por linha, o nome do programa sem “.exe”. A leitura só conta com um deles em uso.', 'One per line, the program name without “.exe”. Reading only counts with one of them in use.'],
  dicaPastas: ['Uma por linha. Sessões do Claude nestas pastas (e subpastas) ficam de fora: o hook nem registra.', 'One per line. Claude sessions in these folders (and subfolders) are left out: the hook doesn’t even record them.'],
  ajudaDica: ['"Como começar" leva um minuto pelo essencial: os cartões, o Claude contando, as pastas e o dock. O tour completo passa por todas as partes da janela. Em cada tela, o ? do topo explica o que ela mostra.', '“Getting started” takes a minute through the essentials: the cards, Claude counting, the folders and the dock. The full tour goes through every part of the window. On each screen, the ? at the top explains what it shows.'],
  apagarPerfilTesteDica: ['Perfil de teste: fecha o app de teste e apaga a pasta dele (os dados, a config e o Claude Code simulado). O perfil de uso não muda.', 'Test profile: closes the test app and deletes its folder (the data, the settings and the simulated Claude Code). Your regular profile doesn’t change.'],
  leituraAppDica: ['O Chronn não está vendo a sessão aberta no app do Claude, e a leitura dele não conta. Os números ficam em diagnostico-leitura.json, na pasta de dados do Chronn, sem títulos nem textos.', 'Chronn can’t see the open session in the Claude app, so reading there isn’t counted. The numbers are in diagnostico-leitura.json, in Chronn’s data folder, with no titles or text.'],
  wslAjuda: ['O Chronn lê a fila da distro pelo Windows. Nada no Linux precisa rodar programas do Windows. Com a distro parada, os últimos eventos esperam na fila até ela rodar de novo.', 'Chronn reads the distro’s queue from Windows. Nothing in Linux needs to run Windows programs. With the distro stopped, the last events wait in its queue until it runs again.'],
  espacosDica: ['Um espaço junta grupos, como Trabalho e Pessoal. Com dois ou mais, o Painel, os Cartões e a Linha do tempo ganham abas.', 'A space gathers groups, like Work and Personal. With two or more, the Dashboard, Cards and Timeline get tabs.'],
};
/**
 * Uma ajuda é longa acima de uns 120 letras em português (a decisão da revisão da B1): na prática,
 * acima de 140, no vão entre as de 137 e as de 154 (nenhuma ajuda fica entre elas). Assim, o "O
 * perfil de uso não muda." (131) fica à vista, e as duas formas do "Ao minimizar" (117 e 137) ficam
 * iguais. O inglês sai mais comprido: o mesmo corte, à vista, vai a 160.
 */
const CURTA = { 'pt-BR': 140, en: 160 };
/** As dicas dos tempos (modo desenvolvedor), uma por campo (pt, en): curtas, inteiras à vista. */
const TEMPOS_DE_HOJE = [
  ['A leitura da sessão aberta no Claude só conta se houve mouse ou teclado neste tempo. Padrão: 3 min.', 'Reading the session open in Claude only counts if there was mouse or keyboard within this time. Default: 3 min.'],
  ['Sem mouse e teclado por este tempo, o ▶ pausa. Padrão: 10 min.', 'With no mouse or keyboard for this long, the ▶ pauses. Default: 10 min.'],
  ['Claude trabalhando sem nenhum evento por este tempo vira parada. Padrão: 10 min.', 'Claude working with no event for this long is marked as stopped. Default: 10 min.'],
];
/**
 * Nas longas em que a primeira frase de hoje não se sustenta sozinha (ou passa de ~120 letras), a
 * frase à vista é nova, e o texto inteiro de hoje vai para o "Saiba mais" (pt, en).
 */
const FRASES_NOVAS = {
  esperaSecaoDica: ['Quanto tempo cada lembrete fica à vista; o tempo contado não muda.', 'How long each reminder stays visible; the counted time doesn’t change.'],
  religarHooksDica: ['Se outro programa tirar os hooks, o Chronn os liga de novo e avisa no dock.', 'If another program removes the hooks, Chronn puts them back and tells you in the dock.'],
  conversaNovaDica: ['Nos dois casos, a sessão conta no timer da regra; o que muda é se o dock pergunta.', 'Either way, the session counts on the rule’s timer; what changes is whether the dock asks.'],
  dockEspacoDica: ['Só faz diferença com 2 ou mais espaços; o dock expandido não muda.', 'Only matters with 2 or more spaces; the expanded dock doesn’t change.'],
  dockModoDica: ['Sempre, ou só quando houver uma pergunta.', 'Always, or only when there’s a question.'],
};
/** As frases de um texto (o fim em ".", "!" ou "?"; o "…" não fecha frase). */
const nFrases = (t) => Math.max(1, (t.match(/[.!?](?=\s|$)/g) ?? []).length);
/** O valor de uma chave de texto (as que levam o nome do app são funções). */
const valor = (d, k) => (typeof d[k] === 'function' ? d[k]('Chronn') : d[k]);
/** O fim do "Saiba mais" desenhado com o resto `mais`, como sai na tela. */
const detalhe = (mais) => `<div class="mais-corpo"><p>${mais}</p></div></details>`;
/** As longas (pt): as de mais de `CURTA` letras. */
const ehLonga = (k) => AJUDAS_DE_HOJE[k][0].length > CURTA['pt-BR'];
/** As ajudas à vista (fora do "Saiba mais"): a de cada seção, a das caixas e a dos campos. */
const ajudasAVista = (h) =>
  [...h.replace(/<details class="mais aj-mais"[\s\S]*?<\/details>/g, '').matchAll(/<p(?: id="[^"]*")? class="aj-dica">([^<]*)<\/p>|<small(?: id="[^"]*")?(?: class="aj-dica")?(?: role="note")?>([^<]*)<\/small>/g)]
    .map((m) => m[1] ?? m[2])
    .filter(Boolean);

test('spec 025 (D26): cada ajuda longa vira duas chaves (a frase e o resto) e cada curta fica inteira, nos dois idiomas, sem perder palavra', () => {
  // as longas são estas 15 (as de mais de 140 letras em pt)
  assert.deepEqual(Object.keys(AJUDAS_DE_HOJE).filter(ehLonga).sort(), [
    'ajudaDica', 'atividadesSecaoDica', 'contarCopiaDica', 'conversaNovaDica', 'dockEspacoDica', 'dockModoDica', 'dockSituacaoDica', 'dockTelaCheiaDica',
    'esperaSecaoDica', 'leituraAppDica', 'religarHooksDica', 'totalTopoDica', 'variosPlayDica', 'wslAjuda', 'zerarNaViradaDica',
  ]);
  for (const [i, [id, d]] of [['pt-BR', DICIONARIOS['pt-BR']], ['en', DICIONARIOS.en]].entries()) {
    assert.equal(d.saibaMais, ['Saiba mais', 'Learn more'][i]);
    for (const [k, hoje] of Object.entries(AJUDAS_DE_HOJE)) {
      const frase = valor(d, k);
      if (!ehLonga(k)) {
        // a curta (até ~120 letras, mesmo com duas frases) fica inteira, sem o resto à parte
        assert.equal(frase, hoje[i], `${id}.${k}`);
        assert.equal(d[`${k}Mais`], undefined, `${id}.${k}Mais`);
        continue;
      }
      const mais = valor(d, `${k}Mais`);
      assert.equal(typeof mais, 'string', `${id}.${k}Mais`);
      assert.equal(nFrases(frase), 1, `${id}.${k}: uma frase só (${frase})`);
      assert.ok(frase.length <= 120, `${id}.${k}: ${frase.length} letras`);
      if (FRASES_NOVAS[k]) {
        // a frase nova diz o essencial, e o texto inteiro de hoje fica no "Saiba mais"
        assert.equal(frase, FRASES_NOVAS[k][i], `${id}.${k}`);
        assert.equal(mais, hoje[i], `${id}.${k}Mais`);
      } else {
        // a primeira frase de hoje fica à vista, e o resto no "Saiba mais"
        assert.equal(`${frase} ${mais}`, hoje[i], `${id}.${k}`);
      }
    }
    // os tempos (modo desenvolvedor): curtos, a dica inteira na 3ª posição, como antes (o "Padrão: N min." à vista)
    for (const [n, hoje] of TEMPOS_DE_HOJE.entries()) {
      assert.equal(d.tempos[n][2], hoje[i], `${id}.tempos[${n}]`);
      assert.equal(d.tempos[n].length, 4, `${id}.tempos[${n}]`);
    }
  }
});

test('spec 025 (D26): nos Ajustes, cada ajuda longa é a frase à vista e o <details class="mais"> "Saiba mais" com o resto, fora do <label>; as curtas, inteiras', () => {
  for (const id of ['pt-BR', 'en']) {
    noIdioma(id, () => {
      const h = ajustesCompletos();
      const d = DICIONARIOS[id];
      const longas = Object.keys(AJUDAS_DE_HOJE).filter(ehLonga);
      const blocos = h.split('<div class="aj-com-mais">').slice(1);
      assert.equal(blocos.length, longas.length, `${id}: um "Saiba mais" por ajuda longa`);
      for (const k of longas) {
        const [frase, mais] = [valor(d, k), valor(d, `${k}Mais`)];
        // a frase e, depois dela, no mesmo bloco, o "Saiba mais" com o resto
        const ok = blocos.some((b) => b.includes(frase) && b.indexOf(frase) < b.indexOf(detalhe(mais)));
        assert.ok(ok, `${id}: ${k}, a frase (${frase}) e o "Saiba mais" com o resto (${mais})`);
      }
      // as curtas, inteiras à vista (os tempos aparecem com o modo desenvolvedor: a seção está no HTML)
      const vistas = ajudasAVista(h);
      for (const k of Object.keys(AJUDAS_DE_HOJE).filter((k) => !ehLonga(k))) {
        assert.ok(vistas.includes(valor(d, k)), `${id}: ${k} inteira à vista`);
      }
      for (const [, , dica] of d.tempos) assert.ok(vistas.includes(dica), `${id}: ${dica}`);
      // o resumo nunca fica dentro de um <label>: o clique nele não marca a caixa
      assert.doesNotMatch(h, /<label[^>]*>(?:(?!<\/label>)[\s\S])*<details/);
      // e nenhuma ajuda à vista passa de ~120 letras (o corte das curtas)
      assert.ok(vistas.length >= 30, `${id}: ${vistas.length} ajudas à vista`);
      for (const t of vistas) assert.ok(t.length <= CURTA[id], `${id}: ${t.length} letras: ${t}`);
      // cada resumo diz de que ajuda é: o aria-describedby aponta para a frase, com ids únicos
      const resumos = [...h.matchAll(/<details class="mais aj-mais" data-mais="([^"]+)"><summary aria-describedby="([^"]+)">([^<]*)<\/summary>/g)];
      assert.equal(resumos.length, longas.length, `${id}: os resumos com aria-describedby`);
      const ids = resumos.map((m) => m[2]);
      assert.equal(new Set(ids).size, ids.length, `${id}: ids únicos`);
      assert.equal(new Set(resumos.map((m) => m[1])).size, resumos.length, `${id}: data-mais únicos`);
      for (const [, chave, alvo, texto] of resumos) {
        assert.equal(texto, d.saibaMais);
        assert.equal(alvo, `aj-mais-${chave}`);
        assert.equal(h.match(new RegExp(`id="${alvo}"`, 'g'))?.length, 1, `${id}: um só elemento com o id ${alvo}`);
        const frase = h.match(new RegExp(`<(?:small|p) id="${alvo}"[^>]*>([^<]*)<`))?.[1];
        assert.ok(longas.some((k) => valor(d, k) === frase), `${id}: ${alvo} aponta para a frase (${frase})`);
      }
    });
  }
  // sem resto, só a parte à vista (nada em volta)
  assert.equal(componentes.comSaibaMais('<small>x</small>', '', 'x'), '<small>x</small>');
  // o diálogo de conectar fica como está: a ajuda inteira das pastas e do WSL, sem "Saiba mais"
  const previa = ajustes.corpoPrevia('x', 's');
  assert.ok(previa.includes(`<small>${AJUDAS_DE_HOJE.dicaPastas[0]}</small>`));
  assert.doesNotMatch(previa, /aj-mais/);
  const wslDialogo = ajustes.htmlWsl([{ nome: 'Ubuntu', estado: 'ligada' }]);
  assert.ok(wslDialogo.includes(`<small class="aj-dica">${AJUDAS_DE_HOJE.wslAjuda[0]}</small>`));
  assert.doesNotMatch(wslDialogo, /aj-mais/);
  // no diálogo, o WSL chega sem o "Saiba mais"; nos Ajustes, com
  const f = fonte('ajustes.js');
  assert.match(f, /if \(lugar\) lugar\.innerHTML = htmlWsl\(wsl\);/);
  assert.match(f, /<div data-bloco="wsl">\$\{htmlWsl\(dados\.wsl, true\)\}<\/div>/);
  assert.match(f, /redesenharBloco\(b, htmlWsl\(wsl, true\)\)/);
});

test('spec 025: a dica do Arredondamento diz que só vai valer quando o Chronn lançar o dia (pt e en)', () => {
  assert.equal(DICIONARIOS['pt-BR'].arredondamentoDica, 'Vai valer quando o Chronn lançar o dia.');
  assert.equal(DICIONARIOS.en.arredondamentoDica, 'Takes effect once Chronn logs the day.');
  // a seção fica, com a dica nova embaixo do título
  assert.match(ajustes.htmlDosAjustes(SNAP_AJUSTES), /<h3 id="aj-arredondamento-t">Arredondamento<\/h3><p class="aj-dica">Vai valer quando o Chronn lançar o dia\.<\/p>/);
  for (const d of Object.values(DICIONARIOS)) assert.doesNotMatch(JSON.stringify(d.arredondamentoDica), /Usado ao lançar|Used when logging/);
});

test('spec 025 (D24): a seção atual é a última cujo título passou do terço de cima; sem rolagem, a primeira; no fim, a última; as escondidas não contam; o clique vale na hora', () => {
  const titulos = [
    { id: 'idioma', topo: 16 },
    { id: 'aparencia', topo: 260 },
    { id: 'painel', topo: 400 },
    { id: 'dock', topo: 700 },
    { id: 'tempos', topo: 1000, escondida: true },
    { id: 'sobre', topo: 1100 },
  ];
  // uma área de 600 px: o terço de cima vai até 200 px abaixo da rolagem
  const atual = (rolagem, extra = {}) => ajustes.secaoAtual({ titulos, rolagem, altura: 600, total: 2000, ...extra });
  // no topo
  assert.equal(atual(0), 'idioma');
  assert.equal(atual(59), 'idioma');
  assert.equal(atual(60), 'aparencia');
  // sem rolagem nenhuma, a primeira, mesmo com a segunda seção curta e o título dela já no terço
  // de cima (o Idioma tem pouca coisa: a Aparência começa a uns 150 px)
  const curta = [{ id: 'idioma', topo: 16 }, { id: 'aparencia', topo: 150 }, ...titulos.slice(2)];
  assert.equal(ajustes.secaoAtual({ titulos: curta, rolagem: 0, altura: 600, total: 2000 }), 'idioma');
  assert.equal(ajustes.secaoAtual({ titulos: curta, rolagem: 1, altura: 600, total: 2000 }), 'aparencia');
  // no meio
  assert.equal(atual(499), 'painel');
  assert.equal(atual(500), 'dock');
  // a seção escondida não conta: a anterior continua até a seguinte passar do terço
  assert.equal(atual(850), 'dock');
  assert.equal(atual(900), 'sobre');
  // rolada até o fim: a última (a escondida nunca)
  assert.equal(atual(1400), 'sobre');
  assert.equal(ajustes.secaoAtual({ titulos: [...titulos.slice(0, 4), { id: 'sobre', topo: 1100, escondida: true }], rolagem: 1400, altura: 600, total: 2000 }), 'dock');
  assert.equal(atual(100, { total: 700 }), 'sobre', 'o fim com pouco para rolar');
  // sem nada para rolar (scrollTop 0), a primeira
  assert.equal(atual(0, { total: 600 }), 'idioma');
  // o item clicado fica marcado enquanto a rolagem suave anda, menos se a seção estiver escondida
  assert.equal(atual(0, { clicada: 'dock' }), 'dock');
  assert.equal(atual(320, { clicada: 'dock' }), 'dock');
  assert.equal(atual(0, { clicada: 'tempos' }), 'idioma');
  assert.equal(ajustes.secaoAtual({ titulos: [], rolagem: 0, altura: 600, total: 600 }), null);
});

test('spec 025 (D24): um aria-current="true" só, na navegação dos Ajustes', () => {
  // ao desenhar, na primeira seção
  const h = ajustes.htmlDosAjustes(SNAP_AJUSTES);
  const nav = h.slice(h.indexOf('<nav class="aj-nav"'), h.indexOf('</nav>'));
  assert.equal(nav.match(/aria-current/g)?.length, 1);
  assert.match(nav, /<a href="#aj-idioma" data-aj="ir" data-id="idioma" aria-current="true">/);
  // ao marcar outra, a de antes perde a marca
  const link = (id, marcado = false) => {
    const at = new Map(marcado ? [['aria-current', 'true']] : []);
    return { dataset: { id }, getAttribute: (k) => at.get(k) ?? null, hasAttribute: (k) => at.has(k), setAttribute: (k, v) => at.set(k, String(v)), removeAttribute: (k) => at.delete(k) };
  };
  const links = [link('idioma', true), link('aparencia'), link('dock'), link('sobre')];
  const marcados = () => links.filter((a) => a.hasAttribute('aria-current')).map((a) => `${a.dataset.id}=${a.getAttribute('aria-current')}`);
  ajustes.marcarNaNav(links, 'dock');
  assert.deepEqual(marcados(), ['dock=true']);
  ajustes.marcarNaNav(links, 'sobre');
  assert.deepEqual(marcados(), ['sobre=true']);
  ajustes.marcarNaNav(links, null);
  assert.deepEqual(marcados(), []);
});

test('spec 025 (D24): o ajustes.js liga o "onde estou" à rolagem (um por quadro) e ao clique, e desliga ao sair', () => {
  const f = fonte('ajustes.js');
  // a rolagem do corpo, passiva, com a conta num quadro só
  assert.match(f, /corpo\.addEventListener\('scroll', aoRolar, \{ passive: true \}\);/);
  assert.match(f, /if \(!estado\.quadro\) estado\.quadro = requestAnimationFrame\(medir\);/);
  // fora dos Ajustes (ou remontados), desliga: tira o ouvinte e o quadro pedido
  assert.match(f, /corpo\.removeEventListener\('scroll', aoRolar\);/);
  assert.match(f, /cancelAnimationFrame\(estado\.quadro\);/);
  assert.match(f, /if \(raiz !== el \|\| el\.hidden \|\| !corpo\.isConnected\) return vigia\.desligar\(\);/);
  assert.match(f, /export async function montarAjustes\(el, opcoes\) \{\s*largarOndeEstou\(\);/);
  // o clique marca o item na hora, antes da rolagem suave; a abertura numa seção (o irPara do
  // painel.js) marca do mesmo jeito, sem a rolagem suave
  assert.match(f, /export function irParaSecao\(id, suave = false\) \{\s*const sec = raiz\?\.querySelector\(`#aj-\$\{id\}`\);\s*if \(!sec\) return;\s*ondeEstou\?\.clicar\(id\);\s*sec\.scrollIntoView\(\{ block: 'start', \.\.\.\(suave \? \{ behavior: 'smooth' \} : \{\}\) \}\);/);
  assert.match(f, /case 'ir': \{\s*ev\.preventDefault\(\);\s*(?:\/\/[^\n]*\n\s*)?irParaSecao\(alvo\.dataset\.id, true\);/);
  const p = fonte('painel.js');
  assert.match(p, /const irPara = \(\) => secao && irParaSecao\(secao\);/);
  assert.match(p, /import \{[^}]*\birParaSecao\b[^}]*\} from '\.\/ajustes\.js';/);
  // e a marca do clique só sai quando a pessoa mexe na rolagem (roda, toque, teclado ou foco)
  assert.match(f, /for \(const tipo of \['wheel', 'touchstart', 'pointerdown', 'keydown', 'focusin'\]\) corpo\.addEventListener\(tipo, soltar, \{ passive: true \}\);/);
  // a seção Tempos que aparece ou some refaz a conta
  assert.match(f, /function mostrarTempos\(ligado\) \{[^}]*ondeEstou\?\.medir\(\);\n\}/);
});

test('spec 025 (D24 e D26): o item marcado e o "Saiba mais" no desenho do mockup, só com tokens', () => {
  // o .aj nav a[aria-current] do mockup
  assert.match(regra('ajustes.css', '.aj-nav a[aria-current="true"]'), /^ background: var\(--pn2\); color: var\(--tx\); font-weight: 650; $/);
  // a ajuda à vista no --tx3 (o .aj-l p do mockup), no tamanho de hoje
  assert.match(regra('ajustes.css', '.aj-dica'), /font-size: var\(--f-12\); color: var\(--tx3\);/);
  assert.match(regra('ajustes.css', '.aj .campo > small, .aj .chk > span > small, .aj-com-mais > small'), /color: var\(--tx3\);/);
  // a caixa apagada e o modo desenvolvedor: o rótulo e a ajuda num tom só, o --tx3 (nunca o --mu
  // de 12 px, nem na mensagem de erro "Não deu para ler o estado atual.")
  assert.match(regra('ajustes.css', '.aj .chk:has(input:disabled)'), /^ color: var\(--tx3\); $/);
  assert.match(regra('ajustes.css', '.aj-dev'), /font-size: var\(--f-12\); color: var\(--tx3\);/);
  assert.match(regra('ajustes.css', '.aj-dev small'), /^ font-size: var\(--f-12\); $/);
  assert.doesNotMatch(css('ajustes.css'), /(?:\.chk|\.aj-dev)[^{]*\{[^}]*color: var\(--mu\)/);
  // o "Saiba mais": o details.mais sem a linha em cima, o resumo com 28 px de alvo, o resto como a frase
  assert.match(regra('ajustes.css', '.aj-com-mais'), /display: flex; flex-direction: column;/);
  assert.match(regra('ajustes.css', 'details.mais.aj-mais'), /border-top: 0; padding-top: 0;/);
  assert.match(regra('ajustes.css', 'details.mais.aj-mais > summary'), /min-height: 1\.75rem;/);
  assert.match(regra('ajustes.css', 'details.mais.aj-mais > summary'), /font-size: var\(--f-12\);/);
  assert.match(regra('ajustes.css', '.aj-mais .mais-corpo p'), /font-size: var\(--f-12\); color: var\(--tx3\);/);
  // embaixo de uma caixa, alinhado ao texto dela (depois do quadradinho e do vão): o lado da caixa
  // é um token só, o --chk, do tema.css ao .chk input do dialogo.css
  assert.match(regra('ajustes.css', '.aj-com-mais > .chk + .aj-mais'), /margin-left: calc\(var\(--chk\) \+ var\(--e-2\)\);/);
  assert.match(css('tema.css'), /\n  --chk: 15px;\n/);
  assert.match(regra('dialogo.css', '.chk input'), /width: var\(--chk\); height: var\(--chk\);/);
  assert.doesNotMatch(css('ajustes.css'), /15px/);
  // a regra que não casava com mais nada saiu
  assert.doesNotMatch(css('ajustes.css'), /\[data-bloco="grupos"\] h4 \+ \.aj-dica/);
});

/**
 * Um bloco falso, como o `[data-bloco="leitura-app"]`: o `innerHTML` lido traz o `open=""` dos
 * "Saiba mais" abertos (como o navegador faz), e o escrito fecha todos e tira o foco (o elemento
 * focado some).
 */
function blocoFalso() {
  const b = {
    html: '',
    trocas: 0,
    abertos: new Set(),
    ownerDocument: { activeElement: null },
    get innerHTML() {
      return [...b.abertos].reduce((h, k) => h.replace(`data-mais="${k}">`, `data-mais="${k}" open="">`), b.html);
    },
    set innerHTML(v) {
      b.html = v;
      b.trocas++;
      b.abertos = new Set();
      b.ownerDocument.activeElement = null;
    },
    detalhes() {
      return [...b.html.matchAll(/data-mais="([^"]+)"/g)].map(([, k]) => ({
        dataset: { mais: k },
        get open() {
          return b.abertos.has(k);
        },
        set open(v) {
          if (v) b.abertos.add(k);
          else b.abertos.delete(k);
        },
      }));
    },
    querySelectorAll(sel) {
      if (sel === 'details[data-mais][open]') return b.detalhes().filter((d) => d.open);
      if (sel === 'details[data-mais]') return b.detalhes();
      return [];
    },
    querySelector(sel) {
      const k = sel.match(/^details\[data-mais="([^"]+)"\] > summary$/)?.[1];
      return k && b.html.includes(`data-mais="${k}"`) ? b.resumo(k) : null;
    },
    contains: (el) => el?.bloco === b,
    resumo: (k) => ({
      bloco: b,
      mais: k,
      matches: (s) => s === 'details[data-mais] > summary',
      parentElement: { dataset: { mais: k } },
      focus() {
        b.ownerDocument.activeElement = this;
      },
    }),
  };
  return b;
}

test('spec 025 (revisão da B1): a leitura do app e o WSL se redesenham sem fechar o "Saiba mais" nem derrubar o foco do teclado', () => {
  const falhando = (desde) => ajustes.htmlLeituraApp({ estado: 'falhando', desde }, 0);
  const b = blocoFalso();
  assert.equal(ajustes.redesenharBloco(b, falhando(9 * H)), true);
  assert.equal(b.trocas, 1);
  // a pessoa abre o "Saiba mais" pelo teclado: o innerHTML passa a trazer o open=""
  b.querySelectorAll('details[data-mais]')[0].open = true;
  b.resumo('leitura_app').focus();
  assert.match(b.innerHTML, /data-mais="leitura_app" open="">/);
  // o snapshot seguinte, com o mesmo HTML: nada se redesenha
  assert.equal(ajustes.redesenharBloco(b, falhando(9 * H)), false);
  assert.equal(b.trocas, 1);
  // o HTML mudou (outro "desde"): redesenha, e o "Saiba mais" continua aberto, com o foco no resumo
  assert.equal(ajustes.redesenharBloco(b, falhando(10 * H)), true);
  assert.equal(b.trocas, 2);
  assert.equal(b.querySelectorAll('details[data-mais][open]').length, 1);
  assert.equal(b.ownerDocument.activeElement?.mais, 'leitura_app');
  // a leitura voltou: o "Saiba mais" sai, e nada quebra
  assert.equal(ajustes.redesenharBloco(b, ajustes.htmlLeituraApp({ estado: 'ok' }, 0)), true);
  assert.equal(b.querySelectorAll('details[data-mais]').length, 0);
  // os blocos que se redesenham sozinhos comparam com o último desenho, não com o innerHTML
  const f = fonte('ajustes.js');
  assert.match(f, /function desenharLeituraApp\(\) \{[^}]*redesenharBloco\(b, htmlLeituraApp\(snap\.leitura_app, snap\.dia_inicio\)\);\n\}/);
  assert.match(f, /async function atualizarWsl\(\) \{[^}]*if \(b\) redesenharBloco\(b, htmlWsl\(wsl, true\)\);\n\}/);
  // os grupos (com o "Saiba mais" dos espaços) trocam levando o que estava aberto
  assert.match(f, /if \(novo !== gruposDesenhados\) \{\s*trocarHtml\(b, novo\);/);
  // e nenhum bloco com "Saiba mais" compara com o innerHTML
  for (const nome of ['desenharLeituraApp', 'atualizarWsl', 'desenharGrupos']) {
    const corpo = f.slice(f.indexOf(`function ${nome}()`), f.indexOf('\n}\n', f.indexOf(`function ${nome}()`)));
    assert.doesNotMatch(corpo, /b\.innerHTML/, nome);
  }
});

// ---- parte B2: o carregamento com sinal e os estados vazios (US 025.5 e 025.6, D36 e D37) ----

/**
 * Um botão falso, com o que o `ocupar` lê e escreve: o rótulo (innerHTML), o desligado, os
 * atributos, a largura e se ele está na tela.
 */
function botaoFalso(html = 'Salvar', largura = 72) {
  const attrs = new Map();
  return {
    innerHTML: html,
    disabled: false,
    isConnected: true,
    offsetWidth: largura,
    style: { minWidth: '' },
    getAttribute: (k) => attrs.get(k) ?? null,
    setAttribute: (k, v) => void attrs.set(k, String(v)),
    removeAttribute: (k) => void attrs.delete(k),
  };
}
const GIRO = '<span class="giro" aria-hidden="true"></span>';

test('spec 025 (D36): o botão ocupado desliga na hora, com aria-busy, e só passados 150 ms troca o rótulo pelo texto de espera, com o spinner antes', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  assert.equal(componentes.ESPERA_DO_ROTULO_MS, 150);
  const b = botaoFalso();
  const soltar = componentes.ocupar(b, 'Salvando…');
  assert.equal(b.disabled, true);
  assert.equal(b.getAttribute('aria-busy'), 'true');
  // uma ação rápida não pisca: antes dos 150 ms, o rótulo de antes
  t.mock.timers.tick(149);
  assert.equal(b.innerHTML, 'Salvar');
  t.mock.timers.tick(1);
  assert.equal(b.innerHTML, `${GIRO}Salvando…`);
  // a largura de antes fica como mínima (os vizinhos não pulam)
  assert.equal(b.style.minWidth, '72px');
  soltar();
  assert.deepEqual([b.innerHTML, b.disabled, b.getAttribute('aria-busy'), b.style.minWidth], ['Salvar', false, null, '']);
  // o texto de espera é texto (escapado)
  const c = botaoFalso('Ir');
  componentes.ocupar(c, '<b>');
  t.mock.timers.tick(150);
  assert.equal(c.innerHTML, `${GIRO}&lt;b&gt;`);
  // sem botão (um diálogo sem o enviar), um soltar que não faz nada
  assert.doesNotThrow(componentes.ocupar(null, 'Salvando…'));
});

test('spec 025 (D36): o soltar devolve o botão de antes (no sucesso e no erro, uma vez só), nada faz com o botão fora da tela, e o segundo clique na espera não faz nada', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  // rápido: o soltar antes dos 150 ms, e o rótulo nunca troca
  const rapido = botaoFalso();
  componentes.ocupar(rapido, 'Salvando…')();
  t.mock.timers.tick(500);
  assert.deepEqual([rapido.innerHTML, rapido.disabled, rapido.getAttribute('aria-busy')], ['Salvar', false, null]);
  // o soltar uma segunda vez não mexe no que veio depois
  const b = botaoFalso();
  const soltar = componentes.ocupar(b, 'Salvando…');
  t.mock.timers.tick(150);
  soltar();
  b.innerHTML = 'Outro';
  b.disabled = true;
  soltar();
  assert.deepEqual([b.innerHTML, b.disabled], ['Outro', true]);
  // fora da tela (o diálogo fechou no sucesso, o bloco se redesenhou): nada troca nem volta
  const fora = botaoFalso();
  const soltarFora = componentes.ocupar(fora, 'Salvando…');
  fora.isConnected = false;
  t.mock.timers.tick(150);
  assert.equal(fora.innerHTML, 'Salvar');
  soltarFora();
  assert.deepEqual([fora.disabled, fora.getAttribute('aria-busy')], [true, 'true']);
  // o segundo ocupar no botão que espera (o segundo clique) não faz nada, nem o soltar dele
  const dois = botaoFalso();
  const primeiro = componentes.ocupar(dois, 'Salvando…');
  t.mock.timers.tick(150);
  const segundo = componentes.ocupar(dois, 'Outra coisa…');
  t.mock.timers.tick(150);
  assert.equal(dois.innerHTML, `${GIRO}Salvando…`);
  segundo();
  assert.equal(dois.getAttribute('aria-busy'), 'true');
  primeiro();
  assert.deepEqual([dois.innerHTML, dois.disabled, dois.getAttribute('aria-busy')], ['Salvar', false, null]);
  // o enviar dos diálogos ignora o envio na espera e solta no finally (no sucesso e no erro); os
  // cliques dos Ajustes ignoram o botão desligado
  const ed = fonte('editar.js');
  assert.match(ed, /if \(bt\?\.disabled \|\| enviando\) return;\n    const soltar = ocupar\(bt, aguardando\);/);
  assert.match(ed, /\} finally \{\n      enviando = false;\n      soltar\(\);/);
  assert.doesNotMatch(ed, /\bbt\.disabled = (true|false)/);
  assert.match(fonte('ajustes.js'), /if \(!alvo \|\| alvo\.disabled\) return;/);
});

test('spec 025 (D36): onde o botão ocupado vale: o enviar dos diálogos ("Salvando…"; o Restaurar, "Restaurando…"), o "Ligar" do WSL e o "Fazer backup agora"', () => {
  assert.match(fonte('editar.js'), /\n    aguardando = TEXTOS\.salvando,\n/);
  const aj = fonte('ajustes.js');
  assert.match(aj, /enviar: TEXTOS\.restaurar,\n    aguardando: TEXTOS\.restaurando,/);
  assert.match(aj, /case 'backup-agora': \{\n      const soltar = ocupar\(alvo, TEXTOS\.fazendoBackup\);[^]*?\} finally \{\n        soltar\(\);\n      \}/);
  // o "Ligar" da distro parada: o texto de antes, agora pelo ocupar; solta quando a prévia chega
  assert.match(aj, /const soltar = subir \? ocupar\(alvo, TEXTOS\.wslLigando\) : \(\) => \{\};\n      try \{\n        if \(await ligarDistro\(alvo\.dataset\.distro, subir, soltar\)\) await atualizarWsl\(\);\n      \} finally \{\n        soltar\(\);\n      \}/);
  assert.match(aj, /chamar\('wsl_previa', \{ distro: nome, subir \}\)\n      \.finally\(\(\) => \{\n        subindo\.delete\(nome\);\n        aoResponder\?\.\(\);\n      \}\)/);
  assert.doesNotMatch(aj, /alvo\.(textContent|disabled) = /);
  // o "Ligar" da prévia (o wsl_ligar pode subir a distro): "Ligando…", não o "Salvando…"
  assert.match(aj, /enviar: TEXTOS\.wslLigar,\n {10}aguardando: TEXTOS\.wslLigando,/);
  // a atualização baixa: o texto do download, não o "Salvando…"
  assert.match(fonte('atualizacao.js'), /enviar: TEXTOS\.atualizarEReiniciar,\n    aguardando: TEXTOS\.baixando\(\),/);
  // revisão da B2: os diálogos de apagar e de arquivar, cada um com o seu texto de espera (todo
  // enviar "Apagar…" ou "Arquivar" dos módulos)
  const pares = { apagar: 'apagando', apagarComHoras: 'apagando', apagarEFechar: 'apagando', arquivar: 'arquivando' };
  let vistos = 0;
  for (const f of ['ajustes.js', 'arquivados.js', 'editar.js']) {
    for (const m of fonte(f).matchAll(/enviar: TEXTOS\.(apagar|apagarComHoras|apagarEFechar|arquivar),\n( *)(.*)/g)) {
      assert.equal(m[3], `aguardando: TEXTOS.${pares[m[1]]},`, `${f}: ${m[0]}`);
      vistos++;
    }
  }
  assert.equal(vistos, 8, 'os 5 de apagar e os 3 de arquivar');
  for (const [k, pt, en] of [
    ['apagando', 'Apagando…', 'Deleting…'],
    ['arquivando', 'Arquivando…', 'Archiving…'],
    ['salvando', 'Salvando…', 'Saving…'],
    ['restaurando', 'Restaurando…', 'Restoring…'],
    ['fazendoBackup', 'Fazendo o backup…', 'Backing up…'],
  ]) {
    assert.equal(DICIONARIOS['pt-BR'][k], pt, k);
    assert.equal(DICIONARIOS.en[k], en, k);
  }
});

test('spec 025 (D36): o spinner de 1em, parado com "menos movimento"; o giro (a única animação que se repete) só no no-preference', () => {
  const d = css('dialogo.css');
  assert.match(regra('dialogo.css', '.giro'), /display: inline-block; width: 1em; height: 1em;/);
  assert.match(regra('dialogo.css', '.giro'), /border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%;/);
  assert.doesNotMatch(regra('dialogo.css', '.giro'), /animation|transition/);
  assert.match(d, /\n@media \(prefers-reduced-motion: no-preference\) \{\n {2}\.giro \{ animation: girar \.8s linear infinite; \}\n\}/);
  assert.match(d, /\n@keyframes girar \{ to \{ transform: rotate\(1turn\); \} \}/);
  // nada mais anima o giro, nem fora da media query
  const fora = d.replace(/\n@media \(prefers-reduced-motion: no-preference\) \{\n[^}]*\}\n\}/g, '');
  assert.doesNotMatch(fora, /animation:[^;]*girar/);
  for (const f of ['app.css', 'ajustes.css', 'dock.css']) assert.doesNotMatch(css(f), /girar/, f);
  // com o texto de espera à vista, o botão fica legível (sem o apagado do desligado)
  assert.match(regra('dialogo.css', '.dlg .bt:disabled:has(> .giro)'), /^ opacity: 1; cursor: progress; $/);
  assert.match(regra('ajustes.css', '.aj .bt:disabled:has(> .giro)'), /^ opacity: 1; cursor: progress; $/);
});

test('spec 025 (D36): até o primeiro estado, o esqueleto parado da lista (fora do leitor de tela, com o "Carregando…" só para ele); some no primeiro desenho', () => {
  const corpo = INDEX.slice(INDEX.indexOf('<main class="corpo">'), INDEX.indexOf('</main>'));
  assert.match(
    corpo,
    /<div class="esqueleto" id="esqueleto"><div class="vz-sk" aria-hidden="true"><div class="sk w60"><\/div><div class="sk"><\/div><div class="sk"><\/div><div class="sk"><\/div><div class="sk w40"><\/div><div class="sk"><\/div><\/div><span class="so-leitor" data-texto="carregando">Carregando…<\/span><\/div>/,
  );
  // antes das visões, que esperam o primeiro estado escondidas
  assert.ok(corpo.indexOf('id="esqueleto"') < corpo.indexOf('id="v-painel"'));
  assert.match(corpo, /id="v-painel" data-v="painel" hidden>/);
  // parado, no --pn2: sem brilho nem animação
  assert.match(regra('app.css', '.sk'), /height: 2\.75rem; border-radius: var\(--r-md\); background: var\(--pn2\);/);
  assert.match(regra('app.css', '.sk.w60'), /width: 60%; height: 1\.25rem;/);
  assert.match(regra('app.css', '.sk.w40'), /width: 40%; height: 1\.25rem;/);
  for (const sel of ['.esqueleto', '.vz-sk', '.sk', '.sk.w60', '.sk.w40']) assert.doesNotMatch(regra('app.css', sel), /animation|transition|gradient/, sel);
  // o texto só para o leitor de tela
  assert.match(regra('app.css', '.so-leitor'), /position: absolute; width: 1px; height: 1px;[^}]*overflow: hidden; clip-path: inset\(50%\);/);
  // some no primeiro desenho, em qualquer visão (o mostrarVisao vem antes de todo desenho)
  assert.match(fonte('painel.js'), /function mostrarVisao\(trocou = false\) \{[^}]*?\$\('#esqueleto'\)\?\.remove\(\);/);
});

test('spec 025 (D37): sem timer nenhum, o bloco do #vazios: o logo em traço, o título, a frase e os dois botões; numa aba, o nome do espaço e o espaço no "+ Novo timer"', () => {
  const app = globalThis.NOME_APP;
  const bts = (espaco) =>
    `<div class="vz-bts"><button type="button" class="bt pri" data-acao="novo-timer" data-grupo="" data-espaco="${espaco}">${icone('mais')}Novo timer</button><button type="button" class="bt liso" data-acao="ver-tour">Ver o tour</button></div>`;
  assert.equal(
    componentes.semTimerNenhum(),
    `<div class="vz">${icones.LOGO_EM_TRACO}<b>Nenhum timer ainda</b><p>Crie o primeiro e dê play. O ${app} também conta sozinho quando o Claude Code trabalha numa pasta ligada a um timer.</p>${bts('')}</div>`,
  );
  const pessoal = { id: 2, nome: 'Pessoal' };
  assert.match(componentes.semTimerNenhum(pessoal), /<b>Nenhum timer em Pessoal<\/b>/);
  assert.ok(componentes.semTimerNenhum(pessoal).includes(bts('2')));
  assert.match(componentes.semTimerNenhum({ id: 3, nome: '<i>' }), /<b>Nenhum timer em &lt;i&gt;<\/b>/);
  // em inglês
  const en = noIdioma('en', () => componentes.semTimerNenhum(pessoal));
  assert.ok(en.includes(`<b>No timers in Pessoal</b><p>Create your first one and press play. ${app} also counts on its own when Claude Code works in a folder linked to a timer.</p>`), en);
  assert.match(en, /New timer<\/button><button type="button" class="bt liso" data-acao="ver-tour">Take the tour<\/button>/);
  assert.match(noIdioma('en', () => componentes.semTimerNenhum()), /<b>No timers yet<\/b>/);
  // revisão da B2: uma chave só para cada texto (sem o ponto); quem usa como frase (o dock, a visão
  // Linha e o "Ligar a timer") põe o ponto
  for (const d of Object.values(DICIONARIOS)) for (const k of ['vazioTitulo', 'vazioTituloEm']) assert.equal(d[k], undefined, k);
  assert.equal(TEXTOS.nenhumTimerAinda, 'Nenhum timer ainda');
  assert.equal(TEXTOS.nenhumTimerEm('Pessoal'), 'Nenhum timer em Pessoal');
  assert.equal(textoSemTimers(snapDe(), null), 'Nenhum timer ainda.');
  assert.equal(textoSemTimers(snapDe(), 2), 'Nenhum timer em Pessoal.');
  assert.equal(noIdioma('en', () => textoSemTimers(snapDe(), 2)), 'No timers in Pessoal.');
  // o logo em traço: o .vz-i do mockup, em currentColor, escondido do leitor de tela
  assert.equal(
    icones.LOGO_EM_TRACO,
    '<svg class="vz-i" viewBox="0 0 96 56" aria-hidden="true"><rect x="2" y="6" width="92" height="44" rx="22" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="26" cy="28" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M48 28h26" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  );
});

test('spec 025 (D37): o bloco no Painel, nos Cartões e no Foco (na tela toda ou numa aba sem timer); o "+ Novo timer" cria no espaço da aba e o "Ver o tour" abre o essencial', () => {
  const s = snapDe();
  const vazio = { ...s, grupos: [] };
  assert.equal(listaDoPainel(vazio, null, AGORA, new Set(), null), componentes.semTimerNenhum());
  // numa aba de espaço sem nada: o nome dele, e o timer nasce nele
  const soTrabalho = { ...s, grupos: s.grupos.filter((g) => g.espaco_id === 1) };
  assert.equal(listaDoPainel(soTrabalho, 2, AGORA, new Set(), null), componentes.semTimerNenhum(s.espacos[1]));
  // os Cartões (a barra do dia fica em cima)
  assert.ok(visaoCartoes(vazio, AGORA, new Set(), null, null).includes(componentes.semTimerNenhum()));
  assert.ok(visaoCartoes(soTrabalho, AGORA, new Set(), null, 2).includes(componentes.semTimerNenhum(s.espacos[1])));
  // o Foco (sem abas): o bloco no lugar do relógio, e a lista da esquerda sem texto
  const f = visaoFoco(vazio, AGORA, new Set(), null, null, 0);
  assert.ok(f.includes(`<div class="fm">${componentes.semTimerNenhum()}</div>`));
  assert.doesNotMatch(f.slice(0, f.indexOf('</nav>')), /class="vz"|class="vazio"/);
  // o clique: o "+ Novo timer" sem espaço usa o pré-escolhido do "+ Novo"; o "Ver o tour", o essencial
  const p = fonte('painel.js');
  assert.match(p, /novoTimer\(snap, grupoId, null, \{ espacoId: alvo\.dataset\.espaco \? Number\(alvo\.dataset\.espaco\) : null \}\)/);
  assert.match(p, /case 'ver-tour':\n      verTour\('essencial'\);\n      break;/);
  // os textos velhos saíram, nos dois idiomas
  for (const d of Object.values(DICIONARIOS)) {
    for (const k of ['nenhumTimer', 'grupoVazio', 'grupoVazioTimer', 'crieUmTimer', 'nadaContadoHoje', 'semCardAinda']) assert.equal(d[k], undefined, k);
  }
});

test('spec 025 (D37): a linha do tempo sem nada contado hoje: a régua das horas com a faixa vazia e a frase', () => {
  const s = snapDe();
  const zerados = s.grupos.map((g) => ({ ...g, timers: g.timers.map((t) => ({ ...t, trechos: [] })) }));
  const h = secaoLinhaDoPainel(zerados, 0, AGORA, { mostrar: true, aberta: true });
  assert.match(
    h,
    /<div class="vz-lt"><div class="vz-r"><div class="hrs mono"><span style="left:0%">8h<\/span><span style="left:[\d.]+%">10h<\/span>[^]*?<\/div><div class="tr"><\/div><\/div><p>Nada contado hoje\. O tempo aparece aqui quando um timer roda\.<\/p><\/div>/,
  );
  assert.doesNotMatch(h, /class="vazio"/);
  // sem timer nenhum também (o Painel vazio), e em inglês
  assert.match(secaoLinhaDoPainel([], 0, AGORA, { mostrar: true, aberta: true }), /class="vz-lt"/);
  assert.match(noIdioma('en', () => secaoLinhaDoPainel([], 0, AGORA)), /<p>Nothing counted today\. Time shows up here when a timer runs\.<\/p>/);
  // fechada, só o cabeçalho
  assert.doesNotMatch(secaoLinhaDoPainel([], 0, AGORA, { mostrar: true, aberta: false }), /vz-lt/);
  // a faixa do mockup (o .vz-r .tr)
  assert.match(regra('app.css', '.vz-r .tr'), /height: 1\.5rem; border-radius: var\(--r-sm\); background-color: var\(--pn2\);/);
});

test('spec 025 (D37): o grupo vazio, um botão tracejado "+ Novo timer em <grupo>" logo abaixo do cabeçalho, no Painel e nos Cartões', () => {
  const g = { id: 300, espaco_id: 2, nome: 'Projeto B', timers: [], real_antes_ms: 0 };
  const bt = `<button type="button" class="bt liso vz-n" data-acao="novo-timer" data-grupo="300" data-espaco="2">${icone('mais')}Novo timer em Projeto B</button>`;
  assert.equal(linhaGrupoVazio(g), bt);
  assert.equal(grupoNaLista(g, AGORA, true), `<section class="grp gl" data-casa="300" data-casa-espaco="2">${cabecalhoGrupo(g, AGORA, true)}${bt}</section>`);
  assert.ok(componentes.secaoGrupo(g, AGORA, true, () => '').includes(`${cabecalhoGrupo(g, AGORA, true)}\n  ${bt}`));
  assert.match(noIdioma('en', () => linhaGrupoVazio(g)), /New timer in Projeto B<\/button>$/);
  assert.match(linhaGrupoVazio({ ...g, nome: '<b>' }), /Novo timer em &lt;b&gt;/);
  // o .vz-n do mockup: tracejado; a linha discreta de antes saiu
  assert.match(regra('app.css', '.bt.vz-n'), /border: 1px dashed var\(--bd\);/);
  assert.doesNotMatch(css('app.css'), /\.g-vazio/);
});

test('spec 025 (D37): o painel do timer sem seleção: o círculo tracejado com o ponto, "Escolha um timer" e a frase; com a lista vazia, nada', () => {
  // revisão da B2: o bloco vale quando a aba tem timer para escolher; só com grupos vazios (ou sem
  // grupo nenhum), o painel fica vazio (os botões tracejados e o "Nenhum timer" já dizem o que fazer)
  const s = snapDe();
  const comTimer = s.grupos.filter((g) => g.espaco_id === 1);
  const vazios = [{ id: 300, espaco_id: 2, nome: 'Projeto B', timers: [], real_antes_ms: 0 }, { id: 301, espaco_id: 2, nome: 'Leitura', timers: [], real_antes_ms: 0 }];
  assert.equal(
    componentes.painelSemSelecao(comTimer),
    '<div class="vz"><span class="vz-p" aria-hidden="true"><i></i></span><b>Escolha um timer</b><p>Clique num timer da lista para ver as atividades e as sessões do Claude ligadas a ele.</p></div>',
  );
  assert.equal(componentes.painelSemSelecao([...vazios, ...comTimer]), componentes.painelSemSelecao(comTimer));
  assert.equal(componentes.painelSemSelecao(vazios), '', 'só grupos vazios: o painel vazio');
  assert.equal(componentes.painelSemSelecao([]), '', 'sem grupo nenhum: o painel vazio');
  assert.match(noIdioma('en', () => componentes.painelSemSelecao(comTimer)), /<b>Pick a timer<\/b><p>Click a timer in the list to see its activities and the Claude sessions linked to it\.<\/p>/);
  assert.match(fonte('painel.js'), /\} else \{\n {4}trocarDesenho\(foco, painelSemSelecao\(grupos\)\);\n {2}\}/);
  assert.match(regra('app.css', '.vz-p'), /width: 3rem; height: 3rem; border-radius: 50%; border: 2px dashed var\(--bd\);/);
});

test('spec 025 (decisão de 16/12): nos Cartões, o cartão sem destino não mostra a linha "sem card ainda"; com card ou projeto, a linha fica como hoje', () => {
  const cartoes = (snap) => visaoCartoes(snap, AGORA, new Set(), null, null).split('<div class="kc').slice(1);
  const doTimer = (snap, id) => cartoes(snap).find((c) => c.includes(`data-timer="${id}" tabindex="0">`));
  const s = umEspaco();
  // as Reuniões, paradas, sem destino nem etiqueta: a linha vem vazia (a altura reservada), sem texto
  assert.match(doTimer(s, 11), /<div class="ds" aria-hidden="true"><\/div>/);
  assert.doesNotMatch(cartoes(s).join(''), /sem card ainda/);
  // com o card no timer, o card padrão ou o projeto do grupo: a linha como hoje
  const comCard = umEspaco();
  comCard.grupos[0].timers[1] = { ...comCard.grupos[0].timers[1], link_card: 'Tarefa 1' };
  assert.match(doTimer(comCard, 11), /<div class="ds">card: Tarefa 1<\/div>/);
  const padrao = umEspaco();
  padrao.grupos[0] = { ...padrao.grupos[0], card_padrao: 'Card X', card_padrao_nome: 'Card X' };
  assert.match(doTimer(padrao, 11), /<div class="ds">card padrão: Card X<\/div>/);
  const projeto = umEspaco();
  projeto.grupos[0] = { ...projeto.grupos[0], link_projeto: 'Projeto B', link_projeto_nome: 'Projeto B' };
  assert.match(doTimer(projeto, 11), /<div class="ds">projeto: Projeto B<\/div>/);
  // ligou sozinho, sem destino: o "auto" fica, sem o " · " no fim
  const auto = umEspaco();
  auto.grupos[0].timers[1] = { ...auto.grupos[0].timers[1], rodando: true, motivo: 'claude', trechos: [tr(11 * H, null, 'claude')] };
  assert.match(doTimer(auto, 11), /<div class="ds">(?:<small[^]*?<\/small>)?<span class="au" title="[^"]+">auto<\/span><\/div>/);
  // com destino, o "auto · " antes dele, como hoje
  auto.grupos[0].timers[1].link_card = 'Tarefa 1';
  assert.match(doTimer(auto, 11), /<span class="au" title="[^"]+">auto<\/span> · card: Tarefa 1<\/div>/);
});

test('spec 025 (D37): o desenho do #vazios só com tokens: o bloco no meio, o logo de 6rem no --mu, a frase no --tx3 e os botões', () => {
  assert.match(regra('app.css', '.vz'), /display: grid; justify-items: center; text-align: center; gap: var\(--e-2\); max-width: 24rem; margin: auto;/);
  assert.match(regra('app.css', '.vz-i'), /width: 6rem; height: 3\.5rem; color: var\(--mu\);/);
  assert.match(regra('app.css', '.vz > b'), /font-size: var\(--f-16\); font-weight: 650;/);
  assert.match(regra('app.css', '.vz > p, .vz-lt > p'), /margin: 0; font-size: var\(--f-14\); color: var\(--tx3\);/);
  // a frase longa sem a palavra sozinha na última linha
  assert.match(regra('app.css', '.vz > p, .vz-lt > p'), /text-wrap: pretty;/);
  assert.match(regra('app.css', '.vz .bt, .bt.vz-n'), /min-height: 2rem;/);
  assert.match(regra('app.css', '.vz .bt.pri'), /background: var\(--acento\); color: var\(--ac-on\);/);
  assert.match(regra('app.css', '.vz .bt.liso, .bt.vz-n'), /background: none; color: var\(--tx3\);/);
  // o bloco fica no meio da área (a lista e os Cartões viram coluna quando têm só ele)
  assert.match(regra('app.css', '.lst:has(> .vz), .kv:has(> .vz)'), /display: flex; flex-direction: column;/);
});

test('spec 025 (revisão da B2): o passo do tour usa o alvo de reserva quando o alvo não está na tela, e sem os dois fica no meio', () => {
  const el = (texto = 'x', larg = 10) => ({ childElementCount: 0, textContent: texto, closest: () => null, getBoundingClientRect: () => ({ width: larg, height: larg }) });
  const noDoc = (mapa, f) => {
    const antes = globalThis.document;
    globalThis.document = { querySelector: (sel) => mapa[sel] ?? null };
    try {
      return f();
    } finally {
      globalThis.document = antes;
    }
  };
  const passo = MINI_TOURS.cartoes[1];
  const ds = el('card: Tarefa 1');
  const h = el('Reuniões');
  // com a linha do card, ela
  assert.equal(noDoc({ '#v-cartoes .kc .ds': ds, '#v-cartoes .kc .h': h }, () => tour.alvoNaTela(passo)), ds);
  // sem ela (ninguém ligou card), o nome do cartão
  assert.equal(noDoc({ '#v-cartoes .kc .h': h }, () => tour.alvoNaTela(passo)), h);
  // a linha vazia ou escondida também cai na reserva
  assert.equal(noDoc({ '#v-cartoes .kc .ds': el('', 0), '#v-cartoes .kc .h': h }, () => tour.alvoNaTela(passo)), h);
  // sem os dois (nenhum cartão), nenhum alvo: o balão fica no meio
  assert.equal(noDoc({}, () => tour.alvoNaTela(passo)), null);
  // o passo sem reserva, como antes
  assert.equal(noDoc({}, () => tour.alvoNaTela(MINI_TOURS.cartoes[0])), null);
});

// ---- parte B3: as microinterações (US 025.7) ----

/** Os blocos `@media (prefers-reduced-motion: no-preference)` de um CSS (o corpo de cada um). */
const movimento = (arquivo) => [...css(arquivo).matchAll(/\n@media \(prefers-reduced-motion: no-preference\) \{\n([\s\S]*?)\n\}(?=\n|$)/g)].map((m) => m[1]).join('\n');
/** O CSS sem os blocos do no-preference. */
const semMovimento = (arquivo) => css(arquivo).replace(/\n@media \(prefers-reduced-motion: no-preference\) \{\n[\s\S]*?\n\}(?=\n|$)/g, '');
const ms = (t) => [...t.matchAll(/animation: [\w-]+ \.(\d+)s/g)].map((m) => Number(m[1]) * 10);

test('spec 025 (US 025.7): cada animação nova só dentro do no-preference, curta (120 a 200 ms) e sem repetir', () => {
  const duracoes = { 'dialogo.css': 3, 'app.css': 1, 'aviso.css': 1, 'dock.css': 1 };
  for (const [f, n] of Object.entries(duracoes)) {
    const dentro = movimento(f);
    const novas = ms(dentro.replace(/\.giro \{[^}]*\}/, ''));
    assert.ok(novas.length >= n, `${f}: ${novas.length}`);
    for (const d of novas) assert.ok(d >= 120 && d <= 200, `${f}: ${d} ms`);
    // fora do no-preference só ficam as animações antigas (o giro; o piscar do dock, que para)
    const fora = semMovimento(f);
    assert.doesNotMatch(fora, /animation:\s*(dlg|vis|faixa|aviso|dock)-/, f);
    assert.doesNotMatch(dentro.replace(/\.giro \{[^}]*\}/, ''), /infinite/, f);
  }
});

test('spec 025 (US 025.7): o diálogo entra com fade e subida de 4 px em 160 ms; o fundo só com fade; a saída é na hora', () => {
  const m = movimento('dialogo.css');
  assert.match(m, /\.dlg-fundo \{ animation: dlg-fundo-in \.16s ease-out; \}/);
  assert.match(m, /\.dlg \{ animation: dlg-in \.16s ease-out; \}/);
  const d = css('dialogo.css');
  assert.match(d, /@keyframes dlg-fundo-in \{ from \{ opacity: 0 \} \}/);
  assert.match(d, /@keyframes dlg-in \{ from \{ opacity: 0; transform: translateY\(4px\) \} \}/);
  // o fundo não anima mais fora do no-preference (a regra dele não tem animation)
  assert.doesNotMatch(regra('dialogo.css', '.dlg-fundo'), /animation/);
  assert.doesNotMatch(d, /@keyframes dlg[\w-]*(saida|out)/);
});

test('spec 025 (US 025.7): a faixa "Desfazer" entra de baixo (8 px) com fade em 180 ms, no app e na janela dos avisos do dock', () => {
  assert.match(movimento('dialogo.css'), /\.faixa \{ animation: faixa-in \.18s ease-out; \}/);
  // o `translateX(-50%)` da faixa do app fica durante a subida
  assert.match(css('dialogo.css'), /@keyframes faixa-in \{ from \{ opacity: 0; transform: translate\(-50%, 8px\) \} \}/);
  assert.match(movimento('aviso.css'), /#aviso \.faixa \{ animation: aviso-in \.18s ease-out; \}/);
  assert.match(css('aviso.css'), /@keyframes aviso-in \{ from \{ opacity: 0; transform: translateY\(8px\) \} \}/);
});

test('spec 025 (US 025.7): a troca de visão marca só a visão nova (fade de 120 ms, sem saída); o redesenho de 1 s não marca', () => {
  assert.match(movimento('app.css'), /\.vis\.entra \{ animation: vis-in \.12s ease-out; \}/);
  assert.match(css('app.css'), /@keyframes vis-in \{ from \{ opacity: 0 \} \}/);
  const p = fonte('painel.js');
  const mostrar = p.slice(p.indexOf('function mostrarVisao('), p.indexOf('/** Ajustes ocupam o corpo'));
  assert.match(mostrar, /function mostrarVisao\(trocou = false\)/);
  assert.match(mostrar, /el\.classList\.remove\('entra'\)/);
  assert.match(mostrar, /el\.classList\.toggle\('entra', on && trocou\)|if \(on && trocou\) el\.classList\.add\('entra'\)/);
  // só a troca de verdade pede o fade: o Ajustes (ida), o trocarVisao (menu, volta dos Ajustes); a primeira pintura não
  const abrir = p.slice(p.indexOf('function abrirAjustes('), p.indexOf('async function trocarVisao'));
  assert.match(abrir, /mostrarVisao\(true\)/);
  const trocar = p.slice(p.indexOf('async function trocarVisao'), p.indexOf('// ---- dados ----'));
  assert.match(trocar, /mostrarVisao\(true\)/);
  assert.equal(p.match(/mostrarVisao\(true\)/g).length, 2);
  assert.equal(p.match(/mostrarVisao\(\)/g).length, 1);
  // o redesenho (1 s e por evento) não toca na classe
  const ini = p.indexOf('\nfunction desenhar()');
  const desenhar = p.slice(ini, p.indexOf('\nfunction ', ini + 1));
  assert.doesNotMatch(desenhar, /entra/);
});

test('spec 025 (US 025.7): a pergunta respondida sai com fade de 150 ms e a seguinte aparece na hora', () => {
  // só a última pergunta que sai usa o fade (e só com movimento): a seguinte troca na hora
  assert.equal(componentes.saidaDaPergunta('<b>a</b>', '', true), 'sai');
  assert.equal(componentes.saidaDaPergunta('<b>a</b>', '<b>b</b>', true), 'troca');
  assert.equal(componentes.saidaDaPergunta('<b>a</b>', '', false), 'troca');
  assert.equal(componentes.saidaDaPergunta('', '<b>a</b>', true), 'troca');
  assert.equal(componentes.saidaDaPergunta('', '', true), 'troca');
  // o foco: só a seguinte (entra na hora) o recebe; a que sai nunca (o botão dela some depois do fade)
  assert.equal(componentes.destinoDoFocoDaPergunta('sai', ''), 'telas');
  assert.equal(componentes.destinoDoFocoDaPergunta('troca', ''), 'telas');
  assert.equal(componentes.destinoDoFocoDaPergunta('troca', '<b>b</b>'), 'pergunta');
  assert.equal(componentes.destinoDoFocoDaPergunta('sai', '<b>b</b>'), 'telas');
  assert.match(movimento('app.css'), /\.pergunta-topo\.saindo \{ animation: pergunta-sai \.15s ease-in forwards; pointer-events: none; \}/);
  assert.match(css('app.css'), /@keyframes pergunta-sai \{ to \{ opacity: 0 \} \}/);
  assert.doesNotMatch(semMovimento('app.css'), /pergunta-sai \.15s/);
  const p = fonte('painel.js');
  const f = p.slice(p.indexOf('function desenharPerguntas()'), p.indexOf('\nfunction desenhar()'));
  assert.match(f, /saidaDaPergunta\(el\.dataset\.html, html, comMovimento\(\)\)/);
  assert.match(f, /setTimeout\(\(\) => \{[\s\S]*?\}, 150\)/);
  // a seguinte entra já no innerHTML, sem esperar; o foco não vai para o body
  assert.match(f, /el\.innerHTML = html;/);
  assert.match(f, /\.focus\(/);
  assert.match(f, /el\.hidden = !p && !el\.classList\.contains\('saindo'\)/);
  // o clique na resposta não espera o fade
  const resp = p.slice(p.indexOf("case 'responder':"), p.indexOf("case 'outro':"));
  assert.doesNotMatch(resp, /setTimeout|saindo/);
});

test('spec 025 (US 025.7): o dock expandido entra com fade de 150 ms; recolhendo, na hora', () => {
  assert.match(movimento('dock.css'), /#dock\.exp \{ animation: dock-in \.15s ease-out; \}/);
  assert.match(css('dock.css'), /@keyframes dock-in \{ from \{ opacity: 0 \} \}/);
  assert.doesNotMatch(movimento('dock.css'), /\.rec[ {]/);
  // nada se move: só opacidade (o layout em volta e o foco não mudam)
  for (const f of ['dialogo.css', 'app.css', 'dock.css']) assert.doesNotMatch(css(f), /@keyframes (dock-in|vis-in|pergunta-sai) \{[^}]*(width|height|margin|top)/, f);
});

test('spec 025 (US 025.7, correção da revisão): a pergunta que sai fica inerte e fora do leitor de tela; o foco não vai a ela; o Enter repetido não responde', () => {
  const p = fonte('painel.js');
  const f = p.slice(p.indexOf('function desenharPerguntas()'), p.indexOf('\nfunction desenhar()'));
  assert.match(f, /el\.inert = true;\s*el\.setAttribute\('aria-hidden', 'true'\);/);
  assert.match(f, /destinoDoFocoDaPergunta\(acao, html, visao === 'ajustes'\);[\s\S]*?destino === 'pergunta'/);
  // ao voltar a ter pergunta, o elemento deixa de ser inerte
  assert.match(f, /el\.inert = false;\s*el\.removeAttribute\('aria-hidden'\);\s*el\.dataset\.html = html;/);
  const t = p.slice(p.indexOf('function aoTeclar(ev)'), p.indexOf('function aoTeclar(ev)') + 400);
  assert.match(t, /ev\.repeat && \(ev\.key === 'Enter' \|\| ev\.key === ' '\) && ev\.target\.closest\?\.\('#perguntas button'\)\) \{\s*ev\.preventDefault\(\);\s*return;/);
});

test('spec 025 (US 025.7, correção da revisão): o piscar do tour no dock expandido segue valendo com o fade do expandir', () => {
  const m = movimento('dock.css');
  assert.match(m, /\.piscando #dock\.exp \{ animation: dock-in \.15s ease-out, piscar-borda 1\.2s ease-in-out 8; \}/);
  // a de fora (a do piscar de hoje) segue, para o recolhido e para o sem-movimento
  assert.match(semMovimento('dock.css'), /\.piscando \.pilula, \.piscando \.exp \{ animation: piscar-borda 1\.2s ease-in-out 8; \}/);
  // a especificidade vence a do `#dock.exp` (1,1,0): `.piscando #dock.exp` é (1,2,0)
  assert.ok(m.indexOf('#dock.exp {') < m.indexOf('.piscando #dock.exp'));
});

// ---- parte B4: as listas de ligar com busca (as sobras das specs 010 e 011) ----

/** Roda `f` em inglês e volta ao português (os outros testes contam com ele). */
function emIngles(f) {
  definirIdioma('en');
  try {
    return f();
  } finally {
    definirIdioma('pt-BR');
  }
}

/** Os itens da lista como o teclado os lê (`itemDaLista`): um resultado, o já ligado, o "+ Novo" e o "Outras contas". */
const R = { tipo: 'resultado', desabilitado: false };
const RX = { tipo: 'resultado', desabilitado: true };
const NOVO = { tipo: 'novo', desabilitado: false };
const OUTRAS = { tipo: 'outras', desabilitado: false };

/** O Inglês (20, do Pessoal) e as sessões da lista de ligar a ele, na ordem do núcleo. */
const INGLES = { id: 20, nome: 'Inglês', cor: '#7b88ff' };
const sessaoDaLista = (id, o = {}) => ({ id, nome: id, cwd: '', estado: 'parada', timer_id: null, origem: 'cli', conta: null, conta_espaco: null, ultimo_evento: AGORA - H, ...o });
/** A faixa do Pessoal (a livre e a já ligada ao Inglês), a sem conta (a pasta com "/") e a de outra conta (o Trabalho). */
const SESSOES = [
  sessaoDaLista('cadastro', { conta: 'c2', conta_espaco: 2, cwd: 'D:\\Projetos\\api' }),
  sessaoDaLista('ligada', { conta: 'c2', conta_espaco: 2, cwd: 'D:\\Projetos\\site', timer_id: 20 }),
  sessaoDaLista('site novo', { cwd: 'D:/Projetos/site/novo' }),
  sessaoDaLista('de outra conta', { conta: 'c1', conta_espaco: 1, cwd: 'D:\\Projetos\\app' }),
];
const indicesDaLista = (h) => [...h.matchAll(/data-i="(\d+)"/g)].map((m) => Number(m[1]));
/** A sessão ligada ao Inglês, no "Ligar a um timer" (o Inglês vem desabilitado, "já ligada"). */
const DO_INGLES = { id: 's1', nome: 'cadastro', cwd: '', timer_id: 20 };

/**
 * Um diálogo de mentira para o `ligarBusca`, com a lista feita do HTML de verdade (`redesenhar`):
 * cada `<button class="it…">` vira um item com o dataset, o disabled, as classes e os atributos; o
 * `innerHTML` novo refaz os itens. Sem DOM, como os da spec 010. `valor`: o texto com que o campo
 * abre (o "Voltar" do passo seguinte).
 */
function dialogoDeBusca(redesenhar, valor = '') {
  const item = (tag) => {
    const attrs = Object.fromEntries([...tag.matchAll(/ ([\w-]+)(?:="([^"]*)")?/g)].map((m) => [m[1], m[2] ?? '']));
    const classes = new Set((attrs.class ?? '').split(' '));
    const dataset = Object.fromEntries(Object.entries(attrs).filter(([k]) => k.startsWith('data-')).map(([k, v]) => [k.slice(5), v]));
    return {
      id: '',
      disabled: 'disabled' in attrs,
      dataset,
      cliques: 0,
      classList: { toggle: (c, sim) => (sim ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) },
      setAttribute: (k, v) => (attrs[k] = String(v)),
      getAttribute: (k) => attrs[k] ?? null,
      click() {
        this.cliques++;
      },
      scrollIntoView() {},
    };
  };
  const ler = (h) => [...h.matchAll(/<button( [^>]*)>/g)].map((m) => item(m[1])).filter((b) => b.classList.contains('it'));
  const ouvintes = {};
  const atributos = {};
  const campo = {
    value: valor,
    setSelectionRange() {},
    addEventListener: (tipo, f) => (ouvintes[tipo] = f),
    setAttribute: (k, v) => (atributos[k] = v),
    removeAttribute: (k) => delete atributos[k],
    getAttribute: (k) => atributos[k] ?? null,
    focus() {},
  };
  const lista = {
    itens: ler(redesenhar(valor)),
    querySelectorAll(sel) {
      if (sel === '.it') return lista.itens;
      throw new Error(`seletor sem mentira: ${sel}`);
    },
    set innerHTML(h) {
      lista.itens = ler(h);
    },
  };
  const form = { querySelector: (sel) => ({ '[data-busca]': campo, '.lista': lista })[sel] ?? null };
  const tecla = (key) => ouvintes.keydown({ key, repeat: false, preventDefault() {} });
  const digitar = (texto) => {
    campo.value = texto;
    ouvintes.input();
  };
  const marcados = () => lista.itens.filter((b) => b.getAttribute('aria-selected') === 'true');
  return { form, campo, lista, tecla, digitar, marcados };
}

test('spec 025 (B4): o campo de busca no padrão combobox da WAI-ARIA, e a lista é um listbox com nome (pt e en)', () => {
  const campo = busca.campoDeBusca('Buscar', 'ab');
  for (const a of ['role="combobox"', 'aria-expanded="true"', 'aria-autocomplete="list"', 'aria-controls="lista-ligar"', 'aria-label="Buscar"', 'autofocus', 'value="ab"']) assert.ok(campo.includes(` ${a}`), a);
  // o item marcado vai no aria-activedescendant pelo teclado, não no HTML
  assert.doesNotMatch(campo, /aria-activedescendant/);
  const h = corpoLigarATimer(snapDe(), DO_INGLES, true);
  assert.match(h, /<div class="lista" id="lista-ligar" role="listbox" aria-label="Timers">/);
  assert.match(emIngles(() => corpoLigarATimer(snapDe(), DO_INGLES, true)), /<div class="lista" id="lista-ligar" role="listbox" aria-label="Timers">/);
  // o "Ligar uma sessão" (montado no diálogo): a lista com o nome dela, ao lado do campo
  assert.match(fonte('editar.js'), /\$\{campoDeBusca\(TEXTOS\.buscarSessao, busca\)\}<div class="lista" id="\$\{ID_LISTA\}" role="listbox" aria-label="\$\{TEXTOS\.listaDeSessoes\}" data-rolagem="sessoes">\$\{itens\}<\/div>/);
  assert.equal(TEXTOS.listaDeSessoes, 'Sessões');
  assert.equal(TEXTOS.listaDeTimers, 'Timers');
  assert.equal(emIngles(() => TEXTOS.listaDeSessoes), 'Sessions');
  assert.equal(emIngles(() => TEXTOS.listaDeTimers), 'Timers');
  // sem timer nenhum, nada a buscar: o "+ Novo timer…" sozinho segue um botão comum (sem combobox nem listbox)
  assert.doesNotMatch(corpoLigarATimer({ grupos: [] }, DO_INGLES, true), /role="(combobox|listbox|option)"/);
});

test('spec 025 (B4): cada item da lista é uma opção fora do Tab, com o aria-selected; o já ligado com o aria-disabled; os títulos e a frase ficam fora das opções', () => {
  const abre = (h) => [...h.matchAll(/<button ([^>]*)>/g)].map((m) => m[1]);
  const OPCAO = ' role="option" aria-selected="false" tabindex="-1"';
  // as sessões com uma busca: as três faixas, as outras contas abertas embaixo do título
  const s = itensDeLigarSessao(snapDe(), INGLES, SESSOES, { busca: 'projetos', agora: AGORA });
  assert.deepEqual(indicesDaLista(s), [0, 1, 2, 3]);
  for (const a of abre(s)) assert.ok(a.includes(OPCAO), a);
  assert.deepEqual(abre(s).map((a) => a.endsWith(' aria-disabled="true" disabled')), [false, true, false, false], 'só a já ligada');
  assert.doesNotMatch(s, /aria-selected="true"/, 'o HTML não marca: quem marca é o teclado');
  assert.match(s, /<div class="lista-g it-outras-t" role="presentation">Outras contas \(1\)<\/div><button type="button" class="it" data-i="3" role="option"/);
  // recolhida, o "Outras contas (N) ›" é uma opção também (sem o aria-expanded, que a opção não tem)
  const rec = itensDeLigarSessao(snapDe(), INGLES, SESSOES, { agora: AGORA });
  assert.match(rec, /<button type="button" class="it it-outras" data-outras="1" role="option" aria-selected="false" tabindex="-1"><span class="it-n">Outras contas \(1\) ›<\/span><\/button>$/);
  assert.doesNotMatch(rec, /aria-expanded/);
  // sem resultado, a frase fica fora das opções
  assert.equal(itensDeLigarSessao(snapDe(), INGLES, SESSOES, { busca: 'zzz', agora: AGORA }), '<p class="dlg-p" role="presentation">Nenhuma sessão com “zzz”</p>');
  // os timers: o espaço e o grupo fora das opções; os timers e o "+ Novo timer “…”" são opções
  const t = itensDeLigarATimer(snapDe(), DO_INGLES, true, 'e');
  assert.match(t, /<div class="lista-e" role="presentation" style="--e:#5b8def"><i><\/i>Trabalho<\/div><div class="lista-g" role="presentation">Cliente A<\/div><button type="button" class="it it-t1" data-timer="10" style="--c:#7b88ff" role="option" aria-selected="false" tabindex="-1">/);
  assert.match(t, /data-timer="20" style="--c:#7b88ff" role="option" aria-selected="false" tabindex="-1" aria-disabled="true" disabled><i><\/i><span class="it-n">Inglês<\/span><small class="it-t">já ligada<\/small>/);
  assert.match(t, /<button type="button" class="it it-novo" data-novo="1" data-nome="e" role="option" aria-selected="false" tabindex="-1"><span class="it-n">\+ Novo timer “e”<\/span><\/button>$/);
  const nada = itensDeLigarATimer(snapDe(), DO_INGLES, true, 'academia');
  assert.match(nada, /^<p class="dlg-p" role="presentation">Nenhum timer com “academia”<\/p><button type="button" class="it it-novo" data-novo="1" data-nome="academia" role="option"/);
  assert.match(itensDeLigarATimer(snapDe(), DO_INGLES, true), /<button type="button" class="it it-novo" data-novo="1" role="option" aria-selected="false" tabindex="-1"><span class="it-n">\+ Novo timer…<\/span>/);
  // só os itens (.it) são opções
  for (const h of [s, rec, t, nada]) assert.equal((h.match(/role="option"/g) ?? []).length, (h.match(/class="it[ "]/g) ?? []).length);
  // o Tab do diálogo pula as opções: o foco fica no campo (↑/↓ andam na lista), e o Tab vai aos botões de baixo
  assert.match(fonte('editar.js'), /const FOCAVEIS = '[^']*button:not\(\[disabled\]\):not\(\[tabindex="-1"\]\)/);
});

test('spec 025 (B4): o que o teclado lê de cada botão, o marcado depois de digitar e as teclas (↑/↓ e o Enter)', () => {
  assert.deepEqual(busca.itemDaLista({ dataset: { i: '0' }, disabled: false }), R);
  assert.deepEqual(busca.itemDaLista({ dataset: { timer: '20' }, disabled: true }), RX);
  assert.deepEqual(busca.itemDaLista({ dataset: { novo: '1', nome: 'x' }, disabled: false }), NOVO);
  assert.deepEqual(busca.itemDaLista({ dataset: { outras: '1' }, disabled: false }), OUTRAS);
  // depois de digitar: o primeiro resultado escolhível, nunca o "+ Novo timer “…”"
  const m = busca.marcadoAoDigitar;
  assert.equal(m([RX, R, R, NOVO], 'a'), 1);
  assert.equal(m([RX, NOVO], 'a'), -1, 'só o já ligado: nada marcado');
  assert.equal(m([NOVO], 'a'), -1, 'sem resultado: nada marcado');
  assert.equal(m([R, R, NOVO], ''), -1, 'a busca vazia: nada marcado (como antes)');
  assert.equal(m([R, R], '   '), -1, 'só espaços é a busca vazia');
  // ↑/↓ pulam os desabilitados; o "+ Novo" e o "Outras contas" se marcam pelas setas
  const p = busca.proximoAtivo;
  assert.equal(p([RX, R, R, NOVO], -1, 'ArrowDown'), 1, 'sem marcado, o primeiro escolhível');
  assert.equal(p([RX, R, R, NOVO], 1, 'ArrowDown'), 2);
  assert.equal(p([RX, R, R, NOVO], 2, 'ArrowDown'), 3, 'o "+ Novo" pelas setas');
  assert.equal(p([RX, R, R, NOVO], 3, 'ArrowDown'), 3, 'do último, fica');
  assert.equal(p([RX, R, R, NOVO], 1, 'ArrowUp'), 1, 'do primeiro escolhível, fica');
  assert.equal(p([R, RX, R], 2, 'ArrowUp'), 0, 'o já ligado no meio é pulado');
  assert.equal(p([R, R, OUTRAS], 1, 'ArrowDown'), 2);
  assert.equal(p([RX, NOVO], -1, 'ArrowDown'), 1);
  assert.equal(p([RX], -1, 'ArrowDown'), -1, 'nada escolhível');
  assert.equal(p([], -1, 'ArrowUp'), -1);
  // o Enter
  assert.equal(p([RX, NOVO], -1, 'Enter'), -1, 'só o já ligado: o Enter não faz nada (não cria um timer)');
  assert.equal(p([RX, RX, NOVO], -1, 'Enter'), -1);
  assert.equal(p([NOVO], -1, 'Enter'), 0, 'sem resultado nenhum, nem desabilitado: o "+ Novo timer “…”"');
  assert.equal(p([RX, NOVO], 1, 'Enter'), 1, 'o "+ Novo" marcado pelas setas');
  assert.equal(p([R, R, NOVO], 1, 'Enter'), 1, 'o marcado');
  assert.equal(p([RX, R, NOVO], -1, 'Enter'), 1, 'nada marcado (a busca vazia): o primeiro resultado escolhível, nunca o "+ Novo"');
  assert.equal(p([RX, OUTRAS], 1, 'Enter'), 1, 'o "Outras contas" marcado');
  assert.equal(p([RX, OUTRAS], -1, 'Enter'), -1);
  assert.equal(p([], -1, 'Enter'), -1);
  assert.equal(p([R, R], 1, 'a'), 1, 'outra tecla não muda nada');
});

test('spec 025 (B4): a cada letra, o primeiro resultado já vem marcado (a classe, o aria-selected e o aria-activedescendant), nunca o "+ Novo timer “…”"', () => {
  const redesenhar = (texto) => itensDeLigarATimer(snapDe(), DO_INGLES, true, texto);
  const d = dialogoDeBusca(redesenhar);
  busca.ligarBusca(d.form, redesenhar);
  assert.deepEqual(d.marcados(), [], 'ao abrir, a busca vazia: nada marcado');
  assert.equal(d.campo.getAttribute('aria-activedescendant'), null);
  d.digitar('cliente');
  const [site, reunioes, novo] = d.lista.itens;
  assert.deepEqual([site.dataset.timer, reunioes.dataset.timer, novo.dataset.novo], ['10', '11', '1']);
  assert.deepEqual(d.marcados(), [site]);
  assert.ok(site.classList.contains('ativo') && site.id);
  assert.equal(d.campo.getAttribute('aria-activedescendant'), site.id);
  // o aria-selected acompanha o marcado pelas setas
  d.tecla('ArrowDown');
  assert.deepEqual(d.marcados(), [reunioes]);
  assert.equal(site.getAttribute('aria-selected'), 'false');
  assert.equal(d.campo.getAttribute('aria-activedescendant'), reunioes.id);
  d.tecla('ArrowDown');
  assert.deepEqual(d.marcados(), [novo], 'o "+ Novo" pelas setas');
  // a letra seguinte marca de novo o primeiro resultado; a busca apagada, nada
  d.digitar('reun');
  assert.deepEqual(d.marcados().map((b) => b.dataset.timer), ['11']);
  d.digitar('');
  assert.deepEqual(d.marcados(), []);
  assert.equal(d.campo.getAttribute('aria-activedescendant'), null);
  // as sessões, pelas faixas: a já ligada (a primeira à vista) é pulada
  const sessoes = (texto) => itensDeLigarSessao(snapDe(), INGLES, SESSOES, { busca: texto, agora: AGORA });
  const s = dialogoDeBusca(sessoes);
  busca.ligarBusca(s.form, sessoes);
  s.digitar('projetos\\site');
  assert.deepEqual(s.lista.itens.map((b) => b.dataset.i), ['1', '2']);
  assert.deepEqual(s.marcados().map((b) => b.dataset.i), ['2']);
  // o "Voltar" do passo seguinte reabre com o texto: o primeiro resultado já marcado
  const v = dialogoDeBusca(redesenhar, 'cliente');
  busca.ligarBusca(v.form, redesenhar);
  assert.deepEqual(v.marcados().map((b) => b.dataset.timer), ['10']);
  assert.equal(v.campo.getAttribute('aria-activedescendant'), v.marcados()[0].id);
});

test('spec 025 (B4): o id da opção marcada diz qual ela é: a mesma opção redesenhada fica com o mesmo id; outra, com outro (o aria-activedescendant muda e o leitor de tela lê)', () => {
  const redesenhar = (texto) => itensDeLigarATimer(snapDe(), DO_INGLES, true, texto);
  const d = dialogoDeBusca(redesenhar);
  busca.ligarBusca(d.form, redesenhar);
  d.digitar('s');
  const antes = d.campo.getAttribute('aria-activedescendant');
  assert.equal(antes, 'lista-ligar-t10', 'o Site novo');
  d.digitar('si');
  assert.equal(d.campo.getAttribute('aria-activedescendant'), antes, 'o mesmo primeiro resultado, o mesmo id');
  d.digitar('reun');
  assert.equal(d.campo.getAttribute('aria-activedescendant'), 'lista-ligar-t11', 'outro primeiro resultado, outro id');
  d.tecla('ArrowDown');
  assert.equal(d.campo.getAttribute('aria-activedescendant'), 'lista-ligar-novo');
  // as sessões e o "Outras contas (N) ›"
  const sessoes = (texto) => itensDeLigarSessao(snapDe(), INGLES, SESSOES, { busca: texto, agora: AGORA });
  const s = dialogoDeBusca(sessoes);
  busca.ligarBusca(s.form, sessoes);
  s.digitar('projetos\\site');
  assert.equal(s.campo.getAttribute('aria-activedescendant'), 'lista-ligar-s2');
  s.digitar('');
  for (let i = 0; i < 3; i++) s.tecla('ArrowDown');
  assert.equal(s.campo.getAttribute('aria-activedescendant'), 'lista-ligar-outras');
});

test('spec 025 (B4): o Enter nunca cria um timer que a pessoa não pediu: com só o já ligado, nada; sem resultado, o "+ Novo timer “…”"; marcado pelas setas, ele', () => {
  const redesenhar = (texto) => itensDeLigarATimer(snapDe(), DO_INGLES, true, texto);
  const d = dialogoDeBusca(redesenhar);
  busca.ligarBusca(d.form, redesenhar);
  d.digitar('ingl');
  const [ingles, novo] = d.lista.itens;
  assert.ok(ingles.disabled && novo.dataset.novo, 'o Inglês já ligado e o "+ Novo timer “ingl”"');
  assert.deepEqual(d.marcados(), [], 'nada marcado');
  assert.equal(d.campo.getAttribute('aria-activedescendant'), null);
  d.tecla('Enter');
  assert.deepEqual([ingles.cliques, novo.cliques], [0, 0], 'o Enter não faz nada');
  d.tecla('ArrowDown');
  assert.deepEqual(d.marcados(), [novo]);
  d.tecla('Enter');
  assert.equal(novo.cliques, 1, 'o "+ Novo" marcado pelas setas');
  // sem resultado nenhum: o Enter escolhe o "+ Novo timer “…”" (nada marcado antes)
  d.digitar('academia');
  assert.deepEqual(d.marcados(), []);
  d.tecla('Enter');
  assert.deepEqual(d.lista.itens.map((b) => [b.dataset.nome, b.cliques]), [['academia', 1]]);
  // com resultado: o marcado (o primeiro), não o "+ Novo"
  d.digitar('reun');
  d.tecla('Enter');
  assert.deepEqual(d.lista.itens.map((b) => b.cliques), [1, 0]);
  // a busca vazia, com o timer da sessão como o único: o Enter também não cria um timer
  const so = { ...snapDe(), grupos: snapDe().grupos.filter((g) => g.espaco_id === 2) };
  const soIngles = (texto) => itensDeLigarATimer(so, DO_INGLES, true, texto);
  const e = dialogoDeBusca(soIngles);
  busca.ligarBusca(e.form, soIngles);
  e.tecla('Enter');
  assert.deepEqual(e.lista.itens.map((b) => b.cliques), [0, 0]);
  // a busca vazia com resultado escolhível: o primeiro, como antes
  const f = dialogoDeBusca(redesenhar);
  busca.ligarBusca(f.form, redesenhar);
  f.tecla('Enter');
  assert.deepEqual(f.lista.itens.map((b) => b.cliques), [1, 0, 0, 0]);
  // o "Outras contas (N) ›" pelo teclado: as setas o marcam (o já ligado é pulado) e o Enter o clica
  const sessoes = (texto) => itensDeLigarSessao(snapDe(), INGLES, SESSOES, { busca: texto, agora: AGORA });
  const o = dialogoDeBusca(sessoes);
  busca.ligarBusca(o.form, sessoes);
  for (let i = 0; i < 3; i++) o.tecla('ArrowDown');
  const outras = o.lista.itens.at(-1);
  assert.deepEqual(o.marcados(), [outras]);
  assert.equal(outras.dataset.outras, '1');
  o.tecla('Enter');
  assert.equal(outras.cliques, 1);
});

test('spec 025 (B4): na busca, a barra e a contrabarra valem o mesmo, nos dois sentidos, no nome, na origem e na pasta', () => {
  const q = busca.normalizarBusca;
  assert.equal(q('Projetos/api'), q('Projetos\\api'));
  const win = { nome: 'cadastro', origem: 'cli', cwd: 'D:\\Projetos\\api' };
  const wsl = { nome: 'cadastro', origem: 'wsl', cwd: '/home/u/Projetos/api' };
  assert.ok(busca.sessaoBate(q('Projetos/api'), win), '"/" acha "\\"');
  assert.ok(busca.sessaoBate(q('projetos\\api'), wsl), '"\\" acha "/"');
  assert.ok(busca.sessaoBate(q('d:/projetos/'), win));
  assert.ok(!busca.sessaoBate(q('Projetos/site'), win));
  assert.ok(busca.sessaoBate(q('api\\v2'), { nome: 'api/v2', origem: null, cwd: '' }), 'pelo nome');
  assert.ok(busca.sessaoBate(q('terminal (wsl)'), wsl), 'pela origem, como antes');
  assert.ok(busca.timerBate(q('Cliente A\\Site'), { nome: 'Cliente A/Site' }, null, null), 'o nome do timer também');
  // na lista: as duas pastas, uma com "\" e a outra com "/"
  assert.deepEqual(indicesDaLista(itensDeLigarSessao(snapDe(), INGLES, SESSOES, { busca: 'Projetos/site', agora: AGORA })), [1, 2]);
  assert.deepEqual(indicesDaLista(itensDeLigarSessao(snapDe(), INGLES, SESSOES, { busca: 'projetos\\site\\novo', agora: AGORA })), [2]);
  // o texto digitado fica como foi no "Nenhuma sessão com “…”" e no "+ Novo timer “…”"
  assert.match(itensDeLigarSessao(snapDe(), INGLES, SESSOES, { busca: 'x\\y', agora: AGORA }), /Nenhuma sessão com “x\\y”/);
  assert.match(itensDeLigarATimer(snapDe(), DO_INGLES, true, 'a/b'), /data-nome="a\/b"[^>]*><span class="it-n">\+ Novo timer “a\/b”/);
});

// ---- a onda de correção da revisão final da parte B ----

test('spec 025 (revisão final, I1): o foco da pergunta respondida vai a um destino à vista, também nos Ajustes', () => {
  // nos Ajustes o #bt-telas está escondido (a linha 2 do topo some): o destino é o Voltar
  assert.equal(componentes.destinoDoFocoDaPergunta('sai', '', true), 'voltar');
  assert.equal(componentes.destinoDoFocoDaPergunta('troca', '', true), 'voltar');
  assert.equal(componentes.destinoDoFocoDaPergunta('troca', '<b>b</b>', true), 'pergunta');
  assert.equal(componentes.destinoDoFocoDaPergunta('sai', '<b>b</b>', true), 'voltar');
  assert.equal(componentes.destinoDoFocoDaPergunta('sai', '', false), 'telas');
  assert.equal(componentes.destinoDoFocoDaPergunta('sai', ''), 'telas');
  const p = fonte('painel.js');
  const f = p.slice(p.indexOf('function desenharPerguntas()'), p.indexOf('\nfunction desenhar()'));
  assert.match(f, /destinoDoFocoDaPergunta\(acao, html, visao === 'ajustes'\)/);
  assert.match(f, /'#bt-voltar'/);
});

test('spec 025 (revisão final, I2): o cartão tem sempre a linha .ds, com a altura de uma linha reservada, e o rodapé fica embaixo', () => {
  const s = umEspaco();
  const cartoes = visaoCartoes(s, AGORA, new Set(), null, null).split('<div class="kc').slice(1);
  const parado = cartoes.find((c) => c.includes('data-timer="11" tabindex="0">'));
  // sem situação nem destino: a linha vem vazia e fora do leitor de tela
  assert.match(parado, /<div class="ds" aria-hidden="true"><\/div>/);
  assert.doesNotMatch(parado, /sem card ainda/);
  // com destino: a linha com o texto, visível ao leitor
  const comCard = umEspaco();
  comCard.grupos[0].timers[1] = { ...comCard.grupos[0].timers[1], link_card: 'Tarefa 1' };
  const c = visaoCartoes(comCard, AGORA, new Set(), null, null).split('<div class="kc').slice(1).find((x) => x.includes('data-timer="11" tabindex="0">'));
  assert.match(c, /<div class="ds">card: Tarefa 1<\/div>/);
  // a altura de uma linha reservada (tokens), e o rodapé alinhado pelo pé
  const a = css('app.css');
  assert.match(a, /\.kc \.ds \{[^}]*min-height: calc\(var\(--f-12\) \* 1\.35\)/);
  assert.match(a, /\.kc \.r \{[^}]*margin-top: auto;/);
});

test('spec 025 (revisão final, 3): o .aj-atu .chk desabilitado não força o --mu (o ajustes.css decide)', () => {
  const d = css('dialogo.css');
  const regra = d.match(/\.aj-atu \.chk:has\(input:disabled\) \{[^}]*\}/)?.[0] ?? '';
  assert.ok(regra, 'a regra existe');
  assert.doesNotMatch(regra, /color:/);
});

test('spec 025 (revisão final, 4): a busca tira os acentos com escapes, sem os caracteres combinantes literais', () => {
  const b = fonte('busca.js');
  assert.ok(b.includes('.replace(/[\\u0300-\\u036f]/g, \'\')'));
  assert.doesNotMatch(b, /[̀-ͯ]/);
  assert.equal(busca.normalizarBusca('Ação Ünica'), 'acao unica');
});

test('spec 025 (revisão final, 5): os Cartões sem timer não desenham a barra do dia vazia', () => {
  const vazio = { ...umEspaco(), grupos: [] };
  const v = visaoCartoes(vazio, AGORA, new Set(), null, null);
  assert.doesNotMatch(v, /class="kb"/);
  assert.ok(v.includes(componentes.semTimerNenhum()));
  // com timer, a barra segue
  assert.match(visaoCartoes(umEspaco(), AGORA, new Set(), null, null), /class="kb"/);
});

test('spec 025 (revisão final, 6): o "rodando" e o "Pausar tudo" escondidos pelo [hidden] não perdem para o display', () => {
  assert.match(css('app.css'), /\.rodando-n\[hidden\], \.acao\[hidden\] \{ display: none; \}/);
});

test('spec 025 (revisão final, M3): trocar o passo de um diálogo não repete a entrada do fundo nem a subida', () => {
  const e = fonte('editar.js');
  assert.match(e, /const trocando = Boolean\(atual\);\s*const anterior = /);
  assert.match(e, /fundo\.className = trocando \? 'dlg-fundo troca' : 'dlg-fundo';/);
  assert.match(movimento('dialogo.css'), /\.dlg-fundo\.troca, \.dlg-fundo\.troca \.dlg \{ animation: none; \}/);
});
