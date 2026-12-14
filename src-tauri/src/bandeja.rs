// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! Ícone da bandeja: menu, clique, os três estados (parado, rodando e sua vez) e dica com a contagem.
use nucleo::idioma::{ta, tfa};
use nucleo::modelo::{EstadoSessao, Origem, Sessao};
use nucleo::motor::Motor;
use nucleo::tempo::{dia_de, inicio_do_dia, Ms, MIN};
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::OnceLock;
use std::time::Duration;

use tauri::{
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager,
};

use crate::janelas;

pub const ID: &str = "principal";

/// O que a bandeja mostra (spec 017, US 017.3), com o ícone G "Ilha" (a pílula do dock): parado
/// (só o contorno, de uma cor só), rodando (a pílula cheia, o ponto verde) e sua vez (a pílula
/// cheia, o ponto coral). A forma diz se algo roda; a cor fica só no ponto.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum EstadoIcone {
    Parado = 0,
    Rodando = 1,
    SuaVez = 2,
}

/// "Sua vez" vence o "rodando": é o estado que pede uma ação.
pub fn estado_do_icone(rodando: usize, sua_vez: bool) -> EstadoIcone {
    if sua_vez {
        EstadoIcone::SuaVez
    } else if rodando > 0 {
        EstadoIcone::Rodando
    } else {
        EstadoIcone::Parado
    }
}

/// Os tamanhos desenhados à mão (`scripts/icones.py`): 100, 125, 150 e 200% de escala.
pub const TAMANHOS: [u32; 4] = [16, 20, 24, 32];

/// O desenho para o tamanho que a barra pede: o menor que não precisa crescer; acima de 32, o
/// de 32 (o Windows só reduz, sem borrar o traço). Devolve a posição em `TAMANHOS`.
pub fn tamanho_desenhado(px: u32) -> usize {
    TAMANHOS.iter().position(|&t| t >= px).unwrap_or(TAMANHOS.len() - 1)
}

/// Os desenhos, por [estado][barra: 0 escura, 1 clara][tamanho]. Na barra escura o desenho é
/// branco; na clara, quase preto, e o verde e o coral escurecem para ter contraste.
const ICONES: [[[Image<'static>; 4]; 2]; 3] = [
    [
        [
            tauri::include_image!("icons/bandeja/parado-escura-16.png"),
            tauri::include_image!("icons/bandeja/parado-escura-20.png"),
            tauri::include_image!("icons/bandeja/parado-escura-24.png"),
            tauri::include_image!("icons/bandeja/parado-escura-32.png"),
        ],
        [
            tauri::include_image!("icons/bandeja/parado-clara-16.png"),
            tauri::include_image!("icons/bandeja/parado-clara-20.png"),
            tauri::include_image!("icons/bandeja/parado-clara-24.png"),
            tauri::include_image!("icons/bandeja/parado-clara-32.png"),
        ],
    ],
    [
        [
            tauri::include_image!("icons/bandeja/rodando-escura-16.png"),
            tauri::include_image!("icons/bandeja/rodando-escura-20.png"),
            tauri::include_image!("icons/bandeja/rodando-escura-24.png"),
            tauri::include_image!("icons/bandeja/rodando-escura-32.png"),
        ],
        [
            tauri::include_image!("icons/bandeja/rodando-clara-16.png"),
            tauri::include_image!("icons/bandeja/rodando-clara-20.png"),
            tauri::include_image!("icons/bandeja/rodando-clara-24.png"),
            tauri::include_image!("icons/bandeja/rodando-clara-32.png"),
        ],
    ],
    [
        [
            tauri::include_image!("icons/bandeja/sua_vez-escura-16.png"),
            tauri::include_image!("icons/bandeja/sua_vez-escura-20.png"),
            tauri::include_image!("icons/bandeja/sua_vez-escura-24.png"),
            tauri::include_image!("icons/bandeja/sua_vez-escura-32.png"),
        ],
        [
            tauri::include_image!("icons/bandeja/sua_vez-clara-16.png"),
            tauri::include_image!("icons/bandeja/sua_vez-clara-20.png"),
            tauri::include_image!("icons/bandeja/sua_vez-clara-24.png"),
            tauri::include_image!("icons/bandeja/sua_vez-clara-32.png"),
        ],
    ],
];

/// A barra de agora: clara (`SystemUsesLightTheme`) e o tamanho do ícone pequeno na escala do
/// monitor dela.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Aparencia {
    pub clara: bool,
    /// Posição em `TAMANHOS`.
    pub tamanho: usize,
}

impl Aparencia {
    fn codigo(self) -> u8 {
        (self.clara as u8) << 2 | self.tamanho as u8
    }
    fn de_codigo(c: u8) -> Aparencia {
        Aparencia { clara: c & 4 != 0, tamanho: (c & 3) as usize }
    }
}

pub fn icone(estado: EstadoIcone, a: Aparencia) -> Image<'static> {
    ICONES[estado as usize][a.clara as usize][a.tamanho.min(TAMANHOS.len() - 1)].clone()
}

