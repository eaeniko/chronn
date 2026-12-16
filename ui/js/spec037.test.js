// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 037, parte A (US 037.2): a contagem anônima de cópias. A caixa "Contar esta cópia
// (anônimo)" no Ajustes → Sobre, logo abaixo da busca automática (apagada sem ela), a dica nova da
// busca e o aviso de uma vez no dock, com "Entendi" e "Desligar a contagem".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { htmlAtualizacao } from './atualizacao.js';
import { avisoDaContagem } from './formato.js';
import { DICIONARIOS, definirIdioma } from './textos.js';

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

const caixa = (h) => /<input type="checkbox" name="contar_copia"[^>]*>/.exec(h)?.[0] ?? '';

test('spec 037: a caixa "Contar esta cópia", logo depois da busca automática, com a dica', () => {
  const h = htmlAtualizacao({ ligada: true, contar: true, ultima: null, app: 'Chronn' });
  assert.equal(caixa(h), '<input type="checkbox" name="contar_copia" checked>');
  // spec 025 (D26): a dica numa frase, com o resto no "Saiba mais", fora do <label>
  assert.match(
    h,
    /<label class="chk">\s*<input type="checkbox" name="contar_copia" checked><span>Contar esta cópia \(anônimo\)<small id="aj-mais-contar_copia">Uma vez por semana e a cada versão nova, o Chronn baixa do GitHub um arquivo vazio\.<\/small><\/span>\s*<\/label><details class="mais aj-mais" data-mais="contar_copia"><summary aria-describedby="aj-mais-contar_copia">Saiba mais<\/summary><div class="mais-corpo"><p>O número de downloads diz quantas cópias estão em uso; nada identifica você nem esta cópia\. Só com a busca automática ligada\.<\/p><\/div><\/details>/,
  );
  // logo depois da caixa da busca automática, antes da data da última busca
  const auto = h.indexOf('name="atualizar_auto"');
  const contar = h.indexOf('name="contar_copia"');
  assert.ok(auto > 0 && contar > auto && h.indexOf('data-atu="ultima"') > contar);
  assert.equal(h.match(/<label class="chk">/g).length, 2);
  // a dica nova da busca: a busca e a contagem são o único uso da internet
  assert.match(h, /name="atualizar_auto" checked><span>Procurar atualizações automaticamente<small>Uma vez por dia, ao abrir o app\. A busca e a contagem abaixo são o único uso da internet do Chronn\.<\/small>/);
  // a busca desligada: a caixa vem apagada (e marcada como estava)
  assert.equal(caixa(htmlAtualizacao({ ligada: false, contar: true, ultima: null })), '<input type="checkbox" name="contar_copia" checked disabled>');
  // desligada: desmarcada
  assert.equal(caixa(htmlAtualizacao({ ligada: true, contar: false, ultima: null })), '<input type="checkbox" name="contar_copia">');
  assert.equal(caixa(htmlAtualizacao({ ligada: false, contar: false, ultima: null })), '<input type="checkbox" name="contar_copia" disabled>');
  em('en', () => {
    const e = htmlAtualizacao({ ligada: true, contar: true, ultima: null, app: 'Chronn' });
    assert.match(
      e,
      /name="contar_copia" checked><span>Count this copy \(anonymous\)<small id="aj-mais-contar_copia">Once a week and on each new version, Chronn downloads an empty file from GitHub\.<\/small><\/span>\s*<\/label><details class="mais aj-mais" data-mais="contar_copia"><summary aria-describedby="aj-mais-contar_copia">Learn more<\/summary><div class="mais-corpo"><p>The download count tells how many copies are in use; nothing identifies you or this copy\. Only with automatic update checks on\.<\/p>/,
    );
    assert.match(e, /Check for updates automatically<small>Once a day, when the app opens\. This check and the count below are the only things Chronn uses the internet for\.<\/small>/);
  });
});

