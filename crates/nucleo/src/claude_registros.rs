// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! Leitura do transcript das sessões do Claude Code: o nome (o `customTitle` dado com `/rename` ou
//! no app; sem ele, o `aiTitle` que o Claude Code do terminal gera, 0.6.1) e a conta (o
//! `accountUuid` da linha `session-owner`, que sai daqui só como resumo, 0.6.1). Nenhum texto de
//! prompt ou de resposta é guardado: só as linhas desses três tipos são lidas.
//!
//! A leitura é **para a frente** (spec 012, US 012.1; como o `LeitorDoTranscript` do fim do
//! transcript): cada sessão guarda em memória até onde já leu e o que achou (`LeitorDoNome`), e
//! cada leitura lê só o que foi acrescentado, em linhas inteiras, em pedaços (`PEDACO`): o arquivo
//! nunca é montado inteiro na memória.

use std::fs::File;
use std::path::{Path, PathBuf};

use serde::Deserialize;
use std::io::{Read, Seek, SeekFrom};

/// O fim do arquivo lido primeiro (o nome mais novo fica no fim).
const CAUDA: u64 = 256 * 1024;
/// O começo do arquivo lido para achar a conta (a linha `session-owner` vem no início).
const CABECA: u64 = 256 * 1024;
/// O pedaço lido de cada vez (spec 012).
const PEDACO: usize = 1024 * 1024;
/// A linha mais longa que ainda é olhada: as três que importam são curtas; uma maior (o resultado
/// de uma ferramenta, uma imagem) é pulada, e a memória fica em uns dois pedaços, qualquer que
/// seja o tamanho do arquivo.
const LINHA_MAX: usize = 1024 * 1024;

#[derive(Deserialize)]
struct Linha {
    #[serde(rename = "type")]
    tipo: Option<String>,
    #[serde(rename = "customTitle")]
    titulo: Option<String>,
    #[serde(rename = "aiTitle")]
    titulo_ia: Option<String>,
    #[serde(rename = "accountUuid")]
    conta: Option<String>,
}

/// O que um transcript diz da sessão.
#[derive(Debug, Default, Clone, PartialEq)]
pub struct RegistroDaSessao {
    /// O último `customTitle` e, sem nenhum, o último `aiTitle`.
    pub titulo: Option<String>,
    /// O resumo (`fila::resumo_da_conta`) do `accountUuid` da linha `session-owner`; nunca o id.
    pub conta: Option<String>,
}

/// O que um trecho do transcript tem: o último `custom-title`, o último `ai-title` e a primeira
/// conta (já resumida).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
struct Achados {
    custom: Option<String>,
    ia: Option<String>,
    conta: Option<String>,
}

impl Achados {
    /// Uma linha inteira do transcript.
    fn olhar(&mut self, l: &str) {
        // só as linhas dos três tipos são abertas como JSON (as outras nem são lidas por inteiro)
        if !(l.contains("\"custom-title\"") || l.contains("\"ai-title\"") || l.contains("\"session-owner\"")) {
            return;
        }
        let Ok(x) = serde_json::from_str::<Linha>(l) else { return };
        let nao_vazio = |t: Option<String>| t.filter(|t| !t.trim().is_empty());
        match x.tipo.as_deref() {
            Some("custom-title") => {
                if let Some(t) = nao_vazio(x.titulo) {
                    self.custom = Some(t);
                }
            }
            Some("ai-title") => {
                if let Some(t) = nao_vazio(x.titulo_ia) {
                    self.ia = Some(t);
                }
            }
            Some("session-owner") if self.conta.is_none() => self.conta = fila::resumo_da_conta(x.conta.as_deref()),
            _ => {}
        }
    }

    /// O que veio depois (`novos`) vence nos nomes; a conta fica a primeira.
    fn juntar(&mut self, novos: Achados) {
        self.custom = novos.custom.or(self.custom.take());
        self.ia = novos.ia.or(self.ia.take());
        self.conta = self.conta.take().or(novos.conta);
    }
}