/// O estado pedido (`EstadoIcone`), a barra conferida por último (`Aparencia::codigo`) e o ícone
/// posto (1 + estado × 8 + aparência; 0 = nenhum ainda).
static ESTADO: AtomicU8 = AtomicU8::new(EstadoIcone::Parado as u8);
static APARENCIA: AtomicU8 = AtomicU8::new(0);
static ICONE_ATUAL: AtomicU8 = AtomicU8::new(0);
/// Acorda a thread da bandeja, a única que troca o ícone depois de criado (duas threads trocando
/// juntas podiam deixar à vista o ícone velho).
static ACORDAR: OnceLock<std::sync::mpsc::Sender<()>> = OnceLock::new();

/// De quanto em quanto tempo a barra é conferida de novo: o tema e a escala mudam com o app aberto.
const CONFERIR_BARRA: Duration = Duration::from_secs(3);

/// "Sua vez" (o ponto coral): algum timer mostra "esperando você" no dock recolhido. A conta é a
/// do dock, timer por timer (o `situacao_claude` e o `espera_ultima` do snapshot, e o
/// `lembreteVisivel` do `formato.js`):
/// - as conversas do timer que esperam você na tela: terminaram hoje (ou são a lida agora), com o
///   timer sem ■;
/// - o timer sem o Claude trabalhando e sem leitura (aí o dock mostra isso, e não o lembrete);
/// - alguma delas sem tarefa em segundo plano;
/// - o fim de turno mais recente entre todas elas (`espera_ultima`) dentro do `espera_dock_min`
///   (0 = até a virada do dia).
///
/// Com a etiqueta do dock desligada nos Ajustes (`dock_situacao`), o dock não mostra o lembrete,
/// mas a bandeja fica coral do mesmo jeito: ela é o aviso que fica sempre à vista (revisão da US
/// 017.3, M2; se o usuário preferir, é só ler o `dock_situacao` junto com o `espera_dock_min`).
pub fn sua_vez(m: &Motor, espera_dock_min: u32, agora: Ms) -> bool {
    let (corte, fuso) = (m.cfg.corte_min, m.cfg.fuso_min);
    let dia_inicio = inicio_do_dia(dia_de(agora, corte, fuso), corte, fuso);
    let lida = m.lendo_agora();
    // o `espera_na_tela` do snapshot, por timer
    let mut esperam: BTreeMap<i64, Vec<&Sessao>> = BTreeMap::new();
    for s in m.sessoes.values() {
        let Some(t) = s.timer_id else { continue };
        if s.estado == EstadoSessao::EsperandoVoce
            && !m.encerrado(Some(t))
            && (lida == Some(s.id.as_str()) || s.terminou_em.is_some_and(|f| f >= dia_inicio))
        {
            esperam.entry(t).or_default().push(s);
        }
    }
    let ocupado = |t: i64| m.abertos.iter().any(|a| a.timer_id == Some(t) && matches!(a.origem, Origem::Claude | Origem::Leitura));
    let a_vista = |u: Ms| espera_dock_min == 0 || agora - u < espera_dock_min as Ms * MIN;
    esperam.iter().any(|(&t, ss)| {
        !ocupado(t)
            && ss.iter().any(|s| !m.em_segundo_plano(s, agora))
            && ss.iter().filter_map(|s| m.espera_ultima(s, agora)).max().is_some_and(a_vista)
    })
}

