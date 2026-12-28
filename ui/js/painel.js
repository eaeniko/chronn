// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Janela principal: as quatro visões (Painel, Foco, Cartões, Linha do tempo), trocadas pelo topo.
// O evento "estado-mudou" pede snapshot novo e redesenha a visão; a cada segundo só os números
// andam, e as réguas da linha do tempo são redesenhadas uma vez por minuto.
import { chamar, aoMudar, ouvir } from './api.js';
import { criarEspera, trocarDesenho, esquecerDesenhos } from './espera.js';
import { estadoDoIcone, abrirAtualizar } from './atualizacao.js';
import { curto, relogio, relogioGrande, horaMin, totalDeTimers, totalDoGrupo, dataDoDia, trocarTexto, msDeHoje, desdeTexto, desdeDeAntes, usarTotal, dicaDoTotalDoDia, itensDoMenuZerar, temaResolvido, segueOSistema, REUNIAO } from './formato.js';
import {
  relogioFoco,
  iconeSobre,
  destino,
  msDoTimer,
  chaveGrupo,
  cor,
  usarAtividades,
  usarCorte,
  usarEsperaApp,
  andarAtividades,
  dicaDoTempo,
  htmlDaFaixaDaPergunta,
  saidaDaPergunta,
  destinoDoFocoDaPergunta,
  botaoDaMesmaResposta,
  sempreDoBotao,
  htmlDoMenuZerar,
  esc,
  painelSemSelecao,
  programaDoBotao,
  linhaDoAgora,
  naoContarDaPergunta,
} from './componentes.js';
import { ligarRenomear, depoisDoClique } from './renomear.js';
import { arquivarTimer, arquivarGrupo, apagarTimer, apagarGrupo, usarAbrirArquivados, usarEsquecerGrupo } from './arquivados.js';
import { ligarArrastar, listaDoTimer, listaDoGrupo, mesmaLista, comandoDaOrdem, umPasso, passoDaTecla, criarOrdemPendente } from './arrastar.js';
import { porUso, criarOrdemPorUso, mesmaOrdemDosTimers, ninguemMexendo, aoFicarLivre } from './ordem-uso.js';
import { secaoLinhaDoPainel, visaoLinha, CHAVE_LINHA } from './linha.js';
import {
  abaAtual,
  comAbas,
  gruposDaAba,
  timersDaAba,
  htmlAbas,
  idDaAbaDaJanela,
  abaVizinha,
  listaDoPainel,
  partesDoTotalDaAba,
  dicaDoTotalDaAba,
  totalDoEspaco,
  textoZeradosDaAba,
  topoDaTela,
  htmlDoMenuMais,
  espacoDoBotao,
  abaDoTopo,
  grupoPreEscolhido,
  espacoPreEscolhido,
  htmlDoMenuGrupo,
  htmlDoMenuEspacos,
  htmlDoMenuTimer,
  htmlDoMenuDestinos,
  textoDoMovido,
  htmlDoMenuNovo,
  teclaDoNovo,
} from './espacos.js';
import { visaoCartoes } from './cartoes.js';
import { visaoFoco } from './foco.js';
import {
  novoGrupo,
  novoEspaco,
  editarGrupo,
  grupoParaSalvar,
  novoTimer,
  editarTimer,
  faixa,
  faixaZerado,
  textoDaFaixaZerado,
  textoDaFaixaZeradoAtividade,
  TEXTO_ZERADOS_TODOS,
  ligarSessao,
  ligarATimer,
  editarSessao,
  ajustarHoje,
  aoPerderFoco,
  perguntarAoFechar,
  perguntarAoMinimizar,
  faixaEncerrado,
  quandoLivre,
  dialogoAberto,
  quandoSemDialogo,
  sessaoDeReserva,
  decidirPedido,
  ligarAoExistente,
  TEXTO_PEDIDO_DESCARTADO,
  GRUPO_NOME_MAX,
  ligarProgramaATimer,
} from './editar.js';
import { montarAjustes, atualizarAjustes, esperarGravacoes, ligarAoClaude, faixaDosHooks, faixaDoWsl, ligarDistro, irParaSecao, seguirAtualizacao } from './ajustes.js';
import { inicioSemTimers, semTimers, primeiroUso } from './primeiro-uso.js';
import { abrirExemplo, porTarja } from './exemplo.js';
import { NOME_APP, PERFIL_EXEMPLO, nomearPagina, linhaDoConsole } from './nome.js';
import { vigiarTitulos, trocarTitulo } from './titulos.js';
import { iniciarTour, mostrarFaixaTour, tourAtivo, passosDoTour, htmlDoMenuAjuda, redesenharTour } from './tour.js';
import { DICAS, gatilhos, criarFila, balaoDeDica, fecharDicaAVista } from './dicas.js';
import { TEXTOS, definirIdioma, idiomaDoEstado, idiomaInicial, aplicarTextos, CHAVE_IDIOMA } from './textos.js';
import { htmlDoMenuTelas, rotuloDaTela, proximoNoMenu } from './telas.js';
import { icone, preencherIcones } from './icones.js';

// as dicas longas em linhas curtas (rodada 19)
vigiarTitulos();

const $ = (sel) => document.querySelector(sel);
const CHAVE_FECHADOS = 'worktimer.grupos-fechados';
const CHAVE_TEMA = 'worktimer.tema';
/** O tema escolhido (claro, escuro, sistema): o `<head>` das páginas resolve antes de pintar. */
const CHAVE_TEMA_ESCOLHIDO = 'worktimer.tema-escolhido';
const VISOES = ['painel', 'foco', 'cartoes', 'linha'];

let snap = null;
let selecionado = null;
let visao = null;
/** Visão de onde se abriu os Ajustes (para onde "Voltar" leva). */
let visaoAntes = 'painel';
let primeiroUsoVisto = false;
let relogioId = null;
let minutoDesenhado = null;
let temaNativo;
const fechados = new Set(lerLocal(CHAVE_FECHADOS, []));
const escuroDoWindows = window.matchMedia('(prefers-color-scheme: dark)');

function lerLocal(chave, padrao) {
  try {
    const v = localStorage.getItem(chave);
    return v === null ? padrao : JSON.parse(v);
  } catch {
    return padrao;
  }
}

function gravarLocal(chave, valor) {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
  } catch {
    /* sem armazenamento: só não lembra */
  }
}

// ---- tema ----

// rodada 21: o tema fica em Ajustes → Aparência (Claro, Escuro, Sistema); o botão saiu do topo
function aplicarTema() {
  const escolhido = snap?.config.tema ?? 'sistema';
  const tema = temaResolvido(escolhido, escuroDoWindows.matches);
  document.documentElement.dataset.tema = tema;
  // barra de título nativa acompanha (null = segue o Windows)
  const nativo = segueOSistema(escolhido) ? null : tema === 'claro' ? 'light' : 'dark';
  if (nativo !== temaNativo) {
    temaNativo = nativo;
    window.__TAURI__?.window?.getCurrentWindow().setTheme(nativo).catch(() => {});
  }
  gravarLocal(CHAVE_TEMA, tema);
  gravarLocal(CHAVE_TEMA_ESCOLHIDO, escolhido);
}

escuroDoWindows.addEventListener('change', () => snap && aplicarTema());

// ---- visões ----

/** Com movimento permitido (o "menos movimento" do Windows desligado). */
const comMovimento = () => window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches ?? false;

/**
 * `trocou`: a pessoa trocou de visão (o menu, o ⚙ ou o Voltar dos Ajustes): a visão nova entra com
 * fade (spec 025, US 025.7). A primeira pintura, o redesenho de 1 s e o por evento não passam `true`.
 */
function mostrarVisao(trocou = false) {
  // spec 025 (D36): o esqueleto da primeira pintura some no primeiro desenho, em qualquer visão
  $('#esqueleto')?.remove();
  $('#bt-ajustes').classList.toggle('on', visao === 'ajustes');
  // spec 025: nos Ajustes, o topo é uma linha só (o Voltar, o título e o "Salvo"; o ? e o ⚙)
  $('.top').classList.toggle('nos-ajustes', visao === 'ajustes');
  // o cabeçalho segue a tela (as abas só nas telas com abas; o escopo do topo)
  desenharTopoDaAba();
  // rodada 22: as telas num menu; o botão diz a tela de agora
  trocarTexto($('#bt-telas .tn'), rotuloDaTela(visao));
  for (const el of document.querySelectorAll('.vis')) {
    const on = el.dataset.v === visao;
    el.hidden = !on;
    el.classList.remove('entra');
    if (on && trocou) el.classList.add('entra');
    // a visão escondida fica vazia: os números que andam são procurados só na que aparece
    if (!on && el.dataset.v !== 'painel') el.innerHTML = '';
  }
  if (visao !== 'painel') for (const id of ['#grupos', '#linha', '#foco']) $(id).innerHTML = '';
}

/** Ajustes ocupam o corpo como uma visão, mas não ficam salvos como a última escolhida. */
/**
 * `secao`: a seção dos Ajustes a mostrar (o "Sobre o …" da bandeja pede "sobre"; rodada 18), já
 * marcada na navegação, como no clique (spec 025, D24).
 */
function abrirAjustes(secao = null) {
  const irPara = () => secao && irParaSecao(secao);
  if (!snap) return;
  if (visao === 'ajustes') return irPara();
  // a dica à vista fecha ao ir para os Ajustes (sem contar como vista: volta depois)
  fecharDicaAVista();
  visaoAntes = visao ?? 'painel';
  visao = 'ajustes';
  mostrarVisao(true);
  montarAjustes($('#v-ajustes'), { lerSnap }).then(irPara);
}

async function trocarVisao(v) {
  if (!VISOES.includes(v) || v === visao) return;
  // a dica à vista fecha ao trocar de tela (sem contar como vista: volta depois)
  fecharDicaAVista();
  visao = v;
  // spec 040: em "Usados por último", a ordem nova entra ao trocar de tela
  if (snap) snap = ordemPorUso.refazer(snap);
  mostrarVisao(true);
  desenhar();
  if (snap && snap.config.visao !== v) {
    snap.config = { ...snap.config, visao: v };
    await agir('salvar_config', { config: snap.config });
  }
}

// ---- dados ----

const todosTimers = () => (snap ? snap.grupos.flatMap((g) => g.timers) : []);
const grupoDe = (timer) => snap.grupos.find((g) => g.timers.includes(timer)) ?? null;
const lerSnap = () => snap;
/** "Usados por último" (spec 040): a ordem dos timers na tela, parada enquanto alguém mexe na janela. */
const ordemPorUso = criarOrdemPorUso(() => ninguemMexendo(document));
// a régua conta as horas desde a meia-noite, mesmo com o corte do dia depois dela
const meiaNoite = () => snap.dia_inicio - snap.config.corte_min * 60_000;

/** As telas com as abas de espaço (rodada 20). */
const TELAS_COM_ABAS = ['painel', 'cartoes', 'linha'];

/** A aba de espaço desta tela (nulo: "Todos", e sempre nas telas sem abas). */
const abaDaTela = () => (snap && TELAS_COM_ABAS.includes(visao) ? abaAtual(snap) : null);

/** O timer do painel: o escolhido, se está na aba; senão, o primeiro rodando ou o primeiro da aba. */
function timerSelecionado() {
  const ts = snap ? timersDaAba(snap, abaDaTela()) : [];
  return ts.find((t) => t.id === selecionado) ?? ts.find((t) => t.rodando) ?? ts[0] ?? null;
}

