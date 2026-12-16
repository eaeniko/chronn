// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// A busca das listas de ligar ("Ligar uma sessão" e "Ligar a um timer", spec 010): a comparação do
// texto, o campo de busca e o teclado nele, no padrão combobox da WAI-ARIA (spec 025: o campo é o
// combobox, a `.lista` é o listbox e cada item é uma opção). O conteúdo das listas fica no editar.js.
import { esc } from './componentes.js';
import { TEXTOS } from './textos.js';

/**
 * O texto da busca para comparar: minúsculas, sem acento, sem os espaços das pontas e com a
 * contrabarra igual à barra (spec 025: `Projetos/api` acha `Projetos\api`, e o contrário).
 */
export const normalizarBusca = (texto) =>
  String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\\/g, '/')
    .toLowerCase()
    .trim();

/** Algum dos textos, normalizado, contém `q` (já normalizado)? A busca vazia bate com tudo. */
const algumContem = (q, textos) => !q || textos.some((t) => normalizarBusca(t).includes(q));

/** O timer bate com a busca `q` (já normalizada) pelo nome dele, do grupo ou do espaço (nulo com um espaço só). */
export const timerBate = (q, timer, grupo, espaco) => algumContem(q, [timer?.nome, grupo?.nome, espaco?.nome]);

/** A sessão bate com a busca `q` (já normalizada) pelo nome, pela origem ("terminal", "app do Claude"…) ou pela pasta. */
export const sessaoBate = (q, sessao) => algumContem(q, [sessao?.nome, TEXTOS.origemDaSessao(sessao?.origem), sessao?.cwd]);

/**
 * Os atributos de um item das listas com busca (spec 025): uma opção do listbox, desmarcada e fora
 * do Tab (o foco fica no campo, e ↑/↓ andam na lista); a `desabilitada` (a sessão ou o timer já
 * ligado) também diz isso ao leitor de tela.
 */
export const atributosDeOpcao = (desabilitada = false) =>
  ` role="option" aria-selected="false" tabindex="-1"${desabilitada ? ' aria-disabled="true" disabled' : ''}`;

/**
 * O que o teclado lê de um item da lista (o botão): `tipo` 'resultado' (uma sessão ou um timer),
 * 'novo' (o "+ Novo timer…") ou 'outras' (o "Outras contas (N) ›"), e se está `desabilitado`.
 */
export const itemDaLista = (b) => ({
  tipo: b.dataset.novo ? 'novo' : b.dataset.outras ? 'outras' : 'resultado',
  desabilitado: Boolean(b.disabled),
});

const escolhivel = (it) => !it.desabilitado;
const resultadoEscolhivel = (it) => it.tipo === 'resultado' && !it.desabilitado;

/**
 * O item marcado depois de digitar (spec 025), nos `itens` à vista (`itemDaLista`, na ordem da
 * tela): o primeiro resultado escolhível da `busca`, nunca o "+ Novo timer “…”". Com a busca vazia,
 * ou só com resultados desabilitados, nenhum (-1).
 */
export const marcadoAoDigitar = (itens, busca) => (normalizarBusca(busca) ? itens.findIndex(resultadoEscolhivel) : -1);

/**
 * O teclado das listas de ligar, sobre os `itens` à vista (`itemDaLista`, na ordem da tela; `atual`:
 * o índice do marcado, -1 nenhum). ↓ marca o escolhível seguinte (do último, fica; sem nenhum
 * marcado, o primeiro), ↑ o anterior (do primeiro, fica); os desabilitados são pulados. O Enter
 * devolve o item a escolher: o marcado; sem ele, o primeiro resultado escolhível (a busca vazia); sem
 * resultado nenhum, nem desabilitado, o "+ Novo timer “…”". Com só resultados desabilitados (o timer
 * já ligado), -1: o Enter não faz nada, nunca cria um timer que a pessoa não pediu. Outra tecla não
 * muda nada.
 */
export function proximoAtivo(itens, atual, tecla) {
  if (tecla === 'ArrowDown' || tecla === 'ArrowUp') {
    const v = itens.flatMap((it, i) => (escolhivel(it) ? [i] : []));
    if (!v.length) return -1;
    const k = v.indexOf(atual);
    if (k < 0) return v[0];
    return v[tecla === 'ArrowDown' ? Math.min(k + 1, v.length - 1) : Math.max(k - 1, 0)];
  }
  if (tecla === 'Enter') {
    if (itens[atual] && escolhivel(itens[atual])) return atual;
    const primeiro = itens.findIndex(resultadoEscolhivel);
    if (primeiro >= 0 || itens.some((it) => it.tipo === 'resultado')) return primeiro;
    return itens.findIndex((it) => it.tipo === 'novo');
  }
  return atual;
}

