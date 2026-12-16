// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 038, parte A (US 038.1 e 038.2): as abas de espaço no dock expandido, só dele (`dock_aba`),
// com o número do que roda ou espera você nas outras abas e o teclado da WAI-ARIA; o total do dock
// (o expandido, o "hoje" do recolhido, a dica e o relógio) segue a aba, de uma fonte só.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  abaAtual,
  abaDoDock,
  numeroDaAba,
  htmlAbas,
  idDaAbaDoDock,
  abaVizinha,
  totalDoDock,
  quadradinhoDaAba,
  dicaPausarTudoDoDock,
  textoSemTimers,
  pontoDoEspaco,
  nomeDoGrupo,
  dicaDoTotalDaAba,
  gruposDaAba,
  espacoNoRecolhido,
  pontoRecolhido,
  espacoEmTexto,
  ID_PAINEL_DO_DOCK,
} from './espacos.js';
import {
  curto,
  totalDoDia,
  escondidosDoDia,
  usarTotal,
  relogioDoRecolhido,
  relogio,
  timersParaDock,
  textoDosDeFora,
  dicaDoLembrete,
  etiquetaComposta,
  esperaVoce,
  TRABALHO,
  REUNIAO,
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
  usarEsperaApp,
  esperaAppAtual,
  htmlEtiqueta,
  atividadePorId,
  linhaDivisao,
  tituloDoTempo,
  htmlDaPergunta,
  perguntaGrande,
} from './componentes.js';
import { marcaDeTeste } from './nome.js';
import { TEXTOS, definirIdioma } from './textos.js';
import { icone, iconeDaEtiqueta } from './icones.js';
import { criarRedesenho, chaveDoDesenho } from './redesenho.js';
import { recentesDoDock, naFaixa, NA_FAIXA, TIMERS_PARA_A_FAIXA } from './recentes.js';

/**
 * As abas do dock como o dock.js as desenha (spec 025: a função das abas é uma só, a htmlAbas, com
 * as opções do dock), na assinatura de antes, para as conferências abaixo não mudarem.
 */
const htmlAbasDoDock = (snap, aba, agora, comSituacao = true) =>
  htmlAbas(snap, aba, { classe: 'dx-abas', idDaAba: idDaAbaDoDock, painel: ID_PAINEL_DO_DOCK, numero: { agora, comSituacao } });

const fonte = (nome) => readFileSync(new URL(`./${nome}`, import.meta.url), 'utf8');

const M = 60_000;
const H = 60 * M;
const AGORA = 12 * H;
usarAtividades([
  { id: TRABALHO, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivada: false },
  { id: REUNIAO, nome: 'Reunião', cor: '#e8a23a', ordem: 1, arquivada: false },
]);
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
const claude = (k) => ({ situacao: k, situacao_claude: k });
/** Esperando você desde as 11h45 (à vista no recolhido, que mostra o lembrete por 30 min). */
const ESPERA = { espera_desde: 11 * H + 45 * M, espera_ultima: 11 * H + 45 * M };
const esperando = { ...claude('esperando'), ...ESPERA };
const manual = { situacao: 'manual', manual_atividade_id: TRABALHO };

/**
 * Trabalho (1): Cliente A com o Site novo (o Claude trabalhando, 9h–agora) e o App mobile (parado,
 * esperando você; 8h–9h), e o Sem grupo com o Planejamento. Pessoal (2): Casa com o Inglês (o ▶,
 * 11h–agora) e o Sem grupo com a Leitura. Estudos (3): só o grupo Livros, vazio (ou, com
 * `estudosRodando`, a Prova rodando). Velho (4): arquivado. Um timer arquivado com 30 min hoje.
 */
function snapDe({ config = {}, ingles = {}, estudosRodando = false } = {}) {
  const site = timer(10, 'Site novo', 1, 100, [tr(9 * H, null, 'claude')], claude('trabalhando'));
  const app = timer(11, 'App mobile', 1, 100, [tr(8 * H, 9 * H)], esperando);
  const plano = timer(12, 'Planejamento', 1, null);
  const ing = timer(20, 'Inglês', 2, 200, [tr(11 * H, null)], { ...manual, ...ingles });
  const leitura = timer(21, 'Leitura', 2, null);
  const prova = timer(30, 'Prova', 3, 300, [tr(11 * H, null)], manual);
  return {
    agora: AGORA,
    rodando: estudosRodando ? 3 : 2,
    lendo: null,
    escrevendo: false,
    avisos: [],
    perguntas: [],
    espacos: [
      { id: 1, nome: 'Trabalho', cor: '#5ec8f0', ordem: 0, arquivado: false, real_antes_ms: 0 },
      { id: 2, nome: 'Pessoal', cor: '#e86fa6', ordem: 1, arquivado: false, real_antes_ms: 0 },
      { id: 3, nome: 'Estudos', cor: '#3fb68b', ordem: 2, arquivado: false, real_antes_ms: 0 },
      { id: 4, nome: 'Velho', cor: '#888888', ordem: 3, arquivado: true, real_antes_ms: 0 },
    ],
    grupos: [
      { id: 100, espaco_id: 1, nome: 'Cliente A', cor: '#111111', timers: [site, app], real_antes_ms: 0 },
      { id: null, espaco_id: 1, nome: 'Sem grupo', cor: '#8b8e98', timers: [plano], real_antes_ms: 0 },
      { id: 200, espaco_id: 2, nome: 'Casa', cor: '#222222', timers: [ing], real_antes_ms: 0 },
      { id: null, espaco_id: 2, nome: 'Sem grupo', cor: '#8b8e98', timers: [leitura], real_antes_ms: 0 },
      { id: 300, espaco_id: 3, nome: 'Livros', cor: '#333333', timers: estudosRodando ? [prova] : [], real_antes_ms: 0 },
    ],
    escondidos_hoje: [timer(90, 'Antigo', 1, null, [tr(7 * H, 7 * H + 30 * M)])],
    atividades: [],
    config: { espaco_aba: null, dock_aba: null, espera_dock_min: 30, ...config },
  };
}
/** O mesmo, com um espaço só (o Trabalho): o dock fica como antes. */
function umEspaco(config = {}) {
  const s = snapDe({ config });
  return { ...s, espacos: [s.espacos[0]], grupos: s.grupos.filter((g) => g.espaco_id === 1), rodando: 1 };
}
const naAba = (aba, extra = {}) => snapDe({ ...extra, config: { dock_aba: aba, ...extra.config } });
/** Os timers de todos os espaços (o "Todos" de hoje). */
const todos = (s) => s.grupos.flatMap((g) => g.timers);

// ---- a aba do dock (US 038.1) ----

test('spec 038 (US 038.1): a aba do dock é só dele, e um espaço que saiu volta a "Todos"', () => {
  // o dock e a janela principal em abas diferentes: cada uma lê a sua
  const s = snapDe({ config: { dock_aba: 2, espaco_aba: 1 } });
  assert.equal(abaDoDock(s), 2);
  assert.equal(abaAtual(s), 1);
  assert.equal(abaDoDock(snapDe({ config: { dock_aba: null, espaco_aba: 2 } })), null, 'a da principal não vale no dock');
  assert.equal(abaDoDock(snapDe({ config: { dock_aba: 4 } })), null, 'arquivado');
  assert.equal(abaDoDock(snapDe({ config: { dock_aba: 99 } })), null, 'apagado');
  assert.equal(abaDoDock(snapDe({ config: { dock_aba: undefined } })), null, 'a config de antes');
  assert.equal(abaDoDock(umEspaco({ dock_aba: 1 })), null, 'com um espaço só, sem abas');
});

