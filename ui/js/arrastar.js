// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 040 (US 040.3): pôr os timers e os grupos do Painel na ordem que a pessoa quiser. As escolhas do
// mockup: uma alça que aparece com o mouse, na margem da linha, e um traço onde vai cair (M1); soltar em
// outro grupo do mesmo espaço muda o timer de grupo (G1). Outro espaço, só pelo ⋯ → "Mover para…": levaria
// as horas de todos os dias junto. Sem o mouse, o ⋯ ("Subir" e "Descer") e Alt+↑ e Alt+↓ (o painel.js).
// Em cima, as contas, sem DOM (testadas com node --test); embaixo, o arrastar.
import { TEXTOS } from './textos.js';
import { esc, varsDaCor } from './componentes.js';
import { editavel, espacoDoGrupo } from './espacos.js';

/** Os `ids` com o `id` (da lista ou de fora) antes do `antesDe` (nulo, ou fora da lista: no fim). */
export function naNovaOrdem(ids, id, antesDe) {
  if (antesDe === id) return [...ids];
  const resto = ids.filter((x) => x !== id);
  const i = antesDe === null ? -1 : resto.indexOf(antesDe);
  return i < 0 ? [...resto, id] : [...resto.slice(0, i), id, ...resto.slice(i)];
}

/** Os `ids` com o `id` um lugar acima (`passo` −1) ou abaixo (+1); nulo na ponta. */
export function umPasso(ids, id, passo) {
  const i = ids.indexOf(id);
  const j = i + passo;
  if (i < 0 || j < 0 || j >= ids.length) return null;
  const v = [...ids];
  [v[i], v[j]] = [v[j], v[i]];
  return v;
}

/** O passo de Alt+↑ (−1) e Alt+↓ (+1); 0 em outra tecla e num campo de texto (o renomear do grupo). */
export function passoDaTecla(ev) {
  if (!ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey || editavel(ev.target)) return 0;
  return { ArrowUp: -1, ArrowDown: 1 }[ev.key] ?? 0;
}

/** A mesma ordem? */
export const mesmaOrdem = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

const idDoGrupo = (g) => g.id ?? null;

/**
 * A lista dos timers do grupo `grupoId` (nulo: o "Sem grupo" do espaço `espacoId`), na ordem do estado:
 * `{ tipo, grupoId, espacoId, ids }`; nulo se ela não existe mais.
 */
export function listaDoLugar(snap, grupoId, espacoId) {
  const g = snap?.grupos.find((x) => idDoGrupo(x) === grupoId && espacoDoGrupo(x) === espacoId);
  return g ? { tipo: 'timer', grupoId, espacoId, ids: g.timers.map((t) => t.id) } : null;
}

/** A lista de que um timer faz parte; nulo se ele não está à vista. */
export function listaDoTimer(snap, id) {
  const g = snap?.grupos.find((x) => x.timers.some((t) => t.id === id));
  return g ? listaDoLugar(snap, idDoGrupo(g), espacoDoGrupo(g)) : null;
}

/** Os grupos do espaço de um grupo, sem o "Sem grupo" (que é sempre o último). */
export function listaDoGrupo(snap, id) {
  const g = id === null ? null : snap?.grupos.find((x) => x.id === id);
  if (!g) return null;
  const espacoId = espacoDoGrupo(g);
  return { tipo: 'grupo', espacoId, ids: snap.grupos.filter((x) => espacoDoGrupo(x) === espacoId && idDoGrupo(x) !== null).map((x) => x.id) };
}

/** As duas são a mesma lista (o mesmo grupo, ou os grupos do mesmo espaço)? */
export const mesmaLista = (a, b) => a.tipo === b.tipo && a.grupoId === b.grupoId && a.espacoId === b.espacoId;

/**
 * O estado com a `lista` na ordem de `ids`, para o desenho não esperar o núcleo. Um timer de outro grupo
 * em `ids` sai de lá; o "Sem grupo" que ficou vazio some, como no núcleo.
 */
export function comAOrdem(snap, lista, ids) {
  if (lista.tipo === 'timer') {
    const eDela = (g) => idDoGrupo(g) === lista.grupoId && espacoDoGrupo(g) === lista.espacoId;
    // o grupo saiu da tela (arquivado noutra janela): ninguém some junto
    if (!snap.grupos.some(eDela)) return snap;
    const todos = new Map(snap.grupos.flatMap((g) => g.timers).map((t) => [t.id, t]));
    const postos = ids.filter((id) => todos.has(id)).map((id) => todos.get(id));
    const sobram = (g) => g.timers.filter((t) => !ids.includes(t.id));
    return {
      ...snap,
      grupos: snap.grupos
        .map((g) => ({ ...g, timers: eDela(g) ? [...postos, ...sobram(g)] : sobram(g) }))
        .filter((g) => idDoGrupo(g) !== null || g.timers.length),
    };
  }
  const lugar = new Map(ids.map((id, i) => [id, i]));
  const eDela = (g) => espacoDoGrupo(g) === lista.espacoId && idDoGrupo(g) !== null;
  const novos = snap.grupos.filter(eDela).sort((a, b) => (lugar.get(a.id) ?? ids.length) - (lugar.get(b.id) ?? ids.length));
  return { ...snap, grupos: snap.grupos.map((g) => (eDela(g) ? novos.shift() : g)) };
}

