// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 026 (US 026.3): os modelos de começo, no passo "Grupo e timers" do primeiro uso.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEXTOS, definirIdioma } from './textos.js';
import * as Mod from './modelos-de-comeco.js';

const fonte = (nome) => readFileSync(new URL(`./${nome}`, import.meta.url), 'utf8');

/** Um núcleo de mentira que guarda espaços, grupos e timers; `falhar` recusa a n-ésima criação. */
function nucleo({ espacos = [{ id: 1, nome: 'Geral', ordem: 0, arquivado: false, ativos: 0, arquivados: 0 }], falhar = 0 } = {}) {
  const e = { espacos, grupos: [], timers: [], criacoes: 0, comandos: [] };
  const snap = () => ({ espacos: e.espacos, grupos: e.grupos.map((g) => ({ ...g, timers: e.timers.filter((t) => t.grupo_id === g.id) })) });
  e.chamar = async (nome, a) => {
    e.comandos.push(nome);
    if (nome === 'obter_estado') return structuredClone(snap());
    if ((e.criacoes += 1) === falhar) throw 'o banco recusou';
    if (nome === 'criar_espaco') e.espacos.push({ id: e.espacos.length + 1, nome: a.nome, cor: a.cor, ordem: e.espacos.length, arquivado: false, ativos: 0, arquivados: 0 });
    if (nome === 'editar_espaco') Object.assign(e.espacos.find((x) => x.id === a.espaco.id), a.espaco);
    // o novo entra no topo (spec 040)
    if (nome === 'criar_grupo') e.grupos.unshift({ id: 100 + e.criacoes, nome: a.nome, cor: a.cor, espaco_id: a.espaco_id ?? 1 });
    if (nome === 'criar_timer') e.timers.unshift({ id: 200 + e.criacoes, nome: a.nome, cor: a.cor, grupo_id: a.grupo_id, atividade: a.atividade_id ?? 1 });
    return structuredClone(snap());
  };
  e.lista = () => e.grupos.map((g) => [e.espacos.find((x) => x.id === g.espaco_id).nome, g.nome, e.timers.filter((t) => t.grupo_id === g.id).map((t) => t.nome)]);
  return e;
}
const nada = () => ({ grupos: new Map(), timers: new Map() });

test('026.3: os quatro começos, com o que cada um cria', () => {
  assert.deepEqual(Mod.MODELOS_DE_COMECO, ['emprego', 'freelancer', 'estudo', 'zero']);
  const h = Mod.corpoDaEscolha('emprego');
  assert.match(h, /<p class="dlg-p">Por onde você quer começar\?<\/p>/);
  assert.match(h, /<input type="radio" name="modelo" value="emprego" checked autofocus><span><b>Emprego<\/b><small>Um espaço Trabalho, com grupos por projeto e as atividades Trabalho e Reunião\.<\/small>/);
  assert.match(h, /value="freelancer"><span><b>Freelancer com clientes<\/b><small>Um grupo por cliente, cada um com os timers Projeto e Reunião\./);
  assert.match(h, /value="estudo"><span><b>Estudo e trabalho<\/b><small>Dois espaços, Trabalho e Estudos, cada um com o total dele\./);
  assert.match(h, /value="zero"><span><b>Do zero<\/b><small>Eu escrevo o grupo e os timers\./);
  // "Voltar" traz a escolha marcada
  assert.match(Mod.corpoDaEscolha('estudo'), /value="estudo" checked autofocus>/);
  definirIdioma('en');
  try {
    assert.match(Mod.corpoDaEscolha('emprego'), /<b>A job<\/b><small>A Work space, with a group per project and the Work and Meeting activities\./);
  } finally {
    definirIdioma('pt-BR');
  }
});

test('026.3: "Do zero" é o formulário de antes, com os campos vazios e sem espaço', () => {
  const h = Mod.corpoDoModelo('zero');
  assert.match(h, new RegExp(`<p class="dlg-p">${TEXTOS.puGrupo.replace(/[.]/g, '\\.')}</p>`));
  assert.match(h, /name="grupo" value="" placeholder="Ex\.: Cliente A"/);
  assert.match(h, /<textarea name="timers" rows="4"[^>]*placeholder="Um por linha\. Ex\.:&#10;Projeto X&#10;Reuniões&#10;Estudos"><\/textarea>/);
  assert.doesNotMatch(h, /name="espaco"/);
});

