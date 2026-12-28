// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Espaços (rodada 20): um nível acima dos grupos ("Trabalho", "Pessoal"). Com 2 ou mais espaços
// não arquivados, o Painel, os Cartões e a Linha do tempo ganham as abas "Todos · <espaço> · …";
// com um só, a tela fica como antes. Também o "+ Novo" global (Timer, Grupo, Espaço) e o que vem
// pré-escolhido nele. Sem DOM: testado com node --test.
import { porUso } from './ordem-uso.js';
import { esc, cor, varsDaCor, esperaAppAtual, grupoNaLista, chaveGrupo, semTimerNenhum } from './componentes.js';
import { curto, msDeHoje, totalDeTimers, totalDoDia, totalDoGrupo, escondidosDoDia, etiquetaComposta, esperaVoce, esperaDoDock } from './formato.js';
import { TEXTOS } from './textos.js';
import { icone } from './icones.js';

/** O primeiro espaço (o padrão das colunas `espaco_id`). */
export const ESPACO_PRIMEIRO = 1;

/** Os espaços não arquivados, na ordem. */
export const espacosAtivos = (snap) =>
  (snap?.espacos ?? []).filter((e) => !e.arquivado).sort((a, b) => a.ordem - b.ordem || a.id - b.id);

/** As abas aparecem? Só com 2 ou mais espaços não arquivados. */
export const comAbas = (snap) => espacosAtivos(snap).length >= 2;

export const espacoPorId = (snap, id) => (snap?.espacos ?? []).find((e) => e.id === id) ?? null;

/**
 * A aba guardada na `chave` da config: o id do espaço, ou nulo para "Todos". Sem abas, ou com o
 * espaço guardado fora da tela (apagado, arquivado), "Todos".
 */
function abaGuardada(snap, chave) {
  if (!comAbas(snap)) return null;
  const id = snap.config?.[chave] ?? null;
  return espacosAtivos(snap).some((e) => e.id === id) ? id : null;
}

/** A aba escolhida na janela principal (`config.espaco_aba`). */
export function abaAtual(snap) {
  return abaGuardada(snap, 'espaco_aba');
}

/** A aba do dock (spec 038, `config.dock_aba`), do expandido e do recolhido (spec 040): só dele, independente da principal. */
export function abaDoDock(snap) {
  return abaGuardada(snap, 'dock_aba');
}

/** O espaço de um grupo do snapshot (os de antes da rodada 20 não têm: o primeiro). */
export const espacoDoGrupo = (g) => g.espaco_id ?? ESPACO_PRIMEIRO;

/** Os grupos da aba (nulo: todos), na ordem do snapshot (por espaço). */
export const gruposDaAba = (snap, aba) => (aba === null ? snap.grupos : snap.grupos.filter((g) => espacoDoGrupo(g) === aba));

/** Os timers da aba. */
export const timersDaAba = (snap, aba) => gruposDaAba(snap, aba).flatMap((g) => g.timers);

// ---- o espaço fora do total (spec 016, US 016.5) ----

/**
 * Os ids dos espaços sem o "Soma no total", os arquivados também. Sem nenhum espaço à vista que some
 * (o que somava foi arquivado), todos somam: o total nunca fica preso em zero.
 */
export function espacosDeFora(snap) {
  if (!espacosAtivos(snap).some((e) => !e.fora_do_total)) return new Set();
  return new Set(snap.espacos.filter((e) => e.fora_do_total).map((e) => e.id));
}

/** Os timers que somam no total da aba: num espaço, os dele; em "Todos" (nulo), sem os espaços de fora. */
export function timersDoTotal(snap, aba) {
  if (aba !== null) return timersDaAba(snap, aba);
  const fora = espacosDeFora(snap);
  return snap.grupos.filter((g) => !fora.has(espacoDoGrupo(g))).flatMap((g) => g.timers);
}

/**
 * O que ficou fora do total de "Todos": { texto, dica, minimo }. O texto, com o sinal de mais: "+ 1h 20min em
 * Lazer" ou, com tempo em mais de um espaço, "+ 2h 00min fora do total". Conta os arquivados de hoje
 * deles, como o total; a dica diz quanto é deles (a aba do espaço não os soma). O `minimo` são as
 * letras do texto que o topo nunca corta (o tempo e o começo do nome). Vazio num espaço escolhido e com
 * menos de 1 min.
 */
export function maisForaDoTotal(snap, aba, agora) {
  const nada = { texto: '', dica: '', minimo: 0 };
  if (aba !== null) return nada;
  const ids = espacosDeFora(snap);
  const arquivadosDe = (dentro) => escondidosDoDia(snap).filter((t) => dentro(espacoDoGrupo(t)));
  const de = (dentro) => {
    const timers = snap.grupos.filter((g) => dentro(espacoDoGrupo(g))).flatMap((g) => g.timers);
    return totalDoDia(timers, agora, undefined, arquivadosDe(dentro)).ms;
  };
  const com = [...ids].filter((id) => de((x) => x === id) >= 60_000);
  if (!com.length) return nada;
  const dentro = (x) => com.includes(x);
  const tempo = curto(de(dentro));
  const texto = com.length === 1 ? TEXTOS.maisNoEspaco(tempo, espacoPorId(snap, com[0]).nome) : TEXTOS.maisForaDoTotal(tempo);
  const arquivados = arquivadosDe(dentro).reduce((s, t) => s + msDeHoje(t, agora), 0);
  return { texto, dica: arquivados >= 60_000 ? `${texto} (${TEXTOS.incluiArquivados(curto(arquivados))})` : texto, minimo: Math.min(texto.length, tempo.length + 10) };
}


/**
 * O que gravar ao mudar a caixa "Soma no total" do espaço `id`: `[{ espaco, fora_do_total }]`. Com
 * todos de fora (e por isso todos somando, com as caixas marcadas), desmarcar um deixa os outros
 * somando de verdade.
 */
export function mudarSomaNoTotal(snap, id, soma) {
  const e = espacoPorId(snap, id);
  if (!e) return [];
  const outros = soma || espacosDeFora(snap).size ? [] : espacosAtivos(snap).filter((x) => x.id !== id && x.fora_do_total);
  return [...outros.map((x) => ({ espaco: x, fora_do_total: false })), { espaco: e, fora_do_total: !soma }];
}

