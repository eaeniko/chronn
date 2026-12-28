// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! O dia inventado do "Ver como fica" (spec 026, US 026.4): dois espaços, três grupos e sete timers,
//! com um dia de 9h às 15h42. A janela de exemplo grava isto num banco só dela; daí em diante é o app
//! de verdade, com um Windows inventado: um programa ligado a um timer, sempre em foco.
use chrono::{Datelike, NaiveDate};
use rusqlite::Result;

use crate::banco::Banco;
use crate::config::{AO_FECHAR_SAIR, AO_MINIMIZAR_BARRA};
use crate::idioma::{nome_padrao, Idioma};
use crate::modelo::{MotivoFim, Mudanca, Origem, TipoJanela, ATIVIDADE_ESTUDO, ATIVIDADE_REUNIAO, ATIVIDADE_TRABALHO};
use crate::motor::{Amostra, Foco};
use crate::tempo::{ms_local, Ms, MIN};

/// A hora do exemplo: o dia inventado acaba nela, a qualquer hora de verdade.
pub const HORA: (u32, u32) = (15, 42);
/// O fim do dia que quem conta é o motor, com o programa inventado em foco (a janela já abre com um
/// timer rodando).
pub const AQUECER_MS: Ms = MIN;
/// O programa inventado (o executável normalizado e o nome).
const PROGRAMA: (&str, &str) = ("figma", "Figma");

/// O "agora" do exemplo no dia `dia`.
pub fn agora_do_exemplo(dia: NaiveDate, fuso_min: i32) -> Ms {
    ms_local(dia.year(), dia.month(), dia.day(), HORA.0, HORA.1, fuso_min)
}

/// Um timer do exemplo: o nome (pt, en), a cor, a atividade e os trechos, em minutos antes do fim do
/// dia.
struct T {
    nome: (&'static str, &'static str),
    cor: &'static str,
    atividade: i64,
    origem: Origem,
    trechos: &'static [(i64, i64)],
}

const fn t(nome: (&'static str, &'static str), cor: &'static str, atividade: i64, origem: Origem, trechos: &'static [(i64, i64)]) -> T {
    T { nome, cor, atividade, origem, trechos }
}

struct G {
    nome: (&'static str, &'static str),
    cor: &'static str,
    timers: &'static [T],
}

/// 9h–10h45 e 11h21–12h08 na página inicial, os chamados no meio, o almoço, o inglês às 13h e a tarde
/// na página inicial, com 42 min da loja ao mesmo tempo (o total e o tempo real ficam diferentes).
const TRABALHO: &[G] = &[
    G {
        nome: ("Site novo", "New website"),
        cor: "#7b88ff",
        timers: &[
            t(("Página inicial", "Home page"), "#7b88ff", ATIVIDADE_TRABALHO, Origem::Janela, &[(402, 297), (261, 214), (120, 0)]),
            t(("Loja", "Store"), "#2fd19b", ATIVIDADE_TRABALHO, Origem::Manual, &[(97, 55)]),
            t(("Textos", "Copy"), "#f2c84b", ATIVIDADE_TRABALHO, Origem::Manual, &[]),
        ],
    },
    G {
        nome: ("Suporte", "Support"),
        cor: "#e86fa6",
        timers: &[
            t(("Chamados", "Tickets"), "#e86fa6", ATIVIDADE_TRABALHO, Origem::Manual, &[(297, 261)]),
            t(("Reunião da semana", "Weekly meeting"), "#5ec8f0", ATIVIDADE_REUNIAO, Origem::Manual, &[]),
        ],
    },
];
const PESSOAL: &[G] = &[G {
    nome: ("Estudos", "Studies"),
    cor: "#9bd35a",
    timers: &[
        t(("Inglês", "Spanish"), "#9bd35a", ATIVIDADE_ESTUDO, Origem::Manual, &[(162, 120)]),
        t(("Violão", "Guitar"), "#c37be6", ATIVIDADE_ESTUDO, Origem::Manual, &[]),
    ],
}];
const ESPACOS: &[((&str, &str), &str, &[G])] = &[(("Trabalho", "Work"), "#7b88ff", TRABALHO), (("Pessoal", "Personal"), "#2fd19b", PESSOAL)];