test('026.3: Emprego vem preenchido, para trocar', () => {
  const h = Mod.corpoDoModelo('emprego');
  assert.match(h, /name="espaco" value="Trabalho"/);
  assert.match(h, /name="grupo" value="Meu projeto"/);
  assert.match(h, /<textarea name="timers"[^>]*>Projeto\nReunião\nAdministrativo<\/textarea>/);
  assert.match(h, /Um por linha\. Dá para mudar tudo depois\./);
  assert.doesNotMatch(h, /data-pu="mais-grupo"/);
});

test('026.3: Freelancer pede os clientes (nenhum inventado) e diz o que vai criar', () => {
  const h = Mod.corpoDoModelo('freelancer');
  assert.match(h, /<textarea name="clientes" rows="3"[^>]*><\/textarea><small>Um por linha\. Cada cliente vira um grupo\.<\/small>/);
  assert.match(h, /<textarea name="timers" rows="2"[^>]*>Projeto\nReunião<\/textarea>/);
  assert.equal(Mod.vaiCriar(['Padaria', 'Escola', 'Loja'], ['Projeto', 'Reunião']), 'Vai criar 3 grupos, com 2 timers em cada um.');
  assert.equal(Mod.vaiCriar(['Padaria'], ['Projeto']), 'Vai criar 1 grupo, com 1 timer.');
  assert.equal(Mod.vaiCriar([], ['Projeto']), '');
  assert.equal(Mod.vaiCriar(['Padaria'], []), '');
  assert.deepEqual(Mod.blocosDosClientes(['Padaria', 'Escola'], ['Projeto']), [
    { espaco: null, grupo: 'Padaria', timers: ['Projeto'] },
    { espaco: null, grupo: 'Escola', timers: ['Projeto'] },
  ]);
});

test('026.3: Estudo e trabalho: um bloco por espaço e o "Mais um grupo"', () => {
  const h = Mod.corpoDoModelo('estudo');
  assert.equal((h.match(/<fieldset class="pu-bloco"/g) ?? []).length, 2);
  assert.match(h, /name="espaco" value="Trabalho"[\s\S]*name="grupo" value="Meu projeto"[\s\S]*>Projeto\nReunião<\/textarea>[\s\S]*name="espaco" value="Estudos"[\s\S]*name="grupo" value="Meu curso"[\s\S]*>Aulas\nExercícios<\/textarea>/);
  assert.match(h, /data-pu="mais-grupo">[\s\S]*Mais um grupo<\/button>/);
  // o bloco novo: no espaço do último, com o resto vazio; o que a pessoa escreve não vira HTML
  assert.match(Mod.htmlDoBloco({ espaco: '<Estudos>', grupo: '', timers: [] }), /name="espaco" value="&lt;Estudos&gt;"[\s\S]*name="grupo" value=""/);
});

test('026.3: antes de criar, o que falta em cada bloco (e o bloco todo vazio não atrapalha)', () => {
  const b = (espaco, grupo, timers) => ({ espaco, grupo, timers });
  assert.deepEqual(Mod.conferirBlocos([b('Trabalho', 'X', ['a'])]), { blocos: [b('Trabalho', 'X', ['a'])] });
  assert.deepEqual(Mod.conferirBlocos([b(null, '', ['a'])]), { erro: 'Dê um nome ao grupo.', i: 0, campo: 'grupo' });
  assert.deepEqual(Mod.conferirBlocos([b(null, 'X', [])]), { erro: 'Escreva pelo menos um timer.', i: 0, campo: 'timers' });
  assert.deepEqual(Mod.conferirBlocos([b('Trabalho', 'X', ['a']), b('', 'Y', ['b'])]), { erro: 'Dê um nome ao espaço.', i: 1, campo: 'espaco' });
  assert.deepEqual(Mod.conferirBlocos([b('Trabalho', 'X', ['a']), b('Estudos', '', [])]).blocos.length, 1);
  assert.equal(Mod.conferirBlocos([b(null, '', [])]).erro, 'Dê um nome ao grupo.', 'com um bloco só, ele é obrigatório');
});

