// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 010: as listas de ligar começam pelo espaço do contexto (o da conta da sessão; sem ele, o da
// aba aberta), com a marca ao lado do nome, e têm busca com teclado; a sessão parada diz há quanto
// tempo parou; o "+ Novo timer “…”" leva o nome digitado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEXTOS, definirIdioma } from './textos.js';
import { espacoDoContexto, gruposPorContexto, gruposPorEspaco } from './espacos.js';
import { corpoLigarATimer, itensDeLigarSessao } from './editar.js';
import { campoDeBusca, normalizarBusca, timerBate, sessaoBate, proximoAtivo, ligarBusca } from './busca.js';
import { textoHa } from './formato.js';

const fonte = (nome) => readFileSync(new URL(`./${nome}`, import.meta.url), 'utf8');

/** Roda `f` com o idioma `id` e volta ao português (os outros testes contam com ele). */
function em(id, f) {
  definirIdioma(id);
  try {
    return f();
  } finally {
    definirIdioma('pt-BR');
  }
}

const S = 1000;
const M = 60 * S;
const H = 60 * M;
const DIA = 24 * H;
const AGORA = Date.UTC(2026, 11, 15, 15, 0);

const ESPACOS = [
  { id: 1, nome: 'Trabalho', cor: '#5b8def', ordem: 0, arquivado: false },
  { id: 2, nome: 'Pessoal', cor: '#e86bd0', ordem: 1, arquivado: false },
  { id: 3, nome: 'Velho', cor: '#888888', ordem: 2, arquivado: true },
];
const timer = (id, nome, espaco_id, grupo_id) => ({ id, nome, cor: '#7b88ff', espaco_id, grupo_id, sessoes: [], trechos: [] });
/** Trabalho (1): Clientes (Site, App mobile) e o Sem grupo dele (Reuniões); Pessoal (2): Estudos
 *  (Inglês) e o Sem grupo dele (Leitura). `aba`: a aba aberta (nula: "Todos"). */
const snapDe = ({ aba = null } = {}) => ({
  espacos: ESPACOS,
  grupos: [
    { id: 100, espaco_id: 1, nome: 'Clientes', timers: [timer(10, 'Site', 1, 100), timer(11, 'App mobile', 1, 100)] },
    { id: null, espaco_id: 1, nome: 'Sem grupo', timers: [timer(12, 'Reuniões', 1, null)] },
    { id: 200, espaco_id: 2, nome: 'Estudos', timers: [timer(20, 'Inglês', 2, 200)] },
    { id: null, espaco_id: 2, nome: 'Sem grupo', timers: [timer(21, 'Leitura', 2, null)] },
  ],
  config: { espaco_aba: aba },
});
const umEspaco = () => {
  const s = snapDe({ aba: 1 });
  return { ...s, espacos: [ESPACOS[0]], grupos: s.grupos.filter((g) => g.espaco_id === 1) };
};
const sessao = (o = {}) => ({ id: 's1', nome: 'Sessão', cwd: 'D:\\proj\\site', timer_id: null, ...o });
const timersDe = (h) => [...h.matchAll(/data-timer="(\d+)"/g)].map((m) => Number(m[1]));

// ---- US 010.1: o espaço do contexto primeiro ----

test('010.1: o espaço do contexto é o da conta da sessão; sem ele, o da aba; senão, nenhum', () => {
  assert.deepEqual(espacoDoContexto(snapDe(), sessao({ conta_espaco: 2 })), { id: 2, de: 'conta' });
  assert.deepEqual(espacoDoContexto(snapDe({ aba: 1 }), sessao({ conta_espaco: 2 })), { id: 2, de: 'conta' }, 'a conta vale mais que a aba');
  assert.deepEqual(espacoDoContexto(snapDe({ aba: 2 }), sessao({ conta_espaco: null })), { id: 2, de: 'aba' });
  assert.deepEqual(espacoDoContexto(snapDe({ aba: 2 }), sessao()), { id: 2, de: 'aba' }, 'a sessão de reserva, sem conta');
  assert.deepEqual(espacoDoContexto(snapDe(), sessao()), { id: null, de: null }, 'a aba "Todos", sem conta');
  assert.deepEqual(espacoDoContexto(umEspaco(), sessao({ conta_espaco: 1 })), { id: null, de: null }, 'um espaço só');
  assert.deepEqual(espacoDoContexto(snapDe({ aba: 1 }), sessao({ conta_espaco: 3 })), { id: 1, de: 'aba' }, 'a conta de um espaço arquivado');
  assert.deepEqual(espacoDoContexto(snapDe({ aba: 3 }), sessao()), { id: null, de: null }, 'a aba guardada de um espaço arquivado');
});

