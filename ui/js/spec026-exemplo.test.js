// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 026 (US 026.4): o "Ver como fica": outra janela, com um dia inventado.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DICIONARIOS } from './textos.js';

const fonte = (nome) => readFileSync(new URL(`./${nome}`, import.meta.url), 'utf8');

test('026.4: a tarja do exemplo diz que nada ali é da pessoa e tem a saída', async () => {
  const { htmlDaTarja } = await import('./exemplo.js');
  const { PERFIL_EXEMPLO } = await import('./nome.js');
  assert.equal(PERFIL_EXEMPLO, false, 'fora da janela de exemplo');
  assert.equal(htmlDaTarja(), '<div class="tarja-exemplo" role="note"><b>Dados de exemplo</b><span>Nada aqui é seu, e nada fica guardado.</span><button type="button" class="bt mini" data-exemplo="sair">Sair do exemplo</button></div>');
  assert.equal(DICIONARIOS.en.exemploTexto, 'Nothing here is yours, and nothing is kept.');
  const p = fonte('painel.js');
  assert.match(p, /if \(PERFIL_EXEMPLO\) porTarja\(/, 'só na janela de exemplo');
  assert.match(fonte('exemplo.js'), /chamar\('exemplo_fechar'\)/);
});

test('026.4: o "Ver como fica" está nas boas-vindas, à esquerda, e no menu do "?"; dentro do exemplo, em nenhum dos dois', async () => {
  const pu = fonte('primeiro-uso.js');
  assert.match(pu, /aEsquerda: PERFIL_EXEMPLO \? '' : `<button type="button" class="bt" data-pu="exemplo">\$\{esc\(TEXTOS\.verComoFica\)\}<\/button>`/);
  assert.match(pu, /\[data-pu="exemplo"\]'\)\?\.addEventListener\('click', \(\) => abrirExemplo\(\)\.catch\(\(e\) => h\.mostrarErro\(textoDoErro\(e\)\)\)\)/);
  const { itensDoMenuAjuda } = await import('./tour.js');
  assert.deepEqual(itensDoMenuAjuda('painel').at(-1), { id: 'exemplo', rotulo: 'Ver com dados de exemplo' });
  assert.ok(!itensDoMenuAjuda('painel', true).some((i) => i.id === 'exemplo'));
  assert.match(fonte('painel.js'), /b\.dataset\.ajuda === 'exemplo'\) abrirExemplo\(\)\.catch\(/);
});

test('026.4: a hora da página vem só do Date.now(), o relógio que a janela de exemplo acerta', () => {
  for (const nome of readdirSync(new URL('.', import.meta.url))) {
    if (!nome.endsWith('.js') || nome.endsWith('.test.js')) continue;
    // `new Date()` sem nada dentro leria o relógio de verdade
    assert.doesNotMatch(fonte(nome).replace(/^\s*(\/\/|\*).*$/gm, ''), /new Date\(\s*\)/, nome);
  }
});
