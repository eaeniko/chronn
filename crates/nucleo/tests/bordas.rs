// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! Casos de borda da contagem (spec 007) que só usam a API pública do núcleo: o motor e o banco
//! juntos, como o app faz (cada `Mudanca` do motor vai para o `Banco::aplicar`).
use fila::EventoHook;
use nucleo::banco::Banco;
use nucleo::config::{ConfigApp, ConfigMotor};
use nucleo::modelo::{EstadoSessao, Ligacao, Mudanca, Origem, Pergunta, RegraPasta, Sessao};
use nucleo::motor::Motor;
use nucleo::tempo::{ms_local, Ms, MIN};

const F: i32 = -180;
fn d17(hh: u32, mm: u32) -> Ms {
    ms_local(2026, 11, 17, hh, mm, F)
}
fn d18(hh: u32, mm: u32) -> Ms {
    ms_local(2026, 11, 18, hh, mm, F)
}
fn ev(t: Ms, evento: &str, sessao: &str) -> EventoHook {
    EventoHook {
        t,
        evento: evento.into(),
        sessao: sessao.into(),
        cwd: "G:\\Projeto".into(),
        transcript: None,
        notificacao: None,
        origem: None,
        conta: None,
        aviso_de_tarefa: false,
    }
}

/// N05: o banco deixava em A, aberto para sempre, o trecho de ontem que o motor passou para B.
#[test]
fn heranca_com_trecho_de_ontem_aberto_deixa_trecho_orfao_no_banco() {
    let b = Banco::abrir_memoria().unwrap();
    let a = b.criar_timer(None, "A", "#a00").unwrap();
    let tb = b.criar_timer(None, "B", "#b00").unwrap();
    // o app fechou às 23:00 e abre às 00:30: o dia do motor já é o 18
    let mut m = Motor::novo(ConfigMotor::de(&ConfigApp::default(), F), d18(0, 30));
    m.regras_pasta = vec![RegraPasta { id: 1, pasta: "G:\\Projeto".into(), timer_id: a }];
    // a conversa anterior, com o mesmo nome e a mesma pasta, ligada à mão a B
    m.sessoes.insert(
        "antes".into(),
        Sessao {
            id: "antes".into(),
            cwd: "G:\\Projeto".into(),
            nome: Some("Conversa X".into()),
            transcript: None,
            timer_id: Some(tb),
            estado: EstadoSessao::Parada,
            ultimo_evento: d17(22, 0),
            terminou_em: Some(d17(22, 0)),
            criada_em: d17(10, 0),
            ligacao: Some(Ligacao::Mao),
            desligada_em: None,
            origem: None,
            conta: None,
        },
    );
    // a fila relida ao abrir: a continuada começou às 23:50 na pasta com a regra de A e trabalha
    let mut mud = m.evento(&ev(d17(23, 50), "UserPromptSubmit", "nova"));
    for t in (1..=8).map(|i| d17(23, 50) + i * 5 * MIN) {
        mud.extend(m.evento(&ev(t, "PostToolUse", "nova")));
    }
    b.aplicar(&mud).unwrap();
    let abertos = b.abertos().unwrap();
    assert_eq!(abertos.iter().map(|t| (t.timer_id, t.inicio)).collect::<Vec<_>>(), [(Some(a), d17(23, 50))]);
    // o nome chega no mesmo ciclo: a sessão herda B da conversa anterior
    m.sessoes.get_mut("nova").unwrap().nome = Some("Conversa X".into());
    let mud = m.herdar("nova", d18(0, 30), true, |_| true);
    b.aplicar(&mud).unwrap();
    assert_eq!(m.abertos.iter().map(|t| t.timer_id).collect::<Vec<_>>(), [Some(tb)]);
    // o `Stop` das 00:40: nada fica aberto no banco, e o trecho está em B, como no motor
    let mut mud = m.evento(&ev(d18(0, 35), "PostToolUse", "nova"));
    mud.extend(m.evento(&ev(d18(0, 40), "Stop", "nova")));
    b.aplicar(&mud).unwrap();
    assert!(m.abertos.is_empty());
    assert_eq!(b.abertos().unwrap(), vec![], "nenhum trecho fica aberto no banco");
    let tr = b.trechos_entre(d17(0, 0), d18(23, 0)).unwrap();
    assert_eq!(tr.iter().map(|t| (t.timer_id, t.inicio, t.fim)).collect::<Vec<_>>(), [(Some(tb), d17(23, 50), Some(d18(0, 40)))]);
}

/// Revisão I1 (spec 007): duas linhas abertas do mesmo par ao abrir o app; o fechamento da mais
/// velha fechava também a mais nova, no início dela, e a mais nova perdia o tempo todo.
#[test]
fn ao_reabrir_com_duas_linhas_do_mesmo_par_conta_so_a_mais_nova() {
    let b = Banco::abrir_memoria().unwrap();
    let a = b.criar_timer(None, "A", "#a00").unwrap();
    let tb = b.criar_timer(None, "B", "#b00").unwrap();
    let abriu = |timer_id: i64, sessao_id: Option<&str>, origem: Origem, inicio: Ms| Mudanca::Abriu {
        timer_id: Some(timer_id),
        sessao_id: sessao_id.map(Into::into),
        origem,
        inicio,
        atividade_id: 1,
    };
    // o órfão do N05 em A desde as 23:50 de ontem e o trecho certo em B desde as 10:00 (a mesma
    // sessão e a mesma origem); e dois ▶ abertos em A; o app fechou às 11:00
    b.aplicar(&[
        abriu(a, Some("s"), Origem::Claude, d17(23, 50)),
        abriu(a, None, Origem::Manual, d18(9, 0)),
        abriu(tb, Some("s"), Origem::Claude, d18(10, 0)),
        abriu(a, None, Origem::Manual, d18(10, 30)),
    ])
    .unwrap();
    let mut m = Motor::novo(ConfigMotor::de(&ConfigApp::default(), F), d18(11, 30));
    let mud = m.ao_reabrir(b.abertos().unwrap(), d18(11, 0), None, d18(11, 30));
    b.aplicar(&mud).unwrap();
    assert!(b.abertos().unwrap().is_empty(), "nada fica aberto");
    let v: Vec<_> = b.trechos_entre(d17(0, 0), d18(23, 0)).unwrap().iter().map(|t| (t.timer_id, t.origem, t.inicio, t.fim)).collect();
    assert_eq!(
        v,
        [
            // as mais velhas: duração zero (não se sabe quando pararam)
            (Some(a), Origem::Claude, d17(23, 50), Some(d17(23, 50))),
            (Some(a), Origem::Manual, d18(9, 0), Some(d18(9, 0))),
            // as mais novas: até o último tique
            (Some(tb), Origem::Claude, d18(10, 0), Some(d18(11, 0))),
            (Some(a), Origem::Manual, d18(10, 30), Some(d18(11, 0))),
        ]
    );
    // a pergunta do app fechado traz o timer uma vez só
    assert!(matches!(&m.perguntas[..], [(_, Pergunta::AppFechado { timer_ids, .. })] if timer_ids == &vec![a]));
}
