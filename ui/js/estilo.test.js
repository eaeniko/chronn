// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const pasta = new URL('../css/', import.meta.url);
const css = readdirSync(pasta).filter((f) => f.endsWith('.css')).map((f) => [f, readFileSync(new URL(f, pasta), 'utf8')]);
// spec 025 (D36): a exceção é o giro do spinner do botão ocupado, que só existe enquanto o botão
// espera e só gira com movimento (dentro do no-preference)
const GIRO = /\n@media \(prefers-reduced-motion: no-preference\) \{\n  \.giro \{ animation: girar \.8s linear infinite; \}\n\}/;
test('nenhuma animação contínua no CSS (gastava GPU redesenhando a 60 fps), fora o giro do botão ocupado', () => {
  assert.ok(css.length >= 4);
  assert.match(css.find(([f]) => f === 'dialogo.css')[1], GIRO);
  for (const [f, t] of css) {
    assert.doesNotMatch(f === 'dialogo.css' ? t.replace(GIRO, '') : t, /infinite/, f);
    assert.doesNotMatch(t, /@keyframes\s+pulse/, f);
  }
});
test('rodando: bolinha com anel fixo no app e no dock', () => {
  const de = (nome) => css.find(([f]) => f === nome)[1];
  // spec 025: no Painel, o ponto da linha (.kl .pt; era o do cartão, .k .h i)
  for (const sel of ['.kl.on .pt', '.kc.on .h i']) assert.match(de('app.css'), new RegExp(`${sel.replace(/\./g, '\\.')} \\{ box-shadow: 0 0 0 3px`));
  // no dock, o anel de 3 px em rem (spec 030: cresce com o tamanho do dock)
  assert.match(de('dock.css'), /\.dx-r\.on i \{ box-shadow: 0 0 0 \.1875rem/);
  assert.match(de('dock.css'), /\.dk i \{[^}]*box-shadow: 0 0 0 \.1875rem/);
});
