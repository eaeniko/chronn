// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! Atualizar pelo app (rodada 25), com o `tauri-plugin-updater`: ele lê o `latest.json` da última
//! release (o endpoint e a chave pública ficam no `tauri.conf.json`), baixa o instalador, confere
//! a assinatura e roda o instalador no modo passivo, que reabre o app no fim. É a única consulta
//! à internet do app.
//!
//! As regras sem rede (quando a busca automática roda, o rótulo da versão) ficam em
//! `nucleo::atualizacao`.
//!
//! Spec 008: a busca e o download têm prazo, a busca automática também roda com o app aberto (o
//! laço confere a regra das 24 h de hora em hora), uma busca de cada vez, e o tique é gravado
//! antes de o plugin sair para o instalador.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use nucleo::idioma::{ta, tfa};
use nucleo::tempo::Ms;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_updater::{Update, Updater, UpdaterExt};

use crate::estado_app::{self, Estado};

/// O prazo da busca (spec 008): uma rede que aceita a conexão e não responde deixava o
/// "Procurando…" para sempre. O prazo vencido é falta de conexão (`e_de_rede`).
pub const PRAZO_BUSCA: Duration = Duration::from_secs(20);
/// O prazo do download do instalador, do começo ao fim (spec 008).
pub const PRAZO_DOWNLOAD: Duration = Duration::from_secs(5 * 60);

/// Uma busca de cada vez (spec 008): a automática (ao abrir e pelo laço) e a do botão.
static UMA_BUSCA: tauri::async_runtime::Mutex<()> = tauri::async_runtime::Mutex::const_new(());

/// A vez da busca automática: com outra rodando, ela pula (nunca duas ao mesmo tempo).
fn vez_da_automatica() -> Option<impl Send> {
    UMA_BUSCA.try_lock().ok()
}

/// A vez da busca do botão ("Verificar atualizações", e a do "Atualizar" sem nada achado): espera
/// a que está rodando acabar (no máximo o prazo dela) e busca em seguida, com a resposta de agora.
async fn vez_do_botao() -> impl Send {
    UMA_BUSCA.lock().await
}

/// O atualizador do plugin com o prazo da busca e o `antes_de_instalar` (o `on_before_exit`, que o
/// `Update` achado leva junto). Sempre por aqui: o atalho do plugin não tem prazo.
fn atualizador(app: &AppHandle) -> Result<Updater, tauri_plugin_updater::Error> {
    let fim = app.clone();
    app.updater_builder().timeout(PRAZO_BUSCA).on_before_exit(move || antes_de_instalar(&fim)).build()
}

/// Antes de o plugin rodar o instalador e sair (`std::process::exit(0)`, sem passar pelo "Sair" do
/// app): o que o "Sair" faz (o lugar da janela principal) e o tique gravado com o agora, para o que
/// estava rodando não cair na regra de "app fechado" na volta.
fn antes_de_instalar(app: &AppHandle) {
    crate::janelas::guardar_lugar_principal(app);
    if let Some(e) = app.try_state::<Estado>() {
        gravar_antes_de_instalar(&e, estado_app::agora_ms());
    }
}

/// O tique gravado com `agora` (`Nucleo::gravar_tique`); com erro, só o log (o instalador segue).
pub(crate) fn gravar_antes_de_instalar(estado: &Estado, agora: Ms) {
    let mut n = estado_app::trava(estado);
    // antes, o que ficou esperando o banco (A21): só existe em memória
    if let Err(e) = n.gravar_ao_sair(agora) {
        crate::avisos::problema(&format!("atualização: não gravei o tique antes de instalar: {e}"));
    }
}

/// A versão nova à vista: o ícone no cabeçalho e o diálogo de atualizar.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Novidade {
    pub versao: String,
    pub notas: String,
}

/// O que a última busca achou (a atualização inteira, para instalar sem buscar de novo).
#[derive(Default)]
pub struct Atualizacao {
    pub achada: Option<Update>,
}

pub type EstadoAtualizacao = Mutex<Atualizacao>;

/// Evento com a `Option<Novidade>` depois de cada busca: o ícone aparece ou some.
pub const EVENTO: &str = "atualizacao";
/// Evento do download: `{ baixado, total }` em bytes (`total` nulo se o servidor não diz).
pub const EVENTO_PROGRESSO: &str = "atualizacao-progresso";

#[derive(Clone, Serialize)]
struct Progresso {
    baixado: u64,
    total: Option<u64>,
}

