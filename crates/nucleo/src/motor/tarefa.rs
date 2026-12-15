// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! A tarefa em segundo plano conta (spec 035, decisão 10, opção A): o trecho do Claude segue
//! aberto depois do fim do turno enquanto um subagente (até 2 h) ou um comando de shell que não
//! parece servidor (até 30 min) roda, e fecha:
//! - no fim do turno que a última notificação acorda (o `Stop` dele, como sempre: o
//!   `UserPromptSubmit` desse turno tira a sessão de `por_tarefa`);
//! - na notificação, se esse turno não vier em `sessao_parada_ms` (como o `Stop` perdido);
//! - no teto da tarefa;
//! - no último evento, com só subagentes contando e `SUBAGENTE_SEM_EVENTO_MS` sem evento nenhum da
//!   sessão (decisão 12: o Claude fechado sem o `SessionEnd`; as ferramentas do subagente chamam o
//!   hook da sessão-mãe, e o silêncio diz que ele parou);
//! - no ⏸, no ■, no `SessionEnd` (como sempre).
//!
//! O app diz as tarefas de cada sessão a cada ciclo (`definir_tarefas`), pelo que leu dos
//! transcripts (`fim_do_transcript`). Tudo aqui é só em memória.
use std::collections::BTreeMap;

use super::Motor;
use crate::modelo::{EstadoSessao, MotivoFim, Mudanca, Origem};
use crate::tempo::{dia_de, Ms, MIN};

/// Sem evento nenhum da sessão por este tempo, com só subagentes contando, o trecho fecha no último
/// evento (decisão 12). O comando de shell não manda evento enquanto roda: segue até o teto.
pub const SUBAGENTE_SEM_EVENTO_MS: Ms = 20 * MIN;

/// Uma tarefa em segundo plano que conta (spec 035): lançada em `lancada`, conta até a
/// notificação de fim (`terminou`) ou até o teto, o que vier antes.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TarefaQueConta {
    pub lancada: Ms,
    /// O teto: 2 h do lançamento para o subagente, 30 min para o comando de shell.
    pub teto: Ms,
    /// O instante da notificação de fim, se já veio.
    pub terminou: Option<Ms>,
    /// Um subagente (as ferramentas dele chamam o hook da sessão-mãe); senão, um comando de shell.
    pub subagente: bool,
}

impl TarefaQueConta {
    /// Até quando ela conta: a notificação ou o teto, o que vier antes.
    pub fn conta_ate(&self) -> Ms {
        self.terminou.map_or(self.teto, |t| t.min(self.teto))
    }

    /// Ela conta em `x`.
    pub fn conta_em(&self, x: Ms) -> bool {
        self.lancada <= x && x < self.conta_ate()
    }

    /// Parou de contar pelo teto (e não pela notificação).
    pub fn pelo_teto(&self) -> bool {
        self.terminou.is_none_or(|t| t >= self.teto)
    }

    /// Ainda sem a notificação e antes do teto: o app segue lendo o transcript para saber o fim.
    pub fn pendente(&self, agora: Ms) -> bool {
        self.terminou.is_none() && agora < self.teto
    }
}

/// Uma sessão cujo turno acabou com uma tarefa contando: o trecho do Claude dela segue aberto. A
/// sessão fica `Trabalhando` (a leitura dela não abre).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PorTarefa {
    /// O fim do turno que deixou o trecho aberto.
    pub desde: Ms,
    /// O último fim de turno desde então (o `Stop` do turno acordado que chega antes de o app ler
    /// a notificação).
    pub fim_turno: Ms,
    /// O fim do turno veio de um `Notification` (a permissão pedida no meio do turno), e não de um
    /// `Stop`: o `PostToolUse` seguinte mostra que o turno continua (revisão M5).
    pub pelo_aviso: bool,
}

impl Motor {
    /// Alguma tarefa da sessão conta em `x`.
    pub fn sustentada(&self, sessao_id: &str, x: Ms) -> bool {
        self.tarefas.get(sessao_id).is_some_and(|v| v.iter().any(|t| t.conta_em(x)))
    }

    /// O trecho do Claude da sessão está aberto.
    pub(super) fn claude_aberto(&self, sessao_id: &str) -> bool {
        self.abertos.iter().any(|t| t.origem == Origem::Claude && t.sessao_id.as_deref() == Some(sessao_id))
    }

    /// O fim do turno em `t` (o `Stop`, o `Notification` ou o stop na conversa; `pelo_aviso`: o
    /// `Notification`): com uma tarefa contando em `t` e o trecho do Claude aberto, o trecho segue
    /// (a sessão entra em `por_tarefa`, ou o fim do turno dela anda) e devolve `true`.
    pub(super) fn segue_pela_tarefa(&mut self, sessao_id: &str, t: Ms, pelo_aviso: bool) -> bool {
        if !self.sustentada(sessao_id, t) || !self.claude_aberto(sessao_id) {
            return false;
        }
        let p = self.por_tarefa.entry(sessao_id.to_string()).or_insert(PorTarefa { desde: t, fim_turno: t, pelo_aviso });
        p.fim_turno = p.fim_turno.max(t);
        p.pelo_aviso &= pelo_aviso;
        true
    }

    /// O PC dormiu (ou o laço parou) depois da amostra `p` (revisão I1): o trecho das sessões de
    /// `por_tarefa` fecha em `p` (ou no fim do turno, se veio depois), e elas passam a esperar
    /// você. O sono não conta, e a tarefa que seguir depois de acordar volta a contar pelo
    /// `PostToolUse` ou pelo turno acordado.
    /// Só as sessões que já estavam em `por_tarefa` antes do buraco: a que entrou depois de
    /// acordar (o `Stop` lido na volta) segue (re-revisão N1).
    pub(super) fn fechar_por_tarefa_no_buraco(&mut self, p: Ms, agora: Ms) -> Vec<Mudanca> {
        let ids: Vec<(String, Ms)> = self.por_tarefa.iter().filter(|(_, x)| x.desde <= p).map(|(id, _)| (id.clone(), p.min(agora))).collect();
        let mut out = vec![];
        for (id, fim) in ids {
            out.extend(self.fechar_por_tarefa(&id, fim, false));
        }
        out
    }

    /// Fecha em `fim` o trecho da sessão que a tarefa segurava: a sessão passa a esperar você
    /// (motivo `terminou`, com o ▶ que para com o Claude) ou, sem o turno acordado ou com o
    /// subagente calado (`parou`, decisão 12), fica parada (motivo `sessao_parou`, como o `Stop`
    /// perdido). Antes, a virada do dia que caiu antes de `fim`. Um `fim` antes de uma virada já
    /// feita não volta ao dia anterior: o trecho do dia novo fecha no começo dele, vazio, e o dia
    /// anterior fica com o tempo até a virada (como na regra dos 10 min; revisão M2).
    fn fechar_por_tarefa(&mut self, sessao_id: &str, fim: Ms, parou: bool) -> Vec<Mudanca> {
        self.por_tarefa.remove(sessao_id);
        let mut out = self.corte_do_dia(fim);
        let motivo = if parou { MotivoFim::SessaoParou } else { MotivoFim::Terminou };
        out.extend(self.fechar_sessao(sessao_id, fim, motivo, true));
        let Some(s) = self.sessoes.get_mut(sessao_id) else { return out };
        if parou {
            s.estado = EstadoSessao::Parada;
        } else {
            s.estado = EstadoSessao::EsperandoVoce;
            s.terminou_em = Some(fim);
        }
        out.push(Mudanca::Sessao(s.clone()));
        if !parou {
            out.extend(self.play_no_fim_do_turno(sessao_id, fim));
        }
        out
    }

