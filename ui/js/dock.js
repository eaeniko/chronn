// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Dock flutuante em duas etapas. Recolhido: os timers rodando (e os parados com uma sessão
// esperando você), o total do dia e o expandir (a janela acompanha a largura do conteúdo). Expandido: o
// total, os timers por grupo, as perguntas, a sessão que você está lendo (ou escrevendo) e "Abrir o app"; recolhe
// pelo traço do topo ou ao clicar fora do dock. Com a opção "Mostrar o que cada timer está
// fazendo", cada timer leva a situação: no recolhido, o ícone dela num selo na cor do timer (o D2
// da spec 018; só o "esperando você" vem escrito), e por extenso no expandido.
// O ■ (encerrar) fica em cada linha do expandido e, no recolhido, só no lembrete "esperando você",
// ao lado do ▶ (nos rodando ele alargaria o dock); com o "Mostrar o ■ (encerrar) no dock" desligado
// (Ajustes → Dock, spec 030), em lugar nenhum do dock. O 👥 (reunião manual) fica só no expandido, ao
// lado do play; no recolhido, as pessoas ficam no selo (a etiqueta "reunião", ou "reunião +
// Claude", fica na dica). Os ícones são do conjunto (icones.js). O tempo é sempre o número do
// timer: o total da tarefa (a soma das atividades) desde o último zerar, com "desde …" na dica; no
// expandido, com mais de uma atividade, a linha do timer ganha uma sublinha com o tempo de cada uma.
// O total do dia ("hoje") é o de hoje.
// Spec 038: com 2 ou mais espaços, o expandido tem as abas "Todos · <espaço> · …", só do dock
// (`dock_aba`); a lista é a da aba, e o total (o do expandido e o "hoje" do recolhido) segue a aba.
// O "Pausar tudo" pausa todos os espaços. Com 6 ou mais timers na aba, a lista começa pela faixa
// "Recentes" (os que rodam e os usados por último, recentes.js), e os grupos seguem embaixo, como antes.
// Spec 030: o tamanho do dock (Normal, Grande, Maior) é o `data-tamanho` do <html>; como tudo é
// rem, o dock inteiro cresce. O recolhido mostra até `maxDoDock` timers (de 1 a 6), e o "+N" conta
// todo timer que ficou de fora.
// Spec 039: o recolhido em linha (a pílula de sempre) ou em coluna (`dock_forma`): a barra (o "hoje"
// e os botões) na borda mais perto do monitor, e um timer por linha saindo dela, com o que ele está
// fazendo escrito. E o que ele mostra (`dock_mostra`): tudo, a sigla no lugar do nome, ou só o total,
// com um sinal do que roda e do que espera você (igual nas duas formas).
// Spec 040: o recolhido também segue a aba do dock: numa aba de espaço, só os timers dela (e o "+N" e o
// limite só deles). O botão do espaço, antes do "hoje", troca a aba por um menu, e o número nele conta
// o que roda ou espera você nos outros espaços: nada some sem aviso.
// Duplo clique em qualquer etapa abre o app.
// Posição, tamanho e etapa ficam no núcleo (dock_guardar / dock_etapa).
import { chamar, aoMudar } from './api.js';
import { porUso, criarOrdemPorUso, mesmaOrdemDosTimers, ninguemMexendo, aoFicarLivre } from './ordem-uso.js';
import { relogioDoRecolhido, relogio, usarTotal, timersParaDock, textoDosDeFora, dicaDoLembrete, recolherAoPerderFoco, trocarTexto, etiquetaComposta, esperaVoce, REUNIAO, avisoDaLeituraApp, avisosDosHooks, avisoDaContagem, tamanhoDoDock, formaDoDock, mostraDoDock, siglasDoDock, sinalDoDock } from './formato.js';
import {
  esc,
  varsDaCor,
  botaoPlay,
  botaoEncerrar,
  botaoReuniao,
  msDoTimer,
  podeEncerrar,
  usarAtividades,
  usarCorte,
  usarEsperaApp,
  esperaAppAtual,
  htmlEtiqueta,
  atividadePorId,
  linhaDivisao,
  andarAtividades,
  dicaDoTempo,
  tituloDoTempo,
  htmlDaPergunta,
  perguntaGrande,
  mudarEscolha,
  esquecerEscolhas,
  sempreDoBotao,
  pedidoDeLigar,
  linhaDoAgora,
  pedidoDoPrograma,
  naoContarDaPergunta,
} from './componentes.js';
import { faixa, faixaEncerrado, usarFaixa } from './editar.js';
import { DICAS, gatilhos, criarFila } from './dicas.js';
import { nomearPagina, marcaDeTeste } from './nome.js';
import { vigiarTitulos, trocarTitulo } from './titulos.js';
import {
  pontoDoEspaco,
  nomeDoGrupo,
  espacoNoRecolhido,
  pontoRecolhido,
  espacoEmTexto,
  abaDoDock,
  gruposDaAba,
  htmlAbas,
  idDaAbaDoDock,
  ID_PAINEL_DO_DOCK,
  abaVizinha,
  espacoDoBotao,
  totalDoDock,
  totalDoEspaco,
  comAbas,
  snapDoRecolhido,
  botaoDoEspaco,
  menuDoEspaco,
  itemVizinho,
  dicaPausarTudoDoDock,
  textoSemTimers,
} from './espacos.js';
import { recentesDoDock, naFaixa } from './recentes.js';
import { TEXTOS, definirIdioma, idiomaDoEstado, idiomaInicial, aplicarTextos, CHAVE_IDIOMA } from './textos.js';
import { icone, iconeDaEtiqueta } from './icones.js';
import { criarRedesenho } from './redesenho.js';

// as dicas longas em linhas curtas (rodada 19)
vigiarTitulos();

const raiz = document.getElementById('dock');
const janela = () => window.__TAURI__.window.getCurrentWindow();
const escuroDoWindows = window.matchMedia('(prefers-color-scheme: dark)');

let snap = null;
let expandido = null;
/** "Usados por último" (spec 040): a ordem do expandido, parada enquanto alguém mexe nele. */
const ordemPorUso = criarOrdemPorUso(() => !expandido || ninguemMexendo(document));
let lado = { direita: true, embaixo: false };
/** A alça do canto foi apertada e o redimensionamento ainda não acabou. */
let redimensionando = false;
/**
 * Logo depois de um ■, os cliques esperam: a linha some e o 2º clique de um duplo clique cairia
 * noutro botão. Spec 038: também depois de um botão da faixa "Recentes", que se reordena (os que
 * rodam vêm primeiro) e põe o ▶ de outro timer sob o mouse.
 */
let travaAte = 0;
/**
 * O último clique começou no menu do espaço (spec 040)? O 2º de um duplo cai no que o menu cobria (um
 * timer da coluna, a pílula) e não vale, nem para abrir o app.
 */
let cliqueNoMenu = false;
/** O timer do último clique numa linha da coluna (spec 039), para o segundo clique de um duplo. */
let timerDoClique = null;
const TRAVA_MS = 400;
/** O menu do espaço do recolhido está aberto (spec 040). */
let menuEspaco = false;
/** O seletor de quem recebe o foco depois do próximo desenho (o item do menu, ou o botão dele). */
let focoDepois = null;

const todosTimers = () => (snap ? snap.grupos.flatMap((g) => g.timers) : []);
const lerSnap = () => snap;
const comSituacao = () => snap?.config.dock_situacao !== false;
/** O ■ no dock (Ajustes → Dock, "Mostrar o ■ (encerrar) no dock"; spec 030): ligado por padrão. */
const comEncerrar = () => snap?.config.dock_encerrar !== false;

