// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! Os hooks que voltam sozinhos (spec 036). O instalador do kit do usuário regrava o
//! `~/.claude/settings.json` do Ubuntu sem os hooks dos outros programas, e as sessões de lá param
//! de contar. Aqui fica o que decide, sem tocar no WSL nem no app:
//! - `olhar` e `Olhador`: a assinatura do arquivo (tamanho e data), o estado dos hooks e o problema
//!   (link simbólico, JSON inválido). O `Olhador` só relê o arquivo quando a assinatura muda.
//! - `Vigias`: um vigia por lugar (`"windows"` ou o nome da distro), só em memória. Com a opção
//!   "Religar os hooks sozinho" ligada, religa quando o arquivo está há `ESPERA_ESTAVEL_MS` sem
//!   mudar (o outro programa pode estar no meio da escrita), nunca com problema, e para ali na
//!   briga (a saída seguinte a `RELIGAR_POR_HORA` religar sozinho em 1 h). Só os hooks que
//!   sumiram de vez: os de outra versão (outra pasta, ou um evento tirado à mão) só mudam com o
//!   clique da pessoa (decisão 15), e o dock segue avisando.
//! - `religar_se_igual`: a escrita (`hooks_claude::religar`) só se o arquivo segue como o vigia viu.
//!
//! Nada do conteúdo do arquivo sai daqui: nem para o log, nem para a tela.
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::hooks_claude::{self, EstadoHooks, ProblemaHooks};
use crate::tempo::Ms;

/// O lugar do `settings.json` do Windows (os outros lugares são os nomes das distros).
pub const LUGAR_WINDOWS: &str = "windows";
/// Quanto tempo o arquivo fica sem mudar antes do religar sozinho.
pub const ESPERA_ESTAVEL_MS: Ms = 3_000;
/// A janela da briga.
pub const BRIGA_JANELA_MS: Ms = 60 * 60_000;
/// Quantos religar sozinho cabem em `BRIGA_JANELA_MS` no mesmo lugar: os hooks saírem de novo
/// depois disso (a 3ª saída em 1 h) é briga com outro programa, e o Chronn para de religar ali.
pub const RELIGAR_POR_HORA: usize = 2;
/// Por quanto tempo um religar sozinho fica no estado da tela (o dock avisa uma vez).
pub const RELIGADOS_NA_TELA_MS: Ms = 2 * 60_000;
/// O recuo depois de um religar sozinho que ficou "para depois" (o WSL não respondeu, a distro
/// parou): a 1ª tentativa seguinte em 30 s, a 2ª em 2 min. Na `ADIADOS_ATE_FALHAR`ª seguida, o
/// dock avisa que falhou, e o Chronn só tenta de novo quando o arquivo mudar (revisão M1).
pub const RECUO_MS: [Ms; 2] = [30_000, 2 * 60_000];
pub const ADIADOS_ATE_FALHAR: u32 = 3;

/// O tamanho e a data do arquivo: mudam quando alguém grava.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Assinatura {
    pub tamanho: u64,
    pub modificado: Option<std::time::SystemTime>,
}

/// A assinatura do arquivo (seguindo o link); sem o arquivo, nenhuma.
pub fn assinatura(caminho: &Path) -> Option<Assinatura> {
    let m = std::fs::metadata(caminho).ok()?;
    m.is_file().then(|| Assinatura { tamanho: m.len(), modificado: m.modified().ok() })
}

/// O que se vê no `settings.json` de um lugar.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Olhada {
    /// Nenhuma: o arquivo não existe.
    pub assinatura: Option<Assinatura>,
    pub estado: EstadoHooks,
    /// Com os hooks fora: o arquivo é um link simbólico ou não é um JSON válido (o Chronn não
    /// mexe). Com os hooks ligados, nenhum.
    pub problema: Option<ProblemaHooks>,
}