/**
 * As abas "Todos · <espaço> · …" (vazio sem abas), da janela principal e do dock expandido numa
 * função só (spec 025, a sobra M5 da spec 038), no padrão de abas da WAI-ARIA: só a escolhida entra
 * no Tab, com o `aria-controls` do painel dela; as setas andam entre elas (o `abaVizinha`). As
 * diferenças vêm nas opções:
 * - `classe`: a da linha ("abas" na janela, "dx-abas" no dock);
 * - `idDaAba(id)`: o id de cada aba, para o painel dizer de qual aba ele é (`aria-labelledby`);
 * - `painel`: o id do painel da escolhida (na janela, a visão à vista; no dock, a lista);
 * - `numero` (`{ agora, comSituacao }`, o dock): nas outras abas, o número do que roda ou espera
 *   você (no coral se algo espera você; `comSituacao`, como no `numeroDaAba`; em "Todos", o dos
 *   espaços arquivados). Com número, a aba se chama "Pessoal: 1 rodando" (o nome uma vez só no
 *   leitor de tela), e o número fica só para os olhos, com a mesma dica;
 * - `total` (`{ agora }`, a janela): depois do nome de cada espaço, o total do dia dele (o
 *   `totalDoEspaco`, o mesmo número grande do topo com esse espaço escolhido), que anda pelo
 *   `data-total-aba`; a dica do total fica na aba. "Todos" não tem número.
 * O quadradinho do espaço fora do total é vazado (spec 016, US 016.5).
 */
export function htmlAbas(snap, aba, { classe = 'abas', idDaAba = null, painel = null, numero = null, total = null } = {}) {
  if (!comAbas(snap)) return '';
  const fora = espacosDeFora(snap);
  const botao = (id, nome, c = null) => {
    const on = id === aba;
    const ponto = c ? `<i${fora.has(id) ? ' class="fora"' : ''} style="--e:${cor(c)}" aria-hidden="true"></i>` : '';
    const num = numero ? numeroDaAba(snap, aba, id, numero.agora, numero.comSituacao ?? true) : null;
    // em "Todos", o número é o dos arquivados, e a dica diz isso (o total que roda é maior)
    const texto = num ? TEXTOS.numeroDaAba(nome, num.rodando, num.esperando) : '';
    const dicaNum = num ? esc(id === null ? TEXTOS.nosArquivados(texto) : texto) : '';
    const tot = total && id !== null ? totalDoEspaco(snap, id, total.agora) : null;
    const attrs = [
      `type="button" role="tab" class="aba${on ? ' on' : ''}"`,
      idDaAba ? `id="${idDaAba(id)}"` : '',
      `data-acao="aba" data-espaco="${id ?? ''}" aria-selected="${on}"`,
      on && painel ? `aria-controls="${painel}"` : '',
      `tabindex="${on ? 0 : -1}"`,
      num ? `aria-label="${dicaNum}"` : '',
      // sem o total (o dock), a dica do espaço de fora diz o que é o quadradinho vazado
      tot ? `title="${esc(tot.dica)}"` : fora.has(id) ? `title="${esc(TEXTOS.soOEspacoDeFora(nome))}"` : '',
    ];
    const depois = num
      ? `<span class="ab-n${num.esperando ? ' vez' : ''}" title="${dicaNum}" aria-hidden="true">${num.n}</span>`
      : tot
        ? `<span class="ab-t mono" data-total-aba="${id}">${esc(tot.texto)}</span>`
        : '';
    return `<button ${attrs.filter(Boolean).join(' ')}>${ponto}${esc(nome)}${depois}</button>`;
  };
  return `<div class="${classe}" role="tablist" aria-label="${esc(TEXTOS.abasRotulo)}">${botao(null, TEXTOS.todos)}${espacosAtivos(snap)
    .map((e) => botao(e.id, e.nome, e.cor))
    .join('')}</div>`;
}

/** O id de uma aba da janela principal (nulo: "Todos"), para a visão à vista dizer de qual aba ela é. */
export const idDaAbaDaJanela = (id) => `aba-${id ?? 'todos'}`;

// ---- as abas do dock expandido (spec 038, US 038.1) ----

/** Os timers dos espaços sem aba (os arquivados), que só aparecem em "Todos". */
function timersSemAba(snap) {
  const comAba = new Set(espacosAtivos(snap).map((e) => e.id));
  return snap.grupos.filter((g) => !comAba.has(espacoDoGrupo(g))).flatMap((g) => g.timers);
}

/**
 * O número numa outra aba do dock: os timers dela rodando ou esperando você,
 * `{ n, rodando, esperando }` (`esperando`: os que esperam você, rodando ou não, pela etiqueta do
 * expandido; `rodando`: os outros que rodam). Em "Todos" (`id` nulo), só os dos espaços sem aba (os
 * arquivados): os outros já têm o número na aba deles (revisão final da spec 038). Com a situação
 * desligada no dock (`comSituacao`, o `dock_situacao` dos Ajustes, como no resto do dock), só os que
 * rodam. Nulo na aba `id` escolhida, com "Todos" escolhida (`aba` nula) ou sem nada.
 */
export function numeroDaAba(snap, aba, id, agora, comSituacao = true) {
  return aba === null || id === aba ? null : contarNoEspaco(snap, id, agora, comSituacao, esperaAppAtual());
}

/**
 * Os timers de um espaço (nulo: os dos espaços arquivados) rodando ou esperando você, como no
 * `numeroDaAba`. `limiteMin`: por quanto tempo o "esperando você" vale no lugar que mostra o número.
 */
function contarNoEspaco(snap, id, agora, comSituacao, limiteMin) {
  let rodando = 0;
  let esperando = 0;
  for (const t of id === null ? timersSemAba(snap) : timersDaAba(snap, id)) {
    if (comSituacao && esperaVoce(etiquetaComposta(t, agora, limiteMin))) esperando += 1;
    else if (t.rodando) rodando += 1;
  }
  return rodando + esperando ? { n: rodando + esperando, rodando, esperando } : null;
}

/** O id da aba do dock (nulo: "Todos"), para a lista dizer de qual aba ela é (`aria-labelledby`). */
export const idDaAbaDoDock = (id) => `dx-aba-${id ?? 'todos'}`;

/** O id da lista do dock (o tabpanel), para a aba escolhida dizer qual é o painel dela (`aria-controls`). */
export const ID_PAINEL_DO_DOCK = 'dx-painel';

