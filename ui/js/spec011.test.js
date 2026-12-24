// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 011: correções rápidas de design e de textos. Os consertos de layout (D20, D22, D25, D28,
// D30, D32) e os textos aprovados em 15/12 (a decisão 5), nos dois idiomas, na interface e no
// núcleo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEXTOS, DICIONARIOS, definirIdioma } from './textos.js';
import * as formato from './formato.js';
import { relogioGrande, desdeTexto, etiquetaComposta, TRABALHO } from './formato.js';
import {
  destino,
  perguntaSessaoNova,
  perguntaContaNova,
  mudarEscolha,
  esquecerEscolhas,
  ajusteDoTimer,
  marcaAjuste,
  marcaAjusteDaLinha,
  relogioFoco,
  usarAtividades,
} from './componentes.js';
import * as ajustes from './ajustes.js';
import { campoAjuste, comoEntrou, textoDaFaixaZerado, textoDaFaixaZeradoAtividade } from './editar.js';
import { visaoFoco } from './foco.js';
import { ICONES } from './icones.js';

const fonte = (nome) => readFileSync(new URL(`./${nome}`, import.meta.url), 'utf8');
const css = (nome) => readFileSync(new URL(`../css/${nome}`, import.meta.url), 'utf8');
const INDEX = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
// as funções novas pelo módulo: sem elas, cada teste falha sozinho (e não o arquivo inteiro)
const relogioDoRecolhido = (ms) => formato.relogioDoRecolhido(ms);
const campoDockBotoes = (atual) => ajustes.campoDockBotoes(atual);
const IDIOMA_RS = readFileSync(new URL('../../crates/nucleo/src/idioma.rs', import.meta.url), 'utf8');

/** Roda `f` com o idioma `id` e volta ao português (os outros testes contam com ele). */
function em(id, f) {
  definirIdioma(id);
  try {
    return f();
  } finally {
    definirIdioma('pt-BR');
  }
}

/** O corpo de uma regra do CSS (`seletor { … }`), ou nulo. */
const regra = (texto, seletor) => {
  const i = texto.indexOf(`${seletor} {`);
  return i < 0 ? null : texto.slice(i, texto.indexOf('}', i) + 1);
};

const S = 1000;
const M = 60 * S;
const H = 60 * M;
const AGORA = new Date(2026, 11, 15, 15, 0).getTime();
const ATIVIDADES = [
  { id: 1, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivada: false },
  { id: 2, nome: 'Reunião', cor: '#e8a23a', ordem: 1, arquivada: false },
];
usarAtividades(ATIVIDADES);

const timer = (o = {}) => ({
  id: 4,
  nome: 'Site',
  cor: '#5ec8f0',
  grupo_id: 10,
  espaco_id: 1,
  rodando: false,
  link_card: null,
  link_card_nome: null,
  atividade_padrao_id: TRABALHO,
  manual_atividade_id: null,
  trechos: [{ inicio: AGORA - 2 * H, fim: AGORA - H, origem: 'manual', atividade_id: 1 }],
  ajuste_ms: 0,
  ajustes: [],
  sessoes: [],
  zerado_em: 0,
  acumulado_antes: [],
  atividades_ocultas: [],
  ...o,
});
const grupo = (o = {}) => ({ id: 10, espaco_id: 1, nome: 'Clientes', cor: '#5ec8f0', link_projeto: null, card_padrao: null, timers: [], real_antes_ms: 0, ...o });
const CARD = 'https://sprints.zoho.com/team/x#itemdetails/P146/I7';

// ---- D30: o dock recolhido no primeiro minuto ----

