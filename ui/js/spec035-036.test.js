// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 035: a etiqueta "tarefa rodando" (o turno acabou, mas uma tarefa do Claude em segundo plano
// segue contando), com desde quando e até quando na dica. Spec 036: os avisos dos hooks no dock e a
// opção "Religar os hooks sozinho" nos Ajustes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { definirIdioma } from './textos.js';
import { etiquetaComposta, dicaDaTarefa, ehLembrete, podeEncerrar, avisosDosHooks, ultimaVezDosHooks } from './formato.js';
import { etiquetaSituacao, motivoNaTela } from './componentes.js';
import { ICONE_DO_ESTADO } from './icones.js';

const fonte = (nome) => readFileSync(new URL(nome, import.meta.url), 'utf8');

/** Roda `f` com o idioma `id` e volta ao português (os outros testes contam com ele). */
function em(id, f) {
  definirIdioma(id);
  try {
    return f();
  } finally {
    definirIdioma('pt-BR');
  }
}

/** A hora do relógio em 26/11 (a dica mostra a hora local). */
const as = (h, m) => new Date(2026, 10, 26, h, m).getTime();

/** Um timer com a tarefa rodando desde 10:12, até 10:42 no máximo. */
const comTarefa = (extra = {}) => ({
  id: 1,
  nome: 'Projeto A',
  rodando: true,
  motivo: 'claude',
  situacao: 'tarefa',
  situacao_claude: 'tarefa',
  tarefa_desde: as(10, 12),
  tarefa_ate: as(10, 42),
  manual_atividade_id: null,
  trechos: [],
  ...extra,
});

test('spec 035: a etiqueta "tarefa rodando" e a dica com desde quando e até quando', () => {
  const e = etiquetaComposta(comTarefa(), as(10, 20), 0);
  assert.equal(e.texto, 'tarefa rodando');
  assert.equal(e.dica, 'Uma tarefa do Claude em segundo plano segue rodando desde 10:12. Conta até ela terminar, no máximo até 10:42.');
  assert.equal(etiquetaComposta(comTarefa(), as(10, 20), 0, 'longa').texto, 'Claude: tarefa rodando');
  // com o ▶ ligado: as duas partes, e a mesma dica
  const m = etiquetaComposta(comTarefa({ manual_atividade_id: 1, situacao: 'tarefa' }), as(10, 20), 0);
  assert.equal(m.texto, '▶ ligado · tarefa rodando');
  assert.match(m.dica, /desde 10:12/);
  // depois da notificação de fim: até o Claude responder a ela
  assert.equal(dicaDaTarefa(comTarefa({ tarefa_ate: null })), 'Uma tarefa do Claude em segundo plano rodou desde 10:12. Conta até o Claude responder a ela.');
  assert.equal(dicaDaTarefa({ situacao: 'trabalhando' }), null);
  // as outras etiquetas não ganham dica
  assert.equal(etiquetaComposta(comTarefa({ situacao: 'trabalhando', situacao_claude: 'trabalhando' }), as(10, 20), 0).dica, undefined);
  // conta: não é lembrete, e o ■ vale
  assert.equal(ehLembrete('tarefa'), false);
  assert.equal(podeEncerrar(comTarefa()), true);
  em('en', () => {
    const e = etiquetaComposta(comTarefa(), as(10, 20), 0);
    assert.equal(e.texto, 'task running');
    assert.equal(e.dica, 'A Claude background task has been running since 10:12. It counts until it ends, at most until 10:42.');
    assert.equal(etiquetaComposta(comTarefa(), as(10, 20), 0, 'longa').texto, 'Claude: task running');
  });
});

