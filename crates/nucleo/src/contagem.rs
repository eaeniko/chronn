// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! A contagem anônima de cópias (spec 037, decisão 11, opção D): as regras sem rede. Uma vez por
//! semana e a cada versão nova, cada cópia baixa do repositório público um arquivo de 1 byte; o
//! contador de downloads do GitHub vira o número de cópias em uso. Nada identifica a cópia: a
//! config guarda só a última semana e a última versão contadas.
//!
//! O pedido em si fica no app (`src-tauri/src/contagem.rs`), ao lado da busca automática de
//! atualização.

use chrono::Datelike;

use crate::config::ConfigApp;
use crate::tempo::{self, Ms};

/// Onde ficam os arquivos: as releases do repositório público.
pub const BASE: &str = "https://github.com/eaeniko/chronn/releases/download";

/// A semana ISO da data local do instante (sem o corte do dia): "2026-W51". O ano é o da semana
/// ISO, e não o do calendário: os primeiros dias de janeiro podem ser da última semana do ano
/// anterior (`2027-01-03` é `"2026-W53"`).
pub fn semana_iso(t: Ms, fuso_min: i32) -> String {
    let s = tempo::dia_de(t, 0, fuso_min).iso_week();
    format!("{}-W{:02}", s.year(), s.week())
}

/// Um arquivo a baixar: o da semana (na release `contagem`) ou o da versão (na release dela).
#[derive(Clone, Debug, PartialEq)]
pub enum Pedido {
    Semana(String),
    Versao(String),
}

impl Pedido {
    /// Semana: "{BASE}/contagem/semana-2026-W51"; Versao: "{BASE}/v0.6.7/contagem".
    pub fn url(&self) -> String {
        self.url_em(BASE)
    }

    /// O mesmo caminho em outra `base` (os testes do app, com um servidor local).
    pub fn url_em(&self, base: &str) -> String {
        match self {
            Pedido::Semana(s) => format!("{base}/contagem/semana-{s}"),
            Pedido::Versao(v) => format!("{base}/v{v}/contagem"),
        }
    }
}

/// O que pedir agora: nada no perfil de teste, com `contar_copia` ou `atualizar_auto` desligada
/// ou sem `contagem_avisada` (D2); senão, a semana se não é a `contagem_semana` e a versão se não
/// é a `contagem_versao`, nessa ordem.
pub fn pedidos_devidos(cfg: &ConfigApp, semana: &str, versao: &str, perfil_teste: bool) -> Vec<Pedido> {
    if perfil_teste || !cfg.contar_copia || !cfg.atualizar_auto {
        return vec![];
    }
    // D2: nenhum pedido antes de a pessoa responder ao aviso de uma vez (com a regra da spec, esta
    // condição sai, e o `contagem_avisada` fica só para o aviso)
    if !cfg.contagem_avisada {
        return vec![];
    }
    let mut pedidos = vec![];
    if cfg.contagem_semana.as_deref() != Some(semana) {
        pedidos.push(Pedido::Semana(semana.into()));
    }
    if cfg.contagem_versao.as_deref() != Some(versao) {
        pedidos.push(Pedido::Versao(versao.into()));
    }
    pedidos
}

/// A resposta de um pedido: o status final (depois dos redirecionamentos) ou a falha de rede
/// (sem conexão, prazo vencido, corpo que não chegou).
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Resposta {
    Status(u16),
    FalhaDeRede,
}

/// A resposta grava? Só 2xx (D1: o 404 da release ainda sem o arquivo tenta de novo na busca do
/// dia seguinte; com a regra da spec, 2xx e 404).
pub fn resposta_grava(r: Resposta) -> bool {
    matches!(r, Resposta::Status(200..=299))
}

