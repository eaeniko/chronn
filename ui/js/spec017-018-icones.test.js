// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 017 (US 017.4) e spec 018 (US 018.2 e 018.3): o conjunto de ícones num lugar só (icones.js),
// o dock recolhido D2 (o selo com o ícone do estado, o texto só no "esperando você" e o ▶ ao lado
// do ■ no lembrete) e o estado nunca só pela cor. O dock.js não roda no Node (ele mexe na janela
// ao carregar): os testes do recolhido montam as funções dele a partir da fonte, com as mesmas
// dependências, e desenham timers de verdade (os do `timersParaDock`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { ICONES, icone, preencherIcones, ICONE_DO_ESTADO, ICONE_NEUTRO, iconeDoEstado, iconeDaEtiqueta } from './icones.js';
import { etiquetaComposta, esperaVoce, timersParaDock, dicaDoLembrete, relogioDoRecolhido, REUNIAO, TRABALHO } from './formato.js';
import {
  esc,
  varsDaCor,
  botaoPlay,
  botaoEncerrar,
  podeEncerrar,
  htmlEtiqueta,
  linhaTimer,
  cabecalhoGrupo,
  controles,
  linhasAtividades,
  destino,
  usarAtividades,
  usarEsperaApp,
} from './componentes.js';
import { espacoNoRecolhido, pontoRecolhido, espacoEmTexto, pontoDoEspaco } from './espacos.js';
import { htmlDoMenuTelas, ITENS_DAS_TELAS } from './telas.js';
import { TEXTOS, DICIONARIOS } from './textos.js';

const ler = (url) => readFileSync(url, 'utf8');
const PASTA_JS = new URL('./', import.meta.url);
const PASTA_UI = new URL('../', import.meta.url);
const PASTA_CSS = new URL('../css/', import.meta.url);
const JS = readdirSync(PASTA_JS)
  .filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'))
  .map((f) => [`js/${f}`, ler(new URL(f, PASTA_JS))]);
const HTML = readdirSync(PASTA_UI)
  .filter((f) => f.endsWith('.html'))
  .map((f) => [f, ler(new URL(f, PASTA_UI))]);
const CSS = readdirSync(PASTA_CSS)
  .filter((f) => f.endsWith('.css'))
  .map((f) => [f, ler(new URL(f, PASTA_CSS))]);

const M = 60_000;
const H = 60 * M;
const AGORA = 10 * H;
usarAtividades([
  { id: TRABALHO, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivada: false },
  { id: REUNIAO, nome: 'Reunião', cor: '#e8a23a', ordem: 1, arquivada: false },
]);
usarEsperaApp(0);

// ---- o conjunto ----

/** Os 30 desenhos do mockup do dock (docs/specs/025-polimento-ux/mockup-dock.html), na ordem dele. */
const DO_MOCKUP = [
  'play', 'pausa', 'parar', 'sino', 'olho', 'lapis', 'ia', 'pessoas', 'expandir', 'mais', 'ok', 'engrenagem', 'ajuda', 'zerar', 'seta',
  'setaDir', 'voltar', 'pontos', 'x', 'lista', 'grade', 'foco', 'linha', 'laptop', 'livro', 'pasta', 'link', 'sol', 'lua', 'relogio',
];
/** Os que o mockup não tem, no mesmo traço: o recolher, o lançar e o baixar do cabeçalho, a etiqueta das atividades, o abrir o app e o subir. */
const EXTRAS = ['recolher', 'lancar', 'baixar', 'etiqueta', 'abrir', 'alca', 'setaCima'];
/** Do mockup, mas redesenhados (revisão da parte C, M4): a engrenagem dele lia como o `sol`. */
const REDESENHADOS = ['engrenagem'];

const MOCKUP = new URL('../../../docs/specs/025-polimento-ux/mockup-dock.html', import.meta.url);
test('spec 017 (US 017.4): os desenhos são os do mockup, copiados tais como estão', { skip: !existsSync(MOCKUP) && 'sem o mockup (o export público leva só o app/)' }, () => {
  const simbolos = [...ler(MOCKUP).matchAll(/<symbol id="i-(\w+)" viewBox="0 0 16 16">([\s\S]*?)<\/symbol>/g)];
  assert.deepEqual(simbolos.map((m) => m[1]), DO_MOCKUP);
  for (const [, nome, corpo] of simbolos) {
    if (REDESENHADOS.includes(nome)) assert.notEqual(ICONES[nome], corpo, `${nome}: redesenhado`);
    else assert.equal(ICONES[nome], corpo, nome);
  }
});