test('spec 038 (US 038.1): as abas do dock, "Todos" e uma por espaço, no padrão de abas da WAI-ARIA', () => {
  const h = htmlAbasDoDock(naAba(1), 1, AGORA);
  assert.match(h, /^<div class="dx-abas" role="tablist" aria-label="Espaços">/);
  const abas = [...h.matchAll(/<button ([^>]*)>(.*?)<\/button>/g)];
  assert.deepEqual(
    abas.map((m) => m[1]),
    [
      'type="button" role="tab" class="aba" id="dx-aba-todos" data-acao="aba" data-espaco="" aria-selected="false" tabindex="-1"',
      'type="button" role="tab" class="aba on" id="dx-aba-1" data-acao="aba" data-espaco="1" aria-selected="true" aria-controls="dx-painel" tabindex="0"',
      'type="button" role="tab" class="aba" id="dx-aba-2" data-acao="aba" data-espaco="2" aria-selected="false" tabindex="-1" aria-label="Pessoal: 1 rodando"',
      'type="button" role="tab" class="aba" id="dx-aba-3" data-acao="aba" data-espaco="3" aria-selected="false" tabindex="-1"',
    ],
    'só a escolhida no Tab, com o aria-controls do painel (revisão M3); o número no nome da aba (M2); o arquivado fica fora',
  );
  assert.equal(ID_PAINEL_DO_DOCK, 'dx-painel');
  // o ponto na cor do espaço (para os olhos), o nome escapado
  assert.equal(abas[0][2], 'Todos');
  assert.match(abas[1][2], /^<i style="--e:#5ec8f0" aria-hidden="true"><\/i>Trabalho$/);
  assert.match(htmlAbasDoDock(naAba(null), null, AGORA), /id="dx-aba-todos" data-acao="aba" data-espaco="" aria-selected="true" aria-controls="dx-painel" tabindex="0">Todos</);
  const comNome = snapDe();
  comNome.espacos[1] = { ...comNome.espacos[1], nome: 'Casa <&> "1"' };
  assert.match(htmlAbasDoDock(comNome, null, AGORA), />Casa &lt;&amp;&gt; &quot;1&quot;</);
  // o id da aba, para a lista (o tabpanel) dizer de qual aba ela é
  assert.equal(idDaAbaDoDock(null), 'dx-aba-todos');
  assert.equal(idDaAbaDoDock(3), 'dx-aba-3');
  // com um espaço só: nada de abas
  assert.equal(htmlAbasDoDock(umEspaco(), null, AGORA), '');
});

test('spec 038 (revisão M6): sem a situação no dock (Ajustes), o número da aba conta só o que roda, sempre no verde', () => {
  // ligada (o padrão): como antes
  assert.deepEqual(numeroDaAba(naAba(2), 2, 1, AGORA, true), numeroDaAba(naAba(2), 2, 1, AGORA));
  // desligada, na aba Pessoal: o Site novo roda; o App mobile espera você, parado, e não conta
  const s = naAba(2);
  assert.deepEqual(numeroDaAba(s, 2, 1, AGORA, false), { n: 1, rodando: 1, esperando: 0 });
  const h = htmlAbasDoDock(s, 2, AGORA, false);
  assert.match(h, /aria-label="Trabalho: 1 rodando"><i [^>]*><\/i>Trabalho<span class="ab-n" title="Trabalho: 1 rodando" aria-hidden="true">1<\/span>/);
  assert.doesNotMatch(h, /vez|esperando/);
  // o ▶ ligado com o Claude esperando você conta como rodando
  const espera = naAba(1, { ingles: { situacao_claude: 'esperando', ...ESPERA } });
  assert.deepEqual(numeroDaAba(espera, 1, 2, AGORA, false), { n: 1, rodando: 1, esperando: 0 });
  assert.doesNotMatch(htmlAbasDoDock(espera, 1, AGORA, false), /vez|esperando/);
  // só um esperando você, parado: com a situação, o número coral; sem, nenhum número
  const parado = naAba(1, { ingles: { ...esperando, trechos: [tr(10 * H, 11 * H)], rodando: false } });
  assert.deepEqual(numeroDaAba(parado, 1, 2, AGORA, true), { n: 1, rodando: 0, esperando: 1 });
  assert.equal(numeroDaAba(parado, 1, 2, AGORA, false), null);
  assert.doesNotMatch(htmlAbasDoDock(parado, 1, AGORA, false), /ab-n/);
  // o dock passa o ajuste dele (o mesmo do recolhido e das etiquetas do expandido)
  // (spec 025: a função das abas é uma só, com as opções do dock)
  assert.match(fonte('dock.js'), /htmlAbas\(snap, aba, \{ classe: 'dx-abas', idDaAba: idDaAbaDoDock, painel: ID_PAINEL_DO_DOCK, numero: \{ agora, comSituacao: comSituacao\(\) \} \}\)/);
  const { expandido } = desenhosDoDock(naAba(2, { config: { dock_situacao: false } }));
  assert.match(expandido, /Trabalho<span class="ab-n" title="Trabalho: 1 rodando" aria-hidden="true">1<\/span>/);
  assert.match(desenhosDoDock(naAba(2)).expandido, /Trabalho<span class="ab-n vez" /);
});

test('spec 038 (revisão M4): o "esperando você" numa das partes da etiqueta é um predicado só, o do formato.js', () => {
  assert.equal(esperaVoce(null), false);
  assert.equal(esperaVoce({ p1: { k: 'esperando' } }), true);
  assert.equal(esperaVoce({ p1: { k: 'manual' }, p2: { k: 'esperando' } }), true);
  assert.equal(esperaVoce({ p1: { k: 'pausado' }, p2: { k: 'lendo' } }), false);
  assert.equal(esperaVoce({ p1: { k: 'trabalhando' } }), false);
  // sem cópia: o dock (o recolhido) e as abas usam o mesmo
  for (const arq of ['dock.js', 'espacos.js']) {
    const f = fonte(arq);
    assert.doesNotMatch(f, /k === 'esperando'/, arq);
    assert.match(f, /import \{[^}]*\besperaVoce\b[^}]*\} from '\.\/formato\.js';/, arq);
  }
});

