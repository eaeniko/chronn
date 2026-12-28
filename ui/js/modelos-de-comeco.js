// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Os modelos de começo (spec 026, US 026.3): o passo "Grupo e timers" do primeiro uso oferece três
// pontos de partida e o "Do zero". O modelo só preenche o formulário; nada é criado antes do "Criar".
import { esc } from './componentes.js';
import { PALETA } from './editar.js';
import { linhas, faltamCriar, TRABALHO, REUNIAO } from './formato.js';
import { icone } from './icones.js';
import { TEXTOS } from './textos.js';

/** Os começos, na ordem da tela. */
export const MODELOS_DE_COMECO = ['emprego', 'freelancer', 'estudo', 'zero'];
/** A atividade Estudo, a terceira das que nascem com o app. */
const ESTUDO = 3;

/** A escolha: "Por onde você quer começar?". */
export const corpoDaEscolha = (escolhido = MODELOS_DE_COMECO[0]) => `<p class="dlg-p">${esc(TEXTOS.puPorOnde)}</p>
<div class="escolhas" role="radiogroup" aria-label="${esc(TEXTOS.puPorOnde)}">
${MODELOS_DE_COMECO.map((m) => {
  const { nome, dica } = TEXTOS.puModelos[m];
  return `<label class="esc"><input type="radio" name="modelo" value="${m}"${m === escolhido ? ' checked autofocus' : ''}><span><b>${esc(nome)}</b><small>${esc(dica)}</small></span></label>`;
}).join('\n')}
</div>`;

const campo = (nome, rotulo, valor, extra = '') =>
  `<label class="campo"><span>${esc(rotulo)}</span><input type="text" name="${nome}" value="${esc(valor)}"${extra} autocomplete="off" spellcheck="false"></label>`;
const lista = (nome, rotulo, valores, rows, dica = '', extra = '') =>
  `<label class="campo"><span>${esc(rotulo)}</span><textarea name="${nome}" rows="${rows}" spellcheck="false"${extra}>${esc(valores.join('\n'))}</textarea>${dica ? `<small>${esc(dica)}</small>` : ''}</label>`;
const placeholder = (t) => ` placeholder="${esc(t).replace(/\n/g, '&#10;')}"`;

/** Um bloco (o espaço, o grupo e os timers dele) do "Estudo e trabalho". */
export const htmlDoBloco = (b) => `<fieldset class="pu-bloco" data-bloco-comeco data-atividade="${b.atividade ?? TRABALHO}">
<div class="pu-dois">${campo('espaco', TEXTOS.puEspaco, b.espaco ?? '', ' maxlength="24"')}${campo('grupo', TEXTOS.puNomeDoGrupo, b.grupo)}</div>
${lista('timers', TEXTOS.timersRotulo, b.timers, 2)}
</fieldset>`;

/** O formulário de cada começo, já preenchido (o "Do zero", vazio, como antes). */
export function corpoDoModelo(modelo) {
  const m = TEXTOS.puModelos[modelo];
  if (modelo === 'freelancer') {
    return `${lista('clientes', TEXTOS.puClientes, [], 3, TEXTOS.puClientesDica, `${placeholder(TEXTOS.puClientesPlaceholder)} autofocus`)}
${lista('timers', TEXTOS.puTimersDoCliente, m.timers, 2, TEXTOS.puModeloDica)}
<p class="dlg-p pu-local" data-vai-criar aria-live="polite" hidden></p>`;
  }
  if (modelo === 'estudo') {
    return `<div class="pu-blocos">${m.blocos.map((b, i) => htmlDoBloco({ ...b, atividade: i ? ESTUDO : TRABALHO })).join('')}</div>
<div class="aj-bts"><button type="button" class="bt mini" data-pu="mais-grupo">${icone('mais')}${esc(TEXTOS.puMaisUmGrupo)}</button></div>
<p class="pu-nao-achou">${esc(TEXTOS.puModeloDicaBlocos)}</p>`;
  }
  if (modelo === 'emprego') {
    const [b] = m.blocos;
    return `<div class="pu-um" data-bloco-comeco>${campo('espaco', TEXTOS.puEspaco, b.espaco, ' maxlength="24"')}
${campo('grupo', TEXTOS.puNomeDoGrupo, b.grupo, ' autofocus')}
${lista('timers', TEXTOS.timersRotulo, b.timers, 4, TEXTOS.puModeloDica)}</div>`;
  }
  return `<p class="dlg-p">${TEXTOS.puGrupo}</p>
<div class="pu-um" data-bloco-comeco>${campo('grupo', TEXTOS.puNomeDoGrupo, '', `${placeholder(TEXTOS.puGrupoPlaceholder)} autofocus`)}
${lista('timers', TEXTOS.timersRotulo, [], 4, TEXTOS.puTimersDica, placeholder(TEXTOS.puTimersPlaceholder))}</div>`;
}

/** "Vai criar 3 grupos, com 2 timers em cada um."; vazio enquanto falta um dos dois. */
export const vaiCriar = (clientes, timers) => (clientes.length && timers.length ? TEXTOS.puVaiCriar(clientes.length, timers.length) : '');

/** Um grupo por cliente, todos com os mesmos timers, no primeiro espaço. */
export const blocosDosClientes = (clientes, timers) => clientes.map((grupo) => ({ espaco: null, grupo, timers: [...timers] }));

