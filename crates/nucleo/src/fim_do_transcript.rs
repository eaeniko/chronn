// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! O fim do transcript de uma sessão do Claude Code (rodada 13): a interrupção (o stop na
//! conversa, que não chama o hook `Stop`) e as tarefas em segundo plano (spec 035: as que contam).
//!
//! A leitura é **para a frente** (revisão da rodada 13): cada sessão guarda em memória até onde já
//! leu (`LeitorDoTranscript::offset`) e as tarefas, com o instante do lançamento e o da notificação
//! de fim. Na primeira vez, começa dos últimos `PRIMEIRA_LEITURA` bytes; depois, lê só o que foi
//! acrescentado, e só quando o tamanho muda. A linha incompleta no fim fica para a próxima
//! leitura; se o arquivo encolher, recomeça. Nada do texto sai daqui: só o instante da
//! interrupção, os ids das tarefas (marcadores do próprio Claude Code) e os instantes, e só em
//! memória.
//!
//! Os marcadores:
//! - **interrupção:** uma mensagem do usuário (`type: "user"`) cujo texto começa com
//!   `[Request interrupted by user` (`[Request interrupted by user]` ou `[Request interrupted by
//!   user for tool use]`), com o `timestamp` da linha;
//! - **comando em segundo plano pedido:** o `tool_use` de uma linha `type: "assistant"` com
//!   `input.run_in_background: true` e o `input.command` em texto (`Bash` ou `PowerShell`). O
//!   comando só é olhado para dizer se parece um servidor (`parece_servidor`) e é jogado fora na
//!   hora: fica só o id do `tool_use` e essa resposta;
//! - **tarefa lançada:** o resultado de uma ferramenta (numa linha `type: "user"`) que começa com
//!   `Command running in background with ID: <id>` (comando de shell, ligado ao pedido pelo
//!   `tool_use_id`) ou com `Async agent launched successfully`, com o `agentId: <id>` (subagente);
//! - **tarefa terminada:** uma `<task-notification>` com `<task-id>…</task-id>` igual ao id, num
//!   dos três formatos do Claude Code: `type: "queue-operation"` com `operation: "enqueue"` e o
//!   `content`; `type: "user"` com o `message.content` em texto; ou `attachment.type:
//!   "queued_command"` com o `prompt`. Em qualquer outra linha (`assistant`, `api-request-blob`…)
//!   o mesmo texto não vale.
//!
//! Contam (spec 035, decisão 10, opção A): o subagente, por até `TAREFA_MAX_MS` do lançamento, e o
//! comando de shell que não parece servidor, por até `COMANDO_MAX_MS`. O comando que parece
//! servidor (ou cujo pedido não foi visto, antes dos 2 MB da primeira leitura) não é guardado: não
//! conta nem vira etiqueta. A tarefa que parou de contar fica guardada por `GUARDA_MS` (o motor
//! precisa do instante para fechar o trecho) e depois é esquecida de vez.

use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

use serde_json::Value;

use crate::motor::TarefaQueConta;
use crate::tempo::{Ms, MIN};

/// Na primeira leitura de uma sessão, de onde começar: os últimos 2 MB.
pub const PRIMEIRA_LEITURA: u64 = 2 * 1024 * 1024;
/// O teto do subagente em segundo plano: conta até 2 h do lançamento.
pub const TAREFA_MAX_MS: Ms = 2 * 60 * MIN;
/// O teto do comando de shell em segundo plano: conta até 30 min do lançamento.
pub const COMANDO_MAX_MS: Ms = 30 * MIN;
/// Quanto a tarefa que parou de contar fica guardada (cobre o `sessao_parada_s` de até 24 h do
/// modo desenvolvedor, que o motor espera pelo turno acordado).
pub const GUARDA_MS: Ms = 25 * 60 * MIN;
/// Quantos pedidos de comando em segundo plano ficam esperando o resultado (só o id e a resposta).
const PEDIDOS_MAX: usize = 64;

