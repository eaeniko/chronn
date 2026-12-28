// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 030, parte B (US 030.1 e 030.2): o dock configurável. O tamanho (Normal, Grande e Maior: o
// `data-tamanho` no <html> do dock e do aviso, e tudo em rem cresce junto), quantos timers o
// recolhido mostra (de 1 a 6; o "+N" conta todo timer que ficou de fora, inclusive os que rodam) e
// o ■ no dock (a caixa desligada tira o ■ do recolhido, do expandido e da faixa "Recentes"). O
// desenho do dock sai da fonte (teste-dock.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { maxDoDock, tamanhoDoDock, timersParaDock, textoDosDeFora, lembretesDeFora, dicaDoLembrete, TRABALHO, REUNIAO } from './formato.js';
import { usarAtividades, usarEsperaApp } from './componentes.js';
import { DICIONARIOS, definirIdioma } from './textos.js';
import * as ajustes from './ajustes.js';
import { desenhosDoDock } from './teste-dock.js';

const fonte = (nome) => readFileSync(new URL(nome, import.meta.url), 'utf8');
const css = (nome) => readFileSync(new URL(`../css/${nome}`, import.meta.url), 'utf8');
/** O corpo da regra de seletor `sel` (exato) num CSS. */
const regra = (texto, sel) => {
  const m = texto.match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`));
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

const M = 60_000;
const H = 60 * M;
const AGORA = Date.UTC(2026, 11, 17, 15, 0);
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
  ultimo_uso: null,
  ...extra,
});
/** Rodando desde `ha` atrás (o ▶): o que começou antes vem antes no recolhido. */
const rodando = (id, ha) =>
  timer(id, { rodando: true, situacao: 'manual', manual_atividade_id: TRABALHO, ultimo_uso: AGORA, trechos: [{ inicio: AGORA - ha, fim: null, origem: 'manual', atividade_id: TRABALHO }] });
const esperando = (id, ha = 5 * M) => timer(id, { situacao: 'esperando', situacao_claude: 'esperando', espera_desde: AGORA - ha, espera_ultima: AGORA - ha, ultimo_uso: AGORA - ha });
const segundoPlano = (id) => timer(id, { situacao: 'segundo_plano', situacao_claude: 'segundo_plano', espera_desde: AGORA - 2 * M, espera_ultima: AGORA - 2 * M });
const pausado = (id) => timer(id, { pausado_em: AGORA - M });

function snapDe(timers, config = {}) {
  return {
    agora: AGORA,
    rodando: timers.filter((t) => t.rodando).length,
    lendo: null,
    escrevendo: false,
    avisos: [],
    config: { espera_dock_min: 30, ...config },
    espacos: [{ id: 1, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivado: false }],
    perguntas: [],
    grupos: [{ id: 1, nome: 'Cliente A', espaco_id: 1, timers }],
  };
}

// ---- os timers no recolhido (US 030.2) ----

test('spec 030 (US 030.2): o limite do recolhido vem da config, de 1 a 6; fora disso ou sem ele, 4', () => {
  for (const n of [1, 2, 3, 4, 5, 6]) assert.equal(maxDoDock({ config: { dock_max: n } }), n);
  for (const ruim of [0, 7, -1, 2.5, '3', null, undefined]) assert.equal(maxDoDock({ config: { dock_max: ruim } }), 4, String(ruim));
  assert.equal(maxDoDock({}), 4);
  assert.equal(maxDoDock({ config: {} }), 4);
});

test('spec 030 (US 030.2): o recolhido mostra os primeiros até o limite, na ordem de sempre (os que rodam, os pausados, os lembretes)', () => {
  const ts = [esperando(9), rodando(1, 3 * H), pausado(5), rodando(2, 2 * H), rodando(3, H)];
  const ids = (cfg) => timersParaDock(snapDe(ts, cfg), AGORA, true).map((t) => t.id);
  assert.deepEqual(ids({ dock_max: 2 }), [1, 2]);
  assert.deepEqual(ids({ dock_max: 4 }), [1, 2, 3, 5]);
  assert.deepEqual(ids({}), [1, 2, 3, 5], 'sem a config: 4');
  assert.deepEqual(ids({ dock_max: 6 }), [1, 2, 3, 5, 9]);
  assert.deepEqual(ids({ dock_max: 1 }), [1]);
  assert.deepEqual(ids({ dock_max: 9 }), [1, 2, 3, 5], 'fora da faixa: 4');
});

test('spec 030 (US 030.2): o "+N" conta todo timer que ficou de fora, inclusive os que rodam, e só o "esperando" é a vez', () => {
  // o mockup: o limite 2, três rodando e um esperando você
  const mockup = snapDe([rodando(1, 3 * H), rodando(2, 2 * H), rodando(3, H), esperando(9)], { dock_max: 2 });
  assert.deepEqual(textoDosDeFora(mockup, true, AGORA), {
    texto: '+1 rodando · +1 esperando',
    dica: 'Mais 1 rodando e 1 esperando você: veja no dock expandido',
    partes: [
      { texto: '+1 rodando', vez: false },
      { texto: '+1 esperando', vez: true },
    ],
  });
  // o 5º que roda, com o limite de sempre: antes sumia sem aviso
  const cinco = snapDe([1, 2, 3, 4, 5].map((i) => rodando(i, i * M)));
  assert.equal(textoDosDeFora(cinco, true, AGORA).texto, '+1 rodando');
  assert.equal(textoDosDeFora(cinco, false, AGORA).texto, '+1 rodando', 'sem a situação também');
  assert.equal(lembretesDeFora(cinco, true, AGORA), 0, 'os lembretes de fora continuam só os parados');
  // o limite 1: as quatro partes, nesta ordem
  const tudo = snapDe([esperando(9), segundoPlano(8), pausado(5), rodando(1, 3 * H), rodando(2, 2 * H), rodando(3, H)], { dock_max: 1 });
  const f = textoDosDeFora(tudo, true, AGORA);
  assert.equal(f.texto, '+2 rodando · +1 pausado · +1 esperando · +1 segundo plano');
  assert.equal(f.dica, 'Mais 2 rodando e 1 pausado e 1 esperando você e 1 em segundo plano: veja no dock expandido');
  assert.deepEqual(f.partes.map((p) => p.vez), [false, false, true, false]);
  assert.equal(lembretesDeFora(tudo, true, AGORA), 3);
  noIdioma('en', () => {
    assert.equal(textoDosDeFora(tudo, true, AGORA).texto, '+2 running · +1 paused · +1 waiting · +1 background');
    assert.equal(textoDosDeFora(mockup, true, AGORA).dica, 'Also 1 running and 1 waiting for you: see the expanded dock');
  });
  // tudo cabe: nada
  assert.equal(textoDosDeFora(snapDe([rodando(1, H), esperando(9)], { dock_max: 2 }), true, AGORA), null);
});

test('spec 030 (US 030.2): o recolhido desenha cada parte do "+N" num <span>, e só o "esperando" no coral', () => {
  const s = snapDe([rodando(1, 3 * H), rodando(2, 2 * H), rodando(3, H), esperando(9)], { dock_max: 2 });
  const { recolhido } = desenhosDoDock(s, AGORA);
  assert.equal(recolhido.match(/<div class="dk[ "]/g)?.length, 2, 'dois timers à vista');
  assert.match(
    recolhido,
    /<span class="dmais" title="Mais 1 rodando e 1 esperando você: veja no dock expandido"><span>\+1 rodando<\/span> · <span class="vez">\+1 esperando<\/span><\/span>/,
  );
  // o "+N" neutro, e só a parte "esperando" no coral (o mockup)
  const dock = css('dock.css');
  assert.match(regra(dock, '.dmais'), /color: var\(--tx2\);/);
  assert.doesNotMatch(regra(dock, '.dmais'), /--sinal/);
  assert.match(regra(dock, '.dmais .vez'), /color: var\(--sinal\);/);
});

// ---- o ■ no dock (US 030.2) ----

test('spec 030 (US 030.2): o ■ fica no lembrete do recolhido e nas linhas do expandido por padrão, como hoje', () => {
  for (const cfg of [{}, { dock_encerrar: true }]) {
    const { recolhido, expandido } = desenhosDoDock(snapDe([rodando(1, H), esperando(9)], cfg), AGORA);
    assert.match(recolhido, /<span class="bts"><button[^>]*data-acao="play" data-timer="9"[^]*?<button class="p enc" data-acao="encerrar" data-timer="9"/);
    for (const id of [1, 9]) assert.match(expandido, new RegExp(`data-acao="encerrar" data-timer="${id}"`));
  }
});

test('spec 030 (US 030.2): com a caixa desligada, o ■ sai do recolhido (o lembrete fica só com o ▶), do expandido e da faixa "Recentes"', () => {
  const sem = { dock_encerrar: false };
  const { recolhido, expandido } = desenhosDoDock(snapDe([rodando(1, H), esperando(9)], sem), AGORA);
  assert.doesNotMatch(recolhido, /data-acao="encerrar"|class="bts"/);
  assert.match(recolhido, /data-acao="play" data-timer="9"/, 'o lembrete com o ▶');
  assert.doesNotMatch(expandido, /data-acao="encerrar"/);
  assert.match(expandido, /data-acao="pausar" data-timer="1"/);
  // a faixa "Recentes" (6 ou mais timers na aba): ligada, com o ■; desligada, sem
  const seis = [rodando(1, H), esperando(9), ...[2, 3, 4, 5].map((i) => timer(i, { ultimo_uso: AGORA - i * H }))];
  const faixa = (h) => h.slice(h.indexOf('<div class="dx-rec"'), h.indexOf('</div><div class="dx-g">'));
  assert.match(faixa(desenhosDoDock(snapDe(seis), AGORA).expandido), /<button data-lugar="recentes" class="p enc" data-acao="encerrar"/);
  const desligada = desenhosDoDock(snapDe(seis, sem), AGORA).expandido;
  assert.match(desligada, /<div class="dx-rec"/);
  assert.doesNotMatch(desligada, /data-acao="encerrar"/);
});

// a dica do lembrete no recolhido (revisão final, Minor 1): com o ■ ligado, a de hoje, letra por
// letra; desligado, sem mandar usar um ■ que não está lá
const DICAS = {
  'pt-BR': {
    esperando: {
      com: 'Timer 9: uma sessão do Claude espera sua resposta. Responda na sessão, ▶ para ligar o timer, ou ■ para encerrar.',
      sem: 'Timer 9: uma sessão do Claude espera sua resposta. Responda na sessão ou ▶ para ligar o timer.',
    },
    segundoPlano: {
      com: 'Timer 8: uma tarefa em segundo plano ainda roda; o Claude continua quando ela terminar. ▶ para ligar o timer, ou ■ para encerrar.',
      sem: 'Timer 8: uma tarefa em segundo plano ainda roda; o Claude continua quando ela terminar. ▶ para ligar o timer.',
    },
  },
  en: {
    esperando: {
      com: 'Timer 9: a Claude session is waiting for your answer. Reply in the session, ▶ to start the timer, or ■ to end.',
      sem: 'Timer 9: a Claude session is waiting for your answer. Reply in the session, or ▶ to start the timer.',
    },
    segundoPlano: {
      com: 'Timer 8: a background task is still running; Claude continues when it finishes. ▶ to start the timer, or ■ to end.',
      sem: 'Timer 8: a background task is still running; Claude continues when it finishes. ▶ to start the timer.',
    },
  },
};

test('spec 030 (revisão final): a dica do lembrete sem o ■ não fala dele; com ele (e sem dizer), a de hoje, nos dois idiomas', () => {
  for (const [idioma, d] of Object.entries(DICAS)) {
    noIdioma(idioma, () => {
      for (const [t, dica] of [[esperando(9), d.esperando], [segundoPlano(8), d.segundoPlano]]) {
        assert.equal(dicaDoLembrete(t), dica.com, `${idioma}: sem o 2º parâmetro, como hoje`);
        assert.equal(dicaDoLembrete(t, true), dica.com, idioma);
        assert.equal(dicaDoLembrete(t, false), dica.sem, idioma);
        assert.doesNotMatch(dica.sem, /■/);
      }
      // o pausado só tem o ▶: a mesma dica com e sem o ■
      const parado = { nome: 'Timer 5', pausado: true };
      assert.equal(dicaDoLembrete(parado, false), dicaDoLembrete(parado));
    });
  }
  const { 'pt-BR': pt, en } = DICIONARIOS;
  assert.equal(pt.dicaLembreteEsperando('Timer 9', false), DICAS['pt-BR'].esperando.sem);
  assert.equal(en.dicaLembreteSegundoPlano('Timer 8', false), DICAS.en.segundoPlano.sem);
  assert.equal(pt.dicaLembretePausado('T'), 'T: pausado. ▶ para retomar.');
});

test('spec 030 (revisão final): no recolhido, a dica do lembrete segue a caixa do ■ (ligada por padrão)', () => {
  const ts = [esperando(9), segundoPlano(8)];
  for (const [idioma, d] of Object.entries(DICAS)) {
    noIdioma(idioma, () => {
      for (const [cfg, qual] of [[{}, 'com'], [{ dock_encerrar: true }, 'com'], [{ dock_encerrar: false }, 'sem']]) {
        const { recolhido } = desenhosDoDock(snapDe(ts, cfg), AGORA);
        for (const dica of [d.esperando, d.segundoPlano]) {
          assert.ok(recolhido.includes(` title="${dica[qual]}"`), `${idioma}, ${JSON.stringify(cfg)}: ${dica[qual]}`);
        }
        if (qual === 'sem') assert.doesNotMatch(recolhido, /■/);
      }
    });
  }
});

// ---- o tamanho (US 030.1) ----

test('spec 030 (US 030.1): o tamanho do dock é o da config (normal, grande ou maior); outro valor, o normal', () => {
  for (const t of ['normal', 'grande', 'maior']) assert.equal(tamanhoDoDock({ config: { dock_tamanho: t } }), t);
  for (const ruim of ['enorme', 'Grande', '', null, undefined]) assert.equal(tamanhoDoDock({ config: { dock_tamanho: ruim } }), 'normal', String(ruim));
  assert.equal(tamanhoDoDock(null), 'normal');
});

test('spec 030 (US 030.1): a cada estado, o dock põe o data-tamanho no <html>, mede de novo e manda o tamanho ao aviso', () => {
  const dock = fonte('dock.js');
  assert.match(dock, /function aplicarTamanho\(\) \{\n  document\.documentElement\.dataset\.tamanho = tamanhoDoDock\(snap\);\n\}/);
  assert.match(dock, /aplicarTema\(\);\n  aplicarTamanho\(\);\n/);
  // o recolhido mede o conteúdo de novo quando ele cresce (o ResizeObserver) e pede a janela
  assert.match(dock, /new ResizeObserver\(medir\)\.observe\(raiz\);/);
  // o aviso leva o tamanho, junto com o tema e o idioma
  assert.match(dock, /tema, lang: document\.documentElement\.lang, tamanho: document\.documentElement\.dataset\.tamanho \};/);
  // a página do aviso põe o tamanho antes de desenhar e medir
  const aviso = fonte('aviso.js');
  const i = aviso.indexOf("document.documentElement.dataset.tamanho = aviso.tamanho || 'normal';");
  assert.ok(i > 0, 'o aviso.js põe o data-tamanho');
  assert.ok(i < aviso.indexOf('raiz.innerHTML = htmlDoAviso(aviso);'), 'antes de desenhar (e de medir)');
});

test('spec 030 (US 030.1): o dock e o aviso crescem pelo 1rem (112,5% e 125%), e as marcas pequenas do dock em rem', () => {
  for (const arquivo of ['dock.css', 'aviso.css']) {
    const c = css(arquivo);
    assert.equal(regra(c, 'html[data-tamanho="grande"]').trim(), 'font-size: 112.5%;', arquivo);
    assert.equal(regra(c, 'html[data-tamanho="maior"]').trim(), 'font-size: 125%;', arquivo);
  }
  const dock = css('dock.css');
  // o ponto de 7 px, o anel de 3 px e os quadradinhos de 5 e 6 px (e o recuo da sublinha, que conta
  // com o ponto) crescem junto; as bordas de 1 px ficam
  assert.match(regra(dock, '.dk i'), /width: \.4375rem; height: \.4375rem;[^]*box-shadow: 0 0 0 \.1875rem /);
  assert.match(regra(dock, '.dk i.selo'), /box-shadow: 0 0 0 \.1875rem /);
  assert.match(regra(dock, '.dk i.desp, .dx-r i.desp'), /width: \.3125rem; height: \.3125rem;/);
  assert.match(regra(dock, '.dk .sit .sesp::before'), /width: \.375rem; height: \.375rem;/);
  assert.match(regra(dock, '.qq i'), /width: \.3125rem; height: \.625rem;/);
  assert.match(regra(dock, '.qq.um i'), /width: \.625rem;/);
  assert.match(regra(dock, '.dx-abas .aba i'), /width: \.4375rem; height: \.4375rem;/);
  assert.match(regra(dock, '.dx-r i'), /width: \.4375rem; height: \.4375rem;/);
  assert.match(regra(dock, '.dx-r.on i'), /box-shadow: 0 0 0 \.1875rem /);
  assert.match(regra(dock, '.dx-at'), /padding-left: calc\(2 \* var\(--e-2\) \+ \.4375rem\);/);
  assert.match(regra(dock, '.pilula'), /border: 1px solid var\(--bd-dock\);/);
  // o tamanho e o anel de nenhuma das marcas do dock em px
  for (const sel of ['.dk i', '.dk i.selo', '.dk i.desp, .dx-r i.desp', '.dk .sit .sesp::before', '.qq i', '.qq.um i', '.qq.finas i', '.dx-abas .aba i', '.dx-r i', '.dx-r.on i', '.dx-at i']) {
    assert.doesNotMatch(regra(dock, sel), /(?:width|height|box-shadow):[^;]*\d+px/, sel);
  }
});

// ---- os Ajustes → Dock ----

/** Um snapshot mínimo para desenhar os Ajustes inteiros (o da spec 025). */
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
/** A seção Dock dos Ajustes, com a config `extra`. */
const secaoDock = (extra = {}) => {
  const h = ajustes.htmlDosAjustes({ ...SNAP_AJUSTES, config: { ...SNAP_AJUSTES.config, ...extra } });
  return h.slice(h.indexOf('<section class="aj-sec" id="aj-dock"'), h.indexOf('<section class="aj-sec" id="aj-espera"'));
};

test('spec 030: Ajustes → Dock, nesta ordem, com os três campos novos', () => {
  const h = secaoDock();
  const ordem = [
    'Quando o dock aparece',
    'Forma do dock recolhido',
    'O que o dock recolhido mostra',
    'Tamanho do dock',
    'Timers no dock recolhido',
    'Botões do dock recolhido',
    'Mostrar o que cada timer está fazendo no dock',
    'Mostrar o ■ (encerrar) no dock',
    'Espaço no dock recolhido',
  ];
  const pos = ordem.map((t) => h.indexOf(t));
  assert.ok(pos.every((p) => p > 0), ordem.filter((_, i) => pos[i] < 0).join(', '));
  assert.deepEqual([...pos].sort((a, b) => a - b), pos, 'a ordem');
  // a config de antes (sem os campos): Normal, 4 e o ■ ligado
  assert.match(h, /<input type="radio" name="dock_tamanho" value="normal" checked>/);
  assert.match(h, /<input type="radio" name="dock_max" value="4" checked>/);
  assert.match(h, /<input type="checkbox" name="dock_encerrar" checked >/);
  const escolhidos = secaoDock({ dock_tamanho: 'maior', dock_max: 2, dock_encerrar: false });
  assert.match(escolhidos, /name="dock_tamanho" value="maior" checked>/);
  assert.match(escolhidos, /name="dock_max" value="2" checked>/);
  assert.match(escolhidos, /<input type="checkbox" name="dock_encerrar" >/);
});

test('spec 030: "Tamanho do dock" e "Timers no dock recolhido", no padrão dos campos de hoje, nos dois idiomas', () => {
  const t = ajustes.campoDockTamanho(undefined);
  assert.match(t, /^<div class="campo"><span id="aj-dock-tamanho">Tamanho do dock<\/span>/);
  assert.match(t, /<div class="seg" role="radiogroup" aria-labelledby="aj-dock-tamanho">/);
  assert.deepEqual([...t.matchAll(/name="dock_tamanho" value="(\w+)"( checked)?><span>([^<]+)</g)].map((m) => [m[1], Boolean(m[2]), m[3]]), [
    ['normal', true, 'Normal'],
    ['grande', false, 'Grande'],
    ['maior', false, 'Maior'],
  ]);
  assert.match(t, /<small>O dock inteiro, recolhido e expandido, e os avisos dele\.<\/small><\/div>$/);
  assert.match(ajustes.campoDockTamanho('xx'), /value="normal" checked>/, 'valor estragado: o normal');
  const n = ajustes.campoDockMax(undefined);
  assert.match(n, /^<div class="campo"><span id="aj-dock-max">Timers no dock recolhido<\/span>/);
  assert.match(n, /<div class="seg" role="radiogroup" aria-labelledby="aj-dock-max">/);
  assert.deepEqual([...n.matchAll(/name="dock_max" value="(\d)"( checked)?><span>(\d)</g)].map((m) => [m[1], Boolean(m[2]), m[3]]), [
    ['1', false, '1'], ['2', false, '2'], ['3', false, '3'], ['4', true, '4'], ['5', false, '5'], ['6', false, '6'],
  ]);
  assert.match(n, /<small>Os que rodam vêm primeiro\. O resto aparece como “\+1 rodando”, “\+1 esperando” e fica no dock expandido\.<\/small><\/div>$/);
  assert.match(ajustes.campoDockMax(6), /value="6" checked>/);
  assert.match(ajustes.campoDockMax(0), /value="4" checked>/, 'fora da faixa: 4');
  noIdioma('en', () => {
    const e = ajustes.campoDockTamanho('grande');
    assert.match(e, /<span id="aj-dock-tamanho">Dock size<\/span>/);
    assert.match(e, /value="normal"><span>Normal<\/span>[^]*value="grande" checked><span>Large<\/span>[^]*value="maior"><span>Larger<\/span>/);
    assert.match(e, /<small>The whole dock, collapsed and expanded, and its notices\.<\/small>/);
    const m = ajustes.campoDockMax(3);
    assert.match(m, /<span id="aj-dock-max">Timers on the collapsed dock<\/span>/);
    assert.match(m, /<small>Running timers come first\. The rest show as “\+1 running”, “\+1 waiting” and stay on the expanded dock\.<\/small>/);
    assert.match(secaoDock(), /Show ■ \(end\) on the dock<small>When off, the reminder leaves the collapsed dock after the “Dock reminders” time, and ■ stays in the app\.<\/small>/);
  });
  assert.match(secaoDock(), /Mostrar o ■ \(encerrar\) no dock<small>Desligado, o lembrete sai do dock recolhido no tempo dos “Lembretes no dock”, e o ■ continua no app\.<\/small>/);
});

test('spec 030: os campos novos gravam como os vizinhos e acompanham o snapshot novo com os Ajustes abertos', () => {
  const a = fonte('ajustes.js');
  assert.match(a, /\$\{campoDockModo\(c\.dock_modo\)\}\n\$\{campoDockForma\(c\.dock_forma\)\}\n\$\{campoDockMostra\(c\.dock_mostra\)\}\n\$\{campoDockTamanho\(c\.dock_tamanho\)\}\n\$\{campoDockMax\(c\.dock_max\)\}\n\$\{campoDockBotoes\(c\.dock_botoes\)\}\n/);
  // o tamanho como o dock_espaco (o texto), o número como os espera_* e a caixa como o dock_situacao
  assert.match(a, /nome === 'dock_espaco' \|\| nome === 'dock_tamanho' \|\|/);
  assert.match(a, /if \(nome === 'espera_dock_min' \|\| nome === 'espera_app_min' \|\| nome === 'pausado_dock_min' \|\| nome === 'dock_max'\) \{\n    const v = Number\(el\.value\);/);
  assert.match(a, /if \(nome === 'dock_situacao' \|\| nome === 'dock_encerrar' \|\|/);
  assert.match(a, /\['dock_tamanho', tamanhoDoDock\(snap\)\],\n    \['dock_max', maxDoDock\(snap\)\],/);
  assert.match(a, /const porPadrao = nome === 'dock_encerrar' \|\| nome === 'dock_some_tela_cheia';/);
  assert.match(a, /cx\.checked = porPadrao \? c\[nome\] !== false : Boolean\(c\[nome\]\);/);
  assert.match(a, /for \(const nome of \['dock_situacao', 'dock_encerrar', /);
});

test('spec 030: os textos novos existem nos dois idiomas, com as palavras do plano', () => {
  const pt = DICIONARIOS['pt-BR'];
  const en = DICIONARIOS.en;
  for (const k of ['dockTamanhoRotulo', 'dockTamanhoOps', 'dockTamanhoDica', 'dockMaxRotulo', 'dockMaxDica', 'dockEncerrar', 'dockEncerrarDica']) {
    assert.ok(pt[k] !== undefined && en[k] !== undefined, k);
  }
  assert.deepEqual(pt.dockTamanhoOps, [['normal', 'Normal'], ['grande', 'Grande'], ['maior', 'Maior']]);
  assert.deepEqual(en.dockTamanhoOps, [['normal', 'Normal'], ['grande', 'Large'], ['maior', 'Larger']]);
  assert.equal(pt.dockEncerrar, 'Mostrar o ■ (encerrar) no dock');
  assert.equal(en.dockEncerrar, 'Show ■ (end) on the dock');
  assert.equal(pt.fora.rodando(2), '+2 rodando');
  assert.equal(en.fora.rodando(2), '+2 running');
  assert.equal(pt.fora.dicaRodando(2), '2 rodando');
  assert.equal(en.fora.dicaRodando(2), '2 running');
});