async function agir(nome, args) {
  try {
    return await chamar(nome, args);
  } catch (e) {
    avisar(typeof e === 'string' ? e : TEXTOS.naoDeuCerto);
    console.error(`worktimer: ${nome} falhou`, e);
    return null;
  }
}

let avisoId = null;
function avisar(texto) {
  const el = $('#aviso');
  el.textContent = texto;
  el.hidden = false;
  clearTimeout(avisoId);
  avisoId = setTimeout(() => (el.hidden = true), 4000);
}

// ---- foco do teclado e rolagem entre desenhos ----

/** Identidade de um elemento que sobrevive ao redesenho (play e pausar contam igual). */
function chaveDoFoco(el) {
  if (!(el instanceof HTMLElement) || !(el.dataset.acao || el.dataset.timer)) return null;
  const d = el.dataset;
  const acao =
    d.acao === 'pausar'
      ? 'play'
      : d.acao === 'parar-reuniao'
        ? 'reuniao'
        : d.acao === 'pausar-atividade'
          ? 'play-atividade'
          : (d.acao ?? '');
  return [acao, d.timer ?? '', d.grupo ?? '', d.sessao ?? '', d.atividade ?? '', el.classList[0] ?? ''].join('|');
}

function focarPelaChave(chave) {
  if (!chave) return;
  for (const el of document.querySelectorAll('.corpo [data-acao], .corpo [data-timer][tabindex]')) {
    if (chaveDoFoco(el) === chave) {
      el.focus({ preventScroll: true });
      return;
    }
  }
}

aoPerderFoco((antigo) => focarPelaChave(chaveDoFoco(antigo)));

/** Redesenha `fn()` guardando o foco do teclado e a rolagem das listas. */
function preservando(fn) {
  guardarRenomear();
  const ativo = document.activeElement;
  const chave = ativo?.closest('.corpo') ? chaveDoFoco(ativo) : null;
  const rolagem = {};
  for (const el of document.querySelectorAll('.corpo [data-rolagem]')) rolagem[el.dataset.rolagem] = el.scrollTop;
  fn();
  for (const el of document.querySelectorAll('.corpo [data-rolagem]')) el.scrollTop = rolagem[el.dataset.rolagem] ?? 0;
  if (chave && !document.contains(ativo)) focarPelaChave(chave);
  campoDeRenomear();
}

// ---- a ordem dos timers e dos grupos (spec 040, US 040.3) ----

const ordemPendente = criarOrdemPendente();

/**
 * Põe a `lista` na ordem de `ids`: na tela na hora e, com `gravar()` (uma promessa; nula: o núcleo
 * recusou, e o `agir` já avisou), no banco. Recusada, a tela volta à de antes. Devolve o de `gravar`.
 */
async function comAOrdemNaTela(lista, ids, gravar) {
  const [meu, novo] = ordemPendente.comecar(snap, lista, ids);
  snap = novo;
  desenhar();
  const r = await gravar();
  const fica = ordemPendente.acabou(meu, r !== null, snap);
  if (fica !== snap) {
    snap = fica;
    desenhar();
  }
  return r;
}

const gravarOrdem = (lista, ids) => comAOrdemNaTela(lista, ids, () => agir(...comandoDaOrdem(lista, ids)));

const arrastar = ligarArrastar({
  lista: $('#grupos'),
  lerSnap,
  aoSoltar(lista, id, ids) {
    // em outro grupo do espaço (G1): o timer muda de grupo, no lugar do traço, com o "Desfazer"
    if (lista.tipo === 'timer' && !mesmaLista(lista, listaDoTimer(snap, id))) moverTimer(todosTimers().find((t) => t.id === id), lista.grupoId, lista.espacoId, ids);
    else gravarOrdem(lista, ids);
  },
  aoAcabar() {
    // as faixas do topo também esperaram: elas empurram a lista
    mostrarFaixaHooks();
    mostrarFaixaWsl();
    desenhar();
  },
});

/** "Subir" e "Descer" (o ⋯, Alt+↑ e Alt+↓): um lugar, com o anúncio do lugar novo. */
async function moverUm(tipo, id, passo) {
  if (tipo === 'timer' && porUso(snap)) return;
  const listaDeAgora = () => (tipo === 'timer' ? listaDoTimer(snap, id) : listaDoGrupo(snap, id));
  const lista = listaDeAgora();
  const ids = lista && umPasso(lista.ids, id, passo);
  if (!ids) return;
  const nome = (tipo === 'timer' ? todosTimers() : snap.grupos).find((x) => x.id === id)?.nome ?? '';
  const dizer = (v) => {
    if (v?.includes(id)) $('#anuncio').textContent = TEXTOS.lugarNaLista(nome, v.indexOf(id) + 1, v.length);
  };
  const gravacao = gravarOrdem(lista, ids);
  dizer(ids);
  // a linha (ou o cabeçalho) que andou não some atrás da borda da lista
  const sel = tipo === 'timer' ? `#grupos .kl[data-timer="${id}"]` : `#grupos .ge[data-grupo="${id}"]`;
  document.querySelector(sel)?.scrollIntoView({ block: 'nearest' });
  // recusada, o leitor de tela ouve o lugar que ficou
  if ((await gravacao) === null) dizer(listaDeAgora()?.ids);
}

/** O lugar na lista, para o ⋯ (só no Painel; o do timer, só em "A minha"): `{ i, n }`, ou nulo. */
function lugarNoPainel(lista, id) {
  return visao === 'painel' && lista && !(lista.tipo === 'timer' && porUso(snap)) ? { i: lista.ids.indexOf(id), n: lista.ids.length } : null;
}

/** O ⋯ → "Subir" ou "Descer": o foco volta ao ⋯, para mover mais uma vez. */
function moverPeloMenu(tipo, id, qual) {
  moverUm(tipo, id, qual === 'subir' ? -1 : 1);
  document.querySelector(`#grupos [data-acao="menu-${tipo}"][data-${tipo}="${id}"]`)?.focus({ preventScroll: true });
}

/** Alt+↑ e Alt+↓ numa linha ou num cabeçalho de grupo do Painel; diz se a tecla foi usada. */
function teclaDaOrdem(ev) {
  const passo = passoDaTecla(ev);
  if (!passo || !snap || arrastar.ativo()) return false;
  const linha = ev.target.closest?.('#grupos .kl[data-timer]');
  const grupo = linha ? null : ev.target.closest?.('#grupos .gh')?.querySelector('.ge');
  if ((!linha && !grupo) || (linha && porUso(snap))) return false;
  ev.preventDefault();
  moverUm(linha ? 'timer' : 'grupo', Number(linha ? linha.dataset.timer : grupo.dataset.grupo), passo);
  return true;
}

// ---- renomear o grupo no lugar (rodada 24) ----

/**
 * O grupo sendo renomeado pelo ⋯ → Renomear: `{ grupoId, original, valor, ini, fim, foco }`, ou
 * nulo. Fica aqui (e não no campo) porque um redesenho troca o HTML do cabeçalho: o campo volta
 * com o texto, a seleção e o foco de antes.
 */
let renomeando = null;

function renomearGrupo(grupoId) {
  const g = snap?.grupos.find((x) => x.id === grupoId);
  if (!g) return;
  renomeando = { grupoId, original: g.nome, valor: g.nome, ini: 0, fim: g.nome.length, foco: true };
  campoDeRenomear();
}

/** Antes de redesenhar: o texto, a seleção e o foco do campo de agora. */
function guardarRenomear() {
  const c = renomeando && document.querySelector('input.g-ren');
  if (!c) return;
  Object.assign(renomeando, { valor: c.value, ini: c.selectionStart ?? 0, fim: c.selectionEnd ?? 0, foco: document.activeElement === c });
}

/**
 * O campo no cabeçalho do grupo, no lugar do botão que abre e fecha o grupo (um campo dentro de um
 * botão não recebe as teclas). Chamado ao começar e depois de cada redesenho.
 */
function campoDeRenomear() {
  const r = renomeando;
  if (!r) return;
  const gh = document.querySelector(`.corpo [data-acao="menu-grupo"][data-grupo="${r.grupoId}"]`)?.closest('.gh');
  const gd = gh?.querySelector('.gd');
  if (!gd || gh.querySelector('input.g-ren')) return;
  const caixa = document.createElement('span');
  caixa.className = 'gd gd-ren';
  // a seta do grupo fica (o ícone dela, spec 017), no lugar de sempre, e o quadradinho do espaço
  // (o Painel em "Todos", spec 025)
  caixa.innerHTML = `${gd.querySelector('.fd')?.outerHTML ?? ''}${gd.querySelector('.qd')?.outerHTML ?? ''}<input class="g-ren" type="text" maxlength="${GRUPO_NOME_MAX}" spellcheck="false" autocomplete="off" aria-label="${esc(TEXTOS.renomearGrupoRotulo(r.original))}">`;
  const campo = caixa.querySelector('input');
  campo.value = r.valor;
  gd.replaceWith(caixa);
  Object.assign(r, { caixa, cabecalho: gd });
  ligarRenomear(campo, r.original, (nome, comTeclado) => terminarRenomear(r, nome, comTeclado));
  if (r.foco) {
    campo.focus({ preventScroll: true });
    campo.setSelectionRange(r.ini, r.fim);
  }
}

/** O instante do último `mousedown` na página: o `blur` do campo veio de um clique? */
let ultimoMousedown = -Infinity;
document.addEventListener('mousedown', () => (ultimoMousedown = performance.now()), true);

/**
 * Enter, Esc ou o foco saindo: grava o nome novo (se houver) e o cabeçalho volta. Na hora, só o
 * cabeçalho volta (com o nome novo); a gravação e o redesenho esperam o clique que tirou o foco
 * terminar (revisão da rodada 24): redesenhar no `mousedown` tiraria da página o ▶ ou o cartão
 * clicado, e o clique se perderia.
 */
async function terminarRenomear(r, nome, comTeclado) {
  if (renomeando !== r) return;
  renomeando = null;
  if (r.caixa?.isConnected) {
    if (nome) {
      const b = r.cabecalho.querySelector('b');
      if (b) b.textContent = nome;
    }
    r.caixa.replaceWith(r.cabecalho);
  }
  if (!comTeclado) await depoisDoClique(document, ultimoMousedown);
  const g = snap?.grupos.find((x) => x.id === r.grupoId);
  if (nome && g) await agir('editar_grupo', { grupo: grupoParaSalvar({ ...g, nome }) });
  // o cabeçalho foi trocado à mão: sem isto, o nome recusado pelo núcleo ficaria à vista
  esquecerDesenhos();
  // depois da gravação, o mouse já pode estar apertado noutro botão (D51); com o teclado, o foco
  // volta logo abaixo e precisa do desenho pronto
  if (comTeclado) desenhar();
  else espera.pedir();
  if (comTeclado) document.querySelector(`.corpo [data-acao="menu-grupo"][data-grupo="${r.grupoId}"]`)?.focus();
}

// ---- desenho ----

/**
 * As perguntas do núcleo (sessão nova, volta da inatividade, app fechado) também na janela
 * principal, numa faixa sob o topo: com o dock escondido ("Só quando houver uma pergunta") nada se
 * perde, e responder aqui ou no dock resolve as duas (rodada 12). Uma por vez, como no dock.
 */
