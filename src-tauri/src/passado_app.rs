// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! O tempo de antes (spec 026, US 026.1) no app: ler o histórico do Claude Code quando a pessoa abre o
//! passo, dizer quanto cada escolha traz, gravar só no "Trazer" e desfazer.
//!
//! O que se leu (pastas e horários) fica só em memória, até o "Trazer" ou a pessoa sair do passo. A
//! página manda a pasta e o timer, nunca as horas: quem conta é o Rust.
use std::collections::BTreeMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use nucleo::banco::Trazido;
use nucleo::idioma::ta;
use nucleo::passado::{self, Escolha, Intervalo, Passado, PastaDoPassado};
use nucleo::recentes::Filtro;
use nucleo::tempo::{dia_de, Ms};
use serde::Serialize;
use tauri::State;

use crate::estado_app::{agora_ms, texto, trava, Estado, Nucleo};

/// O que se leu no passo aberto, e o sinal que para a leitura dele.
#[derive(Default)]
pub struct Lido {
    parar: Arc<AtomicBool>,
    passado: Option<Passado>,
}
pub type EstadoPassado = Mutex<Lido>;

fn travar(l: &EstadoPassado) -> std::sync::MutexGuard<'_, Lido> {
    l.lock().unwrap_or_else(|e| e.into_inner())
}

/// Uma leitura nova: a de antes para, e o que ela leu sai da memória.
fn comecar_a_ler(l: &EstadoPassado) -> Arc<AtomicBool> {
    let mut l = travar(l);
    l.parar.store(true, Ordering::Relaxed);
    *l = Lido::default();
    l.parar.clone()
}

/// Guarda o que a leitura de `parar` achou, se ela ainda é a de agora.
fn guardar_lido(l: &EstadoPassado, parar: &Arc<AtomicBool>, p: Passado) -> bool {
    let mut l = travar(l);
    let e_a_de_agora = Arc::ptr_eq(&l.parar, parar) && !parar.load(Ordering::Relaxed);
    if e_a_de_agora {
        l.passado = Some(p);
    }
    e_a_de_agora
}

/// A pessoa saiu do passo (ou já trouxe): a leitura para, e o que se leu sai da memória.
fn esquecer(l: &EstadoPassado) {
    comecar_a_ler(l);
}

/// Uma pasta na tela: o caminho, o nome, o tempo estimado e o timer da regra dela.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct PastaDto {
    pub pasta: String,
    pub nome: String,
    pub ms: Ms,
    pub timer_id: Option<i64>,
    /// O timer que já recebeu o tempo desta pasta (o que recebeu mais).
    pub trazido: Option<OndeEsta>,
}

/// Um timer, pelo nome.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct OndeEsta {
    pub timer_id: i64,
    pub nome: String,
}

/// O quadro do tempo de antes: em quantos dias há trabalho, quantos dias para trás ele vai, a soma das
/// pastas e cada uma delas.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct PassadoDto {
    pub dias: usize,
    pub janela: i64,
    pub total_ms: Ms,
    pub pastas: Vec<PastaDto>,
}

/// Quanto cada escolha traz agora, na ordem delas, e a soma.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct ContaDto {
    pub linhas: Vec<Ms>,
    pub total_ms: Ms,
}

/// O que uma importação trouxe para um timer, com o nome dele.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct TimerTrazidoDto {
    pub timer_id: i64,
    pub nome: String,
    pub ms: Ms,
}

/// Uma importação: quando foi, a soma, de quando a quando e os timers.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct ImportacaoDto {
    pub importado_em: Ms,
    pub total_ms: Ms,
    pub de: Ms,
    pub ate: Ms,
    pub timers: Vec<TimerTrazidoDto>,
}

impl Nucleo {
    /// O nome de cada timer, os arquivados também.
    fn nomes_dos_timers(&self) -> Result<BTreeMap<i64, String>, String> {
        Ok(self.banco.timers_com(true).map_err(texto)?.into_iter().map(|t| (t.id, t.nome)).collect())
    }