/// Lê `f` de `inicio` a `fim` em pedaços de `pedaco` bytes e passa cada linha inteira a `linha`.
/// `no_meio`: `inicio` cai no meio de uma linha, que é pulada (sem olhar o byte de antes: se
/// `inicio` for o começo exato de uma linha, ela é pulada inteira, como no código de antes; um
/// `customTitle` perdido ali só leva à leitura do arquivo inteiro). A linha mais longa que
/// `LINHA_MAX` é pulada também. Devolve até onde as linhas inteiras foram (a linha incompleta no fim fica para
/// a próxima leitura).
fn ler_linhas(f: &mut File, inicio: u64, fim: u64, no_meio: bool, pedaco: usize, mut linha: impl FnMut(&str)) -> std::io::Result<u64> {
    f.seek(SeekFrom::Start(inicio))?;
    let total = fim.saturating_sub(inicio);
    let mut f = Read::by_ref(f).take(total);
    // a leitura para a frente de poucos KB não aloca o pedaço inteiro
    let mut buf = vec![0u8; pedaco.min(usize::try_from(total).unwrap_or(usize::MAX)).max(1)];
    // o começo da linha que veio de pedaços anteriores
    let mut resto: Vec<u8> = Vec::new();
    // dentro de uma linha que não é olhada (a cortada no começo, a longa demais)
    let mut pulando = no_meio;
    let (mut pos, mut ate) = (inicio, inicio);
    loop {
        let n = match f.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => n,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e),
        };
        let b = &buf[..n];
        match (b.iter().position(|c| *c == b'\n'), b.iter().rposition(|c| *c == b'\n')) {
            (Some(i), Some(j)) => {
                // a linha que vinha dos pedaços anteriores termina aqui
                if !pulando {
                    resto.extend_from_slice(&b[..i]);
                    if resto.len() <= LINHA_MAX {
                        linha(&String::from_utf8_lossy(&resto));
                    }
                }
                resto.clear();
                pulando = false;
                // as linhas inteiras do meio do pedaço, de uma vez
                if j > i {
                    String::from_utf8_lossy(&b[i + 1..j]).lines().for_each(&mut linha);
                }
                ate = pos + j as u64 + 1;
                resto.extend_from_slice(&b[j + 1..]);
            }
            _ if pulando => {}
            _ => {
                // nenhuma linha termina neste pedaço
                resto.extend_from_slice(b);
                if resto.len() > LINHA_MAX {
                    resto = Vec::new();
                    pulando = true;
                }
            }
        }
        pos += n as u64;
    }
    Ok(ate)
}

/// O que já foi lido do transcript de uma sessão para o nome e a conta (spec 012, US 012.1), só
/// em memória: até onde, o último `custom-title`, o último `ai-title` e a primeira conta.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct LeitorDoNome {
    /// Até onde já leu (o começo da próxima linha); `None` = ainda não leu.
    pub offset: Option<u64>,
    /// O arquivo lido: outro no lugar recomeça.
    arquivo: Option<PathBuf>,
    achados: Achados,
}

impl LeitorDoNome {
    /// O nome (o último `customTitle`; sem nenhum, o último `aiTitle`) e a conta, pelo que já foi
    /// lido.
    pub fn registro(&self) -> RegistroDaSessao {
        let a = &self.achados;
        RegistroDaSessao { titulo: a.custom.clone().or_else(|| a.ia.clone()), conta: a.conta.clone() }
    }

