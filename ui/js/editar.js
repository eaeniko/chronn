// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Diálogos: novo/editar grupo e timer (com o nome dos links do Zoho e o "Ajustar hoje", que tem o
// "Descartar o tempo de hoje…"), as faixas do zerar e do encerrar com o "Desfazer" e ligar sessões
// do Claude.
// Sem dependência do Painel: o dock também usa `ligarATimer` (opção "Outro timer…" / "Escolher timer…" da pergunta).
// Cada função recebe o snapshot atual; erros dos comandos aparecem dentro do diálogo.
import { chamar } from './api.js';
import { esc, cor, ehCor, estadoDaSessao, ajusteDoTimer, atividadesAtivas, atividadePorId, comOAtual, ocupar } from './componentes.js';
import { codigosDoLink, deltaDoAjuste, textoDoAjuste, TRABALHO, minusculas, textoHa, siglaEscrita } from './formato.js';
import { NOME_APP } from './nome.js';
import { espacosAtivos, comAbas, gruposPorEspaco, gruposPorContexto, espacoDoContexto, espacoPreEscolhido, ESPACO_PRIMEIRO } from './espacos.js';
import { TEXTOS, aoTrocarIdioma } from './textos.js';
import { arquivarTimer, apagarTimer } from './arquivados.js';
import { normalizarBusca, timerBate, sessaoBate, ID_LISTA, campoDeBusca, ligarBusca, atributosDeOpcao } from './busca.js';
import { icone } from './icones.js';

// os textos que outros módulos leem daqui (`export let`), refeitos a cada troca de idioma
aoTrocarIdioma(() => {
  TEXTO_ZERADOS_TODOS = TEXTOS.zeradosTodos;
  TEXTO_PEDIDO_DESCARTADO = TEXTOS.pedidoDescartado;
});

/**
 * Paleta fixa dos timers e grupos (spec 017, a da paleta 4). O laranja saiu: o coral é o sinal de
 * "agora" e "sua vez", e nunca é cor de timer (todas ficam a ΔE 28 ou mais dele). Os timers que já
 * existem guardam a cor deles (o seletor mostra a de fora da paleta como 11ª amostra).
 */
export const PALETA = [
  '#7b88ff',
  '#2fd19b',
  '#f2c84b',
  '#c37be6',
  '#e86fa6',
  '#5ec8f0',
  '#9bd35a',
  '#4fb3a9',
  '#b8a58a',
  '#7d808a',
];

/** A cor para um seletor de cor: a guardada, ou, sem um hex válido, o cinza da paleta. */
export const corDoSeletor = (c) => (ehCor(c) ? c : PALETA[PALETA.length - 1]);

const texto = (e) => (typeof e === 'string' ? e : TEXTOS.naoDeuCerto);
export { texto as textoDoErro };
const vazioParaNulo = (s) => (s.trim() === '' ? null : s.trim());

// ---- diálogo genérico ----

let atual = null;
let restaurarFoco = () => {};
/**
 * O que espera não haver diálogo aberto: os diálogos pedidos com um protegido na tela e os
 * `quandoLivre`. Saem um por vez, na ordem, quando o diálogo da vez fecha.
 */
const esperando = [];

function soltarEsperando() {
  setTimeout(() => {
    while (!atual && esperando.length) esperando.shift()();
  }, 0);
  conferirSemDialogo();
}

/**
 * O que espera não sobrar diálogo nenhum (rodada 16: o "Ligar a um timer" pedido pelo dock avisa
 * o núcleo quando acaba). Um diálogo que dá lugar a outro na mesma hora não conta. O "+ Novo
 * timer…" de dentro dele é outro pedido, que o núcleo conta à parte (revisão: sem prazo).
 */
const semDialogo = [];
let semDialogoId = null;

function conferirSemDialogo() {
  if (!semDialogo.length) return;
  clearTimeout(semDialogoId);
  semDialogoId = setTimeout(() => {
    if (atual || esperando.length) return;
    for (const fn of semDialogo.splice(0)) fn();
  }, 0);
}

/** Roda `fn` uma vez, quando não sobrar diálogo aberto (o que está aberto e os que vierem logo depois). */
export function quandoSemDialogo(fn) {
  semDialogo.push(fn);
  if (!atual) conferirSemDialogo();
}

/** Roda `fn` agora, sem diálogo aberto, ou quando o aberto (e os que esperavam antes) fechar. */
export function quandoLivre(fn) {
  if (!atual && !esperando.length) fn();
  else esperando.push(fn);
}

/** Há um diálogo aberto agora? */
export const dialogoAberto = () => atual !== null;

/** Quem abriu o diálogo pode ter sido redesenhado; `fn(elementoAntigo)` acha o novo e foca. */
export function aoPerderFoco(fn) {
  restaurarFoco = fn;
}

// os botões fora do Tab (as opções das listas com busca, spec 025: o foco fica no campo) não contam
const FOCAVEIS = 'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]):not([tabindex="-1"]), summary';

/**
 * Abre um diálogo modal. `titulo` e `corpo` são HTML (já escapado). `aoEnviar(form)` roda no
 * Enter ou no botão principal; se lançar, a mensagem aparece no diálogo e ele fica aberto.
 * `aoMontar(form)` liga os cliques próprios do corpo. `voltar` troca "Cancelar" por "Voltar".
 * `cancelar` troca o rótulo do botão secundário (`null` = sem ele) e `aoCancelar` o que ele faz
 * (o padrão é `voltar`, se houver, ou fechar). `classe` vai no formulário (ex.: "largo").
 * `aguardando`: o texto do botão principal enquanto o `aoEnviar` espera (o botão ocupado, spec 025,
 * D36): "Salvando…" por padrão; o Restaurar, "Restaurando…".
 * `aoFechar(enviado)` roda sempre que o diálogo sai. Esc fecha.
 * Abrir um diálogo com outro aberto troca o conteúdo (o foco volta para quem abriu o primeiro).
 * `protegido`: nada o tira da tela além dos botões dele (nem Esc, nem clicar fora), e um diálogo
 * pedido enquanto ele está aberto espera (abre quando nenhum estiver aberto). Quem o abriu fecha
 * antes de abrir o passo seguinte.
 * Devolve `{ fechar, mostrarErro, form }` (num diálogo que espera, `form` chega quando ele abre).
 */
export function abrirDialogo(opcoes) {
  const h = { form: null, fechar: () => {}, mostrarErro: () => {} };
  if (atual?.protegido) {
    const vez = () => montarDialogo(opcoes, h);
    esperando.push(vez);
    h.fechar = () => {
      const i = esperando.indexOf(vez);
      if (i >= 0) esperando.splice(i, 1);
    };
    return h;
  }
  montarDialogo(opcoes, h);
  return h;
}

function montarDialogo(
  {
    titulo,
    corpo,
    enviar = TEXTOS.salvar,
    aguardando = TEXTOS.salvando,
    perigo = false,
    voltar = null,
    cancelar = voltar ? TEXTOS.voltarBt : TEXTOS.cancelar,
    aoCancelar = voltar,
    classe = '',
    aEsquerda = '',
    protegido = false,
    aoEnviar,
    aoMontar,
    aoFechar,
  },
  h,
) {
  const trocando = Boolean(atual);
  const anterior = atual ? atual.anterior : document.activeElement;
  if (atual) atual.fechar(false);

  const fundo = document.createElement('div');
  fundo.className = trocando ? 'dlg-fundo troca' : 'dlg-fundo';
  fundo.innerHTML = `<form class="dlg ${classe}" role="dialog" aria-modal="true" aria-labelledby="dlg-t" novalidate>
  <h3 id="dlg-t">${titulo}</h3>
  <div class="dlg-corpo">${corpo}</div>
  <p class="dlg-erro" role="alert" hidden></p>
  <div class="dlg-pe">
    ${aEsquerda}
    ${cancelar ? `<button type="button" class="bt" data-cancelar>${cancelar}</button>` : ''}
    ${enviar ? `<button type="submit" class="bt ${perigo ? 'perigo' : 'pri'}">${enviar}</button>` : ''}
  </div>
</form>`;
  const form = fundo.querySelector('form');
  const erro = fundo.querySelector('.dlg-erro');

  const estado = { anterior, protegido };
  let enviado = false;
  const fechar = (devolverFoco = true) => {
    if (atual !== estado) return;
    atual = null;
    fundo.remove();
    document.removeEventListener('keydown', teclado, true);
    if (devolverFoco && anterior instanceof HTMLElement) {
      if (document.contains(anterior)) anterior.focus({ preventScroll: true });
      else restaurarFoco(anterior);
    }
    aoFechar?.(enviado);
    soltarEsperando();
  };
  estado.fechar = fechar;

  const mostrarErro = (msg) => {
    erro.textContent = msg;
    erro.hidden = !msg;
  };

  function teclado(ev) {
    if (ev.key === 'Escape') {
      // o Esc num painel de dentro (o "+ Programa aberto…" e o "+ Site…", spec 016) fecha só o
      // painel, que trata a tecla; o seguinte, já fora dele, fecha o diálogo
      if (ev.target.closest?.('[data-sem-envio]')) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (!protegido && !enviando) fechar();
      return;
    }
    // Enter no "Mais opções" (summary) abre e fecha, como um botão; um campo com o Enter dele (a busca
    // e o site do "Programas e sites deste timer", spec 016) trata a tecla e não envia
    if (ev.key === 'Enter' && !ev.target.matches('button, textarea, select, summary') && !ev.target.closest('[data-sem-envio]')) {
      // Enter envia também com o foco numa caixa ou numa cor
      ev.preventDefault();
      // a repetição do Enter segurado não envia: a tecla que escolheu o item da lista ainda está
      // apertada quando este diálogo abre (spec 010)
      if (ev.repeat) return;
      // num diálogo de perigo, só o clique (ou Enter) no próprio botão envia
      if (enviar && !perigo) form.requestSubmit();
      return;
    }
    if (ev.key === 'Tab') {
      const f = [...form.querySelectorAll(FOCAVEIS)].filter((el) => el.offsetParent !== null || el === document.activeElement);
      // rádios do mesmo grupo contam como uma parada só
      const paradas = f.filter((el) => el.type !== 'radio' || el.checked || !form.querySelector(`input[name="${el.name}"]:checked`));
      if (!paradas.length) return;
      const i = paradas.indexOf(document.activeElement);
      const prox = ev.shiftKey ? (i <= 0 ? paradas.length - 1 : i - 1) : i === paradas.length - 1 ? 0 : i + 1;
      ev.preventDefault();
      paradas[prox].focus();
    }
  }

  // enquanto o "enviar" roda (um Restaurar, por exemplo), nada mais tira o diálogo: o botão
  // secundário fica desabilitado, e Esc e o clique fora não fecham (o que roda seguiria sem ele).
  // O principal fica ocupado (spec 025, D36): desligado na hora e, passados 150 ms, o `aguardando`
  // com o spinner; o soltar do finally o devolve no erro (no sucesso, o diálogo já saiu)
  let enviando = false;
  const secundario = form.querySelector('[data-cancelar]');
  secundario?.addEventListener('click', async () => {
    if (enviando) return;
    if (!aoCancelar) return fechar();
    const fim = aoCancelar();
    if (typeof fim?.then !== 'function') return;
    // o "Pular" que espera o núcleo ocupa o diálogo como o envio: o Esc no meio o fecharia, e o passo
    // seguinte abriria sozinho (D62)
    const tinhaFoco = document.activeElement === secundario;
    enviando = true;
    secundario.disabled = true;
    try {
      await fim;
    } catch (e) {
      console.error('worktimer: diálogo', e);
      mostrarErro(texto(e));
    } finally {
      enviando = false;
      secundario.disabled = false;
      // desligar o botão tira o foco dele; se o diálogo ficou (o núcleo recusou), o Enter repete a
      // mesma escolha, e não a do botão principal
      if (tinhaFoco && secundario.isConnected && (document.activeElement ?? document.body) === document.body) secundario.focus();
    }
  });
  fundo.addEventListener('mousedown', (ev) => {
    if (ev.target === fundo && !protegido && !enviando) fechar();
  });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (!aoEnviar) return fechar();
    const bt = form.querySelector('[type="submit"]');
    if (bt?.disabled || enviando) return;
    const soltar = ocupar(bt, aguardando);
    enviando = true;
    if (secundario) secundario.disabled = true;
    mostrarErro('');
    try {
      await aoEnviar(form);
      enviado = true;
      enviando = false;
      fechar();
    } catch (e) {
      console.error('worktimer: diálogo', e);
      mostrarErro(texto(e));
    } finally {
      enviando = false;
      soltar();
      if (secundario) secundario.disabled = false;
    }
  });

  document.addEventListener('keydown', teclado, true);
  document.body.append(fundo);
  atual = estado;
  aoMontar?.(form);
  const primeiro = form.querySelector('[autofocus]') ?? form.querySelector('.dlg-corpo ' + FOCAVEIS) ?? form.querySelector(FOCAVEIS);
  primeiro?.focus();
  if (primeiro?.select && primeiro.type === 'text') primeiro.select();
  Object.assign(h, { fechar, mostrarErro, form });
}

// ---- faixas com "Desfazer" ----

let faixaAtual = null;
/** Quem mostra as faixas no lugar do rodapé da página (o dock: a janela dos avisos, rodada 15). */
let faixaDeFora = null;

/** As faixas desta página passam a ir para `fn(msg, botao, aoClicar, ms)`. */
export function usarFaixa(fn) {
  faixaDeFora = fn;
}

/**
 * Faixa no rodapé com um botão; some sozinha depois de `ms`. `outro` (spec 004): um segundo botão,
 * `{ rotulo, aoClicar }`, que fecha a faixa e segue (o "Ver os arquivados").
 */
export function faixa(msg, botao = null, aoClicar = null, ms = 4000, outro = null) {
  if (faixaDeFora) return faixaDeFora(msg, botao, aoClicar, ms);
  faixaAtual?.remove();
  const el = document.createElement('div');
  el.className = 'faixa';
  el.setAttribute('role', 'status');
  el.innerHTML = `<span>${esc(msg)}</span>${botao ? `<button type="button">${esc(botao)}</button>` : ''}${outro ? `<button type="button" data-outro>${esc(outro.rotulo)}</button>` : ''}`;
  const id = setTimeout(() => el.remove(), ms);
  el.querySelector('[data-outro]')?.addEventListener('click', () => {
    clearTimeout(id);
    el.remove();
    outro.aoClicar();
  });
  el.querySelector('button:not([data-outro])')?.addEventListener('click', async () => {
    clearTimeout(id);
    try {
      await aoClicar();
      el.remove();
    } catch (e) {
      console.error('worktimer: faixa', e);
      el.querySelector('span').textContent = texto(e);
      el.querySelector('button').remove();
      setTimeout(() => el.remove(), 4000);
    }
  });
  document.body.append(el);
  faixaAtual = el;
  return el;
}

// ---- faixa "Encerrado. Desfazer" ----

/** Por quanto tempo o ■ pode ser desfeito na tela (o núcleo aceita até 60 s). */
export const DESFAZER_ENCERRAR_MS = 10_000;

/** Texto da faixa depois do ■. */
export const textoDaFaixaEncerrado = (nome) => TEXTOS.faixaEncerrado(nome);

/** Faixa "<timer> encerrado. Desfazer" por 10 s, como a do zerar. */
export function faixaEncerrado(timerId, nome) {
  return faixa(textoDaFaixaEncerrado(nome), TEXTOS.desfazer, () => chamar('desfazer_encerrar', { timer_id: timerId }), DESFAZER_ENCERRAR_MS);
}

// ---- faixa "Cliente A zerado. Desfazer" ----

/** Por quanto tempo o ↺ e o "Zerar todos" podem ser desfeitos (a faixa). */
export const DESFAZER_ZERAR_MS = 10_000;

