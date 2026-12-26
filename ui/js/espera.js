// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// O clique na janela principal sempre pega (D51). Cada estado novo refaz a tela, e um botão trocado
// entre o apertar e o soltar do mouse não gera o clique. Aqui, com o mouse (ou o Espaço num botão)
// apertado, o desenho que vem do núcleo ou do relógio espera o soltar e sai uma vez só. É a espera
// que o dock já tem (redesenho.js), para as várias áreas da janela: cada uma troca o HTML dela pelo
// `trocarDesenho`, que não toca no DOM com o desenho igual (o realce, a dica e o foco ficam).

import { TETO_APERTADO_MS } from './redesenho.js';

/** O que o Espaço aciona ao ser solto. Num campo de texto, ele só escreve. */
const ACIONAVEL = 'button, summary, [role="button"], input[type="checkbox"], input[type="radio"]';

/**
 * `desenhar()` refaz a tela com o estado de agora. Devolve `{ pedir, apertado }`: `pedir` desenha já,
 * ou ao soltar (no máximo `TETO_APERTADO_MS` depois do apertar: o soltar pode nunca chegar).
 * `doc`, `janela`, `relogio`, `agendar` e `cancelar` são trocáveis nos testes.
 */
export function criarEspera({
  desenhar,
  doc = globalThis.document,
  janela = globalThis.window,
  relogio = () => Date.now(),
  agendar = (f, ms) => setTimeout(f, ms),
  cancelar = (id) => clearTimeout(id),
}) {
  /** Quando foi apertado (nulo: solto). */
  let desde = null;
  let pelaTecla = false;
  /** O desenho que espera (nulo: nenhum): o teto, ou o soltar. */
  let marcado = null;
  let soltando = false;

  const apertado = () => desde !== null && relogio() - desde < TETO_APERTADO_MS;

  function aplicar() {
    if (marcado !== null) cancelar(marcado);
    marcado = null;
    soltando = false;
    desenhar();
  }

  function pedir() {
    if (!apertado()) aplicar();
    else if (marcado === null) marcado = agendar(aplicar, desde + TETO_APERTADO_MS - relogio());
  }

  /** O desenho que esperava sai depois do clique, que vem logo atrás do soltar. */
  function largar() {
    desde = null;
    pelaTecla = false;
    if (marcado === null || soltando) return;
    cancelar(marcado);
    soltando = true;
    marcado = agendar(aplicar, 0);
  }

  // só ouvir (passivos)
  const ouvir = { capture: true, passive: true };
  doc.addEventListener('pointerdown', () => (desde = relogio()), ouvir);
  doc.addEventListener(
    'keydown',
    (ev) => {
      if (ev.key !== ' ' || ev.repeat || !doc.activeElement?.matches?.(ACIONAVEL)) return;
      desde = relogio();
      pelaTecla = true;
    },
    ouvir,
  );
  doc.addEventListener('keyup', (ev) => pelaTecla && ev.key === ' ' && largar(), ouvir);
  janela.addEventListener('pointerup', largar, ouvir);
  janela.addEventListener('pointercancel', largar, ouvir);
  janela.addEventListener('blur', largar);
  // o mouse anda sem botão apertado: o soltar se perdeu (fora da janela)
  doc.addEventListener('pointermove', (ev) => desde !== null && !pelaTecla && !ev.buttons && largar(), ouvir);

  return { pedir, apertado };
}

/** O que o relógio da janela (`andar`) troca sozinho a cada segundo: o texto e a dica do elemento. */
const VIVOS = /<(\w+)([^>]*\bdata-(?:tempo|desde|desde-k|hm-hoje|total-grupo|total-espaco|total-dia|at|at-hm)\b(?!-)[^>]*)>[^<]*(?=<\/\1>)/g;
/** O relógio grande: "H:MM" e o "<span>:SS</span>" dentro dele. */
const RELOGIO = /(\bdata-relogio="[^"]*">)[^<]*<span>[^<]*/g;

/** O desenho sem os números que andam sozinhos. Dois iguais: o DOM fica como está. */
export const chaveDaTela = (html) =>
  String(html)
    .replace(VIVOS, (_, tag, attrs) => `<${tag}${attrs.replace(/\btitle="[^"]*"/, 'title=""')}>`)
    .replace(RELOGIO, '$1<span>');

let desenhos = new WeakMap();

/** Troca o HTML de `el`, se o desenho mudou. Devolve se trocou. */
export function trocarDesenho(el, html) {
  const chave = chaveDaTela(html);
  // a área esvaziada por fora (a visão escondida) é refeita mesmo com o desenho igual
  if (desenhos.get(el) === chave && (el.innerHTML !== '' || html === '')) return false;
  el.innerHTML = html;
  desenhos.set(el, chave);
  return true;
}

/** O DOM foi mexido fora do `trocarDesenho` (o nome posto no lugar): o próximo desenho troca tudo. */
export const esquecerDesenhos = () => (desenhos = new WeakMap());