    fn passado_dto(&self, p: &Passado, agora: Ms) -> Result<PassadoDto, String> {
        let (corte, fuso) = (self.motor.cfg.corte_min, self.motor.cfg.fuso_min);
        let primeiro = p.pastas.iter().filter_map(|x| x.trechos.first()).map(|(de, _)| *de).min();
        let trazidos = self.banco.trechos_trazidos().map_err(texto)?;
        let nomes = self.nomes_dos_timers()?;
        // o timer que recebeu mais desta pasta
        let onde = |x: &PastaDoPassado| {
            let mut por: BTreeMap<i64, Ms> = BTreeMap::new();
            for (t, (de, ate)) in passado::ja_veio(&x.trechos, &trazidos) {
                *por.entry(t).or_default() += ate - de;
            }
            let (timer_id, _) = por.into_iter().max_by_key(|(_, ms)| *ms)?;
            Some(OndeEsta { timer_id, nome: nomes.get(&timer_id).cloned().unwrap_or_default() })
        };
        let janela = primeiro.map_or(0, |de| (dia_de(agora, corte, fuso) - dia_de(de, corte, fuso)).num_days() + 1);
        Ok(PassadoDto {
            dias: passado::dias_com_trabalho(p, corte, fuso),
            janela,
            total_ms: p.pastas.iter().map(|x| x.ms()).sum(),
            pastas: p.pastas.iter().map(|x| PastaDto { pasta: x.pasta.clone(), nome: x.nome.clone(), ms: x.ms(), timer_id: x.timer_id, trazido: onde(x) }).collect(),
        })
    }

    /// Os trechos que cada escolha traz, na ordem delas.
    fn trechos_do_passado(&self, p: &Passado, escolhas: &[Escolha], agora: Ms) -> Result<Vec<Vec<Intervalo>>, String> {
        self.checar_banco()?;
        for e in escolhas {
            self.checar_timer(e.timer_id)?;
        }
        let timers: Vec<i64> = escolhas.iter().map(|e| e.timer_id).collect();
        let ja_tem = self.banco.ja_no_timer(&timers, agora).map_err(texto)?;
        let trazidos = self.banco.trechos_trazidos().map_err(texto)?;
        Ok(passado::a_trazer(p, escolhas, &ja_tem, &trazidos))
    }

    fn passado_conta(&self, p: &Passado, escolhas: &[Escolha], agora: Ms) -> Result<ContaDto, String> {
        let linhas: Vec<Ms> =
            self.trechos_do_passado(p, escolhas, agora)?.iter().map(|v| v.iter().map(|(i, f)| f - i).sum()).collect();
        Ok(ContaDto { total_ms: linhas.iter().sum(), linhas })
    }

    /// Grava o que as escolhas trazem (contado de novo aqui). Devolve quanto entrou.
    fn trazer_passado(&self, p: &Passado, escolhas: &[Escolha], agora: Ms) -> Result<Ms, String> {
        let (corte, fuso) = (self.motor.cfg.corte_min, self.motor.cfg.fuso_min);
        let mut por_timer: BTreeMap<i64, Vec<Intervalo>> = BTreeMap::new();
        for (e, v) in escolhas.iter().zip(self.trechos_do_passado(p, escolhas, agora)?) {
            por_timer.entry(e.timer_id).or_default().extend(passado::dividir_no_corte(&v, corte, fuso));
        }
        self.banco.trazer(&por_timer, agora).map_err(texto)
    }

    /// O que já foi trazido, a importação mais nova primeiro, com o nome dos timers (os arquivados
    /// também).
    fn importacoes(&self) -> Result<Vec<ImportacaoDto>, String> {
        let nomes = self.nomes_dos_timers()?;
        let mut v: Vec<ImportacaoDto> = vec![];
        for Trazido { importado_em, timer_id, ms, de, ate } in self.banco.trazidos().map_err(texto)? {
            let timer = TimerTrazidoDto { timer_id, nome: nomes.get(&timer_id).cloned().unwrap_or_default(), ms };
            match v.last_mut().filter(|i| i.importado_em == importado_em) {
                Some(i) => {
                    i.total_ms += ms;
                    (i.de, i.ate) = (i.de.min(de), i.ate.max(ate));
                    i.timers.push(timer);
                }
                None => v.push(ImportacaoDto { importado_em, total_ms: ms, de, ate, timers: vec![timer] }),
            }
        }
        Ok(v)
    }
}

/// Lê o histórico do Claude Code dos últimos 30 dias (só os horários e as pastas; nada é gravado) e
/// devolve o quadro. Assíncrono: lê o disco fora da janela, e pode levar segundos com muito
/// histórico. Sai vazio se a pessoa deixou o passo no meio.
#[tauri::command(rename_all = "snake_case")]
pub async fn passado_ler(estado: State<'_, Estado>, lido: State<'_, EstadoPassado>) -> Result<PassadoDto, String> {
    let parar = comecar_a_ler(&lido);
    let (regras, ignoradas, contadas) = {
        let n = trava(&estado);
        n.checar_banco()?;
        (n.motor.regras_vivas(), n.motor.cfg.pastas_ignoradas.clone(), n.banco.sessoes_com_o_chronn().map_err(texto)?)
    };
    let pasta = fila::caminhos::pasta_claude().join("projects");
    let sinal = parar.clone();
    let p = tauri::async_runtime::spawn_blocking(move || {
        let perfil = std::env::var("USERPROFILE").ok();
        let filtro = Filtro { regras: &regras, ignoradas: &ignoradas, perfil: perfil.as_deref() };
        passado::ler(&pasta, agora_ms(), passado::DIAS_DO_PASSADO, &filtro, &contadas, &|| sinal.load(Ordering::Relaxed))
    })
    .await
    .map_err(texto)?;
    let dto = trava(&estado).passado_dto(&p, agora_ms())?;
    let vale = guardar_lido(&lido, &parar, p);
    if vale {
        return Ok(dto);
    }
    trava(&estado).passado_dto(&Passado::default(), agora_ms())
}

