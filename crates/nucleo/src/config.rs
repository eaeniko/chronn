// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
use serde::{Deserialize, Serialize};

use crate::tempo::Ms;

/// Uma entrada da lista "Nunca contar" (spec 016): `valor` é a chave (o executável sem `.exe`, ou o
/// domínio) e `nome` o que a lista mostra.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Ignorado {
    pub valor: String,
    pub nome: String,
}

/// Os tempos da pergunta "Em qual timer contar?" (Ajustes, spec 016), em segundos; 0 é "Nunca
/// perguntar".
pub const PERGUNTAR_PROGRAMA_OPCOES: [u32; 4] = [30, 60, 120, 0];
pub const PERGUNTAR_PROGRAMA_PADRAO_S: u32 = 60;

/// Os tetos do vídeo sem mouse (Ajustes → Programas e sites; spec 016, rodada 2), em minutos.
pub const VIDEO_TETO_OPCOES_MIN: [u32; 3] = [30, 60, 120];
pub const VIDEO_TETO_PADRAO_MIN: u32 = 60;

/// Config gravada (JSON). Campos que nao existem mais (ex.: `teto_leitura_s`, sem uso desde que a
/// leitura passou a seguir a conversa aberta) sao ignorados ao carregar e somem ao gravar.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct ConfigApp {
    pub tema: String,
    pub dock_botoes: String,
    /// O minimizar da janela principal: `"perguntar"` (padrão), `"bandeja"` (fecha a janela como
    /// o X), `"dock"` (minimiza e mostra o dock) ou `"barra"` (minimiza e só). Substitui o
    /// `dock_ao_minimizar` (verdadeiro vira `"dock"`, falso vira `"barra"`).
    pub ao_minimizar: String,
    pub iniciar_com_windows: bool,
    pub programas_claude: Vec<String>,
    pub uso_s: u32,
    pub inatividade_s: u32,
    pub sessao_parada_s: u32,
    pub corte_min: u32,
    pub arredondamento_min: u32,
    pub pastas_ignoradas: Vec<String>,
    pub dock_x: Option<i32>,
    pub dock_y: Option<i32>,
    pub dock_larg: Option<i32>,
    pub dock_alt: Option<i32>,
    pub dock_expandido: bool,
    /// O tamanho do dock escolhido arrastando (spec 005), junto com `dock_x`/`dock_y`: o retângulo
    /// inteiro (físico), para abrir pela borda que ele segura. Nulos (config de antes): o tamanho
    /// inicial. Só o arrastar da pessoa (e o resgate da bandeja) muda os quatro.
    pub dock_w: Option<i32>,
    pub dock_h: Option<i32>,
    /// O tamanho do dock expandido em pixels **lógicos** (spec 005, A12). Nulos: vale o
    /// `dock_larg`/`dock_alt` de antes, que é físico.
    pub dock_larg_l: Option<f64>,
    pub dock_alt_l: Option<f64>,
    /// O lugar da janela principal (spec 005, A06): o retângulo físico fora de maximizada e se ela
    /// estava maximizada. Recriada, ela volta para lá (se ainda aparece num monitor).
    pub principal_x: Option<i32>,
    pub principal_y: Option<i32>,
    pub principal_w: Option<i32>,
    pub principal_h: Option<i32>,
    pub principal_max: bool,
    pub visao: String,
    /// O X da janela principal: `"perguntar"` (padrão), `"bandeja"` (fecha a janela e segue
    /// na bandeja e no dock) ou `"sair"` (encerra o app).
    pub ao_fechar: String,
    /// Etiqueta com o que cada timer está fazendo no dock ("trabalhando", "lendo", "esperando você").
    pub dock_situacao: bool,
    /// Modo desenvolvedor (Ajustes → Sobre): só com ele os tempos (uso, inatividade, sessão
    /// parada) podem sair dos padrões. Desligado, valem os padrões.
    pub modo_dev: bool,
    /// "Zerar sozinho na virada do dia" (Ajustes → Dia de trabalho), desligado por padrão: no corte
    /// do dia, todos os timers são zerados no instante do corte (rodada 11). Desligado, o número de
    /// cada timer só volta a zero pelo "Zerar".
    pub zerar_na_virada: bool,
    /// Quando o dock aparece (rodada 12): `"sempre"` ("Sempre à vista", o padrão, também para a
    /// config que já existe) ou `"perguntas"` ("Só quando houver uma pergunta": escondido, aparece
    /// sozinho com uma pergunta e se esconde quando não sobra nenhuma).
    pub dock_modo: String,
    /// Quanto tempo o lembrete "esperando você" (e o "segundo plano") fica à vista no dock
    /// recolhido, em minutos (rodada 13): 15, 30 (o padrão), 60 ou 120; 0 = até a virada do dia.
    pub espera_dock_min: u32,
    /// O mesmo no dock expandido e no app: 0 (o padrão) = até a virada do dia.
    pub espera_app_min: u32,
    /// Quanto tempo o timer pausado (o ⏸ ou a inatividade; o ■ não) fica no dock recolhido, com o
    /// ▶ para retomar, em minutos (rodada 14): 0 (sai na hora), 5, 10 (o padrão), 30 ou 60.
    pub pausado_dock_min: u32,
    /// Conversa nova numa pasta com regra (rodada 15): `"confirmar"` ("Confirmar sempre", o
    /// padrão: conta no timer da regra e o dock pergunta "Certo?") ou `"regra"` ("Usar a regra
    /// direto": o aviso "Ligada a X pela pasta · Trocar" da rodada 7).
    pub conversa_nova: String,
    /// O tour da janela principal já foi visto, fechado ou recusado (rodada 16): ele não volta
    /// sozinho (só pelo ? do topo e por Ajustes → Ajuda). Falso numa config de antes: quem já usa
    /// o app vê a faixa "Novo: um tour…" uma vez.
    pub tour_visto: bool,
    /// "Dicas na tela" (Ajustes → Ajuda, rodada 16): ligadas por padrão.
    pub dicas_ligadas: bool,
    /// As dicas já mostradas (cada uma aparece uma vez só); "Mostrar as dicas de novo" esvazia.
    pub dicas_vistas: Vec<String>,
    /// A aba de espaço escolhida no Painel, nos Cartões e na Linha do tempo (rodada 20): o id do
    /// espaço, ou nulo para "Todos". Um espaço que sumiu (apagado, arquivado) vale como "Todos".
    pub espaco_aba: Option<i64>,
    /// A aba de espaço do dock expandido (spec 038): o id do espaço, ou nulo para "Todos" (também
    /// na config de antes). É só do dock, independente da `espaco_aba`: só o comando `dock_aba`
    /// muda (e o espaço que sai da tela a volta a "Todos").
    pub dock_aba: Option<i64>,
    /// "Mostrar a linha do tempo no Painel" (Ajustes → Painel, rodada 21): ligado por padrão.
    pub painel_linha: bool,
    /// O idioma da interface (Ajustes → Idioma, rodada 23): `"sistema"` (o padrão: o do Windows),
    /// `"pt-BR"` ou `"en"`. A config de antes não tem o campo e fica no "sistema": quem usa o app
    /// com o Windows em português continua em português.
    pub idioma: String,
    /// O espaço no dock recolhido (Ajustes → Dock, rodada 24), com 2 ou mais espaços:
    /// `"timer"` (o padrão, "Só o timer": um ponto na cor do timer e o espaço na dica dele),
    /// `"texto"` ("Espaço em texto": o nome do espaço na linha da situação) ou `"cor"` ("Cor do
    /// espaço": o ponto na cor do espaço). A config de antes fica no `"timer"`.
    pub dock_espaco: String,
    /// O tamanho do dock (Ajustes → Dock, spec 030): `"normal"` (o padrão, também na config de
    /// antes), `"grande"` (112,5%) ou `"maior"` (125%). Vale no recolhido, no expandido (o mínimo e
    /// o tamanho de abertura, `fator_do_dock`) e na janela de aviso do dock.
    pub dock_tamanho: String,
    /// Quantos timers o dock recolhido mostra (spec 030): de 1 a 6, 4 por padrão (o de antes). O
    /// resto vira o "+N".
    pub dock_max: u32,
    /// "Mostrar o ■ (encerrar) no dock" (spec 030): ligado por padrão, também na config de antes.
    /// Desligado, o ■ sai das linhas do expandido e do lembrete do recolhido.
    pub dock_encerrar: bool,
    /// A forma do dock recolhido (Ajustes → Dock, spec 039): `"linha"` (o padrão, também na config de
    /// antes: a pílula) ou `"coluna"` (um timer por linha, com o que cada um está fazendo escrito).
    pub dock_forma: String,
    /// O que o dock recolhido mostra (spec 039, US 039.5): `"tudo"` (o padrão, também na config de
    /// antes), `"siglas"` (o selo, a sigla, o tempo e o botão de cada timer) ou `"so_total"` (o "hoje"
    /// e um sinal do que roda).
    pub dock_mostra: String,
    /// "Ordem dos timers" (Ajustes → Painel, spec 040): `"minha"` (o padrão, também na config de antes:
    /// a `ordem` do banco) ou `"uso"` (em cada grupo, o usado por último no topo; só na tela).
    pub ordem_timers: String,
    /// "Procurar atualizações automaticamente" (Ajustes → Sobre, rodada 25): ligada por padrão,
    /// também para a config de antes. Uma vez por dia, ao abrir o app
    /// (`atualizacao::busca_automatica_devida`).
    pub atualizar_auto: bool,
    /// Quando a última busca de atualização deu certo (ms desde 1970), automática ou pelo
    /// "Verificar atualizações"; nula antes da primeira.
    pub atualizacao_ultima: Option<i64>,
    /// "Contar esta cópia (anônimo)" (Ajustes → Sobre, spec 037): ligada por padrão, também para a
    /// config de antes. Com ela e a busca automática ligadas, a cópia baixa do GitHub um arquivo
    /// vazio por semana e um por versão (`contagem::pedidos_devidos`).
    pub contar_copia: bool,
    /// A pessoa respondeu ao aviso de uma vez da contagem ("Entendi" ou "Desligar a contagem"; spec
    /// 037). Falso na config de antes: o aviso aparece uma vez. Só o comando `contagem_aviso` muda.
    pub contagem_avisada: bool,
    /// A última semana ISO (`"2026-W51"`) e a última versão (`"0.6.7"`) contadas (spec 037), nulas
    /// antes da primeira: a cópia não conta duas vezes. Só a contagem muda as duas.
    pub contagem_semana: Option<String>,
    pub contagem_versao: Option<String>,
    /// As distros do WSL com o Claude Code ligado (rodada 28): o Chronn lê a fila de cada uma, pelo
    /// Windows, enquanto ela roda. Só o "Ligar" e o "Desligar" da distro mudam isto.
    pub wsl_distros: Vec<String>,
    /// O que o total do dia mostra (Ajustes → Painel, spec 003): `"os_dois"` (o padrão: a soma
    /// dos timers, as horas a lançar, e o tempo real ao lado quando é diferente), `"soma"` ou
    /// `"real"` (o tempo real, sem contar em dobro). Vale também nos grupos e nos espaços.
    pub total_topo: String,
    /// "Vários ▶ ao mesmo tempo" (Ajustes → O ▶, spec 003), desligado por padrão: desligado, o ▶
    /// num timer pausa o ▶ dos outros (o Claude e a leitura seguem em paralelo).
    pub varios_play: bool,
    /// "Parar o ▶ quando o Claude termina e você sai da conversa" (Ajustes → O ▶, spec 009),
    /// desligado por padrão: o ▶ é seu e só para no ⏸, no ■ ou na inatividade (19/11).
    pub parar_play_claude: bool,
    /// Depois de quantos segundos num programa sem regra o Chronn pergunta "Em qual timer contar?"
    /// (spec 016); 0 nunca pergunta. Fora de `PERGUNTAR_PROGRAMA_OPCOES` vira 60.
    pub perguntar_programa_s: u32,
    /// "Nunca contar" (spec 016): programas e sites que nunca contam nem perguntam.
    pub programas_ignorados: Vec<Ignorado>,
    pub sites_ignorados: Vec<Ignorado>,
    /// Os programas que já perguntaram "Em qual timer contar?" (spec 016, 24/12): cada um pergunta
    /// uma vez só. O navegador conta como um programa (nenhum site entra aqui).
    pub programas_perguntados: Vec<String>,
    /// "Sites e programas que contam mesmo sem mexer no mouse ou no teclado" (spec 016, rodada 2): os programas e os sites
    /// em que ficar parado não conta como inatividade, até o `video_teto_min`.
    pub programas_video: Vec<Ignorado>,
    pub sites_video: Vec<Ignorado>,
    /// "Sem mexer em nada, pausar depois de", em minutos: 30, 60 (o padrão) ou 120. Fora de
    /// `VIDEO_TETO_OPCOES_MIN` vira 60.
    pub video_teto_min: u32,
    /// "Esconder o dock em tela cheia" (Ajustes → Dock, spec 016, rodada 2): ligado por padrão,
    /// também na config de antes. O dock some no monitor do programa em tela cheia e volta quando ele
    /// sai dela.
    pub dock_some_tela_cheia: bool,
    /// "Religar os hooks sozinho" (Ajustes → Claude Code, spec 036), desligada por padrão; o
    /// "Religar sempre sozinho" do dock liga. Vale só nos lugares que a pessoa ligou.
    pub religar_hooks: bool,
    /// Os hooks do Windows foram ligados pela pessoa (spec 036): o "Ligar" do app, ou o laço viu
    /// os hooks lá (quem ligou antes desta versão); o "Remover" dos Ajustes desliga. Só o Rust
    /// muda isto.
    pub hooks_windows_ligados: bool,
    /// A última vez que os hooks foram religados (ms desde 1970; spec 036), sozinho ou pelo
    /// "Religar" do dock, e onde (`"windows"` ou o nome da distro). Só o Rust muda isto.
    pub hooks_religados_em: Option<i64>,
    pub hooks_religados_onde: Option<String>,
}

