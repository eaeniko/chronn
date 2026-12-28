// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Peças da interface. Cada função devolve HTML (texto); os cliques são tratados
// por delegação em quem monta a tela, pelos atributos data-acao / data-timer / data-grupo.
// A exceção é o `ocupar` (o botão ocupado, spec 025), que mexe no botão que recebe: mora aqui
// porque é usado pelos diálogos e pelos Ajustes, que já importam este módulo.
import { relogio, relogioGrande, curto, horaMin, msDoTimer, contasAcumuladas, hojeDesdeZerar, desdeTexto, desdeDeAntes, hojeDoNumero, totalDoGrupo, rotuloDeLink, rotuloDoDestino, textoDoAjuste, podeEncerrar, tempoPorAtividade, linhasDeAtividade, itensDoMenuZerar, trocarTexto, situacaoNaTela, etiquetaComposta, ehLembrete, SITUACAO, TRABALHO, REUNIAO, minusculas } from './formato.js';
import { TEXTOS } from './textos.js';
import { icone, iconeDoEstado, LOGO_EM_TRACO } from './icones.js';
import { NOME_APP } from './nome.js';
import { chamar } from './api.js';

export { msDoTimer, rotuloDeLink, rotuloDoDestino, podeEncerrar };

/**
 * As atividades do último snapshot (`snap.atividades`): quem desenha chama `usarAtividades` a
 * cada estado novo, e as peças daqui (o 👥, a divisão por atividade) leem delas.
 */
let atividades = [];
export function usarAtividades(lista) {
  atividades = Array.isArray(lista) ? lista : [];
}
export const atividadesAtuais = () => atividades;
/** As que não estão arquivadas (as que dá para escolher). */
export const atividadesAtivas = () => atividades.filter((a) => !a.arquivada);
export const atividadePorId = (id) => atividades.find((a) => a.id === id) ?? null;

/**
 * O corte do dia do último snapshot (`snap.config.corte_min`), para o "desde hoje/ontem" seguir o
 * dia de trabalho: quem desenha chama `usarCorte` a cada estado novo, como `usarAtividades`.
 */
let corteMin = 0;
export function usarCorte(min) {
  corteMin = Number.isFinite(min) ? min : 0;
}
export const corteAtual = () => corteMin;

/**
 * Quanto tempo o "esperando você" fica à vista no app e no dock expandido (`snap.config.espera_app_min`;
 * 0 = até a virada do dia; rodada 13): `usarEsperaApp` a cada estado novo.
 */
let esperaAppMin = 0;
export function usarEsperaApp(min) {
  esperaAppMin = Number.isFinite(min) ? min : 0;
}
export const esperaAppAtual = () => esperaAppMin;

/**
 * O HTML de uma etiqueta (`etiquetaComposta`), com a cor de cada parte (classes `s-<estado>`).
 * Com mais de `max` letras, a segunda parte vira o ícone do estado dela (spec 018, US 018.3: antes
 * era um ponto de cor, D29 e D44), no tom dela, com a etiqueta inteira na dica (rodada 14). O
 * leitor de tela já leu a primeira parte e ouve do ícone só a segunda (sem repetir a etiqueta). Um
 * estado fora da tabela ganha o ícone neutro (`iconeDoEstado`). `sem1`: sem a primeira parte (o
 * cartão com a reunião já tem a etiqueta dela).
 */
export function htmlEtiqueta(e, max = Infinity, sem1 = false) {
  if (!e) return '';
  const p1 = sem1 ? '' : `<span class="s-${e.p1.k}">${esc(e.p1.texto)}</span>`;
  if (!e.p2) return p1;
  // sem a primeira parte, só a segunda ("· esperando você") conta no espaço
  const tamanho = sem1 ? e.p2.texto.length + 2 : e.texto.length;
  if (tamanho > max) {
    return `${p1}<span class="pt2 s-${e.p2.k}" role="img" title="${esc(e.texto)}" aria-label="${esc(e.p2.texto)}">${icone(iconeDoEstado(e.p2.k))}</span>`;
  }
  // spec 009: "▶ ligado · lendo"
  return `${p1}<span class="mais">${sem1 ? '· ' : ' · '}</span><span class="s-${e.p2.k}">${esc(e.p2.texto)}</span>`;
}

/**
 * A etiqueta da situação no cartão (rodadas 13 e 14): "manual", "esperando você", "segundo
 * plano", "trabalhando", "lendo"..., e as duas partes com o manual ("manual + esperando você").
 * Com a reunião, a etiqueta dela (`etiquetaReuniao`) mais a segunda parte. O lembrete some depois
 * do tempo dos Ajustes. `max`: o cartão estreito do Painel põe a segunda parte num ponto.
 */
export function etiquetaSituacao(timer, agora, max = Infinity) {
  const e = etiquetaComposta(timer, agora, esperaAppMin);
  if (!e) return '';
  const reuniao = e.p1.k === 'reuniao';
  if (reuniao && !e.p2) return '';
  const k = e.p2 ? `${e.p1.k}_${e.p2.k}` : e.p1.k;
  return `<small class="ksit ${k}" title="${esc(e.dica ?? e.texto)}">${htmlEtiqueta(e, max, reuniao)}</small>`;
}

/** O lembrete por extenso no lugar do motivo (painel do timer e Foco), com o timer parado. */
export function textoLembrete(timer, agora) {
  const k = situacaoNaTela(timer, agora, esperaAppMin);
  return !timer.rodando && ehLembrete(k) ? `<span class="lembrete ${k}">${esc(SITUACAO[k].longa)}</span>` : '';
}

/**
 * O motivo do painel do timer (e do Foco) rodando: com o manual e um estado do Claude junto, as
 * duas partes ("manual + esperando você"; rodada 14); senão, o motivo do núcleo.
 */
