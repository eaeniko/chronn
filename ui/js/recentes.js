// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 038 (US 038.3, a R1): a faixa "Recentes" no topo da lista do dock expandido, com os timers
// da aba que rodam e os usados por último (o `ultimo_uso` do snapshot, de qualquer dia). Os grupos
// continuam embaixo, como antes: o timer da faixa aparece também no grupo dele. Sem DOM: testado
// com node --test; o dock.js só desenha.
import { rodandoNaOrdem } from './formato.js';

/** Quantos timers a faixa mostra (os que rodam entram todos, mesmo passando disso). */
export const NA_FAIXA = 3;

/** Com quantos timers na aba a faixa aparece: com menos, a lista inteira já cabe à vista. */
export const TIMERS_PARA_A_FAIXA = 6;

/**
 * Os timers da faixa, na ordem, entre os `timers` da aba do dock: primeiro todos os que rodam, na
 * ordem do recolhido (o que começou antes vem antes, para a faixa não pular a cada ▶); depois os
 * outros já usados, do usado por último ao mais antigo (empate pelo id), até a faixa ter
 * `NA_FAIXA`. Vazia (a faixa não aparece) com menos de `TIMERS_PARA_A_FAIXA` timers na aba ou sem
 * nenhum usado.
 */
export function recentesDoDock(timers) {
  if (timers.length < TIMERS_PARA_A_FAIXA) return [];
  const rodando = rodandoNaOrdem(timers);
  const usados = timers
    .filter((t) => !t.rodando && t.ultimo_uso != null)
    .sort((a, b) => b.ultimo_uso - a.ultimo_uso || a.id - b.id);
  return [...rodando, ...usados.slice(0, Math.max(0, NA_FAIXA - rodando.length))];
}

/**
 * Uma linha da faixa: os botões levam o lugar dela (`data-lugar="recentes"`), para o foco do
 * teclado voltar ao botão da faixa, e não ao do mesmo timer no grupo (o `lugar` entre os donos do
 * foco, redesenho.js).
 */
export const naFaixa = (html) => html.replaceAll('<button ', '<button data-lugar="recentes" ');