/// Grava o dia inventado num banco novo, com o fim em `agora` (menos o `AQUECER_MS`, que é do motor), e
/// a config sem nada que pergunte, ensine ou vá à internet.
pub fn criar_dia(b: &Banco, agora: Ms, fuso_min: i32, i: Idioma) -> Result<()> {
    let n = |(pt, en): (&'static str, &'static str)| if i == Idioma::En { en } else { pt };
    for (id, chave) in [(ATIVIDADE_TRABALHO, "padrao.trabalho"), (ATIVIDADE_REUNIAO, "padrao.reuniao"), (ATIVIDADE_ESTUDO, "padrao.estudo")] {
        if let Some(mut a) = b.atividades()?.into_iter().find(|a| a.id == id) {
            a.nome = nome_padrao(i, chave).into();
            b.editar_atividade(&a)?;
        }
    }
    let mut mud = vec![];
    for (k, (nome, cor, grupos)) in ESPACOS.iter().enumerate() {
        let espaco = if k == 0 {
            // o espaço do banco novo vira o primeiro
            let mut e = b.espacos()?.remove(0);
            e.nome = n(*nome).into();
            e.cor = (*cor).into();
            b.editar_espaco(&e)?;
            e.id
        } else {
            b.criar_espaco(n(*nome), cor)?
        };
        for g in *grupos {
            let grupo = b.criar_grupo_em(n(g.nome), g.cor, espaco)?;
            for x in g.timers {
                let id = b.criar_timer_no(Some(grupo), espaco, n(x.nome), x.cor, agora, fuso_min)?;
                if x.atividade != ATIVIDADE_TRABALHO {
                    let mut timer = b.timers()?.into_iter().find(|y| y.id == id).expect("o timer acabou de ser criado");
                    timer.atividade_padrao_id = x.atividade;
                    b.editar_timer(&timer)?;
                }
                if x.origem == Origem::Janela {
                    b.criar_regra_janela(TipoJanela::Programa, PROGRAMA.0, Some(PROGRAMA.1), id)?;
                }
                for (de, ate) in x.trechos {
                    let par = (Some(id), None::<String>, x.origem);
                    let fim = if *ate == 0 { agora - AQUECER_MS } else { agora - ate * MIN };
                    let motivo = if x.origem == Origem::Janela { MotivoFim::SaiuDaJanela } else { MotivoFim::Pausa };
                    mud.push(Mudanca::Abriu { timer_id: par.0, sessao_id: par.1.clone(), origem: par.2, inicio: agora - de * MIN, atividade_id: x.atividade });
                    mud.push(Mudanca::Fechou { timer_id: par.0, sessao_id: par.1, origem: par.2, fim, motivo });
                }
            }
        }
    }
    b.aplicar(&mud)?;
    let mut c = b.config_app()?;
    c.tour_visto = true;
    c.dicas_ligadas = false;
    c.contagem_avisada = true;
    c.contar_copia = false;
    c.atualizar_auto = false;
    c.perguntar_programa_s = 0;
    c.ao_fechar = AO_FECHAR_SAIR.into();
    c.ao_minimizar = AO_MINIMIZAR_BARRA.into();
    b.salvar_config_app(&c)
}

/// O Windows inventado do exemplo no instante `t`: o programa ligado à "Página inicial" em foco, com
/// alguém usando o PC. A janela de exemplo nunca olha para o Windows de verdade.
pub fn amostra(t: Ms) -> Amostra {
    let foco = Foco { processo: PROGRAMA.0.into(), nome: PROGRAMA.1.into(), janela: 1, ..Default::default() };
    Amostra { t, processo: Some(PROGRAMA.0.into()), titulo: Some(PROGRAMA.1.into()), em_foco: true, janela: Some(1), foco: Some(foco), ..Default::default() }
}


#[cfg(test)]
mod testes {
    use super::*;
    use crate::banco::Banco;
    use crate::idioma::Idioma;
    use crate::tempo::{ms_local, Ms, MIN};
    use chrono::NaiveDate;