/**
 * As ordens que ainda estão sendo gravadas. Um estado lido antes de elas chegarem ao banco traz a ordem
 * velha: `aplicar(snap)` as põe de novo, uma depois da outra, até cada gravação terminar (com Alt+↓
 * segurado, o passo seguinte partiria da velha). `comecar` devolve `[pendente, snap]`; `acabou` diz o
 * estado que fica na tela.
 */
export function criarOrdemPendente() {
  let fila = [];
  /** Os grupos como o núcleo os tem: os do último estado, com o que já foi gravado. */
  let doNucleo = null;
  const comAsDaFila = (snap) => fila.reduce((s, p) => comAOrdem(s, p.lista, p.ids), snap);
  return {
    comecar(snap, lista, ids) {
      if (!fila.length) doNucleo = snap.grupos;
      const p = { lista, ids };
      fila.push(p);
      return [p, comAOrdem(snap, lista, ids)];
    },
    aplicar(snap) {
      if (!fila.length) return snap;
      doNucleo = snap.grupos;
      return comAsDaFila(snap);
    },
    acabou(meu, gravou, snap) {
      fila = fila.filter((p) => p !== meu);
      if (gravou) {
        doNucleo = comAOrdem({ grupos: doNucleo }, meu.lista, meu.ids).grupos;
        return snap;
      }
      // recusada: a ordem do núcleo (e as que ainda estão indo), sem mexer no resto do estado
      return comAsDaFila({ ...snap, grupos: doNucleo });
    },
  };
}

/** O comando do núcleo que grava a `lista` na ordem de `ids`: `[nome, argumentos]`. */
export const comandoDaOrdem = (lista, ids) =>
  lista.tipo === 'timer'
    ? ['ordenar_timers', { grupo_id: lista.grupoId, espaco_id: lista.espacoId, ids }]
    : ['ordenar_grupos', { espaco_id: lista.espacoId, ids }];

/**
 * Onde cai o que está na altura `y`: o vão mais perto entre as `caixas` (`[{ id, topo, base }]`, de cima
 * para baixo), só dos que estão à vista (de `topo` a `base`). `antesDe`: o id da caixa logo abaixo (nulo:
 * no fim); `linha`: a altura do traço, no meio do vão. Nulo sem nenhum à vista.
 */
export function ondeCai(caixas, y, topo = -Infinity, base = Infinity) {
  const vaos = caixas.map((c, i) => ({ antesDe: c.id, linha: i ? (caixas[i - 1].base + c.topo) / 2 : c.topo }));
  if (caixas.length) vaos.push({ antesDe: null, linha: caixas.at(-1).base });
  const longe = (v) => Math.abs(v.linha - y);
  return vaos.filter((v) => v.linha >= topo && v.linha <= base).reduce((m, v) => (m && longe(m) <= longe(v) ? m : v), null);
}

/** Quanto a lista rola a cada `QUADRO_MS` com o mouse perto da ponta (`y`, dentro de `topo` e `base`). */
export function rolagemPerto(y, topo, base, margem = 36, maximo = 12) {
  if (y < topo + margem) return -Math.min(maximo, Math.ceil((topo + margem - y) / 3));
  if (y > base - margem) return Math.min(maximo, Math.ceil((y - base + margem) / 3));
  return 0;
}

// ---- o arrastar ----

/** Quanto o mouse anda, apertado na alça, até o arrastar começar. */
const COMECA_PX = 4;
/** A medida da rolagem perto da ponta: um quadro de um monitor de 60 Hz. */
const QUADRO_MS = 1000 / 60;
/** Quanto o mouse pode passar da lista (ou, com um grupo, dos grupos do espaço dele) e ainda cair na ponta. */
const FOLGA_PX = 30;
/** O destino é de outro espaço: ali não cai, e a etiqueta diz o caminho. */
const OUTRO_ESPACO = { outro: true };

/**
 * Liga o arrastar na `lista` do Painel (o elemento que rola, que o redesenho não troca). `lerSnap()`: o
 * estado de agora; `aoSoltar(lista, id, ids)`: a lista onde caiu (de outro grupo, talvez) e a ordem nova
 * dela, com o `id`; `aoAcabar()`: o fim, soltando ou não (o redesenho que esperou). Devolve
 * `{ ativo, cancelar }`: com `ativo()` (desde o apertar da alça), a lista não pode ser redesenhada.
 */