const INTERRUPCAO: &str = "[Request interrupted by user";
const COMANDO_EM_SEGUNDO_PLANO: &str = "Command running in background with ID:";
const SUBAGENTE: &str = "Async agent launched successfully";
const NOTIFICACAO: &str = "<task-notification>";
const PEDIDO: &str = "run_in_background";

/// Uma tarefa em segundo plano que conta, lançada numa sessão.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Tarefa {
    /// O id do Claude Code (o da notificação de fim).
    pub id: String,
    /// Subagente (teto de 2 h) ou comando de shell (teto de 30 min).
    pub subagente: bool,
    pub lancada: Ms,
    /// O instante da notificação de fim, se já veio.
    pub terminou: Option<Ms>,
}

impl Tarefa {
    pub fn teto(&self) -> Ms {
        self.lancada + if self.subagente { TAREFA_MAX_MS } else { COMANDO_MAX_MS }
    }

    pub fn que_conta(&self) -> TarefaQueConta {
        TarefaQueConta { lancada: self.lancada, teto: self.teto(), terminou: self.terminou, subagente: self.subagente }
    }
}

/// O que já foi lido do transcript de uma sessão (só em memória).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct LeitorDoTranscript {
    /// Até onde já leu (o começo da próxima linha); `None` = ainda não leu.
    pub offset: Option<u64>,
    /// As tarefas que contam, lançadas e ainda guardadas.
    pub tarefas: Vec<Tarefa>,
    /// Os pedidos de comando em segundo plano ainda sem o resultado: (id do `tool_use`, parece
    /// servidor). Nada do comando.
    pedidos: Vec<(String, bool)>,
}

/// O comando parece um servidor ou um vigia (spec 035, US 035.2): fica rodando até alguém parar,
/// então não conta. Pelas palavras do comando (separadas por espaço, `;`, `&`, `|`, `:`, parênteses,
/// aspas e crases), sem diferenciar maiúsculas; o script logo depois de um interpretador vale
/// também pelo nome sem a pasta e sem a extensão (`node ./server.js` → `server`). Só em memória: a
/// resposta é tudo o que fica.
pub fn parece_servidor(comando: &str) -> bool {
    let mut palavras: Vec<String> = comando
        .split(|c: char| c.is_whitespace() || matches!(c, ';' | '&' | '|' | ':' | '(' | ')' | '"' | '\'' | '`'))
        .filter(|p| !p.is_empty())
        .map(str::to_lowercase)
        .collect();
    const SCRIPTS: &[&str] = &[".js", ".mjs", ".cjs", ".ts", ".mts", ".py", ".rb", ".php", ".go", ".sh", ".ps1"];
    const INTERPRETADORES: &[&str] = &["node", "python", "python3", "py", "ruby", "php", "go", "bun", "deno", "tsx", "ts-node", "bash", "sh", "pwsh", "powershell"];
    // o script é a primeira palavra depois do interpretador que não é opção nem `run`
    // (`go run server.go`); o nome dele em outro lugar (`eslint src/server.ts`) não conta
    let nomes: Vec<String> = palavras
        .iter()
        .enumerate()
        .filter(|(_, p)| INTERPRETADORES.contains(&p.trim_end_matches(".exe")))
        .filter_map(|(i, _)| palavras[i + 1..].iter().find(|p| !p.starts_with('-') && p.as_str() != "run"))
        .filter_map(|p| {
            let nome = p.rsplit(['/', '\\']).next().unwrap_or(p);
            SCRIPTS.iter().find_map(|e| nome.strip_suffix(e)).filter(|n| !n.is_empty()).map(str::to_string)
        })
        .collect();
    palavras.extend(nomes);
    let tem = |p: &str| palavras.iter().any(|x| x == p);
    // os que vigiam com `-w` (o `-w` sozinho é comum: `grep -w`, `wc -w`; no `jest` é o número de
    // processos)
    const COM_W: &[&str] = &["tsc", "webpack", "rollup", "esbuild", "sass", "babel", "mocha", "tailwindcss", "postcss"];
    const SOZINHAS: &[&str] = &[
        "dev",
        "serve",
        "server",
        "start",
        "watch",
        "preview",
        "--watch",
        "--serve",
        "--hot",
        "--watchall",
        "runserver",
        "http.server",
        "http-server",
        "live-server",
        "nodemon",
        "webpack-dev-server",
        "jupyter",
        "uvicorn",
        "gunicorn",
    ];
    SOZINHAS.iter().any(|p| tem(p))
        || ((tem("vite") || tem("storybook")) && !tem("build"))
        || (tem("flask") && tem("run"))
        || (tem("-w") && COM_W.iter().any(|p| tem(p)))
        || (tem("php") && tem("-s"))
        || (tem("compose") && tem("up") && !tem("-d") && !tem("--detach"))
        || (tem("tail") && (tem("-f") || tem("--follow")))
        || ((tem("get-content") || tem("gc")) && tem("-wait"))
}