test('D30: o relógio do dock recolhido mostra os segundos no primeiro minuto ("42 s"); o zero fica "0:00"', () => {
  assert.equal(relogioDoRecolhido(42 * S), '42 s');
  assert.equal(relogioDoRecolhido(59_999), '59 s');
  assert.equal(relogioDoRecolhido(60_000), '0:01');
  assert.equal(relogioDoRecolhido(2 * H + 5 * M), '2:05');
  assert.equal(relogioDoRecolhido(0), '0:00');
  assert.equal(relogioDoRecolhido(-5 * S), '0:00', 'nunca negativo');
  // abaixo de 1 s a tela diria "0 s": é o zero, e o zero fica "0:00"
  assert.equal(relogioDoRecolhido(999), '0:00');
  assert.equal(relogioDoRecolhido(1000), '1 s');
  em('en', () => {
    assert.equal(relogioDoRecolhido(42 * S), '42s');
    assert.equal(relogioDoRecolhido(60_000), '0:01');
    assert.equal(relogioDoRecolhido(0), '0:00');
  });
});

test('D30: o dock recolhido usa o relogioDoRecolhido no desenho e no tique; o expandido segue com o relogio', () => {
  const dock = fonte('dock.js');
  assert.match(dock, /<span class="t mono" data-hm="\$\{t\.id\}"[^\n]*?>\$\{relogioDoRecolhido\(t\.ms\)\}<\/span>/);
  assert.match(dock, /trocarTexto\(el, el\.dataset\.hm !== undefined \? relogioDoRecolhido\(ms\) : relogio\(ms\)\);/);
  assert.doesNotMatch(dock, /horaMin/, 'o recolhido não usa mais o horaMin');
  // o expandido: o relogio de sempre ("1:02:03")
  assert.match(dock, /data-tempo="\$\{t\.id\}"\$\{tituloDoTempo\(t, agora\)\}>\$\{relogio\(msDoTimer\(t, agora\)\)\}/);
});

// ---- D22: o relógio grande, o "contando desde" e o card só com card ----

test('D22: o relógio grande sem o zero à esquerda nas horas, como o do cartão', () => {
  assert.deepEqual(relogioGrande(2 * H + 23 * M + 16 * S), { hm: '2:23', s: '16' });
  assert.deepEqual(relogioGrande(58 * M + 10 * S), { hm: '0:58', s: '10' });
  assert.deepEqual(relogioGrande(12 * H + 5 * S), { hm: '12:00', s: '05' });
  // o painel do timer (e o cartão grande, que é o mesmo) e o Foco
  assert.match(relogioFoco(timer({ id: 7 }), AGORA), /<div class="clk mono" data-relogio="7">1:00<span>:00<\/span><\/div>/);
  const snap = { grupos: [grupo({ timers: [timer({ id: 7 })] })], espacos: [], atividades: ATIVIDADES, config: {} };
  assert.match(visaoFoco(snap, AGORA, new Set(), snap.grupos[0].timers[0], snap.grupos[0], 0), /<div class="clk mono" data-relogio="7">1:00<span>:00<\/span><\/div>/);
});

test('D22: "contando desde 00:00" no lugar de "desde hoje 00:00"; o "desde ontem" fica', () => {
  const hoje = new Date(2026, 11, 15, 0, 0).getTime();
  const ontem = new Date(2026, 11, 14, 14, 20).getTime();
  assert.equal(desdeTexto(hoje, AGORA), 'contando desde 00:00');
  assert.equal(desdeTexto(ontem, AGORA), 'desde ontem 14:20');
  em('en', () => {
    assert.equal(desdeTexto(hoje, AGORA), 'counting since 00:00');
    assert.equal(desdeTexto(ontem, AGORA), 'since yesterday 14:20');
  });
});

