// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 040, parte 1 (US 040.1 e 040.2): o dock recolhido segue a aba do dock (só os timers do espaço
// escolhido), o botão do espaço com o menu (a E1) e o número do que roda ou espera você nos outros
// espaços (a N1). O desenho e os tratadores do dock saem da fonte (teste-dock.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TRABALHO, REUNIAO, recolherAoPerderFoco } from './formato.js';
import { usarAtividades, usarEsperaApp } from './componentes.js';
import { snapDoRecolhido, foraDoRecolhido, botaoDoEspaco, menuDoEspaco, itemVizinho, numeroDaAba, espacoDoBotao, abaDoDock } from './espacos.js';
import { chaveDoDesenho, criarRedesenho } from './redesenho.js';
import { definirIdioma } from './textos.js';
import { desenhosDoDock, trecho, DOCK } from './teste-dock.js';

const css = readFileSync(new URL('../css/dock.css', import.meta.url), 'utf8');
/** O corpo da regra de seletor `sel` (exato) no dock.css. */
const regra = (sel) => {
  const m = css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`));
  assert.ok(m, `sem a regra ${sel}`);
  return m[1];
};
/** `f()` em inglês, e de volta ao português. */
function emIngles(f) {
  definirIdioma('en');
  try {
    return f();
  } finally {
    definirIdioma('pt-BR');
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

const timer = (id, nome, espaco_id, extra = {}) => ({
  id, nome, espaco_id, sigla: null, cor: '#7b88ff', rodando: false, situacao: null, situacao_claude: null, manual_atividade_id: null,
  espera_desde: null, espera_ultima: null, pausado_em: null, encerrado: false, atividade_padrao_id: TRABALHO, trechos: [], ajustes: [],
  ajuste_ms: 0, sessoes: [], zerado_em: null, ultimo_uso: null, ...extra,
});
const rodando = (id, nome, espaco, ha = H, extra = {}) =>
  timer(id, nome, espaco, { rodando: true, situacao: 'manual', manual_atividade_id: TRABALHO, trechos: [{ inicio: AGORA - ha, fim: null, origem: 'manual', atividade_id: TRABALHO }], ...extra });
const esperando = (id, nome, espaco, ha = 5 * M) =>
  timer(id, nome, espaco, { situacao: 'esperando', situacao_claude: 'esperando', espera_desde: AGORA - ha, espera_ultima: AGORA - ha });
const pausado = (id, nome, espaco) => timer(id, nome, espaco, { pausado_em: AGORA - 2 * M });

const ESPACOS = [
  { id: 1, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivado: false },
  { id: 2, nome: 'Pessoal', cor: '#e86fa6', ordem: 1, arquivado: false },
  { id: 3, nome: 'Velho', cor: '#888888', ordem: 2, arquivado: true },
];
/** Um grupo por espaço que tenha timer. `aba`: a do dock (nula: "Todos"). */
function snapDe(aba, timers, { config = {}, espacos = ESPACOS } = {}) {
  return {
    agora: AGORA,
    rodando: timers.filter((t) => t.rodando).length,
    lendo: null,
    escrevendo: false,
    avisos: [],
    perguntas: [],
    escondidos_hoje: [],
    config: { dock_aba: aba, espera_dock_min: 30, pausado_dock_min: 10, dock_situacao: true, ...config },
    espacos,
    grupos: espacos.map((e) => ({ id: e.id * 10, nome: `Grupo ${e.id}`, espaco_id: e.id, timers: timers.filter((t) => t.espaco_id === e.id) })).filter((g) => g.timers.length),
  };
}
/** No Trabalho, um que roda, um pausado e um esperando você; no Pessoal, um que roda. */
const QUATRO = () => [rodando(1, 'Site novo', 1, 2 * H), pausado(2, 'Relatório', 1), esperando(3, 'App mobile', 1), rodando(4, 'Inglês', 2, H)];
const recolhido = (snap, opcoes) => desenhosDoDock(snap, AGORA, opcoes).recolhido;
const ids = (h) => [...h.matchAll(/data-hm="(\d+)"/g)].map((m) => Number(m[1]));
/** As seis combinações: a forma e o que ele mostra. */
const FORMAS = ['linha', 'coluna'].flatMap((dock_forma) => ['tudo', 'siglas', 'so_total'].map((dock_mostra) => ({ dock_forma, dock_mostra })));

// ---- US 040.1: o recolhido segue o espaço ----

test('spec 040 (US 040.1): numa aba de espaço, o recolhido mostra só os timers dele, na ordem de sempre; em "Todos", todos', () => {
  for (const config of FORMAS.filter((f) => f.dock_mostra !== 'so_total')) {
    const nome = JSON.stringify(config);
    assert.deepEqual(ids(recolhido(snapDe(1, QUATRO(), { config }))), [1, 2, 3], nome);
    assert.deepEqual(ids(recolhido(snapDe(2, QUATRO(), { config }))), [4], nome);
    assert.deepEqual(ids(recolhido(snapDe(null, QUATRO(), { config }))), [1, 4, 2, 3], nome);
  }
  // o snapshot inteiro fica como está: o relógio, o "Pausar tudo" e o expandido leem dele
  const s = snapDe(1, QUATRO());
  assert.notEqual(snapDoRecolhido(s), s);
  assert.equal(s.grupos.length, 2);
  assert.equal(snapDoRecolhido(snapDe(null, QUATRO())).grupos.length, 2);
});

test('spec 040 (US 040.1): com um espaço só, nada muda: sem botão, sem filtro, mesmo com a aba guardada', () => {
  const um = (aba) => snapDe(aba, QUATRO().slice(0, 3), { espacos: ESPACOS.slice(0, 1) });
  for (const config of FORMAS) {
    const s = um(1);
    s.config = { ...s.config, ...config };
    assert.doesNotMatch(recolhido(s, { menuEspaco: true }), /besp|mesp|dsob/, JSON.stringify(config));
  }
  assert.deepEqual(ids(recolhido(um(1))), [1, 2, 3]);
  assert.equal(recolhido(um(1)), recolhido(um(null)));
});

test('spec 040 (US 040.1): o limite de 1 a 6 e o "+N" contam só os timers do espaço', () => {
  const ts = [rodando(1, 'A', 1, 3 * H), rodando(2, 'B', 1, 2 * H), rodando(3, 'C', 1, H), rodando(4, 'D', 2, 4 * H), rodando(5, 'E', 2, 5 * H)];
  const h = recolhido(snapDe(1, ts, { config: { dock_max: 2 } }));
  assert.deepEqual(ids(h), [1, 2]);
  assert.match(h, /class="dmais"[^>]*><span>\+1 rodando<\/span>/);
  assert.doesNotMatch(recolhido(snapDe(2, ts, { config: { dock_max: 2 } })), /class="dmais"/);
});

test('spec 040 (US 040.1): no "Só o total", o sinal é o do espaço', () => {
  const config = { dock_mostra: 'so_total' };
  assert.match(recolhido(snapDe(1, QUATRO(), { config })), /class="dsinal"[^>]* title="1 rodando: Site novo · 1 esperando você: App mobile"/);
  assert.match(recolhido(snapDe(2, QUATRO(), { config })), /class="dsinal"[^>]* title="1 rodando: Inglês"/);
  // sem nada do espaço, sem o sinal; o número do botão diz que há algo fora
  const vazio = recolhido(snapDe(2, [rodando(1, 'Site novo', 1)], { config }));
  assert.doesNotMatch(vazio, /dsinal/);
  assert.match(vazio, /<span class="ab-n" aria-hidden="true">1<\/span>/);
});

test('spec 040 (US 040.1): o expandido e o "Pausar tudo" seguem como na 038', () => {
  const { expandido } = desenhosDoDock(snapDe(1, QUATRO()), AGORA);
  assert.match(expandido, /data-acao="pausar-tudo" title="2 rodando \(1 em Pessoal\)"/);
  assert.match(DOCK, /case 'pausar-tudo':\s*await agir\('pausar_tudo'\);/);
});

// ---- a N1: o que ficou de fora ----

test('spec 040 (N1): o que roda ou espera você noutro espaço é contado por espaço; em "Todos", nada fica fora', () => {
  const ts = [...QUATRO(), esperando(5, 'Blog', 2), rodando(6, 'Antigo', 3)];
  const partes = (s, sit) => foraDoRecolhido(s, AGORA, sit).map((p) => [p.id, p.rodando, p.esperando]);
  assert.deepEqual(partes(snapDe(1, ts)), [[2, 1, 1], [null, 1, 0]], 'os arquivados no fim');
  assert.deepEqual(partes(snapDe(2, ts)), [[1, 1, 1], [null, 1, 0]], 'o pausado não conta');
  assert.deepEqual(partes(snapDe(null, ts)), []);
  // sem a situação no dock (Ajustes), só os que rodam
  assert.deepEqual(partes(snapDe(2, ts), false), [[1, 1, 0], [null, 1, 0]]);
  // quem roda e espera você conta uma vez
  const dois = rodando(7, 'Curso', 2, H, { situacao_claude: 'esperando', espera_desde: AGORA - M, espera_ultima: AGORA - M });
  assert.deepEqual(partes(snapDe(1, [dois])), [[2, 0, 1]]);
});

test('spec 040 (N1): o "esperando você" de fora sai no tempo dos "Lembretes no dock", como sairia em "Todos"', () => {
  const velho = [esperando(5, 'Blog', 2, 45 * M)];
  assert.deepEqual(foraDoRecolhido(snapDe(1, velho), AGORA), []);
  assert.deepEqual(ids(recolhido(snapDe(null, velho))), []);
  assert.equal(foraDoRecolhido(snapDe(1, velho, { config: { espera_dock_min: 60 } }), AGORA)[0].esperando, 1);
  // as abas do expandido seguem o tempo do app, como na 038
  assert.equal(numeroDaAba(snapDe(1, velho), 1, 2, AGORA).esperando, 1);
});

// ---- US 040.2: o botão ----

test('spec 040 (US 040.2): o botão do espaço vem antes do "hoje" nas seis combinações, com o nome na dica e no leitor de tela', () => {
  for (const config of FORMAS) {
    const h = recolhido(snapDe(1, QUATRO(), { config }));
    const i = h.indexOf('class="besp"');
    assert.ok(i > 0 && i < h.indexOf('class="dtot"') && h.indexOf('class="dtot"') < h.indexOf('data-acao="expandir"'), JSON.stringify(config));
    // a coluna do "Siglas" é estreita: sem a setinha
    const botao = h.slice(i, h.indexOf('</button>', i));
    assert.equal(botao.includes('<svg'), !(config.dock_forma === 'coluna' && config.dock_mostra === 'siglas'), JSON.stringify(config));
  }
  const b = botaoDoEspaco(snapDe(1, QUATRO()), AGORA);
  assert.match(b, /^<button type="button" class="besp" data-acao="menu-espaco" aria-haspopup="menu" aria-expanded="false" title="Espaço do dock: Trabalho\nPessoal: 1 rodando\nClique para trocar" aria-label="Espaço do dock: Trabalho\. Pessoal: 1 rodando" aria-description="Clique para trocar">/);
  assert.match(b, /<span class="qq um" aria-hidden="true"><i style="--e:#5b8def"><\/i><\/span><span class="ab-n" aria-hidden="true">1<\/span>/);
  assert.match(botaoDoEspaco(snapDe(1, QUATRO()), AGORA, { aberto: true }), /aria-expanded="true" aria-controls="menu-espaco"/);
});

test('spec 040 (US 040.2): em "Todos", as cores dos espaços (até 4) e nenhum número; no coral, quando algo de fora espera você', () => {
  const t = botaoDoEspaco(snapDe(null, QUATRO()), AGORA);
  assert.match(t, /title="Espaço do dock: Todos\nClique para trocar" aria-label="Espaço do dock: Todos"/);
  assert.match(t, /<span class="qq" aria-hidden="true"><i style="--e:#5b8def"><\/i><i style="--e:#e86fa6"><\/i><\/span>/);
  assert.doesNotMatch(t, /ab-n/);
  const seis = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, nome: `E${i + 1}`, cor: '#5b8def', ordem: i, arquivado: false }));
  const muitos = botaoDoEspaco(snapDe(null, [], { espacos: seis }), AGORA);
  assert.match(muitos, /class="qq finas"/);
  assert.equal(muitos.match(/<i style="--e/g).length, 4);
  assert.match(botaoDoEspaco(snapDe(2, QUATRO()), AGORA), /Trabalho: 1 rodando · 1 esperando você\n.*<span class="ab-n vez" aria-hidden="true">2<\/span>/s);
  // os arquivados que rodam também avisam, e a dica diz onde
  assert.match(botaoDoEspaco(snapDe(1, [rodando(6, 'Antigo', 3)]), AGORA), /Todos: 1 rodando \(em espaços arquivados\)/);
  // um nome com HTML não vira marcação
  const comNome = [{ ...ESPACOS[0], nome: 'Casa <&> "1"' }, ESPACOS[1]];
  assert.match(botaoDoEspaco(snapDe(1, [], { espacos: comNome }), AGORA), /aria-label="Espaço do dock: Casa &lt;&amp;&gt; &quot;1&quot;"/);
});

// ---- US 040.2: o menu ----

const itens = (m) => m.split('<button').slice(1);

test('spec 040 (US 040.2): o menu tem "Todos" e os espaços não arquivados, com o total de cada um e o que roda neles', () => {
  const ts = [...QUATRO(), esperando(5, 'Blog', 2), rodando(6, 'Antigo', 3, 0)];
  const m = menuDoEspaco(snapDe(1, ts), AGORA);
  assert.match(m, /^<div class="mesp" id="menu-espaco" role="menu" aria-label="Espaço do dock">/);
  const [todos, trabalho, pessoal, ...resto] = itens(m);
  assert.equal(resto.length, 0, 'o arquivado não entra');
  assert.match(todos, /role="menuitemradio" aria-checked="false" tabindex="-1" data-acao="espaco" data-espaco="">.*>Todos<\/span><small>1 em arquivados<\/small><span class="mono" data-total-aba="">3h 00min</);
  assert.match(trabalho, /aria-checked="true" tabindex="-1" data-acao="espaco" data-espaco="1"><span class="ok"><svg/);
  assert.match(trabalho, /data-total-aba="1">2h 00min</);
  assert.doesNotMatch(trabalho, /<small>/, 'o escolhido já está à vista');
  assert.match(pessoal, />Pessoal<\/span><small>1 rodando · <span class="vez">1 esperando<\/span><\/small><span class="mono" data-total-aba="2">1h 00min</);
  // em "Todos" escolhido, cada espaço diz o que roda nele, e "Todos", não
  const [t, tr] = itens(menuDoEspaco(snapDe(null, ts), AGORA));
  assert.doesNotMatch(t, /<small>/);
  assert.match(tr, /<small>1 rodando · <span class="vez">1 esperando<\/span><\/small>/);
  assert.equal(menuDoEspaco(snapDe(1, ts, { espacos: ESPACOS.slice(0, 1) }), AGORA), '');
  // um nome com HTML não vira marcação
  const comNome = [ESPACOS[0], { ...ESPACOS[1], nome: 'Casa <&> "1"' }];
  assert.match(menuDoEspaco(snapDe(1, [], { espacos: comNome }), AGORA), /<span class="nome" title="Casa &lt;&amp;&gt; &quot;1&quot;">Casa &lt;&amp;&gt; &quot;1&quot;<\/span>/);
});

test('spec 040 (revisão): o menu conta como o número do botão: o tempo do dock, a situação dos Ajustes e o arquivado que espera você', () => {
  const doPessoal = (s, op) => itens(menuDoEspaco(s, AGORA, op))[2];
  const velho = [rodando(4, 'Inglês', 2), esperando(5, 'Blog', 2, 45 * M)];
  assert.match(doPessoal(snapDe(1, velho)), /<small>1 rodando<\/small>/);
  assert.match(doPessoal(snapDe(1, velho, { config: { espera_dock_min: 60 } })), /1 rodando · <span class="vez">1 esperando<\/span>/);
  const novo = [rodando(4, 'Inglês', 2), esperando(5, 'Blog', 2)];
  assert.match(doPessoal(snapDe(1, novo), { comSituacao: false }), /<small>1 rodando<\/small>/);
  // o arquivado que espera você: coral e escrito, como o número do botão
  const arquivado = snapDe(1, [rodando(6, 'Antigo', 3, H, { situacao_claude: 'esperando', espera_desde: AGORA - M, espera_ultima: AGORA - M })]);
  assert.match(botaoDoEspaco(arquivado, AGORA), /class="ab-n vez"/);
  assert.match(itens(menuDoEspaco(arquivado, AGORA))[0], /<small><span class="vez">1 esperando em arquivados<\/span><\/small>/);
  assert.match(itens(menuDoEspaco(arquivado, AGORA, { estreito: true }))[0], /class="ab-n vez" role="img" aria-label="1 esperando em arquivados"/);
});

test('spec 040 (revisão): com uma pergunta aberta, o menu fica entre a pílula e ela, e a rolagem dela não se perde', () => {
  const s = snapDe(1, QUATRO());
  s.perguntas = [{ id: 7, tipo: 'volta_inatividade', texto: 'Você ficou 14 min fora.', opcoes: [['retomar', 'Retomar agora']] }];
  assert.match(recolhido(s, { menuEspaco: true }), /^<div class="dpm">.*class="mesp".*<\/div><\/div><div class="ask" data-pergunta="7">/s);
  // o redesenho guarda a rolagem de cada lista: a da pergunta (abrir o menu) e a do menu (um timer mudou)
  let html = recolhido(s);
  let ha = {};
  const raiz = {
    className: '',
    contains: () => false,
    querySelectorAll: () => [],
    querySelector: (sel) => ha[sel] ?? null,
    set innerHTML(h) {
      const lista = (pergunta) => ({ scrollTop: 0, dataset: { pergunta }, getAttribute: () => null });
      ha = { '.rec > .ask': h.includes('class="ask"') ? lista('7') : null, '.mesp': h.includes('class="mesp"') ? lista() : null };
    },
  };
  const r = criarRedesenho({ raiz, montar: () => ({ classe: 'rec', html }), rolavel: ['.dx-lista', '.rec > .ask', '.mesp'], doc: new EventTarget(), janela: new EventTarget() });
  r.pedir();
  ha['.rec > .ask'].scrollTop = 30;
  html = recolhido(s, { menuEspaco: true });
  r.pedir();
  assert.equal(ha['.rec > .ask'].scrollTop, 30);
  ha['.mesp'].scrollTop = 64;
  s.grupos[0].timers[0].nome = 'Outro nome';
  html = recolhido(s, { menuEspaco: true });
  r.pedir();
  assert.deepEqual([ha['.rec > .ask'].scrollTop, ha['.mesp'].scrollTop], [30, 64]);
});

test('spec 040 (US 040.2): na coluna do "Siglas", o menu troca o texto pelo número, com o nome dele para o leitor de tela', () => {
  const [, trabalho, pessoal] = itens(menuDoEspaco(snapDe(1, QUATRO()), AGORA, { estreito: true }));
  assert.match(pessoal, /<span class="ab-n" role="img" aria-label="1 rodando">1<\/span>/, 'o nome já vem do item');
  assert.doesNotMatch(trabalho + pessoal, /<small>|class="ok"/);
});

test('spec 040 (US 040.2): o menu aberto fica depois da pílula; na coluna, junto dos timers; o expandido não tem', () => {
  for (const config of FORMAS) {
    const s = snapDe(1, QUATRO(), { config });
    const h = recolhido(s, { menuEspaco: true });
    const coluna = config.dock_forma === 'coluna' && config.dock_mostra !== 'so_total';
    assert.equal(/<div class="dsob"><div class="dlinhas">.*<\/div><div class="mesp"/s.test(h), coluna, JSON.stringify(config));
    if (!coluna) assert.match(h, /^<div class="dpm"><div class="pilula">.*<\/div><div class="mesp"/s);
    assert.match(h, /class="besp"[^>]* aria-expanded="true"/);
    // os mesmos timers, com o menu ou sem ele
    assert.deepEqual(ids(h), ids(recolhido(s)));
    assert.doesNotMatch(recolhido(s), /mesp|dsob/);
    assert.doesNotMatch(desenhosDoDock(s, AGORA, { menuEspaco: true }).expandido, /mesp|besp/);
  }
  // a coluna vazia tem a largura do que há nela: o menu dentro a alargaria, e o botão sairia do mouse
  const vazia = recolhido(snapDe(1, [rodando(4, 'Inglês', 2)], { config: { dock_forma: 'coluna', dock_mostra: 'siglas' } }), { menuEspaco: true });
  assert.match(vazia, /^<div class="dpm"><div class="pilula coluna siglas vazia"><div class="dbar">(?:(?!mesp).)*<\/div><\/div><div class="mesp"/s);
  assert.match(vazia, /<small>1 rodando<\/small>/, 'ali cabe o texto');
});

test('spec 040 (US 040.2): com o menu aberto, o desenho não muda com o tempo, só os números (spec 008)', () => {
  const s = () => snapDe(1, [rodando(1, 'Site novo', 1), rodando(4, 'Inglês', 2)]);
  const em = (agora) => desenhosDoDock(s(), agora, { menuEspaco: true }).recolhido;
  assert.notEqual(em(AGORA + 61_000), em(AGORA));
  assert.equal(chaveDoDesenho(em(AGORA + 61_000)), chaveDoDesenho(em(AGORA)));
  // e o relógio de 1 s anda os totais do menu
  assert.match(trecho('function andar()', '// ---- tamanho da janela'), /'\.mesp \[data-total-aba\]'[^]*?totalDoEspaco\(snap, el\.dataset\.totalAba === '' \? null : Number\(el\.dataset\.totalAba\), agora\)\.texto/);
});

test('spec 040 (US 040.2): ↓, ↑, Home e End andam no menu e dão a volta', () => {
  assert.deepEqual(['ArrowDown', 'ArrowUp', 'Home', 'End', 'a'].map((k) => itemVizinho(0, 3, k)), [1, 2, 0, 2, undefined]);
  assert.equal(itemVizinho(2, 3, 'ArrowDown'), 0);
});

/**
 * Os tratadores do dock (os cliques, as teclas e o menu) com um DOM de mentira: `itens`, os do menu
 * enquanto ele está aberto, e o botão. `foco()`: quem tem o foco.
 */
function tratadores(aba) {
  let foco = null;
  const feitos = [];
  const snap = snapDe(aba, []);
  const el = (acao, espaco) => {
    const e = { dataset: { acao, espaco }, focus: () => (foco = e) };
    e.closest = (sel) => sel === '.mesp' ? (acao === 'espaco' ? menu : null) : (sel.includes('.mesp') && acao === 'espaco') || sel.includes(`[data-acao="${acao}"]`) || sel === '[data-acao]' || sel.startsWith('button, ') ? e : null;
    return e;
  };
  // o menu de mentira: 3 itens de 32 px numa caixa de 32 (o de muitos espaços, que rola)
  const menu = { clientHeight: 32, scrollTop: 0 };
  const botao = el('menu-espaco');
  const doMenu = ['', '1', '2'].map((id, i) => Object.assign(el('espaco', id), { offsetTop: i * 32, offsetHeight: 32 }));
  const vazio = { closest: () => null };
  const raiz = {
    querySelectorAll: () => doMenu,
    querySelector: (sel) => (sel.includes('aria-checked') ? doMenu.find((e) => e.dataset.espaco === String(abaDoDock(snap) ?? '')) : sel.includes('menu-espaco') ? botao : null),
  };
  const codigo =
    trecho('let travaAte = 0;', 'const todosTimers =') +
    trecho('const ITENS_DO_MENU =', '// ---- avisos fora do dock') +
    trecho('async function escolherAba(', '// ---- início ----');
  const dep = { raiz, ordemPorUso: { refazer: (s) => s }, REUNIAO, abaDoDock, espacoDoBotao, itemVizinho, agir: async (c, a) => feitos.push([c, a]), recolherAoPerderFoco };
  // eslint-disable-next-line no-new-func
  const f = new Function('dep', `const { ${Object.keys(dep).join(', ')} } = dep; let snap = dep.snap; let redimensionando = false; const expandido = false; const mudarEtapa = () => {};
    const desenhar = () => levarFoco();\n${codigo}\nreturn { aoClicar, aoClicarDuas, aoApertar, aoMudarFoco, teclaNoMenuDoEspaco, aberto: () => menuEspaco };`)({ ...dep, snap });
  const tecla = (key, target, repeat = false) => {
    const ev = { key, target, repeat, evitado: false, preventDefault: () => (ev.evitado = true) };
    f.teclaNoMenuDoEspaco(ev);
    return ev.evitado;
  };
  return { ...f, tecla, snap, feitos, menu, botao, doMenu, vazio, foco: () => foco, soltarFoco: () => (foco = null),
    // o mouse de verdade: o apertar, o clique e, no segundo de um duplo, o dblclick
    clicar: async (target, detail = 1) => {
      f.aoApertar({ button: 0, target, detail });
      await f.aoClicar({ target, detail });
      if (detail === 2) f.aoClicarDuas({ target });
    },
  };
}

test('spec 040 (US 040.2): o clique no botão abre o menu com o foco no escolhido; escolher grava a aba do dock e devolve o foco', async () => {
  const d = tratadores(1);
  await d.clicar(d.botao);
  assert.equal(d.aberto(), true);
  assert.equal(d.foco(), d.doMenu[1], 'o Trabalho, o escolhido');
  assert.equal(d.menu.scrollTop, 32, 'com muitos espaços, à vista');
  await d.clicar(d.botao, 2);
  assert.equal(d.aberto(), true, 'o segundo clique de um duplo não fecha');
  assert.equal(d.foco(), d.doMenu[1], 'e o foco volta ao menu');
  await d.clicar(d.doMenu[2]);
  assert.equal(d.aberto(), false);
  assert.deepEqual(d.feitos, [['dock_aba', { espaco_id: 2 }]], 'a mesma dock_aba do expandido');
  assert.equal(d.snap.config.dock_aba, 2);
  assert.equal(d.foco(), d.botao);
  await d.clicar(d.botao);
  await d.clicar(d.doMenu[0]);
  assert.deepEqual(d.feitos.at(-1), ['dock_aba', { espaco_id: null }], '"Todos"');
  // escolher o que já estava só fecha
  await d.clicar(d.botao);
  await d.clicar(d.doMenu[0]);
  assert.equal(d.feitos.length, 2);
  assert.equal(d.aberto(), false);
});

test('spec 040 (US 040.2): pelo teclado: ↓ abre, as setas andam, o Esc e o Tab fecham e devolvem o foco ao botão', async () => {
  const d = tratadores(null);
  assert.equal(d.tecla('ArrowDown', d.botao), true);
  assert.equal(d.aberto(), true);
  assert.equal(d.foco(), d.doMenu[0], '"Todos", o escolhido');
  assert.equal(d.tecla('ArrowUp', d.doMenu[0]), true);
  assert.equal(d.foco(), d.doMenu[2]);
  assert.equal(d.tecla('a', d.doMenu[2]), false);
  d.tecla('Escape', d.doMenu[2]);
  assert.equal(d.aberto(), false);
  assert.equal(d.foco(), d.botao);
  d.tecla('ArrowUp', d.botao);
  assert.equal(d.tecla('Tab', d.doMenu[0]), false, 'o Tab segue do botão para o próximo');
  assert.equal(d.aberto(), false);
  // uma tecla noutro lugar do dock não faz nada
  assert.equal(d.tecla('ArrowDown', d.vazio), false);
  assert.equal(d.aberto(), false);
});

test('spec 040 (revisão): o 2º clique de um duplo num item do menu não vale no que ele cobria, nem abre o app', async () => {
  const d = tratadores(1);
  const play = { dataset: { acao: 'play', timer: '3' } };
  play.closest = (sel) => (sel === '[data-acao]' ? play : null);
  await d.clicar(d.botao);
  await d.clicar(d.doMenu[2]);
  await d.clicar(play, 2); // o ▶ que veio parar sob o mouse
  await d.clicar(d.vazio, 2); // ou o nome do timer
  assert.deepEqual(d.feitos.map(([c]) => c), ['dock_aba']);
  // um clique novo vale na hora, e o duplo clique na pílula abre o app
  await d.clicar(play);
  await d.clicar(d.vazio);
  await d.clicar(d.vazio, 2);
  assert.deepEqual(d.feitos.map(([c]) => c), ['dock_aba', 'play', 'abrir_app']);
});

test('spec 040 (revisão): com o menu à vista e o foco fora dos itens, ↓ volta a eles, e o Tab e o Esc o fecham', async () => {
  for (const tecla of ['Tab', 'Escape']) {
    const d = tratadores(2);
    await d.clicar(d.botao);
    d.soltarFoco(); // o clique no respiro do menu leva o foco para a página
    assert.equal(d.tecla('ArrowDown', d.vazio), true);
    assert.equal(d.foco(), d.doMenu[2]);
    d.soltarFoco();
    d.tecla(tecla, d.vazio);
    assert.equal(d.aberto(), false, tecla);
    assert.equal(d.foco(), d.botao, tecla);
  }
  // segurar o Enter no botão não abre e fecha sem parar
  const d = tratadores(2);
  assert.equal(d.tecla('Enter', d.botao), false);
  assert.equal(d.tecla('Enter', d.botao, true), true);
  assert.equal(d.tecla('Enter', d.vazio, true), false);
});

test('spec 040 (revisão): com o menu à vista, o dock não arrasta; sem ele, sim', () => {
  const marcar = new Function('raiz', `${trecho('function marcarArrastar() {', '/** A pergunta do recolhido que rola')}\nmarcarArrastar();`); // eslint-disable-line no-new-func
  const regiao = (mesp) => {
    let valor;
    marcar({ querySelector: (sel) => (sel === '.mesp' ? mesp : null), setAttribute: (k, v) => k === 'data-tauri-drag-region' && (valor = v) });
    return valor;
  };
  assert.equal(regiao({}), 'false');
  assert.equal(regiao(null), 'deep');
});

test('spec 040 (US 040.2): apertar fora do menu o fecha, e ele não sobra ao expandir, perder o foco ou esconder o dock', async () => {
  const d = tratadores(1);
  await d.clicar(d.botao);
  d.aoApertar({ button: 0, target: d.doMenu[2] });
  d.aoApertar({ button: 0, target: d.botao });
  assert.equal(d.aberto(), true, 'no menu e no botão, não');
  d.aoApertar({ button: 0, target: d.vazio });
  assert.equal(d.aberto(), false);
  await d.clicar(d.botao);
  d.soltarFoco();
  d.aoMudarFoco({ payload: true });
  assert.equal(d.aberto(), true);
  d.aoMudarFoco({ payload: false });
  assert.equal(d.aberto(), false, 'outra janela na frente');
  assert.equal(d.foco(), null, 'sem pedir o foco de volta');
  assert.match(trecho('async function mudarEtapa(', 'desenhar();'), /menuEspaco = false;/);
  assert.match(trecho('function ligarRelogio()', 'document.addEventListener'), /else fecharMenuDoEspaco\(\);/);
  assert.match(trecho('aoMudar((s) => {', 'verDicas(s);'), /if \(!comAbas\(s\)\) menuEspaco = false;\s*desenhar\(\);/);
});

// ---- o CSS e os textos ----

test('spec 040: o CSS: alvos de 28 px ou mais, o texto no piso de 12 px, o menu por cima dos timers na coluna e o espelho embaixo', () => {
  assert.match(regra('.besp'), /min-width: 1\.75rem; height: 1\.75rem;/);
  assert.match(regra('.mesp button'), /min-height: 2rem;/);
  for (const sel of ['.mesp small', '.mesp .mono']) assert.match(regra(sel), /font-size: var\(--f-12\);/, sel);
  assert.match(regra('.mesp'), /max-height: 24rem; overflow-y: auto;/);
  // com o dock à esquerda, o menu continua do lado do botão, no fim da pílula
  assert.match(regra('.dpm > .mesp'), /align-self: flex-end;/);
  assert.match(regra('html[data-lado-y="baixo"] .dpm'), /flex-direction: column-reverse;/);
  assert.match(regra('.dsob > *'), /grid-area: 1 \/ 1;/);
  assert.match(regra('html[data-lado-y="baixo"] .dlinhas'), /flex-direction: column-reverse;/);
  assert.match(regra('html[data-lado-y="baixo"] .dsob .mesp'), /align-self: end;/);
});

test('spec 040 (a barra, a opção A): na coluna, o botão diz o nome do espaço; em linha e no "Siglas", não', () => {
  const bn = (snap) => recolhido(snap).match(/<span class="bn" aria-hidden="true">([^<]*)<\/span>/)?.[1];
  for (const config of FORMAS) {
    const comNome = config.dock_forma === 'coluna' && config.dock_mostra === 'tudo';
    assert.equal(bn(snapDe(1, QUATRO(), { config })), comNome ? 'Trabalho' : undefined, JSON.stringify(config));
    assert.equal(bn(snapDe(null, QUATRO(), { config })), comNome ? 'Todos' : undefined, JSON.stringify(config));
  }
  // o nome vem depois do quadradinho e antes do número, e nunca vira HTML
  const b = botaoDoEspaco(snapDe(1, QUATRO(), { espacos: [{ ...ESPACOS[0], nome: '<b>A & B' }, ESPACOS[1]] }), AGORA, { comNome: true });
  assert.match(b, /<\/i><\/span><span class="bn" aria-hidden="true">&lt;b&gt;A &amp; B<\/span><span class="ab-n"/);
  assert.equal(/class="bn"/.test(botaoDoEspaco(snapDe(1, QUATRO()), AGORA, { comNome: true, estreito: true })), false);
});

test('spec 040 (a barra, a opção A): o total e as horas do "Siglas" vão para a direita, e o nome comprido corta antes do total', () => {
  assert.match(regra('.dbar .dtot'), /margin: 0 var\(--e-1\) 0 auto; padding: 0; flex-shrink: 0;/);
  assert.match(regra('.siglas .dbar .dtot'), /justify-content: flex-end;/);
  assert.match(regra('.siglas .dk .t'), /margin-left: auto;/);
  assert.match(regra('.dbar .besp'), /flex-shrink: 1;/);
  assert.match(regra('.besp .bn'), /min-width: 0; max-width: 10rem;.*overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var\(--f-14\);/);
  // com um espaço só, a palavra "hoje" fica à esquerda e o número à direita
  assert.match(regra('.dbar:not(:has(.besp)) .dtot b'), /margin-left: auto;/);
});

test('spec 040: em inglês', () => {
  emIngles(() => {
    const s = snapDe(1, [...QUATRO(), rodando(6, 'Antigo', 3)]);
    assert.match(botaoDoEspaco(s, AGORA), /title="Dock space: Trabalho\nPessoal: 1 running\nAll: 1 running \(in archived spaces\)\nClick to switch"/);
    const m = menuDoEspaco(s, AGORA);
    assert.match(m, /aria-label="Dock space"/);
    assert.match(m, /<small>1 in archived<\/small>/);
    assert.match(menuDoEspaco(snapDe(1, [esperando(6, 'Antigo', 3)]), AGORA), /<span class="vez">1 waiting in archived<\/span>/);
    assert.match(m, /<small>1 running<\/small>/);
  });
});
