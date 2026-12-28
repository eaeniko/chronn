// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! O tempo de antes (spec 026, US 026.1), gravado à parte: a tabela `trechos_estimados` guarda só o
//! timer, o início, o fim e quando foi trazido. Nenhuma soma do app a lê, então o estimado nunca entra
//! no total do dia, no número do timer nem no lançado.
use std::collections::BTreeMap;

use rusqlite::{params, Connection, Result};
use serde::Serialize;

use super::Banco;
use crate::passado::{menos, Intervalo};
use crate::tempo::Ms;

/// O que uma importação trouxe para um timer.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Trazido {
    /// Quando foi trazido (ms): a importação inteira tem o mesmo.
    pub importado_em: Ms,
    pub timer_id: i64,
    pub ms: Ms,
    /// O começo do primeiro trecho e o fim do último.
    pub de: Ms,
    pub ate: Ms,
}

/// A versão 16 (spec 026): a tabela do tempo de antes. Rodar de novo não muda nada; um app da versão 15
/// abre o banco (a tabela fica de fora do que ele lê e grava) e, por causa do `ON DELETE CASCADE`,
/// ainda consegue apagar um timer com tempo de antes.
pub(super) fn migrar_v16(conn: &Connection) -> Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS trechos_estimados (
            id INTEGER PRIMARY KEY,
            timer_id INTEGER NOT NULL REFERENCES timers(id) ON DELETE CASCADE,
            inicio INTEGER NOT NULL,
            fim INTEGER NOT NULL,
            importado_em INTEGER NOT NULL
        );
        PRAGMA user_version = 16;",
    )
}

/// A sessão acabou de ir para o timer: o que ela mediu sai do tempo de antes dele (a mesma hora não fica
/// medida e estimada no mesmo timer). O que sobra segue na importação de onde veio.
pub(super) fn tirar_o_medido(conn: &Connection, timer: i64, sessao: &str) -> Result<()> {
    let trechos = |sql: &str, p: &[&dyn rusqlite::ToSql]| -> Result<Vec<(i64, Intervalo, Ms)>> {
        let mut st = conn.prepare(sql)?;
        let v = st.query_map(p, |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?), r.get(3)?)))?;
        v.collect()
    };
    let estimados = trechos("SELECT id, inicio, fim, importado_em FROM trechos_estimados WHERE timer_id = ?1", params![timer])?;
    if estimados.is_empty() {
        return Ok(());
    }
    // o aberto vale do começo em diante: o tempo de antes nunca é do futuro
    let medido: Vec<Intervalo> =
        trechos("SELECT id, inicio, COALESCE(fim, ?3), 0 FROM trechos WHERE timer_id = ?1 AND sessao_id = ?2", params![timer, sessao, Ms::MAX])?
            .into_iter()
            .map(|(_, t, _)| t)
            .collect();
    for (id, trecho, importado_em) in estimados {
        let sobra = menos(&[trecho], &medido);
        if sobra == [trecho] {
            continue;
        }
        conn.execute("DELETE FROM trechos_estimados WHERE id = ?1", params![id])?;
        for (inicio, fim) in sobra {
            conn.execute(
                "INSERT INTO trechos_estimados (timer_id, inicio, fim, importado_em) VALUES (?1, ?2, ?3, ?4)",
                params![timer, inicio, fim, importado_em],
            )?;
        }
    }
    Ok(())
}

impl Banco {
    /// Grava o tempo de antes de cada timer, numa transação (um timer que não existe recusa tudo).
    /// `agora` identifica a importação, para o `desfazer_trazido`. Devolve quanto entrou.
    pub fn trazer(&self, por_timer: &BTreeMap<i64, Vec<Intervalo>>, agora: Ms) -> Result<Ms> {
        let tx = self.conn.unchecked_transaction()?;
        let mut total = 0;
        {
            let mut st = tx.prepare("INSERT INTO trechos_estimados (timer_id, inicio, fim, importado_em) VALUES (?1, ?2, ?3, ?4)")?;
            for (timer, trechos) in por_timer {
                for (inicio, fim) in trechos {
                    st.execute(params![timer, inicio, fim, agora])?;
                    total += fim - inicio;
                }
            }
        }
        tx.commit()?;
        Ok(total)
    }