impl ConfigApp {
    /// A dica `id` ainda pode aparecer? Ligadas e ainda não vista (quem decide a vez é
    /// `dicas::Dicas`).
    pub fn pode_mostrar_dica(&self, id: &str) -> bool {
        self.dicas_ligadas && !id.is_empty() && !self.dicas_vistas.iter().any(|v| v == id)
    }

    /// A dica `id` fica vista (não aparece de novo). Devolve se mudou.
    pub fn marcar_dica_vista(&mut self, id: &str) -> bool {
        if id.is_empty() || self.dicas_vistas.iter().any(|v| v == id) {
            return false;
        }
        self.dicas_vistas.push(id.to_string());
        true
    }
}

impl Default for ConfigApp {
    fn default() -> Self {
        ConfigApp {
            // rodada 21: "Sistema" (segue o claro/escuro do Windows) é o padrão
            tema: TEMA_SISTEMA.into(),
            dock_botoes: "um".into(),
            ao_minimizar: AO_MINIMIZAR_PERGUNTAR.into(),
            iniciar_com_windows: false,
            programas_claude: ["claude", "code", "windowsterminal", "powershell", "pwsh", "cmd", "antigravity"]
                .iter()
                .map(|s| s.to_string())
                .collect(),
            uso_s: USO_PADRAO_S,
            inatividade_s: INATIVIDADE_PADRAO_S,
            sessao_parada_s: SESSAO_PARADA_PADRAO_S,
            corte_min: 0,
            arredondamento_min: 5,
            pastas_ignoradas: vec![],
            dock_x: None,
            dock_y: None,
            dock_larg: None,
            dock_alt: None,
            dock_expandido: false,
            dock_w: None,
            dock_h: None,
            dock_larg_l: None,
            dock_alt_l: None,
            principal_x: None,
            principal_y: None,
            principal_w: None,
            principal_h: None,
            principal_max: false,
            visao: "painel".into(),
            ao_fechar: AO_FECHAR_PERGUNTAR.into(),
            dock_situacao: true,
            modo_dev: false,
            zerar_na_virada: false,
            dock_modo: DOCK_SEMPRE.into(),
            espera_dock_min: ESPERA_DOCK_PADRAO_MIN,
            espera_app_min: 0,
            pausado_dock_min: PAUSADO_DOCK_PADRAO_MIN,
            conversa_nova: CONVERSA_NOVA_CONFIRMAR.into(),
            tour_visto: false,
            dicas_ligadas: true,
            dicas_vistas: vec![],
            espaco_aba: None,
            dock_aba: None,
            painel_linha: true,
            idioma: crate::idioma::IDIOMA_SISTEMA.into(),
            dock_espaco: DOCK_ESPACO_TIMER.into(),
            dock_tamanho: DOCK_TAMANHO_NORMAL.into(),
            dock_max: DOCK_MAX_PADRAO,
            dock_encerrar: true,
            dock_forma: DOCK_FORMA_LINHA.into(),
            dock_mostra: DOCK_MOSTRA_TUDO.into(),
            ordem_timers: ORDEM_MINHA.into(),
            atualizar_auto: true,
            atualizacao_ultima: None,
            contar_copia: true,
            contagem_avisada: false,
            contagem_semana: None,
            contagem_versao: None,
            wsl_distros: vec![],
            total_topo: TOTAL_OS_DOIS.into(),
            varios_play: false,
            parar_play_claude: false,
            perguntar_programa_s: PERGUNTAR_PROGRAMA_PADRAO_S,
            programas_ignorados: vec![],
            programas_perguntados: vec![],
            sites_ignorados: vec![],
            programas_video: vec![],
            sites_video: vec![],
            video_teto_min: VIDEO_TETO_PADRAO_MIN,
            dock_some_tela_cheia: true,
            religar_hooks: false,
            hooks_windows_ligados: false,
            hooks_religados_em: None,
            hooks_religados_onde: None,
        }
    }
}