/// A barra de agora, lida do Windows.
#[cfg(windows)]
fn aparencia_agora() -> Aparencia {
    use windows::core::w;
    use windows::Win32::UI::HiDpi::{GetDpiForWindow, GetSystemMetricsForDpi};
    use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, SM_CXSMICON};
    // sem a chave (Windows antigo), a barra escura de sempre
    let clara = windows_registry::CURRENT_USER
        .open(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
        .and_then(|k| k.get_u32("SystemUsesLightTheme"))
        .is_ok_and(|v| v != 0);
    // a escala do monitor da barra principal (a bandeja fica nela); sem a barra, 100%
    // SAFETY: só leitura de janelas e métricas do sistema
    let px = unsafe {
        let dpi = FindWindowW(w!("Shell_TrayWnd"), None).map(|h| GetDpiForWindow(h)).unwrap_or(0);
        GetSystemMetricsForDpi(SM_CXSMICON, if dpi == 0 { 96 } else { dpi })
    };
    Aparencia { clara, tamanho: tamanho_desenhado(px.max(1) as u32) }
}

#[cfg(not(windows))]
fn aparencia_agora() -> Aparencia {
    Aparencia { clara: false, tamanho: 0 }
}

/// Põe o ícone do estado pedido e da barra conferida, se mudou.
fn aplicar(app: &AppHandle) {
    let estado = ESTADO.load(Ordering::SeqCst);
    let aparencia = APARENCIA.load(Ordering::SeqCst);
    let quero = 1 + estado * 8 + aparencia;
    if ICONE_ATUAL.swap(quero, Ordering::SeqCst) == quero {
        return;
    }
    let Some(b) = app.tray_by_id(ID) else {
        ICONE_ATUAL.store(0, Ordering::SeqCst);
        return;
    };
    let e = match estado {
        1 => EstadoIcone::Rodando,
        2 => EstadoIcone::SuaVez,
        _ => EstadoIcone::Parado,
    };
    // sem trocar, a próxima vez tenta de novo
    if b.set_icon(Some(icone(e, Aparencia::de_codigo(aparencia)))).is_err() {
        ICONE_ATUAL.store(0, Ordering::SeqCst);
    }
}

/// A thread da bandeja: troca o ícone quando o estado muda (`atualizar` a acorda) e confere a
/// barra de tempos em tempos (o tema claro ou escuro e a escala mudam com o app aberto).
fn vigiar_a_barra(app: AppHandle) {
    use std::sync::mpsc::{channel, RecvTimeoutError};
    let (tx, rx) = channel::<()>();
    let r = std::thread::Builder::new().name("worktimer-bandeja".into()).spawn(move || loop {
        if let Err(RecvTimeoutError::Disconnected) = rx.recv_timeout(CONFERIR_BARRA) {
            return;
        }
        // os pedidos que chegaram juntos valem um só
        while rx.try_recv().is_ok() {}
        // um pânico aqui não pode deixar a bandeja parada num estado velho até o app fechar
        let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            APARENCIA.store(aparencia_agora().codigo(), Ordering::SeqCst);
            aplicar(&app);
        }));
        if r.is_err() {
            ICONE_ATUAL.store(0, Ordering::SeqCst);
            log_debug!("worktimer: a troca do ícone da bandeja falhou; tenta de novo");
        }
    });
    match r {
        Ok(_) => {
            let _ = ACORDAR.set(tx);
        }
        Err(e) => log_debug!("worktimer: a bandeja não vai acompanhar o tema da barra: {e}"),
    }
}

/// O item do dock no menu (um só, com o texto do modo) e o texto mostrado agora (0 = nenhum
/// ainda, 1 = sempre à vista, 2 = só com pergunta).
static ITEM_DOCK: OnceLock<MenuItem<tauri::Wry>> = OnceLock::new();
static ITEM_DOCK_MODO: AtomicU8 = AtomicU8::new(0);
/// O "Trazer o dock para cá" (spec 006), para trocar o idioma com o menu montado.
static ITEM_TRAZER: OnceLock<MenuItem<tauri::Wry>> = OnceLock::new();

/// Os itens de texto fixo (Abrir, Pausar tudo, Sobre, Sair), para trocar o idioma com o menu
/// montado (rodada 23), e o idioma deles (0 = português, 1 = inglês).
static ITENS: OnceLock<[MenuItem<tauri::Wry>; 4]> = OnceLock::new();
static ITENS_IDIOMA: AtomicU8 = AtomicU8::new(0);