test('D22: "Onde estas horas vão" e a linha do card só com card no timer ou no grupo; as sessões e o "+ Ligar uma sessão" sempre', () => {
  // sem card nenhum: nem o título, nem o "Sem card definido · definir card" (o ✎ já tem o campo)
  const sem = destino(timer(), grupo());
  assert.doesNotMatch(sem, new RegExp(TEXTOS.ondeAsHorasVao));
  assert.doesNotMatch(sem, new RegExp(TEXTOS.semCard));
  assert.doesNotMatch(sem, /definir card/);
  assert.match(sem, /<button class="l add" data-acao="ligar-sessao" data-timer="4">\+ Ligar uma sessão<\/button>/);
  assert.match(destino(timer(), null), /data-acao="ligar-sessao"/, 'sem grupo também');
  // sem card, com sessões ligadas: as sessões continuam
  const ses = destino(timer({ sessoes: [{ id: 's1', nome: 'Site', cwd: 'D:\\proj\\site', estado: 'parada' }] }), grupo());
  assert.match(ses, /<h5 class="h5-ses">Sessões do Claude ligadas a este timer<\/h5>/);
  assert.match(ses, /data-acao="editar-sessao" data-sessao="s1"/);
  assert.doesNotMatch(ses, new RegExp(TEXTOS.ondeAsHorasVao));
  // com o card do timer: o título e a linha
  const com = destino(timer({ link_card: CARD, link_card_nome: 'Painel' }), grupo());
  assert.match(com, /<h5>Onde estas horas vão<\/h5>/);
  assert.match(com, /<span class="sn">Card: Painel · I7<\/span>/);
  assert.match(com, /data-acao="ligar-sessao"/);
  // com o card padrão (ou o projeto) do grupo: o título e a linha herdada
  const herdado = destino(timer(), grupo({ card_padrao: CARD, card_padrao_nome: 'Geral' }));
  assert.match(herdado, /<h5>Onde estas horas vão<\/h5>/);
  assert.match(herdado, /<div class="l inh"><span class="sn">Card padrão do grupo: Geral · I7<\/span>/);
});

test('D22: o "sem card" do Foco segue a mesma regra (o card ao lado do nome só com card)', () => {
  const sem = timer({ id: 7 });
  const com = timer({ id: 8, link_card: CARD, link_card_nome: 'Painel' });
  const g = grupo({ timers: [sem, com] });
  const snap = { grupos: [g], espacos: [], atividades: ATIVIDADES, config: {} };
  const semCard = visaoFoco(snap, AGORA, new Set(), sem, g, 0);
  assert.doesNotMatch(semCard, /class="chip"/);
  assert.doesNotMatch(semCard, new RegExp(`${TEXTOS.semCard}|${TEXTOS.ondeAsHorasVao}`));
  assert.match(semCard, /data-acao="ligar-sessao" data-timer="7"/);
  const comCard = visaoFoco(snap, AGORA, new Set(), com, g, 0);
  assert.match(comCard, /<span class="chip">Card: Painel · I7<\/span>/);
  assert.match(comCard, /<h5>Onde estas horas vão<\/h5>/);
  const herdado = visaoFoco({ ...snap, grupos: [{ ...g, card_padrao: CARD }] }, AGORA, new Set(), sem, { ...g, card_padrao: CARD }, 0);
  assert.match(herdado, /<span class="chip">Card padrão do grupo: Clientes · I7<\/span>/);
});

// ---- D28: a caixa "Sempre que for na pasta" antes dos botões ----

const pergunta = (o = {}) => ({
  id: 70,
  tipo: 'sessao_nova',
  sessao_id: 's9',
  sessao_nome: 'Plano do app',
  origem: 'claude-desktop',
  pasta: 'D:\\proj\\site\\app',
  pasta_curta: 'site\\app',
  pastas: [
    { pasta: 'D:\\proj\\site', curta: 'proj\\site', comecou: true },
    { pasta: 'D:\\proj\\site\\app', curta: 'site\\app', agora: true },
  ],
  opcoes: [
    ['ligar:3', 'Contar em App mobile'],
    ['outro', 'Outro timer…'],
    ['novo', '+ Novo timer…'],
    ['nao', 'Não contar'],
  ],
  ...o,
});
/** As posições das marcas no HTML, na ordem pedida (todas presentes). */
const posicoes = (h, marcas) => marcas.map((m) => (assert.ok(h.includes(m), m), h.indexOf(m)));
const emOrdem = (h, marcas) => {
  const p = posicoes(h, marcas);
  assert.deepEqual([...p].sort((a, b) => a - b), p, marcas.join(' < '));
};