let perguntaSaindo = null;
function desenharPerguntas() {
  const el = $('#perguntas');
  if (!el) return;
  const [p, ...resto] = snap.perguntas ?? [];
  // spec 025: numa linha, com o sino no começo
  const html = p ? htmlDaFaixaDaPergunta(p, resto.length) : '';
  if (el.dataset.html !== html) {
    // spec 025 (US 025.7): a única pergunta que sai some com fade de 150 ms (só visual: a resposta já
    // valeu); a seguinte entra na hora. O foco que estava na pergunta não cai no body.
    const acao = saidaDaPergunta(el.dataset.html, html, comMovimento());
    const sai = acao === 'sai';
    const tinhaFoco = el.contains(document.activeElement);
    const focado = tinhaFoco ? { ...document.activeElement.dataset } : null;
    clearTimeout(perguntaSaindo);
    el.classList.remove('saindo');
    el.inert = false;
    el.removeAttribute('aria-hidden');
    el.dataset.html = html;
    if (sai) {
      // a que sai não recebe tecla nem o leitor de tela durante o fade
      el.inert = true;
      el.setAttribute('aria-hidden', 'true');
      el.classList.add('saindo');
      perguntaSaindo = setTimeout(() => {
        el.classList.remove('saindo');
        el.inert = false;
        el.removeAttribute('aria-hidden');
        el.innerHTML = '';
        el.hidden = true;
      }, 150);
    } else {
      el.innerHTML = html;
      // com o foco na faixa, o leitor de tela diz qual é a pergunta
      el.querySelector('.pg-txt')?.setAttribute('id', 'pergunta-texto');
    }
    if (tinhaFoco) {
      const destino = destinoDoFocoDaPergunta(acao, html, visao === 'ajustes');
      const botoes = [...el.querySelectorAll('.o button')];
      const mesmo = botoes[botaoDaMesmaResposta(focado, botoes.map((b) => b.dataset))];
      (destino === 'pergunta' ? (mesmo ?? el) : $(destino === 'voltar' ? '#bt-voltar' : '#bt-telas'))?.focus({ preventScroll: true });
    }
  }
  el.hidden = !p && !el.classList.contains('saindo');
}

/**
 * O "agora" do dock também na janela principal (spec 016, 24/12): o programa ou o site em foco que
 * não conta, no vão da linha 1 do topo, em todas as telas menos os Ajustes (pelo CSS). Com esta
 * janela em foco, é a última de fora (o motor decide). O "Ligar" abre a lista aqui mesmo.
 */
function desenharAgora() {
  const el = $('#agora');
  if (!el) return;
  const html = linhaDoAgora(snap.foco_agora);
  if (el.dataset.html === html) return;
  const tinhaFoco = el.contains(document.activeElement);
  el.dataset.html = html;
  el.innerHTML = html;
  el.hidden = !html;
  // com a linha, o topo tem menos lugar para o "+ 1h 20min em Lazer" (spec 016, US 016.5)
  ajustarFora();
  // o foco que estava no "Ligar" não cai no body
  if (tinhaFoco) (el.querySelector('button') ?? $('#bt-telas'))?.focus({ preventScroll: true });
}

/** O desenho pedido pelo núcleo ou pelo relógio: espera o soltar do mouse (D51). */
const espera = criarEspera({ desenhar });

function desenhar() {
  if (!snap || !visao) return;
  // spec 040: nada se redesenha (nem a faixa da pergunta, que empurraria a lista) debaixo do que está
  // sendo arrastado, por mais que dure; ao soltar, sim
  if (arrastar.ativo()) {
    if (visao === 'painel') return;
    arrastar.cancelar();
  }
  desenharPerguntas();
  desenharAgora();
  if (visao === 'ajustes') {
    $('#data').textContent = dataDoDia(snap.dia);
    // o topo dos Ajustes vale para a aba lembrada (revisão da rodada 20)
    desenharTopoDaAba();
    atualizarAjustes(snap);
    andar();
    return;
  }
  const agora = Date.now();
  const atual = timerSelecionado();
  selecionado = atual?.id ?? null;
  $('#data').textContent = dataDoDia(snap.dia);

  preservando(() => {
    if (visao === 'painel') desenharPainel(atual, agora);
    else if (visao === 'cartoes') trocarDesenho($('#v-cartoes'), visaoCartoes(snap, agora, fechados, selecionado, abaDaTela()));
    else if (visao === 'foco') desenharFoco(atual, agora);
    else trocarDesenho($('#v-linha'), visaoLinha(snap, meiaNoite(), agora, abaDaTela()));
  });
  desenharTopoDaAba();
  minutoDesenhado = Math.floor(agora / 60_000);
  // o botão redesenhado com o menu dele aberto segue marcado (revisão da rodada 19)
  if (menuAberto) marcarExpandido(menuAberto.dono, true);
  andar();
}

/**
 * A linha de baixo do topo segue a aba (rodada 20): "N rodando", o "Pausar tudo (Pessoal)" e as
 * abas dos espaços. O "Zerar todos" mora no menu ⋯ (spec 025), montado ao abrir do mesmo
 * `topoDaTela`.
 */
function desenharTopoDaAba() {
  if (!snap || !$('#abas')) return;
  const topo = topoDaTela(snap, visao);
  // rodada 21: "N rodando" e "Pausar tudo" moram na linha de baixo do cabeçalho, com o escopo da
  // mesma aba
  const rodando = timersDaAba(snap, topo.espaco).filter((t) => t.rodando).length;
  const n = $('#rodando');
  const pa = $('#bt-pausar-tudo');
  n.hidden = pa.hidden = rodando === 0;
  // compacto, fica só o número (com a dica)
  trocarTexto(n.querySelector('.rn'), String(rodando));
  trocarTexto(n.querySelector('.rt'), TEXTOS.rodandoRotulo);
  trocarTitulo(n, TEXTOS.rodando(rodando));
  pa.dataset.espaco = topo.espaco ?? '';
  trocarTexto(pa.querySelector('.rot'), topo.pausar);
  trocarTitulo(pa, topo.pausar);
  // as abas dos espaços, depois da navegação (só nas telas com abas e com 2 ou mais espaços), no
  // padrão de abas da WAI-ARIA, com o total de cada espaço (spec 025). O HTML só é trocado quando
  // muda o que não é número (a `chave`, sem os totais, que andam pelo andar()); trocado, o foco
  // volta à mesma aba
  const opcoes = { idDaAba: idDaAbaDaJanela, painel: `v-${visao}` };
  const chave = TELAS_COM_ABAS.includes(visao) ? htmlAbas(snap, abaDaTela(), opcoes) : '';
  const box = $('#abas');
  if (box.dataset.html !== chave) {
    const foco = box.contains(document.activeElement) ? document.activeElement.dataset.espaco : undefined;
    box.dataset.html = chave;
    box.innerHTML = chave && htmlAbas(snap, abaDaTela(), { ...opcoes, total: { agora: Date.now() } });
    if (foco !== undefined) box.querySelector(`[data-acao="aba"][data-espaco="${foco}"]`)?.focus();
  }
  $('#abas-sep').hidden = !chave;
  // a visão à vista é o painel das abas (o aria-controls da escolhida)
  for (const el of document.querySelectorAll('.vis')) {
    if (chave && el.dataset.v === visao) {
      el.setAttribute('role', 'tabpanel');
      el.setAttribute('aria-labelledby', idDaAbaDaJanela(abaDaTela()));
    } else {
      el.removeAttribute('role');
      el.removeAttribute('aria-labelledby');
    }
  }
  ajustarCabecalho();
}

/** A aba escolhida (pelo clique ou pelas setas) fica na config; o desenho segue na hora. */
async function escolherAba(id) {
  if (!snap || id === abaDaTela()) return;
  arrastar.cancelar();
  snap.config = { ...snap.config, espaco_aba: id };
  snap = ordemPorUso.refazer(snap);
  desenhar();
  await agir('salvar_config', { config: snap.config });
}

/**
 * Sem lugar no cabeçalho (rodada 22; spec 025). Linha 2, em etapas, antes de quebrar: primeiro as
 * ações viram ícones (com o texto na dica); se ainda não couber, os totais dos espaços saem das
 * abas (o total fica na dica de cada uma); só então a linha quebra. Na linha 1, o "+ Novo" mantém o
 * texto sempre (o "Lançar o dia", que encolhia antes, saiu na spec 011), e quem encolhe é o
 * "+ 1h 20min em Lazer" (`ajustarFora`).
 */
function ajustarCabecalho() {
  ajustarFora();
  const top = $('.top');
  const telas = $('.top-l2 .telas');
  const acoes = $('.top-l2 .acoes');
  if (!top || !telas || !acoes) return;
  top.classList.remove('compacta', 'sem-totais');
  const quebrou = () => acoes.offsetTop > telas.offsetTop + 4;
  if (quebrou()) top.classList.add('compacta');
  if (quebrou()) top.classList.add('sem-totais');
}
window.addEventListener('resize', ajustarCabecalho);

/**
 * O tempo dos espaços fora do total, no topo (US 016.5): sai quando nem o tempo dele cabe (o texto
 * quebrou para a linha escondida), e a data e o real encostam na direita. Ele segue na dica.
 */
function ajustarFora() {
  const fora = $('#total-fora');
  if (!fora || fora.hidden) return;
  fora.classList.remove('sem-lugar');
  if (fora.firstElementChild.offsetTop > fora.offsetTop + 4) fora.classList.add('sem-lugar');
}

/**
 * O Painel (spec 025, US 025.2): a coluna da esquerda em duas partes, a lista, que rola sozinha, e
 * embaixo, fora da rolagem dela, a linha do tempo; à direita, o painel do timer (sem timer escolhido,
 * o "Escolha um timer"; sem timer na aba, nada: D37).
 */
function desenharPainel(atual, agora) {
  const a = abaDaTela();
  const grupos = gruposDaAba(snap, a);
  trocarDesenho($('#grupos'), listaDoPainel(snap, a, agora, fechados, selecionado));
  const foco = $('#foco');
  if (atual) {
    const g = grupoDe(atual);
    trocarDesenho(foco, relogioFoco(atual, agora, g) + destino(atual, g));
    foco.style.setProperty('--c', cor(atual.cor));
    foco.style.setProperty('--c-sobre', iconeSobre(atual.cor));
  } else {
    trocarDesenho(foco, painelSemSelecao(grupos));
  }
  trocarDesenho($('#linha'), linhaDoPainel(grupos, agora));
}

/**
 * A linha do tempo embaixo da lista do Painel (rodada 21; presa embaixo desde a spec 025):
 * recolhível, e desligável em Ajustes → Painel.
 */
const linhaDoPainel = (grupos, agora) =>
  secaoLinhaDoPainel(grupos, meiaNoite(), agora, { mostrar: snap.config.painel_linha !== false, aberta: !fechados.has(CHAVE_LINHA) });

function desenharFoco(atual, agora) {
  trocarDesenho($('#v-foco'), visaoFoco(snap, agora, fechados, atual, atual ? grupoDe(atual) : null, meiaNoite()));
}

