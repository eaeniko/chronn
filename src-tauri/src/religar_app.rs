// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! Os hooks que voltam sozinhos no app (spec 036). A decisão fica em `nucleo::religar` (os
//! vigias); aqui:
//! - `passo_windows`: a cada ciclo do laço principal, o `settings.json` do Windows é olhado fora da
//!   trava (só a data e o tamanho, quando nada mudou), o vigia decide na trava, e o religar grava
//!   fora dela (antes, a cópia do hook, como o "Ligar"). As distros ficam no laço do WSL
//!   (`wsl_app::conferir_hooks`).
//! - `contar_religar_sozinho`: o resultado de um religar sozinho (o vigia, a última vez e o log).
//! - os comandos dos botões do dock: "Religar" (`hooks_religar`) e "Religar sempre sozinho"
//!   (`hooks_religar_sempre`).
//!
//! O log leva só o lugar e o resultado, nunca o conteúdo do arquivo.
use std::path::Path;

use nucleo::hooks_claude::{EstadoHooks, ProblemaHooks};
use nucleo::idioma::{ta, tfa};
use nucleo::religar::{NaoReligou, Olhador, LUGAR_WINDOWS};
use nucleo::tempo::Ms;
use tauri::{AppHandle, State};

use crate::estado_app::{agora_ms, texto, trava, Estado, Nucleo};

/// O nome do lugar nos textos ("Windows" ou o nome da distro).
pub fn nome_do_lugar(lugar: &str) -> String {
    if lugar == LUGAR_WINDOWS { "Windows".into() } else { lugar.into() }
}

/// O problema em poucas palavras, para o log (nunca o conteúdo do arquivo).
fn problema_no_log(p: ProblemaHooks) -> &'static str {
    match p {
        ProblemaHooks::Link => "o settings.json é um link simbólico",
        ProblemaHooks::Invalido => "o settings.json não é um JSON válido",
        ProblemaHooks::Falhou => "não deu para gravar",
        ProblemaHooks::Briga => "briga com outro programa",
    }
}

/// O erro que o botão "Religar" mostra.
fn erro_do_problema(p: ProblemaHooks, lugar: &str) -> String {
    let chave = match p {
        ProblemaHooks::Link => "erro.hooks_link",
        ProblemaHooks::Invalido => "erro.hooks_invalido",
        ProblemaHooks::Falhou | ProblemaHooks::Briga => "erro.hooks_falhou",
    };
    tfa(chave, &[&nome_do_lugar(lugar)])
}

/// A última vez que os hooks foram religados, para os Ajustes.
fn guardar_ultima(n: &Nucleo, lugar: &str, agora: Ms) {
    let r = n.guardar_dock(|c| {
        c.hooks_religados_em = Some(agora);
        c.hooks_religados_onde = Some(lugar.to_string());
    });
    if let Err(e) = r {
        log_debug!("worktimer: hooks: {e}");
    }
}

/// Quem ligou os hooks do Windows antes desta versão: ao abrir, com os hooks lá e a marca
/// desligada, o Windows passa a valer. Só ao abrir (revisão M3): no meio, o "Remover" tira a
/// marca antes dos hooks, e o laço, vendo os hooks ainda lá, não pode pôr a marca de volta.
pub fn marcar_windows_ja_ligado(estado: &Estado, caminho: &Path, comando: &str) {
    if nucleo::hooks_claude::estado(caminho, comando) != EstadoHooks::Ligado {
        return;
    }
    let n = trava(estado);
    if n.banco.config_app().is_ok_and(|c| !c.hooks_windows_ligados) {
        if let Err(e) = n.guardar_dock(|c| c.hooks_windows_ligados = true) {
            log_debug!("worktimer: hooks: {e}");
        }
    }
}

