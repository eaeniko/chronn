// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! A janela do "Ver como fica" (spec 026, US 026.4): outro processo do mesmo exe, no perfil de
//! exemplo, com um dia inventado (`nucleo::exemplo`). Ela não tem bandeja nem dock, não olha para o
//! Windows, não lê a pasta do Claude Code, não busca versão nem conta a cópia sozinha e não toca nos
//! dados da pessoa. Tudo o
//! que grava (o banco e o WebView) fica numa pasta temporária só dela, apagada quando ela fecha.
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use nucleo::banco::Banco;
use nucleo::exemplo::{agora_do_exemplo, amostra, criar_dia, AQUECER_MS};
use nucleo::idioma::tfa;
use nucleo::tempo::Ms;
use tauri::{AppHandle, Manager, State};

use crate::erro_ao_abrir::ErroAoAbrir;
use crate::estado_app::{self, agora_ms, fuso_local, texto, trava, Estado, Nucleo};
use crate::laco::{avisar, ciclo_com_wsl, INTERVALO};
use crate::{avisos, janelas, perfil};

const ARG_IDIOMA: &str = "--idioma";
const ARG_TEMA: &str = "--tema";
/// A variável com a pasta a apagar, para o PowerShell da saída.
const VAR_APAGAR: &str = "CHRONN_EXEMPLO";

/// O idioma e o tema de quem abriu: a janela de exemplo não lê o banco da pessoa, então eles vêm na
/// linha de comando.
#[derive(Clone, Debug, PartialEq)]
pub struct Opcoes {
    pub idioma: String,
    pub tema: String,
}

impl Default for Opcoes {
    fn default() -> Self {
        Opcoes { idioma: "sistema".into(), tema: "sistema".into() }
    }
}

impl Opcoes {
    /// As da linha de comando; o que não existe vale como "Sistema".
    pub fn da_linha(args: impl IntoIterator<Item = String>) -> Opcoes {
        let args: Vec<String> = args.into_iter().skip(1).collect();
        let valor = |nome: &str, aceitos: &[&str]| {
            let v = args.iter().position(|a| a == nome).and_then(|i| args.get(i + 1));
            v.filter(|v| aceitos.contains(&v.as_str())).cloned().unwrap_or_else(|| "sistema".into())
        };
        Opcoes { idioma: valor(ARG_IDIOMA, &["pt-BR", "en"]), tema: valor(ARG_TEMA, &["claro", "escuro"]) }
    }
}

/// Os argumentos da janela de exemplo no idioma e no tema de quem abriu.
pub fn argumentos(idioma: &str, tema: &str) -> Vec<String> {
    ["--perfil", "exemplo", ARG_IDIOMA, idioma, ARG_TEMA, tema].map(String::from).to_vec()
}

/// "Ver como fica" (nas boas-vindas e no menu do "?"): abre a janela de exemplo, noutro processo. Com
/// uma já aberta, ela vem para a frente (a instância única do perfil).
#[tauri::command(rename_all = "snake_case")]
pub fn exemplo_abrir(estado: State<'_, Estado>) -> Result<(), String> {
    if perfil::e_exemplo() {
        return Ok(());
    }
    let cfg = trava(&estado).banco.config_app().map_err(texto)?;
    let erro = |e: std::io::Error| tfa("erro.abrir_exemplo", &[&e.to_string()]);
    let exe = std::env::current_exe().map_err(erro)?;
    std::process::Command::new(exe).args(argumentos(&cfg.idioma, &cfg.tema)).spawn().map_err(erro)?;
    Ok(())
}

/// "Sair do exemplo" (a tarja): fecha a janela e o processo dela. Fora do exemplo, nada.
#[tauri::command(rename_all = "snake_case")]
pub fn exemplo_fechar(app: AppHandle) {
    if perfil::e_exemplo() {
        app.exit(0);
    }
}

/// Quanto falta somar ao relógio de verdade para o "agora" ser a hora do exemplo.
pub fn deslocamento(agora: Ms, fuso_min: i32, dia: chrono::NaiveDate) -> Ms {
    agora_do_exemplo(dia, fuso_min) - agora
}