/// O que se leu no passo aberto; sem ele (o app reabriu no meio), o pedido é recusado.
fn do_passo<T>(lido: &EstadoPassado, f: impl FnOnce(&Passado) -> Result<T, String>) -> Result<T, String> {
    f(travar(lido).passado.as_ref().ok_or_else(|| ta("erro.passado_sem_leitura").to_string())?)
}

/// Quanto as escolhas trazem (o número do botão "Trazer"). Não grava.
#[tauri::command(rename_all = "snake_case")]
pub fn passado_conta(estado: State<'_, Estado>, lido: State<'_, EstadoPassado>, escolhas: Vec<Escolha>) -> Result<ContaDto, String> {
    do_passo(&lido, |p| trava(&estado).passado_conta(p, &escolhas, agora_ms()))
}

/// "Trazer": grava, conta de novo aqui, e devolve quanto entrou.
#[tauri::command(rename_all = "snake_case")]
pub fn passado_trazer(estado: State<'_, Estado>, lido: State<'_, EstadoPassado>, escolhas: Vec<Escolha>) -> Result<Ms, String> {
    let ms = do_passo(&lido, |p| trava(&estado).trazer_passado(p, &escolhas, agora_ms()))?;
    esquecer(&lido);
    Ok(ms)
}

/// Ajustes → Conexões: o que já foi trazido.
#[tauri::command(rename_all = "snake_case")]
pub fn passado_trazidos(estado: State<'_, Estado>) -> Result<Vec<ImportacaoDto>, String> {
    trava(&estado).importacoes()
}

/// O "Desfazer" de uma importação; devolve as que ficaram.
#[tauri::command(rename_all = "snake_case")]
pub fn passado_desfazer(estado: State<'_, Estado>, importado_em: Ms) -> Result<Vec<ImportacaoDto>, String> {
    let n = trava(&estado);
    n.checar_banco()?;
    n.banco.desfazer_trazido(importado_em).map_err(texto)?;
    n.importacoes()
}