/** Uma vez por minuto: as réguas e o que mostra minutos (blocos abertos crescem). */
function desenharMinuto(agora) {
  preservando(() => {
    if (visao === 'painel') trocarDesenho($('#linha'), linhaDoPainel(gruposDaAba(snap, abaDaTela()), agora));
    else if (visao === 'linha') trocarDesenho($('#v-linha'), visaoLinha(snap, meiaNoite(), agora, abaDaTela()));
    else if (visao === 'foco') desenharFoco(timerSelecionado(), agora);
    else if (visao === 'cartoes') trocarDesenho($('#v-cartoes'), visaoCartoes(snap, agora, fechados, selecionado, abaDaTela()));
  });
}

/** A cada segundo: só os textos dos números, e só os que mudaram (nada de refazer o HTML). */
function andar() {
  if (!snap) return;
  const agora = Date.now();
  const minuto = Math.floor(agora / 60_000);
  // com o mouse apertado (ou arrastando, spec 040), a volta do minuto fica para o segundo seguinte (D51)
  if (minuto !== minutoDesenhado && !espera.apertado() && !arrastar.ativo()) {
    minutoDesenhado = minuto;
    desenharMinuto(agora);
  }
  const ts = todosTimers();
  // o total do dia é o da aba (rodada 20), pela escolha dos Ajustes (spec 003); de onde vem o
  // número, a soma e o real, o geral e o de cada espaço na dica
  const partes = partesDoTotalDaAba(snap, abaDoTopo(snap, visao), agora);
  const dicaTotal = dicaDoTotalDaAba(snap, abaDoTopo(snap, visao), agora);
  // o total mudou de largura: o cabeçalho confere de novo se cabe (rodada 22)
  const antes = $('#total-dia').textContent + $('#total-sub').textContent;
  // o topo: o número grande e, pequeno ao lado, o real ou o que ele é (spec 003); o Foco, inteiro
  trocarTexto($('#total-dia'), partes.grande);
  trocarTexto($('#total-sub'), partes.pequeno);
  // e o tempo dos espaços fora do total (spec 016, US 016.5), que encolhe até o começo do nome
  const fora = $('#total-fora');
  const foraTexto = partes.fora.texto ? `· ${partes.fora.texto}` : '';
  if (fora.textContent !== foraTexto) {
    const outraLargura = fora.textContent.length !== foraTexto.length;
    fora.hidden = !foraTexto;
    fora.firstElementChild.textContent = foraTexto;
    fora.style.setProperty('--ate', `${partes.fora.minimo}ch`);
    if (outraLargura) ajustarFora();
  }
  // revisão da parte A1: o real fica ao lado da data, depois do "· " dele; os rótulos ganham o mesmo
  // separador pelo CSS
  $('#total-sub').classList.toggle('rotulo', [TEXTOS.rotuloReal, TEXTOS.rotuloALancar].includes(partes.pequeno));
  for (const el of [$('#total-dia'), $('#total-sub'), fora]) trocarTitulo(el, dicaTotal);
  for (const el of document.querySelectorAll('[data-total-dia]')) {
    trocarTexto(el, partes.texto);
    trocarTitulo(el, dicaTotal);
  }
  // spec 025: o total de cada espaço nas abas do topo (o mesmo número grande com ele escolhido),
  // com a dica na aba; só os textos, sem redesenhar as abas
  const espacosAntes = $('#abas').textContent.length;
  for (const el of document.querySelectorAll('[data-total-aba]')) {
    const { texto, dica } = totalDoEspaco(snap, Number(el.dataset.totalAba), agora);
    trocarTexto(el, texto);
    trocarTitulo(el.closest('[data-acao="aba"]'), dica);
  }
  const larguraDosEspacos = $('#abas').textContent.length;
  if (antes.length !== (partes.grande + partes.pequeno).length || larguraDosEspacos !== espacosAntes) ajustarCabecalho();
  for (const t of ts) {
    // o número do timer (o acumulado desde o zerar), com "desde …" na dica
    const ms = msDoTimer(t, agora);
    const dica = dicaDoTempo(t, agora);
    for (const el of document.querySelectorAll(`[data-tempo="${t.id}"]`)) {
      trocarTexto(el, relogio(ms));
      if (dica) trocarTitulo(el, dica);
    }
    for (const el of document.querySelectorAll(`[data-desde="${t.id}"]`)) trocarTexto(el, desdeTexto(t.zerado_em, agora, snap.config.corte_min));
    // US 003.3: o "desde ontem" do cartão, só com dias de antes no número
    for (const el of document.querySelectorAll(`[data-desde-k="${t.id}"]`)) trocarTexto(el, desdeDeAntes(t, agora, snap.config.corte_min));
    // a linha do tempo é do dia
    for (const el of document.querySelectorAll(`[data-hm-hoje="${t.id}"]`)) trocarTexto(el, horaMin(msDeHoje(t, agora)));
  }
  for (const g of snap.grupos) {
    // a soma dos timers do grupo; o tempo real (a união) do mesmo período na dica
    const { texto, dica } = totalDoGrupo(g.timers, agora, g.real_antes_ms ?? 0);
    for (const el of document.querySelectorAll(`[data-total-grupo="${chaveGrupo(g)}"]`)) {
      trocarTexto(el, texto);
      trocarTitulo(el, dica);
    }
  }
  // o cabeçalho de cada espaço em "Todos": a soma dos timers dele, com o tempo real na dica
  for (const e of snap.espacos ?? []) {
    const els = document.querySelectorAll(`[data-total-espaco="${e.id}"]`);
    if (!els.length) continue;
    const { texto, dica } = totalDoGrupo(timersDaAba(snap, e.id), agora, e.real_antes_ms ?? 0);
    for (const el of els) {
      trocarTexto(el, texto);
      trocarTitulo(el, dica);
    }
  }
  // os tempos por atividade (as linhas do painel do timer e a etiqueta da reunião nos cartões)
  andarAtividades(document, ts, agora);
  const atual = ts.find((t) => t.id === selecionado);
  const clk = atual && document.querySelector(`[data-relogio="${atual.id}"]`);
  if (clk) {
    const { hm, s } = relogioGrande(msDoTimer(atual, agora));
    // o relógio grande é "H:MM" (texto) + "<span>:SS</span>": troca só os dois textos
    const seg = clk.querySelector('span');
    if (seg && clk.firstChild?.nodeType === Node.TEXT_NODE) {
      if (clk.firstChild.nodeValue !== hm) clk.firstChild.nodeValue = hm;
      trocarTexto(seg, `:${s}`);
    } else {
      clk.innerHTML = `${hm}<span>:${s}</span>`;
    }
  }
}

function ligarRelogio() {
  clearInterval(relogioId);
  relogioId = document.hidden ? null : setInterval(andar, 1000);
  if (!document.hidden) andar();
}

// ---- cliques ----

function selecionar(id) {
  selecionado = id;
  desenhar();
}

async function aoClicar(ev) {
  if (ev.target.closest('.dlg-fundo, .faixa')) return;
  // a alça de um grupo cobre a beirada do botão que o abre e fecha: o clique nela é o dele
  const daAlca = ev.target.closest('.alca[data-alca="grupo"]')?.parentElement.querySelector('[data-acao="dobrar"]');
  const alvo = daAlca ?? ev.target.closest('[data-acao], .corpo [data-timer][tabindex]');
  if (!alvo || !snap) return;
  const acao = alvo.dataset.acao;
  const id = Number(alvo.dataset.timer);
  const grupoId = alvo.dataset.grupo === '' || alvo.dataset.grupo === undefined ? null : Number(alvo.dataset.grupo);
  switch (acao) {
    case 'telas-menu':
      alternarMenuTelas(alvo);
      break;
    case 'play':
      selecionado = id;
      await agir('play', { timer_id: id });
      break;
    case 'pausar':
      await agir('pausar', { timer_id: id });
      break;
    case 'reuniao':
      selecionado = id;
      await agir('play_atividade', { timer_id: id, atividade_id: REUNIAO });
      break;
    case 'parar-reuniao':
      await agir('parar_atividade', { timer_id: id, atividade_id: REUNIAO });
      break;
    // as linhas por atividade do painel do timer: ▶/⏸ e ✎ ("Ajustar hoje" já nela)
    case 'play-atividade':
      selecionado = id;
      await agir('play_atividade', { timer_id: id, atividade_id: Number(alvo.dataset.atividade) });
      break;
    case 'pausar-atividade':
      await agir('pausar_atividade', { timer_id: id, atividade_id: Number(alvo.dataset.atividade) });
      break;
    case 'ajustar-atividade':
      ajustarHoje(snap, id, Number(alvo.dataset.atividade));
      break;
    case 'encerrar': {
      const nome = snap.grupos.flatMap((g) => g.timers).find((t) => t.id === id)?.nome;
      if (await agir('encerrar', { timer_id: id })) faixaEncerrado(id, nome);
      break;
    }
    // "Pausar tudo" vale para a aba (rodada 20; em "Todos", para tudo)
    case 'pausar-tudo':
      // o escopo é o do botão (o mesmo do texto dele)
      await agir('pausar_tudo', { espaco_id: espacoDoBotao(alvo) });
      break;
    // as abas de espaço: a escolhida fica na config
    case 'aba':
      escolherAba(espacoDoBotao(alvo));
      break;
    // spec 025: o ⋯ do fim da linha de baixo do topo, com o "Zerar todos"
    case 'mais-topo':
      alternarMenuMais(alvo);
      break;
    // os ⋯ do grupo e do timer (rodada 21)
    case 'menu-grupo':
      alternarMenuGrupo(alvo, grupoId);
      break;
    case 'menu-timer':
      alternarMenuTimer(alvo, id);
      break;
    // o "+ Novo" do topo: o menu com Timer, Grupo e Espaço
    case 'novo-menu':
      alternarMenuNovo(alvo);
      break;
    case 'selecionar':
      selecionar(id);
      break;
    case 'dobrar': {
      const k = alvo.dataset.grupo;
      if (fechados.has(k)) fechados.delete(k);
      else fechados.add(k);
      gravarLocal(CHAVE_FECHADOS, [...fechados]);
      desenhar();
      break;
    }
    case 'desligar':
      await agir('desligar_sessao', { sessao_id: alvo.dataset.sessao });
      break;
    case 'editar-sessao':
      editarSessao(lerSnap, Number(alvo.dataset.timer), alvo.dataset.sessao);
      break;
    // ↺: só grava o instante do zerar (nada é apagado), sem diálogo; a faixa tem o "Desfazer".
    // Com mais de uma atividade com tempo, abre o menu "O timer todo" / "Só <atividade>" (rodada 19).
    case 'zerar': {
      const timer = snap.grupos.flatMap((g) => g.timers).find((t) => t.id === id);
      const itens = timer ? itensDoMenuZerar(timer, snap.atividades, Date.now()) : [];
      if (itens.length) alternarMenuZerar(alvo, timer, itens);
      else await zerarTimer(id);
      break;
    }
    // o ↺ pequeno de uma linha de atividade do painel do timer (rodada 19)
    case 'zerar-atividade':
      await zerarAtividade(id, Number(alvo.dataset.atividade));
      break;
    case 'editar':
      editarTimer(snap, id);
      break;
    case 'editar-grupo':
      editarGrupo(snap, grupoId);
      break;
    // as perguntas na janela principal: a resposta vai ao núcleo, como no dock
    case 'responder':
      await agir('responder', { pergunta_id: Number(alvo.dataset.pergunta), valor: alvo.dataset.valor });
      break;
    case 'outro': {
      // a de sessão nova (opção A): o "Sempre que for na pasta" vem desmarcado, como no dock
      const sempre = sempreDoBotao(alvo.dataset);
      await ligarATimer(lerSnap, alvo.dataset.sessao, (sessaoId, nome) => agir('pedir_novo_timer', { sessao_id: sessaoId, nome, ...sempre }), {}, sempre);
      break;
    }
    // spec 016: a pergunta do programa ou do site novo (na faixa daqui): a lista de timers e o
    // "Novo timer" abrem aqui mesmo, e a faixa do "Não contar" também
    case 'ligar-programa':
    case 'novo-timer-programa':
      await ligarProgramaATimer(lerSnap, programaDoBotao(alvo.dataset), {
        perguntaId: alvo.dataset.pergunta ? Number(alvo.dataset.pergunta) : null,
        abrirNovo: alvo.dataset.acao === 'novo-timer-programa',
      });
      break;
    case 'nao-contar':
      await naoContarDaPergunta(alvo.dataset, agir, faixa);
      break;
    case 'novo-timer': {
      // o "+ Novo timer…" de uma pergunta de sessão nova: o pedido volta a esta janela (`novo-timer`)
      if (alvo.dataset.sessao !== undefined) {
        await agir('pedir_novo_timer', { sessao_id: alvo.dataset.sessao, ...sempreDoBotao(alvo.dataset) });
        break;
      }
      // o "+ Novo timer em <grupo>" do grupo vazio: o timer novo já nesse grupo; o "+ Novo timer" do
      // "Nenhum timer ainda" (D37): no espaço da aba, ou, sem ela, no pré-escolhido do "+ Novo"
      const novo = await novoTimer(snap, grupoId, null, { espacoId: alvo.dataset.espaco ? Number(alvo.dataset.espaco) : null });
      if (novo !== null) selecionar(novo);
      break;
    }
    case 'novo-grupo':
      await novoGrupo(snap);
      break;
    case 'ligar-sessao':
      await ligarSessao(lerSnap, id);
      break;
    case 'ajustes':
      if (visao === 'ajustes') await trocarVisao(visaoAntes);
      else abrirAjustes();
      break;
    // spec 025: o "← Voltar" do topo dos Ajustes volta à tela de antes
    case 'voltar':
      if (visao === 'ajustes') {
        await trocarVisao(visaoAntes);
        // o Voltar some com o topo dos Ajustes: o foco vai para o ⚙, que fica à vista (revisão M3)
        $('#bt-ajustes')?.focus();
      }
      break;
    case 'atualizar':
      abrirAtualizar(novidade);
      break;
    case 'tour':
      // o ? abre o menu: "Como começar", "Esta tela: …" e "Tour completo" (rodada 17)
      alternarMenuAjuda(alvo);
      break;
    // o "Ver o tour" do "Nenhum timer ainda" (spec 025, D37): o tour essencial
    case 'ver-tour':
      verTour('essencial');
      break;
    default:
      if (!acao && id) selecionar(id);
  }
}