test('spec 037: os textos novos, exatamente, nos dois idiomas', () => {
  const pt = DICIONARIOS['pt-BR'];
  const en = DICIONARIOS.en;
  assert.equal(pt.atualizarAutoDica('Chronn'), 'Uma vez por dia, ao abrir o app. A busca e a contagem abaixo são o único uso da internet do Chronn.');
  assert.equal(en.atualizarAutoDica('Chronn'), 'Once a day, when the app opens. This check and the count below are the only things Chronn uses the internet for.');
  // spec 025 (D26): a dica longa da contagem numa frase (a chave de sempre) e o resto no "Saiba mais" (a …Mais)
  assert.equal(pt.contarCopia, 'Contar esta cópia (anônimo)');
  assert.equal(en.contarCopia, 'Count this copy (anonymous)');
  assert.equal(pt.contarCopiaDica('Chronn'), 'Uma vez por semana e a cada versão nova, o Chronn baixa do GitHub um arquivo vazio.');
  assert.equal(pt.contarCopiaDicaMais, 'O número de downloads diz quantas cópias estão em uso; nada identifica você nem esta cópia. Só com a busca automática ligada.');
  assert.equal(en.contarCopiaDica('Chronn'), 'Once a week and on each new version, Chronn downloads an empty file from GitHub.');
  assert.equal(en.contarCopiaDicaMais, 'The download count tells how many copies are in use; nothing identifies you or this copy. Only with automatic update checks on.');
  assert.equal(
    pt.avisoContagem('Chronn'),
    'Novo: uma vez por semana e a cada versão nova, o Chronn baixa do GitHub um arquivo vazio, só para contar quantas cópias estão em uso. Nada identifica você nem esta cópia. Dá para desligar aqui ou em Ajustes → Sobre.',
  );
  assert.equal(
    en.avisoContagem('Chronn'),
    'New: once a week and on each new version, Chronn downloads an empty file from GitHub, only to count how many copies are in use. Nothing identifies you or this copy. You can turn it off here or in Settings → About.',
  );
  assert.equal(pt.desligarContagem, 'Desligar a contagem');
  assert.equal(en.desligarContagem, 'Turn off the count');
});

test('spec 037: o aviso de uma vez, só até a resposta e com a contagem possível', () => {
  const padrao = { contar_copia: true, atualizar_auto: true, contagem_avisada: false };
  const texto = DICIONARIOS['pt-BR'].avisoContagem(globalThis.NOME_APP);
  assert.deepEqual(avisoDaContagem(padrao, false), { texto });
  // a config sem os campos (a de antes) também avisa
  assert.deepEqual(avisoDaContagem({ atualizar_auto: true }, false), { texto });
  em('en', () => assert.deepEqual(avisoDaContagem(padrao, false), { texto: DICIONARIOS.en.avisoContagem(globalThis.NOME_APP) }));
  // respondido, a contagem ou a busca desligada, o perfil de teste: nada
  assert.equal(avisoDaContagem({ ...padrao, contagem_avisada: true }, false), null);
  assert.equal(avisoDaContagem({ ...padrao, contar_copia: false }, false), null);
  assert.equal(avisoDaContagem({ ...padrao, atualizar_auto: false }, false), null);
  assert.equal(avisoDaContagem(padrao, true), null);
  // antes do primeiro estado: nada
  assert.equal(avisoDaContagem(undefined, false), null);
});