test('spec 035: o cartão, o painel e o dock mostram a dica; a cor é a de quem conta', () => {
  const c = etiquetaSituacao(comTarefa(), as(10, 20));
  assert.match(c, /class="ksit tarefa"/);
  assert.match(c, /title="Uma tarefa do Claude em segundo plano segue rodando desde 10:12/);
  const p = motivoNaTela(comTarefa(), as(10, 20));
  assert.match(p, /Claude: tarefa rodando/);
  assert.match(p, /title="Uma tarefa do Claude/);
  // o dock usa a dica nas duas etiquetas: a do expandido e a do selo do recolhido (spec 018, D2)
  const dock = fonte('./dock.js');
  assert.equal(dock.match(/title="\$\{esc\(e\.dica \?\? e\.texto\)\}"/g).length, 1);
  assert.match(dock, /return nome \? \{ icone: nome, dica: e\.dica \?\? porExtenso\(e\) \} : null;/);
  for (const css of ['../css/app.css', '../css/dock.css']) assert.match(fonte(css), /\.s-tarefa/, css);
  // spec 017: a etiqueta da tarefa é a neutra do .ksit, a mesma do "trabalhando" (nenhuma regra muda o tom das duas)
  assert.match(fonte('../css/app.css'), /\n\.ksit \{\s*--s: var\(--tx2\);/);
  assert.doesNotMatch(fonte('../css/app.css'), /\.ksit\.(tarefa|trabalhando)\b/);
  // no dock recolhido (spec 018, D2), a tarefa tem o ícone do "trabalhando" (o brilho), e nenhuma
  // regra escreve um estado além do "esperando você"
  assert.equal(ICONE_DO_ESTADO.tarefa, ICONE_DO_ESTADO.trabalhando);
  assert.deepEqual(fonte('../css/dock.css').match(/\.dk \.sit\.\w+/g), ['.dk .sit.esperando']);
});

// ---- spec 036 ----

/** A meia-noite de 14/12 e um instante do dia, em ms (o dia do estado começa nela). */
const DIA = Date.UTC(2026, 11, 14, 3, 0);
const hora = (h, m) => DIA + (h * 60 + m) * 60_000;

test('spec 036: o dock pergunta uma vez por saída, diz o problema e avisa o religado', () => {
  const s = {
    dia_inicio: DIA,
    hooks_fora: [
      { lugar: 'Ubuntu', desde: hora(10, 0), problema: null, religa_sozinho: false },
      // o Chronn vai religar sozinho daqui a pouco: não pergunta
      { lugar: 'windows', desde: hora(10, 0), problema: null, religa_sozinho: true },
      { lugar: 'Debian', desde: hora(9, 0), problema: 'invalido', religa_sozinho: false },
      { lugar: 'Fedora', desde: hora(9, 0), problema: 'briga', religa_sozinho: false },
      { lugar: 'Alpine', desde: hora(9, 0), problema: 'link', religa_sozinho: false },
      { lugar: 'Kali', desde: hora(9, 0), problema: 'falhou', religa_sozinho: false },
    ],
    hooks_religados: [{ lugar: 'windows', em: hora(10, 12) }],
  };
  const vistos = new Set();
  const a = avisosDosHooks(s, vistos);
  assert.deepEqual(
    a.map((x) => [x.lugar, x.tipo]),
    [['Ubuntu', 'pergunta'], ['Debian', 'problema'], ['Fedora', 'briga'], ['Alpine', 'problema'], ['Kali', 'falhou'], ['windows', 'religado']],
  );
  assert.equal(a[0].texto, 'Os hooks saíram do settings.json do Ubuntu: as sessões de lá não contam.');
  assert.match(a[1].texto, /^O settings\.json do Debian não é um JSON válido: o Chronn não mexe nele/);
  assert.equal(a[2].texto, 'Outro programa está tirando os hooks do Fedora: o Chronn parou de religar sozinho ali.');
  assert.match(a[3].texto, /link simbólico/);
  assert.match(a[4].texto, /^Não deu para religar os hooks no Kali/);
  assert.equal(a[5].texto, 'Hooks religados no Windows às 10:12');
  // uma vez por saída: a mesma saída não volta; uma saída nova (outro "desde") volta
  for (const x of a) vistos.add(x.chave);
  assert.deepEqual(avisosDosHooks(s, vistos), []);
  const nova = { ...s, hooks_fora: [{ lugar: 'Ubuntu', desde: hora(11, 0), problema: null, religa_sozinho: false }], hooks_religados: [] };
  assert.equal(avisosDosHooks(nova, vistos).length, 1);
  // a briga que vem depois da pergunta, na mesma saída, também avisa
  const briga = { ...s, hooks_fora: [{ lugar: 'Ubuntu', desde: hora(10, 0), problema: 'briga', religa_sozinho: false }], hooks_religados: [] };
  assert.equal(avisosDosHooks(briga, vistos)[0].tipo, 'briga');
  // os hooks de outra versão têm texto próprio; o kit tirando de vez, na mesma saída, avisa de novo
  const antigos = { ...s, hooks_fora: [{ lugar: 'Ubuntu', desde: hora(12, 0), problema: null, religa_sozinho: false, antigos: true }], hooks_religados: [] };
  const [an] = avisosDosHooks(antigos, vistos);
  assert.equal(an.texto, 'Os hooks do Chronn no Ubuntu são de outra versão: algumas sessões de lá podem não contar.');
  assert.equal(an.tipo, 'antigos', 'decisão 15: só o "Religar", sem o "Religar sempre sozinho"');
  // com a opção ligada, o núcleo também manda `religa_sozinho: false` para eles: o dock avisa
  const comOpcao = { ...antigos, hooks_fora: [{ ...antigos.hooks_fora[0], desde: hora(12, 30) }] };
  assert.equal(avisosDosHooks(comOpcao, new Set())[0].tipo, 'antigos');
  vistos.add(an.chave);
  const deVez = { ...antigos, hooks_fora: [{ ...antigos.hooks_fora[0], antigos: false }] };
  assert.equal(avisosDosHooks(deVez, vistos)[0].texto, 'Os hooks saíram do settings.json do Ubuntu: as sessões de lá não contam.');
  em('en', () => {
    assert.equal(avisosDosHooks(antigos, new Set())[0].texto, 'Chronn’s hooks in Ubuntu are from another version: some sessions there may not count.');
    const e = avisosDosHooks(s, new Set());
    assert.equal(e[0].texto, 'The hooks left the settings.json in Ubuntu: sessions there don’t count.');
    assert.equal(e[5].texto, 'Hooks reconnected in Windows at 10:12');
  });
  assert.deepEqual(avisosDosHooks({}, new Set()), [], 'um estado de antes, sem os campos');
});

test('spec 036: a última vez nos Ajustes e a caixa "Religar os hooks sozinho"', async () => {
  assert.equal(ultimaVezDosHooks({ hooks_religados_em: null }, DIA), 'Ainda não precisou.');
  assert.equal(ultimaVezDosHooks({ hooks_religados_em: hora(10, 12), hooks_religados_onde: 'Ubuntu' }, DIA), 'Última vez: Ubuntu, hoje às 10:12.');
  assert.equal(ultimaVezDosHooks({ hooks_religados_em: hora(-2, 0), hooks_religados_onde: 'windows' }, DIA), 'Última vez: Windows, ontem 22:00.');
  em('en', () => assert.equal(ultimaVezDosHooks({ hooks_religados_em: hora(10, 12), hooks_religados_onde: 'Ubuntu' }, DIA), 'Last time: Ubuntu, today at 10:12.'));
  const { htmlReligar } = await import('./ajustes.js');
  const desligada = htmlReligar({ religar_hooks: false, hooks_religados_em: null }, DIA);
  assert.match(desligada, /name="religar_hooks"(?! checked)/);
  assert.match(desligada, /Religar os hooks sozinho/);
  assert.match(desligada, /Ainda não precisou\./);
  assert.match(htmlReligar({ religar_hooks: true }, DIA), /name="religar_hooks" checked/);
  // a caixa grava pelo "salvar" de sempre e acompanha o estado novo
  const aj = fonte('./ajustes.js');
  assert.match(aj, /if \(nome === 'religar_hooks'\) \{\n\s*const v = el\.checked;\n\s*return salvar\(\(c\) => \(c\.religar_hooks = v\)\);/);
  assert.match(aj, /'parar_play_claude', 'religar_hooks'\]\) \{/);
  // o dock: a pergunta com os dois botões, depois das dicas e da leitura
  const dock = fonte('./dock.js');
  assert.match(dock, /verLeituraApp\(s\);\n\s*verHooks\(s\);/);
  assert.match(dock, /chamar\('hooks_religar', \{ lugar: a\.lugar \}\)/);
  assert.match(dock, /chamar\('hooks_religar_sempre', \{ lugar: a\.lugar \}\)/);
  assert.match(dock, /botao2: TEXTOS\.religarSempre/);
});
