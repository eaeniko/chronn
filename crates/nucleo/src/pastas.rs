// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! Regras de pasta (rodada 15): a pasta-mãe (uma pasta com vários projetos dentro), o que vale
//! como regra e o "Trocar por uma subpasta…".
//!
//! O disco (a regra (b) da pasta-mãe, `varios_projetos`) nunca é lido com a trava do núcleo (spec
//! 008): o laço lê as pastas das perguntas fora dela e guarda a leitura (`VariosLidos`), e o
//! `conferir_regra` lê antes de pegar a trava e passa o resultado (`conferir`). A pasta de rede
//! nunca é lida (`pasta_remota`, `ler_varios`).

use std::collections::{HashMap, HashSet};
use std::path::Path;

use fila::pasta_ignorada;
use serde::Serialize;

use crate::modelo::RegraPasta;
use crate::motor::{chave_de_pasta, pasta_larga, raiz_do_projeto};
use crate::tempo::Ms;

/// Texto da pasta larga demais para regra.
#[allow(non_snake_case)]
pub fn ERRO_PASTA_LARGA() -> &'static str {
    crate::idioma::ta("erro.pasta_larga")
}
/// Texto da pasta que nunca conta.
#[allow(non_snake_case)]
pub fn ERRO_PASTA_IGNORADA() -> &'static str {
    crate::idioma::ta("erro.pasta_ignorada")
}

/// O que a tela precisa saber antes de gravar uma regra de pasta (rodada 15).
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Conferencia {
    /// Onde a regra fica: a raiz do projeto (num worktree do Claude Code, a pasta antes do
    /// `\.claude\worktrees\`), como a regra grava.
    pub pasta: String,
    /// Pasta com vários projetos dentro: a regra vale, mas a caixa vem desmarcada, com o aviso.
    pub pasta_mae: bool,
    /// A regra desta pasta já é de outro timer (o id dele): gravar passa a regra para este.
    pub outro_timer: Option<i64>,
    /// A regra não pode ficar aqui (raiz de drive, pasta do usuário, pasta que nunca conta).
    pub erro: Option<String>,
}

/// Onde fica a regra de `pasta`: a raiz do projeto (num worktree do Claude Code, a pasta antes do
/// `\.claude\worktrees\`), sem a barra do fim (`G:\` vira `G:`, que a tela mostra assim mesmo).
pub fn pasta_da_regra(pasta: &str) -> &str {
    raiz_do_projeto(pasta.trim()).trim_end_matches(['\\', '/'])
}

/// Confere uma regra para `pasta` no timer `timer_id` (nenhum: o timer ainda não existe).
/// `perfil`: a pasta do usuário (`%USERPROFILE%`). `varios`: a regra (b) da pasta-mãe em
/// `pasta_da_regra(pasta)`, lida do disco por quem chama, antes de pegar a trava (`ler_varios`;
/// sem leitura, `false`). Aqui nada lê o disco (spec 008).
pub fn conferir(
    pasta: &str,
    timer_id: Option<i64>,
    regras: &[RegraPasta],
    ignoradas: &[String],
    perfil: Option<&str>,
    varios: bool,
) -> Conferencia {
    let pasta = pasta_da_regra(pasta).to_string();
    let erro = if pasta_larga(&pasta, perfil) {
        Some(ERRO_PASTA_LARGA().to_string())
    } else if pasta_ignorada(&pasta, ignoradas) {
        Some(ERRO_PASTA_IGNORADA().to_string())
    } else {
        None
    };
    let chave = chave_de_pasta(&pasta);
    let outro_timer = regras
        .iter()
        .find(|r| chave_de_pasta(&r.pasta) == chave && Some(r.timer_id) != timer_id)
        .map(|r| r.timer_id);
    let pasta_mae = erro.is_none() && pasta_mae(&pasta, regras, varios);
    Conferencia { pasta, pasta_mae, outro_timer, erro }
}

/// `pasta` é ancestral de `outra` (sem diferenciar maiúsculas nem barras; a própria pasta não)?
pub fn ancestral(pasta: &str, outra: &str) -> bool {
    let (p, o) = (chave_de_pasta(pasta), chave_de_pasta(outra));
    !p.is_empty() && o.len() > p.len() + 1 && o.starts_with(&p) && o.as_bytes()[p.len()] == b'/'
}