test('spec 037: o dock responde pelo `contagem_aviso`, e a caixa salva direto', () => {
  const d = fonte('dock.js');
  assert.match(d, /avisoForaDoDock\(a\.texto, TEXTOS\.entendi, \(\) => chamar\('contagem_aviso', \{ desligar: false \}\), AVISO_CONTAGEM_MS, \{\s*botao2: TEXTOS\.desligarContagem,\s*acao2: \(\) => chamar\('contagem_aviso', \{ desligar: true \}\),/);
  assert.match(d, /const AVISO_CONTAGEM_MS = 60_000;/);
  // um de cada vez (com outro aviso à vista, tenta de novo) e no máximo uma vez por abertura
  assert.match(d, /if \(contagemMostrada\) return;/);
  assert.match(d, /if \(avisoAtual\) \{\s*contagemDeNovo = setTimeout\(/);
  assert.match(d, /verHooks\(s\);\s*verContagem\(s\);/);
  const a = fonte('ajustes.js');
  assert.match(a, /htmlAtualizacao\(\{ ligada: c\.atualizar_auto !== false, ultima: c\.atualizacao_ultima \?\? null, [^}]*contar: c\.contar_copia !== false/);
  assert.match(a, /nome === 'atualizar_auto' \|\| nome === 'contar_copia' \|\|/);
  // o redesenho pelo estado: a caixa acompanha a marca e fica apagada sem a busca automática
  assert.match(a, /contar\.checked = c\.contar_copia !== false;/);
  assert.match(a, /contar\.disabled = c\.atualizar_auto === false;/);
});

test('spec 037: as chaves novas existem nos dois idiomas', () => {
  for (const k of ['contarCopia', 'contarCopiaDica', 'avisoContagem', 'desligarContagem']) {
    assert.ok(DICIONARIOS['pt-BR'][k] !== undefined && DICIONARIOS.en[k] !== undefined, k);
  }
});

test('spec 037 (ressalva 1): com o dock escondido, a faixa da janela principal traz também o segundo botão do aviso', () => {
  // o "Desligar a contagem" (e o "Religar sempre sozinho" dos hooks) volta ao dock como o botão 2
  const p = fonte('painel.js');
  assert.match(
    p,
    /window\.__TAURI__\.event\.listen\('aviso-do-dock', \(\{ payload: a \}\) =>\s*faixa\(\s*a\.texto,\s*a\.botao \?\? null,\s*a\.botao \? \(\) => chamar\('aviso_clicado', \{ id: a\.id \}\) : null,\s*a\.ms \?\? 4000,\s*a\.botao2 \? \{ rotulo: a\.botao2, aoClicar: \(\) => chamar\('aviso_clicado', \{ id: a\.id, qual: 2 \}\) \} : null,\s*\),\s*\);/,
  );
});

test('spec 037 (ressalva 3): a caixa apagada do Sobre parece apagada (o texto no tom fraco, sem a mãozinha)', () => {
  const css = readFileSync(new URL('../css/dialogo.css', import.meta.url), 'utf8');
  // a cor é a do ajustes.css (--tx3, legível); aqui só o cursor (revisão final da 025: sem o --mu de 12 px)
  assert.match(css, /^\.aj-atu \.chk:has\(input:disabled\) \{ cursor: default; \}$/m);
  assert.match(readFileSync(new URL('../css/ajustes.css', import.meta.url), 'utf8'), /^\.aj \.chk:has\(input:disabled\) \{ color: var\(--tx3\); \}$/m);
  // só no bloco de atualização do Sobre: a atividade padrão do editar timer e o "Iniciar com o
  // Windows" ficam como antes
  assert.doesNotMatch(css, /^\.chk:has\(/m);
  // ao lado das regras do `.chk`, depois da que dá a cor e o cursor de sempre
  const regra = css.indexOf('.aj-atu .chk:has(input:disabled)');
  assert.ok(regra > css.indexOf('.chk { display: flex;') && regra > css.indexOf('.chk span {'));
});

test('spec 037 (revisão): o aviso interrompido por outro volta na mesma abertura; o prazo vencido não é resposta', () => {
  const d = fonte('dock.js');
  // no `extra` do aviso: interrompido, a marca sai e ele tenta de novo (esperando a vez)
  assert.match(
    d,
    /acao2: \(\) => chamar\('contagem_aviso', \{ desligar: true \}\),\s*aoSair: \(motivo\) => \{\s*(\/\/[^\n]*\s*)*if \(motivo === 'interrompido'\) \{\s*contagemMostrada = false;\s*contagemDeNovo = setTimeout\(\(\) => snap && verContagem\(snap\), 2_000\);\s*\}\s*\},/,
  );
  // só ali a marca volta a falso: o "venceu" (e o clique) não traz o aviso de volta nesta abertura
  assert.equal(d.match(/(?<!let )contagemMostrada = false/g).length, 1);
});
