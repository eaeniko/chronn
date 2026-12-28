// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// "O que já passou" (spec 026, US 026.1): o tempo estimado do histórico do Claude Code, no primeiro
// uso (o passo 5) e em Ajustes → Conexões. O núcleo lê e conta; a página mostra os números e manda só
// a pasta e o timer de cada escolha. O que vem fica à parte: nenhum total do app o soma.
import { chamar } from './api.js';
import { esc, comSaibaMais, opcoesDosTimers } from './componentes.js';
import { abrirDialogo, faixa, textoDoErro } from './editar.js';
import { curto, dataDoBackup } from './formato.js';
import { NOME_APP } from './nome.js';
import { TEXTOS } from './textos.js';

const M = 60_000;
const H = 60 * M;
const minutos = (ms) => Math.floor(ms / M) * M;

/** Quantas pastas aparecem antes do "Ver as outras". */
const PASTAS_A_VISTA = 12;
/** Uma leitura mais rápida que isto não mostra o "Procurando…" (sem piscar uma tela). */
const SEM_PISCAR_MS = 400;

/** "≈ 49h" a partir de 10 h; abaixo, com os minutos ("≈ 9h 41min"). */
export const maisOuMenos = (ms) => (ms >= 10 * H ? TEXTOS.puPassadoHoras(Math.round(ms / H)) : `≈ ${curto(ms)}`);

/** As linhas do quadro: as pastas que já têm timer primeiro, cada parte com a de mais tempo antes. */
export function linhasDoPassado(lido) {
  const l = lido.pastas.map((p) => ({ ...p, traz: null }));
  return [...l.filter((x) => x.timer_id), ...l.filter((x) => !x.timer_id)];
}

/** O que a página manda: a pasta e o timer das linhas com timer, na ordem delas. */
export const escolhasDoPassado = (linhas) => linhas.filter((l) => l.timer_id).map((l) => ({ pasta: l.pasta, timer_id: l.timer_id }));

/** Põe em cada linha com timer quanto ela traz (a conta do núcleo vem na ordem das escolhas). */
export function porAConta(linhas, conta) {
  let i = 0;
  for (const l of linhas) l.traz = l.timer_id ? (conta.linhas[i++] ?? 0) : null;
}

/** A soma do que as linhas mostram (em minutos inteiros, para bater com elas). */
export const totalDasLinhas = (linhas) => linhas.reduce((n, l) => n + minutos(l.traz ?? 0), 0);

/** "Trazer 43h 25min"; sem nada para trazer, só "Trazer". */
export const rotuloDeTrazer = (total) => (total > 0 ? TEXTOS.puTrazerTempo(curto(total)) : TEXTOS.puTrazer);

/** Quantas linhas ficam à vista: todas as com timer entram; uma só não fica atrás do botão. */
function aVista(linhas, todas) {
  const n = Math.max(PASTAS_A_VISTA, linhas.filter((l) => l.naSoma ?? l.timer_id).length);
  return todas || linhas.length <= n + 1 ? linhas.length : n;
}

/** Uma pasta: o nome (o caminho na dica), o tempo que ela traz e o seletor de timer. */
function linhaDaPasta(l, i, timers) {
  const nadaATrazer = l.timer_id && l.traz !== null && l.traz < M;
  // o tempo da pasta já veio, e para outro timer (ou nenhum está escolhido): para qual
  const foi = l.trazido && l.trazido.timer_id !== l.timer_id && (nadaATrazer || !l.timer_id) ? esc(TEXTOS.puPassadoJaVeio(l.trazido.nome)) : '';
  const tempo = foi
    ? `<small class="pu-recente-uso" title="${foi}">${foi}</small>`
    : nadaATrazer
      ? `<small class="pu-recente-uso">${esc(TEXTOS.puPassadoJaTem)}</small>`
      : `<small class="pu-recente-uso mono">${curto(l.traz ?? l.ms)}</small>`;
  return `<li class="pu-recente">
  <span class="pu-recente-nome" title="${esc(l.pasta)}">${esc(l.nome)}</span>
  ${tempo}
  <select data-passado="${i}" aria-label="${esc(TEXTOS.puTimerDe(l.nome))}">${opcoesDosTimers(timers, l.timer_id)}</select>
</li>`;
}

