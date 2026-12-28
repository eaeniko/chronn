// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! O programa e o site em foco (spec 016): com uma regra ligando um programa (pelo executável) ou um
//! site (pelo domínio) a um timer, ele conta sozinho enquanto a janela com o foco é dessa regra e
//! você usa o PC. O trecho é da origem `janela`, sem sessão (o par aberto é timer + origem, como o
//! ▶), com a troca suave e o fim por falta de uso da leitura. A leitura do Claude vence; o "nunca
//! conta" e a janela anônima não contam; as janelas do Chronn são neutras por até `NEUTRA_MAX_MS`.
//! O ⏸ trava a regra do timer até você sair dela e voltar; o ■ a deixa inerte até o ▶ ou a virada.
//! O programa ou o site sem regra em uso seguido vira a pergunta "Em qual timer contar?" (uma por
//! vez), e o último foco fora do Chronn que não conta é a linha "agora" do dock.
//! Privacidade: o foco (o programa, o site e a janela) e os sites recentes ficam só em memória.
use std::collections::BTreeMap;

use super::leitura::{Aberta, JanelaEmUso, NEUTRA_MAX_MS, SAIDAS_PARA_LIBERAR, TROCA_SUAVE_MS};
use super::manual::Amostra;
use super::Motor;
use crate::modelo::{ChaveJanela, MotivoFim, Mudanca, Origem, Pergunta, RegraJanela, Resposta, TipoJanela, TrechoAberto};
use crate::sites::{ignorado, le_o_site, regra_do_foco, site_casa};
use crate::tempo::{inicio_do_dia, Ms};

/// Quantos sites em foco há pouco ficam para as sugestões do "+ Site…".
pub const SITES_RECENTES: usize = 10;

/// A janela com o foco do Windows nesta amostra (não a debaixo do mouse). Só em memória.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Foco {
    pub processo: String,     // normalizado (`normalizar_processo`)
    pub nome: String,         // amigável ("Blender"), para a tela
    pub janela: isize,        // o HWND
    pub neutra: bool,         // janela do Chronn
    pub site: Option<String>, // o domínio, só no navegador em foco
    pub anonima: bool,
    pub tela_cheia: bool,
    pub coberta: bool,        // atrás de uma janela do Chronn que a esconde (só no `foco_de_fora`)
}

impl Foco {
    /// A chave do foco: a do site, se há um; senão, a do programa.
    pub fn chave(&self) -> ChaveJanela {
        match &self.site {
            Some(d) => ChaveJanela { tipo: TipoJanela::Site, valor: d.clone() },
            None => ChaveJanela { tipo: TipoJanela::Programa, valor: self.processo.clone() },
        }
    }

    /// O nome para a tela: o domínio no site; senão, o nome amigável do programa.
    pub fn nome_na_tela(&self) -> String {
        self.site.clone().unwrap_or_else(|| self.nome.clone())
    }
}

/// O último foco fora do Chronn (a linha "agora" e as etiquetas olham para ele: o Chronn em foco
/// não o apaga). Só em memória.
#[derive(Clone, Debug, PartialEq)]
pub struct FocoVisto {
    pub foco: Foco,
    /// A janela dele tinha uma conversa do Claude reconhecida (`conversa_no_foco`), na amostra.
    pub conversa: bool,
}

/// Uma troca da janela esperando `TROCA_SUAVE_MS` para valer (a troca suave da leitura).
#[derive(Clone, Debug, PartialEq)]
pub struct TrocaJanela {
    /// O que passa a contar (o timer e a chave da regra), ou `None`: nada.
    pub alvo: Option<(i64, ChaveJanela)>,
    /// Desde quando a situação nova se mantém (a amostra em que apareceu).
    pub visto: Ms,
    /// Onde o trecho novo começa, se a troca valer: `visto`, ou o fim de uma leitura no meio.
    pub inicio: Ms,
    /// Quando você saiu do que contava: onde o trecho acaba, se a troca valer.
    pub saiu: Option<Ms>,
    /// Amostras desde que a espera começou: voltar ao que contava só faz a saída valer com duas ou
    /// mais (nunca uma só).
    pub amostras: u32,
}

/// O estado da janela em foco no motor. Só em memória: reabrir o Chronn solta as travas.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Programas {
    /// As regras de programa e de site (o app copia do banco: `definir_regras_janela`).
    pub regras: Vec<RegraJanela>,
    /// O que conta agora pela janela (o trecho `janela` aberto): o timer e a chave da regra.
    pub contando: Option<(i64, ChaveJanela)>,
    /// A troca esperando confirmação.
    pub troca: Option<TrocaJanela>,
    /// As travas do ⏸ e do ■: timer → (a chave travada, as amostras seguidas fora dela).
    pub travas: BTreeMap<i64, (ChaveJanela, u32)>,
    /// Desde quando o foco está no Chronn (neutro por até `NEUTRA_MAX_MS`).
    pub neutra_desde: Option<Ms>,
    /// O uso seguido (a pergunta do programa novo): a chave do foco e desde quando. Acaba como a
    /// contagem: outra coisa em foco por `TROCA_SUAVE_MS`, sem uso por mais de `uso_ms`, o Chronn em
    /// foco por mais de `NEUTRA_MAX_MS`, o buraco entre amostras e o relógio que volta; e também a
    /// cada amostra com conversa do Claude no foco, leitura aberta ou ▶/👥 rodando (`seguir_uso`).
    pub uso: Option<(ChaveJanela, Ms)>,
    /// A troca do uso esperando `TROCA_SUAVE_MS`: a chave nova (`None`: nada em foco) e desde quando.
    pub uso_troca: Option<(Option<ChaveJanela>, Ms)>,
    /// Os sites em foco há pouco, o mais novo primeiro, sem repetir, até `SITES_RECENTES` (sem os
    /// anônimos e os do "nunca conta"): as sugestões do "+ Site…".
    pub sites_recentes: Vec<String>,
    /// O último foco fora do Chronn.
    pub ultimo_foco: Option<FocoVisto>,
    /// Com o Chronn em foco e uma conversa do Claude (ou nada) no último foco: a janela de fora que
    /// esteve debaixo do mouse (a leitura já conta como saída, `onde_da_amostra`). Só a linha
    /// "agora" olha para ela, e ela fica até o foco ir para outra janela de fora: o mouse precisa
    /// voltar ao dock para o "Ligar".
    pub sob_mouse: Option<FocoVisto>,
    /// Na última amostra, o Chronn estava em foco e em uso (o clique e o mouse no dock).
    pub no_chronn: bool,
    /// A presença sem mouse nem teclado (rodada 2): até quando o controle ou o vídeo dizem que você
    /// estava aqui (`ultimo_uso_que_vale`). Guardada: sair do jogo ou do vídeo sem tocar no mouse
    /// não joga fora o que já contou.
    pub presente: Option<Ms>,
    /// A última interação de verdade: o mouse, o teclado ou o controle. O teto do vídeo conta dela.
    pub interacao: Option<Ms>,
    /// Na última amostra, um programa ou site da lista de vídeo estava à frente, desde uma interação
    /// recente: ele segue valendo sem mouse. Um buraco entre as amostras (o PC dormiu) desliga.
    pub assistindo: bool,
    /// O motor quer saber do controle: o que está à frente tem regra ou está na lista de vídeo.
    pub quer_controle: bool,
}

impl Programas {
    /// O trecho da janela fechou fora da troca (⏸, sem uso, timer escondido...): nada conta mais, e
    /// a saída esperando confirmação perde o sentido (a troca que só saía também).
    pub(crate) fn janela_fechou(&mut self) {
        self.contando = None;
        if let Some(tr) = &mut self.troca {
            if tr.alvo.is_none() {
                self.troca = None;
            } else {
                tr.saiu = None;
            }
        }
    }

    /// A leitura fechou em `fim`: o trecho da janela que espera para abrir começa depois dela (a
    /// leitura vence; nada sobreposto, nem buraco).
    pub(crate) fn leitura_fechou(&mut self, fim: Ms) {
        if let Some(tr) = &mut self.troca {
            tr.inicio = tr.inicio.max(fim);
        }
    }

    /// O trecho da janela fechou em `fim`: o uso seguido, que não acaba enquanto a janela conta por
    /// uma regra, recomeça ali. Sem a regra, o "Escolher o timer…" contaria de novo, noutro timer, o
    /// que já foi contado (N21).
    pub(crate) fn contou_ate(&mut self, fim: Ms) {
        if let Some((_, desde)) = &mut self.uso {
            *desde = (*desde).max(fim);
        }
        if let Some((_, desde)) = &mut self.uso_troca {
            *desde = (*desde).max(fim);
        }
    }

    /// O relógio voltou para trás (spec 007): a espera da troca, o tempo no Chronn e o uso seguido,
    /// contados no relógio adiantado, recomeçam no certo.
    pub(crate) fn relogio_voltou(&mut self) {
        self.troca = None;
        self.neutra_desde = None;
        self.presente = None;
        self.interacao = None;
        self.uso_acabou();
    }

    /// O uso seguido acaba (sem uso, o buraco entre amostras, o relógio que volta): a pergunta conta
    /// de novo desde a próxima amostra.
    fn uso_acabou(&mut self) {
        self.uso = None;
        self.uso_troca = None;
    }
}

/// A chave da pergunta do programa novo tem quem cuide dela: uma regra que casa (de qualquer timer)
/// ou o "nunca conta". No site, só a regra e o "nunca conta" de site: a pergunta não guarda o
/// processo do navegador.
fn chave_cuidada(regras: &[RegraJanela], programas: &[String], sites: &[String], c: &ChaveJanela) -> bool {
    let (processo, site) = match c.tipo {
        TipoJanela::Programa => (c.valor.as_str(), None),
        TipoJanela::Site => ("", Some(c.valor.as_str())),
    };
    regra_do_foco(regras, processo, site, |_| true).is_some() || ignorado(programas, sites, processo, site)
}

impl Motor {
    /// As regras de programa e de site (o app chama ao abrir e a cada mudança).
    pub fn definir_regras_janela(&mut self, regras: Vec<RegraJanela>) {
        self.programas.regras = regras;
    }

    /// A chave da regra pela qual o timer conta agora, se conta pela janela em foco.
    pub fn contando_janela(&self, timer_id: i64) -> Option<&ChaveJanela> {
        self.programas.contando.as_ref().filter(|(t, _)| *t == timer_id).map(|(_, c)| c)
    }

    /// A chave travada pelo ⏸ ou pelo ■ do timer, se há uma.
    pub fn trava_janela(&self, timer_id: i64) -> Option<&ChaveJanela> {
        self.programas.travas.get(&timer_id).map(|(c, _)| c)
    }

    /// A linha "agora" do dock: a chave e o nome para a tela do último foco fora do Chronn (o Chronn
    /// em foco não apaga a linha), quando ele não conta pelo foco: não é anônimo nem do "nunca
    /// conta", não tem conversa do Claude reconhecida, nenhuma leitura está aberta e nenhuma regra
    /// de timer à vista casa com ele (a travada ou a de timer encerrado também: a etiqueta do timer
    /// explica). O ▶ rodando não esconde; a regra de timer escondido também não. Com o Chronn em
    /// foco depois de uma conversa do Claude, vale a janela debaixo do mouse (`sob_mouse`). Com o
    /// Chronn em foco e em uso, a leitura aberta é só a que ele segura (`NEUTRA_MAX_MS`): se a
    /// última janela já é outra, a linha fala dela.
    pub fn agora_do_foco(&self) -> Option<(ChaveJanela, String)> {
        let visto = self.programas.sob_mouse.as_ref().or(self.programas.ultimo_foco.as_ref())?;
        let f = &visto.foco;
        let fora = f.anonima || self.nunca_conta(f) || visto.conversa;
        let lendo = self.lendo_agora().is_some() && !self.programas.no_chronn;
        let conta = lendo || self.regra_de(f).is_some();
        (!fora && !conta).then(|| (f.chave(), f.nome_na_tela()))
    }

    /// Os sites em foco há pouco (as sugestões do "+ Site…"), o mais novo primeiro, sem os do
    /// "nunca conta" (também os postos na lista depois).
    pub fn sites_recentes(&self) -> Vec<String> {
        let ignorado = |d: &str| self.cfg.sites_ignorados.iter().any(|s| site_casa(s, d));
        self.programas.sites_recentes.iter().filter(|d| !ignorado(d)).cloned().collect()
    }

    /// A regra do último foco fora do Chronn, entre as dos timers à vista (nenhuma no anônimo e no
    /// "nunca conta"): as etiquetas "pausado até sair" e "encerrado hoje" e a linha "agora" olham
    /// para ela.
    pub fn regra_do_ultimo_foco(&self) -> Option<&RegraJanela> {
        let f = &self.programas.ultimo_foco.as_ref()?.foco;
        (!f.anonima && !self.nunca_conta(f)).then(|| self.regra_de(f)).flatten()
    }

    /// O laço deve olhar os controles de videogame? Só com um programa ou site com regra, ou da lista
    /// de vídeo, à frente (`a_frente`).
    pub fn quer_controle(&self) -> bool {
        self.programas.quer_controle
    }