/// Um ciclo do vigia do Windows (o laço principal, a cada 5 s). `copiar_hook`: a cópia do exe do
/// hook, logo antes de religar. Devolve se a tela precisa saber.
pub fn passo_windows(estado: &Estado, olhador: &mut Olhador, caminho: &Path, comando: &str, agora: Ms, copiar_hook: impl FnOnce()) -> bool {
    let Some(o) = olhador.olhar(caminho, comando) else { return false };
    let (religar, mudou) = {
        let mut n = trava(estado);
        let Ok(cfg) = n.banco.config_app() else { return false };
        let antes = n.hooks.fora(cfg.religar_hooks);
        let religar = n.hooks.ver(LUGAR_WINDOWS, &o, agora, cfg.hooks_windows_ligados, cfg.religar_hooks);
        let depois = n.hooks.fora(cfg.religar_hooks);
        let saiu = |v: &[nucleo::religar::HookFora]| v.iter().any(|f| f.lugar == LUGAR_WINDOWS);
        if saiu(&depois) && !saiu(&antes) {
            log_debug!("worktimer: os hooks saíram do settings.json do Windows");
        }
        (religar, antes != depois)
    };
    if !religar {
        return mudou;
    }
    copiar_hook();
    let r = nucleo::religar::religar_se_igual(caminho, comando, true, o.assinatura).map(|_| ());
    contar_religar_sozinho(estado, LUGAR_WINDOWS, r, agora) || mudou
}

/// Conta o resultado de um religar sozinho no `lugar`: o vigia, a última vez (Ajustes) e o log.
/// Devolve se a tela precisa saber.
pub fn contar_religar_sozinho(estado: &Estado, lugar: &str, r: Result<(), NaoReligou>, agora: Ms) -> bool {
    let mut n = trava(estado);
    let antes = n.hooks.fora(true);
    match r {
        Ok(()) => {
            n.hooks.religou(lugar, agora, true);
            n.wsl_sem_hooks.remove(lugar);
            guardar_ultima(&n, lugar, agora);
            log_debug!("worktimer: hooks religados sozinhos no {}", nome_do_lugar(lugar));
            true
        }
        Err(NaoReligou::Problema(p)) => {
            n.hooks.falhou(lugar, p, agora);
            log_debug!("worktimer: não religou os hooks no {}: {}", nome_do_lugar(lugar), problema_no_log(p));
            true
        }
        Err(NaoReligou::Depois(e)) => {
            // com recuo, e na 3ª seguida vira "falhou" (revisão M1)
            n.hooks.adiou(lugar, agora);
            log_debug!("worktimer: religar os hooks no {} fica para depois: {e}", nome_do_lugar(lugar));
            antes != n.hooks.fora(true)
        }
    }
}

/// O "Religar" de um lugar pelo clique da pessoa: a escrita (fora da trava), e, dando certo, o
/// vigia sem a briga e a última vez.
fn religar_pelo_clique(app: &AppHandle, estado: &Estado, lugar: &str) -> Result<(), String> {
    let cfg = trava(estado).banco.config_app().map_err(texto)?;
    let r = if lugar == LUGAR_WINDOWS {
        if !cfg.hooks_windows_ligados {
            return Err(tfa("erro.hooks_desligados", &[&nome_do_lugar(lugar)]));
        }
        // como o "Ligar": a cópia do hook antes (o perfil de teste não copia)
        if let Err(e) = crate::comandos::copiar_hook() {
            if !fila::caminhos::hook_exe().is_file() {
                return Err(e);
            }
        }
        let caminho = crate::comandos::caminho_settings()?;
        nucleo::religar::religar_se_igual(&caminho, &crate::comandos::comando_hook(), false, None).map(|_| ())
    } else {
        if crate::perfil::e_teste() {
            return Err(ta("erro.so_perfil_normal").into());
        }
        crate::wsl_app::religar_distro(&crate::wsl_real::WslReal, lugar, &cfg.wsl_distros, false, None).map(|_| ())
    };
    match r {
        Ok(()) => {
            let agora = agora_ms();
            let mut n = trava(estado);
            n.hooks.religou(lugar, agora, false);
            n.wsl_sem_hooks.remove(lugar);
            guardar_ultima(&n, lugar, agora);
            log_debug!("worktimer: hooks religados pelo clique no {}", nome_do_lugar(lugar));
        }
        Err(NaoReligou::Problema(p)) => return Err(erro_do_problema(p, lugar)),
        Err(NaoReligou::Depois(e)) => return Err(e),
    }
    crate::laco::avisar(app);
    Ok(())
}