test('spec 038 (US 038.1): o número numa outra aba conta o que roda ou espera você nela (no coral, se algo espera você)', () => {
  // na aba Trabalho: o Inglês roda no Pessoal; o Estudos não tem nada
  const s = naAba(1);
  assert.deepEqual(numeroDaAba(s, 1, 2, AGORA), { n: 1, rodando: 1, esperando: 0 });
  assert.equal(numeroDaAba(s, 1, 3, AGORA), null, 'nada rodando nem esperando');
  assert.equal(numeroDaAba(s, 1, 1, AGORA), null, 'a aba escolhida não ganha número');
  const h = htmlAbasDoDock(s, 1, AGORA);
  assert.match(h, /data-espaco="2"[^>]* tabindex="-1" aria-label="Pessoal: 1 rodando"><i [^>]*><\/i>Pessoal<span class="ab-n" title="Pessoal: 1 rodando" aria-hidden="true">1<\/span><\/button>/);
  // o leitor de tela ouve o nome do espaço uma vez só (revisão M2): a aba se chama "Pessoal: 1
  // rodando", e o número fica só para os olhos (com a mesma dica)
  assert.doesNotMatch(h, /role="img"/);
  assert.equal((h.match(/aria-label="[^"]*Pessoal/g) ?? []).length, 1);
  assert.equal((h.match(/class="ab-n/g) ?? []).length, 1);
  // na aba Pessoal: o Trabalho tem um rodando (o Site novo) e um esperando você (o App mobile)
  assert.deepEqual(numeroDaAba(s, 2, 1, AGORA), { n: 2, rodando: 1, esperando: 1 });
  assert.match(htmlAbasDoDock(naAba(2), 2, AGORA), /aria-label="Trabalho: 1 rodando · 1 esperando você"><i [^>]*><\/i>Trabalho<span class="ab-n vez" title="Trabalho: 1 rodando · 1 esperando você" aria-hidden="true">2<\/span>/);
  // o ▶ ligado com o Claude esperando você conta como esperando (o mesmo do expandido), uma vez só
  const espera = naAba(1, { ingles: { situacao_claude: 'esperando', ...ESPERA } });
  assert.deepEqual(numeroDaAba(espera, 1, 2, AGORA), { n: 1, rodando: 0, esperando: 1 });
  assert.match(htmlAbasDoDock(espera, 1, AGORA), /aria-label="Pessoal: 1 esperando você"><i [^>]*><\/i>Pessoal<span class="ab-n vez" title="Pessoal: 1 esperando você" aria-hidden="true">1<\/span>/);
  // o lembrete vencido (o tempo do app) não conta mais
  usarEsperaApp(15);
  try {
    assert.equal(numeroDaAba(snapDe(), 2, 1, AGORA).esperando, 0);
  } finally {
    usarEsperaApp(0);
  }
  // em "Todos", nenhum número
  assert.equal(numeroDaAba(s, null, 2, AGORA), null);
  assert.doesNotMatch(htmlAbasDoDock(naAba(null), null, AGORA), /ab-n/);
  // em inglês
  definirIdioma('en');
  try {
    assert.match(htmlAbasDoDock(naAba(2), 2, AGORA), /title="Trabalho: 1 running · 1 waiting for you"/);
    assert.match(htmlAbasDoDock(naAba(1), 1, AGORA), /aria-label="Pessoal: 1 running"><i /);
  } finally {
    definirIdioma('pt-BR');
  }
});

test('spec 038 (US 038.1): as setas, o Home e o End andam entre as abas (e dão a volta)', () => {
  const s = snapDe();
  assert.equal(abaVizinha(s, 1, 'ArrowRight'), 2);
  assert.equal(abaVizinha(s, 1, 'ArrowLeft'), null, '"Todos"');
  assert.equal(abaVizinha(s, 3, 'ArrowRight'), null, 'do fim volta a "Todos"');
  assert.equal(abaVizinha(s, null, 'ArrowLeft'), 3, 'de "Todos" vai ao fim');
  assert.equal(abaVizinha(s, 2, 'Home'), null);
  assert.equal(abaVizinha(s, null, 'End'), 3);
  // outra tecla: nada (o `undefined`, que não é "Todos")
  for (const tecla of ['ArrowDown', 'ArrowUp', 'Enter', ' ', 'a', 'toString']) assert.equal(abaVizinha(s, 1, tecla), undefined, tecla);
  assert.equal(abaVizinha(umEspaco(), null, 'ArrowRight'), undefined, 'sem abas');
});

test('spec 038 (US 038.1): numa aba de espaço, a lista só tem os grupos dela, sem o ponto do espaço; vazia, "Nenhum timer em Estudos."', () => {
  const s = snapDe();
  const ing = s.grupos[2].timers[0];
  // em "Todos" (e sem aba), o ponto de antes; numa aba de espaço, nada (todas as linhas são dele)
  assert.match(pontoDoEspaco(s, ing), /^<i class="desp" style="--e:#e86fa6" role="img" title="Espaço: Pessoal"/);
  assert.equal(pontoDoEspaco(s, ing, null), pontoDoEspaco(s, ing));
  assert.equal(pontoDoEspaco(s, ing, 2), '');
  // os dois "Sem grupo" à vista em "Todos" levam o espaço; numa aba, o dela é um só
  const sem = s.grupos[1];
  assert.equal(nomeDoGrupo(s, sem), 'Sem grupo · Trabalho');
  assert.equal(nomeDoGrupo(s, sem, 1), 'Sem grupo');
  assert.equal(nomeDoGrupo(s, s.grupos[0], 1), 'Cliente A');
  // a aba sem timer
  assert.equal(textoSemTimers(s, 3), 'Nenhum timer em Estudos.');
  // spec 025 (revisão da B2): a chave é o título, sem o ponto; o dock põe o ponto
  assert.equal(textoSemTimers(s, null), `${TEXTOS.nenhumTimerAinda}.`);
  definirIdioma('en');
  try {
    assert.equal(textoSemTimers(s, 3), 'No timers in Estudos.');
  } finally {
    definirIdioma('pt-BR');
  }
});

// ---- o total segue a aba (US 038.2) ----

test('spec 038 (US 038.2): o total do dock é o da aba dele, pela escolha dos Ajustes; em "Todos", o de hoje (com os arquivados)', () => {
  // "Todos": o mesmo número de antes, com os 30 min do arquivado (spec 004), e a dica sem o escopo
  const t = naAba(null);
  const antes = curto(totalDoDia(todos(t), AGORA, undefined, escondidosDoDia(t)).ms);
  assert.equal(antes, '5h 30min');
  assert.deepEqual(totalDoDock(t, AGORA), { texto: antes, dica: dicaDoTotalDaAba(t, null, AGORA) });
  assert.match(totalDoDock(t, AGORA).dica, /\nTotal geral 5h 30min · Trabalho 4h 00min · Pessoal 1h 00min · Estudos 0min$/);
  // a aba Trabalho: só os timers dele (sem os arquivados), e a dica começa por "Só Trabalho"
  const s = naAba(1);
  assert.deepEqual(totalDoDock(s, AGORA), { texto: '4h 00min', dica: `Só Trabalho\n${dicaDoTotalDaAba(s, 1, AGORA)}` });
  // a aba guardada que saiu: "Todos"
  assert.equal(totalDoDock(naAba(4), AGORA).texto, '5h 30min');
  // com um espaço só, a dica de antes
  const um = umEspaco();
  assert.equal(totalDoDock(um, AGORA).dica, totalDoDia(todos(um), AGORA, undefined, escondidosDoDia(um)).dica);
  // o "Tempo real" dos Ajustes: o real da aba
  usarTotal('real');
  try {
    assert.equal(totalDoDock(naAba(2), AGORA).texto, '1h 00min');
    assert.equal(totalDoDock(t, AGORA).texto, '4h 30min', 'Todos: a união de hoje (7h–7h30 e 8h–12h)');
  } finally {
    usarTotal('os_dois');
  }
  definirIdioma('en');
  try {
    assert.match(totalDoDock(s, AGORA).dica, /^Only Trabalho\n/);
  } finally {
    definirIdioma('pt-BR');
  }
});

test('spec 038 (US 038.2): o quadradinho do espaço antes do "hoje" do recolhido, só numa aba de espaço', () => {
  // com o nome para o leitor de tela (revisão final F-M4)
  assert.equal(quadradinhoDaAba(snapDe(), 1), '<i class="qd" style="--e:#5ec8f0" role="img" aria-label="Só Trabalho"></i>');
  assert.equal(quadradinhoDaAba(snapDe(), null), '');
});

test('spec 038 (US 038.2): o "Pausar tudo" do dock pausa todos os espaços; a dica diz o que roda fora da aba', () => {
  assert.equal(dicaPausarTudoDoDock(snapDe(), null), '2 rodando');
  assert.equal(dicaPausarTudoDoDock(snapDe(), 1), '2 rodando (1 em Pessoal)');
  assert.equal(dicaPausarTudoDoDock(snapDe(), 2), '2 rodando (1 em Trabalho)');
  // mais de um espaço de fora, na ordem dos espaços
  const tres = snapDe({ estudosRodando: true });
  assert.equal(dicaPausarTudoDoDock(tres, 1), '3 rodando (1 em Pessoal, 1 em Estudos)');
  assert.equal(dicaPausarTudoDoDock(snapDe(), 3), '2 rodando (1 em Trabalho, 1 em Pessoal)');
  // nada rodando fora: a dica de antes
  const so = snapDe();
  so.grupos[2] = { ...so.grupos[2], timers: [] };
  so.rodando = 1;
  assert.equal(dicaPausarTudoDoDock(so, 1), '1 rodando');
  definirIdioma('en');
  try {
    assert.equal(dicaPausarTudoDoDock(tres, 1), '3 running (1 in Pessoal, 1 in Estudos)');
  } finally {
    definirIdioma('pt-BR');
  }
});

// ---- o desenho do dock, montado da fonte ----

const DOCK = fonte('dock.js');
const trecho = (de, ate) => {
  const i = DOCK.indexOf(de);
  const j = DOCK.indexOf(ate, i);
  assert.ok(i >= 0 && j > i, `dock.js: ${de}`);
  return DOCK.slice(i, j);
};

/** O recolhido e o expandido do dock.js, com as dependências dele, num instante `agora`. */
function desenhosDoDock(snap, agora = AGORA) {
  const codigo = trecho('const todosTimers =', 'async function agir(') + trecho('const porExtenso =', 'const redesenho = criarRedesenho(');
  const dep = {
    snap,
    Date: { now: () => agora },
    relogioDoRecolhido, relogio, timersParaDock, textoDosDeFora, dicaDoLembrete, etiquetaComposta, esperaVoce, REUNIAO,
    esc, varsDaCor, botaoPlay, botaoEncerrar, botaoReuniao, msDoTimer, podeEncerrar, esperaAppAtual, htmlEtiqueta, atividadePorId, linhaDivisao, tituloDoTempo, htmlDaPergunta, perguntaGrande,
    pontoDoEspaco, nomeDoGrupo, espacoNoRecolhido, pontoRecolhido, espacoEmTexto,
    abaDoDock, gruposDaAba, htmlAbas, idDaAbaDoDock, ID_PAINEL_DO_DOCK, totalDoDock, quadradinhoDaAba, dicaPausarTudoDoDock, textoSemTimers,
    recentesDoDock, naFaixa,
    marcaDeTeste, TEXTOS, icone, iconeDaEtiqueta,
    desenhar: () => {},
  };
  // eslint-disable-next-line no-new-func
  const montar = new Function('dep', `const { ${Object.keys(dep).join(', ')} } = dep;\n${codigo}\nreturn { recolhido, expandidoHtml };`);
  const f = montar(dep);
  return { recolhido: f.recolhido(agora), expandido: f.expandidoHtml(agora) };
}

test('spec 038: o expandido na aba Trabalho: as abas embaixo do topo, a lista só dele (o tabpanel), o total e o "Pausar tudo" de todos', () => {
  const { expandido: h } = desenhosDoDock(naAba(1));
  // as abas logo abaixo do .dx-top
  assert.match(h, /<\/div>\n<div class="dx-abas" role="tablist" aria-label="Espaços">/);
  assert.ok(h.indexOf('class="dx-top"') < h.indexOf('class="dx-abas"') && h.indexOf('class="dx-abas"') < h.indexOf('class="dx-lista"'));
  // a lista é o painel da aba escolhida
  assert.match(h, /<div class="dx-lista" id="dx-painel" role="tabpanel" aria-labelledby="dx-aba-1" data-tauri-drag-region="false">/);
  // a aba escolhida diz qual é o painel dela (revisão M3)
  assert.match(h, /id="dx-aba-1"[^>]* aria-controls="dx-painel"/);
  assert.equal((h.match(/aria-controls=/g) ?? []).length, 1, 'só na escolhida: o painel é um só');
  for (const nome of ['Site novo', 'App mobile', 'Planejamento']) assert.ok(h.includes(`>${nome}</span>`), nome);
  for (const nome of ['Inglês', 'Leitura']) assert.ok(!h.includes(`>${nome}</span>`), `${nome} é do Pessoal`);
  assert.doesNotMatch(h, /class="desp"/, 'sem o ponto do espaço nas linhas');
  assert.match(h, /<div class="dx-g">Sem grupo<\/div>/);
  // o total da aba, com o escopo na dica
  assert.match(h, /<b class="mono" data-total-dia title="Só Trabalho\na lançar: [^"]*">4h 00min<\/b>/);
  // o "Pausar tudo" pausa tudo (sem espaço), e a dica diz o que roda fora da aba
  assert.match(h, /<button class="dpa" data-acao="pausar-tudo" title="2 rodando \(1 em Pessoal\)">Pausar tudo<\/button>/);
  // o número no Pessoal
  assert.match(h, /Pessoal<span class="ab-n" title=/);
});

test('spec 038: o expandido em "Todos", numa aba vazia e com um espaço só', () => {
  const { expandido: t } = desenhosDoDock(naAba(null));
  assert.match(t, /<div class="dx-lista" id="dx-painel" role="tabpanel" aria-labelledby="dx-aba-todos" data-tauri-drag-region/);
  for (const nome of ['Site novo', 'Inglês', 'Leitura']) assert.ok(t.includes(`>${nome}</span>`), nome);
  assert.equal((t.match(/class="desp"/g) ?? []).length, 5, 'o ponto do espaço em cada linha');
  assert.match(t, /<div class="dx-g">Sem grupo · Pessoal<\/div>/);
  assert.match(t, /data-total-dia title="a lançar: [^"]*">5h 30min<\/b>/);
  assert.match(t, /data-acao="pausar-tudo" title="2 rodando">/);
  assert.doesNotMatch(t, /ab-n|Só /);
  // a aba Estudos, sem timer
  const { expandido: e } = desenhosDoDock(naAba(3));
  // vazio, o painel entra no Tab (revisão M3, a recomendação da APG: sem nada focável dentro)
  assert.match(e, /<div class="dx-lista" id="dx-painel" role="tabpanel" aria-labelledby="dx-aba-3" tabindex="0" data-tauri-drag-region="false"><p class="dx-vazio">Nenhum timer em Estudos\.<\/p><\/div>/);
  assert.match(e, /data-total-dia title="Só Estudos\n[^"]*">0min<\/b>/);
  // com um espaço só: sem abas, sem tabpanel, como antes
  const { expandido: u } = desenhosDoDock(umEspaco({ dock_aba: 1 }));
  assert.doesNotMatch(u, /dx-abas|role="tab|Só |dx-painel|aria-controls|tabindex="0"/);
  assert.match(u, /<div class="dx-lista" data-tauri-drag-region="false">/);
  const vazio = umEspaco();
  vazio.grupos = [];
  assert.match(desenhosDoDock(vazio).expandido, /<p class="dx-vazio">Nenhum timer ainda\.<\/p>/);
});

test('spec 038: o recolhido mostra os timers de todos os espaços; o "hoje" é o da aba, com o quadradinho', () => {
  const { recolhido: r } = desenhosDoDock(naAba(1));
  // o Inglês (Pessoal) segue à vista, com o Site novo e o lembrete do App mobile
  for (const id of [10, 11, 20]) assert.match(r, new RegExp(`data-hm="${id}"`), `timer ${id}`);
  assert.match(r, /<div class="dtot" title="Só Trabalho\na lançar: [^"]*"><i class="qd" style="--e:#5ec8f0" role="img" aria-label="Só Trabalho"><\/i>hoje <b class="mono" data-total-dia>4h 00min<\/b><\/div>/);
  // em "Todos", como antes
  const { recolhido: t } = desenhosDoDock(naAba(null));
  assert.match(t, /<div class="dtot" title="a lançar: [^"]*">hoje <b class="mono" data-total-dia>5h 30min<\/b><\/div>/);
  assert.doesNotMatch(t, /class="qd"/);
});

test('spec 038: o desenho com as abas não muda com o tempo, só os números (spec 008)', () => {
  for (const aba of [null, 1, 2]) {
    const antes = desenhosDoDock(naAba(aba), AGORA);
    const depois = desenhosDoDock(naAba(aba), AGORA + 61_000);
    for (const etapa of ['recolhido', 'expandido']) assert.equal(chaveDoDesenho(depois[etapa]), chaveDoDesenho(antes[etapa]), `${etapa}, aba ${aba}`);
  }
});

test('spec 038: o total, a dica e o relógio de 1 s vêm de uma fonte só', () => {
  // as constantes de antes saíram; o recolhido, o expandido e o andar() leem o totalDoDock
  assert.doesNotMatch(DOCK, /const totalDoDia =|const dicaDoTotal =|totaisDoDock/);
  assert.equal((DOCK.match(/totalDoDock\(snap, agora\)/g) ?? []).length, 3);
  const andar = trecho('function andar()', '// ---- tamanho da janela');
  assert.match(andar, /const total = totalDoDock\(snap, agora\);[^]*?trocarTexto\(el, total\.texto\);[^]*?trocarTitulo\(alvo, total\.dica\);/);
  // a aba da janela principal nunca entra no dock
  assert.doesNotMatch(DOCK, /abaAtual|espaco_aba/);
});

test('spec 038: o clique e as teclas trocam a aba na hora e gravam a do dock; o "Pausar tudo" segue sem espaço', () => {
  const clique = trecho("case 'aba':", 'break;');
  assert.match(clique, /await escolherAba\(espacoDoBotao\(alvo\)\);/);
  const escolher = trecho('async function escolherAba(', '\n}\n');
  assert.match(escolher, /if \(!snap \|\| id === abaDoDock\(snap\)\) return;/);
  assert.match(escolher, /snap\.config = \{ \.\.\.snap\.config, dock_aba: id \};\s*desenhar\(\);\s*await agir\('dock_aba', \{ espaco_id: id \}\);/);
  // as setas: o foco vai para a aba nova antes do desenho (o redesenho o devolve a ela)
  const teclas = trecho("document.addEventListener('keydown'", '\n});\n');
  assert.match(teclas, /const id = abaVizinha\(snap, espacoDoBotao\(aba\), ev\.key\);\s*if \(id === undefined\) return;\s*ev\.preventDefault\(\);\s*raiz\.querySelector\(`\[data-acao="aba"\]\[data-espaco="\$\{id \?\? ''\}"\]`\)\?\.focus\(\);\s*escolherAba\(id\);/);
  assert.match(DOCK, /case 'pausar-tudo':\s*await agir\('pausar_tudo'\);/);
});

test('spec 038: o redesenho devolve o foco à mesma aba (o espaço entre os donos do foco)', () => {
  const doc = Object.assign(new EventTarget(), { activeElement: null, hasFocus: () => true });
  let botoes = [];
  const raiz = {
    className: '',
    set innerHTML(v) {
      botoes = [...v.matchAll(/<button\b([^>]*)>/g)].map((m) => {
        const dataset = {};
        for (const [, k, val] of m[1].matchAll(/\bdata-([\w-]+)="([^"]*)"/g)) dataset[k] = val;
        const b = { dataset, focus: () => (doc.activeElement = b) };
        return b;
      });
    },
    querySelectorAll: () => botoes.filter((b) => b.dataset.acao !== undefined),
    querySelector: () => null,
    contains: (el) => botoes.includes(el),
  };
  const abas = (on) => htmlAbasDoDock(naAba(on), on, AGORA);
  let html = abas(2);
  const r = criarRedesenho({ raiz, montar: () => ({ classe: 'exp', html }), doc, janela: new EventTarget() });
  r.pedir();
  botoes.find((b) => b.dataset.espaco === '2').focus();
  // a aba Pessoal escolhida (o HTML muda: o número vai para o Trabalho)
  html = abas(1);
  r.pedir();
  assert.equal(doc.activeElement?.dataset.espaco, '2', 'o foco volta à aba Pessoal, não à primeira');
  assert.match(fonte('redesenho.js'), /const DONOS = \[[^\]]*'espaco'[^\]]*\];/);
});

// ---- o núcleo, o CSS e os textos ----

test('spec 038: o comando dock_aba grava pelo guardar_dock, dentro do agir, e está registrado', () => {
  const comandos = fonte('../../src-tauri/src/comandos.rs');
  assert.match(comandos, /pub fn dock_aba\(app: AppHandle, estado: State<'_, Estado>, espaco_id: Option<i64>\) -> Result<Snapshot, String> \{\s*agir\(&app, &estado, \|n, _\| \{\s*n\.guardar_dock\(\|c\| c\.dock_aba = espaco_id\)\?;\s*Ok\(vec!\[\]\)\s*\}\)\s*\}/);
  assert.match(fonte('../../src-tauri/src/main.rs'), /comandos::dock_etapa,\s*comandos::dock_aba,/);
});

test('spec 038: o CSS das abas, do número e do quadradinho no dock.css (o do mockup), só com os tokens', () => {
  const css = fonte('../css/dock.css');
  assert.match(css, /\.dx-abas \{ display: flex;[^}]*flex-wrap: wrap;[^}]*\}/);
  assert.match(css, /\.dx-abas \.aba \{[^}]*min-height: 1\.75rem;[^}]*\}/);
  assert.match(css, /\.dx-abas \.aba\.on \{[^}]*\}/);
  assert.match(css, /\.ab-n \{[^}]*color: var\(--ok\);[^}]*\}/);
  assert.match(css, /\.ab-n\.vez \{ color: var\(--sinal\);[^}]*\}/);
  assert.match(css, /\.dtot \.qd \{[^}]*background: var\(--e\);[^}]*\}/);
  // o que é das outras formas (a R3 e a linha) não entra
  // o painel da aba vazia, no Tab (revisão M3), com o anel de foco dos botões do dock, por dentro
  assert.match(css, /button:focus-visible \{ outline: 2px solid var\(--foco\); outline-offset: 2px; \}/);
  assert.match(css, /\.dx-lista:focus-visible \{ outline: 2px solid var\(--foco\); outline-offset: -2px;/);
  assert.doesNotMatch(css, /\.dx-ordem|\.dx-fora/);
});