test('010.1: os grupos com o espaço do contexto na frente e os outros na ordem de hoje', () => {
  const nomes = (v) => v.map((x) => x.espaco?.nome ?? null);
  assert.deepEqual(nomes(gruposPorContexto(snapDe(), 2)), ['Pessoal', 'Trabalho']);
  // dentro do espaço, os grupos na ordem de hoje
  assert.deepEqual(gruposPorContexto(snapDe(), 2)[0].grupos.map((g) => g.id), [200, null]);
  for (const id of [null, 1, 3, 99]) assert.deepEqual(gruposPorContexto(snapDe(), id), gruposPorEspaco(snapDe()), `espaço ${id}`);
  assert.deepEqual(gruposPorContexto(umEspaco(), 1), gruposPorEspaco(umEspaco()), 'um espaço só');
});

test('010.1: "Ligar a um timer" começa pelo espaço do contexto, com a marca ao lado do nome', () => {
  const aba = corpoLigarATimer(snapDe({ aba: 2 }), sessao({ conta_espaco: null }));
  assert.equal(timersDe(aba)[0], 20, 'o primeiro timer é do Pessoal');
  assert.deepEqual(timersDe(aba), [20, 21, 10, 11, 12], 'os outros espaços logo abaixo, tudo aberto');
  assert.match(aba, /<div class="lista-e" role="presentation" style="--e:#e86bd0"><i><\/i>Pessoal<small class="lista-marca">você está aqui<\/small><\/div>/);
  assert.match(aba, /<i><\/i>Trabalho<\/div>/, 'só o espaço do contexto tem a marca');
  assert.doesNotMatch(aba, /conta desta sessão/);
  const conta = corpoLigarATimer(snapDe({ aba: 2 }), sessao({ conta_espaco: 1 }));
  assert.equal(timersDe(conta)[0], 10, 'o primeiro timer é do Trabalho');
  assert.match(conta, /<i><\/i>Trabalho<small class="lista-marca">conta desta sessão<\/small><\/div>/);
  assert.doesNotMatch(conta, /você está aqui/);
  // a aba "Todos" sem conta fica na ordem de hoje, sem marca; com um espaço só, nada muda
  const todos = corpoLigarATimer(snapDe(), sessao());
  assert.deepEqual(timersDe(todos), [10, 11, 12, 20, 21]);
  assert.doesNotMatch(todos, /lista-marca/);
  const um = corpoLigarATimer(umEspaco(), sessao({ conta_espaco: 1 }));
  assert.doesNotMatch(um, /lista-marca|lista-e/);
  // em inglês
  assert.match(em('en', () => corpoLigarATimer(snapDe({ aba: 2 }), sessao())), /Pessoal<small class="lista-marca">you’re here<\/small>/);
  assert.match(em('en', () => corpoLigarATimer(snapDe(), sessao({ conta_espaco: 2 }))), /Pessoal<small class="lista-marca">this session’s account<\/small>/);
});

// ---- US 010.2: a busca do "Ligar a um timer" ----

test('010.2: a busca sem diferenciar maiúsculas nem acentos, pelo timer, pelo grupo ou pelo espaço', () => {
  assert.equal(normalizarBusca(' Inglês '), 'ingles');
  assert.equal(normalizarBusca('AÇÃO  '), 'acao');
  assert.equal(normalizarBusca(null), '');
  const pessoal = gruposPorEspaco(snapDe())[1];
  const estudos = pessoal.grupos[0];
  const ingles = estudos.timers[0];
  const bate = (q) => timerBate(normalizarBusca(q), ingles, estudos, pessoal.espaco);
  assert.ok(bate('ing'), 'pelo timer');
  assert.ok(bate('INGLES'), 'sem acento e em maiúsculas');
  assert.ok(bate('ESTUD'), 'pelo grupo');
  assert.ok(bate('pess'), 'pelo espaço');
  assert.ok(!bate('xyz'));
  assert.ok(timerBate('', ingles, estudos, pessoal.espaco), 'a busca vazia não filtra');
  assert.ok(timerBate('ing', ingles, estudos, null), 'sem espaço (um espaço só)');
});

