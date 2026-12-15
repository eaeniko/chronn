// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! O app que não abre (spec 008, US 008.2). Antes, o erro da abertura virava pânico: o app fechava
//! calado (o release não tem console) e sem nada no `avisos.log`. Agora o erro vai para o log e
//! para uma caixa do Windows, e o app sai com 1.
//!
//! Os dados (a pasta ou o banco) dão a caixa com Sim e Não, com o motivo numa frase simples; o
//! resto, a caixa só com OK. Um pânico na partida (o que o Tauri faz antes e durante o setup, como
//! criar as janelas do `tauri.conf.json`) também dá a caixa só com OK, pelo gancho de pânico que só
//! vale até o setup acabar.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use nucleo::idioma::{t, tf, Idioma};
use nucleo::rusqlite;

use crate::{avisar_no_log, estado_app, APP_NOME};

/// Por que os dados não abriram: uma frase simples na caixa, quando o erro se reconhece.
#[derive(Clone, Debug, PartialEq)]
pub enum Motivo {
    /// Aberto em outro programa: o SQLite ocupado, ou o arquivo preso no Windows.
    Travado,
    /// Não é um banco, ou o banco está corrompido.
    Estragado,
    DiscoCheio,
    SemPermissao,
    /// O resto, com o texto do erro.
    Outro(String),
}

/// O erro dos dados (a pasta ou o banco): o motivo para a caixa e o erro inteiro para o log.
#[derive(Debug)]
pub struct ErroDosDados {
    pub motivo: Motivo,
    pub erro: String,
}

/// O erro ao abrir o app: os dados (a caixa com Sim e Não) ou o resto (a caixa só com OK).
#[derive(Debug)]
pub enum ErroAoAbrir {
    Dados(ErroDosDados),
    Outro(String),
}

/// Abre o banco e reabre o núcleo. O erro do `Banco::abrir` ganha o motivo pelo código do SQLite,
/// antes de virar texto; o do `Nucleo::abrir` já chega em texto (`motivo_do_nucleo`).
pub fn abrir_os_dados(
    caminho: &Path,
    agora: nucleo::tempo::Ms,
    fuso_min: i32,
    dia: chrono::NaiveDate,
) -> Result<estado_app::Nucleo, ErroDosDados> {
    let banco = nucleo::banco::Banco::abrir(caminho)
        .map_err(|e| ErroDosDados { motivo: motivo_do_banco(&e, caminho), erro: e.to_string() })?;
    estado_app::Nucleo::abrir(banco, agora, fuso_min, dia).map_err(|erro| ErroDosDados { motivo: motivo_do_nucleo(&erro, caminho), erro })
}

/// O erro do Windows de um arquivo preso por outro programa (aberto sem compartilhar, ou com um
/// trecho travado).
fn preso_por_outro(e: &std::io::Error) -> bool {
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::{ERROR_LOCK_VIOLATION, ERROR_SHARING_VIOLATION};
        [ERROR_SHARING_VIOLATION, ERROR_LOCK_VIOLATION].iter().any(|c| e.raw_os_error() == Some(c.0 as i32))
    }
    #[cfg(not(windows))]
    {
        let _ = e;
        false
    }
}

/// O motivo de um erro do sistema de arquivos (a pasta dos dados, ou o arquivo do banco).
pub fn motivo_de_io(e: &std::io::Error) -> Motivo {
    use std::io::ErrorKind as K;
    if preso_por_outro(e) {
        return Motivo::Travado;
    }
    match e.kind() {
        K::PermissionDenied | K::ReadOnlyFilesystem => Motivo::SemPermissao,
        K::StorageFull => Motivo::DiscoCheio,
        _ => Motivo::Outro(e.to_string()),
    }
}

