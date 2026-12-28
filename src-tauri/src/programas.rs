// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! Os programas com janela (spec 016): a lista do "+ Programa aberto…", o ícone e o nome amigável
//! de cada um, e a tela cheia da janela em foco. As partes puras (a escolha das janelas, a conta da
//! tela cheia, o nome pelo `.exe`, os pixels do ícone e o base64) ficam testadas aqui.
//!
//! A lista só é montada quando a pessoa a abre (nunca no laço). O nome amigável e o ícone ficam
//! guardados em memória por executável. Privacidade: nenhum título de janela é lido aqui, e nada
//! disto vai para log.
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

use serde::Serialize;

/// Um programa com janela, para a lista do "+ Programa aberto…".
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct ProgramaAberto {
    /// A chave da regra: o executável normalizado (`blender`).
    pub processo: String,
    /// O nome amigável (`FileDescription`, ou o `.exe` com maiúscula).
    pub nome: String,
    /// O ícone do executável em `data:image/png;base64,…`; sem ele, a tela mostra um genérico.
    pub icone: Option<String>,
}

/// Uma janela de topo como o `EnumWindows` a vê: o que decide se ela entra na lista.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct JanelaDeTopo {
    /// O caminho do executável (vazio: não deu para ler).
    pub caminho: String,
    pub pid: u32,
    pub visivel: bool,
    /// Tem dono (um diálogo, uma janela auxiliar).
    pub com_dono: bool,
    /// `WS_EX_TOOLWINDOW` (paletas, sobreposições).
    pub de_ferramenta: bool,
    /// `DWMWA_CLOAKED`: escondida pelo Windows (apps de outra área de trabalho, do sistema).
    pub escondida: bool,
}

/// As classes de janela que nunca são tela cheia: a área de trabalho e a barra de tarefas.
pub const NUNCA_TELA_CHEIA: [&str; 3] = ["Progman", "WorkerW", "Shell_TrayWnd"];

/// As outras janelas do próprio Windows: a barra dos outros monitores, o Iniciar, a Pesquisa e as
/// notificações (`CoreWindow`; os apps da loja são `ApplicationFrameWindow`), o Alt+Tab e a visão de
/// tarefas, e os ícones ocultos da bandeja.
const DO_WINDOWS: [&str; 6] = [
    "Shell_SecondaryTrayWnd",
    "Windows.UI.Core.CoreWindow",
    "XamlExplorerHostIslandWindow",
    "ForegroundStaging",
    "TopLevelWindowForOverflowXamlIsland",
    "NotifyIconOverflowWindow",
];

/// A área de trabalho, a barra de tarefas e as outras janelas do Windows: passar o mouse ou o foco
/// por elas a caminho do dock não é usá-las (a linha "agora", `sinais::janelas_de_fora`).
pub fn do_shell(classe: &str) -> bool {
    NUNCA_TELA_CHEIA.contains(&classe) || DO_WINDOWS.contains(&classe)
}

/// Quantos nomes e ícones ficam guardados (um teto: são poucos executáveis).
const MAX_GUARDADOS: usize = 256;
/// O maior lado de ícone aceito (o `ExtractIconExW` dá o grande do sistema: 32 px a 100%).
const MAX_LADO_DO_ICONE: i32 = 256;

/// Os programas com janela agora (o "+ Programa aberto…"): `EnumWindows` e `escolher_programas`,
/// com o nome amigável e o ícone de cada um. Só quando a lista é aberta (o comando roda fora da
/// thread da interface).
#[cfg(windows)]
pub fn programas_abertos() -> Vec<ProgramaAberto> {
    escolher_programas(&win::janelas_de_topo(), std::process::id(), nome_amigavel, icone_do_exe)
}

#[cfg(not(windows))]
pub fn programas_abertos() -> Vec<ProgramaAberto> {
    vec![]
}

/// O nome amigável do programa: o `FileDescription` do executável ("Microsoft Edge"); sem ele, o
/// nome do `.exe` com maiúscula (`nome_do_exe`). Guardado em memória por executável.
pub fn nome_amigavel(caminho_exe: &str) -> String {
    static NOMES: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();
    guardado(NOMES.get_or_init(Default::default), caminho_exe, || {
        descricao_do_exe(caminho_exe).unwrap_or_else(|| nome_do_exe(caminho_exe))
    })
}

/// O ícone do executável em `data:image/png;base64,…` (o grande do sistema), ou nada. Guardado em
/// memória por executável (também o "sem ícone").
pub fn icone_do_exe(caminho_exe: &str) -> Option<String> {
    static ICONES: OnceLock<Mutex<HashMap<String, Option<String>>>> = OnceLock::new();
    guardado(ICONES.get_or_init(Default::default), caminho_exe, || {
        let (rgba, largura, altura) = pixels_do_icone(caminho_exe)?;
        Some(format!("data:image/png;base64,{}", base64(&png_de(&rgba, largura, altura)?)))
    })
}