/**
 * A aba que a tecla escolhe, a partir da `aba` (o padrão de abas da WAI-ARIA, com ativação
 * automática; no dock e, desde a spec 025, na janela): ← e → andam e dão a volta; Home e End vão
 * às pontas. O id do espaço, nulo para "Todos", ou `undefined` (outra tecla, ou sem abas).
 */
export function abaVizinha(snap, aba, tecla) {
  if (!comAbas(snap)) return undefined;
  const ids = [null, ...espacosAtivos(snap).map((e) => e.id)];
  const n = ids.length;
  const i = Math.max(0, ids.indexOf(aba));
  switch (tecla) {
    case 'ArrowRight':
      return ids[(i + 1) % n];
    case 'ArrowLeft':
      return ids[(i - 1 + n) % n];
    case 'Home':
      return ids[0];
    case 'End':
      return ids[n - 1];
    default:
      return undefined;
  }
}

/** O texto da lista do dock sem timer: "Nenhum timer em Pessoal." numa aba de espaço. */
export function textoSemTimers(snap, aba) {
  const nome = nomeDaAba(snap, aba);
  // o texto é o título do estado vazio (sem o ponto); aqui é frase
  return `${nome ? TEXTOS.nenhumTimerEm(nome) : TEXTOS.nenhumTimerAinda}.`;
}

/**
 * O total do dia de uma aba, de uma fonte só para o desenho, a dica e o relógio de 1 s: o número
 * que vale sozinho pela escolha dos Ajustes (spec 003; em "Todos", com os arquivados de hoje, spec
 * 004), o mesmo do número grande do topo com essa aba escolhida, e a dica do `dicaDoTotalDaAba`,
 * que numa aba de espaço começa por "Só Trabalho" (ou "Só Lazer (fora do total)"). `{ texto, dica }`. É o total de cada espaço nas
 * abas da janela (spec 025) e o do dock.
 */
export function totalDoEspaco(snap, aba, agora) {
  const dica = dicaDoTotalDaAba(snap, aba, agora);
  const nome = nomeDaAba(snap, aba);
  const so = espacosDeFora(snap).has(aba) ? TEXTOS.soOEspacoDeFora : TEXTOS.soOEspaco;
  return { texto: curto(partesDoTotalDaAba(snap, aba, agora).ms), dica: nome ? `${so(nome)}\n${dica}` : dica };
}

/** O total do dia do dock (US 038.2): o da aba do dock. */
export const totalDoDock = (snap, agora) => totalDoEspaco(snap, abaDoDock(snap), agora);

// ---- o espaço no dock recolhido (spec 040, US 040.1 e 040.2) ----

/**
 * O snapshot que o recolhido desenha (US 040.1): numa aba de espaço do dock, só com os grupos dela,
 * para os timers, o "+N", as siglas e o sinal do "Só o total" serem os do espaço. Em "Todos", inteiro.
 */
export function snapDoRecolhido(snap) {
  const aba = abaDoDock(snap);
  return aba === null ? snap : { ...snap, grupos: gruposDaAba(snap, aba) };
}

/**
 * O que roda ou espera você fora do espaço escolhido no recolhido (a N1): uma parte por espaço, na
 * ordem deles, e no fim a dos arquivados (`id` nulo), `[{ id, nome, n, rodando, esperando }]`. O
 * "esperando você" vale pelo tempo do recolhido (Ajustes → "Lembretes no dock"): o número conta o que
 * apareceria em "Todos". Vazio em "Todos", onde nada fica escondido.
 */
export function foraDoRecolhido(snap, agora, comSituacao = true) {
  const aba = abaDoDock(snap);
  if (aba === null) return [];
  return [...espacosAtivos(snap).filter((e) => e.id !== aba), { id: null, nome: TEXTOS.todos }]
    .map((e) => ({ id: e.id, nome: e.nome, ...contarNoEspaco(snap, e.id, agora, comSituacao, esperaDoDock(snap)) }))
    .filter((p) => p.n);
}

/** Quantas cores o quadradinho de "Todos" mostra (a partir daí, ficariam finas demais). */
const CORES_DE_TODOS = 4;

/** O quadradinho de um espaço, ou, em "Todos" (nulo), uma tira por espaço. Só para os olhos. */
function coresDoEspaco(snap, id) {
  const cores = id === null ? espacosAtivos(snap).slice(0, CORES_DE_TODOS) : [espacoPorId(snap, id)];
  const classe = cores.length === 1 ? ' um' : cores.length > 2 ? ' finas' : '';
  return `<span class="qq${classe}" aria-hidden="true">${cores.map((e) => `<i style="--e:${cor(e.cor)}"></i>`).join('')}</span>`;
}

/** O id do menu do espaço, para o botão dizer o que ele abre (`aria-controls`). */
export const ID_MENU_DO_ESPACO = 'menu-espaco';

/**
 * O botão do espaço no recolhido (a E1), antes do "hoje" (vazio sem abas): o quadradinho do espaço
 * escolhido, o número do que roda ou espera você fora dele (o `foraDoRecolhido`; no coral se algo
 * espera você) e a setinha. A dica e o leitor de tela dizem o espaço e onde está o que ficou fora (sem
 * o `aria-description`, o leitor leria a dica inteira de novo).
 * `aberto`: o menu à vista; `comNome`: a coluna, onde a barra lê como uma linha de timer (o nome à
 * esquerda, a hora à direita); `estreito`: a coluna do "Siglas", sem lugar para o nome nem a setinha.
 */
export function botaoDoEspaco(snap, agora, { comSituacao = true, aberto = false, comNome = false, estreito = false } = {}) {
  if (!comAbas(snap)) return '';
  const aba = abaDoDock(snap);
  const fora = foraDoRecolhido(snap, agora, comSituacao);
  const n = fora.reduce((s, p) => s + p.n, 0);
  const vez = fora.some((p) => p.esperando);
  const nome = nomeDaAba(snap, aba) || TEXTOS.todos;
  const escolhido = TEXTOS.espacoDoDock(nome);
  const onde = fora.map((p) => {
    const texto = TEXTOS.numeroDaAba(p.nome, p.rodando, p.esperando);
    return p.id === null ? TEXTOS.nosArquivados(texto) : texto;
  });
  const dica = [escolhido, ...onde, TEXTOS.cliqueParaTrocar].join('\n');
  const escrito = comNome && !estreito ? `<span class="bn" aria-hidden="true">${esc(nome)}</span>` : '';
  const numero = n ? `<span class="ab-n${vez ? ' vez' : ''}" aria-hidden="true">${n}</span>` : '';
  return `<button type="button" class="besp" data-acao="menu-espaco" aria-haspopup="menu" aria-expanded="${aberto}"${aberto ? ` aria-controls="${ID_MENU_DO_ESPACO}"` : ''} title="${esc(dica)}" aria-label="${esc([escolhido, ...onde].join('. '))}" aria-description="${esc(TEXTOS.cliqueParaTrocar)}">${coresDoEspaco(snap, aba)}${escrito}${numero}${estreito ? '' : icone('seta')}</button>`;
}