    /// As sessões de `por_tarefa` cujo trecho fechou por outro caminho (⏸, ■, desligar, timer
    /// escondido): saem dela e passam a esperar você desde `agora` (a tarefa que segue rodando vira
    /// a etiqueta "segundo plano", sem contar).
    pub(super) fn soltar_por_tarefa(&mut self, agora: Ms) -> Vec<Mudanca> {
        let soltas: Vec<String> = self.por_tarefa.keys().filter(|id| !self.claude_aberto(id)).cloned().collect();
        let mut out = vec![];
        for id in soltas {
            self.por_tarefa.remove(&id);
            if let Some(s) = self.sessoes.get_mut(&id).filter(|s| s.estado == EstadoSessao::Trabalhando) {
                s.estado = EstadoSessao::EsperandoVoce;
                s.terminou_em = Some(agora);
                out.push(Mudanca::Sessao(s.clone()));
            }
        }
        out
    }

    /// O fim das sessões de `por_tarefa` (chamado antes da regra dos 10 min, a cada evento e a cada
    /// tique). Primeiro, o subagente calado (decisão 12, `subagente_calado`): fecha no último evento,
    /// mesmo com ele ainda contando. Depois, quando nada mais conta em `agora`, a última tarefa
    /// parou em `F`:
    /// - pelo teto: fecha em `F`;
    /// - pela notificação, com um fim de turno depois dela (o `Stop` do turno acordado já veio):
    ///   fecha nele;
    /// - pela notificação, sem o turno acordado: fecha em `max(F, último evento)` depois de
    ///   `sessao_parada_ms` sem ele, como parada;
    /// - sem nenhuma tarefa conhecida depois do fim do turno (o leitor recomeçou): fecha nele.
    ///
    /// O `agora` nunca volta (revisão C1): vale o maior instante já visto (`agora_tarefas`), e
    /// nenhum fim passa dele. O instante de um evento ou de uma interrupção empurra no máximo até
    /// `uso_ms` depois da última amostra (um relógio do WSL adiantado não leva o instante para o
    /// futuro; re-revisão N2): só o relógio do app (`tique`, `amostra`) vai além. Sem amostra há
    /// mais que o tempo de uso (o PC dormiu), fecha na última amostra
    /// (`fechar_por_tarefa_no_buraco`, revisão I1).
    pub(super) fn por_tarefa_vencida(&mut self, agora: Ms) -> Vec<Mudanca> {
        let ate = self.ultima_amostra.map_or(agora, |p| agora.min(p + self.cfg.uso_ms));
        self.agora_tarefas = self.agora_tarefas.max(ate);
        let agora = self.agora_tarefas;
        let mut out = self.soltar_por_tarefa(agora);
        if let Some(p) = self.ultima_amostra.filter(|p| agora - p > self.cfg.uso_ms) {
            out.extend(self.fechar_por_tarefa_no_buraco(p, agora));
        }
        let ids: Vec<String> = self.por_tarefa.keys().cloned().collect();
        for id in ids {
            let p = self.por_tarefa[&id];
            if agora < p.fim_turno {
                continue;
            }
            if let Some(fim) = self.subagente_calado(&id, p, agora) {
                out.extend(self.fechar_por_tarefa(&id, fim.min(agora), true));
                self.calados.insert(id);
                continue;
            }
            if self.sustentada(&id, agora) {
                continue;
            }
            // só as tarefas já lançadas em `agora`
            let ultima = self
                .tarefas
                .get(&id)
                .into_iter()
                .flatten()
                .filter(|t| t.lancada <= agora && t.conta_ate() > p.desde)
                .max_by_key(|t| t.conta_ate())
                .copied();
            let fim = match ultima {
                None => Some((p.fim_turno, false)),
                Some(t) if t.pelo_teto() => Some((t.conta_ate(), false)),
                Some(t) if p.fim_turno >= t.conta_ate() => Some((p.fim_turno, false)),
                Some(t) => {
                    let ultimo_evento = self.sessoes.get(&id).map_or(t.conta_ate(), |s| s.ultimo_evento);
                    let base = t.conta_ate().max(ultimo_evento);
                    (agora - base >= self.cfg.sessao_parada_ms).then_some((base, true))
                }
            };
            if let Some((fim, parou)) = fim {
                out.extend(self.fechar_por_tarefa(&id, fim.min(agora), parou));
            }
        }
        out
    }

    /// Decisão 12: o instante em que o trecho fecha porque o subagente se calou: o último evento da
    /// sessão (ou o fim de um comando de shell dela que contou até depois dele: o tempo que ele
    /// contou fica), se `SUBAGENTE_SEM_EVENTO_MS` depois dele já passou e, nesse instante, um
    /// subagente contava. Um comando contando no limite já empurrou a `base` para depois dele (o
    /// comando segue até o teto). Olhar o instante do limite (e não `agora`) dá o mesmo fim com o
    /// tique a cada 5 s ou com a fila lida de uma vez (depois do teto, por exemplo).
    fn subagente_calado(&self, sessao_id: &str, p: PorTarefa, agora: Ms) -> Option<Ms> {
        let tarefas = self.tarefas.get(sessao_id)?;
        let ultimo_evento = self.sessoes.get(sessao_id)?.ultimo_evento;
        let fim_dos_comandos = tarefas
            .iter()
            .filter(|t| !t.subagente && t.lancada <= agora && t.conta_ate() > p.desde)
            .map(|t| t.conta_ate())
            .max();
        let base = ultimo_evento.max(p.fim_turno).max(fim_dos_comandos.unwrap_or(0));
        let limite = base + SUBAGENTE_SEM_EVENTO_MS;
        let subagente_no_limite = tarefas.iter().any(|t| t.subagente && t.conta_em(limite));
        (limite <= agora && subagente_no_limite).then_some(base)
    }