/** Texto da faixa depois do ↺. */
export const textoDaFaixaZerado = (nome) => TEXTOS.faixaZerado(nome);

/** Texto da faixa depois do ↺ "Só <atividade>" (rodada 19). */
export const textoDaFaixaZeradoAtividade = (timer, atividade) => TEXTOS.faixaZeradoAtividade(timer, atividade);

/** Texto da faixa depois do "Zerar todos" (no idioma de agora: um `export let` refeito na troca). */
export let TEXTO_ZERADOS_TODOS = TEXTOS.zeradosTodos;

/**
 * Faixa do zerar (sem diálogo de confirmação: nada é apagado) por 10 s; o "Desfazer" volta o
 * zerar de antes de cada timer. `zerado`: o que o `zerar`, o `zerar_atividade` ou o `zerar_todos`
 * devolveu.
 */
export function faixaZerado(zerado, texto) {
  return faixa(texto, TEXTOS.desfazer, () => chamar('desfazer_zerar', { zerado }), DESFAZER_ZERAR_MS);
}

// ---- campos ----

/**
 * O nome de um grupo vai até isto de letras (revisão da rodada 24): o mesmo no "Novo grupo", no
 * "Editar grupo", no grupo novo do editar timer e no Renomear do ⋯ (e no núcleo, `GRUPO_NOME_MAX`).
 */
export const GRUPO_NOME_MAX = 60;

const campoTexto = (nome, rotulo, valor = '', dica = '', extra = '') => `<label class="campo">
  <span>${rotulo}</span>
  <input type="text" name="${nome}" value="${esc(valor ?? '')}" autocomplete="off" spellcheck="false" ${extra}>
  ${dica ? `<small>${dica}</small>` : ''}
</label>`;

function campoCor(atualCor, nome = 'cor', legenda = TEXTOS.cor) {
  const c = corDoSeletor(atualCor);
  const cores = PALETA.includes(c) ? PALETA : [...PALETA, c];
  const sw = cores
    .map(
      (x) =>
        `<label class="sw" style="--c:${x}" title="${x}"><input type="radio" name="${nome}" value="${x}"${x === c ? ' checked' : ''} aria-label="${legenda} ${x}"><i></i></label>`,
    )
    .join('');
  return `<fieldset class="campo cores"><legend>${legenda}</legend><div class="sws">${sw}</div></fieldset>`;
}

/**
 * "Mais opções": o que só alguns usam (o card do Zoho, a sessão do Claude e a regra de pasta, o
 * ajuste à mão, arquivar), fechado por padrão. `resumo` diz, ainda fechado, o que já tem dentro.
 */
export const maisOpcoes = (conteudo, aberto = false, resumo = '') =>
  `<details class="mais"${aberto ? ' open' : ''}><summary>${TEXTOS.maisOpcoes}${resumo ? ` <small>${esc(resumo)}</small>` : ''}</summary><div class="mais-corpo">${conteudo}</div></details>`;

/** Foca o campo, abrindo antes o "Mais opções" em que ele estiver. */
function focar(el) {
  const d = el?.closest?.('details');
  if (d) d.open = true;
  el?.focus?.();
}

const caixa = (nome, rotulo, dica = '', marcada = false) => `<label class="chk">
  <input type="checkbox" name="${nome}"${marcada ? ' checked' : ''}><span>${rotulo}${dica ? `<small>${dica}</small>` : ''}</span>
</label>`;

/** Valor da opção "+ Novo grupo…" no seletor de grupo do timer. */
export const NOVO_GRUPO = 'novo';

/** Prefixo do valor do "Sem grupo" de um espaço no seletor ("sem:2"; rodada 21). */
export const SEM_GRUPO = 'sem:';

/**
 * Seletor de grupo do timer, com "+ Novo grupo…" no fim: escolhido, aparecem ali mesmo o nome e a
 * cor do grupo novo, que é criado junto com o timer ao salvar.
 */
export function campoGrupo(snap, grupoId, espacoId = espacoPreEscolhido(snap, null), grupoArquivado = null) {
  const grupos = snap.grupos.filter((g) => g.id !== null);
  const op = (g) => `<option value="${g.id}">${esc(g.nome)}</option>`;
  // com 2 ou mais espaços (rodada 21): os grupos de todos os espaços, separados por espaço, com o
  // "Sem grupo" de cada um ("sem:<espaço>"); com um só, como antes
  const multi = comAbas(snap);
  const ops = multi
    ? espacosAtivos(snap)
        .map((e) => {
          const dele = grupos.filter((g) => (g.espaco_id ?? ESPACO_PRIMEIRO) === e.id);
          const sem = `<option value="${SEM_GRUPO}${e.id}">${esc(TEXTOS.semGrupo)}</option>`;
          return `<optgroup label="${esc(e.nome)}">${dele.map(op).join('')}${sem}</optgroup>`;
        })
        .join('')
    : grupos.map(op).join('') + `<option value="">${esc(TEXTOS.semGrupo)}</option>`;
  // o valor de agora sempre marcado, mesmo fora da lista (re-revisões das rodadas 20 e 21): o grupo
  // arquivado, ou o "Sem grupo" de um espaço arquivado
  const espacoAtual = (snap.espacos ?? []).find((e) => e.id === espacoId);
  const atual = grupoId !== null && grupoId !== undefined ? grupoId : multi || espacoAtual?.arquivado ? `${SEM_GRUPO}${espacoId}` : '';
  const rotuloFora =
    grupoId !== null && grupoId !== undefined
      ? `${grupoArquivado ?? TEXTOS.grupo} (${TEXTOS.arquivado})`
      : `${TEXTOS.semGrupo} · ${espacoAtual?.nome ?? TEXTOS.espaco} (${TEXTOS.arquivado})`;
  const marcadas = atual === '' ? ops.replace(`<option value="">`, `<option value="" selected>`) : comOAtual(ops, atual, rotuloFora);
  return `<label class="campo"><span>${TEXTOS.grupo}</span><select name="grupo">${marcadas}<option value="${NOVO_GRUPO}">${TEXTOS.novoGrupoOp}</option></select></label>
<div class="timer-espaco" hidden>${campoEspaco(snap, espacoId, 'espaco', TEXTOS.espacoDoGrupoNovoDica)}</div>
<div class="grupo-novo" hidden>
  ${campoTexto('grupo_nome', TEXTOS.nomeDoGrupoNovo, '', '', `maxlength="${GRUPO_NOME_MAX}" placeholder="${esc(TEXTOS.grupoPlaceholder)}"`)}
  ${campoCor(corLivre(grupos.map((g) => g.cor)), 'grupo_cor', TEXTOS.corDoGrupo)}
</div>`;
}

/**
 * O seletor de espaço (rodada 20): os não arquivados, na ordem (e o atual, se arquivado, para não
 * trocar sem querer). `dica`: o texto pequeno embaixo. Com um espaço só (revisão da rodada 20),
 * não aparece: a tela fica como antes.
 */
export function campoEspaco(snap, espacoId, nome = 'espaco', dica = '') {
  const lista = espacosAtivos(snap);
  const atual = (snap.espacos ?? []).find((e) => e.id === espacoId);
  if (lista.length < 2 && !atual?.arquivado) return '';
  const ops = comOAtual(
    lista.map((e) => `<option value="${e.id}">${esc(e.nome)}</option>`).join(''),
    espacoId,
    `${atual?.nome ?? TEXTOS.espaco} (${TEXTOS.arquivado})`,
  );
  return `<label class="campo"><span>${esc(TEXTOS.espaco)}</span><select name="${nome}">${ops}</select>${dica ? `<small>${esc(dica)}</small>` : ''}</label>`;
}

/**
 * O espaço escolhido no formulário (ou `padrao`, sem o campo; nulo deixa o núcleo usar o espaço
 * padrão, o primeiro não arquivado).
 */
const espacoDoForm = (form, padrao = null) => {
  const v = Number(ler(form, 'espaco'));
  return Number.isInteger(v) && v > 0 ? v : padrao;
};

/** Mostra o nome e a cor do grupo novo quando "+ Novo grupo…" é escolhido. */
function ligarNovoGrupo(form) {
  const sel = form.elements.grupo;
  const bloco = form.querySelector('.grupo-novo');
  if (!sel || !bloco) return;
  // o espaço vale para o "Sem grupo" e para o grupo novo (rodada 20)
  const espaco = form.querySelector('.timer-espaco');
  sel.addEventListener('change', () => {
    bloco.hidden = sel.value !== NOVO_GRUPO;
    // rodada 21: o espaço vale só para o grupo novo (o "Sem grupo" de cada espaço está na lista)
    if (espaco) espaco.hidden = sel.value !== NOVO_GRUPO;
    if (!bloco.hidden) form.elements.grupo_nome.focus();
  });
}

/**
 * O grupo escolhido no diálogo do timer: `{ id }` de um grupo que existe (`null` = sem grupo) ou
 * `{ novo: { nome, cor } }`. Lança se o grupo novo estiver sem nome.
 */
export function grupoDoForm(valor, nomeNovo, corNova) {
  if (valor === NOVO_GRUPO) {
    const nome = String(nomeNovo ?? '').trim();
    if (!nome) throw TEXTOS.deUmNomeAoGrupo;
    return { novo: { nome, cor: corNova } };
  }
  // o "Sem grupo" de um espaço (rodada 21)
  if (String(valor ?? '').startsWith(SEM_GRUPO)) return { id: null, espaco: Number(String(valor).slice(SEM_GRUPO.length)) };
  return { id: valor === '' || valor === undefined ? null : Number(valor) };
}

/** Grupo com esse nome (sem diferenciar maiúsculas nem espaços nas pontas), ou nulo. */
export function grupoComNome(grupos, nome) {
  const chave = String(nome ?? '').trim().toLowerCase();
  return grupos.find((g) => g.id !== null && String(g.nome).trim().toLowerCase() === chave) ?? null;
}

/**
 * O `grupo_id` do timer no envio. Com "+ Novo grupo…", cria o grupo aqui; se já há um grupo com
 * esse nome, usa ele. `feito.grupo` guarda o grupo criado: um "Salvar" de novo depois de um erro
 * (ao criar o timer, por exemplo) reaproveita esse grupo, renomeado se o nome mudou, em vez de
 * criar outro. O que sobrar sem uso sai em `arquivarSobra`.
 */
async function grupoDoTimer(form, snap, feito) {
  // o espaço do "Sem grupo" escolhido (rodada 21); nulo nos outros casos
  feito.espaco = null;
  let g;
  try {
    g = grupoDoForm(ler(form, 'grupo'), ler(form, 'grupo_nome'), ler(form, 'grupo_cor'));
  } catch (e) {
    form.elements.grupo_nome?.focus();
    throw e;
  }
  if (g.espaco) feito.espaco = g.espaco;
  if (!g.novo) return g.id;
  const ja = grupoComNome(snap.grupos, g.novo.nome);
  if (ja) return ja.id;
  if (feito.grupo) {
    const { nome, cor } = g.novo;
    if (feito.grupo.nome !== nome || feito.grupo.cor !== cor) {
      await chamar('editar_grupo', { grupo: grupoParaSalvar({ ...feito.grupo, nome, cor }) });
      feito.grupo = { ...feito.grupo, nome, cor };
    }
    return feito.grupo.id;
  }
  const s = await chamar('criar_grupo', { nome: g.novo.nome, cor: g.novo.cor, espaco_id: espacoDoForm(form) });
  const novo = s.grupos.find((x) => x.id === maiorId(s.grupos));
  if (!novo) throw TEXTOS.naoAcheiGrupoNovo;
  feito.grupo = novo;
  return novo.id;
}

/**
 * O grupo criado por este diálogo que ficou sem uso (o diálogo foi cancelado depois de um erro,
 * ou o timer acabou noutro grupo) é arquivado: não fica um grupo vazio nas listas.
 */
async function arquivarSobra(feito, usado) {
  const g = feito.grupo;
  // já tem o timer (mesmo que salvar o card depois falhe): nunca é arquivado
  if (g && g.id === usado) feito.usado = true;
  if (!g || feito.usado) return;
  feito.grupo = null;
  try {
    await chamar('editar_grupo', { grupo: grupoParaSalvar({ ...g, arquivado: true }) });
  } catch (e) {
    console.error('worktimer: arquivar o grupo que sobrou', e);
  }
}

/**
 * Link do Zoho com o nome que a pessoa dá a ele: o link só traz códigos (ex.: `#P146/itemdetails/I7`),
 * então a tela mostra o código e, se houver, o nome ("INV - Inovação · I7").
 */
export function campoLink(nome, rotulo, valor, dica, nomeDoNome, rotuloDoNome, valorDoNome, card = false) {
  return `${campoTexto(nome, rotulo, valor, dica, `data-link="${nomeDoNome}"${card ? ' data-card="1"' : ''}`)}<label class="campo">
  <span>${rotuloDoNome}</span>
  <input type="text" name="${nomeDoNome}" value="${esc(valorDoNome ?? '')}" autocomplete="off" spellcheck="false" placeholder="${esc(TEXTOS.linkNomePlaceholder)}">
  <small data-codigo="${nomeDoNome}">${esc(dicaDoCodigo(valor, card))}</small>
</label>`;
}

/**
 * Dica embaixo do nome: o código achado no link. Num campo de card (`card`), avisa quando o link
 * não aponta para um item do Zoho Sprints. O nome só vale com um link.
 */
export function dicaDoCodigo(link, card = false) {
  const { projeto, item } = codigosDoLink(link);
  const codigo = item ? TEXTOS.codigoItem(item, projeto) : projeto ? TEXTOS.codigoProjeto(projeto) : null;
  const aviso = card && String(link ?? '').trim() && !item ? `${TEXTOS.linkNaoEItem} ` : '';
  if (codigo) return `${aviso}${TEXTOS.linkTrazCodigo(codigo)}`;
  return `${aviso}${TEXTOS.nomeOpcional}`;
}

/** O que identifica o destino de um link: o código do Zoho (item, senão projeto) ou o próprio link. */
const chaveDoLink = (link) => {
  const { projeto, item } = codigosDoLink(link);
  return item ?? projeto ?? String(link ?? '').trim();
};

/**
 * O link mudou de destino: o nome antigo sai (seria o nome de outro card), a menos que a pessoa
 * já tenha mexido no nome. Voltar ao link de antes devolve o nome que saiu sozinho.
 * Devolve { nome, aviso, limpo } (`limpo`: o nome saiu sozinho e pode voltar).
 */
export function nomeAoTrocarLink({ linkAntes, nomeAntes, linkAgora, nomeAgora, limpo = false }) {
  const mudou = chaveDoLink(linkAgora) !== chaveDoLink(linkAntes);
  const antes = String(nomeAntes ?? '').trim();
  const parado = { nome: nomeAgora, aviso: null, limpo: false };
  if (!antes) return parado;
  if (mudou) {
    // o nome antigo (ou já tirado e ainda vazio) sai; um nome escrito pela pessoa fica
    if (nomeAgora === nomeAntes || (limpo && nomeAgora === '')) {
      return { nome: '', aviso: TEXTOS.linkMudou(antes), limpo: true };
    }
    return parado;
  }
  // de volta ao destino de antes: o nome que saiu sozinho volta
  return limpo && nomeAgora === '' ? { nome: nomeAntes, aviso: null, limpo: false } : parado;
}

/** A dica do código acompanha o link enquanto ele é colado ou editado; o nome antigo sai se o destino mudar. */
function ligarCodigos(form) {
  for (const el of form.querySelectorAll('input[data-link]')) {
    const campoNome = form.elements[el.dataset.link];
    const linkAntes = el.value;
    const nomeAntes = campoNome?.value ?? '';
    let limpo = false;
    el.addEventListener('input', () => {
      const dica = form.querySelector(`[data-codigo="${el.dataset.link}"]`);
      let texto = dicaDoCodigo(el.value, el.dataset.card === '1');
      if (campoNome) {
        const r = nomeAoTrocarLink({ linkAntes, nomeAntes, linkAgora: el.value, nomeAgora: campoNome.value, limpo });
        campoNome.value = r.nome;
        limpo = r.limpo;
        if (r.aviso) texto = `${r.aviso} ${texto}`;
      }
      if (dica) dica.textContent = texto;
    });
  }
}