    /// Lê o que foi acrescentado ao transcript desde a última leitura e devolve o que ele diz até
    /// aqui. `quer_conta`: a sessão ainda não tem conta (a do hook vence; sem ela, a do
    /// transcript). Na primeira leitura, a cauda (`CAUDA`): com um `customTitle` nela, o leitor
    /// fica no fim do arquivo (e a conta pedida que não estava na cauda vem do começo, `CABECA`);
    /// sem, o arquivo inteiro uma vez, em pedaços (o `customTitle` antigo vence o `aiTitle` novo).
    /// O arquivo que encolheu (outro no lugar) ou outro caminho recomeça; o que não abre fica como
    /// estava.
    pub fn ler(&mut self, transcript: &Path, quer_conta: bool) -> RegistroDaSessao {
        let _ = self.ler_com(transcript, quer_conta, PEDACO);
        self.registro()
    }

    /// `ler` com pedaços de `pedaco` bytes. Com erro no meio, nada muda.
    fn ler_com(&mut self, transcript: &Path, quer_conta: bool, pedaco: usize) -> std::io::Result<()> {
        let mut f = File::open(transcript)?;
        let tamanho = f.metadata()?.len();
        let mesmo = self.arquivo.as_deref() == Some(transcript);
        let mut novo = match self.offset {
            Some(o) if mesmo && o == tamanho => return Ok(()),
            // outro caminho, ou encolheu (outro arquivo no lugar): recomeça
            Some(o) if !mesmo || o > tamanho => LeitorDoNome::default(),
            _ => self.clone(),
        };
        novo.arquivo = Some(transcript.to_path_buf());
        let mut lidos = Achados::default();
        let ate = match novo.offset {
            Some(o) => ler_linhas(&mut f, o, tamanho, false, pedaco, |l| lidos.olhar(l))?,
            None => {
                let inicio = tamanho.saturating_sub(CAUDA);
                // a primeira linha da cauda é pulada mesmo se começar exatamente em `inicio` (veja
                // `ler_linhas`): sem `customTitle` na cauda, o arquivo inteiro é lido abaixo
                let ate = ler_linhas(&mut f, inicio, tamanho, inicio > 0, pedaco, |l| lidos.olhar(l))?;
                if inicio > 0 && lidos.custom.is_none() {
                    // o `customTitle` pode estar antes da cauda: o arquivo inteiro, uma vez
                    lidos = Achados::default();
                    ler_linhas(&mut f, 0, tamanho, false, pedaco, |l| lidos.olhar(l))?
                } else {
                    if inicio > 0 && quer_conta && lidos.conta.is_none() {
                        // a conta vem no começo
                        let mut cabeca = Achados::default();
                        ler_linhas(&mut f, 0, CABECA.min(tamanho), false, pedaco, |l| cabeca.olhar(l))?;
                        lidos.conta = cabeca.conta;
                    }
                    ate
                }
            }
        };
        novo.achados.juntar(lidos);
        novo.offset = Some(ate);
        *self = novo;
        Ok(())
    }
}

/// O nome e a conta da sessão, lidos de uma vez (um `LeitorDoNome` novo). `quer_conta`: a
/// sessão ainda não tem conta.
pub fn registro_da_sessao(transcript: &Path, quer_conta: bool) -> RegistroDaSessao {
    LeitorDoNome::default().ler(transcript, quer_conta)
}

/// O `oauthAccount` do `~/.claude.json` (só os campos do rótulo).
#[derive(Deserialize)]
struct ClaudeJson {
    #[serde(rename = "oauthAccount")]
    conta: Option<OauthAccount>,
}

#[derive(Deserialize)]
struct OauthAccount {
    #[serde(rename = "accountUuid")]
    id: Option<String>,
    #[serde(rename = "displayName")]
    nome: Option<String>,
    #[serde(rename = "emailAddress")]
    email: Option<String>,
    #[serde(rename = "organizationType")]
    tipo: Option<String>,
    #[serde(rename = "billingType")]
    cobranca: Option<String>,
}