fn novidade(u: &Update) -> Novidade {
    Novidade { versao: u.version.clone(), notas: u.body.clone().unwrap_or_default() }
}

fn trava(app: &AppHandle) -> std::sync::MutexGuard<'_, Atualizacao> {
    app.state::<EstadoAtualizacao>().inner().lock().unwrap_or_else(|p| p.into_inner())
}

/// O erro do plugin é de rede (sem internet, servidor fora)? A frase do `reqwest` é técnica e em
/// inglês: na tela vai só "sem internet?", e o detalhe fica no log.
fn e_de_rede(e: &tauri_plugin_updater::Error) -> bool {
    use tauri_plugin_updater::Error as E;
    matches!(e, E::Reqwest(_) | E::Network(_))
}

/// O erro da busca numa frase para a tela (revisão da rodada 25: a rede numa frase curta).
fn erro_ao_procurar(e: &tauri_plugin_updater::Error) -> String {
    log_debug!("worktimer: atualização: a busca falhou: {e}");
    if e_de_rede(e) {
        ta("erro.atualizar_procurar_rede").into()
    } else {
        tfa("erro.atualizar_procurar", &[&e.to_string()])
    }
}

/// O erro do download e da instalação numa frase para a tela: a assinatura que não confere à
/// parte (também a versão assinada que não é a anunciada), porque ali nada foi instalado e a
/// pessoa precisa saber que não é falta de internet; a rede numa frase curta.
fn erro_ao_instalar(e: &tauri_plugin_updater::Error) -> String {
    use tauri_plugin_updater::Error as E;
    log_debug!("worktimer: atualização: a instalação falhou: {e}");
    match e {
        E::Minisign(_) | E::Base64(_) | E::SignatureUtf8(_) | E::SignedVersionMismatch { .. } | E::MissingSignedVersion => {
            ta("erro.atualizar_assinatura").into()
        }
        e if e_de_rede(e) => ta("erro.atualizar_baixar_rede").into(),
        outro => tfa("erro.atualizar_baixar", &[&outro.to_string()]),
    }
}

/// Grava o horário da busca que deu certo (a regra das 24 h conta dele) e avisa as janelas, que
/// mostram a data nos Ajustes.
fn marcar_busca(app: &AppHandle) {
    if let Some(e) = app.try_state::<Estado>() {
        let agora = estado_app::agora_ms();
        if let Err(err) = estado_app::trava(&e).guardar_dock(|c| c.atualizacao_ultima = Some(agora)) {
            log_debug!("worktimer: atualização: não gravei a hora da busca: {err}");
        }
    }
    crate::laco::avisar(app);
}

/// O GitHub respondeu, mas sem `latest.json` (404): a última release não tem o arquivo, por
/// exemplo uma de antes do atualizador. O plugin chama isso de `ReleaseNotFound`. Para a pessoa,
/// é "não há versão nova", e não falta de internet (a falha de conexão vem como `Reqwest`).
fn sem_versao_publicada(e: &tauri_plugin_updater::Error) -> bool {
    matches!(e, tauri_plugin_updater::Error::ReleaseNotFound)
}

/// Busca agora (o botão), na vez dela (`vez_do_botao`).
async fn procurar_agora(app: &AppHandle) -> Result<Option<Novidade>, String> {
    let _vez = vez_do_botao().await;
    buscar(app).await
}

/// A busca, com a vez já tomada e o prazo (`atualizador`). Achou ou não, guarda o resultado e
/// avisa as janelas pelo `EVENTO`.
async fn buscar(app: &AppHandle) -> Result<Option<Novidade>, String> {
    let updater = atualizador(app).map_err(|e| erro_ao_procurar(&e))?;
    let achada = match updater.check().await {
        Ok(a) => a,
        Err(e) if sem_versao_publicada(&e) => {
            log_debug!("worktimer: atualização: a última release não tem latest.json; nada novo");
            None
        }
        Err(e) => return Err(erro_ao_procurar(&e)),
    };
    let n = achada.as_ref().map(novidade);
    trava(app).achada = achada;
    marcar_busca(app);
    let _ = app.emit(EVENTO, &n);
    Ok(n)
}

/// A atualização já achada nesta abertura (o ícone, ao abrir ou recarregar uma janela).
#[tauri::command(rename_all = "snake_case")]
pub fn atualizacao_estado(app: AppHandle) -> Option<Novidade> {
    trava(&app).achada.as_ref().map(novidade)
}