test('D28: o bloco "Sempre que for na pasta" vem logo depois de Sessão / Aberta em / Pasta, antes dos botões', () => {
  esquecerEscolhas([]);
  // desmarcada: a caixa e a ajuda entre as linhas e os botões
  emOrdem(perguntaSessaoNova(pergunta()), ['class="sn-info"', 'class="sn-sempre"', 'data-pg-sempre', 'class="sn-ajuda"', 'class="o sn-o"', 'sn-principal']);
  // marcada: a lista das pastas também vem antes dos botões
  mudarEscolha({ dataset: { pergunta: '70', pgSempre: '', pasta: 'D:\\proj\\site\\app' }, checked: true });
  const marcada = perguntaSessaoNova(pergunta());
  emOrdem(marcada, ['class="sn-info"', 'class="sn-sempre"', 'class="sn-pastas"', 'class="sn-ajuda"', 'class="o sn-o"']);
  // a pasta de cima escolhida: o aviso dela também vem antes dos botões
  mudarEscolha({ dataset: { pergunta: '70', pgPasta: '' }, checked: true, value: 'D:\\proj\\site' });
  emOrdem(perguntaSessaoNova(pergunta()), ['class="sn-pastas"', TEXTOS.ajudaPastaDeCima, 'class="o sn-o"']);
  esquecerEscolhas([]);
  // a pasta larga (sem a lista): o aviso antes dos botões
  emOrdem(perguntaSessaoNova(pergunta({ pastas: [], pasta_larga: true })), ['class="sn-info"', 'class="sn-sempre"', 'Esta pasta é ampla demais', 'class="o sn-o"']);
  // o Chat (sem pasta): nada do bloco, e o cartão termina nos botões
  const chat = perguntaSessaoNova(pergunta({ origem: 'chat', pasta: null, pasta_curta: null, pastas: [] }));
  assert.doesNotMatch(chat, /sn-sempre/);
  assert.match(chat, /<div class="o sn-o">[\s\S]*<\/div>$/);
});

test('D28: o bloco sem a linha de cima; o espaço até os botões vem do margin-top do sn-o', () => {
  const dock = css('dock.css');
  const sempre = regra(dock, '.sn-sempre');
  assert.ok(sempre, '.sn-sempre');
  assert.doesNotMatch(sempre, /border-top|padding-top/);
  assert.match(regra(dock, '.sn-o'), /margin-top: var\(--e-3\);/);
  assert.match(regra(dock, '.dx-ask .sn-o'), /margin-top: var\(--e-2\);/);
});

// ---- D25: o título dos botões do dock recolhido ----

test('D25: "Botões do dock recolhido" à vista acima do controle, ligado ao grupo por aria-labelledby', () => {
  const h = campoDockBotoes('dois');
  assert.match(h, /^<div class="campo"><span id="aj-dock-botoes">Botões do dock recolhido<\/span>/);
  assert.match(h, /<div class="seg" role="radiogroup" aria-labelledby="aj-dock-botoes">/);
  assert.doesNotMatch(h, /aria-label=/);
  assert.match(h, /<input type="radio" name="dock_botoes" value="um"><span>Um botão, em etapas<\/span>/);
  assert.match(h, /<input type="radio" name="dock_botoes" value="dois" checked><span>Dois botões<\/span>/);
  em('en', () => assert.match(campoDockBotoes('um'), /<span id="aj-dock-botoes">Collapsed dock buttons<\/span>/));
  // a seção Dock usa o campo (nenhum grupo dock_botoes só com aria-label); o tamanho e os timers
  // no recolhido (spec 030), e antes deles a forma e o que ele mostra (spec 039), entram entre o modo e os botões
  const aj = fonte('ajustes.js');
  assert.match(aj, /\$\{campoDockModo\(c\.dock_modo\)\}\n\$\{campoDockForma\(c\.dock_forma\)\}\n\$\{campoDockMostra\(c\.dock_mostra\)\}\n\$\{campoDockTamanho\(c\.dock_tamanho\)\}\n\$\{campoDockMax\(c\.dock_max\)\}\n\$\{campoDockBotoes\(c\.dock_botoes\)\}\n/);
  assert.doesNotMatch(aj, /TEXTOS\.botoesDock\b/);
});

// ---- D20: o "Lançar o dia · em breve" sai do topo ----