/// O e-mail mascarado: as duas primeiras letras, "•••" e o domínio ("ni•••@exemplo.com").
pub fn email_mascarado(email: &str) -> Option<String> {
    let (nome, dominio) = email.trim().split_once('@')?;
    if nome.is_empty() || dominio.is_empty() {
        return None;
    }
    // as duas primeiras letras; num nome curto, menos (revisão M5: nunca o nome inteiro)
    let n = nome.chars().count();
    let inicio: String = nome.chars().take(if n > 2 { 2 } else { n - 1 }).collect();
    Some(format!("{inicio}•••@{dominio}"))
}

/// O plano pelo `organizationType` ("claude_pro" → "Pro"); sem ele, pelo `billingType` só quando
/// diz algo (o "stripe_subscription" não diz qual plano).
pub fn nome_do_plano(tipo: Option<&str>, cobranca: Option<&str>) -> Option<String> {
    let bonito = |s: &str| {
        let s = s.trim().trim_start_matches("claude_").replace('_', " ");
        let mut c = s.chars();
        c.next().map(|p| p.to_uppercase().chain(c).collect::<String>())
    };
    match tipo.map(str::trim).filter(|t| !t.is_empty()) {
        Some(t) => bonito(t),
        None => cobranca.map(str::trim).filter(|c| !c.is_empty() && !c.contains("subscription")).and_then(bonito),
    }
}

/// O rótulo da conta do `~/.claude.json` (do Windows ou de uma distro; 0.6.1): o resumo do
/// `accountUuid` (para achar a conta já vista, sem nunca guardar o id) e "Nome · ni•••@dominio ·
/// Pro". Sem `oauthAccount` (ou sem id), nada.
pub fn rotulo_da_conta(claude_json: &Path) -> Option<(String, String)> {
    let bytes = std::fs::read(claude_json).ok()?;
    let c = serde_json::from_slice::<ClaudeJson>(&bytes).ok()?.conta?;
    let resumo = fila::resumo_da_conta(c.id.as_deref())?;
    let partes: Vec<String> = [
        c.nome.map(|n| n.trim().to_string()).filter(|n| !n.is_empty()),
        c.email.as_deref().and_then(email_mascarado),
        nome_do_plano(c.tipo.as_deref(), c.cobranca.as_deref()),
    ]
    .into_iter()
    .flatten()
    .collect();
    (!partes.is_empty()).then(|| (resumo, partes.join(" · ")))
}

/// Só o nome (o `customTitle`; sem ele, o `aiTitle`).
pub fn titulo_da_sessao(transcript: &Path) -> Option<String> {
    registro_da_sessao(transcript, false).titulo
}

#[cfg(test)]
mod testes {
    use super::*;
    use std::fs;