/**
 * O menu do espaço do recolhido (a E1; vazio sem abas): "Todos" e os espaços, cada um com o total do
 * dia (anda pelo `data-total-aba`) e o que roda ou espera você nele, menos no escolhido, que já está à
 * vista; em "Todos", o dos arquivados. `estreito` (a coluna do "Siglas"): o número no lugar do texto,
 * sem o ✓ (o escolhido fica em negrito). As teclas são as do `itemVizinho`.
 */
export function menuDoEspaco(snap, agora, { comSituacao = true, estreito = false } = {}) {
  if (!comAbas(snap)) return '';
  const aba = abaDoDock(snap);
  const itens = [{ id: null, nome: TEXTOS.todos }, ...espacosAtivos(snap)];
  const item = ({ id, nome }) => {
    const on = id === aba;
    const c = on ? null : contarNoEspaco(snap, id, agora, comSituacao, esperaDoDock(snap));
    // em "Todos", só cabe um: o que espera você vem antes (a dica do botão diz os dois)
    const partes = !c
      ? []
      : id === null
        ? [c.esperando ? { vez: true, texto: TEXTOS.esperandoEmArquivados(c.esperando) } : { texto: TEXTOS.emArquivados(c.n) }]
        : [c.rodando && { texto: TEXTOS.rodando(c.rodando) }, c.esperando && { vez: true, texto: TEXTOS.esperandoMin(c.esperando) }].filter(Boolean);
    const diz = !c
      ? ''
      : estreito
        ? `<span class="ab-n${c.esperando ? ' vez' : ''}" role="img" aria-label="${esc(partes.map((p) => p.texto).join(' · '))}">${c.n}</span>`
        : `<small>${partes.map((p) => (p.vez ? `<span class="vez">${esc(p.texto)}</span>` : esc(p.texto))).join(' · ')}</small>`;
    const ok = estreito ? '' : `<span class="ok">${on ? icone('ok') : ''}</span>`;
    return `<button type="button" role="menuitemradio" aria-checked="${on}" tabindex="-1" data-acao="espaco" data-espaco="${id ?? ''}">${ok}${coresDoEspaco(snap, id)}<span class="nome" title="${esc(nome)}">${esc(nome)}</span>${diz}<span class="mono" data-total-aba="${id ?? ''}">${esc(totalDoEspaco(snap, id, agora).texto)}</span></button>`;
  };
  return `<div class="mesp" id="${ID_MENU_DO_ESPACO}" role="menu" aria-label="${esc(TEXTOS.espacoDoDockRotulo)}">${itens.map(item).join('')}</div>`;
}

/**
 * O item do menu que a tecla escolhe, a partir do `i` de `n` (o padrão de menu da WAI-ARIA): ↓ e ↑
 * andam e dão a volta; Home e End vão às pontas. `undefined` em outra tecla.
 */
export function itemVizinho(i, n, tecla) {
  switch (tecla) {
    case 'ArrowDown':
      return (i + 1) % n;
    case 'ArrowUp':
      return (i - 1 + n) % n;
    case 'Home':
      return 0;
    case 'End':
      return n - 1;
    default:
      return undefined;
  }
}

/**
 * A dica do "Pausar tudo" do dock, que pausa todos os espaços: "2 rodando" e, numa aba de espaço
 * com algo rodando fora dela, onde, na ordem dos espaços ("2 rodando (1 em Pessoal, 1 em
 * Estudos)").
 */
export function dicaPausarTudoDoDock(snap, aba) {
  if (aba === null) return TEXTOS.rodando(snap.rodando);
  const ativos = espacosAtivos(snap);
  const fora = [...ativos, ...(snap.espacos ?? []).filter((e) => !ativos.includes(e))]
    .filter((e) => e.id !== aba)
    .map((e) => [timersDaAba(snap, e.id).filter((t) => t.rodando).length, e.nome])
    .filter(([k]) => k > 0);
  return fora.length ? TEXTOS.rodandoFora(snap.rodando, fora.map(([k, nome]) => TEXTOS.rodandoEm(k, nome)).join(', ')) : TEXTOS.rodando(snap.rodando);
}

/**
 * Cabeçalho de um espaço em "Todos": o nome e a soma dos timers dele (a soma dos grupos e dos
 * timers sem grupo), com o tempo real do mesmo período na dica.
 */
export function cabecalhoEspaco(espaco, timers, agora) {
  const total = totalDoGrupo(timers, agora, espaco.real_antes_ms ?? 0);
  return `<div class="esp-h" style="--e:${cor(espaco.cor)}"><i aria-hidden="true"></i><b>${esc(espaco.nome)}</b><span class="tt mono" data-total-espaco="${espaco.id}" title="${esc(total.dica)}">${esc(total.texto)}</span></div>`;
}

/**
 * Os grupos da aba, cada um desenhado por `desenharGrupo(g)`. Em "Todos" (com abas), o nome de
 * cada espaço vem como cabeçalho acima dos grupos dele.
 */
export function secoesDaAba(snap, aba, desenharGrupo, agora) {
  if (aba !== null || !comAbas(snap)) return gruposDaAba(snap, aba).map(desenharGrupo).join('');
  // os espaços na ordem e, no fim, um arquivado que tenha um timer rodando (revisão da rodada 20:
  // rodando nunca fica invisível)
  const ativos = espacosAtivos(snap);
  const outros = (snap.espacos ?? []).filter((e) => !ativos.includes(e) && snap.grupos.some((g) => espacoDoGrupo(g) === e.id));
  return [...ativos, ...outros]
    .map((e) => {
      const grupos = gruposDaAba(snap, e.id);
      if (!grupos.length) return '';
      return `<section class="esp" data-espaco="${e.id}">${cabecalhoEspaco(e, grupos.flatMap((g) => g.timers), agora)}${grupos
        .map(desenharGrupo)
        .join('')}</section>`;
    })
    .join('');
}

