// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// O conjunto de ícones (spec 017, US 017.4; D47 da revisão de 25/11): uma fonte só para os ícones
// do app, do dock e das páginas, no lugar dos símbolos Unicode (cada um vinha de uma fonte, com
// peso e alinhamento próprios) e dos SVG soltos. 16 × 16, traço 1,6, pontas redondas, em
// `currentColor`; o tamanho na tela vem dos tokens --ic-* do tema.css (a regra `.ico`).
//
// Os desenhos são os `<symbol>` do docs/specs/025-polimento-ux/mockup-dock.html, copiados tais
// como estão (o teste spec017-018-icones confere um por um), menos a `engrenagem`, redesenhada com
// dentes (a do mockup parecia o `sol`). O `ia` é o brilho de 4 pontas do "Claude trabalhando", e
// não o logo da Anthropic.
//
// Quem monta HTML no JS usa `icone(nome)`. As páginas estáticas (index.html) põem só o lugar,
// `<svg class="ico" data-ic="nome" …></svg>`, e o `preencherIcones` desenha na abertura.

/** O corpo de cada ícone (o de dentro do `<svg viewBox="0 0 16 16">`). */
export const ICONES = {
  play: '<path d="M5.2 3.6v8.8a.6.6 0 0 0 .9.5l7-4.4a.6.6 0 0 0 0-1l-7-4.4a.6.6 0 0 0-.9.5z" fill="currentColor"/>',
  pausa: '<rect x="4.2" y="3.5" width="2.7" height="9" rx=".9" fill="currentColor"/><rect x="9.1" y="3.5" width="2.7" height="9" rx=".9" fill="currentColor"/>',
  parar: '<rect x="4.25" y="4.25" width="7.5" height="7.5" rx="1.6" fill="currentColor"/>',
  sino: '<path d="M4 11V7.6a4 4 0 0 1 8 0V11l1.2 1.4H2.8zM6.6 14.2h2.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  olho: '<path d="M1.6 8S4 3.6 8 3.6 14.4 8 14.4 8 12 12.4 8 12.4 1.6 8 1.6 8z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8" cy="8" r="1.9" fill="currentColor"/>',
  lapis: '<path d="M3 13l.9-3.4 6.8-6.8a1.5 1.5 0 0 1 2.1 2.1l-6.8 6.8z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  ia: '<path d="M8 1.6c.5 3.4 1.6 4.9 5 5.4v2c-3.4.5-4.5 2-5 5.4-.5-3.4-1.6-4.9-5-5.4V7c3.4-.5 4.5-2 5-5.4z" fill="currentColor" transform="translate(0 -.5)"/>',
  pessoas: '<circle cx="6" cy="5.8" r="2.3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M1.8 13.2c.5-2.3 2.1-3.5 4.2-3.5s3.7 1.2 4.2 3.5M11 3.9a2 2 0 0 1 0 3.9M12 9.9c1.3.3 2.1 1.4 2.4 3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  expandir: '<path d="M9.6 2.6h3.8v3.8M6.4 13.4H2.6V9.6M13.4 2.6 9.2 6.8M2.6 13.4l4.2-4.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  mais: '<path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  ok: '<path d="M3.5 8.4 6.6 11.4 12.6 4.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  // a engrenagem do mockup (um círculo e 8 raios) lia como o `sol`, e o ⚙ do cabeçalho parecia o
  // "tema claro": redesenhada na revisão da parte C (M4), uma roda de 6 dentes com o furo no meio,
  // no mesmo traço
  engrenagem: '<path d="M6.89 3.54L7.01 1.78A6.3 6.3 0 0 1 8.99 1.78L9.11 3.54A4.6 4.6 0 0 1 11.31 4.8L12.9 4.04A6.3 6.3 0 0 1 13.88 5.74L12.42 6.73A4.6 4.6 0 0 1 12.42 9.27L13.88 10.26A6.3 6.3 0 0 1 12.9 11.96L11.31 11.2A4.6 4.6 0 0 1 9.11 12.46L8.99 14.22A6.3 6.3 0 0 1 7.01 14.22L6.89 12.46A4.6 4.6 0 0 1 4.69 11.2L3.1 11.96A6.3 6.3 0 0 1 2.12 10.26L3.58 9.27A4.6 4.6 0 0 1 3.58 6.73L2.12 5.74A6.3 6.3 0 0 1 3.1 4.04L4.69 4.8A4.6 4.6 0 0 1 6.89 3.54z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8" cy="8" r="2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  ajuda: '<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.3 6.4a1.8 1.8 0 1 1 2.6 1.6c-.6.3-.9.7-.9 1.3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8" cy="11.4" r=".9" fill="currentColor"/>',
  zerar: '<path d="M3.2 8a4.8 4.8 0 1 0 1.6-3.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M2.6 2.9v2.9h2.9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  seta: '<path d="M4.5 6.3 8 9.7l3.5-3.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  setaDir: '<path d="M6.3 4.5 9.7 8l-3.4 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  voltar: '<path d="M9.7 3.5 5.3 8l4.4 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  pontos: '<circle cx="3.5" cy="8" r="1.3" fill="currentColor"/><circle cx="8" cy="8" r="1.3" fill="currentColor"/><circle cx="12.5" cy="8" r="1.3" fill="currentColor"/>',
  x: '<path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  lista: '<path d="M5.5 4h8M5.5 8h8M5.5 12h8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="2.6" cy="4" r=".9" fill="currentColor"/><circle cx="2.6" cy="8" r=".9" fill="currentColor"/><circle cx="2.6" cy="12" r=".9" fill="currentColor"/>',
  grade: '<rect x="2.3" y="2.3" width="4.6" height="4.6" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><rect x="9.1" y="2.3" width="4.6" height="4.6" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><rect x="2.3" y="9.1" width="4.6" height="4.6" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><rect x="9.1" y="9.1" width="4.6" height="4.6" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  foco: '<circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8" cy="8" r="1.7" fill="currentColor"/>',
  linha: '<path d="M2 4.2h6M6 8h8M3 11.8h5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  laptop: '<rect x="3" y="3.4" width="10" height="6.8" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M1.6 12.6h12.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  livro: '<path d="M8 4.2C6.6 3.2 4.6 3 2.6 3.4v8.4c2-.4 4-.2 5.4.8 1.4-1 3.4-1.2 5.4-.8V3.4c-2-.4-4-.2-5.4.8zM8 4.2v8.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  pasta: '<path d="M2 4.6a1 1 0 0 1 1-1h3l1.4 1.6H13a1 1 0 0 1 1 1v5.4a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  link: '<path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-.7.7M9.2 6.8a2.6 2.6 0 0 0-3.7 0l-2 2a2.6 2.6 0 0 0 3.7 3.7l.7-.7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  sol: '<circle cx="8" cy="8" r="2.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 1.6v1.5M8 12.9v1.5M1.6 8h1.5M12.9 8h1.5M3.5 3.5l1 1M11.5 11.5l1 1M12.5 3.5l-1 1M4.5 11.5l-1 1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  lua: '<path d="M13 9.6A5.6 5.6 0 0 1 6.4 3a5.6 5.6 0 1 0 6.6 6.6z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  relogio: '<circle cx="8" cy="8" r="5.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 4.8V8l2.2 1.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  // ---- sem par no mockup: os desenhos de hoje (ou um novo), no mesmo traço ----
  // o "recolher" do dock expandido: um traço, como o "minimizar" das janelas (o ⤡ era quase igual
  // ao ⤢ e ninguém achava)
  recolher: '<path d="M3.5 8h9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  // o "Lançar o dia" e o "Atualizar" do cabeçalho (os SVG soltos de antes, no traço 1,6)
  lancar: '<path d="M8 11V3M4.5 6.5 8 3l3.5 3.5M3 13h10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  baixar: '<path d="M8 2.5v7M5 6.5l3 3 3-3M3 11.5v1a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  // as atividades sem ícone próprio (Trabalho é o `laptop`, Estudo o `livro`, Reunião as `pessoas`)
  etiqueta: '<path d="M2.6 3.6a1 1 0 0 1 1-1h3.9a1 1 0 0 1 .7.3l5.3 5.3a1 1 0 0 1 0 1.4l-3.9 3.9a1 1 0 0 1-1.4 0L2.9 8.3a1 1 0 0 1-.3-.7z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="5.6" cy="5.6" r="1.1" fill="currentColor"/>',
  // "Abrir o app" do dock (era o ⧉): uma janela na frente de outra
  abrir: '<rect x="5.4" y="5.4" width="8" height="8" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M10.6 2.6H4.2a1.6 1.6 0 0 0-1.6 1.6v6.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  // o "Subir" da ordem dos espaços (era o ↑): a `seta` de cabeça para baixo; o "Descer" é a `seta`
  // a alça de arrastar um timer ou um grupo no Painel (spec 040): seis pontos
  alca: '<circle cx="6" cy="4" r="1.2" fill="currentColor"/><circle cx="10" cy="4" r="1.2" fill="currentColor"/><circle cx="6" cy="8" r="1.2" fill="currentColor"/><circle cx="10" cy="8" r="1.2" fill="currentColor"/><circle cx="6" cy="12" r="1.2" fill="currentColor"/><circle cx="10" cy="12" r="1.2" fill="currentColor"/>',
  setaCima: '<path d="M4.5 9.7 8 6.3l3.5 3.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
};