/// Os textos de uma mensagem: `content` como texto, ou os `text` dos itens dela.
fn textos(conteudo: &Value) -> Vec<&str> {
    match conteudo {
        Value::String(s) => vec![s.as_str()],
        Value::Array(v) => v.iter().filter_map(|i| i.get("text").and_then(Value::as_str)).collect(),
        _ => vec![],
    }
}

/// O id logo depois de `marca` no texto (letras, números, `-` e `_`, pulando `:`, `"`, espaço).
fn id_depois(texto: &str, marca: &str) -> Option<String> {
    let resto = &texto[texto.find(marca)? + marca.len()..];
    let resto = resto.trim_start_matches([':', '"', ' ', '\\', '=']);
    let id: String = resto.chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_').collect();
    (!id.is_empty()).then_some(id)
}

/// O texto da notificação de fim de tarefa, se a linha é uma, num dos três formatos.
fn notificacao(v: &Value) -> Option<&str> {
    fn s(x: Option<&Value>) -> Option<&str> {
        x.and_then(Value::as_str)
    }
    let texto = match s(v.get("type")) {
        Some("queue-operation") if s(v.get("operation")) == Some("enqueue") => s(v.get("content")),
        Some("user") => s(v.get("message").and_then(|m| m.get("content"))),
        _ => v.get("attachment").filter(|a| s(a.get("type")) == Some("queued_command")).and_then(|a| s(a.get("prompt"))),
    }?;
    texto.starts_with(NOTIFICACAO).then_some(texto)
}

/// O id entre `<task-id>` e `</task-id>`.
fn id_da_notificacao(texto: &str) -> Option<&str> {
    let ini = texto.find("<task-id>")? + "<task-id>".len();
    let fim = texto[ini..].find("</task-id>")? + ini;
    Some(texto[ini..fim].trim())
}