// ---- os mais recentes primeiro (US 038.3, a R1) ----

const D = 24 * H;
/** Um timer usado há `min` minutos (em qualquer dia), um rodando desde `desde` e um nunca usado. */
const usado = (id, min) => timer(id, `T${id}`, 1, null, [], { ultimo_uso: AGORA - min * M });
const rodandoDesde = (id, desde) => timer(id, `T${id}`, 1, null, [tr(desde, null)], { ultimo_uso: AGORA });
const nunca = (id) => timer(id, `T${id}`, 1, null, [], { ultimo_uso: null });
const ids = (ts) => recentesDoDock(ts).map((t) => t.id);

test('spec 038 (US 038.3): a faixa tem os que rodam e os usados por último, até 3; os nunca usados ficam fora', () => {
  assert.equal(NA_FAIXA, 3);
  assert.equal(TIMERS_PARA_A_FAIXA, 6);
  // um rodando e, depois, os outros do usado por último ao mais antigo (o de 5 dias atrás não cabe)
  assert.deepEqual(ids([nunca(1), usado(2, 90), usado(3, 10), rodandoDesde(4, 9 * H), usado(5, 30), usado(6, 5 * 24 * 60)]), [4, 3, 5]);
  // o uso de dias de antes conta; os nunca usados não entram, nem com lugar sobrando
  assert.deepEqual(ids([nunca(1), nunca(2), nunca(3), nunca(4), usado(5, 3 * 24 * 60), usado(6, 10 * 24 * 60)]), [5, 6]);
  assert.deepEqual(ids([nunca(1), nunca(2), nunca(3), nunca(4), nunca(5), usado(6, 60)]), [6]);
  // empate no uso: pelo id
  assert.deepEqual(ids([usado(7, 30), usado(5, 30), usado(6, 30), usado(4, 30), nunca(1), nunca(2)]), [4, 5, 6]);
});