    /// O que já foi trazido, por importação (a mais nova primeiro) e por timer (o com mais tempo
    /// primeiro).
    pub fn trazidos(&self) -> Result<Vec<Trazido>> {
        let mut st = self.conn.prepare(
            "SELECT importado_em, timer_id, SUM(fim - inicio), MIN(inicio), MAX(fim) FROM trechos_estimados
             GROUP BY importado_em, timer_id ORDER BY importado_em DESC, 3 DESC, timer_id",
        )?;
        let v = st.query_map([], |r| {
            Ok(Trazido { importado_em: r.get(0)?, timer_id: r.get(1)?, ms: r.get(2)?, de: r.get(3)?, ate: r.get(4)? })
        })?;
        v.collect()
    }

    /// Tira só o que a importação de `importado_em` trouxe. Devolve quantos trechos saíram.
    pub fn desfazer_trazido(&self, importado_em: Ms) -> Result<usize> {
        self.conn.execute("DELETE FROM trechos_estimados WHERE importado_em = ?1", params![importado_em])
    }

    /// O que cada um destes timers já tem: o medido (mesmo o descartado: a pessoa já decidiu sobre
    /// ele; o aberto conta até `agora`) e o tempo de antes já trazido. Fora de ordem.
    pub fn ja_no_timer(&self, timers: &[i64], agora: Ms) -> Result<BTreeMap<i64, Vec<Intervalo>>> {
        let mut st = self.conn.prepare(
            "SELECT inicio, COALESCE(fim, MAX(inicio, ?2)) FROM trechos WHERE timer_id = ?1
             UNION ALL SELECT inicio, fim FROM trechos_estimados WHERE timer_id = ?1",
        )?;
        let mut r = BTreeMap::new();
        for t in timers {
            let v = st.query_map(params![t, agora], |l| Ok((l.get(0)?, l.get(1)?)))?.collect::<Result<Vec<_>>>()?;
            r.insert(*t, v);
        }
        Ok(r)
    }

