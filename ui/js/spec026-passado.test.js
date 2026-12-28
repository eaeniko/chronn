// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 026 (US 026.1): "O que já passou", no primeiro uso e em Ajustes → Conexões.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEXTOS, definirIdioma } from './textos.js';
import * as P from './passado.js';

const fonte = (nome) => readFileSync(new URL(`./${nome}`, import.meta.url), 'utf8');
const H = 3_600_000;
const M = 60_000;
const em = (idioma, fn) => {
  definirIdioma(idioma);
  try {
    fn();
  } finally {
    definirIdioma('pt-BR');
  }
};
const timers = [{ id: 1, nome: 'Página inicial', grupo: 'Site' }, { id: 2, nome: 'Loja', grupo: 'Site' }];
const lido = {
  dias: 21,
  janela: 30,
  total_ms: 49 * H + 15 * M,
  pastas: [
    { pasta: 'D:\\p\\notas', nome: 'notas', ms: 40 * H, timer_id: null },
    { pasta: 'D:\\p\\site-novo', nome: 'site-novo', ms: 6 * H + 20 * M, timer_id: 1 },
    { pasta: 'D:\\p\\loja', nome: 'loja', ms: 2 * H + 55 * M, timer_id: 2 },
  ],
};

test('026.1: as pastas que já têm timer vêm primeiro, e as escolhas levam só a pasta e o timer', () => {
  const l = P.linhasDoPassado(lido);
  assert.deepEqual(l.map((x) => x.nome), ['site-novo', 'loja', 'notas']);
  assert.deepEqual(P.escolhasDoPassado(l), [{ pasta: 'D:\\p\\site-novo', timer_id: 1 }, { pasta: 'D:\\p\\loja', timer_id: 2 }]);
});

test('026.1: a conta do núcleo vai para as linhas com timer, e o botão soma o que elas mostram', () => {
  const l = P.linhasDoPassado(lido);
  P.porAConta(l, { linhas: [6 * H + 20 * M + 50_000, 55 * M + 50_000], total_ms: 7 * H + 16 * M + 40_000 });
  assert.deepEqual(l.map((x) => x.traz), [6 * H + 20 * M + 50_000, 55 * M + 50_000, null]);
  // 6h 20min + 55min, como na tela (os segundos de cada linha não fazem a soma parecer errada)
  assert.equal(P.totalDasLinhas(l), 7 * H + 15 * M);
  assert.equal(P.rotuloDeTrazer(P.totalDasLinhas(l)), 'Trazer 7h 15min');
  assert.equal(P.rotuloDeTrazer(0), 'Trazer');
  em('en', () => assert.equal(P.rotuloDeTrazer(7 * H + 15 * M), 'Bring in 7h 15m'));
});

test('026.1: o quadro: quantos dias, o total aproximado, as pastas e a explicação da estimativa', () => {
  const l = P.linhasDoPassado(lido);
  P.porAConta(l, { linhas: [6 * H + 20 * M, 0], total_ms: 6 * H + 20 * M });
  const h = P.corpoDoPassado(lido, l, timers);
  assert.match(h, /Achei 21 dias de trabalho nos apps que você conectou\./);
  assert.match(h, /<b class="pu-total mono">≈ 49h<\/b><span>somando 3 pastas, nos últimos 30 dias<\/span>/);
  assert.match(h, /<span class="pu-recente-nome" title="D:\\p\\site-novo">site-novo<\/span>\s*<small class="pu-recente-uso mono">6h 20min<\/small>/);
  // o que o timer já tem não vem de novo, e a linha diz
  assert.match(h, /title="D:\\p\\loja">loja<\/span>\s*<small class="pu-recente-uso">já está no timer<\/small>/);
  // sem timer escolhido, o tempo da pasta
  assert.match(h, /title="D:\\p\\notas">notas<\/span>\s*<small class="pu-recente-uso mono">40h 00min<\/small>/);
  assert.match(h, /<select data-passado="0" aria-label="Timer de site-novo"><option value="">—<\/option><option value="1" selected>Página inicial<\/option><option value="2">Loja<\/option><\/select>/);
  assert.match(h, /<select data-passado="2"[^>]*><option value="" selected>—<\/option>/);
  assert.match(h, /É uma estimativa: o Chronn guarda só os horários, nunca o texto nem a pasta, e conta pausas de até 5 min\. Por enquanto, ele lê o histórico do Claude Code\. Leitura e pausas daquele tempo não aparecem\./);
  assert.doesNotMatch(h, /data-pu="todas"/);
});