test('spec 038 (US 038.3): os que rodam vêm primeiro, todos, na ordem do recolhido (o que começou antes vem antes)', () => {
  // o 1 começou depois do 2: a faixa não segue o id nem o uso, e não pula a cada ▶
  const dois = [rodandoDesde(1, 11 * H), rodandoDesde(2, 9 * H), usado(3, 1), nunca(4), nunca(5), nunca(6)];
  assert.deepEqual(ids(dois), [2, 1, 3]);
  const recolhido = (ts) => timersParaDock({ grupos: [{ timers: ts }], config: {} }, AGORA).filter((t) => t.rodando).map((t) => t.id);
  assert.deepEqual(ids(dois).slice(0, 2), recolhido(dois));
  // com 4 rodando, a faixa tem os 4 (e nenhum outro)
  const quatro = [usado(1, 1), rodandoDesde(2, 10 * H), rodandoDesde(3, 8 * H), rodandoDesde(4, 11 * H), rodandoDesde(5, 9 * H), usado(6, 2)];
  assert.deepEqual(ids(quatro), [3, 5, 2, 4]);
  assert.deepEqual(ids(quatro), recolhido(quatro));
  // o que roda entra mesmo sem o `ultimo_uso` (o snapshot de antes da spec 038)
  assert.deepEqual(ids([{ ...rodandoDesde(1, 9 * H), ultimo_uso: undefined }, nunca(2), nunca(3), nunca(4), nunca(5), nunca(6)]), [1]);
});

test('spec 038 (US 038.3): a faixa some com até 5 timers na aba, ou sem nenhum usado', () => {
  const cinco = [rodandoDesde(1, 9 * H), usado(2, 1), usado(3, 2), usado(4, 3), usado(5, 4)];
  assert.deepEqual(recentesDoDock(cinco), [], 'com até 5, tudo já cabe na tela');
  assert.deepEqual(ids([...cinco, nunca(6)]), [1, 2, 3]);
  assert.deepEqual(recentesDoDock([1, 2, 3, 4, 5, 6].map(nunca)), [], 'nenhum usado');
  assert.deepEqual(recentesDoDock([]), []);
});

test('spec 038 (US 038.3): os botões da faixa levam o lugar dela', () => {
  assert.equal(naFaixa('<div><button class="p" data-acao="play">a</button><button class="p enc">b</button></div>'), '<div><button data-lugar="recentes" class="p" data-acao="play">a</button><button data-lugar="recentes" class="p enc">b</button></div>');
});

/**
 * O cenário do quadro R1 do mockup: Trabalho (1) com 7 timers, em Cliente A (o Site novo, com o
 * Claude trabalhando desde as 9h; as Reuniões; os Relatórios, de três dias atrás), Projeto B (o
 * App mobile, esperando você; a API; os Testes, nunca usados) e o Sem grupo (o Planejamento);
 * Pessoal (2) com o Inglês (o ▶ desde as 11h) e a Leitura (de dois dias atrás). `mais[id]`: o
 * que muda num timer.
 */
function snapRecentes({ config = {}, mais = {} } = {}) {
  const t = (id, nome, espaco, grupo, trechos, extra) => timer(id, nome, espaco, grupo, trechos, { ...extra, ...mais[id] });
  const site = t(10, 'Site novo', 1, 100, [tr(9 * H, null, 'claude')], { ...claude('trabalhando'), ultimo_uso: AGORA });
  const reunioes = t(13, 'Reuniões', 1, 100, [tr(10 * H, 10 * H + 50 * M)], { ultimo_uso: AGORA - 70 * M });
  const relatorios = t(14, 'Relatórios', 1, 100, [], { ultimo_uso: AGORA - 3 * D });
  const app = t(11, 'App mobile', 1, 101, [tr(9 * H + 52 * M, 11 * H + 32 * M)], { ...esperando, ultimo_uso: AGORA - 28 * M });
  const api = t(15, 'API', 1, 101, [tr(9 * H + 50 * M, 10 * H + 20 * M)], { ultimo_uso: AGORA - 100 * M });
  const testes = t(16, 'Testes', 1, 101, [], { ultimo_uso: null });
  const plano = t(12, 'Planejamento', 1, null, [tr(9 * H, 9 * H + 40 * M)], { ultimo_uso: AGORA - 140 * M });
  const ing = t(20, 'Inglês', 2, 200, [tr(11 * H + 35 * M, null)], { ...manual, ultimo_uso: AGORA });
  const leitura = t(21, 'Leitura', 2, null, [], { ultimo_uso: AGORA - 2 * D });
  const s = snapDe({ config });
  return {
    ...s,
    espacos: s.espacos.slice(0, 2),
    grupos: [
      { id: 100, espaco_id: 1, nome: 'Cliente A', cor: '#111111', timers: [site, reunioes, relatorios], real_antes_ms: 0 },
      { id: 101, espaco_id: 1, nome: 'Projeto B', cor: '#444444', timers: [app, api, testes], real_antes_ms: 0 },
      { id: null, espaco_id: 1, nome: 'Sem grupo', cor: '#8b8e98', timers: [plano], real_antes_ms: 0 },
      { id: 200, espaco_id: 2, nome: 'Estudos', cor: '#222222', timers: [ing], real_antes_ms: 0 },
      { id: null, espaco_id: 2, nome: 'Sem grupo', cor: '#8b8e98', timers: [leitura], real_antes_ms: 0 },
    ],
    escondidos_hoje: [],
  };
}
const recentesNa = (aba, extra = {}) => snapRecentes({ ...extra, config: { dock_aba: aba, ...extra.config } });

