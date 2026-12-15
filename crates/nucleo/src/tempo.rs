// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
use chrono::{DateTime, Days, NaiveDate};

pub type Ms = i64;
pub const MIN: Ms = 60_000;

/// Instante (ms UTC) de uma data/hora local com o fuso dado em minutos (-180 = UTC-3).
pub fn ms_local(ano: i32, mes: u32, dia: u32, h: u32, m: u32, fuso_min: i32) -> Ms {
    let naive = NaiveDate::from_ymd_opt(ano, mes, dia)
        .and_then(|d| d.and_hms_opt(h, m, 0))
        .expect("data/hora local invalida");
    naive.and_utc().timestamp_millis() - fuso_min as i64 * MIN
}

/// Dia (de trabalho) a que o instante pertence, considerando fuso e corte em minutos apos a meia-noite local.
/// Um instante fora do intervalo do chrono vira a data do limite, sem pânico (spec 007).
pub fn dia_de(t: Ms, corte_min: u32, fuso_min: i32) -> NaiveDate {
    let deslocado = t.saturating_add(fuso_min as i64 * MIN).saturating_sub(corte_min as i64 * MIN);
    match DateTime::from_timestamp_millis(deslocado) {
        Some(d) => d.date_naive(),
        None if deslocado < 0 => NaiveDate::MIN,
        None => NaiveDate::MAX,
    }
}

/// Instante em que o dia de trabalho comeca (meia-noite local + corte).
pub fn inicio_do_dia(dia: NaiveDate, corte_min: u32, fuso_min: i32) -> Ms {
    dia.and_hms_opt(0, 0, 0).unwrap().and_utc().timestamp_millis()
        + corte_min as i64 * MIN
        - fuso_min as i64 * MIN
}

/// Primeiro instante do dia de trabalho seguinte ao de `t`. No limite do chrono, nenhum corte
/// depois (`Ms::MAX`), sem pânico (spec 007).
pub fn proximo_corte(t: Ms, corte_min: u32, fuso_min: i32) -> Ms {
    match dia_de(t, corte_min, fuso_min).checked_add_days(Days::new(1)) {
        Some(prox) => inicio_do_dia(prox, corte_min, fuso_min),
        None => Ms::MAX,
    }
}

/// Um evento lido (das filas dos hooks, do fim do transcript) mais velho que isto em relação ao
/// relógio do app é recusado (spec 007, N09): uma linha estragada, uma data errada.
pub const EVENTO_ATRAS_MAX_MS: Ms = 30 * 24 * 60 * MIN;
/// E mais à frente que isto (o relógio de uma distro um pouco adiantado ainda vale).
pub const EVENTO_A_FRENTE_MAX_MS: Ms = 5 * MIN;

/// O instante `t` de um evento lido está em `[agora − EVENTO_ATRAS_MAX_MS, agora +
/// EVENTO_A_FRENTE_MAX_MS]` (spec 007, N09)? Fora disso, quem lê pula o evento: o motor nunca vê
/// um instante absurdo (o dia dele não vai para o futuro e o tempo não dá pânico).
pub fn instante_aceitavel(t: Ms, agora: Ms) -> bool {
    agora.saturating_sub(EVENTO_ATRAS_MAX_MS) <= t && t <= agora.saturating_add(EVENTO_A_FRENTE_MAX_MS)
}


#[cfg(test)]
mod testes {
    use super::*;
    const F: i32 = -180;
    fn h(hh: u32, mm: u32) -> Ms { ms_local(2026, 11, 17, hh, mm, F) }

    #[test] fn dia_de_respeita_fuso_e_corte() {
        let d17 = NaiveDate::from_ymd_opt(2026, 11, 17).unwrap();
        let d18 = NaiveDate::from_ymd_opt(2026, 11, 18).unwrap();
        assert_eq!(dia_de(h(23, 30), 0, F), d17);
        assert_eq!(dia_de(ms_local(2026, 11, 18, 1, 30, F), 0, F), d18);
        assert_eq!(dia_de(ms_local(2026, 11, 18, 1, 30, F), 180, F), d17); // corte às 03:00
    }
    #[test] fn proximo_corte_e_meia_noite_local() {
        assert_eq!(proximo_corte(h(23, 30), 0, F), ms_local(2026, 11, 18, 0, 0, F));
        assert_eq!(inicio_do_dia(NaiveDate::from_ymd_opt(2026, 11, 17).unwrap(), 0, F), h(0, 0));
    }
    // N09 (spec 007): um instante fora do intervalo do chrono dava pânico (`expect`).
    #[test] fn instante_absurdo_vira_a_data_do_limite() {
        for fuso in [F, 0, 540] {
            assert_eq!(dia_de(Ms::MAX, 180, fuso), NaiveDate::MAX);
            assert_eq!(dia_de(Ms::MIN, 180, fuso), NaiveDate::MIN);
            // no limite, nenhum corte depois; e o corte seguinte sempre anda
            assert_eq!(proximo_corte(Ms::MAX, 180, fuso), Ms::MAX);
            assert!(proximo_corte(Ms::MIN, 180, fuso) > Ms::MIN);
        }
    }
    #[test] fn instante_aceitavel_e_a_faixa_em_volta_de_agora() {
        let agora = h(9, 0);
        assert!(instante_aceitavel(agora, agora));
        assert!(instante_aceitavel(agora - EVENTO_ATRAS_MAX_MS, agora));
        assert!(instante_aceitavel(agora + EVENTO_A_FRENTE_MAX_MS, agora));
        assert!(!instante_aceitavel(agora - EVENTO_ATRAS_MAX_MS - 1, agora));
        assert!(!instante_aceitavel(agora + EVENTO_A_FRENTE_MAX_MS + 1, agora));
        for t in [Ms::MAX, Ms::MIN] {
            assert!(!instante_aceitavel(t, agora));
            assert!(instante_aceitavel(t, t), "sem estouro na conta");
        }
    }
}