/// A janela em foco cobre o monitor inteiro dela (a tela cheia, spec 016: o jogo ou o vídeo em tela
/// cheia, e a pergunta do programa novo não vem). A área de trabalho, a barra de tarefas e a janela
/// maximizada nunca (`tela_cheia_de`).
#[cfg(windows)]
pub fn tela_cheia(hwnd: isize, classe: &str) -> bool {
    if NUNCA_TELA_CHEIA.contains(&classe) {
        return false;
    }
    let maximizada = win::maximizada_com_moldura(hwnd);
    win::retangulos(hwnd).is_some_and(|(janela, monitor)| tela_cheia_de(classe, maximizada, janela, monitor))
}

#[cfg(not(windows))]
pub fn tela_cheia(_hwnd: isize, _classe: &str) -> bool {
    false
}

/// A janela em foco é de outro programa, está em tela cheia (`tela_cheia`) e no mesmo monitor da
/// janela `minha` (spec 016, US 016.4: o dock some no jogo e no vídeo em tela cheia).
#[cfg(windows)]
pub fn tela_cheia_no_monitor_de(minha: isize) -> bool {
    sinais::win::janela_em_foco().is_some_and(|j| {
        j.pid != std::process::id()
            && !so_de_passagem(&j.classe, &j.processo, win::de_ferramenta(j.hwnd))
            && tela_cheia(j.hwnd, &j.classe)
            && win::mesmo_monitor(j.hwnd, minha)
    })
}

/// Cobre a tela, mas não é um programa em uso: as janelas do Windows, o bloqueio, as paletas e o
/// recorte de tela (sem isto, o dock sumiria da captura).
pub fn so_de_passagem(classe: &str, processo: &str, de_ferramenta: bool) -> bool {
    de_ferramenta || do_shell(classe) || ["lockapp", "logonui", "snippingtool", "screenclippinghost"].contains(&processo)
}

#[cfg(not(windows))]
pub fn tela_cheia_no_monitor_de(_minha: isize) -> bool {
    false
}

/// A janela `a` está quase toda (90% ou mais) atrás da `na_frente`.
#[cfg(windows)]
pub fn coberta(a: isize, na_frente: isize) -> bool {
    let ret = |h| win::retangulos(h).map(|(janela, _)| janela);
    ret(a).zip(ret(na_frente)).is_some_and(|(a, f)| quase_toda_dentro(a, f))
}

#[cfg(not(windows))]
pub fn coberta(_a: isize, _na_frente: isize) -> bool {
    false
}

/// 90% ou mais da área de `a` está dentro de `b` (`(esquerda, topo, direita, baixo)`). A folga é a
/// barra de tarefas: uma janela maximizada em cima de outra em tela cheia não vai até embaixo.
pub fn quase_toda_dentro(a: (i32, i32, i32, i32), b: (i32, i32, i32, i32)) -> bool {
    let area = |(x1, y1, x2, y2): (i32, i32, i32, i32)| i64::from((x2 - x1).max(0)) * i64::from((y2 - y1).max(0));
    let comum = (a.0.max(b.0), a.1.max(b.1), a.2.min(b.2), a.3.min(b.3));
    area(a) > 0 && area(comum) * 10 >= area(a) * 9
}

/// O valor guardado da chave, ou o achado agora (fora da trava: o ícone leva alguns ms), que fica
/// guardado. No teto, a memória recomeça.
fn guardado<T: Clone>(mapa: &Mutex<HashMap<String, T>>, chave: &str, achar: impl FnOnce() -> T) -> T {
    let chave = chave.to_lowercase();
    if let Some(v) = mapa.lock().unwrap_or_else(|e| e.into_inner()).get(&chave) {
        return v.clone();
    }
    let v = achar();
    let mut m = mapa.lock().unwrap_or_else(|e| e.into_inner());
    if m.len() >= MAX_GUARDADOS {
        m.clear();
    }
    m.insert(chave, v.clone());
    v
}

/// O PNG (RGBA, 8 bits) dos pixels.
pub fn png_de(rgba: &[u8], largura: u32, altura: u32) -> Option<Vec<u8>> {
    let mut v = Vec::new();
    let mut e = png::Encoder::new(&mut v, largura, altura);
    e.set_color(png::ColorType::Rgba);
    e.set_depth(png::BitDepth::Eight);
    let mut w = e.write_header().ok()?;
    w.write_image_data(rgba).ok()?;
    w.finish().ok()?;
    Some(v)
}

#[cfg(windows)]
fn descricao_do_exe(caminho_exe: &str) -> Option<String> {
    win::descricao_do_exe(caminho_exe)
}

#[cfg(not(windows))]
fn descricao_do_exe(_caminho_exe: &str) -> Option<String> {
    None
}

#[cfg(windows)]
fn pixels_do_icone(caminho_exe: &str) -> Option<(Vec<u8>, u32, u32)> {
    win::pixels_do_icone(caminho_exe)
}

#[cfg(not(windows))]
fn pixels_do_icone(_caminho_exe: &str) -> Option<(Vec<u8>, u32, u32)> {
    None
}

