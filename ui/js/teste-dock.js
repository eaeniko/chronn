// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Apoio dos testes do dock (sem testes aqui dentro: o `npm test` roda só os *.test.js). O dock.js
// usa o `window.__TAURI__` e não importa no Node: o recolhido e o expandido saem da fonte dele,
// montados com as dependências de verdade (os imports do dock.js), num instante dado. Usado pelos
// testes das specs 008, 030, 038 e 039.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { relogioDoRecolhido, relogio, timersParaDock, textoDosDeFora, esperaVoce, dicaDoLembrete, etiquetaComposta, REUNIAO, formaDoDock, mostraDoDock, siglasDoDock, sinalDoDock } from './formato.js';
import {
  esc,
  varsDaCor,
  botaoPlay,
  botaoEncerrar,
  botaoReuniao,
  msDoTimer,
  podeEncerrar,
  esperaAppAtual,
  htmlEtiqueta,
  atividadePorId,
  linhaDivisao,
  tituloDoTempo,
  htmlDaPergunta,
  perguntaGrande,
  linhaDoAgora,
} from './componentes.js';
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
  totalDoDock,
  snapDoRecolhido,
  botaoDoEspaco,
  menuDoEspaco,
  dicaPausarTudoDoDock,
  textoSemTimers,
} from './espacos.js';
import { marcaDeTeste } from './nome.js';
import { TEXTOS } from './textos.js';
import { icone, iconeDaEtiqueta } from './icones.js';
import { recentesDoDock, naFaixa } from './recentes.js';

/** A fonte do dock.js. */
export const DOCK = readFileSync(new URL('./dock.js', import.meta.url), 'utf8');

/** O pedaço do dock.js de `de` até `ate` (sem ele). */
export function trecho(de, ate) {
  const i = DOCK.indexOf(de);
  const j = DOCK.indexOf(ate, i);
  assert.ok(i >= 0 && j > i, `dock.js: ${de}`);
  return DOCK.slice(i, j);
}

/**
 * O recolhido e o expandido do dock.js, com as dependências dele, num instante `agora` (o `Date.now()`
 * também). `menuEspaco`: o menu do espaço do recolhido aberto (spec 040).
 */
export function desenhosDoDock(snap, agora, { menuEspaco = false } = {}) {
  const codigo = trecho('const todosTimers =', 'async function agir(') + trecho('const porExtenso =', 'const redesenho = criarRedesenho(');
  const dep = {
    snap,
    Date: { now: () => agora },
    relogioDoRecolhido, relogio, timersParaDock, textoDosDeFora, dicaDoLembrete, etiquetaComposta, esperaVoce, REUNIAO,
    esc, varsDaCor, botaoPlay, botaoEncerrar, botaoReuniao, msDoTimer, podeEncerrar, esperaAppAtual, htmlEtiqueta, atividadePorId, linhaDivisao, tituloDoTempo, htmlDaPergunta, perguntaGrande,
    pontoDoEspaco, nomeDoGrupo, espacoNoRecolhido, pontoRecolhido, espacoEmTexto, marcaDeTeste, TEXTOS, icone, iconeDaEtiqueta,
    // spec 038: as abas do dock e o total da aba
    abaDoDock, gruposDaAba, htmlAbas, idDaAbaDoDock, ID_PAINEL_DO_DOCK, totalDoDock, dicaPausarTudoDoDock, textoSemTimers,
    // spec 040: os timers da aba, o botão do espaço e o menu dele
    snapDoRecolhido, botaoDoEspaco, menuDoEspaco, menuEspaco,
    // spec 038: a faixa "Recentes"
    recentesDoDock, naFaixa,
    // spec 016: a linha "agora"
    linhaDoAgora,
    // spec 039: a forma do recolhido e o que ele mostra
    formaDoDock, mostraDoDock, siglasDoDock, sinalDoDock,
    desenhar: () => {},
  };
  // eslint-disable-next-line no-new-func
  const montar = new Function('dep', `const { ${Object.keys(dep).join(', ')} } = dep;\n${codigo}\nreturn { recolhido, expandidoHtml };`);
  const f = montar(dep);
  return { recolhido: f.recolhido(agora), expandido: f.expandidoHtml(agora) };
}