/** O quadro do tempo de antes. */
export function corpoDoPassado(lido, linhas, timers, todas = false) {
  const n = aVista(linhas, todas);
  return `<p class="dlg-p">${esc(TEXTOS.puPassadoAchei(lido.dias))}</p>
<p class="pu-soma"><b class="pu-total mono">${maisOuMenos(lido.total_ms)}</b><span>${esc(TEXTOS.puPassadoSomando(lido.pastas.length, Math.min(lido.janela, 30)))}</span></p>
${linhas.some((l) => l.timer_id) ? '' : `<p class="pu-sub">${esc(TEXTOS.puPassadoEscolha)}</p>\n`}<ul class="pu-recentes">${linhas.slice(0, n).map((l, i) => linhaDaPasta(l, i, timers)).join('')}</ul>
${n < linhas.length ? `<div class="aj-bts"><button type="button" class="bt mini" data-pu="todas">${esc(TEXTOS.puPassadoOutras(linhas.length - n))}</button></div>` : ''}
<p class="pu-nao-achou">${esc(TEXTOS.puPassadoNota(NOME_APP))}</p>`;
}

/** Enquanto o núcleo lê o histórico. */
export const corpoProcurando = () => `<p class="dlg-p pu-procurando" role="status"><span class="giro" aria-hidden="true"></span>${esc(TEXTOS.puPassadoProcurando)}</p>
<p class="pu-nao-achou">${esc(TEXTOS.puPassadoDemora(NOME_APP))}</p>`;

const depoisDe = (ms) => new Promise((k) => setTimeout(k, ms, null));

/**
 * Lê o histórico e abre o quadro. `aoSair()`: "Agora não", ou nada achado no primeiro uso.
 * `aoTrazer(total)`: depois de gravar. `aoNaoAchar()`: nada achado (o padrão é o `aoSair`).
 */
export async function abrirPassado({ titulo, timers, cancelar = TEXTOS.agoraNao, aoSair = null, aoTrazer, aoNaoAchar = aoSair }) {
  const leitura = chamar('passado_ler').then(
    (lido) => ({ lido }),
    (erro) => (console.error('worktimer: passado_ler', erro), { erro }),
  );
  const rapida = await Promise.race([leitura, depoisDe(SEM_PISCAR_MS)]);
  if (rapida && !rapida.lido?.pastas.length) return aoNaoAchar?.(rapida.erro);

  let linhas = [];
  let todas = false;
  let vez = 0;
  const dialogo = abrirDialogo({
    titulo,
    classe: 'pu largo',
    corpo: `<div class="pu-pastas-passo">${corpoProcurando()}</div>`,
    enviar: TEXTOS.puTrazer,
    aguardando: TEXTOS.puTrazendo,
    cancelar,
    aoCancelar: aoSair,
    aoFechar: () => chamar('passado_parar').catch((e) => console.error('worktimer: passado_parar', e)),
    async aoEnviar() {
      const total = totalDasLinhas(linhas);
      await chamar('passado_trazer', { escolhas: escolhasDoPassado(linhas) });
      await aoTrazer?.(total);
    },
    async aoMontar(form) {
      const caixa = form.querySelector('.pu-pastas-passo');
      const bt = form.querySelector('[type="submit"]');
      bt.disabled = true;
      const { lido, erro } = await leitura;
      if (!form.isConnected) return;
      if (!lido?.pastas.length) {
        dialogo.fechar();
        return aoNaoAchar?.(erro);
      }
      linhas = linhasDoPassado(lido);
      // as que entram na soma ao abrir ficam à vista mesmo se a pessoa tirar o timer delas
      for (const l of linhas) l.naSoma = Boolean(l.timer_id);
      const desenhar = () => (caixa.innerHTML = corpoDoPassado(lido, linhas, timers, todas));
      const contar = async () => {
        const minha = (vez += 1);
        bt.disabled = true;
        try {
          const conta = await chamar('passado_conta', { escolhas: escolhasDoPassado(linhas) });
          if (minha !== vez || !form.isConnected) return;
          porAConta(linhas, conta);
          dialogo.mostrarErro('');
        } catch (e) {
          if (minha !== vez || !form.isConnected) return;
          porAConta(linhas, { linhas: [] });
          dialogo.mostrarErro(textoDoErro(e));
        }
        desenhar();
        const total = totalDasLinhas(linhas);
        bt.textContent = rotuloDeTrazer(total);
        bt.disabled = total === 0;
      };
      caixa.addEventListener('change', async (ev) => {
        const sel = ev.target.closest('select[data-passado]');
        if (!sel) return;
        linhas[Number(sel.dataset.passado)].timer_id = sel.value ? Number(sel.value) : null;
        await contar();
        // o foco volta ao seletor (redesenhado)
        if (form.isConnected) caixa.querySelector(`select[data-passado="${sel.dataset.passado}"]`)?.focus();
      });
      caixa.addEventListener('click', (ev) => {
        if (!ev.target.closest('[data-pu="todas"]')) return;
        const primeira = caixa.querySelectorAll('select[data-passado]').length;
        todas = true;
        desenhar();
        caixa.querySelector(`select[data-passado="${primeira}"]`)?.focus();
      });
      await contar();
      // achou na hora: o Enter é o "Trazer", como nos outros passos (com o "Procurando…" à vista, o foco
      // fica onde a pessoa o deixou)
      if (rapida && form.isConnected && !bt.disabled) bt.focus();
    },
  });
}

