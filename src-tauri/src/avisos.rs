// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! O `avisos.log` da pasta de dados: o que deu errado, também na versão publicada, que não tem
//! console. Nunca recebe texto de conversa nem título de janela.

use std::collections::HashMap;
use std::io::Write;
use std::path::Path;
use std::sync::{Mutex, PoisonError};
use std::time::{Duration, Instant};

use crate::lugar_dock::LOG_MAX_BYTES;

static ARQUIVO: Mutex<()> = Mutex::new(());
static VISTOS: Mutex<Option<Vistos>> = Mutex::new(None);

/// O mesmo problema só volta ao log depois deste tempo sem acontecer.
const CALADO: Duration = Duration::from_secs(60 * 60);
/// Quantos problemas diferentes são lembrados.
const MAX_VISTOS: usize = 200;

/// Acrescenta a linha ao log `nome` da pasta `base`; passou do teto (256 KB), ele vira o `.1` (um
/// só) e recomeça. Devolve se gravou.
pub fn anexar(base: &Path, nome: &str, linha: &str) -> bool {
    let _g = ARQUIVO.lock().unwrap_or_else(PoisonError::into_inner);
    let arquivo = base.join(nome);
    if std::fs::metadata(&arquivo).is_ok_and(|m| m.len() > LOG_MAX_BYTES) {
        let _ = std::fs::rename(&arquivo, base.join(format!("{nome}.1")));
    }
    let aberto = std::fs::OpenOptions::new().create(true).append(true).open(&arquivo);
    aberto.and_then(|mut f| f.write_all(format!("{linha}\n").as_bytes())).is_ok()
}

/// A pasta do log; nos testes do app, nenhuma (o log de verdade é do app instalado).
fn pasta() -> Option<std::path::PathBuf> {
    (!cfg!(test)).then(fila::caminhos::base)
}

/// Um aviso, sempre uma linha nova.
pub fn avisar(texto: &str) {
    log_debug!("worktimer: {texto}");
    if let Some(base) = pasta() {
        avisar_em(&base, texto);
    }
}

fn avisar_em(base: &Path, texto: &str) -> bool {
    std::fs::create_dir_all(base).is_ok()
        && anexar(base, "avisos.log", &format!("{} {texto}", chrono::Local::now().format("%Y-%m-%d %H:%M:%S")))
}

/// Um problema que pode se repetir a cada ciclo: uma linha só enquanto ele dura (A23).
pub fn problema(texto: &str) {
    log_debug!("worktimer: {texto}");
    if let Some(base) = pasta() {
        problema_em(&base, &VISTOS, texto, Instant::now());
    }
}

fn problema_em(base: &Path, vistos: &Mutex<Option<Vistos>>, texto: &str, agora: Instant) {
    let novo = vistos.lock().unwrap_or_else(PoisonError::into_inner).get_or_insert_default().novo(texto, agora);
    // o que não entrou no log (o disco cheio) não conta como visto: a repetição tenta de novo
    if novo && !avisar_em(base, texto) {
        if let Some(v) = vistos.lock().unwrap_or_else(PoisonError::into_inner).as_mut() {
            v.0.remove(texto);
        }
    }
}

/// Os problemas já escritos e a última vez que cada um aconteceu.
#[derive(Default)]
struct Vistos(HashMap<String, Instant>);

impl Vistos {
    /// Este problema vai para o log agora?
    fn novo(&mut self, texto: &str, agora: Instant) -> bool {
        self.0.retain(|_, ultima| agora.saturating_duration_since(*ultima) < CALADO);
        if self.0.len() >= MAX_VISTOS && !self.0.contains_key(texto) {
            return false;
        }
        self.0.insert(texto.to_string(), agora).is_none()
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    fn linhas(base: &Path) -> Vec<String> {
        std::fs::read_to_string(base.join("avisos.log")).unwrap_or_default().lines().map(str::to_string).collect()
    }

    /// A23: o problema que se repete a cada ciclo entra uma vez; outro problema, também; e o mesmo,
    /// horas depois de parar, de novo.
    #[test]
    fn a23_o_problema_do_laco_entra_no_log_uma_vez_enquanto_dura() {
        let d = tempfile::tempdir().unwrap();
        let vistos = Mutex::new(None);
        let t = Instant::now();
        let min = |m: u64| t + Duration::from_secs(m * 60);
        for m in 0..180 {
            problema_em(d.path(), &vistos, "erro no laço: database is locked", min(m));
        }
        problema_em(d.path(), &vistos, "erro no backup: disco cheio", min(180));
        let l = linhas(d.path());
        assert_eq!(l.len(), 2, "{l:?}");
        assert!(l[0].ends_with(" erro no laço: database is locked") && l[1].ends_with(" erro no backup: disco cheio"), "{l:?}");
        problema_em(d.path(), &vistos, "erro no laço: database is locked", min(179 + 61));
        assert_eq!(linhas(d.path()).len(), 3);
    }

    /// A23 (revisão): com o disco cheio, a primeira linha não entra; quando ele libera, entra.
    #[test]
    fn a23_a_linha_que_nao_entrou_e_tentada_de_novo() {
        let d = tempfile::tempdir().unwrap();
        let vistos = Mutex::new(None);
        // uma pasta no lugar do log: a escrita falha
        std::fs::create_dir(d.path().join("avisos.log")).unwrap();
        problema_em(d.path(), &vistos, "erro no laço: disco cheio", Instant::now());
        std::fs::remove_dir(d.path().join("avisos.log")).unwrap();
        for _ in 0..3 {
            problema_em(d.path(), &vistos, "erro no laço: disco cheio", Instant::now());
        }
        assert_eq!(linhas(d.path()).len(), 1);
    }

    /// Muitos problemas diferentes (um texto que muda a cada vez) não enchem a memória nem o log.
    #[test]
    fn a23_textos_que_mudam_sempre_tem_limite() {
        let mut v = Vistos::default();
        let t = Instant::now();
        assert_eq!((0..1000).filter(|i| v.novo(&format!("erro {i}"), t)).count(), MAX_VISTOS);
    }

    /// A26: o `avisos.log` tem teto, como o `dock.log`: passou, vira o `.1` e recomeça.
    #[test]
    fn a26_o_avisos_log_nao_cresce_sem_limite() {
        let d = tempfile::tempdir().unwrap();
        let grande = "x".repeat(LOG_MAX_BYTES as usize + 1);
        for _ in 0..3 {
            std::fs::write(d.path().join("avisos.log"), &grande).unwrap();
            avisar_em(d.path(), "novo");
        }
        assert_eq!(linhas(d.path()).len(), 1);
        assert_eq!(std::fs::metadata(d.path().join("avisos.log.1")).unwrap().len(), LOG_MAX_BYTES + 1);
        assert_eq!(std::fs::read_dir(d.path()).unwrap().count(), 2);
    }
}