/**
 * As opções de um seletor de atividade: as ativas, na ordem da lista, com `escolhida` marcada (e
 * ela no fim, se estiver arquivada, para não sumir do seletor).
 */
export function opcoesDeAtividade(ativas, escolhida) {
  const atual = atividadePorId(escolhida);
  return comOAtual(
    ativas.map((a) => `<option value="${a.id}">${esc(a.nome)}${a.arquivada ? ` (${TEXTOS.arquivada})` : ''}</option>`).join(''),
    escolhida,
    `${atual?.nome ?? TEXTOS.atividade} (${TEXTOS.arquivada})`,
  );
}

/**
 * "Ajustar hoje" do editar timer: a mais ou a menos, minutos, a atividade (a padrão do timer, que
 * é Trabalho se ninguém mudou; o seletor só aparece com mais de uma atividade) e um motivo curto.
 * `escolhida`: a atividade já escolhida (o ✎ da linha dela no painel do timer); sem o seletor,
 * ela vai num campo escondido. No fim, o "Descartar o tempo de hoje…" (o que o ↺ fazia antes da
 * rodada 11), que abre a confirmação (`ligarDescartar`).
 */
export function campoAjuste(timer, ativas = atividadesAtivas(), escolhida = null) {
  const a = ajusteDoTimer(timer);
  const hoje = a ? TEXTOS.hojeJaTem(esc(a.texto)) : TEXTOS.ajustePara(NOME_APP);
  const padrao = escolhida ?? timer.atividade_padrao_id ?? TRABALHO;
  const seletor =
    ativas.length > 1
      ? `<span class="am-de">${TEXTOS.ajusteDe}</span><select name="aj_atividade" aria-label="${TEXTOS.atividadeDoAjuste}">${opcoesDeAtividade(ativas, ativas.some((x) => x.id === padrao) ? padrao : ativas[0].id)}</select>`
      : escolhida !== null
        ? `<input type="hidden" name="aj_atividade" value="${Number(escolhida)}">`
        : '';
  return `<fieldset class="campo ajuste-mao"><legend>${TEXTOS.ajustarHoje}</legend>
<div class="am-linha">
  <select name="aj_sinal" aria-label="${TEXTOS.aMaisOuAMenos}"><option value="+">${TEXTOS.aMais}</option><option value="-">${TEXTOS.aMenos}</option></select>
  <input type="text" name="aj_min" inputmode="numeric" autocomplete="off" placeholder="0" aria-label="${TEXTOS.minutosDoAjuste}"><em>${TEXTOS.min}</em>${seletor}
</div>
<input type="text" name="aj_motivo" maxlength="80" autocomplete="off" placeholder="${TEXTOS.motivoOpcional}" aria-label="${TEXTOS.motivoDoAjuste}">
<small>${hoje}</small>
<button type="button" class="am-desc" data-descartar>${TEXTOS.descartarHoje}</button>
</fieldset>`;
}

/** O grupo como o núcleo grava (`editar_grupo`), com os nomes dos links (sem eles, sumiriam). */
export const grupoParaSalvar = (g) => ({
  id: g.id,
  nome: g.nome,
  cor: g.cor,
  link_projeto: g.link_projeto ?? null,
  card_padrao: g.card_padrao ?? null,
  link_projeto_nome: g.link_projeto_nome ?? null,
  card_padrao_nome: g.card_padrao_nome ?? null,
  ordem: g.ordem,
  arquivado: Boolean(g.arquivado),
  espaco_id: g.espaco_id ?? ESPACO_PRIMEIRO,
});

/** O timer como o núcleo grava (`editar_timer`), com o nome do card. */
export const timerParaSalvar = (t) => ({
  id: t.id,
  grupo_id: t.grupo_id ?? null,
  nome: t.nome,
  cor: t.cor,
  link_card: t.link_card ?? null,
  link_card_nome: t.link_card_nome ?? null,
  ordem: t.ordem,
  arquivado: Boolean(t.arquivado),
  atividade_padrao_id: t.atividade_padrao_id ?? TRABALHO,
  espaco_id: t.espaco_id ?? ESPACO_PRIMEIRO,
  sigla: t.sigla ?? null,
});

const ler = (form, nome) => form.elements[nome]?.value ?? '';

/** O campo "Sigla" (spec 039), logo depois do nome: vazio, o dock usa as iniciais do nome. */
export const campoSigla = (atual) => campoTexto('sigla', TEXTOS.sigla, atual, TEXTOS.siglaDica);
/** A sigla do formulário como o núcleo grava: até 3 caracteres, ou nula sem nada escrito. */
const siglaDoForm = (form) => vazioParaNulo(siglaEscrita(ler(form, 'sigla')));
/**
 * O campo "Sigla" para nos 3 caracteres, como a pessoa os vê (o `maxlength` contaria um emoji como 2
 * ou mais). Com o teclado ainda compondo o caractere (os acentos, os idiomas com IME), espera.
 */
function ligarSigla(form) {
  const el = form.elements.sigla;
  const cortar = (ev) => {
    if (ev.isComposing || el.value.trim() === siglaEscrita(el.value)) return;
    el.value = siglaEscrita(el.value);
  };
  el?.addEventListener('input', cortar);
  el?.addEventListener('compositionend', cortar);
}
const marcado = (form, nome) => Boolean(form.elements[nome]?.checked);

function nomeObrigatorio(form) {
  const nome = ler(form, 'nome').trim();
  if (!nome) {
    form.elements.nome.focus();
    throw TEXTOS.nomeVazio;
  }
  return nome;
}

/** Primeira cor da paleta que ninguém usa (ou a seguinte, em rodízio). */
function corLivre(usadas) {
  return PALETA.find((c) => !usadas.includes(c)) ?? PALETA[usadas.length % PALETA.length];
}

const todosTimers = (snap) => snap.grupos.flatMap((g) => g.timers);
const maiorId = (v) => v.reduce((m, x) => (x.id !== null && x.id > m ? x.id : m), -Infinity);

// ---- grupos ----

/** "Novo grupo", com o campo Espaço (rodada 20; `espacoId`: o pré-escolhido, o da aba). */
export function novoGrupo(snap, espacoId = espacoPreEscolhido(snap, null)) {
  return new Promise((ok) => {
    abrirDialogo({
      titulo: TEXTOS.tituloNovoGrupo,
      enviar: TEXTOS.criar,
      corpo:
        campoTexto('nome', TEXTOS.nome, '', '', `autofocus maxlength="${GRUPO_NOME_MAX}"`) +
        campoEspaco(snap, espacoId) +
        campoCor(corLivre(snap.grupos.map((g) => g.cor))) +
        camposDoGrupo({}),
      aoMontar: ligarCodigos,
      async aoEnviar(form) {
        const nome = nomeObrigatorio(form);
        const c = ler(form, 'cor');
        const s = await chamar('criar_grupo', { nome, cor: c, espaco_id: espacoDoForm(form, espacoId) });
        const g = s.grupos.find((x) => x.id === maiorId(s.grupos));
        const links = linksDoGrupo(form);
        if (g && Object.values(links).some(Boolean)) {
          await chamar('editar_grupo', { grupo: grupoParaSalvar({ ...g, ...links }) });
        }
        ok(g?.id ?? null);
      },
      aoFechar: () => ok(null),
    });
  });
}

/** Links do grupo e os nomes deles. */
const camposDoGrupo = (g) =>
  campoLink('link_projeto', TEXTOS.linkDoProjeto, g.link_projeto, '', 'link_projeto_nome', TEXTOS.nomeDoProjeto, g.link_projeto_nome) +
  campoLink(
    'card_padrao',
    TEXTOS.cardPadrao,
    g.card_padrao,
    TEXTOS.cardPadraoDica,
    'card_padrao_nome',
    TEXTOS.nomeDoCardPadrao,
    g.card_padrao_nome,
    true,
  );

/** Link e nome do formulário; nome sem link não é guardado (nunca apareceria). */
export function linkComNome(form, nomeLink, nomeNome) {
  const link = vazioParaNulo(ler(form, nomeLink));
  return [link, link ? vazioParaNulo(ler(form, nomeNome)) : null];
}

const linksDoGrupo = (form) => {
  const [link_projeto, link_projeto_nome] = linkComNome(form, 'link_projeto', 'link_projeto_nome');
  const [card_padrao, card_padrao_nome] = linkComNome(form, 'card_padrao', 'card_padrao_nome');
  return { link_projeto, link_projeto_nome, card_padrao, card_padrao_nome };
};

export function editarGrupo(snap, grupoId) {
  const g = snap.grupos.find((x) => x.id === grupoId);
  if (!g) return;
  abrirDialogo({
    titulo: TEXTOS.tituloEditarGrupo,
    corpo:
      campoTexto('nome', TEXTOS.nome, g.nome, '', `autofocus maxlength="${GRUPO_NOME_MAX}"`) +
      campoEspaco(snap, g.espaco_id ?? ESPACO_PRIMEIRO) +
      campoCor(g.cor) +
      camposDoGrupo(g),
    aoMontar: ligarCodigos,
    async aoEnviar(form) {
      const nome = nomeObrigatorio(form);
      await chamar('editar_grupo', {
        grupo: grupoParaSalvar({
          ...g,
          nome,
          cor: ler(form, 'cor'),
          ...linksDoGrupo(form),
          espaco_id: espacoDoForm(form, g.espaco_id ?? ESPACO_PRIMEIRO),
        }),
      });
    },
  });
}

// ---- espaços (rodada 20) ----

/** "+ Novo → Espaço": nome e cor. Devolve se criou. */
export function novoEspaco(snap) {
  return new Promise((ok) => {
    abrirDialogo({
      titulo: TEXTOS.tituloNovoEspaco,
      enviar: TEXTOS.criar,
      corpo:
        campoTexto('nome', TEXTOS.nome, '', '', `autofocus maxlength="24" placeholder="${esc(TEXTOS.espacoPlaceholder)}"`) +
        campoCor(corLivre((snap.espacos ?? []).map((e) => e.cor))),
      async aoEnviar(form) {
        const nome = nomeObrigatorio(form);
        await chamar('criar_espaco', { nome, cor: ler(form, 'cor') });
        ok(true);
      },
      aoFechar: () => ok(false),
    });
  });
}

// ---- timers ----

/** Aviso da pasta-mãe (rodada 15): uma regra nela pegaria vários projetos. */
export const avisoPastaMae = (timerNome) => TEXTOS.avisoPastaMae(timerNome);

/**
 * "Sempre que for nesta pasta" (`conf`: a conferência da regra, `{ pasta_mae, outro_timer_nome }`).
 * Vem marcado, a não ser numa pasta-mãe (o aviso diz por quê) ou quando a regra da pasta já é de
 * outro timer (marcar passa a regra para este). Marcar continua possível nos dois casos.
 * `timerNome` já vem escapado (pode ter HTML). `marcada` (rodada 27): o "Sempre que for na pasta"
 * da pergunta de sessão nova, que vale no lugar do padrão (nulo: o padrão).
 */
export function campoRegra(pasta, conf, timerNome, marcada = null) {
  const avisos = [];
  if (conf?.pasta_mae) avisos.push(avisoPastaMae(timerNome));
  if (conf?.outro_timer_nome) avisos.push(TEXTOS.regraDeOutroMarcar(esc(conf.outro_timer_nome), timerNome));
  return (
    caixa('regra', TEXTOS.sempreNestaPasta, esc(pasta), typeof marcada === 'boolean' ? marcada : avisos.length === 0) +
    avisos.map((a) => `<p class="dlg-aviso" role="note">${a}</p>`).join('')
  );
}

/**
 * O começo do "Novo timer" aberto pelo "+ Novo timer…" de uma sessão nova (`pedido`: sessão,
 * nome sugerido pela pasta do projeto, a pasta e a conferência da regra): de qual sessão é e o
 * "sempre nesta pasta" já marcado (a regra de pasta, como no "Ligar"), menos numa pasta-mãe.
 * Vindo da pergunta do dock (rodada 27), a caixa vem como estava lá (`pedido.sempre`), na pasta
 * escolhida. Sem pasta (o Chat), nada. Numa pasta que não pode ter regra (`pode_regra: false`:
 * a pasta do usuário, a raiz de um drive), sem a caixa: o timer novo só liga a sessão.
 */
export const camposDaSessao = (pedido) =>
  pedido.pasta
    ? `<p class="dlg-p">${TEXTOS.sessaoNovaNaPasta(`<code class="aj-cam">${esc(pedido.pasta)}</code>`)}</p>` +
      (pedido.pode_regra === false ? '' : campoRegra(pedido.pasta, pedido, TEXTOS.oTimerNovo, pedido.sempre ?? null))
    : '';

const nomeComparavel = (s) => String(s ?? '').trim().toLowerCase();

/** Perguntas que são de uma sessão: a de sessão nova e a de conversa nova numa pasta com regra. */
export const PERGUNTAS_DE_SESSAO = ['sessao_nova', 'conversa_nova'];

/**
 * A pergunta da sessão ("Sessão nova… Em qual timer contar?" ou "Sessão nova: … contando em X
 * pela pasta"), se ainda está no estado.
 */
export const perguntaDaSessao = (snap, sessaoId) =>
  snap?.perguntas?.find((p) => PERGUNTAS_DE_SESSAO.includes(p.tipo) && p.sessao_id === sessaoId) ?? null;

/** O timer com esse nome (sem diferenciar maiúsculas nem espaços nas pontas), ou nulo. */
export function timerComNome(snap, nome) {
  const k = nomeComparavel(nome);
  return k ? (todosTimers(snap).find((t) => nomeComparavel(t.nome) === k) ?? null) : null;
}

/**
 * O que fazer com um "+ Novo timer…" na vez dele, pelo estado de agora: `{ descartar }` se a
 * pergunta da sessão já saiu (ela foi ligada por outro caminho: uma regra trazida, o "Escolher
 * timer…"), `{ ligarA: timer }` se já há um timer com o nome sugerido, ou `{ criar }`.
 */
export function decidirPedido(snap, pedido) {
  if (!perguntaDaSessao(snap, pedido.sessao_id)) return { descartar: true };
  const t = timerComNome(snap, pedido.nome);
  return t ? { ligarA: t } : { criar: true };
}

/** Aviso quando o pedido é descartado (a pergunta da sessão já saiu; um `export let` refeito na troca de idioma). */
export let TEXTO_PEDIDO_DESCARTADO = TEXTOS.pedidoDescartado;

/**
 * "Já existe <timer>": ligar a sessão a ele (desde o início, com a regra se marcada) em vez de
 * criar outro com o mesmo nome. "Criar outro" chama `criarOutro()`. Confere a pergunta de novo
 * ao ligar. Resolve quando o diálogo sai.
 */
export function ligarAoExistente(timer, pedido, criarOutro) {
  return new Promise((ok) => {
    let trocou = false;
    abrirDialogo({
      titulo: TEXTOS.jaExiste(`<span class="dlg-cor" style="--c:${cor(timer.cor)}">${esc(timer.nome)}</span>`),
      corpo: `<p class="dlg-p">${TEXTOS.ligarAEleEmVez}</p>${camposDaSessao(pedido)}`,
      enviar: TEXTOS.ligarA(esc(timer.nome)),
      cancelar: TEXTOS.criarOutro,
      aoCancelar() {
        trocou = true;
        ok(criarOutro());
      },
      async aoEnviar(form) {
        if (!perguntaDaSessao(await chamar('obter_estado'), pedido.sessao_id)) {
          faixa(TEXTO_PEDIDO_DESCARTADO);
          return;
        }
        await ligar(pedido.sessao_id, timer.id, true, marcado(form, 'regra'), false, pedido.pasta || null);
      },
      aoFechar: () => {
        if (!trocou) ok(null);
      },
    });
  });
}