/// "Religar" (o botão do aviso no dock, spec 036): religa agora no `lugar` (`"windows"` ou uma
/// distro da lista, rodando; nunca liga uma distro parada), com a cópia de sempre, e tira a briga
/// dali.
#[tauri::command(rename_all = "snake_case")]
pub async fn hooks_religar(app: AppHandle, lugar: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let estado = tauri::Manager::state::<Estado>(&app);
        religar_pelo_clique(&app, &estado, &lugar)
    })
    .await
    .map_err(texto)?
}

/// "Religar sempre sozinho": liga a opção "Religar os hooks sozinho" (Ajustes → Claude Code) e
/// religa agora no `lugar`.
#[tauri::command(rename_all = "snake_case")]
pub async fn hooks_religar_sempre(app: AppHandle, estado: State<'_, Estado>, lugar: String) -> Result<(), String> {
    trava(&estado).guardar_dock(|c| c.religar_hooks = true)?;
    crate::laco::avisar(&app);
    hooks_religar(app, lugar).await
}

#[cfg(test)]
mod testes {
    use super::*;
    use chrono::NaiveDate;
    use nucleo::banco::Banco;
    use nucleo::tempo::ms_local;
    use std::sync::Mutex;

    const CMD: &str = "\"C:/u/.worktimer/bin/work-timer-hook.exe\"";
    const KIT: &str = "{\"hooks\": {\"Stop\": [{\"hooks\": [{\"type\": \"command\", \"command\": \"node kit.mjs\"}]}]}}\n";

    fn estado() -> Estado {
        let dia = NaiveDate::from_ymd_opt(2026, 12, 14).unwrap();
        Mutex::new(Nucleo::abrir(Banco::abrir_memoria().unwrap(), ms_local(2026, 12, 14, 9, 0, -180), -180, dia).unwrap())
    }

