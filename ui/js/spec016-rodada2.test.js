// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 016, rodada 2: o espaço fora do total (US 016.5: "Todos", o Foco e o dock sem ele, o "+ … em
// Lazer", o quadradinho vazado e a caixa "Soma no total"), a lista do vídeo sem mouse com o teto (US
// 016.6) e a caixa "Esconder o dock em tela cheia" (US 016.4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { definirIdioma } from './textos.js';
import { usarTotal } from './formato.js';
import * as ajustes from './ajustes.js';
import {
  htmlAbas,
  espacosDeFora,
  timersDoTotal,
  maisForaDoTotal,
  mudarSomaNoTotal,
  partesDoTotalDaAba,
  dicaDoTotalDaAba,
  totalDoEspaco,
  totalDoDock,
} from './espacos.js';
import { visaoFoco } from './foco.js';
import { visaoCartoes } from './cartoes.js';
import { gatilhos } from './dicas.js';

const fonte = (nome) => readFileSync(new URL(nome, import.meta.url), 'utf8');
const H = 3_600_000;
const M = 60_000;
const AGORA = 20 * H;
const tr = (inicio, fim) => ({ inicio, fim, origem: 'manual', atividade_id: 1 });
const timer = (id, nome, espaco_id, trechos) => ({ id, nome, cor: '#5b8def', espaco_id, trechos, ajustes: [], ajuste_ms: 0, sessoes: [], origens: [], zerado_em: 0, acumulado_antes: [], zerados_atividade: [], atividades_ocultas: [], atividade_padrao_id: 1 });
const espaco = (id, nome, mais = {}) => ({ id, nome, cor: '#5b8def', ordem: id, arquivado: false, fora_do_total: false, real_antes_ms: 0, ativos: 1, arquivados: 0, ...mais });
/** Trabalho (4h, com 1h em paralelo) e Lazer, de fora, com 1h 20min de jogo. */
function snapDe({ espacos, config = {}, escondidos = [], jogo = [tr(18 * H, 19 * H + 20 * M)] } = {}) {
  return {
    agora: AGORA,
    espacos: espacos ?? [espaco(1, 'Trabalho'), espaco(2, 'Lazer', { fora_do_total: true })],
    grupos: [
      { id: 1, espaco_id: 1, nome: 'Projeto', cor: '#111111', real_antes_ms: 0, timers: [timer(1, 'Site', 1, [tr(9 * H, 12 * H)]), timer(2, 'Reuniões', 1, [tr(11 * H, 12 * H)])] },
      { id: 2, espaco_id: 2, nome: 'Jogos', cor: '#222222', real_antes_ms: 0, timers: [timer(3, 'Jogo', 2, jogo)] },
    ],
    escondidos_hoje: escondidos,
    perguntas: [],
    atividades: [{ id: 1, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivada: false }],
    config: {
      espaco_aba: null, dock_aba: null, idioma: 'pt-BR', tema: 'sistema', dock_modo: 'sempre', dock_botoes: 'um', dock_situacao: true,
      programas_claude: ['claude'], pastas_ignoradas: [], uso_s: 180, inatividade_s: 600, sessao_parada_s: 600, arredondamento_min: 5,
      ...config,
    },
  };
}
function comTotal(modo, f) {
  usarTotal(modo);
  try {
    return f();
  } finally {
    usarTotal('os_dois');
  }
}

// ---- o espaço fora do total (US 016.5) ----