/// O motivo de um erro do SQLite, pelo código. O "não abre" (`CannotOpen`) também é o arquivo preso
/// por outro programa no Windows (o SQLite não diz qual): confere abrindo o arquivo de novo.
fn motivo_do_banco(e: &rusqlite::Error, caminho: &Path) -> Motivo {
    use rusqlite::ErrorCode as C;
    match e.sqlite_error_code() {
        Some(C::DatabaseBusy | C::DatabaseLocked) => Motivo::Travado,
        Some(C::DatabaseCorrupt | C::NotADatabase) => Motivo::Estragado,
        Some(C::DiskFull) => Motivo::DiscoCheio,
        Some(C::CannotOpen) => match std::fs::OpenOptions::new().read(true).write(true).open(caminho) {
            Err(io) if preso_por_outro(&io) => Motivo::Travado,
            _ => Motivo::SemPermissao,
        },
        Some(C::PermissionDenied | C::ReadOnly) => Motivo::SemPermissao,
        _ => Motivo::Outro(e.to_string()),
    }
}

/// O motivo de um erro do `Nucleo::abrir`, que chega em texto. Num banco em WAL, outro programa com
/// uma escrita aberta não impede o `Banco::abrir` (ele só lê): a primeira escrita do núcleo é que
/// esbarra. Uma escrita vazia numa conexão à parte (`BEGIN IMMEDIATE`, desfeita na hora) dá o
/// código; sem um motivo reconhecido nela, fica o texto do erro. Sem esperar a vez: o núcleo já
/// esperou os 5 s do SQLite.
fn motivo_do_nucleo(erro: &str, caminho: &Path) -> Motivo {
    let conferir = || -> rusqlite::Result<()> {
        let c = rusqlite::Connection::open_with_flags(caminho, rusqlite::OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        c.busy_timeout(std::time::Duration::ZERO)?;
        c.execute_batch("BEGIN IMMEDIATE; ROLLBACK;")
    };
    match conferir().map_err(|e| motivo_do_banco(&e, caminho)) {
        Err(Motivo::Outro(_)) | Ok(()) => motivo_pelo_texto(erro).unwrap_or_else(|| Motivo::Outro(erro.to_string())),
        Err(m) => m,
    }
}

/// O motivo pelo texto do erro, para o que a conferência da trava não reproduz: as frases fixas do
/// SQLite (`sqlite3_errstr`). Estragado e disco cheio (a conferência não lê as tabelas) e o banco
/// preso cujo outro programa já soltou a trava antes da conferência (um sincronizador ou um backup
/// que escreve em rajadas).
fn motivo_pelo_texto(erro: &str) -> Option<Motivo> {
    use rusqlite::ffi;
    let diz = |codigo| erro.contains(ffi::code_to_str(codigo));
    if diz(ffi::SQLITE_BUSY) || diz(ffi::SQLITE_LOCKED) {
        Some(Motivo::Travado)
    } else if diz(ffi::SQLITE_CORRUPT) || diz(ffi::SQLITE_NOTADB) {
        Some(Motivo::Estragado)
    } else if diz(ffi::SQLITE_FULL) {
        Some(Motivo::DiscoCheio)
    } else {
        None
    }
}

/// O motivo numa frase.
fn frase_do_motivo(i: Idioma, m: &Motivo) -> String {
    match m {
        Motivo::Travado => t(i, "abrir.travado").into(),
        Motivo::Estragado => t(i, "abrir.estragado").into(),
        Motivo::DiscoCheio => t(i, "abrir.disco_cheio").into(),
        Motivo::SemPermissao => t(i, "abrir.sem_permissao").into(),
        Motivo::Outro(e) => tf(i, "abrir.erro", &[e]),
    }
}

/// A caixa dos dados (Sim e Não): a frase, o motivo, o caminho do banco e a pergunta.
fn texto_dos_dados(i: Idioma, motivo: &Motivo, caminho: &Path) -> String {
    tf(i, "abrir.dados", &[&frase_do_motivo(i, motivo), &caminho.display().to_string()])
}

/// A caixa só com OK: outro erro ao abrir (a bandeja que não nasce, o `.build` que falha, um
/// pânico na partida).
fn texto_ao_abrir(i: Idioma, erro: &str) -> String {
    tf(i, "abrir.app", &[erro])
}

/// A pasta que o "Sim" abre: a dos backups; sem ela, a dos dados.
fn pasta_para_abrir(backups: &Path, base: &Path) -> PathBuf {
    if backups.is_dir() { backups } else { base }.to_path_buf()
}

/// A caixa de erro do Windows (`MessageBoxW`), com o nome do app no título e o ícone de erro; com
/// `sim_nao`, os botões Sim e Não (senão, só o OK). Devolve se a pessoa escolheu Sim. Fora do
/// Windows, não há caixa.
fn caixa_de_erro(texto: &str, sim_nao: bool) -> bool {
    #[cfg(windows)]
    {
        use windows::core::HSTRING;
        use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW, IDYES, MB_ICONERROR, MB_OK, MB_SETFOREGROUND, MB_YESNO};
        let botoes = if sim_nao { MB_YESNO } else { MB_OK };
        let r = unsafe { MessageBoxW(None, &HSTRING::from(texto), &HSTRING::from(APP_NOME), botoes | MB_ICONERROR | MB_SETFOREGROUND) };
        r == IDYES
    }
    #[cfg(not(windows))]
    {
        let _ = (texto, sim_nao);
        false
    }
}

