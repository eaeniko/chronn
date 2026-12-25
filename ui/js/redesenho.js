// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
// O redesenho do dock (spec 008, US 008.4): o clique sempre pega. O dock trocava o `innerHTML`
// inteiro a cada `estado-mudou`; um botão trocado entre o apertar e o soltar do mouse não gerava o
// clique, e o hover, a dica e o foco se perdiam. Agora:
// - o mesmo desenho (a classe e o HTML, fora os números que o relógio do dock troca a cada
//   segundo) não toca no DOM;
// - com o mouse apertado no dock, o desenho novo espera o soltar (depois do clique) e sai uma vez
//   só; como o arrastar da janela (data-tauri-drag-region) e o redimensionar podem nunca mandar o
//   soltar para a página, espera no máximo `TETO_APERTADO_MS`. O Espaço e o Enter apertados num
//   botão do dock contam do mesmo jeito até soltar a tecla (o clique do Espaço sai no soltar;
//   revisão final da spec 008);
// - com o HTML trocado de fato, o botão que tinha o foco do teclado volta a ter (pela ação e pelo
//   timer, pergunta, valor, sessão, espaço ou lugar dele), e a lista também; a lista fica rolada
//   onde estava, se for o painel da mesma aba (spec 038).

/** O máximo que um desenho novo espera o mouse (ou a tecla) apertado (o arrastar pode nunca soltar). */
export const TETO_APERTADO_MS = 1500;

/** Os números do relógio do dock (o tempo do timer, o total do dia e o de cada espaço no menu dele): o conteúdo e a dica. */
const NUMEROS = /<(\w+)([^>]*\bdata-(?:tempo|hm|total-dia|total-aba)\b[^>]*)>[^<]*<\/\1>/g;
/** A sublinha por atividade: os textos (tempo e nome, que mudam com a chave dela) e a dica. */
const DIVISAO = /<div([^>]*\bdata-divisao="[^"]*"[^>]*)>([\s\S]*?)<\/div>/g;
/** A dica do "hoje" do recolhido (o total fica dentro dele). */
const DICA_DO_TOTAL = /(<div class="dtot") title="[^"]*"/g;

/** Os atributos `nomes` (separados por `|`) sem o valor: a presença conta, o valor não. */
const semValor = (attrs, nomes) => attrs.replace(new RegExp(`\\b(${nomes})="[^"]*"`, 'g'), '$1=""');

/**
 * A chave do desenho: o HTML sem o que o relógio do dock (`andar`) troca sozinho a cada segundo, o
 * texto e a dica dos números e da sublinha por atividade. Duas chaves iguais: o DOM fica como está.
 * Da sublinha ficam as marcas (a cor de cada atividade): o `andarAtividades` só a troca quando o
 * texto muda, e uma cor nova nos Ajustes ficaria velha.
 */
export function chaveDoDesenho(html) {
  return String(html)
    .replace(NUMEROS, (_, tag, attrs) => `<${tag}${semValor(attrs, 'title')}></${tag}>`)
    .replace(DIVISAO, (_, attrs, dentro) => `<div${semValor(attrs, 'title|data-chave')}>${dentro.replace(/>[^<]*</g, '><')}</div>`)
    .replace(DICA_DO_TOTAL, '$1 title=""');
}

/** O botão trocado pelo par dele no desenho novo (o ▶ vira ⏸, o 👥 aceso, o expandir vira o recolher). */
const PARES = {
  play: 'pausar',
  pausar: 'play',
  reuniao: 'parar-reuniao',
  'parar-reuniao': 'reuniao',
  expandir: 'recolher',
  recolher: 'expandir',
};
/** As teclas que clicam num botão: o Espaço (no soltar) e o Enter. */
const TECLAS_DO_CLIQUE = new Set([' ', 'Enter']);

/**
 * O que diz de quem o botão é, além da ação. Spec 038: o espaço (as abas do dock) e o lugar (o
 * botão da faixa "Recentes", que repete o do mesmo timer no grupo).
 */
const DONOS = ['timer', 'pergunta', 'valor', 'sessao', 'espaco', 'lugar'];

/**
 * O redesenho de `raiz`. `montar()` devolve o desenho de agora (`{ classe, html }`, ou nulo: nada
 * a desenhar); `depois()` roda a cada pedido atendido, trocado o DOM ou não (os números do relógio,
 * que o desenho igual não traz); `rolavel`: o seletor da lista cuja rolagem fica (ou vários, cada um com
 * a dele). `doc`, `janela`,
 * `relogio`, `agendar` e `cancelar` são trocáveis nos testes. Devolve `{ pedir }`: o desenho novo,
 * agora ou ao soltar o mouse.
 */