/// Grava a semana ou a versão do pedido quando a resposta grava; devolve se mudou.
pub fn gravar(cfg: &mut ConfigApp, pedido: &Pedido, r: Resposta) -> bool {
    if !resposta_grava(r) {
        return false;
    }
    let (campo, valor) = match pedido {
        Pedido::Semana(s) => (&mut cfg.contagem_semana, s),
        Pedido::Versao(v) => (&mut cfg.contagem_versao, v),
    };
    if campo.as_deref() == Some(valor.as_str()) {
        return false;
    }
    *campo = Some(valor.clone());
    true
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::tempo::ms_local;

    const F: i32 = -180;

    /// A config de quem respondeu ao aviso e ainda não contou nada.
    fn avisada() -> ConfigApp {
        ConfigApp { contagem_avisada: true, ..ConfigApp::default() }
    }

    fn semana(s: &str) -> Pedido {
        Pedido::Semana(s.into())
    }

    fn versao(v: &str) -> Pedido {
        Pedido::Versao(v.into())
    }

    /// A semana ISO pela data local, na virada do ano: 2026 tem a semana 53, e os primeiros dias de
    /// janeiro de 2027 ainda são dela; o 30/12/2024 já é a semana 1 de 2025. Os mesmos dias do
    /// teste do script (`verificacoes/contagem.test.mjs`).
    #[test]
    fn a_semana_iso_na_virada_do_ano() {
        assert_eq!(semana_iso(ms_local(2026, 12, 14, 9, 0, F), F), "2026-W51");
        assert_eq!(semana_iso(ms_local(2026, 12, 31, 12, 0, F), F), "2026-W53");
        assert_eq!(semana_iso(ms_local(2027, 1, 3, 23, 59, F), F), "2026-W53");
        assert_eq!(semana_iso(ms_local(2027, 1, 4, 0, 0, F), F), "2027-W01");
        assert_eq!(semana_iso(ms_local(2024, 12, 30, 9, 0, F), F), "2025-W01");
        // o fuso: 22:00 de 3/1 aqui já é 4/1 em UTC, e ainda vale a semana 53 de 2026
        assert_eq!(semana_iso(ms_local(2027, 1, 3, 22, 0, F), F), "2026-W53");
    }

    #[test]
    fn os_enderecos() {
        assert_eq!(semana("2026-W51").url(), "https://github.com/eaeniko/chronn/releases/download/contagem/semana-2026-W51");
        assert_eq!(versao("0.6.7").url(), "https://github.com/eaeniko/chronn/releases/download/v0.6.7/contagem");
        // o mesmo caminho em outra base (os testes do app, com um servidor local)
        assert_eq!(semana("2026-W51").url_em("http://127.0.0.1:9"), "http://127.0.0.1:9/contagem/semana-2026-W51");
        assert_eq!(versao("0.6.7").url_em("http://127.0.0.1:9"), "http://127.0.0.1:9/v0.6.7/contagem");
    }

    /// Nada sai com a opção ou a busca automática desligada, no perfil de teste nem antes da
    /// resposta ao aviso (D2).
    #[test]
    fn nada_vai_desligado() {
        assert_eq!(pedidos_devidos(&avisada(), "2026-W51", "0.6.7", false), [semana("2026-W51"), versao("0.6.7")]);
        let vazio: [Pedido; 0] = [];
        assert_eq!(pedidos_devidos(&ConfigApp { contar_copia: false, ..avisada() }, "2026-W51", "0.6.7", false), vazio);
        assert_eq!(pedidos_devidos(&ConfigApp { atualizar_auto: false, ..avisada() }, "2026-W51", "0.6.7", false), vazio);
        assert_eq!(pedidos_devidos(&avisada(), "2026-W51", "0.6.7", true), vazio, "o perfil de teste");
        assert_eq!(pedidos_devidos(&ConfigApp::default(), "2026-W51", "0.6.7", false), vazio, "sem a resposta ao aviso (D2)");
    }

    #[test]
    fn nao_conta_duas_vezes() {
        let contada = ConfigApp { contagem_semana: Some("2026-W51".into()), contagem_versao: Some("0.6.7".into()), ..avisada() };
        assert_eq!(pedidos_devidos(&contada, "2026-W51", "0.6.7", false), []);
        assert_eq!(pedidos_devidos(&contada, "2026-W52", "0.6.7", false), [semana("2026-W52")]);
        assert_eq!(pedidos_devidos(&contada, "2026-W51", "0.6.8", false), [versao("0.6.8")]);
    }

    /// Só a resposta 2xx grava (D1): o 404 (a release ainda sem o arquivo), outro status e a falha
    /// de rede tentam de novo na busca do dia seguinte.
    #[test]
    fn so_grava_o_que_chegou() {
        let mut c = avisada();
        assert!(gravar(&mut c, &semana("2026-W51"), Resposta::Status(200)));
        assert!(gravar(&mut c, &versao("0.6.7"), Resposta::Status(200)));
        assert_eq!((c.contagem_semana.as_deref(), c.contagem_versao.as_deref()), (Some("2026-W51"), Some("0.6.7")));
        // a mesma de novo: nada muda
        assert!(!gravar(&mut c, &semana("2026-W51"), Resposta::Status(200)));
        for r in [Resposta::Status(404), Resposta::Status(500), Resposta::FalhaDeRede] {
            let antes = c.clone();
            assert!(!gravar(&mut c, &semana("2026-W52"), r), "{r:?}");
            assert!(!gravar(&mut c, &versao("0.6.8"), r), "{r:?}");
            assert_eq!(c, antes, "{r:?}");
        }
        assert!(resposta_grava(Resposta::Status(204)));
        assert!(!resposta_grava(Resposta::Status(304)));
    }

    /// A config de antes (sem os campos): a contagem ligada, o aviso por responder e nada contado.
    #[test]
    fn config_velha_conta() {
        let c = ConfigApp::de_json(r#"{"tema":"claro"}"#).unwrap();
        assert!(c.contar_copia);
        assert!(!c.contagem_avisada);
        assert_eq!((c.contagem_semana, c.contagem_versao), (None, None));
    }
}