/// As chamadas ao Windows. Nunca entram em pânico: falhas viram `None` (ou `false`).
#[cfg(windows)]
mod win {
    use std::ffi::c_void;

    use windows::core::{HSTRING, BOOL};
    use windows::Win32::Foundation::{HWND, LPARAM, RECT};
    use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
    use windows::Win32::Graphics::Gdi::{
        CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits, GetMonitorInfoW, GetObjectW, MonitorFromWindow, BITMAP,
        BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HBITMAP, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    };
    use windows::Win32::Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW};
    use windows::Win32::UI::Shell::ExtractIconExW;
    use windows::Win32::UI::WindowsAndMessaging::{
        DestroyIcon, EnumWindows, GetIconInfo, GetWindow, GetWindowLongPtrW, GetWindowRect, GetWindowThreadProcessId,
        IsWindowVisible, IsZoomed, GWL_EXSTYLE, GWL_STYLE, GW_OWNER, HICON, ICONINFO, WS_CAPTION, WS_EX_TOOLWINDOW, WS_THICKFRAME,
    };

    use super::{descricao_de, rgba_do_icone, traducoes_de, JanelaDeTopo, MAX_LADO_DO_ICONE};

    /// Um teto contra um laço sem fim (uma área de trabalho tem umas centenas de janelas de topo).
    const MAX_JANELAS: usize = 4096;

    /// As janelas de topo agora. O caminho do executável só é lido das que podem entrar na lista.
    pub fn janelas_de_topo() -> Vec<JanelaDeTopo> {
        unsafe extern "system" fn juntar(hwnd: HWND, lparam: LPARAM) -> BOOL {
            // SAFETY: o `lparam` é o `Vec` de `janelas_de_topo`, vivo durante o `EnumWindows`
            let v = unsafe { &mut *(lparam.0 as *mut Vec<isize>) };
            v.push(hwnd.0 as isize);
            BOOL::from(v.len() < MAX_JANELAS)
        }
        let mut hwnds: Vec<isize> = vec![];
        // SAFETY: o callback só acrescenta no `Vec`; o fim antecipado (o teto) devolve erro, e o
        // que já veio vale
        let _ = unsafe { EnumWindows(Some(juntar), LPARAM(&mut hwnds as *mut Vec<isize> as isize)) };
        hwnds.into_iter().map(janela_de_topo).collect()
    }

    fn janela_de_topo(hwnd: isize) -> JanelaDeTopo {
        let h = HWND(hwnd as *mut c_void);
        // SAFETY: só leituras de uma janela de topo; uma que sumiu no meio só faz as chamadas falharem
        unsafe {
            let visivel = IsWindowVisible(h).as_bool();
            let com_dono = GetWindow(h, GW_OWNER).is_ok_and(|d| !d.0.is_null());
            let de_ferramenta = GetWindowLongPtrW(h, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW.0 != 0;
            let mut cloaked = 0u32;
            let escondida = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut cloaked as *mut u32 as *mut c_void, 4).is_ok() && cloaked != 0;
            let mut pid = 0u32;
            GetWindowThreadProcessId(h, Some(&mut pid));
            let pode = visivel && !com_dono && !de_ferramenta && !escondida && pid != 0;
            let caminho = if pode { sinais::win::caminho_do_processo(pid).unwrap_or_default() } else { String::new() };
            JanelaDeTopo { caminho, pid, visivel, com_dono, de_ferramenta, escondida }
        }
    }

    /// A janela está maximizada, como uma janela comum. O navegador que vai para a tela cheia a partir
    /// de maximizado segue "maximizado" para o Windows, só que sem a barra de título e sem a borda
    /// (medido no Edge em 26/12): esse é tela cheia.
    pub fn maximizada_com_moldura(hwnd: isize) -> bool {
        let h = HWND(hwnd as *mut c_void);
        // SAFETY: só leituras; um HWND que sumiu dá `false`
        let (maximizada, estilo) = unsafe { (IsZoomed(h).as_bool(), GetWindowLongPtrW(h, GWL_STYLE) as u32) };
        maximizada && estilo & (WS_CAPTION.0 | WS_THICKFRAME.0) != 0
    }

    /// Uma janela de ferramenta (`WS_EX_TOOLWINDOW`: paletas, sobreposições).
    pub fn de_ferramenta(hwnd: isize) -> bool {
        // SAFETY: só leitura; um HWND que sumiu dá `false`
        unsafe { GetWindowLongPtrW(HWND(hwnd as *mut c_void), GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW.0 != 0 }
    }

    /// As duas janelas estão no mesmo monitor (o que tem a maior parte de cada uma; vale também para
    /// a janela escondida).
    pub fn mesmo_monitor(a: isize, b: isize) -> bool {
        // SAFETY: só leituras; um HWND que sumiu cai no monitor mais perto do nada
        let m = |h: isize| unsafe { MonitorFromWindow(HWND(h as *mut c_void), MONITOR_DEFAULTTONEAREST) };
        m(a) == m(b)
    }

    /// O retângulo da janela e o do monitor em que ela está, `(esquerda, topo, direita, baixo)`.
    pub fn retangulos(hwnd: isize) -> Option<((i32, i32, i32, i32), (i32, i32, i32, i32))> {
        let h = HWND(hwnd as *mut c_void);
        let mut r = RECT::default();
        let mut info = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        // SAFETY: só leituras; um HWND que sumiu só faz as chamadas falharem
        unsafe {
            GetWindowRect(h, &mut r).ok()?;
            if !GetMonitorInfoW(MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST), &mut info).as_bool() {
                return None;
            }
        }
        let m = info.rcMonitor;
        Some(((r.left, r.top, r.right, r.bottom), (m.left, m.top, m.right, m.bottom)))
    }

    /// O `FileDescription` do executável, na língua que ele traz (a primeira tradução) ou nas mais
    /// comuns; sem espaços nas pontas e não vazio.
    pub fn descricao_do_exe(caminho_exe: &str) -> Option<String> {
        let arquivo = HSTRING::from(caminho_exe);
        // SAFETY: o bloco de versão é nosso (`dados`) e vive enquanto os ponteiros do
        // `VerQueryValueW` (que apontam para dentro dele) são lidos
        unsafe {
            let tam = GetFileVersionInfoSizeW(&arquivo, None);
            if tam == 0 {
                return None;
            }
            let mut dados = vec![0u8; tam as usize];
            GetFileVersionInfoW(&arquivo, None, tam, dados.as_mut_ptr().cast()).ok()?;
            // o ponteiro (para dentro de `dados`) e o tamanho que o `VerQueryValueW` dá
            let ler = |sub: &str| -> Option<(*const c_void, usize)> {
                let mut p: *mut c_void = std::ptr::null_mut();
                let mut n = 0u32;
                let sub = HSTRING::from(sub);
                (VerQueryValueW(dados.as_ptr().cast(), &sub, &mut p, &mut n).as_bool() && !p.is_null() && n > 0)
                    .then_some((p as *const c_void, n as usize))
            };
            // a tradução: o tamanho em bytes (lidos como bytes: sem exigir alinhamento)
            let mut traducoes = ler("\\VarFileInfo\\Translation")
                .map(|(p, n)| traducoes_de(std::slice::from_raw_parts(p as *const u8, n)))
                .unwrap_or_default();
            traducoes.extend([(0x0409, 0x04b0), (0x0409, 0x04e4), (0x0000, 0x04b0)]);
            traducoes.into_iter().find_map(|(lingua, pagina)| {
                // a string: o tamanho em caracteres de 16 bits (com o zero do fim), lidos como
                // bytes (2 por caractere: sem exigir alinhamento; revisão final M5)
                let (p, n) = ler(&format!("\\StringFileInfo\\{lingua:04x}{pagina:04x}\\FileDescription"))?;
                descricao_de(std::slice::from_raw_parts(p as *const u8, n.saturating_mul(2)))
            })
        }
    }

    /// Os pixels RGBA do ícone grande do executável, com a largura e a altura.
    pub fn pixels_do_icone(caminho_exe: &str) -> Option<(Vec<u8>, u32, u32)> {
        let arquivo = HSTRING::from(caminho_exe);
        let mut icone = HICON::default();
        // SAFETY: pede só o primeiro ícone grande; o que vier é destruído aqui
        let n = unsafe { ExtractIconExW(&arquivo, 0, Some(&mut icone), None, 1) };
        if n == 0 || icone.is_invalid() {
            return None;
        }
        let r = pixels_de(icone);
        // SAFETY: o ícone é nosso (do `ExtractIconExW`)
        let _ = unsafe { DestroyIcon(icone) };
        r
    }

    fn pixels_de(icone: HICON) -> Option<(Vec<u8>, u32, u32)> {
        let mut info = ICONINFO::default();
        // SAFETY: as duas imagens do `GetIconInfo` são nossas e são apagadas aqui
        unsafe { GetIconInfo(icone, &mut info) }.ok()?;
        let r = (|| {
            if info.hbmColor.is_invalid() {
                return None;
            }
            let mut bm = BITMAP::default();
            // SAFETY: lê o tamanho da imagem colorida no `BITMAP`
            let n = unsafe { GetObjectW(info.hbmColor.into(), std::mem::size_of::<BITMAP>() as i32, Some(&mut bm as *mut BITMAP as *mut c_void)) };
            let (l, a) = (bm.bmWidth, bm.bmHeight);
            if n == 0 || !(1..=MAX_LADO_DO_ICONE).contains(&l) || !(1..=MAX_LADO_DO_ICONE).contains(&a) {
                return None;
            }
            let cor = bits_32(info.hbmColor, l, a)?;
            let mascara = bits_32(info.hbmMask, l, a);
            Some((rgba_do_icone(&cor, mascara.as_deref()), l as u32, a as u32))
        })();
        // SAFETY: as imagens são nossas
        unsafe {
            if !info.hbmColor.is_invalid() {
                let _ = DeleteObject(info.hbmColor.into());
            }
            if !info.hbmMask.is_invalid() {
                let _ = DeleteObject(info.hbmMask.into());
            }
        }
        r
    }

    /// Os pixels da imagem em BGRA de 32 bits, de cima para baixo.
    fn bits_32(imagem: HBITMAP, l: i32, a: i32) -> Option<Vec<u8>> {
        if imagem.is_invalid() {
            return None;
        }
        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: l,
                biHeight: -a,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut v = vec![0u8; (l * a * 4) as usize];
        // SAFETY: o `v` tem o tamanho de `a` linhas de `l` pixels de 4 bytes; o DC é nosso e é
        // apagado aqui; a imagem não está em DC nenhum
        unsafe {
            let dc = CreateCompatibleDC(None);
            if dc.is_invalid() {
                return None;
            }
            let linhas = GetDIBits(dc, imagem, 0, a as u32, Some(v.as_mut_ptr().cast()), &mut bmi, DIB_RGB_COLORS);
            let _ = DeleteDC(dc);
            (linhas == a).then_some(v)
        }
    }
}