/**
 * "Novo timer". Com `pedido` (o "+ Novo timer…" da pergunta de sessão nova), o nome vem
 * sugerido pela pasta e, ao criar, a sessão é ligada ao timer novo (desde o início, com a regra
 * de pasta se a caixa ficar marcada), o que resolve a pergunta. Cancelar não muda a pergunta.
 * Ao criar, o estado é conferido de novo: com a pergunta já resolvida, nada é criado; com um
 * timer de mesmo nome (e sem `mesmoNome`), oferece ligar a ele (`ligarAoExistente`).
 * Spec 016: `nome`, o nome sugerido sem pedido (o do programa); `depoisDeCriar(id)`, o que fazer com
 * o timer novo antes de o diálogo fechar (ligar o programa: um erro fica no diálogo).
 */
export function novoTimer(snap, grupoId = null, pedido = null, { mesmoNome = false, espacoId = null, nome: sugerido = null, depoisDeCriar = null } = {}) {
  const grupo = snap.grupos.find((g) => g.id === grupoId && g.id !== null) ?? null;
  const usadas = (grupo?.timers ?? todosTimers(snap)).map((t) => t.cor);
  const corInicial = grupo && !grupo.timers.length && PALETA.includes(grupo.cor) ? grupo.cor : corLivre(usadas);
  // `timer`: o timer já criado (um "Criar" de novo, depois de um erro ao ligar, não cria outro)
  const feito = { grupo: null, timer: null };
  return new Promise((ok) => {
    abrirDialogo({
      titulo: TEXTOS.tituloNovoTimer,
      enviar: TEXTOS.criar,
      // só nome, grupo e cor à vista; o resto em "Mais opções" (aberto quando veio de uma sessão,
      // com o "sempre nesta pasta" à vista)
      corpo:
        campoTexto('nome', TEXTOS.nome, pedido?.nome ?? sugerido ?? '', '', 'autofocus') +
        campoSigla('') +
        campoGrupo(snap, grupo?.id ?? null, espacoId ?? espacoPreEscolhido(snap, null)) +
        campoCor(corInicial) +
        maisOpcoes((pedido ? camposDaSessao(pedido) : '') + campoCard({}), Boolean(pedido)),
      aoMontar(form) {
        ligarCodigos(form);
        ligarNovoGrupo(form);
        ligarSigla(form);
      },
      async aoEnviar(form) {
        const nome = nomeObrigatorio(form);
        let id = feito.timer;
        if (pedido && id === null) {
          const agora = await chamar('obter_estado');
          if (!perguntaDaSessao(agora, pedido.sessao_id)) {
            faixa(TEXTO_PEDIDO_DESCARTADO);
            return;
          }
          const igual = !mesmoNome && timerComNome(agora, nome);
          if (igual) {
            // troca este diálogo pelo "Já existe"; o "Criar outro" volta para cá
            ligarAoExistente(igual, { ...pedido, nome }, () => novoTimer(agora, null, { ...pedido, nome }, { mesmoNome: true }));
            return;
          }
        }
        if (id === null) {
          const grupo_id = await grupoDoTimer(form, snap, feito);
          const s = await chamar('criar_timer', { grupo_id, nome, cor: ler(form, 'cor'), espaco_id: feito.espaco ?? espacoDoForm(form, espacoId ?? espacoPreEscolhido(snap, null)), sigla: siglaDoForm(form) });
          await arquivarSobra(feito, grupo_id);
          const t = todosTimers(s).find((x) => x.id === maiorId(todosTimers(s)));
          id = t?.id ?? null;
          feito.timer = id;
          const card = cardDoTimer(form);
          if (t && (card.link_card || card.link_card_nome)) {
            await chamar('editar_timer', { timer: timerParaSalvar({ ...t, ...card }) });
          }
        }
        if (pedido && id !== null) await ligar(pedido.sessao_id, id, true, marcado(form, 'regra'), false, pedido.pasta || null);
        if (depoisDeCriar && id !== null) await depoisDeCriar(id);
        ok(id);
      },
      aoFechar: (enviado) => {
        if (!enviado) arquivarSobra(feito, null);
        ok(null);
      },
    });
  });
}

const campoCard = (t) =>
  campoLink('link_card', TEXTOS.linkDoCard, t.link_card, TEXTOS.linkDoCardDica, 'link_card_nome', TEXTOS.nomeDoCard, t.link_card_nome, true);

const cardDoTimer = (form) => {
  const [link_card, link_card_nome] = linkComNome(form, 'link_card', 'link_card_nome');
  return { link_card, link_card_nome };
};

/**
 * O ajuste do formulário: { delta_ms, motivo, atividade_id } ou nulo (sem minutos). Lança se
 * estiver errado. Sem o seletor de atividade, `atividade_id` vem nulo (o núcleo usa a padrão do
 * timer).
 */
export function ajusteDoForm(form) {
  const min = ler(form, 'aj_min').trim();
  const motivo = vazioParaNulo(ler(form, 'aj_motivo'));
  if (!min) {
    if (!motivo) return null;
    focar(form.elements.aj_min);
    throw TEXTOS.ajusteDigaMinutos;
  }
  const delta = deltaDoAjuste(ler(form, 'aj_sinal'), min);
  if (delta === null) {
    focar(form.elements.aj_min);
    throw TEXTOS.ajusteInteiro;
  }
  const at = ler(form, 'aj_atividade');
  return { delta_ms: delta, motivo, atividade_id: at ? Number(at) : null };
}

/**
 * "Atividade padrão" do editar timer: a do Claude trabalhando, da leitura e do ▶ (um timer de
 * curso pode ter Estudo). Só aparece com mais de uma atividade.
 */
export function campoAtividadePadrao(timer, ativas = atividadesAtivas()) {
  if (ativas.length < 2 && atividadePorId(timer.atividade_padrao_id ?? TRABALHO)?.arquivada !== true) return '';
  return `<label class="campo"><span>${TEXTOS.atividadePadrao}</span><select name="atividade_padrao">${opcoesDeAtividade(ativas, timer.atividade_padrao_id ?? TRABALHO)}</select>
<small>${TEXTOS.atividadePadraoDica}</small></label>`;
}

/**
 * "Atividades no painel" do editar timer (rodada 20): uma caixa por atividade não arquivada,
 * marcadas as que aparecem (o padrão é todas). A padrão do timer vem marcada e desabilitada, com a
 * dica. Ocultar só esconde a linha no painel: com tempo desde o zerar ou rodando, ela aparece.
 */
export function campoAtividadesNoPainel(timer, ativas = atividadesAtivas()) {
  if (ativas.length < 2) return '';
  const ocultas = new Set(timer.atividades_ocultas ?? []);
  const padrao = timer.atividade_padrao_id ?? TRABALHO;
  const caixas = ativas
    .map((a) => {
      const ehPadrao = a.id === padrao;
      const marcada = ehPadrao || !ocultas.has(a.id);
      const dica = ehPadrao ? ` title="${esc(TEXTOS.atividadePadraoSempre)}"` : '';
      return `<label class="chk at-painel"${dica}><input type="checkbox" name="at_painel" value="${a.id}"${marcada ? ' checked' : ''}${ehPadrao ? ' disabled' : ''}><span><i style="--a:${cor(a.cor)}"></i>${esc(a.nome)}</span></label>`;
    })
    .join('');
  return `<fieldset class="campo at-painel-g"><legend>${esc(TEXTOS.atividadesNoPainel)}</legend>${caixas}<small>${esc(TEXTOS.atividadesNoPainelDica)}</small></fieldset>`;
}

/** As atividades desmarcadas em "Atividades no painel" (nulo sem a seção: ficam as de antes). */
export function atividadesOcultasDoForm(form) {
  const caixas = [...(form.querySelectorAll?.('input[name="at_painel"]') ?? [])];
  if (!caixas.length) return null;
  return caixas.filter((c) => !c.checked && !c.disabled).map((c) => Number(c.value));
}

/** Trocar a atividade padrão no editar timer troca a caixa desabilitada (a padrão aparece sempre). */
function ligarAtividadesNoPainel(form) {
  const sel = form.elements.atividade_padrao;
  if (!sel) return;
  sel.addEventListener('change', () => {
    for (const c of form.querySelectorAll('input[name="at_painel"]')) {
      const ehPadrao = c.value === sel.value;
      if (ehPadrao) c.checked = true;
      c.disabled = ehPadrao;
      c.closest('label').title = ehPadrao ? TEXTOS.atividadePadraoSempre : '';
    }
  });
}

/** O que o "Mais opções" do editar timer já tem dentro, para ver sem abrir. */
export function resumoDoTimer(t) {
  const partes = [];
  if (t.link_card) partes.push(TEXTOS.resumoCard);
  const padrao = t.atividade_padrao_id ?? TRABALHO;
  if (padrao !== TRABALHO) partes.push(minusculas(atividadePorId(padrao)?.nome ?? TEXTOS.atividadeGenerica));
  if (ajusteDoTimer(t)) partes.push(TEXTOS.resumoAjuste);
  return partes.join(' · ');
}

// ---- pastas deste timer (rodada 15) ----

/**
 * O que perguntar antes de gravar uma regra (`conf`: a conferência do núcleo), ou nulo: a pasta-mãe
 * e a regra que já é de outro timer pedem um clique a mais. `timerNome` já vem escapado.
 */
export function confirmacaoDaRegra(conf, timerNome) {
  const textos = [];
  if (conf?.pasta_mae) textos.push(avisoPastaMae(timerNome));
  if (conf?.outro_timer_nome) textos.push(TEXTOS.regraDeOutroPassar(esc(conf.outro_timer_nome), timerNome));
  if (!textos.length) return null;
  return { textos, botao: conf.outro_timer_nome ? TEXTOS.passarPara(timerNome) : TEXTOS.porARegra };
}

/**
 * "Pastas deste timer" no editar timer: as regras de pasta dele, cada uma com "Trocar pasta…" e
 * "Tirar", e "+ Acrescentar pasta…". `pendente`: a confirmação de uma regra escolhida
 * (`confirmacaoDaRegra` com a pasta); `erro`: por que a última pasta não serviu.
 */
export function corpoPastasDoTimer(regras, timerId, pendente = null, erro = '', estadoClaude = null) {
  const deste = (regras ?? []).filter((r) => r.timer_id === timerId);
  const lista = deste.length
    ? `<ul class="pt-lista">${deste
        .map(
          (r) => `<li><code class="aj-cam" title="${esc(r.pasta)}">${esc(r.pasta)}</code><button type="button" class="bt mini" data-pasta="trocar" data-id="${r.id}">${TEXTOS.trocarPasta}</button><button type="button" class="bt mini" data-pasta="tirar" data-id="${r.id}">${TEXTOS.tirar}</button></li>`,
        )
        .join('')}</ul>`
    : `<p class="pt-vazio">${TEXTOS.nenhumaPasta}</p>`;
  const conf = pendente
    ? `<div class="dlg-aviso pt-conf" role="alert"><code class="aj-cam">${esc(pendente.pasta)}</code>${pendente.textos.map((x) => `<p>${x}</p>`).join('')}<div class="pt-bts"><button type="button" class="bt mini pri" data-pasta="confirmar">${pendente.botao}</button><button type="button" class="bt mini" data-pasta="cancelar">${TEXTOS.cancelar}</button></div></div>`
    : '';
  return `<span>${TEXTOS.pastasDesteTimer}</span>${linhaClaudeDesconectado(estadoClaude)}${lista}${conf}${erro ? `<p class="pt-erro" role="alert">${esc(erro)}</p>` : ''}
<div class="pt-bts"><button type="button" class="bt mini" data-pasta="acrescentar">${TEXTOS.acrescentarPasta}</button></div>
<small>${TEXTOS.pastasDesteTimerDica}</small>`;
}

/** Avisa a tela de Ajustes (Grupos e regras de pasta) que as regras mudaram. */
function regrasMudaram(regras) {
  document.dispatchEvent(new CustomEvent('regras-mudaram', { detail: regras }));
}

/** Liga os botões das "Pastas deste timer" (tudo grava na hora, fora do "Salvar" do timer). */
function ligarPastasDoTimer(form, timer) {
  const bloco = form.querySelector('[data-bloco="pastas-timer"]');
  if (!bloco) return;
  let regras = [];
  let pendente = null;
  let erro = '';
  let estadoClaude = null;
  const desenhar = () => {
    bloco.innerHTML = corpoPastasDoTimer(regras, timer.id, pendente, erro, estadoClaude);
  };
  ligarLinhaClaude(bloco);
  estadoDoClaude().then((e) => {
    estadoClaude = e;
    desenhar();
  });
  const gravar = async (pasta, trocar) => {
    regras = await chamar('salvar_regra', { pasta, timer_id: timer.id, trocar: trocar ?? null });
    pendente = null;
    erro = '';
    desenhar();
    regrasMudaram(regras);
  };
  const escolher = async (trocar) => {
    // não chamar de `atual`: esse nome é o diálogo aberto (o estado do módulo)
    const trocada = regras.find((r) => r.id === trocar);
    const pasta = await chamar('escolher_pasta', {
      inicial: trocada?.pasta ?? null,
      titulo: trocada ? TEXTOS.trocarAPastaDe(timer.nome) : TEXTOS.pastaPara(timer.nome),
    });
    if (!pasta) return;
    const conf = await chamar('conferir_regra', { pasta, timer_id: timer.id });
    if (conf.erro) {
      pendente = null;
      erro = conf.erro;
      return desenhar();
    }
    const c = confirmacaoDaRegra(conf, esc(timer.nome));
    if (c) {
      pendente = { ...c, pasta: conf.pasta, trocar };
      erro = '';
      return desenhar();
    }
    await gravar(conf.pasta, trocar);
  };
  const tirar = async (id) => {
    const r = regras.find((x) => x.id === id);
    if (!r) return;
    regras = await chamar('remover_regra_pasta', { id });
    pendente = null;
    erro = '';
    desenhar();
    regrasMudaram(regras);
    faixa(TEXTOS.regraTirada, TEXTOS.desfazer, async () => {
      // a pasta que virou regra de outro timer no meio-tempo não é tomada: o erro diz de quem
      regras = await chamar('restaurar_regra', { pasta: r.pasta, timer_id: r.timer_id });
      if (bloco.isConnected) desenhar();
      regrasMudaram(regras);
    }, 10_000);
  };
  bloco.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-pasta]');
    if (!b || b.disabled) return;
    const id = b.dataset.id ? Number(b.dataset.id) : null;
    b.disabled = true;
    try {
      switch (b.dataset.pasta) {
        case 'acrescentar':
          return await escolher(null);
        case 'trocar':
          return await escolher(id);
        case 'tirar':
          return await tirar(id);
        case 'confirmar':
          return pendente && (await gravar(pendente.pasta, pendente.trocar));
        case 'cancelar':
          pendente = null;
          return desenhar();
      }
    } catch (e) {
      console.error('worktimer: pastas do timer', e);
      erro = texto(e);
      desenhar();
    } finally {
      if (b.isConnected) b.disabled = false;
    }
  });
  chamar('regras_pasta')
    .then((v) => {
      regras = v;
      desenhar();
    })
    .catch((e) => {
      console.error('worktimer: regras_pasta', e);
      erro = texto(e);
      desenhar();
    });
}

// ---- programas e sites (spec 016) ----

/** Os navegadores (a lista do núcleo): ligar o programa liga o navegador inteiro, com todos os sites. */
const NAVEGADORES = ['msedge', 'chrome', 'brave', 'vivaldi', 'opera', 'firefox'];
export const ehNavegador = (processo) => NAVEGADORES.includes(String(processo ?? '').toLowerCase());

