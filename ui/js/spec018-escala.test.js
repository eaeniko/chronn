// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 018 (US 018.1, 018.4, 018.5 e 018.6): a escala em rem. Lê os CSS e confere que nenhum
// tamanho de texto fica em px (nem no atalho `font:`, nem em estilo montado pelo JS), que todo
// font-size é um token --f-* (ou inherit) e nenhum token fica abaixo de 12 px, que o raio vem dos
// tokens, que os botões de ícone têm 1.75rem e que a barra de rolagem fina, sem as setas, vale para
// todos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const semComentarios = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const PASTA_CSS = new URL('../css/', import.meta.url);
const PASTA_UI = new URL('../', import.meta.url);
const PASTA_JS = new URL('./', import.meta.url);
const CSS = Object.fromEntries(
  readdirSync(PASTA_CSS)
    .filter((f) => f.endsWith('.css'))
    .map((f) => [f, readFileSync(new URL(f, PASTA_CSS), 'utf8')]),
);
// o que monta estilo fora dos CSS: o JS da interface (menos os testes) e as páginas
const FORA_DO_CSS = [
  ...readdirSync(PASTA_JS)
    .filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'))
    .map((f) => [`js/${f}`, readFileSync(new URL(f, PASTA_JS), 'utf8')]),
  ...readdirSync(PASTA_UI)
    .filter((f) => f.endsWith('.html'))
    .map((f) => [f, readFileSync(new URL(f, PASTA_UI), 'utf8')]),
];

/** As regras de um CSS: { sel, corpo }, com o seletor numa linha só (as de dentro do @media também). */
function regras(css) {
  return [...semComentarios(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].replace(/\s+/g, ' ').trim(), corpo: m[2] }));
}
/** Os seletores de uma lista, separados pelas vírgulas de fora dos parênteses. */
function seletores(lista) {
  const saida = [];
  let fundo = 0;
  let atual = '';
  for (const c of lista) {
    if (c === '(') fundo++;
    if (c === ')') fundo--;
    if (c === ',' && fundo === 0) {
      saida.push(atual.trim());
      atual = '';
    } else atual += c;
  }
  return [...saida, atual.trim()];
}
/** As declarações `prop: valor` de todos os CSS, com o arquivo e o seletor. */
const DECLARACOES = Object.entries(CSS).flatMap(([arquivo, css]) =>
  regras(css).flatMap(({ sel, corpo }) =>
    [...corpo.matchAll(/(?:^|;)\s*([\w-]+)\s*:\s*([^;]+)/g)].map((d) => ({ arquivo, sel, prop: d[1], valor: d[2].trim() })),
  ),
);
const onde = (d) => `${d.arquivo}: ${d.sel} { ${d.prop}: ${d.valor} }`;

/**
 * A única exceção ao font-size fora dos tokens e no html (spec 030): o tamanho do dock, só no
 * `html[data-tamanho="grande"]` e no `html[data-tamanho="maior"]`, só em %, e só no dock.css e no
 * aviso.css. Tudo é rem, e o dock inteiro (e o aviso dele) cresce com o 1rem.
 */
const eTamanhoDoDock = (d) =>
  d.prop === 'font-size' &&
  ['dock.css', 'aviso.css'].includes(d.arquivo) &&
  /^html\[data-tamanho="(grande|maior)"\]$/.test(d.sel) &&
  /^\d+(\.\d+)?%$/.test(d.valor);

// ---- os tokens do tema.css (no bloco comum, o :root sozinho) ----

