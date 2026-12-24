// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 039: o dock recolhido em coluna (a barra na borda e um timer por linha), o que ele mostra
// (Tudo, Siglas ou Só o total), a sigla do timer e as duas sobras da 016 no dock (a pergunta da
// sessão nova inteira no expandido e a lista "Ligados a timers" depois do "Desfazer" do dock). O
// desenho do dock sai da fonte (teste-dock.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formaDoDock, mostraDoDock, siglaEscrita, siglaDoTimer, siglasDoDock, sinalDoDock, timersParaDock, TRABALHO, REUNIAO } from './formato.js';
import { usarAtividades, usarEsperaApp, perguntaSessaoNova } from './componentes.js';
import { DICIONARIOS, definirIdioma } from './textos.js';
import { timerParaSalvar, campoSigla } from './editar.js';
import * as ajustes from './ajustes.js';
import { criarRedesenho } from './redesenho.js';
import { desenhosDoDock, trecho } from './teste-dock.js';

const fonte = (nome) => readFileSync(new URL(nome, import.meta.url), 'utf8');
const css = readFileSync(new URL('../css/dock.css', import.meta.url), 'utf8');
/** O corpo da regra de seletor `sel` (exato) no dock.css. */
const regra = (sel) => {
  const m = css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`));
  assert.ok(m, `sem a regra ${sel}`);
  return m[1];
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
/** Os trechos aparecem no texto, nesta ordem. */
function emOrdem(texto, trechos) {
  let de = 0;
  for (const t of trechos) {
    const i = texto.indexOf(t, de);
    assert.ok(i >= 0, `fora de ordem ou sem: ${t}`);
    de = i + t.length;
  }
}

const M = 60_000;
const H = 60 * M;
const AGORA = Date.UTC(2026, 11, 24, 15, 0);
usarAtividades([
  { id: TRABALHO, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivada: false },
  { id: REUNIAO, nome: 'Reunião', cor: '#e8a23a', ordem: 1, arquivada: false },
]);
usarEsperaApp(0);

const timer = (id, nome, extra = {}) => ({
  id,
  nome,
  sigla: null,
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
  ultimo_uso: null,
  espaco_id: 1,
  ...extra,
});
const rodando = (id, nome, ha, extra = {}) =>
  timer(id, nome, { rodando: true, situacao: 'manual', manual_atividade_id: TRABALHO, ultimo_uso: AGORA, trechos: [{ inicio: AGORA - ha, fim: null, origem: 'manual', atividade_id: TRABALHO }], ...extra });
const esperando = (id, nome, extra = {}) =>
  timer(id, nome, { situacao: 'esperando', situacao_claude: 'esperando', espera_desde: AGORA - 5 * M, espera_ultima: AGORA - 5 * M, ultimo_uso: AGORA - 5 * M, ...extra });

const ESPACOS = [
  { id: 1, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivado: false },
  { id: 2, nome: 'Pessoal', cor: '#e8a23a', ordem: 1, arquivado: false },
];
function snapDe(timers, config = {}, espacos = ESPACOS.slice(0, 1)) {
  return {
    agora: AGORA,
    rodando: timers.filter((t) => t.rodando).length,
    lendo: null,
    escrevendo: false,
    avisos: [],
    config: { espera_dock_min: 30, dock_situacao: true, ...config },
    espacos,
    perguntas: [],
    grupos: [{ id: 1, nome: 'Projeto A', espaco_id: 1, timers }],
  };
}
/** Os três do mockup: dois rodando e um esperando você. */
const TRES = () => [rodando(1, 'Site novo', 3 * H), rodando(2, 'Inglês', 25 * M), esperando(3, 'App mobile')];
const recolhido = (timers, config, espacos) => desenhosDoDock(snapDe(timers, config, espacos), AGORA).recolhido;
/** As linhas (`.dk`) de um recolhido. */
const linhas = (h) => h.split('<div class="dk').slice(1);
const COLUNA = { dock_forma: 'coluna' };

// ---- a forma e o que mostra (US 039.1 e 039.5) ----

test('spec 039 (US 039.1 e 039.5): sem a config, ou com um valor desconhecido, em linha e com tudo', () => {
  for (const ruim of [undefined, null, '', 'diagonal', 3]) {
    assert.equal(formaDoDock({ config: { dock_forma: ruim } }), 'linha', String(ruim));
    assert.equal(mostraDoDock({ config: { dock_mostra: ruim } }), 'tudo', String(ruim));
  }
  assert.equal(formaDoDock({}), 'linha');
  assert.equal(mostraDoDock(undefined), 'tudo');
  assert.equal(formaDoDock({ config: COLUNA }), 'coluna');
  for (const m of ['tudo', 'siglas', 'so_total']) assert.equal(mostraDoDock({ config: { dock_mostra: m } }), m);
});

test('spec 039 (US 039.1): quem atualiza não vê mudança: sem os campos novos, o recolhido é o de "Em linha" e "Tudo"', () => {
  const antes = recolhido(TRES());
  assert.equal(recolhido(TRES(), { dock_forma: 'linha', dock_mostra: 'tudo' }), antes);
  assert.match(antes, /^<div class="pilula">/);
  assert.doesNotMatch(antes, /dbar|dsinal|class="sg"/);
});

test('spec 039 (US 039.1 e 039.5): os dois ajustes ficam em Ajustes → Dock, antes do tamanho, com o título à vista', () => {
  const f = ajustes.campoDockForma('coluna');
  assert.match(f, /role="radiogroup" aria-labelledby="aj-dock-forma"/);
  emOrdem(f, ['Forma do dock recolhido', 'value="linha"', 'Em linha', 'value="coluna"', 'Em coluna', 'Em coluna: um timer por linha, com o que cada um está fazendo escrito.']);
  assert.match(f, /value="coluna"[^>]* checked/);
  assert.match(ajustes.campoDockForma('diagonal'), /value="linha"[^>]* checked/);
  const m = ajustes.campoDockMostra('siglas');
  emOrdem(m, ['O que o dock recolhido mostra', 'Tudo', 'Siglas', 'Só o total', 'Siglas: o selo, a sigla', 'Só o total: o']);
  assert.match(m, /value="siglas"[^>]* checked/);
  assert.match(ajustes.campoDockMostra(undefined), /value="tudo"[^>]* checked/);
  const js = fonte('./ajustes.js');
  emOrdem(js.slice(js.indexOf('export function htmlDosAjustes(')), ['campoDockModo(', 'campoDockForma(', 'campoDockMostra(', 'campoDockTamanho(', 'campoDockMax(']);
  // salvam na hora e seguem o snapshot
  assert.match(js, /nome === 'dock_forma' \|\| nome === 'dock_mostra'/);
  assert.match(js, /\['dock_forma', formaDoDock\(snap\)\]/);
  assert.match(js, /\['dock_mostra', mostraDoDock\(snap\)\]/);
  const { en } = DICIONARIOS;
  assert.deepEqual([en.dockFormaRotulo, ...en.dockFormaOps.map(([, r]) => r)], ['Collapsed dock shape', 'Row', 'Column']);
  assert.deepEqual([en.dockMostraRotulo, ...en.dockMostraOps.map(([, r]) => r)], ['What the collapsed dock shows', 'Everything', 'Initials', 'Total only']);
});

// ---- a coluna (US 039.2) ----

test('spec 039 (US 039.2 e 039.3): a coluna vem na ordem da importância: a barra, os timers e o "+N"', () => {
  const ts = [...TRES(), rodando(4, 'Sala nova', M)];
  const h = recolhido(ts, { ...COLUNA, dock_max: 2, dock_botoes: 'dois' });
  emOrdem(h, ['class="pilula coluna"', 'class="dbar"', 'class="dtot"', 'data-acao="expandir"', 'data-acao="abrir"', 'Site novo', 'Inglês', 'class="dmais"', '+1 rodando', '+1 esperando']);
  assert.equal(linhas(h).length, 2);
  // os mesmos timers e a mesma ordem do recolhido em linha
  const ids = (x) => [...x.matchAll(/data-hm="(\d+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids(h), ids(recolhido(ts, { dock_max: 2 })));
  assert.match(h, /<span class="vez">\+1 esperando<\/span>/);
});

test('spec 039 (US 039.2): a linha tem o selo, o nome, a situação escrita, o tempo e o botão', () => {
  const [site, , app] = linhas(recolhido(TRES(), COLUNA));
  emOrdem(site, ['class="selo"', 'class="nm" title="Site novo"', 'class="sit ', 'class="t mono"', '3:00', 'data-acao="pausar"']);
  assert.match(site, /<span class="sit [^"]*" title="[^"]+" aria-hidden="true">/, 'a etiqueta inteira na dica; o leitor de tela já a ouve no selo');
  assert.doesNotMatch(site, /data-acao="encerrar"/, 'o ■ só no lembrete');
  emOrdem(app, ['class="nm" title="App mobile"', 'class="sit esperando"', 'esperando você', 'data-acao="play"', 'data-acao="encerrar"']);
  assert.equal(app.match(/esperando você<\/span>/g)?.length, 1, 'a situação uma vez só');
});

test('spec 039 (US 039.2): sem o ■ no dock, o lembrete da coluna fica só com o ▶; sem a situação, o ponto', () => {
  const sem = recolhido(TRES(), { ...COLUNA, dock_encerrar: false });
  assert.doesNotMatch(sem, /data-acao="encerrar"/);
  const seca = recolhido(TRES(), { ...COLUNA, dock_situacao: false });
  assert.equal(linhas(seca).length, 2, 'o lembrete vem da situação');
  assert.doesNotMatch(seca, /class="sit|class="selo/);
  assert.match(linhas(seca)[0], /<i><\/i><span class="nm"/);
});

test('spec 039 (US 039.2): o espaço do timer segue o ajuste "Espaço no dock"', () => {
  const texto = recolhido(TRES(), { ...COLUNA, dock_espaco: 'texto' }, ESPACOS);
  assert.match(linhas(texto)[0], /<span class="tx"><small class="sit" title="Trabalho">.*?<\/small><span class="nm"/);
});

test('spec 039 (US 039.2): sem timer à vista, só a barra, na largura dela', () => {
  const h = recolhido([], COLUNA);
  assert.match(h, /^<div class="pilula coluna vazia"><div class="dbar">/);
  assert.equal(linhas(h).length, 0);
  assert.match(regra('.pilula.coluna.vazia'), /width: auto;/);
});

test('spec 039 (US 039.2 e 039.3): o CSS da coluna: a largura fixa em rem, o espelho embaixo e as reticências', () => {
  assert.match(regra('.pilula.coluna'), /flex-direction: column;.*width: 22\.5rem;/);
  assert.match(regra('.pilula.coluna.siglas'), /width: 12\.5rem;/);
  assert.match(regra('html[data-lado-y="baixo"] .pilula.coluna'), /flex-direction: column-reverse;/);
  assert.match(regra('.coluna .dk > .nm, .coluna .dk .tx'), /min-width: 5rem;/);
  assert.match(regra('.coluna .dk > .sit'), /max-width: 8\.5rem;/);
  // com 10 h ou mais no tempo, o "esperando você" fica inteiro, e quem cede é o nome
  assert.match(regra('.coluna .dk > .sit.esperando'), /flex-shrink: 0;/);
  assert.match(regra('.coluna:not(.siglas, .vazia) ~ .ask:not(.sn)'), /width: 22\.5rem;/);
  // numa tela pequena, os timers ficam inteiros e a pergunta rola
  assert.match(regra('.rec'), /max-height: var\(--tela-h, none\);/);
  assert.match(regra('.rec > .ask'), /flex-shrink: 1;.*overflow-y: auto;/);
  assert.match(fonte('./dock.js'), /setProperty\('--tela-h', `\$\{window\.screen\.availHeight\}px`\)/);
});

test('spec 039 (US 039.2): na coluna, o segundo clique de um duplo não pega o timer que veio parar sob o mouse', async () => {
  const codigo = trecho('let travaAte = 0;', 'const todosTimers =') + trecho('async function aoClicar(ev) {', '/** A alça do canto');
  const feitos = [];
  const dep = { snap: {}, REUNIAO, Date: { now: () => 1_000 }, agir: async (comando, args) => feitos.push(`${comando} ${args.timer_id}`) };
  // eslint-disable-next-line no-new-func
  const { aoClicar } = new Function('dep', `const { ${Object.keys(dep).join(', ')} } = dep;\n${codigo}\nreturn { aoClicar };`)(dep);
  const clique = (acao, timer, detail, coluna = true) => {
    const alvo = { dataset: { acao, timer: String(timer) } };
    return aoClicar({ detail, target: { closest: (sel) => (sel === '[data-acao]' || (coluna && sel === '.coluna .dk') ? alvo : null) } });
  };
  await clique('pausar', 1, 1);
  await clique('pausar', 2, 2); // o duplo clique, com as linhas já noutra ordem
  assert.deepEqual(feitos, ['pausar 1']);
  // dois timers em seguida, cada um com o seu clique, e o mesmo timer duas vezes: tudo pega
  await clique('pausar', 2, 1);
  await clique('play', 3, 1);
  await clique('pausar', 3, 2);
  assert.deepEqual(feitos, ['pausar 1', 'pausar 2', 'play 3', 'pausar 3']);
  // em linha, como sempre
  await clique('play', 1, 1, false);
  await clique('play', 2, 2, false);
  assert.deepEqual(feitos.slice(-2), ['play 1', 'play 2']);
});

test('spec 039 (US 039.2): a pergunta do recolhido que rola guarda a rolagem, e outra pergunta abre no topo', () => {
  const doc = Object.assign(new EventTarget(), { activeElement: null, hasFocus: () => true });
  let rolavel = null;
  const raiz = {
    className: '',
    contains: () => false,
    querySelectorAll: () => [],
    querySelector: () => rolavel,
    set innerHTML(html) {
      const m = html.match(/class="(?:ask[^"]*)" data-pergunta="(\d+)"/);
      rolavel = m ? { scrollTop: 0, dataset: { pergunta: m[1] }, getAttribute: () => null } : null;
    },
  };
  const comPergunta = (id, nome) => {
    const s = snapDe([rodando(1, nome, H)], COLUNA);
    s.perguntas = [{ id, tipo: 'volta_inatividade', texto: 'Você ficou 14 min fora.', opcoes: [['retomar', 'Retomar agora']] }];
    return desenhosDoDock(s, AGORA).recolhido;
  };
  let html = comPergunta(7, 'Site novo');
  const r = criarRedesenho({ raiz, montar: () => ({ classe: 'rec', html }), rolavel: '.dx-lista, .rec > .ask', doc, janela: new EventTarget() });
  r.pedir();
  rolavel.scrollTop = 90;
  html = comPergunta(7, 'Site velho');
  r.pedir();
  assert.equal(rolavel.scrollTop, 90, 'a mesma pergunta');
  html = comPergunta(8, 'Site velho');
  r.pedir();
  assert.equal(rolavel.scrollTop, 0, 'outra pergunta');
  // rolando, ela não arrasta a janela
  const marcar = new Function('raiz', `${trecho('function marcarRolagem() {', 'function medir() {')}\nmarcarRolagem();`); // eslint-disable-line no-new-func
  const attrs = {};
  const ask = { scrollHeight: 400, clientHeight: 250, setAttribute: (k, v) => (attrs[k] = v), removeAttribute: (k) => delete attrs[k] };
  marcar({ querySelector: () => ask });
  assert.deepEqual(attrs, { 'data-tauri-drag-region': 'false' });
  ask.clientHeight = 400;
  marcar({ querySelector: () => ask });
  assert.deepEqual(attrs, {});
});

// ---- as siglas (US 039.5) ----

test('spec 039 (US 039.5): a sigla sozinha sai das iniciais, sem as palavras de ligação', () => {
  const casos = {
    'Site novo': 'SN',
    'Curso de inglês': 'CI',
    'Inglês': 'IN',
    'The art of war': 'AW',
    'água e sabão': 'ÁS',
    '3D da sala': '3S',
    'X': 'X',
    'de': 'DE',
    '(beta) site': 'BS',
    '🎨': '🎨',
    '🇧🇷 !!': '🇧🇷',
    '  ': '',
  };
  for (const [nome, sigla] of Object.entries(casos)) assert.equal(siglaDoTimer(nome), sigla, nome);
});

test('spec 039 (US 039.5): a sigla escrita vale como foi escrita, com até 3 caracteres como a pessoa os vê', () => {
  assert.equal(siglaEscrita('  sN '), 'sN');
  assert.equal(siglaEscrita('ABCD'), 'ABC');
  assert.equal(siglaEscrita('👨‍👩‍👧‍👦🏳️‍🌈🇧🇷👍🏽'), '👨‍👩‍👧‍👦🏳️‍🌈🇧🇷');
  for (const nada of [null, undefined, '', '   ']) assert.equal(siglaEscrita(nada), '');
  assert.equal(siglaDoTimer('Site novo', 'web'), 'web');
  assert.equal(siglaDoTimer('Site novo', '  '), 'SN');
});

test('spec 039 (US 039.5): duas siglas sozinhas iguais: a do timer mais novo ganha uma letra, em qualquer ordem do dock', () => {
  const site = { id: 1, nome: 'Site novo', sigla: null };
  const sala = { id: 5, nome: 'Sala nova', sigla: null };
  for (const ordem of [[site, sala], [sala, site]]) {
    const s = siglasDoDock(ordem);
    assert.deepEqual([s.get(1), s.get(5)], ['SN', 'SNO']);
  }
  // a escrita nunca muda, e a sozinha igual a ela ganha a letra
  const escrita = siglasDoDock([site, { ...sala, sigla: 'sn' }]);
  assert.deepEqual([escrita.get(1), escrita.get(5)], ['SNO', 'sn']);
  const duas = siglasDoDock([{ ...site, sigla: 'X' }, { ...sala, sigla: 'X' }]);
  assert.deepEqual([...duas.values()], ['X', 'X']);
  // três iguais, três diferentes; um nome sem mais letras fica com a repetida
  assert.equal(new Set(siglasDoDock([site, sala, { id: 9, nome: 'Som novo', sigla: null }]).values()).size, 3);
  assert.deepEqual([...siglasDoDock([{ id: 1, nome: 'AB' }, { id: 2, nome: 'AB' }]).values()], ['AB', 'AB']);
});

test('spec 039 (US 039.5): "Siglas", nas duas formas: o selo, a sigla, o tempo e o botão; o nome e a situação na dica', () => {
  for (const forma of ['linha', 'coluna']) {
    const h = recolhido(TRES(), { dock_forma: forma, dock_mostra: 'siglas' });
    assert.equal(h.includes('class="pilula coluna siglas"'), forma === 'coluna');
    const [site, , app] = linhas(h);
    assert.doesNotMatch(h, /class="nm"|class="sit/, forma);
    emOrdem(site, ['class="selo"', 'class="sg"', '>SN</span>', 'class="t mono"', 'data-acao="pausar"']);
    assert.match(site, /<i class="selo" role="img" title="Site novo\n[^"]+" aria-label="Site novo\n[^"]+">/, 'o leitor de tela ouve o nome e o estado');
    // o "esperando você" é o aro coral
    assert.match(app, /<i class="selo vez"/);
    emOrdem(app, ['>AM</span>', 'data-acao="play"', 'data-acao="encerrar"']);
  }
  assert.match(regra('.dk .sg'), /font-size: var\(--f-12\); font-weight: 700;/);
  assert.match(regra('.dk i.selo.vez'), /var\(--sinal\)/);
});

test('spec 039 (US 039.5): "Siglas" com a sigla escrita, sem a situação e com o espaço na dica', () => {
  const ts = [rodando(1, 'Site novo', H, { sigla: '🎨' })];
  assert.match(recolhido(ts, { dock_mostra: 'siglas' }), /aria-hidden="true">🎨<\/span>/);
  assert.equal(timersParaDock(snapDe(ts), AGORA, true)[0].sigla, '🎨');
  const seca = linhas(recolhido(TRES(), { dock_mostra: 'siglas', dock_situacao: false }))[0];
  assert.match(seca, /<i role="img" title="Site novo" aria-label="Site novo"><\/i><span class="sg"/);
  const espaco = linhas(recolhido(TRES(), { dock_mostra: 'siglas', dock_espaco: 'texto' }, ESPACOS))[0];
  assert.match(espaco, /title="[^"]*Site novo[^"]*Trabalho[^"]*"/);
  assert.doesNotMatch(espaco, /<small/);
  // um nome com HTML não vira marcação
  assert.doesNotMatch(recolhido([rodando(1, '<b>x', H, { sigla: '<b>' })], { dock_mostra: 'siglas' }), /<b>x|><b><\/span>/);
});

test('spec 039 (US 039.5): o campo "Sigla" vem depois do nome, no criar e no editar, e vai no que o núcleo grava', () => {
  const campo = campoSigla('SN');
  assert.match(campo, /name="sigla"[^>]*value="SN"/);
  assert.match(campo, /Até 3 letras ou um emoji \(Win \+ \. abre os emojis\)\. Vazio: as iniciais do nome\./);
  noIdioma('en', () => assert.match(campoSigla(null), /Initials.*Up to 3 letters or an emoji/s));
  assert.equal(timerParaSalvar({ id: 1, nome: 'A', cor: '#fff', sigla: 'SN' }).sigla, 'SN');
  assert.equal(timerParaSalvar({ id: 1, nome: 'A', cor: '#fff' }).sigla, null);
  const js = fonte('./editar.js');
  for (const f of ['export function novoTimer(', 'export function editarTimer(']) {
    emOrdem(js.slice(js.indexOf(f)), ["campoTexto('nome'", 'campoSigla(', 'campoGrupo(', 'ligarSigla(form)', 'sigla: siglaDoForm(form)']);
  }
});

// ---- só o total (US 039.5) ----

test('spec 039 (US 039.5): "Só o total" é igual nas duas formas: o sinal, o "hoje" e o ⤢, sem botão de timer', () => {
  const h = recolhido(TRES(), { dock_mostra: 'so_total' });
  assert.equal(recolhido(TRES(), { dock_mostra: 'so_total', dock_forma: 'coluna' }), h);
  emOrdem(h, ['class="pilula"', 'class="dsinal"', 'class="dtot"', 'data-acao="expandir"']);
  assert.doesNotMatch(h, /class="dk|data-acao="play"|class="dmais"/);
  assert.match(h, /role="img" title="2 rodando: Site novo e Inglês · 1 esperando você: App mobile" aria-label="2 rodando, 1 esperando você"/);
  assert.equal(h.match(/<i style="--c/g)?.length, 2);
  assert.match(h, /<span class="vez"><svg.*?<\/svg>1<\/span>/s);
});

test('spec 039 (US 039.5): o sinal mostra até 3 pontos e o "+N", sem o limite do recolhido, e some sem nada', () => {
  const cinco = snapDe([1, 2, 3, 4, 5].map((i) => rodando(i, `T${i}`, i * H)), { dock_max: 1 });
  const s = sinalDoDock(cinco, true, AGORA);
  assert.deepEqual([s.cores.length, s.mais, s.esperando], [3, 2, 0]);
  assert.equal(s.leitor, '5 rodando');
  // quem roda e espera você conta nos dois
  const dois = sinalDoDock(snapDe([rodando(1, 'Site novo', H, { situacao_claude: 'esperando', espera_desde: AGORA - M, espera_ultima: AGORA - M })]), true, AGORA);
  assert.deepEqual([dois.cores.length, dois.esperando], [1, 1]);
  // sem a situação no dock, só os pontos
  assert.equal(sinalDoDock(snapDe(TRES()), false, AGORA).esperando, 0);
  assert.equal(sinalDoDock(snapDe([timer(1, 'Parado')]), true, AGORA), null);
  assert.doesNotMatch(recolhido([], { dock_mostra: 'so_total' }), /dsinal/);
  noIdioma('en', () => assert.equal(sinalDoDock(snapDe(TRES()), true, AGORA).leitor, '2 running, 1 waiting for you'));
});

// ---- as sobras da 016 (US 039.6) ----

test('spec 039 (US 039.6): as regras de programa que mudam no núcleo chegam aos Ajustes abertos', () => {
  const rust = readFileSync(new URL('../../src-tauri/src/comandos.rs', import.meta.url), 'utf8');
  const janelas = readFileSync(new URL('../../src-tauri/src/janelas.rs', import.meta.url), 'utf8');
  assert.match(janelas, /EVENTO_REGRAS_JANELA: &str = "regras-janela-mudaram"/);
  for (const f of ['pub fn salvar_regra_janela(', 'pub fn remover_regra_janela(']) {
    const i = rust.indexOf(f);
    assert.ok(i > 0, f);
    assert.match(rust.slice(i, rust.indexOf('#[tauri::command', i)), /regras_janela_mudaram\(&app, /, f);
  }
  const painel = fonte('./painel.js');
  assert.match(painel, /ouvir\('regras-janela-mudaram', \(regras\) => document\.dispatchEvent\(new CustomEvent\('regras-janela-mudaram', \{ detail: regras \}\)\)\)/);
  assert.match(painel, /\nvigiarRegrasJanela\(\);/);
});

test('spec 039 (US 039.6): a pergunta da sessão nova cabe inteira no expandido: mais baixa, com a ajuda ao marcar a caixa', () => {
  const p = { id: 7, tipo: 'sessao_nova', sessao_id: 's1', sessao_nome: 'Ajustar o login', pasta: 'D:/exemplo/site', pastas: [{ pasta: 'D:/exemplo/site', curta: 'exemplo/site' }], opcoes: [['ligar:1', 'Site novo'], ['outro', 'Outro timer…'], ['novo', '+ Novo timer…'], ['nao', 'Não contar']] };
  const h = perguntaSessaoNova(p);
  // a ajuda desmarcada fica na dica da caixa, e o nome cortado, na dica dele
  assert.match(h, /<label class="sn-caixa" title="Marcado, as próximas sessões nessa pasta contam sozinhas no timer que você escolher\.">/);
  assert.match(h, /<dd class="sn-nome"><span title="Ajustar o login">/);
  assert.match(regra('.dx-ask .sn-sempre:has(> .sn-caixa input:not(:checked)) .sn-ajuda'), /display: none;/);
  assert.match(regra('.dx-ask .sn-nome'), /-webkit-line-clamp: 1;/);
  // marcada, o "esta e as próximas sessões na pasta" vai para a linha de baixo, e o nome do timer fica inteiro
  assert.match(regra('.dx-ask .sn-sempre:has(> .sn-caixa input:checked) ~ .sn-o button.sn-principal'), /flex-direction: column;/);
  assert.match(regra('.dx-asks:has(.dx-ask.sn) + .dx-lista'), /min-height: min\(3\.5rem, 25%\);/);
});