test('D20: o topo sem o "Lançar o dia · em breve", sem o CSS e o JS que só serviam a ele', () => {
  assert.doesNotMatch(INDEX, /bt-lancar|class="lancar"|lancarDia|emBreve|cta-dica/);
  // o "+ Novo" fica sozinho no grupo de criar
  assert.match(INDEX, /<div class="l1-criar">\s*<button class="novo principal" id="bt-novo"[^\n]*<\/button>\s*<\/div>/);
  assert.doesNotMatch(css('app.css'), /\.lancar\b|l1-apertada|l1-sem-texto/);
  assert.doesNotMatch(fonte('painel.js'), /l1-apertada|l1-sem-texto/);
  for (const [id, d] of Object.entries(DICIONARIOS)) for (const k of ['lancarDia', 'emBreve', 'lancarDiaDica']) assert.equal(d[k], undefined, `${id}.${k}`);
  // o ícone fica no conjunto (a spec 024 vai usar)
  assert.ok(ICONES.lancar);
  // a dica do "Zerar na virada" não fala mais do botão que saiu (até a spec 024)
  // (spec 025, D26: o fim da ajuda foi para o "Saiba mais", a chave …Mais)
  assert.equal(DICIONARIOS['pt-BR'].zerarNaViradaDicaMais.endsWith('O total do dia e o relatório seguem por dia de qualquer jeito.'), true);
  assert.equal(DICIONARIOS.en.zerarNaViradaDicaMais.endsWith('The day total and the report go by day either way.'), true);
  for (const d of Object.values(DICIONARIOS)) assert.doesNotMatch(`${d.zerarNaViradaDica} ${d.zerarNaViradaDicaMais}`, /Lançar o dia|Log the day/);
});

// ---- D32: o anel de foco por dentro nas listas roláveis ----

test('D32: o item da lista rolável com o anel de foco por dentro (a .lista não corta)', () => {
  const dlg = css('dialogo.css');
  assert.match(regra(dlg, '.lista .it:focus-visible'), /outline-offset: -2px;/);
  assert.match(regra(dlg, '.lista'), /overflow-y: auto;/);
  // o item ativo da busca (spec 010) já desenha o anel por dentro
  assert.match(regra(dlg, '.it.ativo'), /box-shadow: inset 0 0 0 1px var\(--foco\);/);
});

// ---- os textos (a decisão 5) ----

test('textos: a faixa do zerar diz que nada foi apagado, nos dois idiomas', () => {
  assert.equal(textoDaFaixaZerado('Mudança'), 'Mudança zerado. Nada foi apagado.');
  assert.equal(textoDaFaixaZerado(null), 'Zerado. Nada foi apagado.');
  assert.equal(TEXTOS.zeradosTodos, 'Todos os timers zerados. Nada foi apagado.');
  assert.equal(TEXTOS.zeradosTodosDoEspaco('Pessoal'), 'Todos os timers de Pessoal zerados. Nada foi apagado.');
  assert.equal(textoDaFaixaZeradoAtividade('Site', 'reunião'), 'Site: só reunião voltou a 0:00. Nada foi apagado.');
  em('en', () => {
    assert.equal(textoDaFaixaZerado('Mudança'), 'Mudança reset. Nothing was deleted.');
    assert.equal(textoDaFaixaZerado(null), 'Reset. Nothing was deleted.');
    assert.equal(TEXTOS.zeradosTodos, 'All timers reset. Nothing was deleted.');
    assert.equal(TEXTOS.zeradosTodosDoEspaco('Personal'), 'All timers in Personal reset. Nothing was deleted.');
    assert.equal(textoDaFaixaZeradoAtividade('Site', 'meeting'), 'Site: only meeting went back to 0:00. Nothing was deleted.');
  });
});