/** A faixa e os grupos do expandido, e cada linha deles (a linha e a sublinha), pelo id do timer. */
function partesDaLista(h) {
  const lista = h.slice(h.indexOf('<div class="dx-lista"'));
  const m = lista.match(/^<div class="dx-lista"[^>]*>(<div class="dx-rec" role="group" aria-labelledby="dx-recentes"><div class="dx-g" id="dx-recentes">[^<]*<\/div>(.*?)<\/div>)?(<div class="dx-g">.*)<\/div>\n<button class="dx-open"/s);
  assert.ok(m, 'a lista');
  const linhas = (parte) =>
    new Map(
      (parte ?? '')
        .split(/(?=<div class="dx-r[ "]|<div class="dx-g">)/)
        .filter((x) => x.startsWith('<div class="dx-r'))
        .map((x) => [Number(x.match(/data-tempo="(\d+)"/)[1]), x]),
    );
  return { faixa: m[1] ?? '', naFaixa: linhas(m[2]), grupos: m[3], nosGrupos: linhas(m[3]) };
}

test('spec 038 (US 038.3): na aba Trabalho, a faixa "Recentes" no topo do painel, antes dos grupos (o quadro R1)', () => {
  const { expandido: h } = desenhosDoDock(recentesNa(1));
  // dentro do tabpanel, antes do primeiro grupo, no estilo dos grupos
  assert.match(h, /<div class="dx-lista" id="dx-painel" role="tabpanel" aria-labelledby="dx-aba-1" data-tauri-drag-region="false"><div class="dx-rec" role="group" aria-labelledby="dx-recentes"><div class="dx-g" id="dx-recentes">Recentes<\/div><div class="dx-r on" /);
  const p = partesDaLista(h);
  // o Site novo (rodando) e os dois usados por último; os Relatórios (3 dias) e os Testes (nunca) não
  assert.deepEqual([...p.naFaixa.keys()], [10, 11, 13]);
  // os grupos continuam iguais embaixo, com todos os timers da aba (os da faixa também)
  assert.deepEqual([...p.nosGrupos.keys()], [10, 13, 14, 11, 15, 16, 12]);
  assert.match(p.grupos, /^<div class="dx-g">Cliente A<\/div>/);
  // a mesma linha dos grupos (os botões, a etiqueta, o tempo), com a dica "<timer> · <grupo>" e o lugar nos botões
  for (const [id, grupo] of [[10, 'Cliente A'], [11, 'Projeto B'], [13, 'Cliente A']]) {
    const doGrupo = p.nosGrupos.get(id);
    const nome = doGrupo.match(/<span class="nm" title="([^"]*)">/)[1];
    assert.equal(p.naFaixa.get(id), naFaixa(doGrupo.replace(`<span class="nm" title="${nome}">`, `<span class="nm" title="${nome} · ${grupo}">`)), `timer ${id}`);
  }
  assert.match(p.naFaixa.get(11), /<span class="sit esperando"/, 'a etiqueta');
  assert.equal((p.faixa.match(/<button\b/g) ?? []).length, (p.faixa.match(/<button data-lugar="recentes" /g) ?? []).length);
  assert.doesNotMatch(p.grupos, /data-lugar/, 'nos grupos, os botões de sempre');
  assert.match(p.grupos, /<span class="nm" title="Site novo">/, 'nos grupos, a dica de hoje');
  // numa aba de espaço, sem o ponto do espaço (como nos grupos)
  assert.doesNotMatch(p.faixa, /class="desp"/);
});

test('spec 038 (US 038.3): na aba "Todos", a faixa traz os de todos os espaços, com o ponto do espaço; numa aba com até 5, nada', () => {
  const t = partesDaLista(desenhosDoDock(recentesNa(null)).expandido);
  // os dois que rodam (o Site novo desde as 9h, o Inglês desde as 11h35) e o App mobile
  assert.deepEqual([...t.naFaixa.keys()], [10, 20, 11]);
  assert.match(t.naFaixa.get(20), /<i class="desp" style="--e:#e86fa6" role="img" title="Espaço: Pessoal"/);
  assert.match(t.naFaixa.get(20), /<span class="nm" title="Inglês · Estudos">/);
  assert.equal((t.faixa.match(/class="desp"/g) ?? []).length, 3);
  // com dois "Sem grupo" à vista, a dica leva o espaço, como o nome do grupo
  const lida = partesDaLista(desenhosDoDock(recentesNa(null, { mais: { 21: { ultimo_uso: AGORA - M } } })).expandido);
  assert.match(lida.naFaixa.get(21), /<span class="nm" title="Leitura · Sem grupo · Pessoal">/);
  // a aba Pessoal tem 2 timers: sem a faixa, a lista de sempre
  const { expandido: pes } = desenhosDoDock(recentesNa(2));
  assert.doesNotMatch(pes, /dx-rec|Recentes|data-lugar/);
  assert.match(pes, /data-tauri-drag-region="false"><div class="dx-g">Estudos<\/div>/);
  // o dock de antes (snapDe: 3 timers no Trabalho, 5 em "Todos"), também sem
  for (const aba of [null, 1]) assert.doesNotMatch(desenhosDoDock(naAba(aba)).expandido, /dx-rec/);
  // com um espaço só (sem abas) e os 7 timers do Trabalho: a faixa, numa lista sem o tabpanel
  for (const aba of [null, 1]) {
    const s = recentesNa(aba);
    const um = { ...s, espacos: [s.espacos[0]], grupos: s.grupos.filter((g) => g.espaco_id === 1) };
    const { expandido: u } = desenhosDoDock(um);
    assert.doesNotMatch(u, /role="tablist"/, `aba ${aba}`);
    assert.match(u, /<div class="dx-lista" data-tauri-drag-region="false"><div class="dx-rec" role="group" aria-labelledby="dx-recentes"><div class="dx-g" id="dx-recentes">Recentes<\/div>/, `aba ${aba}`);
    assert.doesNotMatch(u.match(/<div class="dx-lista"[^>]*>/)[0], /\bid=|\brole=/, `aba ${aba}`);
    assert.deepEqual([...partesDaLista(u).naFaixa.keys()], [10, 11, 13], `aba ${aba}`);
  }
  // em inglês
  definirIdioma('en');
  try {
    assert.match(desenhosDoDock(recentesNa(1)).expandido, /<div class="dx-rec" role="group" aria-labelledby="dx-recentes"><div class="dx-g" id="dx-recentes">Recent<\/div>/);
  } finally {
    definirIdioma('pt-BR');
  }
});

test('spec 038 (US 038.3): o relógio de 1 s anda nos dois lugares do mesmo timer, e o desenho não muda com o tempo', () => {
  const { expandido: h } = desenhosDoDock(recentesNa(1));
  for (const id of [10, 11, 13]) assert.equal((h.match(new RegExp(`data-tempo="${id}"`, 'g')) ?? []).length, 2, `timer ${id}`);
  // o andar() troca todos os números do timer (e as sublinhas, pelo andarAtividades)
  const andar = trecho('function andar()', '// ---- tamanho da janela');
  assert.match(andar, /for \(const el of raiz\.querySelectorAll\(`\[data-tempo="\$\{t\.id\}"\], \[data-hm="\$\{t\.id\}"\]`\)\)/);
  assert.match(fonte('componentes.js'), /const marcas = raiz\.querySelectorAll\(`\[data-at\^="\$\{t\.id\}:"\], \[data-at-hm\^="\$\{t\.id\}:"\], \[data-divisao="\$\{t\.id\}"\]`\);/);
  // spec 008: com a faixa, o mesmo desenho um minuto depois (só os números mudam)
  for (const aba of [null, 1]) {
    const antes = desenhosDoDock(recentesNa(aba), AGORA).expandido;
    assert.equal(chaveDoDesenho(desenhosDoDock(recentesNa(aba), AGORA + 61_000).expandido), chaveDoDesenho(antes), `aba ${aba}`);
  }
});