/// "Verificar atualizações" (Ajustes → Sobre). O erro chega à tela ("Não foi possível
/// verificar").
#[tauri::command(rename_all = "snake_case")]
pub async fn atualizacao_procurar(app: AppHandle) -> Result<Option<Novidade>, String> {
    procurar_agora(&app).await
}

/// "Atualizar e reiniciar": baixa (com o progresso no `EVENTO_PROGRESSO`), confere a assinatura e
/// instala. No Windows, o plugin roda o instalador no modo passivo (`/P /UPDATE /R`) e encerra o
/// app; o instalador reabre o app no fim. Fora do Windows, o app reinicia aqui. Com erro, nada
/// muda e o app segue como está.
///
/// No perfil de teste, não instala (revisão da rodada 25): o exe é o mesmo do uso, então a
/// instalação de verdade mudaria, e o app reabriria no perfil de teste. A página nem oferece.
#[tauri::command(rename_all = "snake_case")]
pub async fn atualizacao_instalar(app: AppHandle) -> Result<(), String> {
    if crate::perfil::e_teste() {
        return Err(ta("erro.atualizar_teste").into());
    }
    let achada = trava(&app).achada.clone();
    let mut update = match achada {
        Some(u) => u,
        None => {
            procurar_agora(&app).await?;
            trava(&app).achada.clone().ok_or_else(|| ta("erro.atualizar_nenhuma").to_string())?
        }
    };
    // o prazo do download (spec 008): o `Update` nasce sem nenhum (o do builder vale só para a busca)
    update.timeout = Some(PRAZO_DOWNLOAD);
    // o total baixado, para o aviso do fim: sem o tamanho total (o servidor não disse), o fim do
    // download vai como `total = baixado`, e o diálogo passa a "Instalando…"
    let baixado = Arc::new(AtomicU64::new(0));
    let (janelas, contado) = (app.clone(), baixado.clone());
    let (fim, ate_aqui) = (app.clone(), baixado.clone());
    update
        .download_and_install(
            move |n, total| {
                let baixado = contado.fetch_add(n as u64, Ordering::Relaxed) + n as u64;
                let _ = janelas.emit(EVENTO_PROGRESSO, Progresso { baixado, total });
            },
            move || {
                let baixado = ate_aqui.load(Ordering::Relaxed);
                let _ = fim.emit(EVENTO_PROGRESSO, Progresso { baixado, total: Some(baixado) });
            },
        )
        .await
        .map_err(|e| erro_ao_instalar(&e))?;
    app.restart()
}

/// A config que a busca automática lê: a do banco de verdade, ou nada (revisão final da spec 008,
/// M1). Com o núcleo sem banco (`quebrado`), o banco em memória daria a config padrão, com a busca
/// ligada, e o app iria à internet mesmo com a opção desligada. A contagem (spec 037) relê por aqui.
pub(crate) fn config_para_buscar(estado: &Estado) -> Option<nucleo::config::ConfigApp> {
    let n = estado_app::trava(estado);
    n.checar_banco().ok()?;
    n.banco.config_app().ok()
}

/// A busca automática, se a regra das 24 h deixar (ligada, fora do perfil de teste): ao abrir o
/// app e, com ele aberto, de hora em hora pelo laço (spec 008). Sem a config do banco
/// (`config_para_buscar`), não busca. Roda em segundo plano; com outra busca rodando, pula. Falha
/// de rede é silenciosa (só não aparece o ícone).
pub fn buscar_se_devida(app: &AppHandle) {
    let Some(cfg) = app.try_state::<Estado>().and_then(|e| config_para_buscar(&e)) else {
        return;
    };
    let devida = nucleo::atualizacao::busca_automatica_devida(
        cfg.atualizar_auto,
        cfg.atualizacao_ultima,
        estado_app::agora_ms(),
        crate::perfil::e_teste(),
    );
    if !devida {
        return;
    }
    // a contagem anônima (spec 037), numa tarefa à parte: a busca não espera por ela
    crate::contagem::contar_se_devida(app, &cfg);
    let Some(vez) = vez_da_automatica() else {
        log_debug!("worktimer: busca automática de atualização: outra busca rodando; fica para a próxima");
        return;
    };
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let _vez = vez;
        if let Err(e) = buscar(&app).await {
            log_debug!("worktimer: busca automática de atualização: {e}");
        }
    });
}

#[cfg(test)]
mod testes {
    use super::*;
    use tauri_plugin_updater::Error as E;