/**
 * O `<svg>` de um ícone do conjunto, escondido dos leitores de tela (o nome do botão vem do
 * `aria-label` dele). Um nome que não existe não desenha nada (o teste confere todos os usados).
 */
export function icone(nome) {
  const corpo = ICONES[nome];
  if (corpo === undefined) return '';
  return `<svg class="ico" viewBox="0 0 16 16" aria-hidden="true" data-ic="${nome}">${corpo}</svg>`;
}

/**
 * O logo em traço dos estados vazios (spec 025, D37; o `.vz-i` do #vazios do mockup do Painel): a
 * pílula do ícone do Chronn, com o ponto e o traço, só no contorno e em `currentColor` (o CSS dá a
 * cor e o tamanho). Fora do conjunto de 16 × 16: é uma figura, não um ícone de botão.
 */
export const LOGO_EM_TRACO =
  '<svg class="vz-i" viewBox="0 0 96 56" aria-hidden="true"><rect x="2" y="6" width="92" height="44" rx="22" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="26" cy="28" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M48 28h26" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

/**
 * Desenha os ícones das páginas estáticas: cada `<svg data-ic="nome">` vazio dentro de `raiz`
 * ganha o corpo do ícone (na abertura, antes do primeiro estado).
 */
export function preencherIcones(raiz) {
  for (const el of raiz.querySelectorAll('svg[data-ic]')) {
    if (!el.childElementCount && ICONES[el.dataset.ic] !== undefined) el.innerHTML = ICONES[el.dataset.ic];
  }
}

