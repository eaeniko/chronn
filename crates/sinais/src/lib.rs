// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! Sinais do Windows: ociosidade, janela em foco, janela sob o mouse, a conversa aberta no app do
//! Claude e o controle de videogame. Privacidade: títulos só são devolvidos ao chamador; nunca são logados.

pub mod controle;
pub mod conversa;
#[cfg(test)]
mod sonda;
#[cfg(windows)]
pub mod uia;
#[cfg(windows)]
pub mod win;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct JanelaInfo {
    pub processo: String,
    pub titulo: String,
    /// Classe da janela (ex.: `Chrome_WidgetWin_1` no app do Claude).
    pub classe: String,
    pub pid: u32,
    /// O `HWND` da janela raiz, para a UI Automation.
    pub hwnd: isize,
    /// É a janela com o foco (e não só a que está debaixo do mouse).
    pub em_foco: bool,
}

/// Só o nome do arquivo, minúsculo, sem `.exe`.
pub fn normalizar_processo(caminho_exe: &str) -> String {
    let nome = caminho_exe.rsplit(['\\', '/']).next().unwrap_or(caminho_exe);
    let minusculo = nome.to_lowercase();
    minusculo.strip_suffix(".exe").unwrap_or(&minusculo).to_string()
}

/// Janela sob o mouse se ele mexeu nos últimos 30 000 ms; senão, a em foco. A escolhida diz se
/// é a janela com o foco (`em_foco`).
pub fn escolher_janela_em_uso(
    foco: Option<JanelaInfo>,
    sob_mouse: Option<JanelaInfo>,
    mouse_mexeu_ha_ms: Option<i64>,
) -> Option<JanelaInfo> {
    let hwnd_foco = foco.as_ref().map(|j| j.hwnd);
    let escolhida = match mouse_mexeu_ha_ms {
        Some(ms) if ms <= 30_000 => sob_mouse.or(foco),
        _ => foco,
    };
    escolhida.map(|j| JanelaInfo { em_foco: Some(j.hwnd) == hwnd_foco, ..j })
}

/// A janela em uso (`escolher_janela_em_uso`) e a janela com o foco (spec 016, com `em_foco`). Com
/// a janela em uso sendo a do foco, as duas têm o mesmo HWND.
pub fn janelas_da_amostra(
    foco: Option<JanelaInfo>,
    sob_mouse: Option<JanelaInfo>,
    mouse_mexeu_ha_ms: Option<i64>,
) -> (Option<JanelaInfo>, Option<JanelaInfo>) {
    let foco = foco.map(|j| JanelaInfo { em_foco: true, ..j });
    (escolher_janela_em_uso(foco.clone(), sob_mouse, mouse_mexeu_ha_ms), foco)
}

/// A janela do foco para as regras de programa e de site (spec 016, 24/12). Um aviso, um menu ou um
/// diálogo do navegador (`navegador`) fica com o foco no lugar da janela dele, sem barra de endereço
/// e sem título (nem a marca do InPrivate): vale a dona, se é do mesmo processo. `janela`: a janela
/// de programa do HWND (`win::janela_de_programa`).
pub fn dona_no_navegador(
    foco: Option<JanelaInfo>,
    navegador: impl Fn(&str) -> bool,
    janela: impl Fn(isize) -> Option<JanelaInfo>,
) -> Option<JanelaInfo> {
    let j = foco?;
    let dona = if navegador(&j.processo) { janela(j.hwnd).filter(|d| d.pid == j.pid) } else { None };
    Some(dona.map_or(j.clone(), |d| JanelaInfo { em_foco: j.em_foco, ..d }))
}

/// As janelas de fora que a linha "agora" do dock olha com o Chronn em foco (spec 016): a última que
/// teve o foco (`ultima`, o HWND pelo aviso do Windows) e a debaixo do mouse (a em uso), se é outra.
/// Nada com o foco fora do Chronn (aí vale a do foco), nem as do próprio Chronn, nem as que não são
/// de um programa (`fora`: a barra de tarefas; passar por ela não é usá-la). `janela`: a janela de
/// programa do HWND (`win::janela_de_programa`).
pub fn janelas_de_fora(
    foco: Option<&JanelaInfo>,
    em_uso: Option<&JanelaInfo>,
    ultima: impl FnOnce() -> Option<isize>,
    janela: impl Fn(isize) -> Option<JanelaInfo>,
    proprio_pid: u32,
    fora: impl Fn(&JanelaInfo) -> bool,
) -> (Option<JanelaInfo>, Option<JanelaInfo>) {
    if !foco.is_some_and(|j| j.pid == proprio_pid) {
        return (None, None);
    }
    let vale = |h: isize| janela(h).filter(|j| j.pid != proprio_pid && !fora(j));
    let ultima = ultima().and_then(vale);
    let sob_mouse = em_uso.filter(|j| j.pid != proprio_pid && !fora(j)).and_then(|j| vale(j.hwnd));
    let repetida = sob_mouse.as_ref().map(|j| j.hwnd) == ultima.as_ref().map(|j| j.hwnd);
    (ultima, sob_mouse.filter(|_| !repetida))
}

