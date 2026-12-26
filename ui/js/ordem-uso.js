// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 040 (US 040.4): "Ordem dos timers" (Ajustes → Painel): "A minha" (a do banco, o padrão) ou
// "Usados por último", em que cada grupo põe no topo o que roda e o usado por último. Só os timers
// dentro do grupo mudam; os grupos ficam na ordem da pessoa. E a lista não muda debaixo do mouse: a
// ordem fica parada enquanto alguém mexe na janela, e se refaz ao abrir, ao trocar de tela ou de aba e
// com a janela sem foco e sem o mouse em cima.
import { rodandoNaOrdem } from './formato.js';

/** O ajuste está em "Usados por último"? (Sem o campo, ou desconhecido: "A minha".) */
export const porUso = (snap) => snap?.config?.ordem_timers === 'uso';

/**
 * Os timers de um grupo por uso, com a regra da faixa "Recentes" (spec 038): os que rodam (o que começou
 * antes vem antes, para não pular a cada ▶), depois o usado por último, e no fim os nunca usados, na
 * ordem da pessoa.
 */
export function ordenarPorUso(timers) {
  const parados = timers.filter((t) => !t.rodando);
  return [
    ...rodandoNaOrdem(timers),
    ...parados.filter((t) => t.ultimo_uso != null).sort((a, b) => b.ultimo_uso - a.ultimo_uso || a.id - b.id),
    ...parados.filter((t) => t.ultimo_uso == null),
  ];
}

/** Ninguém está mexendo na página: escondida, ou sem o foco e sem o mouse em cima. */
export const ninguemMexendo = (doc) => doc.hidden || (!doc.hasFocus() && !doc.documentElement.matches(':hover'));

/**
 * A ordem por uso de uma página. `livre()`: a lista pode mudar agora? `aplicar(snap)`: o estado novo com
 * os timers na ordem da tela (a parada, ou uma nova se está livre). `refazer(snap)`: a ordem de agora, ao
 * trocar de tela ou de aba. Em "A minha", os dois devolvem o próprio `snap`.
 */
export function criarOrdemPorUso(livre) {
  /** O lugar de cada timer na tela: a chave é o grupo e o timer (nulo: ainda sem ordem). */
  let lugares = null;
  const chave = (g, t) => `${g.espaco_id}:${g.id ?? ''}:${t.id}`;

  /** `da_pessoa` guarda a ordem do banco, para refazer sem pedir o estado de novo. */
  const comTimers = (snap, f) => ({
    ...snap,
    grupos: snap.grupos.map((g) => {
      const da_pessoa = g.da_pessoa ?? g.timers;
      return { ...g, da_pessoa, timers: f(g, da_pessoa) };
    }),
  });

  function refazer(snap) {
    lugares = null;
    if (!porUso(snap)) return snap;
    const novo = comTimers(snap, (g, timers) => ordenarPorUso(timers));
    lugares = new Map(novo.grupos.flatMap((g) => g.timers.map((t, i) => [chave(g, t), i])));
    return novo;
  }

  function aplicar(snap) {
    if (!porUso(snap) || !lugares || livre()) return refazer(snap);
    // um timer que acabou de chegar ao grupo entra no topo, até a ordem se refazer
    const lugar = (g, t) => lugares.get(chave(g, t)) ?? -1;
    return comTimers(snap, (g, timers) => [...timers].sort((a, b) => lugar(g, a) - lugar(g, b)));
  }

  return { aplicar, refazer };
}

/** Os dois estados mostram os timers na mesma ordem? */
export const mesmaOrdemDosTimers = (a, b) =>
  a.grupos.length === b.grupos.length && a.grupos.every((g, i) => g.timers.length === b.grupos[i].timers.length && g.timers.every((t, j) => t.id === b.grupos[i].timers[j].id));

/** Avisa quando ninguém mais está mexendo na página: ela perdeu o foco, o mouse saiu ou ela se escondeu. */
export function aoFicarLivre(fn, doc = document, janela = window) {
  const ver = () => ninguemMexendo(doc) && fn();
  janela.addEventListener('blur', ver);
  doc.addEventListener('visibilitychange', ver);
  doc.documentElement.addEventListener('mouseleave', ver);
}