/// Olha o arquivo agora. Nenhuma: não deu para ler (fica para a próxima vez).
pub fn olhar(caminho: &Path, comando: &str) -> Option<Olhada> {
    let link = std::fs::symlink_metadata(caminho).is_ok_and(|m| m.file_type().is_symlink());
    let Some(assinatura) = assinatura(caminho) else {
        // sem o arquivo (ou um link quebrado): os hooks estão fora
        let problema = link.then_some(ProblemaHooks::Link);
        return Some(Olhada { assinatura: None, estado: EstadoHooks::Desligado, problema });
    };
    let texto = std::fs::read_to_string(caminho).ok()?;
    let Some(valor) = hooks_claude::valor_do_texto(&texto) else {
        let problema = Some(if link { ProblemaHooks::Link } else { ProblemaHooks::Invalido });
        return Some(Olhada { assinatura: Some(assinatura), estado: EstadoHooks::Desligado, problema });
    };
    let estado = hooks_claude::estado_do_valor(&valor, comando);
    // um link com os hooks lá dentro está bem; com eles fora, o Chronn não mexe
    let problema = (estado != EstadoHooks::Ligado && link).then_some(ProblemaHooks::Link);
    Some(Olhada { assinatura: Some(assinatura), estado, problema })
}

/// `olhar` com memória: o arquivo só é lido de novo quando a assinatura (ou o link) muda.
#[derive(Debug, Default)]
pub struct Olhador {
    vistos: BTreeMap<PathBuf, (Assinatura, bool, String, Olhada)>,
}

impl Olhador {
    pub fn olhar(&mut self, caminho: &Path, comando: &str) -> Option<Olhada> {
        let link = std::fs::symlink_metadata(caminho).is_ok_and(|m| m.file_type().is_symlink());
        if let (Some(a), Some((va, vl, vc, o))) = (assinatura(caminho), self.vistos.get(caminho)) {
            if *va == a && *vl == link && vc == comando {
                return Some(*o);
            }
        }
        let o = olhar(caminho, comando)?;
        match o.assinatura {
            Some(a) => {
                self.vistos.insert(caminho.to_path_buf(), (a, link, comando.to_string(), o));
            }
            None => {
                self.vistos.remove(caminho);
            }
        }
        Some(o)
    }
}

/// Por que o religar não gravou.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum NaoReligou {
    /// O arquivo tem um problema (link, JSON inválido) ou a escrita falhou: o dock avisa.
    Problema(ProblemaHooks),
    /// Agora não (o arquivo mudou desde a última olhada, a distro parou, o WSL não respondeu):
    /// fica para a próxima vez.
    Depois(String),
}

/// Religa (`hooks_claude::religar`) só se o arquivo segue com a assinatura `esperada` (a que o
/// vigia viu parada; nenhuma: sem conferir, o clique da pessoa).
pub fn religar_se_igual(caminho: &Path, comando: &str, sozinho: bool, esperada: Option<Assinatura>) -> Result<Option<PathBuf>, NaoReligou> {
    if esperada.is_some() && assinatura(caminho) != esperada {
        return Err(NaoReligou::Depois("o arquivo mudou".into()));
    }
    hooks_claude::religar(caminho, comando, sozinho).map_err(NaoReligou::Problema)
}

/// Um lugar com os hooks fora, para a tela (o dock avisa uma vez por `lugar` e `desde`).
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct HookFora {
    pub lugar: String,
    /// Desde quando os hooks estão fora (a primeira vez que o Chronn viu).
    pub desde: Ms,
    /// O que impede religar: link, JSON inválido, a escrita que falhou ou a briga.
    pub problema: Option<ProblemaHooks>,
    /// O Chronn vai religar sozinho daqui a pouco (a opção ligada, sem problema, com o arquivo e
    /// com os hooks fora de todo): o dock não pergunta.
    pub religa_sozinho: bool,
    /// Os hooks do Chronn estão lá, mas de outra versão (outra pasta, ou faltando evento): o dock
    /// diz isso, e não que saíram (revisão M4), e só o clique da pessoa atualiza (decisão 15).
    pub antigos: bool,
}

/// Um religar sozinho dos últimos `RELIGADOS_NA_TELA_MS`, para o dock avisar.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct HookReligado {
    pub lugar: String,
    pub em: Ms,
}