/// Lembra a última posição do mouse e quando ela mudou.
#[cfg(windows)]
pub struct Amostrador {
    ultima_pos: Option<(i32, i32)>,
    mexeu_em_ms: Option<i64>,
}

#[cfg(windows)]
impl Amostrador {
    pub fn novo() -> Self {
        Self { ultima_pos: None, mexeu_em_ms: None }
    }

    /// Devolve (ociosidade em ms, janela em uso).
    pub fn amostrar(&mut self, agora_ms: i64) -> (i64, Option<JanelaInfo>) {
        let (ocioso, janela, _) = self.amostrar_com_foco(agora_ms);
        (ocioso, janela)
    }

    /// Devolve (ociosidade em ms, janela em uso, janela com o foco). Spec 016: a terceira (com
    /// `em_foco`) é a que conta pelas regras de programa e de site; com a janela em uso sendo a do
    /// foco, as duas têm o mesmo HWND (`janelas_da_amostra`).
    pub fn amostrar_com_foco(&mut self, agora_ms: i64) -> (i64, Option<JanelaInfo>, Option<JanelaInfo>) {
        let pos = win::posicao_mouse();
        if self.ultima_pos.is_some_and(|p| p != pos) {
            self.mexeu_em_ms = Some(agora_ms);
        }
        self.ultima_pos = Some(pos);
        let mexeu_ha = self.mexeu_em_ms.map(|t| agora_ms - t);
        let (janela, foco) = janelas_da_amostra(win::janela_em_foco(), win::janela_sob_mouse(), mexeu_ha);
        (win::ociosidade_ms(), janela, foco)
    }
}