    /// O evento de ferramenta que reabriu a sessão que o silêncio do subagente fechou (decisão 12):
    /// com um subagente contando em `t`, era ele, e a sessão volta para `por_tarefa`, com a regra
    /// dos 20 min, e não a dos 10 (revisão M3). Só depois desse fechamento: sem o `agent_id`, o
    /// evento de outra sessão parada pode ser do turno principal.
    pub(super) fn voltar_pela_tarefa(&mut self, sessao_id: &str, t: Ms) {
        if !self.calados.remove(sessao_id) {
            return;
        }
        let subagente = self.tarefas.get(sessao_id).is_some_and(|v| v.iter().any(|x| x.subagente && x.conta_em(t)));
        if subagente && self.claude_aberto(sessao_id) {
            self.por_tarefa.insert(sessao_id.to_string(), PorTarefa { desde: t, fim_turno: t, pelo_aviso: false });
            self.fechou_no_stop.remove(sessao_id);
        }
    }

    /// As tarefas que contam de cada sessão, pelo que o app leu dos transcripts (a cada ciclo). O
    /// "segundo plano" (a etiqueta da sessão que espera você, sem contar) vem das que ainda não
    /// terminaram. E, sem buraco (o app leu o transcript depois do `Stop`): a sessão cujo turno
    /// fechou o trecho em `S` com uma tarefa já contando em `S` volta a contar desde `S`, no mesmo
    /// dia, sem ⏸, ■ nem timer escondido:
    /// - esperando você e sem trecho aberto: o trecho reabre em `S`, a leitura dela aberta depois
    ///   fecha, e o ▶ armado pelo fim do turno desarma;
    /// - trabalhando (um `PostToolUse` do subagente já reabriu o trecho): só entra em `por_tarefa`.
    pub fn definir_tarefas(&mut self, tarefas: BTreeMap<String, Vec<TarefaQueConta>>, agora: Ms) -> Vec<Mudanca> {
        self.tarefas = tarefas;
        self.segundo_plano = self
            .tarefas
            .iter()
            .filter_map(|(id, v)| v.iter().filter(|t| t.pendente(agora)).map(|t| t.teto).max().map(|ate| (id.clone(), ate)))
            .collect();
        let mut out = vec![];
        for (id, em) in self.fechou_no_stop.clone() {
            let Some(s) = self.sessoes.get(&id) else {
                self.fechou_no_stop.remove(&id);
                continue;
            };
            let timer = s.timer_id;
            let mesmo_dia = dia_de(em, self.cfg.corte_min, self.cfg.fuso_min) == self.dia;
            let travada = self.bloqueadas.contains_key(&id) || self.encerrado(timer) || self.escondido(timer);
            let esperando = s.estado == EstadoSessao::EsperandoVoce && s.terminou_em == Some(em) && !self.claude_aberto(&id);
            let trabalhando = s.estado == EstadoSessao::Trabalhando && self.claude_aberto(&id) && !self.por_tarefa.contains_key(&id);
            if !mesmo_dia || travada || !(esperando || trabalhando) {
                self.fechou_no_stop.remove(&id);
                continue;
            }
            if !self.sustentada(&id, em) {
                continue;
            }
            self.fechou_no_stop.remove(&id);
            self.por_tarefa.insert(id.clone(), PorTarefa { desde: em, fim_turno: em, pelo_aviso: false });
            if esperando {
                out.extend(self.fechar_leitura_de(&id, em, MotivoFim::NovaMensagem));
                out.extend(self.abrir_claude(&id, timer, em));
                if let Some(s) = self.sessoes.get_mut(&id) {
                    s.estado = EstadoSessao::Trabalhando;
                    out.push(Mudanca::Sessao(s.clone()));
                }
                if let Some(t) = timer {
                    self.play_armado.remove(&t);
                }
            }
        }
        out
    }

    /// Desde quando o trecho das sessões do timer segue só pela tarefa, se todos os trechos do
    /// Claude abertos nele são de sessões em `por_tarefa` (a etiqueta "tarefa rodando"), e até
    /// quando ela conta no máximo (o maior teto entre as que contam agora).
    pub fn tarefa_no_timer(&self, timer_id: i64, agora: Ms) -> Option<(Ms, Option<Ms>)> {
        let abertas: Vec<&str> = self
            .abertos
            .iter()
            .filter(|t| t.origem == Origem::Claude && t.timer_id == Some(timer_id))
            .filter_map(|t| t.sessao_id.as_deref())
            .collect();
        if abertas.is_empty() || !abertas.iter().all(|id| self.por_tarefa.contains_key(*id)) {
            return None;
        }
        let desde = abertas.iter().map(|id| self.por_tarefa[*id].desde).min()?;
        let ate = abertas
            .iter()
            .flat_map(|id| self.tarefas.get(*id).into_iter().flatten())
            .filter(|t| t.conta_em(agora))
            .map(|t| t.teto)
            .max();
        Some((desde, ate))
    }
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::config::{ConfigApp, ConfigMotor};
    use crate::modelo::{RegraPasta, TrechoAberto};
    use crate::motor::{Amostra, Conversa};
    use crate::tempo::{ms_local, MIN};
    use fila::EventoHook;

    const F: i32 = -180;
    const PASTA: &str = "G:\\A";
    fn h(hh: u32, mm: u32) -> Ms { ms_local(2026, 11, 17, hh, mm, F) }
    fn motor() -> Motor {
        let app = ConfigApp { programas_claude: vec!["claude".into()], ..ConfigApp::default() };
        let mut m = Motor::novo(ConfigMotor::de(&app, F), h(8, 0));
        m.regras_pasta = vec![RegraPasta { id: 1, pasta: PASTA.into(), timer_id: 1 }];
        m
    }
    fn ev(m: &mut Motor, evento: &str, t: Ms) -> Vec<Mudanca> {
        m.evento(&EventoHook { t, evento: evento.into(), sessao: "s1".into(), cwd: PASTA.into(), transcript: None, notificacao: None, origem: None, conta: None, aviso_de_tarefa: false })
    }
    fn trechos(v: &[Mudanca]) -> Vec<(Origem, &'static str, Ms, Option<MotivoFim>)> {
        v.iter()
            .filter_map(|m| match m {
                Mudanca::Abriu { origem, inicio, .. } => Some((*origem, "abriu", *inicio, None)),
                Mudanca::Fechou { origem, fim, motivo, .. } => Some((*origem, "fechou", *fim, Some(*motivo))),
                _ => None,
            })
            .collect()
    }
    fn fechou(t: Ms, motivo: MotivoFim) -> (Origem, &'static str, Ms, Option<MotivoFim>) {
        (Origem::Claude, "fechou", t, Some(motivo))
    }
    fn abriu(t: Ms) -> (Origem, &'static str, Ms, Option<MotivoFim>) {
        (Origem::Claude, "abriu", t, None)
    }
    /// O app diz a tarefa da `s1` (um subagente, ou um comando de shell).
    fn tarefa(m: &mut Motor, subagente: bool, lancada: Ms, terminou: Option<Ms>, agora: Ms) -> Vec<Mudanca> {
        let teto = lancada + if subagente { 120 * MIN } else { 30 * MIN };
        let mapa = BTreeMap::from([("s1".to_string(), vec![TarefaQueConta { lancada, teto, terminou, subagente }])]);
        m.definir_tarefas(mapa, agora)
    }
    fn estado(m: &Motor) -> EstadoSessao {
        m.sessoes["s1"].estado
    }
    /// O turno das 9:00 lança um subagente às 9:02 (o app já leu) e acaba às 9:05.
    fn turno_com_subagente() -> Motor {
        let mut m = motor();
        ev(&mut m, "UserPromptSubmit", h(9, 0));
        tarefa(&mut m, true, h(9, 2), None, h(9, 3));
        assert!(trechos(&ev(&mut m, "Stop", h(9, 5))).is_empty(), "o trecho segue aberto");
        assert_eq!(estado(&m), EstadoSessao::Trabalhando);
        assert_eq!(m.por_tarefa["s1"], PorTarefa { desde: h(9, 5), fim_turno: h(9, 5), pelo_aviso: false });
        m
    }