/// Os programas da lista, a partir das janelas de topo: só as visíveis, sem dono, que não são de
/// ferramenta nem escondidas (cloaked), fora as do próprio Chronn (`proprio_pid`); um por
/// executável (a chave de `sinais::normalizar_processo`); em ordem de nome, sem diferenciar
/// maiúsculas. `nome` e `icone` recebem o caminho do executável.
pub fn escolher_programas(
    janelas: &[JanelaDeTopo],
    proprio_pid: u32,
    nome: impl Fn(&str) -> String,
    icone: impl Fn(&str) -> Option<String>,
) -> Vec<ProgramaAberto> {
    let mut vistos = std::collections::BTreeSet::new();
    let mut v: Vec<ProgramaAberto> = janelas
        .iter()
        .filter(|j| j.visivel && !j.com_dono && !j.de_ferramenta && !j.escondida && j.pid != proprio_pid)
        .filter(|j| !j.caminho.trim().is_empty())
        .filter_map(|j| {
            let processo = sinais::normalizar_processo(&j.caminho);
            (!processo.is_empty() && vistos.insert(processo.clone())).then(|| ProgramaAberto {
                processo,
                nome: nome(&j.caminho),
                icone: icone(&j.caminho),
            })
        })
        .collect();
    v.sort_by_cached_key(|p| (p.nome.to_lowercase(), p.processo.clone()));
    v
}