export function criarRedesenho({
  raiz,
  montar,
  depois = () => {},
  rolavel = null,
  doc = globalThis.document,
  janela = globalThis.window,
  relogio = () => Date.now(),
  agendar = (f, ms) => setTimeout(f, ms),
  cancelar = (id) => clearTimeout(id),
}) {
  const rolaveis = rolavel === null ? [] : [rolavel].flat();
  /** A classe e a chave do que está no DOM. */
  let atual = null;
  /** Quando o mouse (ou a tecla do clique) foi apertado no dock (nulo: solto). */
  let apertadoDesde = null;
  /** O apertado veio do teclado (o soltar é o `keyup` da tecla do clique). */
  let pelaTecla = false;
  let pendente = false;
  let teto = null;
  let soltar = null;

  const apertado = () => apertadoDesde !== null && relogio() - apertadoDesde < TETO_APERTADO_MS;

  function desmarcar() {
    if (teto !== null) cancelar(teto);
    if (soltar !== null) cancelar(soltar);
    teto = null;
    soltar = null;
    pendente = false;
  }

  /**
   * O botão com o foco do teclado no dock (a ação e de quem ele é), ou `{ painel }` (o seletor) com o
   * foco na lista (o painel vazio das abas entra no Tab; spec 038), se a página tem o foco.
   */
  function marcaDoFoco() {
    const f = doc?.activeElement;
    if (!f || !raiz.contains(f)) return null;
    const painel = rolaveis.find((sel) => f === raiz.querySelector(sel));
    if (painel === undefined && f.dataset?.acao === undefined) return null;
    // com a janela do dock sem o foco, devolver o foco a um botão poderia tirá-lo de outro app
    if (doc.hasFocus && !doc.hasFocus()) return null;
    return painel !== undefined ? { painel } : Object.fromEntries(['acao', ...DONOS].map((k) => [k, f.dataset[k]]));
  }

  /** O foco de volta ao mesmo botão (ou à lista nova, se era nela). */
  function devolverFoco(m) {
    if (!m) return;
    if (m.painel !== undefined) {
      raiz.querySelector(m.painel)?.focus({ preventScroll: true });
      return;
    }
    const botoes = [...raiz.querySelectorAll('[data-acao]')];
    const achar = (acao, donos) => botoes.find((b) => b.dataset.acao === acao && donos.every((k) => b.dataset[k] === m[k]));
    const ouOPar = (donos) => achar(m.acao, donos) ?? (PARES[m.acao] ? achar(PARES[m.acao], donos) : undefined);
    // o mesmo botão (ou o par dele); se o timer saiu da faixa "Recentes", o mesmo no grupo
    const b = ouOPar(DONOS) ?? ouOPar(DONOS.filter((k) => k !== 'lugar'));
    b?.focus({ preventScroll: true });
  }

  function trocar(d) {
    const foco = marcaDoFoco();
    const listas = rolaveis.map((sel) => raiz.querySelector(sel));
    const rolagens = listas.map((l) => l?.scrollTop ?? 0);
    raiz.className = d.classe;
    raiz.innerHTML = d.html;
    rolaveis.forEach((sel, i) => {
      const velha = listas[i];
      const nova = velha && raiz.querySelector(sel);
      // spec 038: a rolagem é a do painel; o de outra aba (outro `aria-labelledby`) abre no topo.
      // Sem abas, os dois são nulos: a rolagem fica. Spec 039: a da pergunta do recolhido é a da
      // pergunta; outra abre no topo
      if (nova && nova.getAttribute('aria-labelledby') === velha.getAttribute('aria-labelledby') && nova.dataset?.pergunta === velha.dataset?.pergunta) nova.scrollTop = rolagens[i];
    });
    devolverFoco(foco);
  }

  function aplicar() {
    desmarcar();
    const d = montar();
    if (!d) return;
    const chave = chaveDoDesenho(d.html);
    if (!atual || atual.classe !== d.classe || atual.chave !== chave) {
      trocar(d);
      atual = { classe: d.classe, chave };
    }
    depois();
  }

  function pedir() {
    if (!apertado()) {
      aplicar();
      return;
    }
    pendente = true;
    if (teto === null) teto = agendar(aplicar, apertadoDesde + TETO_APERTADO_MS - relogio());
  }

  // o soltar: o desenho que esperava sai depois do clique (que vem logo atrás do pointerup)
  function largar() {
    apertadoDesde = null;
    pelaTecla = false;
    if (!pendente || soltar !== null) return;
    if (teto !== null) cancelar(teto);
    teto = null;
    soltar = agendar(aplicar, 0);
  }

  // só ouvir (passivos): o arrastar e o redimensionar da janela seguem como antes
  const ouvir = { capture: true, passive: true };
  doc.addEventListener('pointerdown', () => (apertadoDesde = relogio()), ouvir);
  // a tecla do clique num botão do dock com o foco: apertado até soltar a tecla; a tecla segurada
  // (as repetições) não estica o teto
  doc.addEventListener(
    'keydown',
    (ev) => {
      const f = doc.activeElement;
      if (ev.repeat || !TECLAS_DO_CLIQUE.has(ev.key) || !f || !raiz.contains(f) || f.dataset?.acao === undefined) return;
      apertadoDesde = relogio();
      pelaTecla = true;
    },
    ouvir,
  );
  doc.addEventListener('keyup', (ev) => pelaTecla && TECLAS_DO_CLIQUE.has(ev.key) && largar(), ouvir);
  janela.addEventListener('pointerup', largar, ouvir);
  janela.addEventListener('pointercancel', largar, ouvir);
  janela.addEventListener('blur', largar);
  // o mouse anda sem botão apertado: o soltar se perdeu (fora da janela, no fim do arrastar)
  doc.addEventListener('pointermove', (ev) => apertadoDesde !== null && !ev.buttons && largar(), ouvir);

  return { pedir };
}