/// No começo do `main`, antes de qualquer hora ser lida: o relógio deste processo passa a ser o do
/// exemplo. Devolve o script que faz o mesmo na página.
pub fn acertar_o_relogio() -> String {
    let (fuso, dia) = fuso_local();
    let d = deslocamento(agora_ms(), fuso, dia);
    estado_app::deslocar_o_relogio(d);
    script_do_exemplo(d, &Opcoes::da_linha(std::env::args()).tema)
}

/// Antes dos scripts da página: a marca do exemplo, o relógio (a página só usa o `Date.now()`) e o
/// tema de quem abriu, que o `<head>` lê para não piscar.
pub fn script_do_exemplo(desloc: Ms, tema: &str) -> String {
    let tema = serde_json::to_string(tema).expect("texto");
    format!(
        "globalThis.PERFIL_EXEMPLO = true; {{ const r = Date.now.bind(Date); Date.now = () => r() + {desloc}; }} \
         try {{ localStorage.setItem('worktimer.tema-escolhido', JSON.stringify({tema})); }} catch {{}}"
    )
}

/// O núcleo com o dia inventado: o banco novo em `caminho` e o último minuto passado pelo motor, com o
/// programa inventado em foco (a janela já abre com um timer contando).
pub fn nucleo_do_exemplo(caminho: &Path, fila: &Path, agora: Ms, fuso: i32, dia: chrono::NaiveDate, o: &Opcoes) -> Result<Estado, String> {
    let desde = agora - AQUECER_MS;
    let banco = Banco::abrir_em(caminho, agora, fuso).map_err(texto)?;
    criar_dia(&banco, agora, fuso, nucleo::idioma::da_escolha(&o.idioma)).map_err(texto)?;
    let mut c = banco.config_app().map_err(texto)?;
    c.idioma = o.idioma.clone();
    c.tema = o.tema.clone();
    banco.salvar_config_app(&c).map_err(texto)?;
    let estado: Estado = Mutex::new(Nucleo::abrir(banco, desde, fuso, dia)?);
    let passo = INTERVALO.as_millis() as Ms;
    let mut t = desde;
    while t <= agora {
        ciclo_com_wsl(&estado, fila, &[], amostra(t))?;
        t += passo;
    }
    Ok(estado)
}

/// O corpo do setup no perfil de exemplo: a pasta, o dia inventado, a janela principal e o laço dela.
pub fn preparar(app: &tauri::App) -> Result<(), ErroAoAbrir> {
    let falhou = |e: String| ErroAoAbrir::Outro(e);
    let base = fila::caminhos::base();
    limpar_sobras(&base, &std::env::temp_dir());
    std::fs::create_dir_all(&base).map_err(|e| falhou(format!("não consegui criar {}: {e}", base.display())))?;
    let (fuso, dia) = fuso_local();
    let o = Opcoes::da_linha(std::env::args());
    let estado = nucleo_do_exemplo(&fila::caminhos::banco(), &fila::caminhos::fila(), agora_ms(), fuso, dia, &o).map_err(falhou)?;
    app.manage(estado);
    janelas::criar_principal(app.handle(), false).map_err(|e| falhou(e.to_string()))?;
    iniciar_laco(app.handle().clone());
    Ok(())
}

/// O laço do exemplo: o mesmo ciclo do motor, com o Windows inventado no lugar do de verdade.
fn iniciar_laco(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(INTERVALO);
        match ciclo_com_wsl(&app.state::<Estado>(), &fila::caminhos::fila(), &[], amostra(agora_ms())) {
            Ok(true) => avisar(&app),
            Ok(false) => {}
            Err(e) => avisos::problema(&format!("erro no laço do exemplo: {e}")),
        }
    });
}

/// A pasta do WebView da janela de exemplo, dentro da dela (nos outros perfis, a do Tauri).
pub fn pasta_do_webview() -> Option<PathBuf> {
    perfil::e_exemplo().then(|| fila::caminhos::base().join("webview"))
}

// ---- a pasta some ----