    /// Revisão da rodada 25: a versão assinada que não confere é erro de assinatura (nada foi
    /// instalado), e a rede vira uma frase curta, sem o texto técnico do `reqwest`.
    #[test]
    fn erros_do_atualizador_na_tela() {
        let assinatura = ta("erro.atualizar_assinatura");
        assert_eq!(erro_ao_instalar(&E::MissingSignedVersion), assinatura);
        assert_eq!(
            erro_ao_instalar(&E::SignedVersionMismatch { signed: "0.4.0".into(), announced: "9.9.9".into() }),
            assinatura
        );
        assert_eq!(erro_ao_instalar(&E::Network("error sending request for url (…)".into())), ta("erro.atualizar_baixar_rede"));
        assert_eq!(erro_ao_procurar(&E::Network("error sending request".into())), ta("erro.atualizar_procurar_rede"));
        // o resto leva o detalhe
        // a release sem latest.json (404) é "nada novo"; a falha de conexão continua erro
        assert!(sem_versao_publicada(&E::ReleaseNotFound));
        assert!(!sem_versao_publicada(&E::Network("error sending request".into())));
        let outro = erro_ao_instalar(&E::ReleaseNotFound);
        assert!(outro.contains(&E::ReleaseNotFound.to_string()), "{outro}");
        // nenhuma frase começa com "não": o diálogo diz "Não foi possível atualizar: …"
        for chave in ["erro.atualizar_procurar", "erro.atualizar_procurar_rede", "erro.atualizar_baixar", "erro.atualizar_baixar_rede", "erro.atualizar_assinatura", "erro.atualizar_teste"] {
            for idioma in [nucleo::idioma::Idioma::Pt, nucleo::idioma::Idioma::En] {
                let texto = nucleo::idioma::t(idioma, chave).to_lowercase();
                assert!(!texto.starts_with("não") && !texto.starts_with("couldn"), "{chave}: {texto}");
            }
        }
    }

    /// Spec 008 (US 008.3): o atualizador com prazo (20 s na busca, 5 min no download) e o
    /// `on_before_exit`, sempre pelo builder (o atalho do plugin não tem prazo).
    #[test]
    fn o_atualizador_tem_prazo_e_grava_antes_de_sair() {
        assert_eq!(PRAZO_BUSCA, Duration::from_secs(20));
        assert_eq!(PRAZO_DOWNLOAD, Duration::from_secs(5 * 60));
        use crate::testes::junto;
        let f = junto(include_str!("atualizar.rs"));
        let codigo = &f[..f.find("#[cfg(test)]").unwrap()];
        assert!(!codigo.contains(".updater()"), "sem o atalho sem prazo");
        assert_eq!(codigo.matches(".updater_builder()").count(), 1);
        assert!(codigo.contains(".updater_builder().timeout(PRAZO_BUSCA).on_before_exit("));
        // o `Update` nasce sem prazo (o do builder vale só para a busca): o do download, à parte
        assert!(codigo.contains(&junto("update.timeout = Some(PRAZO_DOWNLOAD);")));
        // a busca automática ao abrir e, pelo laço, de hora em hora
        assert!(junto(include_str!("main.rs")).contains(&junto("atualizar::buscar_se_devida(app.handle());")));
        let laco = junto(include_str!("laco.rs"));
        assert!(laco.contains(&junto("if nucleo::atualizacao::hora_de_conferir(atualizacao_conferida, agora) {")));
        assert!(laco.contains(&junto("crate::atualizar::buscar_se_devida(&app)")));
    }

    /// Spec 008 (US 008.3): o prazo vencido (o `reqwest` que desiste) cai na frase de falta de
    /// conexão, como a rede fora. Um servidor local que aceita a conexão e nunca responde.
    ///
    /// O teste cobre o `reqwest` e o `e_de_rede`; quem embrulha o prazo vencido em `Error::Reqwest`
    /// é o plugin. No `tauri-plugin-updater` 2.14.1: na busca, `updater.rs:649`
    /// (`last_error = Some(err.into())`); no download, `updater.rs:866` (o `.send().await?`) e
    /// `:885` (o `chunk?`), pelo `Reqwest(#[from] reqwest::Error)` de `error.rs:43`. Ao atualizar o
    /// plugin, conferir que o prazo vencido ainda chega assim.
    #[test]
    fn o_prazo_vencido_e_falta_de_conexao() {
        // como o plugin faz antes da busca
        let _ = rustls::crypto::ring::default_provider().install_default();
        let servidor = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/latest.json", servidor.local_addr().unwrap());
        let erro = tauri::async_runtime::block_on(async move {
            let cliente = reqwest::Client::builder().timeout(Duration::from_millis(200)).no_proxy().build().unwrap();
            cliente.get(url).send().await.unwrap_err()
        });
        assert!(erro.is_timeout(), "{erro}");
        let e = E::Reqwest(erro);
        assert!(e_de_rede(&e));
        assert_eq!(erro_ao_procurar(&e), ta("erro.atualizar_procurar_rede"));
        assert_eq!(erro_ao_instalar(&e), ta("erro.atualizar_baixar_rede"));
        drop(servidor);
    }