/**
 * O Painel em lista da aba (spec 025, US 025.2): os grupos na ordem do snapshot, sem o cabeçalho de
 * espaço (o total de cada espaço mora no filtro do topo). Em "Todos", com abas, cada grupo leva o
 * quadradinho do seu espaço; dois "Sem grupo" de espaços diferentes à vista se chamam como no Foco
 * ("Sem grupo · Pessoal", o `nomeDoGrupo`). `fechados`: as chaves dos grupos fechados;
 * `selecionado`: o id do timer aberto no painel. Sem grupos na aba, o bloco "Nenhum timer ainda"
 * (numa aba de espaço, com o nome dele; D37). Spec 040: um grupo leva a alça de arrastar com outro no
 * mesmo espaço (o "Sem grupo" é sempre o último, e não se arrasta); um timer, com outro no grupo ou outro
 * grupo no espaço, para onde ir. Em "Usados por último", os timers não se arrastam.
 */
export function listaDoPainel(snap, aba, agora, fechados, selecionado) {
  const grupos = gruposDaAba(snap, aba);
  if (!grupos.length) return semTimerNenhum(aba === null ? null : espacoPorId(snap, aba));
  const comQuadradinho = aba === null && comAbas(snap);
  const comNome = (g) => g.id !== null && g.id !== undefined;
  return grupos
    .map((g) => {
      const vizinhos = grupos.filter((x) => x !== g && espacoDoGrupo(x) === espacoDoGrupo(g));
      const alcas = { timers: !porUso(snap) && (g.timers.length > 1 || vizinhos.length > 0), grupo: comNome(g) && vizinhos.some(comNome) };
      return grupoNaLista({ ...g, nome: nomeDoGrupo(snap, g, aba) }, agora, !fechados.has(chaveGrupo(g)), selecionado, comQuadradinho ? espacoPorId(snap, espacoDoGrupo(g)) : null, alcas);
    })
    .join('');
}

/** O tempo real de hoje da aba: a união de hoje dos timers dela (em "Todos", de todos). */
export const totalDaAba = (snap, aba, agora) => totalDeTimers(timersDaAba(snap, aba), agora);

/**
 * O total do dia da aba pela escolha dos Ajustes (spec 003: a soma, o real ou os dois), para o
 * topo: o texto inteiro e as duas partes (o número grande e, pequeno, o real ou o rótulo). Em
 * "Todos", sem os espaços de fora (US 016.5): o tempo deles vai no fim do `texto` e no `fora`.
 */
export function partesDoTotalDaAba(snap, aba, agora) {
  const partes = totalDoDia(timersDoTotal(snap, aba), agora, undefined, escondidosDaAba(snap, aba));
  const fora = maisForaDoTotal(snap, aba, agora);
  return { ...partes, texto: fora.texto ? `${partes.texto} · ${fora.texto}` : partes.texto, fora };
}

/** Spec 004: o tempo dos arquivados entra só no total geral ("Todos", ou sem abas), menos o dos espaços de fora. */
function escondidosDaAba(snap, aba) {
  if (aba !== null && comAbas(snap)) return [];
  const fora = espacosDeFora(snap);
  return escondidosDoDia(snap).filter((t) => !fora.has(espacoDoGrupo(t)));
}

/**
 * A dica do total do dia da aba: de onde vem o número (a da rodada 12), a soma e o real (spec 003)
 * e, com abas, o total geral e o de cada espaço ("Total geral 5h 10min · Trabalho 3h · Pessoal
 * 2h 10min"), no número que vale sozinho pela escolha (a soma, ou o real no "Tempo real"). Em
 * "Todos", o que ficou fora do total, numa linha dele (US 016.5; no dock, só aqui).
 */
export function dicaDoTotalDaAba(snap, aba, agora) {
  const { dica, fora } = partesDoTotalDaAba(snap, aba, agora);
  const base = fora.dica ? `${dica}\n${fora.dica}` : dica;
  if (!comAbas(snap)) return base;
  const ms = (a) => totalDoDia(timersDoTotal(snap, a), agora, undefined, escondidosDaAba(snap, a)).ms;
  const partes = [`${TEXTOS.totalGeral} ${curto(ms(null))}`].concat(espacosAtivos(snap).map((e) => `${e.nome} ${curto(ms(e.id))}`));
  return `${base}\n${partes.join(' · ')}`;
}

/**
 * A aba que vale para o topo (o total do dia, "Zerar todos", "Pausar tudo"): a lembrada, nas telas
 * com abas e também nos Ajustes (revisão da rodada 20); no Foco, que não tem abas, "Todos".
 */
export const abaDoTopo = (snap, visao) => (visao === 'foco' ? null : abaAtual(snap));

/**
 * O topo de uma tela: o escopo (o espaço, ou nulo) e o texto e a dica do "Zerar todos", da mesma
 * fonte. A página põe o escopo no botão (`data-espaco`), e o clique lê dali: o texto e o clique
 * nunca discordam.
 */
export function topoDaTela(snap, visao) {
  const espaco = abaDoTopo(snap, visao);
  return { espaco, texto: textoZerarTodos(snap, espaco), dica: dicaZerarTodos(snap, espaco), pausar: textoPausarTudo(snap, espaco) };
}

/**
 * O menu ⋯ do topo (spec 025): um item só, o "Zerar todos", com o texto, a dica e o escopo do
 * `topo` (o `topoDaTela`). O escopo vai no item (`data-espaco`), e o clique lê dali: o texto e o
 * clique nunca discordam.
 */
export const htmlDoMenuMais = (topo) =>
  `<div class="menu-ajuda menu-mais" role="menu" aria-label="${esc(TEXTOS.maisAcoes)}">${botaoDeMenu(
    `data-mais="zerar-todos" data-espaco="${topo.espaco ?? ''}" title="${esc(topo.dica ?? TEXTOS.zerarTodosDica)}"`,
    topo.texto,
  )}</div>`;

/** O escopo gravado num botão (`data-espaco`): o espaço, ou nulo ("Todos"). */
export const espacoDoBotao = (el) => {
  const v = el?.dataset?.espaco;
  return v === undefined || v === '' ? null : Number(v);
};

/**
 * O nome de um grupo nas listas sem cabeçalho de espaço (o Foco, o dock expandido): com dois ou
 * mais "Sem grupo" à vista (de espaços diferentes, mesmo sem abas: o de um espaço arquivado com um
 * timer rodando), "Sem grupo · Pessoal" (revisões da rodada 20). Na aba `aba` de um espaço (o dock,
 * spec 038), o "Sem grupo" à vista é um só: o nome dele.
 */