/// O nome do `.exe` com a primeira letra maiúscula (`C:\…\blender.exe` → `Blender`): o nome
/// amigável de quem não tem `FileDescription`.
pub fn nome_do_exe(caminho_exe: &str) -> String {
    let nome = caminho_exe.rsplit(['\\', '/']).next().unwrap_or(caminho_exe).trim();
    let nome = match nome.len().checked_sub(4) {
        Some(i) if nome.is_char_boundary(i) && nome[i..].eq_ignore_ascii_case(".exe") => &nome[..i],
        _ => nome,
    };
    let mut letras = nome.chars();
    letras.next().map(|p| p.to_uppercase().chain(letras).collect()).unwrap_or_default()
}

/// A janela `(esquerda, topo, direita, baixo)` cobre o monitor inteiro (igual a ele ou maior).
pub fn cobre_o_monitor(janela: (i32, i32, i32, i32), monitor: (i32, i32, i32, i32)) -> bool {
    let ((e, t, d, b), (me, mt, md, mb)) = (janela, monitor);
    e <= me && t <= mt && d >= md && b >= mb
}

/// A tela cheia pela classe e pelos retângulos: a área de trabalho e a barra de tarefas nunca, e a
/// janela maximizada comum também não (`maximizada_com_moldura`). Com a barra de tarefas escondida, ou
/// num monitor sem ela, a maximizada passa uns 8 px do monitor de cada lado; o jogo em tela cheia e a
/// janela sem borda não ficam maximizados, e o navegador em tela cheia perde a moldura.
pub fn tela_cheia_de(classe: &str, maximizada: bool, janela: (i32, i32, i32, i32), monitor: (i32, i32, i32, i32)) -> bool {
    !maximizada && !NUNCA_TELA_CHEIA.contains(&classe) && cobre_o_monitor(janela, monitor)
}

/// Os pares (língua, página de código) do `\VarFileInfo\Translation` da versão do executável. O
/// tamanho que o `VerQueryValueW` dá aqui é em bytes (nas strings, em caracteres): 4 bytes por par,
/// em little-endian; o que sobra no fim fica de fora.
pub fn traducoes_de(bytes: &[u8]) -> Vec<(u16, u16)> {
    bytes.chunks_exact(4).map(|c| (u16::from_le_bytes([c[0], c[1]]), u16::from_le_bytes([c[2], c[3]]))).collect()
}