impl LeitorDoTranscript {
    /// Linhas inteiras novas. Devolve o instante da última interrupção nelas. `agora`: o
    /// lançamento e a notificação sem `timestamp` contam deste instante.
    pub fn processar(&mut self, texto: &str, agora: Ms) -> Option<Ms> {
        let mut interrupcao = None;
        for l in texto.lines() {
            if !l.contains(INTERRUPCAO)
                && !l.contains(COMANDO_EM_SEGUNDO_PLANO)
                && !l.contains(SUBAGENTE)
                && !l.contains(NOTIFICACAO)
                && !l.contains(PEDIDO)
            {
                continue;
            }
            let Ok(v) = serde_json::from_str::<Value>(l) else { continue };
            let em = v
                .get("timestamp")
                .and_then(Value::as_str)
                .and_then(|t| chrono::DateTime::parse_from_rfc3339(t).ok())
                .map(|t| t.timestamp_millis());
            // a tarefa terminou: só nos três formatos da notificação, com o id igual; a primeira
            // vez vale (a mesma notificação vem na fila e depois como mensagem)
            if let Some(id) = notificacao(&v).and_then(id_da_notificacao) {
                if let Some(t) = self.tarefas.iter_mut().find(|t| t.id == id && t.terminou.is_none()) {
                    t.terminou = Some(em.unwrap_or(agora));
                }
                continue;
            }
            let Some(conteudo) = v.get("message").and_then(|m| m.get("content")) else { continue };
            match v.get("type").and_then(Value::as_str) {
                // o pedido de um comando em segundo plano: só o id e se parece servidor
                Some("assistant") => {
                    let Value::Array(itens) = conteudo else { continue };
                    for i in itens.iter().filter(|i| i.get("type").and_then(Value::as_str) == Some("tool_use")) {
                        let entrada = i.get("input");
                        let em_segundo_plano = entrada.and_then(|e| e.get(PEDIDO)).and_then(Value::as_bool) == Some(true);
                        let comando = entrada.and_then(|e| e.get("command")).and_then(Value::as_str);
                        let (true, Some(comando), Some(id)) = (em_segundo_plano, comando, i.get("id").and_then(Value::as_str)) else {
                            continue;
                        };
                        let servidor = parece_servidor(comando);
                        self.pedidos.retain(|(p, _)| p != id);
                        self.pedidos.push((id.to_string(), servidor));
                        if self.pedidos.len() > PEDIDOS_MAX {
                            self.pedidos.remove(0);
                        }
                    }
                }
                Some("user") => {
                    // o stop: o texto da própria mensagem do usuário
                    if em.is_some() && textos(conteudo).iter().any(|t| t.starts_with(INTERRUPCAO)) {
                        interrupcao = em;
                    }
                    // as tarefas: o resultado de uma ferramenta
                    let Value::Array(itens) = conteudo else { continue };
                    for i in itens.iter().filter(|i| i.get("type").and_then(Value::as_str) == Some("tool_result")) {
                        let uso = i.get("tool_use_id").and_then(Value::as_str);
                        for t in i.get("content").map(textos).unwrap_or_default() {
                            let (id, subagente) = if t.starts_with(COMANDO_EM_SEGUNDO_PLANO) {
                                // o comando conta só com o pedido visto e sem parecer servidor
                                let pedido = uso.and_then(|u| self.pedidos.iter().position(|(p, _)| p == u));
                                let Some(pos) = pedido else { continue };
                                let (_, servidor) = self.pedidos.remove(pos);
                                if servidor {
                                    continue;
                                }
                                (id_depois(t, COMANDO_EM_SEGUNDO_PLANO), false)
                            } else if t.starts_with(SUBAGENTE) {
                                (id_depois(t, "agentId"), true)
                            } else {
                                continue;
                            };
                            if let Some(id) = id.filter(|id| !self.tarefas.iter().any(|t| t.id == *id)) {
                                self.tarefas.push(Tarefa { id, subagente, lancada: em.unwrap_or(agora), terminou: None });
                            }
                        }
                    }
                }
                _ => {}
            }
        }
        interrupcao
    }

    /// Esquece de vez as tarefas que pararam de contar há `GUARDA_MS` ou mais.
    pub fn expirar(&mut self, agora: Ms) {
        self.tarefas.retain(|t| agora < t.que_conta().conta_ate() + GUARDA_MS);
    }

    /// Alguma tarefa ainda sem a notificação e antes do teto: o app segue lendo o transcript.
    pub fn tem_pendente(&self, agora: Ms) -> bool {
        self.tarefas.iter().any(|t| t.que_conta().pendente(agora))
    }

    /// As tarefas, como o motor as quer.
    pub fn que_contam(&self) -> Vec<TarefaQueConta> {
        self.tarefas.iter().map(Tarefa::que_conta).collect()
    }