    /// O tempo de antes já trazido, de todos os timers (o arquivado também), trecho a trecho.
    pub fn trechos_trazidos(&self) -> Result<Vec<(i64, Intervalo)>> {
        let mut st = self.conn.prepare("SELECT timer_id, inicio, fim FROM trechos_estimados ORDER BY inicio, id")?;
        let v = st.query_map([], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?))))?;
        v.collect()
    }

    /// As sessões que o Chronn já conhece e desde quando: a que ele contou num timer, do primeiro
    /// trecho em diante, e a que a pessoa mandou não contar, dali em diante. O tempo delas depois disso
    /// não é "de antes".
    pub fn sessoes_com_o_chronn(&self) -> Result<BTreeMap<String, Ms>> {
        let mut st = self.conn.prepare(
            "SELECT id, MIN(em) FROM (
                SELECT sessao_id AS id, inicio AS em FROM trechos WHERE sessao_id IS NOT NULL AND timer_id IS NOT NULL
                UNION ALL SELECT id, desligada_em FROM sessoes WHERE desligada_em IS NOT NULL AND timer_id IS NULL
             ) GROUP BY id",
        )?;
        let v = st.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
        v.collect()
    }
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::banco::{tem_coluna, VERSAO_ESQUEMA};
    use crate::modelo::{EstadoSessao, MotivoFim, Mudanca, Origem, Sessao};
    use crate::tempo::{ms_local, MIN};

    const F: i32 = -180;
    fn h(hh: u32, mm: u32) -> Ms {
        ms_local(2026, 11, 20, hh, mm, F)
    }
    fn trecho(b: &Banco, timer: Option<i64>, sessao: Option<&str>, de: Ms, ate: Ms) {
        let (sessao_id, origem) = (sessao.map(str::to_string), if sessao.is_some() { Origem::Claude } else { Origem::Manual });
        b.aplicar(&[
            Mudanca::Abriu { timer_id: timer, sessao_id: sessao_id.clone(), origem, inicio: de, atividade_id: 1 },
            Mudanca::Fechou { timer_id: timer, sessao_id, origem, fim: ate, motivo: MotivoFim::Pausa },
        ])
        .unwrap();
    }

    #[test]
    fn migra_v15_para_v16_sem_mexer_em_nenhuma_hora() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("w.db");
        let antes = {
            // um banco da versão 15, sem a tabela, com horas
            let b = Banco::abrir_em(&p, h(9, 0), F).unwrap();
            let t = b.criar_timer(None, "Loja", "#111").unwrap();
            trecho(&b, Some(t), Some("s1"), h(9, 0), h(10, 0));
            b.conn.execute_batch("DROP TABLE trechos_estimados; PRAGMA user_version = 15;").unwrap();
            assert!(!tem_coluna(&b.conn, "trechos_estimados", "inicio").unwrap());
            (b.trechos_entre(Ms::MIN, Ms::MAX).unwrap(), b.tempo_guardado(h(12, 0), 0, F).unwrap())
        };
        for _ in 0..2 {
            // a 2ª abertura não muda nada
            let b = Banco::abrir_em(&p, h(9, 0), F).unwrap();
            let v: i64 = b.conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
            assert_eq!((v, VERSAO_ESQUEMA), (16, 16));
            assert_eq!((b.trechos_entre(Ms::MIN, Ms::MAX).unwrap(), b.tempo_guardado(h(12, 0), 0, F).unwrap()), antes);
            assert!(b.trazidos().unwrap().is_empty());
        }
    }

    #[test]
    fn trazer_guarda_so_o_timer_e_as_horas_e_nao_entra_em_nenhuma_soma() {
        let b = Banco::abrir_memoria().unwrap();
        let t = b.criar_timer(None, "Loja", "#111").unwrap();
        let outro = b.criar_timer(None, "Site", "#222").unwrap();
        let v = BTreeMap::from([(t, vec![(h(9, 0), h(9, 30)), (h(11, 0), h(11, 10))]), (outro, vec![])]);
        assert_eq!(b.trazer(&v, h(12, 0)).unwrap(), 40 * MIN);
        assert_eq!(b.trazidos().unwrap(), [Trazido { importado_em: h(12, 0), timer_id: t, ms: 40 * MIN, de: h(9, 0), ate: h(11, 10) }]);
        // fora de tudo: do histórico, do tempo guardado e do uso recente
        assert!(b.trechos_entre(Ms::MIN, Ms::MAX).unwrap().is_empty());
        assert!(b.tempo_guardado(h(23, 0), 0, F).unwrap().is_empty());
        assert!(b.ultimo_uso_antes(h(23, 0)).unwrap().is_empty());
        // as colunas da tabela: nem a pasta, nem a sessão, nem o arquivo
        let mut st = b.conn.prepare("PRAGMA table_info(trechos_estimados)").unwrap();
        let colunas: Vec<String> = st.query_map([], |r| r.get(1)).unwrap().map(Result::unwrap).collect();
        assert_eq!(colunas, ["id", "timer_id", "inicio", "fim", "importado_em"]);
        // um timer que não existe recusa a importação inteira
        let ruim = BTreeMap::from([(outro, vec![(h(13, 0), h(14, 0))]), (999, vec![(h(9, 0), h(10, 0))])]);
        assert!(b.trazer(&ruim, h(15, 0)).is_err());
        assert_eq!(b.trazidos().unwrap().len(), 1);
        // sem nada para trazer, nada muda
        assert_eq!(b.trazer(&BTreeMap::new(), h(16, 0)).unwrap(), 0);
        assert_eq!(b.trazidos().unwrap().len(), 1);
    }

    #[test]
    fn o_desfazer_tira_so_aquela_importacao() {
        let b = Banco::abrir_memoria().unwrap();
        let t = b.criar_timer(None, "Loja", "#111").unwrap();
        b.trazer(&BTreeMap::from([(t, vec![(h(9, 0), h(10, 0))])]), h(12, 0)).unwrap();
        b.trazer(&BTreeMap::from([(t, vec![(h(10, 0), h(10, 30))])]), h(13, 0)).unwrap();
        assert_eq!(b.desfazer_trazido(h(12, 0)).unwrap(), 1);
        assert_eq!(b.trazidos().unwrap().iter().map(|x| (x.importado_em, x.ms)).collect::<Vec<_>>(), [(h(13, 0), 30 * MIN)]);
        assert_eq!(b.desfazer_trazido(h(12, 0)).unwrap(), 0, "já desfeita");
    }

    #[test]
    fn o_que_o_timer_ja_tem_junta_o_medido_o_descartado_e_o_trazido() {
        let b = Banco::abrir_memoria().unwrap();
        let t = b.criar_timer(None, "Loja", "#111").unwrap();
        let outro = b.criar_timer(None, "Site", "#222").unwrap();
        trecho(&b, Some(t), None, h(8, 0), h(8, 30));
        trecho(&b, Some(t), None, h(9, 0), h(9, 30));
        b.descartar(t, h(9, 0), h(9, 30)).unwrap();
        trecho(&b, Some(outro), None, h(10, 0), h(10, 30));
        b.trazer(&BTreeMap::from([(t, vec![(h(11, 0), h(11, 30))])]), h(12, 0)).unwrap();
        // um aberto conta até agora
        b.aplicar(&[Mudanca::Abriu { timer_id: Some(t), sessao_id: None, origem: Origem::Manual, inicio: h(12, 0), atividade_id: 1 }]).unwrap();
        let ja = b.ja_no_timer(&[t], h(12, 10)).unwrap();
        assert_eq!(ja.keys().copied().collect::<Vec<_>>(), [t]);
        let mut v = ja[&t].clone();
        v.sort_unstable();
        assert_eq!(v, [(h(8, 0), h(8, 30)), (h(9, 0), h(9, 30)), (h(11, 0), h(11, 30)), (h(12, 0), h(12, 10))]);
        assert!(b.ja_no_timer(&[], h(12, 0)).unwrap().is_empty());
    }

    /// Uma sessão medida sem timer ainda é "de antes" e pode ser trazida; quando a pessoa a põe no
    /// timer (a pergunta do dock, "Ligar uma sessão"), a hora passa a ser a medida, uma vez só.
    #[test]
    fn a_hora_que_passa_a_ser_medida_no_timer_sai_do_estimado_dele() {
        let ligar: [fn(i64) -> Mudanca; 3] = [
            |t| Mudanca::ReatribuirSemTimer { sessao_id: "s".into(), timer_id: t },
            |t| Mudanca::Reatribuir { sessao_id: "s".into(), timer_id: Some(t) },
            |t| Mudanca::ReatribuirDesde { sessao_id: "s".into(), timer_id: t, desde: h(0, 0) },
        ];
        for m in ligar {
            let b = Banco::abrir_memoria().unwrap();
            let t = b.criar_timer(None, "Loja", "#111").unwrap();
            let outro = b.criar_timer(None, "Site", "#222").unwrap();
            trecho(&b, None, Some("s"), h(9, 10), h(9, 50));
            b.trazer(&BTreeMap::from([(t, vec![(h(8, 0), h(8, 30)), (h(9, 0), h(10, 0))]), (outro, vec![(h(9, 0), h(9, 30))])]), h(12, 0)).unwrap();
            b.aplicar(&[m(t)]).unwrap();
            let mut v = b.ja_no_timer(&[t], h(12, 0)).unwrap()[&t].clone();
            v.sort_unstable();
            assert_eq!(v, [(h(8, 0), h(8, 30)), (h(9, 0), h(9, 10)), (h(9, 10), h(9, 50)), (h(9, 50), h(10, 0))]);
            // o do outro timer é outra escolha da pessoa, e a importação segue inteira para o "Desfazer"
            assert_eq!(b.trazidos().unwrap().iter().map(|x| (x.importado_em, x.timer_id, x.ms / MIN)).collect::<Vec<_>>(), [(h(12, 0), t, 50), (h(12, 0), outro, 30)]);
        }
        // uma sessão que sai do timer não mexe em nada
        let b = Banco::abrir_memoria().unwrap();
        let t = b.criar_timer(None, "Loja", "#111").unwrap();
        trecho(&b, Some(t), Some("s"), h(9, 0), h(10, 0));
        b.trazer(&BTreeMap::from([(t, vec![(h(8, 0), h(8, 30))])]), h(12, 0)).unwrap();
        b.aplicar(&[Mudanca::Reatribuir { sessao_id: "s".into(), timer_id: None }]).unwrap();
        assert_eq!(b.trazidos().unwrap()[0].ms, 30 * MIN);
    }

    #[test]
    fn as_sessoes_que_o_chronn_ja_conhece_e_desde_quando() {
        let b = Banco::abrir_memoria().unwrap();
        let t = b.criar_timer(None, "Loja", "#111").unwrap();
        trecho(&b, Some(t), Some("contada"), h(9, 0), h(9, 30));
        trecho(&b, Some(t), Some("contada"), h(8, 0), h(8, 30));
        // medida sem timer nenhum: o tempo dela não está em lugar nenhum, então ainda é passado
        trecho(&b, None, Some("sem-timer"), h(9, 0), h(9, 30));
        // a que a pessoa mandou não contar, dali em diante
        let sessao = |id: &str, desligada_em: Option<Ms>| Sessao {
            id: id.into(),
            cwd: r"D:\proj".into(),
            nome: None,
            transcript: None,
            timer_id: None,
            estado: EstadoSessao::Parada,
            ultimo_evento: h(9, 0),
            terminou_em: None,
            criada_em: h(9, 0),
            ligacao: None,
            desligada_em,
            origem: None,
            conta: None,
        };
        b.salvar_sessao(&sessao("desligada", Some(h(10, 0)))).unwrap();
        b.salvar_sessao(&sessao("nova", None)).unwrap();
        assert_eq!(b.sessoes_com_o_chronn().unwrap(), BTreeMap::from([("contada".to_string(), h(8, 0)), ("desligada".to_string(), h(10, 0))]));
    }

    #[test]
    fn apagar_o_timer_leva_o_trazido_e_o_desfazer_devolve() {
        let b = Banco::abrir_memoria().unwrap();
        let t = b.criar_timer(None, "Loja", "#111").unwrap();
        let fica = b.criar_timer(None, "Site", "#222").unwrap();
        b.trazer(&BTreeMap::from([(t, vec![(h(9, 0), h(10, 0))]), (fica, vec![(h(9, 0), h(9, 10))])]), h(12, 0)).unwrap();
        let antes = b.trazidos().unwrap();
        let a = b.apagar_timers(&[t]).unwrap();
        assert_eq!(b.trazidos().unwrap().iter().map(|x| x.timer_id).collect::<Vec<_>>(), [fica]);
        b.por_de_volta(&serde_json::from_str(&serde_json::to_string(&a).unwrap()).unwrap()).unwrap();
        assert_eq!(b.trazidos().unwrap(), antes);
        // um app de antes, que não conhece a tabela, ainda consegue apagar o timer
        b.conn.execute("DELETE FROM timers WHERE id = ?1", params![t]).unwrap();
        assert_eq!(b.trazidos().unwrap().len(), 1);
    }
}