test('010.2: o campo de busca no topo da lista, com o foco nele ao abrir', () => {
  const h = corpoLigarATimer(snapDe(), sessao(), true);
  const campo = /<input type="search" class="busca" data-busca[^>]*>/.exec(h)?.[0];
  assert.ok(campo, 'o campo');
  assert.match(campo, / placeholder="Buscar timer, grupo ou espaço"/);
  assert.match(campo, / aria-label="Buscar timer, grupo ou espaço"/);
  assert.match(campo, / autofocus/);
  const lista = /aria-controls="([^"]+)"/.exec(campo)?.[1];
  assert.ok(lista);
  assert.ok(h.indexOf(campo) < h.indexOf(`<div class="lista" id="${lista}" role="listbox"`), 'o campo vem antes da lista que ele controla');
  assert.match(em('en', () => corpoLigarATimer(snapDe(), sessao(), true)), /placeholder="Search timer, group or space"/);
  // sem nenhum timer, nada a buscar: o campo não aparece
  assert.doesNotMatch(corpoLigarATimer({ grupos: [] }, sessao(), true), /data-busca/);
  // o campo guarda o texto (o "Voltar" do passo seguinte reabre a lista filtrada)
  // spec 025: o combobox da WAI-ARIA
  assert.equal(campoDeBusca('Buscar', 'ab'), '<input type="search" class="busca" data-busca role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="lista-ligar" placeholder="Buscar" aria-label="Buscar" autocomplete="off" spellcheck="false" autofocus value="ab">');
});

test('010.2: com busca, só os timers que batem, e os cabeçalhos só com resultado', () => {
  const h = corpoLigarATimer(snapDe(), sessao(), true, null, 'ing');
  assert.deepEqual(timersDe(h), [20], 'só o Inglês');
  assert.match(h, /<i><\/i>Pessoal<\/div><div class="lista-g" role="presentation">Estudos<\/div><button type="button" class="it it-t1" data-timer="20"/);
  assert.doesNotMatch(h, /Trabalho|Clientes|Sem grupo/, 'nem o espaço nem os grupos sem resultado');
  assert.match(h, /value="ing"/);
  // com resultado, o "+ Novo timer…" do fim também leva o nome
  assert.match(h, /<button type="button" class="it it-novo" data-novo="1" data-nome="ing" role="option" aria-selected="false" tabindex="-1"><span class="it-n">\+ Novo timer “ing”<\/span><\/button><\/div>$/);
  // pelo grupo e pelo espaço
  assert.deepEqual(timersDe(corpoLigarATimer(snapDe(), sessao(), false, null, 'ESTUD')), [20]);
  assert.deepEqual(timersDe(corpoLigarATimer(snapDe(), sessao(), false, null, 'pess')), [20, 21]);
  // a busca com espaços só nas pontas, ou só com espaços, é a mesma (ou nenhuma)
  assert.deepEqual(timersDe(corpoLigarATimer(snapDe(), sessao(), false, null, '  Inglês ')), [20]);
  const branco = corpoLigarATimer(snapDe(), sessao(), true, null, '   ');
  assert.deepEqual(timersDe(branco), [10, 11, 12, 20, 21]);
  assert.match(branco, /<button type="button" class="it it-novo" data-novo="1" role="option" aria-selected="false" tabindex="-1"><span class="it-n">\+ Novo timer…<\/span>/);
  // a marca do contexto fica no espaço dele, e só quando ele tem resultado
  assert.match(corpoLigarATimer(snapDe({ aba: 2 }), sessao(), false, null, 'ing'), /Pessoal<small class="lista-marca">você está aqui/);
  assert.doesNotMatch(corpoLigarATimer(snapDe({ aba: 2 }), sessao(), false, null, 'site'), /lista-marca/);
});

test('010.2: sem resultado, "Nenhum timer com “…”" e o "+ Novo timer “…”" já com o nome', () => {
  const h = corpoLigarATimer(snapDe(), sessao(), true, null, 'academia');
  assert.doesNotMatch(h, /data-timer=/);
  assert.match(h, /<div class="lista" id="lista-ligar" role="listbox" aria-label="Timers"><p class="dlg-p" role="presentation">Nenhum timer com “academia”<\/p><button type="button" class="it it-novo" data-novo="1" data-nome="academia" role="option" aria-selected="false" tabindex="-1"><span class="it-n">\+ Novo timer “academia”<\/span><\/button><\/div>$/);
  assert.match(h, /data-busca/, 'o campo fica, para corrigir o texto');
  const sem = corpoLigarATimer(snapDe(), sessao(), false, null, 'academia');
  assert.match(sem, /Nenhum timer com “academia”/);
  assert.doesNotMatch(sem, /it-novo/, 'sem quem abra o "Novo timer", sem o botão');
  // o nome vai como foi digitado (sem os espaços das pontas)
  assert.match(corpoLigarATimer(snapDe(), sessao(), true, null, ' Academia '), /data-nome="Academia" role="option" aria-selected="false" tabindex="-1"><span class="it-n">\+ Novo timer “Academia”/);
  const en = em('en', () => corpoLigarATimer(snapDe(), sessao(), true, null, 'gym'));
  assert.match(en, /No timer matching “gym”<\/p>/);
  assert.match(en, /\+ New timer “gym”/);
});

