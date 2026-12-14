// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! O ícone da janela principal nos tamanhos desenhados à mão (spec 017, US 017.3).
//!
//! O Tauri põe na janela só a maior camada do `icon.ico` (a de 256 px, como ícone pequeno), e o
//! Windows encolhe essa imagem na barra de título e na barra de tarefas. Aqui a janela recebe o
//! ícone do recurso do próprio `.exe` (o `tauri-build` grava o `icon.ico` nele), no tamanho da
//! escala do monitor dela: o Windows escolhe a camada certa (16, 20, 24, 32, 48…), sem borrar.

/// O lado de cada ícone na escala dada, em pixels:
/// - o pequeno, o da barra de título: o `SM_CXSMICON` (16 a 100%);
/// - o grande, o do botão da barra de tarefas: uma vez e meia o pequeno (24 a 100%, 30 a 125%, 36
///   a 150%, 48 a 200%). A barra de tarefas pega o ícone grande da janela e o reduz para o botão;
///   com o `SM_CXICON` (32 a 100%), o Windows reduziria o 32 para 24 e borraria o desenho
///   (revisão da US 017.3, I1). O `icon.ico` tem todas essas camadas.
#[cfg(windows)]
fn lados(dpi: u32) -> (i32, i32) {
    use windows::Win32::UI::HiDpi::GetSystemMetricsForDpi;
    use windows::Win32::UI::WindowsAndMessaging::SM_CXSMICON;
    // SAFETY: só leitura de métricas do sistema
    let pequeno = unsafe { GetSystemMetricsForDpi(SM_CXSMICON, dpi) };
    (pequeno, pequeno * 3 / 2)
}

/// O ícone do `.exe` no lado dado, carregado uma vez por lado e guardado (nunca destruído: a
/// janela pode ser recriada, e são poucos tamanhos).
#[cfg(windows)]
fn do_exe(instancia: isize, lado: i32) -> Option<isize> {
    use std::collections::HashMap;
    use std::sync::{Mutex, OnceLock};
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::HINSTANCE;
    use windows::Win32::UI::WindowsAndMessaging::{LoadImageW, IMAGE_ICON, LR_DEFAULTCOLOR};
    static GUARDADOS: OnceLock<Mutex<HashMap<i32, isize>>> = OnceLock::new();
    let mut guardados = GUARDADOS.get_or_init(Default::default).lock().unwrap_or_else(|e| e.into_inner());
    if let Some(h) = guardados.get(&lado) {
        return Some(*h);
    }
    let id = tauri::utils::platform::WINDOWS_APP_ICON_RESOURCE_ID;
    // SAFETY: o recurso é do próprio `.exe` (a instância que criou a janela); o id vai como
    // MAKEINTRESOURCE, um número no lugar do ponteiro, como pede o LoadImageW
    let h = unsafe {
        LoadImageW(Some(HINSTANCE(instancia as *mut _)), PCWSTR(id as usize as *const u16), IMAGE_ICON, lado, lado, LR_DEFAULTCOLOR)
    }
    .ok()?;
    let h = h.0 as isize;
    guardados.insert(lado, h);
    Some(h)
}

/// Põe na janela (o `hwnd` cru dela) o ícone pequeno e o grande do `.exe`, na escala do monitor
/// em que ela está. Chamar ao criar a janela e quando a escala dela muda.
#[cfg(windows)]
pub fn por(hwnd: *mut std::ffi::c_void) {
    use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
    use windows::Win32::UI::HiDpi::GetDpiForWindow;
    use windows::Win32::UI::WindowsAndMessaging::{GetWindowLongPtrW, SendMessageW, GWLP_HINSTANCE, ICON_BIG, ICON_SMALL, WM_SETICON};
    let janela = HWND(hwnd);
    // SAFETY: a janela é do próprio app e existe (o `hwnd` acabou de vir dela); o WM_SETICON só
    // troca o ícone, e o de antes (o do Tauri) segue com o dono dele
    unsafe {
        let dpi = match GetDpiForWindow(janela) {
            0 => 96,
            d => d,
        };
        let instancia = GetWindowLongPtrW(janela, GWLP_HINSTANCE);
        let (pequeno, grande) = lados(dpi);
        for (tipo, lado) in [(ICON_SMALL, pequeno), (ICON_BIG, grande)] {
            if let Some(h) = do_exe(instancia, lado) {
                SendMessageW(janela, WM_SETICON, Some(WPARAM(tipo as usize)), Some(LPARAM(h)));
            }
        }
    }
}

#[cfg(not(windows))]
pub fn por(_hwnd: *mut std::ffi::c_void) {}

#[cfg(all(test, windows))]
mod testes {
    use super::*;

    #[test]
    fn os_lados_seguem_a_escala() {
        // a barra de título e o botão da barra de tarefas, a 100, 125, 150 e 200%
        assert_eq!([96, 120, 144, 192].map(lados), [(16, 24), (20, 30), (24, 36), (32, 48)]);
    }

    #[test]
    fn o_ico_tem_as_camadas_desenhadas_a_mao() {
        // o diretório do .ico: 6 bytes de cabeçalho e 16 por camada (o lado 0 quer dizer 256)
        let ico = include_bytes!("../icons/icon.ico");
        let n = u16::from_le_bytes([ico[4], ico[5]]) as usize;
        let lados: Vec<u32> = (0..n).map(|i| match ico[6 + 16 * i] { 0 => 256, l => l as u32 }).collect();
        for l in [16, 20, 24, 30, 32, 36, 40, 48, 64, 128, 256] {
            assert!(lados.contains(&l), "falta a camada de {l} px: {lados:?}");
        }
        // até 128 em BMP (o NSIS e todo Windows leem), a de 256 em PNG
        for i in 0..n {
            let pos = u32::from_le_bytes(ico[6 + 16 * i + 12..6 + 16 * i + 16].try_into().unwrap()) as usize;
            let png = ico[pos..pos + 4] == [0x89, b'P', b'N', b'G'];
            assert_eq!(png, lados[i] == 256, "camada de {} px", lados[i]);
        }
    }
}