/** O id da lista que o campo de busca controla (um diálogo aberto por vez). */
export const ID_LISTA = 'lista-ligar';

/**
 * O id de uma opção pelo que ela é (a sessão, o timer, o "+ Novo" ou o "Outras contas"; sem isso, a
 * posição `i`): a mesma opção redesenhada a cada letra fica com o mesmo id, e outra ganha outro, e
 * assim o `aria-activedescendant` muda e o leitor de tela lê a troca.
 */
const idDaOpcao = (b, i) => {
  const d = b.dataset;
  const qual = d.i !== undefined ? `s${d.i}` : d.timer !== undefined ? `t${d.timer}` : d.novo ? 'novo' : d.outras ? 'outras' : i;
  return `${ID_LISTA}-${qual}`;
};

/**
 * O campo de busca no topo das listas de ligar, com o foco nele ao abrir e o texto `valor`: o
 * combobox da lista `ID_LISTA`, sempre aberta. O `aria-activedescendant` vem do teclado.
 */
export const campoDeBusca = (rotulo, valor = '') =>
  `<input type="search" class="busca" data-busca role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="${ID_LISTA}" placeholder="${esc(rotulo)}" aria-label="${esc(rotulo)}" autocomplete="off" spellcheck="false" autofocus value="${esc(valor)}">`;

/**
 * Liga o campo de busca de um diálogo de ligar. A cada letra, só o conteúdo da `.lista` redesenha
 * (`redesenhar(texto)` devolve o HTML dela): o campo fica com o foco e o cursor, e o primeiro
 * resultado já vem marcado (`marcadoAoDigitar`; também ao abrir com o texto, no "Voltar"). ↑/↓
 * mudam o marcado (a classe `ativo`, o `aria-selected` e o `aria-activedescendant`; ele rola para a
 * vista) e o Enter clica no que o `proximoAtivo` escolhe. O Enter nunca envia o formulário: o diálogo
 * é um `<form>`, e o envio sem `aoEnviar` o fecharia sem escolher. Devolve o `ativar(item)`, que
 * marca um item e devolve o foco ao campo.
 */
export function ligarBusca(form, redesenhar) {
  const campo = form.querySelector('[data-busca]');
  const el = form.querySelector('.lista');
  if (!campo || !el) return;
  const botoes = () => [...el.querySelectorAll('.it')];
  const itens = () => botoes().map(itemDaLista);
  // o marcado é o item com a classe: a lista redesenhada vem sem nenhum
  const ativo = () => botoes().findIndex((b) => b.classList.contains('ativo'));
  const marcar = (i) => {
    const v = botoes();
    v.forEach((b, k) => {
      b.classList.toggle('ativo', k === i);
      b.setAttribute('aria-selected', String(k === i));
    });
    if (!v[i]) return campo.removeAttribute('aria-activedescendant');
    v[i].id ||= idDaOpcao(v[i], i);
    campo.setAttribute('aria-activedescendant', v[i].id);
    v[i].scrollIntoView({ block: 'nearest' });
  };
  // o "Voltar" do passo seguinte reabre com o texto: o cursor fica no fim dele
  campo.setSelectionRange(campo.value.length, campo.value.length);
  marcar(marcadoAoDigitar(itens(), campo.value));
  campo.addEventListener('input', () => {
    el.innerHTML = redesenhar(campo.value);
    marcar(marcadoAoDigitar(itens(), campo.value));
  });
  campo.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      marcar(proximoAtivo(itens(), ativo(), ev.key));
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      // o Enter segurado escolhe uma vez só (a repetição cairia no passo seguinte)
      if (ev.repeat) return;
      const i = proximoAtivo(itens(), ativo(), 'Enter');
      if (i >= 0) botoes()[i].click();
    }
  });
  // `item` (um da lista; nulo: nenhum) fica marcado e o foco volta ao campo, quando a lista muda por
  // um clique (as "Outras contas" abertas): ↑/↓, o Enter e as letras seguem no campo
  return (item) => {
    marcar(botoes().indexOf(item));
    campo.focus();
  };
}