#[derive(Clone, Debug, Default)]
struct Vigia {
    /// Desde quando os hooks estão fora; nenhum: estão lá.
    fora_desde: Option<Ms>,
    /// A assinatura vista por último com os hooks fora, e desde quando ela não muda.
    assinatura: Option<Assinatura>,
    estavel_desde: Ms,
    /// A assinatura está parada há `ESPERA_ESTAVEL_MS` (na última olhada).
    estavel: bool,
    /// Já ficou parada alguma vez nesta saída: só então a tela fica sabendo (o outro programa
    /// pode estar no meio da escrita; revisão M2).
    assentou: bool,
    /// O problema do arquivo (link, JSON inválido): a tela só mostra com o arquivo parado.
    problema_arquivo: Option<ProblemaHooks>,
    /// Os hooks de outra versão (e não fora de todo): o religar sozinho não mexe (decisão 15).
    antigos: bool,
    /// O religar sozinho que falhou (a escrita, ou o "para depois" repetido): sai quando o arquivo
    /// muda.
    falha: Option<ProblemaHooks>,
    /// Os religar sozinho "para depois" seguidos, e quando tentar de novo (revisão M1).
    adiados: u32,
    proxima: Ms,
    /// A briga: só o "Religar" da pessoa (ou desligar o lugar) tira.
    briga: bool,
    /// Os religar sozinho de `BRIGA_JANELA_MS` para cá.
    religados: Vec<Ms>,
}

impl Vigia {
    /// Os hooks estão lá: a saída acaba (a briga e os religados ficam).
    fn voltaram(&mut self) {
        *self = Vigia { briga: self.briga, religados: std::mem::take(&mut self.religados), ..Vigia::default() };
    }
}

/// Os vigias dos lugares (só em memória).
#[derive(Clone, Debug, Default)]
pub struct Vigias {
    lugares: BTreeMap<String, Vigia>,
    recentes: Vec<(String, Ms)>,
}

impl Vigias {
    /// O que se viu agora no `lugar`. `ligado`: a pessoa ligou os hooks ali (o Windows com
    /// `hooks_windows_ligados`, a distro na lista); sem isso, o lugar é esquecido. `sozinho`: a
    /// opção "Religar os hooks sozinho". Devolve se é hora de religar sozinho: quem chama grava
    /// (`religar_se_igual`, com a assinatura da olhada) e conta o resultado (`religou` ou `falhou`).
    pub fn ver(&mut self, lugar: &str, o: &Olhada, agora: Ms, ligado: bool, sozinho: bool) -> bool {
        if !ligado {
            self.lugares.remove(lugar);
            return false;
        }
        let v = self.lugares.entry(lugar.to_string()).or_default();
        v.religados.retain(|t| agora - t < BRIGA_JANELA_MS);
        if o.estado == EstadoHooks::Ligado {
            v.voltaram();
            return false;
        }
        if v.fora_desde.is_none() || v.assinatura != o.assinatura {
            // saiu agora, ou o arquivo mudou: os 3 s recomeçam, o problema é o do arquivo novo, e
            // o religar que falhou ou ficou para depois pode tentar de novo
            v.fora_desde.get_or_insert(agora);
            v.assinatura = o.assinatura;
            v.estavel_desde = agora;
            v.problema_arquivo = o.problema;
            v.antigos = o.estado == EstadoHooks::Antigo;
            v.falha = None;
            v.adiados = 0;
            v.proxima = 0;
        }
        v.estavel = agora - v.estavel_desde >= ESPERA_ESTAVEL_MS;
        v.assentou |= v.estavel;
        if !sozinho
            || v.antigos
            || v.briga
            || v.problema_arquivo.is_some()
            || v.falha.is_some()
            || v.assinatura.is_none()
            || !v.estavel
            || agora < v.proxima
        {
            return false;
        }
        if v.religados.len() >= RELIGAR_POR_HORA {
            v.briga = true;
            return false;
        }
        true
    }

    /// Os hooks foram religados no `lugar`. Sozinho: conta para a briga e o dock avisa. Pelo
    /// clique da pessoa: a briga sai.
    pub fn religou(&mut self, lugar: &str, agora: Ms, sozinho: bool) {
        let v = self.lugares.entry(lugar.to_string()).or_default();
        v.voltaram();
        if sozinho {
            v.religados.push(agora);
            self.recentes.push((lugar.to_string(), agora));
        } else {
            v.briga = false;
            v.religados.clear();
        }
        self.recentes.retain(|(_, t)| agora - t < RELIGADOS_NA_TELA_MS);
    }

    /// O religar sozinho não gravou por um problema: o dock avisa, e o Chronn não tenta de novo
    /// até o arquivo mudar.
    pub fn falhou(&mut self, lugar: &str, problema: ProblemaHooks, agora: Ms) {
        let v = self.lugares.entry(lugar.to_string()).or_default();
        v.fora_desde.get_or_insert(agora);
        v.assentou = true;
        v.falha = Some(problema);
    }

