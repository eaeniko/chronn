// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// O "Ver como fica" (spec 026, US 026.4): outra janela do app, com um dia inventado. Quem a monta é o
// `exemplo_app.rs`; aqui ficam o pedido para abrir e a tarja fixa que diz que nada ali é da pessoa.
import { chamar } from './api.js';
import { esc } from './componentes.js';
import { TEXTOS } from './textos.js';

/** Abre a janela de exemplo (com uma já aberta, ela vem para a frente). */
export const abrirExemplo = () => chamar('exemplo_abrir');

export const htmlDaTarja = () =>
  `<div class="tarja-exemplo" role="note"><b>${esc(TEXTOS.exemploTitulo)}</b><span>${esc(TEXTOS.exemploTexto)}</span><button type="button" class="bt mini" data-exemplo="sair">${esc(TEXTOS.exemploSair)}</button></div>`;

/** Põe a tarja no fim da janela `app`; chamada de novo (outro idioma), troca a que estava. */
export function porTarja(app) {
  app.querySelector('.tarja-exemplo')?.remove();
  app.insertAdjacentHTML('beforeend', htmlDaTarja());
  app.querySelector('[data-exemplo="sair"]').addEventListener('click', () => chamar('exemplo_fechar').catch((e) => console.error('worktimer: exemplo_fechar', e)));
}