test('textos: o ajuste é "ajuste +15 min" e "ajustado", nunca "à mão"', () => {
  const t = timer({ ajuste_ms: 15 * M, ajustes: [{ id: 1, delta_ms: 15 * M, motivo: 'reunião fora', atividade_id: 1, criado_em: AGORA - H }] });
  assert.deepEqual(ajusteDoTimer(t), { texto: '+15 min', dica: 'ajustado: +15 min · reunião fora' });
  assert.match(marcaAjuste(t), /<div class="mao" title="ajustado: \+15 min · reunião fora">ajustado: \+15 min<\/div>/);
  assert.match(marcaAjusteDaLinha(t), /<em class="mao" title="ajustado: \+15 min · reunião fora">ajuste \+15 min<\/em>/);
  assert.match(marcaAjusteDaLinha(t, true), />\+15 min<\/em>/, 'o curto, ao lado da reunião, fica só o número');
  assert.match(campoAjuste(t), /Hoje já tem um ajuste de \+15 min\. Para desfazer, ajuste ao contrário\./);
  assert.equal(TEXTOS.ajustadoHoje('+15 min', 'reunião'), 'Ajustado: +15 min de reunião hoje.');
  assert.equal(TEXTOS.legAjustado, 'ajustado');
  assert.equal(TEXTOS.tour.mini.linha.ajuste[1], 'O ± marca o timer com um ajuste hoje.');
  assert.match(TEXTOS.descartarTexto, /inclusive os ajustes\. /);
  em('en', () => {
    assert.deepEqual(ajusteDoTimer(t), { texto: '+15 min', dica: 'adjusted: +15 min · reunião fora' });
    assert.match(marcaAjusteDaLinha(t), />adjust \+15 min<\/em>/);
    assert.match(campoAjuste(t), /Today already has an adjustment of \+15 min\. To undo, adjust the other way\./);
    assert.equal(TEXTOS.ajustadoHoje('+15 min', 'meeting'), 'Adjusted: +15 min of meeting today.');
    assert.equal(TEXTOS.legAjustado, 'adjusted');
    assert.equal(TEXTOS.tour.mini.linha.ajuste[1], 'The ± marks a timer with an adjustment today.');
    assert.match(TEXTOS.descartarTexto, /including the adjustments\. /);
  });
});

test('textos: o ajuste nos trechos do Foco diz "ajuste", sem repetir a palavra', () => {
  const t = timer({
    id: 7,
    ajuste_ms: 25 * M,
    ajustes: [
      { id: 1, delta_ms: 15 * M, motivo: 'reunião fora', atividade_id: 1, criado_em: AGORA - H },
      { id: 2, delta_ms: 10 * M, motivo: null, atividade_id: 2, criado_em: AGORA - H },
    ],
  });
  const g = grupo({ timers: [t] });
  const h = visaoFoco({ grupos: [g], espacos: [], atividades: ATIVIDADES, config: {} }, AGORA, new Set(), t, g, 0);
  assert.match(h, /<div class="sg sg-mao"><b>ajuste<\/b><span>reunião fora<\/span><em class="mono">\+15 min<\/em><\/div>/);
  assert.match(h, /<div class="sg sg-mao"><b>ajuste<\/b><span>reunião<\/span><em class="mono">\+10 min<\/em><\/div>/);
  assert.doesNotMatch(h, /à mão/);
});

test('textos: a sessão ligada pelo ✎ é "ligada por você"', () => {
  assert.equal(comoEntrou({ ligacao: 'mao' }), 'ligada por você');
  em('en', () => assert.equal(comoEntrou({ ligacao: 'mao' }), 'linked by you'));
});

test('textos: a etiqueta curta do Claude trabalhando é "Claude"; a longa continua "Claude trabalhando"', () => {
  const claude = { situacao: 'trabalhando', situacao_claude: 'trabalhando' };
  const manual = { manual_atividade_id: TRABALHO, situacao: 'manual', situacao_claude: 'trabalhando' };
  assert.equal(etiquetaComposta(claude, AGORA, 0).texto, 'Claude');
  assert.equal(etiquetaComposta(claude, AGORA, 0, 'longa').texto, 'Claude trabalhando');
  assert.equal(etiquetaComposta(manual, AGORA, 0).texto, '▶ ligado · Claude');
  // o estado da sessão nas listas fica como está
  assert.equal(TEXTOS.estadoSessao('trabalhando'), 'trabalhando');
  em('en', () => {
    assert.equal(etiquetaComposta(claude, AGORA, 0).texto, 'Claude');
    assert.equal(etiquetaComposta(claude, AGORA, 0, 'longa').texto, 'Claude working');
    assert.equal(etiquetaComposta(manual, AGORA, 0).texto, '▶ on · Claude');
  });
});