export function nomeDoGrupo(snap, g, aba = null) {
  if (g.id !== null && g.id !== undefined) return g.nome;
  if (aba !== null || snap.grupos.filter((x) => x.id === null || x.id === undefined).length < 2) return g.nome;
  const e = espacoPorId(snap, espacoDoGrupo(g));
  return e ? `${g.nome} · ${e.nome}` : g.nome;
}

/** Para onde vão os arquivados de um espaço apagado: o primeiro outro espaço não arquivado. */
export const destinoAoApagar = (snap, id) => espacosAtivos(snap).find((e) => e.id !== id) ?? null;

/**
 * Dá para apagar o espaço? (`{ pode, dica }`; o mesmo que o núcleo decide.) Não com grupos ou
 * timers sem grupo à vista nele (`ativos`, do núcleo) nem sendo o último não arquivado.
 */
export function podeApagarEspaco(snap, e) {
  if (!destinoAoApagar(snap, e.id)) return { pode: false, dica: TEXTOS.ultimoEspaco };
  if ((e.ativos ?? 0) > 0) return { pode: false, dica: TEXTOS.apagarSoVazio };
  return { pode: true, dica: '' };
}

/** O texto da confirmação de apagar: para onde vão os arquivados, se houver. */
export function textoAoApagar(snap, e) {
  const n = e.arquivados ?? 0;
  const destino = destinoAoApagar(snap, e.id);
  return n > 0 && destino ? TEXTOS.arquivadosVaoPara(n, destino.nome) : TEXTOS.apagarEspacoVazio;
}

// ---- os menus ⋯ e o mover (rodada 21) ----

/** Os outros espaços não arquivados, para onde o grupo pode ir. */
export const espacosParaMover = (snap, g) => espacosAtivos(snap).filter((e) => e.id !== espacoDoGrupo(g));

/**
 * "Subir" e "Descer" (spec 040), com a tecla de cada um ao lado: só com dois ou mais na lista, e apagados
 * na ponta. `lugar`: `{ i, n }`.
 */
const itensDaOrdem = (lugar) =>
  lugar && lugar.n > 1
    ? [
        { id: 'subir', rotulo: TEXTOS.subir, tecla: 'Alt+↑', apagado: lugar.i <= 0 },
        { id: 'descer', rotulo: TEXTOS.descer, tecla: 'Alt+↓', apagado: lugar.i >= lugar.n - 1 },
      ]
    : [];

/**
 * O menu ⋯ do cabeçalho de um grupo: Renomear (o primeiro, rodada 24), Editar, "Mover para outro
 * espaço…" (só com 2 ou mais espaços) e Arquivar. `lugar` (`{ i, n }`, no Painel; spec 040): com "Subir" e
 * "Descer".
 */
export function itensDoMenuGrupo(snap, g, lugar = null) {
  const v = [
    { id: 'renomear', rotulo: TEXTOS.renomear },
    { id: 'editar', rotulo: TEXTOS.editar },
    ...itensDaOrdem(lugar),
  ];
  if (comAbas(snap) && espacosParaMover(snap, g).length) v.push({ id: 'mover', rotulo: TEXTOS.moverParaOutroEspaco });
  v.push({ id: 'arquivar', rotulo: TEXTOS.arquivar });
  // spec 004: apagar de verdade
  v.push({ id: 'apagar', rotulo: TEXTOS.apagarReticencias });
  return v;
}

/** `tecla` (spec 040): o atalho, à direita do rótulo; o leitor de tela o ouve pelo aria-keyshortcuts. */
const botaoDeMenu = (attrs, rotulo, desabilitado = false, tecla = '') =>
  `<button type="button" role="menuitem" ${attrs}${desabilitado ? ' disabled' : ''}${
    tecla ? ` aria-keyshortcuts="${tecla.replace('↑', 'ArrowUp').replace('↓', 'ArrowDown')}"` : ''
  }>${esc(rotulo)}${tecla ? `<kbd aria-hidden="true">${tecla}</kbd>` : ''}</button>`;

export const htmlDoMenuGrupo = (snap, g, lugar = null) =>
  `<div class="menu-ajuda menu-grupo" role="menu" aria-label="${esc(g.nome)}">${itensDoMenuGrupo(snap, g, lugar)
    .map((it) => botaoDeMenu(`data-mg="${it.id}" data-grupo="${g.id}"`, it.rotulo, it.apagado, it.tecla))
    .join('')}</div>`;

/** O segundo passo do "Mover para outro espaço…": os outros espaços, na ordem. */
export const htmlDoMenuEspacos = (snap, g) =>
  `<div class="menu-ajuda menu-mover" role="menu" aria-label="${esc(TEXTOS.moverParaOutroEspaco)}">${espacosParaMover(snap, g)
    .map((e) => botaoDeMenu(`data-mover-grupo="${g.id}" data-espaco="${e.id}"`, e.nome))
    .join('')}</div>`;

/**
 * O menu ⋯ do cartão de um timer: Editar, "Mover para…" e (spec 004) "Arquivar…" e "Apagar…" (o
 * rótulo no idioma de agora).
 */
export const ITENS_DO_MENU_TIMER = [
  { id: 'editar', get rotulo() { return TEXTOS.editar; } },
  { id: 'mover', get rotulo() { return TEXTOS.moverPara; } },
  { id: 'arquivar', get rotulo() { return TEXTOS.arquivarReticencias; } },
  { id: 'apagar', get rotulo() { return TEXTOS.apagarReticencias; } },
];

/** O menu ⋯ de um timer; `lugar` (`{ i, n }`, no Painel; spec 040): com "Subir" e "Descer" depois do "Mover para…". */
export function htmlDoMenuTimer(t, lugar = null) {
  const itens = ITENS_DO_MENU_TIMER.flatMap((it) => (it.id === 'mover' ? [it, ...itensDaOrdem(lugar)] : [it]));
  return `<div class="menu-ajuda menu-timer" role="menu" aria-label="${esc(t.nome)}">${itens
    .map((it) => botaoDeMenu(`data-mt="${it.id}" data-timer="${t.id}"`, it.rotulo, it.apagado, it.tecla))
    .join('')}</div>`;
}