/// A `FileDescription` da versão do executável a partir dos bytes dela (UTF-16 em little-endian,
/// lidos em pares de bytes: sem exigir o alinhamento de `u16`, como a tradução; revisão final M5):
/// até o primeiro zero, sem espaços nas pontas e não vazia.
pub fn descricao_de(bytes: &[u8]) -> Option<String> {
    let unidades: Vec<u16> = bytes.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).take_while(|c| *c != 0).collect();
    Some(String::from_utf16_lossy(&unidades).trim().to_string()).filter(|t| !t.is_empty())
}

/// O base64 padrão (RFC 4648, com `=`), para o ícone em `data:`.
pub fn base64(bytes: &[u8]) -> String {
    const ALFABETO: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut s = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for bloco in bytes.chunks(3) {
        let b = [bloco[0], *bloco.get(1).unwrap_or(&0), *bloco.get(2).unwrap_or(&0)];
        let n = (b[0] as u32) << 16 | (b[1] as u32) << 8 | b[2] as u32;
        for i in 0..4 {
            if i <= bloco.len() {
                s.push(ALFABETO[(n >> (18 - 6 * i) & 63) as usize] as char);
            } else {
                s.push('=');
            }
        }
    }
    s
}

/// Os pixels do ícone em RGBA a partir dos BGRA do `GetDIBits` (de cima para baixo). Um ícone sem
/// canal alfa (todos zero, os antigos) tira a transparência da máscara (também em BGRA de 32 bits:
/// branco é transparente); sem máscara, opaco.
pub fn rgba_do_icone(bgra: &[u8], mascara: Option<&[u8]>) -> Vec<u8> {
    let tem_alfa = bgra.chunks_exact(4).any(|p| p[3] != 0);
    bgra.chunks_exact(4)
        .enumerate()
        .flat_map(|(i, p)| {
            let alfa = if tem_alfa {
                p[3]
            } else {
                match mascara.and_then(|m| m.get(i * 4)) {
                    Some(&branco) if branco != 0 => 0,
                    _ => 255,
                }
            };
            [p[2], p[1], p[0], alfa]
        })
        .collect()
}

#[cfg(test)]
mod testes {
    use super::*;

    fn janela(caminho: &str, pid: u32) -> JanelaDeTopo {
        JanelaDeTopo { caminho: caminho.into(), pid, visivel: true, ..Default::default() }
    }

    /// O vídeo atrás da janela do Chronn: coberto quando quase nada dele aparece.
    #[test]
    fn coberta_com_quase_tudo_atras() {
        let video = (0, 0, 1920, 1080);
        assert!(quase_toda_dentro(video, (-8, -8, 1928, 1048)), "o Chronn maximizado em cima da tela cheia");
        assert!(quase_toda_dentro((100, 100, 900, 700), (0, 0, 1000, 800)));
        assert!(!quase_toda_dentro(video, (300, 200, 1480, 960)), "a janela no meio do vídeo");
        assert!(!quase_toda_dentro(video, (1500, 20, 1900, 80)), "o dock");
        assert!(!quase_toda_dentro(video, (1920, 0, 3840, 1080)), "outro monitor");
        assert!(!quase_toda_dentro((5, 5, 5, 5), (0, 0, 10, 10)), "uma janela sem tamanho");
    }

    #[test]
    fn escolher_programas_um_por_exe_sem_o_chronn_e_sem_janela_de_ferramenta() {
        let proprio = 99;
        let janelas = vec![
            janela(r"C:\Programas\Krita\krita.exe", 10),
            // a segunda janela do mesmo programa (o mesmo .exe, maiúsculas diferentes)
            janela(r"C:\Programas\Krita\Krita.EXE", 11),
            janela(r"C:\Programas\Blender\blender.exe", 12),
            // o próprio Chronn (a janela principal e o dock)
            janela(r"C:\Programas\Chronn\work-timer.exe", proprio),
            // as que não entram
            JanelaDeTopo { visivel: false, ..janela(r"C:\x\invisivel.exe", 13) },
            JanelaDeTopo { com_dono: true, ..janela(r"C:\x\dialogo.exe", 14) },
            JanelaDeTopo { de_ferramenta: true, ..janela(r"C:\x\sobreposicao.exe", 15) },
            JanelaDeTopo { escondida: true, ..janela(r"C:\Windows\SystemApps\textinputhost.exe", 16) },
            janela("", 17),
            janela(r"C:\Windows\explorer.exe", 18),
            janela(r"C:\Programas\VS Code\Code.exe", 19),
        ];
        let nome = |c: &str| match nome_do_exe(c).as_str() {
            "Code" => "Visual Studio Code".to_string(),
            "Explorer" => "explorador".to_string(),
            outro => outro.to_string(),
        };
        let icone = |c: &str| c.contains("Blender").then(|| "data:image/png;base64,AA==".to_string());
        let v = escolher_programas(&janelas, proprio, nome, icone);
        let resumo: Vec<(&str, &str, bool)> = v.iter().map(|p| (p.processo.as_str(), p.nome.as_str(), p.icone.is_some())).collect();
        // por nome, sem diferenciar maiúsculas ("explorador" entre "Blender" e "Krita")
        assert_eq!(
            resumo,
            [("blender", "Blender", true), ("explorer", "explorador", false), ("krita", "Krita", false), ("code", "Visual Studio Code", false)]
        );
        assert!(escolher_programas(&[], proprio, nome_do_exe, |_| None).is_empty());
    }