test('textos: "Aberta em" no lugar de "Vem de" (a sessão nova e a conta nova)', () => {
  esquecerEscolhas([]);
  assert.match(perguntaSessaoNova(pergunta()), /<dt>Aberta em<\/dt><dd>app do Claude<\/dd>/);
  const conta = { id: 9, tipo: 'conta_nova', origem: 'cli', pasta: 'D:\\proj\\site', pasta_curta: 'proj\\site', conta_curta: '1a2b', opcoes: [['conta:x:espaco:1', 'Trabalho'], ['conta:x:depois', 'Depois']], cores: ['#5b8def', null] };
  assert.match(perguntaContaNova(conta), /<dt>Aberta em<\/dt><dd>terminal<\/dd>/);
  em('en', () => {
    assert.match(perguntaSessaoNova(pergunta()), /<dt>Opened in<\/dt><dd>Claude app<\/dd>/);
    assert.match(perguntaContaNova(conta), /<dt>Opened in<\/dt><dd>terminal<\/dd>/);
  });
});

// ---- "sessão" × "conversa" (Review Focus 5) ----

const FONTE_TEXTOS = fonte('textos.js');

/**
 * As linhas de texto de um dicionário do `textos.js` (sem os comentários e sem o nome da chave no
 * começo da linha) em que `re` aparece: pega também os textos dentro das funções e das tabelas.
 * As linhas das chaves de `permitidas` (a chave de cima, com tudo o que vem dentro dela) ficam de
 * fora.
 */