    /// Lê o que foi acrescentado ao transcript desde a última vez (na primeira, os últimos
    /// `PRIMEIRA_LEITURA` bytes; com o arquivo menor que o já lido, recomeça). Devolve `None` se
    /// nada mudou (ou o arquivo não abre) e, se leu, o instante da última interrupção nas linhas
    /// novas.
    pub fn ler(&mut self, transcript: &Path, agora: Ms) -> Option<Option<Ms>> {
        let mut f = std::fs::File::open(transcript).ok()?;
        let tamanho = f.metadata().ok()?.len();
        match self.offset {
            Some(o) if o == tamanho => return None,
            // encolheu (outro arquivo no lugar): recomeça
            Some(o) if o > tamanho => *self = LeitorDoTranscript::default(),
            _ => {}
        }
        let (inicio, no_meio) = match self.offset {
            Some(o) => (o, false),
            None => {
                let i = tamanho.saturating_sub(PRIMEIRA_LEITURA);
                (i, i > 0)
            }
        };
        f.seek(SeekFrom::Start(inicio)).ok()?;
        let mut bytes = Vec::new();
        f.take(tamanho - inicio).read_to_end(&mut bytes).ok()?;
        // começando no meio de uma linha, ela é pulada
        let pular = if no_meio { bytes.iter().position(|b| *b == b'\n').map_or(bytes.len(), |p| p + 1) } else { 0 };
        // a linha incompleta no fim fica para a próxima leitura
        let ate = bytes.iter().rposition(|b| *b == b'\n').map_or(pular, |p| (p + 1).max(pular));
        self.offset = Some(inicio + ate as u64);
        let texto = String::from_utf8_lossy(&bytes[pular..ate]);
        Some(self.processar(&texto, agora))
    }
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::tempo::ms_local;

    const F: i32 = -180;
    fn h(hh: u32, mm: u32) -> Ms { ms_local(2026, 11, 19, hh, mm, F) }
    fn ts(em: Ms) -> String {
        chrono::DateTime::from_timestamp_millis(em).unwrap().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
    }
    /// Uma mensagem do usuário com o texto `t` (como item de texto) no instante dado.
    fn usuario(t: &str, em: Ms) -> String {
        serde_json::json!({ "type": "user", "message": { "role": "user", "content": [{ "type": "text", "text": t }] }, "timestamp": ts(em) })
            .to_string()
            + "\n"
    }
    /// O resultado da ferramenta `uso` com o texto `t`.
    fn resultado_de(uso: &str, t: &str, em: Ms) -> String {
        serde_json::json!({ "type": "user", "message": { "role": "user", "content": [{ "type": "tool_result", "tool_use_id": uso, "content": t }] }, "timestamp": ts(em) })
            .to_string()
            + "\n"
    }
    fn resultado(t: &str, em: Ms) -> String {
        resultado_de("toolu_1", t, em)
    }
    /// O pedido de um comando em segundo plano (o `tool_use` do assistente).
    fn pedido(uso: &str, comando: &str, segundo_plano: bool) -> String {
        serde_json::json!({ "type": "assistant", "message": { "role": "assistant", "content": [
            { "type": "text", "text": "vou rodar" },
            { "type": "tool_use", "id": uso, "name": "Bash", "input": { "command": comando, "description": "x", "run_in_background": segundo_plano } }
        ] }, "timestamp": ts(h(9, 0)) })
        .to_string()
            + "\n"
    }
    /// O pedido e o resultado de um comando em segundo plano com o id `id`.
    fn comando(id: &str, cmd: &str, em: Ms) -> String {
        let uso = format!("toolu_{id}");
        pedido(&uso, cmd, true) + &resultado_de(&uso, &format!("Command running in background with ID: {id}. Output is being written to: x"), em)
    }
    fn subagente(id: &str, em: Ms) -> String {
        resultado(&format!("Async agent launched successfully.\nagentId: {id} (internal ID - do not mention to user)"), em)
    }
    fn assistente(t: &str) -> String {
        serde_json::json!({ "type": "assistant", "message": { "role": "assistant", "content": [{ "type": "text", "text": t }] }, "timestamp": ts(h(9, 0)) })
            .to_string()
            + "\n"
    }
    fn notificacao_fila(id: &str, em: Ms) -> String {
        serde_json::json!({ "type": "queue-operation", "operation": "enqueue", "timestamp": ts(em), "content": format!("<task-notification>\n<task-id>{id}</task-id>\n<status>completed</status>\n</task-notification>") })
            .to_string()
            + "\n"
    }
    fn notificacao_usuario(id: &str) -> String {
        serde_json::json!({ "type": "user", "message": { "role": "user", "content": format!("<task-notification>\n<task-id>{id}</task-id>\n</task-notification>") } })
            .to_string()
            + "\n"
    }
    fn notificacao_anexo(id: &str) -> String {
        serde_json::json!({ "type": "attachment", "attachment": { "type": "queued_command", "prompt": format!("<task-notification><task-id>{id}</task-id></task-notification>") } })
            .to_string()
            + "\n"
    }
    /// As tarefas ainda sem a notificação.
    fn ids(l: &LeitorDoTranscript) -> Vec<&str> {
        l.tarefas.iter().filter(|t| t.terminou.is_none()).map(|t| t.id.as_str()).collect()
    }