async function agir(nome, args) {
  try {
    return await chamar(nome, args);
  } catch (e) {
    console.error(`worktimer: ${nome} falhou`, e);
    // o aviso fica fora do dock (rodada 15): aparece também no recolhido
    faixa(typeof e === 'string' ? e : TEXTOS.naoDeuCerto);
    return null;
  }
}

// ---- tema e lado da tela ----

function aplicarTema() {
  const t = snap?.config.tema ?? 'sistema';
  const tema = t === 'claro' || t === 'escuro' ? t : escuroDoWindows.matches ? 'escuro' : 'claro';
  document.documentElement.dataset.tema = tema;
}
escuroDoWindows.addEventListener('change', () => snap && aplicarTema());

/**
 * O tamanho do dock (Ajustes → Dock, spec 030) no `data-tamanho` do <html>: tudo é rem, e o dock
 * inteiro cresce; o recolhido mede de novo (o ResizeObserver) e pede a janela do tamanho novo.
 */
function aplicarTamanho() {
  document.documentElement.dataset.tamanho = tamanhoDoDock(snap);
}

function aplicarLado(l) {
  if (!l) return;
  lado = l;
  document.documentElement.dataset.ladoX = l.direita ? 'dir' : 'esq';
  document.documentElement.dataset.ladoY = l.embaixo ? 'baixo' : 'cima';
}
aplicarLado(lado);

// ---- desenho ----

/**
 * A etiqueta por extenso, a mesma do expandido ("Claude trabalhando", "você lendo"): só as de uma
 * parte, fora o "▶ ligado", têm a forma longa; as compostas e o pausado ficam como estão.
 */
const porExtenso = (e) => (e.p2 || e.p1.k === 'manual' ? e.texto : TEXTOS.situacao[e.p1.k]?.longa ?? e.texto);

/**
 * O estado do selo de um timer no recolhido (o D2 da spec 018): o ícone (o da primeira parte; com
 * o "esperando você" numa das partes, o sino) e a etiqueta inteira, por extenso, para a dica (o
 * ícone sozinho não diz tudo). Sem a situação (Ajustes → Dock), nulo: o ponto de sempre, sem ícone.
 */
function estadoDoSelo(t, sit) {
  const e = sit ? t.etiqueta : null;
  const nome = iconeDaEtiqueta(e);
  return nome ? { icone: nome, dica: e.dica ?? porExtenso(e) } : null;
}

/**
 * A situação escrita na linha da coluna (spec 039): a etiqueta curta do timer, como a da linha do
 * expandido (com mais de 20 letras, a segunda parte vira o ícone dela), com a etiqueta inteira na
 * dica. Só para os olhos: o leitor de tela já a ouve no selo.
 */
function situacaoDaColuna(t, sit) {
  const e = sit ? t.etiqueta : null;
  return e ? `<span class="sit ${e.p1.k}" title="${esc(e.dica ?? porExtenso(e))}" aria-hidden="true">${htmlEtiqueta(e, 20)}</span>` : '';
}

/**
 * Nome do timer no recolhido (o D2 da spec 018): uma linha só, com o nome (reticências a partir de
 * 9rem). O estado fica no selo, antes do nome; o único escrito é o "esperando você" (o texto curto
 * de sempre), ao lado do nome, no coral; o leitor de tela já ouve a etiqueta inteira no selo, e o
 * texto fica só para os olhos (sem repetir). No modo "Espaço em texto" (rodada 24), uma linha pequena
 * em cima, só com o nome do espaço. Na coluna (spec 039), depois do nome vem a situação, seja qual for.
 */
function nomeRecolhido(t, sit, esp = { modo: 'timer', espaco: null }, coluna = false) {
  const nome = `<span class="nm" title="${esc(t.nome)}">${esc(t.nome)}</span>`;
  const espaco = espacoEmTexto(esp);
  const linha = espaco ? `<span class="tx"><small class="sit" title="${esc(esp.espaco.nome)}">${espaco}</small>${nome}</span>` : nome;
  if (coluna) return linha + situacaoDaColuna(t, sit);
  const vez = sit && esperaVoce(t.etiqueta) ? `<small class="sit esperando" aria-hidden="true">${esc(TEXTOS.situacao.esperando.curta)}</small>` : '';
  return linha + vez;
}

/** A cor da Reunião (`--a`, e o ícone sobre ela, `--a-sobre`), para o 👥 aceso na cor da atividade. */
function corDaReuniao() {
  const r = atividadePorId(REUNIAO);
  return r ? `;${varsDaCor('--a', r.cor)}` : '';
}

/**
 * Um timer no recolhido. O lembrete "esperando você" (timer parado) tem o ▶ e o ■ lado a lado: o
 * ▶ é o play de sempre (você vai trabalhar nele agora, um play manual) e o ■ tira o lembrete do
 * dock. A dica diz onde responder. Sem o ■ no dock (spec 030), o lembrete fica só com o ▶ (e a
 * dica não fala do ■) e sai sozinho no tempo dos "Lembretes no dock". `coluna`: a linha da coluna
 * (spec 039), com a situação escrita. `sigla` (spec 039, "Siglas"): no lugar do nome e da situação,
 * que vão para a dica, com o espaço do timer; o leitor de tela ouve tudo no selo (ou no ponto).
 */
function timerRecolhido(t, sit, coluna = false, sigla = null) {
  // o rodando tem o ⏸; o pausado (rodada 14), o ▶ para retomar
  const fim = t.rodando || t.pausado || !podeEncerrar(t) || !comEncerrar()
    ? botaoPlay(t, 'p')
    : `<span class="bts">${botaoPlay(t, 'p')}${botaoEncerrar(t, 'p')}</span>`;
  const lembrete = t.rodando ? '' : dicaDoLembrete(t, comEncerrar());
  // com 2 ou mais espaços, o espaço do timer como os Ajustes pedem (rodada 24): um selo (ou ponto) só
  const esp = espacoNoRecolhido(snap, snap.grupos.flatMap((g) => g.timers).find((x) => x.id === t.id) ?? t);
  const estado = estadoDoSelo(t, sit);
  const rotulo = sigla === null ? null : [esp.espaco ? TEXTOS.dicaPontoEspaco(t.nome, esp.espaco.nome) : t.nome, estado?.dica].filter(Boolean).join('\n');
  // no "Siglas", o vão da linha também diz de quem ela é; no lembrete, o que fazer (que já traz o nome)
  const dica = lembrete || rotulo;
  const quem = sigla === null
    ? `${pontoRecolhido(t, esp, estado)}${nomeRecolhido(t, sit, esp, coluna)}`
    : `${pontoRecolhido(t, esp, estado, { dica: rotulo, vez: esperaVoce(t.etiqueta) })}<span class="sg" title="${esc(rotulo)}" aria-hidden="true">${esc(sigla)}</span>`;
  return `<div class="dk${t.rodando ? '' : ' parado'}" style="${varsDaCor('--c', t.cor)}${corDaReuniao()}"${dica ? ` title="${esc(dica)}"` : ''}>${quem}<span class="t mono" data-hm="${t.id}"${t.desde ? ` title="${esc(t.desde)}"` : ''}>${relogioDoRecolhido(t.ms)}</span>${fim}</div>`;
}

/**
 * O sinal do "Só o total" (spec 039): um ponto na cor de cada timer que roda (até 3, depois "+N") e o
 * sino coral com quantos esperam você. Não é botão (o ⤢ abre o expandido): a dica diz quais são.
 */
