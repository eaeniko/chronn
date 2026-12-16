// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! A contagem anônima de cópias (spec 037, decisão 11, opção D): o pedido HTTP. Uma vez por semana
//! e a cada versão nova, a cópia baixa do repositório público um arquivo de 1 byte, e o contador de
//! downloads do GitHub vira o número de cópias em uso. As regras sem rede (a semana ISO, os
//! endereços, o que pedir e o que gravar) ficam em `nucleo::contagem`.
//!
//! Sai da busca automática de atualização (`atualizar::buscar_se_devida`), quando ela é devida, e
//! corre à parte dela: outra trava, outra tarefa; nenhuma espera a outra. A primeira sai também do
//! "Entendi" do aviso de uma vez (`comandos::contagem_aviso`). O pedido leva só o GET do
//! endereço: sem cabeçalho próprio (nem `User-Agent`), sem parâmetro, sem marca.

use std::time::Duration;

use nucleo::config::ConfigApp;
use nucleo::contagem::{self, Pedido, Resposta};
use tauri::{AppHandle, Manager};

use crate::estado_app::{self, Estado};

/// O prazo de cada pedido, como o da busca.
pub const PRAZO: Duration = Duration::from_secs(20);

/// O cliente sem nada além do prazo: sem `user_agent`, sem `default_headers`, sem cookies (o
/// `reqwest` do app vem sem a feature deles) e sem o `Referer` que o `reqwest` põe sozinho no
/// redirecionamento (o GitHub sempre redireciona para o servidor de arquivos). O TLS e o proxy do
/// sistema vêm das features que o `tauri-plugin-updater` liga no mesmo `reqwest` (unificação de
/// features).
fn construtor(prazo: Duration) -> reqwest::ClientBuilder {
    reqwest::Client::builder().timeout(prazo).referer(false)
}

/// GET e o corpo inteiro (1 byte); o status final, depois dos redirecionamentos do GitHub, ou
/// `FalhaDeRede` (erro do `reqwest`, prazo vencido, corpo que não chegou).
async fn baixar(cliente: &reqwest::Client, url: &str) -> Resposta {
    let Ok(r) = cliente.get(url).send().await else {
        return Resposta::FalhaDeRede;
    };
    let status = r.status().as_u16();
    match r.bytes().await {
        Ok(_) => Resposta::Status(status),
        Err(_) => Resposta::FalhaDeRede,
    }
}

/// Uma contagem de cada vez (como o `UMA_BUSCA` da busca, mas à parte dele).
static UMA_CONTAGEM: tauri::async_runtime::Mutex<()> = tauri::async_runtime::Mutex::const_new(());

/// O provedor `ring` do rustls, se ainda não há nenhum (como o plugin faz antes da busca): o
/// `rustls` do `reqwest` vem sem provedor.
fn cripto() {
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
}

/// O que pedir agora com a `cfg`: a semana ISO de agora (no fuso do Windows), a versão do app e o
/// perfil de teste (`contagem::pedidos_devidos`).
fn pedidos_agora(app: &AppHandle, cfg: &ConfigApp) -> Vec<Pedido> {
    let semana = contagem::semana_iso(estado_app::agora_ms(), estado_app::fuso_local().0);
    let versao = app.package_info().version.to_string();
    contagem::pedidos_devidos(cfg, &semana, &versao, crate::perfil::e_teste())
}

/// Os pedidos em ordem, em `base` (`contagem::BASE`; nos testes, um servidor local); para cada
/// resposta que grava (D1, `contagem::resposta_grava`), o `gravar`. Falha: só o log, e o pedido
/// seguinte ainda vai (um 404 da semana não segura o da versão).
async fn contar(cliente: &reqwest::Client, base: &str, pedidos: &[Pedido], mut gravar: impl FnMut(&Pedido, Resposta)) {
    for p in pedidos {
        let url = p.url_em(base);
        let r = baixar(cliente, &url).await;
        if contagem::resposta_grava(r) {
            gravar(p, r);
        } else {
            log_debug!("worktimer: contagem: {url} deu {r:?}; fica para a próxima busca");
        }
    }
}