test('spec 016.5: o total do Trabalho e o de "Todos" não somam o jogo; o do Lazer é o dele', () => {
  const s = snapDe();
  assert.deepEqual([...espacosDeFora(s)], [2]);
  assert.deepEqual(timersDoTotal(s, null).map((t) => t.id), [1, 2]);
  assert.deepEqual(timersDoTotal(s, 2).map((t) => t.id), [3]);
  assert.equal(partesDoTotalDaAba(s, 1, AGORA).ms, 4 * H, 'o aceite: o Trabalho não soma o jogo');
  const todos = partesDoTotalDaAba(s, null, AGORA);
  assert.deepEqual([todos.grande, todos.pequeno, todos.fora.texto], ['4h 00min', '· 3h 00min real', '+ 1h 20min em Lazer']);
  assert.equal(todos.texto, '4h 00min · 3h 00min real · + 1h 20min em Lazer');
  const lazer = partesDoTotalDaAba(s, 2, AGORA);
  assert.deepEqual([lazer.grande, lazer.fora.texto], ['1h 20min', '']);
  // o "+ …" é o mesmo número da aba dele, nas três escolhas do total
  for (const modo of ['soma', 'real', 'os_dois']) comTotal(modo, () => assert.equal(maisForaDoTotal(s, null, AGORA).texto, `+ ${totalDoEspaco(s, 2, AGORA).texto} em Lazer`, modo));
  // com o "Soma no total", tudo como antes
  const antes = snapDe({ espacos: [espaco(1, 'Trabalho'), espaco(2, 'Lazer')] });
  assert.deepEqual([partesDoTotalDaAba(antes, null, AGORA).ms, partesDoTotalDaAba(antes, null, AGORA).fora.texto], [5 * H + 20 * M, '']);
  // o snapshot de antes, sem o campo, soma
  const velho = snapDe({ espacos: [1, 2].map((id) => ({ id, nome: `E${id}`, cor: '#111111', ordem: id, arquivado: false })) });
  assert.equal(espacosDeFora(velho).size, 0);
});

test('spec 016.5: menos de 1 min não aparece; dois espaços de fora somam num "fora do total"', () => {
  assert.equal(maisForaDoTotal(snapDe({ jogo: [tr(18 * H, 18 * H + 59_000)] }), null, AGORA).texto, '');
  assert.equal(maisForaDoTotal(snapDe({ jogo: [] }), null, AGORA).texto, '');
  const s = snapDe({ espacos: [espaco(1, 'Trabalho'), espaco(2, 'Lazer', { fora_do_total: true }), espaco(3, 'Casa', { fora_do_total: true })] });
  assert.equal(maisForaDoTotal(s, null, AGORA).texto, '+ 1h 20min em Lazer', 'só o que tem tempo aparece pelo nome');
  s.grupos.push({ id: 3, espaco_id: 3, nome: 'Casa', cor: '#333333', real_antes_ms: 0, timers: [timer(4, 'Obra', 3, [tr(8 * H, 8 * H + 40 * M)])] });
  assert.equal(maisForaDoTotal(s, null, AGORA).texto, '+ 2h 00min fora do total');
  definirIdioma('en');
  try {
    assert.match(maisForaDoTotal(snapDe(), null, AGORA).texto, /^\+ 1h 20m in Lazer$/);
    assert.match(maisForaDoTotal(s, null, AGORA).texto, /^\+ 2h 00m not in the total$/);
  } finally {
    definirIdioma('pt-BR');
  }
});

test('spec 016.5: o arquivado de hoje segue o espaço dele', () => {
  const escondidos = [
    { id: 8, nome: 'Velho', espaco_id: 1, trechos: [tr(13 * H, 14 * H)], ajustes: [], ajuste_ms: 0 },
    { id: 9, nome: 'Jogo velho', espaco_id: 2, trechos: [tr(15 * H, 15 * H + 30 * M)], ajustes: [], ajuste_ms: 0 },
  ];
  const s = snapDe({ escondidos });
  assert.equal(partesDoTotalDaAba(s, null, AGORA).ms, 5 * H);
  assert.equal(maisForaDoTotal(s, null, AGORA).texto, '+ 1h 50min em Lazer');
  // a aba do Lazer não soma o arquivado (como a do Trabalho): a dica diz de onde vem a diferença
  assert.equal(totalDoEspaco(s, 2, AGORA).texto, '1h 20min');
  assert.match(dicaDoTotalDaAba(s, null, AGORA), /\ninclui 1h 00min de timers arquivados\n\+ 1h 50min em Lazer \(inclui 30min de timers arquivados\)\nTotal geral 5h 00min · Trabalho 4h 00min · Lazer 1h 20min$/);
  assert.doesNotMatch(partesDoTotalDaAba(s, null, AGORA).texto, /inclui/);
  // um espaço arquivado e de fora segue de fora, também com um espaço só à vista
  const arq = snapDe({ escondidos, espacos: [espaco(1, 'Trabalho'), espaco(2, 'Lazer', { fora_do_total: true, arquivado: true })] });
  assert.equal(partesDoTotalDaAba(arq, null, AGORA).ms, 5 * H);
});