/// A pasta está em `outra` ou é ela?
pub fn dentro_de(pasta: &str, outra: &str) -> bool {
    chave_de_pasta(pasta) == chave_de_pasta(outra) || ancestral(outra, pasta)
}

/// Pasta-mãe pela regra (a): ela é ancestral da pasta de outra regra.
pub fn ancestral_de_outra_regra(pasta: &str, regras: &[RegraPasta]) -> bool {
    regras.iter().any(|r| ancestral(pasta, &r.pasta))
}

/// Pasta-mãe pela regra (b): 2 ou mais subpastas diretas com `.git` ou `.claude`. Lê só os nomes
/// das subpastas diretas, sem descer mais (e confere se cada uma tem uma dessas duas).
pub fn varios_projetos(pasta: &Path) -> bool {
    let Ok(dir) = std::fs::read_dir(pasta) else { return false };
    dir.filter_map(Result::ok)
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
        .filter(|e| e.path().join(".git").exists() || e.path().join(".claude").exists())
        .nth(1)
        .is_some()
}

/// A pasta é uma pasta-mãe (uma regra nela pegaria vários projetos)? Regra (a), ou a (b) já lida
/// do disco fora da trava (`varios`: de `ler_varios` ou do guardado do laço, `VariosLidos`). Não
/// toca o disco (spec 008).
pub fn pasta_mae(pasta: &str, regras: &[RegraPasta], varios: bool) -> bool {
    varios || ancestral_de_outra_regra(pasta, regras)
}

/// A pasta é de outro computador, pelo caminho (spec 008): `\\servidor\…`, `\\?\UNC\…`. Nunca é
/// lida: com a rede lenta ou fora, a leitura esperaria segundos. As do WSL (`\\wsl.localhost\…`,
/// `\\wsl$\…`) não: seguem a regra do WSL (`wsl::pode_tocar`).
pub fn pasta_remota(pasta: &str) -> bool {
    let n = fila::normaliza(pasta.trim());
    let Some(resto) = n.strip_prefix("//") else { return false };
    if resto.starts_with("?/unc/") || resto.starts_with("./unc/") {
        return true;
    }
    // `\\?\C:\…` e `\\.\C:\…`: o caminho longo de uma unidade (a unidade decide)
    !(resto.starts_with("?/") || resto.starts_with("./") || crate::wsl::distro_do_caminho(pasta).is_some())
}