    const F: i32 = -180;

    fn dia(i: Idioma) -> (Banco, Ms) {
        let agora = agora_do_exemplo(NaiveDate::from_ymd_opt(2026, 12, 28).unwrap(), F);
        let b = Banco::abrir_memoria().unwrap();
        criar_dia(&b, agora, F, i).unwrap();
        (b, agora)
    }

    #[test]
    fn o_dia_inventado_soma_6h32_com_5h50_de_tempo_real() {
        let (b, agora) = dia(Idioma::Pt);
        assert_eq!(agora, ms_local(2026, 12, 28, 15, 42, F));
        let t = b.trechos_entre(ms_local(2026, 12, 28, 0, 0, F), agora).unwrap();
        assert!(t.iter().all(|x| x.fim.is_some_and(|f| f <= agora && f > x.inicio)), "nada aberto nem no futuro: {t:?}");
        let soma: Ms = t.iter().map(|x| x.fim.unwrap() - x.inicio).sum();
        // o último minuto quem conta é o motor, com o programa inventado em foco
        assert_eq!(soma + AQUECER_MS, (6 * 60 + 32) * MIN);
        let mut p: Vec<(Ms, Ms)> = t.iter().map(|x| (x.inicio, x.fim.unwrap())).collect();
        p.sort();
        let (mut real, mut ate) = (0, 0);
        for (i, f) in p {
            real += (f - i.max(ate)).max(0);
            ate = ate.max(f);
        }
        assert_eq!(real + AQUECER_MS, (5 * 60 + 50) * MIN);
    }

    #[test]
    fn os_espacos_os_grupos_e_os_timers_na_ordem_da_tela() {
        for (i, espacos, grupos, timers) in [
            (Idioma::Pt, ["Trabalho", "Pessoal"], ["Site novo", "Suporte", "Estudos"], ["Página inicial", "Loja", "Textos", "Chamados", "Reunião da semana", "Inglês", "Violão"]),
            (Idioma::En, ["Work", "Personal"], ["New website", "Support", "Studies"], ["Home page", "Store", "Copy", "Tickets", "Weekly meeting", "Spanish", "Guitar"]),
        ] {
            let (b, _) = dia(i);
            // as do banco novo nascem no idioma do Windows, que pode não ser o de quem abriu
            let a: Vec<String> = b.atividades().unwrap().into_iter().map(|a| a.nome).collect();
            assert_eq!(a, if i == Idioma::En { ["Work", "Meeting", "Study"] } else { ["Trabalho", "Reunião", "Estudo"] });
            let e = b.espacos().unwrap();
            assert_eq!(e.iter().map(|x| x.nome.as_str()).collect::<Vec<_>>(), espacos, "o espaço do banco novo não sobra");
            let mut g = vec![];
            let mut t = vec![];
            for x in &e {
                for id in b.lista_de_grupos(x.id).unwrap() {
                    g.push(b.nomes_dos_grupos().unwrap()[&id].clone());
                    let todos = b.timers().unwrap();
                    t.extend(b.lista_de_timers(Some(id), x.id).unwrap().iter().map(|n| todos.iter().find(|y| y.id == *n).unwrap().nome.clone()));
                }
            }
            assert_eq!(g, grupos);
            assert_eq!(t, timers);
        }
    }

    /// O exemplo não pergunta nada, não abre tour nem dica, não busca versão e não conta a cópia; e
    /// fechar ou minimizar não leva a uma bandeja que ali não existe.
    #[test]
    fn a_config_do_exemplo_nao_pede_nada() {
        let (b, _) = dia(Idioma::Pt);
        let c = b.config_app().unwrap();
        assert!(c.tour_visto && c.contagem_avisada);
        assert!(!c.dicas_ligadas && !c.contar_copia && !c.atualizar_auto);
        assert_eq!((c.ao_fechar.as_str(), c.ao_minimizar.as_str(), c.perguntar_programa_s), ("sair", "barra", 0));
    }
}