    #[test]
    fn nome_do_exe_com_maiuscula() {
        assert_eq!(nome_do_exe("blender"), "Blender");
        assert_eq!(nome_do_exe(r"C:\Programas\Krita\krita.EXE"), "Krita");
        assert_eq!(nome_do_exe("C:/x/msedge.exe"), "Msedge");
        assert_eq!(nome_do_exe(r"D:\a b\éclair.exe"), "Éclair");
        assert_eq!(nome_do_exe(""), "");
    }

    #[test]
    fn cobre_o_monitor_so_a_janela_inteira() {
        let monitor = (0, 0, 1920, 1080);
        assert!(cobre_o_monitor(monitor, monitor), "igual ao monitor");
        // maior (a conta só; a janela maximizada fica de fora em `tela_cheia_de`)
        assert!(cobre_o_monitor((-1, -1, 1921, 1081), monitor), "maior");
        // 1 px menor de qualquer lado: não
        for menor in [(1, 0, 1920, 1080), (0, 1, 1920, 1080), (0, 0, 1919, 1080), (0, 0, 1920, 1079)] {
            assert!(!cobre_o_monitor(menor, monitor), "{menor:?}");
        }
        // o segundo monitor, à esquerda do principal
        let segundo = (-2560, 0, 0, 1440);
        assert!(cobre_o_monitor(segundo, segundo));
        assert!(!cobre_o_monitor(monitor, segundo), "noutro monitor");
    }

    /// Spec 016, US 016.4: o recorte de tela, o bloqueio e as sobreposições não escondem o dock.
    #[test]
    fn o_que_so_passa_pela_tela_nao_esconde_o_dock() {
        assert!(!so_de_passagem("UnityWndClass", "jogo", false));
        assert!(!so_de_passagem("Chrome_WidgetWin_1", "msedge", false));
        assert!(so_de_passagem("Progman", "explorer", false));
        assert!(so_de_passagem("ApplicationFrameWindow", "snippingtool", false));
        assert!(so_de_passagem("Windows.UI.Core.CoreWindow", "lockapp", false));
        assert!(so_de_passagem("Qualquer", "sobreposicao", true));
    }

    #[test]
    fn as_janelas_do_windows_nao_sao_programas() {
        for classe in ["Progman", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "Windows.UI.Core.CoreWindow", "ForegroundStaging"] {
            assert!(do_shell(classe), "{classe}");
        }
        // o navegador, um app da loja e uma pasta do Explorador
        for classe in ["Chrome_WidgetWin_1", "ApplicationFrameWindow", "CabinetWClass", ""] {
            assert!(!do_shell(classe), "{classe}");
        }
    }

    #[test]
    fn area_de_trabalho_nunca_e_tela_cheia() {
        let m = (0, 0, 1920, 1080);
        for classe in NUNCA_TELA_CHEIA {
            assert!(!tela_cheia_de(classe, false, m, m), "{classe}");
        }
        assert!(tela_cheia_de("UnityWndClass", false, m, m), "um jogo cobrindo o monitor");
        assert!(!tela_cheia_de("UnityWndClass", false, (0, 0, 1280, 720), m), "um jogo em janela");
    }

    #[test]
    fn maximizada_nao_e_tela_cheia() {
        let m = (0, 0, 1920, 1080);
        // a maximizada com a barra de tarefas escondida (ou num monitor sem ela): 8 px além do
        // monitor de cada lado, e não é tela cheia
        assert!(!tela_cheia_de("Chrome_WidgetWin_1", true, (-8, -8, 1928, 1088), m));
        assert!(!tela_cheia_de("Chrome_WidgetWin_1", true, m, m));
        // a janela sem borda exatamente do tamanho do monitor (o vídeo em F11, o jogo sem borda) segue
        assert!(tela_cheia_de("Chrome_WidgetWin_1", false, m, m));
    }

    #[test]
    fn traducoes_da_versao_em_bytes() {
        // 0409/04b0 e 0416/04e4 em little-endian, e um byte a mais no fim (fica de fora)
        let bytes = [0x09, 0x04, 0xb0, 0x04, 0x16, 0x04, 0xe4, 0x04, 0xff];
        assert_eq!(traducoes_de(&bytes), [(0x0409, 0x04b0), (0x0416, 0x04e4)]);
        // o tamanho em bytes de um par só: um par (e não dois, como se fossem caracteres)
        assert_eq!(traducoes_de(&bytes[..4]), [(0x0409, 0x04b0)]);
        assert!(traducoes_de(&[]).is_empty());
        assert!(traducoes_de(&bytes[..3]).is_empty());
    }