const COMUM = regras(CSS['tema.css']).filter((r) => r.sel === ':root');
const TOKENS = Object.fromEntries(COMUM.flatMap((r) => [...r.corpo.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((d) => [d[1], d[2].trim()])));
/** Um tamanho em px a 100% (1rem = 16 px), com os tokens do :root resolvidos; NaN se não for rem nem px. */
function px(valor) {
  const token = /^var\((--[\w-]+)\)$/.exec(valor.trim());
  if (token) return TOKENS[token[1]] ? px(TOKENS[token[1]]) : NaN;
  const m = /^(-?[\d.]+)(rem|px)$/.exec(valor.trim());
  return m ? Number(m[1]) * (m[2] === 'rem' ? 16 : 1) : NaN;
}

test('spec 018: os tokens de fonte, espaço e raio, com os valores da spec, num bloco :root só', () => {
  assert.equal(COMUM.length, 1, 'um bloco :root comum (o teste da spec 017 lê os tokens dele)');
  const esperados = {
    '--f-12': '.75rem', '--f-14': '.875rem', '--f-16': '1rem', '--f-20': '1.25rem', '--f-28': '1.75rem',
    '--e-1': '.25rem', '--e-2': '.5rem', '--e-3': '.75rem', '--e-4': '1rem', '--e-5': '1.5rem', '--e-6': '2rem',
    '--r-sm': '.375rem', '--r-md': '.625rem', '--r-lg': '.875rem', '--r-pill': '999px',
  };
  for (const [nome, valor] of Object.entries(esperados)) assert.equal(TOKENS[nome], valor, nome);
  // o --r-xl da tabela da spec (1.25rem) ficou de fora: nenhuma regra o usava (revisão final, F-M4)
  assert.equal(TOKENS['--r-xl'], undefined);
  // o raio das marcas pequenas (2 px), além dos da spec; e os dois respiros fora dos degraus: o da
  // borda das telas e dos diálogos (20 px) e o do dock recolhido do mockup D2 (6 px)
  assert.equal(TOKENS['--r-xs'], '.125rem');
  assert.equal(TOKENS['--e-borda'], '1.25rem');
  assert.equal(TOKENS['--e-dock'], '.375rem');
  // o relógio do painel do timer no Painel, menor que o total do dia (spec 025, revisão final, I2);
  // o do Foco fica no tamanho de antes
  assert.equal(TOKENS['--f-relogio'], 'clamp(2.25rem, 5cqw, 2.75rem)');
  assert.equal(TOKENS['--f-relogio-foco'], 'clamp(3.5rem, 8vw, 5.25rem)');
  // spec 025 (US 025.1): o total do dia no topo, o .hero do mockup da direção A (40 px)
  assert.equal(TOKENS['--f-total'], '2.5rem');
});

test('spec 018: nenhum token de fonte abaixo de 12 px (.75rem), nem o menor de um clamp', () => {
  const fontes = Object.entries(TOKENS).filter(([nome]) => nome.startsWith('--f-'));
  assert.ok(fontes.length >= 7, fontes.map(([n]) => n).join(', '));
  for (const [nome, valor] of fontes) {
    const clamp = /^clamp\(\s*([^,]+),\s*([^,]+),\s*([^)]+)\)$/.exec(valor);
    const menor = clamp ? clamp[1] : valor;
    assert.match(menor, /rem$/, `${nome}: em rem (${valor})`);
    assert.ok(px(menor) >= 12, `${nome}: ${valor} fica abaixo de 12 px`);
    if (clamp) assert.ok(px(clamp[3]) >= px(clamp[1]), `${nome}: o maior do clamp >= o menor`);
  }
});

test('spec 018: nenhum font-size nem atalho font: em px, em CSS nenhum', () => {
  const fontes = DECLARACOES.filter((d) => d.prop === 'font-size' || d.prop === 'font');
  assert.ok(fontes.length > 150, `${fontes.length} declarações de fonte`);
  const emPx = fontes.filter((d) => /\d(px|pt)\b/.test(d.valor));
  assert.deepEqual(emPx.map(onde), []);
});

test('spec 018: todo font-size é um token --f-* que existe (ou inherit), sem exceções', () => {
  for (const d of DECLARACOES.filter((x) => x.prop === 'font-size')) {
    const v = d.valor.replace(/\s*!important$/, '');
    if (v === 'inherit' || eTamanhoDoDock(d)) continue;
    const m = /^var\((--f-[\w-]+)\)$/.exec(v);
    assert.ok(m, `${onde(d)}: o tamanho é um token --f-*`);
    assert.ok(TOKENS[m[1]], `${onde(d)}: o token ${m[1]} existe no tema.css`);
  }
  // o atalho: font: inherit, ou o token antes da barra (ou do nome da fonte)
  for (const d of DECLARACOES.filter((x) => x.prop === 'font')) {
    if (d.valor === 'inherit') continue;
    const m = /^var\((--f-[\w-]+)\)(\/[\d.]+)? var\(--(fonte|mono)\)$/.exec(d.valor);
    assert.ok(m, `${onde(d)}: font: var(--f-*)/altura var(--fonte|--mono)`);
    assert.ok(TOKENS[m[1]], `${onde(d)}: o token ${m[1]} existe`);
  }
});