/// Tempos padrão (os únicos valendo sem o modo desenvolvedor).
pub const USO_PADRAO_S: u32 = 180;
pub const INATIVIDADE_PADRAO_S: u32 = 600;
pub const SESSAO_PARADA_PADRAO_S: u32 = 600;
/// No modo desenvolvedor, a inatividade vai de 1 a 30 min.
pub const INATIVIDADE_MAX_S: u32 = 30 * 60;
/// No modo desenvolvedor, uso recente e sessão parada vão de 1 min a 24 h.
pub const TEMPO_MAX_S: u32 = 24 * 60 * 60;

/// O tema que segue o sistema (Ajustes → Aparência, rodada 21; "windows" é o nome de antes).
pub const TEMA_SISTEMA: &str = "sistema";

/// Valores de `ao_fechar`.
pub const AO_FECHAR_PERGUNTAR: &str = "perguntar";
pub const AO_FECHAR_BANDEJA: &str = "bandeja";
pub const AO_FECHAR_SAIR: &str = "sair";

/// Os tempos que o "esperando você" fica à vista (Ajustes → "Esperando você"), em minutos; 0 =
/// até a virada do dia. Fora da lista, vale o padrão de cada lugar.
pub const ESPERA_OPCOES_MIN: [u32; 5] = [15, 30, 60, 120, 0];
pub const ESPERA_DOCK_PADRAO_MIN: u32 = 30;
/// Os tempos do pausado no dock recolhido (Ajustes → "Lembretes no dock"), em minutos; 0 = sai na
/// hora.
pub const PAUSADO_OPCOES_MIN: [u32; 5] = [0, 5, 10, 30, 60];
pub const PAUSADO_DOCK_PADRAO_MIN: u32 = 10;

/// Valores de `conversa_nova`.
pub const CONVERSA_NOVA_CONFIRMAR: &str = "confirmar";
pub const CONVERSA_NOVA_REGRA: &str = "regra";

/// Valores de `dock_modo`.
pub const DOCK_SEMPRE: &str = "sempre";
pub const DOCK_SO_PERGUNTAS: &str = "perguntas";

/// Valores de `dock_espaco` (rodada 24).
pub const DOCK_ESPACO_TIMER: &str = "timer";
pub const DOCK_ESPACO_TEXTO: &str = "texto";
pub const DOCK_ESPACO_COR: &str = "cor";

/// Valores de `dock_tamanho` (spec 030).
pub const DOCK_TAMANHO_NORMAL: &str = "normal";
pub const DOCK_TAMANHO_GRANDE: &str = "grande";
pub const DOCK_TAMANHO_MAIOR: &str = "maior";

/// Valores de `dock_forma` (spec 039).
pub const DOCK_FORMA_LINHA: &str = "linha";
pub const DOCK_FORMA_COLUNA: &str = "coluna";

/// Valores de `dock_mostra` (spec 039).
pub const DOCK_MOSTRA_TUDO: &str = "tudo";
pub const DOCK_MOSTRA_SIGLAS: &str = "siglas";
pub const DOCK_MOSTRA_SO_TOTAL: &str = "so_total";

/// Valores de `ordem_timers` (spec 040).
pub const ORDEM_MINHA: &str = "minha";
pub const ORDEM_USO: &str = "uso";

/// Quanto o dock cresce em cada tamanho (spec 030, a opção T1): o Normal é o de hoje, o Grande
/// 112,5% e o Maior 125%. Um nome desconhecido vale o Normal.
pub fn fator_do_dock(tamanho: &str) -> f64 {
    match tamanho {
        DOCK_TAMANHO_GRANDE => 1.125,
        DOCK_TAMANHO_MAIOR => 1.25,
        _ => 1.0,
    }
}

/// Quantos timers o dock recolhido mostra (spec 030): de 1 a 6, 4 por padrão.
pub const DOCK_MAX_OPCOES: std::ops::RangeInclusive<u32> = 1..=6;
pub const DOCK_MAX_PADRAO: u32 = 4;

/// Valores de `total_topo` (spec 003).
pub const TOTAL_OS_DOIS: &str = "os_dois";
pub const TOTAL_SOMA: &str = "soma";
pub const TOTAL_REAL: &str = "real";

/// Valores de `ao_minimizar`.
pub const AO_MINIMIZAR_PERGUNTAR: &str = "perguntar";
pub const AO_MINIMIZAR_BANDEJA: &str = "bandeja";
pub const AO_MINIMIZAR_DOCK: &str = "dock";
pub const AO_MINIMIZAR_BARRA: &str = "barra";

/// Menor valor aceito para os tempos (uso, inatividade, sessão parada):
/// zero desligaria a detecção.
pub const TEMPO_MIN_S: u32 = 60;