/// O idioma das caixas: o do Windows (o banco pode não ter aberto).
fn idioma_das_caixas() -> Idioma {
    Idioma::resolver(nucleo::idioma::IDIOMA_SISTEMA, crate::idioma_do_windows())
}

/// O app já está saindo pela caixa de erro. A caixa roda um laço modal na thread principal: a
/// segunda abertura do app (o single-instance) chega ali dentro e não pode criar a janela principal
/// sem os dados; e um pânico nesse meio não abre outra caixa.
static SAINDO: AtomicBool = AtomicBool::new(false);

/// O app está saindo pela caixa de erro? (`SAINDO`)
pub fn saindo() -> bool {
    SAINDO.load(Ordering::SeqCst)
}

/// O app não abriu: uma linha no `avisos.log` com o erro inteiro, a caixa do Windows no idioma do
/// Windows e a saída com o código 1, sem pânico. Nos dados, o "Sim" abre a pasta dos backups no
/// Explorador (como o `backups_abrir_pasta`). Fora do Windows, só o log.
pub fn nao_abriu(erro: ErroAoAbrir) -> ! {
    SAINDO.store(true, Ordering::SeqCst);
    let i = idioma_das_caixas();
    match erro {
        ErroAoAbrir::Dados(d) => {
            let banco = fila::caminhos::banco();
            avisar_no_log(&format!("os dados não abriram ({}): {}", banco.display(), d.erro));
            if caixa_de_erro(&texto_dos_dados(i, &d.motivo, &banco), true) {
                let pasta = pasta_para_abrir(&fila::caminhos::backups(), &fila::caminhos::base());
                if let Err(e) = crate::comandos::abrir_no_explorador(&pasta) {
                    avisar_no_log(&format!("não consegui abrir a pasta {}: {e}", pasta.display()));
                }
            }
        }
        ErroAoAbrir::Outro(e) => {
            avisar_no_log(&format!("o app não abriu: {e}"));
            caixa_de_erro(&texto_ao_abrir(i, &e), false);
        }
    }
    std::process::exit(1)
}

// ---- o pânico na partida ----

/// Da `vigiar_partida` à `partida_acabou`: um pânico na thread principal é o app que não abriu.
static NA_PARTIDA: AtomicBool = AtomicBool::new(false);

type Gancho = Box<dyn Fn(&std::panic::PanicHookInfo<'_>) + Sync + Send + 'static>;

/// O gancho de pânico de antes da partida, que volta quando ela acaba.
static GANCHO_DE_ANTES: Mutex<Option<Gancho>> = Mutex::new(None);

fn gancho_de_antes() -> std::sync::MutexGuard<'static, Option<Gancho>> {
    GANCHO_DE_ANTES.lock().unwrap_or_else(|e| e.into_inner())
}