    /// Spec 036, no Windows (com um `settings.json` temporário): quem ligou antes desta versão
    /// passa a valer; o kit tira os hooks; sem a opção, a tela pergunta e nada é gravado; com ela,
    /// religa depois dos 3 s parado, os hooks do kit ficam, e a tela leva o religado e a última vez.
    #[test]
    fn o_windows_religa_sozinho_so_com_a_opcao_e_depois_dos_3_s() {
        let d = tempfile::tempdir().unwrap();
        let s = d.path().join("settings.json");
        let e = estado();
        let mut olhador = Olhador::default();
        let t = ms_local(2026, 12, 14, 10, 0, -180);
        let copias = std::cell::Cell::new(0);
        let copiar = || copias.set(copias.get() + 1);
        // nunca ligado aqui: os hooks fora não valem nada
        std::fs::write(&s, KIT).unwrap();
        marcar_windows_ja_ligado(&e, &s, CMD);
        assert!(!passo_windows(&e, &mut olhador, &s, CMD, t, copiar));
        assert!(!passo_windows(&e, &mut olhador, &s, CMD, t + 4_000, copiar));
        assert!(trava(&e).snapshot(t).unwrap().hooks_fora.is_empty());
        // ligado no Windows (antes desta versão), e o app abre: o Windows passa a valer
        nucleo::hooks_claude::instalar(&s, CMD).unwrap();
        passo_windows(&e, &mut olhador, &s, CMD, t + 5_000, copiar);
        assert!(!trava(&e).banco.config_app().unwrap().hooks_windows_ligados, "só ao abrir");
        marcar_windows_ja_ligado(&e, &s, CMD);
        assert!(trava(&e).banco.config_app().unwrap().hooks_windows_ligados);
        // o kit regravou sem os nossos: sem a opção, a tela pergunta (com o arquivo parado 3 s) e
        // nada é gravado
        std::fs::write(&s, KIT).unwrap();
        assert!(!passo_windows(&e, &mut olhador, &s, CMD, t + 10_000, copiar));
        assert!(passo_windows(&e, &mut olhador, &s, CMD, t + 15_000, copiar));
        assert!(!passo_windows(&e, &mut olhador, &s, CMD, t + 60_000, copiar));
        let snap = trava(&e).snapshot(t + 60_000).unwrap();
        assert_eq!(snap.hooks_fora.len(), 1);
        assert_eq!((snap.hooks_fora[0].lugar.as_str(), snap.hooks_fora[0].desde, snap.hooks_fora[0].religa_sozinho), ("windows", t + 10_000, false));
        assert_eq!(std::fs::read_to_string(&s).unwrap(), KIT);
        assert_eq!(copias.get(), 0);
        // com a opção: espera os 3 s parado e religa
        trava(&e).guardar_dock(|c| c.religar_hooks = true).unwrap();
        std::fs::write(&s, KIT.replace("kit", "kit2")).unwrap();
        // o arquivo mudou de novo: os 3 s recomeçam (a tela fica igual: a mesma saída)
        assert!(!passo_windows(&e, &mut olhador, &s, CMD, t + 61_000, copiar));
        assert!(trava(&e).snapshot(t + 61_000).unwrap().hooks_fora[0].religa_sozinho);
        assert!(!passo_windows(&e, &mut olhador, &s, CMD, t + 63_000, copiar));
        assert_eq!(copias.get(), 0);
        assert!(passo_windows(&e, &mut olhador, &s, CMD, t + 64_000, copiar));
        assert_eq!(copias.get(), 1, "a cópia do hook antes");
        let texto = std::fs::read_to_string(&s).unwrap();
        assert!(texto.contains("node kit2.mjs"));
        assert_eq!(nucleo::hooks_claude::estado(&s, CMD), EstadoHooks::Ligado);
        let snap = trava(&e).snapshot(t + 65_000).unwrap();
        assert!(snap.hooks_fora.is_empty());
        assert_eq!(snap.hooks_religados, [nucleo::religar::HookReligado { lugar: "windows".into(), em: t + 64_000 }]);
        assert_eq!((snap.config.hooks_religados_em, snap.config.hooks_religados_onde.as_deref()), (Some(t + 64_000), Some("windows")));
        // a página manda a config dela (velha): a última vez e o Windows ligado ficam
        let mut velha = snap.config.clone();
        velha.hooks_religados_em = None;
        velha.hooks_windows_ligados = false;
        trava(&e).salvar_config(&velha, &d.path().join("hook.json"), t + 65_000).unwrap();
        let c = trava(&e).banco.config_app().unwrap();
        assert_eq!((c.hooks_religados_em, c.hooks_windows_ligados), (Some(t + 64_000), true));
        // o religado some da tela depois de 2 min
        assert!(trava(&e).snapshot(t + 64_000 + nucleo::religar::RELIGADOS_NA_TELA_MS).unwrap().hooks_religados.is_empty());
        // o "Remover" dos Ajustes (o de verdade, num arquivo temporário): a marca sai, os hooks
        // saem, os do kit ficam, e o religar sozinho não põe de volta
        crate::comandos::remover_hooks_do_windows(&e, &s).unwrap();
        assert!(!trava(&e).banco.config_app().unwrap().hooks_windows_ligados);
        assert_eq!(nucleo::hooks_claude::estado(&s, CMD), EstadoHooks::Desligado);
        let sem = std::fs::read_to_string(&s).unwrap();
        assert!(sem.contains("node kit2.mjs"));
        for dt in [70_000, 75_000, 80_000, 90_000] {
            assert!(!passo_windows(&e, &mut olhador, &s, CMD, t + dt, copiar));
        }
        assert_eq!(std::fs::read_to_string(&s).unwrap(), sem);
        assert!(trava(&e).snapshot(t + 90_000).unwrap().hooks_fora.is_empty());
        // e o app que abre de novo também não (os hooks não estão lá)
        marcar_windows_ja_ligado(&e, &s, CMD);
        assert!(!trava(&e).banco.config_app().unwrap().hooks_windows_ligados);
    }