test('spec 017 (US 017.4): um conjunto só, 16 × 16, em currentColor, e os extras no mesmo traço', () => {
  assert.deepEqual(Object.keys(ICONES), [...DO_MOCKUP, ...EXTRAS]);
  for (const [nome, corpo] of Object.entries(ICONES)) {
    // nenhuma cor fixa: o ícone pega a cor de quem está em volta
    for (const m of corpo.matchAll(/\b(fill|stroke)="([^"]*)"/g)) assert.match(m[2], /^(none|currentColor)$/, `${nome}: ${m[0]}`);
    assert.doesNotMatch(corpo, /#[0-9a-f]{3,6}\b|rgb\(|<svg|<use/i, nome);
  }
  // os extras e os redesenhados: traço 1,6, pontas e cantos redondos, como os do mockup
  for (const nome of [...EXTRAS, ...REDESENHADOS]) {
    for (const m of ICONES[nome].matchAll(/<(path|rect|circle)\b[^>]*stroke="currentColor"[^>]*>/g)) {
      assert.match(m[0], /stroke-width="1\.6" stroke-linecap="round" stroke-linejoin="round"/, `${nome}: ${m[0]}`);
    }
  }
  // o <svg>: a classe do tamanho, o viewBox de 16, escondido do leitor de tela (o nome é do botão)
  assert.equal(icone('sino'), `<svg class="ico" viewBox="0 0 16 16" aria-hidden="true" data-ic="sino">${ICONES.sino}</svg>`);
  assert.equal(icone('nao-existe'), '');
});

test('spec 017 (US 017.4): as páginas estáticas marcam o lugar e o preencherIcones desenha', () => {
  const el = (ic, filhos = 0) => ({ dataset: { ic }, childElementCount: filhos, innerHTML: filhos ? '<path/>' : '' });
  const vazio = el('engrenagem');
  const cheio = el('x', 1);
  const errado = el('nao-existe');
  const raiz = { querySelectorAll: (sel) => (assert.equal(sel, 'svg[data-ic]'), [vazio, cheio, errado]) };
  preencherIcones(raiz);
  assert.equal(vazio.innerHTML, ICONES.engrenagem);
  assert.equal(cheio.innerHTML, '<path/>', 'o que já tem desenho fica');
  assert.equal(errado.innerHTML, '');
  // o index.html só marca o lugar, e o painel.js desenha logo depois dos textos
  const idx = HTML.find(([f]) => f === 'index.html')[1];
  const lugares = [...idx.matchAll(/<svg class="ico" viewBox="0 0 16 16" aria-hidden="true" data-ic="(\w+)"><\/svg>/g)].map((m) => m[1]);
  // spec 025: o "← Voltar" dos Ajustes mora no topo (o primeiro), e o "Zerar todos" (o ícone zerar)
  // foi para o menu ⋯ (o ícone pontos)
  assert.deepEqual(lugares, ['voltar', 'mais', 'baixar', 'ajuda', 'engrenagem', 'seta', 'pausa', 'pontos', 'x', 'x']);
  assert.match(ler(new URL('painel.js', PASTA_JS)), /aplicarTextos\(document\);\n[^\n]*\npreencherIcones\(document\);/);
});

// ---- o ícone de cada estado ----

const ESTADOS = {
  trabalhando: 'ia',
  tarefa: 'ia',
  manual: 'play',
  lendo: 'olho',
  escrevendo: 'lapis',
  reuniao: 'pessoas',
  reuniao_claude: 'pessoas',
  esperando: 'sino',
  pausado: 'pausa',
  segundo_plano: 'pausa',
  // spec 016
  usando: 'foco',
  encerrado_hoje: 'parar',
};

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
const aberto = [{ inicio: 9 * H, fim: null, origem: 'claude', atividade_id: TRABALHO }];
/** Rodando com o Claude (ou a leitura) no estado `k`. */
const doClaude = (id, k) => timer(id, { rodando: true, situacao: k, situacao_claude: k, trechos: aberto });
/** O ▶ ligado (na Reunião, com `reuniao`), com o Claude em `claude`. */
const manual = (id, claude, reuniao = false) =>
  timer(id, {
    rodando: true,
    situacao: reuniao ? 'reuniao' : 'manual',
    situacao_claude: claude,
    manual_atividade_id: reuniao ? REUNIAO : TRABALHO,
    espera_ultima: AGORA - 5 * M,
    trechos: [{ inicio: 9 * H, fim: null, origem: 'manual', atividade_id: reuniao ? REUNIAO : TRABALHO }],
  });
/** Parado, com a sessão esperando você (ou em "segundo plano") há 5 min: o lembrete. */
const lembrete = (id, k = 'esperando') =>
  timer(id, { situacao: k, situacao_claude: k, espera_desde: AGORA - 5 * M, espera_ultima: AGORA - 5 * M });
/** Pausado há 2 min (com a sessão em `claude`, se houver). */
const pausado = (id, claude = null) =>
  timer(id, { pausado_em: AGORA - 2 * M, situacao: claude, situacao_claude: claude, espera_desde: claude && AGORA - 3 * M, espera_ultima: claude && AGORA - 3 * M });

test('spec 018 (US 018.2): a tabela dos ícones de estado', () => {
  assert.deepEqual(ICONE_DO_ESTADO, ESTADOS);
  for (const [k, nome] of Object.entries(ESTADOS)) {
    assert.ok(ICONES[nome], `${k}: ${nome} existe`);
    assert.equal(iconeDaEtiqueta({ p1: { k, texto: k }, p2: null, texto: k }), nome, k);
  }
  assert.equal(iconeDaEtiqueta(null), null, 'sem etiqueta, sem ícone');
  assert.equal(iconeDaEtiqueta(undefined), null);
});

test('spec 018 (US 018.2): nas compostas, o ícone da primeira parte; com o "esperando você" numa delas, o sino', () => {
  const ic = (t) => iconeDaEtiqueta(etiquetaComposta(t, AGORA, 0));
  assert.equal(ic(manual(1, 'lendo')), 'play', '▶ ligado · lendo');
  assert.equal(ic(manual(1, 'trabalhando')), 'play', '▶ ligado · Claude');
  assert.equal(ic(manual(1, 'escrevendo')), 'play', '▶ ligado · escrevendo');
  assert.equal(ic(manual(1, 'segundo_plano')), 'play', '▶ ligado · segundo plano');
  assert.equal(ic(manual(1, 'esperando')), 'sino', '▶ ligado · esperando você');
  assert.equal(ic(manual(1, null, true)), 'pessoas', 'reunião');
  assert.equal(ic(manual(1, 'trabalhando', true)), 'pessoas', 'reunião · Claude');
  assert.equal(ic(manual(1, 'esperando', true)), 'sino', 'reunião · esperando você');
  assert.equal(ic({ ...pausado(1), pausado: true }), 'pausa', 'pausado');
  assert.equal(ic({ ...pausado(1, 'esperando'), pausado: true }), 'sino', 'pausado · esperando você');
  assert.equal(ic({ ...pausado(1, 'segundo_plano'), pausado: true }), 'pausa', 'pausado · segundo plano');
  for (const k of ['trabalhando', 'lendo', 'escrevendo', 'tarefa']) assert.equal(ic(doClaude(1, k)), ESTADOS[k], k);
  assert.equal(ic(lembrete(1)), 'sino', 'esperando você');
  assert.equal(ic(lembrete(1, 'segundo_plano')), 'pausa', 'segundo plano');
});

// ---- o dock recolhido (D2) ----

const DOCK = ler(new URL('dock.js', PASTA_JS));
const trecho = (de, ate) => {
  const i = DOCK.indexOf(de);
  const j = DOCK.indexOf(ate, i);
  assert.ok(i >= 0 && j > i, `dock.js: ${de}`);
  return DOCK.slice(i, j);
};
/** As funções do recolhido, da fonte do dock.js, com as dependências dele. */
function funcoesDoRecolhido(snap) {
  const codigo = trecho('const porExtenso =', '/** A cor da Reunião') + trecho('function timerRecolhido(', 'function recolhido(');
  // o ■ no dock (spec 030): ligado por padrão, como no dock.js
  const comEncerrar = () => snap.config.dock_encerrar !== false;
  const dep = { esc, esperaVoce, TEXTOS, iconeDaEtiqueta, espacoEmTexto, botaoPlay, botaoEncerrar, podeEncerrar, dicaDoLembrete, espacoNoRecolhido, varsDaCor, pontoRecolhido, relogioDoRecolhido, comEncerrar, snap };
  // eslint-disable-next-line no-new-func
  const montar = new Function('dep', `const { ${Object.keys(dep).join(', ')} } = dep;\nconst corDaReuniao = () => '';\n${codigo}\nreturn { timerRecolhido, estadoDoSelo };`);
  return montar(dep);
}
const ESPACOS = [
  { id: 1, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivado: false },
  { id: 2, nome: 'Pessoal', cor: '#e86bd0', ordem: 1, arquivado: false },
];
/** As linhas do recolhido para estes timers, como o dock desenha (com a situação ligada, o padrão). */
function recolhido(timers, config = {}, espacos = [ESPACOS[0]]) {
  const snap = { agora: AGORA, config: { espera_dock_min: 30, ...config }, espacos, grupos: [{ id: 1, nome: 'Grupo', espaco_id: 1, timers }] };
  const sit = snap.config.dock_situacao !== false;
  const { timerRecolhido } = funcoesDoRecolhido(snap);
  return timersParaDock(snap, AGORA, sit).map((t) => timerRecolhido(t, sit));
}
/** O ícone do selo de uma linha do recolhido (nulo: sem selo). */
const doSelo = (linha) => /<i class="selo"[^>]*><svg class="ico" viewBox="0 0 16 16" aria-hidden="true" data-ic="(\w+)">/.exec(linha)?.[1] ?? null;
// só para os olhos: o leitor de tela já ouve a etiqueta inteira no selo (revisão da parte C, M5)
const ESPERANDO = '<small class="sit esperando" aria-hidden="true">esperando você</small>';

test('spec 018 (US 018.2): o recolhido com três timers: o selo de cada um e o texto só no "esperando você"', () => {
  const [claude, ligado, parado] = recolhido([doClaude(1, 'trabalhando'), manual(2, 'lendo'), lembrete(3)]);
  // uma linha por timer: o selo, o nome, o tempo e os botões (sem a coluna fixa e sem a linha de cima)
  assert.match(claude, /^<div class="dk" style="--c:#7b88ff;--c-sobre:var\(--sobre-cor\)"><i class="selo" role="img" title="Claude trabalhando" aria-label="Claude trabalhando"><svg [^>]*data-ic="ia">[\s\S]*<\/svg><\/i><span class="nm" title="Timer 1">Timer 1<\/span><span class="t mono" data-hm="1">[^<]+<\/span><button class="p" data-acao="pausar"/);
  assert.equal(doSelo(ligado), 'play');
  assert.match(ligado, /title="▶ ligado · lendo" aria-label="▶ ligado · lendo"/, 'a etiqueta inteira na dica do selo');
  // a dica por extenso, como no expandido; a da tarefa (spec 035) é a dela
  const dica = (t) => /<i class="selo" role="img" title="([^"]*)"/.exec(recolhido([t])[0])[1];
  assert.equal(dica(doClaude(1, 'lendo')), 'você lendo');
  assert.equal(dica(doClaude(1, 'escrevendo')), 'você escrevendo');
  assert.equal(dica(lembrete(1)), 'esperando você');
  assert.equal(dica(manual(1, null)), '▶ ligado');
  assert.equal(dica(pausado(1, 'esperando')), 'pausado · esperando você');
  const tarefa = { ...doClaude(1, 'tarefa'), tarefa_desde: AGORA - 8 * M, tarefa_ate: AGORA + 22 * M };
  assert.match(dica(tarefa), /^Uma tarefa do Claude em segundo plano segue rodando/);
  for (const l of [claude, ligado]) {
    assert.ok(!l.includes('class="sit'), 'nenhum estado escrito além do "esperando você"');
    assert.doesNotMatch(l, /class="tx"|htmlEtiqueta|class="pt2/);
  }
  // o parado que espera você: o sino, "esperando você" ao lado do nome, e o ▶ e o ■ lado a lado
  assert.equal(doSelo(parado), 'sino');
  assert.match(parado, /^<div class="dk parado" [^>]*title="Timer 3: uma sessão do Claude espera sua resposta/);
  assert.ok(parado.includes(`<span class="nm" title="Timer 3">Timer 3</span>${ESPERANDO}<span class="t mono"`));
  assert.match(parado, /<span class="bts"><button class="p" data-acao="play" data-timer="3" title="Começar"[^>]*>[\s\S]*?<\/button><button class="p enc" data-acao="encerrar" data-timer="3"[^>]*>[\s\S]*?<\/button><\/span><\/div>$/);
  assert.equal((parado.match(/data-ic="play"/g) ?? []).length, 1);
  assert.equal((parado.match(/data-ic="parar"/g) ?? []).length, 1);
});

test('spec 018 (US 018.2): o recolhido com cada estado', () => {
  const casos = [
    [doClaude(1, 'trabalhando'), 'ia', false],
    [doClaude(1, 'tarefa'), 'ia', false],
    [doClaude(1, 'lendo'), 'olho', false],
    [doClaude(1, 'escrevendo'), 'lapis', false],
    [manual(1, null), 'play', false],
    [manual(1, 'lendo'), 'play', false],
    [manual(1, 'esperando'), 'sino', true],
    [manual(1, null, true), 'pessoas', false],
    [manual(1, 'trabalhando', true), 'pessoas', false],
    [manual(1, 'esperando', true), 'sino', true],
    [pausado(1), 'pausa', false],
    [pausado(1, 'esperando'), 'sino', true],
    [lembrete(1), 'sino', true],
    [lembrete(1, 'segundo_plano'), 'pausa', false],
  ];
  for (const [t, ic, vez] of casos) {
    const [linha] = recolhido([t]);
    const nome = etiquetaComposta(t.pausado_em ? { ...t, pausado: true } : t, AGORA, 30).texto;
    assert.equal(doSelo(linha), ic, nome);
    assert.equal(linha.includes(ESPERANDO), vez, `${nome}: o "esperando você" escrito`);
    assert.equal((linha.match(/class="sit/g) ?? []).length, vez ? 1 : 0, `${nome}: só ele`);
  }
  // os botões: o rodando, o ⏸; o pausado, o ▶ para retomar; os lembretes (o "esperando você" e o
  // "segundo plano"), o ▶ e o ■
  const botoes = (t) => [...recolhido([t])[0].matchAll(/data-acao="([\w-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(botoes(doClaude(1, 'trabalhando')), ['pausar']);
  assert.deepEqual(botoes(pausado(1)), ['play']);
  assert.deepEqual(botoes(lembrete(1)), ['play', 'encerrar']);
  assert.deepEqual(botoes(lembrete(1, 'segundo_plano')), ['play', 'encerrar']);
});

test('spec 018 (US 018.2): sem o "Mostrar o que cada timer está fazendo", o ponto de sempre, sem ícone de estado', () => {
  const linhas = recolhido([doClaude(1, 'trabalhando'), manual(2, 'esperando'), pausado(3, 'esperando'), lembrete(4)], { dock_situacao: false });
  // o lembrete não aparece (como antes); os outros, com o ponto
  assert.equal(linhas.length, 3);
  for (const l of linhas) {
    assert.match(l, /^<div class="dk(?: parado)?" style="[^"]*"(?: title="[^"]*")?><i><\/i><span class="nm"/);
    assert.equal(doSelo(l), null);
    assert.ok(!l.includes('class="sit'), 'sem o "esperando você"');
    // os únicos ícones são os dos botões
    assert.deepEqual([...l.matchAll(/data-ic="(\w+)"/g)].map((m) => m[1]).filter((n) => !['play', 'pausa'].includes(n)), []);
  }
});

test('spec 018 (US 018.2): o "Espaço em texto" fica só com o nome do espaço; o "Cor do espaço" pinta o selo', () => {
  const t = { ...manual(1, 'lendo'), espaco_id: 2 };
  const doisEspacos = (modo) => {
    const snap = { agora: AGORA, config: { dock_espaco: modo }, espacos: ESPACOS, grupos: [{ id: 1, nome: 'Grupo', espaco_id: 2, timers: [t] }] };
    const { timerRecolhido } = funcoesDoRecolhido(snap);
    return timerRecolhido(timersParaDock(snap, AGORA, true)[0], true);
  };
  const texto = doisEspacos('texto');
  assert.equal(doSelo(texto), 'play', 'o estado no selo');
  assert.ok(texto.includes('<span class="tx"><small class="sit" title="Pessoal"><span class="sesp" style="--e:#e86bd0">Pessoal</span></small><span class="nm" title="Timer 1">Timer 1</span></span>'));
  assert.doesNotMatch(texto, /lendo<\/|class="mais"/, 'a linha de cima sem o estado');
  // o selo na cor do timer, sem a dica do espaço (o nome já está escrito)
  assert.match(texto, /<i class="selo" role="img" title="▶ ligado · lendo" aria-label="▶ ligado · lendo">/);
  // "Cor do espaço": o selo na cor do espaço, com o tom do ícone dela; a dica diz o espaço também
  const corEsp = doisEspacos('cor');
  assert.match(corEsp, /<i class="selo" style="--c:#e86bd0;--c-sobre:var\(--sobre-cor\)" role="img" title="▶ ligado · lendo\nTimer 1 · espaço Pessoal" aria-label="▶ ligado · lendo\nTimer 1 · espaço Pessoal">/);
  // "Só o timer": a cor do timer e o espaço na dica
  assert.match(doisEspacos('timer'), /<i class="selo" role="img" title="▶ ligado · lendo\nTimer 1 · espaço Pessoal"/);
});

test('spec 018 (US 018.2): o ▶ do lembrete é o play de sempre, e o selo usa o tom do ícone da cor', () => {
  // o clique no ▶ do recolhido cai no mesmo "play" do expandido (um ▶ manual)
  assert.match(DOCK, /case 'play':\s*\n\s*await agir\('play', \{ timer_id: Number\(d\.timer\) \}\);/);
  assert.doesNotMatch(DOCK, /não tem play|lembrete" aria-hidden/, 'o comentário e o lugar vazio de antes saíram');
  // a linha leva o --c-sobre junto da cor (o ícone do selo aceso)
  assert.match(trecho('function timerRecolhido(', 'function recolhido('), /style="\$\{varsDaCor\('--c', t\.cor\)\}\$\{corDaReuniao\(\)\}"/);
  const dock = CSS.find(([f]) => f === 'dock.css')[1];
  const regra = (sel) => new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(dock)?.[1] ?? '';
  assert.match(regra('.dk i.selo'), /width: 1\.5rem; height: 1\.5rem;[^]*color: var\(--c-sobre, var\(--sobre-cor\)\);/);
  // parado, o selo muda de forma (o aro, sem o fundo cheio e sem o anel), não só de cor
  assert.match(regra('.dk.parado i.selo'), /background: none; color: var\(--tx2\); box-shadow: inset 0 0 0 2px/);
  // o "esperando você" do recolhido, no coral sobre o fundo tingido dele
  assert.match(regra('.dk .sit.esperando'), /color: var\(--sinal\); font-weight: 600; background: color-mix\(in srgb, var\(--sinal\) var\(--chip\), var\(--pn\)\);/);
  // a coluna fixa saiu
  assert.doesNotMatch(dock.replace(/\/\*[\s\S]*?\*\//g, ''), /7\.5rem|104px/);
});

// ---- nenhum símbolo Unicode de controle nos botões ----

/** Os símbolos que eram ícone de controle (D47) e não podem voltar para dentro de um botão. */
const GLIFOS = ['▶', '⏸', '■', '⚙', '⋯', '✎', '↺', '👥', '⤢', '⤡', '▾', '▸', '✕', '✓', '←', '⧉', '×', '↑', '↓'];
const UM_GLIFO = new RegExp(`[${GLIFOS.join('')}]`, 'u');

/**
 * Os botões de uma fonte (HTML ou o JS que monta HTML): `{ tag, conteudo, literal }`. O fim da tag
 * de abertura é o primeiro `>` fora de um `${…}`; `literal` é o conteúdo sem os `${…}`.
 */
function botoes(fonte) {
  const saida = [];
  const semExpr = (s) => {
    let fundo = 0;
    let r = '';
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '$' && s[i + 1] === '{') {
        fundo++;
        i++;
      } else if (fundo && s[i] === '{') fundo++;
      else if (fundo && s[i] === '}') fundo--;
      else if (!fundo) r += s[i];
    }
    return r;
  };
  for (const m of fonte.matchAll(/<button\b/g)) {
    let i = m.index;
    let fundo = 0;
    for (; i < fonte.length; i++) {
      if (fonte[i] === '$' && fonte[i + 1] === '{') fundo++, i++;
      else if (fundo && fonte[i] === '{') fundo++;
      else if (fundo && fonte[i] === '}') fundo--;
      else if (!fundo && fonte[i] === '>') break;
    }
    const fim = fonte.indexOf('</button>', i);
    if (fim < 0) continue;
    const conteudo = fonte.slice(i + 1, fim);
    saida.push({ tag: fonte.slice(m.index, i + 1), conteudo, literal: semExpr(conteudo) });
  }
  return saida;
}

test('spec 017 (US 017.4, D47): nenhum símbolo de controle nos botões do index.html, do dock.html e do JS', () => {
  const fontes = [...HTML, ...JS];
  assert.ok(fontes.some(([f]) => f === 'index.html') && fontes.some(([f]) => f === 'dock.html') && fontes.some(([f]) => f === 'js/dock.js'));
  let vistos = 0;
  for (const [arquivo, fonte] of fontes) {
    for (const b of botoes(fonte)) {
      vistos++;
      assert.doesNotMatch(b.literal, UM_GLIFO, `${arquivo}: ${b.tag}${b.conteudo.slice(0, 60)}`);
    }
  }
  assert.ok(vistos > 100, `${vistos} botões vistos`);
  // o que vem de fora do literal (os textos, os ícones montados): desenhado, nenhum botão tem os símbolos
  const t = { ...manual(7, 'esperando'), nome: 'Cliente A', sessoes: [{ id: 's1', nome: 'Flow', cwd: 'C:/x', estado: 'parada' }] };
  const desenhos = [
    linhaTimer(t, AGORA, false),
    cabecalhoGrupo({ id: 3, nome: 'Casa', timers: [t] }, AGORA, true),
    cabecalhoGrupo({ id: 3, nome: 'Casa', timers: [t] }, AGORA, false),
    controles(t, AGORA),
    linhasAtividades(t, AGORA),
    destino(t, null),
    htmlDoMenuTelas('painel'),
  ];
  for (const h of desenhos) {
    for (const b of botoes(h)) assert.doesNotMatch(b.conteudo.replace(/<[^>]*>/g, ''), UM_GLIFO, b.tag);
  }
  // o "← Voltar" dos Ajustes virou o ícone ao lado do texto "Voltar" (o texto com a seta saiu)
  for (const d of Object.values(DICIONARIOS)) assert.equal(d.voltar, undefined);
  // (spec 025: no topo da janela, no index.html)
  const idx = HTML.find(([f]) => f === 'index.html')[1];
  assert.match(idx, /data-acao="voltar"><svg class="ico" viewBox="0 0 16 16" aria-hidden="true" data-ic="voltar"><\/svg><span data-texto="voltarBt">Voltar<\/span><\/button>/);
});

test('spec 017 (US 017.4): os botões só de ícone continuam com a dica e o nome (title e aria-label)', () => {
  const soIcone = /^\s*(?:\$\{(?:icone\([^)]*\)|ICONE(?:\.\w+|\[[^\]]+\]))\}|<svg class="ico"[^>]*><\/svg>)\s*$/;
  let vistos = 0;
  for (const [arquivo, fonte] of [...HTML, ...JS]) {
    for (const b of botoes(fonte)) {
      if (!soIcone.test(b.conteudo)) continue;
      vistos++;
      // o "Atualizar" do cabeçalho ganha os dois do painel.js, com a versão nova
      if (b.tag.includes('id="bt-atualizar"')) continue;
      assert.match(b.tag, /\b(title|data-dica)="/, `${arquivo}: ${b.tag}`);
      assert.match(b.tag, /\b(aria-label|data-rotulo)="/, `${arquivo}: ${b.tag}`);
    }
  }
  assert.ok(vistos >= 25, `${vistos} botões só de ícone`);
  assert.match(ler(new URL('painel.js', PASTA_JS)), /b\.title = dica;\s*b\.setAttribute\('aria-label', dica\);/);
});

test('spec 017 (US 017.4): todo nome de ícone usado existe no conjunto', () => {
  const usados = new Set(Object.values(ICONE_DO_ESTADO));
  for (const [, fonte] of [...HTML, ...JS]) {
    for (const m of fonte.matchAll(/data-ic="(\w+)"/g)) usados.add(m[1]);
    // icone('x'), icone(aberto ? 'seta' : 'setaDir'): todo nome entre aspas dentro da chamada
    for (const m of fonte.matchAll(/\bicone\(([^)]*)\)/g)) for (const n of m[1].matchAll(/'(\w+)'/g)) usados.add(n[1]);
  }
  for (const t of ITENS_DAS_TELAS) usados.add(t.icone);
  usados.delete('nome');
  for (const n of usados) assert.ok(n in ICONES, `"${n}" não existe no icones.js`);
  assert.ok(usados.size >= 25, [...usados].join(', '));
  // as 4 visões com o ícone delas, como no mockup do Painel
  assert.deepEqual(ITENS_DAS_TELAS.map((t) => [t.id, t.icone]), [['painel', 'lista'], ['foco', 'foco'], ['cartoes', 'grade'], ['linha', 'linha']]);
});

test('spec 017 (US 017.4): o tamanho de todo ícone vem de um token --ic-*, em rem', () => {
  const tema = CSS.find(([f]) => f === 'tema.css')[1];
  const tokens = Object.fromEntries([...tema.matchAll(/(--ic-\d+): ([^;]+);/g)].map((m) => [m[1], m[2]]));
  assert.deepEqual(tokens, { '--ic-12': '.75rem', '--ic-14': '.875rem', '--ic-16': '1rem', '--ic-20': '1.25rem', '--ic-24': '1.5rem' });
  assert.match(tema, /\n\.ico \{ display: block; width: var\(--ic-16\); height: var\(--ic-16\); flex-shrink: 0; \}/);
  let regras = 0;
  for (const [arquivo, css] of CSS) {
    for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sel = m[1].trim();
      if (!/(\.ico|\bsvg)\s*(,|$)/.test(sel)) continue;
      for (const d of m[2].matchAll(/(?:^|;)\s*(width|height):\s*([^;]+)/g)) {
        regras++;
        assert.match(d[2].trim(), /^var\(--ic-(12|14|16|20|24)\)$/, `${arquivo}: ${sel} { ${d[1]}: ${d[2]} }`);
      }
    }
  }
  assert.ok(regras >= 30, `${regras} medidas de ícone`);
});

// ---- o estado nunca só pela cor ----

test('spec 018 (US 018.3, D29 e D44): a segunda parte da etiqueta estreita vira o ícone do estado, com a dica', () => {
  for (const [claude, ic] of [['esperando', 'sino'], ['lendo', 'olho'], ['escrevendo', 'lapis'], ['trabalhando', 'ia'], ['segundo_plano', 'pausa']]) {
    const e = etiquetaComposta(manual(1, claude), AGORA, 0);
    const h = htmlEtiqueta(e, 8);
    // a etiqueta inteira na dica; para o leitor de tela, só a segunda parte (a primeira já foi lida)
    assert.ok(h.endsWith(`<span class="pt2 s-${claude}" role="img" title="${esc(e.texto)}" aria-label="${esc(e.p2.texto)}">${icone(ic)}</span>`), `${e.texto}: ${h}`);
  }
  // nos dois CSS, o .pt2 é o ícone no tom da parte (a classe s-*), e não mais um ponto de cor
  for (const [arquivo, css] of CSS.filter(([f]) => f === 'app.css' || f === 'dock.css')) {
    assert.match(css, /\n\.pt2 \{ display: inline-block; margin-left: var\(--e-1\); vertical-align: middle; \}\n\.pt2 \.ico \{ width: var\(--ic-12\); height: var\(--ic-12\); \}/, arquivo);
    assert.doesNotMatch(css, /\.pt2 \{[^}]*(background|border-radius)/, arquivo);
  }
  // o quadradinho do espaço no expandido e o ponto do espaço no recolhido: o nome na dica e no leitor de tela
  const snap = { espacos: ESPACOS, grupos: [] };
  assert.equal(pontoDoEspaco(snap, { espaco_id: 2 }), '<i class="desp" style="--e:#e86bd0" role="img" title="Espaço: Pessoal" aria-label="Espaço: Pessoal"></i>');
  assert.match(pontoRecolhido({ nome: 'Leitura' }, { modo: 'timer', espaco: ESPACOS[1] }), /^<i role="img" title="Leitura · espaço Pessoal" aria-label="Leitura · espaço Pessoal"><\/i>$/);
});

// ---- a revisão da parte C ----

test('revisão da parte C (M4): a engrenagem tem dentes e não se confunde com o sol', () => {
  const g = ICONES.engrenagem;
  // uma roda fechada (um contorno só, com 6 dentes de topo em arco) e o furo no meio; o sol e a
  // engrenagem do mockup são um círculo com raios soltos
  assert.match(g, /^<path d="M[^"]+z" [^>]*\/><circle cx="8" cy="8" r="2" [^>]*\/>$/);
  assert.equal((g.match(/A6\.3 6\.3 /g) ?? []).length, 6, 'os 6 dentes');
  assert.notEqual(g, ICONES.sol);
  assert.doesNotMatch(g, /M8 1\.9v1\.7/, 'sem os raios do mockup');
});

test('revisão da parte C (M5): um estado fora da tabela ainda aparece, com o ícone neutro e o nome na dica', () => {
  assert.equal(ICONE_NEUTRO, 'pontos');
  assert.ok(ICONES[ICONE_NEUTRO]);
  for (const [k, nome] of Object.entries(ESTADOS)) assert.equal(iconeDoEstado(k), nome, k);
  assert.equal(iconeDoEstado('estado_novo'), ICONE_NEUTRO);
  const novo = { k: 'estado_novo', texto: 'algo novo' };
  // a segunda parte, no cartão estreito: o neutro, com a etiqueta na dica e a parte no leitor de tela
  const e = { p1: { k: 'manual', texto: '▶ ligado' }, p2: novo, texto: '▶ ligado · algo novo' };
  assert.equal(
    htmlEtiqueta(e, 8),
    `<span class="s-manual">▶ ligado</span><span class="pt2 s-estado_novo" role="img" title="▶ ligado · algo novo" aria-label="algo novo">${icone('pontos')}</span>`,
  );
  // o selo do dock: o neutro, com a etiqueta na dica; sem a situação, o ponto liso de sempre
  const so = { p1: novo, p2: null, texto: 'algo novo' };
  assert.equal(iconeDaEtiqueta(so), ICONE_NEUTRO);
  const { estadoDoSelo } = funcoesDoRecolhido({ agora: AGORA, config: {}, espacos: [], grupos: [] });
  assert.deepEqual(estadoDoSelo({ etiqueta: so }, true), { icone: ICONE_NEUTRO, dica: 'algo novo' });
  assert.equal(estadoDoSelo({ etiqueta: so }, false), null);
});

test('revisão da parte C (M5): o leitor de tela ouve a etiqueta uma vez só', () => {
  // o que o leitor lê de um pedaço: o aria-label no lugar de um role="img", nada do que é aria-hidden
  const lido = (h) =>
    h
      .replace(/<(\w+)[^>]*role="img"[^>]*aria-label="([^"]*)"[^>]*>[\s\S]*?<\/\1>/g, ' $2 ')
      .replace(/<(\w+)[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/\1>/g, ' ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const vezes = (s, parte) => s.split(parte).length - 1;
  // a etiqueta estreita: a primeira parte no texto, só a segunda no ícone
  assert.equal(lido(htmlEtiqueta(etiquetaComposta(manual(1, 'esperando'), AGORA, 0), 8)), '▶ ligado esperando você');
  assert.equal(lido(htmlEtiqueta(etiquetaComposta(manual(1, 'lendo'), AGORA, 0), 8)), '▶ ligado lendo');
  // o recolhido: a etiqueta inteira no selo; o "esperando você" escrito fica só para os olhos
  for (const t of [lembrete(1), manual(1, 'esperando'), pausado(1, 'esperando')]) {
    const [linha] = recolhido([t]);
    assert.ok(linha.includes(ESPERANDO), linha);
    assert.equal(vezes(lido(linha), 'esperando você'), 1, lido(linha));
  }
});

test('revisão da parte C (M6): nenhum botão só com o "?" (o do tour é o ícone `ajuda`)', () => {
  let vistos = 0;
  for (const [arquivo, fonte] of [...HTML, ...JS]) {
    for (const b of botoes(fonte)) {
      vistos++;
      // o "?" sozinho é o símbolo de controle do D47; dentro de uma frase, é texto (fica)
      assert.notEqual(b.literal.replace(/<[^>]*>/g, '').trim(), '?', `${arquivo}: ${b.tag}`);
    }
  }
  assert.ok(vistos > 100, `${vistos} botões vistos`);
  const idx = HTML.find(([f]) => f === 'index.html')[1];
  assert.match(idx, /<button class="ic" id="bt-tour"[^>]*><svg class="ico" viewBox="0 0 16 16" aria-hidden="true" data-ic="ajuda"><\/svg><\/button>/);
});

test('revisão da parte C (M2): as dicas do dock dizem o que o D2 faz, nos dois idiomas', () => {
  const { 'pt-BR': pt, en } = DICIONARIOS;
  // o lembrete parado: o ▶ (o play de sempre) e o ■
  for (const d of [pt, en]) {
    for (const dica of [d.dicaLembreteEsperando('T'), d.dicaLembreteSegundoPlano('T')]) {
      assert.ok(dica.includes('▶') && dica.includes('■'), dica);
      assert.ok(dica.indexOf('▶') < dica.indexOf('■'), `na ordem do dock: ${dica}`);
    }
    // a ajuda de "Lembretes no dock": o ▶ e o ■ do "esperando você", e o ▶ do pausado (no "Saiba
    // mais" desde a spec 025, D26)
    assert.ok(d.esperaSecaoDicaMais.includes('■'), d.esperaSecaoDicaMais);
  }
  // o "Espaço em texto": só o nome do espaço, em cima do nome do timer (o estado foi para o selo)
  assert.match(pt.dockEspacoDicaMais, /Espaço em texto: o nome do espaço em cima do nome do timer\./);
  assert.match(en.dockEspacoDicaMais, /Space as text: the space name above the timer name\./);
  for (const d of [pt, en]) assert.doesNotMatch(`${d.dockEspacoDica} ${d.dockEspacoDicaMais}`, /antes do que o timer está fazendo|before what the timer is doing/);
  // o pausado segue só com o ▶ (é o que ele tem)
  assert.equal(pt.dicaLembretePausado('T'), 'T: pausado. ▶ para retomar.');
  assert.equal(en.dicaLembretePausado('T'), 'T: paused. ▶ to resume.');
});

// ---- a revisão final das partes A a C ----

/** As regras de um CSS (sem comentários), com os seletores de cada uma separados. */
const regras = (css) =>
  [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    seletores: m[1].split(',').map((s) => s.trim()).filter(Boolean),
    corpo: m[2],
  }));

test('revisão final (F-M1): o "Mais opções" do dialogo.css não pega o "·" da etiqueta composta', () => {
  const dialogo = CSS.find(([f]) => f === 'dialogo.css')[1];
  const doMais = regras(dialogo).flatMap((r) => r.seletores).filter((s) => /\.mais\b(?!-)/.test(s));
  assert.ok(doMais.length >= 8, doMais.join(' | '));
  // toda regra do "Mais opções" é só do <details> (o separador é um <span class="mais">)
  for (const s of doMais) assert.match(s, /^details\.mais\b/, s);
  // e o separador segue sendo o <span class="mais">, sem borda em nenhum CSS
  assert.match(htmlEtiqueta(etiquetaComposta(manual(1, 'lendo'), AGORA, 0)), /<span class="mais"> · <\/span>/);
  for (const [arquivo, css] of CSS) {
    for (const r of regras(css)) {
      if (r.seletores.some((s) => /(^|[\s>+~(,])\.mais\b(?!-)/.test(s))) assert.doesNotMatch(r.corpo, /border|padding/, `${arquivo}: ${r.seletores.join(', ')}`);
    }
  }
});

test('revisão final (F-M2 e F-M3): o 👥 apagado e o ■ dos cartões numa regra só', () => {
  const app = regras(CSS.find(([f]) => f === 'app.css')[1]);
  const com = (sel, prop) => app.filter((r) => r.seletores.includes(sel) && new RegExp(`(^|;)\\s*${prop}\\s*:`).test(r.corpo));
  // a cor do 👥 apagado nos cartões: uma declaração só (a outra nunca valia). Spec 025: o cartão do
  // Painel (.k) virou a linha (.kl, com as ações na regra dela); ficam as do cartão dos Cartões (.kc)
  assert.equal(com('.kc .h .reu:not(.on)', 'color').length, 1);
  assert.match(com('.kc .h .reu:not(.on)', 'color')[0].corpo, /background: var\(--btn\); color: var\(--tx2\);/);
  // o ■ do cartão: a medida numa regra só
  const r = com('.kc .pe', 'width');
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].seletores, ['.kc .pe']);
  assert.match(r[0].corpo, /width: 1\.75rem; height: 1\.75rem;/);
  // na linha do Painel, o ⋯, o 👥 e o ■ numa regra só
  assert.equal(com('.kl .ka', 'width').length, 1);
  assert.deepEqual(com('.kl .ka', 'width')[0].seletores, ['.kl .km', '.kl .ka']);
});