    #[test]
    fn titulo_vem_do_ultimo_custom_title() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("s.jsonl");
        fs::write(
            &p,
            concat!(
                "{\"type\":\"user\",\"message\":\"oi\"}\n",
                "{\"type\":\"custom-title\",\"customTitle\":\"Primeiro\",\"sessionId\":\"a\"}\n",
                "{\"type\":\"assistant\",\"message\":\"ola\"}\n",
                "{\"type\":\"custom-title\",\"customTitle\":\"Spec 018: segundo\",\"sessionId\":\"a\"}\n",
                "{\"type\":\"user\",\"message\":\"fim\"}\n",
            ),
        )
        .unwrap();
        assert_eq!(titulo_da_sessao(&p).as_deref(), Some("Spec 018: segundo"));
    }

    #[test]
    fn sem_titulo_retorna_none() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("s.jsonl");
        fs::write(&p, "{\"type\":\"user\",\"message\":\"oi\"}\n").unwrap();
        assert_eq!(titulo_da_sessao(&p), None);
        assert_eq!(titulo_da_sessao(&d.path().join("nao-existe.jsonl")), None);
        assert_eq!(registro_da_sessao(&d.path().join("nao-existe.jsonl"), true), RegistroDaSessao::default());
    }

    #[test]
    fn titulo_antigo_fora_da_cauda_e_achado_no_arquivo_inteiro() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("s.jsonl");
        let mut s = String::from("{\"type\":\"custom-title\",\"customTitle\":\"Antigo\"}\n");
        let linha = format!("{{\"type\":\"user\",\"message\":\"{}\"}}\n", "x".repeat(1000));
        for _ in 0..400 {
            s.push_str(&linha);
        }
        fs::write(&p, s).unwrap();
        assert_eq!(titulo_da_sessao(&p).as_deref(), Some("Antigo"));
    }

    // ---- 0.6.1: o `aiTitle` do terminal e a conta pelo `session-owner` ----

    #[test]
    fn sem_custom_title_vale_o_ultimo_ai_title() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("s.jsonl");
        fs::write(
            &p,
            concat!(
                "{\"type\":\"ai-title\",\"aiTitle\":\"Primeiro\",\"sessionId\":\"a\"}\n",
                "{\"type\":\"user\",\"message\":\"oi\"}\n",
                "{\"type\":\"ai-title\",\"aiTitle\":\"Arrumar o login\",\"sessionId\":\"a\"}\n",
                "{\"type\":\"ai-title\",\"aiTitle\":\"   \",\"sessionId\":\"a\"}\n",
            ),
        )
        .unwrap();
        assert_eq!(titulo_da_sessao(&p).as_deref(), Some("Arrumar o login"));
    }

    #[test]
    fn o_custom_title_vence_o_ai_title_mesmo_mais_antigo() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("s.jsonl");
        fs::write(
            &p,
            concat!(
                "{\"type\":\"custom-title\",\"customTitle\":\"Meu nome\"}\n",
                "{\"type\":\"ai-title\",\"aiTitle\":\"Gerado\"}\n",
            ),
        )
        .unwrap();
        assert_eq!(titulo_da_sessao(&p).as_deref(), Some("Meu nome"));
        // fora da cauda: o arquivo inteiro é lido, e o antigo ainda vence
        let mut s = String::from("{\"type\":\"custom-title\",\"customTitle\":\"Antigo\"}\n");
        let linha = format!("{{\"type\":\"user\",\"message\":\"{}\"}}\n", "x".repeat(1000));
        for _ in 0..400 {
            s.push_str(&linha);
        }
        s.push_str("{\"type\":\"ai-title\",\"aiTitle\":\"Novo gerado\"}\n");
        fs::write(&p, s).unwrap();
        assert_eq!(titulo_da_sessao(&p).as_deref(), Some("Antigo"));
    }

    #[test]
    fn a_conta_sai_do_session_owner_so_como_resumo() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("s.jsonl");
        let uuid = "0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0";
        fs::write(
            &p,
            format!(
                "{{\"type\":\"session-owner\",\"accountUuid\":\"{uuid}\",\"organizationUuid\":\"x\",\"sessionId\":\"a\"}}\n\
                 {{\"type\":\"ai-title\",\"aiTitle\":\"Tarefa\"}}\n"
            ),
        )
        .unwrap();
        let r = registro_da_sessao(&p, true);
        assert_eq!(r.titulo.as_deref(), Some("Tarefa"));
        assert_eq!(r.conta, fila::resumo_da_conta(Some(uuid)));
        assert!(!r.conta.as_deref().unwrap().contains("0f1e"), "nunca o id");
    }

    #[test]
    fn o_rotulo_da_conta_tem_nome_email_mascarado_e_plano_e_nunca_o_id() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join(".claude.json");
        let uuid = "0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0";
        fs::write(
            &p,
            format!(
                "{{\"numStartups\":3,\"projects\":{{}},\"oauthAccount\":{{\"accountUuid\":\"{uuid}\",\"emailAddress\":\"ana.souza@exemplo.com\",\
                 \"organizationUuid\":\"x\",\"displayName\":\"Ana\",\"organizationType\":\"claude_max\",\"billingType\":\"stripe_subscription\",\
                 \"organizationName\":\"Org da Ana\"}}}}"
            ),
        )
        .unwrap();
        let (resumo, rotulo) = rotulo_da_conta(&p).unwrap();
        assert_eq!(Some(resumo), fila::resumo_da_conta(Some(uuid)));
        assert_eq!(rotulo, "Ana · an•••@exemplo.com · Max");
        assert!(!rotulo.contains("souza") && !rotulo.contains("0f1e"));
        // sem a conta (deslogado) ou sem o arquivo: nada
        fs::write(&p, "{\"numStartups\":3}").unwrap();
        assert_eq!(rotulo_da_conta(&p), None);
        assert_eq!(rotulo_da_conta(&d.path().join("nao-existe.json")), None);
        assert_eq!(nome_do_plano(Some("claude_pro"), None).as_deref(), Some("Pro"));
        assert_eq!(nome_do_plano(Some("claude_team"), Some("x")).as_deref(), Some("Team"));
        assert_eq!(nome_do_plano(None, Some("stripe_subscription")), None);
        assert_eq!(email_mascarado("a@b.c").as_deref(), Some("•••@b.c"));
        assert_eq!(email_mascarado("ab@b.c").as_deref(), Some("a•••@b.c"));
        assert_eq!(email_mascarado("abc@b.c").as_deref(), Some("ab•••@b.c"));
        assert_eq!(email_mascarado("sem-arroba"), None);
    }

    #[test]
    fn a_conta_no_comeco_de_um_transcript_grande_com_o_nome_no_fim() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("s.jsonl");
        let uuid = "0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0";
        let mut s = format!("{{\"type\":\"session-owner\",\"accountUuid\":\"{uuid}\"}}\n");
        let linha = format!("{{\"type\":\"user\",\"message\":\"{}\"}}\n", "x".repeat(1000));
        for _ in 0..600 {
            s.push_str(&linha);
        }
        s.push_str("{\"type\":\"custom-title\",\"customTitle\":\"No fim\"}\n");
        fs::write(&p, s).unwrap();
        let r = registro_da_sessao(&p, true);
        assert_eq!((r.titulo.as_deref(), r.conta), (Some("No fim"), fila::resumo_da_conta(Some(uuid))));
        // sem pedir a conta, o começo nem é lido
        assert_eq!(registro_da_sessao(&p, false).conta, None);
    }

    // ---- spec 012 (US 012.1): o leitor do nome lê para a frente ----

    fn custom(t: &str) -> String {
        format!("{}\n", serde_json::json!({"type": "custom-title", "customTitle": t, "sessionId": "a"}))
    }
    fn ia(t: &str) -> String {
        format!("{}\n", serde_json::json!({"type": "ai-title", "aiTitle": t, "sessionId": "a"}))
    }
    /// Linhas comuns (que não são de nenhum dos três tipos) até passar de `bytes`.
    fn comuns(bytes: usize) -> String {
        let linha = format!("{{\"type\":\"assistant\",\"message\":{{\"content\":\"{}\"}}}}\n", "x".repeat(2_000));
        linha.repeat(bytes / linha.len() + 1)
    }
    fn acrescentar(p: &std::path::Path, texto: &str) {
        use std::io::Write;
        fs::OpenOptions::new().append(true).open(p).unwrap().write_all(texto.as_bytes()).unwrap();
    }
    fn tamanho(p: &std::path::Path) -> u64 {
        fs::metadata(p).unwrap().len()
    }

    #[test]
    fn o_custom_title_do_comeco_vence_o_ai_title_do_fim_e_o_leitor_segue_para_a_frente() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("s.jsonl");
        // uns 3 MB: o `custom-title` fica bem antes da cauda
        fs::write(&p, custom("Primeiro") + &comuns(3 * 1024 * 1024) + &ia("Gerado no fim")).unwrap();
        let mut l = LeitorDoNome::default();
        assert_eq!(l.ler(&p, false).titulo.as_deref(), Some("Primeiro"));
        assert_eq!(l.offset, Some(tamanho(&p)), "leu até o fim");
        // a segunda leitura só lê o acrescentado: o começo trocado no lugar (o mesmo tamanho) nem é
        // visto
        let texto = fs::read_to_string(&p).unwrap().replacen("Primeiro", "Trocado!", 1);
        fs::write(&p, texto).unwrap();
        acrescentar(&p, &ia("Outro gerado"));
        assert_eq!(l.ler(&p, false).titulo.as_deref(), Some("Primeiro"), "o ai-title novo não vence o custom");
        assert_eq!(l.offset, Some(tamanho(&p)));
        // um `custom-title` novo vence
        acrescentar(&p, &(comuns(10_000) + &custom("Spec 018: segundo")));
        assert_eq!(l.ler(&p, false).titulo.as_deref(), Some("Spec 018: segundo"));
        // nada novo: fica como está
        assert_eq!(l.ler(&p, false).titulo.as_deref(), Some("Spec 018: segundo"));
    }

    #[test]
    fn a_linha_cortada_no_fim_entra_na_leitura_seguinte() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("s.jsonl");
        fs::write(&p, ia("Gerado")).unwrap();
        let mut l = LeitorDoNome::default();
        assert_eq!(l.ler(&p, false).titulo.as_deref(), Some("Gerado"));
        let antes = tamanho(&p);
        // o Claude Code ainda escrevendo a linha
        let linha = custom("Meu nome");
        let (metade, resto) = linha.split_at(linha.len() / 2);
        acrescentar(&p, metade);
        assert_eq!(l.ler(&p, false).titulo.as_deref(), Some("Gerado"));
        assert_eq!(l.offset, Some(antes), "a linha incompleta fica para a próxima");
        acrescentar(&p, resto.trim_end_matches('\n'));
        assert_eq!(l.ler(&p, false).titulo.as_deref(), Some("Gerado"), "ainda sem o fim da linha");
        acrescentar(&p, "\n");
        assert_eq!(l.ler(&p, false).titulo.as_deref(), Some("Meu nome"));
        assert_eq!(l.offset, Some(tamanho(&p)));
    }

    #[test]
    fn o_arquivo_que_encolheu_recomeca_do_zero() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("s.jsonl");
        fs::write(&p, custom("Antigo") + &comuns(400 * 1024)).unwrap();
        let mut l = LeitorDoNome::default();
        assert_eq!(l.ler(&p, false).titulo.as_deref(), Some("Antigo"));
        // outro arquivo no lugar, menor
        fs::write(&p, ia("Outro")).unwrap();
        assert_eq!(l.ler(&p, false).titulo.as_deref(), Some("Outro"));
        assert_eq!(l.offset, Some(tamanho(&p)));
        // o arquivo que sumiu: fica como estava
        fs::remove_file(&p).unwrap();
        assert_eq!(l.ler(&p, false).titulo.as_deref(), Some("Outro"));
    }

    #[test]
    fn outro_arquivo_recomeca_do_zero() {
        // o transcript da sessão mudou de caminho: o leitor não segue no outro do meio
        let d = tempfile::tempdir().unwrap();
        let (a, b) = (d.path().join("a.jsonl"), d.path().join("b.jsonl"));
        fs::write(&a, custom("Do primeiro") + &comuns(10_000)).unwrap();
        fs::write(&b, custom("Do segundo") + &comuns(50_000)).unwrap();
        let mut l = LeitorDoNome::default();
        assert_eq!(l.ler(&a, false).titulo.as_deref(), Some("Do primeiro"));
        assert_eq!(l.ler(&b, false).titulo.as_deref(), Some("Do segundo"));
        assert_eq!(l.offset, Some(tamanho(&b)));
    }

    #[test]
    fn a_conta_vem_do_comeco_quando_o_nome_esta_na_cauda() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("s.jsonl");
        let uuid = "0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0";
        let dono = format!("{}\n", serde_json::json!({"type": "session-owner", "accountUuid": uuid}));
        fs::write(&p, dono + &comuns(600 * 1024) + &custom("No fim")).unwrap();
        let r = LeitorDoNome::default().ler(&p, true);
        assert_eq!((r.titulo.as_deref(), r.conta), (Some("No fim"), fila::resumo_da_conta(Some(uuid))));
        // sem pedir a conta, o começo nem é lido
        let mut l = LeitorDoNome::default();
        assert_eq!(l.ler(&p, false).conta, None);
        assert_eq!(l.offset, Some(tamanho(&p)), "o leitor fica no fim do arquivo");
        // sem `custom-title` na cauda: o arquivo inteiro, e a conta vem junto
        fs::write(&p, format!("{}\n", serde_json::json!({"type": "session-owner", "accountUuid": uuid})) + &comuns(600 * 1024) + &ia("Gerado")).unwrap();
        let r = LeitorDoNome::default().ler(&p, true);
        assert_eq!((r.titulo.as_deref(), r.conta), (Some("Gerado"), fila::resumo_da_conta(Some(uuid))));
    }

    #[test]
    fn a_linha_que_atravessa_dois_pedacos_nao_se_perde() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("s.jsonl");
        // o `custom-title` atravessa o limite do primeiro pedaço de 1 MB, fora da cauda
        let mut antes = comuns(PEDACO - 10_000);
        // uma linha comum que vai até 30 bytes antes do limite (`{"p":""}` e o fim de linha: 9)
        antes.push_str(&format!("{{\"p\":\"{}\"}}\n", "y".repeat(PEDACO - 30 - antes.len() - 9)));
        let texto = antes.clone() + &custom("Atravessa") + &comuns(600 * 1024) + &ia("Gerado");
        assert_eq!(antes.len(), PEDACO - 30, "a linha do nome cruza o limite");
        fs::write(&p, &texto).unwrap();
        assert_eq!(LeitorDoNome::default().ler(&p, false).titulo.as_deref(), Some("Atravessa"));
        // com pedaços minúsculos, toda linha atravessa algum limite (num arquivo pequeno), na
        // primeira leitura e na seguinte
        let p = d.path().join("pequeno.jsonl");
        for pedaco in [1, 7, 64, 1_000] {
            fs::write(&p, comuns(5_000) + &custom("Atravessa") + &comuns(5_000) + &ia("Gerado")).unwrap();
            let mut l = LeitorDoNome::default();
            l.ler_com(&p, false, pedaco).unwrap();
            assert_eq!(l.registro().titulo.as_deref(), Some("Atravessa"), "pedaço de {pedaco}");
            assert_eq!(l.offset, Some(tamanho(&p)));
            acrescentar(&p, &(comuns(3_000) + &custom("Outro") + &ia("Mais um")));
            l.ler_com(&p, false, pedaco).unwrap();
            assert_eq!(l.registro().titulo.as_deref(), Some("Outro"), "pedaço de {pedaco}");
            assert_eq!(l.offset, Some(tamanho(&p)));
        }
    }

    #[test]
    fn a_linha_longa_demais_e_pulada_sem_perder_a_seguinte() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("s.jsonl");
        // uma linha de 3 MB (o resultado de uma ferramenta, uma imagem) antes do nome
        let longa = format!("{{\"type\":\"user\",\"message\":\"{}\"}}\n", "x".repeat(3 * 1024 * 1024));
        fs::write(&p, longa.clone() + &custom("Depois da longa") + &comuns(400 * 1024)).unwrap();
        assert_eq!(LeitorDoNome::default().ler(&p, false).titulo.as_deref(), Some("Depois da longa"));
        // e no meio da leitura para a frente
        let mut l = LeitorDoNome::default();
        l.ler(&p, false);
        acrescentar(&p, &(longa + &custom("Novo")));
        assert_eq!(l.ler(&p, false).titulo.as_deref(), Some("Novo"));
        assert_eq!(l.offset, Some(tamanho(&p)));
    }
}