test('Review Focus 1: a busca com caractere de HTML aparece escapada no texto, no rótulo e no data-nome', () => {
  const q = '<b>"x&';
  const h = corpoLigarATimer(snapDe(), sessao(), true, null, q);
  assert.ok(!h.includes(q), 'nada cru');
  assert.match(h, /Nenhum timer com “&lt;b&gt;&quot;x&amp;”<\/p>/);
  assert.match(h, /data-nome="&lt;b&gt;&quot;x&amp;" role="option" aria-selected="false" tabindex="-1"><span class="it-n">\+ Novo timer “&lt;b&gt;&quot;x&amp;”<\/span>/);
  assert.match(h, /value="&lt;b&gt;&quot;x&amp;"/);
  const s = itensDeLigarSessao(snapDe(), timer(20, 'Inglês', 2, 200), [], { busca: q, agora: AGORA });
  assert.ok(!s.includes(q));
  assert.equal(s, '<p class="dlg-p" role="presentation">Nenhuma sessão com “&lt;b&gt;&quot;x&amp;”</p>');
});

// ---- o teclado das duas listas ----

// os itens como o teclado os lê (spec 025: `itemDaLista`): um resultado, o já ligado e o "+ Novo"
const R = { tipo: 'resultado', desabilitado: false };
const RX = { tipo: 'resultado', desabilitado: true };
const NOVO = { tipo: 'novo', desabilitado: false };