#[cfg(windows)]
impl Default for Amostrador {
    fn default() -> Self {
        Self::novo()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn j(p: &str) -> JanelaInfo {
        JanelaInfo { processo: p.into(), titulo: "t".into(), classe: String::new(), pid: 1, hwnd: p.len() as isize, em_foco: false }
    }

    fn focada(p: &str) -> JanelaInfo {
        JanelaInfo { em_foco: true, ..j(p) }
    }

    #[test]
    fn mouse_recente_escolhe_janela_sob_mouse() {
        let r = escolher_janela_em_uso(Some(j("foco")), Some(j("mouse")), Some(10_000));
        assert_eq!(r, Some(j("mouse")), "debaixo do mouse, sem o foco");
        // o mouse sobre a própria janela com foco
        let r = escolher_janela_em_uso(Some(j("foco")), Some(j("foco")), Some(10_000));
        assert_eq!(r, Some(focada("foco")));
    }

    #[test]
    fn mouse_parado_escolhe_foco() {
        let r = escolher_janela_em_uso(Some(j("foco")), Some(j("mouse")), Some(45_000));
        assert_eq!(r, Some(focada("foco")));
        let r = escolher_janela_em_uso(Some(j("foco")), Some(j("mouse")), None);
        assert_eq!(r, Some(focada("foco")));
    }

    #[test]
    fn a_janela_do_foco_vai_junto_com_o_mesmo_hwnd() {
        // spec 016: o mouse parado; a janela em uso é a do foco, com o mesmo HWND
        let (em_uso, foco) = janelas_da_amostra(Some(j("foco")), Some(j("mouse")), None);
        assert_eq!(foco, Some(focada("foco")));
        assert_eq!(em_uso, foco);
        // o mouse mexeu sobre outra janela: em uso, a do mouse; o foco segue o mesmo
        let (em_uso, foco) = janelas_da_amostra(Some(j("foco")), Some(j("mouse")), Some(1_000));
        assert_eq!((em_uso, foco), (Some(j("mouse")), Some(focada("foco"))));
        // nenhuma janela em foco (a área de trabalho travada): nenhum foco
        let (em_uso, foco) = janelas_da_amostra(None, Some(j("mouse")), Some(1_000));
        assert_eq!((em_uso, foco), (Some(j("mouse")), None));
    }

    #[test]
    fn as_janelas_de_fora_so_com_o_chronn_em_foco() {
        const CHRONN: u32 = 99;
        let janela = |p: &str, pid: u32, hwnd: isize| JanelaInfo { pid, hwnd, ..j(p) };
        let (dock, edge, blender) = (janela("work-timer", CHRONN, 9), janela("msedge", 1, 1), janela("blender", 2, 2));
        let barra = JanelaInfo { classe: "Shell_TrayWnd".into(), ..janela("explorer", 3, 3) };
        // um menu do Edge e a lista aberta de um campo do Chronn (do processo do WebView2)
        let (menu, lista) = (janela("msedge", 1, 11), janela("msedgewebview2", 4, 19));
        let abertas = [&dock, &edge, &blender, &barra];
        let de_programa = |h: isize| {
            let dona = match h { 11 => 1, 19 => 9, h => h };
            abertas.iter().find(|j| j.hwnd == dona).map(|j| (*j).clone())
        };
        let de_fora = |foco: &JanelaInfo, uso: &JanelaInfo, ultima: Option<isize>| {
            janelas_de_fora(Some(foco), Some(uso), || ultima, de_programa, CHRONN, |j| j.classe == "Shell_TrayWnd")
        };
        // o dock em foco, com o mouse nele: só a última
        assert_eq!(de_fora(&dock, &dock, Some(1)), (Some(edge.clone()), None));
        // o mouse noutra janela: as duas; na mesma: uma vez só
        assert_eq!(de_fora(&dock, &blender, Some(1)), (Some(edge.clone()), Some(blender.clone())));
        assert_eq!(de_fora(&dock, &edge, Some(1)), (Some(edge.clone()), None));
        // o menu é da janela que o abriu, e a lista de um campo do Chronn é do Chronn
        assert_eq!(de_fora(&dock, &menu, Some(2)), (Some(blender.clone()), Some(edge.clone())));
        assert_eq!(de_fora(&dock, &menu, Some(11)), (Some(edge.clone()), None));
        assert_eq!(de_fora(&dock, &lista, Some(19)), (None, None));
        // a barra de tarefas não vale, e a última que sumiu também não
        assert_eq!(de_fora(&dock, &barra, Some(3)), (None, None));
        assert_eq!(de_fora(&dock, &edge, Some(77)), (None, Some(edge.clone())));
        assert_eq!(de_fora(&dock, &edge, None), (None, Some(edge.clone())));
        // o foco fora do Chronn, ou nenhum: nada, e a última nem é pedida
        let sem_pedir = || -> Option<isize> { panic!("pediu a última janela") };
        assert_eq!(janelas_de_fora(Some(&edge), Some(&dock), sem_pedir, de_programa, CHRONN, |_| false), (None, None));
        assert_eq!(janelas_de_fora(None, Some(&edge), sem_pedir, de_programa, CHRONN, |_| false), (None, None));
    }

    /// 24/12: o diálogo ou o menu do navegador com o foco vale pela janela dele (com o título dela, o
    /// que diz se é InPrivate); os outros programas ficam como estão.
    #[test]
    fn a_janelinha_do_navegador_vale_pela_dona() {
        let j = |hwnd: isize, processo: &str, titulo: &str, pid: u32| JanelaInfo {
            hwnd,
            processo: processo.into(),
            titulo: titulo.into(),
            classe: "Chrome_WidgetWin_1".into(),
            pid,
            em_foco: false,
        };
        let edge = j(2, "msedge", "Exemplo - [InPrivate] - Microsoft Edge", 9);
        let dialogo = JanelaInfo { em_foco: true, ..j(20, "msedge", "", 9) };
        let navegador = |p: &str| p == "msedge";
        let dona = |h: isize| (h == 20).then(|| edge.clone());
        let v = dona_no_navegador(Some(dialogo.clone()), navegador, dona).unwrap();
        assert_eq!((v.hwnd, v.titulo.as_str(), v.em_foco), (2, edge.titulo.as_str(), true));
        // sem dona, ou com a dona de outro processo: a própria janela
        assert_eq!(dona_no_navegador(Some(dialogo.clone()), navegador, |_| None), Some(dialogo.clone()));
        assert_eq!(dona_no_navegador(Some(dialogo.clone()), navegador, |_| Some(j(3, "blender", "", 4))), Some(dialogo));
        // os outros programas nem são olhados
        let blender = j(5, "blender", "Cena", 4);
        assert_eq!(dona_no_navegador(Some(blender.clone()), navegador, |_| panic!("olhou a dona")), Some(blender));
        assert_eq!(dona_no_navegador(None, navegador, |_| None), None);
    }

    #[test]
    fn normaliza_nome_do_processo() {
        assert_eq!(
            normalizar_processo("C:\\Users\\x\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe"),
            "code"
        );
    }
}