// ---- o ícone de cada estado (spec 018, US 018.2 e 018.3: o estado nunca só pela cor) ----

/**
 * O ícone de cada parte da etiqueta (`etiquetaComposta`): o brilho para o Claude trabalhando e a
 * "tarefa rodando" (spec 035), o play para o "▶ ligado", o olho para a leitura, o lápis para a
 * escrita, as pessoas para a reunião (com o Claude junto ou não), o sino para o "esperando você",
 * a pausa para o pausado e o "segundo plano" (spec 035), o foco para o "usando Blender" e o ■ para o
 * "encerrado hoje" (spec 016). A dica diz qual é qual.
 */
export const ICONE_DO_ESTADO = {
  trabalhando: 'ia',
  tarefa: 'ia',
  manual: 'play',
  lendo: 'olho',
  escrevendo: 'lapis',
  reuniao: 'pessoas',
  reuniao_claude: 'pessoas',
  esperando: 'sino',
  pausado: 'pausa',
  segundo_plano: 'pausa',
  // spec 016: o programa ou o site em foco contando (o alvo) e o ■ que o deixa parado até amanhã
  usando: 'foco',
  encerrado_hoje: 'parar',
};

/**
 * O ícone de um estado que a tabela não conhece (um estado novo do núcleo, antes de ganhar o seu):
 * o `pontos`, neutro, para a parte não sumir da tela; o nome dela segue na dica.
 */
export const ICONE_NEUTRO = 'pontos';

/** O ícone de uma parte da etiqueta, com o neutro para um estado fora da tabela. */
export const iconeDoEstado = (k) => ICONE_DO_ESTADO[k] ?? ICONE_NEUTRO;

/**
 * O ícone do selo de uma etiqueta: o da primeira parte; com o "esperando você" numa das partes, o
 * sino (é o único estado que pede você). Sem etiqueta, nulo.
 */
export function iconeDaEtiqueta(e) {
  if (!e?.p1) return null;
  if (e.p1.k === 'esperando' || e.p2?.k === 'esperando') return ICONE_DO_ESTADO.esperando;
  return iconeDoEstado(e.p1.k);
}