function sinalRecolhido(agora) {
  const s = sinalDoDock(snapDoRecolhido(snap), comSituacao(), agora);
  if (!s) return '';
  const pontos = s.cores.map((c) => `<i style="${varsDaCor('--c', c)}"></i>`).join('');
  const mais = s.mais ? `<span>+${s.mais}</span>` : '';
  const vez = s.esperando ? `<span class="vez">${icone('sino')}${s.esperando}</span>` : '';
  return `<div class="dsinal" role="img" title="${esc(s.dica)}" aria-label="${esc(s.leitor)}">${pontos}${mais}${vez}</div>`;
}

function recolhido(agora) {
  const sit = comSituacao();
  // spec 040: os timers, o "+N", as siglas e o sinal são os da aba do dock
  const daAba = snapDoRecolhido(snap);
  // spec 039: o que o recolhido mostra e a forma dele (o "Só o total" é igual nas duas)
  const mostra = mostraDoDock(snap);
  const soTotal = mostra === 'so_total';
  const coluna = !soTotal && formaDoDock(snap) === 'coluna';
  const lista = soTotal ? [] : timersParaDock(daAba, agora, sit);
  const siglas = mostra === 'siglas' ? siglasDoDock(lista) : null;
  const fora = soTotal ? null : textoDosDeFora(daAba, sit, agora);
  // o "+N" (spec 030): cada parte num <span>, e a parte "esperando" (a sua vez) no coral
  const partes = fora?.partes.map((p) => `<span${p.vez ? ' class="vez"' : ''}>${esc(p.texto)}</span>`).join(' · ');
  const timers =
    lista.map((t) => timerRecolhido(t, sit, coluna, siglas ? siglas.get(t.id) : null)).join('') +
    (fora ? `<span class="dmais" title="${esc(fora.dica)}">${partes}</span>` : '');
  const dois = snap.config.dock_botoes === 'dois'
    ? `<button class="dbt" data-acao="abrir" title="${TEXTOS.abrirOApp}" aria-label="${TEXTOS.abrirOApp}">${icone('abrir')}</button>`
    : '';
  const p = snap.perguntas[0];
  // a pergunta de sessão nova tem o cartão mais largo (rodada 27, opção A: 25rem, 400 px)
  const ask = p ? `<div class="ask${perguntaGrande(p) ? ' sn' : ''}" data-pergunta="${p.id}">${htmlDaPergunta(p)}</div>` : '';
  // o "hoje" é o da aba do dock (spec 038); com 2 ou mais espaços, o botão do espaço vem antes dele
  // (spec 040), e o menu aberto fica embaixo da pílula ou, na coluna, colado na barra, por cima dos
  // primeiros timers (sem timer, embaixo também: a pílula não alarga, e o botão não sai de baixo do mouse)
  const estreito = coluna && siglas !== null;
  const espaco = botaoDoEspaco(snap, agora, { comSituacao: sit, aberto: menuEspaco, comNome: coluna, estreito });
  const dentro = coluna && lista.length > 0;
  const menu = menuEspaco ? menuDoEspaco(snap, agora, { comSituacao: sit, estreito: estreito && dentro }) : '';
  const tot = totalDoDock(snap, agora);
  const total = `${espaco}<div class="dtot" title="${esc(tot.dica)}">${TEXTOS.hojeMin} <b class="mono" data-total-dia>${tot.texto}</b></div>`;
  const botoes = `<button class="dbt" data-acao="expandir" title="${TEXTOS.expandir}" aria-label="${TEXTOS.expandirODock}">${icone('expandir')}</button>${dois}`;
  // a coluna (spec 039), na ordem da importância: a barra, os timers e o "+N". Perto da borda de baixo,
  // o CSS a mostra de baixo para cima. Sem timer à vista, só a barra
  const pilula = coluna
    ? `<div class="pilula coluna${siglas ? ' siglas' : ''}${lista.length ? '' : ' vazia'}"><div class="dbar">${marcaDeTeste()}${total}${botoes}</div>${menu && dentro ? `<div class="dsob"><div class="dlinhas">${timers}</div>${menu}</div>` : timers}</div>`
    : `<div class="pilula">${marcaDeTeste()}${soTotal ? sinalRecolhido(agora) : ''}${timers}${total}${botoes}</div>`;
  // o par da pílula com o menu de fora: ele encosta no lado do botão, que fica no fim dela
  return `${menu && !dentro ? `<div class="dpm">${pilula}${menu}</div>` : pilula}${ask}${avisoDeLigacao('dav')}`;
}

/** Os avisos de ligada sozinha que ainda valem (o núcleo diz até quando). */
const avisosAgora = () => (snap?.avisos ?? []).filter((a) => Date.now() < a.ate);

/**
 * "Ligada a Flow pela pasta · Trocar": uma regra de pasta (ou a conversa anterior) acabou de ligar
 * uma sessão sozinha. Uma linha discreta por ~15 s; "Trocar" abre o "Ligar a um timer" dela.
 */
function avisoDeLigacao(classe) {
  // o mais recente, se houver mais de um
  const a = avisosAgora().reduce((x, y) => (x && x.ate >= y.ate ? x : y), null);
  if (!a) return '';
  const dica = `${a.sessao_nome}${a.cwd ? ` — ${a.cwd}` : ''}`;
  return `<div class="${classe}" role="status" title="${esc(dica)}"><span>${esc(a.texto)}</span> · <button data-acao="trocar" data-sessao="${esc(a.sessao_id)}">${TEXTOS.trocar}</button></div>`;
}

/** Redesenha quando o aviso de ligada sozinha vence. */
let avisoVenceId = null;
function vencerAvisos() {
  clearTimeout(avisoVenceId);
  const ates = avisosAgora().map((a) => a.ate);
  if (ates.length) avisoVenceId = setTimeout(desenhar, Math.min(...ates) - Date.now() + 50);
}

/** Sessões ligadas a timers, sem repetir (o snapshot as traz dentro de cada timer). */
function sessoesLigadas() {
  const m = new Map();
  for (const t of todosTimers()) for (const s of t.sessoes) m.set(s.id, s);
  return m;
}

/**
 * A conversa aberta no Claude que está contando leitura (o núcleo reconhece pelo título):
 * "lendo", ou "escrevendo" com o foco na caixa de mensagem dela.
 */
function lendoAgora() {
  if (!snap.lendo) return '';
  const nome = sessoesLigadas().get(snap.lendo)?.nome ?? TEXTOS.umaSessaoDoClaude;
  return `<div class="dx-lendo" title="${esc(nome)}">${snap.escrevendo ? TEXTOS.escrevendoEm : TEXTOS.lendoEm}: <b>${esc(nome)}</b></div>`;
}

/**
 * Situação por extenso numa linha do expandido ("Claude trabalhando", "você lendo", "manual +
 * esperando você", "segundo plano"...). O lembrete fica pelo tempo do app (Ajustes → "Lembretes
 * no dock"; até a virada do dia por padrão). Com mais de 20 letras, a segunda parte vira o ícone dela.
 */
function situacaoExpandido(t) {
  const e = comSituacao() ? etiquetaComposta(t, Date.now(), esperaAppAtual(), 'longa') : null;
  return e ? `<span class="sit ${e.p1.k}" title="${esc(e.dica ?? e.texto)}">${htmlEtiqueta(e, 20)}</span>` : '';
}

/**
 * Uma linha do expandido (a dos grupos e a da faixa "Recentes"): o nome (com a `dica`), a situação,
 * o tempo, o ■ (sem ele com a caixa do Ajustes desligada; spec 030), o 👥 e o ▶; numa aba de espaço,
 * sem o ponto do espaço (todas são dele).
 */