    /// O religar sozinho ficou "para depois" (o WSL não respondeu, a distro parou, o arquivo
    /// mudou no meio): tenta de novo com recuo, e na `ADIADOS_ATE_FALHAR`ª seguida vira "falhou"
    /// (revisão M1).
    pub fn adiou(&mut self, lugar: &str, agora: Ms) {
        let v = self.lugares.entry(lugar.to_string()).or_default();
        v.adiados += 1;
        if v.adiados >= ADIADOS_ATE_FALHAR {
            v.fora_desde.get_or_insert(agora);
            v.assentou = true;
            v.falha = Some(ProblemaHooks::Falhou);
        } else {
            v.proxima = agora + RECUO_MS[(v.adiados as usize - 1).min(RECUO_MS.len() - 1)];
        }
    }

    /// Esquece os lugares que não valem mais (a distro desligada).
    pub fn manter(&mut self, vale: impl Fn(&str) -> bool) {
        self.lugares.retain(|l, _| vale(l));
        self.recentes.retain(|(l, _)| vale(l));
    }

    /// Os lugares com os hooks fora agora (`sozinho`: a opção ligada). Um lugar só aparece depois
    /// de o arquivo ficar parado uma vez, e o problema do arquivo, só com ele parado.
    pub fn fora(&self, sozinho: bool) -> Vec<HookFora> {
        self.lugares
            .iter()
            .filter(|(_, v)| v.assentou)
            .filter_map(|(lugar, v)| {
                let desde = v.fora_desde?;
                let problema = if v.briga {
                    Some(ProblemaHooks::Briga)
                } else {
                    v.falha.or(v.problema_arquivo.filter(|_| v.estavel))
                };
                let religa_sozinho = sozinho && problema.is_none() && v.assinatura.is_some() && !v.antigos;
                Some(HookFora { lugar: lugar.clone(), desde, problema, religa_sozinho, antigos: v.antigos })
            })
            .collect()
    }

    /// O `lugar` vai religar sozinho logo (com a opção, fora de todo, sem problema, sem briga e sem
    /// recuo): o laço do WSL volta mais cedo para não esperar os 10 s.
    pub fn religa_logo(&self, lugar: &str, sozinho: bool, agora: Ms) -> bool {
        self.lugares.get(lugar).is_some_and(|v| {
            sozinho
                && v.fora_desde.is_some()
                && v.assinatura.is_some()
                && !v.antigos
                && !v.briga
                && v.problema_arquivo.is_none()
                && v.falha.is_none()
                && agora >= v.proxima
        })
    }

    /// Os religar sozinho dos últimos `RELIGADOS_NA_TELA_MS`.
    pub fn religados(&self, agora: Ms) -> Vec<HookReligado> {
        self.recentes
            .iter()
            .filter(|(_, t)| agora - t < RELIGADOS_NA_TELA_MS)
            .map(|(lugar, em)| HookReligado { lugar: lugar.clone(), em: *em })
            .collect()
    }
}

#[cfg(test)]
mod testes {
    use super::*;
    use std::fs;

    const CMD: &str = "\"/home/u/.worktimer/bin/work-timer-hook\"";
    const KIT: &str = "{\"hooks\": {\"Stop\": [{\"hooks\": [{\"type\": \"command\", \"command\": \"node kit.mjs\"}]}]}}\n";

    fn fora(a: u64) -> Olhada {
        Olhada { assinatura: Some(Assinatura { tamanho: a, modificado: None }), estado: EstadoHooks::Desligado, problema: None }
    }
    fn ligado() -> Olhada {
        Olhada { assinatura: Some(Assinatura { tamanho: 999, modificado: None }), estado: EstadoHooks::Ligado, problema: None }
    }

