// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! Leitura barata dos sinais do Windows. Nunca entra em pânico: falhas viram None / 0.
use crate::{JanelaInfo, normalizar_processo};
use core::ffi::c_void;
use windows::Win32::Foundation::{CloseHandle, HWND, POINT};
use windows::Win32::Graphics::Dwm::{DWMWA_CLOAKED, DwmGetWindowAttribute};
use windows::Win32::System::SystemInformation::GetTickCount64;
use windows::Win32::System::Threading::{
    OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION, QueryFullProcessImageNameW,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowExW, GA_ROOT, GA_ROOTOWNER, GWL_EXSTYLE, GetAncestor, GetClassNameW, GetCursorPos, GetForegroundWindow,
    GetWindowLongPtrW, GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindowVisible, WS_EX_TOOLWINDOW,
    WindowFromPoint,
};
use windows::core::{PWSTR, w};

/// Milissegundos desde a última entrada (teclado/mouse) do usuário.
pub fn ociosidade_ms() -> i64 {
    let mut info = LASTINPUTINFO {
        cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
        dwTime: 0,
    };
    // SAFETY: `info` é válido e com cbSize correto.
    if !unsafe { GetLastInputInfo(&mut info) }.as_bool() {
        return 0;
    }
    // dwTime é um tick de 32 bits: diferença com aritmética circular.
    let agora = unsafe { GetTickCount64() } as u32;
    agora.wrapping_sub(info.dwTime) as i64
}

pub fn posicao_mouse() -> (i32, i32) {
    let mut p = POINT::default();
    // SAFETY: endereço válido de um POINT.
    if unsafe { GetCursorPos(&mut p) }.is_ok() { (p.x, p.y) } else { (0, 0) }
}

pub fn janela_em_foco() -> Option<JanelaInfo> {
    // SAFETY: sem pré-condições; HWND nulo é tratado em `info_da_janela`.
    info_da_janela(unsafe { GetForegroundWindow() })
}

/// A classe da janela (`do_shell`: a barra de tarefas, o Iniciar e afins).
pub fn classe_da_janela(hwnd: isize) -> String {
    let mut cls = [0u16; 256];
    // SAFETY: buffer válido; o retorno é o nº de caracteres copiados.
    let n = unsafe { GetClassNameW(HWND(hwnd as *mut c_void), &mut cls) };
    String::from_utf16_lossy(&cls[..n.max(0) as usize])
}

/// A janela de programa à vista a que `hwnd` pertence (spec 016, `janelas_de_fora`). Um menu, uma
/// lista aberta ou um diálogo é da janela que o abriu: vale a dona, que tem o título (a marca do
/// InPrivate) e o processo certos. Nada com ela fechada, minimizada, escondida pelo Windows (outra
/// área de trabalho, o Iniciar fechado) ou de ferramenta (dicas, sobreposições).
pub fn janela_de_programa(hwnd: isize) -> Option<JanelaInfo> {
    let h = HWND(hwnd as *mut c_void);
    // SAFETY: só leituras; um HWND que sumiu só faz as chamadas falharem
    unsafe {
        let dona = GetAncestor(h, GA_ROOTOWNER);
        // a dona invisível é só um artifício de alguns programas: vale a própria janela
        let h = if IsWindowVisible(dona).as_bool() { dona } else { h };
        let mut escondida = 0u32;
        let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut escondida as *mut u32 as *mut c_void, 4);
        let de_ferramenta = GetWindowLongPtrW(h, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW.0 != 0;
        let a_vista = IsWindowVisible(h).as_bool() && !IsIconic(h).as_bool() && escondida == 0 && !de_ferramenta;
        a_vista.then(|| info_da_janela(h)).flatten()
    }
}

pub fn janela_sob_mouse() -> Option<JanelaInfo> {
    let (x, y) = posicao_mouse();
    // WindowFromPoint pode devolver um widget filho (ex.: Electron): sobe até a raiz.
    let filha = unsafe { WindowFromPoint(POINT { x, y }) };
    if filha.0.is_null() {
        return None;
    }
    let raiz = unsafe { GetAncestor(filha, GA_ROOT) };
    info_da_janela(if raiz.0.is_null() { filha } else { raiz })
}

/// Uma janela "Claude" do app: (hwnd, visível, em foco).
pub type JanelaDoApp = (isize, bool, bool);

/// Máximo de janelas "Claude" olhadas (o app tem duas; um teto contra um laço sem fim).
const MAX_JANELAS_DO_APP: usize = 16;

