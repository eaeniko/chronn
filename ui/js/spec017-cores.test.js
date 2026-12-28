// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// Spec 017 (US 017.2, 017.5 e 017.6): a paleta 4, "Grafite com um sinal só". Lê os tokens do
// tema.css e calcula o contraste WCAG dos pares de texto nos dois temas; não deixa cor fixa fora dos
// tokens; confere a paleta dos timers longe do coral (ΔE CIE76, o mesmo do mockup e da revisão de
// 25/11) e as regras de "um sinal só".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PALETA, corDoSeletor } from './editar.js';
import { cor, iconeSobre, varsDaCor, SOBRE_COR_RGB } from './componentes.js';

const ler = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const semComentarios = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const PASTA_CSS = new URL('../css/', import.meta.url);
const CSS = Object.fromEntries(
  readdirSync(PASTA_CSS)
    .filter((f) => f.endsWith('.css'))
    .map((f) => [f, readFileSync(new URL(f, PASTA_CSS), 'utf8')]),
);

// ---- as regras de um CSS: { sel, corpo }, com o seletor numa linha só ----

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
const TODAS = Object.entries(CSS).flatMap(([arquivo, css]) => regras(css).map((r) => ({ ...r, arquivo })));
/** O corpo da regra com exatamente este seletor (ou esta lista), no arquivo. */
function corpo(arquivo, sel) {
  const r = regras(CSS[arquivo]).filter((x) => x.sel === sel);
  assert.equal(r.length, 1, `${arquivo}: uma regra "${sel}"`);
  return r[0].corpo;
}

// ---- os tokens do tema.css ----