/// O pânico vira a caixa? Só na partida, só na thread principal (a do Tauri e do setup; um pânico
/// de uma thread de trabalho não fecha o app) e só se o app ainda não está saindo por outra caixa.
fn caixa_no_panico(na_partida: bool, na_principal: bool, saindo: bool) -> bool {
    na_partida && na_principal && !saindo
}

/// A mensagem do pânico: o texto fixo (`panic!("…")`) ou o formatado; o resto, como o Rust escreve.
fn mensagem_do_panico(payload: &(dyn std::any::Any + Send)) -> &str {
    payload
        .downcast_ref::<&str>()
        .copied()
        .or_else(|| payload.downcast_ref::<String>().map(String::as_str))
        .unwrap_or("Box<dyn Any>")
}

/// A linha do `avisos.log` de um pânico na partida, com o lugar dele (o lugar não vai para a caixa).
fn linha_do_panico(mensagem: &str, lugar: Option<&str>) -> String {
    match lugar {
        Some(l) => format!("o app não abriu (pânico): {mensagem} em {l}"),
        None => format!("o app não abriu (pânico): {mensagem}"),
    }
}

/// Antes de montar o Tauri: um pânico na thread principal até o setup acabar (o Tauri transforma o
/// erro do setup e o das janelas do `tauri.conf.json` em `panic!`) grava no `avisos.log`, mostra a
/// caixa só com OK e sai com 1. O gancho de antes roda primeiro e volta no `partida_acabou`.
pub fn vigiar_partida() {
    *gancho_de_antes() = Some(std::panic::take_hook());
    let principal = std::thread::current().id();
    NA_PARTIDA.store(true, Ordering::SeqCst);
    std::panic::set_hook(Box::new(move |info| {
        if let Some(antes) = gancho_de_antes().as_ref() {
            antes(info);
        }
        let na_principal = std::thread::current().id() == principal;
        if caixa_no_panico(NA_PARTIDA.load(Ordering::SeqCst), na_principal, saindo()) {
            SAINDO.store(true, Ordering::SeqCst);
            let mensagem = mensagem_do_panico(info.payload());
            avisar_no_log(&linha_do_panico(mensagem, info.location().map(|l| l.to_string()).as_deref()));
            caixa_de_erro(&texto_ao_abrir(idioma_das_caixas(), mensagem), false);
            std::process::exit(1);
        }
    }));
}