function linhasCom(re, ini, fim, permitidas = []) {
  const corpo = FONTE_TEXTOS.slice(FONTE_TEXTOS.indexOf(ini), FONTE_TEXTOS.indexOf(fim));
  let chave = null;
  return corpo
    .replace(/\/\*\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((l) => !/^\s*\/\//.test(l))
    .filter((l) => {
      chave = /^ {2}([A-Za-z_]\w*):/.exec(l)?.[1] ?? chave;
      return !permitidas.includes(chave);
    })
    .map((l) => l.replace(/^\s*(?:[A-Za-z_]\w*|'[^']*'):/, ''))
    .filter((l) => re.test(l))
    .map((l) => l.trim().slice(0, 80));
}
const PT = ['const PT = {', '// ⟨fim pt⟩'];
const EN = ['const EN = {', '// ⟨fim en⟩'];

/** As tuplas ("chave", "texto") de uma tabela do `idioma.rs`. */
function tabelaRs(nome) {
  const ini = IDIOMA_RS.indexOf(`const ${nome}: &[(&str, &str)] = &[`);
  const corpo = IDIOMA_RS.slice(ini, IDIOMA_RS.indexOf('\n];', ini));
  return [...corpo.matchAll(/\("([^"]+)", "((?:[^"\\]|\\.)*)"\)/g)].map((m) => [m[1], m[2]]);
}

/**
 * As chaves que falam do Chat: as únicas que podem dizer "conversa" (en "conversation"). No
 * `textos.js`, hoje nenhuma (o "Conversa do Chat" nasce no núcleo).
 */
const DO_CHAT = { textos: [], nucleo: ['sessao.chat_sem_nome'] };

test('Review Focus 5: todo texto que a pessoa lê diz "sessão"; "conversa" só nas chaves do Chat', () => {
  assert.deepEqual(linhasCom(/convers/i, ...PT, DO_CHAT.textos), [], 'textos.js, português');
  assert.deepEqual(linhasCom(/conversation/i, ...EN, DO_CHAT.textos), [], 'textos.js, inglês');
  // a lista tira mesmo as linhas da chave (e do que vem dentro dela): a conferência do filtro
  assert.equal(linhasCom(/Sessão nova numa pasta com regra/, ...PT).length, 1);
  assert.deepEqual(linhasCom(/Sessão nova numa pasta com regra/, ...PT, ['conversaNovaRotulo']), []);
  assert.equal(linhasCom(/\['regra', 'Usar a regra direto'\]/, ...PT).length, 1);
  assert.deepEqual(linhasCom(/\['regra', 'Usar a regra direto'\]/, ...PT, ['conversaNovaOps']), [], 'a linha de dentro da tabela');
  for (const [nome, re] of [['PT', /convers/i], ['EN', /conversation/i]]) {
    const tabela = tabelaRs(nome);
    assert.ok(tabela.length > 100, `${nome}: ${tabela.length} textos`);
    assert.deepEqual(tabela.filter(([, v]) => re.test(v)).map(([k]) => k), DO_CHAT.nucleo, `idioma.rs, ${nome}`);
  }
  // o Chat continua "Conversa do Chat" (en "Chat conversation")
  assert.deepEqual(tabelaRs('PT').find(([k]) => k === 'sessao.chat_sem_nome'), ['sessao.chat_sem_nome', 'Conversa do Chat']);
  assert.deepEqual(tabelaRs('EN').find(([k]) => k === 'sessao.chat_sem_nome'), ['sessao.chat_sem_nome', 'Chat conversation']);
  // exemplos pelas funções que montam o texto
  assert.equal(TEXTOS.nConversas(3), '3 sessões');
  assert.equal(TEXTOS.conversasFicamSemTimer(1), 'A sessão fica sem timer.');
  assert.equal(TEXTOS.conversaNovaRotulo, 'Sessão nova numa pasta com regra');
  em('en', () => {
    assert.equal(TEXTOS.nConversas(1), '1 session');
    assert.equal(TEXTOS.conversasFicamSemTimer(2), 'The 2 sessions will have no timer.');
    assert.equal(TEXTOS.conversaNovaRotulo, 'New session in a folder with a rule');
  });
});

test('Review Focus 5: a troca não toca em identificador (chaves, tipos, classes, data-* e valores do núcleo)', () => {
  // as chaves de texto de hoje continuam, nos dois idiomas
  for (const d of Object.values(DICIONARIOS)) {
    for (const k of ['conversaNovaOps', 'conversaNovaRotulo', 'conversaNovaDica', 'nConversas', 'conversasFicamSemTimer', 'entrouAMao', 'ajustadoAMao', 'comAMao', 'rotuloVemDe']) {
      assert.ok(k in d, k);
    }
    // os valores que vão ao núcleo
    assert.deepEqual(d.conversaNovaOps.map(([v]) => v), ['confirmar', 'regra']);
  }
  // o tipo da pergunta, o nome da config e o campo dos Ajustes
  assert.match(fonte('editar.js'), /export const PERGUNTAS_DE_SESSAO = \['sessao_nova', 'conversa_nova'\];/);
  assert.match(fonte('dicas.js'), /p\.tipo === 'conversa_nova'/);
  const aj = fonte('ajustes.js');
  assert.match(aj, /<span id="aj-conversa-nova">\$\{TEXTOS\.conversaNovaRotulo\}<\/span>/);
  assert.match(aj, /aria-labelledby="aj-conversa-nova">\$\{CONVERSA_NOVA\.map\(\(\[v, r\]\) => radio\('conversa_nova', v, r/);
  assert.match(aj, /campoConversaNova\(c\.conversa_nova\)/);
  assert.match(fonte('arquivados.js'), /uso\?\.conversas/);
  // as classes do ajuste e da sessão ligada
  assert.match(fonte('componentes.js'), /<div class="mao" title=/);
  assert.match(fonte('foco.js'), /class="sg sg-mao"/);
  // as chaves do núcleo
  for (const k of ['pg.conversa_nova', 'aviso.pela_conversa', 'sessao.chat_sem_nome']) {
    assert.ok(tabelaRs('PT').some(([c]) => c === k), `PT ${k}`);
    assert.ok(tabelaRs('EN').some(([c]) => c === k), `EN ${k}`);
  }
});

test('textos: nenhum "à mão" (en "by hand") nos dicionários', () => {
  assert.deepEqual(linhasCom(/à mão/i, ...PT), []);
  assert.deepEqual(linhasCom(/by hand/i, ...EN), []);
});