function linhaExpandido(t, agora, aba, dica = t.nome) {
  return (
    `<div class="dx-r${t.rodando ? ' on' : ''}" style="${varsDaCor('--c', t.cor)}${corDaReuniao()}"><i></i>${pontoDoEspaco(snap, t, aba)}<span class="nm" title="${esc(dica)}">${esc(t.nome)}</span>${situacaoExpandido(t)}<span class="t mono" data-tempo="${t.id}"${tituloDoTempo(t, agora)}>${relogio(msDoTimer(t, agora))}</span>${comEncerrar() ? botaoEncerrar(t, 'p', true) : ''}${botaoReuniao(t, 'p')}${botaoPlay(t, 'p')}</div>` +
    // com mais de uma atividade no dia: o tempo de cada uma, numa sublinha pequena
    linhaDivisao(t, agora, 'dx-at')
  );
}

function expandidoHtml(agora) {
  const n = snap.rodando;
  // spec 038: a lista da aba do dock
  const aba = abaDoDock(snap);
  const daAba = gruposDaAba(snap, aba).filter((g) => g.timers.length);
  const grupos = daAba
    .map((g) => `<div class="dx-g">${esc(nomeDoGrupo(snap, g, aba))}</div>` + g.timers.map((t) => linhaExpandido(t, agora, aba)).join(''))
    .join('');
  // spec 038 (US 038.3, a R1): a faixa "Recentes" antes dos grupos (que seguem iguais), com a dica
  // "<timer> · <grupo>" para saber de onde ele é sem descer até o grupo; para o leitor de tela, um
  // grupo com o nome do cabeçalho (os botões repetem os dos grupos)
  const recentes = recentesDoDock(daAba.flatMap((g) => g.timers));
  const grupoDe = (t) => daAba.find((g) => g.timers.includes(t));
  const faixa = recentes.length
    ? `<div class="dx-rec" role="group" aria-labelledby="dx-recentes"><div class="dx-g" id="dx-recentes">${TEXTOS.recentes}</div>${recentes.map((t) => naFaixa(linhaExpandido(t, agora, aba, `${t.nome} · ${nomeDoGrupo(snap, grupoDe(t), aba)}`))).join('')}</div>`
    : '';
  // uma pergunta por vez (como no recolhido): a lista de timers fica sempre à vista
  const [p, ...resto] = snap.perguntas;
  const mais = resto.length
    ? `<small class="dx-mais">${TEXTOS.perguntasDepois(resto.length)}</small>`
    : '';
  const pergunta = p ? `<div class="dx-ask${perguntaGrande(p) ? ' sn' : ''}">${htmlDaPergunta(p)}${mais}</div>` : '';
  // o aviso de ligada sozinha vem antes da pergunta: dura só ~15 s e não pode ficar rolado para fora.
  // Spec 016 (1A): o programa ou o site em foco que não conta, depois do "lendo:"
  const asks = avisoDeLigacao('dx-aviso') + pergunta + lendoAgora() + linhaDoAgora(snap.foco_agora);
  // com algo rodando, o "Pausar tudo" toma o lugar da contagem (as linhas acesas já mostram quais).
  // Spec 038: pausa todos os espaços, e a dica diz o que roda fora da aba
  const pausarTudo = n ? `<button class="dpa" data-acao="pausar-tudo" title="${esc(dicaPausarTudoDoDock(snap, aba))}">${TEXTOS.pausarTudo}</button>` : '';
  const total = totalDoDock(snap, agora);
  // as abas logo abaixo do topo (o número delas segue a situação dos Ajustes, como as linhas), e a
  // lista é o painel da aba escolhida (o padrão da WAI-ARIA); vazio, o painel entra no Tab
  const abas = htmlAbas(snap, aba, { classe: 'dx-abas', idDaAba: idDaAbaDoDock, painel: ID_PAINEL_DO_DOCK, numero: { agora, comSituacao: comSituacao() } });
  const painel = abas ? ` id="${ID_PAINEL_DO_DOCK}" role="tabpanel" aria-labelledby="${idDaAbaDoDock(aba)}"${grupos ? '' : ' tabindex="0"'}` : '';
  return `<div class="dx-top">${marcaDeTeste()}<b class="mono" data-total-dia title="${esc(total.dica)}">${total.texto}</b><small>${TEXTOS.hojeMin}</small><span class="sp"></span>
  ${pausarTudo}
  <button class="dbt" data-acao="recolher" title="${TEXTOS.recolher}" aria-label="${TEXTOS.recolherODock}">${icone('recolher')}</button>
  <button class="dbt" data-acao="ajustes" title="${TEXTOS.ajustesDica}" aria-label="${TEXTOS.ajustesDica}">${icone('engrenagem')}</button></div>
${abas}
${asks ? `<div class="dx-asks" data-tauri-drag-region="false">${asks}</div>` : ''}
<div class="dx-lista"${painel} data-tauri-drag-region="false">${faixa}${grupos || `<p class="dx-vazio">${esc(textoSemTimers(snap, aba))}</p>`}</div>
<button class="dx-open" data-acao="abrir">${TEXTOS.abrirOApp}</button>
<button class="grip" data-acao="redimensionar" title="${TEXTOS.redimensionar}" aria-label="${TEXTOS.redimensionarODock}" tabindex="-1"></button>`;
}

// Spec 008 (US 008.4): o clique no dock sempre pega. O mesmo desenho não toca no DOM (o hover, a
// dica e o foco ficam), e com o mouse apertado no dock o desenho novo espera o soltar (redesenho.js).
const redesenho = criarRedesenho({
  raiz,
  montar: desenhoAtual,
  // a lista do expandido, a pergunta do recolhido quando ela rola (spec 039) e o menu do espaço com
  // muitos espaços (spec 040)
  rolavel: ['.dx-lista', '.rec > .ask', '.mesp'],
  // os números do relógio, que o desenho igual não traz, e o aviso que vence
  depois: () => {
    marcarRolagem();
    marcarArrastar();
    andar();
    vencerAvisos();
    levarFoco();
  },
});

/** O desenho de agora (a etapa e o HTML dela); nulo antes do primeiro estado. */
function desenhoAtual() {
  if (!snap || expandido === null) return null;
  const agora = Date.now();
  return { classe: expandido ? 'exp' : 'rec', html: expandido ? expandidoHtml(agora) : recolhido(agora) };
}

function desenhar() {
  redesenho.pedir();
}

// ---- o menu do espaço do recolhido (spec 040, US 040.2) ----

const ITENS_DO_MENU = '.mesp [data-acao="espaco"]';

/** O foco que esperava o desenho (com o Enter apertado, ele só sai ao soltar a tecla). */
function levarFoco() {
  if (!focoDepois) return;
  const sel = focoDepois;
  focoDepois = null;
  const el = raiz.querySelector(sel);
  el?.focus({ preventScroll: true });
  // com muitos espaços, o menu rola: o escolhido à vista. Só o menu: com a janela ainda pequena, a
  // página não pode rolar junto
  const menu = el?.closest('.mesp');
  if (menu) menu.scrollTop = el.offsetTop - (menu.clientHeight - el.offsetHeight) / 2;
}

/** O item do espaço escolhido, onde o foco entra no menu (o padrão de menu da WAI-ARIA). */
const ITEM_ESCOLHIDO = `${ITENS_DO_MENU}[aria-checked="true"]`;

function abrirMenuDoEspaco() {
  menuEspaco = true;
  focoDepois = ITEM_ESCOLHIDO;
  desenhar();
}