/**
 * O ⚙ do dock pediu os Ajustes ("ajustes"), ou o "Sobre o …" da bandeja ("sobre")? Antes do
 * primeiro snapshot, só anota.
 */
let querAjustes = null;
async function pedirAjustes() {
  let pedido;
  try {
    pedido = await chamar('ajustes_pedidos');
  } catch (e) {
    console.error('worktimer: ajustes_pedidos', e);
    return;
  }
  if (!pedido) return;
  if (snap && visao) abrirAjustes(secaoDoPedido(pedido));
  else querAjustes = pedido;
}

/** A seção do pedido: "sobre" vai direto ao Sobre; "ajustes", ao topo. */
const secaoDoPedido = (pedido) => (pedido === 'sobre' ? 'sobre' : null);

/** `acao`: "perguntar", "bandeja" ou "sair" (a config `ao_fechar`). */
async function aoPedirFechar({ acao }) {
  if (acao === 'perguntar') {
    chamar('fechar_visto').catch((e) => console.error('worktimer: fechar_visto', e));
    perguntarAoFechar({ antes: esperarGravacoes });
    return;
  }
  try {
    await esperarGravacoes();
    await chamar('fechar_principal', { acao, lembrar: false });
  } catch (e) {
    // um erro do núcleo diz o motivo; sem resposta, o núcleo fecha sozinho logo depois
    console.error('worktimer: fechar_principal', e);
    if (typeof e === 'string') avisar(e);
  }
}

/** O minimizar da janela: `acao` "perguntar" ou "bandeja" (a config `ao_minimizar`). */
async function aoPedirMinimizar({ acao }) {
  if (acao === 'perguntar') {
    chamar('minimizar_visto').catch((e) => console.error('worktimer: minimizar_visto', e));
    perguntarAoMinimizar({ antes: esperarGravacoes });
    return;
  }
  try {
    await esperarGravacoes();
    await chamar('minimizar_principal', { acao, lembrar: false });
  } catch (e) {
    // sem resposta, o núcleo fecha sozinho logo depois
    console.error('worktimer: minimizar_principal', e);
  }
}

// ---- faixa dos hooks da versão antiga ----
// O app nunca regrava o settings.json sozinho: a faixa leva à mesma prévia exata dos Ajustes.

let faixaHooksEscondida = false;
let estadoHooks = null;
/** O Claude Code existe neste PC? (a pasta `~\.claude`; rodada 18) */
let claudeEncontrado = true;

/**
 * A faixa aparece com os hooks da versão antiga ("Atualizar") ou desligados com timers ("Ligar",
 * revisão da rodada 16), e nunca com um diálogo aberto: atrás da sombra, o clique cairia nela e
 * fecharia o diálogo (um passo do primeiro uso, um editar). Sem argumento, só reconfere (um diálogo
 * abriu ou fechou, o estado mudou).
 */
function mostrarFaixaHooks(...estado) {
  const el = $('#faixa-hooks');
  if (!el) return;
  if (estado.length) estadoHooks = estado[0];
  if (arrastar.ativo()) return;
  const f = faixaDosHooks(estadoHooks, Boolean(snap) && !semTimers(snap), claudeEncontrado);
  if (f) {
    el.querySelector('span').textContent = f.texto;
    $('#bt-hooks-atualizar').textContent = f.botao;
    const esc = $('#bt-hooks-esconder');
    // sem texto, o × (o `x` do conjunto); com texto ("Agora não"), o botão de texto
    if (f.esconder) esc.textContent = f.esconder;
    else esc.innerHTML = icone('x');
    esc.className = f.esconder ? 'esconder-txt' : 'esconder';
    el.dataset.atualizar = f.atualizar ? '1' : '';
  }
  el.hidden = !f || faixaHooksEscondida || Boolean(document.querySelector('.dlg-fundo'));
}

async function verHooks() {
  try {
    const c = await chamar('conexao_claude');
    claudeEncontrado = c.encontrado !== false;
    mostrarFaixaHooks(c.estado);
  } catch (e) {
    console.error('worktimer: conexao_claude', e);
  }
}

function ligarFaixaHooks() {
  $('#bt-hooks-atualizar')?.addEventListener('click', async () => {
    await ligarAoClaude({ atualizar: $('#faixa-hooks').dataset.atualizar === '1' });
    await verHooks();
  });
  $('#bt-hooks-esconder')?.addEventListener('click', () => {
    faixaHooksEscondida = true;
    mostrarFaixaHooks(null);
  });
  // os Ajustes ligaram, atualizaram ou removeram os hooks
  document.addEventListener('hooks-mudaram', (ev) => mostrarFaixaHooks(ev.detail));
  // um diálogo abriu ou fechou
  new MutationObserver(() => mostrarFaixaHooks()).observe(document.body, { childList: true });
  // a faixa só aparece depois do início (o primeiro uso aberto, ou nada a abrir)
  inicioResolvido.then(verHooks);
}

// ---- faixa do WSL sem os hooks (0.6.1) ----
// Outro programa regravou o settings.json de uma distro sem os nossos hooks. O app nunca regrava
// sozinho: a faixa leva à mesma prévia do "Ligar" dos Ajustes, que mantém o resto do arquivo.

/** As distros da faixa que a pessoa escondeu (volta se outra distro entrar, ou na próxima abertura). */
let faixaWslEscondida = '';

function mostrarFaixaWsl() {
  const el = $('#faixa-wsl');
  if (!el || arrastar.ativo()) return;
  const f = faixaDoWsl(snap?.wsl_sem_hooks);
  if (f) {
    el.querySelector('span').textContent = f.texto;
    el.dataset.distro = f.distro;
  }
  el.hidden = !f || f.chave === faixaWslEscondida || Boolean(document.querySelector('.dlg-fundo'));
}

function ligarFaixaWsl() {
  $('#bt-wsl-de-novo')?.addEventListener('click', () => {
    const d = $('#faixa-wsl').dataset.distro;
    if (d) ligarDistro(d);
  });
  $('#bt-wsl-esconder')?.addEventListener('click', () => {
    faixaWslEscondida = faixaDoWsl(snap?.wsl_sem_hooks)?.chave ?? '';
    mostrarFaixaWsl();
  });
  // um diálogo abriu ou fechou
  new MutationObserver(() => mostrarFaixaWsl()).observe(document.body, { childList: true });
}

// ---- tour (rodada 16) ----

/**
 * Um tour: `essencial` (o padrão, 5 passos), `completo` (8) ou `tela` (o mini-tour da tela de
 * agora). O essencial e o completo rodam no Painel (troca de visão antes); o da tela, onde a
 * pessoa está. A dica à vista fecha.
 */
async function verTour(tipo = 'essencial') {
  fecharDicaAVista();
  const daTela = tipo === 'tela';
  if (!daTela && visao !== 'painel') await trocarVisao('painel');
  const passos = passosDoTour(tipo, visao, { abas: comAbas(snap) });
  const dockEscondido = snap?.config?.dock_modo === 'perguntas';
  // o passo das pastas troca para "Conectar o Claude Code" com os hooks desligados; relido a cada
  // desenho, e o tour se redesenha depois do "Ligar" (revisão)
  const claudeLigado = () => estadoHooks === null || estadoHooks === 'ligado';
  const aoAcao = (acao) => {
    if (acao === 'ligar-claude') ligarAoClaude().then(verHooks).then(redesenharTour);
  };
  quandoLivre(() => setTimeout(() => iniciarTour({ passos, dockEscondido, claudeLigado, marcarVisto: !daTela, aoAcao }), 50));
}

/**
 * "Zerar todos" (o item do ⋯ do topo; spec 025): todos os timers da aba `a` (nula: "Todos") no
 * mesmo instante, sem diálogo; a faixa tem o "Desfazer".
 */
async function zerarTodos(a) {
  const z = await agir('zerar_todos', { espaco_id: a });
  if (z) {
    faixaZerado(z, textoZeradosDaAba(snap, a) ?? TEXTO_ZERADOS_TODOS);
    dicas.oferecer('zerar');
  }
}

/**
 * O menu ⋯ do topo (spec 025): o "Zerar todos" com o texto, a dica e o escopo do `topoDaTela` de
 * agora, alinhado pela direita do botão (ele fica no canto). O escopo vem do item clicado.
 */
function alternarMenuMais(botao) {
  abrirMenu(botao, htmlDoMenuMais(topoDaTela(snap, visao)), 'direita', (b) => {
    if (b.dataset.mais === 'zerar-todos') zerarTodos(espacoDoBotao(b));
  });
}