// ---- Ajustes → Conexões ----

/** "28/12/2026 15:04", no fuso deste PC. */
const quando = (ms) => dataDoBackup(new Date(ms - new Date(ms).getTimezoneOffset() * M).toISOString());

/**
 * O bloco "Tempo de antes": o "Procurar…" (com o Claude Code conectado) e o que já foi trazido, cada
 * vez com o "Desfazer". Sem timers, ou sem nada a mostrar, vazio.
 */
export function htmlTrazidos(trazidos, { conectado, temTimers }) {
  if (!temTimers || (!conectado && !trazidos?.length)) return '';
  const itens = (trazidos ?? []).map(
    (t) =>
      `<li><span class="aj-n">${curto(t.total_ms)}</span><small>${esc([TEXTOS.trazidoEm(quando(t.importado_em)), ...t.timers.map((x) => `${x.nome} ${curto(x.ms)}`)].join(' · '))}</small><button type="button" class="bt mini" data-aj="passado-desfazer" data-id="${t.importado_em}">${esc(TEXTOS.desfazer)}</button></li>`,
  );
  return `<div class="aj-linha"><b>${esc(TEXTOS.tempoDeAntes)}</b>${conectado ? `<button type="button" class="bt mini" data-aj="passado">${esc(TEXTOS.tempoDeAntesProcurar)}</button>` : ''}</div>
${comSaibaMais(`<small class="aj-dica">${esc(TEXTOS.tempoDeAntesDica)}</small>`, esc(TEXTOS.puPassadoNota(NOME_APP)), 'passado')}
${itens.length ? `<ul class="aj-lista aj-trazidos">${itens.join('')}</ul>` : ''}`;
}

/** O "Procurar…" dos Ajustes: o mesmo quadro, com "Cancelar". */
export function procurarOPassado(timers, depois) {
  return abrirPassado({
    titulo: esc(TEXTOS.puPassos.passado),
    timers,
    cancelar: TEXTOS.cancelar,
    aoNaoAchar: (erro) => faixa(erro ? textoDoErro(erro) : TEXTOS.tempoDeAntesNada),
    async aoTrazer(total) {
      faixa(TEXTOS.trouxe(curto(total)));
      await depois();
    },
  });
}

/** O "Desfazer" de uma vez: pergunta antes, porque o histórico de lá pode já ter sumido. */
export function desfazerOPassado(trazido, depois) {
  abrirDialogo({
    titulo: esc(TEXTOS.tirarTrazidoTitulo(curto(trazido.total_ms))),
    corpo: `<p class="dlg-p">${esc(TEXTOS.tirarTrazidoTexto)}</p>`,
    enviar: TEXTOS.tirarTrazido,
    aguardando: TEXTOS.tirandoTrazido,
    perigo: true,
    async aoEnviar() {
      await depois(await chamar('passado_desfazer', { importado_em: trazido.importado_em }));
    },
  });
}