/** O que está escrito no formulário, em blocos (`espaco` nulo: o formulário não pergunta). */
export function lerBlocos(form, modelo) {
  if (modelo === 'freelancer') return blocosDosClientes(linhas(form.elements.clientes.value), linhas(form.elements.timers.value));
  return [...form.querySelectorAll('[data-bloco-comeco]')].map((b) => {
    const valor = (nome) => b.querySelector(`[name="${nome}"]`)?.value;
    return { espaco: valor('espaco')?.trim() ?? null, grupo: valor('grupo').trim(), timers: linhas(valor('timers')), atividade: Number(b.dataset.atividade ?? TRABALHO) };
  });
}

/**
 * O que falta para criar: `{ erro, i, campo }` do primeiro campo vazio, ou `{ blocos }`. Com mais de um
 * bloco, o que não tem grupo nem timers fica de fora (a pessoa abriu e não usou).
 */
export function conferirBlocos(todos) {
  const usados = todos.filter((b) => b.grupo || b.timers.length);
  const blocos = usados.length ? usados : todos.slice(0, 1);
  for (const b of blocos) {
    const i = todos.indexOf(b);
    if (b.espaco === '') return { erro: TEXTOS.puDeUmEspaco, i, campo: 'espaco' };
    if (!b.grupo) return { erro: TEXTOS.puDeUmNome, i, campo: 'grupo' };
    if (!b.timers.length) return { erro: TEXTOS.puUmTimer, i, campo: 'timers' };
  }
  return { blocos };
}

const chave = (s) => String(s ?? '').trim().toLowerCase();

/**
 * Em que atividade o ▶ de cada timer conta: o "Reunião" dos modelos, em Reunião; os outros, na do bloco
 * (os do "Meu curso", em Estudo). No "Do zero", tudo em Trabalho.
 */
export const atividadeDoTimer = (modelo) => (nome, bloco) =>
  modelo !== 'zero' && chave(nome) === chave(TEXTOS.puTimerReuniao) ? REUNIAO : (bloco.atividade ?? TRABALHO);
const cores = (i) => PALETA[i % PALETA.length];

/**
 * O id do espaço de nome `nome`: o que já existe, o primeiro ainda vazio (com o nome novo) ou um novo.
 * `dosBlocos`: as chaves dos espaços que os blocos usam; um deles nunca muda de nome.
 */
async function garantirEspaco(nome, dosBlocos, chamarFn) {
  const ativos = (s) => s.espacos.filter((e) => !e.arquivado);
  const achar = (s) => ativos(s).find((e) => chave(e.nome) === chave(nome))?.id;
  const s = await chamarFn('obter_estado');
  const ja = achar(s);
  if (ja) return ja;
  // o banco novo começa com um espaço vazio ("Geral"): ele vira o primeiro do modelo
  const [unico] = s.espacos;
  if (s.espacos.length === 1 && !dosBlocos.has(chave(unico.nome)) && !unico.ativos && !unico.arquivados && !s.grupos.some((g) => g.timers.length || g.id !== null)) {
    const { id, cor, ordem, arquivado, fora_do_total = false } = unico;
    await chamarFn('editar_espaco', { espaco: { id, nome: nome.trim(), cor, ordem, arquivado, fora_do_total } });
    return id;
  }
  return achar(await chamarFn('criar_espaco', { nome: nome.trim(), cor: cores(s.espacos.length) }));
}

/**
 * Cria os espaços, os grupos e os timers dos blocos. `feito` (`{ grupos, timers }`, dois `Map`) guarda o
 * que já foi criado: se um comando falhar no meio, chamar de novo com o mesmo `feito` só cria o resto.
 * Blocos com o mesmo espaço e o mesmo grupo viram um grupo só. `atividadeDe`: a do `atividadeDoTimer`.
 */
export async function criarBlocos(blocos, feito, chamarFn, atividadeDe = () => TRABALHO) {
  // os espaços entram no fim da lista: na ordem escrita
  const dosBlocos = new Set(blocos.map((b) => chave(b.espaco)));
  const espacos = new Map([[chave(null), null]]);
  for (const b of blocos) if (!espacos.has(chave(b.espaco))) espacos.set(chave(b.espaco), await garantirEspaco(b.espaco, dosBlocos, chamarFn));
  // spec 040: cada grupo e cada timer novo entra no topo; de trás para a frente, a lista fica na ordem
  // escrita
  for (const [i, b] of [...blocos.entries()].reverse()) {
    const k = `${chave(b.espaco)}\n${chave(b.grupo)}`;
    if (!feito.grupos.has(k)) {
      const s = await chamarFn('criar_grupo', { nome: b.grupo, cor: cores(i), espaco_id: espacos.get(chave(b.espaco)) });
      feito.grupos.set(k, Math.max(...s.grupos.map((g) => g.id ?? 0)));
      feito.timers.set(k, []);
    }
    const criados = feito.timers.get(k);
    for (const t of faltamCriar(b.timers, criados).reverse()) {
      await chamarFn('criar_timer', { grupo_id: feito.grupos.get(k), nome: t, cor: cores(i + b.timers.indexOf(t)), atividade_id: atividadeDe(t, b) });
      criados.push(t);
    }
  }
}