impl ConfigApp {
    /// Os tempos com nome para mensagens: (rótulo, valor em segundos).
    pub fn tempos(&self) -> [(&'static str, u32); 3] {
        // os nomes no idioma de agora (rodada 23)
        use crate::idioma::ta;
        [(ta("tempo.uso"), self.uso_s), (ta("tempo.inatividade"), self.inatividade_s), (ta("tempo.sessao_parada"), self.sessao_parada_s)]
    }

    /// Tempos que valem: sem o modo desenvolvedor, os padrões; com ele, os gravados, subindo para
    /// `TEMPO_MIN_S` os que estão abaixo (config antiga ou corrompida) e descendo a inatividade
    /// para `INATIVIDADE_MAX_S` e os outros para `TEMPO_MAX_S`.
    pub fn normalizada(mut self) -> ConfigApp {
        if !self.modo_dev {
            self.uso_s = USO_PADRAO_S;
            self.inatividade_s = INATIVIDADE_PADRAO_S;
            self.sessao_parada_s = SESSAO_PARADA_PADRAO_S;
            return self;
        }
        for s in [&mut self.uso_s, &mut self.inatividade_s, &mut self.sessao_parada_s] {
            *s = (*s).max(TEMPO_MIN_S);
        }
        self.inatividade_s = self.inatividade_s.min(INATIVIDADE_MAX_S);
        self.uso_s = self.uso_s.min(TEMPO_MAX_S);
        self.sessao_parada_s = self.sessao_parada_s.min(TEMPO_MAX_S);
        self
    }

    /// Algum tempo diferente do padrão?
    pub fn tempos_fora_do_padrao(&self) -> bool {
        (self.uso_s, self.inatividade_s, self.sessao_parada_s)
            != (USO_PADRAO_S, INATIVIDADE_PADRAO_S, SESSAO_PARADA_PADRAO_S)
    }

    /// Config gravada (JSON) → a que vale. Uma config de antes do modo desenvolvedor (sem o campo
    /// `modo_dev`) com tempos personalizados liga o modo sozinha, para não perder os valores.
    /// Uma de antes do `ao_minimizar` traz o `dock_ao_minimizar` para ele.
    pub fn de_json(j: &str) -> serde_json::Result<ConfigApp> {
        let v: serde_json::Value = serde_json::from_str(j)?;
        let antiga = v.get("modo_dev").is_none();
        let minimizar = match (v.get("ao_minimizar"), v.get("dock_ao_minimizar").and_then(|d| d.as_bool())) {
            (None, Some(true)) => Some(AO_MINIMIZAR_DOCK),
            (None, Some(false)) => Some(AO_MINIMIZAR_BARRA),
            _ => None,
        };
        let mut c: ConfigApp = serde_json::from_value(v)?;
        if let Some(m) = minimizar {
            c.ao_minimizar = m.into();
        }
        if antiga && c.tempos_fora_do_padrao() {
            c.modo_dev = true;
        }
        // tempo do "esperando você" fora da lista (config estragada): o padrão
        if !ESPERA_OPCOES_MIN.contains(&c.espera_dock_min) {
            c.espera_dock_min = ESPERA_DOCK_PADRAO_MIN;
        }
        if !ESPERA_OPCOES_MIN.contains(&c.espera_app_min) {
            c.espera_app_min = 0;
        }
        if !PAUSADO_OPCOES_MIN.contains(&c.pausado_dock_min) {
            c.pausado_dock_min = PAUSADO_DOCK_PADRAO_MIN;
        }
        // idioma desconhecido (config estragada): segue o Windows (rodada 23)
        if ![crate::idioma::IDIOMA_SISTEMA, crate::idioma::IDIOMA_PT, crate::idioma::IDIOMA_EN].contains(&c.idioma.as_str()) {
            c.idioma = crate::idioma::IDIOMA_SISTEMA.into();
        }
        // total do dia desconhecido (config estragada): o padrão (spec 003)
        if ![TOTAL_OS_DOIS, TOTAL_SOMA, TOTAL_REAL].contains(&c.total_topo.as_str()) {
            c.total_topo = TOTAL_OS_DOIS.into();
        }
        // espaço no dock desconhecido (config estragada): o padrão (rodada 24)
        if ![DOCK_ESPACO_TIMER, DOCK_ESPACO_TEXTO, DOCK_ESPACO_COR].contains(&c.dock_espaco.as_str()) {
            c.dock_espaco = DOCK_ESPACO_TIMER.into();
        }
        // o tamanho e os timers do dock fora das opções (config estragada): os de hoje (spec 030)
        if ![DOCK_TAMANHO_NORMAL, DOCK_TAMANHO_GRANDE, DOCK_TAMANHO_MAIOR].contains(&c.dock_tamanho.as_str()) {
            c.dock_tamanho = DOCK_TAMANHO_NORMAL.into();
        }
        if !DOCK_MAX_OPCOES.contains(&c.dock_max) {
            c.dock_max = DOCK_MAX_PADRAO;
        }
        // a forma e o que o recolhido mostra desconhecidos (config estragada): os de hoje (spec 039)
        if ![DOCK_FORMA_LINHA, DOCK_FORMA_COLUNA].contains(&c.dock_forma.as_str()) {
            c.dock_forma = DOCK_FORMA_LINHA.into();
        }
        if ![DOCK_MOSTRA_TUDO, DOCK_MOSTRA_SIGLAS, DOCK_MOSTRA_SO_TOTAL].contains(&c.dock_mostra.as_str()) {
            c.dock_mostra = DOCK_MOSTRA_TUDO.into();
        }
        // a ordem dos timers desconhecida: a da pessoa (spec 040)
        if ![ORDEM_MINHA, ORDEM_USO].contains(&c.ordem_timers.as_str()) {
            c.ordem_timers = ORDEM_MINHA.into();
        }
        // o tempo da pergunta de programa fora da lista (config estragada): 60 s (spec 016)
        if !PERGUNTAR_PROGRAMA_OPCOES.contains(&c.perguntar_programa_s) {
            c.perguntar_programa_s = PERGUNTAR_PROGRAMA_PADRAO_S;
        }
        c.programas_ignorados = ignorados_normalizados(c.programas_ignorados, crate::sites::chave_de_programa);
        c.sites_ignorados = ignorados_normalizados(c.sites_ignorados, crate::sites::dominio_de);
        c.programas_video = ignorados_normalizados(c.programas_video, crate::sites::chave_de_programa);
        c.sites_video = ignorados_normalizados(c.sites_video, crate::sites::dominio_de);
        // o teto do vídeo fora da lista (config estragada): 1 h (spec 016, rodada 2)
        if !VIDEO_TETO_OPCOES_MIN.contains(&c.video_teto_min) {
            c.video_teto_min = VIDEO_TETO_PADRAO_MIN;
        }
        c.programas_perguntados = c.programas_perguntados.iter().filter_map(|p| crate::sites::chave_de_programa(p)).collect();
        Ok(c.normalizada())
    }
}

/// A lista "Nunca contar" (ou a do vídeo sem mouse) com a chave normalizada, sem as inválidas e sem repetidas (vale a primeira).
fn ignorados_normalizados(lista: Vec<Ignorado>, chave: fn(&str) -> Option<String>) -> Vec<Ignorado> {
    let mut vistos = std::collections::BTreeSet::new();
    lista
        .into_iter()
        .filter_map(|i| chave(&i.valor).map(|valor| Ignorado { valor, nome: i.nome }))
        .filter(|i| vistos.insert(i.valor.clone()))
        .collect()
}

#[derive(Clone, Debug, PartialEq)]
pub struct ConfigMotor {
    pub fuso_min: i32,
    pub corte_min: u32,
    pub uso_ms: Ms,
    pub inatividade_ms: Ms,
    pub sessao_parada_ms: Ms,
    pub programas_claude: Vec<String>,
    pub pastas_ignoradas: Vec<String>,
    /// A conversa nova numa pasta com regra pergunta "Certo?" (`ConfigApp::conversa_nova`).
    pub confirmar_conversa_nova: bool,
    /// Um ▶ por vez (spec 003; `ConfigApp::varios_play` desligado): o ▶ num timer fecha o dos outros.
    pub um_play_por_vez: bool,
    /// O ▶ para quando o Claude termina e você sai da conversa (spec 009).
    pub play_para_com_claude: bool,
    /// Quanto tempo num programa sem regra até perguntar (spec 016); 0 nunca pergunta.
    pub perguntar_programa_ms: Ms,
    /// "Nunca contar" (spec 016): só as chaves.
    pub programas_ignorados: Vec<String>,
    pub sites_ignorados: Vec<String>,
    /// Os programas que já tiveram a pergunta (`ConfigApp::programas_perguntados`).
    pub programas_perguntados: Vec<String>,
    /// O vídeo, o curso e o jogo sem mouse (spec 016, rodada 2): só as chaves, e o teto.
    pub programas_video: Vec<String>,
    pub sites_video: Vec<String>,
    pub video_teto_ms: Ms,
}

impl ConfigMotor {
    pub fn de(cfg: &ConfigApp, fuso_min: i32) -> ConfigMotor {
        ConfigMotor {
            fuso_min,
            corte_min: cfg.corte_min,
            uso_ms: cfg.uso_s as Ms * 1000,
            inatividade_ms: cfg.inatividade_s as Ms * 1000,
            sessao_parada_ms: cfg.sessao_parada_s as Ms * 1000,
            programas_claude: cfg.programas_claude.clone(),
            pastas_ignoradas: cfg.pastas_ignoradas.clone(),
            confirmar_conversa_nova: cfg.conversa_nova != CONVERSA_NOVA_REGRA,
            um_play_por_vez: !cfg.varios_play,
            play_para_com_claude: cfg.parar_play_claude,
            perguntar_programa_ms: cfg.perguntar_programa_s as Ms * 1000,
            programas_ignorados: cfg.programas_ignorados.iter().map(|i| i.valor.clone()).collect(),
            sites_ignorados: cfg.sites_ignorados.iter().map(|i| i.valor.clone()).collect(),
            programas_perguntados: cfg.programas_perguntados.clone(),
            programas_video: cfg.programas_video.iter().map(|i| i.valor.clone()).collect(),
            sites_video: cfg.sites_video.iter().map(|i| i.valor.clone()).collect(),
            video_teto_ms: cfg.video_teto_min as Ms * 60_000,
        }
    }
}

/// Corte do dia em `HH:MM` → minutos desde a meia-noite (`"03:00"` → 180).
/// Hora com 1 ou 2 dígitos (0–23), minutos com 2 (00–59); qualquer outra coisa é `None`.
pub fn corte_de_texto(texto: &str) -> Option<u32> {
    let (h, m) = texto.trim().split_once(':')?;
    let digitos = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    if !digitos(h) || h.len() > 2 || !digitos(m) || m.len() != 2 {
        return None;
    }
    let (h, m): (u32, u32) = (h.parse().ok()?, m.parse().ok()?);
    (h < 24 && m < 60).then_some(h * 60 + m)
}

/// Minutos desde a meia-noite → `HH:MM` (180 → `"03:00"`).
pub fn texto_de_corte(min: u32) -> String {
    format!("{:02}:{:02}", (min / 60) % 24, min % 60)
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn ao_fechar_pergunta_por_padrao_e_vai_e_volta_no_json() {
        let c = ConfigApp::default();
        assert_eq!(c.ao_fechar, "perguntar");
        let j = serde_json::to_value(&c).unwrap();
        assert_eq!(j["ao_fechar"], "perguntar");
        let c2 = ConfigApp { ao_fechar: AO_FECHAR_BANDEJA.into(), ..c };
        let volta: ConfigApp = serde_json::from_str(&serde_json::to_string(&c2).unwrap()).unwrap();
        assert_eq!(volta, c2);
        // config gravada antes do campo existir: carrega com o padrão
        let velha: ConfigApp = serde_json::from_str(r#"{"tema": "claro"}"#).unwrap();
        assert_eq!((velha.ao_fechar.as_str(), velha.tema.as_str()), ("perguntar", "claro"));
    }

    #[test]
    fn ao_minimizar_pergunta_por_padrao_e_traz_o_dock_ao_minimizar() {
        assert_eq!(ConfigApp::default().ao_minimizar, "perguntar");
        assert_eq!(ConfigApp::de_json("{}").unwrap().ao_minimizar, "perguntar");
        let c = ConfigApp::de_json(r#"{"tema": "claro", "dock_ao_minimizar": true}"#).unwrap();
        assert_eq!((c.ao_minimizar.as_str(), c.tema.as_str()), ("dock", "claro"));
        assert_eq!(ConfigApp::de_json(r#"{"dock_ao_minimizar": false}"#).unwrap().ao_minimizar, "barra");
        // o campo novo vale mais que o antigo, e o antigo some ao gravar
        let c = ConfigApp::de_json(r#"{"ao_minimizar": "bandeja", "dock_ao_minimizar": true}"#).unwrap();
        assert_eq!(c.ao_minimizar, "bandeja");
        assert!(serde_json::to_value(&c).unwrap().get("dock_ao_minimizar").is_none());
    }

    #[test]
    fn idioma_novo_segue_o_sistema_e_a_config_de_antes_fica_igual() {
        assert_eq!(ConfigApp::default().idioma, "sistema");
        // a config de antes (sem o campo): os campos dela ficam, e o idioma segue o Windows
        let velha = r#"{"tema": "claro", "corte_min": 180, "dock_modo": "perguntas", "espaco_aba": 2, "painel_linha": false, "dicas_vistas": ["zerar"]}"#;
        let c = ConfigApp::de_json(velha).unwrap();
        assert_eq!(c.idioma, "sistema");
        assert_eq!((c.tema.as_str(), c.corte_min, c.dock_modo.as_str(), c.espaco_aba, c.painel_linha), ("claro", 180, "perguntas", Some(2), false));
        assert_eq!(c.dicas_vistas, ["zerar"]);
        // a escolha vai e volta no JSON
        for id in ["pt-BR", "en", "sistema"] {
            let c2 = ConfigApp { idioma: id.into(), ..c.clone() };
            assert_eq!(ConfigApp::de_json(&serde_json::to_string(&c2).unwrap()).unwrap(), c2);
        }
        // valor estragado: o sistema
        assert_eq!(ConfigApp::de_json(r#"{"idioma": "xx"}"#).unwrap().idioma, "sistema");
    }

    #[test]
    fn espaco_no_dock_comeca_so_no_timer_e_a_config_de_antes_fica_igual() {
        assert_eq!(ConfigApp::default().dock_espaco, DOCK_ESPACO_TIMER);
        // a config de antes (sem o campo): "Só o timer", e os outros campos ficam
        let velha = r#"{"tema": "escuro", "dock_situacao": false, "dock_botoes": "dois", "idioma": "en"}"#;
        let c = ConfigApp::de_json(velha).unwrap();
        assert_eq!(c.dock_espaco, "timer");
        assert_eq!((c.tema.as_str(), c.dock_situacao, c.dock_botoes.as_str(), c.idioma.as_str()), ("escuro", false, "dois", "en"));
        // as três escolhas vão e voltam no JSON
        for v in [DOCK_ESPACO_TIMER, DOCK_ESPACO_TEXTO, DOCK_ESPACO_COR] {
            let c2 = ConfigApp { dock_espaco: v.into(), ..c.clone() };
            assert_eq!(ConfigApp::de_json(&serde_json::to_string(&c2).unwrap()).unwrap(), c2);
        }
        // valor estragado: o padrão
        assert_eq!(ConfigApp::de_json(r#"{"dock_espaco": "xx"}"#).unwrap().dock_espaco, "timer");
    }

    /// Spec 030 (US 030.1 e 030.2): o tamanho do dock, quantos timers o recolhido mostra e o ■ no
    /// dock. A config de antes (sem os campos) abre igual a hoje: Normal, 4 e o ■ ligado.
    #[test]
    fn dock_configuravel_comeca_como_hoje_e_a_config_de_antes_fica_igual() {
        let d = ConfigApp::default();
        assert_eq!((d.dock_tamanho.as_str(), d.dock_max, d.dock_encerrar), (DOCK_TAMANHO_NORMAL, DOCK_MAX_PADRAO, true));
        assert_eq!(DOCK_MAX_PADRAO, 4);
        let velha = r#"{"tema": "claro", "dock_espaco": "cor", "dock_situacao": false, "modo_dev": false}"#;
        let c = ConfigApp::de_json(velha).unwrap();
        assert_eq!((c.dock_tamanho.as_str(), c.dock_max, c.dock_encerrar), ("normal", 4, true));
        assert_eq!((c.tema.as_str(), c.dock_espaco.as_str(), c.dock_situacao), ("claro", "cor", false));
        // as escolhas vão e voltam no JSON (as pontas do 1 a 6 também)
        for (tamanho, max, encerrar) in [(DOCK_TAMANHO_GRANDE, 1, false), (DOCK_TAMANHO_MAIOR, 6, true), (DOCK_TAMANHO_NORMAL, 2, false)] {
            let c2 = ConfigApp { dock_tamanho: tamanho.into(), dock_max: max, dock_encerrar: encerrar, ..c.clone() };
            assert_eq!(ConfigApp::de_json(&serde_json::to_string(&c2).unwrap()).unwrap(), c2);
        }
    }

    #[test]
    fn dock_configuravel_com_valor_estragado_volta_ao_padrao() {
        let c = ConfigApp::de_json(r#"{"modo_dev": false, "dock_tamanho": "enorme", "dock_max": 0}"#).unwrap();
        assert_eq!((c.dock_tamanho.as_str(), c.dock_max), ("normal", 4));
        assert_eq!(ConfigApp::de_json(r#"{"dock_max": 7}"#).unwrap().dock_max, 4);
        assert_eq!(ConfigApp::de_json(r#"{"dock_tamanho": "Grande"}"#).unwrap().dock_tamanho, "normal", "só o nome exato");
        assert_eq!(ConfigApp::de_json(r#"{"dock_tamanho": "maior", "dock_max": 1}"#).unwrap().dock_tamanho, "maior");
    }

    /// Spec 039 (US 039.1 e 039.5): a forma do recolhido e o que ele mostra. A config de antes (sem os
    /// campos) abre igual a hoje: em linha e com tudo; um valor desconhecido também.
    #[test]
    fn a_forma_e_o_que_o_dock_mostra_comecam_como_hoje() {
        let d = ConfigApp::default();
        assert_eq!((d.dock_forma.as_str(), d.dock_mostra.as_str()), (DOCK_FORMA_LINHA, DOCK_MOSTRA_TUDO));
        let velha = r#"{"tema": "claro", "dock_tamanho": "maior", "dock_max": 6, "modo_dev": false}"#;
        let c = ConfigApp::de_json(velha).unwrap();
        assert_eq!((c.dock_forma.as_str(), c.dock_mostra.as_str()), ("linha", "tudo"));
        assert_eq!((c.tema.as_str(), c.dock_tamanho.as_str(), c.dock_max), ("claro", "maior", 6));
        // as escolhas vão e voltam no JSON, em todas as combinações
        for forma in [DOCK_FORMA_LINHA, DOCK_FORMA_COLUNA] {
            for mostra in [DOCK_MOSTRA_TUDO, DOCK_MOSTRA_SIGLAS, DOCK_MOSTRA_SO_TOTAL] {
                let c2 = ConfigApp { dock_forma: forma.into(), dock_mostra: mostra.into(), ..c.clone() };
                assert_eq!(ConfigApp::de_json(&serde_json::to_string(&c2).unwrap()).unwrap(), c2);
            }
        }
        // estragada: cada campo volta ao de hoje, sem mexer no outro
        let c = ConfigApp::de_json(r#"{"dock_forma": "Coluna", "dock_mostra": "siglas"}"#).unwrap();
        assert_eq!((c.dock_forma.as_str(), c.dock_mostra.as_str()), ("linha", "siglas"), "só o nome exato");
        let c = ConfigApp::de_json(r#"{"dock_forma": "coluna", "dock_mostra": "so total"}"#).unwrap();
        assert_eq!((c.dock_forma.as_str(), c.dock_mostra.as_str()), ("coluna", "tudo"));
    }

    /// Spec 040 (US 040.4): a ordem dos timers começa na da pessoa, também na config de antes e na
    /// estragada, e a escolha vai e volta no JSON.
    #[test]
    fn a_ordem_dos_timers_comeca_na_da_pessoa() {
        assert_eq!(ConfigApp::default().ordem_timers, ORDEM_MINHA);
        assert_eq!(ConfigApp::de_json(r#"{"tema": "claro"}"#).unwrap().ordem_timers, "minha");
        assert_eq!(ConfigApp::de_json(r#"{"ordem_timers": "sorteio"}"#).unwrap().ordem_timers, "minha");
        let c = ConfigApp { ordem_timers: ORDEM_USO.into(), ..Default::default() };
        assert_eq!(ConfigApp::de_json(&serde_json::to_string(&c).unwrap()).unwrap().ordem_timers, "uso");
    }

    #[test]
    fn fator_do_dock_por_tamanho() {
        assert_eq!(fator_do_dock(DOCK_TAMANHO_NORMAL), 1.0);
        assert_eq!(fator_do_dock(DOCK_TAMANHO_GRANDE), 1.125);
        assert_eq!(fator_do_dock(DOCK_TAMANHO_MAIOR), 1.25);
        // desconhecido: o de hoje
        assert_eq!(fator_do_dock("enorme"), 1.0);
        assert_eq!(fator_do_dock(""), 1.0);
    }

    /// Spec 038 (US 038.1): a aba do dock é só dele (`dock_aba`), em "Todos" (nula) por padrão e na
    /// config de antes; a da janela principal (`espaco_aba`) fica como estava.
    #[test]
    fn aba_do_dock_comeca_em_todos_e_a_config_de_antes_fica_igual() {
        assert_eq!(ConfigApp::default().dock_aba, None);
        let velha = r#"{"tema": "claro", "espaco_aba": 2, "dock_espaco": "cor", "corte_min": 120}"#;
        let c = ConfigApp::de_json(velha).unwrap();
        assert_eq!(c.dock_aba, None);
        assert_eq!((c.tema.as_str(), c.espaco_aba, c.dock_espaco.as_str(), c.corte_min), ("claro", Some(2), "cor", 120));
        // vai e volta no JSON, sem mexer na aba da janela principal
        let c2 = ConfigApp { dock_aba: Some(3), ..c };
        let volta = ConfigApp::de_json(&serde_json::to_string(&c2).unwrap()).unwrap();
        assert_eq!(volta, c2);
        assert_eq!((volta.dock_aba, volta.espaco_aba), (Some(3), Some(2)));
    }

    #[test]
    fn atualizar_comeca_ligado_e_a_config_de_antes_fica_igual() {
        let d = ConfigApp::default();
        assert!(d.atualizar_auto);
        assert_eq!(d.atualizacao_ultima, None);
        // a config de antes (sem os dois campos): a busca automática ligada, nunca buscou
        let velha = r#"{"tema": "claro", "dock_espaco": "cor", "idioma": "en", "corte_min": 120}"#;
        let c = ConfigApp::de_json(velha).unwrap();
        assert!(c.atualizar_auto);
        assert_eq!(c.atualizacao_ultima, None);
        assert_eq!((c.tema.as_str(), c.dock_espaco.as_str(), c.idioma.as_str(), c.corte_min), ("claro", "cor", "en", 120));
        // os dois vão e voltam no JSON
        let c2 = ConfigApp { atualizar_auto: false, atualizacao_ultima: Some(1_800_000_000_000), ..c };
        assert_eq!(ConfigApp::de_json(&serde_json::to_string(&c2).unwrap()).unwrap(), c2);
    }

    #[test]
    fn config_antiga_com_teto_da_leitura_carrega_e_some_ao_gravar() {
        let velha: ConfigApp =
            serde_json::from_str(r#"{"uso_s": 120, "teto_leitura_s": 1200, "tema": "claro"}"#).unwrap();
        assert_eq!((velha.uso_s, velha.tema.as_str()), (120, "claro"));
        let j = serde_json::to_value(&velha).unwrap();
        assert!(j.get("teto_leitura_s").is_none());
    }

    #[test]
    fn sem_modo_dev_os_tempos_sao_os_padroes() {
        let c = ConfigApp { uso_s: 60, inatividade_s: 120, sessao_parada_s: 3600, ..ConfigApp::default() };
        assert!(!c.modo_dev, "desligado por padrão");
        let n = c.clone().normalizada();
        assert_eq!((n.uso_s, n.inatividade_s, n.sessao_parada_s), (180, 600, 600));
        // com o modo dev, valem os gravados
        let n = ConfigApp { modo_dev: true, ..c }.normalizada();
        assert_eq!((n.uso_s, n.inatividade_s, n.sessao_parada_s), (60, 120, 3600));
    }

    #[test]
    fn modo_dev_sobe_o_minimo_e_limita_a_inatividade_a_30_min() {
        let c = ConfigApp { modo_dev: true, uso_s: 0, inatividade_s: 24 * 3600, sessao_parada_s: 59, ..ConfigApp::default() };
        let n = c.normalizada();
        assert_eq!((n.uso_s, n.inatividade_s, n.sessao_parada_s), (60, 1800, 60));
        let n = ConfigApp { modo_dev: true, inatividade_s: 0, ..ConfigApp::default() }.normalizada();
        assert_eq!(n.inatividade_s, 60);
    }

    #[test]
    fn modo_dev_limita_uso_e_sessao_parada_a_24_h() {
        let n = ConfigApp { modo_dev: true, uso_s: 100_000, sessao_parada_s: 9_999_999, ..ConfigApp::default() }.normalizada();
        assert_eq!((n.uso_s, n.sessao_parada_s), (86_400, 86_400));
    }

    #[test]
    fn config_antiga_com_tempos_personalizados_liga_o_modo_dev() {
        // de antes do modo dev, com a inatividade mudada: liga sozinho e guarda os valores
        let c = ConfigApp::de_json(r#"{"inatividade_s": 300, "uso_s": 120, "tema": "claro"}"#).unwrap();
        assert!(c.modo_dev);
        assert_eq!((c.uso_s, c.inatividade_s, c.sessao_parada_s, c.tema.as_str()), (120, 300, 600, "claro"));
        // de antes do modo dev, com os padrões: fica desligado
        let c = ConfigApp::de_json(r#"{"inatividade_s": 600, "uso_s": 180, "sessao_parada_s": 600}"#).unwrap();
        assert!(!c.modo_dev);
        assert!(!ConfigApp::de_json("{}").unwrap().modo_dev);
        // com o campo gravado (desligado de propósito): valem os padrões
        let c = ConfigApp::de_json(r#"{"modo_dev": false, "inatividade_s": 300}"#).unwrap();
        assert_eq!((c.modo_dev, c.inatividade_s), (false, 600));
        // inatividade antiga acima de 30 min: liga e desce para 30
        assert_eq!(ConfigApp::de_json(r#"{"inatividade_s": 86400}"#).unwrap().inatividade_s, 1800);
        assert!(ConfigApp::de_json("{ quebrado").is_err());
    }

    #[test]
    fn situacao_no_dock_ligada_por_padrao_e_config_antiga_sem_os_campos_novos() {
        let c = ConfigApp::default();
        assert!(c.dock_situacao);
        let velha: ConfigApp = serde_json::from_str(r#"{"tema": "claro"}"#).unwrap();
        assert!(velha.dock_situacao);
        assert!(!velha.modo_dev);
    }

    #[test]
    fn config_corte_hhmm() {
        assert_eq!(corte_de_texto("03:00"), Some(180));
        assert_eq!(corte_de_texto("25:00"), None);
        assert_eq!(texto_de_corte(180), "03:00");
        assert_eq!(corte_de_texto("00:00"), Some(0));
        assert_eq!(corte_de_texto(" 23:59 "), Some(23 * 60 + 59));
        assert_eq!(corte_de_texto("3:30"), Some(210));
        for ruim in ["", "03", "03:0", "03:60", "24:00", "-1:00", "a:00", "03:00:00", "003:00", "+3:00"] {
            assert_eq!(corte_de_texto(ruim), None, "{ruim:?}");
        }
        assert_eq!(texto_de_corte(0), "00:00");
        assert_eq!(texto_de_corte(23 * 60 + 59), "23:59");
    }

    #[test]
    fn dock_sempre_a_vista_por_padrao_tambem_na_config_que_ja_existe() {
        assert_eq!(ConfigApp::default().dock_modo, DOCK_SEMPRE);
        let velha = ConfigApp::de_json(r#"{"tema":"claro","dock_botoes":"dois","modo_dev":false}"#).unwrap();
        assert_eq!((velha.dock_modo.as_str(), velha.tema.as_str()), (DOCK_SEMPRE, "claro"));
        let c = ConfigApp { dock_modo: DOCK_SO_PERGUNTAS.into(), ..ConfigApp::default() };
        let volta = ConfigApp::de_json(&serde_json::to_string(&c).unwrap()).unwrap();
        assert_eq!(volta.dock_modo, DOCK_SO_PERGUNTAS);
    }

    #[test]
    fn esperando_voce_30_min_no_dock_e_ate_a_virada_no_app_por_padrao() {
        let c = ConfigApp::default();
        assert_eq!((c.espera_dock_min, c.espera_app_min), (30, 0));
        let velha = ConfigApp::de_json(r#"{"tema":"claro","modo_dev":false}"#).unwrap();
        assert_eq!((velha.espera_dock_min, velha.espera_app_min), (30, 0));
        let c = ConfigApp::de_json(r#"{"modo_dev":false,"espera_dock_min":120,"espera_app_min":15}"#).unwrap();
        assert_eq!((c.espera_dock_min, c.espera_app_min), (120, 15));
        let c = ConfigApp::de_json(r#"{"modo_dev":false,"espera_dock_min":7,"espera_app_min":99}"#).unwrap();
        assert_eq!((c.espera_dock_min, c.espera_app_min), (30, 0), "fora da lista: o padrão");
    }

    #[test]
    fn pausado_fica_10_min_no_dock_por_padrao() {
        assert_eq!(ConfigApp::default().pausado_dock_min, 10);
        assert_eq!(ConfigApp::de_json(r#"{"modo_dev":false}"#).unwrap().pausado_dock_min, 10, "config antiga");
        assert_eq!(ConfigApp::de_json(r#"{"modo_dev":false,"pausado_dock_min":0}"#).unwrap().pausado_dock_min, 0);
        assert_eq!(ConfigApp::de_json(r#"{"modo_dev":false,"pausado_dock_min":7}"#).unwrap().pausado_dock_min, 10);
    }

    /// Specs 003 e 009: a config de antes fica com os padrões (os dois, um ▶ por vez, o ▶ seu); o
    /// total desconhecido vira o padrão.
    #[test]
    fn total_do_dia_e_o_play_vem_com_os_padroes() {
        let c = ConfigApp::de_json(r#"{"modo_dev":false}"#).unwrap();
        assert_eq!((c.total_topo.as_str(), c.varios_play, c.parar_play_claude), (TOTAL_OS_DOIS, false, false));
        // spec 036: a config de antes fica sem religar sozinho e sem o Windows marcado como ligado
        assert_eq!((c.religar_hooks, c.hooks_windows_ligados, c.hooks_religados_em), (false, false, None));
        let m = ConfigMotor::de(&c, 0);
        assert!(m.um_play_por_vez && !m.play_para_com_claude);
        assert_eq!(ConfigApp::de_json(r#"{"modo_dev":false,"total_topo":"x"}"#).unwrap().total_topo, TOTAL_OS_DOIS);
        assert_eq!(ConfigApp::de_json(r#"{"modo_dev":false,"total_topo":"real"}"#).unwrap().total_topo, TOTAL_REAL);
        let c = ConfigApp::de_json(r#"{"modo_dev":false,"varios_play":true,"parar_play_claude":true}"#).unwrap();
        let m = ConfigMotor::de(&c, 0);
        assert!(!m.um_play_por_vez && m.play_para_com_claude);
    }

    #[test]
    fn perguntar_programa_fora_da_lista_vira_60() {
        assert_eq!(ConfigApp::default().perguntar_programa_s, 60);
        for ok in PERGUNTAR_PROGRAMA_OPCOES {
            let c = ConfigApp::de_json(&format!(r#"{{"modo_dev":false,"perguntar_programa_s":{ok}}}"#)).unwrap();
            assert_eq!(c.perguntar_programa_s, ok);
        }
        let c = ConfigApp::de_json(r#"{"modo_dev":false,"perguntar_programa_s":45}"#).unwrap();
        assert_eq!(c.perguntar_programa_s, 60);
    }

    #[test]
    fn config_antiga_abre_com_os_padroes() {
        let c = ConfigApp::de_json(r#"{"modo_dev":false,"total_topo":"real"}"#).unwrap();
        assert_eq!(c.perguntar_programa_s, 60);
        assert!(c.programas_ignorados.is_empty() && c.sites_ignorados.is_empty());
    }

    #[test]
    fn ignorados_normalizados_sem_repetir() {
        let j = r#"{"modo_dev":false,
            "programas_ignorados":[{"valor":"C:\\x\\Explorer.EXE","nome":"Explorer"},{"valor":"explorer","nome":"de novo"},{"valor":"","nome":"vazio"},{"valor":"krita","nome":"Krita"}],
            "sites_ignorados":[{"valor":"https://www.YouTube.com/x","nome":"YouTube"},{"valor":"youtube.com","nome":"outra vez"},{"valor":"buscar algo","nome":"ruim"},{"valor":"m.youtube.com","nome":"Mobile"}]}"#;
        let c = ConfigApp::de_json(j).unwrap();
        assert_eq!(
            c.programas_ignorados,
            vec![Ignorado { valor: "explorer".into(), nome: "Explorer".into() }, Ignorado { valor: "krita".into(), nome: "Krita".into() }]
        );
        assert_eq!(
            c.sites_ignorados,
            vec![Ignorado { valor: "youtube.com".into(), nome: "YouTube".into() }, Ignorado { valor: "m.youtube.com".into(), nome: "Mobile".into() }]
        );
        // ida e volta pelo JSON
        let c2 = ConfigApp::de_json(&serde_json::to_string(&c).unwrap()).unwrap();
        assert_eq!(c2, c);
    }

    /// Spec 016, rodada 2: a config de antes abre com as listas vazias, 1 h e o dock que some na tela
    /// cheia; a lista do vídeo é normalizada como a do "Nunca contar", e o teto só vale na lista.
    #[test]
    fn video_sem_mouse_e_dock_na_tela_cheia() {
        let c = ConfigApp::de_json(r#"{"modo_dev":false}"#).unwrap();
        assert!(c.programas_video.is_empty() && c.sites_video.is_empty());
        assert_eq!((c.video_teto_min, c.dock_some_tela_cheia), (60, true));
        for (lido, vale) in [(30, 30), (60, 60), (120, 120), (0, 60), (45, 60)] {
            let c = ConfigApp::de_json(&format!(r#"{{"modo_dev":false,"video_teto_min":{lido}}}"#)).unwrap();
            assert_eq!(c.video_teto_min, vale);
        }
        let j = r#"{"modo_dev":false,"dock_some_tela_cheia":false,
            "programas_video":[{"valor":"C:\\x\\VLC.exe","nome":"VLC"},{"valor":"vlc","nome":"de novo"}],
            "sites_video":[{"valor":"https://www.exemplo.com/curso","nome":"Curso"},{"valor":"buscar algo","nome":"ruim"}]}"#;
        let c = ConfigApp::de_json(j).unwrap();
        assert_eq!(c.programas_video, vec![Ignorado { valor: "vlc".into(), nome: "VLC".into() }]);
        assert_eq!(c.sites_video, vec![Ignorado { valor: "exemplo.com".into(), nome: "Curso".into() }]);
        assert!(!c.dock_some_tela_cheia);
        assert_eq!(ConfigApp::de_json(&serde_json::to_string(&c).unwrap()).unwrap(), c);
    }

    #[test]
    fn config_motor_leva_os_ignorados_e_o_tempo() {
        let c = ConfigApp {
            perguntar_programa_s: 120,
            programas_video: vec![Ignorado { valor: "vlc".into(), nome: "VLC".into() }],
            sites_video: vec![Ignorado { valor: "exemplo.com".into(), nome: "exemplo.com".into() }],
            video_teto_min: 30,
            programas_ignorados: vec![Ignorado { valor: "explorer".into(), nome: "Explorer".into() }],
            sites_ignorados: vec![Ignorado { valor: "youtube.com".into(), nome: "YouTube".into() }],
            ..ConfigApp::default()
        };
        let m = ConfigMotor::de(&c, 0);
        assert_eq!(m.perguntar_programa_ms, 120_000);
        assert_eq!((m.programas_ignorados, m.sites_ignorados), (vec!["explorer".to_string()], vec!["youtube.com".to_string()]));
        assert_eq!((m.programas_video, m.sites_video, m.video_teto_ms), (vec!["vlc".to_string()], vec!["exemplo.com".to_string()], 30 * 60_000));
        assert_eq!(ConfigMotor::de(&ConfigApp::default(), 0).perguntar_programa_ms, 60_000);
        assert_eq!(ConfigMotor::de(&ConfigApp { perguntar_programa_s: 0, ..ConfigApp::default() }, 0).perguntar_programa_ms, 0);
    }
}
