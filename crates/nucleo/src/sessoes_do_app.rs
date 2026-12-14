// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! Spec 034: a sessão do Code aberta no app do Claude pelo endereço da página. O endereço termina
//! no id da sessão no app (`local_<uuid>`), que é o nome do arquivo de metadados dela
//! (`%LOCALAPPDATA%\Claude-Data\<instalação>\claude-code-sessions\<conta>\<organização>\local_<uuid>.json`).
//! O arquivo tem o `cliSessionId`, o id da sessão do Claude Code (o mesmo dos hooks). Assim a
//! leitura acha a sessão mesmo se o app mudar o nome da página.
//!
//! Privacidade: só o `cliSessionId` é lido e guardado, em memória. O título e o resto do arquivo
//! nunca.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime};

use serde::Deserialize;

/// O começo do id de uma sessão do Code no app.
pub const PREFIXO: &str = "local_";
/// O arquivo de uma sessão muda a cada foco e a cada mensagem: é conferido (o `mtime`) no máximo a
/// cada isto. O `cliSessionId` muda pouco (um `/clear` começa outra sessão do Claude Code).
pub const RELER_A_CADA: Duration = Duration::from_secs(15);
/// As pastas são procuradas de novo (uma conta ou organização nova) no máximo a cada isto, e só
/// quando um id não é achado nas de antes.
pub const PROCURAR_PASTAS_A_CADA: Duration = Duration::from_secs(60);
/// O maior arquivo lido (os de 14/12 tinham até ~320 KB).
const MAX_ARQUIVO: u64 = 4 * 1024 * 1024;
/// A profundidade das pastas olhadas dentro de `claude-code-sessions` (hoje: conta e organização).
const PROFUNDIDADE: usize = 3;
/// Um teto de pastas e de sessões guardadas.
const MAX_PASTAS: usize = 64;
const MAX_SESSOES: usize = 512;

/// Só o campo usado; o resto do arquivo é pulado sem ser guardado.
#[derive(Deserialize)]
struct Metadados {
    #[serde(rename = "cliSessionId")]
    cli: Option<String>,
}

struct Lida {
    caminho: PathBuf,
    mtime: Option<SystemTime>,
    conferida_em: Instant,
    cli: Option<String>,
    /// A última leitura falhou (o arquivo no meio de uma gravação): reler na próxima.
    reler_ja: bool,
}

/// Os ids das sessões do app, lidos sob demanda e guardados com o `mtime` do arquivo.
pub struct SessoesDoApp {
    raizes: Vec<PathBuf>,
    pastas: Vec<PathBuf>,
    procuradas_em: Option<Instant>,
    lidas: HashMap<String, Lida>,
    pub reler_a_cada: Duration,
    pub procurar_pastas_a_cada: Duration,
}