/**
 * Para onde o timer pode ir ("Mover para…"): por espaço (com 2 ou mais), os grupos e o "Sem
 * grupo" de cada um; com um espaço só, os grupos e o "Sem grupo", sem o nome do espaço.
 * `[{ espaco, itens: [{ grupoId, espacoId, rotulo, atual }] }]`; `atual` é onde ele está.
 */
export function destinosDoTimer(snap, t) {
  const espacos = comAbas(snap) ? espacosAtivos(snap) : [espacosAtivos(snap)[0] ?? { id: t.espaco_id ?? ESPACO_PRIMEIRO, nome: '' }];
  const doTimer = t.espaco_id ?? ESPACO_PRIMEIRO;
  return espacos.map((e) => ({
    espaco: comAbas(snap) ? e : null,
    itens: [
      ...snap.grupos
        .filter((g) => g.id !== null && g.id !== undefined && (!comAbas(snap) || espacoDoGrupo(g) === e.id))
        .map((g) => ({ grupoId: g.id, espacoId: espacoDoGrupo(g), rotulo: g.nome, atual: t.grupo_id === g.id })),
      { grupoId: null, espacoId: e.id, rotulo: TEXTOS.semGrupo, atual: (t.grupo_id ?? null) === null && doTimer === e.id },
    ],
  }));
}

export const htmlDoMenuDestinos = (snap, t) =>
  `<div class="menu-ajuda menu-mover" role="menu" aria-label="${esc(TEXTOS.moverPara)}">${destinosDoTimer(snap, t)
    .map(
      ({ espaco, itens }) =>
        (espaco ? `<div class="menu-sec" role="presentation"><i style="--e:${cor(espaco.cor)}"></i>${esc(espaco.nome)}</div>` : '') +
        itens
          .map((it) =>
            botaoDeMenu(
              `data-mover-timer="${t.id}" data-grupo="${it.grupoId ?? ''}" data-espaco="${it.espacoId}"`,
              it.atual ? `${it.rotulo} · ${TEXTOS.ondeEsta}` : it.rotulo,
              it.atual,
            ),
          )
          .join(''),
    )
    .join('')}</div>`;

/**
 * O aviso depois de mover: "Obra foi para Pessoal. As horas dele, também as de dias anteriores,
 * agora contam em Pessoal." `destino`: o grupo ou, sem grupo, o espaço; a segunda frase só quando
 * o espaço mudou.
 */
export function textoDoMovido(snap, nome, { grupoId = null, espacoId, espacoAntes }) {
  const espaco = espacoPorId(snap, espacoId);
  const grupo = grupoId === null ? null : snap.grupos.find((g) => g.id === grupoId);
  const destino = grupo ? grupo.nome : espaco?.nome ?? TEXTOS.semGrupo;
  return TEXTOS.movido(nome, destino, espacoId !== espacoAntes ? espaco?.nome ?? null : null);
}

/** O nome da aba (nulo em "Todos"). */
const nomeDaAba = (snap, aba) => (aba === null ? null : espacoPorId(snap, aba)?.nome ?? null);

/** "↺ Zerar todos", ou "↺ Zerar todos (Pessoal)" na aba de um espaço. */
export const textoZerarTodos = (snap, aba) => TEXTOS.daAba(TEXTOS.zerarTodos, nomeDaAba(snap, aba));

/** "Pausar tudo", ou "Pausar tudo (Pessoal)" na aba de um espaço. */
export const textoPausarTudo = (snap, aba) => TEXTOS.daAba(TEXTOS.pausarTudo, nomeDaAba(snap, aba));

/** A dica do "Zerar todos" da aba (nula em "Todos": fica a do HTML). */
export const dicaZerarTodos = (snap, aba) => {
  const nome = nomeDaAba(snap, aba);
  return nome ? TEXTOS.dicaZerarTodosDoEspaco(nome) : null;
};

/** O texto da faixa do "Zerar todos" da aba (nulo em "Todos": fica o de antes). */
export const textoZeradosDaAba = (snap, aba) => {
  const nome = nomeDaAba(snap, aba);
  return nome ? TEXTOS.zeradosTodosDoEspaco(nome) : null;
};

/** O espaço pré-escolhido no "Novo grupo" e no "Sem grupo" do timer novo: o da aba, ou o primeiro. */
export const espacoPreEscolhido = (snap, aba) => aba ?? espacosAtivos(snap)[0]?.id ?? ESPACO_PRIMEIRO;

/**
 * O grupo pré-escolhido no "Novo timer" (`{ grupoId, espacoId }`; `grupoId` nulo é o "Sem grupo"
 * do espaço `espacoId`): o grupo do timer aberto no painel, se houver; senão, o "Sem grupo" do
 * espaço da aba (em "Todos", do primeiro espaço).
 */
export function grupoPreEscolhido(snap, aba, timerAberto = null) {
  if (timerAberto) return { grupoId: timerAberto.grupo_id ?? null, espacoId: timerAberto.espaco_id ?? ESPACO_PRIMEIRO };
  return { grupoId: null, espacoId: espacoPreEscolhido(snap, aba) };
}

/** Os itens do menu do "+ Novo". */
export const ITENS_DO_MENU_NOVO = [
  { id: 'timer', get rotulo() { return TEXTOS.novoTimer; } },
  { id: 'grupo', get rotulo() { return TEXTOS.novoGrupo; } },
  { id: 'espaco', get rotulo() { return TEXTOS.novoEspaco; } },
];

/** O menu do "+ Novo" (no estilo do menu do ?). */
export const htmlDoMenuNovo = () =>
  `<div class="menu-ajuda menu-novo" role="menu" aria-label="${esc(TEXTOS.novoMenu)}">${ITENS_DO_MENU_NOVO.map(
    (it) => `<button type="button" role="menuitem" data-novo="${it.id}">${esc(it.rotulo)}</button>`,
  ).join('')}</div>`;

/** Um elemento que recebe texto (onde a tecla N é uma letra, não o atalho). */
export const editavel = (el) =>
  Boolean(el) && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable === true);

/**
 * A tecla N abre o "+ Novo"? Só o N (maiúsculo ou não) sem Ctrl, Alt nem ⌘, sem repetição, com o
 * foco fora de campo e sem diálogo aberto.
 */
export function teclaDoNovo(ev, focado, comDialogo = false) {
  if (ev.key !== 'n' && ev.key !== 'N') return false;
  if (ev.ctrlKey || ev.altKey || ev.metaKey || ev.repeat) return false;
  return !comDialogo && !editavel(focado);
}