    /// As ferramentas do subagente chamam o hook da sessão-mãe: um `PostToolUse` a cada `passo` de
    /// 9:05 até antes de `ate` (nada muda; decisão 12: o silêncio é que diz que ele parou).
    fn subagente_trabalha(m: &mut Motor, passo: i64, ate: Ms) {
        let mut t = h(9, 5) + passo;
        while t < ate {
            assert!(trechos(&ev(m, "PostToolUse", t)).is_empty());
            assert!(m.por_tarefa.contains_key("s1"));
            t += passo;
        }
    }

    #[test]
    fn subagente_segue_quarenta_minutos_e_o_turno_acordado_fecha() {
        let mut m = turno_com_subagente();
        // 40 min com as ferramentas dele, sem você: a regra dos 10 min não corta (US 035.3), e
        // 12 min entre um evento e outro não são silêncio (decisão 12)
        subagente_trabalha(&mut m, 12 * MIN, h(9, 45));
        assert!(trechos(&m.tique(h(9, 45))).is_empty());
        assert!(m.por_tarefa.contains_key("s1"));
        // a notificação às 9:45 acorda um turno (o `UserPromptSubmit` dele) que acaba às 9:46
        tarefa(&mut m, true, h(9, 2), Some(h(9, 45)), h(9, 45));
        assert!(trechos(&ev(&mut m, "UserPromptSubmit", h(9, 45))).is_empty(), "o trecho continua o mesmo");
        assert!(!m.por_tarefa.contains_key("s1"));
        assert!(trechos(&m.tique(h(9, 45) + 5_000)).is_empty());
        assert_eq!(trechos(&ev(&mut m, "Stop", h(9, 46))), vec![fechou(h(9, 46), MotivoFim::Terminou)]);
        assert_eq!((estado(&m), m.sessoes["s1"].terminou_em), (EstadoSessao::EsperandoVoce, Some(h(9, 46))));
    }

    #[test]
    fn o_stop_acordado_lido_antes_da_notificacao_fecha_nele() {
        // sem o `UserPromptSubmit` do turno acordado: o `Stop` dele chega antes de o app ler a notificação
        let mut m = turno_com_subagente();
        subagente_trabalha(&mut m, 10 * MIN, h(9, 46));
        assert!(trechos(&ev(&mut m, "Stop", h(9, 46))).is_empty());
        assert_eq!(m.por_tarefa["s1"].fim_turno, h(9, 46));
        tarefa(&mut m, true, h(9, 2), Some(h(9, 45)), h(9, 46) + 2_000);
        assert_eq!(trechos(&m.tique(h(9, 46) + 2_000)), vec![fechou(h(9, 46), MotivoFim::Terminou)]);
        assert_eq!(estado(&m), EstadoSessao::EsperandoVoce);
        // com o `UserPromptSubmit`: o turno acordado acaba de novo em `por_tarefa`, e a notificação
        // de antes dele fecha no fim dele
        let mut m = turno_com_subagente();
        subagente_trabalha(&mut m, 10 * MIN, h(9, 45));
        ev(&mut m, "UserPromptSubmit", h(9, 45) + 500);
        assert!(trechos(&ev(&mut m, "Stop", h(9, 46))).is_empty());
        tarefa(&mut m, true, h(9, 2), Some(h(9, 45)), h(9, 46) + 2_000);
        assert_eq!(trechos(&m.tique(h(9, 46) + 2_000)), vec![fechou(h(9, 46), MotivoFim::Terminou)]);
    }

    #[test]
    fn o_comando_fecha_no_teto_de_30_min() {
        let mut m = motor();
        ev(&mut m, "UserPromptSubmit", h(9, 0));
        tarefa(&mut m, false, h(9, 2), None, h(9, 3));
        ev(&mut m, "Stop", h(9, 5));
        assert!(trechos(&m.tique(h(9, 31))).is_empty());
        assert_eq!(trechos(&m.tique(h(9, 33))), vec![fechou(h(9, 32), MotivoFim::Terminou)]);
        assert_eq!((estado(&m), m.sessoes["s1"].terminou_em), (EstadoSessao::EsperandoVoce, Some(h(9, 32))));
        assert!(m.por_tarefa.is_empty());
        // o turno seguinte acaba como sempre (o comando já não conta)
        ev(&mut m, "UserPromptSubmit", h(9, 40));
        assert_eq!(trechos(&ev(&mut m, "Stop", h(9, 41))), vec![fechou(h(9, 41), MotivoFim::Terminou)]);
    }

    #[test]
    fn sem_o_turno_acordado_fecha_na_notificacao_depois_de_10_min() {
        let mut m = turno_com_subagente();
        subagente_trabalha(&mut m, 10 * MIN, h(9, 45));
        tarefa(&mut m, true, h(9, 2), Some(h(9, 45)), h(9, 45));
        assert!(trechos(&m.tique(h(9, 54))).is_empty(), "espera o turno acordado");
        assert_eq!(trechos(&m.tique(h(9, 55))), vec![fechou(h(9, 45), MotivoFim::SessaoParou)]);
        assert_eq!(estado(&m), EstadoSessao::Parada);
        // um evento do turno acordado depois da notificação conta: a espera é desde ele
        let mut m = turno_com_subagente();
        subagente_trabalha(&mut m, 10 * MIN, h(9, 45));
        tarefa(&mut m, true, h(9, 2), Some(h(9, 45)), h(9, 45));
        ev(&mut m, "PostToolUse", h(9, 50));
        assert!(trechos(&m.tique(h(9, 59))).is_empty());
        assert_eq!(trechos(&ev(&mut m, "Stop", h(9, 58))), vec![fechou(h(9, 58), MotivoFim::Terminou)]);
    }