test('spec 018: nem o html nem o :root mudam o tamanho da fonte (o 1rem é o do navegador)', () => {
  const noHtml = (d) => seletores(d.sel).some((s) => /^(html|:root)(\[[^\]]*\])*$/.test(s));
  for (const d of DECLARACOES.filter((x) => x.prop === 'font-size' || x.prop === 'font')) {
    if (eTamanhoDoDock(d)) continue;
    assert.ok(!noHtml(d), `${onde(d)}: font-size no html`);
  }
  // a exceção do tamanho do dock (spec 030): as quatro regras, e nenhuma outra
  assert.deepEqual(DECLARACOES.filter(eTamanhoDoDock).map(onde).sort(), [
    'aviso.css: html[data-tamanho="grande"] { font-size: 112.5% }',
    'aviso.css: html[data-tamanho="maior"] { font-size: 125% }',
    'dock.css: html[data-tamanho="grande"] { font-size: 112.5% }',
    'dock.css: html[data-tamanho="maior"] { font-size: 125% }',
  ]);
  // e ela não abre a porta para outra: o html sem o tamanho, em px, outro valor, outro arquivo, o
  // :root ou o atalho font: continuam barrados
  const d = (arquivo, sel, valor, prop = 'font-size') => ({ arquivo, sel, prop, valor });
  for (const ok of [d('dock.css', 'html[data-tamanho="grande"]', '112.5%'), d('aviso.css', 'html[data-tamanho="maior"]', '125%')]) {
    assert.ok(eTamanhoDoDock(ok), onde(ok));
  }
  for (const ruim of [
    d('dock.css', 'html', '112.5%'),
    d('dock.css', 'html[data-tamanho="grande"]', '18px'),
    d('dock.css', 'html[data-tamanho="maior"]', '1.25rem'),
    d('dock.css', 'html[data-tamanho="normal"]', '100%'),
    d('dock.css', 'html[data-tamanho="enorme"]', '150%'),
    d('dock.css', ':root[data-tamanho="maior"]', '125%'),
    d('dock.css', 'html[data-tamanho="maior"]', '125%', 'font'),
    d('app.css', 'html[data-tamanho="maior"]', '125%'),
    d('tema.css', 'html[data-tamanho="grande"]', '112.5%'),
  ]) {
    assert.ok(!eTamanhoDoDock(ruim), `${onde(ruim)}: fora da exceção`);
  }
  // a base das três páginas é o --f-14 (eram 13 no app e 12 no dock)
  for (const [arquivo, sel] of [['app.css', 'body'], ['dock.css', 'body'], ['aviso.css', '.faixa']]) {
    const d = DECLARACOES.find((x) => x.arquivo === arquivo && x.sel === sel && x.prop === 'font');
    assert.ok(d, `${arquivo}: ${sel} com o atalho font:`);
    assert.match(d.valor, /^var\(--f-14\)\//, onde(d));
  }
});

/**
 * Os estilos de fonte e de raio que um JS ou uma página montam fora dos tokens: `font-size:` e
 * `fontSize =`, o atalho `font:` e `.style.font =`, o `setProperty('font-size' | 'font', …)`, e o
 * raio nas mesmas formas. Devolve a lista do que está errado.
 */