/** ↺ do timer todo: o zerar de hoje, com a faixa do "Desfazer". */
async function zerarTimer(id) {
  const nome = snap.grupos.flatMap((g) => g.timers).find((t) => t.id === id)?.nome;
  const z = await agir('zerar', { timer_id: id });
  if (z) {
    faixaZerado(z, textoDaFaixaZerado(nome));
    dicas.oferecer('zerar');
  }
}

/** ↺ "Só <atividade>" (rodada 19): só ela volta a 0:00; a faixa tem o "Desfazer". */
async function zerarAtividade(id, atividade) {
  const nome = snap.grupos.flatMap((g) => g.timers).find((t) => t.id === id)?.nome;
  const nomeAt = (snap.atividades ?? []).find((a) => a.id === atividade)?.nome ?? TEXTOS.aAtividade;
  const z = await agir('zerar_atividade', { timer_id: id, atividade_id: atividade });
  if (z) {
    faixaZerado(z, textoDaFaixaZeradoAtividade(nome, nomeAt));
    dicas.oferecer('zerar');
  }
}

/** O menu do ↺ (rodada 19), abaixo do botão, como o do ?. */
function alternarMenuZerar(botao, timer, itens) {
  abrirMenu(botao, htmlDoMenuZerar(timer, itens), 'esquerda', (b) => {
    if (b.dataset.zerar === 'timer') zerarTimer(timer.id);
    else if (b.dataset.zerar === 'atividade') zerarAtividade(timer.id, Number(b.dataset.atividade));
  });
}

/**
 * O ⋯ de um grupo (rodada 21): Renomear (no lugar, rodada 24), Editar, "Mover para outro espaço…"
 * (o segundo passo lista os espaços, no mesmo lugar) e Arquivar.
 */
function alternarMenuGrupo(botao, grupoId) {
  const g = snap?.grupos.find((x) => x.id === grupoId);
  if (!g) return;
  abrirMenu(botao, htmlDoMenuGrupo(snap, g, lugarNoPainel(listaDoGrupo(snap, grupoId), grupoId)), 'esquerda', (b) => {
    if (b.dataset.mg === 'renomear') renomearGrupo(grupoId);
    else if (b.dataset.mg === 'editar') editarGrupo(snap, grupoId);
    else if (b.dataset.mg === 'subir' || b.dataset.mg === 'descer') moverPeloMenu('grupo', grupoId, b.dataset.mg);
    else if (b.dataset.mg === 'arquivar') pegarErro(arquivarGrupo(snap, grupoId));
    else if (b.dataset.mg === 'apagar') pegarErro(apagarGrupo(g));
    else if (b.dataset.mg === 'mover') {
      abrirMenu(botao, htmlDoMenuEspacos(snap, g), 'esquerda', (e) => moverGrupo(g, Number(e.dataset.espaco)));
    }
  });
}

/** Spec 004: o erro de um arquivar ou apagar (o núcleo recusou) vira uma faixa. */
function pegarErro(p) {
  p?.catch?.((e) => {
    console.error('worktimer: arquivar ou apagar', e);
    faixa(typeof e === 'string' ? e : TEXTOS.naoDeuCerto);
  });
}
// o "Ver os arquivados" da faixa do arquivar abre os Ajustes nessa seção
usarAbrirArquivados(() => abrirAjustes('arquivados'));
// o grupo apagado sai do "recolhido" (o id pode voltar num grupo novo; revisão M1)
usarEsquecerGrupo((id) => {
  if (fechados.delete(String(id))) gravarLocal(CHAVE_FECHADOS, [...fechados]);
});

/** O ⋯ do cartão de um timer (rodada 21): Editar, "Mover para…", "Arquivar…" e "Apagar…". */
function alternarMenuTimer(botao, timerId) {
  const t = todosTimers().find((x) => x.id === timerId);
  if (!t) return;
  abrirMenu(botao, htmlDoMenuTimer(t, lugarNoPainel(listaDoTimer(snap, timerId), timerId)), 'esquerda', (b) => {
    if (b.dataset.mt === 'editar') editarTimer(snap, timerId);
    else if (b.dataset.mt === 'subir' || b.dataset.mt === 'descer') moverPeloMenu('timer', timerId, b.dataset.mt);
    else if (b.dataset.mt === 'arquivar') pegarErro(arquivarTimer(snap, timerId));
    else if (b.dataset.mt === 'apagar') pegarErro(apagarTimer(snap, t));
    else if (b.dataset.mt === 'mover') {
      abrirMenu(botao, htmlDoMenuDestinos(snap, t), 'esquerda', (d) =>
        moverTimer(t, d.dataset.grupo === '' ? null : Number(d.dataset.grupo), Number(d.dataset.espaco)),
      );
    }
  });
}

/** Faixa do mover, com o Desfazer por 10 s (rodada 21). */
const DESFAZER_MOVER_MS = 10_000;

async function moverGrupo(g, espacoId) {
  const m = await agir('mover_grupo', { grupo_id: g.id, espaco_id: espacoId });
  if (m) faixa(textoDoMovido(snap, g.nome, { espacoId, espacoAntes: m.espaco_id }), TEXTOS.desfazer, () => chamar('desfazer_mover', { movido: m }), DESFAZER_MOVER_MS);
}

/** `ids` (solto pelo arrastar, spec 040): a ordem do grupo novo, com o timer no lugar; sem ela, no topo. */
async function moverTimer(t, grupoId, espacoId, ids = null) {
  const mover = () => agir('mover_timer', { timer_id: t.id, grupo_id: grupoId, espaco_id: espacoId, ids });
  const m = await (ids ? comAOrdemNaTela({ tipo: 'timer', grupoId, espacoId, ids }, ids, mover) : mover());
  if (!m) return;
  const destino = grupoId === null ? espacoId : (snap.grupos.find((g) => g.id === grupoId)?.espaco_id ?? espacoId);
  faixa(
    textoDoMovido(snap, t.nome, { grupoId, espacoId: destino, espacoAntes: m.espaco_id }),
    TEXTOS.desfazer,
    () => chamar('desfazer_mover', { movido: m }),
    DESFAZER_MOVER_MS,
  );
}

/** O menu do "+ Novo" (rodada 20): Timer, Grupo e Espaço. */
function alternarMenuNovo(botao) {
  // (rodada 22: o "+ Novo" e o ? ficam à esquerda; os menus abrem alinhados pela esquerda)
  abrirMenu(botao, htmlDoMenuNovo(), 'esquerda', (b) => criarNovo(b.dataset.novo));
}

/**
 * O que o "+ Novo" cria. O timer vem no grupo do timer aberto no painel, ou no "Sem grupo" do
 * espaço da aba (em "Todos", do primeiro espaço); o grupo, no espaço da aba.
 */
async function criarNovo(tipo) {
  if (!snap) return;
  const a = abaDaTela();
  if (tipo === 'timer') {
    const aberto = visao === 'painel' ? timerSelecionado() : null;
    const { grupoId, espacoId } = grupoPreEscolhido(snap, a, aberto);
    const novo = await novoTimer(snap, grupoId, null, { espacoId });
    if (novo !== null) selecionar(novo);
  } else if (tipo === 'grupo') {
    await novoGrupo(snap, espacoPreEscolhido(snap, a));
  } else if (tipo === 'espaco') {
    await novoEspaco(snap);
  }
}

/** O menu das telas ("Painel ▾", rodada 22): a escolhida troca a tela. */
function alternarMenuTelas(botao, foco = null) {
  abrirMenu(
    botao,
    htmlDoMenuTelas(visao),
    'esquerda',
    (b) => {
      if (b.dataset.visao) trocarVisao(b.dataset.visao);
    },
    foco,
  );
}

/** O menu do ? (abre e fecha; Esc e o clique fora fecham). */
function alternarMenuAjuda(botao) {
  abrirMenu(botao, htmlDoMenuAjuda(visao), 'esquerda', (b) => {
    if (b.dataset.ajuda === 'exemplo') abrirExemplo().catch((e) => avisar(typeof e === 'string' ? e : TEXTOS.naoDeuCerto));
    else if (b.dataset.ajuda) verTour(b.dataset.ajuda);
  });
}

/** O menu aberto (o do ↺ ou o do ?): `{ dono, fechar }`, ou nulo. */
let menuAberto = null;

/** Quem abriu o menu: a ação e o timer do botão (o botão pode ser redesenhado com o menu aberto). */
// (rodada 21: o grupo também, para o ⋯ de cada grupo ser um dono diferente)
const donoDoMenu = (b) => `${b.dataset.acao}:${b.dataset.timer ?? ''}:${b.dataset.grupo ?? ''}`;

/** O botão de agora do dono (o redesenho troca o elemento). */
const botaoDoDono = (dono) => [...document.querySelectorAll('[data-acao]')].find((b) => donoDoMenu(b) === dono) ?? null;

/** `aria-expanded` dos botões do dono que abrem menu. */
function marcarExpandido(dono, aberto) {
  for (const b of document.querySelectorAll('[aria-haspopup="menu"]')) if (donoDoMenu(b) === dono) b.setAttribute('aria-expanded', String(aberto));
}

/**
 * Um menu pequeno (`.menu-ajuda`) junto ao `botao`: abre e fecha; Esc e o clique fora fecham.
 * `lado`: "direita" alinha a borda direita à do botão (o ? no canto); "esquerda", a esquerda,
 * dentro da janela. Abaixo do botão, ou acima se não couber. `aoEscolher(botao)` com o item
 * clicado, depois de fechar. Fechar por qualquer caminho tira os ouvintes; o clique no botão do
 * dono (mesmo redesenhado) com o menu aberto só fecha.
 */