    #[test]
    fn pausa_encerrar_e_session_end_fecham_e_o_desfazer_volta() {
        // ⏸: fecha, e a sessão espera você com a etiqueta "segundo plano" (a tarefa segue rodando)
        let mut m = turno_com_subagente();
        assert_eq!(trechos(&m.pausar(1, h(9, 20))), vec![fechou(h(9, 20), MotivoFim::Pausa)]);
        assert_eq!((estado(&m), m.sessoes["s1"].terminou_em), (EstadoSessao::EsperandoVoce, Some(h(9, 20))));
        assert!(m.por_tarefa.is_empty());
        assert!(m.em_segundo_plano(&m.sessoes["s1"], h(9, 21)));
        // as ferramentas do subagente não religam depois do ⏸
        assert!(trechos(&ev(&mut m, "PostToolUse", h(9, 22))).is_empty());
        // ■ e o "Desfazer": volta como estava, sem buraco
        let mut m = turno_com_subagente();
        assert_eq!(trechos(&m.encerrar(1, h(9, 20))), vec![fechou(h(9, 20), MotivoFim::Pausa)]);
        assert_eq!(estado(&m), EstadoSessao::EsperandoVoce);
        assert_eq!(trechos(&m.desfazer_encerrar(1, h(9, 20) + 30_000)), vec![abriu(h(9, 20))]);
        assert_eq!(estado(&m), EstadoSessao::Trabalhando);
        assert_eq!(m.por_tarefa["s1"].desde, h(9, 5));
        // `SessionEnd`
        let mut m = turno_com_subagente();
        assert_eq!(trechos(&ev(&mut m, "SessionEnd", h(9, 20))), vec![fechou(h(9, 20), MotivoFim::SessaoParou)]);
        assert!(m.por_tarefa.is_empty());
    }

    #[test]
    fn o_app_que_le_depois_do_stop_reabre_no_instante_dele() {
        let mut m = motor();
        ev(&mut m, "UserPromptSubmit", h(9, 0));
        assert_eq!(trechos(&ev(&mut m, "Stop", h(9, 5))), vec![fechou(h(9, 5), MotivoFim::Terminou)]);
        // a leitura da mesma sessão abriu depois do `Stop`
        m.abertos.push(TrechoAberto { timer_id: Some(1), sessao_id: Some("s1".into()), origem: Origem::Leitura, inicio: h(9, 5) + 3_000, atividade_id: 1 });
        let v = tarefa(&mut m, true, h(9, 2), None, h(9, 5) + 4_000);
        assert_eq!(trechos(&v), vec![(Origem::Leitura, "fechou", h(9, 5) + 3_000, Some(MotivoFim::NovaMensagem)), abriu(h(9, 5))]);
        assert_eq!(estado(&m), EstadoSessao::Trabalhando);
        assert_eq!(m.por_tarefa["s1"], PorTarefa { desde: h(9, 5), fim_turno: h(9, 5), pelo_aviso: false });
        assert!(m.fechou_no_stop.is_empty());
        // de novo, nada
        assert!(trechos(&tarefa(&mut m, true, h(9, 2), None, h(9, 6))).is_empty());

        // um `PostToolUse` do subagente já reabriu: só entra em `por_tarefa` (a regra dos 10 min
        // não fecha no último evento dele)
        let mut m = motor();
        ev(&mut m, "UserPromptSubmit", h(9, 0));
        ev(&mut m, "Stop", h(9, 5));
        ev(&mut m, "PostToolUse", h(9, 5) + 2_000);
        assert!(trechos(&tarefa(&mut m, true, h(9, 2), None, h(9, 5) + 4_000)).is_empty());
        assert!(m.por_tarefa.contains_key("s1"));
        assert!(trechos(&m.tique(h(9, 20))).is_empty());
    }

    #[test]
    fn nao_reabre_com_a_tarefa_de_depois_com_pausa_turno_novo_ou_outro_dia() {
        // a tarefa lançada depois do `Stop` não sustentava o fim do turno
        let mut m = motor();
        ev(&mut m, "UserPromptSubmit", h(9, 0));
        ev(&mut m, "Stop", h(9, 5));
        assert!(trechos(&tarefa(&mut m, true, h(9, 6), None, h(9, 7))).is_empty());
        // ⏸ depois do `Stop`
        let mut m = motor();
        ev(&mut m, "UserPromptSubmit", h(9, 0));
        ev(&mut m, "Stop", h(9, 5));
        m.pausar(1, h(9, 5) + 1_000);
        assert!(trechos(&tarefa(&mut m, true, h(9, 2), None, h(9, 6))).is_empty());
        assert!(m.fechou_no_stop.is_empty());
        // turno novo: o `Stop` dele decide
        let mut m = motor();
        ev(&mut m, "UserPromptSubmit", h(9, 0));
        ev(&mut m, "Stop", h(9, 5));
        ev(&mut m, "UserPromptSubmit", h(9, 6));
        assert!(m.fechou_no_stop.is_empty());
        // o dia virou
        let mut m = motor();
        ev(&mut m, "UserPromptSubmit", h(23, 50));
        ev(&mut m, "Stop", h(23, 55));
        m.tique(ms_local(2026, 11, 18, 0, 1, F));
        assert!(trechos(&tarefa(&mut m, true, h(23, 52), None, ms_local(2026, 11, 18, 0, 1, F))).is_empty());
    }

    #[test]
    fn o_stop_na_conversa_com_tarefa_segue_e_a_leitura_da_mesma_sessao_nao_abre() {
        let mut m = motor();
        ev(&mut m, "UserPromptSubmit", h(9, 0));
        tarefa(&mut m, true, h(9, 2), None, h(9, 3));
        assert!(trechos(&m.interromper("s1", h(9, 5))).is_empty());
        assert_eq!(m.por_tarefa["s1"].desde, h(9, 5));
        // você abre a conversa dela: a leitura não abre (o trecho do Claude já conta; US 035.4)
        m.sessoes.get_mut("s1").unwrap().nome = Some("Conversa s1".into());
        let a = |t| Amostra {
            t,
            ocioso_ms: 1_000,
            processo: Some("claude".into()),
            titulo: Some("Claude".into()),
            conversa: Conversa::App(Some("Conversa s1".into())),
            em_foco: true,
            ..Default::default()
        };
        for t in [h(9, 6), h(9, 7), h(9, 8)] {
            assert!(trechos(&m.amostra(&a(t))).is_empty());
        }
        assert_eq!(m.abertos.iter().map(|t| t.origem).collect::<Vec<_>>(), [Origem::Claude], "um trecho só: sem soma em dobro");
        // você segue na conversa (uma amostra por minuto: sem buraco, o PC não dormiu), e as
        // ferramentas do subagente chamam o hook de vez em quando (decisão 12)
        for min in 9..=122 {
            assert!(trechos(&m.amostra(&a(h(9, 0) + min * 60_000))).is_empty());
            if min % 15 == 0 {
                assert!(trechos(&ev(&mut m, "PostToolUse", h(9, 0) + min * 60_000)).is_empty());
            }
        }
        // a tarefa acaba pelo teto: aí a leitura vale
        let v = m.tique(h(11, 3));
        assert_eq!(trechos(&v), vec![fechou(h(11, 2), MotivoFim::Terminou)]);
    }