/** O "usando o PC nos últimos N min" da dica (a config `uso_s`; 3 min por padrão). */
const usoMin = (snap) => Math.max(1, Math.round((snap?.config?.uso_s ?? 180) / 60));

/**
 * O ícone de um programa ou de um site nas listas: o do executável, com o programa aberto
 * (`programas`, a lista do `programas_abertos`); sem ele, o genérico do conjunto (a janela; no site,
 * o link).
 */
export function iconeDoPrograma(tipo, valor, programas = []) {
  const aberto = tipo === 'programa' ? (programas ?? []).find((p) => p.processo === valor) : null;
  if (aberto?.icone?.startsWith('data:image/')) return `<span class="pg-ic"><img class="pg-img" src="${esc(aberto.icone)}" alt=""></span>`;
  const ehSite = tipo === 'site';
  return `<span class="pg-ic">${icone(ehSite ? 'link' : 'abrir')}</span>`;
}

/** O nome e, pequeno, o `.exe` (ou "site"): "Blender <small>blender.exe</small>". */
export const nomeComChave = (tipo, valor, nome) =>
  `${esc(nome || valor)} <small>${tipo === 'site' ? esc(TEXTOS.marcaSite) : `${esc(valor)}.exe`}</small>`;

/**
 * O que a lista dos programas abertos diz de cada um no editar do timer `timerId`, pelas `regras`:
 * o já ligado a ele, desabilitado ("ligado a este timer"); o de outro timer, "ligado a Pessoal"
 * (escolhido, passa para este).
 */
export const marcaDasRegras = (regras, timerId) => (p) => {
  const r = (regras ?? []).find((x) => x.tipo === 'programa' && x.valor === p.processo);
  if (!r) return { desabilitado: false, marca: '' };
  return r.timer_id === timerId ? { desabilitado: true, marca: TEXTOS.ligadoAEste } : { desabilitado: false, marca: TEXTOS.ligadoA(r.timer_nome) };
};

/**
 * A lista do "+ Programa aberto…" (o que o campo de busca redesenha): os `programas` com janela, cada
 * um com o ícone, o nome amigável e o `.exe` (o navegador, "· o navegador inteiro"), e a `marcar(p)`
 * (`{ desabilitado, marca }`). A busca olha o nome e o `.exe`. Cada um é uma opção do listbox
 * (`data-i`: a posição na lista, o id estável do combobox).
 */
export function itensDeProgramasAbertos(programas, marcar, busca = '') {
  const q = normalizarBusca(busca);
  const achados = (programas ?? []).map((p, i) => [p, i]).filter(([p]) => !q || [p.nome, p.processo].some((x) => normalizarBusca(x).includes(q)));
  if (!achados.length) return `<p class="dlg-p" role="presentation">${esc(q ? TEXTOS.nenhumProgramaCom(busca.trim()) : TEXTOS.nenhumProgramaAberto)}</p>`;
  return achados
    .map(([p, i]) => {
      const { desabilitado, marca } = marcar(p);
      const exe = `${p.processo}.exe${ehNavegador(p.processo) ? ` · ${TEXTOS.navegadorInteiro}` : ''}`;
      return `<button type="button" class="it pg-it" data-i="${i}"${atributosDeOpcao(desabilitado)}>${iconeDoPrograma('programa', p.processo, [p])}<span class="it-n">${esc(p.nome)}</span><small class="it-p">${esc(exe)}</small>${marca ? `<small class="it-t">${esc(marca)}</small>` : ''}</button>`;
    })
    .join('');
}

/** As sugestões do "+ Site…": os `sites` em foco há pouco que batem com o `texto`, com o título. */
export function sugestoesDeSite(sites, texto = '') {
  const q = normalizarBusca(texto);
  const v = (sites ?? []).filter((x) => !q || normalizarBusca(x).includes(q));
  if (!v.length) return '';
  return `<small class="pg-sub">${TEXTOS.abertosHaPouco}</small>${v.map((x) => `<button type="button" class="it pg-it" data-site="${esc(x)}">${iconeDoPrograma('site', x)}<span class="it-n">${esc(x)}</span></button>`).join('')}`;
}

/**
 * O "+ Programa aberto…" e o "+ Site…" (os botões, com o aberto marcado) e o painel aberto embaixo
 * deles (`estado.aberto`: 'programa', 'site' ou nulo): a lista dos programas com a busca (combobox),
 * ou o campo do site (placeholder `youtube.com`) com o erro junto dele, a dica de que os sites
 * valem só no Edge (revisão final I2; o campo a cita no `aria-describedby`), as sugestões e o botão
 * `botaoSite`. `at(nome)`: o atributo da ação de cada botão (o editar e os Ajustes têm os seus). O
 * painel marca `data-sem-envio`: o Enter nele não envia o diálogo em volta.
 */
export function escolhedorDePrograma(at, estado, programas, marcar, botaoSite) {
  const aberto = estado?.aberto ?? null;
  const botoes = `<div class="pt-bts"><button type="button" class="bt mini" ${at('programas')} aria-expanded="${aberto === 'programa'}">${TEXTOS.programaAberto}</button><button type="button" class="bt mini" ${at('site')} aria-expanded="${aberto === 'site'}">${TEXTOS.maisSite}</button></div>`;
  if (aberto === 'programa') {
    return `${botoes}<div class="pg-painel" data-sem-envio>${campoDeBusca(TEXTOS.buscarPrograma, estado.busca ?? '')}<div class="lista" id="${ID_LISTA}" role="listbox" aria-label="${TEXTOS.listaDeProgramas}">${itensDeProgramasAbertos(programas, marcar, estado.busca ?? '')}</div></div>`;
  }
  if (aberto === 'site') {
    const erro = estado.erro ? `<p class="pt-erro" id="pg-site-erro" role="alert">${esc(estado.erro)}</p>` : '';
    const descrito = erro ? ' aria-invalid="true" aria-describedby="pg-site-erro pg-site-dica"' : ' aria-describedby="pg-site-dica"';
    return `${botoes}<div class="pg-painel" data-sem-envio><input type="text" name="pg-site" class="busca" placeholder="youtube.com" aria-label="${TEXTOS.rotuloSite}" autocomplete="off" spellcheck="false" autofocus${descrito} value="${esc(estado.site ?? '')}">${erro}<small class="pg-dica" id="pg-site-dica">${TEXTOS.dicaSitesSoNoEdge}</small><div class="pg-sug">${sugestoesDeSite(estado.sites, estado.site ?? '')}</div><div class="pt-bts"><button type="button" class="bt mini" ${at('fechar')}>${TEXTOS.cancelar}</button><button type="button" class="bt mini pri" ${at('site-ok')}>${botaoSite}</button></div></div>`;
  }
  return botoes;
}

/**
 * Depois de desenhar o painel aberto em `bloco`: a busca da lista dos programas (`ligarBusca`; o
 * texto fica em `estado.busca`, e `itens(busca)` devolve o HTML da lista), ou o filtro das sugestões
 * do site e o Enter nele (`aoSite`); o Esc em qualquer lugar do painel chama `aoFechar` (fecha só o
 * painel; o diálogo em volta deixa a tecla com ele). Com `focar` (o painel aberto agora pela pessoa,
 * ou o erro do site), o foco no campo; redesenhado por outro motivo, o foco não pula.
 */
export function ligarEscolhedor(bloco, estado, { itens, aoSite, aoFechar, focar = false }) {
  const painel = bloco.querySelector('.pg-painel');
  if (!painel) return;
  painel.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    ev.preventDefault();
    ev.stopPropagation();
    aoFechar();
  });
  if (estado.aberto === 'programa') {
    ligarBusca(painel, (texto) => {
      estado.busca = texto;
      return itens(texto);
    });
    if (focar) painel.querySelector('[data-busca]')?.focus();
    return;
  }
  const campo = painel.querySelector('[name="pg-site"]');
  if (!campo) return;
  const sug = painel.querySelector('.pg-sug');
  campo.addEventListener('input', () => {
    estado.site = campo.value;
    if (sug) sug.innerHTML = sugestoesDeSite(estado.sites, campo.value);
  });
  campo.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    if (!ev.repeat) aoSite(campo.value);
  });
  if (!focar) return;
  campo.focus();
  campo.setSelectionRange(campo.value.length, campo.value.length);
}

/**
 * O "Desfazer" de ligar um programa ou um site (`prog`: `{ tipo, valor, nome }`) a um timer, pelas
 * regras de `antes` e de `depois`: a que era de outro timer volta para ele; a nova sai. `[comando,
 * argumentos]`, ou nulo sem a regra.
 */
export function desfazerDaRegra(antes, depois, prog) {
  const mesma = (r) => r.tipo === prog.tipo && r.valor === prog.valor;
  const era = (antes ?? []).find(mesma);
  if (era) return ['salvar_regra_janela', { tipo: era.tipo, valor: era.valor, nome: era.nome ?? null, timer_id: era.timer_id }];
  const nova = (depois ?? []).find(mesma);
  return nova ? ['remover_regra_janela', { id: nova.id }] : null;
}

/** A faixa com o "Desfazer" de um `[comando, argumentos]` (o `desfazerDaRegra`); `depois` recebe o que o comando devolveu. */
const faixaDeRegra = (msg, desfazer, depois = () => {}) =>
  desfazer ? faixa(msg, TEXTOS.desfazer, async () => depois(await chamar(desfazer[0], desfazer[1])), 10_000) : faixa(msg);

/**
 * "Programas e sites deste timer" no editar timer (spec 016, desenho 3), logo abaixo das pastas: as
 * regras dele (`regras`: todas as do `regras_janela`), cada uma com o ícone (do programa aberto, nos
 * `programas`; sem ele, o genérico), o nome e "Tirar"; vazia, "Nenhum programa ou site." (com
 * `estado.carregando`, as regras ainda não chegaram: nada); e o "+ Programa aberto…" e o
 * "+ Site…" (`escolhedorDePrograma`, com o `estado` do painel).
 */
export function corpoProgramasDoTimer(regras, timerId, programas = [], estado = {}) {
  const deste = (regras ?? []).filter((r) => r.timer_id === timerId);
  const lista = deste.length
    ? `<ul class="pt-lista pg-lista">${deste
        .map(
          (r) =>
            `<li>${iconeDoPrograma(r.tipo, r.valor, programas)}<span class="pg-n">${nomeComChave(r.tipo, r.valor, r.nome)}</span><button type="button" class="bt mini" data-prog="tirar" data-id="${r.id}" aria-label="${esc(`${TEXTOS.tirar} ${r.nome || r.valor}`)}">${TEXTOS.tirar}</button></li>`,
        )
        .join('')}</ul>`
    : estado.carregando
      ? ''
      : `<p class="pt-vazio">${TEXTOS.nenhumPrograma}</p>`;
  const erro = estado.erroLista ? `<p class="pt-erro" role="alert">${esc(estado.erroLista)}</p>` : '';
  const escolhedor = escolhedorDePrograma((n) => `data-prog="${n}"`, estado, programas, marcaDasRegras(regras, timerId), TEXTOS.ligar);
  return `<span>${TEXTOS.programasDesteTimer}</span>${lista}${erro}${escolhedor}<small>${TEXTOS.programasDesteTimerDica(estado.usoMin ?? 3)}</small>`;
}

/** Avisa quem mostra as regras de programa e site (os Ajustes) que elas mudaram (`regras` nulo: sem a lista nova, leia de novo). */
function regrasJanelaMudaram(regras) {
  document.dispatchEvent(new CustomEvent('regras-janela-mudaram', { detail: regras }));
}

/**
 * As regras de programa e site e os ícones delas (spec 016): as regras desenham assim que chegam
 * (`aoRegras`; a falha, `aoErro`), com o ícone genérico; os programas abertos (os ícones, que podem
 * demorar) chegam depois (`aoProgramas`), e a falha deles fica sem aviso (o genérico fica).
 * `chamarFn`: o `chamar` (o teste passa o dele).
 */
export function carregarRegrasDoTimer(chamarFn, { aoRegras, aoProgramas, aoErro }) {
  const regras = chamarFn('regras_janela').then(aoRegras, aoErro);
  const programas = chamarFn('programas_abertos').then(aoProgramas, (e) => console.error('worktimer: programas_abertos', e));
  return Promise.all([regras, programas]);
}

/** Liga a seção "Programas e sites deste timer" (tudo grava na hora, fora do "Salvar" do timer). */
function ligarProgramasDoTimer(form, timer, uso) {
  const bloco = form.querySelector('[data-bloco="programas-timer"]');
  if (!bloco) return;
  let regras = [];
  let programas = [];
  const estado = { aberto: null, busca: '', site: '', sites: [], erro: '', erroLista: '', usoMin: uso, carregando: true };
  const marcar = () => marcaDasRegras(regras, timer.id);
  // o foco vai ao campo do painel só quando a pessoa o abre (ou erra o site): um "Tirar" ou um
  // "Desfazer" com o painel aberto não o puxa para lá
  const desenhar = (focar = false) => {
    bloco.innerHTML = corpoProgramasDoTimer(regras, timer.id, programas, estado);
    ligarEscolhedor(bloco, estado, { itens: (q) => itensDeProgramasAbertos(programas, marcar(), q), aoSite: (v) => ligarSite(v), aoFechar: fecharEFocar, focar });
  };
  const mudou = (v) => {
    regras = v;
    regrasJanelaMudaram(v);
    if (bloco.isConnected) desenhar();
  };
  const fechar = () => Object.assign(estado, { aberto: null, busca: '', site: '', erro: '', erroLista: '' });
  // fechado o painel (o Esc, o "Cancelar", o escolhido), o foco volta ao botão que o abriu
  function fecharEFocar() {
    const qual = estado.aberto;
    fechar();
    desenhar();
    bloco.querySelector(`[data-prog="${qual === 'site' ? 'site' : 'programas'}"]`)?.focus();
  }
  // liga ao timer; o que era de outro timer passa para este, com a faixa e o "Desfazer"
  const ligarAqui = async (prog) => {
    const antes = regras;
    const depois = await chamar('salvar_regra_janela', { tipo: prog.tipo, valor: prog.valor, nome: prog.nome ?? null, timer_id: timer.id });
    regras = depois;
    regrasJanelaMudaram(depois);
    if (bloco.isConnected) fecharEFocar();
    const era = antes.find((r) => r.tipo === prog.tipo && r.valor === prog.valor);
    if (era && era.timer_id !== timer.id) faixaDeRegra(TEXTOS.passaAContarEm(prog.nome || prog.valor, timer.nome), desfazerDaRegra(antes, depois, prog), mudou);
  };
  async function ligarSite(valor) {
    if (!valor.trim()) {
      estado.erro = TEXTOS.digaOSite;
      return desenhar(true);
    }
    try {
      await ligarAqui({ tipo: 'site', valor: valor.trim(), nome: null });
    } catch (e) {
      console.error('worktimer: site do timer', e);
      estado.site = valor;
      estado.erro = texto(e);
      desenhar(true);
    }
  }
  const abrir = async (qual) => {
    if (estado.aberto === qual) {
      fechar();
      return desenhar();
    }
    fechar();
    // a lista dos programas abertos e os sites de há pouco são lidos a cada vez (mudam sempre)
    if (qual === 'programa') programas = await chamar('programas_abertos');
    else estado.sites = await chamar('sites_recentes');
    estado.aberto = qual;
    desenhar(true);
  };
  const tirar = async (id) => {
    const r = regras.find((x) => x.id === id);
    if (!r) return;
    mudou(await chamar('remover_regra_janela', { id }));
    faixaDeRegra(TEXTOS.saiuDesteTimer(r.nome || r.valor), ['salvar_regra_janela', { tipo: r.tipo, valor: r.valor, nome: r.nome ?? null, timer_id: r.timer_id }], mudou);
  };
  bloco.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-prog], .it');
    if (!b || b.disabled) return;
    try {
      if (b.dataset.i !== undefined) {
        const p = programas[Number(b.dataset.i)];
        if (p) await ligarAqui({ tipo: 'programa', valor: p.processo, nome: p.nome });
        return;
      }
      if (b.dataset.site !== undefined) return await ligarSite(b.dataset.site);
      switch (b.dataset.prog) {
        case 'tirar':
          return await tirar(Number(b.dataset.id));
        case 'programas':
          return await abrir('programa');
        case 'site':
          return await abrir('site');
        case 'site-ok':
          return await ligarSite(bloco.querySelector('[name="pg-site"]')?.value ?? '');
        case 'fechar':
          return fecharEFocar();
      }
    } catch (e) {
      console.error('worktimer: programas do timer', e);
      estado.erroLista = texto(e);
      desenhar();
    }
  });
  // as regras na hora, com o ícone genérico; o de cada programa aberto quando a lista chegar (com o
  // painel aberto, ele já leu a dele)
  carregarRegrasDoTimer(chamar, {
    aoRegras: (r) => {
      regras = r;
      estado.carregando = false;
      if (bloco.isConnected) desenhar();
    },
    aoProgramas: (p) => {
      if (estado.aberto) return;
      programas = p ?? [];
      if (bloco.isConnected) desenhar();
    },
    aoErro: (e) => {
      console.error('worktimer: regras_janela', e);
      estado.carregando = false;
      estado.erroLista = texto(e);
      if (bloco.isConnected) desenhar();
    },
  });
}

