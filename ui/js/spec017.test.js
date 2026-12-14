// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 017, US 017.3: o sinal do cabeçalho é o ícone G "Ilha" (a pílula do dock, com o ponto).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ler = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');

test('spec 017: o sinal do cabeçalho é a Ilha no ladrilho grafite, e não o anel de antes', () => {
  const css = ler('../css/app.css');
  const regra = css.match(/\.logo b \{([^}]*)\}/);
  assert.ok(regra, 'a regra do sinal');
  assert.match(regra[1], /width: 20px; height: 20px/);
  const svg = regra[1].match(/url\("data:image\/svg\+xml,([^"]*)"\)/);
  assert.ok(svg, 'o desenho em SVG, dentro do CSS');
  const corpo = decodeURIComponent(svg[1]);
  // o ladrilho grafite, a pílula branca, o ponto coral e a barra do tempo (o desenho de 20 px)
  assert.match(corpo, /stop-color='#303035'.*stop-color='#151517'/);
  assert.match(corpo, /<rect x='2' y='6' width='16' height='8' rx='4' fill='#fff'\/>/);
  assert.match(corpo, /<circle cx='6' cy='10' r='2.1' fill='#ff6b4a'\/>/);
  assert.match(corpo, /<rect x='10' y='9' width='5' height='2' rx='1' fill='#1c1c1f'\/>/);
  assert.doesNotMatch(regra[1], /conic-gradient|border-radius: 50%/);
});

test('spec 017: o cabeçalho e a tela Sobre usam o mesmo sinal (a mesma classe)', () => {
  assert.match(ler('../index.html'), /<div class="logo"><b aria-hidden="true"><\/b><span data-nome-app><\/span><\/div>/);
  assert.match(ler('./ajustes.js'), /<div class="logo"><b aria-hidden="true"><\/b>/);
});