test('spec 016.5: sem nenhum espaço à vista que some, todos somam', () => {
  const s = snapDe({ espacos: [espaco(1, 'Trabalho', { arquivado: true }), espaco(2, 'Lazer', { fora_do_total: true })] });
  assert.equal(espacosDeFora(s).size, 0);
  assert.equal(partesDoTotalDaAba(s, null, AGORA).ms, 5 * H + 20 * M);
});

test('spec 016.5: a dica do total, a do dock e a da aba dizem o que ficou de fora', () => {
  const s = snapDe();
  assert.equal(dicaDoTotalDaAba(s, null, AGORA), 'a lançar: 4h 00min · tempo real: 3h 00min · 1h 00min em paralelo\n+ 1h 20min em Lazer\nTotal geral 4h 00min · Trabalho 4h 00min · Lazer 1h 20min');
  // no dock, o número sem o Lazer, e o "+ …" só na dica
  assert.deepEqual(totalDoDock(s, AGORA), { texto: '4h 00min', dica: dicaDoTotalDaAba(s, null, AGORA) });
  assert.match(totalDoEspaco(s, 2, AGORA).dica, /^Só Lazer \(fora do total\)\n/);
  assert.match(totalDoEspaco(s, 1, AGORA).dica, /^Só Trabalho\n/);
  assert.doesNotMatch(totalDoEspaco(s, 1, AGORA).dica, /\+ 1h 20min/);
});

test('spec 016.5: o quadradinho do espaço de fora é vazado, na janela e no dock', () => {
  const h = htmlAbas(snapDe(), null);
  assert.match(h, /<i style="--e:#5b8def" aria-hidden="true"><\/i>Trabalho/);
  assert.match(h, /<i class="fora" style="--e:#5b8def" aria-hidden="true"><\/i>Lazer/);
  // a dica explica o quadradinho também no dock, onde a aba não tem o total (revisão)
  assert.match(h, /data-espaco="2"[^>]*title="Só Lazer \(fora do total\)">/);
  assert.doesNotMatch(h, /data-espaco="1"[^>]*title=/);
  assert.match(fonte('../css/app.css'), /\n\.aba i\.fora \{ background: none; box-shadow: inset 0 0 0 2px var\(--e\); \}/);
  assert.match(fonte('../css/dock.css'), /\n\.dx-abas \.aba i\.fora \{ background: none; box-shadow: inset 0 0 0 2px var\(--e\); \}/);
});

test('spec 016.5: o topo, o Foco, a barra dos Cartões e a dica dos dois totais usam o mesmo total', () => {
  assert.match(fonte('painel.js'), /const foraTexto = partes\.fora\.texto \? `· \$\{partes\.fora\.texto\}` : '';/);
  const s0 = snapDe();
  const foco = visaoFoco(s0, AGORA, new Set(), s0.grupos[0].timers[0], s0.grupos[0], 0);
  assert.match(foco, /data-total-dia title="[^"]*\+ 1h 20min em Lazer[^"]*">4h 00min · 3h 00min real · \+ 1h 20min em Lazer<\/span>/);
  const barra = (s, aba) => visaoCartoes(s, AGORA, new Set(), null, aba).match(/<div class="kb"[^>]*>(.*?)<\/div>/)[1];
  assert.match(barra(snapDe(), null), /title="Site"/);
  assert.doesNotMatch(barra(snapDe(), null), /title="Jogo"/);
  assert.match(barra(snapDe(), 2), /title="Jogo"/);
  // só o Lazer em paralelo: os dois totais de "Todos" são iguais, e a dica deles não aparece
  const s = snapDe();
  s.grupos[0].timers = [s.grupos[0].timers[0]];
  s.grupos[1].timers.push(timer(5, 'Outro jogo', 2, [tr(18 * H, 19 * H)]));
  assert.ok(!gatilhos(s).includes('total_dois'));
  assert.ok(gatilhos(snapDe()).includes('total_dois'));
  // com o Lazer escolhido, os dois números do topo são os dele (revisão)
  assert.ok(gatilhos(s, 2).includes('total_dois'));
  assert.ok(!gatilhos(s, 1).includes('total_dois'));
});

