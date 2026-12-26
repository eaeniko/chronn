// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// D63: o Sobre dizia "versão mais recente" com uma versão nova já achada pela busca automática.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verificacaoDepoisDaBusca } from './ajustes.js';

const nova = { versao: '9.9.9', notas: '' };

test('D63: a busca automática com o app aberto atualiza a linha do Sobre', () => {
  assert.deepEqual(verificacaoDepoisDaBusca({ estado: 'recente', novidade: null }, nova), { estado: 'disponivel', novidade: nova });
  assert.deepEqual(verificacaoDepoisDaBusca({ estado: null, novidade: null }, nova), { estado: 'disponivel', novidade: nova });
  assert.deepEqual(verificacaoDepoisDaBusca({ estado: 'disponivel', novidade: nova }, null), { estado: 'recente', novidade: null });
  // sem ninguém ter verificado, nada aparece sozinho; e a busca do botão põe o próprio resultado
  const vazia = { estado: null, novidade: null };
  assert.equal(verificacaoDepoisDaBusca(vazia, null), vazia);
  const procurando = { estado: 'procurando', novidade: null };
  assert.equal(verificacaoDepoisDaBusca(procurando, nova), procurando);
  assert.match(readFileSync(new URL('./painel.js', import.meta.url), 'utf8'), /ouvir\('atualizacao', seguirAtualizacao\)/);
});