/// A pasta é a de uma janela de exemplo? `<temporária>/chronn-exemplo/<número do processo>`.
pub fn pasta_do_exemplo(pasta: &Path, temp: &Path) -> bool {
    pasta.parent() == Some(temp.join(fila::caminhos::PASTA_PERFIL_EXEMPLO).as_path()) && numero(pasta)
}

fn numero(pasta: &Path) -> bool {
    pasta.file_name().is_some_and(|n| n.to_str().is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit())))
}

/// Ao abrir, saem as pastas que um exemplo deixou para trás (o PC desligado com ele aberto). Só há uma
/// janela de exemplo por vez, então nenhuma está em uso; a que o Windows ainda segura fica para depois.
pub fn limpar_sobras(minha: &Path, temp: &Path) {
    if !pasta_do_exemplo(minha, temp) {
        return;
    }
    let Some(itens) = minha.parent().and_then(|p| std::fs::read_dir(p).ok()) else { return };
    for p in itens.flatten().map(|i| i.path()).filter(|p| pasta_do_exemplo(p, temp)) {
        let _ = std::fs::remove_dir_all(p);
    }
}

/// O PowerShell que espera o processo `pid` sair e apaga a pasta do exemplo (três tentativas: o
/// WebView2 sai logo depois do app) e, vazia, a de cima.
pub fn linha_de_apagar(pid: u32) -> String {
    format!(
        "Wait-Process -Id {pid} -ErrorAction SilentlyContinue; foreach ($v in 1..3) {{ Start-Sleep -Seconds 2; \
         Remove-Item -LiteralPath $env:{VAR_APAGAR} -Recurse -Force -ErrorAction SilentlyContinue }}; \
         try {{ [IO.Directory]::Delete((Split-Path -LiteralPath $env:{VAR_APAGAR})) }} catch {{ }}"
    )
}

/// Na saída do processo, por qualquer caminho (o X, o "Sair do exemplo"): a pasta dele é apagada.
pub fn apagar_ao_sair() {
    static JA: AtomicBool = AtomicBool::new(false);
    let base = fila::caminhos::base();
    if !perfil::e_exemplo() || !pasta_do_exemplo(&base, &std::env::temp_dir()) || JA.swap(true, Ordering::SeqCst) {
        return;
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const SEM_JANELA: u32 = 0x0800_0000;
        let r = std::process::Command::new(crate::comandos::powershell())
            .args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", &linha_de_apagar(std::process::id())])
            .env(VAR_APAGAR, &base)
            .current_dir(std::env::temp_dir())
            .creation_flags(SEM_JANELA)
            .spawn();
        if let Err(e) = r {
            log_debug!("worktimer: a pasta do exemplo ficou para a próxima: {e}");
        }
    }
}


#[cfg(test)]
mod testes {
    use super::*;
    use crate::estado_app::trava;
    use nucleo::tempo::{ms_local, MIN};
    use std::path::Path;

    const F: i32 = -180;

    #[test]
    fn a_janela_abre_com_o_dia_pronto_e_um_timer_contando_pelo_programa() {
        let d = tempfile::tempdir().unwrap();
        let agora = ms_local(2026, 12, 28, 15, 42, F);
        let dia = chrono::NaiveDate::from_ymd_opt(2026, 12, 28).unwrap();
        let o = Opcoes { idioma: "pt-BR".into(), tema: "claro".into() };
        let e = nucleo_do_exemplo(&d.path().join("worktimer.db"), &d.path().join("eventos.jsonl"), agora, F, dia, &o).unwrap();
        let s = trava(&e).snapshot(agora).unwrap();
        assert_eq!((s.config.idioma.as_str(), s.config.tema.as_str()), ("pt-BR", "claro"));
        assert!(s.perguntas.is_empty() && s.avisos.is_empty(), "o exemplo não pergunta nada");
        assert_eq!(s.rodando, 1);
        let t = s.grupos.iter().flat_map(|g| &g.timers).find(|t| t.rodando).unwrap();
        assert_eq!((t.nome.as_str(), t.programa.as_deref()), ("Página inicial", Some("Figma")));
        // e segue contando com o tempo, como o de verdade
        for k in 1..=24 {
            crate::laco::ciclo_com_wsl(&e, &d.path().join("eventos.jsonl"), &[], nucleo::exemplo::amostra(agora + k * 5_000)).unwrap();
        }
        let depois = trava(&e).snapshot(agora + 2 * MIN).unwrap();
        assert_eq!(depois.rodando, 1);
        assert!(depois.perguntas.is_empty());
    }