    #[test]
    fn os_dois_textos_de_interrupcao_dao_o_instante_da_ultima() {
        let mut l = LeitorDoTranscript::default();
        let t = assistente("vou ler o arquivo")
            + &usuario("[Request interrupted by user]", h(8, 53))
            + &usuario("[Request interrupted by user for tool use]", h(8, 58) + 500);
        assert_eq!(l.processar(&t, h(9, 0)), Some(h(8, 58) + 500));
        // o texto em forma de string também vale
        let s = serde_json::json!({ "type": "user", "message": { "content": "[Request interrupted by user]" }, "timestamp": ts(h(8, 53)) }).to_string();
        assert_eq!(l.processar(&s, h(9, 0)), Some(h(8, 53)));
        // dentro de um resultado de ferramenta (um arquivo lido) ou na fala do assistente, não
        let t = resultado("x [Request interrupted by user] y", h(9, 0)) + &assistente("[Request interrupted by user]");
        assert_eq!(l.processar(&t, h(9, 0)), None);
    }

    #[test]
    fn tarefas_lancadas_e_terminadas_nos_tres_formatos_com_o_id_exato() {
        let mut l = LeitorDoTranscript::default();
        let t = comando("bw54hpb9u", "cargo test --workspace", h(10, 0))
            + &subagente("a1b2c3", h(10, 1))
            + &comando("b2", "npm run build", h(10, 2))
            // um arquivo lido que só cita o marcador não é tarefa
            + &resultado("o texto \"Command running in background with ID: zzz\" aparece num teste", h(10, 3));
        l.processar(&t, h(10, 5));
        assert_eq!(ids(&l), ["bw54hpb9u", "a1b2c3", "b2"]);
        assert_eq!((l.tarefas[0].lancada, l.tarefas[0].subagente), (h(10, 0), false), "o instante do lançamento e o tipo");
        assert!(l.tarefas[1].subagente);
        assert_eq!(l.tarefas[0].teto(), h(10, 30), "o comando: 30 min");
        assert_eq!(l.tarefas[1].teto(), h(12, 1), "o subagente: 2 h");
        // o texto da notificação numa linha do assistente ou num blob do pedido à API não termina
        let falsas = assistente("<task-notification><task-id>bw54hpb9u</task-id></task-notification>")
            + &serde_json::json!({ "type": "api-request-blob", "content": "<task-notification><task-id>bw54hpb9u</task-id></task-notification>" }).to_string()
            + "\n"
            // nem um id que só começa igual
            + &notificacao_fila("bw54hpb9uXX", h(10, 6));
        l.processar(&falsas, h(10, 6));
        assert_eq!(ids(&l), ["bw54hpb9u", "a1b2c3", "b2"]);
        // a notificação dá o instante do fim (o `timestamp` da linha; sem ele, `agora`)
        l.processar(&notificacao_fila("bw54hpb9u", h(10, 7)), h(10, 8));
        assert_eq!(ids(&l), ["a1b2c3", "b2"]);
        assert_eq!(l.tarefas[0].terminou, Some(h(10, 7)));
        l.processar(&notificacao_usuario("a1b2c3"), h(10, 8));
        assert_eq!(ids(&l), ["b2"]);
        assert_eq!(l.tarefas[1].terminou, Some(h(10, 8)));
        l.processar(&notificacao_anexo("b2"), h(10, 9));
        assert!(ids(&l).is_empty());
        // a mesma notificação de novo (a fila e depois a mensagem) não muda o instante
        l.processar(&notificacao_usuario("bw54hpb9u"), h(10, 20));
        assert_eq!(l.tarefas[0].terminou, Some(h(10, 7)));
        assert!(!l.tem_pendente(h(10, 20)));
    }