/// Os textos dos itens fixos, na ordem de `ITENS`.
pub fn textos_dos_itens() -> [String; 4] {
    [ta("bandeja.abrir").to_string(), ta("bandeja.pausar_tudo").to_string(), texto_do_sobre(), ta("bandeja.sair").to_string()]
}

/// O idioma mudou: o menu já montado recebe os textos novos (os fixos e o do dock).
fn atualizar_idioma() {
    let quero = if nucleo::idioma::atual() == nucleo::idioma::Idioma::En { 1 } else { 0 };
    if ITENS_IDIOMA.swap(quero, Ordering::SeqCst) == quero {
        return;
    }
    if let Some(itens) = ITENS.get() {
        for (item, texto) in itens.iter().zip(textos_dos_itens()) {
            let _ = item.set_text(texto);
        }
    }
    if let Some(item) = ITEM_DOCK.get() {
        let _ = item.set_text(texto_do_item_dock(ITEM_DOCK_MODO.load(Ordering::SeqCst) == 2));
    }
    if let Some(item) = ITEM_TRAZER.get() {
        let _ = item.set_text(ta("bandeja.dock_trazer"));
    }
}

/// O texto do item do dock (revisão da rodada 12): "Mostrar/esconder dock" com o dock "Sempre à
/// vista"; "Mostrar o dock agora" com ele "Só quando houver uma pergunta".
pub fn texto_do_item_dock(so_perguntas: bool) -> &'static str {
    ta(if so_perguntas { "bandeja.dock_agora" } else { "bandeja.dock_alternar" })
}

/// Troca o texto do item do dock quando o modo muda (`janelas::aplicar_dock`).
pub fn atualizar_item_dock(_app: &AppHandle, so_perguntas: bool) {
    let quero = if so_perguntas { 2 } else { 1 };
    if ITEM_DOCK_MODO.swap(quero, Ordering::SeqCst) == quero {
        return;
    }
    if let Some(item) = ITEM_DOCK.get() {
        let _ = item.set_text(texto_do_item_dock(so_perguntas));
    }
}

/// "Chronn · N rodando", ou só "Chronn" (o nome de exibição, `APP_NOME`).
pub fn dica(rodando: usize) -> String {
    if rodando == 0 {
        crate::perfil::nome_na_tela()
    } else {
        tfa("bandeja.rodando", &[&crate::perfil::nome_na_tela(), &rodando.to_string()])
    }
}

/// O item "Sobre o Chronn · alpha" da bandeja (o canal da rodada 25).
pub fn texto_do_sobre() -> String {
    format!("{} · {}", tfa("bandeja.sobre", &[]), nucleo::CANAL)
}

pub fn criar(app: &AppHandle) -> tauri::Result<()> {
    let [t_abrir, t_pausar, t_sobre, t_sair] = textos_dos_itens();
    ITENS_IDIOMA.store(if nucleo::idioma::atual() == nucleo::idioma::Idioma::En { 1 } else { 0 }, Ordering::SeqCst);
    let abrir = MenuItem::with_id(app, "abrir", t_abrir, true, None::<&str>)?;
    let pausar = MenuItem::with_id(app, "pausar_tudo", t_pausar, true, None::<&str>)?;
    // um item só para o dock, com o texto do modo (`texto_do_item_dock`, trocado em
    // `atualizar_item_dock`): no "Só quando houver uma pergunta", "Mostrar o dock agora" o mostra
    // até um clique fora ou 30 s sem o mouse em cima
    let dock = MenuItem::with_id(app, "dock", texto_do_item_dock(false), true, None::<&str>)?;
    let _ = ITEM_DOCK.set(dock.clone());
    // o resgate (spec 006): o dock no monitor do mouse, por cima de tudo
    let trazer = MenuItem::with_id(app, "trazer_dock", ta("bandeja.dock_trazer"), true, None::<&str>)?;
    let _ = ITEM_TRAZER.set(trazer.clone());
    ITEM_DOCK_MODO.store(1, Ordering::SeqCst);
    let sep = PredefinedMenuItem::separator(app)?;
    // rodada 18: a versão, os créditos e os links, em Ajustes → Sobre
    let sobre = MenuItem::with_id(app, "sobre", t_sobre, true, None::<&str>)?;
    let sair = MenuItem::with_id(app, "sair", t_sair, true, None::<&str>)?;
    let _ = ITENS.set([abrir.clone(), pausar.clone(), sobre.clone(), sair.clone()]);
    let menu = Menu::with_items(app, &[&abrir, &pausar, &dock, &trazer, &sep, &sobre, &sair])?;
    let aparencia = aparencia_agora();
    APARENCIA.store(aparencia.codigo(), Ordering::SeqCst);
    TrayIconBuilder::with_id(ID)
        .icon(icone(EstadoIcone::Parado, aparencia))
        .tooltip(crate::perfil::nome_na_tela())
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, evento| match evento.id().as_ref() {
            "abrir" => janelas::mostrar_principal(app),
            "pausar_tudo" => crate::comandos::pausar_tudo_agora(app),
            "dock" => janelas::item_dock(app),
            "trazer_dock" => janelas::trazer_dock(app),
            "sobre" => janelas::mostrar_sobre(app),
            "sair" => janelas::sair(app),
            _ => {}
        })
        .on_tray_icon_event(|icone, evento| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = evento {
                janelas::mostrar_principal(icone.app_handle());
            }
        })
        .build(app)?;
    ICONE_ATUAL.store(1 + EstadoIcone::Parado as u8 * 8 + aparencia.codigo(), Ordering::SeqCst);
    vigiar_a_barra(app.clone());
    Ok(())
}