    /// Revisão M1: o religar sozinho que fica "para depois" recua, e na 3ª vez a tela diz que
    /// falhou.
    /// Decisão 15, no Windows (com um `settings.json` temporário): os hooks do Chronn de outra
    /// pasta, com a opção ligada, não são reescritos sozinhos; a tela avisa que são de outra
    /// versão. O kit tirando todos, eles voltam sozinhos.
    #[test]
    fn os_hooks_de_outra_versao_no_windows_so_mudam_pelo_clique() {
        let d = tempfile::tempdir().unwrap();
        let s = d.path().join("settings.json");
        let e = estado();
        let mut olhador = Olhador::default();
        let t = ms_local(2026, 12, 14, 10, 0, -180);
        let copias = std::cell::Cell::new(0);
        let copiar = || copias.set(copias.get() + 1);
        trava(&e).guardar_dock(|c| {
            c.hooks_windows_ligados = true;
            c.religar_hooks = true;
        })
        .unwrap();
        nucleo::hooks_claude::instalar(&s, "\"D:/outra/work-timer-hook.exe\"").unwrap();
        let antes = std::fs::read_to_string(&s).unwrap();
        assert_eq!(nucleo::hooks_claude::estado(&s, CMD), EstadoHooks::Antigo);
        // a tela fica sabendo com o arquivo parado 3 s (o `true`), e nada é gravado
        let telas: Vec<bool> = [0, 3_000, 10_000, 60_000].iter().map(|dt| passo_windows(&e, &mut olhador, &s, CMD, t + dt, copiar)).collect();
        assert_eq!(telas, [false, true, false, false]);
        assert_eq!(std::fs::read_to_string(&s).unwrap(), antes, "nada gravado");
        assert_eq!(copias.get(), 0);
        let snap = trava(&e).snapshot(t + 60_000).unwrap();
        assert_eq!(snap.hooks_fora.len(), 1);
        let f = &snap.hooks_fora[0];
        assert_eq!((f.lugar.as_str(), f.religa_sozinho, f.antigos, f.problema), ("windows", false, true, None));
        // o kit tirou todos: voltam sozinhos depois dos 3 s parado
        std::fs::write(&s, KIT).unwrap();
        passo_windows(&e, &mut olhador, &s, CMD, t + 61_000, copiar);
        assert_eq!(copias.get(), 0, "espera os 3 s");
        assert!(trava(&e).snapshot(t + 61_000).unwrap().hooks_fora[0].religa_sozinho);
        assert!(passo_windows(&e, &mut olhador, &s, CMD, t + 64_000, copiar));
        assert_eq!(copias.get(), 1);
        assert_eq!(nucleo::hooks_claude::estado(&s, CMD), EstadoHooks::Ligado);
    }

    #[test]
    fn o_para_depois_repetido_vira_falhou_na_tela() {
        let e = estado();
        let t = ms_local(2026, 12, 14, 10, 0, -180);
        let o = nucleo::religar::Olhada {
            assinatura: Some(nucleo::religar::Assinatura { tamanho: 10, modificado: None }),
            estado: EstadoHooks::Desligado,
            problema: None,
        };
        {
            let mut n = trava(&e);
            n.hooks.ver("Ubuntu", &o, t, true, true);
            assert!(n.hooks.ver("Ubuntu", &o, t + 3_000, true, true));
        }
        let depois = || Err(NaoReligou::Depois("o WSL não respondeu".into()));
        assert!(!contar_religar_sozinho(&e, "Ubuntu", depois(), t + 3_000), "a tela segue igual");
        assert!(!trava(&e).hooks.ver("Ubuntu", &o, t + 6_000, true, true), "não a cada 3 s");
        assert!(trava(&e).hooks.ver("Ubuntu", &o, t + 33_000, true, true));
        assert!(!contar_religar_sozinho(&e, "Ubuntu", depois(), t + 33_000));
        assert!(trava(&e).hooks.ver("Ubuntu", &o, t + 153_000, true, true));
        assert!(contar_religar_sozinho(&e, "Ubuntu", depois(), t + 153_000), "falhou: a tela fica sabendo");
        assert_eq!(trava(&e).hooks.fora(true)[0].problema, Some(ProblemaHooks::Falhou));
    }
}