test('Review Focus 2 e 3: ↑/↓ andam nos itens habilitados à vista; o Enter escolhe o ativo ou o primeiro resultado', () => {
  const tres = [R, R, R];
  assert.equal(proximoAtivo(tres, -1, 'ArrowDown'), 0);
  assert.equal(proximoAtivo(tres, 0, 'ArrowDown'), 1);
  assert.equal(proximoAtivo(tres, 2, 'ArrowDown'), 2, 'do último, fica');
  assert.equal(proximoAtivo(tres, 0, 'ArrowUp'), 0, 'do primeiro, fica');
  assert.equal(proximoAtivo(tres, 1, 'ArrowUp'), 0);
  assert.equal(proximoAtivo([], -1, 'ArrowDown'), -1, 'sem itens, nenhum');
  assert.equal(proximoAtivo([R, R], 5, 'ArrowUp'), 0, 'um marcado fora da lista: do primeiro');
  assert.equal(proximoAtivo([RX, R], -1, 'ArrowDown'), 1, 'o já ligado não conta');
  // o Enter: o ativo; sem ativo, o primeiro resultado; o "+ Novo timer “…”" só sem resultado nenhum
  // (spec 025: com só o já ligado, nada); sem itens, nada
  assert.equal(proximoAtivo(tres, 2, 'Enter'), 2);
  assert.equal(proximoAtivo(tres, -1, 'Enter'), 0);
  assert.equal(proximoAtivo([NOVO], -1, 'Enter'), 0);
  assert.equal(proximoAtivo([RX, NOVO], -1, 'Enter'), -1);
  assert.equal(proximoAtivo([], -1, 'Enter'), -1);
  assert.equal(proximoAtivo(tres, 1, 'a'), 1, 'outra tecla não muda nada');
  // o teclado mora no busca.js (spec 025); quem o liga, no editar.js
  const bu = fonte('busca.js');
  const ed = fonte('editar.js');
  // os itens à vista, com o que cada um é (o desabilitado, o timer já ligado, é pulado pelo proximoAtivo)
  assert.match(bu, /const botoes = \(\) => \[\.\.\.el\.querySelectorAll\('\.it'\)\];\n\s+const itens = \(\) => botoes\(\)\.map\(itemDaLista\);/);
  // o ativo é o item com a classe: a lista redesenhada vem sem nenhum (quem marca é o marcadoAoDigitar)
  assert.match(bu, /const ativo = \(\) => botoes\(\)\.findIndex\(\(b\) => b\.classList\.contains\('ativo'\)\);/);
  // o Enter no campo nunca envia o form nem fecha o diálogo sem escolher
  assert.match(bu, /\} else if \(ev\.key === 'Enter'\) \{\n\s+ev\.preventDefault\(\);\n(?:\s+\/\/[^\n]*\n)*\s+if \(ev\.repeat\) return;\n\s+const i = proximoAtivo\(itens\(\), ativo\(\), 'Enter'\);\n\s+if \(i >= 0\) botoes\(\)\[i\]\.click\(\);/);
  // a cada letra, só o conteúdo da lista redesenha (o campo fica com o foco e o cursor), e o primeiro resultado vem marcado
  assert.match(bu, /campo\.addEventListener\('input', \(\) => \{\n\s+el\.innerHTML = redesenhar\(campo\.value\);\n\s+marcar\(marcadoAoDigitar\(itens\(\), campo\.value\)\);/);
  // o item ativo: a classe, o aria-selected, o aria-activedescendant e a rolagem até ele
  assert.match(bu, /b\.classList\.toggle\('ativo', k === i\);\n\s+b\.setAttribute\('aria-selected', String\(k === i\)\);/);
  assert.match(bu, /campo\.setAttribute\('aria-activedescendant', v\[i\]\.id\);\n\s+v\[i\]\.scrollIntoView\(\{ block: 'nearest' \}\);/);
  // as duas listas usam o mesmo teclado
  assert.equal((ed.match(/ligarBusca\(form, \(texto\) => \{/g) ?? []).length, 2);
  assert.match(ed, /campoDeBusca\(TEXTOS\.buscarSessao, busca\)/);
});

/**
 * Um diálogo de mentira para o teclado das listas (`ligarBusca`): o campo, a lista e os itens
 * (`desabilitados[i]`: o item i já ligado; todos são resultados, sem o "+ Novo"). Trocar o
 * `innerHTML` da lista cria itens novos, um por nome separado por vírgula. Sem DOM, como os testes
 * do redesenho (spec 008).
 */
function dialogoDeMentira(desabilitados) {
  const classes = () => {
    const v = new Set();
    return { toggle: (c, sim) => (sim ? v.add(c) : v.delete(c)), contains: (c) => v.has(c) };
  };
  const item = (disabled) => {
    const attrs = {};
    return { disabled, id: '', dataset: {}, classList: classes(), cliques: 0, rolou: 0, setAttribute: (k, v) => (attrs[k] = v), getAttribute: (k) => attrs[k] ?? null, click() { this.cliques++; }, scrollIntoView() { this.rolou++; } };
  };
  const ouvintes = {};
  const atributos = {};
  const campo = {
    value: '',
    focado: false,
    setSelectionRange() {},
    addEventListener: (tipo, f) => (ouvintes[tipo] = f),
    setAttribute: (k, v) => (atributos[k] = v),
    removeAttribute: (k) => delete atributos[k],
    getAttribute: (k) => atributos[k] ?? null,
    focus() { this.focado = true; },
  };
  const lista = {
    itens: desabilitados.map(item),
    querySelectorAll: () => lista.itens,
    set innerHTML(h) { lista.itens = h.split(',').map(() => item(false)); },
  };
  const form = { querySelector: (sel) => ({ '[data-busca]': campo, '.lista': lista })[sel] ?? null };
  const tecla = (key, repeat = false) => {
    let evitado = false;
    ouvintes.keydown({ key, repeat, preventDefault: () => (evitado = true) });
    return evitado;
  };
  const digitar = (texto) => {
    campo.value = texto;
    ouvintes.input();
  };
  return { form, campo, lista, tecla, digitar };
}

test('o teclado no campo, num diálogo de mentira: ↑/↓ pulam o já ligado, o Enter clica, cada letra marca o primeiro resultado', () => {
  const d = dialogoDeMentira([true, false, false]);
  ligarBusca(d.form, () => 'a,b');
  const [ligado, um, dois] = d.lista.itens;
  assert.ok(d.tecla('ArrowDown'), '↓ não move o cursor do campo');
  assert.ok(um.classList.contains('ativo') && !ligado.classList.contains('ativo'), 'o já ligado é pulado');
  assert.ok(um.id);
  assert.equal(d.campo.getAttribute('aria-activedescendant'), um.id);
  assert.equal(um.rolou, 1, 'o ativo rola para a vista');
  d.tecla('ArrowDown');
  assert.ok(dois.classList.contains('ativo') && !um.classList.contains('ativo'));
  assert.ok(d.tecla('Enter'), 'o Enter nunca envia o formulário');
  assert.deepEqual([ligado.cliques, um.cliques, dois.cliques], [0, 0, 1]);
  // spec 025: a lista redesenhada já vem com o primeiro resultado marcado (antes, sem nenhum)
  d.digitar('a');
  assert.equal(d.campo.getAttribute('aria-activedescendant'), d.lista.itens[0].id, 'a lista redesenhada marca o primeiro');
  assert.ok(d.lista.itens[0].classList.contains('ativo'));
  d.tecla('Enter');
  assert.equal(d.lista.itens[0].cliques, 1, 'o Enter escolhe o marcado');
});

test('revisão (1): a faixa das "Outras contas" aberta pelo teclado devolve o foco ao campo, com o item dela ativo', () => {
  const d = dialogoDeMentira([false, false, false]);
  const ativar = ligarBusca(d.form, () => '');
  const [, , primeiroDaFaixa] = d.lista.itens;
  ativar(primeiroDaFaixa);
  assert.ok(d.campo.focado, 'o foco volta ao campo: as letras seguem na busca');
  assert.ok(primeiroDaFaixa.classList.contains('ativo'));
  assert.equal(d.campo.getAttribute('aria-activedescendant'), primeiroDaFaixa.id);
  d.tecla('ArrowUp');
  assert.ok(d.lista.itens[1].classList.contains('ativo'), '↑/↓ seguem andando do item da faixa');
  // a faixa sem item habilitado: nenhum ativo e nenhum aria-activedescendant velho
  ativar(null);
  assert.equal(d.campo.getAttribute('aria-activedescendant'), null);
  assert.ok(d.lista.itens.every((b) => !b.classList.contains('ativo')));
  // o "Outras contas ›" usa isso, e não foca mais um item da lista
  const ed = fonte('editar.js');
  assert.match(ed, /if \(b\.dataset\.outras\) \{\n\s+outrasAbertas = true;\n\s+el\.innerHTML = itensDe\(\);\n(?:\s+\/\/[^\n]*\n)*\s+ativar\?\.\(el\.querySelector\('\.it-outras-t ~ \.it:not\(\[disabled\]\)'\)\);\n\s+return;/);
  assert.doesNotMatch(ed, /\.it:not\(\[disabled\]\)'\)\?\.focus\(\)/);
});

test('revisão final (F1): segurar o Enter escolhe uma vez só; a repetição não confirma o passo seguinte', () => {
  const d = dialogoDeMentira([false, false]);
  ligarBusca(d.form, () => '');
  const [um, dois] = d.lista.itens;
  assert.ok(d.tecla('Enter', true), 'a repetição também não envia o formulário');
  assert.deepEqual([um.cliques, dois.cliques], [0, 0], 'a repetição do Enter não escolhe nada');
  assert.ok(d.tecla('Enter'));
  assert.deepEqual([um.cliques, dois.cliques], [1, 0], 'o Enter sem repetição escolhe o primeiro');
  d.tecla('ArrowDown');
  d.tecla('ArrowDown', true);
  assert.ok(dois.classList.contains('ativo'), '↓ segurado continua andando');
  // o diálogo: a repetição do Enter (a tecla ainda apertada quando o passo seguinte abre, com o
  // foco num rádio) não envia; dois Enter separados ainda confirmam
  const ed = fonte('editar.js');
  const t = ed.slice(ed.indexOf('function teclado(ev) {'), ed.indexOf("if (ev.key === 'Tab') {", ed.indexOf('function teclado(ev) {')));
  assert.match(t, /if \(ev\.key === 'Enter' && [^\n]*\) \{\n(?:\s+\/\/[^\n]*\n)*\s+ev\.preventDefault\(\);\n(?:\s+\/\/[^\n]*\n)*\s+if \(ev\.repeat\) return;\n(?:\s+\/\/[^\n]*\n)*\s+if \(enviar && !perigo\) form\.requestSubmit\(\);/);
});

test('o "+ Novo timer “…”" leva o nome digitado até o pedido ao núcleo', () => {
  const ed = fonte('editar.js');
  assert.match(ed, /aoNovoTimer\(sessao\.id, b\.dataset\.nome \?\? null\);/);
  const painel = fonte('painel.js');
  assert.equal((painel.match(/\(sessaoId, nome\) => agir\('pedir_novo_timer', \{ sessao_id: sessaoId, nome, \.\.\.sempre \}\)/g) ?? []).length, 2, 'as duas chamadas');
});

// ---- US 010.3: a busca do "Ligar uma sessão" ----

test('010.3: a sessão bate pelo nome, pela origem ou pela pasta', () => {
  const a = { nome: 'estudar verbos', origem: 'claude-desktop', cwd: 'D:\\proj\\ingles' };
  const b = { nome: 'site novo', origem: 'cli', cwd: 'D:\\proj\\site' };
  assert.ok(sessaoBate(normalizarBusca('Verbos'), a), 'pelo nome');
  assert.ok(sessaoBate(normalizarBusca('terminal'), b), 'pela origem (cli)');
  assert.ok(!sessaoBate(normalizarBusca('terminal'), a));
  assert.ok(sessaoBate(normalizarBusca('proj\\site'), b), 'pela pasta');
  assert.ok(!sessaoBate(normalizarBusca('proj\\site'), a), 'não pela pasta de outra');
  assert.ok(sessaoBate('', a), 'a busca vazia não filtra');
  assert.ok(sessaoBate('x', { nome: 'x', origem: null, cwd: '' }), 'sem origem nem pasta');
  assert.ok(sessaoBate(normalizarBusca('relatorio'), { nome: 'relatório', origem: null, cwd: '' }), 'sem acento');
});

const timerIngles = timer(20, 'Inglês', 2, 200);
const ses = (id, o = {}) => ({ id, nome: id, cwd: '', estado: 'parada', timer_id: null, origem: 'claude-desktop', conta: null, conta_espaco: null, ultimo_evento: AGORA - 2 * H, ...o });
/** A ordem do núcleo: a de uma conta do Pessoal, a sem conta e a de uma conta do Trabalho. */
const LISTA = [
  ses('verbos', { conta: 'c2', conta_espaco: 2, cwd: 'D:\\proj\\ingles' }),
  ses('site novo', { cwd: 'D:\\proj\\site', origem: 'cli', estado: 'esperando_voce' }),
  ses('relatório', { conta: 'c1', conta_espaco: 1, cwd: 'D:\\proj\\relatorio', timer_id: 10 }),
];
const indices = (h) => [...h.matchAll(/data-i="(\d+)"/g)].map((m) => Number(m[1]));

test('010.3: a busca filtra dentro de cada faixa; com texto, as outras contas aparecem abertas embaixo do título', () => {
  const sem = itensDeLigarSessao(snapDe(), timerIngles, LISTA, { agora: AGORA });
  assert.deepEqual(indices(sem), [0, 1], 'sem texto: a faixa das outras contas recolhida, como hoje');
  // uma opção da lista (spec 025), sem o aria-expanded (a opção não o tem)
  assert.match(sem, /<button type="button" class="it it-outras" data-outras="1" role="option" aria-selected="false" tabindex="-1"><span class="it-n">Outras contas \(1\) ›<\/span><\/button>$/);
  assert.match(itensDeLigarSessao(snapDe(), timerIngles, LISTA, { outrasAbertas: true, agora: AGORA }), /<div class="lista-g it-outras-t" role="presentation">Outras contas \(1\)<\/div><button type="button" class="it" data-i="2" role="option" aria-selected="false" tabindex="-1">/, 'aberta pelo clique');
  const relat = itensDeLigarSessao(snapDe(), timerIngles, LISTA, { busca: 'RELAT', agora: AGORA });
  assert.doesNotMatch(relat, /data-outras/, 'com texto, sem o botão recolhido');
  assert.match(relat, /^<div class="lista-g it-outras-t" role="presentation">Outras contas \(1\)<\/div><button type="button" class="it" data-i="2" role="option" aria-selected="false" tabindex="-1">/);
  assert.deepEqual(indices(relat), [2]);
  // as faixas continuam: a da conta deste espaço primeiro, a sem conta e, no fim, as outras abertas
  const proj = itensDeLigarSessao(snapDe(), timerIngles, LISTA, { busca: 'proj', agora: AGORA });
  assert.deepEqual(indices(proj), [0, 1, 2]);
  assert.match(proj, /data-i="1"[^]*<div class="lista-g it-outras-t" role="presentation">Outras contas \(1\)<\/div><button type="button" class="it" data-i="2" role="option" aria-selected="false" tabindex="-1">/);
  // pela pasta e pela origem
  assert.deepEqual(indices(itensDeLigarSessao(snapDe(), timerIngles, LISTA, { busca: 'proj\\site', agora: AGORA })), [1]);
  assert.deepEqual(indices(itensDeLigarSessao(snapDe(), timerIngles, LISTA, { busca: 'terminal', agora: AGORA })), [1]);
  // com uma faixa só (um espaço), a lista inteira filtrada
  assert.deepEqual(indices(itensDeLigarSessao(umEspaco(), timer(10, 'Site', 1, 100), LISTA, { busca: 'relat', agora: AGORA })), [2]);
  // sem resultado
  assert.equal(itensDeLigarSessao(snapDe(), timerIngles, LISTA, { busca: 'zzz', agora: AGORA }), '<p class="dlg-p" role="presentation">Nenhuma sessão com “zzz”</p>');
  assert.equal(em('en', () => itensDeLigarSessao(snapDe(), timerIngles, LISTA, { busca: 'zzz', agora: AGORA })), '<p class="dlg-p" role="presentation">No session matching “zzz”</p>');
  // sem sessão nenhuma e sem texto: vazio (o diálogo mostra a frase dos últimos 7 dias, sem o campo)
  assert.equal(itensDeLigarSessao(snapDe(), timerIngles, [], { agora: AGORA }), '');
});

test('010.3: a sessão parada diz há quanto tempo parou; as outras ficam como hoje', () => {
  const h = itensDeLigarSessao(snapDe(), timerIngles, LISTA, { agora: AGORA });
  assert.match(h, /<span class="it-n">verbos<\/span><span class="it-e">parada · há 2 h<\/span>/);
  assert.match(h, /<span class="it-n">site novo<\/span><span class="it-e">esperando você<\/span>/);
  assert.doesNotMatch(h, /esperando você ·/);
  // sem a última atividade, só "parada"
  const semHora = itensDeLigarSessao(snapDe(), timerIngles, [ses('x', { ultimo_evento: undefined })], { agora: AGORA });
  assert.match(semHora, /<span class="it-e">parada<\/span>/);
  assert.match(em('en', () => itensDeLigarSessao(snapDe(), timerIngles, LISTA, { agora: AGORA })), /<span class="it-e">stopped · 2 h ago<\/span>/);
  // a já ligada a este timer continua desabilitada, e a de outro timer diz onde está
  const ligadas = itensDeLigarSessao(snapDe(), timerIngles, [ses('a', { timer_id: 20 }), ses('b', { timer_id: 10 })], { agora: AGORA });
  assert.match(ligadas, /data-i="0" role="option" aria-selected="false" tabindex="-1" aria-disabled="true" disabled>[^]*já ligada/);
  assert.match(ligadas, /data-i="1" role="option" aria-selected="false" tabindex="-1">[^]*em Site/);
});

test('o "há 2 h": agora, minutos, horas e dias, nos dois idiomas', () => {
  assert.equal(textoHa(AGORA - 30 * S, AGORA), 'agora');
  assert.equal(textoHa(AGORA + 5 * S, AGORA), 'agora', 'um relógio adiantado não dá número negativo');
  assert.equal(textoHa(AGORA - 5 * M, AGORA), 'há 5 min');
  assert.equal(textoHa(AGORA - 59 * M, AGORA), 'há 59 min');
  assert.equal(textoHa(AGORA - 2 * H, AGORA), 'há 2 h');
  assert.equal(textoHa(AGORA - 23 * H - 59 * M, AGORA), 'há 23 h');
  assert.equal(textoHa(AGORA - DIA, AGORA), 'há 1 dia');
  assert.equal(textoHa(AGORA - 3 * DIA, AGORA), 'há 3 dias');
  em('en', () => {
    assert.equal(textoHa(AGORA - 30 * S, AGORA), 'now');
    assert.equal(textoHa(AGORA - 5 * M, AGORA), '5 min ago');
    assert.equal(textoHa(AGORA - 2 * H, AGORA), '2 h ago');
    assert.equal(textoHa(AGORA - DIA, AGORA), '1 day ago');
    assert.equal(textoHa(AGORA - 3 * DIA, AGORA), '3 days ago');
  });
});

test('os textos novos nos dois idiomas, com "sessão"/"session"', () => {
  const pt = {
    buscarTimer: 'Buscar timer, grupo ou espaço',
    buscarSessao: 'Buscar sessão ou pasta',
    voceEstaAqui: 'você está aqui',
    contaDestaSessao: 'conta desta sessão',
  };
  const en = {
    buscarTimer: 'Search timer, group or space',
    buscarSessao: 'Search session or folder',
    voceEstaAqui: 'you’re here',
    contaDestaSessao: 'this session’s account',
  };
  for (const [k, v] of Object.entries(pt)) assert.equal(TEXTOS[k], v, k);
  for (const [k, v] of Object.entries(en)) assert.equal(em('en', () => TEXTOS[k]), v, k);
  assert.equal(TEXTOS.nenhumTimerCom('q'), 'Nenhum timer com “q”');
  assert.equal(TEXTOS.novoTimerCom('q'), '+ Novo timer “q”');
  assert.equal(TEXTOS.nenhumaSessaoCom('q'), 'Nenhuma sessão com “q”');
  assert.equal(em('en', () => TEXTOS.nenhumTimerCom('q')), 'No timer matching “q”');
  assert.equal(em('en', () => TEXTOS.novoTimerCom('q')), '+ New timer “q”');
  assert.equal(em('en', () => TEXTOS.nenhumaSessaoCom('q')), 'No session matching “q”');
});

// as cores e os tamanhos só com os tokens: quem barra são o spec017-cores e o spec018-escala
test('o CSS do campo de busca, do item ativo e da marca do espaço existe', () => {
  const css = readFileSync(new URL('../css/dialogo.css', import.meta.url), 'utf8');
  for (const sel of ['.busca {', '.it.ativo', '.lista-marca {']) assert.ok(css.includes(sel), sel);
});