/// A janela principal do app do Claude (`Chrome_WidgetWin_1`, título "Claude", do processo
/// `claude`), em uso ou não: os sinais do Chat a leem a cada ciclo (rodada 27).
///
/// Spec 034: o app tem agora duas janelas assim, a visível e uma escondida (sem a página); o
/// `FindWindow` às vezes dava a escondida. Vale a em foco, senão a visível, senão a primeira.
pub fn janela_do_app_do_claude() -> Option<isize> {
    // SAFETY: GetForegroundWindow só lê.
    let foco = unsafe { GetForegroundWindow() }.0 as isize;
    let mut achadas: Vec<JanelaDoApp> = Vec::new();
    let mut depois: Option<HWND> = None;
    while achadas.len() < MAX_JANELAS_DO_APP {
        // SAFETY: procura a próxima janela de topo pela classe e pelo título, depois de `depois`.
        let Ok(hwnd) = (unsafe { FindWindowExW(None, depois, w!("Chrome_WidgetWin_1"), w!("Claude")) }) else { break };
        if hwnd.0.is_null() {
            break;
        }
        depois = Some(hwnd);
        if info_da_janela(hwnd).is_some_and(|j| crate::conversa::e_app_do_claude(&j)) {
            // SAFETY: só lê se a janela está visível.
            let visivel = unsafe { IsWindowVisible(hwnd) }.as_bool();
            achadas.push((hwnd.0 as isize, visivel, hwnd.0 as isize == foco));
        }
    }
    escolher_janela_do_app(&achadas)
}

/// Entre as janelas "Claude" do app: a em foco (visível), senão a primeira visível, senão a
/// primeira (o app fechado na bandeja, como antes).
pub fn escolher_janela_do_app(janelas: &[JanelaDoApp]) -> Option<isize> {
    janelas
        .iter()
        .find(|(_, v, f)| *v && *f)
        .or_else(|| janelas.iter().find(|(_, v, _)| *v))
        .or_else(|| janelas.first())
        .map(|(h, _, _)| *h)
}

fn info_da_janela(hwnd: HWND) -> Option<JanelaInfo> {
    if hwnd.0.is_null() {
        return None;
    }
    let mut buf = [0u16; 512];
    // SAFETY: buffer válido; o retorno é o nº de caracteres copiados.
    let n = unsafe { GetWindowTextW(hwnd, &mut buf) };
    let titulo = String::from_utf16_lossy(&buf[..n.max(0) as usize]);
    let mut cls = [0u16; 256];
    // SAFETY: buffer válido; o retorno é o nº de caracteres copiados.
    let n = unsafe { GetClassNameW(hwnd, &mut cls) };
    let classe = String::from_utf16_lossy(&cls[..n.max(0) as usize]);

    let mut pid = 0u32;
    unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    if pid == 0 {
        return None;
    }
    let processo = normalizar_processo(&caminho_do_processo(pid)?);
    Some(JanelaInfo { processo, titulo, classe, pid, hwnd: hwnd.0 as isize, em_foco: false })
}

/// O caminho do executável do processo (spec 016: o nome amigável e o ícone do programa). Só em
/// memória; nunca vai para log.
pub fn caminho_do_processo(pid: u32) -> Option<String> {
    // SAFETY: o handle aberto é sempre fechado antes de retornar.
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut tam = buf.len() as u32;
        let r = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut tam);
        let _ = CloseHandle(h);
        r.ok()?;
        Some(String::from_utf16_lossy(&buf[..tam as usize]))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_janela_do_app_e_a_visivel_e_em_foco_se_der() {
        // spec 034: a escondida vem primeiro no FindWindow
        assert_eq!(escolher_janela_do_app(&[(1, false, false), (2, true, false)]), Some(2));
        assert_eq!(escolher_janela_do_app(&[(1, false, false), (2, true, false), (3, true, true)]), Some(3));
        // em foco e escondida não vale (não há janela escondida em foco de verdade)
        assert_eq!(escolher_janela_do_app(&[(1, false, true), (2, true, false)]), Some(2));
        // todas escondidas (o app na bandeja): a primeira, como antes
        assert_eq!(escolher_janela_do_app(&[(1, false, false), (2, false, false)]), Some(1));
        assert_eq!(escolher_janela_do_app(&[]), None);
    }

    #[test]
    #[ignore]
    fn fumaça_le_sinais_reais() {
        assert!(ociosidade_ms() < 3_600_000);
        assert!(janela_em_foco().is_some());
    }
}