    #[test]
    fn olhar_diz_o_estado_e_o_problema_e_so_rele_quando_muda() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("settings.json");
        let o = olhar(&p, CMD).unwrap();
        assert_eq!((o.assinatura, o.estado, o.problema), (None, EstadoHooks::Desligado, None), "sem o arquivo");
        fs::write(&p, KIT).unwrap();
        let o = olhar(&p, CMD).unwrap();
        assert_eq!((o.estado, o.problema), (EstadoHooks::Desligado, None));
        assert_eq!(o.assinatura.unwrap().tamanho, KIT.len() as u64);
        fs::write(&p, "{ quebrado").unwrap();
        assert_eq!(olhar(&p, CMD).unwrap().problema, Some(ProblemaHooks::Invalido));
        hooks_claude::religar(&d.path().join("novo.json"), CMD, false).unwrap();
        assert_eq!(olhar(&d.path().join("novo.json"), CMD).unwrap().estado, EstadoHooks::Ligado);
        // o olhador guarda a última olhada enquanto a assinatura é a mesma
        let mut olhador = Olhador::default();
        fs::write(&p, KIT).unwrap();
        let antes = olhador.olhar(&p, CMD).unwrap();
        assert_eq!(olhador.olhar(&p, CMD), Some(antes));
        hooks_claude::religar(&p, CMD, false).unwrap();
        assert_eq!(olhador.olhar(&p, CMD).unwrap().estado, EstadoHooks::Ligado, "mudou: relê");
    }

    /// Os 3 s: o religar sozinho espera o arquivo ficar parado; mudou no meio, recomeça.
    #[test]
    fn o_religar_sozinho_espera_o_arquivo_ficar_3_s_sem_mudar() {
        let mut v = Vigias::default();
        let t = 1_000_000;
        assert!(!v.ver("Ubuntu", &fora(10), t, true, true), "acabou de sair");
        assert!(v.religa_logo("Ubuntu", true, t) && !v.religa_logo("Ubuntu", false, t));
        assert!(v.fora(true).is_empty(), "o arquivo pode estar no meio da escrita: a tela ainda não sabe");
        assert!(!v.ver("Ubuntu", &fora(10), t + 2_000, true, true), "2 s parado ainda não");
        // o outro programa ainda está gravando: os 3 s recomeçam, o "desde" fica
        assert!(!v.ver("Ubuntu", &fora(20), t + 2_500, true, true));
        assert!(!v.ver("Ubuntu", &fora(20), t + 5_000, true, true));
        assert!(v.ver("Ubuntu", &fora(20), t + 5_500, true, true), "3 s parado: religa");
        assert_eq!(v.fora(true), [HookFora { lugar: "Ubuntu".into(), desde: t, problema: None, religa_sozinho: true, antigos: false }]);
        // a opção desligada: nunca religa, e a tela pergunta
        let mut v = Vigias::default();
        assert!(!v.ver("Ubuntu", &fora(10), t, true, false));
        assert!(!v.ver("Ubuntu", &fora(10), t + 60_000, true, false));
        assert!(!v.fora(false)[0].religa_sozinho);
        // sem o arquivo: não cria sozinho, e a tela pergunta
        let mut v = Vigias::default();
        let sem = Olhada { assinatura: None, estado: EstadoHooks::Desligado, problema: None };
        assert!(!v.ver("Ubuntu", &sem, t, true, true));
        assert!(!v.ver("Ubuntu", &sem, t + 60_000, true, true));
        assert!(!v.fora(true)[0].religa_sozinho);
    }

    /// O lugar que a pessoa não ligou (ou desligou) nunca religa nem avisa.
    #[test]
    fn o_lugar_que_nao_foi_ligado_nunca_religa() {
        let mut v = Vigias::default();
        let t = 1_000_000;
        assert!(!v.ver("Debian", &fora(10), t, false, true));
        assert!(!v.ver("Debian", &fora(10), t + 60_000, false, true));
        assert!(v.fora(true).is_empty());
        // ligado e depois desligado: esquecido
        v.ver("Ubuntu", &fora(10), t, true, true);
        v.manter(|l| l != "Ubuntu");
        assert!(v.fora(true).is_empty());
    }

    /// Link e JSON inválido: não mexe e avisa; o arquivo mudou, olha de novo. A escrita que falhou
    /// não tenta de novo até o arquivo mudar.
    #[test]
    fn com_problema_nao_religa_ate_o_arquivo_mudar() {
        let mut v = Vigias::default();
        let t = 1_000_000;
        let invalido = Olhada { problema: Some(ProblemaHooks::Invalido), ..fora(5) };
        assert!(!v.ver("Ubuntu", &invalido, t, true, true));
        assert!(!v.ver("Ubuntu", &invalido, t + 60_000, true, true));
        assert_eq!(v.fora(true)[0].problema, Some(ProblemaHooks::Invalido));
        assert!(!v.fora(true)[0].religa_sozinho);
        // o kit terminou de gravar um JSON válido: religa depois dos 3 s
        assert!(!v.ver("Ubuntu", &fora(50), t + 61_000, true, true));
        assert_eq!(v.fora(true)[0].problema, None);
        assert!(v.ver("Ubuntu", &fora(50), t + 64_000, true, true));
        v.falhou("Ubuntu", ProblemaHooks::Falhou, t + 64_000);
        assert!(!v.ver("Ubuntu", &fora(50), t + 90_000, true, true), "não tenta de novo");
        assert_eq!(v.fora(true)[0].problema, Some(ProblemaHooks::Falhou));
        assert!(!v.ver("Ubuntu", &fora(60), t + 91_000, true, true));
        assert!(v.ver("Ubuntu", &fora(60), t + 94_000, true, true), "o arquivo mudou: tenta");
        let link = Olhada { problema: Some(ProblemaHooks::Link), ..fora(70) };
        assert!(!v.ver("Ubuntu", &link, t + 95_000, true, true));
        assert!(!v.ver("Ubuntu", &link, t + 200_000, true, true));
        assert_eq!(v.fora(true)[0].problema, Some(ProblemaHooks::Link));
    }

    /// A briga: duas vezes religados sozinho em 1 h, a 3ª saída para ali e avisa; o "Religar" da
    /// pessoa zera. Depois de 1 h sem briga, conta de novo.
    #[test]
    fn a_terceira_saida_em_1_h_e_briga_e_o_religar_da_pessoa_zera() {
        let mut v = Vigias::default();
        let t = 1_000_000;
        let sair_e_religar = |v: &mut Vigias, em: Ms, a: u64| {
            assert!(!v.ver("Ubuntu", &fora(a), em, true, true));
            assert!(v.ver("Ubuntu", &fora(a), em + 3_000, true, true), "religa em {em}");
            v.religou("Ubuntu", em + 3_000, true);
            assert!(!v.ver("Ubuntu", &ligado(), em + 5_000, true, true));
        };
        sair_e_religar(&mut v, t, 1);
        assert_eq!(v.religados(t + 4_000), [HookReligado { lugar: "Ubuntu".into(), em: t + 3_000 }]);
        assert!(v.religados(t + 3_000 + RELIGADOS_NA_TELA_MS).is_empty(), "o aviso some");
        sair_e_religar(&mut v, t + 20 * 60_000, 2);
        // a 3ª saída em menos de 1 h: briga
        let t3 = t + 40 * 60_000;
        assert!(!v.ver("Ubuntu", &fora(3), t3, true, true));
        assert!(!v.ver("Ubuntu", &fora(3), t3 + 3_000, true, true));
        assert_eq!(v.fora(true)[0].problema, Some(ProblemaHooks::Briga));
        assert!(!v.ver("Ubuntu", &fora(3), t3 + 30 * 60_000, true, true), "a briga não vence sozinha");
        // a pessoa clicou em "Religar"
        v.religou("Ubuntu", t3 + 31 * 60_000, false);
        assert!(v.fora(true).is_empty());
        sair_e_religar(&mut v, t3 + 40 * 60_000, 4);
        sair_e_religar(&mut v, t3 + 50 * 60_000, 5);
        // mais de 1 h depois do primeiro desses dois: cabe de novo
        sair_e_religar(&mut v, t3 + 101 * 60_000, 6);
    }
    /// Revisão M2: o JSON inválido visto no meio da escrita do kit não vira aviso; só o que fica
    /// 3 s parado. Revisão M4: os hooks de outra versão aparecem como antigos.
    #[test]
    fn o_problema_so_aparece_com_o_arquivo_parado_e_os_antigos_tem_nome() {
        let mut v = Vigias::default();
        let t = 1_000_000;
        let invalido = Olhada { problema: Some(ProblemaHooks::Invalido), ..fora(5) };
        assert!(!v.ver("Ubuntu", &invalido, t, true, false));
        assert!(v.fora(false).is_empty());
        // o kit terminou de gravar 2 s depois: a tela só vê os hooks fora
        assert!(!v.ver("Ubuntu", &fora(50), t + 2_000, true, false));
        assert!(!v.ver("Ubuntu", &fora(50), t + 5_000, true, false));
        assert_eq!(v.fora(false)[0].problema, None);
        // já assentado, um JSON inválido de passagem também não aparece antes dos 3 s
        assert!(!v.ver("Ubuntu", &invalido, t + 6_000, true, false));
        assert_eq!(v.fora(false)[0].problema, None);
        assert!(!v.ver("Ubuntu", &invalido, t + 9_000, true, false));
        assert_eq!(v.fora(false)[0].problema, Some(ProblemaHooks::Invalido));
        // os antigos
        let mut v = Vigias::default();
        let antigo = Olhada { estado: EstadoHooks::Antigo, ..fora(7) };
        v.ver("Ubuntu", &antigo, t, true, false);
        v.ver("Ubuntu", &antigo, t + 3_000, true, false);
        assert!(v.fora(false)[0].antigos);
        v.ver("Ubuntu", &fora(8), t + 4_000, true, false);
        assert!(!v.fora(false)[0].antigos, "o kit tirou de vez");
    }

    /// Revisão M1: o religar sozinho "para depois" (o WSL não respondeu) tenta de novo em 30 s,
    /// depois em 2 min, e na 3ª vez vira "falhou" até o arquivo mudar.
    #[test]
    fn o_para_depois_recua_e_na_terceira_vez_falhou() {
        let mut v = Vigias::default();
        let t = 1_000_000;
        v.ver("Ubuntu", &fora(10), t, true, true);
        assert!(v.ver("Ubuntu", &fora(10), t + 3_000, true, true));
        v.adiou("Ubuntu", t + 3_000);
        assert!(!v.ver("Ubuntu", &fora(10), t + 6_000, true, true), "não a cada 3 s");
        assert!(!v.religa_logo("Ubuntu", true, t + 6_000), "o laço do WSL não corre");
        assert!(!v.ver("Ubuntu", &fora(10), t + 32_000, true, true));
        assert!(v.fora(true)[0].religa_sozinho, "o dock segue quieto enquanto espera");
        assert!(v.ver("Ubuntu", &fora(10), t + 33_000, true, true), "30 s depois");
        v.adiou("Ubuntu", t + 33_000);
        assert!(!v.ver("Ubuntu", &fora(10), t + 100_000, true, true));
        assert!(v.ver("Ubuntu", &fora(10), t + 153_000, true, true), "2 min depois");
        v.adiou("Ubuntu", t + 153_000);
        assert_eq!(v.fora(true)[0].problema, Some(ProblemaHooks::Falhou));
        assert!(!v.fora(true)[0].religa_sozinho);
        assert!(!v.ver("Ubuntu", &fora(10), t + 3_600_000, true, true), "só com o arquivo mudando");
        v.ver("Ubuntu", &fora(11), t + 3_601_000, true, true);
        assert!(v.ver("Ubuntu", &fora(11), t + 3_604_000, true, true), "mudou: tenta de novo");
    }

    /// Decisão 15: os hooks de outra versão (outra pasta, ou um evento tirado à mão) não são
    /// reescritos sozinhos, nem com a opção ligada: o dock avisa, com o botão. Os que sumiram de vez
    /// seguem voltando sozinhos.
    #[test]
    fn os_hooks_de_outra_versao_so_mudam_pelo_clique() {
        let mut v = Vigias::default();
        let t = 1_000_000;
        let antigo = Olhada { estado: EstadoHooks::Antigo, ..fora(7) };
        assert!(!v.ver("Ubuntu", &antigo, t, true, true));
        assert!(!v.religa_logo("Ubuntu", true, t), "o laço do WSL não corre");
        for dt in [3_000, 60_000, 3_600_000] {
            assert!(!v.ver("Ubuntu", &antigo, t + dt, true, true), "nunca sozinho ({dt} ms)");
        }
        assert_eq!(v.fora(true), [HookFora { lugar: "Ubuntu".into(), desde: t, problema: None, religa_sozinho: false, antigos: true }]);
        // o clique da pessoa religa (quem chama grava) e a saída acaba
        v.religou("Ubuntu", t + 3_700_000, false);
        assert!(!v.ver("Ubuntu", &ligado(), t + 3_701_000, true, true));
        assert!(v.fora(true).is_empty());
        // o kit tirou de vez: volta sozinho depois dos 3 s
        assert!(!v.ver("Ubuntu", &fora(8), t + 3_800_000, true, true));
        assert!(v.religa_logo("Ubuntu", true, t + 3_800_000));
        assert!(v.ver("Ubuntu", &fora(8), t + 3_803_000, true, true));
        // de outra versão de novo (o arquivo mudou): para de religar sozinho
        assert!(!v.ver("Ubuntu", &Olhada { estado: EstadoHooks::Antigo, ..fora(9) }, t + 3_804_000, true, true));
        assert!(!v.ver("Ubuntu", &Olhada { estado: EstadoHooks::Antigo, ..fora(9) }, t + 3_810_000, true, true));
    }
}