    #[test]
    fn a_etiqueta_diz_desde_quando_e_ate_quando_no_maximo() {
        let mut m = turno_com_subagente();
        assert_eq!(m.tarefa_no_timer(1, h(9, 10)), Some((h(9, 5), Some(h(11, 2)))));
        // com outra sessão trabalhando de verdade no timer, a etiqueta é "trabalhando"
        m.evento(&EventoHook { t: h(9, 11), evento: "UserPromptSubmit".into(), sessao: "s2".into(), cwd: PASTA.into(), transcript: None, notificacao: None, origem: None, conta: None, aviso_de_tarefa: false });
        assert_eq!(m.tarefa_no_timer(1, h(9, 12)), None);
        assert_eq!(motor().tarefa_no_timer(1, h(9, 12)), None);
    }
    fn de_outra(m: &mut Motor, evento: &str, t: Ms) -> Vec<Mudanca> {
        m.evento(&EventoHook { t, evento: evento.into(), sessao: "s2".into(), cwd: PASTA.into(), transcript: None, notificacao: None, origem: None, conta: None, aviso_de_tarefa: false })
    }
    /// Nada fechou (o trecho da `s2` pode abrir; a virada do dia fecha os trechos abertos).
    fn nada_fechou(v: &[Mudanca]) -> bool {
        !v.iter().any(|m| matches!(m, Mudanca::Fechou { .. }))
    }

    /// Revisão C1: um evento ou uma interrupção de outra sessão lidos com atraso (a fila do WSL,
    /// o Esc antigo no transcript lido pela primeira vez) não fecham a sessão em `por_tarefa` no
    /// teto, no futuro; perto da meia-noite, o dia não vira antes da hora.
    #[test]
    fn um_instante_atrasado_de_outra_sessao_nao_fecha_a_tarefa_no_futuro() {
        let mut m = turno_com_subagente();
        assert!(trechos(&m.tique(h(9, 6))).is_empty());
        assert!(nada_fechou(&m.interromper("s2", h(8, 0))));
        assert!(nada_fechou(&de_outra(&mut m, "PostToolUse", h(9, 1))));
        assert!(m.por_tarefa.contains_key("s1"), "segue contando");
        assert!(m.abertos.iter().any(|t| t.sessao_id.as_deref() == Some("s1")));
        // mesmo sem tique no meio (o instante do `Stop` vale)
        let mut m = turno_com_subagente();
        assert!(nada_fechou(&m.interromper("s2", h(8, 0))));
        assert!(m.por_tarefa.contains_key("s1"));
        // perto da meia-noite
        let mut m = motor();
        ev(&mut m, "UserPromptSubmit", h(23, 0));
        tarefa(&mut m, true, h(23, 2), None, h(23, 3));
        assert!(trechos(&ev(&mut m, "Stop", h(23, 5))).is_empty());
        let dia = m.dia;
        assert!(nada_fechou(&m.interromper("s2", h(22, 0))));
        assert!(nada_fechou(&de_outra(&mut m, "PostToolUse", h(23, 4))));
        assert_eq!(m.dia, dia, "o dia não vira antes da meia-noite");
        assert!(m.por_tarefa.contains_key("s1"));
        // o teto que já passou de verdade fecha nele (e não no instante do tique)
        let mut m = motor();
        ev(&mut m, "UserPromptSubmit", h(9, 0));
        tarefa(&mut m, false, h(9, 2), None, h(9, 2));
        assert!(trechos(&ev(&mut m, "Stop", h(9, 5))).is_empty());
        let v = m.tique(h(9, 40));
        assert_eq!(trechos(&v), vec![fechou(h(9, 32), MotivoFim::Terminou)], "o teto já passou: fecha nele");
    }

    /// Revisão I1: o PC dormiu com a tarefa rodando (sem amostra por horas): o trecho fecha na
    /// última amostra, e o sono não conta; a tarefa que segue depois de acordar volta a contar.
    #[test]
    fn o_sono_do_pc_nao_conta_como_tarefa() {
        let amostra = |t| Amostra { t, ocioso_ms: 1_000, ..Default::default() };
        // a amostra de 15:00 vem antes de qualquer evento
        let mut m = turno_com_subagente();
        for t in [h(9, 6), h(9, 8), h(9, 10)] {
            assert!(trechos(&m.amostra(&amostra(t))).is_empty());
        }
        let v = m.amostra(&amostra(h(15, 0)));
        assert_eq!(trechos(&v), vec![fechou(h(9, 10), MotivoFim::Terminou)]);
        assert!(m.por_tarefa.is_empty());
        assert_eq!((estado(&m), m.sessoes["s1"].terminou_em), (EstadoSessao::EsperandoVoce, Some(h(9, 10))));
        // o evento de depois de acordar chega antes da amostra: nada muda até ela (o instante do
        // evento não passa do tempo de uso depois da última amostra); a seguinte reabre
        let mut m = turno_com_subagente();
        m.amostra(&amostra(h(9, 10)));
        assert!(trechos(&ev(&mut m, "PostToolUse", h(15, 0))).is_empty());
        assert_eq!(trechos(&m.amostra(&amostra(h(15, 0)))), vec![fechou(h(9, 10), MotivoFim::Terminou)]);
        let v = ev(&mut m, "PostToolUse", h(15, 1));
        assert_eq!(trechos(&v), vec![abriu(h(15, 1))], "o subagente seguiu depois de acordar");
        // re-revisão N1: o turno segue logo depois de acordar (o subagente lançado e o `Stop`
        // lidos antes da primeira amostra da volta): a sessão entra em `por_tarefa` depois do
        // buraco, e a amostra do mesmo ciclo não a fecha
        let mut m = motor();
        m.amostra(&amostra(h(9, 0)));
        ev(&mut m, "UserPromptSubmit", h(9, 0));
        m.amostra(&amostra(h(9, 1)));
        let s = 1_000;
        tarefa(&mut m, true, h(10, 0), None, h(9, 1));
        ev(&mut m, "PostToolUse", h(10, 0));
        assert!(trechos(&ev(&mut m, "Stop", h(10, 0) + 30 * s)).is_empty(), "o Stop depois de acordar segue pela tarefa");
        assert_eq!(m.por_tarefa["s1"].desde, h(10, 0) + 30 * s);
        assert!(trechos(&m.amostra(&amostra(h(10, 0) + 40 * s))).is_empty());
        assert!(m.por_tarefa.contains_key("s1"));
    }