/// Chamada pela busca automática quando ela é devida e pelo "Entendi" do aviso de uma vez
/// (`comandos::contagem_aviso`, para a primeira contagem não esperar a busca do dia seguinte). Sem
/// pedidos com a `cfg` de quem chama, nada. Com outra contagem rodando, pula. Senão, uma tarefa
/// própria: com a vez tomada, a config relida do banco dá os pedidos (uma contagem que acabou de
/// gravar não é pedida de novo), e cada resposta que grava grava a semana ou a versão. Falha: só o
/// log, e a próxima busca tenta de novo.
pub fn contar_se_devida(app: &AppHandle, cfg: &ConfigApp) {
    if pedidos_agora(app, cfg).is_empty() {
        return;
    }
    let Ok(vez) = UMA_CONTAGEM.try_lock() else {
        log_debug!("worktimer: contagem: outra contagem rodando; fica para a próxima");
        return;
    };
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let _vez = vez;
        let Some(e) = app.try_state::<Estado>() else {
            return;
        };
        let Some(cfg) = crate::atualizar::config_para_buscar(&e) else {
            return;
        };
        let pedidos = pedidos_agora(&app, &cfg);
        if pedidos.is_empty() {
            return;
        }
        cripto();
        let cliente = match construtor(PRAZO).build() {
            Ok(c) => c,
            Err(err) => {
                log_debug!("worktimer: contagem: o cliente não nasceu: {err}");
                return;
            }
        };
        contar(&cliente, contagem::BASE, &pedidos, |p, r| {
            let gravado = estado_app::trava(&e).guardar_dock(|c| {
                contagem::gravar(c, p, r);
            });
            if let Err(err) = gravado {
                log_debug!("worktimer: contagem: não gravei {}: {err}", p.url());
            }
        })
        .await;
    });
}

#[cfg(test)]
mod testes {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;

    /// Um servidor local (`127.0.0.1`) para `n` pedidos, um por conexão: guarda cada pedido cru
    /// (até a linha em branco) e responde o que `resposta` dá para a primeira linha dele. Nada vai
    /// ao GitHub nos testes.
    fn servidor(n: usize, resposta: impl Fn(&str) -> String + Send + 'static) -> (String, std::thread::JoinHandle<Vec<String>>) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", l.local_addr().unwrap());
        let t = std::thread::spawn(move || {
            (0..n)
                .map(|_| {
                    let (mut s, _) = l.accept().unwrap();
                    let (mut cru, mut buf) = (Vec::new(), [0u8; 1024]);
                    while !cru.windows(4).any(|w| w == b"\r\n\r\n") {
                        let k = s.read(&mut buf).unwrap();
                        if k == 0 {
                            break;
                        }
                        cru.extend_from_slice(&buf[..k]);
                    }
                    let cru = String::from_utf8(cru).unwrap();
                    s.write_all(resposta(cru.lines().next().unwrap_or("")).as_bytes()).unwrap();
                    cru
                })
                .collect()
        });
        (base, t)
    }

    const OK: &str = "HTTP/1.1 200 OK\r\nContent-Length: 1\r\nConnection: close\r\n\r\n\0";
    const NAO_ACHOU: &str = "HTTP/1.1 404 Not Found\r\nContent-Length: 9\r\nConnection: close\r\n\r\nNot Found";

    /// O cliente do app, sem o proxy do sistema (o pedido fica na máquina).
    fn cliente(prazo: Duration) -> reqwest::Client {
        cripto();
        construtor(prazo).no_proxy().build().unwrap()
    }

    fn pedir(url: &str, prazo: Duration) -> Resposta {
        tauri::async_runtime::block_on(baixar(&cliente(prazo), url))
    }

    /// O pedido cru é só o GET de `caminho`: sem parâmetro e sem cabeçalho além dos do próprio
    /// cliente (nada de `user-agent`, `referer`, `cookie` ou `authorization`).
    fn so_o_get(cru: &str, caminho: &str) {
        let mut linhas = cru.split("\r\n").filter(|l| !l.is_empty());
        assert_eq!(linhas.next(), Some(format!("GET {caminho} HTTP/1.1").as_str()));
        assert!(!caminho.contains('?'));
        let nomes: Vec<String> = linhas.map(|l| l.split(':').next().unwrap().trim().to_ascii_lowercase()).collect();
        assert!(nomes.iter().any(|n| n == "host"), "{cru}");
        for n in &nomes {
            assert!(["host", "accept", "accept-encoding"].contains(&n.as_str()), "cabeçalho a mais: {n}\n{cru}");
        }
    }