    #[test]
    fn a_janela_abre_no_idioma_e_no_tema_da_pessoa() {
        let a = argumentos("en", "claro");
        assert_eq!(a, ["--perfil", "exemplo", "--idioma", "en", "--tema", "claro"]);
        let linha = |v: &[String]| std::iter::once("wt.exe".to_string()).chain(v.iter().cloned()).collect::<Vec<_>>();
        assert_eq!(fila::caminhos::perfil_da_linha(linha(&a)).0, fila::caminhos::Perfil::Exemplo);
        assert_eq!(Opcoes::da_linha(linha(&a)), Opcoes { idioma: "en".into(), tema: "claro".into() });
        // o que não existe vale como "Sistema"
        assert_eq!(Opcoes::da_linha(linha(&argumentos("xx", "<b>"))), Opcoes { idioma: "sistema".into(), tema: "sistema".into() });
        assert_eq!(Opcoes::da_linha(["wt.exe".to_string(), "--idioma".into()]), Opcoes::default());
    }

    #[test]
    fn so_apaga_a_pasta_do_exemplo() {
        let temp = Path::new("C:/t");
        assert!(pasta_do_exemplo(&fila::caminhos::base_do_exemplo(temp, 77), temp));
        for p in ["C:/t", "C:/t/chronn-exemplo", "C:/t/chronn-exemplo/..", "C:/t/chronn-exemplo/a7", "C:/t/77", "C:/u/chronn-exemplo/77", "C:/u/.worktimer", "C:/u/.worktimer-perfil-teste"] {
            assert!(!pasta_do_exemplo(Path::new(p), temp), "{p}");
        }
        // a linha espera o app sair e recebe a pasta por uma variável (nenhum nome quebra o comando)
        let l = linha_de_apagar(4242);
        assert!(l.starts_with("Wait-Process -Id 4242"), "{l}");
        assert!(l.contains("Remove-Item -LiteralPath $env:CHRONN_EXEMPLO -Recurse -Force"), "{l}");
    }

    #[test]
    fn as_sobras_de_um_exemplo_que_caiu_saem_ao_abrir_outro() {
        let t = tempfile::tempdir().unwrap();
        let minha = fila::caminhos::base_do_exemplo(t.path(), 5);
        let raiz = minha.parent().unwrap().to_path_buf();
        for n in ["5", "6", "outra coisa"] {
            std::fs::create_dir_all(raiz.join(n)).unwrap();
            std::fs::write(raiz.join(n).join("worktimer.db"), b"x").unwrap();
        }
        limpar_sobras(&minha, t.path());
        assert!(!raiz.join("5").exists(), "a de um processo antigo com o mesmo número");
        assert!(!raiz.join("6").exists());
        assert!(raiz.join("outra coisa").exists(), "só o que é do exemplo");
        // uma pasta que não é a do exemplo: nada
        limpar_sobras(&t.path().join("x").join("5"), t.path());
        assert!(raiz.join("outra coisa").exists());
    }

    #[test]
    fn o_relogio_do_exemplo_esta_sempre_as_15h42_e_anda() {
        let dia = chrono::NaiveDate::from_ymd_opt(2026, 12, 28).unwrap();
        for (h, m) in [(0, 5), (9, 10), (15, 42), (23, 50)] {
            let agora = ms_local(2026, 12, 28, h, m, F);
            assert_eq!(agora + deslocamento(agora, F, dia), ms_local(2026, 12, 28, 15, 42, F));
        }
        // a página usa o mesmo relógio, antes de qualquer script dela
        let s = script_do_exemplo(-90_000, "claro");
        assert!(s.contains("globalThis.PERFIL_EXEMPLO = true;"), "{s}");
        assert!(s.contains("Date.now = () => r() + -90000;"), "{s}");
        assert!(s.contains("localStorage.setItem('worktimer.tema-escolhido', JSON.stringify(\"claro\"))"), "{s}");
    }
}