test('spec 038 (US 038.3): o foco num botão da faixa (ou do grupo) volta ao mesmo botão, não ao do mesmo timer no outro lugar', () => {
  const doc = Object.assign(new EventTarget(), { activeElement: null, hasFocus: () => true });
  let botoes = [];
  const raiz = {
    className: '',
    set innerHTML(v) {
      botoes = [...v.matchAll(/<button\b([^>]*)>/g)].map((m) => {
        const dataset = {};
        for (const [, k, val] of m[1].matchAll(/\bdata-([\w-]+)="([^"]*)"/g)) dataset[k] = val;
        const b = { dataset, focus: () => (doc.activeElement = b) };
        return b;
      });
    },
    querySelectorAll: () => botoes.filter((b) => b.dataset.acao !== undefined),
    querySelector: () => null,
    contains: (el) => botoes.includes(el),
  };
  let html = desenhosDoDock(recentesNa(1)).expandido;
  const r = criarRedesenho({ raiz, montar: () => ({ classe: 'exp', html }), doc, janela: new EventTarget() });
  r.pedir();
  // o ▶ das Reuniões no grupo (o primeiro ▶ dela na página é o da faixa)
  const plays = botoes.filter((b) => b.dataset.acao === 'play' && b.dataset.timer === '13');
  assert.deepEqual(plays.map((b) => b.dataset.lugar), ['recentes', undefined]);
  plays[1].focus();
  // as Reuniões começam: o ▶ vira ⏸ nos dois lugares, e o foco fica no do grupo
  const ligar = { 13: { trechos: [tr(AGORA - M, null)], rodando: true, ultimo_uso: AGORA, ...manual } };
  html = desenhosDoDock(recentesNa(1, { mais: ligar })).expandido;
  r.pedir();
  assert.deepEqual([doc.activeElement?.dataset.acao, doc.activeElement?.dataset.timer, doc.activeElement?.dataset.lugar], ['pausar', '13', undefined]);
  // e o da faixa volta ao da faixa
  botoes.find((b) => b.dataset.acao === 'pausar' && b.dataset.timer === '13' && b.dataset.lugar === 'recentes').focus();
  html = desenhosDoDock(recentesNa(1)).expandido;
  r.pedir();
  assert.deepEqual([doc.activeElement?.dataset.acao, doc.activeElement?.dataset.timer, doc.activeElement?.dataset.lugar], ['play', '13', 'recentes']);
  assert.match(fonte('redesenho.js'), /const DONOS = \['timer', 'pergunta', 'valor', 'sessao', 'espaco', 'lugar'\];/);
});

/**
 * A raiz falsa do redesenho: os botões do html, com o `dataset` e o `focus()`, a lista (`.dx-lista`,
 * com a rolagem, os atributos e o `focus()`), objetos novos a cada troca, e o documento.
 */
function raizComFoco() {
  const doc = Object.assign(new EventTarget(), { activeElement: null, hasFocus: () => true });
  const raiz = {
    botoes: [],
    lista: null,
    trocas: 0,
    className: '',
    set innerHTML(v) {
      this.trocas += 1;
      this.botoes = [...v.matchAll(/<button\b([^>]*)>/g)].map((m) => {
        const dataset = {};
        for (const [, k, val] of m[1].matchAll(/\bdata-([\w-]+)="([^"]*)"/g)) dataset[k] = val;
        const b = { dataset, focus: () => (doc.activeElement = b) };
        return b;
      });
      const attrs = v.match(/<div class="dx-lista"([^>]*)>/)?.[1];
      const lista = attrs === undefined ? null : { scrollTop: 0, dataset: {}, focus: () => (doc.activeElement = lista) };
      if (lista) lista.getAttribute = (k) => attrs.match(new RegExp(`\\b${k}="([^"]*)"`))?.[1] ?? null;
      this.lista = lista;
    },
    querySelectorAll() {
      return this.botoes.filter((b) => b.dataset.acao !== undefined);
    },
    querySelector(sel) {
      assert.equal(sel, '.dx-lista');
      return this.lista;
    },
    contains(el) {
      return this.botoes.includes(el) || (el !== null && el === this.lista);
    },
  };
  const focado = () => [doc.activeElement?.dataset.acao, doc.activeElement?.dataset.timer, doc.activeElement?.dataset.lugar];
  return { doc, raiz, focado };
}

test('spec 038 (US 038.3): o timer saiu da faixa com o foco num botão dela; o foco vai ao mesmo botão no grupo', () => {
  const { doc, raiz, focado } = raizComFoco();
  let html = desenhosDoDock(recentesNa(1)).expandido;
  const r = criarRedesenho({ raiz, montar: () => ({ classe: 'exp', html }), doc, janela: new EventTarget() });
  r.pedir();
  // o ▶ das Reuniões na faixa (a terceira, pelo uso de 70 min atrás)
  raiz.botoes.find((b) => b.dataset.acao === 'play' && b.dataset.timer === '13' && b.dataset.lugar === 'recentes').focus();
  // a API foi usada agora há pouco (por outro caminho): as Reuniões saem da faixa
  html = desenhosDoDock(recentesNa(1, { mais: { 15: { ultimo_uso: AGORA - M } } })).expandido;
  assert.deepEqual([...partesDaLista(html).naFaixa.keys()], [10, 15, 11]);
  r.pedir();
  assert.deepEqual(focado(), ['play', '13', undefined]);
  // o par também: o ▶ da faixa sumiu e, no grupo, ele já é o ⏸
  const lugarSo = (b) => `<div><button data-acao="${b}" data-timer="13"${b === 'play' ? ' data-lugar="recentes"' : ''}>x</button><button data-acao="ocultar" data-timer="13">y</button></div>`;
  html = lugarSo('play');
  r.pedir();
  raiz.botoes[0].focus();
  html = lugarSo('pausar');
  r.pedir();
  assert.deepEqual(focado(), ['pausar', '13', undefined]);
});

// ---- a revisão final da spec 038 ----

test('spec 038 (revisão final F-I1): trocar de aba abre a lista nova no topo; redesenhar na mesma aba mantém a rolagem', () => {
  const { doc, raiz } = raizComFoco();
  let html = desenhosDoDock(recentesNa(null)).expandido;
  const r = criarRedesenho({ raiz, montar: () => ({ classe: 'exp', html }), rolavel: '.dx-lista', doc, janela: new EventTarget() });
  r.pedir();
  raiz.lista.scrollTop = 300;
  // a API usada agora há pouco: a faixa muda, a aba não; a lista fica onde estava
  html = desenhosDoDock(recentesNa(null, { mais: { 15: { ultimo_uso: AGORA - M } } })).expandido;
  r.pedir();
  assert.equal(raiz.trocas, 2);
  assert.equal(raiz.lista.scrollTop, 300);
  // a aba Trabalho (o clique ou as setas): a lista dela abre no topo, com a faixa à vista
  html = desenhosDoDock(recentesNa(1, { mais: { 15: { ultimo_uso: AGORA - M } } })).expandido;
  r.pedir();
  assert.equal(raiz.trocas, 3);
  assert.equal(raiz.lista.getAttribute('aria-labelledby'), 'dx-aba-1');
  assert.equal(raiz.lista.scrollTop, 0);
  // rolada no Trabalho e de volta a "Todos": também no topo
  raiz.lista.scrollTop = 120;
  html = desenhosDoDock(recentesNa(null)).expandido;
  r.pedir();
  assert.equal(raiz.lista.scrollTop, 0);
  // sem abas (um espaço só), o painel é sempre o mesmo: a rolagem fica, como antes
  const umSo = (mais = {}) => {
    const s = recentesNa(null, { mais });
    return desenhosDoDock({ ...s, espacos: [s.espacos[0]], grupos: s.grupos.filter((g) => g.espaco_id === 1) }).expandido;
  };
  html = umSo();
  r.pedir();
  raiz.lista.scrollTop = 200;
  html = umSo({ 15: { ultimo_uso: AGORA - M } });
  r.pedir();
  assert.equal(raiz.lista.getAttribute('aria-labelledby'), null);
  assert.equal(raiz.lista.scrollTop, 200);
});