    #[test]
    fn servidor_e_comando_sem_pedido_visto_nao_contam_e_o_comando_nao_fica() {
        let mut l = LeitorDoTranscript::default();
        let t = comando("srv", "npm run dev", h(10, 0))
            + &comando("vig", "cargo watch -x test", h(10, 0))
            + &comando("ok", "python -m pytest -q", h(10, 0))
            // o resultado sem o pedido (antes dos 2 MB da primeira leitura): não se sabe o que é
            + &resultado_de("toolu_outro", "Command running in background with ID: semPedido", h(10, 0))
            // o pedido de um comando que não é em segundo plano não guarda nada
            + &pedido("toolu_fg", "npm run dev", false);
        l.processar(&t, h(10, 1));
        assert_eq!(ids(&l), ["ok"]);
        // do comando, nada fica: nem no leitor, nem no que vai ao motor
        let tudo = format!("{l:?}{:?}", l.que_contam());
        for trecho in ["npm", "pytest", "cargo", "watch"] {
            assert!(!tudo.contains(trecho), "{trecho}: {tudo}");
        }
        assert!(l.pedidos.is_empty(), "o pedido sai ao ver o resultado");
        // os pedidos sem resultado ficam no máximo `PEDIDOS_MAX`
        let muitos: String = (0..100).map(|i| pedido(&format!("toolu_{i}"), "echo", true)).collect();
        l.processar(&muitos, h(10, 2));
        assert_eq!(l.pedidos.len(), PEDIDOS_MAX);
    }

    #[test]
    fn o_que_parece_servidor_e_o_que_nao() {
        for c in [
            "npm run dev",
            "pnpm dev",
            "npm start",
            "yarn start:dev",
            "cargo tauri dev",
            "npx vite",
            "npx serve -p 3000",
            "python -m http.server 8000",
            "python manage.py runserver",
            "uvicorn app:app --reload",
            "flask run",
            "jupyter lab",
            "tsc --watch",
            "cargo watch -x test",
            "nodemon index.js",
            "docker compose up",
            "tail -f log.txt",
            "Get-Content x.log -Wait",
            "cd app && npm run preview",
            "bun --hot index.ts",
            "node server.js",
            "node ./src/server.mjs",
            "node --inspect server.js",
            "go run server.go",
            "python3 -u app/server.py",
            "npx vitest --watch",
            "jest --watchAll",
            "tsc -w",
            "php -S localhost:8000",
        ] {
            assert!(parece_servidor(c), "{c}");
        }
        for c in [
            "cargo test --workspace --offline",
            "npm test",
            "npm run build",
            "npx vite build",
            "python -m pytest",
            "sleep 600",
            "ls /dev/null",
            "npm install --save-dev x",
            "docker compose up -d",
            "git log --oneline",
            "Start-Process notepad",
            "npx vitest run",
            "npx vitest",
            "npx jest -w 4",
            "npx eslint src/server.ts",
            "go build server.go",
            "php -l index.php",
            "grep -w erro notas.txt",
            "node build.js",
            "cat dev.log",
        ] {
            assert!(!parece_servidor(c), "{c}");
        }
    }

    #[test]
    fn tarefa_fica_guardada_25_h_depois_de_parar_de_contar() {
        let mut l = LeitorDoTranscript::default();
        l.processar(&(comando("c1", "cargo build", h(10, 0)) + &subagente("a1", h(10, 0))), h(10, 0));
        assert!(l.tem_pendente(h(10, 29)));
        // o comando passou do teto (30 min): parou de contar, mas fica guardado
        l.expirar(h(11, 0));
        assert_eq!(l.tarefas.len(), 2);
        assert_eq!(l.que_contam()[0], TarefaQueConta { lancada: h(10, 0), teto: h(10, 30), terminou: None, subagente: false });
        assert!(l.tem_pendente(h(11, 59)), "o subagente ainda conta");
        assert!(!l.tem_pendente(h(12, 0)), "o subagente passou do teto (2 h)");
        // 25 h depois de cada um parar de contar
        let amanha = h(10, 30) + GUARDA_MS;
        l.expirar(amanha - 1);
        assert_eq!(l.tarefas.len(), 2);
        l.expirar(amanha);
        assert_eq!(l.tarefas.iter().map(|t| t.id.as_str()).collect::<Vec<_>>(), ["a1"]);
        l.expirar(h(12, 0) + GUARDA_MS);
        assert!(l.tarefas.is_empty());
    }