test('026.1: a pasta que já veio para um timer diz para qual, sem timer escolhido e em outro', () => {
  const trazido = { timer_id: 2, nome: 'Loja <1>' };
  const um = (timer_id, traz) => P.corpoDoPassado(lido, [{ pasta: 'D:\\p\\notas', nome: 'notas', ms: 40 * H, timer_id, traz, trazido }], timers);
  const diz = /<small class="pu-recente-uso" title="já veio para Loja &lt;1&gt;">já veio para Loja &lt;1&gt;<\/small>/;
  assert.match(um(null, null), diz);
  assert.match(um(1, 0), diz);
  // no mesmo timer, a frase de sempre; com tempo novo a trazer, o tempo
  assert.match(um(2, 0), /<small class="pu-recente-uso">já está no timer<\/small>/);
  assert.match(um(1, 20 * M), /<small class="pu-recente-uso mono">20min<\/small>/);
  em('en', () => assert.match(um(1, 0), />already in Loja &lt;1&gt;<\/small>/));
});

test('026.1: um dia, uma pasta e o total abaixo de 10 h', () => {
  assert.equal(P.maisOuMenos(9 * H + 41 * M), '≈ 9h 41min');
  assert.equal(P.maisOuMenos(48 * H + 31 * M), '≈ 49h');
  em('en', () => assert.equal(P.maisOuMenos(48 * H + 31 * M), '≈ 49h'));
  assert.equal(TEXTOS.puPassadoAchei(1), 'Achei 1 dia de trabalho nos apps que você conectou.');
  assert.equal(TEXTOS.puPassadoSomando(1, 1), 'somando 1 pasta, de hoje');
  assert.equal(TEXTOS.puPassadoSomando(2, 8), 'somando 2 pastas, nos últimos 8 dias');
});

