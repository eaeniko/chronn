// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! As regras de programa e de site (spec 016), só funções puras: normalizar o endereço em domínio,
//! casar o foco com uma regra e reconhecer a janela anônima. Nada de Windows aqui.
use crate::modelo::{RegraJanela, TipoJanela};

/// Os executáveis (sem `.exe`) que a regra de site trata como navegador: ligar um deles liga o
/// navegador inteiro, e as marcas da janela anônima valem neles.
pub const NAVEGADORES: [&str; 6] = ["msedge", "chrome", "brave", "vivaldi", "opera", "firefox"];

/// Os navegadores em que o Chronn lê o site (a barra de endereço). Um navegador só entra aqui
/// depois de a janela anônima dele ser conferida ao vivo (Pendências manuais): as marcas do título
/// são traduzidas e podem não estar no título da janela, e o site de uma janela anônima não
/// reconhecida apareceria no "agora", viraria pergunta, entraria nos recentes e contaria pela
/// regra. Fora desta lista, o navegador conta inteiro, como um programa (revisão final I2).
pub const LEITURA_DE_SITE: [&str; 1] = ["msedge"];

/// As marcas que o navegador põe no título da janela anônima (minúsculas). Vêm da documentação dos
/// navegadores; cada um precisa ser conferido ao vivo (Pendências manuais). Só o `[InPrivate]` do
/// Edge é fixo; as outras são proteção a mais (o "nunca conta" da janela anônima), não a garantia.
pub const MARCAS_ANONIMAS: [&str; 6] =
    ["[inprivate]", "(incognito)", "(anônima)", "(anônimo)", "private browsing", "navegação privativa"];

/// O executável (já normalizado) é um navegador?
pub fn e_navegador(processo: &str) -> bool {
    NAVEGADORES.contains(&processo.to_lowercase().as_str())
}

/// O Chronn lê o site neste navegador (`LEITURA_DE_SITE`)?
pub fn le_o_site(processo: &str) -> bool {
    LEITURA_DE_SITE.contains(&processo.to_lowercase().as_str())
}

fn rotulo_valido(r: &str) -> bool {
    (1..=63).contains(&r.chars().count())
        && r.chars().all(|c| c.is_alphanumeric() || c == '-' || c == '_')
        && !r.starts_with('-')
        && !r.ends_with('-')
}

/// O texto da barra de endereço → o domínio: minúsculo, sem esquema (só `http` e `https` valem),
/// `user:senha@`, porta, caminho, `?`, `#` e sem o `www.` do começo (`m.` fica). O host precisa de
/// um ponto (ou ser `localhost`); qualquer outra coisa (busca digitada, `file:`, `edge:`) é `None`.
pub fn dominio_de(texto: &str) -> Option<String> {
    let t = texto.trim();
    let resto = match t.split_once("://") {
        Some((esquema, r)) if esquema.eq_ignore_ascii_case("http") || esquema.eq_ignore_ascii_case("https") => r,
        Some(_) => return None,
        None => t,
    };
    let autoridade = resto.split(['/', '?', '#']).next()?;
    let autoridade = autoridade.rsplit('@').next()?;
    let host = match autoridade.split_once(':') {
        Some((h, porta)) => {
            if porta.is_empty() || !porta.bytes().all(|b| b.is_ascii_digit()) {
                return None;
            }
            h
        }
        None => autoridade,
    };
    // o ponto final (`exemplo.com.`) é o mesmo endereço
    let host = host.strip_suffix('.').unwrap_or(host).to_lowercase();
    if host.chars().count() > 253 || !host.split('.').all(rotulo_valido) {
        return None;
    }
    if !host.contains('.') && host != "localhost" {
        return None;
    }
    match host.strip_prefix("www.") {
        Some(sem) if sem.contains('.') => Some(sem.to_string()),
        _ => Some(host),
    }
}

/// A chave de uma regra de programa: as mesmas regras do `sinais::normalizar_processo` (só o nome
/// do arquivo, minúsculo, sem `.exe`); vazio é `None`.
pub fn chave_de_programa(texto: &str) -> Option<String> {
    let nome = texto.trim().rsplit(['\\', '/']).next().unwrap_or("").to_lowercase();
    let chave = nome.strip_suffix(".exe").unwrap_or(&nome).trim();
    (!chave.is_empty()).then(|| chave.to_string())
}