export function motivoNaTela(timer, agora) {
  const e = etiquetaComposta(timer, agora, esperaAppMin, 'longa');
  if (e?.p2) return `<span class="etq"${e.dica ? ` title="${esc(e.dica)}"` : ''}>${htmlEtiqueta(e)}</span>`;
  // spec 035: "Claude: tarefa rodando", com desde quando e até quando na dica
  if (e?.p1.k === 'tarefa') return `<span class="etq" title="${esc(e.dica ?? e.texto)}">${htmlEtiqueta(e)}</span>`;
  // spec 016: o programa ou o site que conta, pelo nome ("usando Blender"), no lugar do genérico
  if (e?.p1.k === 'usando') return esc(e.texto);
  return esc(TEXTOS.motivo(timer.motivo));
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/**
 * Uma ajuda longa dos Ajustes (spec 025, D26): `visivel` (a frase à vista, ou a caixa e o campo
 * que a trazem) e, com `resto`, o "Saiba mais" fechado com o resto, no padrão do "Ver o que muda"
 * (`details.mais`). O <details> fica fora do <label>: o clique no resumo não marca a caixa, e o
 * resumo não entra no nome dela. `chave` (única na tela) vira o `data-mais` do <details> e o id da
 * frase (o primeiro <small> ou <p> do `visivel`), que o resumo cita no `aria-describedby`: quem
 * anda com Tab no leitor de tela ouve de que ajuda é cada "Saiba mais". Sem `resto`, só o
 * `visivel`. Mora aqui porque o Sobre (atualizacao.js) também usa, sem importar os Ajustes.
 */
export const comSaibaMais = (visivel, resto, chave) => {
  if (!resto) return visivel;
  const id = `aj-mais-${chave}`;
  return `<div class="aj-com-mais">${visivel.replace(/<(small|p)\b/, `<$1 id="${id}"`)}<details class="mais aj-mais" data-mais="${chave}"><summary aria-describedby="${id}">${TEXTOS.saibaMais}</summary><div class="mais-corpo"><p>${resto}</p></div></details></div>`;
};

/** A cor guardada é um hex (a única que entra no atributo style)? */
export const ehCor = (c) => /^#[0-9a-f]{3,8}$/i.test(c ?? '');

/**
 * A cor para o atributo style. Sem um hex válido, o token do cinza da paleta (spec 017: nenhuma
 * cor fixa fora do tema.css); quem precisa de um hex de verdade (o seletor de cor) usa `ehCor`.
 */
export const cor = (c) => (ehCor(c) ? c : 'var(--sem-cor)');

/** O --sobre-cor do tema.css, o ícone quase preto do botão aceso, em RGB (o teste confere que é o mesmo). */
export const SOBRE_COR_RGB = [17, 17, 19];

/** Luminância relativa da WCAG de um [r, g, b] de 0 a 255. */
function luminancia(rgb) {
  const [r, g, b] = rgb.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** O [r, g, b] de um hex de 3, 4, 6 ou 8 dígitos (a transparência fica de fora); senão, null. */
function rgbDoHex(c) {
  const h = ehCor(c) ? c.slice(1) : '';
  if (h.length === 3 || h.length === 4) return [...h.slice(0, 3)].map((d) => parseInt(d + d, 16));
  if (h.length === 6 || h.length === 8) return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return null;
}

/**
 * O ícone sobre o botão aceso na cor `c` (spec 017, D15): o quase preto (`--sobre-cor`) quando ele
 * dá 3:1 ou mais com a cor (WCAG 1.4.11), senão o claro (`--sobre-cor-claro`). Vale para qualquer
 * cor: a da paleta e a livre de uma atividade. Sem um hex válido, a cor é o `--sem-cor`, onde o
 * quase preto passa.
 */
export function iconeSobre(c) {
  const rgb = rgbDoHex(c);
  if (!rgb) return 'var(--sobre-cor)';
  const contraste = (luminancia(rgb) + 0.05) / (luminancia(SOBRE_COR_RGB) + 0.05);
  return contraste >= 3 ? 'var(--sobre-cor)' : 'var(--sobre-cor-claro)';
}

/**
 * As variáveis de uma cor no atributo style: a cor (`--c` ou `--a`) e o ícone sobre ela
 * (`--c-sobre` ou `--a-sobre`), que o botão aceso usa.
 */
export const varsDaCor = (nome, c) => `${nome}:${cor(c)};${nome}-sobre:${iconeSobre(c)}`;

/**
 * Ajuste de hoje do timer: { texto: "+15 min", dica: "ajustado: +15 min · reunião" },
 * ou nulo sem ajuste (ou se os ajustes se anulam).
 */
export function ajusteDoTimer(timer) {
  const ms = timer.ajuste_ms ?? 0;
  if (!ms) return null;
  const motivos = (timer.ajustes ?? []).map((a) => a.motivo).filter(Boolean);
  const texto = textoDoAjuste(ms);
  return { texto, dica: `${TEXTOS.ajustadoAMao(texto)}${motivos.length ? ` · ${motivos.join('; ')}` : ''}` };
}

/**
 * "ajustado: +15 min" (painel do timer), com os motivos na dica: os ajustes de hoje que
 * entram no número do timer (os feitos depois do zerar).
 */
export function marcaAjuste(timer) {
  const a = ajusteDoTimer(hojeDesdeZerar(timer));
  return a ? `<div class="mao" title="${esc(a.dica)}">${esc(TEXTOS.ajustadoAMao(a.texto))}</div>` : '';
}

/** O ícone de cada botão do timer, do conjunto (icones.js). */
const ICONE = {
  play: icone('play'),
  pausar: icone('pausa'),
  encerrar: icone('parar'),
  reuniao: icone('pessoas'),
  // as atividades: Trabalho, um notebook; Estudo, um livro; as outras, uma etiqueta
  trabalho: icone('laptop'),
  estudo: icone('livro'),
  atividade: icone('etiqueta'),
};

/** O ícone da atividade: Trabalho, Reunião e Estudo têm o seu; as outras, uma etiqueta. */
const iconeDaAtividade = (id) =>
  id === TRABALHO ? ICONE.trabalho : id === REUNIAO ? ICONE.reuniao : id === 3 ? ICONE.estudo : ICONE.atividade;

export function botaoPlay(timer, classe) {
  const acao = timer.rodando ? 'pausar' : 'play';
  const dica = timer.rodando ? TEXTOS.pausar : TEXTOS.comecar;
  return `<button class="${classe}" data-acao="${acao}" data-timer="${timer.id}" title="${dica}" aria-label="${esc(TEXTOS.doTimer(dica, timer.nome))}">${ICONE[acao]}</button>`;
}

/**
 * 👥 Reunião, ao lado do ▶: liga um play manual com a atividade Reunião (com o ▶ ligado, troca
 * o trabalho pela reunião no mesmo instante). Com a reunião rodando, fica aceso e apertá-lo de
 * novo encerra a reunião (o ▶ que ela substituiu volta). Não aparece com a atividade Reunião
 * arquivada, nem no timer em que ela já é a padrão (o ▶ faz o mesmo).
 */
export function botaoReuniao(timer, classe) {
  const r = atividadePorId(REUNIAO);
  if (!r || r.arquivada || timer.atividade_padrao_id === REUNIAO) return '';
  const nome = esc(r.nome);
  const min = minusculas(nome);
  const on = timer.manual_atividade_id === REUNIAO;
  const dica = on
    ? TEXTOS.reuniaoDicaOn(min)
    : timer.manual_atividade_id
      ? TEXTOS.reuniaoDicaTroca(nome, min)
      : TEXTOS.reuniaoDica(nome, min);
  const cor = ehCor(r.cor) ? ` style="${varsDaCor('--a', r.cor)}"` : '';
  return `<button class="${classe} reu${on ? ' on' : ''}" data-acao="${on ? 'parar-reuniao' : 'reuniao'}" data-timer="${timer.id}" title="${dica}" aria-label="${TEXTOS.comTimer(on ? TEXTOS.encerrarAtividade(min) : nome, esc(timer.nome))}" aria-pressed="${on}"${cor}>${ICONE.reuniao}</button>`;
}

/**
 * A divisão do timer por atividade desde o zerar ("2h trabalho · 1h 10min reunião"), com a cor de
 * cada uma; só quando o timer teve mais de uma atividade. `chave` é o texto, para o relógio só
 * redesenhar quando ele muda.
 */
export function divisaoDoTimer(timer, agora) {
  const v = tempoPorAtividade(timer, atividades, agora);
  if (v.length < 2) return { chave: '', html: '' };
  const chave = v.map((a) => `${curto(a.ms)} ${minusculas(a.nome)}`).join(' · ');
  const html = v
    .map((a) => `<span><i style="--a:${cor(a.cor)}"></i>${esc(curto(a.ms))} ${esc(minusculas(a.nome))}</span>`)
    .join('<em>·</em>');
  return { chave, html };
}

/**
 * A sublinha da divisão por atividade (vazia com uma atividade só): na linha do timer do dock
 * expandido (`classe` "dx-at").
 */
export function linhaDivisao(timer, agora, classe = 'divat') {
  const d = divisaoDoTimer(timer, agora);
  return `<div class="${classe}" data-divisao="${timer.id}" data-chave="${esc(d.chave)}" title="${esc(dicaDoTempo(timer, agora, TEXTOS.porAtividade))}">${d.html}</div>`;
}

/**
 * A dica do número do timer: "desde ontem 14:20" (o último zerar), com `antes` na frente se
 * dado ("Por atividade, desde ontem 14:20"). Nos cartões e no dock, a etiqueta "desde …" fica só
 * aqui; no painel do timer ela aparece embaixo do relógio grande.
 */
export function dicaDoTempo(timer, agora, antes = '') {
  // sem zerar, com dias de antes no número: "inclui dias de antes" (re-revisão, I3)
  const d = desdeTexto(timer.zerado_em, agora, corteMin) || desdeDeAntes(timer, agora, corteMin);
  // US 003.3: com dias de antes no número, quanto dele é de hoje
  return [antes, d, hojeDoNumero(timer, agora)].filter(Boolean).join(', ');
}

/**
 * US 003.3: "desde ontem 09:00" à vista na linha do timer do Painel quando o número traz dias de
 * antes (vazio, some); anda com o relógio (`data-desde-k`).
 */
const desdeNaLinha = (timer, agora) =>
  `<span class="desde kd" data-desde-k="${timer.id}">${esc(desdeDeAntes(timer, agora, corteMin))}</span>`;

/** O atributo ` title="desde …"` do número do timer (nada sem zerar). */
export function tituloDoTempo(timer, agora) {
  const d = dicaDoTempo(timer, agora);
  return d ? ` title="${esc(d)}"` : '';
}

/**
 * As linhas por atividade do painel do timer, embaixo do relógio grande (que mostra o total da
 * tarefa, a soma delas): cor e ícone, o tempo desde o zerar, a bolinha acesa com "rodando", o ▶/⏸
 * dela e um ✎ que abre o "Ajustar hoje" já nela (o ajuste vale para o dia e, feito depois do
 * zerar, entra no número). A reunião rodando fica destacada na cor dela. A
 * atividade arquivada (com tempo hoje) aparece sem os botões.
 */
export function linhasAtividades(timer, agora) {
  const v = linhasDeAtividade(timer, atividades, agora);
  if (!v.length) return '';
  const nomeT = esc(timer.nome);
  const linhas = v.map((a) => {
    const nome = esc(a.nome);
    const min = minusculas(nome);
    const cls = ['lat', a.rodando && 'on', a.rodando && a.id === REUNIAO && 'reu', a.arquivada && 'arq'].filter(Boolean).join(' ');
    const acao = a.rodando ? 'pausar-atividade' : 'play-atividade';
    const dica = a.rodando ? TEXTOS.pausarAtividade(min) : TEXTOS.comecarAtividade(min);
    const botoes = a.arquivada
      ? ''
      : `<button class="lp" data-acao="${acao}" data-timer="${timer.id}" data-atividade="${a.id}" title="${dica}" aria-label="${TEXTOS.comTimer(dica, nomeT)}">${ICONE[a.rodando ? 'pausar' : 'play']}</button>` +
        `<button class="lz" data-acao="zerar-atividade" data-timer="${timer.id}" data-atividade="${a.id}" title="${TEXTOS.zerarSo(nome)}" aria-label="${TEXTOS.comTimer(TEXTOS.zerarSo(nome), nomeT)}"${a.ms >= 1000 ? '' : ' hidden'}>${icone('zerar')}</button>` +
        `<button class="le" data-acao="ajustar-atividade" data-timer="${timer.id}" data-atividade="${a.id}" title="${TEXTOS.ajustarHojeAtividade(min)}" aria-label="${TEXTOS.comTimer(TEXTOS.ajustarHojeAtividade(min), nomeT)}">${icone('lapis')}</button>`;
    return `<div class="${cls}" style="${varsDaCor('--a', a.cor)}"><i class="pt" aria-hidden="true"></i><span class="lic">${iconeDaAtividade(a.id)}</span><span class="nm">${nome}</span>${a.rodando ? `<em class="st">${TEXTOS.rodandoEtq}</em>` : ''}<span class="t mono" data-at="${timer.id}:${a.id}">${relogio(a.ms)}</span>${botoes}</div>`;
  });
  return `<div class="lats" role="group" aria-label="${TEXTOS.porAtividadeDesdeZerar}">${linhas.join('')}</div>`;
}

/**
 * Cartões (Painel e Cartões) com a reunião rodando: a etiqueta "reunião" na cor dela e o tempo
 * dela desde o zerar, menor ("reunião 0:42"). O tempo principal do cartão é o total da tarefa.
 */
export function etiquetaReuniao(timer, agora) {
  if (timer.manual_atividade_id !== REUNIAO) return '';
  const r = atividadePorId(REUNIAO);
  const ms = contasAcumuladas(timer, agora).porAtividade.get(REUNIAO) ?? 0;
  const nome = esc(minusculas(r?.nome ?? TEXTOS.reuniaoMin));
  return `<div class="kreu" style="--a:${cor(r?.cor)}" title="${esc(dicaDoTempo(timer, agora, TEXTOS.tempoDela(nome)))}"><b>${nome}</b><span class="mono" data-at-hm="${timer.id}:${REUNIAO}">${horaMin(ms)}</span></div>`;
}

/**
 * A cada segundo: os tempos por atividade (`data-at`, "1:02:03", e `data-at-hm`, "1:02") e as
 * sublinhas da divisão por atividade (só quando o texto muda) dentro de `raiz`.
 */
export function andarAtividades(raiz, timers, agora) {
  for (const t of timers) {
    const marcas = raiz.querySelectorAll(`[data-at^="${t.id}:"], [data-at-hm^="${t.id}:"], [data-divisao="${t.id}"]`);
    if (!marcas.length) continue;
    const { porAtividade } = contasAcumuladas(t, agora);
    for (const el of marcas) {
      if (el.dataset.divisao !== undefined) {
        const d = divisaoDoTimer(t, agora);
        if (el.dataset.chave !== d.chave) {
          el.dataset.chave = d.chave;
          el.innerHTML = d.html;
        }
        continue;
      }
      const hm = el.dataset.atHm !== undefined;
      const ms = porAtividade.get(Number((hm ? el.dataset.atHm : el.dataset.at).split(':')[1])) ?? 0;
      trocarTexto(el, hm ? horaMin(ms) : relogio(ms));
      // o ↺ da linha só com tempo desde o zerar (rodada 19)
      const z = hm ? null : el.parentElement?.querySelector?.('.lz');
      if (z && z.hidden !== ms < 1000) z.hidden = ms < 1000;
    }
  }
}

/**
 * ■ Encerrar, ao lado do play/pause. Sem nada para encerrar (parado, sem lembrete), não aparece;
 * com `fixo`, fica apagado no lugar (onde a fileira de botões não deve pular).
 */
export function botaoEncerrar(timer, classe, fixo = false) {
  const pode = podeEncerrar(timer);
  if (!pode && !fixo) return '';
  // a dica do ■: o que ele faz e o que desfaz
  const dica = pode ? TEXTOS.dicaEncerrar : timer.encerrado ? TEXTOS.dicaEncerrado : TEXTOS.nadaParaEncerrar;
  return `<button class="${classe} enc" data-acao="encerrar" data-timer="${timer.id}" title="${esc(dica)}" aria-label="${esc(TEXTOS.doTimer(TEXTOS.encerrar, timer.nome))}"${pode ? '' : ' disabled'}>${ICONE.encerrar}</button>`;
}

/** Texto embaixo do relógio do timer encerrado (parado). */
export const textoEncerrado = (timer) =>
  !timer.rodando && timer.encerrado ? TEXTOS.textoEncerrado : '';

/** O texto de encerrado, apagado (no lugar do motivo, que vem na cor do timer). */
export function marcaEncerrado(timer) {
  const t = textoEncerrado(timer);
  return t ? `<span class="encerrado">${esc(t)}</span>` : '';
}

/**
 * A marca de ajuste na linha do timer do Painel ("ajuste +30 min", com os motivos na dica), como na
 * visão Cartões: os ajustes de hoje que entram no número (rodada 12). `curta` ("+30 min"): ao lado
 * da etiqueta da reunião ou da situação, onde não cabe o resto.
 */
export function marcaAjusteDaLinha(timer, curta = false) {
  const a = ajusteDoTimer(hojeDesdeZerar(timer));
  return a ? `<em class="mao" title="${esc(a.dica)}">${esc(curta ? a.texto : TEXTOS.comAMao(a.texto))}</em>` : '';
}

/**
 * A etiqueta da linha do timer no Painel (spec 025, US 025.2), juntando como o cartão de antes: a
 * reunião rodando e a situação (rodada 13; com a reunião, só a segunda parte, como o "· esperando
 * você"), as duas quando há as duas; o ajuste de hoje (rodada 12) inteiro quando está sozinho, curto
 * ("+30 min") ao lado delas. Com mais de 18 letras, a segunda parte da situação vira o ícone dela;
 * numa linha só, faltando lugar, a reunião encolhe primeiro e a situação nunca é a cortada (o CSS).
 * Vazia sem nenhuma.
 */
function etiquetaDaLinha(timer, agora) {
  const reu = etiquetaReuniao(timer, agora);
  const sit = etiquetaSituacao(timer, agora, 18);
  const aj = marcaAjusteDaLinha(timer, Boolean(reu || sit));
  return reu || sit || aj ? `<div class="kx">${reu}${sit}${aj}</div>` : '';
}

/**
 * A alça de arrastar (spec 040), na margem da esquerda: só para o mouse e o toque (o teclado e o leitor de
 * tela têm o ⋯ e Alt+↑ e Alt+↓). `tipo`: "timer" ou "grupo".
 */
const alca = (tipo, id) => `<span class="alca" data-alca="${tipo}" data-id="${id}" title="${esc(TEXTOS.arrastarOrdem)}" aria-hidden="true">${icone('alca')}</span>`;

/**
 * A linha de um timer no Painel (spec 025, US 025.2; o `.ln` do mockup da direção A, aqui `.kl`,
 * porque o `.ln` é da linha do tempo), no lugar do cartão. Da esquerda para a direita: o ponto na
 * cor do timer, o nome, uma etiqueta, o vão, o "desde ontem", as ações discretas (⋯, 👥 e ■; o CSS
 * as esconde pela opacidade, com o lugar delas reservado, US 025.8), o tempo (que anda pelo
 * `data-tempo`) e o ▶. A linha é o alvo de selecionar (`data-timer`, `tabindex`), como o cartão
 * era; os botões fazem o que faziam nele. `comAlca` (spec 040): a alça de arrastar, na margem, que não
 * muda o lugar de nada.
 */
export function linhaTimer(timer, agora, selecionado, comAlca = false) {
  const ms = msDoTimer(timer, agora);
  const cls = ['kl', timer.rodando && 'on', selecionado && 'sel', !timer.rodando && ms < 1000 && 'zero'].filter(Boolean).join(' ');
  return (
    `<div class="${cls}" style="${varsDaCor('--c', timer.cor)}" data-timer="${timer.id}" tabindex="0">${comAlca ? alca('timer', timer.id) : ''}` +
    `<i class="pt" aria-hidden="true"></i><span class="nm">${esc(timer.nome)}</span>${etiquetaDaLinha(timer, agora)}<span class="sp"></span>` +
    `${desdeNaLinha(timer, agora)}<span class="acs">${botaoMenuTimer(timer)}${botaoReuniao(timer, 'ka')}${botaoEncerrar(timer, 'ka')}</span>` +
    `<span class="tm mono" data-tempo="${timer.id}"${tituloDoTempo(timer, agora)}>${relogio(ms)}</span>${botaoPlay(timer, 'pl')}</div>`
  );
}

/**
 * O valor atual de um seletor sempre vem como opção marcada (revisão da rodada 21: nunca trocar
 * em silêncio). `ops`: o HTML das opções; `valor`: o valor de agora. Se ele está entre as
 * opções, fica marcado (só ele); se não está (arquivado, fora da lista), entra primeiro, marcado,
 * com `rotuloFora`. Sem valor (nulo, vazio), as opções como vieram.
 */
export function comOAtual(ops, valor, rotuloFora) {
  if (valor === null || valor === undefined || valor === '') return ops;
  const v = esc(String(valor));
  // só o atributo, dentro da tag <option ...>: o texto das opções (escapado, sem "<" nem ">")
  // nunca muda, nem um nome com "selected" (re-revisão da rodada 21)
  const desmarcadas = ops.replace(/(<option\b[^>]*?) selected(?=[\s>])/g, '$1');
  const alvo = `<option value="${v}"`;
  if (desmarcadas.includes(alvo)) return desmarcadas.replace(alvo, `${alvo} selected`);
  return `<option value="${v}" selected>${esc(rotuloFora)}</option>${desmarcadas}`;
}

/**
 * As opções de um seletor de timer, com o "—" primeiro e o `escolhido` marcado. Com nomes repetidos
 * (os modelos da spec 026 criam "Projeto" em cada cliente), os timers vêm dentro do grupo deles
 * (`timer.grupo`).
 */
export function opcoesDosTimers(timers, escolhido) {
  const op = (t) => `<option value="${t.id}">${esc(t.nome)}</option>`;
  let ops = timers.map(op).join('');
  if (new Set(timers.map((t) => t.nome)).size < timers.length) {
    const grupos = new Map();
    for (const t of timers) grupos.set(t.grupo ?? '', [...(grupos.get(t.grupo ?? '') ?? []), t]);
    ops = [...grupos].map(([g, l]) => `<optgroup label="${esc(g)}">${l.map(op).join('')}</optgroup>`).join('');
  }
  return escolhido ? comOAtual(`<option value="">—</option>${ops}`, escolhido, TEXTOS.novoTimer) : `<option value="" selected>—</option>${ops}`;
}

/** O ⋯ de um timer, na linha do Painel e no cartão dos Cartões (rodada 21): Editar e "Mover para…". */
export const botaoMenuTimer = (timer) =>
  `<button class="km" data-acao="menu-timer" data-timer="${timer.id}" title="${esc(TEXTOS.mais)}" aria-label="${esc(TEXTOS.mais)}: ${esc(timer.nome)}" aria-haspopup="menu" aria-expanded="false">${icone('pontos')}</button>`;

/**
 * A chave de um grupo na tela (abrir/fechar, o total do cabeçalho). Cada espaço tem o seu "Sem
 * grupo" (rodada 20): o do primeiro espaço segue "sem", como antes; os outros, "sem-<espaço>".
 */
export const chaveGrupo = (grupo) =>
  grupo.id !== null && grupo.id !== undefined
    ? String(grupo.id)
    : (grupo.espaco_id ?? 1) === 1
      ? 'sem'
      : `sem-${grupo.espaco_id}`;

/**
 * O grupo vazio (spec 025, D37; o `.vz-n` do #vazios do mockup; antes, a linha "Grupo vazio · +
 * Timer"): um botão tracejado "+ Novo timer em <grupo>" logo abaixo do cabeçalho, que abre o "Novo
 * timer" já nesse grupo e no espaço dele. No Painel e nos Cartões.
 */
export const linhaGrupoVazio = (grupo) =>
  `<button type="button" class="bt liso vz-n" data-acao="novo-timer" data-grupo="${grupo.id ?? ''}" data-espaco="${grupo.espaco_id ?? 1}">${icone('mais')}${esc(TEXTOS.novoTimerEm(grupo.nome))}</button>`;

/**
 * Sem timer nenhum (spec 025, D37; o #vazios do mockup), no Painel, nos Cartões e no Foco, na tela
 * toda ou numa aba de espaço sem nada: um bloco no meio da área, com o logo em traço, o título
 * ("Nenhum timer em Pessoal" na aba do `espaco`), uma frase e dois botões: o "+ Novo timer" (na aba,
 * nesse espaço; sem ela, o espaço pré-escolhido do "+ Novo") e o "Ver o tour" (o essencial).
 */
export function semTimerNenhum(espaco = null) {
  const titulo = espaco ? TEXTOS.nenhumTimerEm(espaco.nome) : TEXTOS.nenhumTimerAinda;
  return (
    `<div class="vz">${LOGO_EM_TRACO}<b>${esc(titulo)}</b><p>${esc(TEXTOS.vazioTexto(NOME_APP))}</p><div class="vz-bts">` +
    `<button type="button" class="bt pri" data-acao="novo-timer" data-grupo="" data-espaco="${espaco?.id ?? ''}">${icone('mais')}${esc(TEXTOS.tituloNovoTimer)}</button>` +
    `<button type="button" class="bt liso" data-acao="ver-tour">${esc(TEXTOS.tourRotulo)}</button></div></div>`
  );
}

/**
 * O painel do timer, à direita do Painel, sem timer escolhido (spec 025, D37): o círculo tracejado
 * com o ponto, "Escolha um timer" e para que ele serve, quando os `grupos` da aba têm timer para
 * escolher. Sem timer nenhum (só grupos vazios, ou nenhum grupo), nada: os botões tracejados e o
 * bloco "Nenhum timer ainda" da lista já dizem o que fazer.
 */
export const painelSemSelecao = (grupos) =>
  grupos.some((g) => g.timers.length > 0)
    ? `<div class="vz"><span class="vz-p" aria-hidden="true"><i></i></span><b>${esc(TEXTOS.escolhaUmTimer)}</b><p>${esc(TEXTOS.escolhaUmTimerTexto)}</p></div>`
    : '';

/** Depois de quanto tempo de espera o botão ocupado troca o rótulo (antes disso, só desliga: a ação rápida não pisca). */
export const ESPERA_DO_ROTULO_MS = 150;

/**
 * O botão ocupado (spec 025, D36), o mesmo em todo lugar que chama o app e espera: o `botao` desliga
 * na hora, com `aria-busy`, e, se a espera passar de 150 ms, o rótulo vira o `texto` de espera
 * ("Salvando…") com um spinner de 1em antes (que gira só com movimento: o dialogo.css). A largura de
 * antes fica como mínima, para os vizinhos não pularem. Devolve o "soltar", que põe o rótulo e o
 * estado de antes (no sucesso e no erro; uma vez só; nada com o botão fora da tela). Um botão que já
 * espera fica como está (um segundo clique), e o soltar devolvido não faz nada.
 */
export function ocupar(botao, texto) {
  if (!botao || botao.getAttribute('aria-busy') === 'true') return () => {};
  const antes = { html: botao.innerHTML, desligado: botao.disabled, largura: botao.style.minWidth };
  botao.disabled = true;
  botao.setAttribute('aria-busy', 'true');
  const id = setTimeout(() => {
    if (!botao.isConnected) return;
    botao.style.minWidth = `${botao.offsetWidth}px`;
    botao.innerHTML = `<span class="giro" aria-hidden="true"></span>${esc(texto)}`;
  }, ESPERA_DO_ROTULO_MS);
  let solto = false;
  return () => {
    if (solto) return;
    solto = true;
    clearTimeout(id);
    if (!botao.isConnected) return;
    botao.innerHTML = antes.html;
    botao.disabled = antes.desligado;
    botao.removeAttribute('aria-busy');
    botao.style.minWidth = antes.largura;
  };
}

/**
 * "2 rodando · Pausar tudo" no topo da coluna dos grupos; nada quando tudo está parado. `texto`:
 * o do botão (rodada 20: "Pausar tudo (Pessoal)" na aba de um espaço).
 */
export const barraRodando = (rodando, texto = TEXTOS.pausarTudo, espaco = null) =>
  rodando > 0
    ? `<div class="rd"><span>${esc(TEXTOS.rodando(rodando))}</span><button class="pa" data-acao="pausar-tudo" data-espaco="${espaco ?? ''}">${esc(texto)}</button></div>`
    : '';

/**
 * Cabeçalho do grupo: abre/fecha, ✎ (menos no "Sem grupo") e o total do grupo: a soma dos números
 * dos timers dele (cada um desde o seu zerar), com o tempo real (a união) do mesmo período na dica.
 * `espaco` (o Painel em "Todos", com abas; spec 025): o quadradinho na cor do espaço antes do nome,
 * com o nome do espaço na dica e para o leitor de tela (o cabeçalho de espaço saiu da lista).
 * `comAlca`: a alça de arrastar o grupo (spec 040).
 */
export function cabecalhoGrupo(grupo, agora, aberto, classe = 'gh', espaco = null, comAlca = false) {
  const chave = chaveGrupo(grupo);
  const qd = espaco ? `<i class="qd" style="--e:${cor(espaco.cor)}" role="img" title="${esc(espaco.nome)}" aria-label="${esc(espaco.nome)}"></i>` : '';
  const total = totalDoGrupo(grupo.timers, agora, grupo.real_antes_ms ?? 0);
  const n = grupo.timers.length;
  const links = linksDoGrupo(grupo);
  const selo = links ? esc(links) : aberto ? '' : esc(TEXTOS.nTimers(n));
  // rodada 21: o ⋯ do grupo (Editar, Mover para outro espaço…, Arquivar), menos no "Sem grupo"
  const editar =
    grupo.id === null
      ? ''
      : `<button class="ge" data-acao="menu-grupo" data-grupo="${grupo.id}" title="${esc(TEXTOS.mais)}" aria-label="${esc(TEXTOS.mais)}: ${esc(grupo.nome)}" aria-haspopup="menu" aria-expanded="false">${icone('pontos')}</button>`;
  return `<div class="${classe}">${comAlca ? alca('grupo', grupo.id) : ''}
    <button class="gd" data-acao="dobrar" data-grupo="${chave}" aria-expanded="${aberto}">
      ${setaDeDobrar(aberto)}${qd}<b>${esc(grupo.nome)}</b>${selo ? `<span class="lk">${selo}</span>` : ''}
    </button>${editar}
    <span class="tt mono" data-total-grupo="${chave}" title="${esc(total.dica)}">${esc(total.texto)}</span>
  </div>`;
}

/** A seta de abrir e fechar um grupo (ou a linha do tempo do Painel): para baixo aberta, para o lado fechada. */
export const setaDeDobrar = (aberto) => `<span class="fd" aria-hidden="true">${icone(aberto ? 'seta' : 'setaDir')}</span>`;

/** Seção do grupo na visão Cartões; `cartao(timer)` desenha cada timer, numa grade. */
export function secaoGrupo(grupo, agora, aberto, cartao) {
  const vazio = !grupo.timers.length && grupo.id !== null;
  const grade = !aberto ? '' : vazio ? linhaGrupoVazio(grupo) : `<div class="grid">${grupo.timers.map(cartao).join('')}</div>`;
  return `<section class="grp${aberto ? '' : ' fechado'}">
  ${cabecalhoGrupo(grupo, agora, aberto)}
  ${grade}
</section>`;
}

/**
 * Um grupo no Painel em lista (spec 025, US 025.2): o cabeçalho de hoje (no desenho mais leve do
 * `.gh` do mockup; com o quadradinho do `espaco`, se dado) e uma linha por timer, na ordem do
 * snapshot; fechado, só o cabeçalho; vazio, o "+ Novo timer em <grupo>" (D37). `alcas` (spec 040):
 * quem se arrasta, os `timers` e o `grupo`; o `data-casa` diz ao arrastar que grupo é este.
 */
export function grupoNaLista(grupo, agora, aberto, selecionado = null, espaco = null, alcas = {}) {
  const vazio = !grupo.timers.length && grupo.id !== null;
  const linhas = !aberto ? '' : vazio ? linhaGrupoVazio(grupo) : grupo.timers.map((t) => linhaTimer(t, agora, t.id === selecionado, alcas.timers)).join('');
  return `<section class="grp gl${aberto ? '' : ' fechado'}" data-casa="${grupo.id ?? ''}" data-casa-espaco="${grupo.espaco_id ?? 1}">${cabecalhoGrupo(grupo, agora, aberto, 'gh', espaco, alcas.grupo)}${linhas}</section>`;
}

/**
 * Lado direito: nome, grupo, relógio grande (o número do timer: o acumulado desde o zerar), logo
 * abaixo dele "desde ontem 14:20", o motivo e os controles.
 */
export function relogioFoco(timer, agora, grupo = null) {
  const { hm, s } = relogioGrande(msDoTimer(timer, agora));
  const caminho = grupo && grupo.id !== null ? `<div class="path">${esc(grupo.nome)}</div>` : '';
  // parado: o lembrete ("esperando você", "segundo plano") ou o encerrado
  const motivo = timer.rodando && timer.motivo ? motivoNaTela(timer, agora) : textoLembrete(timer, agora) || marcaEncerrado(timer);
  return `<div class="foco-topo" style="${varsDaCor('--c', timer.cor)}">
  <div class="n"><i></i><span>${esc(timer.nome)}</span></div>
  ${caminho}
</div>
<div class="clk mono" data-relogio="${timer.id}">${hm}<span>:${s}</span></div>
${etiquetaDesde(timer, agora)}
<div class="why">${motivo}</div>
${linhasAtividades(timer, agora)}
${marcaAjuste(timer)}
${controles(timer, agora)}`;
}

/** "contando desde 09:00" embaixo do relógio grande (vazio sem zerar); anda com o relógio (`data-desde`). */
export function etiquetaDesde(timer, agora) {
  return `<div class="desde" data-desde="${timer.id}">${esc(desdeTexto(timer.zerado_em, agora, corteMin))}</div>`;
}

/**
 * O ↺ do timer (painel do timer, Foco e cartões). Com duas ou mais atividades com tempo desde o
 * zerar, ele abre o menu (`itensDoMenuZerar`): a dica diz que abre a escolha, e o botão leva
 * `aria-haspopup="menu"` e `aria-expanded` (a página marca `true` com o menu aberto).
 */
export function botaoZerar(timer, classe = '', agora = Date.now()) {
  const menu = itensDoMenuZerar(timer, atividades, agora).length > 0;
  const cls = classe ? `class="${classe}" ` : '';
  const extra = menu ? ' aria-haspopup="menu" aria-expanded="false"' : '';
  return `<button ${cls}data-acao="zerar" data-timer="${timer.id}" title="${esc(menu ? TEXTOS.dicaZerarMenu : TEXTOS.dicaZerar)}" aria-label="${esc(TEXTOS.zerarTimer(timer.nome))}"${extra}>${icone('zerar')}</button>`;
}

/**
 * O menu do ↺ (rodada 19): os itens de `itensDoMenuZerar`, no estilo do menu do ?. `data-zerar`
 * ("timer" ou "atividade") e `data-atividade` dizem o que zerar.
 */
export const htmlDoMenuZerar = (timer, itens) =>
  `<div class="menu-ajuda menu-zerar" role="menu" aria-label="${esc(TEXTOS.zerarTimer(timer.nome))}">${itens
    .map(
      (it) =>
        `<button type="button" role="menuitem" data-zerar="${it.zerar}" data-timer="${timer.id}"${it.id === undefined ? '' : ` data-atividade="${it.id}"`}>${esc(it.rotulo)}</button>`,
    )
    .join('')}</div>`;

/**
 * ↺ zerar, 👥 reunião, play/pausa grande, ■ encerrar (apagado quando não há o que encerrar) e ✎
 * editar.
 */
export function controles(timer, agora = Date.now()) {
  return `<div class="ctl">
  ${botaoZerar(timer, '', agora)}
  ${botaoReuniao(timer, 'rc')}
  ${botaoPlay(timer, 'big')}
  ${botaoEncerrar(timer, 'ec', true)}
  <button data-acao="editar" data-timer="${timer.id}" title="${TEXTOS.editar}" aria-label="${TEXTOS.editarOTimer}">${icone('lapis')}</button>
</div>`;
}

/**
 * Botões de uma pergunta do núcleo. O primeiro é o destacado. "outro" ("Outro timer…" /
 * "Escolher timer…") abre a lista de timers e "novo" ("+ Novo timer…") abre o "Novo timer" na
 * janela principal: os dois ficam na página, nunca vão ao núcleo como resposta. Na de sessão
 * nova (a faixa da janela principal, opção A), os dois levam o "Sempre que for na pasta"
 * desmarcado (`data-sempre="0"`), como o dock.
 * Os botões ficam numa grade de duas colunas iguais. Com dois, um ao lado do outro; com mais, o
 * destacado ocupa a linha dele, os outros vão aos pares e o que sobrar sozinho ocupa a linha toda
 * (`largo`). O rótulo que não couber corta com reticências e fica inteiro na dica.
 */
export function opcoesDaPergunta(p, classe = '') {
  const n = p.opcoes.length;
  return `<div class="o${classe}">${p.opcoes
    .map(([valor, rotulo], i) => {
      // depois do destacado (o 0), os de índice ímpar começam uma linha: o último deles, sozinho, é largo
      const c = i === 0 ? (n === 2 ? 'y' : 'y largo') : n > 2 && i === n - 1 && i % 2 === 1 ? 'largo' : '';
      const attrs = `${c ? ` class="${c}"` : ''} title="${esc(rotulo)}"`;
      if (p.tipo === 'programa_novo') return botaoDoPrograma(p, valor, rotulo, attrs);
      if (valor === 'outro' || valor === 'novo') {
        const acao = valor === 'outro' ? 'outro' : 'novo-timer';
        const sempre = p.tipo === 'sessao_nova' ? ' data-sempre="0"' : '';
        return `<button${attrs} data-acao="${acao}" data-sessao="${esc(p.sessao_id ?? '')}" data-pergunta="${p.id}"${sempre}>${esc(rotulo)}</button>`;
      }
      return `<button${attrs} data-acao="responder" data-pergunta="${p.id}" data-valor="${esc(valor)}">${esc(rotulo)}</button>`;
    })
    .join('')}</div>`;
}

/**
 * O pedido do "Ligar a um timer" que o dock manda à janela principal (rodada 16: nenhum diálogo
 * abre dentro do dock). `d`: o `dataset` do botão (sessão e, se houver, a pergunta); `aviso`: o
 * aviso de ligada sozinha da sessão (o "Trocar"), para ela aparecer mesmo fora das recentes.
 * Com a pergunta, a lista oferece o "+ Novo timer…"; pelo "Trocar" (a sessão já tem timer), não.
 */
export function pedidoDeLigar(d, aviso = null) {
  const pergunta = d.pergunta !== undefined && d.pergunta !== '' ? Number(d.pergunta) : null;
  return {
    sessao_id: d.sessao,
    pergunta_id: pergunta,
    nome: aviso?.sessao_nome ?? null,
    cwd: aviso?.cwd ?? null,
    timer_id: aviso?.timer_id ?? null,
    com_novo: pergunta !== null,
    // o "Sempre que for na pasta" da pergunta de sessão nova (rodada 27)
    ...sempreDoBotao(d),
  };
}

/**
 * O "Sempre que for na pasta" que um botão da pergunta de sessão nova leva (`data-sempre` e
 * `data-pasta`): `{ sempre, pasta }`; fora dela, os dois nulos (como antes).
 */
export function sempreDoBotao(d) {
  if (d?.sempre !== '1' && d?.sempre !== '0') return { sempre: null, pasta: null };
  const sempre = d.sempre === '1';
  return { sempre, pasta: sempre && d.pasta ? d.pasta : null };
}

/**
 * Texto de uma pergunta do núcleo (a faixa da janela principal). A de sessão nova mostra a pasta
 * numa linha dela, cortada com reticências se não couber, e o caminho inteiro na dica (o Chat não
 * tem pasta).
 */
export function textoDaPergunta(p) {
  // spec 016: "Programa novo · Blender", na linha da pasta
  if (p.tipo === 'programa_novo') {
    const prog = p.programa ?? {};
    const sobre = `${prog.tipo === 'site' ? TEXTOS.siteNovo : TEXTOS.programaNovo} · ${prog.nome || prog.valor || ''}`;
    return `<div class="ask-t">${esc(p.texto)}</div><div class="ask-pasta" title="${esc(sobre)}">${esc(sobre)}</div>`;
  }
  if (p.tipo === 'sessao_nova') {
    const pasta = p.pasta ? `<div class="ask-pasta" title="${esc(p.pasta)}">${esc(p.pasta_curta || p.pasta)}</div>` : '';
    return `<div class="ask-t">${esc(TEXTOS.sessaoNovaPergunta)}</div>${pasta}`;
  }
  return `<div class="ask-t">${esc(p.texto)}</div>`;
}

/**
 * A pergunta na faixa da janela principal, numa linha (spec 025, o `.perg` do mockup): o sino no
 * coral num quadrado no começo, o texto e a pasta (como hoje) e, à direita, os botões. Vale para
 * toda pergunta da faixa. `depois`: quantas mais esperam na fila ("+1 pergunta depois desta", junto
 * do texto).
 */
export function htmlDaFaixaDaPergunta(p, depois = 0) {
  const mais = depois ? `<small class="pg-mais">${TEXTOS.perguntasDepois(depois)}</small>` : '';
  return `<span class="pg-sino" aria-hidden="true">${icone('sino')}</span><div class="pg-txt">${textoDaPergunta(p)}${mais}</div>${opcoesDaPergunta(p)}`;
}

/**
 * Spec 025 (US 025.7): o que a faixa da pergunta faz quando o HTML muda. `'sai'`: a pergunta
 * respondida era a única e some com fade (só com movimento permitido); `'troca'`: o desenho novo
 * entra na hora (a pergunta seguinte, ou sem movimento).
 */
export const saidaDaPergunta = (antes, depois, comMovimento) => (comMovimento && antes && !depois ? 'sai' : 'troca');

/**
 * Para onde vai o foco do teclado quando a pergunta que o tinha muda (`acao`: o `saidaDaPergunta`;
 * `depois`: o HTML novo). Só a pergunta que entra na hora recebe o foco (`botaoDaMesmaResposta` diz
 * se num botão ou na faixa); a que sai com
 * fade (ou some sem ela) manda o foco ao botão das telas (nos Ajustes, onde ele está escondido, ao
 * Voltar), nunca à que está saindo nem ao body.
 */
export const destinoDoFocoDaPergunta = (acao, depois, nosAjustes = false) =>
  acao === 'troca' && depois ? 'pergunta' : nosAjustes ? 'voltar' : 'telas';

/**
 * O botão da faixa da pergunta que fica com o foco do teclado quando ela se refaz (D52): o da mesma
 * pergunta com a mesma resposta (`antes` e os `botoes` novos: o `dataset` de cada um). Nenhum, se a
 * pergunta mudou ou a resposta saiu: o foco vai para a faixa, e um Enter já a caminho não responde
 * no lugar de quem ia escolher. Devolve o índice, ou -1.
 */
export const botaoDaMesmaResposta = (antes, botoes) =>
  antes?.pergunta === undefined ? -1 : botoes.findIndex((b) => ['pergunta', 'acao', 'valor'].every((k) => b[k] === antes[k]));

// ---- a pergunta de sessão nova no dock (rodada 27, opção A) ----

/**
 * O "Sempre que for na pasta" de cada pergunta (pelo id): `{ sempre, pasta }`. Fica na página,
 * porque o dock se redesenha a cada estado; a caixa começa desmarcada e a pasta, na de agora.
 */
const escolhas = new Map();

/**
 * A escolha de agora da pergunta: `{ sempre, pasta }` (`pasta`: o item da lista escolhido, ou
 * nulo sem lista). Uma pasta que saiu da lista volta para a de agora.
 */
export function escolhaDaPergunta(p) {
  const e = escolhas.get(p.id) ?? { sempre: false, pasta: null };
  const pastas = p.pastas ?? [];
  const pasta = pastas.find((x) => x.pasta === e.pasta) ?? pastas.find((x) => x.agora) ?? pastas[pastas.length - 1] ?? null;
  return { sempre: Boolean(e.sempre && pasta), pasta };
}

/**
 * Trata a mudança da caixa (`data-pg-sempre`) ou da pasta (`data-pg-pasta`) de uma pergunta:
 * guarda a escolha e devolve se era dela (quem chama redesenha). Ao marcar a caixa, a pasta que
 * estava escolhida (`data-pasta` da caixa) fica fixa: ela não pula com a pasta de agora, que
 * muda a cada evento do hook.
 */
export function mudarEscolha(alvo) {
  const id = Number(alvo?.dataset?.pergunta);
  if (!Number.isFinite(id) || (alvo.dataset.pgSempre === undefined && alvo.dataset.pgPasta === undefined)) return false;
  const e = { sempre: false, pasta: null, ...escolhas.get(id) };
  if (alvo.dataset.pgSempre !== undefined) {
    e.sempre = Boolean(alvo.checked);
    if (e.sempre && !e.pasta && alvo.dataset.pasta) e.pasta = alvo.dataset.pasta;
  } else if (alvo.checked) e.pasta = alvo.value;
  escolhas.set(id, e);
  return true;
}

/** Esquece as escolhas das perguntas que já saíram (`ids`: as de agora). */
export function esquecerEscolhas(ids) {
  for (const id of escolhas.keys()) if (!ids.includes(id)) escolhas.delete(id);
}

/** "onde começou · onde está agora": as marcas de uma pasta da lista. */
const marcasDaPasta = (x) =>
  [x.comecou ? TEXTOS.ondeComecou : null, x.agora ? TEXTOS.ondeEstaAgora : null].filter(Boolean).join(' · ');

/**
 * A pergunta "Em qual timer contar?" de uma sessão nova (opção A, aprovada em 21/11): em cima,
 * pequeno, "Sessão nova do Claude"; embaixo, maior, a pergunta; um bloco com as linhas Sessão (o
 * nome em destaque), Aberta em (a origem) e Pasta (a de agora, curta, com o caminho inteiro na
 * dica; o Chat não tem). Os botões: o principal ("Contar em X" com "só esta sessão", ou
 * "Escolher o timer…" sem sugestão), "Outro timer…" (só com sugestão), "+ Novo timer…" e o "Não
 * contar" discreto. Entre as linhas e os botões (spec 011, D28; o Chat não tem): a caixa "Sempre
 * que for na pasta", desmarcada, e, marcada, a lista das pastas da sessão (da onde começou até a de
 * agora), para a pessoa decidir a regra antes de escolher o timer. Com a caixa marcada, o principal
 * responde `ligar:<t>:pasta:<caminho>` e os outros levam a pasta.
 */
export function perguntaSessaoNova(p) {
  const { sempre, pasta } = escolhaDaPergunta(p);
  const pastas = p.pastas ?? [];
  // o nome que o dock expandido corta (uma linha, spec 039) fica inteiro na dica
  const nome = p.sessao_nome ? `<span title="${esc(p.sessao_nome)}">${esc(p.sessao_nome)}</span>` : `<i>${esc(TEXTOS.semNomeAinda)}</i>`;
  const origem = TEXTOS.origemDaSessao(p.origem);
  const linhas = [
    `<div class="sn-l"><dt>${esc(TEXTOS.rotuloSessao)}</dt><dd class="sn-nome">${nome}</dd></div>`,
    origem ? `<div class="sn-l"><dt>${esc(TEXTOS.rotuloVemDe)}</dt><dd>${esc(origem)}</dd></div>` : '',
    p.pasta
      ? `<div class="sn-l"><dt>${esc(TEXTOS.rotuloPasta)}</dt><dd class="sn-pasta mono" title="${esc(p.pasta)}">${esc(p.pasta_curta || p.pasta)}</dd></div>`
      : '',
  ].join('');
  // o que os botões levam do "Sempre que for na pasta" (só com a lista)
  const leva = pastas.length ? ` data-sempre="${sempre ? 1 : 0}"${sempre ? ` data-pasta="${esc(pasta.pasta)}"` : ''}` : '';
  const sessao = esc(p.sessao_id ?? '');
  const botao = (valor, rotulo, classe = '', sub = '') => {
    const c = classe ? ` class="${classe}"` : '';
    const corpo = sub ? `<span class="sn-bt">${esc(rotulo)}</span><small>${esc(sub)}</small>` : esc(rotulo);
    const dica = ` title="${esc(sub ? `${rotulo} · ${sub}` : rotulo)}"`;
    if (valor === 'outro' || valor === 'novo') {
      const acao = valor === 'outro' ? 'outro' : 'novo-timer';
      return `<button${c}${dica} data-acao="${acao}" data-sessao="${sessao}" data-pergunta="${p.id}"${leva}>${corpo}</button>`;
    }
    const v = sempre && valor.startsWith('ligar:') ? `${valor}:pasta:${pasta.pasta}` : valor;
    return `<button${c}${dica} data-acao="responder" data-pergunta="${p.id}" data-valor="${esc(v)}">${corpo}</button>`;
  };
  const [principal, ...resto] = p.opcoes;
  const ligar = principal?.[0]?.startsWith('ligar:');
  const meio = resto.filter(([v]) => v !== 'nao');
  const nao = resto.find(([v]) => v === 'nao');
  const botoes =
    (principal ? botao(principal[0], principal[1], 'y largo sn-principal', ligar ? (sempre ? TEXTOS.estaEProximas : TEXTOS.soEstaSessao) : '') : '') +
    meio.map(([v, r], i) => botao(v, r, meio.length === 1 || (meio.length % 2 === 1 && i === meio.length - 1) ? 'largo' : '')).join('') +
    (nao ? botao(nao[0], nao[1], 'largo sn-nao') : '');
  const lista = sempre
    ? `<div class="sn-pastas" role="radiogroup" aria-label="${esc(TEXTOS.pastasDaRegra)}">${pastas
        .map(
          (x) =>
            `<label class="sn-pi"><input type="radio" name="sn-pasta-${p.id}" value="${esc(x.pasta)}" data-pg-pasta data-pergunta="${p.id}"${x.pasta === pasta.pasta ? ' checked' : ''}><span class="mono" title="${esc(x.pasta)}">${esc(x.curta || x.pasta)}</span>${marcasDaPasta(x) ? `<small>${esc(marcasDaPasta(x))}</small>` : ''}</label>`,
        )
        .join('')}</div>`
    : '';
  // 0.6.1: a pasta escolhida tem vários projetos (a regra pega todos): o aviso diz para abrir o
  // claude dentro do projeto; sem ele, a pasta de cima avisa como antes
  const varios = sempre && Boolean(pastas.find((x) => x.pasta === pasta.pasta)?.varios);
  const deCima = !varios && sempre && pastas.length > 1 && pasta.pasta === pastas[0].pasta;
  const aviso = varios ? TEXTOS.avisoVariosProjetos : deCima ? TEXTOS.ajudaPastaDeCima : '';
  const sempreNaPasta = pastas.length
    ? `<div class="sn-sempre" data-tauri-drag-region="false">
<label class="sn-caixa" title="${esc(TEXTOS.ajudaSempreNaPasta)}"><input type="checkbox" data-pg-sempre data-pergunta="${p.id}" data-pasta="${esc(pasta.pasta)}"${sempre ? ' checked' : ''}><span>${esc(TEXTOS.sempreQueForNaPasta)}</span></label>${lista}
<small class="sn-ajuda">${esc(TEXTOS.ajudaSempreNaPasta)}${aviso ? ` <b>${esc(aviso)}</b>` : ''}</small></div>`
    : // a pasta do usuário (ou o home de uma distro) não vira regra: o dock diz como separar
      p.pasta_larga
      ? `<div class="sn-sempre" data-tauri-drag-region="false"><small class="sn-ajuda"><b>${esc(TEXTOS.avisoPastaLarga)}</b></small></div>`
      : '';
  return `<div class="sn-sobre">${esc(TEXTOS.sessaoNovaSobre)}</div><div class="sn-titulo">${esc(TEXTOS.emQualTimer)}</div><dl class="sn-info">${linhas}</dl>${sempreNaPasta}<div class="o sn-o">${botoes}</div>`;
}

// ---- a pergunta da conta nova no dock (rodada 28, opção B) ----

/**
 * "De qual espaço é esta conta?" (rodada 28): em cima, pequeno, "Conta nova do Claude"; o título;
 * as linhas "Aberta em" (a origem do evento) e "Pasta" (a pasta curta; no Chat, não aparece), para
 * ajudar a reconhecer a conta; um botão por espaço, com a cor dele, e o "Depois", discreto.
 * O cartão é o da sessão nova (`sn`), com a mesma grade de botões.
 */
export function perguntaContaNova(p) {
  const origem = TEXTOS.origemDaSessao(p.origem);
  // 0.6.1: qual é a conta ("Nome · ni•••@dominio · Pro"; sem o rótulo, "Conta ·1a2b")
  const conta = p.conta_rotulo || (p.conta_curta ? TEXTOS.contaCurta(p.conta_curta) : '');
  const linhas = [
    conta ? `<div class="sn-l"><dt>${esc(TEXTOS.rotuloConta)}</dt><dd class="sn-nome" title="${esc(conta)}">${esc(conta)}</dd></div>` : '',
    origem ? `<div class="sn-l"><dt>${esc(TEXTOS.rotuloVemDe)}</dt><dd>${esc(origem)}</dd></div>` : '',
    p.pasta
      ? `<div class="sn-l"><dt>${esc(TEXTOS.rotuloPasta)}</dt><dd class="sn-pasta mono" title="${esc(p.pasta)}">${esc(p.pasta_curta || p.pasta)}</dd></div>`
      : '',
  ].join('');
  const espacos = p.opcoes.map((o, i) => [o, p.cores?.[i] ?? null]).filter(([[v]]) => !v.endsWith(':depois'));
  const depois = p.opcoes.find(([v]) => v.endsWith(':depois'));
  const botao = ([valor, rotulo], c, classe) =>
    `<button class="${classe}" title="${esc(rotulo)}"${c ? ` style="--c:${cor(c)}"` : ''} data-acao="responder" data-pergunta="${p.id}" data-valor="${esc(valor)}">${c ? '<i></i>' : ''}<span>${esc(rotulo)}</span></button>`;
  const botoes =
    espacos.map(([o, c], i) => botao(o, c, `cn-esp${espacos.length % 2 === 1 && i === espacos.length - 1 ? ' largo' : ''}`)).join('') +
    (depois ? botao(depois, null, 'largo sn-nao') : '');
  return `<div class="sn-sobre">${esc(TEXTOS.contaNovaSobre)}</div><div class="sn-titulo">${esc(TEXTOS.contaNovaTitulo)}</div>${linhas ? `<dl class="sn-info">${linhas}</dl>` : ''}<div class="o sn-o">${botoes}</div>`;
}

// ---- o programa ou o site novo (spec 016, opção 2A) ----

/**
 * O programa ou o site que um botão leva (`data-tipo`, `data-valor` e `data-nome`): a linha "agora"
 * do dock e os botões da pergunta do programa novo.
 */
export const programaDoBotao = (d) => ({ tipo: d.tipo, valor: d.valor, nome: d.nome || d.valor });

/** Os atributos do programa ou do site num botão (o que o `programaDoBotao` lê). */
const atributosDoPrograma = (prog) => ` data-tipo="${esc(prog.tipo)}" data-valor="${esc(prog.valor)}" data-nome="${esc(prog.nome || prog.valor)}"`;

/**
 * Um botão da pergunta do programa novo (`attrs`: a classe e a dica). "Escolher o timer…" e "+ Novo
 * timer…" abrem a lista de timers e o "Novo timer" na janela principal, pelo caminho do "Outro
 * timer…" da sessão; "Não contar este programa" responde e mostra a faixa (`naoContarDaPergunta`);
 * o "Agora não" responde direto.
 */
function botaoDoPrograma(p, valor, rotulo, attrs) {
  const acao = { escolher: 'ligar-programa', novo: 'novo-timer-programa', nao_contar: 'nao-contar' }[valor];
  if (!acao) return `<button${attrs} data-acao="responder" data-pergunta="${p.id}" data-valor="${esc(valor)}">${esc(rotulo)}</button>`;
  return `<button${attrs} data-acao="${acao}" data-pergunta="${p.id}"${atributosDoPrograma(p.programa ?? {})}>${esc(rotulo)}</button>`;
}

/**
 * "Em qual timer contar?" do programa ou do site novo (spec 016, 2A): o cartão da sessão nova, com
 * "Programa novo" (ou "Site novo") em cima, a linha "Programa: Blender (blender.exe)" ou "Site:
 * youtube.com" e, no site, "Aberto no: Microsoft Edge"; "Escolher o timer…" destacado e largo,
 * "+ Novo timer…" e "Agora não" lado a lado e o "Não contar este…" discreto, embaixo.
 */
export function perguntaProgramaNovo(p) {
  const prog = p.programa ?? {};
  const site = prog.tipo === 'site';
  const nome = prog.nome || prog.valor || '';
  const linha = (rotulo, dd) => `<div class="sn-l"><dt>${esc(rotulo)}</dt>${dd}</div>`;
  const linhas = site
    ? linha(TEXTOS.rotuloSite, `<dd class="sn-nome" title="${esc(prog.valor)}">${esc(prog.valor)}</dd>`) +
      (prog.navegador ? linha(TEXTOS.rotuloAbertoNo, `<dd>${esc(prog.navegador)}</dd>`) : '')
    : linha(TEXTOS.rotuloPrograma, `<dd class="sn-nome" title="${esc(`${nome} (${prog.valor}.exe)`)}">${esc(nome)} <span class="mu">(${esc(prog.valor)}.exe)</span></dd>`);
  const classe = { escolher: 'y largo sn-principal', nao_contar: 'largo sn-nao' };
  const botoes = p.opcoes.map(([v, r]) => botaoDoPrograma(p, v, r, `${classe[v] ? ` class="${classe[v]}"` : ''} title="${esc(r)}"`)).join('');
  return `<div class="sn-sobre">${esc(site ? TEXTOS.siteNovo : TEXTOS.programaNovo)}</div><div class="sn-titulo">${esc(TEXTOS.emQualTimer)}</div><dl class="sn-info">${linhas}</dl><div class="o sn-o">${botoes}</div>`;
}

/**
 * O "Não contar este programa" (spec 016): responde `nao_contar` (o núcleo põe o programa ou o site
 * no "Nunca contar") e mostra a `faixa` "Blender nunca conta." com o "Desfazer", que o tira de lá.
 * `agir`: o chamar de quem pediu, que mostra o erro e devolve nulo.
 */
export async function naoContarDaPergunta(d, agir, faixa) {
  const prog = programaDoBotao(d);
  const r = await agir('responder', { pergunta_id: Number(d.pergunta), valor: 'nao_contar' });
  if (r === null) return;
  faixa(TEXTOS.nuncaConta(prog.nome), TEXTOS.desfazer, () => chamar('nunca_contar', { ...prog, nunca: false }), 10_000);
}

/**
 * A linha "agora" do dock expandido (spec 016, 1A) e do topo da janela principal (24/12): o programa ou o site em foco que não conta
 * (`snap.foco_agora`; nulo, nada), com o ícone do tipo, "agora: Blender · não conta" e o botão
 * "Ligar", que abre a lista de timers na janela principal.
 */
export function linhaDoAgora(foco) {
  if (!foco?.valor) return '';
  const nome = foco.nome || foco.valor;
  const dica = `${TEXTOS.agoraFoco}: ${nome} · ${TEXTOS.naoConta}`;
  // o ícone genérico do tipo (o do programa não vem no snapshot): a janela, ou o link do site. O
  // nome comprido corta com reticências; o "não conta" e o "Ligar" ficam
  const ehSite = foco.tipo === 'site';
  return `<div class="dx-agora" title="${esc(dica)}">${icone(ehSite ? 'link' : 'abrir')}<span class="dx-agora-t"><span>${TEXTOS.agoraFoco}:</span><b>${esc(nome)}</b><span>· ${TEXTOS.naoConta}</span></span><button type="button" class="dx-agora-bt" data-acao="ligar-programa"${atributosDoPrograma({ ...foco, nome })} aria-label="${esc(TEXTOS.ligarProgramaA(nome))}">${TEXTOS.ligar}</button></div>`;
}

/**
 * O pedido do "Ligar a um timer" de um programa ou de um site (spec 016) que o dock manda à janela
 * principal: o mesmo da sessão (`pedir_ligar_sessao`), sem a sessão e com o programa. A lista
 * sempre oferece o "+ Novo timer…".
 */
export function pedidoDoPrograma(d) {
  const pergunta = d.pergunta !== undefined && d.pergunta !== '' ? Number(d.pergunta) : null;
  return { sessao_id: '', pergunta_id: pergunta, nome: null, cwd: null, timer_id: null, com_novo: true, programa: programaDoBotao(d) };
}

/** As perguntas que usam o cartão grande (`sn`) no dock: a sessão nova, a conta nova e o programa novo. */
export const perguntaGrande = (p) => p?.tipo === 'sessao_nova' || p?.tipo === 'conta_nova' || p?.tipo === 'programa_novo';

/**
 * Uma pergunta inteira no dock: a de sessão nova pelo desenho novo (rodada 27) e a da conta nova
 * (rodada 28); as outras, o texto e os botões de sempre.
 */
export const htmlDaPergunta = (p) =>
  p.tipo === 'sessao_nova'
    ? perguntaSessaoNova(p)
    : p.tipo === 'conta_nova'
      ? perguntaContaNova(p)
      : p.tipo === 'programa_novo'
        ? perguntaProgramaNovo(p)
        : `${textoDaPergunta(p)}${opcoesDaPergunta(p)}`;

/** O estado de uma sessão na tela ("trabalhando", "esperando você", "parada"). */
export const estadoDaSessao = (estado) => TEXTOS.estadoSessao(estado);

/**
 * O que o cabeçalho do grupo mostra dos links dele: "projeto: INV - Inovação · P146 · card padrão: I7"
 * (cada link com o nome dado a ele, ou só o código); vazio sem links.
 */
export function linksDoGrupo(grupo) {
  const partes = [];
  if (grupo?.link_projeto) partes.push(TEXTOS.linkProjeto(rotuloDoDestino(grupo.link_projeto, grupo.link_projeto_nome)));
  if (grupo?.card_padrao) partes.push(TEXTOS.linkCardPadrao(rotuloDoDestino(grupo.card_padrao, grupo.card_padrao_nome)));
  return partes.join(' · ');
}

/**
 * Para onde vão as horas de um timer sem card próprio: o card padrão do grupo ou, sem ele, o
 * projeto do grupo (hora geral do projeto, seção 9). O nome vem do grupo: o do card padrão, o do
 * projeto ou, sem nenhum, o nome do grupo. `{ tipo: 'card' | 'projeto', rotulo }` ou nulo.
 */
export function destinoDoGrupo(grupo) {
  if (!grupo) return null;
  const nome = (n) => String(n ?? '').trim();
  if (grupo.card_padrao) {
    const n = nome(grupo.card_padrao_nome) || nome(grupo.link_projeto_nome) || nome(grupo.nome);
    return { tipo: 'card', rotulo: rotuloDoDestino(grupo.card_padrao, n) };
  }
  if (grupo.link_projeto) {
    const n = nome(grupo.link_projeto_nome) || nome(grupo.nome);
    return { tipo: 'projeto', rotulo: rotuloDoDestino(grupo.link_projeto, n) };
  }
  return null;
}

/** Texto do destino: o card do timer, o card padrão ou o projeto do grupo, ou nenhum. */
export function textoDoCard(timer, grupo) {
  if (timer.link_card) return { texto: TEXTOS.cardDoTimer(rotuloDoDestino(timer.link_card, timer.link_card_nome)), herdado: false };
  const g = destinoDoGrupo(grupo);
  if (g) return { texto: g.tipo === 'card' ? TEXTOS.cardPadraoDoGrupo(g.rotulo) : TEXTOS.projetoDoGrupo(g.rotulo), herdado: true };
  return { texto: TEXTOS.semCard, herdado: true };
}

/** Se o timer tem para onde mandar as horas: o card dele ou o destino do grupo (spec 011, D22). */
export const temCard = (timer, grupo) => Boolean(timer.link_card || destinoDoGrupo(grupo));

/**
 * "Onde estas horas vão": o card do timer (ou o padrão do grupo) e as sessões ligadas. O título e a
 * linha do card só com card (spec 011, D22): sem card, quem quiser define pelo ✎, que tem o campo.
 * As sessões e o "+ Ligar uma sessão" ficam sempre.
 */
export function destino(timer, grupo) {
  const c = textoDoCard(timer, grupo);
  const acao = timer.link_card ? TEXTOS.trocarCard : TEXTOS.usarOutroCard;
  const card = temCard(timer, grupo)
    ? `<h5>${TEXTOS.ondeAsHorasVao}</h5>
  <div class="l${c.herdado ? ' inh' : ''}"><span class="sn">${esc(c.texto)}</span>
  <button class="em" data-acao="editar" data-timer="${timer.id}">${acao}</button></div>`
    : '';
  const sessoes = timer.sessoes
    .map(
      (s) => `<div class="l s"><span class="sn" title="${esc(s.cwd)}">${esc(s.nome)}</span><em>${esc(estadoDaSessao(s.estado))}</em>
  <button class="x" data-acao="editar-sessao" data-sessao="${esc(s.id)}" data-timer="${timer.id}" title="${TEXTOS.verMudarSessao}" aria-label="${esc(TEXTOS.verMudar(s.nome))}">${icone('lapis')}</button>
  <button class="x" data-acao="desligar" data-sessao="${esc(s.id)}" title="${TEXTOS.desligarSessao}" aria-label="${esc(TEXTOS.desligar(s.nome))}">${icone('x')}</button></div>`,
    )
    .join('');
  return `<div class="dest">
  ${card}
  ${sessoes ? `<h5 class="h5-ses">${TEXTOS.sessoesLigadas}</h5>${sessoes}` : ''}
  <button class="l add" data-acao="ligar-sessao" data-timer="${timer.id}">${TEXTOS.ligarSessaoMais}</button>
</div>`;
}