    /// Revisão final M5: a `FileDescription` (UTF-16 em little-endian) lida em bytes, como a
    /// tradução: o bloco de versão é um `Vec<u8>`, e o ponteiro do `VerQueryValueW` para dentro dele
    /// não precisa estar alinhado para `u16`.
    #[test]
    fn descricao_em_bytes_sem_exigir_alinhamento() {
        let utf16 = |s: &str| s.encode_utf16().flat_map(u16::to_le_bytes).collect::<Vec<u8>>();
        // um byte na frente: a descrição começa num endereço ímpar
        let mut bloco = vec![0xAA];
        bloco.extend(utf16("  Editor 3D – Blender\0"));
        let bytes = &bloco[1..];
        assert_eq!(bytes.as_ptr() as usize % 2, 1, "fora do alinhamento de u16");
        assert_eq!(descricao_de(bytes).as_deref(), Some("Editor 3D – Blender"));
        // o que vem depois do zero fica de fora; o byte sobrando no fim também
        let mut com_lixo = utf16("Krita\0lixo");
        com_lixo.push(0x41);
        assert_eq!(descricao_de(&com_lixo).as_deref(), Some("Krita"));
        // vazia, só espaços ou só o zero: nenhuma
        for vazia in ["", "   ", "\0", " \0Krita"] {
            assert_eq!(descricao_de(&utf16(vazia)), None, "{vazia:?}");
        }
    }

    #[test]
    fn base64_com_os_vetores_da_rfc_4648() {
        for (de, para) in [("", ""), ("f", "Zg=="), ("fo", "Zm8="), ("foo", "Zm9v"), ("foob", "Zm9vYg=="), ("fooba", "Zm9vYmE="), ("foobar", "Zm9vYmFy")] {
            assert_eq!(base64(de.as_bytes()), para, "{de:?}");
        }
        // todos os bytes: os dois últimos símbolos do alfabeto padrão
        assert_eq!(base64(&[0xfb, 0xff]), "+/8=");
    }

    #[test]
    fn png_de_monta_um_png_rgba() {
        let png = png_de(&[255, 0, 0, 255, 0, 255, 0, 128], 2, 1).expect("o PNG");
        assert_eq!(&png[..8], b"\x89PNG\r\n\x1a\n");
        // o IHDR: 2 × 1, 8 bits, RGBA (6)
        assert_eq!(&png[12..16], b"IHDR");
        assert_eq!((&png[16..20], &png[20..24], png[24], png[25]), (&[0, 0, 0, 2][..], &[0, 0, 0, 1][..], 8, 6));
        assert!(png_de(&[0; 3], 2, 1).is_none(), "pixels de menos");
    }

    #[test]
    fn nome_amigavel_sem_o_arquivo_e_o_do_exe() {
        assert_eq!(nome_amigavel(r"C:\nao-existe\krita.exe"), "Krita");
        assert_eq!(icone_do_exe(r"C:\nao-existe\krita.exe"), None);
    }

    /// Lista os programas com janela agora e o nome e o ícone deles (o PC precisa ter janelas
    /// abertas), sem mostrar os nomes. `cargo test -p work-timer fumaça_programas -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn fumaça_programas_abertos() {
        let t = std::time::Instant::now();
        let v = programas_abertos();
        let primeira = t.elapsed().as_millis();
        let t = std::time::Instant::now();
        let _ = programas_abertos();
        println!(
            "programas: {}; com ícone: {}; nome diferente do .exe: {}; 1ª vez {primeira} ms, guardados {} ms",
            v.len(),
            v.iter().filter(|p| p.icone.is_some()).count(),
            v.iter().filter(|p| p.nome.to_lowercase() != p.processo).count(),
            t.elapsed().as_millis()
        );
        assert!(!v.is_empty());
    }

    #[test]
    fn icone_com_alfa_fica_e_sem_alfa_usa_a_mascara() {
        // dois pixels BGRA: azul meio transparente e vermelho opaco
        let com_alfa = [255, 0, 0, 128, 0, 0, 255, 255];
        assert_eq!(rgba_do_icone(&com_alfa, None), [0, 0, 255, 128, 255, 0, 0, 255]);
        // o alfa vale mesmo com máscara (a máscara só serve para os ícones antigos)
        let mascara = [255, 255, 255, 0, 0, 0, 0, 0];
        assert_eq!(rgba_do_icone(&com_alfa, Some(&mascara)), [0, 0, 255, 128, 255, 0, 0, 255]);
        // sem alfa: o branco da máscara é transparente; o preto, opaco
        let sem_alfa = [255, 0, 0, 0, 0, 0, 255, 0];
        assert_eq!(rgba_do_icone(&sem_alfa, Some(&mascara)), [0, 0, 255, 0, 255, 0, 0, 255]);
        // sem alfa e sem máscara: opaco
        assert_eq!(rgba_do_icone(&sem_alfa, None), [0, 0, 255, 255, 255, 0, 0, 255]);
    }
}