/// A regra de site casa com o domínio: igual, ou o domínio é um subdomínio dela.
pub fn site_casa(regra: &str, dominio: &str) -> bool {
    dominio == regra || dominio.strip_suffix(regra).is_some_and(|ini| ini.ends_with('.'))
}

/// A regra que vale para o foco: entre as que `vale` aceita, a de site que casa com o valor mais
/// longo; sem ela, a de programa igual ao `processo`.
pub fn regra_do_foco<'a>(
    regras: &'a [RegraJanela],
    processo: &str,
    site: Option<&str>,
    vale: impl Fn(&RegraJanela) -> bool,
) -> Option<&'a RegraJanela> {
    let por_site = site.and_then(|d| {
        regras
            .iter()
            .filter(|r| r.tipo == TipoJanela::Site && vale(r) && site_casa(&r.valor, d))
            .max_by_key(|r| r.valor.len())
    });
    por_site.or_else(|| regras.iter().find(|r| r.tipo == TipoJanela::Programa && r.valor == processo && vale(r)))
}

/// O foco está na lista "Nunca contar": programa igual, ou site que casa por `site_casa`.
pub fn ignorado(programas: &[String], sites: &[String], processo: &str, site: Option<&str>) -> bool {
    programas.iter().any(|p| p == processo)
        || site.is_some_and(|d| sites.iter().any(|s| site_casa(s, d)))
}

/// Janela anônima de um navegador, pelas marcas do título (nunca guardado).
pub fn janela_anonima(processo: &str, titulo: &str) -> bool {
    if !e_navegador(processo) {
        return false;
    }
    let t = titulo.to_lowercase();
    MARCAS_ANONIMAS.iter().any(|m| t.contains(m))
}

#[cfg(test)]
mod testes {
    use super::*;

    fn regra(id: i64, tipo: TipoJanela, valor: &str, timer_id: i64) -> RegraJanela {
        RegraJanela { id, tipo, valor: valor.into(), nome: None, timer_id }
    }

    #[test]
    fn dominio_de_tira_o_que_nao_e_dominio() {
        assert_eq!(dominio_de("https://www.youtube.com/watch?v=x").as_deref(), Some("youtube.com"));
        assert_eq!(dominio_de("youtube.com/watch").as_deref(), Some("youtube.com"));
        assert_eq!(dominio_de("WWW.Exemplo.COM:8080/a").as_deref(), Some("exemplo.com"));
        assert_eq!(dominio_de("m.youtube.com").as_deref(), Some("m.youtube.com"));
        assert_eq!(dominio_de("user:senha@exemplo.com/x").as_deref(), Some("exemplo.com"));
        assert_eq!(dominio_de("localhost:3000").as_deref(), Some("localhost"));
        assert_eq!(dominio_de("192.168.0.10/admin").as_deref(), Some("192.168.0.10"));
        assert_eq!(dominio_de("http://exemplo.com#topo").as_deref(), Some("exemplo.com"));
        assert_eq!(dominio_de("exemplo.com?q=a b").as_deref(), Some("exemplo.com"));
        assert_eq!(dominio_de("  https://exemplo.com/  ").as_deref(), Some("exemplo.com"));
    }

    /// N24: o `_` no nome e o ponto final não escapam do "Nunca contar" nem da regra do site.
    #[test]
    fn n24_o_sublinhado_e_o_ponto_final_sao_do_site() {
        assert_eq!(dominio_de("https://minha_loja.exemplo.com/x").as_deref(), Some("minha_loja.exemplo.com"));
        assert_eq!(dominio_de("https://www.exemplo.com./x").as_deref(), Some("exemplo.com"));
        let sites = vec!["exemplo.com".to_string()];
        for t in ["https://minha_loja.exemplo.com/x", "exemplo.com."] {
            assert!(ignorado(&[], &sites, "msedge", dominio_de(t).as_deref()), "{t}");
        }
        assert_eq!(dominio_de("exemplo.com.."), None);
        assert_eq!(dominio_de("."), None);
    }

