// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 016, rodada 1 (parte E, a interface): o "agora" no dock expandido (1A), as etiquetas da
// janela ("usando Blender", "pausado até sair do Blender", "encerrado hoje"), a pergunta do
// programa ou do site novo (2A), a seção "Programas e sites deste timer" do editar (3) e a seção
// "Programas e sites" dos Ajustes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DICIONARIOS, definirIdioma, TEXTOS } from './textos.js';
import { htmlDaPergunta, htmlDaFaixaDaPergunta, perguntaGrande, linhaDoAgora, programaDoBotao, etiquetaSituacao, motivoNaTela, naoContarDaPergunta } from './componentes.js';
import { etiquetaComposta, TRABALHO } from './formato.js';
import { iconeDaEtiqueta } from './icones.js';
import {
  corpoProgramasDoTimer,
  itensDeProgramasAbertos,
  marcaDasRegras,
  desfazerDaRegra,
  ehNavegador,
  ligarEscolhedor,
  comoLigarPrograma,
  carregarRegrasDoTimer,
} from './editar.js';
import * as ajustes from './ajustes.js';
import { desenhosDoDock } from './teste-dock.js';

const fonte = (nome) => readFileSync(new URL(nome, import.meta.url), 'utf8');
/** O corpo da regra `sel` (no começo da linha) do CSS `arquivo`. */
const regraCss = (arquivo, sel) =>
  readFileSync(new URL(`../css/${arquivo}`, import.meta.url), 'utf8').match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`))?.[1] ?? '';

/** Roda `f` com o idioma `id` e volta ao português (os outros testes contam com ele). */
function em(id, f) {
  definirIdioma(id);
  try {
    return f();
  } finally {
    definirIdioma('pt-BR');
  }
}

const AGORA = Date.UTC(2026, 11, 18, 15, 0);
const M = 60_000;
const H = 60 * M;

// ---- a pergunta do programa ou do site novo (2A) ----

/** A pergunta como o núcleo manda (as opções já traduzidas). */
const pergunta = (programa, naoContar = 'Não contar este programa') => ({
  id: 9,
  tipo: 'programa_novo',
  texto: 'Em qual timer contar?',
  opcoes: [
    ['escolher', 'Escolher o timer…'],
    ['novo', '+ Novo timer…'],
    ['agora_nao', 'Agora não'],
    ['nao_contar', naoContar],
  ],
  sessao_id: null,
  pastas: [],
  cores: [],
  programa,
});
const BLENDER = { tipo: 'programa', valor: 'blender', nome: 'Blender', navegador: null };
const YOUTUBE = { tipo: 'site', valor: 'youtube.com', nome: 'youtube.com', navegador: 'Microsoft Edge' };

/** Os botões do HTML, na ordem: `{ acao, valor, classe, texto, attrs }`. */
const botoes = (html) =>
  [...html.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, texto]) => ({
    acao: attrs.match(/data-acao="([^"]*)"/)?.[1] ?? null,
    valor: attrs.match(/data-valor="([^"]*)"/)?.[1] ?? null,
    classe: attrs.match(/class="([^"]*)"/)?.[1] ?? '',
    texto: texto.replace(/<[^>]+>/g, ''),
    attrs,
  }));

test('spec 016 (2A): a pergunta do programa novo no cartão grande, com os quatro botões', () => {
  const p = pergunta(BLENDER);
  assert.ok(perguntaGrande(p), 'o cartão da sessão nova');
  const h = htmlDaPergunta(p);
  assert.match(h, /<div class="sn-sobre">Programa novo<\/div><div class="sn-titulo">Em qual timer contar\?<\/div>/);
  assert.match(h, /<dt>Programa<\/dt><dd[^>]*>Blender <span class="mu">\(blender\.exe\)<\/span><\/dd>/);
  assert.doesNotMatch(h, /Aberto no/, 'o "Aberto no" é só do site');
  const bs = botoes(h);
  assert.deepEqual(
    bs.map((b) => [b.acao, b.valor, b.texto]),
    // o `data-valor` do programa é a chave dele; o do "Agora não", a resposta
    [
      ['ligar-programa', 'blender', 'Escolher o timer…'],
      ['novo-timer-programa', 'blender', '+ Novo timer…'],
      ['responder', 'agora_nao', 'Agora não'],
      ['nao-contar', 'blender', 'Não contar este programa'],
    ],
  );
  // o principal destacado e largo; o "Não contar" discreto, embaixo
  assert.match(bs[0].classe, /\by\b.*\bsn-principal\b/);
  assert.match(bs[3].classe, /\bsn-nao\b/);
  // cada botão leva a pergunta e o programa (o dock e a janela principal leem do dataset)
  for (const b of bs) assert.match(b.attrs, /data-pergunta="9"/);
  for (const b of [bs[0], bs[1], bs[3]]) assert.match(b.attrs, /data-tipo="programa" data-valor="blender" data-nome="Blender"/);
  const d = { pergunta: '9', tipo: 'programa', valor: 'blender', nome: 'Blender' };
  assert.deepEqual(programaDoBotao(d), { tipo: 'programa', valor: 'blender', nome: 'Blender' });
});

test('spec 016 (2A): a pergunta do site novo diz o site e o navegador em que ele está aberto', () => {
  const h = htmlDaPergunta(pergunta(YOUTUBE, 'Não contar este site'));
  assert.match(h, /<div class="sn-sobre">Site novo<\/div>/);
  assert.match(h, /<dt>Site<\/dt><dd[^>]*>youtube\.com<\/dd>/);
  assert.match(h, /<dt>Aberto no<\/dt><dd>Microsoft Edge<\/dd>/);
  assert.doesNotMatch(h, /\.exe/);
  assert.deepEqual(botoes(h).map((b) => b.texto).at(-1), 'Não contar este site');
  // sem o navegador (o núcleo não soube), sem a linha
  assert.doesNotMatch(htmlDaPergunta(pergunta({ ...YOUTUBE, navegador: null })), /Aberto no/);
  em('en', () => {
    const p = htmlDaPergunta(pergunta(BLENDER));
    assert.match(p, /<div class="sn-sobre">New program<\/div>/);
    assert.match(p, /<dt>Program<\/dt>/);
    const s = htmlDaPergunta(pergunta(YOUTUBE));
    assert.match(s, /<div class="sn-sobre">New site<\/div>/);
    assert.match(s, /<dt>Site<\/dt>/);
    assert.match(s, /<dt>Open in<\/dt><dd>Microsoft Edge<\/dd>/);
  });
});

test('spec 016 (2A): na faixa da janela principal, os mesmos caminhos (nunca o "escolher" cru no responder)', () => {
  const h = htmlDaFaixaDaPergunta(pergunta(BLENDER));
  assert.match(h, /Programa novo · Blender/);
  const acoes = botoes(h).map((b) => [b.acao, b.valor]);
  assert.deepEqual(acoes, [
    ['ligar-programa', 'blender'],
    ['novo-timer-programa', 'blender'],
    ['responder', 'agora_nao'],
    ['nao-contar', 'blender'],
  ]);
  // a janela principal e o dock tratam as três ações do programa
  for (const f of ['painel.js', 'dock.js']) {
    for (const a of ['ligar-programa', 'novo-timer-programa', 'nao-contar']) assert.match(fonte(f), new RegExp(`case '${a}'`), `${f}: ${a}`);
  }
  // o "Não contar" responde `nao_contar` (o núcleo põe na lista) e a faixa desfaz pelo comando
  assert.match(fonte('componentes.js'), /valor: 'nao_contar'/);
  assert.match(fonte('componentes.js'), /chamar\('nunca_contar', \{ \.\.\.prog, nunca: false \}\)/);
});

// ---- a linha "agora" do dock expandido (1A) ----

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
  programa: null,
  ...extra,
});

const snapDoDock = (extra = {}) => ({
  agora: AGORA,
  rodando: 0,
  lendo: null,
  escrevendo: false,
  foco_agora: null,
  avisos: [],
  config: { dock_botoes: 'dois', espera_dock_min: 30 },
  espacos: [{ id: 1, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivado: false }],
  perguntas: [],
  grupos: [{ id: 1, nome: 'Clientes', espaco_id: 1, timers: [timer(1, { nome: 'Trabalho' })] }],
  ...extra,
});

test('spec 016 (1A): a linha "agora" só no dock expandido, com o "Ligar"', () => {
  const foco = { tipo: 'programa', valor: 'blender', nome: 'Blender' };
  const { recolhido, expandido } = desenhosDoDock(snapDoDock({ foco_agora: foco }), AGORA);
  // o 1A do mockup: o ícone genérico do tipo à esquerda, o texto e o "Ligar" como botão à direita
  assert.match(expandido, /<div class="dx-agora"[^>]*><svg class="ico"[^>]*data-ic="abrir">[\s\S]*?<\/svg><span class="dx-agora-t"><span>agora:<\/span><b>Blender<\/b><span>· não conta<\/span><\/span><button type="button" class="dx-agora-bt" data-acao="ligar-programa"/);
  assert.match(expandido, /data-tipo="programa" data-valor="blender" data-nome="Blender" aria-label="Ligar Blender a…">Ligar<\/button><\/div>/);
  assert.doesNotMatch(recolhido, /Blender|dx-agora/, 'o recolhido não muda');
  // sem o foco de fora, nada
  assert.doesNotMatch(desenhosDoDock(snapDoDock(), AGORA).expandido, /dx-agora/);
  assert.equal(linhaDoAgora(null), '');
  // depois do "lendo:", na área das perguntas
  assert.match(fonte('dock.js'), /pergunta \+ lendoAgora\(\) \+ linhaDoAgora\(snap\.foco_agora\)/);
  // o site: o domínio
  const site = linhaDoAgora({ tipo: 'site', valor: 'youtube.com', nome: 'youtube.com' });
  assert.match(site, /<span>agora:<\/span><b>youtube\.com<\/b>/);
  assert.match(site, /data-ic="link"/);
  // o desenho: a linha com fundo e cantos, o texto que corta com reticências e o botão encostado à
  // direita, com o alvo de 28 px
  const regra = (sel) => regraCss('dock.css', sel);
  assert.match(regra('.dx-agora'), /background: var\(--pn2\);/);
  assert.match(regra('.dx-agora'), /border-radius: var\(--r-md\);/);
  // o nome comprido corta com reticências; o "não conta" fica
  assert.match(regra('.dx-agora-t'), /min-width: 0;/);
  assert.match(regra('.dx-agora b'), /min-width: 0;[\s\S]*text-overflow: ellipsis;/);
  assert.match(regra('.dx-agora-t > span'), /flex-shrink: 0;/);
  assert.match(regra('.dx-agora-bt'), /margin-left: auto;/);
  assert.match(regra('.dx-agora-bt'), /flex-shrink: 0;/);
  assert.match(regra('.dx-agora-bt'), /min-height: 1\.75rem;/);
  em('en', () => {
    const h = linhaDoAgora(foco);
    assert.match(h, /<span>now:<\/span><b>Blender<\/b><span>· not counting<\/span>/);
    assert.match(h, /aria-label="Link Blender to…">Link<\/button>/);
  });
});

test('spec 016 (24/12): a linha "agora" também na janela principal, no vão da linha 1 do topo', () => {
  const idx = fonte('../index.html');
  // na linha 1, entre os botões e o respiro antes do total: entra e sai sem mover a lista
  const l1 = idx.slice(idx.indexOf('class="top-l1"'), idx.indexOf('class="top-l2"'));
  assert.match(l1, /id="bt-ajustes"[\s\S]*id="agora" role="region" aria-label="Programa ou site em uso" data-rotulo="agoraRotulo" hidden><\/div>\s*<div class="sp"><\/div>\s*<div class="day">/);
  const p = fonte('painel.js');
  const f = p.slice(p.indexOf('function desenharAgora()'), p.indexOf('\nfunction desenhar()'));
  // a mesma linha do dock, menos nos Ajustes; o mesmo desenho não toca no DOM (o hover e o foco ficam)
  assert.match(f, /const html = linhaDoAgora\(snap\.foco_agora\);/);
  assert.match(fonte('../css/app.css'), /\.l1-agora\[hidden\], \.top\.nos-ajustes \.l1-agora \{ display: none; \}/);
  assert.match(f, /if \(el\.dataset\.html === html\) return;/);
  assert.match(f, /el\.hidden = !html;/);
  assert.match(f, /if \(tinhaFoco\) \(el\.querySelector\('button'\) \?\? \$\('#bt-telas'\)\)/);
  assert.match(p, /function desenhar\(\) \{\n  if \(!snap \|\| !visao\) return;\n[^]{0,420}?\n  desenharPerguntas\(\);\n  desenharAgora\(\);/);
  // o "Ligar" abre a lista aqui mesmo
  assert.match(p, /case 'ligar-programa':[\s\S]{0,120}ligarProgramaATimer\(lerSnap, programaDoBotao\(alvo\.dataset\)/);
  // sem lugar, o nome corta; o "não conta", o "Ligar" e o total ficam
  const regra = (sel) => regraCss('app.css', sel);
  assert.match(regra('.top-l1 > .l1-agora'), /flex: 0 1 auto;[\s\S]*min-width: 0;/);
  assert.match(regra('.l1-agora .dx-agora b'), /min-width: 0;[\s\S]*text-overflow: ellipsis;/);
  assert.match(regra('.l1-agora .dx-agora-t > span'), /flex-shrink: 0;/);
  assert.match(regra('.l1-agora .dx-agora-bt'), /flex-shrink: 0;[\s\S]*min-height: 1\.75rem;/);
});

test('spec 016 (1A): o "Ligar" vai à janela principal pelo caminho do "Outro timer…", com o programa no pedido', () => {
  const dock = fonte('dock.js');
  // o mesmo pedido da sessão (`pedir_ligar_sessao`), com o programa; o "+ Novo timer…" abre o novo direto
  assert.match(dock, /case 'ligar-programa':\n\s+await escolherTimer\(pedidoDoPrograma\(d\)\);/);
  assert.match(dock, /case 'novo-timer-programa':\n\s+await escolherTimer\(\{ \.\.\.pedidoDoPrograma\(d\), abrir_novo: true \}\);/);
  // a faixa de quando a regra é criada pela janela principal aparece no dock (a principal volta a se esconder)
  assert.match(dock, /listen\('faixa-de-regra'/);
  assert.match(fonte('painel.js'), /emitTo\('dock', 'faixa-de-regra'/);
  const rust = readFileSync(new URL('../../src-tauri/src/janelas.rs', import.meta.url), 'utf8');
  assert.match(rust, /pub programa: Option<ProgramaDoPedido>/);
  assert.match(rust, /pub abrir_novo: bool/);
});

// ---- as etiquetas ----

const usando = timer(2, { rodando: true, situacao: 'usando', programa: 'Blender', motivo: 'janela', trechos: [{ inicio: AGORA - H, fim: null, origem: 'janela', atividade_id: TRABALHO }] });
const ateSair = timer(3, { situacao: 'pausado_ate_sair', programa: 'Blender', pausado_em: AGORA - 2 * M });
const encerrado = timer(4, { situacao: 'encerrado_hoje', programa: 'Blender', encerrado: true });

test('spec 016: as etiquetas da janela, com o nome do programa, curtas e longas', () => {
  const et = (t, forma) => etiquetaComposta(t, AGORA, 0, forma);
  assert.equal(et(usando, 'curta').texto, 'usando Blender');
  assert.equal(et(usando, 'longa').texto, 'usando Blender');
  assert.equal(et(ateSair, 'curta').texto, 'pausado');
  assert.equal(et(ateSair, 'longa').texto, 'pausado até sair do Blender');
  // o recolhido do dock (só o ícone) diz o inteiro na dica
  assert.equal(et(ateSair, 'curta').dica, 'pausado até sair do Blender');
  // com o pausado do dock recolhido (o `pausado` do `timersParaDock`), igual
  assert.equal(et({ ...ateSair, pausado: true }, 'curta').texto, 'pausado');
  assert.equal(et({ ...ateSair, pausado: true }, 'longa').texto, 'pausado até sair do Blender');
  assert.equal(et(encerrado, 'curta').texto, 'encerrado hoje');
  assert.equal(et(encerrado, 'longa').texto, 'encerrado hoje');
  // os ícones: o foco para o "usando", a pausa para o pausado, o ■ para o encerrado
  assert.equal(iconeDaEtiqueta(et(usando)), 'foco');
  assert.equal(iconeDaEtiqueta(et(ateSair)), 'pausa');
  assert.equal(iconeDaEtiqueta(et(encerrado)), 'parar');
  // o ▶ ligado com o programa em foco: as duas partes
  const comManual = { ...usando, manual_atividade_id: TRABALHO };
  assert.equal(et(comManual, 'longa').texto, '▶ ligado · usando Blender');
  em('en', () => {
    assert.equal(et(usando, 'curta').texto, 'using Blender');
    assert.equal(et(ateSair, 'curta').texto, 'paused');
    assert.equal(et(ateSair, 'longa').texto, 'paused until you leave Blender');
    assert.equal(et(encerrado, 'longa').texto, 'ended today');
  });
});

test('spec 016: as etiquetas no Painel, no dock expandido e o motivo do painel do timer', () => {
  assert.match(etiquetaSituacao(usando, AGORA), /<small class="ksit usando" title="usando Blender"><span class="s-usando">usando Blender<\/span><\/small>/);
  assert.match(etiquetaSituacao(ateSair, AGORA), /<small class="ksit pausado" title="pausado até sair do Blender"><span class="s-pausado">pausado<\/span><\/small>/);
  assert.match(etiquetaSituacao(encerrado, AGORA), /<span class="s-encerrado_hoje">encerrado hoje<\/span>/);
  const s = snapDoDock({ grupos: [{ id: 1, nome: 'Clientes', espaco_id: 1, timers: [usando, ateSair] }], rodando: 1 });
  const { expandido } = desenhosDoDock(s, AGORA);
  assert.match(expandido, /<span class="sit usando" title="usando Blender"><span class="s-usando">usando Blender<\/span><\/span>/);
  assert.match(expandido, /<span class="sit pausado" title="pausado até sair do Blender"><span class="s-pausado">pausado até sair do Blender<\/span><\/span>/);
  // o motivo embaixo do relógio: "usando Blender" (o nome), não o genérico
  assert.equal(motivoNaTela(usando, AGORA), 'usando Blender');
  // os motivos novos do núcleo, nos dois idiomas
  for (const id of ['pt-BR', 'en']) {
    em(id, () => {
      for (const k of ['janela', 'reuniao+janela']) {
        assert.ok(TEXTOS.motivo(k) && TEXTOS.motivo(k) !== k, `${id}: motivo ${k}`);
      }
      for (const k of ['janela', 'reuniao+janela']) assert.ok(TEXTOS.motivoAuto(k), `${id}: motivoAuto ${k}`);
    });
  }
  assert.equal(TEXTOS.motivo('reuniao+janela'), `reunião · ${TEXTOS.motivo('janela')}`);
  // o "auto" do cartão com a reunião e um programa ligado (o `cartoes.js` mostra quando há a dica)
  assert.equal(TEXTOS.motivoAuto('reuniao+janela'), 'ligou sozinho durante a reunião (programa ou site em uso)');
  em('en', () => assert.equal(TEXTOS.motivoAuto('reuniao+janela'), 'started on its own during the meeting (program or site in use)'));
  // os tons: o "usando" como os do Claude; o encerrado apagado
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  assert.match(css, /\.s-usando\b/);
  assert.match(css, /\.s-encerrado_hoje\b/);
});

// ---- o editar do timer: "Programas e sites deste timer" (3) ----

const REGRAS = [
  { id: 1, tipo: 'programa', valor: 'blender', nome: 'Blender', timer_id: 10, timer_nome: 'Trabalho', arquivado: false },
  { id: 2, tipo: 'site', valor: 'youtube.com', nome: null, timer_id: 10, timer_nome: 'Trabalho', arquivado: false },
  { id: 3, tipo: 'programa', valor: 'krita', nome: 'Krita', timer_id: 11, timer_nome: 'Pessoal', arquivado: false },
];
const PROGRAMAS = [
  { processo: 'blender', nome: 'Blender', icone: 'data:image/png;base64,AA==' },
  { processo: 'krita', nome: 'Krita', icone: null },
  { processo: 'msedge', nome: 'Microsoft Edge', icone: null },
  { processo: 'code', nome: 'Visual Studio Code', icone: null },
];

test('spec 016 (3): a seção do editar com as regras deste timer, cada uma com o ícone e o "Tirar"', () => {
  const h = corpoProgramasDoTimer(REGRAS, 10, PROGRAMAS);
  assert.match(h, /Programas e sites deste timer/);
  const itens = [...h.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => m[1]);
  assert.equal(itens.length, 2, 'só as deste timer');
  // o Blender aberto: o ícone dele; o site: o genérico do conjunto
  assert.match(itens[0], /<img class="pg-img" src="data:image\/png;base64,AA==" alt="">/);
  assert.match(itens[0], /Blender <small>blender\.exe<\/small>/);
  assert.match(itens[0], /data-prog="tirar" data-id="1" aria-label="Tirar Blender">Tirar<\/button>/);
  assert.match(itens[1], /data-ic="link"/);
  assert.match(itens[1], /youtube\.com <small>site<\/small>/);
  // fechado: os dois botões, sem a lista nem o campo
  assert.match(h, /data-prog="programas" aria-expanded="false">\+ Programa aberto…<\/button>/);
  assert.match(h, /data-prog="site" aria-expanded="false">\+ Site…<\/button>/);
  assert.doesNotMatch(h, /role="combobox"/);
  // o programa sem janela aberta: o ícone genérico
  assert.match(corpoProgramasDoTimer(REGRAS, 10, []), /<li><span class="pg-ic">.*data-ic="abrir"/);
  // vazia
  assert.match(corpoProgramasDoTimer([], 10, []), /<p class="pt-vazio">Nenhum programa ou site\.<\/p>/);
  assert.match(corpoProgramasDoTimer(REGRAS, 99, []), /Nenhum programa ou site\./);
  em('en', () => {
    const e = corpoProgramasDoTimer([], 10, []);
    assert.match(e, /Programs and sites for this timer/);
    assert.match(e, /No programs or sites\./);
    assert.match(e, /\+ Open program…/);
  });
});

test('spec 016 (3): a lista dos programas abertos: o já ligado desabilitado, o "ligado a" e o navegador inteiro', () => {
  const marcar = marcaDasRegras(REGRAS, 10);
  const h = itensDeProgramasAbertos(PROGRAMAS, marcar, '');
  const itens = [...h.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)];
  assert.equal(itens.length, 4);
  const [blender, krita, edge, code] = itens;
  assert.match(blender[1], /role="option" aria-selected="false" tabindex="-1" aria-disabled="true" disabled/);
  assert.match(blender[2], /<small class="it-t">ligado a este timer<\/small>/);
  assert.doesNotMatch(krita[1], /disabled/, 'o de outro timer passa para este');
  assert.match(krita[2], /<small class="it-t">ligado a Pessoal<\/small>/);
  assert.match(edge[2], /<span class="it-n">Microsoft Edge<\/span><small class="it-p">msedge\.exe · o navegador inteiro<\/small>/);
  assert.match(code[2], /<small class="it-p">code\.exe<\/small>/);
  // cada opção leva a posição (o id estável do combobox)
  assert.match(blender[1], /data-i="0"/);
  assert.ok(ehNavegador('msedge') && ehNavegador('firefox') && !ehNavegador('blender'));
  // a busca pelo nome ou pelo .exe
  assert.equal([...itensDeProgramasAbertos(PROGRAMAS, marcar, 'kri').matchAll(/<button/g)].length, 1);
  assert.equal([...itensDeProgramasAbertos(PROGRAMAS, marcar, 'msedge').matchAll(/<button/g)].length, 1);
  assert.match(itensDeProgramasAbertos(PROGRAMAS, marcar, 'zzz'), /Nenhum programa com “zzz”/);
  assert.match(itensDeProgramasAbertos([], marcar, ''), /Nenhum programa com janela aberta\./);
  em('en', () => {
    const e = itensDeProgramasAbertos(PROGRAMAS, marcar, '');
    assert.match(e, /linked to Pessoal/);
    assert.match(e, /msedge\.exe · the whole browser/);
    assert.match(e, /linked to this timer/);
  });
});

test('spec 016 (3): o "+ Programa aberto…" com a busca (combobox) e o "+ Site…" com as sugestões e o erro junto', () => {
  const p = corpoProgramasDoTimer(REGRAS, 10, PROGRAMAS, { aberto: 'programa' });
  assert.match(p, /data-prog="programas" aria-expanded="true"/);
  assert.match(p, /<div class="pg-painel" data-sem-envio>/);
  assert.match(p, /role="combobox"[^>]*aria-controls="lista-ligar" placeholder="Buscar programa"/);
  assert.match(p, /<div class="lista" id="lista-ligar" role="listbox" aria-label="Programas">/);
  const s = corpoProgramasDoTimer(REGRAS, 10, PROGRAMAS, { aberto: 'site', sites: ['exemplo.com', 'curso.exemplo.com'], site: 'exem', erro: 'Site inválido.' });
  assert.match(s, /data-prog="site" aria-expanded="true"/);
  assert.match(s, /<input type="text" name="pg-site" class="busca" placeholder="youtube\.com" aria-label="Site"[^>]*value="exem"/);
  assert.match(s, /aria-describedby="pg-site-erro pg-site-dica"/);
  assert.match(s, /<p class="pt-erro" id="pg-site-erro" role="alert">Site inválido\.<\/p>/);
  assert.match(s, /Abertos há pouco/);
  assert.match(s, /data-site="exemplo\.com"/);
  assert.match(s, /data-site="curso\.exemplo\.com"/);
  assert.match(s, /data-prog="site-ok">Ligar<\/button>/);
  // sem sugestão, sem o título delas
  assert.doesNotMatch(corpoProgramasDoTimer(REGRAS, 10, PROGRAMAS, { aberto: 'site', sites: [] }), /Abertos há pouco/);
  // o Enter no campo não envia o editar (o diálogo respeita o `data-sem-envio`)
  assert.match(fonte('editar.js'), /!ev\.target\.closest\('\[data-sem-envio\]'\)/);
  // a seção logo abaixo das pastas, no editar
  assert.match(fonte('editar.js'), /data-bloco="pastas-timer">\$\{corpoPastasDoTimer\(\[\], t\.id\)\}<\/div>` \+\n\s+`<div class="campo programas-timer" data-bloco="programas-timer">/);
});

test('spec 016 (3): o "Desfazer" de ligar devolve a regra ao timer de antes, ou a tira', () => {
  const nova = { tipo: 'programa', valor: 'code', nome: 'Visual Studio Code' };
  const depois = [...REGRAS, { id: 4, ...nova, timer_id: 10, timer_nome: 'Trabalho', arquivado: false }];
  assert.deepEqual(desfazerDaRegra(REGRAS, depois, nova), ['remover_regra_janela', { id: 4 }]);
  const movida = { tipo: 'programa', valor: 'krita', nome: 'Krita' };
  const depois2 = REGRAS.map((r) => (r.id === 3 ? { ...r, timer_id: 10, timer_nome: 'Trabalho' } : r));
  assert.deepEqual(desfazerDaRegra(REGRAS, depois2, movida), ['salvar_regra_janela', { tipo: 'programa', valor: 'krita', nome: 'Krita', timer_id: 11 }]);
  assert.equal(desfazerDaRegra([], [], nova), null);
  // as faixas
  assert.equal(TEXTOS.passaAContarEm('Blender', 'Trabalho'), 'Blender passa a contar em Trabalho.');
  assert.equal(TEXTOS.saiuDesteTimer('Blender'), 'Blender saiu deste timer.');
  // nos Ajustes não há "este timer": o nome dele
  assert.equal(TEXTOS.saiuDoTimer('Blender', 'Trabalho'), 'Blender saiu de Trabalho.');
  assert.match(fonte('ajustes.js'), /case 'pg-tirar-regra': \{[\s\S]*?faixa\(TEXTOS\.saiuDoTimer\(r\.nome \|\| r\.valor, r\.timer_nome\)/);
  assert.equal(TEXTOS.nuncaConta('Blender'), 'Blender nunca conta.');
  assert.equal(TEXTOS.ligarProgramaA('Blender'), 'Ligar Blender a…');
  em('en', () => {
    assert.equal(TEXTOS.passaAContarEm('Blender', 'Trabalho'), 'Blender now counts in Trabalho.');
    assert.equal(TEXTOS.saiuDesteTimer('Blender'), 'Blender removed from this timer.');
    assert.equal(TEXTOS.saiuDoTimer('Blender', 'Trabalho'), 'Blender removed from Trabalho.');
    assert.equal(TEXTOS.nuncaConta('Blender'), 'Blender never counts.');
    assert.equal(TEXTOS.ligarProgramaA('Blender'), 'Link Blender to…');
  });
});

// ---- rodada 1 de conserto: o foco, o Esc, a ordem do carregar e a decisão de ligar ----

/** Um elemento de mentira: os ouvintes de verdade (EventTarget), o foco contado e os filhos pelo seletor. */
function elemento(filhos = {}) {
  const el = Object.assign(new EventTarget(), {
    focado: 0,
    value: '',
    focus: () => (el.focado += 1),
    querySelector: (sel) => filhos[sel] ?? null,
    querySelectorAll: () => [],
    setSelectionRange() {},
    setAttribute() {},
    removeAttribute() {},
  });
  return el;
}
const tecla = (key) => Object.assign(new Event('keydown', { cancelable: true }), { key });

/** O painel aberto (`aberto`: 'programa' ou 'site') ligado pelo `ligarEscolhedor`, com o campo e o fechar contado. */
function painelLigado(aberto, focar) {
  const campo = elemento();
  const painel = elemento({ '[data-busca]': campo, '.lista': elemento(), '[name="pg-site"]': campo, '.pg-sug': elemento() });
  const r = { campo, painel, fechou: 0 };
  ligarEscolhedor(elemento({ '.pg-painel': painel }), { aberto }, { itens: () => '', aoSite: () => {}, aoFechar: () => (r.fechou += 1), focar });
  return r;
}

test('spec 016 (3): o painel do "+ Programa aberto…" e do "+ Site…": o foco só ao abrir, e o Esc fecha só o painel', () => {
  for (const aberto of ['programa', 'site']) {
    // redesenhado com o painel aberto (um "Tirar", um "Desfazer" da faixa): o foco fica onde está
    assert.equal(painelLigado(aberto).campo.focado, 0, aberto);
    // aberto agora pela pessoa (ou com o erro do site): o foco no campo
    assert.equal(painelLigado(aberto, true).campo.focado, 1, aberto);
    // o Esc dentro do painel fecha só o painel
    const p = painelLigado(aberto, true);
    const esc = tecla('Escape');
    p.painel.dispatchEvent(esc);
    assert.equal(p.fechou, 1, aberto);
    assert.ok(esc.defaultPrevented, aberto);
    // as outras teclas não fecham
    p.painel.dispatchEvent(tecla('a'));
    assert.equal(p.fechou, 1, aberto);
  }
  const ed = fonte('editar.js');
  // o diálogo deixa o Esc com o painel (um segundo Esc, já fora dele, fecha o diálogo)
  assert.match(ed, /if \(ev\.key === 'Escape'\) \{\n(?:\s+\/\/[^\n]*\n)*\s+if \(ev\.target\.closest\?\.\('\[data-sem-envio\]'\)\) return;/);
  // no editar: o desenho não foca; o abrir e o erro do site, sim; fechado, o foco volta ao botão
  assert.match(ed, /const desenhar = \(focar = false\) => \{/);
  assert.match(ed, /estado\.aberto = qual;\n\s+desenhar\(true\);/);
  assert.match(ed, /estado\.erro = TEXTOS\.digaOSite;\n\s+return desenhar\(true\);/);
  assert.match(ed, /aoFechar: fecharEFocar/);
  // nos Ajustes, o mesmo
  assert.match(fonte('ajustes.js'), /aoFechar: \(\) => fecharEFocar\(\)/);
});

test('spec 016 (3): as regras aparecem na hora, com o ícone genérico; os ícones chegam depois, e a falha deles não aparece', async () => {
  // antes das regras chegarem: nem a lista nem o "Nenhum programa ou site."
  const carregando = corpoProgramasDoTimer([], 10, [], { carregando: true });
  assert.doesNotMatch(carregando, /Nenhum programa ou site/);
  assert.match(carregando, /\+ Programa aberto…/);
  // as regras desenham antes dos programas abertos, que podem demorar
  const ordem = [];
  let falharProgramas;
  const chamarFalso = (cmd) =>
    cmd === 'regras_janela' ? Promise.resolve(REGRAS) : new Promise((_, falhar) => (falharProgramas = () => falhar(new Error('sem acesso'))));
  const avisos = { aoRegras: (r) => ordem.push(['regras', r.length]), aoProgramas: (p) => ordem.push(['programas', p.length]), aoErro: (e) => ordem.push(['erro', e.message]) };
  const fim = carregarRegrasDoTimer(chamarFalso, avisos);
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(ordem, [['regras', 3]]);
  falharProgramas();
  await fim;
  assert.deepEqual(ordem, [['regras', 3]], 'sem os ícones, o genérico, sem erro na tela');
  // os ícones que chegam redesenham
  ordem.length = 0;
  await carregarRegrasDoTimer((cmd) => Promise.resolve(cmd === 'regras_janela' ? REGRAS : PROGRAMAS), avisos);
  assert.deepEqual(ordem, [['regras', 3], ['programas', 4]]);
  // a falha das regras é o erro da seção
  ordem.length = 0;
  await carregarRegrasDoTimer((cmd) => (cmd === 'regras_janela' ? Promise.reject(new Error('falhou')) : Promise.resolve([])), avisos);
  assert.deepEqual(ordem, [['erro', 'falhou'], ['programas', 0]]);
  // os Ajustes não esperam os programas abertos para abrir: eles chegam depois do desenho
  const aj = fonte('ajustes.js');
  assert.doesNotMatch(aj.match(/async function carregar\(\) \{[\s\S]*?\n\}/)[0], /programas_abertos/);
  assert.match(aj.match(/export async function montarAjustes\([\s\S]*?\n\}/)[0], /chamar\('programas_abertos'\)/);
});

test('spec 016: ligar o programa a um timer responde a pergunta de pé; resolvida, ou sem ela, grava a regra', () => {
  const prog = { tipo: 'programa', valor: 'blender', nome: 'Blender' };
  const salvar = (timer_id) => ['salvar_regra_janela', { tipo: 'programa', valor: 'blender', nome: 'Blender', timer_id }];
  const dePe = { perguntas: [{ id: 9, tipo: 'programa_novo' }] };
  // a pergunta de pé: a resposta, e o núcleo cria a regra
  assert.deepEqual(comoLigarPrograma(dePe, 9, prog, 10), ['responder', { pergunta_id: 9, valor: 'ligar:10:regra' }]);
  // sem pergunta (o "Ligar" da linha "agora"): a regra
  assert.deepEqual(comoLigarPrograma(dePe, null, prog, 10), salvar(10));
  // a pergunta resolvida entre abrir a lista e escolher (no dock, ou sozinha): a regra, sem responder
  assert.deepEqual(comoLigarPrograma({ perguntas: [] }, 9, prog, 10), salvar(10));
  assert.deepEqual(comoLigarPrograma({ perguntas: [{ id: 3, tipo: 'sessao_nova' }] }, 9, prog, 11), salvar(11));
  // o site: sem nome na regra
  assert.deepEqual(comoLigarPrograma({}, null, { tipo: 'site', valor: 'youtube.com', nome: 'youtube.com' }, 11), [
    'salvar_regra_janela',
    { tipo: 'site', valor: 'youtube.com', nome: null, timer_id: 11 },
  ]);
  // o ligarProgramaATimer segue a decisão
  assert.match(fonte('editar.js'), /const \[comando, args\] = comoLigarPrograma\(snap, perguntaId, prog, timerId\);/);
});

test('spec 016: a pergunta grande no dock expandido fica inteira à vista; quem rola é a lista', () => {
  // com a pergunta grande (a do programa, a da sessão), a lista segura menos linhas
  assert.match(regraCss('dock.css', '.dx-asks:has(.dx-ask.sn) + .dx-lista'), /min-height: min\(3\.5rem, 25%\);/);
  assert.match(regraCss('dock.css', '.dx-lista'), /min-height: min\(11rem, 55%\);/);
});

// ---- os Ajustes: "Programas e sites" ----

const SNAP_AJUSTES = {
  idioma: 'pt-BR',
  dia_inicio: 0,
  leitura_app: null,
  contas: [],
  espacos: [{ id: 1, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivado: false }],
  grupos: [{ id: 1, nome: 'Clientes', espaco_id: 1, timers: [timer(10, { nome: 'Trabalho', cor: '#2fd19b' })] }],
  atividades: [{ id: 1, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivada: false }],
  config: {
    idioma: 'pt-BR', tema: 'sistema', dock_modo: 'sempre', dock_botoes: 'um', dock_situacao: true, dock_espaco: 'timer',
    espera_dock_min: 30, espera_app_min: 0, pausado_dock_min: 10, ao_fechar: 'perguntar', ao_minimizar: 'perguntar',
    programas_claude: ['claude'], pastas_ignoradas: [], zerar_na_virada: false, uso_s: 180, inatividade_s: 600, sessao_parada_s: 600,
    arredondamento_min: 5, conversa_nova: 'confirmar', painel_linha: true, total_topo: 'os_dois', atualizar_auto: true, contar_copia: true,
    modo_dev: false, dicas_ligadas: true, varios_play: false, parar_play_claude: false, religar_hooks: false,
    perguntar_programa_s: 60,
    programas_ignorados: [{ valor: 'explorer', nome: 'Windows Explorer' }],
    sites_ignorados: [{ valor: 'exemplo.com', nome: 'exemplo.com' }],
  },
};

test('spec 016: "Programas e sites" nos Ajustes, logo depois das Conexões (o Claude Code)', () => {
  const h = ajustes.htmlDosAjustes(SNAP_AJUSTES);
  const nav = [...h.matchAll(/data-aj="ir" data-id="(\w+)"/g)].map((m) => m[1]);
  assert.equal(nav[nav.indexOf('claude') + 1], 'programas');
  assert.match(h, /<section class="aj-sec" id="aj-programas" aria-labelledby="aj-programas-t"><h3 id="aj-programas-t">Programas e sites<\/h3>/);
  const sec = h.slice(h.indexOf('id="aj-programas"'), h.indexOf('id="aj-pastas"'));
  assert.match(sec, /Perguntar uma vez por programa novo, depois de/);
  const ops = [...sec.matchAll(/<input type="radio" name="perguntar_programa_s" value="(\d+)"( checked)?><span>([^<]+)<\/span>/g)].map((m) => [m[1], Boolean(m[2]), m[3]]);
  assert.deepEqual(ops, [
    ['30', false, '30 s'],
    ['60', true, '1 min'],
    ['120', false, '2 min'],
    ['0', false, 'Nunca perguntar'],
  ]);
  assert.match(sec, /Ligados a timers/);
  assert.match(sec, /Nunca contar/);
  assert.match(sec, /Por enquanto, o Chronn lê o site só no Microsoft Edge, e as janelas InPrivate dele nunca contam nem aparecem\./);
  // a config de antes da spec 016 (sem o campo): 1 min
  const antiga = ajustes.htmlDosAjustes({ ...SNAP_AJUSTES, config: { ...SNAP_AJUSTES.config, perguntar_programa_s: undefined, programas_ignorados: undefined, sites_ignorados: undefined } });
  assert.match(antiga, /name="perguntar_programa_s" value="60" checked/);
  // o número da config: o aoMudar grava como número
  assert.match(fonte('ajustes.js'), /'perguntar_programa_s'/);
  em('en', () => {
    const e = ajustes.htmlDosAjustes(SNAP_AJUSTES);
    assert.match(e, /<h3 id="aj-programas-t">Programs and sites<\/h3>/);
    assert.match(e, /Ask once per new program, after/);
    assert.match(e, /<span>Never ask<\/span>/);
    assert.match(e, /Linked to timers/);
    assert.match(e, /Never count/);
    assert.match(e, /For now, Chronn reads the site only in Microsoft Edge, and its InPrivate windows never count or show up\./);
  });
});

test('spec 016: as listas dos Ajustes, "Blender → Trabalho" e o "Nunca contar", cada um com o "Tirar"', () => {
  const regras = [...REGRAS, { id: 5, tipo: 'programa', valor: 'code', nome: 'Visual Studio Code', timer_id: 12, timer_nome: 'Inglês', arquivado: true }];
  const h = ajustes.htmlProgramasESites(SNAP_AJUSTES.config, regras, SNAP_AJUSTES);
  const ligados = h.slice(0, h.indexOf('Nunca contar'));
  assert.match(ligados, /Blender <small>blender\.exe<\/small><\/span><span class="pg-para"><span aria-hidden="true">→<\/span><i style="--c:#2fd19b"><\/i><span class="pg-tn">Trabalho<\/span><\/span>/);
  assert.match(ligados, /youtube\.com <small>site<\/small>/);
  assert.match(ligados, /Krita/);
  // o timer arquivado: o nome e, discreto, "(arquivado)"
  assert.match(ligados, /<span class="pg-tn">Inglês<\/span><small class="pg-arq">\(arquivado\)<\/small><\/span>/);
  // o nome comprido corta com reticências; o "(arquivado)" nunca some
  const regra = (sel) => regraCss('ajustes.css', sel);
  assert.match(regra('.pg-para'), /display: flex;/);
  assert.match(regra('.pg-para'), /min-width: 0;/);
  assert.match(regra('.pg-tn'), /min-width: 0;[\s\S]*overflow: hidden;[\s\S]*text-overflow: ellipsis;/);
  assert.match(regra('.pg-arq'), /flex-shrink: 0;/);
  assert.equal([...ligados.matchAll(/data-aj="pg-tirar-regra" data-id="\d+"/g)].length, 4);
  const nunca = h.slice(h.indexOf('Nunca contar'), h.indexOf('Sites e programas que contam mesmo'));
  assert.match(nunca, /Windows Explorer <small>explorer\.exe<\/small>/);
  assert.match(nunca, /exemplo\.com <small>site<\/small>/);
  assert.equal([...nunca.matchAll(/data-aj="pg-tirar" data-lista="nunca"/g)].length, 2);
  assert.match(nunca, /data-aj="pg-programas" data-lista="nunca" aria-expanded="false">\+ Programa aberto…<\/button>/);
  assert.match(nunca, /data-aj="pg-site" data-lista="nunca" aria-expanded="false">\+ Site…<\/button>/);
  // vazias
  const vazio = ajustes.htmlProgramasESites({ ...SNAP_AJUSTES.config, programas_ignorados: [], sites_ignorados: [] }, [], SNAP_AJUSTES);
  assert.equal([...vazio.matchAll(/Nenhum programa ou site\./g)].length, 3, 'com a do vídeo sem mouse (rodada 2)');
});

// ---- os textos nos dois idiomas ----

test('spec 016: os textos novos existem em pt-BR e em inglês', () => {
  const chaves = [
    'agoraFoco', 'naoConta', 'ligarProgramaA', 'passaAContarEm', 'nuncaConta', 'saiuDesteTimer', 'saiuDoTimer', 'saiuDoNuncaContar', 'usandoPrograma', 'pausadoAteSair', 'encerradoHoje',
    'programaNovo', 'siteNovo', 'rotuloPrograma', 'rotuloSite', 'rotuloAbertoNo', 'programasDesteTimer', 'nenhumPrograma', 'programaAberto', 'maisSite',
    'buscarPrograma', 'listaDeProgramas', 'ligadoA', 'ligadoAEste', 'navegadorInteiro', 'nenhumProgramaCom', 'nenhumProgramaAberto', 'abertosHaPouco',
    'marcaSite', 'digaOSite', 'programasDesteTimerDica', 'perguntarProgramaRotulo', 'nuncaPerguntar', 'ligadosATimers', 'nuncaContar', 'fraseDosSites',
    'naoContarBt', 'dicaSitesSoNoEdge',
  ];
  for (const id of ['pt-BR', 'en']) {
    for (const k of chaves) assert.ok(DICIONARIOS[id][k], `${id}: ${k}`);
    assert.ok(DICIONARIOS[id].secoes.programas, `${id}: secoes.programas`);
  }
  assert.equal(DICIONARIOS['pt-BR'].secoes.programas, 'Programas e sites');
  assert.equal(DICIONARIOS.en.secoes.programas, 'Programs and sites');
});

// ---- a revisão final da branch ----

test('spec 016 (revisão final I2): a frase dos Ajustes diz que só o Edge lê o site, e o "+ Site…" avisa', () => {
  const h = ajustes.htmlProgramasESites(SNAP_AJUSTES.config, REGRAS, SNAP_AJUSTES);
  assert.match(
    h,
    /<p class="aj-dica pg-anonimas">Por enquanto, o Chronn lê o site só no Microsoft Edge, e as janelas InPrivate dele nunca contam nem aparecem\. Nos outros navegadores, ele conta o navegador inteiro, como um programa\. O Chronn guarda só o programa ou o site que você escolhe e o nome dos programas sobre os quais já perguntou, nunca o título nem o endereço da página\.<\/p>/,
  );
  // o painel do "+ Site…", no editar e no "Nunca contar" dos Ajustes: a dica, ligada ao campo
  const dica = /<small class="pg-dica" id="pg-site-dica">Por enquanto, os sites valem só no Microsoft Edge\.<\/small>/;
  const editar = corpoProgramasDoTimer(REGRAS, 10, PROGRAMAS, { aberto: 'site', sites: [] });
  assert.match(editar, dica);
  assert.match(editar, /<input type="text" name="pg-site"[^>]* aria-describedby="pg-site-dica"/);
  const comErro = corpoProgramasDoTimer(REGRAS, 10, PROGRAMAS, { aberto: 'site', sites: [], erro: 'Site inválido.' });
  assert.match(comErro, /aria-invalid="true" aria-describedby="pg-site-erro pg-site-dica"/);
  assert.match(ajustes.htmlListasDeProgramas(SNAP_AJUSTES.config, REGRAS, SNAP_AJUSTES, { aberto: 'site', sites: [] }), dica);
  // o painel dos programas abertos não tem a dica
  assert.doesNotMatch(corpoProgramasDoTimer(REGRAS, 10, PROGRAMAS, { aberto: 'programa' }), /pg-dica/);
  assert.match(regraCss('dialogo.css', '.pg-dica'), /font-size: var\(--f-12\);/);
  em('en', () => {
    assert.match(
      ajustes.htmlProgramasESites(SNAP_AJUSTES.config, REGRAS, SNAP_AJUSTES),
      /For now, Chronn reads the site only in Microsoft Edge, and its InPrivate windows never count or show up\. In other browsers, it counts the whole browser, like a program\. Chronn keeps only the program or site you choose and the names of the programs it already asked about, never the page title or address\./,
    );
    assert.match(corpoProgramasDoTimer(REGRAS, 10, PROGRAMAS, { aberto: 'site', sites: [] }), />For now, sites only work in Microsoft Edge\.<\/small>/);
  });
});

test('spec 016 (revisão final M7): a ajuda do dock cita a pergunta do programa ou do site novo', () => {
  assert.match(DICIONARIOS['pt-BR'].dockModoDicaMais, /\(sessão nova do Claude, programa ou site novo, volta depois de um tempo sem mexer no PC, app fechado\)/);
  assert.match(DICIONARIOS.en.dockModoDicaMais, /\(a new Claude session, a new program or site, coming back after a while away from the PC, the app was closed\)/);
});

test('spec 016 (revisão final M1): o "Não contar este programa" de uma pergunta que já saiu mostra o erro, sem a faixa', async () => {
  const d = { pergunta: '7', tipo: 'programa', valor: 'blender', nome: 'Blender' };
  const faixas = [];
  const pedidos = [];
  // o `agir` do dock e do painel: o erro do núcleo vira o aviso dele, e a resposta é nula
  await naoContarDaPergunta(d, async (...a) => (pedidos.push(a), null), (...a) => faixas.push(a));
  assert.deepEqual(pedidos, [['responder', { pergunta_id: 7, valor: 'nao_contar' }]]);
  assert.deepEqual(faixas, [], 'sem "Blender nunca conta."');
  // deu certo: a faixa com o "Desfazer"
  await naoContarDaPergunta(d, async () => ({}), (...a) => faixas.push(a));
  assert.equal(faixas.length, 1);
  assert.equal(faixas[0][0], 'Blender nunca conta.');
});