    /// Spec 007 (revisão I3): o PC dorme às 23:00 com uma tarefa segurando o trecho, e o primeiro
    /// a chegar depois da meia-noite não é a amostra (um evento de outra sessão, o ▶): o trecho
    /// fecha na última amostra, como no sono visto pela amostra, sem o pedaço até a meia-noite.
    #[test]
    fn o_sono_antes_da_meia_noite_fecha_a_tarefa_na_ultima_amostra() {
        let amostra = |t| Amostra { t, ocioso_ms: 1_000, ..Default::default() };
        let amanha = |hh, mm| ms_local(2026, 11, 18, hh, mm, F);
        let preparar = || {
            let mut m = motor();
            ev(&mut m, "UserPromptSubmit", h(22, 50));
            tarefa(&mut m, true, h(22, 52), None, h(22, 53));
            assert!(trechos(&ev(&mut m, "Stop", h(22, 55))).is_empty());
            assert!(trechos(&m.amostra(&amostra(h(23, 0)))).is_empty());
            assert!(m.por_tarefa.contains_key("s1"));
            m
        };
        let da_s1 = |v: &[Mudanca]| {
            let v: Vec<Mudanca> = v
                .iter()
                .filter(|x| matches!(x, Mudanca::Abriu { sessao_id: Some(s), .. } | Mudanca::Fechou { sessao_id: Some(s), .. } if s == "s1"))
                .cloned()
                .collect();
            trechos(&v)
        };
        // pelo evento: às 08:00 chega um pedido de outra sessão
        let mut m = preparar();
        let v = de_outra(&mut m, "UserPromptSubmit", amanha(8, 0));
        assert_eq!(da_s1(&v), vec![fechou(h(23, 0), MotivoFim::Terminou)], "sem pedaço até a meia-noite");
        assert!(m.por_tarefa.is_empty());
        assert_eq!(estado(&m), EstadoSessao::Parada, "esperava você desde ontem: a virada a para");
        // por um caminho sem evento: o ▶ às 08:00
        let mut m = preparar();
        let v = m.play(1, amanha(8, 0));
        assert_eq!(da_s1(&v), vec![fechou(h(23, 0), MotivoFim::Terminou)]);
        assert!(m.por_tarefa.is_empty());
    }

    /// Re-revisão N2: um evento do WSL com o relógio adiantado não leva o instante do fim por
    /// tarefa para o futuro, e o tique seguinte não vê um buraco que não houve.
    #[test]
    fn um_evento_com_o_relogio_adiantado_nao_faz_buraco() {
        let amostra = |t| Amostra { t, ocioso_ms: 1_000, ..Default::default() };
        let mut m = turno_com_subagente();
        m.amostra(&amostra(h(9, 10)));
        assert!(nada_fechou(&de_outra(&mut m, "PostToolUse", h(10, 10))), "uma hora adiantado");
        assert!(m.agora_tarefas <= h(9, 13));
        m.amostra(&amostra(h(9, 11)));
        assert!(trechos(&m.tique(h(9, 11))).is_empty());
        assert!(m.por_tarefa.contains_key("s1"));
    }

    /// Revisão M5: o `Notification` de permissão no meio do turno, com um comando rodando, não deixa
    /// a etiqueta "tarefa rodando" depois da resposta; o "esperando você há 60 s" em `por_tarefa`
    /// não mexe no fim do turno.
    #[test]
    fn o_aviso_no_meio_do_turno_e_o_idle_prompt() {
        let mut m = motor();
        ev(&mut m, "UserPromptSubmit", h(9, 0));
        tarefa(&mut m, false, h(9, 1), None, h(9, 1));
        assert!(trechos(&ev(&mut m, "Notification", h(9, 2))).is_empty());
        assert!(m.por_tarefa["s1"].pelo_aviso);
        assert!(trechos(&ev(&mut m, "PostToolUse", h(9, 3))).is_empty());
        assert!(!m.por_tarefa.contains_key("s1"), "a permissão respondida: o turno continua");
        assert_eq!(m.tarefa_no_timer(1, h(9, 4)), None, "a etiqueta é \"trabalhando\"");
        assert!(trechos(&ev(&mut m, "Stop", h(9, 10))).is_empty());
        assert_eq!(m.por_tarefa["s1"], PorTarefa { desde: h(9, 10), fim_turno: h(9, 10), pelo_aviso: false });
        let idle = EventoHook { t: h(9, 11), evento: "Notification".into(), sessao: "s1".into(), cwd: PASTA.into(), transcript: None, notificacao: Some("idle_prompt".into()), origem: None, conta: None, aviso_de_tarefa: false };
        assert!(trechos(&m.evento(&idle)).is_empty());
        assert_eq!(m.por_tarefa["s1"].fim_turno, h(9, 10));
        // o subagente das ferramentas depois do `Stop` não tira (o fim veio de um `Stop`)
        assert!(trechos(&ev(&mut m, "PostToolUse", h(9, 12))).is_empty());
        assert!(m.por_tarefa.contains_key("s1"));
    }

    /// Decisão 12: só subagentes contando e 20 min sem evento nenhum da sessão (o Claude fechado
    /// sem o `SessionEnd`): o trecho fecha no último evento, e a sessão fica parada. O comando de
    /// shell segue com o teto de 30 min, e o tempo que ele contou fica.
    #[test]
    fn o_subagente_calado_fecha_no_ultimo_evento_depois_de_20_min() {
        let mut m = turno_com_subagente();
        assert!(trechos(&ev(&mut m, "PostToolUse", h(9, 12))).is_empty());
        assert!(trechos(&m.tique(h(9, 31))).is_empty(), "19 min sem evento");
        assert_eq!(trechos(&m.tique(h(9, 32))), vec![fechou(h(9, 12), MotivoFim::SessaoParou)]);
        assert_eq!(estado(&m), EstadoSessao::Parada);
        assert!(m.por_tarefa.is_empty());
        // ele seguia vivo (uma ferramenta só, longa): o evento dele reabre, e a sessão volta para
        // `por_tarefa`, com a regra dos 20 min, e não a dos 10 (revisão M3)
        assert_eq!(trechos(&ev(&mut m, "PostToolUse", h(9, 40))), vec![abriu(h(9, 40))]);
        assert_eq!(estado(&m), EstadoSessao::Trabalhando);
        assert_eq!(m.por_tarefa["s1"], PorTarefa { desde: h(9, 40), fim_turno: h(9, 40), pelo_aviso: false });
        assert!(trechos(&m.tique(h(9, 55))).is_empty(), "15 min: a regra dos 10 min não corta");
        assert_eq!(trechos(&m.tique(h(10, 0))), vec![fechou(h(9, 40), MotivoFim::SessaoParou)]);
        // a fila lida de uma vez (sem tique no meio): o mesmo fim
        let mut m = turno_com_subagente();
        assert_eq!(trechos(&m.tique(h(10, 30))), vec![fechou(h(9, 5), MotivoFim::SessaoParou)]);
        // e depois do teto (11:02): o silêncio veio antes, e vale o instante do limite (revisão M1)
        let mut m = turno_com_subagente();
        assert_eq!(trechos(&m.tique(h(11, 30))), vec![fechou(h(9, 5), MotivoFim::SessaoParou)]);
        // a sessão parada por outro motivo (a regra dos 10 min no meio do turno) não volta para
        // `por_tarefa` pelo evento seguinte: ele pode ser do turno principal
        let mut m = motor();
        ev(&mut m, "UserPromptSubmit", h(9, 0));
        tarefa(&mut m, true, h(9, 2), None, h(9, 3));
        m.tique(h(9, 15));
        assert_eq!(estado(&m), EstadoSessao::Parada);
        ev(&mut m, "PostToolUse", h(9, 16));
        assert!(m.por_tarefa.is_empty());

        // com um comando de shell contando, o silêncio não fecha; depois dele, conta desde o fim dele
        let mut m = motor();
        ev(&mut m, "UserPromptSubmit", h(9, 0));
        let sub = TarefaQueConta { lancada: h(9, 2), teto: h(11, 2), terminou: None, subagente: true };
        let cmd = TarefaQueConta { lancada: h(9, 3), teto: h(9, 33), terminou: None, subagente: false };
        m.definir_tarefas(BTreeMap::from([("s1".to_string(), vec![sub, cmd])]), h(9, 4));
        assert!(trechos(&ev(&mut m, "Stop", h(9, 5))).is_empty());
        assert!(trechos(&m.tique(h(9, 30))).is_empty(), "o comando ainda conta");
        assert!(trechos(&m.tique(h(9, 52))).is_empty(), "19 min depois do fim do comando");
        assert_eq!(trechos(&m.tique(h(9, 53))), vec![fechou(h(9, 33), MotivoFim::SessaoParou)]);
        // só um comando: o teto, como antes (o silêncio dele não conta)
        let mut m = motor();
        ev(&mut m, "UserPromptSubmit", h(9, 0));
        tarefa(&mut m, false, h(9, 2), None, h(9, 3));
        ev(&mut m, "Stop", h(9, 5));
        assert!(trechos(&m.tique(h(9, 31))).is_empty());
        assert_eq!(trechos(&m.tique(h(9, 33))), vec![fechou(h(9, 32), MotivoFim::Terminou)]);
    }