/** Com o menu à vista e o foco fora dos itens (o 2º clique no botão, um clique no respiro): de volta a eles. */
function voltarAoMenu() {
  focoDepois = ITEM_ESCOLHIDO;
  levarFoco();
}

/** Fecha o menu; `foco`: devolve o foco ao botão dele (a escolha, o Esc e o Tab; o clique fora, não). */
function fecharMenuDoEspaco(foco = false) {
  if (!menuEspaco) return;
  menuEspaco = false;
  focoDepois = foco ? '[data-acao="menu-espaco"]' : null;
  desenhar();
}

/** As teclas do menu e do botão dele: ↓ ou ↑ no botão abre; no menu, as do `itemVizinho`, o Esc e o Tab. */
function teclaNoMenuDoEspaco(ev) {
  if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
  const item = ev.target.closest?.(ITENS_DO_MENU);
  const noBotao = Boolean(ev.target.closest?.('[data-acao="menu-espaco"]'));
  // segurar o Enter repete o clique: o menu abriria e fecharia sem parar
  if (ev.key === 'Enter' && ev.repeat && (item || noBotao)) {
    ev.preventDefault();
    return;
  }
  // o Tab segue do botão para o próximo da pílula
  if (menuEspaco && (ev.key === 'Escape' || ev.key === 'Tab')) {
    fecharMenuDoEspaco(true);
    return;
  }
  if (!item) {
    if ((ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') || !(menuEspaco || noBotao)) return;
    ev.preventDefault();
    if (menuEspaco) voltarAoMenu();
    else abrirMenuDoEspaco();
    return;
  }
  const itens = [...raiz.querySelectorAll(ITENS_DO_MENU)];
  const i = itemVizinho(itens.indexOf(item), itens.length, ev.key);
  if (i === undefined) return;
  ev.preventDefault();
  itens[i].focus();
}

// ---- avisos fora do dock (rodada 15) ----
// As faixas do dock (o "Flow encerrado. Desfazer", um erro) aparecem numa janela pequena só
// delas, logo abaixo do dock (ou acima), sem pegar o foco; com o dock escondido, na janela
// principal. O "Desfazer" continua sendo do dock: o clique volta para cá (`aviso-clicado`).
// Um aviso de cada vez: o novo toma o lugar.
let avisoAtual = null;

// não chamar o parâmetro de `aoClicar`: esse nome é o tratador dos cliques do dock.
// `extra`: o segundo botão e o que ele faz (`botao2`, `acao2`) e `aoSair(motivo)`, que roda uma
// vez quando o aviso sai: "venceu" (o prazo), "clique" ou "interrompido" (outro aviso no lugar).
function avisoForaDoDock(msg, botao = null, acao = null, ms = 4000, extra = {}) {
  if (avisoAtual) sairDoAviso(avisoAtual, 'interrompido');
  const id = Date.now() * 1000 + Math.floor(Math.random() * 1000);
  const vence = setTimeout(() => fecharAviso(id), ms);
  avisoAtual = { id, acao, vence, acao2: extra.acao2 ?? null, aoSair: extra.aoSair ?? null };
  const tema = document.documentElement.dataset.tema;
  // o aviso no tamanho do dock (spec 030)
  const aviso = { id, texto: msg, botao, botao2: extra.botao2 ?? null, ms, tema, lang: document.documentElement.lang, tamanho: document.documentElement.dataset.tamanho };
  chamar('aviso_mostrar', { aviso }).catch((e) => console.error('worktimer: aviso_mostrar', e));
  return null;
}

function sairDoAviso(a, motivo) {
  clearTimeout(a.vence);
  const f = a.aoSair;
  a.aoSair = null;
  f?.(motivo);
}

function fecharAviso(id, motivo = 'venceu') {
  if (avisoAtual?.id === id) {
    sairDoAviso(avisoAtual, motivo);
    avisoAtual = null;
  }
  chamar('aviso_fechar', { id }).catch(() => {});
}

// spec 016: a regra criada pela lista que o dock pediu (a janela principal volta a se esconder): a
// faixa "Blender passa a contar em Trabalho." com o "Desfazer" sai aqui, com os avisos do dock. O
// "Desfazer" só chama os dois comandos das regras (o `desfazerDaRegra`)
const DESFAZ_REGRA = ['salvar_regra_janela', 'remover_regra_janela'];
window.__TAURI__.event.listen('faixa-de-regra', ({ payload }) => {
  const desfazer = DESFAZ_REGRA.includes(payload?.desfazer?.[0]) ? payload.desfazer : null;
  if (!payload?.texto) return;
  if (desfazer) faixa(payload.texto, TEXTOS.desfazer, () => chamar(desfazer[0], desfazer[1]), 10_000);
  else faixa(payload.texto);
});

window.__TAURI__.event.listen('aviso-clicado', async (ev) => {
  const a = avisoAtual;
  const { id, qual } = typeof ev.payload === 'object' && ev.payload ? ev.payload : { id: ev.payload, qual: 1 };
  const acao = qual === 2 ? a?.acao2 : a?.acao;
  if (!a || a.id !== id || !acao) return;
  clearTimeout(a.vence);
  try {
    await acao();
    fecharAviso(a.id, 'clique');
  } catch (e) {
    console.error('worktimer: aviso', e);
    avisoForaDoDock(typeof e === 'string' ? e : TEXTOS.naoDeuCerto);
  }
});
usarFaixa(avisoForaDoDock);

// ---- a leitura no app do Claude falhando (spec 001) ----
// Uma vez por falha (pelo instante em que começou), na janela de aviso, com o "Entendi". A linha
// dos Ajustes segue mostrando enquanto durar. Spec 034 (revisão M2): a falha agora continua depois
// de reabrir o Chronn, e a chave da avisada fica guardada para não avisar de novo.
const AVISO_LEITURA_MS = 20_000;
const CHAVE_LEITURA_AVISADA = 'worktimer.leitura-avisada';
let leituraAvisada = (() => {
  try {
    return localStorage.getItem(CHAVE_LEITURA_AVISADA);
  } catch {
    return null;
  }
})();
function verLeituraApp(s) {
  const a = avisoDaLeituraApp(s.leitura_app, leituraAvisada, s.dia_inicio);
  if (!a) return;
  leituraAvisada = a.chave;
  try {
    localStorage.setItem(CHAVE_LEITURA_AVISADA, a.chave);
  } catch {
    // sem o armazenamento, avisa de novo ao reabrir (como antes)
  }
  avisoForaDoDock(a.texto, TEXTOS.entendi, async () => {}, AVISO_LEITURA_MS);
}

// ---- os hooks que saíram do settings.json (spec 036) ----
// Uma vez por saída (o lugar e o "desde"), na janela de aviso: a pergunta ("Religar" e "Religar
// sempre sozinho"), os de outra versão (só o "Religar", decisão 15), o problema (com o "Entendi";
// a briga e a falha, com o "Religar") ou os hooks religados sozinhos (sem botão, some sozinho). Um de cada vez, sem tirar outro aviso do lugar: com um à
// vista, tenta de novo daqui a pouco.
const AVISO_HOOKS_MS = 30_000;
const AVISO_RELIGADOS_MS = 8_000;
const hooksVistos = new Set();
let hooksDeNovo = null;
function verHooks(s) {
  clearTimeout(hooksDeNovo);
  const [a, ...resto] = avisosDosHooks(s, hooksVistos);
  if (!a) return;
  const deNovo = (ms) => {
    clearTimeout(hooksDeNovo);
    hooksDeNovo = setTimeout(() => snap && verHooks(snap), ms);
  };
  if (avisoAtual) return deNovo(2_000);
  hooksVistos.add(a.chave);
  const religar = async () => chamar('hooks_religar', { lugar: a.lugar });
  const extra = { aoSair: () => resto.length && deNovo(500) };
  if (a.tipo === 'pergunta') {
    const sempre = async () => chamar('hooks_religar_sempre', { lugar: a.lugar });
    avisoForaDoDock(a.texto, TEXTOS.religar, religar, AVISO_HOOKS_MS, { ...extra, botao2: TEXTOS.religarSempre, acao2: sempre });
  } else if (a.tipo === 'antigos' || a.tipo === 'briga' || a.tipo === 'falhou') {
    avisoForaDoDock(a.texto, TEXTOS.religar, religar, AVISO_HOOKS_MS, extra);
  } else if (a.tipo === 'problema') {
    avisoForaDoDock(a.texto, TEXTOS.entendi, async () => {}, AVISO_HOOKS_MS, extra);
  } else {
    avisoForaDoDock(a.texto, null, null, AVISO_RELIGADOS_MS, extra);
  }
}

// ---- o aviso de uma vez da contagem anônima (spec 037) ----
// Na janela de aviso, como os dos hooks: um de cada vez (com outro aviso à vista, tenta de novo
// daqui a pouco) e no máximo uma vez por abertura; tirado do lugar por outro aviso, volta depois.
// "Entendi" e "Desligar a contagem" são a resposta (o núcleo grava, e só então a contagem sai:
// D2); o prazo vencido não é, e o aviso volta na próxima abertura.
const AVISO_CONTAGEM_MS = 60_000;
let contagemMostrada = false;
let contagemDeNovo = null;
function verContagem(s) {
  clearTimeout(contagemDeNovo);
  if (contagemMostrada) return;
  const a = avisoDaContagem(s.config);
  if (!a) return;
  if (avisoAtual) {
    contagemDeNovo = setTimeout(() => snap && verContagem(snap), 2_000);
    return;
  }
  contagemMostrada = true;
  avisoForaDoDock(a.texto, TEXTOS.entendi, () => chamar('contagem_aviso', { desligar: false }), AVISO_CONTAGEM_MS, {
    botao2: TEXTOS.desligarContagem,
    acao2: () => chamar('contagem_aviso', { desligar: true }),
    aoSair: (motivo) => {
      // outro aviso tomou o lugar: este volta quando a vez chegar
      if (motivo === 'interrompido') {
        contagemMostrada = false;
        contagemDeNovo = setTimeout(() => snap && verContagem(snap), 2_000);
      }
    },
  });
}

// ---- dicas (rodada 16) ----
// O que acontece no dock (com ele à vista) mostra a dica na janela de aviso, por 15 s ou até o
// clique. A janela principal à vista pede antes (a do dock espera 1,5 s). O núcleo dá a vez, uma
// dica por vez no app inteiro, e segura as dicas durante o tour ou um diálogo na principal.
const DICA_NO_DOCK_MS = 15_000;
const ESPERA_DA_PRINCIPAL_MS = 1_500;

/** A dica à vista na janela de aviso: `{ id, aviso }` (para o núcleo fechar no meio). */
let dicaAtual = null;

const dicaNoAviso = (id, texto) =>
  new Promise((ok) => {
    let saiu = false;
    const sair = (r) => {
      if (!saiu) {
        saiu = true;
        if (dicaAtual?.id === id) dicaAtual = null;
        ok(r);
      }
    };
    avisoForaDoDock(texto, TEXTOS.entendi, async () => sair('entendi'), DICA_NO_DOCK_MS, {
      botao2: TEXTOS.naoMostrarDicas,
      acao2: async () => {
        await chamar('dicas_ligar', { ligadas: false });
        sair('desligar');
      },
      // o prazo conta como vista; outro aviso no lugar, não (volta depois)
      aoSair: (motivo) => sair(motivo === 'venceu' ? 'venceu' : motivo === 'clique' ? 'entendi' : 'interrompida'),
    });
    dicaAtual = { id, aviso: avisoAtual?.id };
  });

const dicas = criarFila({
  ligadas: () => snap?.config?.dicas_ligadas !== false,
  vistas: () => snap?.config?.dicas_vistas ?? [],
  // o dock à vista e sem outro aviso na janela de aviso
  podeMostrar: () => !document.hidden && !avisoAtual,
  reivindicar: (id) => chamar('dica_reivindicar', { id }).catch(() => 'esperar'),
  mostrar: (id) => dicaNoAviso(id, DICAS[id].texto(snap)),
  concluir: (id, vista) => chamar('dica_saiu', { id, vista }).catch((e) => console.error('worktimer: dica_saiu', e)),
});
// o núcleo fechou a dica à vista (a janela principal ficou ocupada: o tour, um diálogo)
window.__TAURI__.event.listen('dica-fechar', ({ payload }) => {
  if (dicaAtual && dicaAtual.id === payload) fecharAviso(dicaAtual.aviso, 'interrompido');
});
// a página do dock (re)começou: a dica que ela mostrava antes de recarregar não prende a vez
chamar('dicas_pagina_comecou').catch(() => {});
/** As dicas a oferecer daqui a pouco (a janela principal à vista pede antes). */
const agendadas = new Set();
/**
 * As dicas do estado de agora. A cada estado: a vista e a que já está na fila não entram de novo,
 * e "Mostrar as dicas de novo" vale na hora (revisão).
 */
function verDicas(s) {
  for (const id of gatilhos(s)) {
    if (agendadas.has(id) || DICAS[id]?.soNaPrincipal) continue;
    agendadas.add(id);
    setTimeout(() => {
      agendadas.delete(id);
      dicas.oferecer(id);
    }, ESPERA_DA_PRINCIPAL_MS);
  }
}
setInterval(() => dicas.tentar(), 2_000);

// o passo do dock no tour da janela principal (rodada 16): uma borda suave pisca, sem foco
window.__TAURI__.event.listen('piscar', (ev) => document.body.classList.toggle('piscando', Boolean(ev.payload)));

/** A cada segundo: só os textos dos números, e só os que mudaram (nada de refazer o HTML). */
function andar() {
  if (!snap) return;
  const agora = Date.now();
  // o total da aba do dock (spec 038), da mesma fonte do desenho
  const total = totalDoDock(snap, agora);
  for (const el of raiz.querySelectorAll('[data-total-dia]')) {
    trocarTexto(el, total.texto);
    // no recolhido, a dica fica no "hoje 31min" inteiro
    const alvo = el.closest('.dtot') ?? el;
    trocarTitulo(alvo, total.dica);
  }
  // spec 040: o total de cada espaço no menu do recolhido
  for (const el of raiz.querySelectorAll('.mesp [data-total-aba]')) {
    trocarTexto(el, totalDoEspaco(snap, el.dataset.totalAba === '' ? null : Number(el.dataset.totalAba), agora).texto);
  }
  for (const t of todosTimers()) {
    // o número do timer (desde o zerar), com "desde …" na dica
    const ms = msDoTimer(t, agora);
    const dica = dicaDoTempo(t, agora);
    for (const el of raiz.querySelectorAll(`[data-tempo="${t.id}"], [data-hm="${t.id}"]`)) {
      trocarTexto(el, el.dataset.hm !== undefined ? relogioDoRecolhido(ms) : relogio(ms));
      if (dica) trocarTitulo(el, dica);
    }
    // a dica da sublinha por atividade (spec 008: o desenho igual fica com a de antes)
    for (const el of raiz.querySelectorAll(`[data-divisao="${t.id}"]`)) trocarTitulo(el, dicaDoTempo(t, agora, TEXTOS.porAtividade));
  }
  // as sublinhas por atividade do expandido (só quando o texto muda)
  andarAtividades(raiz, todosTimers(), agora);
}

// ---- tamanho da janela ----

// O recolhido mede o conteúdo e pede a largura/altura certas (o núcleo segura a borda do lado
// em que o dock está). No expandido o tamanho é o do usuário.
let medidaEnviada = '';
let medirId = null;
/**
 * Com o menu do espaço à vista (spec 040), o dock não arrasta: apertar fora do menu só o fecha. Ele sai
 * da página ao soltar, e o lugar escolhido seria gravado com a altura dele (a pílula pularia).
 */
function marcarArrastar() {
  raiz.setAttribute('data-tauri-drag-region', raiz.querySelector('.mesp') ? 'false' : 'deep');
}
/** A pergunta do recolhido que rola (spec 039) não arrasta a janela: a barra de rolagem é dela. */
function marcarRolagem() {
  const ask = raiz.querySelector('.rec > .ask');
  if (!ask) return;
  if (ask.scrollHeight > ask.clientHeight + 1) ask.setAttribute('data-tauri-drag-region', 'false');
  else ask.removeAttribute('data-tauri-drag-region');
}
function medir() {
  // spec 039: o recolhido não passa da altura útil do monitor dele (numa tela pequena, a pergunta rola)
  document.documentElement.style.setProperty('--tela-h', `${window.screen.availHeight}px`);
  marcarRolagem();
  clearTimeout(medirId);
  medirId = setTimeout(async () => {
    if (expandido !== false) return;
    const r = raiz.getBoundingClientRect();
    const larg = Math.ceil(r.width);
    const alt = Math.ceil(r.height);
    const chave = `${larg}x${alt}`;
    if (!larg || !alt || chave === medidaEnviada) return;
    medidaEnviada = chave;
    aplicarLado(await agir('dock_ajustar', { larg, alt }));
  }, 60);
}
new ResizeObserver(medir).observe(raiz);

let guardarId = null;
function guardar() {
  clearTimeout(guardarId);
  guardarId = setTimeout(async () => {
    try {
      // meio segundo sem mexer: o redimensionamento (se havia) acabou
      redimensionando = false;
      const w = janela();
      const [p, s] = await Promise.all([w.outerPosition(), w.outerSize()]);
      aplicarLado(await chamar('dock_guardar', { x: p.x, y: p.y, larg: s.width, alt: s.height }));
      // o monitor de agora pode ter outra altura (spec 039)
      medir();
    } catch (e) {
      console.error('worktimer: dock_guardar falhou', e);
    }
  }, 500);
}

async function mudarEtapa(exp) {
  if (exp === expandido) return;
  expandido = exp;
  if (snap) snap = ordemPorUso.refazer(snap);
  menuEspaco = false;
  medidaEnviada = '';
  desenhar();
  aplicarLado(await agir('dock_etapa', { expandido: exp }));
  if (!exp) medir();
  // a primeira vez que o dock expande: arrastar, recolher, esconder (rodada 16)
  else dicas.oferecer('dock_expande');
}

// ---- cliques ----

/**
 * "+ Novo timer…" (da pergunta ou do "Ligar a um timer"): o diálogo abre na janela principal. `d`:
 * o `dataset` do botão, com o "Sempre que for na pasta" da pergunta de sessão nova (rodada 27).
 */
const novoTimerDaSessao = (sessaoId, d = {}) => agir('pedir_novo_timer', { sessao_id: sessaoId, ...sempreDoBotao(d) });

/** "Ligar a um timer" da sessão; no recolhido, o dock expande enquanto o diálogo está aberto. */
/**
 * O "Ligar a um timer" (o "Escolher timer…", o "Outro timer…", o "Trocar") abre na janela
 * principal, que vem para a frente; o dock não abre diálogos (rodada 16).
 */
const escolherTimer = (pedido) => agir('pedir_ligar_sessao', { pedido });

/**
 * Spec 038 (US 038.1): a aba do dock troca na hora (a config daqui e o desenho) e fica na config
 * dele (`dock_aba`), sem mexer na aba da janela principal.
 */
async function escolherAba(id) {
  if (!snap || id === abaDoDock(snap)) return;
  snap.config = { ...snap.config, dock_aba: id };
  snap = ordemPorUso.refazer(snap);
  desenhar();
  await agir('dock_aba', { espaco_id: id });
}

async function aoClicar(ev) {
  if (ev.target.closest('.dlg-fundo, .faixa')) return;
  const alvo = ev.target.closest('[data-acao]');
  if (!alvo || !snap || Date.now() < travaAte || (ev.detail > 1 && cliqueNoMenu)) return;
  // spec 039: na coluna, os botões ficam um embaixo do outro. O segundo clique de um duplo, com as
  // linhas já noutra ordem, não vale no timer que veio parar sob o mouse
  const naColuna = ev.target.closest('.coluna .dk') ? alvo.dataset.timer : null;
  if (naColuna !== null && ev.detail > 1 && naColuna !== timerDoClique) return;
  timerDoClique = naColuna;
  const d = alvo.dataset;
  // spec 038: um botão da faixa "Recentes" (o ▶, o ⏸, o 👥) liga ou para o timer, e a faixa se
  // reordena sob o mouse; como no ■, o 2º clique de um duplo clique cairia noutro timer
  if (d.lugar === 'recentes') travaAte = Date.now() + TRAVA_MS;
  switch (d.acao) {
    case 'play':
      await agir('play', { timer_id: Number(d.timer) });
      break;
    case 'pausar':
      await agir('pausar', { timer_id: Number(d.timer) });
      break;
    case 'reuniao':
      await agir('play_atividade', { timer_id: Number(d.timer), atividade_id: REUNIAO });
      break;
    case 'parar-reuniao':
      await agir('parar_atividade', { timer_id: Number(d.timer), atividade_id: REUNIAO });
      break;
    case 'encerrar': {
      const id = Number(d.timer);
      const nome = todosTimers().find((t) => t.id === id)?.nome;
      travaAte = Date.now() + TRAVA_MS;
      if (!(await agir('encerrar', { timer_id: id }))) break;
      // recolhido ou expandido: o "Desfazer" fica no aviso fora do dock (rodada 15)
      faixaEncerrado(id, nome);
      break;
    }
    case 'pausar-tudo':
      await agir('pausar_tudo');
      break;
    case 'aba':
      await escolherAba(espacoDoBotao(alvo));
      break;
    // spec 040: o botão do espaço do recolhido abre e fecha o menu; o 2º clique de um duplo não o fecha
    // (só devolve ao menu o foco que o mouse levou)
    case 'menu-espaco':
      if (ev.detail > 1) {
        if (menuEspaco) voltarAoMenu();
      } else if (menuEspaco) fecharMenuDoEspaco(true);
      else abrirMenuDoEspaco();
      break;
    case 'espaco':
      fecharMenuDoEspaco(true);
      await escolherAba(espacoDoBotao(alvo));
      break;
    case 'expandir':
      await mudarEtapa(true);
      break;
    case 'recolher':
      await mudarEtapa(false);
      break;
    case 'abrir':
      await agir('abrir_app');
      break;
    case 'ajustes': // os ajustes moram na janela principal
      await agir('abrir_ajustes');
      break;
    case 'responder':
      await agir('responder', { pergunta_id: Number(d.pergunta), valor: d.valor });
      break;
    case 'novo-timer':
      // a janela principal abre com o "Novo timer" já preenchido; a pergunta fica até salvar
      await novoTimerDaSessao(d.sessao, d);
      break;
    case 'outro':
      await escolherTimer(pedidoDeLigar(d));
      break;
    // spec 016: o "Ligar" da linha "agora" e o "Escolher o timer…" da pergunta do programa novo abrem
    // a lista na janela principal, como o "Outro timer…"; o "+ Novo timer…" abre o "Novo timer" lá
    case 'ligar-programa':
      await escolherTimer(pedidoDoPrograma(d));
      break;
    case 'novo-timer-programa':
      await escolherTimer({ ...pedidoDoPrograma(d), abrir_novo: true });
      break;
    case 'nao-contar':
      await naoContarDaPergunta(d, agir, faixa);
      break;
    case 'trocar': {
      // a sessão já tem timer (sem pergunta): o "+ Novo timer…" não entra. O aviso diz o timer
      // dela, para o caso de ela não vir na lista de sessões recentes
      const a = (snap.avisos ?? []).find((x) => x.sessao_id === d.sessao);
      await escolherTimer(pedidoDeLigar(d, a));
      break;
    }
  }
}

/** A alça do canto redimensiona o expandido. Apertar fora do menu do espaço o fecha (o arrastar engole o clique). */
function aoApertar(ev) {
  if (ev.detail < 2) cliqueNoMenu = Boolean(ev.target.closest('.mesp'));
  if (menuEspaco && !ev.target.closest('.mesp, [data-acao="menu-espaco"]')) fecharMenuDoEspaco();
  if (ev.button === 0 && ev.target.closest('.grip')) {
    ev.preventDefault();
    redimensionando = true;
    janela().startResizeDragging('SouthEast').catch((e) => console.error('worktimer: redimensionar', e));
  }
}

// Duplo clique fora dos botões abre o app. Vale o `dblclick`, não o segundo `mousedown`:
// o primeiro clique começa o arrastar da janela e o Windows engole o segundo apertar.
function aoClicarDuas(ev) {
  if (cliqueNoMenu || ev.target.closest('button, label, input, .dlg-fundo, .faixa')) return;
  agir('abrir_app');
}

// Clicar fora do dock (a janela perde o foco) recolhe o expandido e fecha o menu do espaço.
function aoMudarFoco({ payload: focado }) {
  if (focado) return;
  fecharMenuDoEspaco();
  // sem a janela na frente, nada de pedir o foco no próximo desenho
  focoDepois = null;
  // o dock não abre diálogos (rodada 16): nada segura o expandido além do redimensionar
  const recolher = recolherAoPerderFoco({ expandido, dialogo: false, redimensionando, soPeloDialogo: false });
  if (recolher) mudarEtapa(false);
}


// ---- início ----

window.addEventListener('mousedown', aoApertar, true);
document.addEventListener('dblclick', aoClicarDuas);
document.addEventListener('click', aoClicar);
// as abas pelo teclado (spec 038, o padrão de abas da WAI-ARIA com ativação automática): ← e →,
// Home e End escolhem a aba vizinha. O foco vai para ela antes do desenho, e o redesenho o devolve
// à mesma aba (o espaço entre os donos do foco)
document.addEventListener('keydown', (ev) => {
  const aba = ev.target.closest?.('[data-acao="aba"]');
  if (!aba || !snap || ev.altKey || ev.ctrlKey || ev.metaKey) return;
  const id = abaVizinha(snap, espacoDoBotao(aba), ev.key);
  if (id === undefined) return;
  ev.preventDefault();
  raiz.querySelector(`[data-acao="aba"][data-espaco="${id ?? ''}"]`)?.focus();
  escolherAba(id);
});
document.addEventListener('keydown', teclaNoMenuDoEspaco);
// o "Sempre que for na pasta" da pergunta de sessão nova (rodada 27): a caixa e a pasta mudam o
// que os botões respondem; o dock se redesenha e o foco volta ao mesmo lugar
document.addEventListener('change', (ev) => {
  if (!mudarEscolha(ev.target)) return;
  const d = ev.target.dataset;
  desenhar();
  const sel = d.pgSempre !== undefined ? `[data-pg-sempre][data-pergunta="${d.pergunta}"]` : `[data-pg-pasta][data-pergunta="${d.pergunta}"]:checked`;
  raiz.querySelector(sel)?.focus();
});
// o Rust grava só o arrastar da pessoa (spec 005): o que o app ou o Windows moveram, não
janela().onMoved(guardar);
janela().onResized(guardar);
// o sinal de vida (spec 006): o Rust pergunta a cada ciclo; sem resposta por 30 s, recarrega a
// página. É um ouvinte de evento, não um relógio: a página escondida não o atrasa
window.__TAURI__.event.listen('dock-ping', () => chamar('dock_vivo').catch(() => {}));
// o dock trocou de escala ou voltou do minimizado (specs 005 e 006): medir de novo e mandar o
// tamanho, mesmo que seja o mesmo de antes
window.__TAURI__.event.listen('dock-medir', () => {
  medidaEnviada = '';
  medir();
});
janela().onFocusChanged(aoMudarFoco);
// o mouse em cima do dock segura o "Mostrar o dock agora" da bandeja (modo escondido, rodada 12)
const avisarMouse = (dentro) => () => {
  if (snap?.config.dock_modo === 'perguntas') chamar('dock_mouse', { dentro }).catch(() => {});
};
document.documentElement.addEventListener('mouseenter', avisarMouse(true));
document.documentElement.addEventListener('mouseleave', avisarMouse(false));
// o mouse anda na página sem botão apertado: o redimensionamento (se havia) acabou
document.addEventListener(
  'pointermove',
  (ev) => {
    if (!ev.buttons) redimensionando = false;
  },
  { passive: true },
);

let relogioId = null;
function ligarRelogio() {
  clearInterval(relogioId);
  relogioId = document.hidden ? null : setInterval(andar, 1000);
  if (!document.hidden) andar();
  // o dock escondido volta sem o menu aberto (spec 040)
  else fecharMenuDoEspaco();
}
document.addEventListener('visibilitychange', ligarRelogio);
nomearPagina(document, ' — dock');

/** Lê o idioma guardado pela página (a primeira pintura, antes do estado). */
function lerIdiomaGuardado() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_IDIOMA));
  } catch {
    return null;
  }
}
definirIdioma(idiomaInicial(lerIdiomaGuardado(), navigator.language));
aplicarTextos(document);