function estilosForaDosTokens(texto) {
  const erros = [];
  const tamanho = /^(var\(--f-[\w-]+\)|inherit)$/;
  const raio = /^(var\(--r-[\w-]+\)|50%|0|inherit)$/;
  const emPx = /\d(\.\d+)?(px|pt)\b/;
  for (const m of texto.matchAll(/(font-size|fontSize)\s*[:=]\s*['"`]?([^;'"`}\n]+)/g)) if (!tamanho.test(m[2].trim())) erros.push(`font-size ${m[2].trim()}`);
  for (const m of texto.matchAll(/\bfont\s*[:=]\s*['"`]?([^;'"`}\n]+)/g)) if (emPx.test(m[1])) erros.push(`font ${m[1].trim()}`);
  for (const m of texto.matchAll(/setProperty\(\s*['"`](font-size|font|border-radius)['"`]\s*,\s*['"`]([^'"`]+)/g)) {
    const v = m[2].trim();
    if (m[1] === 'font-size' ? !tamanho.test(v) : m[1] === 'font' ? emPx.test(v) : !raio.test(v)) erros.push(`setProperty ${m[1]} ${v}`);
  }
  for (const m of texto.matchAll(/(border-radius|borderRadius)\s*[:=]\s*['"`]?([^;'"`}\n]+)/g)) if (!raio.test(m[2].trim())) erros.push(`border-radius ${m[2].trim()}`);
  return erros;
}

test('spec 018: o JS e as páginas não montam tamanho de texto nem raio fora dos tokens', () => {
  // a busca pega cada forma (o que ela deixa passar também)
  const ruins = [
    `el.style.fontSize = '13px';`,
    `el.style.font = '12px/1.4 Segoe UI';`,
    `el.style.setProperty('font-size', '11px');`,
    `el.style.setProperty('font', '600 12px var(--fonte)');`,
    `<span style="font-size: 12px">`,
    '`<b style="font: 12px/1 var(--mono)">`',
    `el.style.borderRadius = '6px';`,
    `el.style.setProperty('border-radius', '8px');`,
  ];
  for (const r of ruins) assert.equal(estilosForaDosTokens(r).length, 1, r);
  const bons = [`el.style.fontSize = 'var(--f-14)';`, `el.style.setProperty('font-size', 'var(--f-12)');`, `el.style.font = 'inherit';`, `el.style.setProperty('--c', cor);`];
  for (const b of bons) assert.deepEqual(estilosForaDosTokens(b), [], b);
  for (const [arquivo, texto] of FORA_DO_CSS) assert.deepEqual(estilosForaDosTokens(texto), [], arquivo);
});

test('spec 018: todo border-radius vem dos tokens --r-* (ou 50% no círculo, 0, inherit)', () => {
  const raios = DECLARACOES.filter((d) => /radius$/.test(d.prop));
  assert.ok(raios.length > 100, `${raios.length} raios`);
  for (const d of raios) {
    if (['50%', 'inherit', '0'].includes(d.valor)) continue;
    for (const parte of d.valor.split(/\s+(?![^(]*\))/)) {
      assert.match(parte, /^(0|var\(--r-(xs|sm|md|lg|pill)\))$/, `${onde(d)}: "${parte}" fora dos tokens`);
    }
  }
});

// os botões de ícone (US 018.4, D46): [arquivo, seletor, as medidas que precisam de 28 px]. O ⋯ do
// timer (.km) fica com largura 0 até o hover ou o foco: conta a regra que abre
const BOTOES_DE_ICONE = [
  ['app.css', '.ic', ['width', 'height']], // ? e ⚙ do cabeçalho
  ['app.css', '.gh .ge', ['width', 'height']], // ⋯ do grupo
  ['app.css', '.kc .km', ['height']], // ⋯ dos cartões
  ['app.css', '.km[aria-expanded="true"]', ['width']],
  ['app.css', '.kc .pl', ['width', 'height']],
  ['app.css', '.kc .pe', ['width', 'height']],
  ['app.css', '.kc .h .reu', ['width', 'height']],
  // spec 025: a linha do timer no Painel (era o cartão, .k): o ⋯, o 👥, o ■ e o ▶
  ['app.css', '.kl .km', ['width', 'height']],
  ['app.css', '.kl .ka', ['width', 'height']],
  ['app.css', '.kl .pl', ['width', 'height']],
  ['app.css', '.mi', ['width', 'height']], // ✎ do timer
  ['app.css', '.dest .l .x', ['width', 'height']], // ✎ e ✕ das sessões
  ['app.css', '.lat .lp', ['width', 'height']], // ▶, ± e ↺ das atividades
  ['app.css', '.lat .le', ['width', 'height']],
  ['app.css', '.lat .lz', ['width', 'height']],
  ['app.css', '.lt-pl .pl', ['width', 'height']],
  ['app.css', '.tour-x', ['width', 'height']],
  ['app.css', '.faixa-topo .esconder', ['width', 'height']],
  ['dock.css', '.dk .p', ['width', 'height']], // os do dock
  ['dock.css', '.dbt', ['width', 'height']],
  ['dock.css', '.dx-r .p', ['width', 'height']],
  ['ajustes.css', '.aj .bt.mini.ic-ord', ['width', 'height']], // ↑ e ↓ da ordem dos espaços
];

test('spec 018: os botões de ícone com 1.75rem (28 px), em toda regra que dá o tamanho deles', () => {
  for (const [arquivo, sel, medidas] of BOTOES_DE_ICONE) {
    const ds = DECLARACOES.filter((d) => d.arquivo === arquivo && seletores(d.sel).includes(sel) && medidas.includes(d.prop));
    for (const m of medidas) assert.ok(ds.some((d) => d.prop === m), `${arquivo}: ${sel} sem ${m}`);
    for (const d of ds) {
      assert.match(d.valor, /rem$/, `${onde(d)}: em rem`);
      assert.ok(px(d.valor) >= 28, `${onde(d)}: abaixo de 1.75rem`);
    }
  }
});

test('spec 018: os alvos pequenos que não são ícone chegam a 24 px', () => {
  const alvo = (arquivo, sel, prop) => {
    const d = DECLARACOES.findLast((x) => x.arquivo === arquivo && seletores(x.sel).includes(sel) && x.prop === prop);
    assert.ok(d, `${arquivo}: ${sel} { ${prop} }`);
    return d.valor;
  };
  assert.ok(px(alvo('app.css', '.gd', 'min-height')) >= 24, 'o botão de dobrar o grupo');
  assert.ok(px(alvo('dialogo.css', '.chk', 'min-height')) >= 24, 'o rótulo das caixas');
  assert.ok(px(alvo('dock.css', '.sn-caixa', 'min-height')) >= 24, 'o "Sempre que for na pasta"');
  assert.ok(px(alvo('dock.css', '.grip', 'width')) >= 24 && px(alvo('dock.css', '.grip', 'height')) >= 24, 'o canto de redimensionar');
  // o canto de redimensionar fica no respiro de baixo do expandido: não cobre o "Abrir o app"
  const padExp = alvo('dock.css', '.exp', 'padding').split(/\s+/);
  assert.ok(px(padExp[2] ?? padExp[0]) >= px(alvo('dock.css', '.grip', 'height')), `o padding de baixo do .exp: ${padExp}`);
  // os links no meio do texto ganham a altura no padding, sem mexer na linha (margem negativa)
  for (const [arquivo, sel] of [['dialogo.css', '.cx-link'], ['ajustes.css', '.aj-link'], ['dock.css', '.dav button']]) {
    const d = DECLARACOES.findLast((x) => x.arquivo === arquivo && seletores(x.sel).includes(sel) && x.prop === 'padding');
    assert.ok(d, `${arquivo}: ${sel} com padding`);
    assert.equal(d.valor, 'var(--e-1) 0', onde(d));
  }
});

test('spec 018: a barra de rolagem fina, sem as setas, pelo ::-webkit-scrollbar, só no tema.css', () => {
  // a receita do WebView2 (Chromium): fina, o trilho transparente, o polegar redondo num token
  // neutro e sem os botões das setas (D50)
  const decl = (sel, prop) => DECLARACOES.find((d) => d.arquivo === 'tema.css' && seletores(d.sel).includes(sel) && d.prop === prop)?.valor;
  for (const prop of ['width', 'height']) {
    const v = decl('::-webkit-scrollbar', prop);
    assert.ok(v && px(v) > 0 && px(v) <= 10, `::-webkit-scrollbar { ${prop}: ${v} }: fina`);
  }
  assert.equal(decl('::-webkit-scrollbar-track', 'background'), 'transparent');
  assert.match(decl('::-webkit-scrollbar-thumb', 'background') ?? '', /^var\(--mu2?\)$/, 'o polegar num token neutro');
  assert.equal(decl('::-webkit-scrollbar-thumb', 'border-radius'), 'var(--r-pill)');
  assert.equal(decl('::-webkit-scrollbar-button', 'display'), 'none', 'sem as setas');
  // o par padrão não entra em lugar nenhum: com o scrollbar-width ou o scrollbar-color, o Chromium
  // ignora o ::-webkit-scrollbar e volta a desenhar as setas; e a receita mora só no tema.css
  for (const [arquivo, css] of Object.entries(CSS)) {
    assert.doesNotMatch(semComentarios(css), /scrollbar-(width|color)\s*:/, arquivo);
    if (arquivo !== 'tema.css') assert.doesNotMatch(semComentarios(css), /::-webkit-scrollbar/, arquivo);
  }
  for (const [arquivo, texto] of FORA_DO_CSS) assert.doesNotMatch(texto, /scrollbar-?(width|color)|scrollbar(Width|Color)/, arquivo);
  // as três páginas carregam o tema.css
  for (const [arquivo, texto] of FORA_DO_CSS.filter(([f]) => f.endsWith('.html'))) {
    assert.match(texto, /<link rel="stylesheet" href="css\/tema\.css">/, arquivo);
  }
});

test('spec 018: os respiros fora dos degraus moram num token só (a borda, o dock e a coluna da linha)', () => {
  // o 20 px das bordas das telas e dos diálogos é o --e-borda, e não um 1.25rem repetido
  const espacos = DECLARACOES.filter((d) => /^(padding|margin|gap|row-gap|column-gap)(-|$)/.test(d.prop));
  assert.deepEqual(espacos.filter((d) => /(^|[\s(])1\.25rem/.test(d.valor)).map(onde), []);
  assert.ok(espacos.filter((d) => d.valor.includes('var(--e-borda)')).length >= 10);
  // a coluna dos nomes da linha do tempo: uma definição, que a legenda também usa
  const rotulo = DECLARACOES.filter((d) => d.prop === '--rotulo');
  assert.deepEqual(rotulo.map((d) => `${d.sel}: ${d.valor}`), ['.lt-painel: 5.75rem']);
  assert.equal(DECLARACOES.find((d) => d.sel === '.tl-leg' && d.prop === 'padding-left')?.valor, 'var(--rotulo)');
  // o dock recolhido com o respiro do mockup D2 (6 px) na pílula e nos blocos
  const pilula = DECLARACOES.filter((d) => d.arquivo === 'dock.css' && d.sel === '.pilula');
  assert.equal(pilula.find((d) => d.prop === 'padding')?.valor, 'var(--e-dock)');
  assert.equal(pilula.find((d) => d.prop === 'gap')?.valor, 'var(--e-dock)');
  // spec 018 (US 018.2): a linha do timer é a .c2 do D2, com 36 px de altura (o "0 .25rem 0 .375rem"
  // do mockup: o respiro do dock antes do selo e o --e-1 depois dos botões, que já têm 28 px)
  const dk = DECLARACOES.filter((d) => d.arquivo === 'dock.css' && d.sel === '.dk');
  assert.equal(dk.find((d) => d.prop === 'padding')?.valor, '0 var(--e-1) 0 var(--e-dock)');
  assert.equal(dk.find((d) => d.prop === 'min-height')?.valor, '2.25rem');
});

test('spec 018: no expandido, o nome e a etiqueta nunca ficam com menos de 3.5em', () => {
  for (const sel of ['.dx-r .nm', '.dx-r .sit']) {
    const d = DECLARACOES.findLast((x) => x.arquivo === 'dock.css' && seletores(x.sel).includes(sel) && x.prop === 'min-width');
    assert.ok(d, `${sel} com min-width`);
    assert.equal(d.valor, '3.5em', onde(d));
  }
});
