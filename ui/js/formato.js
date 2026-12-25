// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Formatação de tempo e posições da linha do tempo (sem DOM; testado com node --test). Os textos
// vêm do `textos.js`, no idioma de agora; as datas e os dias da semana, pelo `Intl` (rodada 23).
import { TEXTOS, localeAtual } from './textos.js';
import { NOME_APP, PERFIL_TESTE } from './nome.js';

const S = 1000;
const M = 60 * S;
const H = 60 * M;

const dois = (n) => String(n).padStart(2, '0');
const partes = (ms) => {
  const s = Math.floor(Math.max(0, ms) / S);
  return { h: Math.floor(s / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
};

/** "2:23:16" (horas sem zero à esquerda). */
export function relogio(ms) {
  const p = partes(ms);
  return `${p.h}:${dois(p.m)}:${dois(p.s)}`;
}

/**
 * { hm: "2:23", s: "16" } para o relógio grande (o painel do timer, o cartão grande e o Foco):
 * as horas sem zero à esquerda, como no cartão (spec 011, D22).
 */
export function relogioGrande(ms) {
  const p = partes(ms);
  return { hm: `${p.h}:${dois(p.m)}`, s: dois(p.s) };
}

/** "1:32" (horas e minutos, para totais de grupo). */
export function horaMin(ms) {
  const p = partes(ms);
  return `${p.h}:${dois(p.m)}`;
}

/**
 * O relógio de um timer no dock recolhido (spec 011, D30): "1:32" a partir de 1 min e, no primeiro
 * minuto, os segundos ("42 s"; en "42s"), para o timer que acabou de começar não parecer parado. O
 * zero (e o que fica abaixo de 1 s) é "0:00".
 */
export function relogioDoRecolhido(ms) {
  if (ms >= M) return horaMin(ms);
  const s = partes(ms).s;
  return s > 0 ? TEXTOS.durSeg(s) : '0:00';
}

/** "6h 12min", "2h 01min"; "45min" abaixo de 1 h (em inglês, "2h 01m" e "45m"). Total do dia e totais dos grupos. */
export function curto(ms) {
  const min = Math.floor(Math.max(0, ms) / M);
  const h = Math.floor(min / 60);
  return h > 0 ? TEXTOS.durHMin(h, dois(min % 60)) : TEXTOS.durMin(min);
}

/** O nome em minúsculas pelo idioma (a atividade no meio da frase: "1h reunião"). */
export const minusculas = (s) => String(s ?? '').toLocaleLowerCase(localeAtual());

/** Duração da união dos trechos; trecho aberto (fim nulo) vai até `agora`. */
export function uniaoMs(trechos, agora) {
  const iv = trechos
    .map((t) => [t.inicio, t.fim ?? agora])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  let total = 0;
  let ini = null;
  let fim = null;
  for (const [a, b] of iv) {
    if (fim === null || a > fim) {
      if (fim !== null) total += fim - ini;
      ini = a;
      fim = b;
    } else if (b > fim) {
      fim = b;
    }
  }
  if (fim !== null) total += fim - ini;
  return total;
}

/** Trabalho: a atividade dos trechos e ajustes sem atividade (de antes da versão 5 do banco). */
export const TRABALHO = 1;
/** Reunião: a do 👥 (pelo id; renomear não muda o botão). */
export const REUNIAO = 2;

/** O que um ajuste à mão muda numa atividade com `uniao` de tempo: nunca tira mais do que ela tem. */
const ajusteEfetivo = (uniao, soma) => Math.max(soma, -uniao);

/**
 * As contas de hoje do timer. `porAtividade`: Map atividade → tempo, a união dos trechos de cada
 * atividade (o Claude, a leitura e o ▶ sobrepostos contam uma vez) mais os ajustes nela, nunca
 * abaixo de zero. `total`: a soma das atividades (cada uma é um lançamento: o Claude das 9:00 às
 * 11:00 durante a reunião das 10:00 às 11:10 dá 3h 10min). `uniao`: a união dos trechos, sem
 * dobrar entre atividades; `real`: o tempo real com os ajustes (`realAjustado`), o que o timer
 * põe no dia. Sem a lista de ajustes (só `ajuste_ms`), tudo em Trabalho.
 */
export function contasDoTimer(timer, agora) {
  const trechos = new Map();
  for (const t of timer.trechos) {
    const a = t.atividade_id ?? TRABALHO;
    if (!trechos.has(a)) trechos.set(a, []);
    trechos.get(a).push(t);
  }
  const somas = new Map();
  if (timer.ajustes) {
    for (const a of timer.ajustes) {
      const k = a.atividade_id ?? TRABALHO;
      somas.set(k, (somas.get(k) ?? 0) + a.delta_ms);
    }
  } else if (timer.ajuste_ms) {
    somas.set(TRABALHO, timer.ajuste_ms);
  }
  const uniao = uniaoMs(timer.trechos, agora);
  const porAtividade = new Map();
  let mudou = 0;
  let total = 0;
  for (const a of new Set([...trechos.keys(), ...somas.keys()])) {
    const base = uniaoMs(trechos.get(a) ?? [], agora);
    const ef = ajusteEfetivo(base, somas.get(a) ?? 0);
    porAtividade.set(a, base + ef);
    mudou += ef;
    total += base + ef;
  }
  const maior = Math.max(0, ...porAtividade.values());
  return { uniao, real: realAjustado(uniao, mudou, maior), total, porAtividade };
}

/**
 * O tempo real do timer com os ajustes (o que ele põe no dia): a união mais o que os ajustes
 * mudaram nas atividades (`mudou`), nunca abaixo da maior atividade já ajustada nem de zero. Com
 * atividades sobrepostas (o Claude durante a reunião), tirar o tempo de uma não tira do dia a
 * parte que a outra cobre. A mesma conta do núcleo (`relatorio::real_ajustado`).
 */
export const realAjustado = (uniao, mudou, maiorAtividade) => Math.max(uniao + mudou, maiorAtividade, 0);

/**
 * Desde quando cada atividade do timer conta (rodada 19): o mais recente entre o zerar do timer
 * (`zerado_em`) e o zerar só dela (`zerados_atividade`). Devolve `atividade → instante`, ou nulo
 * sem zerar nenhum.
 */
export function zeradoDaAtividade(timer) {
  const proprios = new Map((timer.zerados_atividade ?? []).map((z) => [z.atividade_id, z.zerado_em]));
  const z = timer.zerado_em;
  if ((z === undefined || z === null) && !proprios.size) return null;
  return (atividade) => Math.max(z ?? -Infinity, proprios.get(atividade ?? TRABALHO) ?? -Infinity);
}

/**
 * O timer só com o que entra no número dele hoje (rodada 11): os trechos de hoje a partir do último
 * zerar (`zerado_em`; o que atravessa o instante conta a partir dele, inclusive o aberto) e os
 * ajustes de hoje feitos depois dele. Desde a rodada 19, cada atividade desde o seu zerar
 * (`zeradoDaAtividade`): o do timer ou o só dela, o mais recente. Sem zerar, o timer como veio.
 */
export function hojeDesdeZerar(timer) {
  const zerado = zeradoDaAtividade(timer);
  if (!zerado) return timer;
  const trechos = timer.trechos
    .map((t) => [t, zerado(t.atividade_id)])
    .filter(([t, z]) => (t.fim ?? Infinity) > z)
    .map(([t, z]) => (t.inicio >= z ? t : { ...t, inicio: z }));
  if (!timer.ajustes) return { ...timer, trechos };
  const ajustes = timer.ajustes.filter((a) => (a.criado_em ?? Infinity) >= zerado(a.atividade_id));
  return { ...timer, trechos, ajustes, ajuste_ms: ajustes.reduce((s, a) => s + a.delta_ms, 0) };
}

/**
 * As contas do número do timer: o acumulado desde o último zerar. Hoje (`hojeDesdeZerar`) com as
 * contas do dia mais os dias fechados que o núcleo manda (`acumulado_antes`, por atividade).
 * `porAtividade`: Map atividade → tempo; `total`: a soma delas.
 */
export function contasAcumuladas(timer, agora) {
  const { porAtividade: hoje } = contasDoTimer(hojeDesdeZerar(timer), agora);
  const porAtividade = new Map(hoje);
  for (const a of timer.acumulado_antes ?? []) porAtividade.set(a.atividade_id, (porAtividade.get(a.atividade_id) ?? 0) + a.ms);
  let total = 0;
  for (const ms of porAtividade.values()) total += ms;
  return { porAtividade, total };
}

/**
 * O número do timer: o acumulado desde o último zerar (a soma das atividades, cada uma já com os
 * ajustes e nunca negativa). Não volta a zero na virada do dia (rodada 11).
 */
export function msDoTimer(timer, agora) {
  return contasAcumuladas(timer, agora).total;
}

/** O tempo de hoje do timer (a linha do tempo, que segue por dia), sem olhar o zerar. */
export function msDeHoje(timer, agora) {
  return contasDoTimer(timer, agora).total;
}

/**
 * "contando desde 09:00" (hoje; spec 011, D22), "desde ontem 14:20" ou "desde 15/11 10:05" (de
 * outro ano, "15/11/2025 10:05"): desde quando o número do timer conta (o último zerar). "hoje" e "ontem" são do dia de
 * trabalho, pelo corte (`corteMin`, minutos depois da meia-noite local): com o corte às 03:00, um
 * zerar à 01:30 de 19/11 é do dia de trabalho 18, e às 10:00 do 19 diz "desde ontem 01:30" (revisão
 * da rodada 11). A hora e a data mostradas são as do relógio. Vazio sem zerar (zerado "desde
 * sempre").
 */
export function desdeTexto(zeradoEm, agora, corteMin = 0) {
  if (!zeradoEm) return '';
  const z = new Date(zeradoEm);
  const hora = `${dois(z.getHours())}:${dois(z.getMinutes())}`;
  // o dia de trabalho de um instante: a data local dele recuada do corte
  const diaDeTrabalho = (t) => {
    const d = new Date(t);
    d.setMinutes(d.getMinutes() - corteMin);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const dz = diaDeTrabalho(zeradoEm);
  const hoje = new Date(diaDeTrabalho(agora));
  if (dz === hoje.getTime()) return TEXTOS.desdeHoje(hora);
  if (dz === new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1).getTime()) return TEXTOS.desdeOntem(hora);
  return TEXTOS.desdeData(dataCurta(z, z.getFullYear() !== new Date(agora).getFullYear()), hora);
}

/**
 * Há quanto tempo foi `instante` (spec 010, a sessão parada na lista de ligar): "agora" abaixo de
 * 1 min, "há 5 min" abaixo de 1 h, "há 2 h" abaixo de 24 h e, depois, "há 3 dias". Sempre para
 * baixo (59 min ainda é "há 59 min").
 */
export function textoHa(instante, agora) {
  const min = Math.floor(Math.max(0, agora - instante) / M);
  if (min < 1) return TEXTOS.haAgora;
  if (min < 60) return TEXTOS.haMin(min);
  const h = Math.floor(min / 60);
  return h < 24 ? TEXTOS.haHoras(h) : TEXTOS.haDias(Math.floor(h / 24));
}

/**
 * Tempo de cada atividade do timer desde o zerar, as que tiveram tempo (≥ 1 s), na ordem da lista
 * de atividades: [{ id, nome, cor, ms }]. Atividade fora da lista (não deveria) fica no fim.
 */
export function tempoPorAtividade(timer, atividades, agora) {
  const { porAtividade } = contasAcumuladas(timer, agora);
  const ordem = (id) => {
    const i = (atividades ?? []).findIndex((a) => a.id === id);
    return i < 0 ? Infinity : i;
  };
  return [...porAtividade.entries()]
    .filter(([, ms]) => ms >= 1000)
    .sort((x, y) => ordem(x[0]) - ordem(y[0]) || x[0] - y[0])
    .map(([id, ms]) => {
      const a = (atividades ?? []).find((x) => x.id === id);
      return { id, nome: a?.nome ?? TEXTOS.atividadeGenerica, cor: a?.cor ?? null, ms };
    });
}

/**
 * O menu do ↺ do timer (rodada 19): "O timer todo" e um "Só <atividade>" para cada atividade com
 * tempo desde o último zerar dela (na ordem da lista). Com uma atividade só com tempo (ou
 * nenhuma), vazio: o ↺ zera direto, como antes. [{ zerar: 'timer' | 'atividade', id?, rotulo }].
 */
export function itensDoMenuZerar(timer, atividades, agora) {
  const v = tempoPorAtividade(timer, atividades, agora);
  if (v.length < 2) return [];
  return [{ zerar: 'timer', rotulo: TEXTOS.oTimerTodo }, ...v.map((a) => ({ zerar: 'atividade', id: a.id, rotulo: TEXTOS.soAtividade(a.nome) }))];
}

/**
 * As linhas por atividade do painel do timer, na ordem da lista de atividades: todas as que não
 * estão arquivadas (rodada 19: o Estudo aparece mesmo sem tempo), mais uma arquivada que teve tempo
 * desde o zerar ou está rodando. [{ id, nome, cor, ms, rodando, manual, arquivada }]: `ms`, o
 * acumulado desde o zerar; `rodando`, algum trecho aberto dela no timer (o ▶, o 👥, o Claude ou a
 * leitura); `manual`, o play manual aberto é dela.
 * Rodada 20: as atividades ocultas do timer (`atividades_ocultas`, do editar timer) não aparecem,
 * a não ser com tempo desde o zerar ou rodando (nenhum tempo contado fica invisível); a padrão do
 * timer nunca é ocultada.
 */
export function linhasDeAtividade(timer, atividades, agora) {
  const lista = atividades ?? [];
  const { porAtividade } = contasAcumuladas(timer, agora);
  const abertas = new Set(timer.trechos.filter((t) => t.fim === null || t.fim === undefined).map((t) => t.atividade_id ?? TRABALHO));
  const ocultas = new Set(timer.atividades_ocultas ?? []);
  ocultas.delete(timer.atividade_padrao_id ?? TRABALHO);
  const ids = new Set();
  for (const a of lista) if (!a.arquivada && !ocultas.has(a.id)) ids.add(a.id);
  // sem a lista (não deveria), ao menos a padrão do timer
  if (!lista.length) ids.add(timer.atividade_padrao_id ?? TRABALHO);
  for (const [id, ms] of porAtividade) if (ms >= 1000) ids.add(id);
  for (const id of abertas) ids.add(id);
  const ordem = (id) => {
    const i = lista.findIndex((a) => a.id === id);
    return i < 0 ? Infinity : i;
  };
  return [...ids]
    .sort((x, y) => ordem(x) - ordem(y) || x - y)
    .map((id) => {
      const a = lista.find((x) => x.id === id);
      return {
        id,
        nome: a?.nome ?? TEXTOS.atividadeGenerica,
        cor: a?.cor ?? null,
        ms: porAtividade.get(id) ?? 0,
        rodando: abertas.has(id),
        manual: timer.manual_atividade_id === id,
        arquivada: a?.arquivada === true,
      };
    });
}

/**
 * "2h trabalho · 1h 10min reunião": a divisão do timer por atividade desde o zerar, só quando
 * houve mais de uma (quem não usa atividades não vê nada). Vazio com uma só.
 */
export function divisaoPorAtividade(timer, atividades, agora) {
  const v = tempoPorAtividade(timer, atividades, agora);
  if (v.length < 2) return '';
  return v.map((a) => `${curto(a.ms)} ${minusculas(a.nome)}`).join(' · ');
}

/**
 * Total de vários timers (o dia, um grupo): o tempo real, a união de todos os trechos mais o que
 * os ajustes mudaram no tempo real de cada timer (`real` menos a união dele), nunca abaixo do
 * maior tempo real de timer nem de zero. Pode ficar menor que a soma dos timers (atividades ou
 * timers sobrepostos).
 */
export function totalDeTimers(timers, agora) {
  let total = uniaoMs(timers.flatMap((t) => t.trechos), agora);
  let maior = 0;
  for (const t of timers) {
    const c = contasDoTimer(t, agora);
    total += c.real - c.uniao;
    maior = Math.max(maior, c.real);
  }
  // com timers sobrepostos, um ajuste negativo deixaria o total abaixo do tempo real de um deles
  return Math.max(0, total, maior);
}

/**
 * A dica do total do dia (rodada 12): de onde vem o número. "tempo contado 1min · ajustes +30min
 * (Cliente C)": o tempo contado é a união dos trechos de hoje; os ajustes, o que os ajustes à mão de hoje
 * mudaram no total (o total menos o contado, então os dois somam o número), com os timers que têm
 * ajuste hoje, separados por vírgula, até 3 nomes e depois "+N". Sem ajuste, só o tempo contado.
 */
export function dicaDoTotalDoDia(timers, agora) {
  const contado = uniaoMs(timers.flatMap((t) => t.trechos), agora);
  const texto = TEXTOS.tempoContado(curto(contado));
  const com = timers.filter((t) => (t.ajustes ?? []).length > 0 || (t.ajuste_ms ?? 0) !== 0);
  if (!com.length) return texto;
  const efeito = totalDeTimers(timers, agora) - contado;
  const nomes = com.slice(0, 3).map((t) => t.nome).join(', ') + (com.length > 3 ? ` +${com.length - 3}` : '');
  return `${texto} · ${TEXTOS.ajustes(`${efeito < 0 ? '−' : '+'}${curto(Math.abs(efeito))}`, nomes)}`;
}

/**
 * Total de um grupo: a soma dos números dos timers dele (cada um desde o seu zerar; o Claude
 * durante a reunião conta nas duas atividades).
 */
export function somaDosTimers(timers, agora) {
  return timers.reduce((s, t) => s + msDoTimer(t, agora), 0);
}

// ---- o que os totais mostram (spec 003) ----

export const TOTAL_OS_DOIS = 'os_dois';
export const TOTAL_SOMA = 'soma';
export const TOTAL_REAL = 'real';
let modoDoTotal = TOTAL_OS_DOIS;
/**
 * A escolha "Total do dia" dos Ajustes (`config.total_topo`): quem desenha chama a cada estado
 * novo, como o `usarCorte`. Desconhecida, "Os dois".
 */
export function usarTotal(modo) {
  modoDoTotal = modo === TOTAL_SOMA || modo === TOTAL_REAL ? modo : TOTAL_OS_DOIS;
}
export const totalAtual = () => modoDoTotal;

/**
 * Os dois totais de hoje: a soma do tempo de hoje de cada timer (as horas a lançar) e o tempo
 * real (`totalDeTimers`: a hora com dois timers rodando conta uma vez).
 */
export function totaisDoDia(timers, agora) {
  return { soma: timers.reduce((s, t) => s + msDeHoje(t, agora), 0), real: totalDeTimers(timers, agora) };
}

/** O número que vale sozinho (o dock, o "Total geral" da dica): o real no "Tempo real"; a soma nos outros. */
export const totalPrincipal = ({ soma, real }, modo = modoDoTotal) => (modo === TOTAL_REAL ? real : soma);

/** A soma e o real diferem de verdade (1 min ou mais)? */
export const totaisDivergem = ({ soma, real }) => Math.abs(soma - real) >= M;

/**
 * O texto de um total (o topo, um espaço, um grupo) pela escolha, dizendo na tela o que o número
 * é: "Os dois", a soma e, só quando é diferente, o real ("12h 02min · 8h 42min real"); "Soma",
 * "12h 02min a lançar"; "Tempo real", "8h 42min real".
 */
export function textoDoTotal(totais, modo = modoDoTotal) {
  if (modo === TOTAL_REAL) return TEXTOS.totalReal(curto(totais.real));
  if (modo === TOTAL_SOMA) return TEXTOS.totalALancar(curto(totais.soma));
  return totaisDivergem(totais) ? TEXTOS.totalOsDois(curto(totais.soma), curto(totais.real)) : curto(totais.soma);
}

/**
 * O total do topo em duas partes (spec 003, o número grande e, pequeno ao lado, o que ele é):
 * "Os dois", a soma e "· 8h 42min real" (vazio quando são iguais); "Soma", a soma e "a lançar";
 * "Tempo real", o real e "real".
 */
export function partesDoTotal(totais, modo = modoDoTotal) {
  if (modo === TOTAL_REAL) return { grande: curto(totais.real), pequeno: TEXTOS.rotuloReal };
  if (modo === TOTAL_SOMA) return { grande: curto(totais.soma), pequeno: TEXTOS.rotuloALancar };
  return { grande: curto(totais.soma), pequeno: totaisDivergem(totais) ? TEXTOS.subReal(curto(totais.real)) : '' };
}

/** A dica de um total: sempre os dois e, com diferença, o "em paralelo" ("a lançar: 12h 02min · tempo real: 8h 42min · 3h 20min em paralelo"). */
export function dicaDosTotais({ soma, real }) {
  const partes = [TEXTOS.aLancar(curto(soma)), TEXTOS.tempoReal(curto(real))];
  if (soma - real >= M) partes.push(TEXTOS.emParalelo(curto(soma - real)));
  return partes.join(' · ');
}

/**
 * O total do dia: { texto, grande, pequeno, dica, ms } dos timers dados. A dica: a soma, o real e
 * o "em paralelo"; com ajustes hoje, antes deles a de antes ("tempo contado … · ajustes …"; sem
 * ajuste, o tempo contado é o próprio real e não se repete). `escondidos` (spec 004, o
 * `escondidos_hoje` do snapshot): só no total geral; somam, e a dica diz quanto é deles.
 */
export function totalDoDia(timers, agora, modo = modoDoTotal, escondidos = []) {
  // spec 004: o tempo de hoje dos timers fora da tela (arquivados) entra no total geral
  const todos = escondidos.length ? [...timers, ...escondidos] : timers;
  const totais = totaisDoDia(todos, agora);
  const comAjuste = todos.some((t) => (t.ajustes ?? []).length > 0 || (t.ajuste_ms ?? 0) !== 0);
  let dica = comAjuste ? `${dicaDoTotalDoDia(todos, agora)}\n${dicaDosTotais(totais)}` : dicaDosTotais(totais);
  const deles = escondidos.reduce((s, t) => s + msDeHoje(t, agora), 0);
  if (deles >= 1000) dica += `\n${TEXTOS.incluiArquivados(curto(deles))}`;
  return { texto: textoDoTotal(totais, modo), ...partesDoTotal(totais, modo), dica, ms: totalPrincipal(totais, modo) };
}

/** Os timers fora da tela com tempo hoje (spec 004), do snapshot. */
export const escondidosDoDia = (snap) => snap?.escondidos_hoje ?? [];

/**
 * O cabeçalho do grupo (e do espaço): { texto, dica } pela mesma escolha do topo, no período do
 * grupo (cada timer desde o seu zerar). A soma é a dos números dos timers; o tempo real é o do
 * mesmo período: a união de hoje de cada timer desde o zerar dele mais a dos dias fechados, que o
 * núcleo manda no grupo (`realAntesMs`, o `real_antes_ms`).
 */
export function totalDoGrupo(timers, agora, realAntesMs = 0, modo = modoDoTotal) {
  const real = realAntesMs + totalDeTimers(timers.map(hojeDesdeZerar), agora);
  const totais = { soma: somaDosTimers(timers, agora), real };
  return { texto: textoDoTotal(totais, modo), dica: dicaDosTotais(totais) };
}

/**
 * US 003.3: o número do timer traz tempo de antes de hoje (um dia fechado desde o zerar)? Então o
 * "desde ontem 09:00" fica à vista; vazio quando é só de hoje ou sem zerar.
 */
export function desdeDeAntes(timer, agora, corteMin = 0) {
  const antes = (timer.acumulado_antes ?? []).some((a) => a.ms >= 1000);
  // nunca zerado (`zerado_em` 0): sem a data, "inclui dias de antes" (revisão, I3)
  return antes ? desdeTexto(timer.zerado_em, agora, corteMin) || TEXTOS.comDiasDeAntes : '';
}

/** US 003.3: quanto do número do timer é de hoje ("2h 10min hoje"), só quando ele traz dias de antes. */
export function hojeDoNumero(timer, agora) {
  if (!(timer.acumulado_antes ?? []).some((a) => a.ms >= 1000)) return '';
  return TEXTOS.dissoHoje(curto(contasDoTimer(hojeDesdeZerar(timer), agora).total));
}

/** "+15 min", "−1h 05min": o ajuste à mão (arredonda para o minuto). */
export function textoDoAjuste(ms) {
  const min = Math.round(Math.abs(ms) / M);
  const sinal = ms < 0 ? '−' : '+';
  const h = Math.floor(min / 60);
  return h > 0 ? TEXTOS.ajusteHMin(sinal, h, dois(min % 60)) : TEXTOS.ajusteMin(sinal, min);
}

/** O "Ajustar hoje": `sinal` "+" ou "-" e os minutos (1 a 1440, inteiros) → ms com sinal; nulo se inválido. */
export function deltaDoAjuste(sinal, texto) {
  const t = String(texto ?? '').trim();
  if (!/^\d+$/.test(t)) return null;
  const min = Number(t);
  if (min < 1 || min > 1440) return null;
  return (sinal === '-' ? -1 : 1) * min * M;
}

/** O link é do Zoho Sprints (`https://sprints.zoho.com/...`, `sprints.zoho.eu`, ...)? */
export function linkDoZohoSprints(link) {
  try {
    const u = new URL(String(link ?? '').trim());
    return /^https?:$/.test(u.protocol) && /^sprints\.zoho\.[a-z.]+$/i.test(u.hostname);
  } catch {
    return false;
  }
}

/**
 * Códigos de um link do Zoho Sprints: `.../workspace/exemplo#P146/itemdetails/I7` →
 * { projeto: 'P146', item: 'I7' }. O link não traz nomes (o "exemplo" é o espaço de trabalho).
 * Link de outro site não tem código.
 */
export function codigosDoLink(link) {
  if (!linkDoZohoSprints(link)) return { projeto: null, item: null };
  const t = String(link).trim();
  const achar = (re) => t.match(re)?.[1].toUpperCase() ?? null;
  // um pedaço do caminho ou do # que é só P<número> ou I<número>
  return { projeto: achar(/[/#](P\d+)(?=$|[/?#&])/i), item: achar(/[/#](I\d+)(?=$|[/?#&])/i) };
}

/**
 * Como o destino aparece na tela: o nome dado pela pessoa e o código do link ("INV - Inovação · I7");
 * sem nome, só o código ("I7", ou "P146" para o link do projeto); link que não é do Zoho, o último
 * pedaço do caminho; texto que não é link, como está.
 */
export function rotuloDoDestino(link, nome = null) {
  const n = String(nome ?? '').trim();
  const { projeto, item } = codigosDoLink(link);
  const codigo = item ?? projeto;
  if (n) return codigo ? `${n} · ${codigo}` : n;
  return codigo ?? rotuloDeLink(link);
}

/** Link vira o último pedaço do caminho; texto comum fica como está. */
export function rotuloDeLink(s) {
  const t = String(s ?? '').trim();
  if (!/^https?:\/\//i.test(t)) return t;
  try {
    const u = new URL(t);
    const ult = u.pathname.split('/').filter(Boolean).pop();
    return ult ? decodeURIComponent(ult).replace(/[-_]+/g, ' ') : u.hostname;
  } catch {
    return t;
  }
}

/**
 * Etiqueta do que o timer está fazendo: curta (dock recolhido) e por extenso (expandido), no
 * idioma de agora (`TEXTOS.situacao`). As chaves: trabalhando, lendo, escrevendo (o foco na caixa
 * de mensagem da conversa lida: conta como leitura), esperando, reuniao (a reunião manual 👥: vem
 * na frente das outras), reuniao_claude (com o Claude trabalhando junto), manual (o ▶ manual,
 * rodada 13), tarefa (o turno acabou, mas uma tarefa do Claude em segundo plano segue contando;
 * spec 035) e segundo_plano (a sessão espera você com uma tarefa em segundo plano: não conta tempo).
 */
export const SITUACAO = new Proxy(
  {},
  {
    get: (_, k) => TEXTOS.situacao[k],
    has: (_, k) => k in TEXTOS.situacao,
  },
);

/**
 * A dica da etiqueta "tarefa rodando" (spec 035): desde quando e até quando a tarefa conta no
 * máximo (`tarefa_desde`, `tarefa_ate`); depois da notificação de fim, até o Claude responder a ela.
 */
export function dicaDaTarefa(t) {
  if (t?.tarefa_desde === null || t?.tarefa_desde === undefined) return null;
  // a hora do relógio ("10:12")
  const hora = (ms) => {
    const d = new Date(ms);
    return `${dois(d.getHours())}:${dois(d.getMinutes())}`;
  };
  const desde = hora(t.tarefa_desde);
  return t.tarefa_ate ? TEXTOS.dicaTarefa(desde, hora(t.tarefa_ate)) : TEXTOS.dicaTarefaAcabou(desde);
}

/** A situação é um lembrete (o timer parado com uma sessão que espera você, ou em segundo plano)? */
export const ehLembrete = (s) => s === 'esperando' || s === 'segundo_plano';

/**
 * O lembrete ainda fica à vista neste lugar? `limiteMin`: o tempo dos Ajustes "Esperando você"
 * (0 = até a virada do dia, que o núcleo já corta), contado do fim de turno mais recente
 * (`espera_ultima`; rodada 13).
 */
export function lembreteVisivel(t, agora, limiteMin) {
  if (!limiteMin) return true;
  const ultima = t?.espera_ultima;
  return ultima !== null && ultima !== undefined && agora - ultima < limiteMin * 60_000;
}

/** O estado do Claude como segunda parte da etiqueta do manual ("manual + esperando você"). */
const SEGUNDA = new Proxy(
  {},
  {
    get: (_, k) => TEXTOS.situacaoSegunda[k],
    has: (_, k) => k in TEXTOS.situacaoSegunda,
  },
);

/**
 * O "esperando você" numa das partes da etiqueta do `etiquetaComposta` (sozinho, "pausado · …" ou
 * "▶ ligado · …"): o predicado só, do recolhido do dock e do número das abas do dock (spec 038).
 */
export const esperaVoce = (e) => e?.p1.k === 'esperando' || e?.p2?.k === 'esperando';

/** As situações do timer que conta (ou está parado) pelo programa ou pelo site em foco (spec 016). */
const SITUACOES_DA_JANELA = new Set(['usando', 'pausado_ate_sair', 'encerrado_hoje']);

/**
 * A parte da etiqueta de uma situação da janela (spec 016), com o nome do programa ou do site
 * (`t.programa`): "usando Blender" nas duas formas; o ⏸ ficando nele, "pausado" na curta e "pausado
 * até sair do Blender" na longa (e sempre na dica: a mesma pausa e o mesmo tom do pausado); o ■,
 * "encerrado hoje".
 */
function parteDaJanela(t, k, forma) {
  const nome = t.programa ?? '';
  if (k === 'usando') return { k, texto: TEXTOS.usandoPrograma(nome) };
  if (k === 'encerrado_hoje') return { k, texto: TEXTOS.encerradoHoje };
  const longa = TEXTOS.pausadoAteSair(nome);
  return { k: 'pausado', texto: forma === 'longa' ? longa : TEXTOS.pausado, dica: longa };
}

/**
 * A etiqueta do timer (rodada 14). Com o ▶ manual (ou a reunião manual) rodando, as duas partes:
 * o manual e o que o Claude faz no timer ("manual + Claude", "manual + esperando você", "reunião +
 * segundo plano"...), porque o fim do Claude não pausa o manual e o aviso não pode se perder. Sem
 * o manual, a situação de sempre, numa parte só (`forma` "curta" ou "longa"). O lembrete
 * ("esperando você", "segundo plano") some depois de `limiteMin` (o tempo de cada lugar).
 * { p1: { k, texto }, p2: { k, texto } | null, texto, dica? } ou nulo sem nada para mostrar. A
 * `dica` (spec 035) vem com a "tarefa rodando": desde quando e até quando.
 */
export function etiquetaComposta(t, agora, limiteMin, forma = 'curta') {
  const manual = t?.manual_atividade_id !== null && t?.manual_atividade_id !== undefined;
  // o pausado do dock recolhido: "pausado + esperando você" (revisão da rodada 14)
  const pausado = Boolean(t?.pausado);
  let claude = t?.situacao_claude ?? null;
  if (claude === null && t?.situacao_claude === undefined) {
    // um snapshot de antes da rodada 14: a situação dele, sem a parte do manual
    const s = situacaoDoTimer(t);
    claude = s === 'reuniao_claude' ? 'trabalhando' : s in SEGUNDA ? s : null;
  }
  if (ehLembrete(claude) && !lembreteVisivel(t, agora, limiteMin)) claude = null;
  // spec 016: a janela em foco (o núcleo põe o Claude trabalhando e a leitura na frente dela; o
  // lembrete do Claude vem junto, na segunda parte)
  const janela = SITUACOES_DA_JANELA.has(t?.situacao) && (!claude || ehLembrete(claude)) ? t.situacao : null;
  if (janela && !manual) {
    const p1 = parteDaJanela(t, janela, forma);
    const p2 = ehLembrete(claude) ? { k: claude, texto: SEGUNDA[claude] } : null;
    const juntar = (a) => (p2 ? `${a} · ${p2.texto}` : a);
    const e = { p1: { k: p1.k, texto: p1.texto }, p2, texto: juntar(p1.texto) };
    return p1.dica ? { ...e, dica: juntar(p1.dica) } : e;
  }
  if (pausado) {
    // pausado, só o lembrete do Claude entra na segunda parte
    const p2 = ehLembrete(claude) ? { k: claude, texto: SEGUNDA[claude] } : null;
    const pausado = TEXTOS.pausado;
    return { p1: { k: 'pausado', texto: pausado }, p2, texto: p2 ? `${pausado} · ${p2.texto}` : pausado };
  }
  // a "tarefa rodando" leva a dica com desde quando e até quando (spec 035)
  const comDica = (e) => (claude === 'tarefa' ? { ...e, dica: dicaDaTarefa(t) ?? e.texto } : e);
  if (manual) {
    const p1 = t.manual_atividade_id === REUNIAO ? { k: 'reuniao', texto: TEXTOS.reuniaoMin } : { k: 'manual', texto: TEXTOS.manual };
    // spec 016: "▶ ligado · usando Blender"
    const p2 = claude ? { k: claude, texto: SEGUNDA[claude] } : janela === 'usando' ? parteDaJanela(t, janela, forma) : null;
    // spec 009: "▶ ligado · lendo"
    return comDica({ p1, p2, texto: p2 ? `${p1.texto} · ${p2.texto}` : p1.texto });
  }
  if (!claude) return null;
  const texto = SITUACAO[claude][forma];
  return comDica({ p1: { k: claude, texto }, p2: null, texto });
}

/** A situação para mostrar num lugar com o tempo `limiteMin` (o lembrete vencido some). */
export function situacaoNaTela(t, agora, limiteMin) {
  const s = situacaoDoTimer(t);
  return ehLembrete(s) && !lembreteVisivel(t, agora, limiteMin) ? null : s;
}

/**
 * A situação do timer para a etiqueta: a do núcleo, e "reuniao_claude" quando a reunião roda com o
 * Claude trabalhando junto (um trecho do Claude aberto no timer).
 */
export function situacaoDoTimer(t) {
  const s = t?.situacao ?? null;
  if (s === 'reuniao' && (t.trechos ?? []).some((x) => x.origem === 'claude' && (x.fim === null || x.fim === undefined))) return 'reuniao_claude';
  return s;
}

/**
 * Há o que encerrar (■)? O timer rodando, ou parado com o lembrete "esperando você". Encerrado
 * e parado, não há mais nada: o ■ some (ou fica apagado, onde a fileira de botões é fixa).
 */
export const podeEncerrar = (t) => Boolean(t?.rodando || ehLembrete(t?.situacao));

/** Posição em % na régua das `horaIni` às `horaFim`, recortada em 0–100. */
export function posicaoNaLinha(inicio, fim, diaInicio, horaIni = 8, horaFim = 19) {
  const zero = diaInicio + horaIni * H;
  const vao = (horaFim - horaIni) * H;
  const pct = (t) => Math.min(100, Math.max(0, ((t - zero) / vao) * 100));
  const left = pct(inicio);
  return { left, width: Math.max(0, pct(fim) - left) };
}

/**
 * Régua do dia em horas desde a meia-noite: 8h–19h, estendida para caber os trechos
 * (nunca antes de 0h nem depois de 36h). Trecho aberto vai até `agora`.
 */
export function reguaDoDia(trechos, diaInicio, agora) {
  let ini = 8;
  let fim = 19;
  for (const t of trechos) {
    ini = Math.min(ini, Math.floor((t.inicio - diaInicio) / H));
    fim = Math.max(fim, Math.ceil(((t.fim ?? agora) - diaInicio) / H));
  }
  return { ini: Math.max(0, ini), fim: Math.min(36, fim) };
}

/**
 * Blocos de um timer na régua (`horaIni`–`horaFim`), por ordem de início:
 * [{ left, width, manual, atividade, titulo }] em %. `manual` = play do usuário (bloco
 * listrado); `atividade` = o id da atividade do trecho; `titulo` = a dica do bloco ("09:30–11:00 ·
 * Claude trabalhando · 1h 30min", com " · reunião" quando `atividades` é dada e a atividade não é
 * a padrão do timer).
 */
export function trechosDoDia(timer, diaInicio, agora, horaIni = 8, horaFim = 19, atividades = null) {
  return [...timer.trechos]
    .sort((a, b) => a.inicio - b.inicio)
    .map((t) => {
      const { left, width } = posicaoNaLinha(t.inicio, t.fim ?? agora, diaInicio, horaIni, horaFim);
      const atividade = t.atividade_id ?? TRABALHO;
      const outra = atividades && atividade !== (timer.atividade_padrao_id ?? TRABALHO);
      const nome = outra ? atividades.find((a) => a.id === atividade)?.nome : null;
      const titulo = tituloDoTrecho(t, diaInicio, agora) + (nome ? ` · ${minusculas(nome)}` : '');
      return { left, width, manual: t.origem === 'manual', atividade, titulo };
    });
}

/**
 * As atividades que tiveram trecho entre os timers dados, na ordem da lista: a linha do tempo
 * pinta as atividades (e mostra a legenda) só quando há mais de uma.
 */
export function atividadesDosTrechos(timers, atividades) {
  const ids = new Set(timers.flatMap((t) => t.trechos.map((x) => x.atividade_id ?? TRABALHO)));
  return (atividades ?? []).filter((a) => ids.has(a.id));
}

/**
 * Spec 001: o aviso do dock quando a leitura no app do Claude falha (`snap.leitura_app`), uma vez
 * por falha: `{ chave, texto }`, ou `null` (ok, sem uso ou já avisada: `avisada` é a chave da
 * última avisada).
 */
export function avisoDaLeituraApp(l, avisada, diaInicio) {
  if (l?.estado !== 'falhando' || l.desde === null || l.desde === undefined) return null;
  const chave = String(l.desde);
  if (chave === avisada) return null;
  return { chave, texto: TEXTOS.avisoLeituraApp(quandoDaFalha(l.desde, diaInicio)) };
}

/**
 * Spec 037: o aviso de uma vez da contagem anônima no dock: `{ texto }` enquanto a pessoa não
 * respondeu ("Entendi" ou "Desligar a contagem"; `contagem_avisada`), com a contagem e a busca
 * automática ligadas e fora do perfil de teste; senão, `null`. Até a resposta, nenhum pedido sai
 * (D2, no núcleo).
 */
export function avisoDaContagem(config, teste = PERFIL_TESTE) {
  if (!config || teste) return null;
  if (config.contar_copia === false || config.atualizar_auto === false || config.contagem_avisada === true) return null;
  return { texto: TEXTOS.avisoContagem(NOME_APP) };
}

/**
 * Spec 034: o instante de "falhando desde": só a hora, se é do dia de hoje (desde `diaInicio`); de
 * antes (a falha agora continua depois de reabrir o Chronn), "ontem 14:20" ou "13/12 15:02".
 */
export function quandoDaFalha(ms, diaInicio) {
  const hora = horaDoDia(ms, diaInicio);
  if (ms >= diaInicio) return hora;
  const dias = Math.ceil((diaInicio - ms) / (24 * H));
  if (dias <= 1) return TEXTOS.ontemHora(hora);
  // o meio daquele dia, para a data não depender do fuso
  return `${dataCurta(new Date(diaInicio - dias * 24 * H + 12 * H), false)} ${hora}`;
}

/** Spec 036: o nome do lugar dos hooks nos textos ("Windows" ou o nome da distro). */
export const nomeDoLugar = (lugar) => (lugar === 'windows' ? TEXTOS.lugarWindows : String(lugar ?? ''));

/**
 * Spec 036: os avisos dos hooks no dock ainda não mostrados (`vistos`: as chaves já mostradas),
 * na ordem: `{ chave, texto, lugar, tipo }`. `tipo`: "pergunta" (os hooks saíram e o Chronn não vai
 * religar sozinho: "Religar" e "Religar sempre sozinho"), "antigos" (os hooks de outra versão, que
 * só o clique atualiza, decisão 15: só o "Religar"), "briga" e "falhou" (a escrita que falhou, ou o
 * WSL que não respondeu: com o "Religar"), "problema" (link ou JSON inválido: com o "Entendi") ou
 * "religado" (religados sozinhos: sem botão). Uma vez por saída: a chave é o lugar, o "desde", o
 * problema e se são de outra versão. O lugar que o Chronn vai religar sozinho daqui a pouco não
 * pergunta: avisa quando religar.
 */
export function avisosDosHooks(s, vistos) {
  const out = [];
  const textoDoProblema = { link: TEXTOS.hooksLink, invalido: TEXTOS.hooksInvalido, briga: TEXTOS.hooksBriga };
  for (const f of s?.hooks_fora ?? []) {
    if (f.religa_sozinho) continue;
    // os antigos que o kit tirou de vez são outra conversa (spec 036, revisão M4)
    const chave = `fora:${f.lugar}:${f.desde}:${f.problema ?? ''}${f.antigos ? ':antigos' : ''}`;
    if (vistos.has(chave)) continue;
    const l = nomeDoLugar(f.lugar);
    const p = f.problema;
    // a briga e a falha (a escrita, ou o WSL que não respondeu) oferecem "Religar"; link e JSON
    // inválido, só "Entendi" (o Chronn não mexe)
    // os de outra versão só mudam com o clique (decisão 15): o "Religar sempre sozinho" não vale
    const tipo = !p ? (f.antigos ? 'antigos' : 'pergunta') : p === 'briga' || p === 'falhou' ? p : 'problema';
    const sairam = f.antigos ? TEXTOS.hooksDeOutraVersao : TEXTOS.hooksSairam;
    const texto = !p ? sairam(l) : (textoDoProblema[p] ?? TEXTOS.hooksFalhou)(l);
    out.push({ chave, texto, lugar: f.lugar, tipo });
  }
  for (const r of s?.hooks_religados ?? []) {
    const chave = `religado:${r.lugar}:${r.em}`;
    if (vistos.has(chave)) continue;
    out.push({ chave, texto: TEXTOS.hooksReligados(nomeDoLugar(r.lugar), horaDoDia(r.em, s.dia_inicio)), lugar: r.lugar, tipo: 'religado' });
  }
  return out;
}

/** Spec 036: a última vez que os hooks foram religados (Ajustes → Claude Code). */
export function ultimaVezDosHooks(cfg, diaInicio) {
  const ms = cfg?.hooks_religados_em;
  if (ms === null || ms === undefined) return TEXTOS.religadosNunca;
  const quando = ms >= diaInicio ? TEXTOS.hojeAs(horaDoDia(ms, diaInicio)) : quandoDaFalha(ms, diaInicio);
  return TEXTOS.religadosUltima(nomeDoLugar(cfg.hooks_religados_onde), quando);
}

/** "09:12": hora local do instante, contada da meia-noite `diaInicio`. */
export function horaDoDia(ms, diaInicio) {
  // dá a volta no relógio para os dois lados (instante antes da meia-noite ou depois das 24h)
  const min = ((Math.floor((ms - diaInicio) / M) % 1440) + 1440) % 1440;
  return `${dois(Math.floor(min / 60))}:${dois(min % 60)}`;
}

/** "09:30–11:00 · Claude trabalhando · 1h 30min"; trecho aberto termina em "agora". */
export function tituloDoTrecho(trecho, diaInicio, agora) {
  const aberto = trecho.fim === null || trecho.fim === undefined;
  const fim = aberto ? agora : trecho.fim;
  const ate = aberto ? TEXTOS.agora : horaDoDia(fim, diaInicio);
  return `${horaDoDia(trecho.inicio, diaInicio)}–${ate} · ${TEXTOS.origem(trecho.origem)} · ${curto(fim - trecho.inicio)}`;
}

/** A primeira letra maiúscula ("terça" → "Terça"). */
const capitular = (s) => (s ? s[0].toLocaleUpperCase(localeAtual()) + s.slice(1) : s);

/**
 * "2026-11-17" → "Terça, 17 nov" (em inglês, "Tuesday, Nov 17"): o dia da semana e o mês pelo
 * `Intl` no idioma de agora (rodada 23). Em português, sem o "-feira" e sem o ponto do mês.
 */
export function dataDoDia(dia) {
  const [a, m, d] = dia.split('-').map(Number);
  const data = new Date(Date.UTC(a, m - 1, d));
  const loc = localeAtual();
  const fmt = (o) => new Intl.DateTimeFormat(loc, { timeZone: 'UTC', ...o }).format(data);
  if (loc.startsWith('pt')) {
    const sem = capitular(fmt({ weekday: 'long' }).replace(/-feira$/, ''));
    return `${sem}, ${d} ${fmt({ month: 'short' }).replace('.', '')}`;
  }
  return `${fmt({ weekday: 'long' })}, ${fmt({ month: 'short', day: 'numeric' })}`;
}

/**
 * A data curta de um instante local, para o "desde …": "15/11" (de outro ano, "15/11/2025"); em
 * inglês, "Nov 15" ("Nov 15, 2025").
 */
function dataCurta(z, comAno) {
  const loc = localeAtual();
  if (loc.startsWith('pt')) return `${dois(z.getDate())}/${dois(z.getMonth() + 1)}${comAno ? `/${z.getFullYear()}` : ''}`;
  return new Intl.DateTimeFormat(loc, { month: 'short', day: 'numeric', ...(comAno ? { year: 'numeric' } : {}) }).format(z);
}

/**
 * A data e a hora de um backup, do ISO local que o núcleo manda ("2026-11-05T09:30"): "05/11/2026
 * 09:30"; em inglês, "Nov 5, 2026 09:30", com o mês por extenso para não confundir dia e mês
 * (rodada 23, revisão I1). Um texto que não é ISO passa como veio.
 */
export function dataDoBackup(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(iso ?? ''));
  if (!m) return String(iso ?? '');
  const [, a, mes, d, h, min] = m;
  const loc = localeAtual();
  if (loc.startsWith('pt')) return `${d}/${mes}/${a} ${h}:${min}`;
  const data = new Date(Date.UTC(Number(a), Number(mes) - 1, Number(d)));
  const dia = new Intl.DateTimeFormat(loc, { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(data);
  return `${dia} ${h}:${min}`;
}

/**
 * Quantos timers o dock recolhido mostra (Ajustes → Dock, spec 030): o `dock_max` da config, de 1
 * a 6; fora disso ou sem ele, 4 (o de antes).
 */
export function maxDoDock(snap) {
  const n = snap?.config?.dock_max;
  return Number.isInteger(n) && n >= 1 && n <= 6 ? n : 4;
}

/** Os tamanhos do dock (Ajustes → Dock, spec 030): o `data-tamanho` do <html> do dock e do aviso. */
const TAMANHOS_DO_DOCK = ['normal', 'grande', 'maior'];

/** O tamanho do dock da config; um valor desconhecido (ou nenhum) é o normal (spec 030). */
export function tamanhoDoDock(snap) {
  const t = snap?.config?.dock_tamanho;
  return TAMANHOS_DO_DOCK.includes(t) ? t : 'normal';
}

/** A forma do dock recolhido (Ajustes → Dock, spec 039): "coluna", ou "linha" em qualquer outro caso. */
export const formaDoDock = (snap) => (snap?.config?.dock_forma === 'coluna' ? 'coluna' : 'linha');

/** O que o dock recolhido mostra (Ajustes → Dock, spec 039, US 039.5). */
const MOSTRAS_DO_DOCK = ['tudo', 'siglas', 'so_total'];

/** O que o dock recolhido mostra, da config; um valor desconhecido (ou nenhum) é "tudo". */
export function mostraDoDock(snap) {
  const m = snap?.config?.dock_mostra;
  return MOSTRAS_DO_DOCK.includes(m) ? m : 'tudo';
}

// ---- a sigla do timer (spec 039, US 039.5) ----

/** Quantos caracteres (como a pessoa os vê) cabem na sigla escrita. */
const SIGLA_MAX = 3;

/** O texto em caracteres como a pessoa os vê: um emoji com cor de pele ou uma bandeira conta um. */
const grafemas = (s) => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].map((x) => x.segment);

/** A sigla escrita no campo: sem espaços nas pontas e até 3 caracteres; vazia quando não há nada. */
export const siglaEscrita = (texto) => grafemas(String(texto ?? '').trim()).slice(0, SIGLA_MAX).join('').trim();

/** As palavras de ligação que a sigla sozinha pula, em português e em inglês. */
const LIGACOES = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'of', 'the', 'and']);

/**
 * A sigla sozinha de um nome, em duas partes: `base`, a sigla ("Site novo", SN; "Inglês", IN), e
 * `resto`, as letras que sobram para separar duas iguais, a partir da última usada ("ovo", e depois
 * as da primeira palavra). Só letras e números contam (com os acentos deles); sem nenhum, o
 * primeiro caractere do nome.
 */
function partesDaSigla(nome) {
  const texto = String(nome ?? '').normalize('NFC').trim();
  const todas = texto
    .split(/\s+/)
    .map((p) => p.match(/[\p{L}\p{N}]\p{M}*/gu) ?? [])
    .filter((p) => p.length);
  const uteis = todas.filter((p) => !LIGACOES.has(p.join('').toLowerCase()));
  const [a, b, ...mais] = uteis.length ? uteis : todas;
  const maiusculas = (letras) => letras.map((l) => l.toLocaleUpperCase(localeAtual()));
  if (!a) return { base: grafemas(texto)[0] ?? '', resto: [] };
  if (!b) return { base: maiusculas(a.slice(0, 2)).join(''), resto: maiusculas(a.slice(2)) };
  return { base: maiusculas([a[0], b[0]]).join(''), resto: maiusculas([...b.slice(1), ...mais.flat(), ...a.slice(1)]) };
}

/** A sigla de um timer: a escrita (como foi escrita) ou, sem ela, a sozinha, das iniciais do nome. */
export const siglaDoTimer = (nome, sigla = null) => siglaEscrita(sigla) || partesDaSigla(nome).base;

/**
 * As siglas dos timers à vista no dock: um Map do id para a sigla. A escrita nunca muda; a sozinha
 * que repete outra ganha mais uma letra do nome (SN e SNO). Entre duas sozinhas, quem ganha a letra é
 * a do timer mais novo (o id maior), e não a que vem depois no dock: a ordem do dock muda a cada ⏸, e
 * as duas siglas trocariam de dono.
 */
export function siglasDoDock(timers) {
  const chave = (s) => s.toLocaleUpperCase(localeAtual());
  const siglas = new Map(timers.map((t) => [t.id, siglaEscrita(t.sigla)]));
  const usadas = new Set([...siglas.values()].filter(Boolean).map(chave));
  for (const t of [...timers].sort((x, y) => x.id - y.id)) {
    if (siglas.get(t.id)) continue;
    const { base, resto } = partesDaSigla(t.nome);
    const maiores = usadas.has(chave(base)) ? resto.map((l) => base + l) : [];
    const sigla = maiores.find((s) => !usadas.has(chave(s))) ?? maiores[0] ?? base;
    usadas.add(chave(sigla));
    siglas.set(t.id, sigla);
  }
  return siglas;
}

/**
 * Os timers pausados (o ⏸ ou a inatividade; o ■ não) há menos de `limiteMin` (`pausado_dock_min`,
 * 10 min por padrão; 0 = sai na hora; rodada 14), do ⏸ mais recente ao mais antigo.
 */
function pausados(timers, agora, limiteMin) {
  if (!limiteMin) return [];
  return timers
    .filter((t) => !t.rodando && !t.encerrado && t.pausado_em !== null && t.pausado_em !== undefined && agora - t.pausado_em < limiteMin * 60_000)
    .sort((a, b) => b.pausado_em - a.pausado_em || a.id - b.id);
}

/**
 * Os timers parados com uma sessão esperando você (ou em segundo plano), da que terminou antes à
 * mais recente; no dock recolhido, só os que ainda ficam à vista (`espera_dock_min`, 30 min por
 * padrão; rodada 13).
 */
function lembretes(timers, agora, limiteMin) {
  return timers
    .filter((t) => !t.rodando && ehLembrete(t.situacao) && lembreteVisivel(t, agora, limiteMin))
    .sort((a, b) => (a.espera_desde ?? Infinity) - (b.espera_desde ?? Infinity) || a.id - b.id);
}

/** Quantos lembretes (os parados: pausados, "esperando você", "segundo plano") não couberam no dock recolhido. */
export function lembretesDeFora(snap, comSituacao = false, agora = snap.agora) {
  return timersDeFora(snap, comSituacao, agora).filter((t) => !t.rodando).length;
}

/**
 * Todos os timers do dock recolhido, na ordem dele: os que rodam (`rodandoNaOrdem`), depois os
 * pausados, depois os lembretes. O recolhido mostra os primeiros até o `maxDoDock`. Numa aba de
 * espaço, o `snap` do dock já vem só com os timers dela (o `snapDoRecolhido`, spec 040).
 */
function naOrdemDoDock(snap, agora, comSituacao) {
  const todos = snap.grupos.flatMap((g) => g.timers);
  return [...rodandoNaOrdem(todos), ...parados(snap, todos, agora, comSituacao)];
}

/** Os timers que não couberam no dock recolhido, na ordem (spec 030: os que rodam também). */
function timersDeFora(snap, comSituacao, agora) {
  return naOrdemDoDock(snap, agora, comSituacao).slice(maxDoDock(snap));
}

/** Quantos pontos o sinal do "Só o total" mostra; os outros timers que rodam viram um "+N". */
const PONTOS_DO_SINAL = 3;

/**
 * O sinal do dock recolhido em "Só o total" (spec 039, US 039.5): a cor de cada timer que roda (até
 * 3), quantos mais rodam e quantos esperam você (um que roda pode também esperar). São os timers do
 * recolhido (`naOrdemDoDock`), sem o limite dele. `dica`: quais são ("2 rodando: Site novo e Inglês ·
 * 1 esperando você: App mobile"); `leitor`: o que o leitor de tela ouve ("2 rodando, 1 esperando
 * você"). Nulo sem nada rodando nem esperando.
 */
export function sinalDoDock(snap, comSituacao = false, agora = snap.agora) {
  const todos = naOrdemDoDock(snap, agora, comSituacao);
  const rodando = todos.filter((t) => t.rodando);
  const esperando = comSituacao ? todos.filter((t) => esperaVoce(etiquetaComposta(t, agora, esperaDoDock(snap)))) : [];
  const partes = [
    [rodando, TEXTOS.fora.dicaRodando],
    [esperando, TEXTOS.fora.dicaEsperando],
  ].filter(([ts]) => ts.length);
  if (!partes.length) return null;
  const nomes = (ts) => new Intl.ListFormat(localeAtual(), { type: 'conjunction' }).format(ts.map((t) => t.nome));
  return {
    cores: rodando.slice(0, PONTOS_DO_SINAL).map((t) => t.cor),
    mais: Math.max(0, rodando.length - PONTOS_DO_SINAL),
    esperando: esperando.length,
    dica: partes.map(([ts, texto]) => `${texto(ts.length)}: ${nomes(ts)}`).join(' · '),
    leitor: partes.map(([ts, texto]) => texto(ts.length)).join(', '),
  };
}

/** O tempo do pausado no dock recolhido (Ajustes → "Lembretes no dock"; 10 min sem config). */
const pausadoDoDock = (snap) => snap.config?.pausado_dock_min ?? 10;

/**
 * Os parados do dock recolhido, depois dos rodando: primeiro os pausados (com o ▶ para retomar;
 * rodada 14), depois os lembretes "esperando você" (só com `comSituacao`), sem repetir.
 */
function parados(snap, todos, agora, comSituacao) {
  const p = pausados(todos, agora, pausadoDoDock(snap)).map((t) => ({ ...t, pausado: true }));
  const l = comSituacao ? lembretes(todos, agora, esperaDoDock(snap)).filter((t) => !p.some((x) => x.id === t.id)) : [];
  return [...p, ...l];
}

/**
 * O "+N" do dock recolhido: todo timer que ficou de fora (spec 030: os que rodam também), nesta
 * ordem e só com as partes que existem, "rodando · pausado · esperando · segundo plano" (o
 * "segundo plano" à parte do "esperando você", revisão da rodada 13). { texto: "+1 rodando · +1
 * esperando", dica, partes: [{ texto, vez }] } (`vez`: a parte "esperando", a sua vez, que vai no
 * coral) ou nulo sem nada de fora.
 */
export function textoDosDeFora(snap, comSituacao = false, agora = snap.agora) {
  const fora = timersDeFora(snap, comSituacao, agora);
  if (!fora.length) return null;
  const ro = fora.filter((t) => t.rodando).length;
  const pa = fora.filter((t) => t.pausado).length;
  const sp = fora.filter((t) => !t.rodando && !t.pausado && t.situacao === 'segundo_plano').length;
  const esp = fora.length - ro - pa - sp;
  const f = TEXTOS.fora;
  const partes = [
    ro && { texto: f.rodando(ro), vez: false },
    pa && { texto: f.pausado(pa), vez: false },
    esp && { texto: f.esperando(esp), vez: true },
    sp && { texto: f.segundoPlano(sp), vez: false },
  ].filter(Boolean);
  const dicas = [ro && f.dicaRodando(ro), pa && f.dicaPausado(pa), esp && f.dicaEsperando(esp), sp && f.dicaSegundoPlano(sp)].filter(Boolean);
  return { texto: partes.map((p) => p.texto).join(' · '), dica: f.dica(dicas), partes };
}

/**
 * A dica do lembrete no dock recolhido: o que ele quer dizer e o que fazer. `comEncerrar`: o ■ está
 * no dock (spec 030; sem ele, a dica não manda usar o ■).
 */
export function dicaDoLembrete(t, comEncerrar = true) {
  if (t.pausado) return TEXTOS.dicaLembretePausado(t.nome);
  return t.situacao === 'segundo_plano'
    ? TEXTOS.dicaLembreteSegundoPlano(t.nome, comEncerrar)
    : TEXTOS.dicaLembreteEsperando(t.nome, comEncerrar);
}

/** O tempo do lembrete no dock recolhido (Ajustes → "Esperando você"; 30 min sem config). */
export const esperaDoDock = (snap) => snap.config?.espera_dock_min ?? 30;

/**
 * Os timers que rodam, na ordem do dock recolhido: o que começou antes vem antes (empate pelo id).
 * Também a ordem dos que rodam na faixa "Recentes" do expandido (spec 038), que não pula a cada ▶.
 */
export function rodandoNaOrdem(timers) {
  const inicio = (t) => Math.min(...t.trechos.filter((x) => x.fim === null).map((x) => x.inicio), Infinity);
  return timers
    .filter((t) => t.rodando)
    .map((t) => ({ t, ini: inicio(t) }))
    .sort((a, b) => a.ini - b.ini || a.t.id - b.t.id)
    .map(({ t }) => t);
}

/**
 * Timers do dock recolhido: [{ id, nome, cor, ms, desde, rodando, situacao }] (`ms`, o número do
 * timer; `desde`, "desde ontem 14:20", a dica dele). Primeiro os rodando, do que começou primeiro
 * (o trecho aberto mais antigo) ao mais recente; depois os pausados e, com `comSituacao`, os
 * parados com uma sessão esperando você (o lembrete), da que terminou antes (`espera_desde`). No
 * máximo o `maxDoDock` (4 por padrão; spec 030). Sem `comSituacao`, `situacao` vem nula.
 */
export function timersParaDock(snap, agora = snap.agora, comSituacao = false) {
  return naOrdemDoDock(snap, agora, comSituacao).slice(0, maxDoDock(snap)).map((t) => ({
    id: t.id,
    nome: t.nome,
    // spec 039: a sigla escrita (nula: a sozinha, do nome)
    sigla: t.sigla ?? null,
    cor: t.cor,
    ms: msDoTimer(t, agora),
    desde: desdeTexto(t.zerado_em, agora, snap.config?.corte_min ?? 0),
    rodando: t.rodando,
    situacao: comSituacao ? situacaoDoTimer(t) : null,
    // o pausado (rodada 14): fica com o ▶ e a etiqueta "pausado"
    pausado: Boolean(t.pausado),
    // a etiqueta de duas partes ("manual + esperando você"), com o tempo do recolhido
    etiqueta: comSituacao ? etiquetaComposta(t, agora, esperaDoDock(snap)) : null,
  }));
}

/**
 * Troca o texto do elemento só se mudou: o relógio anda a cada segundo, mas "1:32" e "6h 12min"
 * mudam uma vez por minuto, e escrever o mesmo texto ainda faz o WebView redesenhar.
 */
/** O tema escolhido segue o sistema? "sistema" (rodada 21) e "windows" (o nome de antes). */
export const segueOSistema = (tema) => tema !== 'claro' && tema !== 'escuro';

/**
 * O tema na tela: "claro" ou "escuro". "Sistema" (o padrão, rodada 21) segue o
 * `prefers-color-scheme` (`escuroDoSistema`).
 */
export const temaResolvido = (tema, escuroDoSistema) =>
  segueOSistema(tema) ? (escuroDoSistema ? 'escuro' : 'claro') : tema;

export function trocarTexto(el, texto) {
  if (el.textContent !== texto) el.textContent = texto;
}

/**
 * A dica (o `title` nativo) em linhas de no máximo `max` caracteres (rodada 19): o Chromium não
 * quebra a dica sozinho, e uma linha longa sai cortada na borda da tela. Quebra só entre palavras;
 * as quebras que já existem ficam, e uma palavra maior que o limite fica inteira numa linha. Passar
 * o texto já quebrado de novo dá o mesmo texto (o observador das páginas depende disso).
 */
export function quebrarDica(texto, max = 60) {
  return String(texto)
    .split('\n')
    .map((linha) => {
      if (linha.length <= max) return linha;
      const linhas = [];
      let atual = '';
      for (const p of linha.split(' ').filter(Boolean)) {
        if (!atual) atual = p;
        else if (atual.length + 1 + p.length <= max) atual += ` ${p}`;
        else {
          linhas.push(atual);
          atual = p;
        }
      }
      if (atual) linhas.push(atual);
      return linhas.join('\n');
    })
    .join('\n');
}

/**
 * O dock expandido recolhe quando a janela dele perde o foco (clicar fora)? Não com um diálogo
 * aberto nele, nem durante o redimensionamento, nem quando ele expandiu só para mostrar um
 * diálogo (esse recolhe quando o diálogo fecha).
 */
export function recolherAoPerderFoco({ expandido, dialogo, redimensionando, soPeloDialogo }) {
  return expandido === true && !dialogo && !redimensionando && !soPeloDialogo;
}

/** Texto de uma caixa "um por linha" → lista sem espaços nas pontas, sem vazias nem repetidas (sem diferenciar maiúsculas). */
export function linhas(texto) {
  const vistos = new Set();
  const v = [];
  for (const l of String(texto ?? '').split(/\r?\n/)) {
    const t = l.trim();
    const k = t.toLowerCase();
    if (t && !vistos.has(k)) {
      vistos.add(k);
      v.push(t);
    }
  }
  return v;
}

/** 180 → "3" (campos de tempo em minutos; a config guarda segundos). */
export function minutosDeSegundos(s) {
  return String(Math.round((s / 60) * 100) / 100);
}

/** "10" → 600; aceita vírgula. Nulo se o resultado não ficar entre 1 min (60 s) e `maxMin` (24 h). */
export function segundosDeMinutos(texto, maxMin = 1440) {
  const t = String(texto ?? '').trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const s = Math.round(Number(t) * 60);
  return Number.isFinite(s) && s >= 60 && s <= maxMin * 60 ? s : null;
}

/** Timers da lista que ainda não foram criados (sem diferenciar maiúsculas): o "Criar" de novo depois de uma falha. */
export function faltamCriar(nomes, jaCriados) {
  const feitos = new Set(jaCriados.map((n) => n.toLowerCase()));
  return nomes.filter((n) => !feitos.has(n.toLowerCase()));
}

/**
 * Um caminho do usuário abreviado para o texto corrido (rodada 18): `C:\\Users\\nome\\.claude\\settings.json`
 * → `~\\.claude\\settings.json`. A prévia do JSON continua exata (ela mostra o que será gravado).
 */
export const abreviarCaminho = (p) => String(p ?? '').replace(/^[A-Za-z]:[\\/]Users[\\/][^\\/]+(?=[\\/]|$)/i, '~');

/** Tamanho de arquivo para a tela: "820 B", "48 KB", "1,2 MB" ("1.2 MB" em inglês). */
export function tamanho(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const mb = bytes / (1024 * 1024);
  return `${(mb < 10 ? mb.toFixed(1) : Math.round(mb).toString()).replace('.', TEXTOS.decimal)} MB`;
}

const escAviso = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * A faixa de um aviso do dock na janela dos avisos (rodada 15): o texto e, se houver, o botão
 * (o "Desfazer").
 */
export const htmlDoAviso = (aviso) =>
  `<div class="faixa${aviso.botao2 ? ' dupla' : ''}" role="status"><span>${escAviso(aviso.texto)}</span>${
    aviso.botao2 ? `<button type="button" class="b2" data-qual="2">${escAviso(aviso.botao2)}</button>` : ''
  }${aviso.botao ? `<button type="button" data-qual="1">${escAviso(aviso.botao)}</button>` : ''}</div>`;