/// O ícone do estado (parado, rodando ou sua vez) e a dica com a contagem. Chamar sem a trava:
/// o "sua vez" lê o motor.
pub fn atualizar(app: &AppHandle, rodando: usize) {
    // a troca de idioma vale na hora também no menu já montado (rodada 23)
    atualizar_idioma();
    let Some(b) = app.tray_by_id(ID) else { return };
    let _ = b.set_tooltip(Some(dica(rodando)));
    let vez = app.try_state::<crate::estado_app::Estado>().is_some_and(|e| {
        let n = crate::estado_app::trava(&e);
        let min = n.banco.config_app().unwrap_or_default().espera_dock_min;
        sua_vez(&n.motor, min, crate::estado_app::agora_ms())
    });
    ESTADO.store(estado_do_icone(rodando, vez) as u8, Ordering::SeqCst);
    match ACORDAR.get() {
        Some(tx) if tx.send(()).is_ok() => {}
        // sem a thread da bandeja (não subiu ou parou), troca daqui mesmo
        _ => aplicar(app),
    }
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::APP_NOME;

    #[test]
    fn item_do_dock_com_o_texto_do_modo() {
        assert_eq!(texto_do_item_dock(false), "Mostrar/esconder dock");
        assert_eq!(texto_do_item_dock(true), "Mostrar o dock agora");
        assert_eq!(ta("bandeja.dock_trazer"), "Trazer o dock para cá");
    }

    #[test]
    fn item_sobre_com_o_nome() {
        assert_eq!(texto_do_sobre(), format!("Sobre o Chronn · {}", nucleo::CANAL));
        assert_eq!(texto_do_sobre(), "Sobre o Chronn · alpha");
    }

    #[test]
    fn dica_conta_os_rodando() {
        assert_eq!(dica(0), APP_NOME);
        assert_eq!(dica(3), format!("{APP_NOME} · 3 rodando"));
    }

    // ---- spec 017, US 017.3: os três estados, o tema da barra e a escala

    #[test]
    fn sua_vez_vence_o_rodando() {
        assert_eq!(estado_do_icone(0, false), EstadoIcone::Parado);
        assert_eq!(estado_do_icone(2, false), EstadoIcone::Rodando);
        assert_eq!(estado_do_icone(0, true), EstadoIcone::SuaVez);
        assert_eq!(estado_do_icone(3, true), EstadoIcone::SuaVez);
    }

    #[test]
    fn o_desenho_da_escala_nunca_cresce() {
        // 100, 125, 150 e 200%: o desenho exato
        assert_eq!([16, 20, 24, 32].map(tamanho_desenhado), [0, 1, 2, 3]);
        // entre dois, o maior (o Windows reduz); acima de 32, o de 32
        assert_eq!([1, 18, 22, 28, 40, 64].map(tamanho_desenhado), [0, 1, 2, 3, 3, 3]);
        let a = Aparencia { clara: true, tamanho: 2 };
        assert_eq!(Aparencia::de_codigo(a.codigo()), a);
        assert_eq!(Aparencia::de_codigo(Aparencia { clara: false, tamanho: 3 }.codigo()), Aparencia { clara: false, tamanho: 3 });
        let agora = aparencia_agora();
        assert!(agora.tamanho < TAMANHOS.len());
    }

    /// Os pixels (r, g, b, a) de um desenho.
    fn pixels(img: &Image<'_>) -> Vec<[u8; 4]> {
        img.rgba().chunks(4).map(|p| [p[0], p[1], p[2], p[3]]).collect()
    }

    #[test]
    fn os_desenhos_tem_o_tamanho_da_escala_e_a_cor_da_barra() {
        let traco = [[0xFF, 0xFF, 0xFF], [0x1C, 0x1C, 0x1E]];
        let pontos = [[[0x34, 0xD0, 0x7F], [0xFF, 0x7A, 0x4F]], [[0x12, 0x7A, 0x45], [0xE0, 0x4E, 0x27]]];
        // o centro do ponto, por tamanho (o pixel logo acima e à esquerda do centro do desenho)
        let centro = [(4, 7), (5, 9), (7, 11), (9, 15)];
        // um pixel de dentro da pílula, entre a borda de cima e a barra do tempo: vazio no parado
        // (o contorno) e cheio nos outros
        let dentro = [(10, 5), (12, 6), (15, 8), (19, 10)];
        for (t, &lado) in TAMANHOS.iter().enumerate() {
            for clara in [false, true] {
                let a = Aparencia { clara, tamanho: t };
                for e in [EstadoIcone::Parado, EstadoIcone::Rodando, EstadoIcone::SuaVez] {
                    let img = icone(e, a);
                    assert_eq!((img.width(), img.height()), (lado, lado), "{e:?} {lado}");
                    let px = pixels(&img);
                    assert!(px.iter().any(|p| p[3] == 0), "o fundo fica transparente");
                    let (x, y) = centro[t];
                    let meio = px[(y * lado + x) as usize];
                    let (x, y) = dentro[t];
                    let vazio = px[(y * lado + x) as usize][3] == 0;
                    assert_eq!(vazio, e == EstadoIcone::Parado, "{e:?} {lado} {clara}: o parado é só o contorno");
                    if e == EstadoIcone::Parado {
                        // parado: de uma cor só, a do traço da barra (o ponto também)
                        for p in px.iter().filter(|p| p[3] > 0) {
                            for c in 0..3 {
                                assert!(p[c].abs_diff(traco[clara as usize][c]) <= 2, "{lado} {clara}: {p:?}");
                            }
                        }
                        assert_eq!(meio[3], 255, "o ponto do parado é cheio");
                    } else {
                        // cheio: a cor só no ponto, a do estado e da barra
                        let cor = pontos[clara as usize][(e == EstadoIcone::SuaVez) as usize];
                        assert_eq!([meio[0], meio[1], meio[2], meio[3]], [cor[0], cor[1], cor[2], 255], "{e:?} {lado} {clara}");
                    }
                }
            }
        }
    }

    mod sua_vez {
        use super::super::sua_vez;
        use nucleo::banco::Banco;
        use nucleo::config::{ConfigApp, ConfigMotor};
        use nucleo::snapshot::montar;
        use nucleo::modelo::{EstadoSessao, Origem, Sessao, TrechoAberto};
        use nucleo::motor::Motor;
        use nucleo::tempo::{ms_local, Ms, MIN};

        #[allow(non_snake_case)]
        fn AGORA() -> Ms {
            ms_local(2026, 12, 14, 15, 0, 0)
        }

        fn motor() -> Motor {
            Motor::novo(ConfigMotor::de(&ConfigApp::default(), 0), AGORA())
        }

        fn sessao(id: &str, timer: Option<i64>, terminou_ha_min: i64) -> Sessao {
            let fim = AGORA() - terminou_ha_min * MIN;
            Sessao {
                id: id.into(),
                cwd: "C:/projeto".into(),
                nome: None,
                transcript: None,
                timer_id: timer,
                estado: EstadoSessao::EsperandoVoce,
                ultimo_evento: fim,
                terminou_em: Some(fim),
                criada_em: fim - 60 * MIN,
                ligacao: None,
                desligada_em: None,
                origem: None,
                conta: None,
            }
        }

        fn com(m: &mut Motor, s: Sessao) {
            m.sessoes.insert(s.id.clone(), s);
        }

        fn aberto(timer: i64, sessao: &str, origem: Origem) -> TrechoAberto {
            TrechoAberto { timer_id: Some(timer), sessao_id: Some(sessao.into()), origem, inicio: AGORA() - 5 * MIN, atividade_id: 1 }
        }

        #[test]
        fn a_conversa_que_terminou_e_espera_voce() {
            let mut m = motor();
            assert!(!sua_vez(&m, 30, AGORA()), "ninguém esperando");
            com(&mut m, sessao("a", Some(1), 5));
            assert!(sua_vez(&m, 30, AGORA()));
        }

        #[test]
        fn pelo_tempo_do_lembrete_do_dock() {
            let mut m = motor();
            com(&mut m, sessao("a", Some(1), 40));
            assert!(!sua_vez(&m, 30, AGORA()), "o lembrete do dock já sumiu");
            assert!(sua_vez(&m, 60, AGORA()));
            assert!(sua_vez(&m, 0, AGORA()), "0 = até a virada do dia");
            let mut ontem = motor();
            com(&mut ontem, sessao("b", Some(1), 24 * 60));
            assert!(!sua_vez(&ontem, 0, AGORA()), "a de ontem não");
        }

        #[test]
        fn sem_timer_trabalhando_ou_parada_nao() {
            let mut m = motor();
            com(&mut m, sessao("a", None, 5));
            let mut trabalhando = sessao("b", Some(1), 5);
            trabalhando.estado = EstadoSessao::Trabalhando;
            com(&mut m, trabalhando);
            let mut parada = sessao("c", Some(2), 5);
            parada.estado = EstadoSessao::Parada;
            com(&mut m, parada);
            assert!(!sua_vez(&m, 30, AGORA()));
        }

        #[test]
        fn a_que_voce_le_ou_o_timer_ocupado_nao() {
            // você lendo a própria conversa
            let mut m = motor();
            com(&mut m, sessao("a", Some(1), 5));
            m.abertos.push(aberto(1, "a", Origem::Leitura));
            assert!(!sua_vez(&m, 30, AGORA()));
            // o Claude trabalhando noutra conversa do mesmo timer: o dock mostra "trabalhando"
            let mut m = motor();
            com(&mut m, sessao("a", Some(1), 5));
            m.abertos.push(aberto(1, "b", Origem::Claude));
            assert!(!sua_vez(&m, 30, AGORA()));
            // o ▶ no mesmo timer não esconde o lembrete ("▶ ligado · esperando você")
            let mut m = motor();
            com(&mut m, sessao("a", Some(1), 5));
            m.abertos.push(TrechoAberto { sessao_id: None, ..aberto(1, "a", Origem::Manual) });
            assert!(sua_vez(&m, 30, AGORA()));
        }

        #[test]
        fn com_tarefa_em_segundo_plano_nao() {
            let mut m = motor();
            com(&mut m, sessao("a", Some(1), 5));
            m.segundo_plano.insert("a".into(), AGORA() + 60 * MIN);
            assert!(!sua_vez(&m, 30, AGORA()));
        }

        #[test]
        fn com_o_timer_encerrado_nao() {
            let mut m = motor();
            com(&mut m, sessao("a", Some(1), 5));
            m.encerrados.insert(1);
            assert!(!sua_vez(&m, 30, AGORA()), "o ■ tira o lembrete");
        }

        #[test]
        fn a_lida_antes_conta_da_leitura() {
            // terminou há 40 min, e você a leu há 10: o lembrete conta da leitura
            let mut m = motor();
            com(&mut m, sessao("a", Some(1), 40));
            m.lida_em.insert("a".into(), AGORA() - 10 * MIN);
            assert!(sua_vez(&m, 30, AGORA()));
            // a leitura de antes do fim do turno não conta
            m.lida_em.insert("a".into(), AGORA() - 50 * MIN);
            assert!(!sua_vez(&m, 30, AGORA()));
        }

        #[test]
        fn duas_conversas_no_mesmo_timer_contam_juntas() {
            // revisão da US 017.3, M1: a de 40 min sem tarefa põe o "esperando" no timer, e a de
            // 5 min (com tarefa em segundo plano) segura o lembrete à vista, como no dock
            let mut m = motor();
            com(&mut m, sessao("a", Some(1), 40));
            com(&mut m, sessao("b", Some(1), 5));
            m.segundo_plano.insert("b".into(), AGORA() + 60 * MIN);
            assert!(sua_vez(&m, 30, AGORA()));
            // só a de tarefa: o dock diz "segundo plano", e não "esperando você"
            m.sessoes.remove("a");
            assert!(!sua_vez(&m, 30, AGORA()));
        }

        /// Uma situação do motor, para comparar a bandeja com o dock.
        type Caso = Box<dyn Fn(&mut Motor)>;

        /// O "esperando você" do dock recolhido, pelo snapshot de verdade: o `situacao_claude` do
        /// timer e o `lembreteVisivel` do `formato.js` (o `espera_ultima` do timer no tempo).
        fn dock(b: &Banco, m: &Motor, min: u32) -> bool {
            let s = montar(b, m, AGORA()).unwrap();
            s.grupos.iter().flat_map(|g| &g.timers).any(|t| {
                t.situacao_claude.as_deref() == Some("esperando")
                    && (min == 0 || t.espera_ultima.is_some_and(|u| AGORA() - u < min as Ms * MIN))
            })
        }

        #[test]
        fn a_bandeja_fica_coral_quando_o_dock_diz_esperando_voce() {
            let b = Banco::abrir_memoria().unwrap();
            let t1 = b.criar_timer(None, "Um", "#a00").unwrap();
            let t2 = b.criar_timer(None, "Dois", "#0a0").unwrap();
            let casos: Vec<(&str, Caso)> = vec![
                ("ninguém", Box::new(|_| {})),
                ("há 5 min", Box::new(move |m| com(m, sessao("a", Some(t1), 5)))),
                ("há 40 min", Box::new(move |m| com(m, sessao("a", Some(t1), 40)))),
                ("ontem", Box::new(move |m| com(m, sessao("a", Some(t1), 24 * 60)))),
                ("sem timer", Box::new(|m| com(m, sessao("a", None, 5)))),
                ("só tarefa", Box::new(move |m| {
                    com(m, sessao("a", Some(t1), 5));
                    m.segundo_plano.insert("a".into(), AGORA() + 60 * MIN);
                })),
                ("tarefa e uma velha", Box::new(move |m| {
                    com(m, sessao("a", Some(t1), 40));
                    com(m, sessao("b", Some(t1), 5));
                    m.segundo_plano.insert("b".into(), AGORA() + 60 * MIN);
                })),
                ("lendo ela", Box::new(move |m| {
                    com(m, sessao("a", Some(t1), 5));
                    m.abertos.push(aberto(t1, "a", Origem::Leitura));
                })),
                ("lendo outra, noutro timer", Box::new(move |m| {
                    com(m, sessao("a", Some(t1), 40));
                    com(m, sessao("b", Some(t2), 90));
                    m.abertos.push(aberto(t2, "b", Origem::Leitura));
                })),
                ("Claude no timer", Box::new(move |m| {
                    com(m, sessao("a", Some(t1), 5));
                    m.abertos.push(aberto(t1, "b", Origem::Claude));
                })),
                ("▶ no timer", Box::new(move |m| {
                    com(m, sessao("a", Some(t1), 5));
                    m.abertos.push(TrechoAberto { sessao_id: None, ..aberto(t1, "a", Origem::Manual) });
                })),
                ("■", Box::new(move |m| {
                    com(m, sessao("a", Some(t1), 5));
                    m.encerrados.insert(t1);
                })),
                ("lida há 10 min", Box::new(move |m| {
                    com(m, sessao("a", Some(t1), 40));
                    m.lida_em.insert("a".into(), AGORA() - 10 * MIN);
                })),
                ("um ocupado e outro esperando", Box::new(move |m| {
                    com(m, sessao("a", Some(t1), 5));
                    m.abertos.push(aberto(t1, "x", Origem::Claude));
                    com(m, sessao("b", Some(t2), 20));
                })),
            ];
            for (nome, montar_caso) in &casos {
                let mut m = motor();
                montar_caso(&mut m);
                for min in [0, 30, 60] {
                    assert_eq!(sua_vez(&m, min, AGORA()), dock(&b, &m, min), "{nome}, {min} min");
                }
            }
        }
    }
}