/**
 * O que ligar o programa ou o site `prog` ao timer `timerId` faz (spec 016), pelo `snap` de agora:
 * com a pergunta `perguntaId` ainda de pé, a resposta `ligar:<id>:regra` (o núcleo cria a regra);
 * sem pergunta (o "Ligar" da linha "agora"), ou com ela já resolvida entre abrir a lista e escolher
 * (no dock, ou sozinha), a regra direto. `[comando, argumentos]`.
 */
export function comoLigarPrograma(snap, perguntaId, prog, timerId) {
  if (perguntaId !== null && (snap?.perguntas ?? []).some((p) => p.id === perguntaId)) {
    return ['responder', { pergunta_id: perguntaId, valor: `ligar:${timerId}:regra` }];
  }
  const nome = prog.tipo === 'programa' ? prog.nome || prog.valor : null;
  return ['salvar_regra_janela', { tipo: prog.tipo, valor: prog.valor, nome, timer_id: timerId }];
}

/**
 * "Ligar Blender a…" (spec 016): a lista de timers do "Ligar a um timer" para um programa ou um site
 * (`prog`: `{ tipo, valor, nome }`), pedida pelo "Ligar" da linha "agora" ou pela pergunta do programa
 * novo (`perguntaId`). Escolhido o timer, com a pergunta ainda de pé, a resposta `ligar:<id>:regra`
 * (o núcleo cria a regra); sem ela, `salvar_regra_janela` e `aoLigar(texto, desfazer)` com a faixa
 * "Blender passa a contar em Trabalho." (`desfazer`: o `desfazerDaRegra`). O "+ Novo timer…" abre o
 * "Novo timer" com o nome do programa (`abrirNovo`: direto, sem a lista) e liga ao criar.
 * Devolve quando o diálogo abre.
 */
export async function ligarProgramaATimer(lerSnap, prog, { perguntaId = null, comNovo = true, abrirNovo = false, aoLigar = faixaDeRegra } = {}) {
  const nome = prog.nome || prog.valor;
  // a pergunta respondida noutro lugar (o dock, a outra janela) não é respondida de novo
  const ligar = async (timerId) => {
    const snap = await chamar('obter_estado');
    const [comando, args] = comoLigarPrograma(snap, perguntaId, prog, timerId);
    if (comando === 'responder') {
      await chamar(comando, args);
      // a resposta não devolve as regras: os Ajustes abertos leem de novo
      regrasJanelaMudaram(null);
      return;
    }
    const antes = await chamar('regras_janela');
    const depois = await chamar(comando, args);
    regrasJanelaMudaram(depois);
    const t = todosTimers(snap).find((x) => x.id === timerId);
    aoLigar(TEXTOS.passaAContarEm(nome, t?.nome ?? ''), desfazerDaRegra(antes, depois, prog), regrasJanelaMudaram);
  };
  const novo = (busca) => novoTimer(lerSnap(), null, null, { nome: busca || (prog.tipo === 'programa' ? nome : ''), depoisDeCriar: ligar });
  if (abrirNovo) {
    novo(null);
    return;
  }
  // o cabeçalho: o programa e o `.exe` (ou o site)
  const sessao = { id: null, nome, cwd: prog.tipo === 'site' ? TEXTOS.marcaSite : `${prog.valor}.exe`, timer_id: null };
  let busca = '';
  const d = abrirDialogo({
    titulo: esc(TEXTOS.ligarProgramaA(nome)),
    corpo: corpoLigarATimer(lerSnap(), sessao, comNovo, null, busca),
    enviar: null,
    aoMontar(form) {
      ligarBusca(form, (q) => {
        busca = q;
        return itensDeLigarATimer(lerSnap(), sessao, comNovo, busca);
      });
      form.querySelector('.lista')?.addEventListener('click', async (ev) => {
        const b = ev.target.closest('.it');
        if (!b || b.disabled) return;
        if (b.dataset.novo) return novo(b.dataset.nome ?? null);
        b.disabled = true;
        try {
          await ligar(Number(b.dataset.timer));
          d.fechar();
        } catch (e) {
          console.error('worktimer: ligar programa', e);
          d.mostrarErro(texto(e));
          b.disabled = false;
        }
      });
    },
  });
}

export function editarTimer(snap, timerId) {
  const t = todosTimers(snap).find((x) => x.id === timerId);
  if (!t) return;
  const feito = { grupo: null };
  const dlg = abrirDialogo({
    titulo: TEXTOS.tituloEditarTimer,
    corpo:
      campoTexto('nome', TEXTOS.nome, t.nome, '', 'autofocus') +
      campoSigla(t.sigla) +
      campoGrupo(snap, t.grupo_id, t.espaco_id ?? ESPACO_PRIMEIRO, t.grupo_arquivado ?? null) +
      campoCor(t.cor) +
      `<div class="campo pastas-timer" data-bloco="pastas-timer">${corpoPastasDoTimer([], t.id)}</div>` +
      `<div class="campo programas-timer" data-bloco="programas-timer">${corpoProgramasDoTimer([], t.id, [], { usoMin: usoMin(snap), carregando: true })}</div>` +
      maisOpcoes(
        campoCard(t) +
          campoAtividadePadrao(t) +
          campoAtividadesNoPainel(t) +
          campoAjuste(t) +
          `<div class="campo dlg-arq"><span>${esc(TEXTOS.arquivarOuApagar)}</span><div class="ses-acoes"><button type="button" class="bt" data-arquivar>${esc(TEXTOS.arquivarReticencias)}</button><button type="button" class="bt perigo-txt" data-apagar>${esc(TEXTOS.apagarReticencias)}</button></div><small>${esc(TEXTOS.arquivarOuApagarDica)}</small></div>`,
        false,
        resumoDoTimer(t),
      ),
    aoMontar(form) {
      ligarCodigos(form);
      ligarNovoGrupo(form);
      ligarSigla(form);
      ligarDescartar(form, snap, t, () => editarTimer(snap, t.id));
      ligarPastasDoTimer(form, t);
      ligarProgramasDoTimer(form, t, usoMin(snap));
      ligarAtividadesNoPainel(form);
      // spec 004: o editar fecha (sem salvar) e o arquivar ou o apagar segue; o apagar sem horas
      // não abre diálogo (revisão M2)
      const erro = (e) => faixa(typeof e === 'string' ? e : TEXTOS.naoDeuCerto);
      const seguir = (f) => () => {
        dlg.fechar();
        f().catch(erro);
      };
      form.querySelector('[data-arquivar]')?.addEventListener('click', seguir(() => arquivarTimer(snap, t.id)));
      form.querySelector('[data-apagar]')?.addEventListener('click', seguir(() => apagarTimer(snap, t)));
    },
    async aoEnviar(form) {
      const nome = nomeObrigatorio(form);
      const ajuste = ajusteDoForm(form);
      // o nome do grupo novo é conferido antes do ajuste (que já grava)
      if (ler(form, 'grupo') === NOVO_GRUPO && !ler(form, 'grupo_nome').trim()) {
        form.elements.grupo_nome.focus();
        throw TEXTOS.deUmNomeAoGrupo;
      }
      const ocultas = atividadesOcultasDoForm(form);
      const comLugar = (grupo_id, espaco_id) =>
        timerParaSalvar({
          ...t,
          grupo_id,
          nome,
          sigla: siglaDoForm(form),
          cor: ler(form, 'cor'),
          ...cardDoTimer(form),
          arquivado: Boolean(t.arquivado),
          atividade_padrao_id: form.elements.atividade_padrao ? Number(ler(form, 'atividade_padrao')) : t.atividade_padrao_id,
          espaco_id,
        });
      // tudo conferido antes de gravar qualquer coisa (revisão da rodada 21): o ajuste, o lugar
      // (o espaço arquivado só barra um destino novo) e o espaço do grupo novo
      const g = grupoDoForm(ler(form, 'grupo'), ler(form, 'grupo_nome'), ler(form, 'grupo_cor'));
      const espacoAtual = t.espaco_id ?? ESPACO_PRIMEIRO;
      await chamar('checar_editar_timer', {
        timer: g.novo ? comLugar(t.grupo_id ?? null, espacoAtual) : comLugar(g.id, g.espaco ?? espacoDoForm(form, espacoAtual)),
        ocultas,
        ajuste,
        grupo_novo_espaco: g.novo ? espacoDoForm(form) : null,
      });
      // o ajuste antes (o timer arquivado não aceita mais ajuste); feito, os campos esvaziam para
      // um "Salvar" de novo, depois de um erro, não ajustar duas vezes
      if (ajuste) await gravarAjuste(form, t.id);
      const grupo_id = await grupoDoTimer(form, snap, feito);
      await chamar('editar_timer', {
        timer: comLugar(grupo_id, feito.espaco ?? espacoDoForm(form, espacoAtual)),
        ocultas,
      });
      await arquivarSobra(feito, grupo_id);
    },
    aoFechar: (enviado) => {
      if (!enviado) arquivarSobra(feito, null);
    },
  });
}

/** Grava o ajuste do formulário e mostra a faixa com o "Desfazer". Devolve se havia ajuste. */
async function gravarAjuste(form, timerId) {
  const ajuste = ajusteDoForm(form);
  if (!ajuste) return false;
  const id = await chamar('ajustar_hoje', {
    timer_id: timerId,
    atividade_id: ajuste.atividade_id,
    delta_ms: ajuste.delta_ms,
    motivo: ajuste.motivo,
  });
  form.elements.aj_min.value = '';
  form.elements.aj_motivo.value = '';
  // a faixa sai já, para o "Desfazer" existir mesmo se salvar o resto falhar
  const de = ajuste.atividade_id ? atividadePorId(ajuste.atividade_id) : null;
  faixa(
    TEXTOS.ajustadoHoje(textoDoAjuste(ajuste.delta_ms), de ? minusculas(de.nome) : null),
    TEXTOS.desfazer,
    () => chamar('desfazer_ajuste', { id }),
    10_000,
  );
  return true;
}

/**
 * "Ajustar hoje" sozinho, já numa atividade: o ✎ da linha dela no painel do timer. O mesmo campo
 * do editar timer (dá para trocar a atividade ali).
 */
export function ajustarHoje(snap, timerId, atividadeId) {
  const t = todosTimers(snap).find((x) => x.id === timerId);
  if (!t) return;
  abrirDialogo({
    titulo: TEXTOS.ajustarHojeTimer(esc(t.nome)),
    corpo: campoAjuste(t, atividadesAtivas(), atividadeId),
    enviar: TEXTOS.ajustar,
    aoMontar(form) {
      // o foco vai nos minutos (a atividade já veio escolhida)
      form.elements.aj_min?.setAttribute('autofocus', '');
      ligarDescartar(form, snap, t, () => ajustarHoje(snap, timerId, atividadeId));
    },
    async aoEnviar(form) {
      if (!(await gravarAjuste(form, t.id))) {
        focar(form.elements.aj_min);
        throw TEXTOS.digaMinutos;
      }
    },
  });
}

// ---- descartar o tempo de hoje ----

/** O botão "Descartar o tempo de hoje…" do "Ajustar hoje" abre a confirmação; `voltar` reabre o diálogo de antes. */
function ligarDescartar(form, snap, timer, voltar) {
  form.querySelector('[data-descartar]')?.addEventListener('click', () => confirmarDescartar(snap, timer.id, voltar));
}

/**
 * "Descartar o tempo de hoje de Cliente A?": o timer pausa e o tempo de hoje dele (trechos e ajustes à
 * mão) sai das contas e do total do dia. Era o ↺ "Zerar hoje" até a rodada 11; agora o ↺ só zera
 * o número. Dá para desfazer pela faixa, por 10 s. "Voltar" reabre o diálogo de onde veio.
 */
export function confirmarDescartar(snap, timerId, voltar = null) {
  const t = todosTimers(snap).find((x) => x.id === timerId);
  if (!t) return;
  abrirDialogo({
    titulo: TEXTOS.descartarTitulo(esc(t.nome)),
    corpo: `<p class="dlg-p">${TEXTOS.descartarTexto}</p>`,
    enviar: TEXTOS.descartar,
    perigo: true,
    voltar,
    async aoEnviar() {
      const d = await chamar('descartar_hoje', { timer_id: t.id });
      if (d.trechos.length || d.ajustes.length) {
        faixa(TEXTOS.descartado(t.nome), TEXTOS.desfazer, () => chamar('desfazer_descartar', { trechos: d.trechos, ajustes: d.ajustes }), 10_000);
      } else {
        faixa(TEXTOS.nadaParaDescartar);
      }
    },
  });
}

// ---- fechar a janela principal ----

/** Corpo do "Fechar o app?". */
export const corpoFechar = () =>
  `<p class="dlg-p">${TEXTOS.fecharTexto(NOME_APP)}</p>
${caixa('lembrar', TEXTOS.naoPerguntarDeNovo, TEXTOS.daParaMudarEmAjustes)}`;

/** Um "Fechar o app?" já está esperando outro diálogo fechar. */
let fecharDepois = false;

/**
 * O X da janela principal com `ao_fechar = "perguntar"`. "Manter na bandeja" fecha a janela
 * (a bandeja e o dock continuam); "Sair" encerra o app. Esc ou clicar fora: nada fecha.
 * `antes()` roda antes de responder (as gravações pendentes dos Ajustes).
 * Com outro diálogo aberto (editar um timer, a prévia dos hooks…), ele não é trocado: a
 * pergunta vem quando ele fechar.
 */