function abrirMenu(botao, html, lado, aoEscolher, foco = null) {
  const dono = donoDoMenu(botao);
  if (menuAberto) {
    const era = menuAberto.dono;
    menuAberto.fechar();
    if (era === dono) return;
  }
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  const menu = tmp.firstElementChild;
  document.body.append(menu);
  const r = botao.getBoundingClientRect();
  const m = menu.getBoundingClientRect();
  const cabeEmbaixo = r.bottom + 6 + m.height <= window.innerHeight - 8;
  const top = cabeEmbaixo ? r.bottom + 6 : Math.max(8, r.top - 6 - m.height);
  if (lado === 'direita') {
    Object.assign(menu.style, { top: `${Math.round(top)}px`, right: `${Math.round(window.innerWidth - r.right)}px` });
  } else {
    const left = Math.min(Math.max(8, r.left), Math.max(8, window.innerWidth - m.width - 8));
    Object.assign(menu.style, { top: `${Math.round(top)}px`, left: `${Math.round(left)}px` });
  }
  // o foco vai na opção marcada (a tela de agora), ou na primeira habilitada; aberto pelas setas
  // (`foco`), na primeira ou na última
  const habilitadas = [...menu.querySelectorAll('button:not(:disabled)')];
  const inicial =
    foco === 'primeira' ? habilitadas[0] : foco === 'ultima' ? habilitadas.at(-1) : menu.querySelector('[aria-checked="true"]:not(:disabled)') ?? habilitadas[0];
  inicial?.focus();
  const fechar = () => {
    menu.remove();
    document.removeEventListener('mousedown', fora, true);
    document.removeEventListener('keydown', tecla, true);
    if (menuAberto?.fechar === fechar) menuAberto = null;
    marcarExpandido(dono, false);
  };
  const fora = (ev) => {
    if (menu.contains(ev.target)) return;
    // o botão do dono: o clique dele fecha (pelo `abrirMenu`), sem reabrir
    const b = ev.target.closest?.('[data-acao]');
    if (b && donoDoMenu(b) === dono) return;
    fechar();
  };
  const tecla = (ev) => {
    // com o foco fora do menu (num campo, por exemplo), as teclas são dele: só o Esc fecha, sem
    // mexer no foco (revisão da rodada 22)
    const dentro = menu.contains(document.activeElement);
    if (ev.key === 'Escape') {
      ev.preventDefault();
      fechar();
      if (dentro) botaoDoDono(dono)?.focus();
      return;
    }
    if (!dentro) return;
    // Tab fecha; o foco volta ao botão do menu e o Tab segue dali
    if (ev.key === 'Tab') {
      fechar();
      botaoDoDono(dono)?.focus();
      return;
    }
    // as setas andam pelas opções habilitadas (Home e End vão às pontas; rodada 22)
    const opcoes = [...menu.querySelectorAll('button:not(:disabled)')];
    const i = proximoNoMenu(opcoes.length, opcoes.indexOf(document.activeElement), ev.key);
    if (i === null) return;
    ev.preventDefault();
    opcoes[i].focus();
  };
  // o foco saiu do menu para outro lugar: fecha, sem puxar o foco de volta (o botão do dono fica
  // com o clique dele, que só fecha)
  menu.addEventListener('focusout', (ev) => {
    const para = ev.relatedTarget;
    if (!para || menu.contains(para) || !menu.isConnected) return;
    if (para.closest?.('[data-acao]') && donoDoMenu(para.closest('[data-acao]')) === dono) return;
    fechar();
  });
  menuAberto = { dono, fechar };
  marcarExpandido(dono, true);
  menu.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    fechar();
    aoEscolher(b);
  });
  document.addEventListener('mousedown', fora, true);
  document.addEventListener('keydown', tecla, true);
}

/**
 * A faixa "Novo: um tour de 1 minuto…" para quem já usa o app e nunca viu o tour: decidida uma vez,
 * na abertura. "Ver" e "Agora não" a tiram para sempre (gravam `tour_visto`).
 */
function ligarFaixaTour(s) {
  const f = $('#faixa-tour');
  if (!f || !mostrarFaixaTour(s.config, !semTimers(s))) return;
  f.hidden = false;
  const responder = (ver) => {
    f.hidden = true;
    chamar('marcar_tour_visto').catch((e) => console.error('worktimer: marcar_tour_visto', e));
    if (ver) verTour();
  };
  $('#bt-tour-ver').addEventListener('click', () => responder(true), { once: true });
  $('#bt-tour-agora-nao').addEventListener('click', () => responder(false), { once: true });
}
// o "Conectar" da linha "O Claude Code não está conectado" dos diálogos de ligar (rodada 18)
document.addEventListener('conectar-claude', () => ligarAoClaude().then(verHooks));
// o primeiro uso ("Fazer o tour") e os Ajustes ("Como começar", "Tour completo") pedem o tour
// aqui; sem tipo, o essencial
document.addEventListener('pedir-tour', (ev) => verTour(ev.detail?.tipo ?? 'essencial'));

// ---- dicas (rodada 16) ----
// Uma por vez, na primeira vez que cada coisa acontece; nunca durante o tour, com um diálogo
// aberto ou com a janela escondida (aí a dica espera, ou vai para o dock, se ele pedir antes).
const dicas = criarFila({
  ligadas: () => snap?.config?.dicas_ligadas !== false,
  vistas: () => snap?.config?.dicas_vistas ?? [],
  podeMostrar: () => !tourAtivo() && !dialogoAberto() && !document.hidden && visao !== 'ajustes',
  reivindicar: (id) => chamar('dica_reivindicar', { id }).catch(() => 'esperar'),
  async mostrar(id) {
    const d = DICAS[id];
    const r = await balaoDeDica(d.texto(snap), d.alvo(snap), id);
    if (r === 'desligar') await chamar('dicas_ligar', { ligadas: false }).catch((e) => console.error('worktimer: dicas_ligar', e));
    return r;
  },
  concluir: (id, vista) => chamar('dica_saiu', { id, vista }).catch((e) => console.error('worktimer: dica_saiu', e)),
});
/**
 * As dicas do estado de agora (as do dock ficam com o dock). A cada estado: a vista e a que já está
 * na fila não entram de novo, e "Mostrar as dicas de novo" vale na hora (revisão).
 */
function verDicas(s) {
  for (const id of gatilhos(s, abaDoTopo(s, visao))) if (!DICAS[id].soNoDock) dicas.oferecer(id);
}
// A janela principal ocupada (o tour, um diálogo) avisa o núcleo, que segura as dicas das duas
// janelas, e a dica à vista fecha (sem contar como vista: volta depois).
let principalOcupada = false;
/** `forcar`: manda o estado mesmo sem mudança (a página começou, a janela voltou a aparecer). */
function conferirOcupada(forcar = false) {
  const ocupada = Boolean(document.querySelector('body > .dlg-fundo, body > .tour'));
  if (ocupada) fecharDicaAVista();
  if (ocupada === principalOcupada && forcar !== true) return;
  principalOcupada = ocupada;
  chamar('principal_ocupada', { ocupada }).catch((e) => console.error('worktimer: principal_ocupada', e));
}
new MutationObserver(() => conferirOcupada()).observe(document.body, { childList: true });
// A página (re)começou: o núcleo solta o que era dela (uma dica, o ocupado de antes de recarregar)
// e ela informa o estado de agora. Escondida, a dica dela fecha (o núcleo também solta ao
// esconder); de volta, informa de novo (re-revisão da rodada 16).
chamar('dicas_pagina_comecou')
  .catch(() => {})
  .finally(() => conferirOcupada(true));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) fecharDicaAVista();
  else conferirOcupada(true);
});
// o núcleo fechou a dica à vista (a principal ficou ocupada)
window.__TAURI__.event.listen('dica-fechar', ({ payload }) => fecharDicaAVista(payload));
// o que esperava (o tour, um diálogo, a janela escondida) tenta de novo
setInterval(() => dicas.tentar(), 2_000);

// ---- início: primeiro uso e "+ Novo timer…" do dock ----

/** Resolve quando o início foi decidido (o primeiro uso, ou nada a abrir). */
let resolverInicio = () => {};
const inicioResolvido = new Promise((ok) => (resolverInicio = ok));
/** Resolve quando o início já buscou o "+ Novo timer…" que fez a janela abrir. */
let inicioPronto = () => {};
const inicioBuscou = new Promise((ok) => (inicioPronto = ok));

async function pedidoNovoTimer() {
  try {
    return await chamar('novo_timer_pedido');
  } catch (e) {
    console.error('worktimer: novo_timer_pedido', e);
    return null;
  }
}

/** Sessões com um "+ Novo timer…" esperando ou aberto: um pedido repetido não abre outro. */
const pedidosAbertos = new Set();

/**
 * O "+ Novo timer…" da pergunta de sessão nova: o "Novo timer" com o nome pela pasta e o "sempre
 * nesta pasta" marcado. Com outro diálogo aberto (o primeiro uso, um editar), espera
 * ele fechar. Na vez dele, relê o estado (`decidirPedido`): a pergunta que já saiu descarta o
 * pedido (nada é criado), e um timer de mesmo nome vira "Já existe…: ligar a ele?". Criado, o
 * timer novo fica selecionado. `depois()` roda quando o pedido termina (o primeiro uso).
 */
function abrirNovoTimerDaSessao(pedido, depois = null) {
  // repetido: não abre outro (e quem esperava o fim dele não fica esperando)
  if (pedidosAbertos.has(pedido.sessao_id)) return depois?.();
  pedidosAbertos.add(pedido.sessao_id);
  const vez = async () => {
    let s = null;
    try {
      s = await chamar('obter_estado');
    } catch (e) {
      console.error('worktimer: obter_estado', e);
    }
    // outro diálogo abriu enquanto o estado vinha: volta para a fila
    if (dialogoAberto()) return quandoLivre(vez);
    try {
      const d = s ? decidirPedido(s, pedido) : { descartar: true };
      if (d.descartar) {
        avisar(TEXTO_PEDIDO_DESCARTADO);
      } else if (d.ligarA) {
        await ligarAoExistente(d.ligarA, pedido, () => novoTimer(s, null, pedido, { mesmoNome: true }));
      } else {
        const id = await novoTimer(s, null, pedido);
        if (id !== null) selecionar(id);
      }
    } finally {
      pedidosAbertos.delete(pedido.sessao_id);
      depois?.();
    }
  };
  quandoLivre(vez);
}

/**
 * Na primeira leitura do estado: o primeiro uso (sem timers) e o pedido do dock.
 * Com o pedido, o "Novo timer" vem antes do assistente (que vem depois dele, sem o passo de
 * criar timers se o timer foi criado): o assistente nunca é pulado.
 */
async function inicio(s) {
  const pedido = await pedidoNovoTimer();
  inicioPronto();
  let resultado = 'com-timers';
  try {
    if (semTimers(s)) resultado = await inicioSemTimers({ primeiroUso: !pedido });
  } finally {
    resolverInicio();
  }
  if (!pedido) return;
  const assistente = resultado === 'sem-timers';
  // a janela nasceu pelo "+ Novo timer…" do dock: o fim dele avisa o núcleo (a janela volta para
  // a bandeja, se estava lá), e o assistente vem depois
  abrirNovoTimerDaSessao(pedido, () => {
    fimDoDialogoDoDock();
    if (assistente) quandoLivre(() => primeiroUso({ semCriarTimers: !semTimers(snap) }));
  });
}

/** O dock pediu um "+ Novo timer…" com a janela já aberta. */
async function verNovoTimer() {
  await inicioBuscou;
  const pedido = await pedidoNovoTimer();
  // o fim do "Novo timer" (criado, cancelado ou descartado) avisa o núcleo
  if (pedido) abrirNovoTimerDaSessao(pedido, fimDoDialogoDoDock);
}

/**
 * Os diálogos pedidos pelo dock abrem aqui (rodada 16). Cada pedido avisa o núcleo uma vez, quando
 * o diálogo dele acaba; com o último, a janela volta a ficar como estava antes do primeiro
 * (escondida, ou fechada para a bandeja). O núcleo conta os pedidos (revisão: sem prazo).
 */
const fimDoDialogoDoDock = () =>
  chamar('dialogo_do_dock_fechou').catch((e) => console.error('worktimer: dialogo_do_dock_fechou', e));

/** A faixa com o "Desfazer" (`[comando, argumentos]`, que o dock chama) mostrada pelo dock (spec 016). */
const faixaNoDock = (texto, desfazer) =>
  window.__TAURI__.event.emitTo('dock', 'faixa-de-regra', { texto, desfazer }).catch((e) => console.error('worktimer: faixa-de-regra', e));