test('026.1: com muitas pastas, as 12 primeiras (e todas as que já têm timer), e "Ver as outras"', () => {
  const muitas = (comTimer) => ({
    ...lido,
    pastas: Array.from({ length: 30 }, (_, i) => ({ pasta: `D:\\p\\${i}`, nome: `p${i}`, ms: H, timer_id: i < comTimer ? 1 : null })),
  });
  const conta = (h) => (h.match(/data-passado="/g) ?? []).length;
  let l = P.linhasDoPassado(muitas(2));
  assert.equal(conta(P.corpoDoPassado(muitas(2), l, timers)), 12);
  assert.match(P.corpoDoPassado(muitas(2), l, timers), /data-pu="todas">Ver as outras 18 pastas</);
  assert.equal(conta(P.corpoDoPassado(muitas(2), l, timers, true)), 30);
  assert.doesNotMatch(P.corpoDoPassado(muitas(2), l, timers, true), /data-pu="todas"/);
  l = P.linhasDoPassado(muitas(15));
  assert.equal(conta(P.corpoDoPassado(muitas(15), l, timers)), 15, 'nenhuma que entra na soma fica escondida');
  // 13 pastas: mostra a que sobra em vez de um botão para uma linha
  const treze = { ...lido, pastas: muitas(0).pastas.slice(0, 13) };
  assert.equal(conta(P.corpoDoPassado(treze, P.linhasDoPassado(treze), timers)), 13);
});

test('026.1: sem timer em nenhuma pasta, a tela diz o que falta para trazer', () => {
  const sem = { ...lido, pastas: lido.pastas.map((p) => ({ ...p, timer_id: null })) };
  assert.match(P.corpoDoPassado(sem, P.linhasDoPassado(sem), timers), /<p class="pu-sub">Escolha um timer nas pastas que quer trazer<\/p>/);
  assert.doesNotMatch(P.corpoDoPassado(lido, P.linhasDoPassado(lido), timers), /Escolha um timer/);
});

test('026.1: timers com o mesmo nome aparecem dentro do grupo deles', () => {
  const iguais = [{ id: 1, nome: 'Projeto', grupo: 'Padaria' }, { id: 2, nome: 'Reunião', grupo: 'Padaria' }, { id: 3, nome: 'Projeto', grupo: 'Loja <x>' }];
  const h = P.corpoDoPassado(lido, P.linhasDoPassado(lido), iguais);
  assert.match(h, /<optgroup label="Padaria"><option value="1" selected>Projeto<\/option><option value="2">Reunião<\/option><\/optgroup><optgroup label="Loja &lt;x&gt;"><option value="3">Projeto<\/option><\/optgroup>/);
});

test('026.1: procurando: o aviso com o giro, para quem usa leitor de tela também', () => {
  assert.match(P.corpoProcurando(), /<p class="dlg-p pu-procurando" role="status"><span class="giro" aria-hidden="true"><\/span>Procurando o trabalho dos últimos 30 dias…<\/p>/);
  assert.match(P.corpoProcurando(), /Com muito histórico, pode levar um minuto\. O resto do Chronn segue contando\./);
});

test('026.1: em Conexões: o botão, o que já foi trazido e o Desfazer de cada vez', () => {
  const ha = Date.UTC(2026, 11, 28, 15);
  const trazidos = [
    { importado_em: ha, total_ms: 43 * H + 25 * M, de: 0, ate: 1, timers: [{ timer_id: 1, nome: 'Página <1>', ms: 31 * H + 20 * M }, { timer_id: 2, nome: 'Loja', ms: 12 * H + 5 * M }] },
  ];
  const h = P.htmlTrazidos(trazidos, { conectado: true, temTimers: true });
  assert.match(h, /<b>Tempo de antes<\/b>/);
  assert.match(h, /data-aj="passado">Procurar…</);
  assert.match(h, /fica à parte: não entra no total do dia, no número do timer nem no lançado/i);
  assert.match(h, /<span class="aj-n">43h 25min<\/span>/);
  assert.match(h, /Página &lt;1&gt; 31h 20min · Loja 12h 05min/);
  assert.match(h, new RegExp(`data-aj="passado-desfazer" data-id="${ha}"[^>]*>Desfazer<`));
  // nada trazido: só o botão
  assert.doesNotMatch(P.htmlTrazidos([], { conectado: true, temTimers: true }), /aj-lista/);
  // sem o Claude Code conectado: o que já veio continua lá, sem o botão
  const sem = P.htmlTrazidos(trazidos, { conectado: false, temTimers: true });
  assert.doesNotMatch(sem, /data-aj="passado"/);
  assert.match(sem, /passado-desfazer/);
  assert.equal(P.htmlTrazidos([], { conectado: false, temTimers: true }), '');
  assert.equal(P.htmlTrazidos([], { conectado: true, temTimers: false }), '');
});

test('026.1: o passo entra depois das pastas, só com o app conectado e com timers', async () => {
  const pu = await import('./primeiro-uso.js');
  assert.deepEqual(pu.PASSOS_DO_PRIMEIRO_USO, ['boas-vindas', 'timers', 'claude', 'pastas', 'passado', 'windows', 'pronto']);
  assert.equal(pu.tituloDoPasso('passado'), '5 de 7 · O que já passou');
  assert.equal(pu.temPassoDoPassado({ claude: true, timers: 2 }), true);
  assert.equal(pu.temPassoDoPassado({ claude: false, timers: 2 }), false);
  assert.equal(pu.temPassoDoPassado({ claude: true, timers: 0 }), false);
  const f = fonte('primeiro-uso.js');
  // "Pular" e "Continuar" das pastas levam a ele
  assert.match(f, /aoCancelar: \(\) => depoisDasPastas\(\)/);
  assert.match(f, /feito\.pastas = await criarRegrasDasPastas\(linhasRecentes\);\s*await depoisDasPastas\(\);/);
});

test('026.1: a página manda só a pasta e o timer, e sair do passo para a leitura', () => {
  const f = fonte('passado.js');
  assert.match(f, /chamar\('passado_conta', \{ escolhas: escolhasDoPassado\(linhas\) \}\)/);
  assert.match(f, /chamar\('passado_trazer', \{ escolhas: escolhasDoPassado\(linhas\) \}\)/);
  assert.match(f, /aoFechar[\s\S]{0,120}chamar\('passado_parar'\)/);
  const a = fonte('ajustes.js');
  assert.match(a, /<div data-bloco="passado">/);
  assert.match(a, /case 'passado':/);
  assert.match(a, /case 'passado-desfazer':/);
});