test('026.3: cria na ordem escrita, e o espaço vazio do começo vira o primeiro', async () => {
  const n = nucleo();
  await Mod.criarBlocos([{ espaco: 'Trabalho', grupo: 'Meu projeto', timers: ['Projeto', 'Reunião'] }, { espaco: 'Estudos', grupo: 'Meu curso', timers: ['Aulas'] }, { espaco: 'estudos', grupo: 'Idiomas', timers: ['Inglês'] }], nada(), n.chamar);
  assert.deepEqual(n.espacos.map((e) => e.nome), ['Trabalho', 'Estudos'], 'nenhum "Geral" vazio sobra');
  assert.deepEqual(n.lista(), [['Trabalho', 'Meu projeto', ['Projeto', 'Reunião']], ['Estudos', 'Meu curso', ['Aulas']], ['Estudos', 'Idiomas', ['Inglês']]]);
});

test('026.3: o espaço que já existe é reaproveitado, e o que tem timers não muda de nome', async () => {
  const n = nucleo({ espacos: [{ id: 1, nome: 'Casa', ordem: 0, arquivado: false, ativos: 3, arquivados: 0 }, { id: 2, nome: 'Trabalho', ordem: 1, arquivado: false, ativos: 0, arquivados: 0 }] });
  await Mod.criarBlocos([{ espaco: ' trabalho ', grupo: 'X', timers: ['a'] }, { espaco: 'Estudos', grupo: 'Y', timers: ['b'] }], nada(), n.chamar);
  assert.deepEqual(n.espacos.map((e) => e.nome), ['Casa', 'Trabalho', 'Estudos']);
  assert.deepEqual(n.lista().map((l) => l[0]), ['Trabalho', 'Estudos']);
  // sem espaço (Freelancer e Do zero): o grupo vai no primeiro, que fica como está
  const f = nucleo();
  await Mod.criarBlocos([{ espaco: null, grupo: 'Padaria', timers: ['Projeto'] }], nada(), f.chamar);
  assert.deepEqual([f.espacos[0].nome, f.lista()], ['Geral', [['Geral', 'Padaria', ['Projeto']]]]);
});

test('026.3: se falhar no meio, o "Criar" de novo só cria o que falta', async () => {
  const blocos = [{ espaco: 'Trabalho', grupo: 'A', timers: ['a1', 'a2'] }, { espaco: 'Estudos', grupo: 'B', timers: ['b1', 'b2'] }];
  const certo = [['Trabalho', 'A', ['a1', 'a2']], ['Estudos', 'B', ['b1', 'b2']]];
  // 8 criações: 2 espaços, 2 grupos e 4 timers; cada uma falha uma vez
  for (let falhar = 1; falhar <= 8; falhar++) {
    const n = nucleo({ falhar });
    const feito = nada();
    await assert.rejects(async () => Mod.criarBlocos(blocos, feito, n.chamar), (e) => e === 'o banco recusou', `a ${falhar}ª falha`);
    await Mod.criarBlocos(blocos, feito, n.chamar);
    assert.deepEqual(n.lista().map(([e, g, t]) => [e, g, [...t].sort()]).sort(), [...certo].sort(), `falha na ${falhar}ª`);
    assert.deepEqual(n.espacos.map((e) => e.nome), ['Trabalho', 'Estudos']);
  }
});