/** O "Ligar a um timer" pedido pelo dock ("Escolher timer…", "Outro timer…", "Trocar"). */
async function verLigarSessao() {
  await inicioBuscou;
  let p = null;
  try {
    p = await chamar('ligar_sessao_pedido');
  } catch (e) {
    console.error('worktimer: ligar_sessao_pedido', e);
  }
  if (!p) return;
  // spec 016: o "Ligar" da linha "agora" e a pergunta do programa novo, no dock. A faixa de quando a
  // regra é criada sai no dock: esta janela volta a se esconder (ou a fechar) assim que o diálogo sai
  if (p.programa) {
    const opcoes = { perguntaId: p.pergunta_id ?? null, comNovo: p.com_novo, abrirNovo: Boolean(p.abrir_novo), aoLigar: faixaNoDock };
    quandoLivre(async () => {
      await ligarProgramaATimer(lerSnap, p.programa, opcoes);
      quandoSemDialogo(fimDoDialogoDoDock);
    });
    return;
  }
  const reserva = sessaoDeReserva(p.sessao_id, { nome: p.nome, cwd: p.cwd, timer_id: p.timer_id });
  // o "Sempre que for na pasta" da pergunta do dock (rodada 27) vai junto, também ao "+ Novo timer…"
  const sempre = { sempre: p.sempre ?? null, pasta: p.pasta ?? null };
  const aoNovo = p.com_novo ? (sessaoId, nome) => agir('pedir_novo_timer', { sessao_id: sessaoId, nome, ...sempre }) : null;
  quandoLivre(async () => {
    await ligarATimer(lerSnap, p.sessao_id, aoNovo, reserva, sempre);
    // o "Ligar a um timer" acabou quando não sobra diálogo (o "+ Novo timer…" de dentro dele é
    // outro pedido, contado à parte)
    quandoSemDialogo(fimDoDialogoDoDock);
  });
}

function aoTeclar(ev) {
  // um Enter (ou Espaço) segurado não responde a pergunta que entra na hora, sem querer
  if (ev.repeat && (ev.key === 'Enter' || ev.key === ' ') && ev.target.closest?.('#perguntas button')) {
    ev.preventDefault();
    return;
  }
  // spec 025: as abas do topo no padrão da WAI-ARIA (o do dock): ← e →, Home e End escolhem a aba
  // vizinha. O foco vai para ela antes do desenho, e o redesenho o devolve à mesma aba
  const aba = ev.target.closest?.('#abas [data-acao="aba"]');
  if (aba && snap && !ev.altKey && !ev.ctrlKey && !ev.metaKey) {
    const id = abaVizinha(snap, espacoDoBotao(aba), ev.key);
    if (id !== undefined) {
      ev.preventDefault();
      $('#abas').querySelector(`[data-acao="aba"][data-espaco="${id ?? ''}"]`)?.focus();
      escolherAba(id);
      return;
    }
  }
  if (teclaDaOrdem(ev)) return;
  // ↓ ou ↑ no botão das telas fechado abre o menu na primeira ou na última opção (revisão da rodada 22)
  if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && ev.target.matches?.('#bt-telas') && ev.target.getAttribute('aria-expanded') !== 'true') {
    ev.preventDefault();
    alternarMenuTelas(ev.target, ev.key === 'ArrowDown' ? 'primeira' : 'ultima');
    return;
  }
  if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('.corpo [data-timer][tabindex]')) {
    ev.preventDefault();
    selecionar(Number(ev.target.dataset.timer));
    return;
  }
  // a tecla N abre o "+ Novo" (rodada 20), com o foco fora de campo e sem diálogo nem tour
  if (snap && teclaDoNovo(ev, document.activeElement, dialogoAberto() || tourAtivo())) {
    const b = $('#bt-novo');
    if (!b) return;
    ev.preventDefault();
    alternarMenuNovo(b);
  }
}

// ---- início ----

nomearPagina(document);
// o idioma da primeira pintura: o último usado, ou o do Windows (rodada 23); o estado decide depois
definirIdioma(idiomaInicial(lerLocal(CHAVE_IDIOMA, null), navigator.language));
// os textos fixos do HTML (`data-texto`, `data-dica`, `data-rotulo`) e o `lang`
aplicarTextos(document);
// os ícones do cabeçalho e das faixas (spec 017, US 017.4): o HTML só marca o lugar (`data-ic`)
preencherIcones(document);
if (PERFIL_EXEMPLO) porTarja($('.app'));
document.addEventListener('click', aoClicar);
document.addEventListener('keydown', aoTeclar);
vigiarAtualizacao();
vigiarRegrasJanela();
document.addEventListener('visibilitychange', ligarRelogio);

/** A leitura do estado falhou (o banco não abriu depois de trocar): o erro fica à vista. */
function erroDoEstado(e) {
  const el = $('#aviso');
  if (!el) return;
  if (e === null) {
    if (el.dataset.estado) {
      el.hidden = true;
      delete el.dataset.estado;
    }
    return;
  }
  clearTimeout(avisoId);
  el.dataset.estado = '1';
  el.textContent = typeof e === 'string' ? e : TEXTOS.naoDeuLerEstado(NOME_APP);
  el.hidden = false;
}

/**
 * O idioma do estado (rodada 23): trocado, vale na hora. Os textos fixos do HTML trocam, um menu
 * aberto fecha, os Ajustes abertos se remontam e o tour à vista se redesenha; o resto se redesenha
 * com o estado.
 */
function seguirIdioma(s) {
  const id = idiomaDoEstado(s, navigator.language);
  gravarLocal(CHAVE_IDIOMA, id);
  if (!definirIdioma(id)) return;
  aplicarTextos(document);
  if (PERFIL_EXEMPLO) porTarja($('.app'));
  // o nome da tela no botão do menu só muda com a tela: aqui, com o idioma
  trocarTexto($('#bt-telas .tn'), rotuloDaTela(visao ?? 'painel'));
  menuAberto?.fechar();
  if (visao === 'ajustes') remontarAjustesNoIdioma();
  if (tourAtivo()) redesenharTour();
  mostrarFaixaWsl();
  mostrarFaixaHooks();
  mostrarAtualizacao(novidade);
}

// ---- a versão nova (rodada 25) ----

/** A versão nova que o núcleo achou (`{ versao, notas }`), ou nula. */
let novidade = null;

/** O ícone do cabeçalho: só com versão nova, com a dica "Atualizar para 0.4.1". */
function mostrarAtualizacao(n) {
  novidade = n ?? null;
  const b = $('#bt-atualizar');
  if (!b) return;
  const { visivel, dica } = estadoDoIcone(novidade);
  b.hidden = !visivel;
  b.title = dica;
  b.setAttribute('aria-label', dica);
}

/** O que a busca desta abertura já achou, e as buscas seguintes (a automática e a dos Ajustes). */
function vigiarAtualizacao() {
  chamar('atualizacao_estado').then(mostrarAtualizacao, (e) => console.error('worktimer: atualizacao_estado', e));
  ouvir('atualizacao', mostrarAtualizacao).catch((e) => console.error('worktimer: atualizacao', e));
  // e a linha do Sobre, com os Ajustes abertos (D63)
  ouvir('atualizacao', seguirAtualizacao).catch((e) => console.error('worktimer: atualizacao', e));
}

/**
 * As regras de programa e site mudaram no núcleo (spec 039, US 039.6): os Ajustes abertos redesenham
 * a lista "Ligados a timers" na hora, também quando foi o "Desfazer" da faixa do dock (outra página).
 */
function vigiarRegrasJanela() {
  ouvir('regras-janela-mudaram', (regras) => document.dispatchEvent(new CustomEvent('regras-janela-mudaram', { detail: regras }))).catch((e) =>
    console.error('worktimer: regras-janela-mudaram', e),
  );
}

/**
 * Os Ajustes remontados no idioma novo, com a rolagem de antes e, se o foco estava no grupo do
 * idioma (as setas já escolhem e gravam), o foco de volta no rádio escolhido: a seta seguinte
 * continua andando (rodada 23, revisão M2).
 */
async function remontarAjustesNoIdioma() {
  const el = $('#v-ajustes');
  const rolagem = el.querySelector('.aj-corpo')?.scrollTop ?? 0;
  const ativo = document.activeElement;
  const noIdioma = ativo?.name === 'idioma' && el.contains(ativo);
  await montarAjustes(el, { lerSnap });
  if (visao !== 'ajustes') return;
  const corpo = el.querySelector('.aj-corpo');
  if (corpo) corpo.scrollTop = rolagem;
  if (noIdioma) el.querySelector('input[name="idioma"]:checked')?.focus({ preventScroll: true });
}

/** Ninguém mais mexe na janela: em "Usados por último", a ordem se refaz (spec 040, US 040.4). */
aoFicarLivre(() => {
  if (!porUso(snap)) return;
  const novo = ordemPorUso.refazer(snap);
  const igual = mesmaOrdemDosTimers(snap, novo);
  snap = novo;
  if (!igual) espera.pedir();
});

aoMudar((s) => {
  snap = ordemPendente.aplicar(ordemPorUso.aplicar(s));
  seguirIdioma(s);
  usarAtividades(s.atividades);
  usarCorte(s.config?.corte_min);
  usarTotal(s.config?.total_topo);
  usarEsperaApp(s.config?.espera_app_min);
  aplicarTema();
  if (visao === null) {
    visao = VISOES.includes(s.config.visao) ? s.config.visao : 'painel';
    mostrarVisao();
    // janela recriada pelo ⚙ do dock (depois de fechada para a bandeja): abre nos Ajustes
    if (querAjustes) abrirAjustes(secaoDoPedido(querAjustes));
    pedirAjustes();
  }
  espera.pedir();
  // com timers e os hooks desligados, a faixa "Ligar" (os timers podem ter acabado de nascer)
  mostrarFaixaHooks();
  mostrarFaixaWsl();
  if (!primeiroUsoVisto) {
    primeiroUsoVisto = true;
    // sem timers: o primeiro uso
    inicio(s);
    ligarFaixaTour(s);
  }
  verDicas(s);
}, erroDoEstado);
// a autoria no console do WebView (rodada 18)
console.info(linhaDoConsole());
// o ⚙ do dock abre a janela principal nos Ajustes (o pedido fica no núcleo até a página buscar)
window.__TAURI__.event.listen('abrir-ajustes', pedirAjustes);
// o X da janela: grava o pendente dos Ajustes e fecha, ou pergunta antes
window.__TAURI__.event.listen('pedir-fechar', ({ payload }) => aoPedirFechar(payload));
// o minimizar: grava o pendente e vai para a bandeja, ou pergunta antes
window.__TAURI__.event.listen('pedir-minimizar', ({ payload }) => aoPedirMinimizar(payload));
// o "+ Novo timer…" da pergunta do dock (o pedido fica no núcleo até a página buscar)
window.__TAURI__.event.listen('novo-timer', verNovoTimer);
// o "Ligar a um timer" pedido pelo dock (rodada 16), e o que fez a janela nascer
window.__TAURI__.event.listen('ligar-sessao', verLigarSessao);
verLigarSessao();
// um aviso do dock com o dock escondido (rodada 15): a faixa daqui; o "Desfazer" volta ao dock,
// que faz o que ele faz. O segundo botão também (spec 037: o "Desligar a contagem"; o "Religar
// sempre sozinho" dos hooks), como o botão 2 do aviso
window.__TAURI__.event.listen('aviso-do-dock', ({ payload: a }) =>
  faixa(
    a.texto,
    a.botao ?? null,
    a.botao ? () => chamar('aviso_clicado', { id: a.id }) : null,
    a.ms ?? 4000,
    a.botao2 ? { rotulo: a.botao2, aoClicar: () => chamar('aviso_clicado', { id: a.id, qual: 2 }) } : null,
  ),
);
ligarFaixaHooks();
ligarFaixaWsl();
ligarRelogio();