/** Ninguém mais mexe no dock: em "Usados por último", a ordem se refaz (spec 040, US 040.4). */
aoFicarLivre(() => {
  if (!porUso(snap)) return;
  const novo = ordemPorUso.refazer(snap);
  const igual = mesmaOrdemDosTimers(snap, novo);
  snap = novo;
  if (!igual) desenhar();
});

aoMudar((s) => {
  snap = ordemPorUso.aplicar(s);
  esquecerEscolhas((s.perguntas ?? []).map((p) => p.id));
  // o idioma do estado (rodada 23): trocado, o dock se redesenha nele logo abaixo
  const idioma = idiomaDoEstado(s, navigator.language);
  if (definirIdioma(idioma)) aplicarTextos(document);
  usarAtividades(s.atividades);
  usarCorte(s.config?.corte_min);
  usarTotal(s.config?.total_topo);
  usarEsperaApp(s.config?.espera_app_min);
  aplicarTema();
  aplicarTamanho();
  if (expandido === null) expandido = Boolean(s.config.dock_expandido);
  // spec 040: um espaço só (os outros arquivados ou apagados): sem o botão, sem o menu
  if (!comAbas(s)) menuEspaco = false;
  desenhar();
  verDicas(s);
  verLeituraApp(s);
  verHooks(s);
  verContagem(s);
});
ligarRelogio();