export function perguntarAoFechar({ antes = async () => {} } = {}) {
  const aberto = document.querySelector('.dlg-fundo');
  if (aberto) {
    if (!aberto.querySelector('.dlg-fechar') && !fecharDepois) {
      fecharDepois = true;
      faixa(TEXTOS.termineEsteDialogo(NOME_APP));
      const obs = new MutationObserver(() => {
        if (document.querySelector('.dlg-fundo')) return;
        obs.disconnect();
        fecharDepois = false;
        perguntarAoFechar({ antes });
      });
      obs.observe(document.body, { childList: true });
    }
    aberto.querySelector('.dlg [type="submit"], .dlg button')?.focus();
    return;
  }
  const responder = async (form, acao) => {
    const lembrar = marcado(form, 'lembrar');
    await antes();
    await chamar('fechar_principal', { acao, lembrar });
  };
  const d = abrirDialogo({
    titulo: TEXTOS.fecharTitulo(NOME_APP),
    corpo: corpoFechar(),
    enviar: TEXTOS.manterNaBandeja,
    cancelar: TEXTOS.sair,
    classe: 'dlg-fechar',
    async aoCancelar() {
      try {
        await responder(d.form, 'sair');
      } catch (e) {
        console.error('worktimer: fechar_principal', e);
        d.mostrarErro(texto(e));
      }
    },
    aoMontar(form) {
      // o foco começa no botão principal, não na caixa
      form.querySelector('[type="submit"]').autofocus = true;
    },
    aoEnviar: (form) => responder(form, 'bandeja'),
  });
}

// ---- minimizar a janela principal ----

/** Corpo do "Minimizar para a bandeja?". */
export const corpoMinimizar = () =>
  `<p class="dlg-p">${TEXTOS.minimizarTexto(NOME_APP)}</p>
${caixa('lembrar', TEXTOS.naoPerguntarDeNovo, TEXTOS.daParaMudarEmAjustes)}`;

/**
 * O minimizar da janela principal com `ao_minimizar = "perguntar"` (o núcleo já trouxe a janela
 * de volta). "Bandeja" fecha a janela como o X; "Barra de tarefas" minimiza. Esc ou clicar fora:
 * a janela fica aberta. Com outro diálogo aberto, não pergunta: minimiza na barra.
 * `antes()` roda antes de responder (as gravações pendentes dos Ajustes).
 */
export function perguntarAoMinimizar({ antes = async () => {} } = {}) {
  const responder = async (form, acao) => {
    const lembrar = form ? marcado(form, 'lembrar') : false;
    await antes();
    await chamar('minimizar_principal', { acao, lembrar });
  };
  if (document.querySelector('.dlg-fundo')) {
    responder(null, 'barra').catch((e) => console.error('worktimer: minimizar_principal', e));
    return;
  }
  const d = abrirDialogo({
    titulo: TEXTOS.minimizarTitulo,
    corpo: corpoMinimizar(),
    enviar: TEXTOS.bandeja,
    cancelar: TEXTOS.barraDeTarefas,
    classe: 'dlg-minimizar',
    async aoCancelar() {
      try {
        await responder(d.form, 'barra');
        d.fechar();
      } catch (e) {
        console.error('worktimer: minimizar_principal', e);
        d.mostrarErro(texto(e));
      }
    },
    aoMontar(form) {
      form.querySelector('[type="submit"]').autofocus = true;
    },
    aoEnviar: (form) => responder(form, 'bandeja'),
  });
}

// ---- sessões do Claude ----

/**
 * Liga a sessão ao timer. Se a sessão tem a pergunta dela pendente (sessão nova ou conversa nova),
 * responde a pergunta (assim ela some do dock). A resposta "ligar" sempre liga desde o início;
 * para "daqui para frente", liga pelo comando e depois dispensa a pergunta de sessão nova (a da
 * conversa nova sai sozinha ao ligar).
 * Lê o snapshot na hora, para não responder uma pergunta que já saiu. `pasta` (rodada 27): onde
 * fica a regra do "sempre nesta pasta" (uma das pastas da sessão, conferida pelo núcleo); nula: a
 * pasta onde a sessão começou.
 */
export async function ligar(sessaoId, timerId, desdeInicio, regra, soHoje = false, pasta = null) {
  const p = perguntaDaSessao(await chamar('obter_estado'), sessaoId);
  if (p && desdeInicio) {
    // a resposta da conversa nova já leva só os trechos de hoje (o núcleo); a pasta escolhida só
    // vale na de sessão nova
    const comPasta = regra && pasta && p.tipo === 'sessao_nova';
    return chamar('responder', { pergunta_id: p.id, valor: `ligar:${timerId}${comPasta ? `:pasta:${pasta}` : regra ? ':regra' : ''}` });
  }
  const s = await chamar('ligar_sessao', {
    sessao_id: sessaoId,
    timer_id: timerId,
    desde_inicio: desdeInicio,
    criar_regra: regra,
    so_hoje: soHoje,
    pasta: regra ? pasta : null,
  });
  return p?.tipo === 'sessao_nova' ? chamar('responder', { pergunta_id: p.id, valor: 'nao' }) : s;
}

// ---- o ✎ da sessão ligada (rodada 15) ----

/** Como a sessão entrou no timer, para o ✎ dela. */
export function comoEntrou(sessao) {
  switch (sessao?.ligacao) {
    case 'regra':
      return TEXTOS.entrouPelaPasta(sessao.regra_pasta ?? null);
    case 'mao':
      return TEXTOS.entrouAMao;
    case 'herdada':
      return TEXTOS.entrouContinuacao(sessao.nome);
    case 'leitura':
      return TEXTOS.entrouPelaLeitura;
    default:
      // de antes da versão que grava a origem (`deduzida`), ou sem origem gravada
      return TEXTOS.entrouAntes;
  }
}

/**
 * O corpo do ✎ da sessão: nome, pasta (só leitura), como entrou e o que dá para fazer. Ligada pela
 * regra, também "Trocar por uma subpasta…" e "Apagar esta regra".
 */
export function corpoSessao(sessao) {
  const regra = sessao.ligacao === 'regra' && sessao.regra_id != null;
  return `<label class="campo"><span>${TEXTOS.nome}</span><input type="text" value="${esc(sessao.nome)}" readonly></label>
<label class="campo"><span>${TEXTOS.pasta}</span><input type="text" class="mono" value="${esc(sessao.cwd)}" readonly title="${esc(sessao.cwd)}"></label>
<div class="campo"><span>${TEXTOS.comoEntrou}</span><p class="ses-como">${esc(comoEntrou(sessao))}</p></div>
<div class="ses-acoes">
  <button type="button" class="bt" data-ses="mover" autofocus>${TEXTOS.moverParaOutroTimer}</button>
  <button type="button" class="bt" data-ses="desligar">${TEXTOS.desligarDesteTimer}</button>
  ${regra ? `<button type="button" class="bt" data-ses="subpasta">${TEXTOS.trocarPorSubpasta}</button><button type="button" class="bt perigo-txt" data-ses="apagar-regra">${TEXTOS.apagarEstaRegra}</button>` : ''}
</div>
<small class="ses-dica">${TEXTOS.desligarSessaoDica}${regra ? ` ${TEXTOS.regraValeNovas}` : ''}</small>`;
}

/** A sessão `sessaoId` ligada ao timer `timerId`, no estado. */
const sessaoNoTimer = (snap, timerId, sessaoId) =>
  todosTimers(snap)
    .find((t) => t.id === timerId)
    ?.sessoes?.find((s) => s.id === sessaoId) ?? null;

/** O ✎ de uma sessão ligada, no painel do timer. */
export function editarSessao(lerSnap, timerId, sessaoId) {
  const snap = lerSnap();
  const timer = todosTimers(snap).find((t) => t.id === timerId);
  const sessao = sessaoNoTimer(snap, timerId, sessaoId);
  if (!timer || !sessao) return;
  const reabrir = () => editarSessao(lerSnap, timerId, sessaoId);
  const d = abrirDialogo({
    titulo: TEXTOS.sessaoEm(`<span class="dlg-cor" style="--c:${cor(timer.cor)}">${esc(timer.nome)}</span>`),
    corpo: corpoSessao(sessao),
    enviar: null,
    cancelar: TEXTOS.fechar,
    classe: 'dlg-sessao',
    aoMontar(form) {
      form.querySelector('.ses-acoes').addEventListener('click', async (ev) => {
        const b = ev.target.closest('[data-ses]');
        if (!b || b.disabled) return;
        b.disabled = true;
        try {
          switch (b.dataset.ses) {
            case 'mover':
              d.fechar();
              return await ligarATimer(lerSnap, sessao.id, null, sessao, { soHoje: true });
            case 'desligar':
              await chamar('desligar_sessao', { sessao_id: sessao.id });
              return d.fechar();
            case 'subpasta':
              return await trocarPorSubpasta(d, sessao);
            case 'apagar-regra':
              return apagarRegraDaSessao(sessao, timer, reabrir);
          }
        } catch (e) {
          console.error('worktimer: sessão', e);
          d.mostrarErro(texto(e));
        } finally {
          if (b.isConnected) b.disabled = false;
        }
      });
    },
  });
}

/** "Trocar por uma subpasta…": o seletor abre na pasta da regra; o núcleo confere a escolha. */
async function trocarPorSubpasta(d, sessao) {
  const pasta = await chamar('escolher_pasta', { inicial: sessao.regra_pasta, titulo: TEXTOS.subpastaParaRegra });
  if (!pasta) return;
  const regras = await chamar('trocar_regra_por_subpasta', { regra_id: sessao.regra_id, pasta, sessao_id: sessao.id });
  d.fechar();
  regrasMudaram(regras);
  faixa(TEXTOS.regraAgoraVale(pasta));
}

/** "Apagar esta regra": confirma (Voltar volta ao ✎) e apaga, com "Desfazer" por 10 s. */
function apagarRegraDaSessao(sessao, timer, voltar) {
  abrirDialogo({
    titulo: TEXTOS.apagarEstaRegraTitulo,
    corpo: `<p class="dlg-p">${TEXTOS.apagarRegraTexto(`<code class="aj-cam">${esc(sessao.regra_pasta)}</code>`, esc(timer.nome))}</p>`,
    enviar: TEXTOS.apagar,
    aguardando: TEXTOS.apagando,
    perigo: true,
    voltar,
    async aoEnviar() {
      const regras = await chamar('remover_regra_pasta', { id: sessao.regra_id });
      regrasMudaram(regras);
      faixa(TEXTOS.regraApagada, TEXTOS.desfazer, async () => {
        // a pasta que virou regra de outro timer no meio-tempo não é tomada: o erro diz de quem
        regrasMudaram(await chamar('restaurar_regra', { pasta: sessao.regra_pasta, timer_id: timer.id }));
      }, 10_000);
    },
  });
}

/** Mover uma sessão que começou há menos que isto: o padrão é "desde o início". */
export const MOVER_DESDE_INICIO_MS = 15 * 60_000;

/**
 * O "desde o início" vem marcado? Sim para a sessão sem timer, para a que começou há menos de
 * 15 min (a regra de pasta acabou de ligá-la errado: o pouco que contou vai junto) e para a
 * conversa nova que ainda pergunta "Certo?" (rodada 15: ela foi para a regra sem você escolher).
 * Mover uma sessão mais antiga, de outro timer, começa em "daqui para frente".
 */
export function desdeInicioPadrao(sessao, agora) {
  if (sessao?.timer_id === null || sessao?.timer_id === undefined) return true;
  if (sessao.conversa_nova) return true;
  return typeof sessao.criada_em === 'number' && agora - sessao.criada_em < MOVER_DESDE_INICIO_MS;
}

/** Passo 2, comum aos dois caminhos: desde quando e se vira regra da pasta. */
/** A conferência da regra para a pasta (sem núcleo, como se nada houvesse). */
async function conferirRegra(pasta, timerId) {
  try {
    return await chamar('conferir_regra', { pasta, timer_id: timerId });
  } catch (e) {
    console.error('worktimer: conferir_regra', e);
    return { pasta, pasta_mae: false, outro_timer_nome: null, erro: null };
  }
}

/** O texto do "Desde o início" no passo de ligar (`soHoje`: só os trechos de hoje vêm). */
export const textoDesdeInicio = (timerNome, soHoje) =>
  soHoje
    ? TEXTOS.desdeInicioHoje(timerNome)
    : TEXTOS.desdeInicioTudo(timerNome);

async function passoOpcoes(sessao, timer, voltar) {
  const inicio = desdeInicioPadrao(sessao, Date.now());
  // a pasta escolhida no "Sempre que for na pasta" da pergunta do dock (rodada 27), ou a da sessão
  const conferencia = await conferirRegra(sessao.pasta_regra ?? sessao.cwd, timer.id);
  // não chamar de `marcado`: esse nome é o leitor do formulário (linha ~552), usado no aoEnviar
  const atributoMarcado = (sim) => (sim ? ' checked autofocus' : '');
  abrirDialogo({
    titulo: TEXTOS.ligarSessaoA(`<b>${esc(sessao.nome)}</b>`, `<span class="dlg-cor" style="--c:${cor(timer.cor)}">${esc(timer.nome)}</span>`),
    corpo: `<p class="dlg-p">${TEXTOS.desdeQuandoPergunta}</p>
<div class="escolhas" role="radiogroup" aria-label="${TEXTOS.desdeQuando}">
  <label class="esc"><input type="radio" name="desde" value="inicio"${atributoMarcado(inicio)}><span><b>${TEXTOS.desdeOInicio}</b><small>${textoDesdeInicio(esc(timer.nome), Boolean(sessao.so_hoje))}</small></span></label>
  <label class="esc"><input type="radio" name="desde" value="agora"${atributoMarcado(!inicio)}><span><b>${TEXTOS.daquiParaFrente}</b><small>${TEXTOS.daquiParaFrenteDica}</small></span></label>
</div>
${conferencia.erro || !sessao.cwd ? '' : campoRegra(conferencia.pasta, conferencia, esc(timer.nome), sessao.regra_marcada ?? null)}`,
    enviar: TEXTOS.ligar,
    voltar,
    async aoEnviar(form) {
      await ligar(sessao.id, timer.id, ler(form, 'desde') === 'inicio', marcado(form, 'regra'), Boolean(sessao.so_hoje), sessao.pasta_regra ?? null);
    },
  });
}

async function buscarSessoes() {
  try {
    return { sessoes: await chamar('sessoes_recentes') };
  } catch (e) {
    console.error('worktimer: sessoes_recentes', e);
    return { erro: texto(e) };
  }
}

/** O estado da sessão na lista de ligar; a parada diz há quanto tempo parou ("parada · há 2 h"). */
const estadoNaLista = (s, agora) =>
  s.estado === 'parada' && typeof s.ultimo_evento === 'number'
    ? `${estadoDaSessao(s.estado)} · ${textoHa(s.ultimo_evento, agora)}`
    : estadoDaSessao(s.estado);

/**
 * A linha de baixo de uma sessão na lista de ligar (rodada 27): de onde ela veio ("app do Claude",
 * "Chat do app do Claude"…) e a pasta, com o caminho inteiro na dica. O núcleo já manda a lista
 * com as disponíveis primeiro e as ligadas por último.
 */
export function linhaDaSessao(s) {
  const partes = [TEXTOS.origemDaSessao(s.origem), s.cwd || null].filter(Boolean);
  return partes.length ? `<small class="it-p"${s.cwd ? ` title="${esc(s.cwd)}"` : ''}>${esc(partes.join(' · '))}</small>` : '';
}

/**
 * A ordem da lista de ligar ao timer `timerId` (teste da 0.5.0): as livres primeiro, depois as de
 * outro timer e, por último, as já ligadas a este. Estável: dentro de cada grupo fica a ordem do
 * núcleo (a mais recente primeiro). Devolve os índices em `sessoes`.
 */
export function ordemDeLigar(sessoes, timerId) {
  const grupo = (s) => (s.timer_id === null || s.timer_id === undefined ? 0 : s.timer_id === timerId ? 2 : 1);
  return sessoes.map((s, i) => [grupo(s), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, i]) => i);
}

/**
 * As três faixas da lista de ligar (rodada 28, opção B), com 2 ou mais espaços (`nEspacos`, os não
 * arquivados) e pelo menos uma sessão de conta com espaço: 1) as sessões de contas do espaço do
 * timer (`espacoId`); 2) as sem conta, ou de conta ainda sem espaço; 3) as de contas de outro
 * espaço (a tela recolhe esta numa linha "Outras contas (N) ›"). Dentro de cada faixa vale a ordem
 * de `ordemDeLigar`. Sem isso, nulo: a lista fica como antes. Devolve os índices em `sessoes`.
 */