const BLOCOS = new Map(
  regras(CSS['tema.css']).map((r) => [r.sel, Object.fromEntries([...r.corpo.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((d) => [d[1], d[2].trim()]))]),
);
const B_ESCURO = BLOCOS.get(':root, :root[data-tema="escuro"]');
const B_CLARO = BLOCOS.get(':root[data-tema="claro"]');
const B_COMUM = BLOCOS.get(':root');
// o primeiro bloco também é o :root (vale no claro, por baixo do bloco do claro)
const TOKENS = { escuro: { ...B_COMUM, ...B_ESCURO }, claro: { ...B_ESCURO, ...B_COMUM, ...B_CLARO } };
const TEMAS = ['escuro', 'claro'];

/** O valor de um token no tema, seguindo os var(). */
function tk(tema, nome) {
  const v = TOKENS[tema][nome];
  assert.ok(v !== undefined, `${tema}: o token ${nome}`);
  const ref = v.match(/^var\((--[\w-]+)\)$/);
  return ref ? tk(tema, ref[1]) : v.toLowerCase();
}

// ---- cor: o hex, a luminância e o contraste da WCAG, o color-mix em srgb e o ΔE CIE76 ----

function rgb(hex) {
  const m = hex.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  assert.ok(m, `um hex: ${hex}`);
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}
const linear = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function luminancia(hex) {
  const [r, g, b] = rgb(hex).map(linear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contraste(a, b) {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** color-mix(in srgb, a p%, b): a mistura nos valores do sRGB, como o navegador faz. */
function mistura(a, p, b) {
  const [A, B] = [rgb(a), rgb(b)];
  return `#${A.map((v, i) => Math.round(v * p + B[i] * (1 - p)).toString(16).padStart(2, '0')).join('')}`;
}
/** O fundo tingido da etiqueta: o tom a --chip, misturado ao --pn. */
const chip = (tema, tom) => mistura(tk(tema, tom), parseFloat(tk(tema, '--chip')) / 100, tk(tema, '--pn'));
function lab(hex) {
  const [r, g, b] = rgb(hex).map(linear);
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047);
  const y = f(r * 0.2126 + g * 0.7152 + b * 0.0722);
  const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const deltaE76 = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));

// ---- os testes ----

test('spec 017: os tokens da paleta 4, exatamente, nos dois temas (o claro sem herdar nada do escuro)', () => {
  const p4 = {
    escuro: { '--bg': '#111113', '--pn': '#18181b', '--pn2': '#1f1f23', '--bd': '#2a2a2f', '--tx': '#ededf0', '--tx2': '#b8b8bf', '--tx3': '#9c9ca5', '--mu': '#88888f', '--acento': '#ededf0', '--ac-on': '#111113', '--foco': '#ededf0', '--sinal': '#ff8a5c', '--sinal-cheio': '#ff6b4a', '--ok': '#34d07f', '--perigo': '#ff5c6c', '--chip': '16%' },
    claro: { '--bg': '#f5f5f7', '--pn': '#ffffff', '--pn2': '#efeff2', '--bd': '#e3e3e8', '--tx': '#1c1c1e', '--tx2': '#46464b', '--tx3': '#5c5c63', '--mu': '#68686f', '--acento': '#1c1c1e', '--ac-on': '#ffffff', '--foco': '#1c1c1e', '--sinal': '#ad3f16', '--sinal-cheio': '#e04e27', '--ok': '#127a45', '--perigo': '#c8283c', '--chip': '10%' },
  };
  for (const tema of TEMAS) for (const [nome, valor] of Object.entries(p4[tema])) assert.equal(tk(tema, nome), valor, `${tema} ${nome}`);
  // cada token de tema do escuro tem o seu valor no claro
  for (const nome of Object.keys(B_ESCURO)) assert.ok(nome in B_CLARO, `o claro define ${nome}`);
  // o bloco comum não redefine um token de tema
  for (const nome of Object.keys(B_COMUM)) assert.ok(!(nome in B_ESCURO) && !(nome in B_CLARO), `${nome} só no :root`);
});

test('spec 017: os tokens de fora da paleta 4 são de cinza puro; o --agora é o coral; os de antes saíram', () => {
  for (const tema of TEMAS) {
    for (const nome of ['--ln', '--mu2', '--btn', '--btn-h', '--bd-dock']) {
      const [r, g, b] = rgb(tk(tema, nome));
      // a família dos cinzas da paleta 4: vermelho e verde iguais, o azul um tico acima
      assert.ok(r === g && b - r >= 0 && b - r <= 8, `${tema} ${nome} ${tk(tema, nome)} é cinza puro`);
    }
    assert.equal(tk(tema, '--agora'), tk(tema, '--sinal-cheio'), `${tema}: a linha do agora é o coral`);
  }
  for (const [arquivo, css] of Object.entries(CSS)) {
    assert.doesNotMatch(css, /--texto-cor|--glow|--acento2/, `${arquivo}: os tokens que saíram`);
    assert.doesNotMatch(semComentarios(css), /var\(--ct\)|var\(--at\)|--ct:|--at:/, `${arquivo}: a cor do timer ou da atividade como texto`);
  }
});

test('spec 017 (US 017.6): todo par de texto passa de 4,5:1, nos dois temas', () => {
  for (const tema of TEMAS) {
    const t = (n) => tk(tema, n);
    const pares = [];
    // o texto sobre o fundo, os painéis e o botão
    for (const tx of ['--tx', '--tx2', '--tx3', '--mu']) for (const fundo of ['--bg', '--pn', '--pn2', '--btn']) pares.push([t(tx), t(fundo), `${tx} sobre ${fundo}`]);
    // no hover o rótulo do botão é o --tx, o --tx2 ou o --tx3 (nenhum --mu)
    for (const tx of ['--tx', '--tx2', '--tx3']) pares.push([t(tx), t('--btn-h'), `${tx} sobre --btn-h`]);
    // o botão principal, e o --acento como texto (os links)
    pares.push([t('--ac-on'), t('--acento'), '--ac-on sobre --acento']);
    for (const fundo of ['--bg', '--pn', '--pn2']) pares.push([t('--acento'), t(fundo), `--acento como texto sobre ${fundo}`]);
    // as etiquetas: a neutra, a do pausado e "segundo plano", e a de "sua vez"; o " · " entre as partes
    pares.push([t('--tx2'), chip(tema, '--tx2'), '--tx2 sobre a etiqueta neutra']);
    pares.push([t('--tx3'), chip(tema, '--tx2'), '--tx3 (" · " e "segundo plano") sobre a etiqueta neutra']);
    pares.push([t('--tx3'), chip(tema, '--tx3'), '--tx3 sobre a etiqueta do pausado']);
    pares.push([t('--sinal'), chip(tema, '--sinal'), '--sinal sobre a etiqueta "sua vez"']);
    pares.push([t('--sinal'), chip(tema, '--tx2'), '--sinal ("esperando você" na 2ª parte) sobre a etiqueta neutra']);
    pares.push([t('--sinal'), chip(tema, '--tx3'), '--sinal ("pausado · esperando você") sobre a etiqueta do pausado']);
    for (const fundo of ['--bg', '--pn']) pares.push([t('--sinal'), t(fundo), `--sinal ("+N esperando", "agora") sobre ${fundo}`]);
    // o verde, o vermelho e o aviso como texto
    for (const tom of ['--ok', '--perigo', '--aviso']) pares.push([t(tom), t('--pn'), `${tom} sobre --pn`]);
    pares.push([t('--ok'), chip(tema, '--ok'), '"Conectado" (--ok) sobre o fundo dele']);
    pares.push([t('--aviso'), chip(tema, '--aviso'), '"antigo" (--aviso) sobre o fundo dele']);
    pares.push([t('--perigo'), t('--btn'), 'o botão de perigo (--perigo sobre --btn)']);
    pares.push([t('--perigo'), chip(tema, '--perigo'), 'o botão de perigo no hover (tingido)']);
    pares.push([t('--perigo'), t('--bg'), '--perigo sobre --bg']);
    // as caixas de aviso (.dlg-aviso, .aj-risco, .pu-aviso): o âmbar a 9% sobre o painel ou o fundo,
    // com o texto em --tx2; e o --aviso como texto nelas
    for (const fundo of ['--pn', '--bg']) {
      const caixa = mistura(t('--aviso'), 0.09, t(fundo));
      pares.push([t('--tx2'), caixa, `--tx2 na caixa de aviso sobre ${fundo}`]);
      pares.push([t('--aviso'), caixa, `--aviso como texto na caixa de aviso sobre ${fundo}`]);
    }
    // o rótulo do perfil de teste no dock
    pares.push([t('--teste-tx'), t('--teste'), '--teste-tx sobre --teste']);
    for (const [frente, fundo, nome] of pares) {
      const c = contraste(frente, fundo);
      assert.ok(c >= 4.5, `${tema}: ${nome} dá ${c.toFixed(2)}:1 (${frente} sobre ${fundo})`);
    }
  }
});

test('spec 017 (US 017.6): o ícone do botão aceso, o anel de foco e a linha do agora passam de 3:1 (WCAG 1.4.11)', () => {
  assert.equal(tk('escuro', '--sobre-cor'), '#111113');
  // o ícone quase preto sobre cada cor da paleta dos timers e sobre o cinza dos sem cor (D15)
  for (const c of [...PALETA, tk('escuro', '--sem-cor')]) {
    const v = contraste(tk('escuro', '--sobre-cor'), c);
    assert.ok(v >= 3, `o ícone sobre ${c} dá ${v.toFixed(2)}:1`);
  }
  for (const tema of TEMAS) {
    for (const fundo of ['--bg', '--pn', '--pn2']) {
      const f = contraste(tk(tema, '--foco'), tk(tema, fundo));
      assert.ok(f >= 3, `${tema}: o anel de foco sobre ${fundo} dá ${f.toFixed(2)}:1 (D42)`);
    }
    for (const fundo of ['--bg', '--pn']) {
      const a = contraste(tk(tema, '--sinal-cheio'), tk(tema, fundo));
      assert.ok(a >= 3, `${tema}: o coral cheio (o agora, o ponto) sobre ${fundo} dá ${a.toFixed(2)}:1`);
    }
  }
});

test('spec 017 (D08): nenhuma cor fixa nos CSS fora do tema.css, nem no componentes.js', () => {
  const fixa = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i;
  const outros = Object.keys(CSS).filter((f) => f !== 'tema.css');
  assert.ok(outros.length >= 5, 'app, dialogo, dock, ajustes e aviso');
  for (const arquivo of outros) {
    let css = semComentarios(CSS[arquivo]);
    // a exceção: o desenho do sinal do cabeçalho (US 017.3), um SVG dentro do CSS
    if (arquivo === 'app.css') {
      const logo = css.match(/\n\.logo b \{[^}]*\}/);
      assert.ok(logo, 'o sinal do cabeçalho');
      css = css.replace(logo[0], '');
    }
    const achou = css.split('\n').filter((l) => fixa.test(l));
    assert.deepEqual(achou, [], `${arquivo}: cor fixa fora dos tokens`);
  }
  const js = ler('./componentes.js');
  assert.deepEqual(js.split('\n').filter((l) => fixa.test(l)), [], 'componentes.js: cor fixa');
  // a cor que não é cor vira o token do cinza da paleta
  assert.match(js, /export const cor = \(c\) => \(ehCor\(c\) \? c : 'var\(--sem-cor\)'\);/);
});

test('spec 017: a paleta dos timers é a nova, sem o coral e longe dele (ΔE CIE76 de 28 ou mais)', () => {
  assert.deepEqual(PALETA, ['#7b88ff', '#2fd19b', '#f2c84b', '#c37be6', '#e86fa6', '#5ec8f0', '#9bd35a', '#4fb3a9', '#b8a58a', '#7d808a']);
  // o CSS e o JS com os mesmos valores: o cinza dos sem cor é o último da paleta (no style pelo
  // cor(), no seletor de cor pelo corDoSeletor()), e os dois exemplos da prévia do dock são dela
  assert.equal(tk('escuro', '--sem-cor'), PALETA.at(-1));
  assert.equal(cor('red;x'), 'var(--sem-cor)');
  assert.equal(corDoSeletor('red;x'), tk('escuro', '--sem-cor'));
  assert.ok(PALETA.includes(tk('escuro', '--ex-timer')), '--ex-timer na paleta');
  assert.ok(PALETA.includes(tk('escuro', '--ex-espaco')), '--ex-espaco na paleta');
  for (const tema of TEMAS) {
    for (const sinal of ['--sinal-cheio', '--sinal']) {
      assert.ok(!PALETA.includes(tk(tema, sinal)), `${tema}: o ${sinal} não é cor de timer`);
      for (const c of PALETA) {
        const d = deltaE76(c, tk(tema, sinal));
        assert.ok(d >= 28, `${tema}: ${c} fica a ΔE ${d.toFixed(1)} do ${sinal} (${tk(tema, sinal)})`);
      }
    }
  }
  // o primeiro uso escolhe da mesma paleta, sem cor própria
  const pu = ler('./modelos-de-comeco.js');
  assert.match(pu, /import \{[^}]*PALETA[^}]*\} from '\.\/editar\.js';/);
  assert.match(pu, /=> PALETA\[i % PALETA\.length\]/);
  assert.doesNotMatch(ler('./primeiro-uso.js'), /#[0-9a-f]{6}\b/i);
  assert.doesNotMatch(pu, /#[0-9a-f]{6}\b/i);
});

test('spec 017: o coral só quer dizer "agora" e "sua vez"', () => {
  const coral = /var\(--(sinal|sinal-cheio|agora)\)/;
  // a lista exata: o "esperando você" (e o "+N esperando" do dock, só a parte "esperando" do "+N"
  // desde a spec 030, e o número da aba do dock com
  // algo esperando você, spec 038), a linha do agora (no Painel e na linha do tempo), o "agora" da
  // legenda e o sino da pergunta na janela (spec 025: a pergunta é a sua vez); no dock recolhido (spec
  // 039), o aro do selo no "Siglas" e o sino no "Só o total"; no menu do espaço (spec 040), o texto do
  // que espera você
  const usos = TODAS.filter((r) => r.arquivo !== 'tema.css' && coral.test(r.corpo)).flatMap((r) => seletores(r.sel).map((s) => `${r.arquivo} ${s}`));
  assert.deepEqual(usos.sort(), [
    'app.css .ksit.esperando',
    'app.css .lt-leg .ag',
    'app.css .lt-ln .nw',
    'app.css .pergunta-topo .pg-sino',
    'app.css .s-esperando',
    'app.css .tl .nw',
    'app.css .why:has(> .lembrete.esperando)',
    'dock.css .ab-n.vez',
    'dock.css .dk .sit.esperando',
    'dock.css .dk i.selo.vez',
    'dock.css .dk.parado i.selo.vez',
    'dock.css .dmais .vez',
    'dock.css .dsinal .vez',
    'dock.css .dx-r .sit.esperando',
    'dock.css .mesp .vez',
    'dock.css .s-esperando',
  ]);
  // a linha do agora usa o --agora, e só ela
  for (const r of TODAS.filter((x) => /var\(--agora\)/.test(x.corpo))) assert.match(r.sel, /\.nw$/, r.sel);
});

test('spec 017: as etiquetas de estado são neutras, no fundo tingido; só o "esperando você" é coral', () => {
  const fundo = /background: color-mix\(in srgb, var\(--s\) var\(--chip\), var\(--pn\)\);/;
  // o Painel e os Cartões, o painel do timer e o Foco, a reunião do cartão e o dock expandido
  for (const [arquivo, sel] of [
    ['app.css', '.ksit'],
    ['app.css', '.kreu'],
    ['dock.css', '.dx-r .sit'],
  ]) {
    const c = corpo(arquivo, sel);
    assert.match(c, /--s: var\(--tx2\);/, sel);
    assert.match(c, /color: var\(--s\);/, sel);
    assert.match(c, fundo, sel);
  }
  assert.match(corpo('app.css', '.why'), /--s: var\(--tx2\); color: var\(--s\);/);
  assert.match(corpo('app.css', '.fx .why:not(:empty), .fm .why:not(:empty)'), fundo);
  assert.match(corpo('app.css', '.ksit.esperando'), /--s: var\(--sinal\);/);
  assert.match(corpo('app.css', '.why:has(> .lembrete.esperando)'), /--s: var\(--sinal\);/);
  assert.match(corpo('dock.css', '.dx-r .sit.esperando'), /--s: var\(--sinal\);/);
  assert.match(corpo('dock.css', '.dk .sit.esperando'), /color: var\(--sinal\);/);
  // cada parte: neutra, e o "esperando você" no coral, no app e no dock
  for (const arquivo of ['app.css', 'dock.css']) {
    assert.match(corpo(arquivo, '.s-manual, .s-trabalhando, .s-tarefa, .s-lendo, .s-escrevendo'), /color: var\(--tx2\);/);
    assert.match(corpo(arquivo, '.s-reuniao'), /color: var\(--tx2\);/);
    assert.match(corpo(arquivo, '.s-esperando'), /color: var\(--sinal\);/);
  }
  // o verde só no "N rodando" (e no número da aba do dock, spec 038), no "Conectado" e no ok do
  // primeiro uso; o vermelho só no perigo e no erro
  const verde = TODAS.filter((r) => /var\(--ok\)/.test(r.corpo) && r.arquivo !== 'tema.css').map((r) => r.sel);
  assert.deepEqual(verde.sort(), ['.ab-n', '.aj-estado.on', '.pu-ok', '.rodando-n .pt-on']);
  for (const r of TODAS.filter((x) => /var\(--perigo\)/.test(x.corpo) && x.arquivo !== 'tema.css')) {
    for (const s of seletores(r.sel)) assert.match(s, /perigo|erro|am-desc/, `${r.arquivo}: "${s}" usa o vermelho`);
  }
});

test('spec 017 (D11): o --mu2 nunca é cor de texto', () => {
  for (const r of TODAS) assert.doesNotMatch(r.corpo, /(^|[;{\s])color:[^;]*--mu2/, `${r.arquivo}: ${r.sel}`);
  // as horas da linha do tempo e os zeros passam para o --mu
  for (const sel of ['.hrs', '.lt-hrs', '.kl.zero .tm', '.kc.zero .tm', '.lt-tt.zero', '.divat em']) assert.match(corpo('app.css', sel), /color: var\(--mu\);/, sel);
  assert.match(corpo('dock.css', '.dx-at em'), /color: var\(--mu\);/);
});

test('spec 017: o botão principal é neutro, o de perigo é outro, e o foco usa o --foco (D03, D13, D33, D42)', () => {
  const principais = [
    ['app.css', '.novo.principal'],
    ['app.css', '.tour-balao .bt.pri'],
    ['app.css', '.pergunta-topo .o button.y'],
    ['dialogo.css', '.dlg .bt.pri'],
    ['ajustes.css', '.aj .bt.pri'],
    ['dock.css', '.o button.y'],
  ];
  for (const [arquivo, sel] of principais) assert.match(corpo(arquivo, sel), /background: var\(--acento\); color: var\(--ac-on\);/, sel);
  assert.match(corpo('app.css', '.dica .bt'), /background: var\(--acento\); color: var\(--ac-on\);/);
  // o de perigo: o botão de sempre com o texto vermelho (nunca cheio como o principal)
  const perigo = corpo('dialogo.css', '.dlg .bt.perigo, .dlg .bt.perigo-txt');
  assert.match(perigo, /color: var\(--perigo\);/);
  assert.doesNotMatch(perigo, /background/);
  // todo contorno de foco é o --foco, sólido
  const contornos = TODAS.filter((r) => /outline: 2px solid/.test(r.corpo));
  assert.ok(contornos.length >= 10);
  for (const r of contornos) assert.match(r.corpo, /outline: 2px solid var\(--foco\);/, `${r.arquivo}: ${r.sel}`);
});

test('spec 017 (D15): o ícone do botão aceso sai do contraste com a cor, qualquer cor (o quase preto, senão o claro)', () => {
  const escuro = tk('escuro', '--sobre-cor');
  const claro = tk('escuro', '--sobre-cor-claro');
  assert.deepEqual(SOBRE_COR_RGB, rgb(escuro), 'o SOBRE_COR_RGB do componentes.js é o --sobre-cor do tema.css');
  const hexDe = (icone) => ({ 'var(--sobre-cor)': escuro, 'var(--sobre-cor-claro)': claro })[icone];
  // a paleta dos timers: sempre o quase preto
  for (const c of PALETA) assert.equal(iconeSobre(c), 'var(--sobre-cor)', c);
  // uma cor livre bem escura (a de uma atividade, escolhida nos Ajustes): o claro
  for (const c of ['#202020', '#1a2b3c', '#000', '#3b1f5e80']) {
    assert.equal(iconeSobre(c), 'var(--sobre-cor-claro)', c);
    const v = contraste(claro, c.length === 9 ? c.slice(0, 7) : c.length === 4 ? `#${[...c.slice(1)].map((d) => d + d).join('')}` : c);
    assert.ok(v >= 3, `o ícone claro sobre ${c} dá ${v.toFixed(2)}:1`);
  }
  // todas as 4096 cores de 3 dígitos: o quase preto exatamente quando ele dá 3:1, e o escolhido passa
  for (let i = 0; i < 4096; i++) {
    const c3 = `#${i.toString(16).padStart(3, '0')}`;
    const c = `#${[...c3.slice(1)].map((d) => d + d).join('')}`;
    const icone = iconeSobre(c3);
    assert.equal(icone, contraste(escuro, c) >= 3 ? 'var(--sobre-cor)' : 'var(--sobre-cor-claro)', c3);
    assert.ok(contraste(hexDe(icone), c) >= 3, `${c3}: o ícone escolhido dá ${contraste(hexDe(icone), c).toFixed(2)}:1`);
  }
  // sem um hex válido, a cor é o --sem-cor, onde o quase preto passa
  for (const c of [null, undefined, '', 'red;x', '#12345']) assert.equal(iconeSobre(c), 'var(--sobre-cor)', String(c));
  assert.equal(varsDaCor('--c', '#202020'), '--c:#202020;--c-sobre:var(--sobre-cor-claro)');
  assert.equal(varsDaCor('--a', 'red;x'), '--a:var(--sem-cor);--a-sobre:var(--sobre-cor)');

  // o CSS: todo botão aceso usa o ícone da cor dele (o --sobre-cor só como reserva)
  for (const [arquivo, sel, v] of [
    ['app.css', '.kl.on .pl, .kl.on .pl:hover', 'c'],
    ['app.css', '.kc.on .pl, .kc.on .pl:hover', 'c'],
    ['app.css', '.fx .ctl .big, .fx .ctl .big:hover', 'c'],
    ['app.css', '.fm .ctl .big, .fm .ctl .big:hover', 'c'],
    ['app.css', '.lt-pl .pl.on, .lt-pl .pl.on:hover', 'c'],
    ['app.css', '.lat.on .lp, .lat.on .lp:hover', 'a'],
    ['app.css', '.reu.on, .reu.on:hover, .kc .pe.reu.on, .ctl .rc.on, .ctl .rc.on:hover', 'a'],
    ['dock.css', '.dx-r.on .p', 'c'],
    ['dock.css', '.dx-r .p.reu.on, .dx-r.on .p.reu.on', 'a'],
  ]) {
    assert.match(corpo(arquivo, sel), new RegExp(`background: var\\(--${v}[,)][^;]*; color: var\\(--${v}-sobre, var\\(--sobre-cor\\)\\);`), sel);
  }
  for (const r of TODAS) assert.doesNotMatch(r.corpo, /color: var\(--sobre-cor\)/, `${r.arquivo}: ${r.sel} usa o ícone fixo`);
  // o JS: quem põe a cor desses botões põe o ícone junto
  const fonte = (f) => ler(`./${f}`);
  const sitios = [
    ['componentes.js', /<div class="\$\{cls\}" style="\$\{varsDaCor\('--c', timer\.cor\)\}" data-timer=/],
    ['componentes.js', /<div class="foco-topo" style="\$\{varsDaCor\('--c', timer\.cor\)\}">/],
    ['componentes.js', /<div class="\$\{cls\}" style="\$\{varsDaCor\('--a', a\.cor\)\}"><i class="pt"/],
    ['componentes.js', /const cor = ehCor\(r\.cor\) \? ` style="\$\{varsDaCor\('--a', r\.cor\)\}"` : '';/],
    ['cartoes.js', /<div class="\$\{cls\}" style="\$\{varsDaCor\('--c', timer\.cor\)\}" data-timer=/],
    ['foco.js', /<div class="fm" data-rolagem="foco-relogio" style="\$\{varsDaCor\('--c', timer\.cor\)\}">/],
    ['linha.js', /<div class="lt-pl" style="\$\{varsDaCor\('--c', t\.cor\)\}">/],
    ['dock.js', /<div class="dx-r\$\{t\.rodando \? ' on' : ''\}" style="\$\{varsDaCor\('--c', t\.cor\)\}\$\{corDaReuniao\(\)\}">/],
    ['dock.js', /return r \? `;\$\{varsDaCor\('--a', r\.cor\)\}` : '';/],
    ['painel.js', /foco\.style\.setProperty\('--c', cor\(atual\.cor\)\);\s*foco\.style\.setProperty\('--c-sobre', iconeSobre\(atual\.cor\)\);/],
  ];
  for (const [f, re] of sitios) assert.match(fonte(f), re, f);
});

test('spec 017 (D34): o nome do timer no título vem em --tx, com o ponto; o número aceso é neutro', () => {
  assert.match(corpo('dialogo.css', '.dlg-cor'), /color: var\(--tx\); font-weight: 700;/);
  assert.match(corpo('dialogo.css', '.dlg-cor::before'), /border-radius: 50%;[^]*background: var\(--c\);/);
  // o número aceso (na linha do Painel, spec 025, e no cartão) e o motivo são neutros (a cor fica no
  // ponto e no botão)
  assert.match(corpo('app.css', '.kl.on .tm'), /color: var\(--tx\);/);
  assert.match(corpo('app.css', '.kc.on .tm'), /color: var\(--tx\);/);
  assert.match(corpo('dock.css', '.dk .t'), /color: var\(--tx\);/);
});

test('spec 017 (D05, D06, D16): as faixas e o "+ Novo grupo…" sem o laranja; "Conectado" e "antigo" no tom deles', () => {
  for (const sel of ['.faixa-topo', '.pergunta-topo']) assert.match(corpo('app.css', sel), /background: var\(--pn2\);/, sel);
  const grupo = corpo('dialogo.css', '.grupo-novo');
  assert.match(grupo, /background: var\(--pn2\);/);
  assert.doesNotMatch(grupo, /border-left/);
  assert.match(corpo('ajustes.css', '.aj-estado.on'), /color: var\(--ok\); background: color-mix\(in srgb, var\(--ok\) var\(--chip\), var\(--pn\)\);/);
  assert.match(corpo('ajustes.css', '.aj-estado.antigo'), /color: var\(--aviso\); background: color-mix\(in srgb, var\(--aviso\) var\(--chip\), var\(--pn\)\);/);
  assert.match(corpo('ajustes.css', '.aj-estado i'), /background: currentColor;/);
});

test('spec 017 (US 017.5): o dock no claro com a borda um tom mais escura, sem sombra e sem margem nova', () => {
  assert.equal(tk('escuro', '--bd-dock'), tk('escuro', '--bd'), 'no escuro, a borda de sempre');
  assert.ok(luminancia(tk('claro', '--bd-dock')) < luminancia(tk('claro', '--bd')), 'no claro, mais escura que o --bd');
  for (const sel of ['.pilula', '.exp', '.ask', '.dav']) {
    const c = corpo('dock.css', sel);
    assert.match(c, /border: 1px solid var\(--bd-dock\);/, sel);
    assert.doesNotMatch(c, /box-shadow|margin/, `${sel}: sem sombra para fora e sem margem`);
  }
  // nenhuma outra regra dá sombra a elas (o alvo do seletor é a pílula, o expandido, a pergunta ou o aviso)
  const alvo = (s) => s.split(/\s+|>|\+|~/).filter(Boolean).at(-1);
  const daJanela = regras(CSS['dock.css']).filter((r) => seletores(r.sel).some((s) => /\.(pilula|exp|ask|dav)(?![\w-])/.test(alvo(s))));
  assert.ok(daJanela.length >= 6);
  for (const r of daJanela) assert.doesNotMatch(r.corpo, /box-shadow/, `${r.sel}: sem sombra para fora`);
  assert.match(corpo('dock.css', 'html, body'), /margin: 0; height: 100%; background: transparent;/);
  // a janela dos avisos do dock é da mesma família: a mesma borda, sem sombra
  const faixa = corpo('aviso.css', '.faixa');
  assert.match(faixa, /border: 1px solid var\(--bd-dock\);/);
  assert.doesNotMatch(faixa, /box-shadow/);
  assert.match(corpo('aviso.css', 'html, body'), /margin: 0; background: transparent;/);
});