    /// O `UserPromptSubmit` do turno que a notificação de uma tarefa acordou (o hook marca só o sim).
    fn aviso(m: &mut Motor, t: Ms) -> Vec<Mudanca> {
        m.evento(&EventoHook { t, evento: "UserPromptSubmit".into(), sessao: "s1".into(), cwd: PASTA.into(), transcript: None, notificacao: None, origem: None, conta: None, aviso_de_tarefa: true })
    }

    /// Decisão 13: o turno que a notificação de uma tarefa acorda não desfaz o ⏸ nem o ■, não solta
    /// a leitura pausada e não liga a sessão à janela; a próxima mensagem sua religa, como sempre.
    #[test]
    fn o_turno_da_notificacao_nao_desfaz_o_pause_nem_o_encerrar() {
        // ⏸ com a revisão rodando: a notificação acorda um turno, e o timer segue pausado
        let mut m = turno_com_subagente();
        assert_eq!(trechos(&m.pausar(1, h(9, 20))), vec![fechou(h(9, 20), MotivoFim::Pausa)]);
        tarefa(&mut m, true, h(9, 2), Some(h(9, 45)), h(9, 45));
        assert!(trechos(&aviso(&mut m, h(9, 45))).is_empty(), "não religa");
        assert!(m.bloqueadas.contains_key("s1"));
        assert_eq!(estado(&m), EstadoSessao::Trabalhando);
        assert_eq!(m.janelas.pendentes, [("s1".to_string(), h(9, 0))], "você não escreveu: não liga à janela");
        assert!(trechos(&ev(&mut m, "PostToolUse", h(9, 45) + 30_000)).is_empty());
        assert!(trechos(&ev(&mut m, "Stop", h(9, 46))).is_empty());
        assert_eq!(estado(&m), EstadoSessao::EsperandoVoce);
        // a próxima mensagem sua religa
        assert_eq!(trechos(&ev(&mut m, "UserPromptSubmit", h(10, 0))), vec![abriu(h(10, 0))]);
        assert!(!m.bloqueadas.contains_key("s1"));
        assert_eq!(m.janelas.pendentes, [("s1".to_string(), h(10, 0))], "a sua liga à janela");

        // ■: o timer segue encerrado
        let mut m = turno_com_subagente();
        m.encerrar(1, h(9, 20));
        assert!(trechos(&aviso(&mut m, h(9, 45))).is_empty());
        assert!(m.encerrado(Some(1)));
        assert_eq!(trechos(&ev(&mut m, "UserPromptSubmit", h(10, 0))), vec![abriu(h(10, 0))]);
        assert!(!m.encerrado(Some(1)));
        // ■ e o app reaberto no mesmo dia: as `bloqueadas` ficam só na memória, e o encerrado
        // segura sozinho (revisão I1)
        let mut m = turno_com_subagente();
        m.encerrar(1, h(9, 20));
        m.bloqueadas.clear();
        assert!(trechos(&aviso(&mut m, h(9, 45))).is_empty());
        assert!(m.encerrado(Some(1)));
        assert_eq!(trechos(&ev(&mut m, "UserPromptSubmit", h(10, 0))), vec![abriu(h(10, 0))]);
        assert!(!m.encerrado(Some(1)));

        // sem ⏸ nem ■: o turno acordado conta como sempre, mas a leitura pausada segue pausada (o ⏸
        // põe as duas travas juntas: esta é só a guarda) e a sessão não vai para a janela
        let mut m = motor();
        ev(&mut m, "UserPromptSubmit", h(9, 0));
        ev(&mut m, "Stop", h(9, 5));
        m.leitura_bloqueada.insert("s1".into(), 0);
        assert_eq!(trechos(&aviso(&mut m, h(9, 45))), vec![abriu(h(9, 45))]);
        assert!(m.leitura_bloqueada.contains_key("s1"));
        assert_eq!(m.janelas.pendentes, [("s1".to_string(), h(9, 0))], "você não escreveu");
        assert_eq!(trechos(&ev(&mut m, "Stop", h(9, 46))), vec![fechou(h(9, 46), MotivoFim::Terminou)]);
        ev(&mut m, "UserPromptSubmit", h(10, 0));
        assert!(!m.leitura_bloqueada.contains_key("s1"), "a sua solta");
    }

    /// Revisão M4: com "O ▶ para quando o Claude termina", o fim do turno de uma sessão travada (o
    /// turno que a notificação acordou depois do ⏸) não arma o ▶ que você deu depois: o turno dela
    /// não contou.
    #[test]
    fn o_turno_travado_nao_arma_o_play() {
        let mut m = turno_com_subagente();
        m.cfg.play_para_com_claude = true;
        m.pausar(1, h(9, 20));
        m.play(1, h(9, 30));
        assert!(m.manual_aberto(1).is_some());
        tarefa(&mut m, true, h(9, 2), Some(h(9, 45)), h(9, 45));
        aviso(&mut m, h(9, 45));
        ev(&mut m, "Stop", h(9, 46));
        assert!(m.play_armado.is_empty(), "o ▶ segue");
        // a sua mensagem religa a sessão, e o fim do turno dela arma, como sempre
        ev(&mut m, "UserPromptSubmit", h(10, 0));
        ev(&mut m, "Stop", h(10, 5));
        assert!(m.play_armado.contains_key(&1));
    }
}