test('spec 038 (revisão final F-M3): o painel vazio com o foco o recebe de volta depois do redesenho', () => {
  const { doc, raiz } = raizComFoco();
  // a aba Estudos, vazia: o painel entra no Tab (revisão M3 da Task 1)
  let html = desenhosDoDock(naAba(3)).expandido;
  const r = criarRedesenho({ raiz, montar: () => ({ classe: 'exp', html }), rolavel: '.dx-lista', doc, janela: new EventTarget() });
  r.pedir();
  assert.equal(raiz.lista.getAttribute('tabindex'), '0');
  const velho = raiz.lista;
  velho.focus();
  // o Inglês pausa noutra aba: o número do Pessoal some, e o desenho muda
  html = desenhosDoDock(naAba(3, { ingles: { trechos: [tr(10 * H, 11 * H)], rodando: false } })).expandido;
  r.pedir();
  assert.equal(raiz.trocas, 2);
  assert.notEqual(raiz.lista, velho, 'um painel novo');
  assert.equal(doc.activeElement, raiz.lista, 'o foco volta ao painel');
  // um botão com o foco segue como antes (a aba Pessoal)
  raiz.botoes.find((b) => b.dataset.acao === 'aba' && b.dataset.espaco === '2').focus();
  html = desenhosDoDock(naAba(3)).expandido;
  r.pedir();
  assert.deepEqual([doc.activeElement?.dataset.acao, doc.activeElement?.dataset.espaco], ['aba', '2']);
});

test('spec 038 (revisão final F-M1): o ▶/⏸/👥 da faixa trava os cliques por um instante, como o ■; o do grupo não', async () => {
  const codigo = trecho('let travaAte = 0;', 'const todosTimers =') + trecho('async function aoClicar(ev) {', '/** A alça do canto');
  let agora = 1_000;
  const feitos = [];
  const dep = {
    snap: {},
    REUNIAO,
    Date: { now: () => agora },
    agir: async (comando, args) => {
      feitos.push(`${comando} ${args.timer_id}`);
      return true;
    },
  };
  // eslint-disable-next-line no-new-func
  const { aoClicar, TRAVA_MS } = new Function('dep', `const { ${Object.keys(dep).join(', ')} } = dep;\n${codigo}\nreturn { aoClicar, TRAVA_MS };`)(dep);
  const clique = (acao, timer, lugar) => {
    const alvo = { dataset: { acao, timer: String(timer), ...(lugar ? { lugar } : {}) } };
    return aoClicar({ target: { closest: (sel) => (sel === '[data-acao]' ? alvo : null) } });
  };
  // o ▶ do 3º da faixa leva o timer ao topo dela; o 2º clique do duplo clique cairia noutro timer
  await clique('play', 13, 'recentes');
  agora += 100;
  await clique('play', 11, 'recentes');
  await clique('pausar', 10);
  assert.deepEqual(feitos, ['play 13']);
  // passado o instante, os cliques pegam
  agora = 1_000 + TRAVA_MS;
  await clique('pausar', 13, 'recentes');
  assert.deepEqual(feitos, ['play 13', 'pausar 13']);
  // o ⏸ da faixa também trava
  agora += 100;
  await clique('play', 11);
  assert.deepEqual(feitos, ['play 13', 'pausar 13']);
  // nos grupos, a ordem não muda: dois cliques seguidos pegam
  agora += TRAVA_MS;
  await clique('play', 11);
  agora += 10;
  await clique('pausar', 11);
  assert.deepEqual(feitos, ['play 13', 'pausar 13', 'play 11', 'pausar 11']);
  // o 👥 da faixa também liga o timer (e o leva ao topo): trava
  agora += 10;
  await clique('reuniao', 12, 'recentes');
  agora += 100;
  await clique('play', 11);
  assert.deepEqual(feitos.slice(4), [`play_atividade 12`]);
});

/** O snapshot de `naAba(aba)` com o espaço arquivado Velho (4) e, nele, o Arquivo (40) rodando; `t`: o que muda nele. */
function comArquivado(aba, t = {}) {
  const s = naAba(aba);
  const arquivo = timer(40, 'Arquivo', 4, 400, [tr(10 * H, null)], { ...manual, ...t });
  return { ...s, grupos: [...s.grupos, { id: 400, espaco_id: 4, nome: 'Antigos', cor: '#555555', timers: [arquivo], real_antes_ms: 0 }] };
}

test('spec 038 (revisão final F-M2): numa aba de espaço, "Todos" ganha o número do que roda ou espera você nos espaços arquivados', () => {
  const s = comArquivado(1);
  assert.deepEqual(numeroDaAba(s, 1, null, AGORA), { n: 1, rodando: 1, esperando: 0 });
  // os que rodam nos espaços com aba já têm o número delas (o Inglês, no Pessoal)
  assert.deepEqual(numeroDaAba(s, 1, 2, AGORA), { n: 1, rodando: 1, esperando: 0 });
  // em "Todos" (a escolhida) e sem nada nos arquivados, nada
  assert.equal(numeroDaAba(comArquivado(null), null, null, AGORA), null);
  assert.equal(numeroDaAba(naAba(1), 1, null, AGORA), null);
  assert.equal(numeroDaAba(comArquivado(1, { trechos: [tr(10 * H, 11 * H)], rodando: false }), 1, null, AGORA), null);
  // a mesma aba de sempre, com o número, a dica e o nome no leitor de tela (que diz de onde ele é)
  const h = htmlAbasDoDock(s, 1, AGORA);
  assert.match(h, /id="dx-aba-todos" data-acao="aba" data-espaco="" aria-selected="false" tabindex="-1" aria-label="Todos: 1 rodando \(em espaços arquivados\)">Todos<span class="ab-n" title="Todos: 1 rodando \(em espaços arquivados\)" aria-hidden="true">1<\/span><\/button>/);
  // esperando você: no coral; sem a situação no dock (Ajustes), só o que roda
  const espera = comArquivado(2, { ...esperando, trechos: [tr(10 * H, 11 * H)], rodando: false });
  assert.deepEqual(numeroDaAba(espera, 2, null, AGORA), { n: 1, rodando: 0, esperando: 1 });
  assert.match(htmlAbasDoDock(espera, 2, AGORA), /aria-label="Todos: 1 esperando você \(em espaços arquivados\)">Todos<span class="ab-n vez" /);
  assert.equal(numeroDaAba(espera, 2, null, AGORA, false), null);
  assert.doesNotMatch(htmlAbasDoDock(espera, 2, AGORA, false), /Todos<span/);
  // no expandido do dock
  assert.match(desenhosDoDock(s).expandido, /Todos<span class="ab-n" title="Todos: 1 rodando \(em espaços arquivados\)" aria-hidden="true">1<\/span>/);
  // em inglês
  definirIdioma('en');
  try {
    assert.match(htmlAbasDoDock(s, 1, AGORA), /aria-label="All: 1 running \(in archived spaces\)">All<span class="ab-n" /);
  } finally {
    definirIdioma('pt-BR');
  }
});

test('spec 038 (revisão final F-M4): o "Só <espaço>" do "hoje" do recolhido chega ao leitor de tela, no quadradinho', () => {
  // o quadradinho é uma imagem com nome (como o ponto do espaço), sem a dica própria: a do "hoje" fica
  assert.equal(quadradinhoDaAba(naAba(1), 1), '<i class="qd" style="--e:#5ec8f0" role="img" aria-label="Só Trabalho"></i>');
  const comNome = naAba(2);
  comNome.espacos[1] = { ...comNome.espacos[1], nome: 'Casa <&> "1"' };
  assert.match(quadradinhoDaAba(comNome, 2), /aria-label="Só Casa &lt;&amp;&gt; &quot;1&quot;"/);
  assert.equal(quadradinhoDaAba(naAba(null), null), '');
  definirIdioma('en');
  try {
    assert.match(quadradinhoDaAba(naAba(1), 1), /role="img" aria-label="Only Trabalho"/);
  } finally {
    definirIdioma('pt-BR');
  }
});

test('spec 038 (revisão final F-M5): a faixa é um grupo com o nome dela para o leitor de tela', () => {
  const { expandido: h } = desenhosDoDock(recentesNa(1));
  assert.match(h, /<div class="dx-rec" role="group" aria-labelledby="dx-recentes"><div class="dx-g" id="dx-recentes">Recentes<\/div>/);
  assert.equal((h.match(/id="dx-recentes"/g) ?? []).length, 1);
  // os grupos de timers seguem sem id
  assert.equal((h.match(/<div class="dx-g">/g) ?? []).length, 3);
});

test('spec 038 (US 038.3): o CSS da faixa (o do mockup) e o texto nos dois idiomas', () => {
  assert.match(fonte('../css/dock.css'), /\.dx-rec \{ padding-bottom: var\(--e-1\); margin-bottom: var\(--e-1\); border-bottom: 1px solid var\(--ln\); \}/);
  assert.equal(TEXTOS.recentes, 'Recentes');
  definirIdioma('en');
  try {
    assert.equal(TEXTOS.recentes, 'Recent');
  } finally {
    definirIdioma('pt-BR');
  }
  // o dock só desenha: a conta é a do recentes.js
  assert.match(DOCK, /const recentes = recentesDoDock\(/);
  assert.match(fonte('recentes.js'), /^\/\/ Chronn — © 2026 Nikolai Cinotti \(@eaeniko\)\. Veja LICENSE\.\n/);
});