    #[test]
    fn le_para_a_frente_so_o_acrescentado_e_so_quando_muda() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("s.jsonl");
        let mut l = LeitorDoTranscript::default();
        // o lançamento, e depois mais de 64 KB de linhas (a cauda fixa da primeira versão o perdia)
        let mut s = comando("dev1", "cargo test", h(10, 0));
        for _ in 0..80 {
            s.push_str(&resultado(&"x".repeat(1000), h(10, 1)));
        }
        std::fs::write(&p, &s).unwrap();
        assert_eq!(l.ler(&p, h(10, 3)), Some(None));
        assert_eq!(ids(&l), ["dev1"]);
        assert_eq!(l.offset, Some(s.len() as u64));
        // sem mudança: não lê
        assert_eq!(l.ler(&p, h(10, 4)), None);
        // a linha incompleta no fim fica para a próxima
        let linha = usuario("[Request interrupted by user]", h(10, 5));
        let (a, b) = linha.split_at(30);
        s.push_str(a);
        std::fs::write(&p, &s).unwrap();
        assert_eq!(l.ler(&p, h(10, 5)), Some(None));
        assert_eq!(l.offset, Some((s.len() - a.len()) as u64), "o offset para no começo da linha incompleta");
        s.push_str(b);
        std::fs::write(&p, &s).unwrap();
        assert_eq!(l.ler(&p, h(10, 6)), Some(Some(h(10, 5))), "inteira agora");
        // a interrupção já lida não volta
        s.push_str(&assistente("oi"));
        std::fs::write(&p, &s).unwrap();
        assert_eq!(l.ler(&p, h(10, 7)), Some(None));
        // encolheu: recomeça
        let novo = notificacao_fila("outro", h(11, 0)) + &comando("dev2", "make", h(11, 0));
        std::fs::write(&p, &novo).unwrap();
        assert_eq!(l.ler(&p, h(11, 1)), Some(None));
        assert_eq!(ids(&l), ["dev2"]);
        assert_eq!(l.ler(&d.path().join("nao.jsonl"), h(11, 2)), None);
    }

    #[test]
    fn a_primeira_leitura_comeca_dos_ultimos_2_mb_pulando_a_linha_cortada() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("grande.jsonl");
        let mut s = comando("velho", "cargo test", h(8, 0));
        let linha = assistente(&"y".repeat(2000));
        while s.len() < (PRIMEIRA_LEITURA as usize) + 10_000 {
            s.push_str(&linha);
        }
        s.push_str(&comando("novo", "cargo test", h(10, 0)));
        std::fs::write(&p, &s).unwrap();
        let mut l = LeitorDoTranscript::default();
        assert_eq!(l.ler(&p, h(10, 1)), Some(None));
        assert_eq!(ids(&l), ["novo"], "o lançamento de antes dos 2 MB não é visto");
        assert_eq!(l.offset, Some(s.len() as u64));
        // a linha cortada no começo do pedaço: a interrupção começa antes do limite dos 2 MB e
        // termina depois dele; ela é pulada, e não lida pela metade
        let int = usuario("[Request interrupted by user]", h(9, 0));
        let depois = PRIMEIRA_LEITURA as usize - int.len() / 2;
        let vazia = assistente("").len();
        let s2 = linha.clone() + &int + &assistente(&"y".repeat(depois - vazia));
        assert_eq!(s2.len() - PRIMEIRA_LEITURA as usize, linha.len() + int.len() / 2);
        let p2 = d.path().join("cortado.jsonl");
        std::fs::write(&p2, &s2).unwrap();
        let mut l = LeitorDoTranscript::default();
        let r = l.ler(&p2, h(10, 0));
        assert_eq!(r, Some(None), "a linha cortada não é lida pela metade");
    }
}