/// A raiz da unidade de `pasta` (`C:\`), para perguntar ao Windows o tipo dela; sem letra de
/// unidade (a pasta de rede, a do WSL), nenhuma.
pub fn raiz_da_unidade(pasta: &str) -> Option<String> {
    let p = pasta.trim();
    let p = p.strip_prefix(r"\\?\").or_else(|| p.strip_prefix(r"\\.\")).unwrap_or(p);
    let mut c = p.chars();
    match (c.next(), c.next()) {
        (Some(l), Some(':')) if l.is_ascii_alphabetic() => Some(format!("{l}:\\")),
        _ => None,
    }
}

/// A regra (b) de `pasta` lida do disco, onde ler pode: nunca na pasta de rede (`pasta_remota`),
/// nem na do WSL sem a distro rodando (`wsl::pode_tocar`, revisão I1: ler ligaria a distro), nem na
/// unidade que não é deste computador (`unidade_local`: o app pergunta ao Windows, e só a fixa, a
/// removível e a de RAM passam). `None`: não leu. Quem chama fica fora da trava do núcleo.
pub fn ler_varios(pasta: &str, unidade_local: impl Fn(&str) -> bool) -> Option<bool> {
    if pasta_remota(pasta) {
        return None;
    }
    let pode = match crate::wsl::distro_do_caminho(pasta) {
        Some(_) => crate::wsl::pode_tocar(pasta),
        None => unidade_local(pasta),
    };
    pode.then(|| varios_projetos(Path::new(pasta)))
}

/// O "Trocar por uma subpasta…" da sessão: só vale a pasta da regra ou uma subpasta dela que
/// contenha a pasta da conversa.
pub fn subpasta_valida(regra: &str, nova: &str, cwd: &str) -> bool {
    chave_de_pasta(regra) == chave_de_pasta(nova) || (ancestral(regra, nova) && dentro_de(cwd, nova))
}

/// Quanto tempo vale a leitura das subpastas de uma pasta das perguntas (era o `CACHE_PASTA_MAE`).
pub const RELER_PASTA_MAE_MS: Ms = 60_000;

/// A regra (b) das pastas das perguntas de sessão nova, lida pelo laço (spec 008): por pasta (a
/// `chave_de_pasta`), o valor e quando foi lido. O snapshot só consulta (`valor`); o laço pede as
/// pastas a ler (`a_ler`), lê fora da trava (`ler_varios`) e guarda (`guardar`). Só em memória.
#[derive(Clone, Debug, Default)]
pub struct VariosLidos {
    lidas: HashMap<String, (Ms, bool)>,
}

impl VariosLidos {
    /// A leitura guardada de `pasta`; sem leitura ainda, `false`. Vencida, segue valendo até a
    /// próxima (sem isto, o aviso de uma pasta do WSL piscava; re-revisão R2).
    pub fn valor(&self, pasta: &str) -> bool {
        self.lidas.get(&chave_de_pasta(pasta)).is_some_and(|(_, v)| *v)
    }

    /// As pastas de `pastas` (as das perguntas abertas) a ler agora: sem leitura, ou com ela
    /// vencida (`RELER_PASTA_MAE_MS`; com o relógio que voltou, também). Cada uma uma vez. As
    /// leituras das pastas que saíram das perguntas são esquecidas.
    pub fn a_ler(&mut self, pastas: &[String], agora: Ms) -> Vec<String> {
        let chaves: HashSet<String> = pastas.iter().map(|p| chave_de_pasta(p)).collect();
        self.lidas.retain(|c, _| chaves.contains(c));
        let mut vistas = HashSet::new();
        pastas
            .iter()
            .filter(|p| {
                let c = chave_de_pasta(p);
                let vencida = self.lidas.get(&c).is_none_or(|(em, _)| agora < *em || agora - em >= RELER_PASTA_MAE_MS);
                vistas.insert(c) && vencida
            })
            .cloned()
            .collect()
    }

    /// Guarda a leitura de `pasta` feita em `agora`; devolve se o valor mudou (sem leitura antes,
    /// valia `false`).
    pub fn guardar(&mut self, pasta: &str, varios: bool, agora: Ms) -> bool {
        let antes = self.lidas.insert(chave_de_pasta(pasta), (agora, varios)).is_some_and(|(_, v)| v);
        antes != varios
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    fn r(id: i64, pasta: &str) -> RegraPasta {
        RegraPasta { id, pasta: pasta.into(), timer_id: id }
    }

    /// O laço lê e guarda (spec 008); o que a pergunta mostra vem do guardado, sem o disco.
    #[test]
    fn a_pasta_com_varios_projetos_avisa_na_pergunta() {
        let d = tempfile::tempdir().unwrap();
        let raiz = d.path().join("Projetos");
        for p in ["a", "b"] {
            std::fs::create_dir_all(raiz.join(p).join(".git")).unwrap();
        }
        std::fs::create_dir_all(raiz.join("a").join("src")).unwrap();
        let raiz = raiz.to_string_lossy().to_string();
        let projeto = format!("{raiz}\\a");
        let mut g = VariosLidos::default();
        for p in g.a_ler(&[raiz.clone(), projeto.clone()], 0) {
            if let Some(v) = ler_varios(&p, |_| true) {
                g.guardar(&p, v, 0);
            }
        }
        assert!(pasta_mae(&raiz, &[], g.valor(&raiz)));
        assert!(!pasta_mae(&projeto, &[], g.valor(&projeto)), "o projeto não");
        // pela regra (a), sem olhar o disco
        assert!(pasta_mae("Z:\\Nao\\Existe", &[r(1, "Z:\\Nao\\Existe\\app")], g.valor("Z:\\Nao\\Existe")));
    }

    #[test]
    fn ancestral_sem_maiusculas_nem_barras() {
        assert!(ancestral("G:\\Empresa\\Projeto", "G:\\Empresa\\Projeto\\Flow"));
        assert!(ancestral("g:/empresa/projeto/", "G:\\Empresa\\Projeto\\Flow\\sub"));
        assert!(!ancestral("G:\\Empresa\\Projeto", "G:\\Empresa\\Projeto"), "a própria pasta não");
        assert!(!ancestral("G:\\Empresa\\Projeto", "G:\\Empresa\\Projeto A"), "outro nome que começa igual");
        assert!(!ancestral("G:\\Empresa\\Projeto\\Flow", "G:\\Empresa\\Projeto"));
    }

    #[test]
    fn pasta_mae_no_wsl_sem_saber_se_a_distro_roda_so_pela_regra_a() {
        // revisão I1: o `read_dir` ligaria a distro; numa distro que nenhum `rodando()` listou, o
        // disco não é tocado (o nome é só deste teste)
        let pasta = r"\\wsl.localhost\ParadaDoTesteI1\home\u\projetos";
        assert_eq!(ler_varios(pasta, |_| true), None);
        assert!(!pasta_mae(pasta, &[], ler_varios(pasta, |_| true).unwrap_or(false)));
        assert!(pasta_mae(pasta, &[r(1, r"\\wsl$\ParadaDoTesteI1\home\u\projetos\site")], false), "a regra (a) segue valendo");
    }

    #[test]
    fn pasta_mae_pela_regra_a() {
        let regras = [r(1, "G:\\Empresa\\Projeto\\Flow"), r(2, "D:\\Outro")];
        assert!(ancestral_de_outra_regra("G:\\Empresa\\Projeto", &regras));
        assert!(ancestral_de_outra_regra("G:\\Empresa", &regras));
        assert!(!ancestral_de_outra_regra("G:\\Empresa\\Projeto\\Flow", &regras), "ela mesma");
        assert!(!ancestral_de_outra_regra("G:\\Empresa\\Projeto\\Cliente A", &regras));
        assert!(!ancestral_de_outra_regra("G:\\Empresa\\Projeto", &[]));
    }

    #[test]
    fn pasta_mae_pela_regra_b_numa_pasta_temporaria() {
        let d = tempfile::tempdir().unwrap();
        let mae = d.path();
        // um projeto com .git: ainda não
        std::fs::create_dir_all(mae.join("Flow").join(".git")).unwrap();
        std::fs::create_dir_all(mae.join("docs")).unwrap();
        std::fs::write(mae.join("leia.txt"), "x").unwrap();
        assert!(!varios_projetos(mae));
        // o segundo, com .claude: pasta-mãe
        std::fs::create_dir_all(mae.join("Cliente A").join(".claude")).unwrap();
        assert!(varios_projetos(mae));
        let m = mae.to_string_lossy();
        assert!(pasta_mae(&m, &[], ler_varios(&m, |_| true).unwrap()));
        // só as subpastas diretas: um projeto mais fundo não conta
        let outra = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(outra.path().join("a").join("b").join(".git")).unwrap();
        std::fs::create_dir_all(outra.path().join("c").join(".git")).unwrap();
        assert!(!varios_projetos(outra.path()));
        assert!(!varios_projetos(&mae.join("nao-existe")));
    }

    #[test]
    fn conferir_corta_o_worktree_e_recusa_o_que_nao_pode() {
        let regras = [r(1, "G:\\Empresa\\Projeto\\Flow"), r(2, "G:\\Projeto A")];
        let ign = ["G:\\Pessoal".to_string()];
        let perfil = Some("C:\\Users\\usuario");
        let c = conferir("G:\\Projeto A\\.claude\\worktrees\\x\\sub", Some(2), &regras, &ign, perfil, false);
        assert_eq!(c, Conferencia { pasta: "G:\\Projeto A".into(), pasta_mae: false, outro_timer: None, erro: None });
        // a regra da pasta é de outro timer
        assert_eq!(conferir("g:/projeto a/", Some(5), &regras, &ign, perfil, false).outro_timer, Some(2));
        assert_eq!(conferir("G:\\Projeto A", None, &regras, &ign, perfil, false).outro_timer, Some(2), "timer novo");
        // ancestral de outra regra: pasta-mãe
        assert!(conferir("G:\\Empresa\\Projeto", Some(5), &regras, &ign, perfil, false).pasta_mae);
        // raiz de drive, pasta do usuário, pasta que nunca conta
        for (p, e) in [
            ("G:\\", ERRO_PASTA_LARGA()),
            ("G:", ERRO_PASTA_LARGA()),
            ("C:\\Users\\usuario", ERRO_PASTA_LARGA()),
            ("C:\\Users\\outro", ERRO_PASTA_LARGA()),
            ("G:\\Pessoal\\x", ERRO_PASTA_IGNORADA()),
        ] {
            let c = conferir(p, Some(1), &regras, &ign, perfil, true);
            assert_eq!(c.erro.as_deref(), Some(e), "{p}");
            assert!(!c.pasta_mae);
        }
    }

    // ---- spec 008: nada de disco com a trava; a pasta de rede nunca é lida ----

    #[test]
    fn conferir_nao_le_o_disco_e_usa_a_leitura_de_quem_chama() {
        // uma pasta com dois projetos: sem a leitura passada, não é pasta-mãe (nada lê o disco aqui)
        let d = tempfile::tempdir().unwrap();
        for p in ["site-novo", "app"] {
            std::fs::create_dir_all(d.path().join(p).join(".git")).unwrap();
        }
        let raiz = d.path().to_string_lossy().to_string();
        let c = conferir(&raiz, None, &[], &[], None, false);
        assert!(!c.pasta_mae && c.erro.is_none(), "{c:?}");
        // a leitura feita antes da trava (`ler_varios`) entra pelo parâmetro
        assert!(conferir(&raiz, None, &[], &[], None, ler_varios(&raiz, |_| true).unwrap()).pasta_mae);
        // a leitura é da pasta onde a regra fica (a raiz do projeto, sem a barra do fim)
        assert_eq!(pasta_da_regra("G:\\Projeto A\\.claude\\worktrees\\x\\sub"), "G:\\Projeto A");
        assert_eq!(pasta_da_regra(" G:\\ "), "G:");
    }

    #[test]
    fn pasta_de_rede_pelo_caminho() {
        for p in [
            r"\\servidor\projetos",
            r"\\servidor\projetos\site-novo",
            "//servidor/projetos/site-novo",
            r"\\?\UNC\servidor\projetos\site-novo",
            r"\\?\unc\servidor\projetos",
            r"\\.\UNC\servidor\projetos",
            // o WSL pelo caminho UNC longo: tratado como rede (nunca lido), por segurança
            r"\\?\UNC\wsl.localhost\Ubuntu\home\u\projetos",
            r"\\?\UNC\wsl$\Ubuntu\home\u\projetos",
        ] {
            assert!(pasta_remota(p), "{p}");
        }
        // o WSL segue a regra dele (`wsl::pode_tocar`); as do disco, a da unidade
        for p in [
            r"\\wsl.localhost\Ubuntu\home\u\projetos",
            r"\\wsl$\Ubuntu\home\u\projetos",
            r"C:\Users\pessoa\Projetos\site-novo",
            "D:/Projetos",
            r"\\?\C:\Projetos\site-novo",
            r"\\.\C:\Projetos\site-novo",
            "",
        ] {
            assert!(!pasta_remota(p), "{p}");
        }
    }

    #[test]
    fn raiz_da_unidade_de_cada_caminho() {
        assert_eq!(raiz_da_unidade(r"C:\Users\pessoa\Projetos\site-novo").as_deref(), Some(r"C:\"));
        assert_eq!(raiz_da_unidade("d:/Projetos").as_deref(), Some(r"d:\"));
        assert_eq!(raiz_da_unidade("G:").as_deref(), Some(r"G:\"));
        assert_eq!(raiz_da_unidade(r"\\?\C:\Projetos").as_deref(), Some(r"C:\"));
        assert_eq!(raiz_da_unidade(r"\\servidor\projetos"), None);
        assert_eq!(raiz_da_unidade(r"\\wsl.localhost\Ubuntu\home"), None);
        assert_eq!(raiz_da_unidade("Projetos"), None);
        assert_eq!(raiz_da_unidade("1:\\x"), None);
    }

    #[test]
    fn a_leitura_das_subpastas_pula_a_rede_o_wsl_parado_e_a_unidade_de_fora() {
        let d = tempfile::tempdir().unwrap();
        for p in ["a", "b"] {
            std::fs::create_dir_all(d.path().join(p).join(".git")).unwrap();
        }
        let raiz = d.path().to_string_lossy().to_string();
        assert_eq!(ler_varios(&raiz, |_| true), Some(true));
        assert_eq!(ler_varios(&format!("{raiz}\\a"), |_| true), Some(false));
        // a unidade que não é deste computador (o app pergunta ao Windows): nem lê
        let perguntada = std::cell::RefCell::new(vec![]);
        assert_eq!(
            ler_varios(&raiz, |p: &str| {
                perguntada.borrow_mut().push(p.to_string());
                false
            }),
            None
        );
        assert_eq!(*perguntada.borrow(), [raiz.clone()]);
        // a pasta de rede, pelo caminho: nem pergunta a unidade
        let nunca = |_: &str| -> bool { panic!("a pasta de rede não chega à unidade") };
        assert_eq!(ler_varios(r"\\servidor\projetos", nunca), None);
        assert_eq!(ler_varios(r"\\?\UNC\servidor\projetos", nunca), None);
        // o WSL sem saber se a distro roda (o nome é só deste teste): nem lê, nem pergunta a unidade
        assert_eq!(ler_varios(r"\\wsl.localhost\ParadaDoTeste008\home\u\projetos", nunca), None);
    }

    #[test]
    fn o_guardado_das_pastas_vence_em_1_min_e_sai_quando_a_pergunta_sai() {
        let mut g = VariosLidos::default();
        let (a, b) = (r"C:\Users\pessoa\Projetos".to_string(), r"D:\Trabalho".to_string());
        let ambas = [a.clone(), b.clone()];
        assert!(!g.valor(&a), "sem leitura: false");
        // a mesma pasta escrita de outro jeito sai uma vez só
        assert_eq!(g.a_ler(&[a.clone(), b.clone(), "c:/users/pessoa/projetos/".into()], 0), ambas);
        assert!(g.guardar(&a, true, 0), "mudou");
        assert!(!g.guardar(&b, false, 0), "sem leitura, valia false");
        assert!(g.valor("c:/users/pessoa/projetos/"), "sem diferenciar maiúsculas nem barras");
        assert!(g.a_ler(&ambas, RELER_PASTA_MAE_MS - 1).is_empty(), "antes de 1 min");
        assert_eq!(g.a_ler(&ambas, RELER_PASTA_MAE_MS), ambas);
        assert!(!g.guardar(&a, true, RELER_PASTA_MAE_MS), "igual");
        assert!(g.guardar(&b, true, RELER_PASTA_MAE_MS));
        // vencida e ainda não relida (a distro parou, por exemplo): o valor de antes segue valendo
        assert!(g.valor(&b));
        // a pergunta de `b` saiu: a leitura dela é esquecida
        assert_eq!(g.a_ler(&[a.clone()], RELER_PASTA_MAE_MS + 1), Vec::<String>::new());
        assert!(!g.valor(&b));
        assert!(g.valor(&a));
        // o relógio que voltou: relê
        assert_eq!(g.a_ler(&[a.clone()], 0), [a]);
    }

    #[test]
    fn subpasta_que_contem_a_conversa() {
        let regra = "G:\\Empresa\\Projeto";
        let cwd = "G:\\Empresa\\Projeto\\Flow\\app";
        assert!(subpasta_valida(regra, "G:\\Empresa\\Projeto", cwd), "a própria pasta da regra");
        assert!(subpasta_valida(regra, "G:\\Empresa\\Projeto\\Flow", cwd));
        assert!(subpasta_valida(regra, "g:/empresa/projeto/flow/app", cwd), "a pasta da conversa");
        assert!(!subpasta_valida(regra, "G:\\Empresa\\Projeto\\Cliente A", cwd), "não contém a conversa");
        assert!(!subpasta_valida(regra, "G:\\Empresa", cwd), "acima da regra");
        assert!(!subpasta_valida(regra, "D:\\Flow", cwd));
    }
}