/**
 * O ponto pequeno na cor do espaço do timer, com o nome do espaço na dica (o dock, com 2 ou mais
 * espaços; vazio com um só). Na aba `aba` de um espaço (spec 038), vazio: todas as linhas são dele.
 */
export function pontoDoEspaco(snap, timer, aba = null) {
  if (!comAbas(snap) || aba !== null) return '';
  const e = espacoPorId(snap, timer.espaco_id ?? ESPACO_PRIMEIRO);
  if (!e) return '';
  // spec 018 (US 018.3, D44): o espaço não fica só na cor, o nome vai na dica e no leitor de tela
  return `<i class="desp" style="--e:${cor(e.cor)}" role="img" title="${esc(`${TEXTOS.espaco}: ${e.nome}`)}" aria-label="${esc(`${TEXTOS.espaco}: ${e.nome}`)}"></i>`;
}

/** As formas do espaço no dock recolhido (Ajustes → Dock, rodada 24); a primeira é o padrão. */
export const DOCK_ESPACO = ['timer', 'texto', 'cor'];

/**
 * O espaço de um timer no dock recolhido (rodada 24): `{ modo, espaco }`. `modo` é a escolha dos
 * Ajustes (`config.dock_espaco`): "timer" (o padrão: um ponto na cor do timer e o espaço na dica
 * dele), "texto" (o nome do espaço na linha da situação) ou "cor" (o ponto na cor do espaço). Com
 * um espaço só, ou sem achar o do timer, as três ficam iguais à "timer", sem espaço.
 */
export function espacoNoRecolhido(snap, timer) {
  const escolha = snap?.config?.dock_espaco;
  const modo = DOCK_ESPACO.includes(escolha) ? escolha : DOCK_ESPACO[0];
  if (!comAbas(snap)) return { modo: DOCK_ESPACO[0], espaco: null };
  const espaco = espacoPorId(snap, timer?.espaco_id ?? ESPACO_PRIMEIRO);
  return espaco ? { modo, espaco } : { modo: DOCK_ESPACO[0], espaco: null };
}

/**
 * O ponto do timer no dock recolhido (rodada 24): um só. Na cor do timer (o `--c` da linha) ou,
 * no modo "cor", na do espaço, com o mesmo halo de rodando. Com o espaço à mão, fora do modo
 * "texto" (lá o nome já está escrito), a dica diz "Relatório · espaço Pessoal".
 *
 * Com o `estado` (`{ icone, dica }`, o D2 da spec 018), o ponto vira o selo: o círculo maior, com
 * o ícone do estado dentro e a etiqueta inteira na dica (antes da do espaço, quando houver). No
 * modo "cor", o selo leva também o tom do ícone sobre a cor do espaço (`--c-sobre`).
 *
 * Com o `rotulo` (`{ dica, vez }`, spec 039, "Siglas": sem o nome na linha, o ponto ou o selo diz
 * tudo), a dica é a dele, e o "esperando você" (`vez`) vira o aro coral do selo.
 */
export function pontoRecolhido(timer, { modo, espaco }, estado = null, rotulo = null) {
  const comEspaco = Boolean(espaco) && modo !== 'texto';
  if (!estado) {
    if (!comEspaco && !rotulo) return '<i></i>';
    const dica = esc(rotulo?.dica ?? TEXTOS.dicaPontoEspaco(timer.nome, espaco.nome));
    const estilo = modo === 'cor' ? ` style="--c:${cor(espaco.cor)}"` : '';
    return `<i${estilo} role="img" title="${dica}" aria-label="${dica}"></i>`;
  }
  const dica = esc(rotulo?.dica ?? [estado.dica, comEspaco ? TEXTOS.dicaPontoEspaco(timer.nome, espaco.nome) : ''].filter(Boolean).join('\n'));
  const estilo = comEspaco && modo === 'cor' ? ` style="${varsDaCor('--c', espaco.cor)}"` : '';
  return `<i class="selo${rotulo?.vez ? ' vez' : ''}"${estilo} role="img" title="${dica}" aria-label="${dica}">${icone(estado.icone)}</i>`;
}

/**
 * O nome do espaço na linha da situação (o modo "texto", rodada 24): "Pessoal", na cor do
 * espaço. Vazio fora do modo "texto" ou sem espaço.
 */
export function espacoEmTexto({ modo, espaco }) {
  if (modo !== 'texto' || !espaco) return '';
  return `<span class="sesp" style="--e:${cor(espaco.cor)}">${esc(espaco.nome)}</span>`;
}

/**
 * Os grupos agrupados por espaço, para as listas de timers ("Outro timer…"): `[{ espaco, grupos }]`
 * na ordem dos espaços; sem abas, um só item com `espaco` nulo.
 */
export function gruposPorEspaco(snap) {
  if (!comAbas(snap)) return [{ espaco: null, grupos: snap.grupos }];
  return espacosAtivos(snap)
    .map((e) => ({ espaco: e, grupos: gruposDaAba(snap, e.id) }))
    .filter((x) => x.grupos.length);
}

/**
 * O espaço do contexto de uma sessão (spec 010, as listas de ligar): `{ id, de }`. Com 2 ou mais
 * espaços, o da conta da sessão, se é um espaço não arquivado (`de: 'conta'`); senão, o da aba
 * aberta (`de: 'aba'`); na aba "Todos", ou com um espaço só, nenhum (`{ id: null, de: null }`).
 */
export function espacoDoContexto(snap, sessao) {
  if (!comAbas(snap)) return { id: null, de: null };
  const conta = sessao?.conta_espaco ?? null;
  if (conta !== null && espacosAtivos(snap).some((e) => e.id === conta)) return { id: conta, de: 'conta' };
  const aba = abaAtual(snap);
  return aba !== null ? { id: aba, de: 'aba' } : { id: null, de: null };
}

/**
 * Os grupos por espaço (`gruposPorEspaco`) com o espaço `espacoId` na frente e os outros na ordem
 * de hoje (spec 010, opção B: tudo aberto). Nulo, ou fora da lista: como `gruposPorEspaco`.
 */
export function gruposPorContexto(snap, espacoId) {
  const v = gruposPorEspaco(snap);
  const i = espacoId === null || espacoId === undefined ? -1 : v.findIndex((x) => x.espaco?.id === espacoId);
  return i <= 0 ? v : [v[i], ...v.slice(0, i), ...v.slice(i + 1)];
}