/// O setup acabou bem: o gancho de pânico de antes volta (um pânico de uma thread de trabalho
/// depois disso não abre caixa).
pub fn partida_acabou() {
    NA_PARTIDA.store(false, Ordering::SeqCst);
    // fora da trava: o `set_hook` espera um pânico que esteja rodando o nosso gancho
    let antes = gancho_de_antes().take();
    if let Some(antes) = antes {
        std::panic::set_hook(antes);
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    fn erro_sqlite(codigo: std::os::raw::c_int) -> rusqlite::Error {
        rusqlite::Error::SqliteFailure(rusqlite::ffi::Error::new(codigo), None)
    }

    /// Abre os dados como a abertura do app, com o relógio de um dia qualquer.
    fn abrir(caminho: &Path) -> Result<estado_app::Nucleo, ErroDosDados> {
        let dia = chrono::NaiveDate::from_ymd_opt(2026, 12, 15).unwrap();
        abrir_os_dados(caminho, nucleo::tempo::ms_local(2026, 12, 15, 9, 0, -180), -180, dia)
    }

    /// Com bancos de verdade numa pasta temporária: o arquivo que não é um banco é "estragado" (o
    /// erro do `Banco::abrir`); o banco do app preso por outro programa (uma escrita aberta noutra
    /// conexão) é "travado", com o erro saindo do `Nucleo::abrir` (num banco em WAL, só a primeira
    /// escrita esbarra, depois dos 5 s de espera do SQLite, e o erro dele já vem em texto).
    #[test]
    fn o_motivo_com_bancos_de_verdade() {
        let d = tempfile::tempdir().unwrap();
        // um arquivo que não é um banco
        let texto = d.path().join("texto.db");
        std::fs::write(&texto, "isto não é um banco do SQLite\n".repeat(200)).unwrap();
        let e = abrir(&texto).err().expect("não abre");
        assert_eq!(e.motivo, Motivo::Estragado, "{}", e.erro);
        // o banco do app (em WAL) com uma escrita aberta noutra conexão: abre, e o `Nucleo::abrir`
        // esbarra na primeira escrita
        let banco = d.path().join("worktimer.db");
        drop(abrir(&banco).expect("o banco novo abre"));
        let outro = rusqlite::Connection::open(&banco).unwrap();
        outro.execute_batch("BEGIN IMMEDIATE; INSERT INTO config (chave, valor) VALUES ('x', '1');").unwrap();
        let e = abrir(&banco).err().expect("não abre");
        assert_eq!(e.motivo, Motivo::Travado, "{}", e.erro);
        // solta a escrita: abre de novo
        outro.execute_batch("ROLLBACK;").unwrap();
        assert!(abrir(&banco).is_ok());
    }

    /// O resto dos motivos pelo código do SQLite e pelo erro do Windows (a pasta dos dados).
    #[test]
    fn o_motivo_pelos_codigos() {
        use rusqlite::ffi;
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("worktimer.db");
        let m = |c| motivo_do_banco(&erro_sqlite(c), &p);
        assert_eq!(m(ffi::SQLITE_BUSY), Motivo::Travado);
        assert_eq!(m(ffi::SQLITE_LOCKED), Motivo::Travado);
        assert_eq!(m(ffi::SQLITE_CORRUPT), Motivo::Estragado);
        assert_eq!(m(ffi::SQLITE_NOTADB), Motivo::Estragado);
        assert_eq!(m(ffi::SQLITE_FULL), Motivo::DiscoCheio);
        assert_eq!(m(ffi::SQLITE_PERM), Motivo::SemPermissao);
        assert_eq!(m(ffi::SQLITE_READONLY), Motivo::SemPermissao);
        assert_eq!(m(ffi::SQLITE_CANTOPEN), Motivo::SemPermissao);
        // o resto leva o texto do erro
        let io = erro_sqlite(ffi::SQLITE_IOERR);
        assert_eq!(motivo_do_banco(&io, &p), Motivo::Outro(io.to_string()));
        let outro = rusqlite::Error::QueryReturnedNoRows;
        assert_eq!(motivo_do_banco(&outro, &p), Motivo::Outro(outro.to_string()));
        // a pasta dos dados
        use std::io::{Error, ErrorKind};
        assert_eq!(motivo_de_io(&Error::from(ErrorKind::PermissionDenied)), Motivo::SemPermissao);
        assert_eq!(motivo_de_io(&Error::from(ErrorKind::ReadOnlyFilesystem)), Motivo::SemPermissao);
        assert_eq!(motivo_de_io(&Error::from(ErrorKind::StorageFull)), Motivo::DiscoCheio);
        let outro = Error::other("algo deu errado");
        assert_eq!(motivo_de_io(&outro), Motivo::Outro(outro.to_string()));
    }

    /// O arquivo preso por outro programa no Windows (aberto sem compartilhar): o SQLite só diz "não
    /// abre" (`CannotOpen`), e o motivo vem do erro de compartilhamento do Windows.
    #[cfg(windows)]
    #[test]
    fn o_arquivo_preso_por_outro_programa_no_windows() {
        use std::os::windows::fs::OpenOptionsExt;
        use windows::Win32::Foundation::{ERROR_DISK_FULL, ERROR_LOCK_VIOLATION, ERROR_SHARING_VIOLATION};
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("worktimer.db");
        std::fs::write(&p, b"").unwrap();
        let preso = std::fs::OpenOptions::new().read(true).write(true).share_mode(0).open(&p).unwrap();
        assert_eq!(motivo_do_banco(&erro_sqlite(rusqlite::ffi::SQLITE_CANTOPEN), &p), Motivo::Travado);
        drop(preso);
        assert_eq!(motivo_do_banco(&erro_sqlite(rusqlite::ffi::SQLITE_CANTOPEN), &p), Motivo::SemPermissao);
        let os = |c: u32| std::io::Error::from_raw_os_error(c as i32);
        assert_eq!(motivo_de_io(&os(ERROR_SHARING_VIOLATION.0)), Motivo::Travado);
        assert_eq!(motivo_de_io(&os(ERROR_LOCK_VIOLATION.0)), Motivo::Travado);
        assert_eq!(motivo_de_io(&os(ERROR_DISK_FULL.0)), Motivo::DiscoCheio);
    }

    /// O texto das caixas, em português e em inglês, com cada motivo e um caminho neutro.
    #[test]
    fn o_texto_das_caixas_nos_dois_idiomas() {
        let p = Path::new(r"C:\Users\pessoa\.worktimer\worktimer.db");
        let pt = |m: Motivo| texto_dos_dados(Idioma::Pt, &m, p);
        let en = |m: Motivo| texto_dos_dados(Idioma::En, &m, p);
        let caixa_pt = |motivo: &str| {
            format!("O {APP_NOME} não conseguiu abrir os seus dados.\n\n{motivo}\n\nArquivo: C:\\Users\\pessoa\\.worktimer\\worktimer.db\n\nAbrir a pasta dos backups?")
        };
        let caixa_en = |motivo: &str| {
            format!("{APP_NOME} couldn't open your data.\n\n{motivo}\n\nFile: C:\\Users\\pessoa\\.worktimer\\worktimer.db\n\nOpen the backups folder?")
        };
        assert_eq!(pt(Motivo::Travado), caixa_pt("O arquivo está aberto em outro programa."));
        assert_eq!(en(Motivo::Travado), caixa_en("The file is open in another program."));
        assert_eq!(pt(Motivo::Estragado), caixa_pt("O arquivo parece estragado. Dá para voltar um backup."));
        assert_eq!(en(Motivo::Estragado), caixa_en("The file looks damaged. You can restore a backup."));
        assert_eq!(pt(Motivo::DiscoCheio), caixa_pt("O disco está cheio."));
        assert_eq!(en(Motivo::DiscoCheio), caixa_en("The disk is full."));
        assert_eq!(pt(Motivo::SemPermissao), caixa_pt("Sem permissão para abrir o arquivo."));
        assert_eq!(en(Motivo::SemPermissao), caixa_en("No permission to open the file."));
        assert_eq!(pt(Motivo::Outro("disk I/O error".into())), caixa_pt("Erro: disk I/O error"));
        assert_eq!(en(Motivo::Outro("disk I/O error".into())), caixa_en("Error: disk I/O error"));
        // o outro erro ao abrir (a bandeja que não nasce etc.): a caixa só com OK
        assert_eq!(texto_ao_abrir(Idioma::Pt, "a bandeja não nasceu"), format!("O {APP_NOME} não conseguiu abrir.\n\na bandeja não nasceu"));
        assert_eq!(texto_ao_abrir(Idioma::En, "a bandeja não nasceu"), format!("{APP_NOME} couldn't start.\n\na bandeja não nasceu"));
    }

    /// Estragado, disco cheio e preso que chegam só em texto (o `Nucleo::abrir`): as frases fixas do
    /// SQLite.
    #[test]
    fn o_estragado_e_o_disco_cheio_pelo_texto() {
        assert_eq!(motivo_pelo_texto("database disk image is malformed"), Some(Motivo::Estragado));
        assert_eq!(motivo_pelo_texto("file is not a database"), Some(Motivo::Estragado));
        assert_eq!(motivo_pelo_texto("database or disk is full"), Some(Motivo::DiscoCheio));
        // a trava que o outro programa soltou antes da conferência (revisão final, M2): o texto ainda
        // diz que estava preso
        assert_eq!(motivo_pelo_texto("database is locked"), Some(Motivo::Travado));
        assert_eq!(motivo_pelo_texto("database table is locked"), Some(Motivo::Travado));
        assert_eq!(motivo_pelo_texto("disk I/O error"), None);
        assert_eq!(motivo_pelo_texto("algo deu errado"), None);
    }

    /// Um banco do app com as páginas de uma tabela sobrescritas: o `Banco::abrir` (que lê o
    /// esquema) passa, e o `Nucleo::abrir` esbarra na leitura dos trechos, com o erro em texto. A
    /// conferência da trava não acha nada (ela não lê a tabela): o motivo sai do texto.
    #[test]
    fn o_banco_com_as_paginas_de_dados_estragadas() {
        let d = tempfile::tempdir().unwrap();
        let banco = d.path().join("worktimer.db");
        drop(abrir(&banco).expect("o banco novo abre"));
        let (raiz, pagina) = {
            let c = rusqlite::Connection::open(&banco).unwrap();
            c.execute_batch("INSERT INTO timers (id, nome, cor) VALUES (1, 'Projeto A', '#a00');").unwrap();
            for i in 0..400 {
                c.execute("INSERT INTO trechos (timer_id, origem, inicio, fim) VALUES (1, 'manual', ?1, ?2)", [i * 1000, i * 1000 + 500]).unwrap();
            }
            c.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);").unwrap();
            let raiz: i64 = c.query_row("SELECT rootpage FROM sqlite_master WHERE name = 'trechos'", [], |r| r.get(0)).unwrap();
            let pagina: i64 = c.query_row("PRAGMA page_size", [], |r| r.get(0)).unwrap();
            (raiz, pagina)
        };
        let mut bytes = std::fs::read(&banco).unwrap();
        let inicio = ((raiz - 1) * pagina) as usize;
        bytes[inicio..inicio + pagina as usize].fill(0x5a);
        std::fs::write(&banco, bytes).unwrap();
        // o esquema está inteiro: o `Banco::abrir` passa
        drop(nucleo::banco::Banco::abrir(&banco).expect("o esquema lê"));
        let e = abrir(&banco).err().expect("não abre");
        assert_eq!(e.motivo, Motivo::Estragado, "{}", e.erro);
    }

    /// O pânico na partida (o que o Tauri faz antes e durante o setup): a caixa só na partida, só
    /// na thread principal e só se o app ainda não está saindo por outra caixa.
    #[test]
    fn o_panico_na_partida() {
        assert!(caixa_no_panico(true, true, false));
        assert!(!caixa_no_panico(false, true, false), "depois da partida, não");
        assert!(!caixa_no_panico(true, false, false), "uma thread de trabalho, não");
        assert!(!caixa_no_panico(true, true, true), "já saindo pela caixa, não");
        // a mensagem do pânico, como o Rust a dá (texto fixo ou formatado)
        let fixo: Box<dyn std::any::Any + Send> = Box::new("a bandeja não nasceu");
        assert_eq!(mensagem_do_panico(fixo.as_ref()), "a bandeja não nasceu");
        let formatado: Box<dyn std::any::Any + Send> = Box::new(format!("Failed to setup app: {}", "erro"));
        assert_eq!(mensagem_do_panico(formatado.as_ref()), "Failed to setup app: erro");
        let outro: Box<dyn std::any::Any + Send> = Box::new(7_u8);
        assert_eq!(mensagem_do_panico(outro.as_ref()), "Box<dyn Any>");
        // o log leva o lugar; a caixa, só a mensagem (o texto do `abrir.app`)
        assert_eq!(linha_do_panico("Failed to setup app: erro", Some("src/app.rs:1443:11")), "o app não abriu (pânico): Failed to setup app: erro em src/app.rs:1443:11");
        assert_eq!(linha_do_panico("x", None), "o app não abriu (pânico): x");
        // fora da partida e sem caixa, ninguém está saindo
        assert!(!saindo());
    }

    /// O "Sim" abre a pasta dos backups; sem ela, a pasta dos dados.
    #[test]
    fn o_sim_abre_a_pasta_dos_backups_ou_a_dos_dados() {
        let d = tempfile::tempdir().unwrap();
        let backups = d.path().join("backups");
        assert_eq!(pasta_para_abrir(&backups, d.path()), d.path());
        std::fs::create_dir(&backups).unwrap();
        assert_eq!(pasta_para_abrir(&backups, d.path()), backups);
    }
}