test('026.3: a Reunião conta como Reunião, e os timers do bloco de estudo, como Estudo', async () => {
  const criar = async (modelo, blocos) => {
    const n = nucleo();
    await Mod.criarBlocos(blocos, nada(), n.chamar, Mod.atividadeDoTimer(modelo));
    return Object.fromEntries(n.timers.map((t) => [`${n.grupos.find((g) => g.id === t.grupo_id).nome}/${t.nome}`, t.atividade]));
  };
  assert.deepEqual(await criar('emprego', TEXTOS.puModelos.emprego.blocos), { 'Meu projeto/Projeto': 1, 'Meu projeto/Reunião': 2, 'Meu projeto/Administrativo': 1 });
  assert.deepEqual(await criar('freelancer', Mod.blocosDosClientes(['Padaria'], [' reunião ', 'Projeto'])), { 'Padaria/ reunião ': 2, 'Padaria/Projeto': 1 });
  // no bloco de estudo, também o timer que a pessoa escreveu
  const [trabalho, estudos] = TEXTOS.puModelos.estudo.blocos;
  assert.deepEqual(await criar('estudo', [trabalho, { ...estudos, timers: ['Aulas', 'Prova'], atividade: 3 }]), { 'Meu projeto/Projeto': 1, 'Meu projeto/Reunião': 2, 'Meu curso/Aulas': 3, 'Meu curso/Prova': 3 });
  // "Do zero" fica como antes: tudo em Trabalho
  assert.deepEqual(await criar('zero', [{ espaco: null, grupo: 'X', timers: ['Reunião'] }]), { 'X/Reunião': 1 });
  definirIdioma('en');
  try {
    assert.deepEqual(await criar('emprego', TEXTOS.puModelos.emprego.blocos), { 'My project/Project': 1, 'My project/Meeting': 2, 'My project/Admin': 1 });
  } finally {
    definirIdioma('pt-BR');
  }
});

test('026.3: o bloco do formulário leva a atividade dele, e o "Mais um grupo" copia a do último', () => {
  const h = Mod.corpoDoModelo('estudo');
  assert.deepEqual([...h.matchAll(/data-bloco-comeco data-atividade="(\d)"/g)].map((m) => m[1]), ['1', '3']);
  const bloco = (atividade, v) => ({ dataset: { atividade }, querySelector: (s) => ({ value: v[s.match(/name="(\w+)"/)[1]] }) });
  const form = { querySelectorAll: () => [bloco('3', { espaco: ' Estudos ', grupo: 'Meu curso', timers: 'Aulas\n' }), bloco(undefined, { espaco: 'Casa', grupo: 'Y', timers: 'a' })] };
  assert.deepEqual(Mod.lerBlocos(form, 'estudo'), [
    { espaco: 'Estudos', grupo: 'Meu curso', timers: ['Aulas'], atividade: 3 },
    { espaco: 'Casa', grupo: 'Y', timers: ['a'], atividade: 1 },
  ]);
  const pu = fonte('primeiro-uso.js');
  assert.match(pu, /const \{ espaco, atividade \} = lerBlocos\(form, modelo\)\.at\(-1\);/);
  assert.match(pu, /htmlDoBloco\(\{ espaco, grupo: '', timers: \[\], atividade \}\)/);
  assert.match(pu, /criarBlocos\(blocos, criado, chamar, atividadeDoTimer\(modelo\)\)/);
  // o Rust recebe a atividade; uma apagada ou arquivada não trava o "Criar"
  const rs = readFileSync(new URL('../../src-tauri/src/comandos.rs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(rs, /atividade_id: Option<i64>,\n\) -> Result<Snapshot, String> \{/);
  assert.match(rs, /atividade_id\.filter\(\|a\| n\.checar_atividade\(\*a\)\.is_ok\(\)\)/);
});

test('026.3: no passo, a escolha vem antes do formulário, e nada é criado até o "Criar"', () => {
  const pu = fonte('primeiro-uso.js');
  assert.match(pu, /aoEnviar: \(\) => \(semCriarTimers \? ligarClaude\(\) : escolherModelo\(\)\)/);
  assert.match(pu, /corpo: corpoDaEscolha\(modelo\),\s*enviar: TEXTOS\.continuar,\s*cancelar: TEXTOS\.pular,\s*aoCancelar: \(\) => ligarClaude\(\)/);
  assert.match(pu, /voltar: \(\) => escolherModelo\(modelo\)/);
});