    /// O que está à frente de você, para a presença: a janela em foco; com o Chronn em foco (o ▶ dado
    /// no dock, com o vídeo atrás), a última janela de fora, se ela segue à vista e não coberta pela
    /// do Chronn. Nada no anônimo.
    fn a_frente<'a>(&self, a: &'a Amostra) -> Option<&'a Foco> {
        let f = a.foco.as_ref()?;
        let f = if f.neutra { a.foco_de_fora.as_ref().filter(|x| !x.coberta)? } else { f };
        (!f.neutra && !f.anonima).then_some(f)
    }

    /// O último uso que vale nesta amostra (spec 016, rodada 2): o do mouse e do teclado, ou a
    /// presença, se ela foi depois. A leitura do Claude não usa isto.
    /// - O controle (US 016.3) vale com um programa ou site com regra (e fora do "nunca conta"), ou da
    ///   lista de vídeo, à frente (`a_frente`). É uso de verdade: não tem teto. Quem está nas duas
    ///   listas não liga timer sozinho, mas segura o ▶ dado à mão: a de vídeo é um pedido explícito.
    /// - O vídeo (US 016.6): com um programa ou site da lista à frente desde uma interação recente
    ///   (`uso_ms`), a presença anda com a amostra, até `video_teto_ms` depois da última interação.
    ///   Daí ela para, e a falta de uso de sempre fecha tudo nesse instante: o tempo até o teto fica
    ///   contado. Sair do vídeo por menos de `uso_ms` (um aviso que abre e fecha sozinho, a barra que
    ///   não foi lida) não encerra: a volta conta desde a última presença. Depois de um buraco entre as amostras, só com uma interação nova: o PC que acorda
    ///   sozinho com o vídeo na tela não conta.
    /// Com o Chronn em foco e o vídeo atrás, os 2 min da janela neutra só andam com você mexendo: o
    /// `neutra_desde` acompanha a amostra em que nada foi tocado.
    pub(crate) fn ultimo_uso_que_vale(&mut self, a: &Amostra, anterior: Option<Ms>) -> Ms {
        let real = a.t - a.ocioso_ms;
        let (com_regra, na_lista) = match self.a_frente(a) {
            Some(f) => (
                !self.nunca_conta(f) && self.regra_de(f).is_some(),
                ignorado(&self.cfg.programas_video, &self.cfg.sites_video, &f.processo, f.site.as_deref()),
            ),
            None => (false, false),
        };
        let (uso_ms, teto) = (self.cfg.uso_ms, self.cfg.video_teto_ms);
        let neutra = a.foco.as_ref().is_some_and(|f| f.neutra);
        let p = &mut self.programas;
        p.quer_controle = com_regra || na_lista;
        let controle = a.controle_ms.filter(|_| p.quer_controle).map(|ms| a.t - ms);
        let tocou = controle.map_or(real, |c| c.max(real));
        let interacao = p.interacao.map_or(tocou, |i| i.max(tocou));
        p.interacao = Some(interacao);
        let visto = p.presente.map_or(interacao, |x| x.max(interacao));
        p.presente = p.presente.max(controle);
        let buraco = anterior.is_none_or(|x| a.t - x > uso_ms);
        p.assistindo = na_lista && (a.t - visto <= uso_ms || (p.assistindo && !buraco));
        if p.assistindo {
            p.presente = p.presente.max(Some(a.t.min(interacao.saturating_add(teto))));
            if let (true, Some(x), Some(desde)) = (neutra, anterior.filter(|x| interacao <= *x), &mut p.neutra_desde) {
                *desde = (*desde + (a.t - x)).min(a.t);
            }
        }
        p.presente.map_or(real, |x| x.max(real)).min(a.t)
    }

    /// A resposta à pergunta do programa novo (o app já gravou a regra, ou pôs no "nunca conta"):
    /// - `LigarA`: com o mesmo uso seguido da pergunta (a chave em uso desde `desde`), a regra
    ///   valendo para o timer, sem leitura aberta e nada contando pela janela, o trecho abre em
    ///   `desde`, nunca antes do início do dia (o tempo de espera conta, como o "Contar" da sessão
    ///   nova). Senão, nada abre: a próxima amostra com a chave em foco abre, pela troca suave;
    /// - `AgoraNao` e `NaoContar`: só resolvem.
    /// Seja qual for a resposta, o programa não pergunta de novo (`marcar_perguntado`).
    /// O que foi usado com a pergunta à vista só pergunta depois de usado de novo pelo tempo
    /// escolhido: o uso seguido recomeça na resposta.
    pub(crate) fn responder_programa(&mut self, chave: ChaveJanela, desde: Ms, r: &Resposta, agora: Ms) -> Vec<Mudanca> {
        let mut out = vec![];
        if let Resposta::LigarA { timer_id, .. } = r {
            let mesmo_uso = self.programas.uso.as_ref() == Some(&(chave.clone(), desde));
            let alvo = (*timer_id, chave);
            if mesmo_uso && self.programas.contando.is_none() && self.lendo_agora().is_none() && self.regra_vale(&alvo) {
                out.extend(self.abrir_janela(alvo, desde));
            }
        }
        if let Some((_, d)) = &mut self.programas.uso {
            *d = agora;
        }
        out
    }

    /// O programa já teve a pergunta dele: não pergunta de novo, nem noutro dia (24/12: "1x do
    /// navegador, 1x do jogo"). O navegador é um programa só: depois da primeira, os outros sites
    /// ficam só na linha "agora".
    pub(crate) fn marcar_perguntado(&mut self, processo: String) -> Option<Mudanca> {
        if self.cfg.programas_perguntados.contains(&processo) {
            return None;
        }
        self.cfg.programas_perguntados.push(processo.clone());
        Some(Mudanca::ProgramaPerguntado(processo))
    }

    /// O foco num programa ou site do "nunca conta" (fora das janelas do Chronn).
    fn nunca_conta(&self, f: &Foco) -> bool {
        !f.neutra && ignorado(&self.cfg.programas_ignorados, &self.cfg.sites_ignorados, &f.processo, f.site.as_deref())
    }

    /// O foco num programa ou site do "nunca conta": nada conta pelo foco, nem a leitura
    /// (`onde_da_amostra`).
    pub(crate) fn foco_ignorado(&self, a: &Amostra) -> bool {
        a.foco.as_ref().is_some_and(|f| self.nunca_conta(f))
    }

    /// A regra do foco: a de site mais longa que casa, ou a de programa; as dos timers escondidos
    /// não valem.
    fn regra_de(&self, f: &Foco) -> Option<&RegraJanela> {
        regra_do_foco(&self.programas.regras, &f.processo, f.site.as_deref(), |r| !self.escondido(Some(r.timer_id)))
    }

    fn regra_da_amostra(&self, a: &Amostra) -> Option<&RegraJanela> {
        self.regra_de(a.foco.as_ref()?)
    }

    /// A janela em foco tem uma conversa do Claude reconhecida (lá vale a pergunta da sessão, e não
    /// a do programa novo nem a linha "agora"): a janela em uso é a do foco, de um programa do
    /// Claude, com a conversa de uma sessão ou uma desconhecida (`sessao_aberta`); ou a janela do
    /// foco está ligada a uma sessão pela leitura no terminal (rodada 28, `janela_ligada`, também
    /// com o Claude trabalhando nela).
    fn conversa_no_foco(&self, a: &Amostra) -> bool {
        let Some(f) = a.foco.as_ref() else { return false };
        let j = JanelaEmUso::de(a);
        let na_janela_em_uso = a.em_foco
            && a.janela == Some(f.janela)
            && self.no_claude(&j)
            && matches!(self.sessao_aberta(&j), Aberta::Sessao(_) | Aberta::Desconhecida);
        na_janela_em_uso || self.janela_ligada(f.janela)
    }

    /// O foco numa janela que não é a em uso (o mouse está noutra, como o dock): a conversa dela não
    /// foi lida nesta amostra.
    fn conversa_sem_a_leitura(&self, a: &Amostra) -> bool {
        a.foco.as_ref().is_some_and(|f| !f.neutra && !a.em_foco && self.conversa_sem_ler(f))
    }

    /// O último foco, se era esta mesma janela.
    fn visto_antes(&self, f: &Foco) -> Option<&FocoVisto> {
        self.programas.ultimo_foco.as_ref().filter(|v| v.foco.janela == f.janela && v.foco.processo == f.processo)
    }

    /// A janela que não foi lida nesta amostra tem uma conversa do Claude: a ligada a uma sessão; ou
    /// o que a mesma janela mostrou antes; ou, sem nada de antes, só o app do Claude (é o que ele
    /// quase sempre mostra). O VS Code e o terminal são programas como os outros até uma amostra
    /// reconhecer a conversa.
    fn conversa_sem_ler(&self, f: &Foco) -> bool {
        self.janela_ligada(f.janela) || self.visto_antes(f).map_or(f.processo == "claude", |v| v.conversa)
    }

    /// A linha "agora" precisa da janela debaixo do mouse: a última de fora (`de_fora`, ou a da
    /// última amostra) é uma conversa do Claude, ou não há nenhuma. O laço só lê a do mouse assim.
    pub fn agora_pede_o_mouse(&self, de_fora: Option<&Foco>) -> bool {
        match de_fora {
            Some(f) => self.conversa_sem_ler(f),
            None => self.programas.ultimo_foco.as_ref().is_none_or(|v| v.conversa),
        }
    }

    /// O foco fora do Chronn desta amostra vira o último foco (a linha "agora"). Com o Chronn em
    /// foco (o clique no dock para ver a linha), a última janela de fora que teve o foco
    /// (`foco_de_fora`: ela pode ter vindo e ido entre duas amostras) e, se era uma conversa do
    /// Claude, a janela debaixo do mouse (`sob_mouse`). Nada disto conta tempo.
    fn ver_foco(&mut self, a: &Amostra, conversa: bool) {
        let neutro = a.foco.as_ref().is_some_and(|f| f.neutra);
        self.programas.no_chronn = neutro && a.neutra;
        if !neutro {
            self.programas.sob_mouse = None;
            self.lembrar_site(a);
            self.programas.ultimo_foco = a.foco.clone().map(|foco| FocoVisto { foco, conversa });
            return;
        }
        let pede_o_mouse = self.agora_pede_o_mouse(a.foco_de_fora.as_ref());
        if let Some(f) = &a.foco_de_fora {
            if self.visto_antes(f).is_none() {
                self.programas.sob_mouse = None;
            }
            self.programas.ultimo_foco = Some(FocoVisto { foco: f.clone(), conversa: pede_o_mouse });
        }
        if let Some(f) = a.sob_mouse.as_ref().filter(|_| pede_o_mouse) {
            self.programas.sob_mouse = Some(FocoVisto { foco: f.clone(), conversa: self.conversa_sem_ler(f) });
        }
    }

    /// O site do foco desta amostra entra nos recentes (sem o anônimo e o do "nunca conta"). Os das
    /// janelas de fora olhadas com o Chronn em foco não entram: lá a barra pode ter um texto
    /// digitado e largado.
    fn lembrar_site(&mut self, a: &Amostra) {
        let site = a.foco.as_ref().filter(|f| !f.anonima && !self.nunca_conta(f)).and_then(|f| f.site.clone());
        if let Some(d) = site {
            let recentes = &mut self.programas.sites_recentes;
            recentes.retain(|x| *x != d);
            recentes.insert(0, d);
            recentes.truncate(SITES_RECENTES);
        }
    }

    /// O uso seguido: começa na primeira amostra com a chave em foco e acaba como a contagem acaba:
    /// outra coisa em foco por `TROCA_SUAVE_MS` (a outra vale desde a primeira amostra dela), sem
    /// uso por mais de `uso_ms` ou o Chronn em foco por mais de `NEUTRA_MAX_MS` (até lá, ele não
    /// muda nada). A janela anônima e nenhuma janela em foco são "nada". O tempo já vai para algum
    /// lugar com uma conversa do Claude reconhecida no foco, uma leitura aberta ou um ▶ ou 👥
    /// rodando: o uso acaba a cada amostra assim e recomeça na primeira sem nada disso, depois do
    /// fim deles (a pergunta vem `perguntar_programa_ms` depois, e o "Escolher o timer…" nunca
    /// conta de novo o tempo deles).
    fn seguir_uso(&mut self, a: &Amostra, conversa: bool) {
        if a.ocioso_ms > self.cfg.uso_ms || conversa || self.lendo_agora().is_some() || self.algum_manual_aberto() {
            self.programas.uso_acabou();
            return;
        }
        if a.foco.as_ref().is_some_and(|f| f.neutra) {
            // o `neutra_desde` desta amostra só é posto depois (`programa_na_amostra`)
            let desde = self.programas.neutra_desde.unwrap_or(a.t);
            if a.t - desde > NEUTRA_MAX_MS {
                self.programas.uso_acabou();
            }
            return;
        }
        let chave = a.foco.as_ref().filter(|f| !f.anonima).map(Foco::chave);
        // com alguém cuidando do programa, o uso recomeça a cada amostra: tirada a regra (ou o "nunca
        // conta"), a pergunta conta dali, sem levar o que foi contado, pausado ou recusado (N21)
        let cuidado = a.foco.as_ref().is_some_and(|f| {
            self.nunca_conta(f) || regra_do_foco(&self.programas.regras, &f.processo, f.site.as_deref(), |_| true).is_some()
        });
        let p = &mut self.programas;
        if p.uso.as_ref().map(|(c, _)| c) == chave.as_ref() {
            p.uso_troca = None;
            if let Some((_, desde)) = p.uso.as_mut().filter(|_| cuidado) {
                *desde = a.t;
            }
        } else if p.uso.is_none() {
            p.uso = chave.map(|c| (c, a.t));
            p.uso_troca = None;
        } else {
            match p.uso_troca.take() {
                Some((c, desde)) if c == chave && a.t - desde >= TROCA_SUAVE_MS => p.uso = c.map(|c| (c, desde)),
                Some((c, desde)) if c == chave => p.uso_troca = Some((c, desde)),
                _ => p.uso_troca = Some((chave, a.t)),
            }
        }
    }

    /// A pergunta do programa novo, uma por vez e sem fila: o uso seguido da chave em foco chegou a
    /// `perguntar_programa_ms` (0: nunca pergunta) e nada mais cuida dele: nenhuma regra casa (nem
    /// a de um timer escondido), o programa ainda não perguntou (`programas_perguntados`), não é um
    /// navegador que lê o site sem o site (a nova guia, uma página do navegador, a barra que não foi
    /// lida: ligar o navegador inteiro não é o que a pessoa quer dizer), o foco não é anônimo,
    /// do "nunca conta", do Chronn nem em tela cheia, nenhum ▶ ou 👥 está rodando (o tempo já vai
    /// para algum lugar), nenhuma leitura está aberta e a janela não tem conversa do Claude
    /// reconhecida (lá vale a pergunta da sessão).
    fn perguntar_programa(&mut self, a: &Amostra, conversa: bool) -> Option<Mudanca> {
        let espera = self.cfg.perguntar_programa_ms;
        let f = a.foco.as_ref()?;
        let (chave, desde) = self.programas.uso.clone()?;
        let pode = espera > 0
            && a.t - desde >= espera
            && chave == f.chave()
            && !f.neutra
            && !f.anonima
            && !f.tela_cheia
            && !self.nunca_conta(f)
            && !conversa
            && !self.perguntas.iter().any(|(_, p)| matches!(p, Pergunta::ProgramaNovo { .. }))
            && regra_do_foco(&self.programas.regras, &f.processo, f.site.as_deref(), |_| true).is_none()
            && !self.cfg.programas_perguntados.contains(&f.processo)
            && (f.site.is_some() || !le_o_site(&f.processo))
            && !self.algum_manual_aberto()
            && self.lendo_agora().is_none();
        if !pode {
            return None;
        }
        let navegador = (chave.tipo == TipoJanela::Site).then(|| f.nome.clone());
        let (nome, processo) = (f.nome_na_tela(), f.processo.clone());
        Some(self.nova_pergunta(Pergunta::ProgramaNovo { chave, nome, navegador, processo, desde }))
    }

    /// Um ▶ ou 👥 rodando (um trecho manual aberto, de qualquer timer).
    fn algum_manual_aberto(&self) -> bool {
        self.abertos.iter().any(|t| t.origem == Origem::Manual)
    }

    /// A pergunta do programa novo à vista se resolve sozinha quando a chave dela passa a ter uma
    /// regra que casa (de qualquer timer, por outro caminho: o "Ligar" da linha "agora", os Ajustes;
    /// `definir_regras_janela`) ou a estar no "nunca conta" (o `cfg` mudou). Chamada na amostra, o
    /// lugar que já devolve as mudanças: a resposta da própria pergunta grava a regra e responde
    /// sem amostra no meio.
    fn resolver_programa_novo(&mut self) -> Vec<Mudanca> {
        let (mut out, mut processos) = (vec![], vec![]);
        let (regras, cfg) = (&self.programas.regras, &self.cfg);
        self.perguntas.retain(|(id, p)| match p {
            Pergunta::ProgramaNovo { chave, processo, .. }
                if chave_cuidada(regras, &cfg.programas_ignorados, &cfg.sites_ignorados, chave) =>
            {
                out.push(Mudanca::PerguntaResolvida(*id));
                processos.push(processo.clone());
                false
            }
            _ => true,
        });
        out.extend(processos.into_iter().filter_map(|p| self.marcar_perguntado(p)));
        out
    }

    /// A regra ainda liga a chave ao timer, à vista, sem o ■ e sem a trava do ⏸ nessa chave.
    fn regra_vale(&self, (timer_id, chave): &(i64, ChaveJanela)) -> bool {
        self.programas.regras.iter().any(|r| r.timer_id == *timer_id && r.tipo == chave.tipo && r.valor == chave.valor)
            && !self.escondido(Some(*timer_id))
            && !self.encerrado(Some(*timer_id))
            && self.programas.travas.get(timer_id).is_none_or(|(c, _)| c != chave)
    }

    /// O que a janela em foco conta nesta amostra (sem olhar a leitura): nada sem foco, sem uso,
    /// numa janela anônima ou no "nunca conta"; senão, o timer e a chave da regra do foco, se ela
    /// vale.
    fn alvo_do_foco(&self, a: &Amostra) -> Option<(i64, ChaveJanela)> {
        let f = a.foco.as_ref()?;
        if a.ocioso_ms > self.cfg.uso_ms || f.anonima || self.foco_ignorado(a) {
            return None;
        }
        let r = self.regra_da_amostra(a)?;
        let alvo = (r.timer_id, r.chave());
        self.regra_vale(&alvo).then_some(alvo)
    }

    /// As travas, a cada amostra fora do Chronn: a da chave da regra do foco zera; as outras somam
    /// uma saída, e saem com `SAIDAS_PARA_LIBERAR` seguidas (você saiu e pode voltar).
    fn conferir_travas(&mut self, chave_do_foco: Option<&ChaveJanela>) {
        self.programas.travas.retain(|_, (chave, saidas)| {
            if Some(&*chave) == chave_do_foco {
                *saidas = 0;
            } else {
                *saidas += 1;
            }
            *saidas < SAIDAS_PARA_LIBERAR
        });
    }

    /// O ⏸ (e o ■, o "Pausar tudo"; `pausar_trechos`): a chave em que você está fica travada até
    /// você sair dela e voltar: a da troca esperando para o timer (você já foi para ela, numa regra
    /// do mesmo timer ou vindo de nada), ou senão a pela qual ele conta. O que contava acaba na
    /// saída (`fechar_se`). `so_atividade`: só se o trecho da janela é dessa atividade (o ⏸ da
    /// linha da atividade).
    pub(crate) fn travar_janela(&mut self, timer_id: i64, so_atividade: Option<i64>) {
        let fecha = self.abertos.iter().any(|t| {
            t.origem == Origem::Janela && t.timer_id == Some(timer_id) && so_atividade.is_none_or(|a| t.atividade_id == a)
        });
        let p = &self.programas;
        let contando = p.contando.as_ref().filter(|(t, _)| *t == timer_id && fecha);
        let esperando = p.troca.as_ref().and_then(|tr| tr.alvo.as_ref()).filter(|(t, _)| *t == timer_id);
        if let Some(chave) = esperando.or(contando).map(|(_, c)| c.clone()) {
            self.programas.travas.insert(timer_id, (chave, 0));
        }
    }

    /// O timer para o qual a troca esperava (o "Pausar tudo" o trava também).
    pub(crate) fn timer_esperando_janela(&self) -> Option<i64> {
        self.programas.troca.as_ref()?.alvo.as_ref().map(|(t, _)| *t)
    }

    /// Fins que não esperam a troca suave: sem uso (no último uso), no Chronn por mais de
    /// `NEUTRA_MAX_MS` (quando entrou nele), a leitura aberta (no início dela: a leitura vence) e a
    /// regra que deixou de valer (agora: tirada, passada a outro timer, timer escondido). Com uma
    /// saída esperando confirmação, o trecho acaba nela, se foi antes. Como o `fim_imediato` da
    /// leitura.
    fn fim_imediato_janela(&self, a: &Amostra) -> Option<(Ms, MotivoFim)> {
        let contando = self.programas.contando.as_ref()?;
        let inicio = self.abertos.iter().find(|t| t.origem == Origem::Janela)?.inicio;
        let mut fins: Vec<(Ms, MotivoFim)> = vec![];
        if a.ocioso_ms > self.cfg.uso_ms {
            fins.push((a.t - a.ocioso_ms, MotivoFim::SemUso));
        }
        if let Some(desde) = self.programas.neutra_desde.filter(|d| a.t - d > NEUTRA_MAX_MS) {
            fins.push((desde, MotivoFim::SaiuDaJanela));
        }
        if let Some(l) = self.abertos.iter().find(|t| t.origem == Origem::Leitura) {
            fins.push((l.inicio.max(inicio), MotivoFim::OutraSessao));
        }
        if !self.regra_vale(contando) {
            fins.push((a.t, MotivoFim::Desligada));
        }
        if !fins.is_empty() {
            fins.extend(self.programas.troca.as_ref().and_then(|tr| tr.saiu).map(|s| (s, MotivoFim::SaiuDaJanela)));
        }
        // o mais cedo; no empate, o primeiro
        fins.into_iter().reduce(|x, y| if y.0 < x.0 { y } else { x })
    }

    /// Fecha o trecho da janela em `fim`; antes, a virada do dia que caiu antes de `fim` (como o
    /// `fechar_lida`).
    fn fechar_janela(&mut self, fim: Ms, motivo: MotivoFim) -> Vec<Mudanca> {
        let mut out = self.corte_do_dia(fim);
        out.extend(self.fechar_se(fim, motivo, |t| t.origem == Origem::Janela));
        out
    }

    /// Abre o trecho da janela do timer em `inicio`, na atividade padrão dele; antes, a virada do
    /// dia que caiu antes de `inicio`. A espera que atravessou a virada começa no dia novo (o trecho
    /// nunca atravessa o corte).
    pub(crate) fn abrir_janela(&mut self, (timer_id, chave): (i64, ChaveJanela), inicio: Ms) -> Vec<Mudanca> {
        let mut out = self.corte_do_dia(inicio);
        let inicio = inicio.max(inicio_do_dia(self.dia, self.cfg.corte_min, self.cfg.fuso_min));
        let atividade_id = self.atividade_padrao(Some(timer_id));
        self.abertos.push(TrechoAberto { timer_id: Some(timer_id), sessao_id: None, origem: Origem::Janela, inicio, atividade_id });
        self.programas.contando = Some((timer_id, chave));
        out.push(Mudanca::Abriu { timer_id: Some(timer_id), sessao_id: None, origem: Origem::Janela, inicio, atividade_id });
        out
    }

    /// A amostra mostra `alvo` (fora do Chronn). O mesmo que conta: a troca esperando não vale (um
    /// trecho só); de volta depois do prazo (as amostras espaçadas, ou fora só pelo Chronn), a saída
    /// vale no instante dela e a volta conta desde agora. Outro: a troca suave começa (ou passa a
    /// esperar o novo, guardando a saída do que contava: `saiu`, ou quando você entrou no Chronn).
    fn trocar_janela(&mut self, alvo: Option<(i64, ChaveJanela)>, saiu: Ms, agora: Ms) -> Vec<Mudanca> {
        let contando = self.programas.contando.clone();
        if alvo == contando {
            let vencida = self
                .programas
                .troca
                .take()
                .filter(|tr| tr.amostras >= 2)
                .and_then(|tr| tr.saiu)
                .filter(|s| agora - s >= TROCA_SUAVE_MS);
            let (Some(s), Some(c)) = (vencida, contando) else { return vec![] };
            let mut out = self.fechar_janela(s, MotivoFim::SaiuDaJanela);
            out.extend(self.abrir_janela(c, agora));
            return out;
        }
        let saiu = contando.is_some().then_some(saiu);
        match &mut self.programas.troca {
            Some(tr) if tr.alvo == alvo => {}
            Some(tr) => {
                tr.alvo = alvo;
                tr.visto = agora;
                tr.inicio = agora;
                tr.saiu = tr.saiu.or(saiu);
            }
            None => self.programas.troca = Some(TrocaJanela { alvo, visto: agora, inicio: agora, saiu, amostras: 0 }),
        }
        vec![]
    }

    /// Aplica a troca confirmada: o que contava acaba quando você saiu dele; o novo começa quando
    /// apareceu (ou no fim da leitura que veio no meio), se a regra ainda vale.
    fn confirmar_troca_janela(&mut self) -> Vec<Mudanca> {
        let Some(tr) = self.programas.troca.take() else { return vec![] };
        let mut out = vec![];
        if self.programas.contando.is_some() {
            out.extend(self.fechar_janela(tr.saiu.unwrap_or(tr.visto), MotivoFim::SaiuDaJanela));
        }
        if let Some(alvo) = tr.alvo.filter(|alvo| self.regra_vale(alvo)) {
            out.extend(self.abrir_janela(alvo, tr.inicio));
        }
        out
    }

    /// Chamado pelo `amostra`, depois da leitura (que vence) e antes do corte do dia. Conta pela
    /// janela em foco: o alvo diferente do que conta espera `TROCA_SUAVE_MS` e então vale desde a
    /// primeira amostra dele (o Alt+Tab de passagem não corta nem abre nada); os fins da
    /// `fim_imediato_janela` não esperam. O Chronn em foco não muda nada (até `NEUTRA_MAX_MS`), mas
    /// a espera anda com o tempo nele. Com uma leitura aberta, nada abre pela janela. Antes, o
    /// último foco, os sites recentes, o uso seguido e a pergunta à vista que já tem quem cuide da
    /// chave (`resolver_programa_novo`); no fim, a pergunta do programa novo.
    pub(crate) fn programa_na_amostra(&mut self, a: &Amostra) -> Vec<Mudanca> {
        let conversa = self.conversa_no_foco(a) || self.conversa_sem_a_leitura(a);
        self.ver_foco(a, conversa);
        self.seguir_uso(a, conversa);
        let mut out = self.resolver_programa_novo();
        let neutra = a.foco.as_ref().is_some_and(|f| f.neutra);
        // desde quando o foco está no Chronn; saindo dele para outra coisa, a saída foi quando você
        // entrou nele (como na leitura)
        let saiu_do_chronn = if neutra {
            self.programas.neutra_desde.get_or_insert(a.t);
            None
        } else {
            self.programas.neutra_desde.take()
        };
        if !neutra {
            let chave = self.regra_da_amostra(a).map(RegraJanela::chave);
            self.conferir_travas(chave.as_ref());
        }
        if let Some((fim, motivo)) = self.fim_imediato_janela(a) {
            out.extend(self.fechar_janela(fim, motivo));
        }
        // sem uso, nada espera para contar
        if a.ocioso_ms > self.cfg.uso_ms {
            self.programas.troca = None;
        }
        if !neutra {
            let alvo = self.alvo_do_foco(a);
            out.extend(self.trocar_janela(alvo, saiu_do_chronn.unwrap_or(a.t), a.t));
        }
        if let Some(tr) = &mut self.programas.troca {
            tr.amostras += 1;
        }
        // como `visto` é de uma amostra anterior, uma amostra só nunca confirma; com a leitura
        // aberta, a espera fica para quando ela fechar (`leitura_fechou`)
        if self.lendo_agora().is_none() && self.programas.troca.as_ref().is_some_and(|tr| a.t - tr.visto >= TROCA_SUAVE_MS) {
            out.extend(self.confirmar_troca_janela());
        }
        out.extend(self.perguntar_programa(a, conversa));
        out
    }

    /// Buraco entre amostras maior que o tempo de uso (o PC dormiu, o laço travou): o trecho da
    /// janela acaba na amostra anterior `p` (ou na saída esperando confirmação, se foi antes), como
    /// a leitura (`leitura_acaba_no_buraco`). O uso seguido também acaba: o "Escolher o timer…"
    /// nunca conta o sono.
    pub(crate) fn programa_acaba_no_buraco(&mut self, p: Ms) -> Vec<Mudanca> {
        let fim = self.programas.troca.as_ref().and_then(|tr| tr.saiu).map_or(p, |s| s.min(p));
        let out = self.fechar_se(fim, MotivoFim::SemUso, |t| t.origem == Origem::Janela);
        self.programas.troca = None;
        self.programas.uso_acabou();
        out
    }
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::config::{ConfigApp, ConfigMotor};
    use crate::modelo::{RegraPasta, TipoJanela, ATIVIDADE_REUNIAO, ATIVIDADE_TRABALHO};
    use crate::motor::Conversa;
    use crate::tempo::{ms_local, MIN};
    use fila::EventoHook;

    const F: i32 = -180;
    const S5: Ms = 5_000;
    /// 18/12/2026, hh:mm.
    fn h(hh: u32, mm: u32) -> Ms { ms_local(2026, 12, 18, hh, mm, F) }
    /// 18/12/2026, hh:mm:ss.
    fn hs(hh: u32, mm: u32, ss: i64) -> Ms { h(hh, mm) + ss * 1_000 }
    /// 19/12/2026 (o dia seguinte), hh:mm.
    fn amanha(hh: u32, mm: u32) -> Ms { ms_local(2026, 12, 19, hh, mm, F) }
    fn regra(id: i64, tipo: TipoJanela, valor: &str, timer_id: i64) -> RegraJanela {
        RegraJanela { id, tipo, valor: valor.into(), nome: None, timer_id }
    }
    fn programa(valor: &str) -> ChaveJanela { ChaveJanela { tipo: TipoJanela::Programa, valor: valor.into() } }
    /// O `blender` ligado ao timer 3; as pastas G:\A (timer 1) e G:\B (timer 2); o VS Code (`code`)
    /// entre os programas do Claude.
    fn motor() -> Motor {
        let app = ConfigApp {
            programas_claude: ["claude", "code", "windowsterminal"].iter().map(|s| s.to_string()).collect(),
            ..ConfigApp::default()
        };
        let mut m = Motor::novo(ConfigMotor::de(&app, F), h(8, 0));
        m.regras_pasta = vec![
            RegraPasta { id: 1, pasta: "G:\\A".into(), timer_id: 1 },
            RegraPasta { id: 2, pasta: "G:\\B".into(), timer_id: 2 },
        ];
        m.definir_regras_janela(vec![regra(1, TipoJanela::Programa, "blender", 3)]);
        m
    }
    fn ev(evento: &str, sessao: &str, t: Ms) -> EventoHook {
        let cwd = format!("G:\\{sessao}");
        EventoHook { t, evento: evento.into(), sessao: sessao.into(), cwd, transcript: None, notificacao: None, origem: None, conta: None, aviso_de_tarefa: false }
    }
    /// B (timer 2, pela pasta G:\B) esperando você desde 8:55, com o nome "Conversa B".
    fn com_b() -> Motor {
        let mut m = motor();
        m.evento(&ev("UserPromptSubmit", "B", h(8, 50)));
        m.evento(&ev("Stop", "B", h(8, 55)));
        m.sessoes.get_mut("B").unwrap().nome = Some("Conversa B".into());
        m
    }
    /// "blender" → "Blender" (o nome amigável sem o `FileDescription`).
    fn amigavel(processo: &str) -> String {
        let mut c = processo.chars();
        c.next().map(|p| p.to_uppercase().chain(c).collect()).unwrap_or_default()
    }
    /// O foco em `processo` (o mesmo debaixo do mouse), com uso.
    fn em(t: Ms, processo: &str) -> Amostra {
        Amostra {
            t,
            ocioso_ms: 1_000,
            processo: Some(processo.into()),
            titulo: Some("Janela".into()),
            em_foco: true,
            foco: Some(Foco { processo: processo.into(), nome: amigavel(processo), janela: 7, ..Default::default() }),
            ..Default::default()
        }
    }
    fn blender(t: Ms) -> Amostra { em(t, "blender") }
    fn explorer(t: Ms) -> Amostra { em(t, "explorer") }
    /// O navegador `processo` em foco, no site `dominio`.
    fn no_site(t: Ms, processo: &str, dominio: &str) -> Amostra {
        let mut a = em(t, processo);
        a.foco.as_mut().unwrap().site = Some(dominio.into());
        a
    }
    /// O foco numa janela do Chronn (o dock).
    fn chronn(t: Ms) -> Amostra {
        Amostra {
            t,
            ocioso_ms: 1_000,
            processo: Some("work-timer".into()),
            titulo: Some("Chronn".into()),
            neutra: true,
            em_foco: true,
            foco: Some(Foco { processo: "work-timer".into(), nome: "Chronn".into(), janela: 9, neutra: true, ..Default::default() }),
            ..Default::default()
        }
    }
    /// O VS Code em foco, editando um arquivo (sem conversa do Claude no título).
    fn editando(t: Ms) -> Amostra { Amostra { titulo: Some("main.rs - Visual Studio Code".into()), ..em(t, "code") } }
    /// O VS Code em foco com a conversa de B aberta (o nome dela no título).
    fn lendo_no_code(t: Ms) -> Amostra { Amostra { titulo: Some("Conversa B - Visual Studio Code".into()), ..em(t, "code") } }
    /// Todos os trechos (`Abriu` e `Fechou`).
    fn todos(v: &[Mudanca]) -> Vec<Mudanca> {
        v.iter().filter(|m| matches!(m, Mudanca::Abriu { .. } | Mudanca::Fechou { .. })).cloned().collect()
    }
    /// Só os trechos da janela.
    fn janela(v: &[Mudanca]) -> Vec<Mudanca> {
        v.iter()
            .filter(|m| matches!(m, Mudanca::Abriu { origem: Origem::Janela, .. } | Mudanca::Fechou { origem: Origem::Janela, .. }))
            .cloned()
            .collect()
    }
    fn abriu(timer: i64, t: Ms) -> Mudanca {
        Mudanca::Abriu { timer_id: Some(timer), sessao_id: None, origem: Origem::Janela, inicio: t, atividade_id: ATIVIDADE_TRABALHO }
    }
    fn fechou(timer: i64, t: Ms, motivo: MotivoFim) -> Mudanca {
        Mudanca::Fechou { timer_id: Some(timer), sessao_id: None, origem: Origem::Janela, fim: t, motivo }
    }
    fn abriu_l(timer: i64, s: &str, t: Ms) -> Mudanca {
        Mudanca::Abriu { timer_id: Some(timer), sessao_id: Some(s.into()), origem: Origem::Leitura, inicio: t, atividade_id: ATIVIDADE_TRABALHO }
    }
    fn fechou_l(timer: i64, s: &str, t: Ms, motivo: MotivoFim) -> Mudanca {
        Mudanca::Fechou { timer_id: Some(timer), sessao_id: Some(s.into()), origem: Origem::Leitura, fim: t, motivo }
    }
    /// Amostras a cada 5 s, de `de` a `ate` (inclusive): os trechos da janela que mudaram.
    fn seguidas(m: &mut Motor, de: Ms, ate: Ms, a: impl Fn(Ms) -> Amostra) -> Vec<Mudanca> {
        let mut v = vec![];
        let mut t = de;
        while t <= ate {
            v.extend(janela(&m.amostra(&a(t))));
            t += S5;
        }
        v
    }
    /// Os trechos abertos, por timer e origem, em ordem.
    fn abertos(m: &Motor) -> Vec<(Option<i64>, Origem)> {
        let mut v: Vec<_> = m.abertos.iter().map(|t| (t.timer_id, t.origem)).collect();
        v.sort();
        v
    }
    /// Contando o timer 3 pelo `blender` desde 9:00, com amostras até 9:10.
    fn contando_blender() -> Motor {
        let mut m = motor();
        assert_eq!(seguidas(&mut m, h(9, 0), h(9, 10), blender), vec![abriu(3, h(9, 0))]);
        m
    }

    #[test]
    fn programa_ligado_conta_com_o_foco() {
        let mut m = motor();
        // a primeira amostra só começa a espera (a troca suave); a segunda confirma, desde a primeira
        assert_eq!(janela(&m.amostra(&blender(h(9, 0)))), vec![]);
        assert_eq!(m.contando_janela(3), None);
        assert_eq!(janela(&m.amostra(&blender(h(9, 0) + S5))), vec![abriu(3, h(9, 0))]);
        assert_eq!(m.contando_janela(3), Some(&programa("blender")));
        assert_eq!(seguidas(&mut m, h(9, 0) + 2 * S5, h(9, 5), blender), vec![]);
        assert_eq!(abertos(&m), [(Some(3), Origem::Janela)]);
        // um programa sem regra não conta
        let mut m = motor();
        assert_eq!(seguidas(&mut m, h(9, 0), h(9, 1), |t| em(t, "krita")), vec![]);
        assert!(m.abertos.is_empty());
    }

    #[test]
    fn site_vence_programa() {
        let mut m = motor();
        m.definir_regras_janela(vec![regra(1, TipoJanela::Programa, "msedge", 1), regra(2, TipoJanela::Site, "youtube.com", 2)]);
        let youtube = |t| no_site(t, "msedge", "m.youtube.com");
        assert_eq!(seguidas(&mut m, h(9, 0), h(9, 5), youtube), vec![abriu(2, h(9, 0))]);
        let troca = hs(9, 5, 5);
        let exemplo = |t| no_site(t, "msedge", "exemplo.com");
        assert_eq!(seguidas(&mut m, troca, troca + S5, exemplo), vec![fechou(2, troca, MotivoFim::SaiuDaJanela), abriu(1, troca)]);
        assert_eq!(m.contando_janela(1), Some(&programa("msedge")));
    }

    #[test]
    fn alt_tab_rapido_nao_corta() {
        let mut m = contando_blender();
        assert_eq!(janela(&m.amostra(&explorer(hs(9, 10, 5)))), vec![]);
        assert_eq!(seguidas(&mut m, hs(9, 10, 10), h(9, 12), blender), vec![]);
        assert_eq!(m.abertos.iter().map(|t| (t.origem, t.inicio)).collect::<Vec<_>>(), [(Origem::Janela, h(9, 0))], "um trecho só");
    }

    #[test]
    fn sair_fecha_no_instante_que_saiu() {
        let mut m = contando_blender();
        let saiu = hs(9, 10, 5);
        assert_eq!(janela(&m.amostra(&explorer(saiu))), vec![]);
        assert_eq!(janela(&m.amostra(&explorer(saiu + S5))), vec![fechou(3, saiu, MotivoFim::SaiuDaJanela)]);
        assert_eq!(m.contando_janela(3), None);
        // de volta, conta desde a volta (quando ela se mantém)
        assert_eq!(seguidas(&mut m, saiu + 2 * S5, h(9, 11), explorer), vec![]);
        let volta = hs(9, 11, 5);
        assert_eq!(seguidas(&mut m, volta, volta + S5, blender), vec![abriu(3, volta)]);
    }

    /// De volta ao programa depois do prazo, com as amostras espaçadas (fora e o Chronn no meio): a
    /// saída vale, no instante dela, e a volta conta desde agora (como na leitura).
    #[test]
    fn volta_depois_do_prazo_vale_a_saida() {
        let mut m = contando_blender();
        let saiu = hs(9, 10, 5);
        m.amostra(&explorer(saiu));
        assert_eq!(janela(&m.amostra(&chronn(saiu + 3_000))), vec![]);
        let v = janela(&m.amostra(&blender(saiu + 7_000)));
        assert_eq!(v, vec![fechou(3, saiu, MotivoFim::SaiuDaJanela), abriu(3, saiu + 7_000)]);
    }

    #[test]
    fn sem_uso_fecha_no_ultimo_uso() {
        let mut m = contando_blender();
        assert_eq!(seguidas(&mut m, hs(9, 10, 5), hs(9, 19, 55), blender), vec![]);
        let parado = Amostra { ocioso_ms: 200_000, ..blender(h(9, 20)) };
        assert_eq!(janela(&m.amostra(&parado)), vec![fechou(3, h(9, 20) - 200_000, MotivoFim::SemUso)]);
        // parado, nada volta; mexendo de novo, conta desde a volta
        assert_eq!(janela(&m.amostra(&Amostra { ocioso_ms: 205_000, ..blender(h(9, 20) + S5) })), vec![]);
        let volta = hs(9, 20, 10);
        assert_eq!(seguidas(&mut m, volta, volta + S5, blender), vec![abriu(3, volta)]);
    }

    #[test]
    fn so_a_janela_em_foco() {
        let mut m = motor();
        // o blender só debaixo do mouse; o foco no explorer
        let sob_mouse = |t| Amostra { processo: Some("blender".into()), em_foco: false, ..explorer(t) };
        assert_eq!(seguidas(&mut m, h(9, 0), h(9, 1), sob_mouse), vec![]);
        // sem janela em foco, nada
        let sem_foco = |t| Amostra { foco: None, ..blender(t) };
        assert_eq!(seguidas(&mut m, hs(9, 1, 5), h(9, 2), sem_foco), vec![]);
        assert!(m.abertos.is_empty());
    }

    #[test]
    fn neutra_nao_fecha_ate_2_min() {
        let entrou = hs(9, 10, 5);
        // 90 s no Chronn: nada fecha; de volta ao blender, um trecho só
        let mut m = contando_blender();
        assert_eq!(seguidas(&mut m, entrou, entrou + 90_000, chronn), vec![]);
        assert_eq!(seguidas(&mut m, entrou + 95_000, entrou + 2 * MIN, blender), vec![]);
        assert_eq!(m.abertos.iter().map(|t| t.inicio).collect::<Vec<_>>(), [h(9, 0)]);
        // 3 min no Chronn: passou de 2 min, fecha no instante em que entrou nele
        let mut m = contando_blender();
        assert_eq!(seguidas(&mut m, entrou, entrou + 3 * MIN, chronn), vec![fechou(3, entrou, MotivoFim::SaiuDaJanela)]);
        assert_eq!(m.contando_janela(3), None);
    }

    /// Do Chronn para outro programa (como na leitura): a saída foi quando você entrou no Chronn.
    #[test]
    fn saindo_do_chronn_para_outro_a_saida_foi_quando_entrou_nele() {
        let mut m = contando_blender();
        let entrou = hs(9, 10, 5);
        assert_eq!(seguidas(&mut m, entrou, entrou + 30_000, chronn), vec![]);
        let fora = entrou + 35_000;
        assert_eq!(seguidas(&mut m, fora, fora + S5, explorer), vec![fechou(3, entrou, MotivoFim::SaiuDaJanela)]);
    }

    #[test]
    fn anonima_e_nunca_conta_nao_contam() {
        let mut m = motor();
        m.definir_regras_janela(vec![
            regra(1, TipoJanela::Programa, "msedge", 1),
            regra(2, TipoJanela::Site, "youtube.com", 2),
            regra(3, TipoJanela::Programa, "blender", 3),
        ]);
        m.cfg.programas_ignorados = vec!["blender".into()];
        m.cfg.sites_ignorados = vec!["youtube.com".into()];
        let anonima = |t| {
            let mut a = em(t, "msedge");
            a.foco.as_mut().unwrap().anonima = true;
            a
        };
        assert_eq!(seguidas(&mut m, h(9, 0), h(9, 1), anonima), vec![]);
        assert_eq!(seguidas(&mut m, hs(9, 1, 5), h(9, 2), blender), vec![]);
        // o site ignorado não cai para a regra do navegador: nada conta
        assert_eq!(seguidas(&mut m, hs(9, 2, 5), h(9, 3), |t| no_site(t, "msedge", "m.youtube.com")), vec![]);
        assert!(m.abertos.is_empty());
        // outro site no mesmo navegador conta pela regra dele
        let outro = hs(9, 3, 5);
        assert_eq!(seguidas(&mut m, outro, outro + S5, |t| no_site(t, "msedge", "exemplo.com")), vec![abriu(1, outro)]);
    }

    #[test]
    fn nunca_conta_vence_a_leitura() {
        // o VS Code no "nunca conta", com a conversa de B aberta nele: a leitura não abre
        let mut m = com_b();
        m.cfg.programas_ignorados = vec!["code".into()];
        let mut v = vec![];
        for i in 0..4 {
            v.extend(todos(&m.amostra(&lendo_no_code(h(9, 0) + i * S5))));
        }
        assert_eq!(v, vec![]);
        assert_eq!(m.lendo_agora(), None);
        // a que estava aberta fecha como na saída da conversa
        let mut m = com_b();
        let mut v = todos(&m.amostra(&lendo_no_code(h(9, 0))));
        v.extend(todos(&m.amostra(&lendo_no_code(h(9, 0) + S5))));
        assert_eq!(v, vec![abriu_l(2, "B", h(9, 0))]);
        m.cfg.programas_ignorados = vec!["code".into()];
        let t = hs(9, 0, 10);
        assert_eq!(todos(&m.amostra(&lendo_no_code(t))), vec![]);
        assert_eq!(todos(&m.amostra(&lendo_no_code(t + S5))), vec![fechou_l(2, "B", t, MotivoFim::SaiuDaJanela)]);
    }

    #[test]
    fn leitura_vence_a_regra() {
        let mut m = com_b();
        m.definir_regras_janela(vec![regra(1, TipoJanela::Programa, "code", 1)]);
        assert_eq!(seguidas(&mut m, h(9, 0), h(9, 10), editando), vec![abriu(1, h(9, 0))]);
        // a conversa de B (timer 2) passa a ser lida no VS Code em t: a janela do 1 fecha em t
        let t = hs(9, 10, 5);
        assert_eq!(todos(&m.amostra(&lendo_no_code(t))), vec![]);
        assert_eq!(todos(&m.amostra(&lendo_no_code(t + S5))), vec![abriu_l(2, "B", t), fechou(1, t, MotivoFim::OutraSessao)]);
        // e não reabre enquanto a leitura segue
        assert_eq!(seguidas(&mut m, t + 2 * S5, h(9, 15), lendo_no_code), vec![]);
        assert_eq!(m.lendo_agora(), Some("B"));
        assert_eq!(m.contando_janela(1), None);
        // de volta ao código: a leitura acaba na saída, e a janela conta desde ela, sem buraco
        let u = hs(9, 15, 5);
        assert_eq!(janela(&m.amostra(&editando(u))), vec![]);
        let v = todos(&m.amostra(&editando(u + S5)));
        assert_eq!(janela(&v), vec![abriu(1, u)]);
        assert!(v.iter().any(|x| matches!(x, Mudanca::Fechou { origem: Origem::Leitura, fim, .. } if *fim == u)));
        // a leitura pausada no meio: a janela conta desde o ⏸, nada sobreposto
        let mut m = com_b();
        m.definir_regras_janela(vec![regra(1, TipoJanela::Programa, "code", 1)]);
        assert_eq!(seguidas(&mut m, h(9, 0), h(9, 1), lendo_no_code), vec![]);
        assert_eq!(m.lendo_agora(), Some("B"));
        let pausa = hs(9, 1, 2);
        m.pausar(2, pausa);
        assert_eq!(janela(&m.amostra(&lendo_no_code(hs(9, 1, 5)))), vec![abriu(1, pausa)]);
    }

    #[test]
    fn claude_trabalhando_conta_junto() {
        let mut m = motor();
        m.definir_regras_janela(vec![regra(1, TipoJanela::Programa, "code", 1)]);
        // uma sessão do timer 2 trabalhando pelos hooks
        m.evento(&ev("UserPromptSubmit", "B", h(9, 0)));
        let t = hs(9, 0, 5);
        assert_eq!(seguidas(&mut m, t, h(9, 1), editando), vec![abriu(1, t)]);
        assert_eq!(abertos(&m), [(Some(1), Origem::Janela), (Some(2), Origem::Claude)]);
    }

    #[test]
    fn pausar_trava_ate_sair_e_voltar() {
        let mut m = contando_blender();
        let t = hs(9, 10, 2);
        assert_eq!(janela(&m.pausar(3, t)), vec![fechou(3, t, MotivoFim::Pausa)]);
        assert_eq!(m.trava_janela(3), Some(&programa("blender")));
        assert_eq!(m.contando_janela(3), None);
        // seguindo no blender (e passando pelo Chronn), nada reabre
        assert_eq!(seguidas(&mut m, hs(9, 10, 5), h(9, 11), blender), vec![]);
        assert_eq!(seguidas(&mut m, hs(9, 11, 5), hs(9, 11, 30), chronn), vec![]);
        // uma amostra fora só não solta
        assert_eq!(janela(&m.amostra(&explorer(hs(9, 11, 35)))), vec![]);
        assert_eq!(seguidas(&mut m, hs(9, 11, 40), h(9, 12), blender), vec![]);
        assert!(m.trava_janela(3).is_some());
        // duas fora soltam; de volta, conta desde a volta
        assert_eq!(seguidas(&mut m, hs(9, 12, 5), hs(9, 12, 10), explorer), vec![]);
        assert_eq!(m.trava_janela(3), None);
        let volta = hs(9, 12, 15);
        assert_eq!(seguidas(&mut m, volta, volta + S5, blender), vec![abriu(3, volta)]);
    }

    /// O ⏸ no meio de uma saída esperando confirmação fecha no instante da saída (você já tinha
    /// saído; o clique é depois), como na leitura (`fechar_se`).
    #[test]
    fn pausar_no_meio_da_saida_fecha_no_instante_da_saida() {
        let mut m = contando_blender();
        let saiu = hs(9, 10, 5);
        m.amostra(&explorer(saiu));
        m.amostra(&chronn(saiu + 3_000));
        assert_eq!(janela(&m.pausar(3, saiu + 4_000)), vec![fechou(3, saiu, MotivoFim::SaiuDaJanela)]);
        assert_eq!(m.trava_janela(3), Some(&programa("blender")));
    }

    /// Revisão (rodada 1): duas regras no mesmo timer, uma amostra na segunda e o ⏸ antes da
    /// seguinte. A trava vai para a chave em que você está (a da troca esperando), e o que contava
    /// acaba na saída: nada abre na amostra seguinte, nem no dock nem no programa.
    #[test]
    fn pausar_no_meio_da_troca_entre_regras_do_mesmo_timer() {
        let k = hs(9, 10, 5);
        let pausas: [fn(&mut Motor, Ms) -> Vec<Mudanca>; 2] = [|m, t| m.pausar(3, t), |m, t| m.pausar_tudo(t)];
        for pausa in pausas {
            let mut m = contando_blender();
            m.definir_regras_janela(vec![regra(1, TipoJanela::Programa, "blender", 3), regra(2, TipoJanela::Programa, "krita", 3)]);
            assert_eq!(janela(&m.amostra(&em(k, "krita"))), vec![]);
            assert_eq!(janela(&pausa(&mut m, k + 2_000)), vec![fechou(3, k, MotivoFim::SaiuDaJanela)]);
            assert_eq!(m.trava_janela(3), Some(&programa("krita")));
            assert_eq!(janela(&m.amostra(&chronn(k + S5))), vec![]);
            assert_eq!(seguidas(&mut m, k + 2 * S5, h(9, 12), |t| em(t, "krita")), vec![]);
            assert!(m.abertos.is_empty());
        }
    }

    /// O caso vizinho: a troca esperando é para outro timer. O ⏸ do 3 trava o que ele contava, e
    /// não segura nem cancela a troca para o 4, que conta desde a primeira amostra dele.
    #[test]
    fn pausar_no_meio_da_troca_para_outro_timer_nao_a_segura() {
        let k = hs(9, 10, 5);
        let mut m = contando_blender();
        m.definir_regras_janela(vec![regra(1, TipoJanela::Programa, "blender", 3), regra(2, TipoJanela::Programa, "krita", 4)]);
        assert_eq!(janela(&m.amostra(&em(k, "krita"))), vec![]);
        assert_eq!(janela(&m.pausar(3, k + 2_000)), vec![fechou(3, k, MotivoFim::SaiuDaJanela)]);
        assert_eq!(m.trava_janela(3), Some(&programa("blender")));
        assert_eq!(m.trava_janela(4), None);
        assert_eq!(janela(&m.amostra(&em(k + S5, "krita"))), vec![abriu(4, k)]);
        assert_eq!(m.contando_janela(4), Some(&programa("krita")));
    }

    #[test]
    fn play_solta_a_trava() {
        let mut m = contando_blender();
        m.pausar(3, hs(9, 10, 2));
        assert_eq!(seguidas(&mut m, hs(9, 10, 5), h(9, 11), blender), vec![]);
        m.play(3, hs(9, 11, 2));
        assert_eq!(m.trava_janela(3), None);
        let volta = hs(9, 11, 5);
        assert_eq!(seguidas(&mut m, volta, volta + S5, blender), vec![abriu(3, volta)]);
        assert_eq!(abertos(&m), [(Some(3), Origem::Manual), (Some(3), Origem::Janela)]);
    }

    #[test]
    fn pausar_tudo_trava() {
        let t = hs(9, 10, 2);
        let mut m = contando_blender();
        assert_eq!(janela(&m.pausar_tudo(t)), vec![fechou(3, t, MotivoFim::Pausa)]);
        assert_eq!(m.trava_janela(3), Some(&programa("blender")));
        assert_eq!(seguidas(&mut m, hs(9, 10, 5), h(9, 11), blender), vec![]);
        // o "Pausar tudo" do espaço também
        let mut m = contando_blender();
        assert_eq!(janela(&m.pausar_timers(&[3], t)), vec![fechou(3, t, MotivoFim::Pausa)]);
        assert_eq!(seguidas(&mut m, hs(9, 10, 5), h(9, 11), blender), vec![]);
        // e a troca que esperava para começar a contar
        let mut m = motor();
        m.amostra(&blender(h(9, 0)));
        m.pausar_tudo(h(9, 0) + 2_000);
        assert_eq!(m.trava_janela(3), Some(&programa("blender")));
        assert_eq!(seguidas(&mut m, h(9, 0) + S5, h(9, 1), blender), vec![]);
    }

    #[test]
    fn encerrar_deixa_inerte_ate_play_ou_virada() {
        let t = hs(9, 10, 2);
        // seguindo no blender até a virada do dia: conta de novo no dia seguinte
        let mut m = contando_blender();
        assert_eq!(janela(&m.encerrar(3, t)), vec![fechou(3, t, MotivoFim::Pausa)]);
        assert_eq!(seguidas(&mut m, hs(9, 10, 5), h(9, 12), blender), vec![]);
        assert_eq!(seguidas(&mut m, h(23, 59), amanha(0, 0) - S5, blender), vec![]);
        let meia_noite = amanha(0, 0);
        assert_eq!(seguidas(&mut m, meia_noite, meia_noite + 2 * S5, blender), vec![abriu(3, meia_noite + S5)]);
        assert!(!m.encerrado(Some(3)));
        // nem saindo e voltando: o ■ não é o ⏸
        let mut m = contando_blender();
        m.encerrar(3, t);
        assert_eq!(seguidas(&mut m, hs(9, 10, 5), hs(9, 10, 10), explorer), vec![]);
        assert_eq!(seguidas(&mut m, hs(9, 10, 15), h(9, 11), blender), vec![]);
        // o ▶ também solta
        m.play(3, hs(9, 11, 2));
        let volta = hs(9, 11, 5);
        assert_eq!(seguidas(&mut m, volta, volta + S5, blender), vec![abriu(3, volta)]);
    }

    #[test]
    fn desfazer_encerrar_devolve_o_trecho_da_janela() {
        let t = hs(9, 10, 2);
        let mut m = contando_blender();
        m.encerrar(3, t);
        // o "Desfazer" é clicado no Chronn
        assert_eq!(seguidas(&mut m, hs(9, 10, 5), hs(9, 10, 10), chronn), vec![]);
        assert_eq!(janela(&m.desfazer_encerrar(3, hs(9, 10, 12))), vec![abriu(3, t)]);
        assert_eq!(m.trava_janela(3), None);
        assert_eq!(m.contando_janela(3), Some(&programa("blender")));
        // de volta ao blender, segue o mesmo trecho
        assert_eq!(seguidas(&mut m, hs(9, 10, 15), h(9, 11), blender), vec![]);
        assert_eq!(m.abertos.iter().map(|x| (x.origem, x.inicio)).collect::<Vec<_>>(), [(Origem::Janela, t)]);
        // pausado antes do ■: o "Desfazer" devolve a trava do ⏸, sem reabrir
        let mut m = contando_blender();
        m.pausar(3, t);
        m.encerrar(3, t + 1_000);
        assert_eq!(janela(&m.desfazer_encerrar(3, t + 2_000)), vec![]);
        assert_eq!(m.trava_janela(3), Some(&programa("blender")));
    }

    #[test]
    fn timer_escondido_regra_inerte() {
        let mut m = motor();
        m.escondidos = [3].into();
        assert_eq!(seguidas(&mut m, h(9, 0), h(9, 1), blender), vec![]);
        // a regra de site de um timer escondido cai para a de programa de um timer à vista
        let mut m = motor();
        m.definir_regras_janela(vec![regra(1, TipoJanela::Programa, "msedge", 1), regra(2, TipoJanela::Site, "youtube.com", 2)]);
        m.escondidos = [2].into();
        let youtube = |t| no_site(t, "msedge", "youtube.com");
        assert_eq!(seguidas(&mut m, h(9, 0), h(9, 0) + S5, youtube), vec![abriu(1, h(9, 0))]);
        // escondido contando: fecha na hora (o `esconder`, sem a trava do ⏸) e nada volta
        let mut m = contando_blender();
        let t = hs(9, 10, 2);
        assert_eq!(janela(&m.esconder([3].into(), t)), vec![fechou(3, t, MotivoFim::Pausa)]);
        assert_eq!(seguidas(&mut m, hs(9, 10, 5), h(9, 11), blender), vec![]);
        assert_eq!(m.trava_janela(3), None);
        // e, sem o `esconder`, a amostra seguinte fecha na hora
        let mut m = contando_blender();
        m.escondidos = [3].into();
        let a = hs(9, 10, 5);
        assert_eq!(janela(&m.amostra(&blender(a))), vec![fechou(3, a, MotivoFim::Desligada)]);
    }

    #[test]
    fn regra_tirada_fecha_na_hora() {
        let a = hs(9, 10, 5);
        let mut m = contando_blender();
        m.definir_regras_janela(vec![]);
        assert_eq!(janela(&m.amostra(&blender(a))), vec![fechou(3, a, MotivoFim::Desligada)]);
        assert_eq!(seguidas(&mut m, a + S5, h(9, 11), blender), vec![]);
        // tirada com o foco no Chronn (o editar, os Ajustes): fecha na hora também
        let mut m = contando_blender();
        m.amostra(&chronn(a));
        m.definir_regras_janela(vec![]);
        assert_eq!(janela(&m.amostra(&chronn(a + S5))), vec![fechou(3, a + S5, MotivoFim::Desligada)]);
        // passada para outro timer: fecha no 3 e abre no 4 no mesmo instante
        let mut m = contando_blender();
        m.definir_regras_janela(vec![regra(1, TipoJanela::Programa, "blender", 4)]);
        assert_eq!(seguidas(&mut m, a, a + S5, blender), vec![fechou(3, a, MotivoFim::Desligada), abriu(4, a)]);
    }

    #[test]
    fn buraco_fecha_na_amostra_anterior() {
        let mut m = contando_blender();
        assert_eq!(janela(&m.amostra(&blender(h(9, 20)))), vec![fechou(3, h(9, 10), MotivoFim::SemUso)]);
        assert_eq!(janela(&m.amostra(&blender(h(9, 20) + S5))), vec![abriu(3, h(9, 20))]);
    }

    #[test]
    fn corte_do_dia_divide_o_trecho() {
        let mut m = motor();
        let corte = amanha(0, 0);
        let v = seguidas(&mut m, h(23, 59), corte + 2 * S5, blender);
        assert_eq!(v, vec![abriu(3, h(23, 59)), fechou(3, corte, MotivoFim::CorteDoDia), abriu(3, corte)]);
        assert_eq!(m.contando_janela(3), Some(&programa("blender")));
    }

    /// O PC dormiu antes da virada e um tique (ou um evento) vem antes da primeira amostra: a
    /// janela acaba na última amostra, como a leitura, e não conta o sono até o corte.
    #[test]
    fn sono_antes_da_virada_fecha_na_ultima_amostra() {
        let mut m = motor();
        assert_eq!(seguidas(&mut m, h(23, 50), h(23, 50) + S5, blender), vec![abriu(3, h(23, 50))]);
        assert_eq!(janela(&m.tique(amanha(0, 30))), vec![fechou(3, h(23, 50) + S5, MotivoFim::SemUso)]);
        assert_eq!(m.contando_janela(3), None);
    }

    /// O relógio que volta para trás (spec 007): o trecho do relógio adiantado acaba no maior
    /// instante visto, como a leitura; a espera e o tempo no Chronn recomeçam no relógio certo.
    #[test]
    fn relogio_que_volta_fecha_a_janela_do_relogio_adiantado() {
        let mut m = motor();
        assert_eq!(seguidas(&mut m, h(10, 0), h(10, 5), blender), vec![abriu(3, h(10, 0))]);
        assert_eq!(janela(&m.relogio(h(9, 0))), vec![fechou(3, h(10, 5), MotivoFim::SemUso)]);
        assert_eq!(seguidas(&mut m, h(9, 0), h(9, 0) + S5, blender), vec![abriu(3, h(9, 0))]);
        // contando desde antes da volta, o Chronn em foco desde depois dela: no relógio certo, o
        // Chronn conta desde a amostra seguinte (fecha passados 2 min dela)
        let mut m = motor();
        assert_eq!(seguidas(&mut m, h(9, 10), h(9, 15), blender), vec![abriu(3, h(9, 10))]);
        assert_eq!(seguidas(&mut m, hs(9, 15, 5), h(9, 16), chronn), vec![]);
        let agora = hs(9, 10, 30);
        assert_eq!(janela(&m.relogio(agora)), vec![]);
        let v = seguidas(&mut m, agora + S5, agora + 3 * MIN, chronn);
        assert_eq!(v, vec![fechou(3, agora + S5, MotivoFim::SaiuDaJanela)]);
    }

    #[test]
    fn reabrir_o_app_fecha_o_trecho_da_janela() {
        let aberto = TrechoAberto { timer_id: Some(3), sessao_id: None, origem: Origem::Janela, inicio: h(9, 0), atividade_id: ATIVIDADE_TRABALHO };
        // na retomada (reinício) e fora dela: fecha no último tique, sem pergunta e sem seguir aberto
        // (a saída esperando confirmação gravada é a da leitura)
        for agora in [hs(9, 31, 0), h(12, 0)] {
            let mut m = motor();
            let v = m.ao_reabrir(vec![aberto.clone()], h(9, 30), Some(h(9, 20)), agora);
            assert_eq!(v, vec![fechou(3, h(9, 30), MotivoFim::AppFechado)]);
            assert!(m.abertos.is_empty());
            assert!(m.perguntas.is_empty());
        }
        // aberto de antes da virada: cada dia com o seu pedaço
        let mut m = motor();
        let ontem = TrechoAberto { inicio: h(23, 50), ..aberto };
        let v = m.ao_reabrir(vec![ontem], amanha(0, 10), None, amanha(0, 11));
        assert_eq!(
            v,
            vec![fechou(3, amanha(0, 0), MotivoFim::CorteDoDia), abriu(3, amanha(0, 0)), fechou(3, amanha(0, 10), MotivoFim::AppFechado)]
        );
    }

    // A pergunta do programa novo, a linha "agora" e os sites recentes (Task 3).

    /// O motor sem regra de janela nenhuma (o `blender` sem regra).
    fn sem_regras() -> Motor {
        let mut m = motor();
        m.definir_regras_janela(vec![]);
        m
    }
    fn site(valor: &str) -> ChaveJanela { ChaveJanela { tipo: TipoJanela::Site, valor: valor.into() } }
    fn novo(chave: ChaveJanela, nome: &str, navegador: Option<&str>, desde: Ms) -> Pergunta {
        let processo = if chave.tipo == TipoJanela::Site { "msedge".into() } else { chave.valor.clone() };
        Pergunta::ProgramaNovo { chave, nome: nome.into(), navegador: navegador.map(str::to_string), processo, desde }
    }
    /// As perguntas do programa novo nas mudanças.
    fn perguntas(v: &[Mudanca]) -> Vec<Pergunta> {
        v.iter()
            .filter_map(|m| match m {
                Mudanca::Pergunta(_, p @ Pergunta::ProgramaNovo { .. }) => Some(p.clone()),
                _ => None,
            })
            .collect()
    }
    /// Amostras a cada 5 s, de `de` a `ate` (inclusive): todas as mudanças.
    fn tudo(m: &mut Motor, de: Ms, ate: Ms, a: impl Fn(Ms) -> Amostra) -> Vec<Mudanca> {
        let mut v = vec![];
        let mut t = de;
        while t <= ate {
            v.extend(m.amostra(&a(t)));
            t += S5;
        }
        v
    }
    /// O id da pergunta do programa novo à vista.
    fn id_da_pergunta(m: &Motor) -> u64 {
        m.perguntas.iter().find(|(_, p)| matches!(p, Pergunta::ProgramaNovo { .. })).expect("a pergunta").0
    }
    /// O app do Claude em foco, com uma conversa que não é de sessão nenhuma (reconhecida como
    /// desconhecida: nada é lido).
    fn no_app(t: Ms) -> Amostra { Amostra { conversa: Conversa::App(Some("Outra conversa".into())), janela: Some(7), ..em(t, "claude") } }
    fn anonima(t: Ms) -> Amostra {
        let mut a = no_site(t, "msedge", "exemplo.com");
        a.foco.as_mut().unwrap().anonima = true;
        a
    }

    #[test]
    fn pergunta_depois_do_tempo() {
        let mut m = sem_regras();
        assert_eq!(m.cfg.perguntar_programa_ms, 60_000);
        assert_eq!(perguntas(&tudo(&mut m, h(9, 0), hs(9, 0, 55), blender)), vec![]);
        assert_eq!(perguntas(&m.amostra(&blender(h(9, 1)))), vec![novo(programa("blender"), "Blender", None, h(9, 0))]);
        // uma vez só: seguindo no blender, nenhuma outra
        assert_eq!(perguntas(&tudo(&mut m, hs(9, 1, 5), h(9, 5), blender)), vec![]);
        assert_eq!(m.perguntas.len(), 1);
        // o Chronn em foco não muda o uso: 30 s no blender, 40 s no dock, e a volta pergunta
        let mut m = sem_regras();
        tudo(&mut m, h(9, 0), hs(9, 0, 30), blender);
        assert_eq!(perguntas(&tudo(&mut m, hs(9, 0, 35), hs(9, 1, 10), chronn)), vec![]);
        assert_eq!(perguntas(&m.amostra(&blender(hs(9, 1, 15)))), vec![novo(programa("blender"), "Blender", None, h(9, 0))]);
        // sem uso por mais de `uso_ms`, o uso seguido recomeça
        let mut m = sem_regras();
        tudo(&mut m, h(9, 0), hs(9, 0, 50), blender);
        m.amostra(&Amostra { ocioso_ms: 200_000, ..blender(hs(9, 0, 55)) });
        assert_eq!(perguntas(&tudo(&mut m, h(9, 1), hs(9, 1, 55), blender)), vec![]);
        assert_eq!(perguntas(&m.amostra(&blender(h(9, 2)))), vec![novo(programa("blender"), "Blender", None, h(9, 1))]);
    }

    /// O uso seguido acaba no buraco entre amostras (o PC dormiu) e no relógio que volta: a
    /// pergunta (e o "Escolher o timer…", que conta desde o início do uso) nunca pega o sono nem o
    /// relógio adiantado.
    #[test]
    fn o_uso_acaba_no_buraco_e_no_relogio_que_volta() {
        let mut m = sem_regras();
        tudo(&mut m, h(9, 0), hs(9, 0, 50), blender);
        assert_eq!(perguntas(&tudo(&mut m, h(9, 10), hs(9, 10, 55), blender)), vec![]);
        assert_eq!(perguntas(&m.amostra(&blender(h(9, 11)))), vec![novo(programa("blender"), "Blender", None, h(9, 10))]);
        let mut m = sem_regras();
        tudo(&mut m, h(10, 0), hs(10, 0, 50), blender);
        m.relogio(h(9, 0));
        let volta = h(9, 0) + S5;
        assert_eq!(perguntas(&tudo(&mut m, volta, volta + 55_000, blender)), vec![]);
        assert_eq!(perguntas(&m.amostra(&blender(volta + 60_000))), vec![novo(programa("blender"), "Blender", None, volta)]);
    }

    #[test]
    fn site_novo_diz_o_navegador() {
        let mut m = sem_regras();
        let edge = |t| {
            let mut a = no_site(t, "msedge", "youtube.com");
            a.foco.as_mut().unwrap().nome = "Microsoft Edge".into();
            a
        };
        let v = tudo(&mut m, h(9, 0), h(9, 1), edge);
        assert_eq!(perguntas(&v), vec![novo(site("youtube.com"), "youtube.com", Some("Microsoft Edge"), h(9, 0))]);
    }

    /// Uma por vez, sem fila: o que foi usado com a pergunta à vista só pergunta depois de usado de
    /// novo pelo tempo escolhido.
    #[test]
    fn uma_pergunta_por_vez() {
        let mut m = sem_regras();
        let krita = |t| em(t, "krita");
        assert_eq!(perguntas(&tudo(&mut m, h(9, 0), h(9, 1), blender)).len(), 1);
        assert_eq!(perguntas(&tudo(&mut m, hs(9, 1, 5), hs(9, 3, 5), krita)), vec![]);
        let resposta = hs(9, 3, 7);
        m.responder(id_da_pergunta(&m), Resposta::AgoraNao, resposta);
        assert_eq!(perguntas(&tudo(&mut m, hs(9, 3, 10), hs(9, 4, 5), krita)), vec![]);
        assert_eq!(perguntas(&m.amostra(&krita(hs(9, 4, 10)))), vec![novo(programa("krita"), "Krita", None, resposta)]);
    }

    #[test]
    fn sem_pergunta_com_play() {
        // o ▶ e o 👥 de qualquer timer
        let plays: [fn(&mut Motor, Ms) -> Vec<Mudanca>; 2] = [|m, t| m.play(1, t), |m, t| m.play_atividade(1, ATIVIDADE_REUNIAO, t)];
        for play in plays {
            let mut m = sem_regras();
            play(&mut m, h(8, 59));
            assert_eq!(perguntas(&tudo(&mut m, h(9, 0), h(9, 5), blender)), vec![]);
            // parado, o uso seguido recomeça na amostra seguinte e pergunta 60 s depois: o "Escolher
            // o timer…" nunca conta junto com o ▶
            m.pausar(1, hs(9, 5, 2));
            assert_eq!(perguntas(&tudo(&mut m, hs(9, 5, 5), h(9, 6), blender)), vec![]);
            assert_eq!(perguntas(&m.amostra(&blender(hs(9, 6, 5)))), vec![novo(programa("blender"), "Blender", None, hs(9, 5, 5))]);
        }
    }

    /// A leitura do Claude (e a conversa reconhecida) recomeça o uso seguido a cada amostra: depois
    /// dela, a pergunta só vem 60 s depois, e o "Escolher o timer…" não conta de novo o tempo dela.
    #[test]
    fn a_leitura_recomeca_o_uso() {
        // a conversa de B (timer 2) lida no VS Code, sem regra, das 9:00 às 9:10; depois, outro arquivo
        let mut m = com_b();
        m.definir_regras_janela(vec![]);
        let mut v = tudo(&mut m, h(9, 0), h(9, 10), lendo_no_code);
        v.extend(tudo(&mut m, hs(9, 10, 5), hs(9, 11, 5), editando));
        assert!(v.contains(&fechou_l(2, "B", hs(9, 10, 5), MotivoFim::OutraSessao)));
        assert_eq!(m.lendo_agora(), None);
        assert_eq!(perguntas(&v), vec![]);
        let v = m.amostra(&editando(hs(9, 11, 10)));
        assert_eq!(perguntas(&v), vec![novo(programa("code"), "Code", None, hs(9, 10, 10))]);
        // "Escolher o timer…" Cliente A (timer 1): conta desde o fim da leitura, nunca de 9:00
        m.definir_regras_janela(vec![regra(1, TipoJanela::Programa, "code", 1)]);
        let id = id_da_pergunta(&m);
        let v = m.responder(id, Resposta::LigarA { timer_id: 1, criar_regra: false }, hs(9, 11, 12));
        assert_eq!(janela(&v), vec![abriu(1, hs(9, 10, 10))]);
        // a leitura pela janela debaixo do mouse, com o foco num programa sem regra: o mesmo
        let mut m = com_b();
        m.definir_regras_janela(vec![]);
        let mouse = |t| Amostra { em_foco: false, foco: blender(t).foco, ..lendo_no_code(t) };
        tudo(&mut m, h(9, 0), h(9, 5), mouse);
        assert_eq!(m.lendo_agora(), Some("B"));
        assert_eq!(perguntas(&tudo(&mut m, hs(9, 5, 5), h(9, 6), blender)), vec![]);
        assert_eq!(m.lendo_agora(), None);
    }

    /// O Chronn em foco segura o uso seguido só por até `NEUTRA_MAX_MS`, como a contagem.
    #[test]
    fn o_chronn_segura_o_uso_ate_2_min() {
        // 30 s no blender, 3 min no dock e a volta: o uso recomeça na volta
        let mut m = sem_regras();
        tudo(&mut m, h(9, 0), hs(9, 0, 30), blender);
        tudo(&mut m, hs(9, 0, 35), hs(9, 3, 35), chronn);
        assert_eq!(perguntas(&tudo(&mut m, hs(9, 3, 40), hs(9, 4, 35), blender)), vec![]);
        assert_eq!(perguntas(&m.amostra(&blender(hs(9, 4, 40)))), vec![novo(programa("blender"), "Blender", None, hs(9, 3, 40))]);
        // até 2 min no dock, o uso segue (pergunta logo na volta, desde 9:00)
        let mut m = sem_regras();
        tudo(&mut m, h(9, 0), hs(9, 0, 30), blender);
        tudo(&mut m, hs(9, 0, 35), hs(9, 2, 30), chronn);
        assert_eq!(perguntas(&m.amostra(&blender(hs(9, 2, 35)))), vec![novo(programa("blender"), "Blender", None, h(9, 0))]);
    }

    /// A pergunta à vista se resolve sozinha na amostra seguinte quando a chave dela passa a ter
    /// uma regra por outro caminho (o "Ligar" da linha "agora", os Ajustes) ou vai para o "Nunca
    /// contar".
    #[test]
    fn a_pergunta_se_resolve_com_regra_ou_nunca_contar() {
        let com_pergunta = || {
            let mut m = sem_regras();
            tudo(&mut m, h(9, 0), h(9, 1), blender);
            let id = id_da_pergunta(&m);
            (m, id)
        };
        // a regra do blender (de qualquer timer, também de um escondido)
        let (mut m, id) = com_pergunta();
        m.escondidos = [3].into();
        m.definir_regras_janela(vec![regra(1, TipoJanela::Programa, "blender", 3)]);
        assert!(m.amostra(&explorer(hs(9, 1, 5))).contains(&Mudanca::PerguntaResolvida(id)));
        assert!(m.perguntas.is_empty());
        // o blender no "Nunca contar"
        let (mut m, id) = com_pergunta();
        m.cfg.programas_ignorados = vec!["blender".into()];
        assert!(m.amostra(&blender(hs(9, 1, 5))).contains(&Mudanca::PerguntaResolvida(id)));
        assert!(m.perguntas.is_empty());
        // o site: a regra de site que casa (de um domínio acima) e o site no "Nunca contar"
        let curso = |t| no_site(t, "msedge", "curso.exemplo.com");
        for resolver in [
            (|m: &mut Motor| m.definir_regras_janela(vec![regra(1, TipoJanela::Site, "exemplo.com", 3)])) as fn(&mut Motor),
            |m: &mut Motor| m.cfg.sites_ignorados = vec!["exemplo.com".into()],
        ] {
            let mut m = sem_regras();
            tudo(&mut m, h(9, 0), h(9, 1), curso);
            let id = id_da_pergunta(&m);
            resolver(&mut m);
            assert!(m.amostra(&curso(hs(9, 1, 5))).contains(&Mudanca::PerguntaResolvida(id)));
        }
        // outra regra ou outro programa no "Nunca contar": a pergunta fica
        let (mut m, _) = com_pergunta();
        m.definir_regras_janela(vec![regra(1, TipoJanela::Programa, "krita", 3)]);
        m.cfg.programas_ignorados = vec!["explorer".into()];
        tudo(&mut m, hs(9, 1, 5), hs(9, 1, 30), blender);
        assert_eq!(m.perguntas.len(), 1);
    }

    #[test]
    fn sem_pergunta_em_tela_cheia() {
        let mut m = sem_regras();
        let cheia = |t| {
            let mut a = blender(t);
            a.foco.as_mut().unwrap().tela_cheia = true;
            a
        };
        assert_eq!(perguntas(&tudo(&mut m, h(9, 0), h(9, 5), cheia)), vec![]);
        // a tela cheia não muda o uso seguido: fora dela, pergunta
        assert_eq!(perguntas(&m.amostra(&blender(hs(9, 5, 5)))).len(), 1);
    }

    #[test]
    fn sem_pergunta_com_conversa_do_claude() {
        // o app do Claude com uma conversa reconhecida (desconhecida: nada é lido)
        let mut m = sem_regras();
        assert_eq!(perguntas(&tudo(&mut m, h(9, 0), h(9, 5), no_app)), vec![]);
        assert_eq!(m.lendo_agora(), None);
        // a janela do terminal ligada a uma sessão que trabalha nela (rodada 28)
        let terminal = |t| Amostra { janela: Some(7), ..em(t, "windowsterminal") };
        let mut m = sem_regras();
        m.evento(&ev("UserPromptSubmit", "B", h(9, 0)));
        assert_eq!(perguntas(&tudo(&mut m, hs(9, 0, 3), h(9, 5), terminal)), vec![]);
        assert_eq!(m.janelas.ligadas.len(), 1);
        // a mesma janela sem a ligação, e o VS Code editando: programas como os outros
        let mut m = sem_regras();
        assert_eq!(perguntas(&tudo(&mut m, hs(9, 0, 3), h(9, 5), terminal)).len(), 1);
        let mut m = sem_regras();
        assert_eq!(perguntas(&tudo(&mut m, h(9, 0), h(9, 5), editando)).len(), 1);
    }

    #[test]
    fn sem_pergunta_com_regra_anonima_nunca_conta_ou_leitura() {
        // a regra de um timer escondido casa: nada pergunta (a regra fica inerte)
        let mut m = motor();
        m.escondidos = [3].into();
        assert_eq!(perguntas(&tudo(&mut m, h(9, 0), h(9, 5), blender)), vec![]);
        // a janela anônima e o "nunca conta"
        let mut m = sem_regras();
        assert_eq!(perguntas(&tudo(&mut m, h(9, 0), h(9, 5), anonima)), vec![]);
        let mut m = sem_regras();
        m.cfg.programas_ignorados = vec!["blender".into()];
        assert_eq!(perguntas(&tudo(&mut m, h(9, 0), h(9, 5), blender)), vec![]);
        // a leitura aberta (a conversa de B no VS Code)
        let mut m = com_b();
        m.definir_regras_janela(vec![]);
        assert_eq!(perguntas(&tudo(&mut m, h(9, 0), h(9, 5), lendo_no_code)), vec![]);
        assert_eq!(m.lendo_agora(), Some("B"));
    }

    #[test]
    fn nunca_perguntar_com_zero() {
        let mut m = sem_regras();
        m.cfg.perguntar_programa_ms = 0;
        assert_eq!(perguntas(&tudo(&mut m, h(9, 0), h(9, 10), blender)), vec![]);
    }

    /// 24/12: cada programa pergunta uma vez só, seja qual for a resposta, também noutro dia.
    #[test]
    fn cada_programa_pergunta_uma_vez_so() {
        let mut m = sem_regras();
        assert_eq!(perguntas(&tudo(&mut m, h(9, 0), h(9, 1), blender)).len(), 1);
        let id = id_da_pergunta(&m);
        let v = m.responder(id, Resposta::AgoraNao, hs(9, 1, 2));
        assert_eq!(v, vec![Mudanca::ProgramaPerguntado("blender".into()), Mudanca::PerguntaResolvida(id)]);
        // mais uso no mesmo dia, seguido ou depois de uma pausa: não pergunta
        assert_eq!(perguntas(&tudo(&mut m, hs(9, 1, 5), h(9, 10), blender)), vec![]);
        assert_eq!(perguntas(&tudo(&mut m, h(14, 0), h(14, 5), blender)), vec![]);
        // outro programa ainda pergunta
        let krita = tudo(&mut m, hs(14, 5, 5), hs(14, 6, 10), |t| em(t, "krita"));
        assert_eq!(perguntas(&krita), vec![novo(programa("krita"), "Krita", None, hs(14, 5, 5))]);
        m.responder(id_da_pergunta(&m), Resposta::AgoraNao, hs(14, 6, 12));
        // depois da virada também não
        assert_eq!(perguntas(&tudo(&mut m, amanha(9, 0), amanha(9, 10), blender)), vec![]);
        // a linha "agora" segue mostrando o que não conta
        assert_eq!(m.agora_do_foco(), Some((programa("blender"), "Blender".to_string())));
    }

    /// O navegador é um programa só: depois da pergunta do primeiro site, nenhum outro site
    /// pergunta (respondida aqui, ou resolvida pelo "Ligar" da linha "agora").
    #[test]
    fn o_navegador_pergunta_uma_vez_so() {
        let curso = |t| no_site(t, "msedge", "curso.exemplo.com");
        let outro = |t| no_site(t, "msedge", "outro.exemplo.com");
        let mut m = sem_regras();
        assert_eq!(perguntas(&tudo(&mut m, h(9, 0), h(9, 1), curso)).len(), 1);
        let v = m.responder(id_da_pergunta(&m), Resposta::AgoraNao, hs(9, 1, 2));
        assert!(v.contains(&Mudanca::ProgramaPerguntado("msedge".into())), "o navegador, nunca o site");
        assert_eq!(perguntas(&tudo(&mut m, hs(9, 1, 5), h(9, 5), outro)), vec![]);
        assert_eq!(m.agora_do_foco(), Some((site("outro.exemplo.com"), "outro.exemplo.com".to_string())));
        // pelo "Ligar" da linha
        let mut m = sem_regras();
        tudo(&mut m, h(9, 0), h(9, 1), curso);
        m.definir_regras_janela(vec![regra(1, TipoJanela::Site, "curso.exemplo.com", 3)]);
        assert!(m.amostra(&curso(hs(9, 1, 5))).contains(&Mudanca::ProgramaPerguntado("msedge".into())));
        assert_eq!(perguntas(&tudo(&mut m, hs(9, 1, 10), h(9, 5), outro)), vec![]);
    }

    /// 24/12: o Edge sem o site (a nova guia, a barra que não foi lida) não pergunta "Microsoft
    /// Edge", nem gasta a pergunta do navegador; o navegador que não lê o site pergunta como um
    /// programa.
    #[test]
    fn o_navegador_sem_o_site_nao_pergunta() {
        let mut m = sem_regras();
        assert_eq!(perguntas(&tudo(&mut m, h(9, 0), h(9, 5), |t| em(t, "msedge"))), vec![]);
        assert!(m.cfg.programas_perguntados.is_empty());
        let v = tudo(&mut m, hs(9, 5, 5), hs(9, 6, 10), |t| no_site(t, "msedge", "exemplo.com"));
        assert_eq!(perguntas(&v).len(), 1);
        let mut m = sem_regras();
        assert_eq!(perguntas(&tudo(&mut m, h(9, 0), h(9, 1), |t| em(t, "chrome"))).len(), 1);
    }

    #[test]
    fn ligar_conta_desde_o_inicio_do_uso() {
        let ligar = Resposta::LigarA { timer_id: 3, criar_regra: false };
        let regra_do_blender = || vec![regra(1, TipoJanela::Programa, "blender", 3)];
        // respondida ainda no blender: conta desde o início do uso (o minuto de espera conta)
        let mut m = sem_regras();
        assert_eq!(perguntas(&tudo(&mut m, h(9, 0), h(9, 2), blender)), vec![novo(programa("blender"), "Blender", None, h(9, 0))]);
        // o app grava a regra antes de responder
        m.definir_regras_janela(regra_do_blender());
        let id = id_da_pergunta(&m);
        let v = m.responder(id, ligar.clone(), h(9, 2));
        assert_eq!(janela(&v), vec![abriu(3, h(9, 0))]);
        assert!(v.contains(&Mudanca::PerguntaResolvida(id)));
        assert_eq!(m.contando_janela(3), Some(&programa("blender")));
        assert_eq!(seguidas(&mut m, hs(9, 2, 5), h(9, 5), blender), vec![], "o mesmo trecho segue");
        // respondida no dock (o Chronn em foco): o mesmo, e de volta ao blender segue o trecho
        let mut m = sem_regras();
        tudo(&mut m, h(9, 0), hs(9, 1, 30), blender);
        tudo(&mut m, hs(9, 1, 35), hs(9, 1, 55), chronn);
        m.definir_regras_janela(regra_do_blender());
        assert_eq!(janela(&m.responder(id_da_pergunta(&m), ligar.clone(), h(9, 2))), vec![abriu(3, h(9, 0))]);
        assert_eq!(seguidas(&mut m, hs(9, 2, 5), hs(9, 2, 30), chronn), vec![]);
        assert_eq!(seguidas(&mut m, hs(9, 2, 35), h(9, 5), blender), vec![]);
        // respondida já no explorer: nada abre; a próxima amostra com o blender em foco abre
        let mut m = sem_regras();
        tudo(&mut m, h(9, 0), h(9, 1), blender);
        tudo(&mut m, hs(9, 1, 5), hs(9, 1, 55), explorer);
        m.definir_regras_janela(regra_do_blender());
        assert_eq!(janela(&m.responder(id_da_pergunta(&m), ligar, h(9, 2))), vec![]);
        assert!(m.perguntas.is_empty());
        let volta = hs(9, 2, 5);
        assert_eq!(seguidas(&mut m, volta, volta + S5, blender), vec![abriu(3, volta)]);
    }

    /// N21: a regra tirada com o programa em uso. A pergunta conta desde ali, e o "Escolher o
    /// timer…" não conta de novo a hora que já foi para o timer da regra.
    #[test]
    fn n21_tirar_a_regra_e_responder_nao_conta_a_mesma_hora_duas_vezes() {
        let mut m = motor();
        let mut v = seguidas(&mut m, h(9, 0), h(10, 0), blender);
        m.definir_regras_janela(vec![]);
        let espera = m.cfg.perguntar_programa_ms;
        assert!(espera > 0);
        let mut t = h(10, 0) + S5;
        while !m.perguntas.iter().any(|(_, p)| matches!(p, Pergunta::ProgramaNovo { .. })) {
            assert!(t < h(11, 0), "a pergunta vem");
            v.extend(janela(&m.amostra(&blender(t))));
            t += S5;
        }
        m.definir_regras_janela(vec![regra(2, TipoJanela::Programa, "blender", 1)]);
        let id = m.perguntas[0].0;
        v.extend(janela(&m.responder(id, Resposta::LigarA { timer_id: 1, criar_regra: false }, t)));
        let fim = h(10, 0) + S5;
        assert_eq!(v, vec![abriu(3, h(9, 0)), fechou(3, fim, MotivoFim::Desligada), abriu(1, fim)]);
    }

    /// N21 (revisão): o tempo depois do ⏸, com a regra ainda lá, também não vai para o timer novo.
    #[test]
    fn n21_o_tempo_pausado_nao_vai_para_o_timer_novo() {
        let mut m = contando_blender();
        m.pausar(3, hs(9, 10, 2));
        assert_eq!(seguidas(&mut m, hs(9, 10, 5), h(10, 0), blender), vec![], "pausado até sair");
        m.definir_regras_janela(vec![]);
        let mut t = h(10, 0) + S5;
        while !m.perguntas.iter().any(|(_, p)| matches!(p, Pergunta::ProgramaNovo { .. })) {
            assert!(t < h(11, 0), "a pergunta vem");
            m.amostra(&blender(t));
            t += S5;
        }
        m.definir_regras_janela(vec![regra(2, TipoJanela::Programa, "blender", 1)]);
        let id = m.perguntas[0].0;
        let v = janela(&m.responder(id, Resposta::LigarA { timer_id: 1, criar_regra: false }, t));
        assert_eq!(v, vec![abriu(1, h(10, 0))]);
    }

    /// O `LigarA` só abre o trecho com a regra valendo: o timer encerrado (■) fica inerte, e com a
    /// leitura aberta a leitura vence.
    #[test]
    fn ligar_so_abre_se_o_timer_pode_contar() {
        let ligar = Resposta::LigarA { timer_id: 3, criar_regra: false };
        let mut m = sem_regras();
        tudo(&mut m, h(9, 0), h(9, 1), blender);
        m.encerrar(3, hs(9, 1, 2));
        m.definir_regras_janela(vec![regra(1, TipoJanela::Programa, "blender", 3)]);
        assert_eq!(janela(&m.responder(id_da_pergunta(&m), ligar.clone(), hs(9, 1, 4))), vec![]);
        assert!(m.perguntas.is_empty());
        // a regra não foi gravada (o app falhou): nada abre
        let mut m = sem_regras();
        tudo(&mut m, h(9, 0), h(9, 1), blender);
        assert_eq!(janela(&m.responder(id_da_pergunta(&m), ligar, hs(9, 1, 4))), vec![]);
    }

    #[test]
    fn ligar_nunca_antes_do_dia() {
        let mut m = sem_regras();
        let desde = hs(23, 59, 30);
        let v = tudo(&mut m, desde, amanha(0, 0) + 30_000, blender);
        assert_eq!(perguntas(&v), vec![novo(programa("blender"), "Blender", None, desde)]);
        m.definir_regras_janela(vec![regra(1, TipoJanela::Programa, "blender", 3)]);
        let v = m.responder(id_da_pergunta(&m), Resposta::LigarA { timer_id: 3, criar_regra: false }, amanha(0, 0) + 32_000);
        assert_eq!(janela(&v), vec![abriu(3, amanha(0, 0))]);
    }

    #[test]
    fn nao_contar_so_resolve() {
        let mut m = sem_regras();
        tudo(&mut m, h(9, 0), h(9, 1), blender);
        let id = id_da_pergunta(&m);
        // o app põe o blender no "Nunca contar" antes de responder
        m.cfg.programas_ignorados = vec!["blender".into()];
        let v = m.responder(id, Resposta::NaoContar, hs(9, 1, 2));
        assert_eq!(v, vec![Mudanca::ProgramaPerguntado("blender".into()), Mudanca::PerguntaResolvida(id)]);
        assert_eq!(perguntas(&tudo(&mut m, hs(9, 1, 5), h(9, 5), blender)), vec![]);
        assert!(m.abertos.is_empty());
    }

    /// A pergunta fica até ser respondida: o ⏸, o ▶ e o "Pausar tudo" não a tiram, nem sair do
    /// programa.
    #[test]
    fn a_pergunta_fica_ate_ser_respondida() {
        let mut m = sem_regras();
        tudo(&mut m, h(9, 0), h(9, 1), blender);
        tudo(&mut m, hs(9, 1, 5), h(9, 3), explorer);
        m.play(1, hs(9, 3, 1));
        m.pausar(1, hs(9, 3, 2));
        m.pausar_tudo(hs(9, 3, 3));
        assert_eq!(m.perguntas.len(), 1);
        assert!(matches!(m.perguntas[0].1, Pergunta::ProgramaNovo { .. }));
    }

    #[test]
    fn agora_mostra_o_que_nao_conta() {
        let agora = |m: &mut Motor, a: Amostra| {
            m.amostra(&a);
            m.agora_do_foco()
        };
        let blender_agora = Some((programa("blender"), "Blender".to_string()));
        // sem regra: o programa, pelo nome amigável; o site, pelo domínio
        let mut m = sem_regras();
        assert_eq!(m.agora_do_foco(), None, "antes da primeira amostra");
        assert_eq!(agora(&mut m, blender(h(9, 0))), blender_agora);
        assert_eq!(agora(&mut m, no_site(hs(9, 0, 5), "msedge", "youtube.com")), Some((site("youtube.com"), "youtube.com".into())));
        // com a regra à vista (contando, travada pelo ⏸ ou com o timer encerrado): nada
        let mut m = contando_blender();
        assert_eq!(m.agora_do_foco(), None);
        m.pausar(3, hs(9, 10, 2));
        assert_eq!(agora(&mut m, blender(hs(9, 10, 5))), None);
        m.encerrar(3, hs(9, 10, 7));
        assert_eq!(agora(&mut m, blender(hs(9, 10, 10))), None);
        // a regra do timer escondido não esconde
        m.escondidos = [3].into();
        assert_eq!(agora(&mut m, blender(hs(9, 10, 15))), blender_agora);
        // anônimo, no "nunca conta" ou com uma conversa do Claude reconhecida: nada
        let mut m = sem_regras();
        assert_eq!(agora(&mut m, anonima(h(9, 0))), None);
        assert_eq!(agora(&mut m, no_app(hs(9, 0, 5))), None);
        m.cfg.programas_ignorados = vec!["blender".into()];
        assert_eq!(agora(&mut m, blender(h(9, 1))), None);
        m.cfg.programas_ignorados = vec![];
        assert_eq!(m.agora_do_foco(), blender_agora, "tirado do \"Nunca contar\", volta na hora");
        // com uma leitura aberta: nada
        let mut m = com_b();
        m.definir_regras_janela(vec![]);
        tudo(&mut m, h(9, 0), hs(9, 0, 5), lendo_no_code);
        assert_eq!(m.lendo_agora(), Some("B"));
        assert_eq!(m.agora_do_foco(), None);
    }

    #[test]
    fn agora_segue_com_o_foco_no_chronn() {
        let mut m = sem_regras();
        m.amostra(&blender(h(9, 0)));
        assert_eq!(seguidas(&mut m, hs(9, 0, 5), h(9, 4), chronn), vec![]);
        assert_eq!(m.agora_do_foco(), Some((programa("blender"), "Blender".into())));
        m.amostra(&explorer(hs(9, 4, 5)));
        assert_eq!(m.agora_do_foco(), Some((programa("explorer"), "Explorer".into())));
        // nenhuma janela em foco: nada
        m.amostra(&Amostra { foco: None, ..explorer(hs(9, 4, 10)) });
        assert_eq!(m.agora_do_foco(), None);
    }

    /// O dock com o foco (o clique para expandir), com a última janela de fora e a debaixo do mouse.
    fn no_dock(t: Ms, foco_de_fora: Option<Foco>, sob_mouse: Option<Foco>) -> Amostra {
        let uso = sob_mouse.as_ref().map(|f| f.processo.clone());
        let a = Amostra { foco_de_fora, sob_mouse, ..chronn(t) };
        // com o mouse noutra janela, a janela em uso é ela, e não a do Chronn
        match uso {
            Some(p) => Amostra { processo: Some(p), titulo: Some("Janela".into()), neutra: false, em_foco: false, janela: Some(8), ..a },
            None => a,
        }
    }
    /// O Edge em `dominio`, na janela 8.
    fn edge(dominio: &str) -> Foco {
        Foco { janela: 8, ..no_site(0, "msedge", dominio).foco.unwrap() }
    }
    fn agora_no_site(dominio: &str) -> Option<(ChaveJanela, String)> {
        Some((site(dominio), dominio.to_string()))
    }

    /// O bug da 0.7.0 (24/12): da conversa do Claude, o clique no dock para expandi-lo e o mouse no
    /// Edge (o foco segue no dock). A linha ficava presa na conversa, sem mostrar nada.
    #[test]
    fn agora_com_o_foco_no_dock_mostra_a_janela_debaixo_do_mouse() {
        let claude = no_app(0).foco;
        let mut m = sem_regras();
        tudo(&mut m, h(9, 0), hs(9, 0, 10), no_app);
        m.amostra(&no_dock(hs(9, 0, 15), claude.clone(), None));
        assert_eq!(m.agora_do_foco(), None, "a conversa do Claude nunca aparece");
        m.amostra(&no_dock(hs(9, 0, 20), claude.clone(), Some(edge("exemplo.com"))));
        assert_eq!(m.agora_do_foco(), agora_no_site("exemplo.com"));
        // o mouse volta ao dock (para o "Ligar"): a linha fica
        tudo(&mut m, hs(9, 0, 25), h(9, 1), |t| no_dock(t, claude.clone(), None));
        assert_eq!(m.agora_do_foco(), agora_no_site("exemplo.com"));
        // de volta à conversa: some
        m.amostra(&no_app(hs(9, 1, 5)));
        assert_eq!(m.agora_do_foco(), None);
    }

    /// O Edge teve o foco por menos de 5 s, entre duas amostras, antes do clique no dock.
    #[test]
    fn agora_com_o_foco_no_dock_mostra_a_janela_que_nenhuma_amostra_viu() {
        let mut m = sem_regras();
        tudo(&mut m, h(9, 0), hs(9, 0, 10), no_app);
        m.amostra(&no_dock(hs(9, 0, 15), Some(edge("exemplo.com")), None));
        assert_eq!(m.agora_do_foco(), agora_no_site("exemplo.com"));
        assert_eq!(m.sites_recentes(), Vec::<String>::new(), "só o visto com o foco é recente");
        // na mesma janela, o site trocado logo antes do clique
        let mut m = sem_regras();
        m.amostra(&Amostra { janela: Some(8), foco: Some(edge("antes.com")), ..em(h(9, 0), "msedge") });
        m.amostra(&no_dock(hs(9, 0, 5), Some(edge("depois.com")), None));
        assert_eq!(m.agora_do_foco(), agora_no_site("depois.com"));
        // o app do Claude que nenhuma amostra viu: quase sempre é uma conversa; o VS Code é um
        // programa como outro, pelo último foco e debaixo do mouse
        let de = |p: &str| Foco { janela: 11, ..em(0, p).foco.unwrap() };
        m.amostra(&no_dock(hs(9, 0, 10), Some(de("claude")), None));
        assert_eq!(m.agora_do_foco(), None);
        m.amostra(&no_dock(hs(9, 0, 15), Some(de("claude")), Some(Foco { janela: 12, ..de("code") })));
        assert_eq!(m.agora_do_foco().map(|(c, _)| c), Some(programa("code")));
        let mut m = sem_regras();
        m.amostra(&no_app(h(9, 0)));
        m.amostra(&no_dock(hs(9, 0, 5), Some(de("code")), None));
        assert_eq!(m.agora_do_foco().map(|(c, _)| c), Some(programa("code")));
    }

    /// A conversa ligada a um timer, lida até o clique no dock: o Chronn em uso segura a leitura por
    /// até 2 min, e isso não esconde o Edge que teve o foco no meio.
    #[test]
    fn agora_com_o_foco_no_dock_nao_e_escondido_pela_leitura_que_ele_segura() {
        let lendo_b = |t: Ms| {
            let a = lendo_no_code(t);
            Amostra { janela: Some(7), foco: a.foco.clone().map(|f| Foco { janela: 7, ..f }), ..a }
        };
        let mut m = com_b();
        tudo(&mut m, h(9, 0), h(9, 1), lendo_b);
        let conversa = lendo_b(0).foco;
        // direto da conversa ao dock: nada
        m.amostra(&no_dock(hs(9, 1, 5), conversa.clone(), None));
        assert!(m.lendo_agora().is_some());
        assert_eq!(m.agora_do_foco(), None);
        m.amostra(&no_dock(hs(9, 1, 10), Some(edge("exemplo.com")), None));
        assert!(m.lendo_agora().is_some(), "a contagem não muda");
        assert_eq!(m.agora_do_foco(), agora_no_site("exemplo.com"));
    }

    /// A janela anônima e o "nunca conta" não aparecem por nenhum dos dois caminhos.
    #[test]
    fn agora_com_o_foco_no_dock_nao_mostra_o_anonimo_nem_o_nunca_conta() {
        let claude = no_app(0).foco;
        let anonimo = Foco { site: None, anonima: true, ..edge("exemplo.com") };
        let mut m = sem_regras();
        m.cfg.sites_ignorados = vec!["youtube.com".into()];
        for f in [anonimo, edge("m.youtube.com")] {
            m.amostra(&no_app(h(9, 0)));
            m.amostra(&no_dock(hs(9, 0, 5), Some(f.clone()), None));
            assert_eq!(m.agora_do_foco(), None, "pelo último foco: {f:?}");
            m.amostra(&no_app(hs(9, 0, 10)));
            m.amostra(&no_dock(hs(9, 0, 15), claude.clone(), Some(Foco { janela: 12, ..edge("exemplo.com") })));
            m.amostra(&no_dock(hs(9, 0, 20), claude.clone(), Some(f.clone())));
            assert_eq!(m.agora_do_foco(), None, "debaixo do mouse, depois de outra: {f:?}");
        }
        assert_eq!(m.sites_recentes(), Vec::<String>::new(), "debaixo do mouse não é recente");
    }

    /// O mouse só decide quando a última janela era uma conversa do Claude; e nada disto conta tempo.
    #[test]
    fn a_janela_debaixo_do_mouse_nao_conta_nem_toma_o_lugar_de_um_programa() {
        // o Blender ligado e contando: a linha segue vazia, e o trecho segue
        let mut m = contando_blender();
        let fora = blender(0).foco;
        assert_eq!(seguidas(&mut m, hs(9, 10, 5), h(9, 11), |t| no_dock(t, fora.clone(), Some(edge("exemplo.com")))), vec![]);
        assert_eq!((m.agora_do_foco(), m.contando_janela(3)), (None, Some(&programa("blender"))));
        // o Blender sem regra: a linha segue nele
        let mut m = sem_regras();
        m.amostra(&blender(h(9, 0)));
        m.amostra(&no_dock(hs(9, 0, 5), fora, Some(edge("exemplo.com"))));
        assert_eq!(m.agora_do_foco(), Some((programa("blender"), "Blender".into())));
        // a regra do site: com o foco no dock, nada conta nem pergunta pelos dois caminhos
        let mut m = motor();
        m.definir_regras_janela(vec![regra(1, TipoJanela::Site, "exemplo.com", 2)]);
        m.amostra(&no_app(h(9, 0)));
        let claude = no_app(0).foco;
        assert_eq!(seguidas(&mut m, hs(9, 0, 5), h(9, 1), |t| no_dock(t, claude.clone(), Some(edge("exemplo.com")))), vec![]);
        assert_eq!(seguidas(&mut m, hs(9, 1, 5), h(9, 5), |t| no_dock(t, Some(edge("exemplo.com")), None)), vec![]);
        assert!(m.abertos.is_empty() && m.perguntas.is_empty());
        assert_eq!(m.agora_do_foco(), None, "a regra casa: não é um \"não conta\"");
    }

    /// Com o foco na conversa do Claude e o mouse no dock (a caminho do clique), a janela em uso é o
    /// dock e a conversa não é lida: vale o que a mesma janela mostrou antes.
    #[test]
    fn a_conversa_do_claude_nao_vira_programa_com_o_mouse_no_dock() {
        let com_o_mouse_no_dock = |t: Ms| Amostra {
            processo: Some("work-timer".into()),
            conversa: Conversa::PeloTitulo,
            neutra: true,
            em_foco: false,
            janela: Some(9),
            ..no_app(t)
        };
        let mut m = sem_regras();
        tudo(&mut m, h(9, 0), hs(9, 0, 10), no_app);
        assert_eq!(perguntas(&tudo(&mut m, hs(9, 0, 15), h(9, 3), com_o_mouse_no_dock)), vec![]);
        assert_eq!(m.agora_do_foco(), None);
        // sem nenhuma amostra de antes (o app aberto pela barra de tarefas), e depois o clique no
        // dock: o mouse ainda decide
        let mut m = sem_regras();
        assert_eq!(perguntas(&tudo(&mut m, h(9, 0), h(9, 3), com_o_mouse_no_dock)), vec![]);
        assert_eq!(m.agora_do_foco(), None);
        m.amostra(&no_dock(hs(9, 3, 5), no_app(0).foco, Some(edge("exemplo.com"))));
        assert_eq!(m.agora_do_foco(), agora_no_site("exemplo.com"));
    }

    #[test]
    fn agora_com_play_rodando() {
        // o ▶ rodando e o Claude trabalhando noutro timer não escondem a linha
        let mut m = sem_regras();
        m.play(1, h(8, 59));
        m.evento(&ev("UserPromptSubmit", "B", h(8, 59)));
        m.amostra(&blender(h(9, 0)));
        assert_eq!(m.agora_do_foco(), Some((programa("blender"), "Blender".into())));
    }

    #[test]
    fn sites_recentes_ate_10_sem_repetir() {
        let mut m = sem_regras();
        m.cfg.sites_ignorados = vec!["youtube.com".into()];
        let mut vistos: Vec<Amostra> = (1..=11).map(|i| no_site(0, "msedge", &format!("site{i}.exemplo.com"))).collect();
        // um repetido, um anônimo, um do "nunca conta", um programa e o Chronn no meio
        vistos.push(no_site(0, "msedge", "site3.exemplo.com"));
        let mut anonimo = no_site(0, "msedge", "anonimo.exemplo.com");
        anonimo.foco.as_mut().unwrap().anonima = true;
        vistos.push(anonimo);
        vistos.push(no_site(0, "msedge", "m.youtube.com"));
        vistos.push(blender(0));
        vistos.push(chronn(0));
        for (i, a) in vistos.into_iter().enumerate() {
            m.amostra(&Amostra { t: h(9, 0) + i as Ms * S5, ..a });
        }
        let esperado: Vec<String> = [3, 11, 10, 9, 8, 7, 6, 5, 4, 2].iter().map(|i| format!("site{i}.exemplo.com")).collect();
        assert_eq!(m.sites_recentes(), esperado);
        // posto no "Nunca contar" depois: sai das sugestões
        m.cfg.sites_ignorados.push("site3.exemplo.com".into());
        assert_eq!(m.sites_recentes(), esperado[1..]);
    }

    // ---- rodada 2: a presença (o controle, US 016.3, e o vídeo sem mouse, US 016.6) ----

    /// A amostra em que o mouse e o teclado estão parados desde `desde`.
    fn parado(desde: Ms, a: Amostra) -> Amostra {
        Amostra { ocioso_ms: a.t - desde, ..a }
    }
    /// O jogo (`blender`, do timer 3) em foco, o mouse parado desde `desde` e o controle usado há 200 ms.
    fn no_controle(desde: Ms) -> impl Fn(Ms) -> Amostra {
        move |t| Amostra { controle_ms: Some(200), ..parado(desde, blender(t)) }
    }
    /// O curso no navegador (sem regra, na lista de vídeo), com o mouse parado desde `desde`.
    fn curso(desde: Ms) -> impl Fn(Ms) -> Amostra {
        move |t| parado(desde, no_site(t, "msedge", "cursos.exemplo.com"))
    }
    /// `exemplo.com` na lista de vídeo e ligado ao timer 2.
    fn motor_do_curso() -> Motor {
        let mut m = motor();
        m.cfg.sites_video = vec!["exemplo.com".into()];
        m.definir_regras_janela(vec![regra(1, TipoJanela::Programa, "blender", 3), regra(2, TipoJanela::Site, "exemplo.com", 2)]);
        m
    }
    fn manuais(v: &[Mudanca]) -> Vec<(Ms, MotivoFim)> {
        v.iter()
            .filter_map(|x| match x {
                Mudanca::Fechou { origem: Origem::Manual, fim, motivo, .. } => Some((*fim, *motivo)),
                _ => None,
            })
            .collect()
    }

    /// O aceite da US 016.3: 20 min só no controle não pausam; largar o controle pausa pela regra
    /// normal, no último uso dele.
    #[test]
    fn jogar_no_controle_conta_e_largar_pausa() {
        let mut m = contando_blender();
        let parou = h(9, 10);
        assert_eq!(seguidas(&mut m, hs(9, 10, 5), h(9, 30), no_controle(parou)), vec![]);
        assert_eq!(m.contando_janela(3), Some(&programa("blender")));
        assert!(m.quer_controle());
        // largou o controle às 9:30: a contagem acaba no último uso dele
        let largou = h(9, 30) - 200;
        let v = seguidas(&mut m, hs(9, 30, 5), h(9, 34), |t| Amostra { controle_ms: Some(t - largou), ..parado(parou, blender(t)) });
        assert_eq!(v, vec![fechou(3, largou, MotivoFim::SemUso)]);
        // pegou o controle de novo: conta de novo, sem tocar no mouse
        let volta = hs(9, 34, 5);
        assert_eq!(seguidas(&mut m, volta, volta + S5, no_controle(parou)), vec![abriu(3, volta)]);
    }

    /// O ▶ dado à mão também não pausa jogando no controle; largado, pausa no último uso dele e
    /// pergunta na volta, como sempre.
    #[test]
    fn o_play_nao_pausa_no_controle() {
        let mut m = motor();
        let parou = h(9, 0);
        m.play(1, parou);
        assert_eq!(manuais(&tudo(&mut m, hs(9, 0, 5), h(9, 40), no_controle(parou))), vec![]);
        let largou = h(9, 40) - 200;
        let v = tudo(&mut m, hs(9, 40, 5), h(9, 51), |t| Amostra { controle_ms: Some(t - largou), ..parado(parou, blender(t)) });
        assert_eq!(manuais(&v), vec![(largou, MotivoFim::Inatividade)]);
        let v = m.amostra(&blender(hs(9, 51, 5)));
        assert!(v.iter().any(|x| matches!(x, Mudanca::Pergunta(_, Pergunta::VoltaInatividade { de, .. }) if *de == largou)));
    }

    /// O controle só vale com um programa ligado (ou da lista) à frente: noutro programa, no "nunca
    /// contar" e na janela anônima, não; e lá o motor nem pede a leitura dele.
    #[test]
    fn o_controle_so_vale_com_programa_ligado_a_frente() {
        let parou = h(9, 0);
        let com = |a: fn(Ms) -> Amostra| move |t: Ms| Amostra { controle_ms: Some(200), ..parado(h(9, 0), a(t)) };
        let mut m = motor();
        m.play(1, parou);
        let v = tudo(&mut m, hs(9, 0, 5), h(9, 11), com(explorer));
        assert_eq!(manuais(&v), vec![(parou, MotivoFim::Inatividade)]);
        assert!(!m.quer_controle());
        // o "nunca contar" vence a regra
        let mut m = motor();
        m.cfg.programas_ignorados = vec!["blender".into()];
        m.play(1, parou);
        assert_eq!(manuais(&tudo(&mut m, hs(9, 0, 5), h(9, 11), com(blender))), vec![(parou, MotivoFim::Inatividade)]);
        assert!(!m.quer_controle());
        // sem regra, mas na lista de vídeo e jogo: vale
        let mut m = motor();
        m.cfg.programas_video = vec!["jogo".into()];
        m.play(1, parou);
        assert_eq!(manuais(&tudo(&mut m, hs(9, 0, 5), h(11, 0), com(|t| em(t, "jogo")))), vec![], "o controle não tem teto");
        assert!(m.quer_controle());
        // no "nunca contar" e na lista de vídeo: não conta sozinho, mas segura o ▶ dado à mão
        let mut m = motor();
        m.cfg.programas_ignorados = vec!["blender".into()];
        m.cfg.programas_video = vec!["blender".into()];
        m.play(1, parou);
        let v = tudo(&mut m, hs(9, 0, 5), h(9, 40), com(blender));
        assert_eq!((janela(&v), manuais(&v)), (vec![], vec![]));
        // a janela anônima, nunca
        let mut m = motor_do_curso();
        m.amostra(&{
            let mut a = no_site(h(9, 0), "msedge", "exemplo.com");
            a.foco.as_mut().unwrap().anonima = true;
            a
        });
        assert!(!m.quer_controle());
    }

    /// O controle não conta como uso para a leitura do Claude (só o mouse e o teclado).
    #[test]
    fn o_controle_nao_segura_a_leitura() {
        let mut m = com_b();
        m.definir_regras_janela(vec![regra(1, TipoJanela::Programa, "code", 1)]);
        assert_eq!(seguidas(&mut m, h(9, 0), h(9, 1), lendo_no_code), vec![]);
        assert_eq!(m.lendo_agora(), Some("B"));
        let ultimo = h(9, 1) - 1_000;
        let v = tudo(&mut m, hs(9, 1, 5), h(9, 5), |t| Amostra { controle_ms: Some(0), ..parado(ultimo, lendo_no_code(t)) });
        assert!(v.iter().any(|x| matches!(x, Mudanca::Fechou { origem: Origem::Leitura, fim, motivo: MotivoFim::SemUso, .. } if *fim == ultimo)));
    }

    /// Sair do jogo sem tocar no mouse não joga fora o tempo jogado: o ▶ só pausa depois da
    /// inatividade contada do último uso do controle.
    #[test]
    fn sair_do_jogo_sem_mouse_guarda_o_jogado() {
        let mut m = motor();
        let parou = h(9, 0);
        m.play(1, parou);
        let mut v = tudo(&mut m, hs(9, 0, 5), h(9, 30), no_controle(parou));
        // o jogo fechou sozinho: a área de trabalho, sem ninguém mexer
        v.extend(tudo(&mut m, hs(9, 30, 5), h(9, 41), |t| parado(parou, explorer(t))));
        assert_eq!(manuais(&v), vec![(h(9, 30) - 200, MotivoFim::Inatividade)]);
        assert_eq!(janela(&v), vec![abriu(3, hs(9, 0, 5)), fechou(3, hs(9, 30, 5), MotivoFim::SaiuDaJanela)]);
    }

    /// O aceite da US 016.6: o curso não pausa sem mouse, e pausa no teto, com a hora contada.
    #[test]
    fn o_curso_conta_sem_mouse_ate_o_teto() {
        let mut m = motor_do_curso();
        let parou = h(9, 0);
        assert_eq!(seguidas(&mut m, h(9, 0), h(10, 0), curso(parou)), vec![abriu(2, h(9, 0))]);
        // depois do teto (60 min sem interação), a regra normal fecha no teto
        assert_eq!(seguidas(&mut m, hs(10, 0, 5), h(10, 30), curso(parou)), vec![fechou(2, h(10, 0), MotivoFim::SemUso)]);
        // uma interação recomeça a conta, com mais uma hora
        let mexeu = hs(10, 30, 5);
        assert_eq!(seguidas(&mut m, mexeu, h(11, 30), curso(mexeu)), vec![abriu(2, mexeu)]);
        // fora da lista, 3 min parado fecha
        let mut m = motor_do_curso();
        m.cfg.sites_video.clear();
        assert_eq!(seguidas(&mut m, h(9, 0), h(9, 10), curso(parou)), vec![abriu(2, h(9, 0)), fechou(2, h(9, 0), MotivoFim::SemUso)]);
    }

    /// O ▶ dado à mão num curso sem regra: pausa no teto, a hora fica contada, e a volta pergunta
    /// desde o teto. Uma interação no meio recomeça a hora.
    #[test]
    fn o_play_no_curso_pausa_no_teto() {
        let mut m = motor();
        m.cfg.sites_video = vec!["exemplo.com".into()];
        m.cfg.video_teto_ms = 30 * MIN;
        m.play(1, h(9, 0));
        assert_eq!(manuais(&tudo(&mut m, h(9, 0), h(9, 25), curso(h(9, 0)))), vec![]);
        // mexeu às 9:25: o teto passa para 9:55, e a inatividade (10 min) é vista às 10:05
        assert_eq!(manuais(&tudo(&mut m, hs(9, 25, 5), hs(10, 4, 55), curso(h(9, 25)))), vec![]);
        assert_eq!(manuais(&m.amostra(&curso(h(9, 25))(h(10, 5)))), vec![(h(9, 55), MotivoFim::Inatividade)]);
        let v = m.amostra(&curso(h(10, 30))(h(10, 30)));
        assert!(v.iter().any(|x| matches!(x, Mudanca::Pergunta(_, Pergunta::VoltaInatividade { de, ate, .. }) if (*de, *ate) == (h(9, 55), h(10, 30)))));
    }

    /// Uma leitura só fora do vídeo (revisão da rodada 2: um aviso que abre e fecha sozinho, o site
    /// que não foi lido) não encerra a conta: ela segue até o teto. Mais de 3 min fora, sim.
    #[test]
    fn uma_leitura_fora_do_video_nao_encerra() {
        let parou = h(9, 0);
        let fora: [fn(Ms) -> Amostra; 4] =
            [|t| Amostra { foco: None, ..blender(t) }, explorer, chronn, |t| em(t, "msedge")];
        for (i, f) in fora.into_iter().enumerate() {
            let mut m = motor_do_curso();
            m.play(1, parou);
            let mut v = tudo(&mut m, h(9, 0), h(9, 10), curso(parou));
            v.extend(m.amostra(&parado(parou, f(hs(9, 10, 5)))));
            v.extend(tudo(&mut m, hs(9, 10, 10), h(10, 0), curso(parou)));
            assert_eq!((janela(&v), manuais(&v)), (vec![abriu(2, h(9, 0))], vec![]), "{i}");
            // o teto é o mesmo: 60 min depois da última interação
            let v = tudo(&mut m, hs(10, 0, 5), h(10, 30), curso(parou));
            assert_eq!((janela(&v), manuais(&v)), (vec![fechou(2, h(10, 0), MotivoFim::SemUso)], vec![(h(10, 0), MotivoFim::Inatividade)]), "{i}");
        }
        let mut m = motor_do_curso();
        let mut v = tudo(&mut m, h(9, 0), h(9, 10), curso(parou));
        v.extend(tudo(&mut m, hs(9, 10, 5), h(9, 14), |t| parado(parou, explorer(t))));
        v.extend(tudo(&mut m, hs(9, 14, 5), h(9, 30), curso(parou)));
        assert_eq!(janela(&v), vec![abriu(2, h(9, 0)), fechou(2, hs(9, 10, 5), MotivoFim::SaiuDaJanela)]);
    }

    /// O teto conta do último toque, também no controle, que pode ser desligado depois; e o relógio
    /// que volta para trás não deixa a presença no futuro.
    #[test]
    fn o_teto_conta_do_controle_e_a_presenca_nunca_passa_da_amostra() {
        let mut m = motor_do_curso();
        let parou = h(9, 0);
        tudo(&mut m, h(9, 0), h(9, 20), |t| Amostra { controle_ms: Some(0), ..curso(parou)(t) });
        assert_eq!(seguidas(&mut m, hs(9, 20, 5), h(10, 20), curso(parou)), vec![], "o controle desligado às 9:20: conta até 10:20");
        assert_eq!(seguidas(&mut m, hs(10, 20, 5), h(10, 30), curso(parou)), vec![fechou(2, h(10, 20), MotivoFim::SemUso)]);
        let mut m = motor_do_curso();
        tudo(&mut m, h(9, 0), h(9, 20), curso(parou));
        let volta = h(9, 5);
        assert_eq!(m.ultimo_uso_que_vale(&curso(parou)(volta), Some(volta - S5)), volta);
    }

    /// Com a janela do Chronn cobrindo o vídeo, ninguém está assistindo: vale a regra de sempre.
    #[test]
    fn o_video_coberto_pelo_chronn_nao_conta() {
        let mut m = motor_do_curso();
        assert_eq!(seguidas(&mut m, h(9, 0), h(9, 5), curso(h(9, 5))), vec![abriu(2, h(9, 0))]);
        m.play(1, hs(9, 5, 3));
        let coberto = |t: Ms| {
            let video = no_site(t, "msedge", "exemplo.com").foco.map(|f| Foco { coberta: true, ..f });
            Amostra { foco_de_fora: video, ..parado(hs(9, 5, 5), chronn(t)) }
        };
        let v = tudo(&mut m, hs(9, 5, 5), h(9, 20), coberto);
        assert_eq!((janela(&v), manuais(&v)), (vec![fechou(2, hs(9, 5, 5), MotivoFim::SaiuDaJanela)], vec![(hs(9, 5, 5), MotivoFim::Inatividade)]));
    }

    /// O ▶ dado no dock com o vídeo atrás: o foco fica no Chronn, e o vídeo segue valendo; a regra do
    /// site também não fecha aos 2 min sem ninguém mexer no Chronn. Mexendo nele por mais de 2 min, a
    /// regra fecha, sem jogar fora o que já foi assistido.
    #[test]
    fn com_o_foco_no_dock_o_video_atras_segue() {
        let dock = |parou: Ms| {
            move |t: Ms| Amostra { foco_de_fora: no_site(t, "msedge", "exemplo.com").foco, ..parado(parou, chronn(t)) }
        };
        let mut m = motor_do_curso();
        assert_eq!(seguidas(&mut m, h(9, 0), h(9, 5), curso(h(9, 5))), vec![abriu(2, h(9, 0))]);
        m.play(1, hs(9, 5, 3));
        let v = tudo(&mut m, hs(9, 5, 5), h(9, 50), dock(hs(9, 5, 5)));
        assert_eq!((janela(&v), manuais(&v)), (vec![], vec![]));
        // 40 min depois, mexe no Chronn por 3 min
        let mexendo = |t: Ms| dock(t)(t);
        let v = seguidas(&mut m, hs(9, 50, 5), h(9, 54), mexendo);
        assert_eq!(v.len(), 1);
        assert!(matches!(&v[0], Mudanca::Fechou { fim, motivo: MotivoFim::SaiuDaJanela, .. } if (h(9, 49)..=h(9, 51)).contains(fim)), "{v:?}");
        // sem a janela do vídeo à vista atrás (minimizada, fechada), a regra de sempre
        let mut m = motor_do_curso();
        assert_eq!(seguidas(&mut m, h(9, 0), h(9, 5), curso(h(9, 5))), vec![abriu(2, h(9, 0))]);
        m.play(1, hs(9, 5, 3));
        let v = tudo(&mut m, hs(9, 5, 5), h(9, 20), |t| parado(hs(9, 5, 5), chronn(t)));
        assert_eq!(janela(&v), vec![fechou(2, hs(9, 5, 5), MotivoFim::SaiuDaJanela)]);
        assert_eq!(manuais(&v), vec![(hs(9, 5, 5), MotivoFim::Inatividade)]);
    }

    /// O PC dormiu com o vídeo na tela: o tempo dormido não conta, nem se ele acorda sozinho.
    #[test]
    fn o_sono_com_o_video_na_tela_nao_conta() {
        for acordou_sozinho in [true, false] {
            let mut m = motor_do_curso();
            m.play(1, h(9, 0));
            assert_eq!(seguidas(&mut m, h(9, 0), h(9, 20), curso(h(9, 0))), vec![abriu(2, h(9, 0))]);
            let volta = h(9, 50);
            let mut v = if acordou_sozinho { tudo(&mut m, volta, h(9, 55), curso(h(9, 0))) } else { vec![] };
            v.extend(tudo(&mut m, h(10, 0), h(10, 0) + S5, |t| curso(t)(t)));
            assert_eq!(janela(&v), vec![fechou(2, h(9, 20), MotivoFim::SemUso), abriu(2, h(10, 0))], "sozinho: {acordou_sozinho}");
            assert_eq!(manuais(&v), vec![(h(9, 20), MotivoFim::Inatividade)], "sozinho: {acordou_sozinho}");
        }
    }

    /// Um vídeo que chega à frente sozinho, com ninguém mexendo há mais de 3 min, não conta.
    #[test]
    fn o_video_que_aparece_sozinho_nao_conta() {
        let mut m = motor_do_curso();
        let saiu = h(9, 0);
        assert_eq!(seguidas(&mut m, h(9, 0), h(9, 5), |t| parado(saiu, explorer(t))), vec![]);
        assert_eq!(seguidas(&mut m, hs(9, 5, 5), h(9, 20), curso(saiu)), vec![]);
        // com a pessoa de volta, conta
        assert_eq!(seguidas(&mut m, hs(9, 20, 5), h(9, 40), curso(hs(9, 20, 5))), vec![abriu(2, hs(9, 20, 5))]);
    }

    /// O relógio que volta para trás solta a presença do relógio adiantado.
    #[test]
    fn o_relogio_que_volta_solta_a_presenca() {
        let mut m = motor_do_curso();
        m.play(1, h(12, 0));
        tudo(&mut m, h(12, 0), h(12, 10), curso(h(12, 0)));
        m.relogio(h(9, 0));
        assert_eq!((m.programas.presente, m.programas.interacao), (None, None));
        m.play(1, h(9, 0));
        // sem o vídeo à frente, a inatividade é contada do relógio certo
        let v = tudo(&mut m, hs(9, 0, 5), h(9, 11), |t| parado(h(9, 0), explorer(t)));
        assert_eq!(manuais(&v), vec![(h(9, 0), MotivoFim::Inatividade)]);
    }
}