    /// O pedido leva só o GET do endereço, também no segundo salto: o `releases/download` do GitHub
    /// sempre redireciona para o servidor de arquivos, e o salto não ganha o `Referer` com o
    /// endereço de antes.
    #[test]
    fn o_pedido_leva_so_o_get() {
        let (cdn, t2) = servidor(1, |_| OK.into());
        let destino = format!("{cdn}/arquivos/semana-2026-W51");
        let (base, t1) = servidor(1, move |_| {
            format!("HTTP/1.1 302 Found\r\nLocation: {destino}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
        });
        assert_eq!(pedir(&format!("{base}/x/semana-2026-W51"), PRAZO), Resposta::Status(200));
        so_o_get(&t1.join().unwrap()[0], "/x/semana-2026-W51");
        so_o_get(&t2.join().unwrap()[0], "/arquivos/semana-2026-W51");
    }

    /// O 404 chega como status (D1: não grava, no núcleo); a porta fechada, o servidor que nunca
    /// responde (o prazo) e o corpo que não chega são falha de rede.
    #[test]
    fn o_404_e_a_rede_fora() {
        let (base, t) = servidor(1, |_| NAO_ACHOU.into());
        assert_eq!(pedir(&format!("{base}/v0.6.7/contagem"), PRAZO), Resposta::Status(404));
        t.join().unwrap();
        // a porta fechada: o listener derrubado antes do pedido
        let fechada = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/contagem", fechada.local_addr().unwrap());
        drop(fechada);
        assert_eq!(pedir(&url, PRAZO), Resposta::FalhaDeRede);
        // aceita a conexão e nunca responde: o prazo vence
        let mudo = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/contagem", mudo.local_addr().unwrap());
        assert_eq!(pedir(&url, Duration::from_millis(200)), Resposta::FalhaDeRede);
        drop(mudo);
        // o corpo cortado no meio
        let (base, t) = servidor(1, |_| "HTTP/1.1 200 OK\r\nContent-Length: 10\r\nConnection: close\r\n\r\n\0".into());
        assert_eq!(pedir(&format!("{base}/contagem"), PRAZO), Resposta::FalhaDeRede);
        t.join().unwrap();
    }

    /// O laço da contagem: os pedidos em ordem, e só a resposta que grava (D1) chega ao `gravar`;
    /// o 404 da versão não segura nem desfaz a semana.
    #[test]
    fn so_o_que_chegou_e_gravado() {
        let (base, t) = servidor(2, |linha| if linha.contains("/contagem/semana-") { OK.into() } else { NAO_ACHOU.into() });
        let pedidos = [Pedido::Semana("2026-W51".into()), Pedido::Versao("0.6.7".into())];
        let mut cfg = ConfigApp { contagem_avisada: true, ..ConfigApp::default() };
        let mut gravados = vec![];
        tauri::async_runtime::block_on(contar(&cliente(PRAZO), &base, &pedidos, |p, r| {
            gravados.push((p.clone(), r));
            contagem::gravar(&mut cfg, p, r);
        }));
        assert_eq!(gravados, [(pedidos[0].clone(), Resposta::Status(200))]);
        assert_eq!((cfg.contagem_semana.as_deref(), cfg.contagem_versao), (Some("2026-W51"), None));
        let feitos: Vec<String> = t.join().unwrap().iter().map(|c| c.lines().next().unwrap().to_string()).collect();
        assert_eq!(feitos, ["GET /contagem/semana-2026-W51 HTTP/1.1", "GET /v0.6.7/contagem HTTP/1.1"]);
    }

    /// A contagem sai da busca automática quando ela é devida, antes da vez da busca, e corre à
    /// parte: a busca não espera a contagem nem é segurada por ela (outra trava, outra tarefa). O
    /// pedido não ganha cabeçalho nem parâmetro.
    #[test]
    fn a_contagem_vai_junto_e_a_parte() {
        use crate::testes::junto;
        assert_eq!(PRAZO, Duration::from_secs(20));
        let a = junto(include_str!("atualizar.rs"));
        let busca = &a[a.find("pubfnbuscar_se_devida(").unwrap()..];
        let devida = busca.find("if!devida{return;}").unwrap();
        let contar = busca.find("crate::contagem::contar_se_devida(app,&cfg);").expect("a contagem na busca automática");
        let vez = busca.find("vez_da_automatica()").unwrap();
        assert!(devida < contar && contar < vez, "depois do `if !devida` e antes da vez da busca");
        let f = junto(include_str!("contagem.rs"));
        let codigo = &f[..f.find("#[cfg(test)]").unwrap()];
        for proibido in ["UMA_BUSCA", ".header(", ".headers(", ".query(", "user_agent", "default_headers", "cookie"] {
            assert!(!codigo.contains(proibido), "{proibido}");
        }
        // uma de cada vez, numa tarefa própria
        assert!(codigo.contains("UMA_CONTAGEM.try_lock()"));
        let tarefa = &codigo[codigo.find("tauri::async_runtime::spawn(asyncmove{").expect("a tarefa própria")..];
        // com a vez tomada, a config relida do banco dá os pedidos que saem (uma contagem que acabou
        // de gravar não é pedida de novo)
        let vez = tarefa.find("let_vez=vez;").unwrap();
        let relida = tarefa.find("letSome(cfg)=crate::atualizar::config_para_buscar(&e)").expect("a config relida");
        let pedidos = tarefa.find("letpedidos=pedidos_agora(&app,&cfg);").expect("os pedidos da config relida");
        let laco = tarefa.find("contar(&cliente,contagem::BASE,&pedidos,").expect("o laço com os pedidos de agora");
        assert!(vez < relida && relida < pedidos && pedidos < laco);
    }
}