export function ligarArrastar({ lista, lerSnap, aoSoltar, aoAcabar, doc = document, janela = window }) {
  /** O arrastar de agora (nulo: nenhum): a alça apertada e, começado, a etiqueta, o traço e o destino. */
  let a = null;

  const caixa = (el) => el.getBoundingClientRect();
  const espacoDa = (sec) => Number(sec.dataset.casaEspaco);
  const grupoDa = (sec) => (sec.dataset.casa === '' ? null : Number(sec.dataset.casa));
  const secoes = () => [...lista.querySelectorAll('.grp[data-casa]')];
  const caixaCom = (id, el) => {
    const r = caixa(el);
    return { id, topo: r.top, base: r.bottom };
  };

  function comecar() {
    a.comecou = true;
    // só agora: capturado desde o apertar, o clique sem arrastar não chegaria à linha
    lista.setPointerCapture?.(a.ponteiro);
    const etiqueta = doc.createElement('div');
    etiqueta.className = 'arr-et';
    etiqueta.setAttribute('aria-hidden', 'true');
    etiqueta.innerHTML = `<i class="${a.dados.tipo}" style="${varsDaCor('--c', a.cor)}"></i><b>${esc(a.nome)}</b><small></small>`;
    const traco = doc.createElement('div');
    traco.className = 'arr-traco';
    traco.hidden = true;
    doc.body.append(traco, etiqueta);
    Object.assign(a, { etiqueta, traco });
    a.quem.classList.add('arr-indo');
    lista.classList.add('arrastando');
    a.quadro = janela.requestAnimationFrame(rolar);
  }

  /**
   * Onde cai o que está na altura `y`: `{ sec, antesDe, linha }`, `OUTRO_ESPACO`, ou nulo (nenhum lugar à
   * vista). `linha` nula: um timer num grupo fechado ou vazio (entra no topo). `l`: a caixa da lista.
   */
  function destinoEm(y, l) {
    const todas = secoes();
    const sec = todas.find((s) => y < caixa(s).bottom) ?? todas.at(-1);
    if (!sec) return null;
    const { tipo, ids, espacoId } = a.dados;
    const cai = (onde, caixas) => {
      const vao = ondeCai(caixas, y, l.top - 2, l.bottom + 2);
      return vao && { sec: onde, ...vao };
    };
    if (tipo === 'timer') {
      if (espacoDa(sec) !== espacoId) return OUTRO_ESPACO;
      const linhas = [...sec.querySelectorAll('.kl[data-timer]')].map((el) => caixaCom(Number(el.dataset.timer), el));
      return linhas.length ? cai(sec, linhas) : { sec, antesDe: undefined, linha: null };
    }
    // um grupo cai entre os do espaço dele; o "Sem grupo" de lá ainda é a casa dele (entra antes)
    if (espacoDa(sec) !== espacoId) {
      const daCasa = todas.filter((s) => espacoDa(s) === espacoId);
      if (!daCasa.length || y < caixa(daCasa[0]).top - FOLGA_PX || y > caixa(daCasa.at(-1)).bottom + FOLGA_PX) return OUTRO_ESPACO;
    }
    return cai(a.secao, todas.filter((s) => ids.includes(grupoDa(s))).map((s) => caixaCom(grupoDa(s), s)));
  }

  function mostrar() {
    const deTimer = a.dados.tipo === 'timer';
    const l = caixa(lista);
    // longe da lista, não cai em lugar nenhum: só cai onde o traço (ou o grupo aceso) mostra
    const longe = a.y < l.top - FOLGA_PX || a.y > l.bottom + FOLGA_PX;
    const onde = longe ? null : destinoEm(Math.max(l.top, Math.min(a.y, l.bottom)), l);
    const d = onde === OUTRO_ESPACO ? null : onde;
    a.destino = d;
    a.etiqueta.querySelector('small').textContent = onde === OUTRO_ESPACO ? TEXTOS.arrastarOutroEspaco(deTimer ? TEXTOS.moverPara : TEXTOS.moverParaOutroEspaco) : '';
    // a etiqueta não sai da janela
    const e = caixa(a.etiqueta);
    const x = Math.max(4, Math.min(a.x + 14, janela.innerWidth - e.width - 8));
    Object.assign(a.etiqueta.style, { left: `${x}px`, top: `${a.y - 18}px` });
    const alvo = deTimer && d && d.sec !== a.secao ? d.sec : null;
    if (a.alvo !== alvo) {
      a.alvo?.classList.remove('arr-alvo');
      alvo?.classList.add('arr-alvo');
      a.alvo = alvo;
    }
    a.traco.hidden = !d || d.linha === null;
    if (a.traco.hidden) return;
    const r = caixa(d.sec);
    Object.assign(a.traco.style, { top: `${d.linha - 1}px`, left: `${r.left}px`, width: `${r.width}px` });
  }

  function rolar(agora) {
    if (!a?.comecou) return;
    const r = caixa(lista);
    const passo = rolagemPerto(a.y, r.top, r.bottom);
    // pelo tempo, e não por quadro: num monitor de 144 Hz, a mesma velocidade
    const quadros = Math.min(3, (agora - (a.antes ?? agora)) / QUADRO_MS);
    a.antes = agora;
    const px = Math.trunc((a.resto = passo ? (a.resto ?? 0) + passo * quadros : 0));
    if (px) lista.scrollTop += px;
    a.resto -= px;
    a.quadro = janela.requestAnimationFrame(rolar);
  }

  /** A lista onde ele caiu e a ordem nova dela, pelo estado de agora; nulo se nada muda. */
  function resultado({ dados, id, destino }) {
    if (!destino) return null;
    const snap = lerSnap();
    const l = dados.tipo === 'grupo' ? listaDoGrupo(snap, id) : listaDoLugar(snap, grupoDa(destino.sec), espacoDa(destino.sec));
    // o timer ou o grupo saiu de lá no meio (arquivado, ou movido por outra janela)
    const de = dados.tipo === 'grupo' ? l : listaDoTimer(snap, id);
    if (!l || !de || !mesmaLista(de, dados)) return null;
    const ids = naNovaOrdem(l.ids, id, destino.antesDe === undefined ? (l.ids[0] ?? null) : destino.antesDe);
    return mesmaOrdem(ids, l.ids) ? null : { lista: l, ids };
  }

  function acabar(solta) {
    if (!a) return;
    const fim = a;
    a = null;
    if (lista.hasPointerCapture?.(fim.ponteiro)) lista.releasePointerCapture(fim.ponteiro);
    if (!fim.comecou) {
      setTimeout(aoAcabar, 0);
      return;
    }
    janela.cancelAnimationFrame(fim.quadro);
    fim.etiqueta.remove();
    fim.traco.remove();
    fim.quem.classList.remove('arr-indo');
    fim.alvo?.classList.remove('arr-alvo');
    lista.classList.remove('arrastando');
    // o clique que vem atrás do soltar não escolhe o timer
    const engolir = (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    janela.addEventListener('click', engolir, { capture: true, once: true });
    setTimeout(() => janela.removeEventListener('click', engolir, true), 0);
    const r = solta ? resultado(fim) : null;
    if (r) aoSoltar(r.lista, fim.id, r.ids);
    aoAcabar();
  }

  lista.addEventListener('pointerdown', (ev) => {
    const alca = ev.target.closest?.('.alca');
    if (!alca || ev.button !== 0 || a) return;
    const id = Number(alca.dataset.id);
    const snap = lerSnap();
    const deTimer = alca.dataset.alca === 'timer';
    const dados = deTimer ? listaDoTimer(snap, id) : listaDoGrupo(snap, id);
    if (!dados) return;
    const { nome, cor } = deTimer ? snap.grupos.flatMap((g) => g.timers).find((t) => t.id === id) : snap.grupos.find((g) => g.id === id);
    const secao = alca.closest('.grp');
    a = { id, nome, cor, dados, secao, quem: deTimer ? alca.parentElement : secao, ponteiro: ev.pointerId, y0: ev.clientY, x0: ev.clientX, x: ev.clientX, y: ev.clientY, comecou: false, destino: null, alvo: null };
  });
  // na janela: até começar, o mouse ainda não está capturado e pode sair da lista
  janela.addEventListener('pointermove', (ev) => {
    if (!a || ev.pointerId !== a.ponteiro) return;
    // o soltar se perdeu (fora da janela)
    if (ev.buttons === 0) return acabar(false);
    a.x = ev.clientX;
    a.y = ev.clientY;
    if (!a.comecou && Math.hypot(a.x - a.x0, a.y - a.y0) >= COMECA_PX) comecar();
    if (a.comecou) mostrar();
  });
  // rolou (perto da ponta, ou pela roda do mouse): o que está debaixo do mouse mudou
  lista.addEventListener('scroll', () => a?.comecou && mostrar());
  janela.addEventListener('pointerup', (ev) => a && ev.pointerId === a.ponteiro && acabar(true));
  janela.addEventListener('pointercancel', () => acabar(false));
  lista.addEventListener('lostpointercapture', () => acabar(false));
  janela.addEventListener('blur', () => acabar(false));
  doc.addEventListener(
    'keydown',
    (ev) => {
      if (!a?.comecou || ev.key !== 'Escape') return;
      ev.preventDefault();
      ev.stopPropagation();
      acabar(false);
    },
    true,
  );

  return { ativo: () => Boolean(a), cancelar: () => acabar(false) };
}