/// O id de uma sessão do app: `local_` e só letras, números, `_` e `-` (nunca um caminho).
pub fn e_id_da_sessao(id: &str) -> bool {
    id.strip_prefix(PREFIXO)
        .is_some_and(|r| !r.is_empty() && id.len() <= 80 && r.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'))
}

/// O `cliSessionId` válido (um uuid: hexadecimal e `-`), em minúsculas.
fn cli_valido(cli: &str) -> Option<String> {
    let c = cli.trim();
    let ok = !c.is_empty() && c.len() <= 64 && c.chars().all(|x| x.is_ascii_hexdigit() || x == '-');
    ok.then(|| c.to_ascii_lowercase())
}

fn mtime(caminho: &Path) -> Option<SystemTime> {
    std::fs::metadata(caminho).and_then(|m| m.modified()).ok()
}

/// O `cliSessionId` do arquivo (e o `mtime` lido antes dele). `None` se a leitura falhou (o
/// arquivo sumiu, está preso ou no meio de uma gravação: o JSON acaba antes do fim); um arquivo
/// inteiro sem o campo, com o campo errado ou grande demais dá `Some((None, …))` (re-revisão R3).
fn ler(caminho: &Path) -> Option<(Option<String>, Option<SystemTime>)> {
    let m = std::fs::metadata(caminho).ok()?;
    let quando = m.modified().ok();
    if m.len() > MAX_ARQUIVO {
        return Some((None, quando));
    }
    let texto = std::fs::read_to_string(caminho).ok()?;
    match serde_json::from_str::<Metadados>(&texto) {
        Ok(lido) => Some((lido.cli.and_then(|c| cli_valido(&c)), quando)),
        Err(e) if e.is_eof() => None,
        Err(_) => Some((None, quando)),
    }
}

/// As pastas com os arquivos das sessões: `<raiz>\<instalação>\claude-code-sessions` e as
/// subpastas dela até `PROFUNDIDADE`.
fn pastas_das_sessoes(raizes: &[PathBuf]) -> Vec<PathBuf> {
    fn subpastas(p: &Path) -> Vec<PathBuf> {
        let Ok(rd) = std::fs::read_dir(p) else { return vec![] };
        let mut v: Vec<PathBuf> = rd.flatten().filter(|e| e.file_type().is_ok_and(|t| t.is_dir())).map(|e| e.path()).collect();
        v.sort();
        v
    }
    let mut achadas = vec![];
    for raiz in raizes {
        for instalacao in subpastas(raiz) {
            let base = instalacao.join("claude-code-sessions");
            if !base.is_dir() {
                continue;
            }
            let mut nivel = vec![base];
            for _ in 0..=PROFUNDIDADE {
                let mut proximo = vec![];
                for p in nivel {
                    if achadas.len() >= MAX_PASTAS {
                        return achadas;
                    }
                    proximo.extend(subpastas(&p));
                    achadas.push(p);
                }
                nivel = proximo;
            }
        }
    }
    achadas
}

impl SessoesDoApp {
    /// As do app instalado: `%LOCALAPPDATA%\Claude-Data`.
    pub fn do_usuario() -> Self {
        let raizes = std::env::var_os("LOCALAPPDATA").map(|l| vec![PathBuf::from(l).join("Claude-Data")]).unwrap_or_default();
        Self::em(raizes)
    }

    /// `raizes`: pastas com uma subpasta por instalação do app, cada uma com `claude-code-sessions`.
    pub fn em(raizes: Vec<PathBuf>) -> Self {
        SessoesDoApp {
            raizes,
            pastas: vec![],
            procuradas_em: None,
            lidas: HashMap::new(),
            reler_a_cada: RELER_A_CADA,
            procurar_pastas_a_cada: PROCURAR_PASTAS_A_CADA,
        }
    }

    /// O `cliSessionId` da sessão `local_…` do app, ou `None` (id inválido, arquivo não achado
    /// ou sem o campo).
    pub fn cli_da_sessao(&mut self, sessao: &str) -> Option<String> {
        if !e_id_da_sessao(sessao) {
            return None;
        }
        if let Some(l) = self.lidas.get_mut(sessao) {
            if !l.reler_ja && l.conferida_em.elapsed() < self.reler_a_cada {
                return l.cli.clone();
            }
            let agora = mtime(&l.caminho);
            if agora.is_some() && agora == l.mtime {
                l.conferida_em = Instant::now();
                return l.cli.clone();
            }
        }
        // nova, mudou ou sumiu
        let Some(caminho) = self.achar(sessao) else {
            self.lidas.remove(sessao);
            return None;
        };
        let (cli, mtime, reler_ja) = match ler(&caminho) {
            Some((cli, mtime)) => (cli, mtime, false),
            // revisão M3: a leitura falhou no meio de uma gravação; fica o id de antes, e a
            // próxima amostra relê
            None => (self.lidas.get(sessao).and_then(|l| l.cli.clone()), None, true),
        };
        if self.lidas.len() >= MAX_SESSOES {
            self.lidas.clear();
        }
        self.lidas.insert(sessao.to_string(), Lida { caminho, mtime, conferida_em: Instant::now(), cli: cli.clone(), reler_ja });
        cli
    }

    /// O arquivo da sessão nas pastas conhecidas; sem ele, procura as pastas de novo (no máximo a
    /// cada `procurar_pastas_a_cada`).
    fn achar(&mut self, sessao: &str) -> Option<PathBuf> {
        let nome = format!("{sessao}.json");
        let nas = |pastas: &[PathBuf]| pastas.iter().map(|p| p.join(&nome)).find(|c| c.is_file());
        if let Some(c) = nas(&self.pastas) {
            return Some(c);
        }
        if self.procuradas_em.is_some_and(|t| t.elapsed() < self.procurar_pastas_a_cada) {
            return None;
        }
        self.procuradas_em = Some(Instant::now());
        self.pastas = pastas_das_sessoes(&self.raizes);
        nas(&self.pastas)
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    const SESSAO: &str = "local_0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9";
    const CLI: &str = "11112222-3333-4444-5555-666677778888";

    fn gravar(pasta: &Path, sessao: &str, texto: &str, mtime_s: u64) {
        std::fs::create_dir_all(pasta).unwrap();
        let caminho = pasta.join(format!("{sessao}.json"));
        std::fs::write(&caminho, texto).unwrap();
        let f = std::fs::File::options().write(true).open(&caminho).unwrap();
        f.set_modified(SystemTime::UNIX_EPOCH + Duration::from_secs(mtime_s)).unwrap();
    }

    fn sessoes(raiz: &Path) -> SessoesDoApp {
        let mut s = SessoesDoApp::em(vec![raiz.to_path_buf()]);
        s.reler_a_cada = Duration::ZERO;
        s.procurar_pastas_a_cada = Duration::ZERO;
        s
    }

    #[test]
    fn acha_o_cli_session_id_pelo_nome_do_arquivo_e_le_so_ele() {
        let dir = tempfile::tempdir().unwrap();
        let pasta = dir.path().join("claude_app").join("claude-code-sessions").join("conta").join("org");
        let texto = format!(r#"{{"sessionId":"{SESSAO}","title":"Receita de bolo","cliSessionId":"{}","lastFocusedAt":1,"outros":{{"a":[1,2]}}}}"#, CLI.to_uppercase());
        gravar(&pasta, SESSAO, &texto, 1_000);
        let mut s = sessoes(dir.path());
        assert_eq!(s.cli_da_sessao(SESSAO), Some(CLI.into()), "em minúsculas");
        // outra sessão, outro arquivo; uma que não existe
        gravar(&pasta, "local_outra", r#"{"cliSessionId":"aaaa-bbbb"}"#, 1_000);
        assert_eq!(s.cli_da_sessao("local_outra"), Some("aaaa-bbbb".into()));
        assert_eq!(s.cli_da_sessao("local_nenhuma"), None);
    }

    #[test]
    fn id_que_nao_e_de_sessao_nem_procura() {
        let dir = tempfile::tempdir().unwrap();
        let pasta = dir.path().join("claude_app").join("claude-code-sessions");
        gravar(&pasta, "segredo", r#"{"cliSessionId":"aaaa"}"#, 1_000);
        let mut s = sessoes(dir.path());
        for id in ["segredo", "local_", "local_../segredo", "local_..\\segredo", "local_a/b", "", "local_a.json"] {
            assert_eq!(s.cli_da_sessao(id), None, "{id}");
        }
        assert!(e_id_da_sessao(SESSAO));
        assert!(!e_id_da_sessao(&format!("local_{}", "a".repeat(80))));
    }

    #[test]
    fn sem_o_campo_ou_com_lixo_nada_e_relido_quando_muda() {
        let dir = tempfile::tempdir().unwrap();
        let pasta = dir.path().join("claude_app").join("claude-code-sessions").join("conta").join("org");
        // a sessão nova ainda sem o `cliSessionId`
        gravar(&pasta, SESSAO, r#"{"sessionId":"x","title":"t"}"#, 1_000);
        let mut s = sessoes(dir.path());
        assert_eq!(s.cli_da_sessao(SESSAO), None);
        gravar(&pasta, SESSAO, &format!(r#"{{"cliSessionId":"{CLI}"}}"#), 2_000);
        assert_eq!(s.cli_da_sessao(SESSAO), Some(CLI.into()), "o arquivo mudou: relido");
        // um `/clear`: outro id
        gravar(&pasta, SESSAO, r#"{"cliSessionId":"99990000-1111"}"#, 3_000);
        assert_eq!(s.cli_da_sessao(SESSAO), Some("99990000-1111".into()));
        // lixo e um id que não é uuid: nada
        gravar(&pasta, SESSAO, r#"{"cliSessionId":"../x y"}"#, 4_000);
        assert_eq!(s.cli_da_sessao(SESSAO), None);
        gravar(&pasta, SESSAO, r#"{"cliSessionId":"zz"}"#, 5_000);
        assert_eq!(s.cli_da_sessao(SESSAO), None);
        // re-revisão R3: um arquivo inteiro com o campo errado não é "cortado": nada, sem guardar
        // o de antes nem reler a cada amostra
        gravar(&pasta, SESSAO, &format!(r#"{{"cliSessionId":"{CLI}"}}"#), 5_100);
        assert_eq!(s.cli_da_sessao(SESSAO), Some(CLI.into()));
        gravar(&pasta, SESSAO, r#"{"cliSessionId": 12}"#, 5_200);
        assert_eq!(s.cli_da_sessao(SESSAO), None);
        assert!(!s.lidas[SESSAO].reler_ja);
        gravar(&pasta, SESSAO, "{ estragado }", 5_300);
        assert_eq!(s.cli_da_sessao(SESSAO), None);
        assert!(!s.lidas[SESSAO].reler_ja);
        // revisão M3: o arquivo cortado no meio de uma gravação guarda o id de antes e é relido
        // na próxima (mesmo dentro do intervalo)
        gravar(&pasta, SESSAO, &format!(r#"{{"cliSessionId":"{CLI}"}}"#), 6_000);
        assert_eq!(s.cli_da_sessao(SESSAO), Some(CLI.into()));
        gravar(&pasta, SESSAO, &format!(r#"{{"cliSessionId":"{CLI}","title":"Rece"#), 6_500);
        assert_eq!(s.cli_da_sessao(SESSAO), Some(CLI.into()), "cortado: fica o de antes");
        s.reler_a_cada = Duration::from_secs(3600);
        gravar(&pasta, SESSAO, r#"{"cliSessionId":"aaaa"}"#, 6_600);
        assert_eq!(s.cli_da_sessao(SESSAO), Some("aaaa".into()), "relido já, sem esperar o intervalo");
        s.reler_a_cada = Duration::ZERO;
        // o arquivo some: nada
        gravar(&pasta, SESSAO, &format!(r#"{{"cliSessionId":"{CLI}"}}"#), 7_000);
        assert_eq!(s.cli_da_sessao(SESSAO), Some(CLI.into()));
        std::fs::remove_file(pasta.join(format!("{SESSAO}.json"))).unwrap();
        assert_eq!(s.cli_da_sessao(SESSAO), None);
    }

    #[test]
    fn guarda_ate_o_arquivo_mudar_e_confere_no_maximo_a_cada_intervalo() {
        let dir = tempfile::tempdir().unwrap();
        let pasta = dir.path().join("claude_app").join("claude-code-sessions").join("conta").join("org");
        gravar(&pasta, SESSAO, &format!(r#"{{"cliSessionId":"{CLI}"}}"#), 1_000);
        let mut s = SessoesDoApp::em(vec![dir.path().to_path_buf()]);
        assert_eq!(s.cli_da_sessao(SESSAO), Some(CLI.into()));
        // mudou, mas dentro do intervalo: o guardado
        gravar(&pasta, SESSAO, r#"{"cliSessionId":"aaaa"}"#, 2_000);
        assert_eq!(s.cli_da_sessao(SESSAO), Some(CLI.into()));
        s.reler_a_cada = Duration::ZERO;
        assert_eq!(s.cli_da_sessao(SESSAO), Some("aaaa".into()));
    }

    #[test]
    fn uma_pasta_nova_e_achada_depois_do_intervalo() {
        let dir = tempfile::tempdir().unwrap();
        let mut s = SessoesDoApp::em(vec![dir.path().to_path_buf()]);
        assert_eq!(s.cli_da_sessao(SESSAO), None, "nada ainda");
        // outra conta aparece: dentro do intervalo, não procura de novo
        let pasta = dir.path().join("claude_app").join("claude-code-sessions").join("outra").join("org");
        gravar(&pasta, SESSAO, &format!(r#"{{"cliSessionId":"{CLI}"}}"#), 1_000);
        assert_eq!(s.cli_da_sessao(SESSAO), None);
        s.procurar_pastas_a_cada = Duration::ZERO;
        assert_eq!(s.cli_da_sessao(SESSAO), Some(CLI.into()));
        // sem `LOCALAPPDATA` ou sem a pasta: nada, sem pânico
        assert_eq!(SessoesDoApp::em(vec![dir.path().join("nao-existe")]).cli_da_sessao(SESSAO), None);
    }
}