    #[test]
    fn dominio_de_recusa_o_que_nao_e_endereco() {
        for t in [
            "", "buscar algo", "exemplo", "D:/pasta/a.html", "file:///C:/a", "edge://settings", "about:blank",
            "-a.com", "a..com", "a-.com", "ftp://exemplo.com", "exemplo.com:abc", "a b.com",
        ] {
            assert_eq!(dominio_de(t), None, "{t:?}");
        }
        let longo = format!("{}.com", "a".repeat(64));
        assert_eq!(dominio_de(&longo), None, "rótulo de 64");
        assert!(dominio_de(&format!("{}.com", "a".repeat(63))).is_some());
    }

    #[test]
    fn site_casa_por_rotulo() {
        assert!(site_casa("youtube.com", "youtube.com"));
        assert!(site_casa("youtube.com", "www.youtube.com"));
        assert!(site_casa("youtube.com", "m.youtube.com"));
        assert!(!site_casa("youtube.com", "notyoutube.com"));
        assert!(!site_casa("curso.exemplo.com", "exemplo.com"));
    }

    #[test]
    fn regra_do_foco_site_vence_programa_e_o_mais_longo_vence() {
        let regras = vec![
            regra(1, TipoJanela::Programa, "msedge", 1),
            regra(2, TipoJanela::Site, "exemplo.com", 2),
            regra(3, TipoJanela::Site, "curso.exemplo.com", 3),
        ];
        let tudo = |_: &RegraJanela| true;
        let t = |site: Option<&str>, vale: &dyn Fn(&RegraJanela) -> bool| {
            regra_do_foco(&regras, "msedge", site, vale).map(|r| r.timer_id)
        };
        assert_eq!(t(Some("curso.exemplo.com"), &tudo), Some(3));
        assert_eq!(t(Some("www.exemplo.com"), &tudo), Some(2));
        assert_eq!(t(Some("youtube.com"), &tudo), Some(1));
        assert_eq!(t(None, &tudo), Some(1));
        assert_eq!(t(Some("curso.exemplo.com"), &|r: &RegraJanela| r.timer_id != 3), Some(2));
        assert_eq!(regra_do_foco(&regras, "krita", Some("curso.exemplo.com"), tudo).map(|r| r.timer_id), Some(3));
        assert_eq!(regra_do_foco(&regras, "krita", None, tudo), None);
    }

    #[test]
    fn ignorado_por_programa_e_por_sufixo() {
        let progs = vec!["explorer".to_string()];
        let sites = vec!["youtube.com".to_string()];
        assert!(ignorado(&progs, &sites, "explorer", None));
        assert!(!ignorado(&progs, &sites, "krita", None));
        assert!(ignorado(&progs, &sites, "msedge", Some("m.youtube.com")));
        assert!(!ignorado(&progs, &sites, "msedge", Some("notyoutube.com")));
        assert!(!ignorado(&progs, &sites, "msedge", None));
    }

    #[test]
    fn janela_anonima_so_no_navegador() {
        assert!(janela_anonima("msedge", "Nova guia - [InPrivate] - Microsoft Edge"));
        assert!(janela_anonima("chrome", "Nova guia (Incognito)"));
        assert!(janela_anonima("firefox", "Mozilla Firefox Private Browsing"));
        assert!(!janela_anonima("blender", "Nova guia - [InPrivate]"));
        assert!(!janela_anonima("msedge", "Página comum - Microsoft Edge"));
    }

    #[test]
    fn chave_de_programa_como_normalizar_processo() {
        assert_eq!(chave_de_programa("C:\\x\\Blender.EXE").as_deref(), Some("blender"));
        assert_eq!(chave_de_programa("krita").as_deref(), Some("krita"));
        assert_eq!(chave_de_programa(""), None);
        assert_eq!(chave_de_programa("  "), None);
        assert_eq!(chave_de_programa(".exe"), None);
    }

    #[test]
    fn navegadores() {
        assert!(e_navegador("msedge") && e_navegador("Firefox"));
        assert!(!e_navegador("blender"));
    }

    /// Revisão final I2: na 0.7.0 só o Edge lê o site; os outros navegadores seguem na lista (o
    /// "navegador inteiro" e as marcas da janela anônima).
    #[test]
    fn so_o_edge_le_o_site() {
        assert!(le_o_site("msedge") && le_o_site("MSEdge"));
        for p in ["chrome", "firefox", "brave", "vivaldi", "opera", "blender"] {
            assert!(!le_o_site(p), "{p}");
        }
        assert!(LEITURA_DE_SITE.iter().all(|p| e_navegador(p)), "só navegadores leem o site");
    }
}