/// A pessoa saiu do passo: a leitura para.
#[tauri::command(rename_all = "snake_case")]
pub fn passado_parar(lido: State<'_, EstadoPassado>) {
    esquecer(&lido);
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::estado_app::testes::{h, nucleo};
    use nucleo::modelo::{MotivoFim, Mudanca, Origem};
    use nucleo::tempo::MIN;

    fn pasta(p: &str, v: &[Intervalo]) -> PastaDoPassado {
        PastaDoPassado { pasta: p.into(), nome: p.rsplit('\\').next().unwrap().into(), timer_id: None, trechos: v.to_vec() }
    }
    fn e(p: &str, timer_id: i64) -> Escolha {
        Escolha { pasta: p.into(), timer_id }
    }

    #[test]
    fn o_que_a_tela_recebe_sao_os_numeros_e_nenhum_horario() {
        let n = nucleo(h(18, 0));
        let ontem = h(9, 0) - 24 * 60 * MIN;
        let p = Passado { pastas: vec![pasta("D:\\p\\loja", &[(ontem, ontem + 90 * MIN), (h(9, 0), h(9, 30))]), pasta("D:\\p\\site", &[(h(10, 0), h(10, 10))])] };
        let d = n.passado_dto(&p, h(18, 0)).unwrap();
        assert_eq!((d.dias, d.janela, d.total_ms), (2, 2, 130 * MIN));
        assert_eq!(
            serde_json::to_value(&d.pastas).unwrap(),
            serde_json::json!([
                { "pasta": "D:\\p\\loja", "nome": "loja", "ms": 120 * MIN, "timer_id": null, "trazido": null },
                { "pasta": "D:\\p\\site", "nome": "site", "ms": 10 * MIN, "timer_id": null, "trazido": null },
            ])
        );
        let nada = n.passado_dto(&Passado::default(), h(18, 0)).unwrap();
        assert_eq!((nada.dias, nada.janela, nada.total_ms, nada.pastas.len()), (0, 0, 0, 0));
    }

    #[test]
    fn trazer_grava_a_soma_que_a_tela_mostrou_e_uma_vez_so() {
        let n = nucleo(h(18, 0));
        let loja = n.banco.criar_timer(None, "Loja", "#fff").unwrap();
        let p = Passado { pastas: vec![pasta("D:\\loja", &[(h(9, 0), h(10, 0))]), pasta("D:\\site", &[(h(9, 30), h(10, 30))]), pasta("D:\\x", &[(h(8, 0), h(8, 5))])] };
        // 10 min do timer já medidos dentro da primeira hora
        n.aplicar(&[
            Mudanca::Abriu { timer_id: Some(loja), sessao_id: None, origem: Origem::Manual, inicio: h(9, 0), atividade_id: 1 },
            Mudanca::Fechou { timer_id: Some(loja), sessao_id: None, origem: Origem::Manual, fim: h(9, 10), motivo: MotivoFim::Pausa },
        ])
        .unwrap();
        let escolhas = [e("D:\\loja", loja), e("D:\\site", loja)];
        let c = n.passado_conta(&p, &escolhas, h(18, 0)).unwrap();
        assert_eq!((c.linhas.clone(), c.total_ms), (vec![50 * MIN, 30 * MIN], 80 * MIN));
        assert_eq!(n.trazer_passado(&p, &escolhas, h(18, 0)).unwrap(), 80 * MIN);
        let v = n.banco.trazidos().unwrap();
        assert_eq!((v.len(), v[0].timer_id, v[0].ms), (1, loja, 80 * MIN));
        // de novo: nada a trazer
        assert_eq!(n.passado_conta(&p, &escolhas, h(18, 1)).unwrap().total_ms, 0);
        assert_eq!(n.trazer_passado(&p, &escolhas, h(18, 1)).unwrap(), 0);
        assert_eq!(n.banco.trazidos().unwrap().len(), 1);
        // o total do dia e o número do timer seguem os de antes
        let s = n.snapshot(h(18, 0)).unwrap();
        let t = s.grupos.iter().flat_map(|g| &g.timers).find(|t| t.id == loja).unwrap();
        assert_eq!(serde_json::to_value(t).unwrap()["trechos"].as_array().unwrap().len(), 1);
    }

    /// O tempo de uma pasta entra num timer só: trazer de novo para outro não dobra as horas, e a linha
    /// diz onde elas estão. Uma pasta trabalhada ao mesmo tempo que outra continua valendo para as duas.
    #[test]
    fn a_pasta_que_ja_veio_para_um_timer_nao_vem_de_novo_para_outro() {
        let n = nucleo(h(18, 0));
        let a = n.banco.criar_timer(None, "Loja", "#fff").unwrap();
        let b = n.banco.criar_timer(None, "Site", "#fff").unwrap();
        let mut p = Passado { pastas: vec![pasta("D:\\notas", &[(h(9, 0), h(10, 0)), (h(11, 0), h(11, 20))]), pasta("D:\\outra", &[(h(9, 30), h(9, 50))])] };
        assert!(n.passado_dto(&p, h(18, 0)).unwrap().pastas.iter().all(|x| x.trazido.is_none()));
        // 5 min do meio já medidos no timer: a hora entra em dois pedaços
        n.aplicar(&[
            Mudanca::Abriu { timer_id: Some(a), sessao_id: None, origem: Origem::Manual, inicio: h(9, 20), atividade_id: 1 },
            Mudanca::Fechou { timer_id: Some(a), sessao_id: None, origem: Origem::Manual, fim: h(9, 25), motivo: MotivoFim::Pausa },
        ])
        .unwrap();
        assert_eq!(n.trazer_passado(&p, &[e("D:\\notas", a)], h(18, 0)).unwrap(), 75 * MIN);
        // para outro timer: só o que não veio (os 5 min medidos no primeiro)
        assert_eq!(n.passado_conta(&p, &[e("D:\\notas", b)], h(18, 1)).unwrap().total_ms, 5 * MIN);
        // a outra pasta, trabalhada na mesma hora, vem inteira para o timer dela
        assert_eq!(n.passado_conta(&p, &[e("D:\\outra", b)], h(18, 1)).unwrap().total_ms, 20 * MIN);
        let d = n.passado_dto(&p, h(18, 1)).unwrap();
        assert_eq!(d.pastas[0].trazido, Some(OndeEsta { timer_id: a, nome: "Loja".into() }));
        assert_eq!(d.pastas[1].trazido, None);
        // a conversa seguiu depois: só o tempo novo falta
        p.pastas[0].trechos[1].1 = h(11, 30);
        assert_eq!(n.passado_conta(&p, &[e("D:\\notas", b)], h(18, 2)).unwrap().total_ms, 15 * MIN);
        // desfeita, a pasta volta a valer para qualquer um
        n.banco.desfazer_trazido(h(18, 0)).unwrap();
        assert_eq!(n.passado_conta(&p, &[e("D:\\notas", b)], h(18, 3)).unwrap().total_ms, 90 * MIN);
        assert_eq!(n.passado_dto(&p, h(18, 3)).unwrap().pastas[0].trazido, None);
    }

    #[test]
    fn um_timer_que_nao_existe_ou_arquivado_recusa_e_nada_e_gravado() {
        let mut n = nucleo(h(18, 0));
        let loja = n.banco.criar_timer(None, "Loja", "#fff").unwrap();
        let velho = n.banco.criar_timer(None, "Velho", "#fff").unwrap();
        n.arquivar_timer(velho, None, h(18, 0)).unwrap();
        let p = Passado { pastas: vec![pasta("D:\\loja", &[(h(9, 0), h(10, 0))])] };
        for ruim in [velho, 999] {
            assert!(n.passado_conta(&p, &[e("D:\\loja", ruim)], h(18, 0)).is_err());
            assert!(n.trazer_passado(&p, &[e("D:\\loja", loja), e("D:\\loja", ruim)], h(18, 0)).is_err());
        }
        assert!(n.banco.trazidos().unwrap().is_empty());
    }

    #[test]
    fn as_importacoes_com_o_nome_dos_timers() {
        let mut n = nucleo(h(18, 0));
        let loja = n.banco.criar_timer(None, "Loja", "#fff").unwrap();
        let site = n.banco.criar_timer(None, "Site", "#fff").unwrap();
        let v = |a: &[(i64, Vec<Intervalo>)]| a.iter().cloned().collect::<BTreeMap<_, _>>();
        n.banco.trazer(&v(&[(loja, vec![(h(9, 0), h(9, 10))]), (site, vec![(h(9, 0), h(10, 0))])]), h(12, 0)).unwrap();
        n.banco.trazer(&v(&[(loja, vec![(h(11, 0), h(11, 5))])]), h(13, 0)).unwrap();
        n.arquivar_timer(site, None, h(18, 0)).unwrap();
        let r = n.importacoes().unwrap();
        assert_eq!(r.iter().map(|i| (i.importado_em, i.total_ms)).collect::<Vec<_>>(), [(h(13, 0), 5 * MIN), (h(12, 0), 70 * MIN)]);
        // o arquivado também aparece, com o nome
        let nomes: Vec<(&str, Ms)> = r[1].timers.iter().map(|t| (t.nome.as_str(), t.ms)).collect();
        assert_eq!(nomes, [("Site", 60 * MIN), ("Loja", 10 * MIN)]);
    }

    /// Abrir de novo o passo, ou sair dele, para a leitura de antes; o que se leu não fica na memória
    /// depois de trazer ou de sair.
    #[test]
    fn sair_do_passo_para_a_leitura_e_esquece_o_que_leu() {
        let l = Mutex::new(Lido::default());
        let a = comecar_a_ler(&l);
        assert!(!a.load(Ordering::Relaxed));
        let b = comecar_a_ler(&l);
        assert!(a.load(Ordering::Relaxed), "a leitura de antes para");
        // a que parou não guarda nada por cima da nova
        assert!(!guardar_lido(&l, &a, Passado { pastas: vec![pasta("D:\\velha", &[(0, 1)])] }));
        assert!(guardar_lido(&l, &b, Passado { pastas: vec![pasta("D:\\nova", &[(0, 1)])] }));
        assert_eq!(l.lock().unwrap().passado.as_ref().unwrap().pastas[0].nome, "nova");
        esquecer(&l);
        assert!(b.load(Ordering::Relaxed));
        assert!(l.lock().unwrap().passado.is_none());
    }

    #[test]
    fn os_comandos_estao_ligados_e_o_que_le_o_disco_e_assincrono() {
        let m = crate::testes::junto(include_str!("main.rs"));
        for c in ["passado_ler", "passado_conta", "passado_trazer", "passado_trazidos", "passado_desfazer", "passado_parar"] {
            assert!(m.contains(&format!("passado_app::{c},")), "{c}");
        }
        let f = include_str!("passado_app.rs");
        assert!(f.contains("pub async fn passado_ler("), "lê o disco fora da janela");
        assert!(m.contains(".manage::<passado_app::EstadoPassado>("));
    }
}