export function faixasDeLigar(sessoes, timerId, espacoId, nEspacos) {
  if (nEspacos < 2 || espacoId === null || espacoId === undefined) return null;
  if (!sessoes.some((s) => s.conta_espaco !== null && s.conta_espaco !== undefined)) return null;
  const faixa = (s) => (s.conta_espaco === null || s.conta_espaco === undefined ? 1 : s.conta_espaco === espacoId ? 0 : 2);
  const faixas = [[], [], []];
  for (const i of ordemDeLigar(sessoes, timerId)) faixas[faixa(sessoes[i])].push(i);
  return faixas;
}

/** O espaço do timer (o do grupo em que ele está na tela), ou nulo. */
const espacoDoTimer = (snap, timerId) => (snap?.grupos ?? []).find((g) => g.timers.some((t) => t.id === timerId))?.espaco_id ?? null;

/**
 * O conteúdo da lista "Ligar uma sessão" ao `timer` (o que o campo de busca redesenha), com as
 * `sessoes` de `sessoes_recentes`. As faixas por conta (rodada 28) continuam, e a busca (`busca`,
 * spec 010) filtra dentro de cada uma: com texto, as "Outras contas" que batem aparecem abertas,
 * embaixo do título delas; sem texto, a faixa fica recolhida ("Outras contas (N) ›"), a não ser que
 * a pessoa a tenha aberto (`outrasAbertas`). Com texto e sem resultado, "Nenhuma sessão com “…”";
 * sem sessão nenhuma, vazio. `agora`: para o "parada · há 2 h". Cada sessão é uma opção do listbox
 * (spec 025), e o "Outras contas (N) ›" também: escolhido (clique, ou ↑/↓ e Enter), ele abre a faixa
 * no lugar e marca o primeiro dela; o título da faixa e a frase ficam fora das opções.
 */
export function itensDeLigarSessao(snap, timer, sessoes, { busca = '', outrasAbertas = false, agora = Date.now() } = {}) {
  const q = normalizarBusca(busca);
  const nomeTimer = new Map(todosTimers(snap).map((t) => [t.id, t.nome]));
  const item = (i) => {
    const s = sessoes[i];
    const mesma = s.timer_id === timer.id;
    const onde = mesma ? TEXTOS.jaLigada : s.timer_id !== null ? TEXTOS.emTimer(esc(nomeTimer.get(s.timer_id) ?? TEXTOS.outroTimer)) : '';
    return `<button type="button" class="it" data-i="${i}"${atributosDeOpcao(mesma)}>
  <span class="it-n">${esc(s.nome)}</span><span class="it-e">${esc(estadoNaLista(s, agora))}</span>
  ${linhaDaSessao(s)}${onde ? `<small class="it-t">${onde}</small>` : ''}
</button>`;
  };
  const bate = (i) => sessaoBate(q, sessoes[i]);
  const nEspacos = (snap.espacos ?? []).filter((e) => !e.arquivado).length;
  const faixas = faixasDeLigar(sessoes, timer.id, espacoDoTimer(snap, timer.id), nEspacos)?.map((f) => f.filter(bate));
  const itens = faixas
    ? faixas[0].map(item).join('') +
      faixas[1].map(item).join('') +
      (faixas[2].length
        ? q || outrasAbertas
          ? `<div class="lista-g it-outras-t" role="presentation">${esc(TEXTOS.outrasContas(faixas[2].length))}</div>${faixas[2].map(item).join('')}`
          : `<button type="button" class="it it-outras" data-outras="1"${atributosDeOpcao()}><span class="it-n">${esc(TEXTOS.outrasContas(faixas[2].length))} ›</span></button>`
        : '')
    : ordemDeLigar(sessoes, timer.id).filter(bate).map(item).join('');
  return itens || !q ? itens : `<p class="dlg-p" role="presentation">${esc(TEXTOS.nenhumaSessaoCom(busca.trim()))}</p>`;
}

/** "+ Ligar uma sessão" de um timer: escolhe a sessão (com a busca), depois desde quando. */
export async function ligarSessao(lerSnap, timerId) {
  const snap = lerSnap();
  const timer = todosTimers(snap).find((x) => x.id === timerId);
  if (!timer) return;
  const { sessoes, erro } = await buscarSessoes();
  const estadoClaude = await estadoDoClaude();
  const lista = sessoes ?? [];
  // as outras contas recolhidas (rodada 28) e a busca (spec 010): valem só para esta lista, não
  // ficam guardadas; o "Voltar" do passo seguinte reabre com elas
  let outrasAbertas = false;
  let busca = '';
  const itensDe = () => itensDeLigarSessao(snap, timer, lista, { busca, outrasAbertas });
  const passo1 = () => {
    // sem sessão nenhuma (os itens vazios), nada a buscar: só a frase
    const itens = itensDe();
    const vazio = erro
      ? `<p class="dlg-p">${esc(erro)}</p>`
      : `<p class="dlg-p">${TEXTOS.nenhumaSessao7}</p>`;
    abrirDialogo({
      titulo: TEXTOS.ligarUmaSessaoA(`<span class="dlg-cor" style="--c:${cor(timer.cor)}">${esc(timer.nome)}</span>`),
      corpo: linhaClaudeDesconectado(estadoClaude) + (itens ? `${campoDeBusca(TEXTOS.buscarSessao, busca)}<div class="lista" id="${ID_LISTA}" role="listbox" aria-label="${TEXTOS.listaDeSessoes}" data-rolagem="sessoes">${itens}</div>` : vazio),
      enviar: null,
      aoMontar(form) {
        ligarLinhaClaude(form);
        const ativar = ligarBusca(form, (texto) => {
          busca = texto;
          return itensDe();
        });
        const el = form.querySelector('.lista');
        el?.addEventListener('click', (ev) => {
          const b = ev.target.closest('.it');
          if (!b || b.disabled) return;
          // "Outras contas (N) ›": a faixa abre no lugar, sem diálogo novo
          if (b.dataset.outras) {
            outrasAbertas = true;
            el.innerHTML = itensDe();
            // o foco volta ao campo (também pelo Enter nele), com o primeiro item da faixa ativo
            ativar?.(el.querySelector('.it-outras-t ~ .it:not([disabled])'));
            return;
          }
          passoOpcoes(lista[Number(b.dataset.i)], timer, passo1);
        });
      },
    });
  };
  passo1();
}

/** A sessão quando ela não vem em `sessoes_recentes` (o comando falhou, ou ela saiu da lista). */
export const sessaoDeReserva = (id, r = {}) => ({
  id,
  nome: r.nome || TEXTOS.sessaoDoClaude,
  cwd: r.cwd ?? '',
  timer_id: r.timer_id ?? null,
  ...(typeof r.criada_em === 'number' ? { criada_em: r.criada_em } : {}),
});

/**
 * "O Claude Code não está conectado · Conectar" (rodada 18), nos diálogos de ligar sessões e
 * pastas a um timer, quando os hooks estão desligados. O "Conectar" pede o diálogo à janela
 * principal (`conectar-claude`).
 */
export const linhaClaudeDesconectado = (estado) =>
  estado === 'desligado'
    ? `<p class="cx-aviso" role="note">${TEXTOS.claudeNaoConectado} · <button type="button" class="cx-link" data-conectar-claude>${TEXTOS.conectar}</button></p>`
    : '';

/**
 * O estado dos hooks agora (sem leitura: nulo, e a linha não aparece). Sem o Claude Code neste
 * PC, "ausente": a linha não aparece (o "Conectar" não teria o que conectar).
 */
async function estadoDoClaude() {
  try {
    const c = await chamar('conexao_claude');
    return c.encontrado === false ? 'ausente' : c.estado;
  } catch {
    return null;
  }
}

/** O clique no "Conectar" da linha: o diálogo de conectar abre por cima. */
function ligarLinhaClaude(raizEl) {
  raizEl?.addEventListener('click', (ev) => {
    if (ev.target.closest('[data-conectar-claude]')) document.dispatchEvent(new CustomEvent('conectar-claude'));
  });
}

/**
 * O "+ Novo timer…" no fim do "Ligar a um timer"; com o texto da busca, "+ Novo timer “…”", com o
 * nome (`data-nome`). Na lista com busca, uma opção dela (`opcao`, spec 025); sem timer nenhum, um
 * botão comum.
 */
const botaoNovoTimer = (nome = '', opcao = false) => {
  const a = opcao ? atributosDeOpcao() : '';
  return nome
    ? `<button type="button" class="it it-novo" data-novo="1" data-nome="${esc(nome)}"${a}><span class="it-n">${esc(TEXTOS.novoTimerCom(nome))}</span></button>`
    : `<button type="button" class="it it-novo" data-novo="1"${a}><span class="it-n">${TEXTOS.novoTimerOp}</span></button>`;
};

/**
 * O conteúdo da lista do "Ligar a um timer" (o que o campo de busca redesenha): os timers por
 * espaço e grupo (rodada 20; com um espaço só, por grupo, como antes), com o espaço do contexto
 * (`espacoDoContexto`, spec 010) na frente e marcado ao lado do nome ("você está aqui", ou "conta
 * desta sessão" quando veio da conta), e os outros logo abaixo, na ordem de hoje. Com a `busca`,
 * só os timers que batem, e o cabeçalho do espaço e o do grupo só com resultado; sem resultado,
 * "Nenhum timer com “…”". Com `comNovo`, o "+ Novo timer…" no fim, que com a busca leva o nome.
 * Sem timer nenhum e sem busca, vazio. Cada timer e o "+ Novo" são opções do listbox (spec 025); o
 * espaço, o grupo e a frase ficam fora das opções.
 */
export function itensDeLigarATimer(snap, sessao, comNovo = false, busca = '') {
  const q = normalizarBusca(busca);
  const nome = q ? busca.trim() : '';
  const contexto = espacoDoContexto(snap, sessao);
  const htmlDosGrupos = (gs, espaco) =>
    gs
      .map((g) => {
        const ts = g.timers.filter((t) => timerBate(q, t, g, espaco));
        if (!ts.length) return '';
        return (
          `<div class="lista-g" role="presentation">${esc(g.nome)}</div>` +
          ts
            .map(
              (t) =>
                `<button type="button" class="it it-t1" data-timer="${t.id}" style="--c:${cor(t.cor)}"${atributosDeOpcao(t.id === sessao.timer_id)}><i></i><span class="it-n">${esc(t.nome)}</span>${t.id === sessao.timer_id ? `<small class="it-t">${TEXTOS.jaLigada}</small>` : ''}</button>`,
            )
            .join('')
        );
      })
      .join('');
  const doEspaco = ({ espaco, grupos: gs }) => {
    const html = htmlDosGrupos(gs, espaco);
    if (!html || !espaco) return html;
    const marca = espaco.id === contexto.id ? `<small class="lista-marca">${esc(contexto.de === 'conta' ? TEXTOS.contaDestaSessao : TEXTOS.voceEstaAqui)}</small>` : '';
    return `<div class="lista-e" role="presentation" style="--e:${cor(espaco.cor)}"><i></i>${esc(espaco.nome)}${marca}</div>${html}`;
  };
  const grupos = gruposPorContexto(snap, contexto.id).map(doEspaco).join('');
  const novo = comNovo ? botaoNovoTimer(nome, true) : '';
  if (grupos) return grupos + novo;
  return q ? `<p class="dlg-p" role="presentation">${esc(TEXTOS.nenhumTimerCom(nome))}</p>${novo}` : '';
}

/**
 * Corpo do "Ligar a um timer": a sessão, o campo de busca no topo da lista (spec 010) e a lista
 * (`itensDeLigarATimer`). Sem timer nenhum, nada a buscar: "Nenhum timer ainda." e, com
 * `comNovo`, o "+ Novo timer…" sozinho, como antes.
 */
export function corpoLigarATimer(snap, sessao, comNovo = false, estadoClaude = null, busca = '') {
  const cabeca = `<p class="dlg-p"><b>${esc(sessao.nome)}</b>${sessao.cwd ? `<br><small class="it-p">${esc(sessao.cwd)}</small>` : ''}</p>
${linhaClaudeDesconectado(estadoClaude)}`;
  if (!gruposPorEspaco(snap).some((x) => x.grupos.some((g) => g.timers.length))) return `${cabeca}<p class="dlg-p">${TEXTOS.nenhumTimerAinda}.</p>${comNovo ? `<div class="lista">${botaoNovoTimer()}</div>` : ''}`;
  return `${cabeca}${campoDeBusca(TEXTOS.buscarTimer, busca)}<div class="lista" id="${ID_LISTA}" role="listbox" aria-label="${TEXTOS.listaDeTimers}">${itensDeLigarATimer(snap, sessao, comNovo, busca)}</div>`;
}

/**
 * "Ligar a um timer": escolhe o timer para uma sessão (a opção "Outro timer…" / "Escolher timer…"
 * da pergunta de sessão nova, no dock). `lerSnap()` devolve o snapshot atual de quem chama.
 * Com `aoNovoTimer(sessaoId, nome)`, a lista termina em "+ Novo timer…" (também sem nenhum timer):
 * o diálogo fecha e quem chamou abre o "Novo timer", com o `nome` digitado na busca ("+ Novo timer
 * “academia”", spec 010) ou, sem busca, nulo (o nome sai da pasta da sessão).
 * `reserva`: o que se sabe da sessão se ela não vier na lista de sessões recentes (o "Trocar"
 * passa o timer dela: sem saber quando ela começou, mover começa em "daqui para frente").
 */
export async function ligarATimer(lerSnap, sessaoId, aoNovoTimer = null, reserva = {}, opcoes = {}) {
  const { sessoes } = await buscarSessoes();
  const achada = sessoes?.find((s) => s.id === sessaoId) ?? sessaoDeReserva(sessaoId, reserva);
  // a conversa nova que pergunta "Certo?" vai desde o início, e o "desde o início" dela e o do
  // "Mover" do ✎ (`opcoes.soHoje`) levam só os trechos de hoje (rodada 15)
  const conversaNova = perguntaDaSessao(lerSnap(), sessaoId)?.tipo === 'conversa_nova';
  // o "Sempre que for na pasta" da pergunta do dock (rodada 27): `opcoes.sempre` e `opcoes.pasta`
  const sessao = {
    ...achada,
    conversa_nova: conversaNova,
    so_hoje: conversaNova || Boolean(opcoes.soHoje),
    regra_marcada: typeof opcoes.sempre === 'boolean' ? opcoes.sempre : null,
    pasta_regra: opcoes.sempre && opcoes.pasta ? opcoes.pasta : null,
  };
  const estadoClaude = await estadoDoClaude();
  const comNovo = Boolean(aoNovoTimer);
  // a busca (spec 010): o "Voltar" do passo seguinte reabre a lista com ela
  let busca = '';
  const passo1 = () => {
    const d = abrirDialogo({
      titulo: TEXTOS.ligarAUmTimer,
      corpo: corpoLigarATimer(lerSnap(), sessao, comNovo, estadoClaude, busca),
      enviar: null,
      aoMontar(form) {
        ligarLinhaClaude(form);
        ligarBusca(form, (texto) => {
          busca = texto;
          return itensDeLigarATimer(lerSnap(), sessao, comNovo, busca);
        });
        form.querySelector('.lista')?.addEventListener('click', (ev) => {
          const b = ev.target.closest('.it');
          if (!b || b.disabled) return;
          if (b.dataset.novo) {
            d.fechar();
            aoNovoTimer(sessao.id, b.dataset.nome ?? null);
            return;
          }
          const t = todosTimers(lerSnap()).find((x) => x.id === Number(b.dataset.timer));
          if (t) passoOpcoes(sessao, t, passo1);
        });
      },
    });
  };
  passo1();
}