    /// Spec 008 (US 008.3): nunca duas buscas ao mesmo tempo. Com uma rodando, a automática pula; a
    /// do botão espera a outra acabar (no máximo o prazo dela) e busca em seguida.
    #[test]
    fn uma_busca_de_cada_vez() {
        let vez = vez_da_automatica().expect("ninguém buscando");
        assert!(vez_da_automatica().is_none(), "a automática pula");
        let (tx, rx) = std::sync::mpsc::channel();
        let botao = std::thread::spawn(move || {
            tauri::async_runtime::block_on(async {
                let _vez = vez_do_botao().await;
                tx.send(()).unwrap();
            })
        });
        assert!(rx.recv_timeout(Duration::from_millis(200)).is_err(), "o botão espera");
        drop(vez);
        rx.recv_timeout(Duration::from_secs(5)).expect("a vez do botão chegou");
        botao.join().unwrap();
        assert!(vez_da_automatica().is_some(), "livre de novo");
    }

    /// Spec 008 (revisão final, M1): a busca automática só lê a escolha do banco de verdade. Com o
    /// núcleo sem banco (`quebrado`, depois de uma troca de banco que falhou), o banco em memória
    /// daria a config padrão, com a busca ligada: não busca. A opção desligada também não busca.
    #[test]
    fn a_busca_automatica_so_com_o_banco_respondendo() {
        use nucleo::banco::Banco;
        const F: i32 = -180;
        let agora = nucleo::tempo::ms_local(2026, 12, 15, 9, 0, F);
        let dia = chrono::NaiveDate::from_ymd_opt(2026, 12, 15).unwrap();
        let e: Estado = Mutex::new(estado_app::Nucleo::abrir(Banco::abrir_memoria().unwrap(), agora, F, dia).unwrap());
        // o banco respondendo: a escolha dele (ligada, o padrão; depois desligada)
        assert!(config_para_buscar(&e).expect("o banco responde").atualizar_auto);
        {
            let n = estado_app::trava(&e);
            let c = n.banco.config_app().unwrap();
            n.banco.salvar_config_app(&nucleo::config::ConfigApp { atualizar_auto: false, ..c }).unwrap();
        }
        assert!(!config_para_buscar(&e).unwrap().atualizar_auto);
        // sem banco: nada (antes, a config padrão, com a busca ligada)
        estado_app::trava(&e).quebrado = Some("o banco não abriu".into());
        assert!(config_para_buscar(&e).is_none());
    }

    /// Spec 008 (US 008.3): antes de o plugin sair para o instalador, o tique é gravado com o agora:
    /// o timer rodando não cai na regra de "app fechado" na volta.
    #[test]
    fn o_tique_gravado_antes_de_instalar() {
        use nucleo::banco::Banco;
        const F: i32 = -180;
        let h = |hh, mm| nucleo::tempo::ms_local(2026, 12, 15, hh, mm, F);
        let dia = chrono::NaiveDate::from_ymd_opt(2026, 12, 15).unwrap();
        let e: Estado = Mutex::new(estado_app::Nucleo::abrir(Banco::abrir_memoria().unwrap(), h(9, 0), F, dia).unwrap());
        {
            let mut n = estado_app::trava(&e);
            let t = n.banco.criar_timer(None, "Projeto A", "#a00").unwrap();
            let mud = n.motor.play(t, h(9, 0));
            n.aplicar(&mud).unwrap();
            n.gravar_tique(h(9, 0)).unwrap();
        }
        // o último ciclo do laço foi às 9:00; a instalação sai 4 s depois
        gravar_antes_de_instalar(&e, h(9, 0) + 4_000);
        assert_eq!(estado_app::trava(&e).banco.valor("ultimo_tique").unwrap(), Some((h(9, 0) + 4_000).to_string()));
    }
}