test('spec 016.5: no topo, o "+ … em Lazer" é a parte que encolhe, antes da linha "agora", sem cortar o tempo (revisão)', () => {
  assert.match(fonte('../index.html'), /<span class="fora mono" id="total-fora" hidden><span><\/span><\/span><\/div>/);
  const css = fonte('../css/app.css');
  assert.match(css, /\n\.top-l1 > \.day \{ flex-shrink: 1000000; min-width: min-content; \}/);
  assert.match(css, /\n\.day \.fora > span \{ flex: 1 1 var\(--ate, 0\); min-width: 0;[^}]*text-overflow: ellipsis;/);
  assert.match(css, /\n\.day \.fora\[hidden\], \.day \.fora\.sem-lugar \{ display: none; \}/);
  // o que nunca corta: "· + 1h 20min em L…", ou o texto inteiro quando é curto
  const comNome = (nome) => maisForaDoTotal(snapDe({ espacos: [espaco(1, 'Trabalho'), espaco(2, nome, { fora_do_total: true })] }), null, AGORA);
  assert.equal(comNome('Jogos, séries e vídeos').minimo, '· + 1h 20min em L…'.length);
  assert.deepEqual([comNome('Eu').texto, comNome('Eu').minimo], ['+ 1h 20min em Eu', '+ 1h 20min em Eu'.length]);
  // sem lugar nem para o tempo, sai: ao mudar a janela, o número ou a linha "agora"
  const p = fonte('painel.js');
  assert.match(p, /function ajustarCabecalho\(\) \{\n  ajustarFora\(\);/);
  assert.match(p, /if \(outraLargura\) ajustarFora\(\);/);
  assert.match(p.slice(p.indexOf('function desenharAgora()')), /^[^]{0,700}el\.hidden = !html;[^]{0,120}ajustarFora\(\);/);
  assert.equal(maisForaDoTotal(snapDe({ jogo: [] }), null, AGORA).minimo, 0);
  assert.match(fonte('painel.js'), /fora\.style\.setProperty\('--ate', `\$\{partes\.fora\.minimo\}ch`\);/);
});

test('spec 016.5: a caixa "Soma no total" nos Ajustes, com dois espaços ou mais; a do último que soma não desmarca', () => {
  const caixa = (h, id) => h.match(new RegExp(`<label class="chk soma"[^>]*><input type="checkbox" name="esp_soma" data-id="${id}"[^>]*>`))?.[0] ?? '';
  const h = ajustes.htmlEspacos(snapDe());
  assert.match(h, /Sem “Soma no total”, o tempo do espaço aparece à parte e fica fora do total do dia\. Pelo menos um espaço soma\./);
  assert.match(caixa(h, 1), /title="Pelo menos um espaço precisa somar no total".*aria-label="Soma no total: Trabalho" checked disabled>$/);
  assert.match(caixa(h, 2), /aria-label="Soma no total: Lazer">$/);
  const dois = ajustes.htmlEspacos(snapDe({ espacos: [espaco(1, 'Trabalho'), espaco(2, 'Lazer'), espaco(3, 'Velho', { arquivado: true })] }));
  assert.match(caixa(dois, 1), / checked>$/);
  assert.match(caixa(dois, 2), / checked>$/);
  assert.equal(caixa(dois, 3), '', 'o arquivado não tem a caixa');
  const um = ajustes.htmlEspacos(snapDe({ espacos: [espaco(1, 'Trabalho')] }));
  assert.doesNotMatch(um, /Soma no total/);
  // os botões num bloco só: na janela estreita, descem juntos, e o nome não some
  assert.match(h, /<span class="aj-esp-bts"><button[^>]*data-aj="espaco-subir"[\s\S]*?data-aj="apagar-espaco"[^>]*>Apagar<\/button><\/span><\/li>/);
  assert.match(fonte('../css/ajustes.css'), /\n\.aj-lista \.aj-esp \{ flex-wrap: wrap;/);
});

test('spec 016.5: gravar o "Soma no total" leva o espaço inteiro; com todos de fora, desmarcar um deixa os outros somando', () => {
  assert.deepEqual(ajustes.espacoParaSalvar(espaco(2, 'Lazer', { fora_do_total: true })), { id: 2, nome: 'Lazer', cor: '#5b8def', ordem: 2, arquivado: false, fora_do_total: true });
  const mudar = (s, id, soma) => mudarSomaNoTotal(s, id, soma).map((m) => [m.espaco.id, m.fora_do_total]);
  assert.deepEqual(mudar(snapDe(), 2, true), [[2, false]]);
  assert.deepEqual(mudar(snapDe({ espacos: [espaco(1, 'Trabalho'), espaco(2, 'Lazer')] }), 2, false), [[2, true]]);
  const todosDeFora = snapDe({ espacos: [espaco(1, 'Trabalho', { arquivado: true }), espaco(2, 'Lazer', { fora_do_total: true }), espaco(3, 'Casa', { fora_do_total: true })] });
  assert.deepEqual(mudar(todosDeFora, 2, false), [[3, false], [2, true]]);
  assert.deepEqual(mudar(snapDe(), 99, true), []);
  // o que a caixa manda gravar (o marcado, e o campo em cada espaço mudado)
  const a = fonte('ajustes.js');
  assert.match(a, /if \(nome === 'esp_soma'\) \{\n    return salvarEspacos\(mudarSomaNoTotal\(lerSnap\(\), Number\(el\.dataset\.id\), el\.checked\)\.map\(\(m\) => \[m\.espaco, \{ fora_do_total: m\.fora_do_total \}\]\)\);/);
});

test('spec 016: o foco do teclado volta para a mesma caixa ou o mesmo botão depois de a lista ser refeita (revisão)', () => {
  const el = (attrs, type = '') => ({ type, value: attrs.value, matches: () => false, getAttribute: (a) => attrs[a] ?? null });
  const antes = globalThis.CSS;
  globalThis.CSS = { escape: (v) => v.replace(/["\\]/g, '\\$&') };
  try {
    assert.equal(ajustes.seletorDoFoco(el({ name: 'esp_soma', 'data-id': '2' }, 'checkbox')), '[name="esp_soma"][data-id="2"]');
    assert.equal(ajustes.seletorDoFoco(el({ 'data-aj': 'pg-tirar', 'data-lista': 'video', 'data-tipo': 'programa', 'data-valor': 'vlc' })), '[data-aj="pg-tirar"][data-lista="video"][data-tipo="programa"][data-valor="vlc"]');
    assert.equal(ajustes.seletorDoFoco(el({ name: 'conversa_nova', value: 'direto' }, 'radio')), '[name="conversa_nova"][value="direto"]');
    assert.equal(ajustes.seletorDoFoco(el({})), null);
  } finally {
    globalThis.CSS = antes;
  }
});

// ---- a lista do vídeo sem mouse (US 016.6) ----

const config = {
  programas_ignorados: [{ valor: 'explorer', nome: 'Windows Explorer' }],
  sites_ignorados: [],
  programas_video: [{ valor: 'vlc', nome: 'VLC' }],
  sites_video: [{ valor: 'cursos.exemplo.com', nome: 'cursos.exemplo.com' }],
};
const PROGRAMAS = [{ processo: 'vlc', nome: 'VLC', icone: null }, { processo: 'explorer', nome: 'Windows Explorer', icone: null }];

test('spec 016.6: a lista "Vídeo, curso e jogo", com programas e sites, o "Tirar" e o tempo até pausar', () => {
  const h = ajustes.htmlProgramasESites(config, [], snapDe(), {}, []);
  const video = h.slice(h.indexOf('Sites e programas que contam mesmo sem mexer'));
  assert.ok(h.indexOf('Nunca contar') < h.indexOf('Sites e programas que contam mesmo'), 'depois do "Nunca contar"');
  assert.match(video, /VLC <small>vlc\.exe<\/small>/);
  assert.match(video, /cursos\.exemplo\.com <small>site<\/small>/);
  assert.match(video, /data-aj="pg-tirar" data-lista="video" data-tipo="programa" data-valor="vlc" data-nome="VLC" aria-label="Tirar VLC"/);
  assert.match(video, /data-aj="pg-programas" data-lista="video" aria-expanded="false">\+ Programa aberto…/);
  assert.match(video, /data-aj="pg-site" data-lista="video" aria-expanded="false">\+ Site…/);
  // cada lista é um grupo com nome: os botões são iguais nas duas (revisão)
  assert.match(h, /<div class="campo" role="group" aria-labelledby="pg-l-nunca"><span id="pg-l-nunca">Nunca contar<\/span>/);
  assert.match(h, /<div class="campo" role="group" aria-labelledby="pg-l-video"><span id="pg-l-video">Sites e programas que contam mesmo/);
  // o teto: 30 min, 1 h (o padrão) ou 2 h
  const teto = (c) => [...ajustes.campoTetoDoVideo(c).matchAll(/name="video_teto_min" value="(\d+)"( checked)?><span>([^<]*)</g)].map((m) => [m[1], m[3], Boolean(m[2])]);
  assert.deepEqual(teto(undefined), [['30', '30 min', false], ['60', '1 h', true], ['120', '2 h', false]]);
  assert.deepEqual(teto(120).map((x) => x[2]), [false, false, true]);
  assert.ok(video.includes('name="video_teto_min"'));
});

test('spec 016.6: o painel aberto fica só na lista dele, e marca o que já está nela', () => {
  const partes = (estado) => {
    const h = ajustes.htmlListasDeProgramas(config, [], snapDe(), estado, PROGRAMAS);
    const i = h.indexOf('Sites e programas que contam mesmo');
    return [h.slice(0, i), h.slice(i)];
  };
  const [nunca, video] = partes({ lista: 'video', aberto: 'programa' });
  assert.doesNotMatch(nunca, /pg-painel/);
  assert.match(video, /pg-painel/);
  assert.match(video, /já está na lista/);
  assert.doesNotMatch(video, /já nunca conta/);
  const [nunca2, video2] = partes({ lista: 'nunca', aberto: 'programa' });
  assert.match(nunca2, /pg-painel[\s\S]*já nunca conta/);
  assert.doesNotMatch(video2, /pg-painel/);
  // o botão do site diz o que faz em cada uma
  assert.match(partes({ lista: 'video', aberto: 'site' })[1], /data-aj="pg-site-ok" data-lista="video">Acrescentar</);
  assert.match(partes({ lista: 'nunca', aberto: 'site' })[0], /data-aj="pg-site-ok" data-lista="nunca">Não contar</);
});

test('spec 016.6: cada lista grava pelo comando dela, e o teto e a tela cheia gravam como os vizinhos', () => {
  const a = fonte('ajustes.js');
  assert.match(a, /nunca: \{[^}]*comando: 'nunca_contar', liga: 'nunca'/);
  assert.match(a, /video: \{[^}]*comando: 'contar_sem_mouse', liga: 'contar'/);
  assert.match(a, /chamar\(LISTAS\[qual\]\.comando, \{ \.\.\.prog, \[LISTAS\[qual\]\.liga\]: sim \}\)/);
  // a lista do botão clicado é a que abre, marca, grava e recebe o foco de volta (revisão)
  assert.match(a, /pg\.aberto = qual;\n        pg\.lista = d\.lista;/);
  assert.match(a, /await mudarNaLista\(pg\.lista, \{ tipo: prog\.tipo, valor: prog\.valor\.trim\(\), nome: prog\.nome \}, true\);/);
  assert.match(a, /const qual = d\.lista;\n        await mudarNaLista\(qual, prog, false\);\n[^\n]*\(\) => mudarNaLista\(qual, prog, true\), 10_000\);/);
  assert.match(a, /itensDeProgramasAbertos\(programasAbertos, marcaDaLista\(lerSnap\(\)\?\.config, pg\.lista\), q\)/);
  assert.match(a, /\[data-lista="\$\{lista\}"\]`\)\?\.focus\(\);/);
  const rs = fonte('../../src-tauri/src/comandos.rs');
  assert.match(rs, /pub fn contar_sem_mouse\(\s*app: AppHandle,\s*estado: State<'_, Estado>,\s*tipo: String,\s*valor: String,\s*nome: Option<String>,\s*contar: bool,/);
  assert.match(fonte('../../src-tauri/src/main.rs'), /comandos::contar_sem_mouse,/);
  assert.match(a, /nome === 'perguntar_programa_s' \|\| nome === 'video_teto_min'\) \{\n    const v = Number\(el\.value\);/);
  assert.match(a, /\['video_teto_min', c\.video_teto_min \?\? 60\],/);
});

// ---- o dock na tela cheia (US 016.4) ----

test('spec 016.4: a caixa "Esconder o dock em tela cheia", ligada por padrão, também na config de antes', () => {
  const caixa = (c) => ajustes.htmlDosAjustes({ ...snapDe(), config: { ...snapDe().config, ...c } }).match(/<input type="checkbox" name="dock_some_tela_cheia"[^>]*>/)[0];
  assert.match(caixa({}), / checked/);
  assert.match(caixa({ dock_some_tela_cheia: true }), / checked/);
  assert.doesNotMatch(caixa({ dock_some_tela_cheia: false }), / checked/);
  assert.match(fonte('ajustes.js'), /nome === 'dock_encerrar' \|\| nome === 'dock_some_tela_cheia' \|\| nome === 'zerar_na_virada'/);
});
