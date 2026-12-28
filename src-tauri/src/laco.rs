// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! Laço de 5 s: fila dos hooks → motor, nomes das sessões, amostra do Windows (com a conversa
//! aberta no app do Claude, os sinais do Chat e, spec 016, o programa e o site em foco), tique.
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::Path;
use std::time::Duration;

use nucleo::claude_registros::LeitorDoNome;
use nucleo::diagnostico_leitura::Lentas;
use nucleo::motor::{Amostra, ChatAberto, Conversa, Foco, SinaisDoChat};
use nucleo::sites::{e_navegador, janela_anonima, le_o_site};
use nucleo::tempo::Ms;
use sinais::conversa::{e_app_do_claude, ConversaLida, LeitorConversa, MemoriaDaBarra, SinaisChat, LIMITE_CONSULTA};
use sinais::JanelaInfo;
use tauri::{AppHandle, Emitter, Manager};

use crate::estado_app::{agora_ms, eventos_aceitos, fuso_local, trava, Conferido, Estado};
use crate::{bandeja, janelas};

pub const INTERVALO: Duration = Duration::from_secs(5);
/// Com o app aberto, a cópia do hook (`.worktimer\bin`) é conferida de tempos em tempos: se
/// estava em uso na abertura, a versão nova entra sem esperar o app reabrir.
pub const CONFERIR_HOOK: Duration = Duration::from_secs(30 * 60);
/// A conferência dos trechos abertos, banco × motor (spec 007, `Nucleo::conferir_abertos`).
pub const CONFERIR_ABERTOS_A_CADA: Duration = Duration::from_secs(60);
pub const EVENTO_MUDOU: &str = "estado-mudou";
/// O executável do Chronn, normalizado (o `mainBinaryName` do `tauri.conf.json`).
const PROCESSO_DO_CHRONN: &str = "work-timer";

/// A janela é do Chronn? A deste processo ou a de outro: a de exemplo (spec 026) e a do perfil de
/// teste ficam abertas ao lado do de uso, que não pode perguntar "Em qual timer contar?" por elas.
fn e_do_chronn(j: &JanelaInfo, proprio_pid: u32) -> bool {
    j.pid == proprio_pid || j.processo == PROCESSO_DO_CHRONN
}

/// A amostra do motor a partir da janela em uso. As janelas do próprio app (principal e dock)
/// são neutras; no app do Claude, a conversa aberta e o "escrevendo" (o foco na caixa de mensagem
/// dela) vêm da mesma consulta de UI Automation (`ler_conversa`, que só roda nesse caso). O
/// título da conversa fica só em memória; o texto da caixa nunca é lido. Spec 034: a página do
/// Code traz o id da sessão no app, e `sessao_do_app` dá o id da sessão do Claude Code dele (os
/// metadados do app).
pub fn amostra_de(
    agora: Ms,
    ocioso_ms: Ms,
    janela: Option<JanelaInfo>,
    ler_conversa: impl FnOnce(isize, bool) -> Option<ConversaLida>,
    sessao_do_app: impl FnOnce(&str) -> Option<String>,
) -> Amostra {
    let Some(j) = janela else {
        return Amostra { t: agora, ocioso_ms, ..Default::default() };
    };
    let neutra = e_do_chronn(&j, std::process::id());
    let (conversa, escrevendo) = if !neutra && e_app_do_claude(&j) {
        // o elemento com foco só é consultado com a janela do Claude em foco
        let lida = ler_conversa(j.hwnd, j.em_foco);
        let escrevendo = lida.as_ref().is_some_and(|c| c.escrevendo);
        let conversa = match lida {
            // a conversa do Chat: o id do endereço e o título (rodada 27)
            Some(ConversaLida { titulo, chat: Some(id), .. }) => Conversa::Chat { id, titulo },
            // spec 034: a sessão pelo id da página; sem ele nos metadados, pelo título (vazio: o
            // nome da página num formato que não conhecemos, "não sei")
            Some(ConversaLida { titulo, pagina: Some(p), .. }) => match sessao_do_app(&p) {
                Some(sessao) => Conversa::Code { sessao, titulo },
                None if titulo.trim().is_empty() => Conversa::App(None),
                None => Conversa::App(Some(titulo)),
            },
            lida => Conversa::App(lida.map(|c| c.titulo).filter(|t| !t.trim().is_empty())),
        };
        (conversa, escrevendo)
    } else {
        (Conversa::PeloTitulo, false)
    };
    Amostra {
        t: agora,
        ocioso_ms,
        processo: Some(j.processo),
        titulo: Some(j.titulo),
        conversa,
        escrevendo,
        neutra,
        em_foco: j.em_foco,
        reuniao_ativa: false,
        chat: None,
        // o HWND (rodada 28): só em memória, para ligar a sessão do terminal à janela
        janela: Some(j.hwnd),
        foco: None,
        foco_de_fora: None,
        sob_mouse: None,
        controle_ms: None,
    }
}

/// Spec 016: o foco da amostra a partir da janela com o foco do Windows (`j`, com o mesmo HWND da
/// janela em uso quando ela é a do foco). A janela do Chronn (`proprio_pid`) é neutra e não pede
/// nada. O título só serve para reconhecer a janela anônima (`janela_anonima`), aqui, e não entra
/// no `Foco`. A barra de endereço (`ler_site`, que devolve só o domínio) só é lida num navegador
/// que lê o site (`le_o_site`: na 0.7.0, só o Edge; revisão final I2) e que não está numa janela
/// anônima; nos outros, o foco fica sem site (o navegador conta inteiro, como um programa).
/// `nome`: o nome amigável; `tela_cheia`: a janela cobre o monitor.
pub fn foco_de(
    j: Option<JanelaInfo>,
    proprio_pid: u32,
    nome: impl FnOnce(&JanelaInfo) -> String,
    tela_cheia: impl FnOnce(&JanelaInfo) -> bool,
    ler_site: impl FnOnce(&JanelaInfo) -> Option<String>,
) -> Option<Foco> {
    let j = j?;
    if e_do_chronn(&j, proprio_pid) {
        return Some(Foco { processo: j.processo, janela: j.hwnd, neutra: true, ..Default::default() });
    }
    let anonima = janela_anonima(&j.processo, &j.titulo);
    let site = if le_o_site(&j.processo) && !anonima { ler_site(&j) } else { None };
    Some(Foco { nome: nome(&j), tela_cheia: tela_cheia(&j), site, anonima, janela: j.hwnd, neutra: false, processo: j.processo, coberta: false })
}

/// As janelas de fora que a linha "agora" olha com o Chronn em foco (spec 016,
/// `sinais::janelas_de_fora`): a última que teve o foco e a debaixo do mouse. A lista aberta de um
/// campo do próprio Chronn é do processo do WebView2, e não de um programa.
pub fn janelas_do_agora(
    foco: Option<&JanelaInfo>,
    em_uso: Option<&JanelaInfo>,
    ultima: impl FnOnce() -> Option<isize>,
    janela: impl Fn(isize) -> Option<JanelaInfo>,
    proprio_pid: u32,
) -> (Option<JanelaInfo>, Option<JanelaInfo>) {
    let fora = |j: &JanelaInfo| crate::programas::do_shell(&j.classe) || j.processo == "msedgewebview2" || e_do_chronn(j, proprio_pid);
    sinais::janelas_de_fora(foco, em_uso, ultima, janela, proprio_pid, fora)
}

/// Lê (`ler`: `foco_de`) as janelas de fora na amostra. A debaixo do mouse só quando a linha precisa
/// dela (`agora_pede_o_mouse`): a barra de endereço de um navegador por onde o mouse só passou não é
/// lida à toa.
pub fn ler_as_de_fora(
    estado: &Estado,
    a: &mut Amostra,
    (ultima, sob_mouse): (Option<JanelaInfo>, Option<JanelaInfo>),
    mut ler: impl FnMut(Option<JanelaInfo>) -> Option<Foco>,
) {
    a.foco_de_fora = ler(ultima);
    if sob_mouse.is_some() && trava(estado).motor.agora_pede_o_mouse(a.foco_de_fora.as_ref()) {
        a.sob_mouse = ler(sob_mouse);
    }
}

/// Os sinais do Chat lidos na janela do app do Claude, para o motor (os títulos ficam em memória).
pub fn sinais_para_o_motor(s: SinaisChat) -> SinaisDoChat {
    SinaisDoChat {
        aba_do_chat: s.aba_do_chat,
        aberta: s.aberta.map(|a| ChatAberto { id: a.id, titulo: a.titulo, parando: a.parando }),
        rodando: s.rodando,
        barra: s.barra,
        repetidos: s.repetidos,
    }
}

/// Um ciclo do laço (sem Tauri, testável), sem as filas do WSL. Devolve se algo mudou.
#[cfg(test)]
pub fn ciclo(estado: &Estado, fila: &Path, amostra: Amostra) -> Result<bool, String> {
    ciclo_com_wsl(estado, fila, &[], amostra)
}

/// Um ciclo do laço com as filas das distros do WSL ligadas e rodando (`filas_wsl`: a distro e o
/// caminho da fila dela pelo Windows; rodada 28), lidas logo depois da do Windows. Devolve se algo
/// mudou. A trava é solta enquanto os títulos, os transcripts e as pastas das perguntas são lidos
/// do disco.
pub fn ciclo_com_wsl(estado: &Estado, fila: &Path, filas_wsl: &[(String, std::path::PathBuf)], mut amostra: Amostra) -> Result<bool, String> {
    let agora = amostra.t;
    let mut mudou = false;
    // a primeira gravação que falhou (A21): o ciclo segue até o fim (o motor precisa de todas as
    // amostras, senão a falta delas parece o PC dormindo), as mudanças esperam no núcleo e o erro
    // volta no fim
    let mut erro: Option<String> = None;

    // 1. fila de eventos dos hooks
    let ler = {
        let mut n = trava(estado);
        // sem banco (a troca falhou de vez): nada é lido nem gravado
        n.checar_banco()?;
        n.repetir_hook_json();
        // o relógio que voltou para trás (spec 007): antes das filas, para os eventos delas valerem
        let rel = n.motor.relogio(agora);
        // aqui também entra no banco o que ficou esperando do ciclo ou do comando de antes
        let esperava = n.tem_pendentes();
        n.aplicar_no_ciclo(&rel, &mut erro);
        mudou |= !rel.is_empty() || (esperava && erro.is_none());
        // Arquivo recriado/encolhido (ou que não existe mais): recomeça do início. Com outro erro ao
        // olhar (um antivírus, o disco), não: a fila seria relida do zero e contaria de novo (N22);
        // ela fica para o próximo ciclo
        let olhou = match std::fs::metadata(fila) {
            Ok(m) => Ok(m.len()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(0),
            Err(e) => Err(e.to_string()),
        };
        if olhou.as_ref().is_ok_and(|tamanho| *tamanho < n.fila_offset) {
            n.fila_offset = 0;
        }
        // o evento com o instante fora da faixa em volta de agora é pulado (spec 007): a linha foi
        // lida, e o offset anda como sempre. A conversa que não está na memória vem do banco antes
        // (N20); sem conseguir, os eventos ficam para o próximo ciclo
        let lidos = olhou.and_then(|_| fila::ler_novos(fila, n.fila_offset).map_err(|e| e.to_string())).and_then(|(evs, novo)| {
            let evs = eventos_aceitos(evs, agora);
            n.lembrar_sessoes(evs.iter().map(|e| e.sessao.as_str()))?;
            Ok((evs, novo))
        });
        match lidos {
            Ok((evs, novo)) => {
                let mut mud = vec![];
                for ev in &evs {
                    mud.extend(n.motor.evento(ev));
                }
                n.aplicar_no_ciclo(&mud, &mut erro);
                // os eventos já estão no motor: a leitura segue daqui, também com o banco preso
                n.fila_offset = novo;
                // Fila lida inteira e grande demais: esvazia e recomeça do zero. Com o banco preso,
                // não: os eventos dela ainda podem ser precisos ao abrir de novo.
                if erro.is_none() {
                    match fila::esvaziar_se_lida(fila, novo, fila::LIMITE_FILA) {
                        Ok(true) => n.fila_offset = 0,
                        Ok(false) => {}
                        Err(e) => crate::avisos::problema(&format!("erro esvaziando a fila: {e}")),
                    }
                    erro = n.gravar_offsets().err();
                }
                mudou |= !mud.is_empty();
            }
            Err(e) => crate::avisos::problema(&format!("erro lendo a fila: {e}")),
        }
        // as filas do WSL (rodada 28): a distro que parou no meio só não é lida, sem erro na tela
        for (distro, caminho) in filas_wsl {
            match n.ler_fila_da_distro(distro, caminho, agora) {
                Ok(m) => mudou |= m,
                Err(e) => log_debug!("worktimer: erro lendo a fila do WSL ({distro}): {e}"),
            }
        }
        (n.titulos_a_ler(agora), n.transcripts_a_conferir(agora), n.pastas_a_ler(agora))
    };
    let (ler, fins, pastas) = ler;

    // 2. nomes das sessões (fora da trava; cache no Nucleo)
    // o fim dos transcripts (o stop na conversa e as tarefas em segundo plano), também fora da
    // trava: cada leitor lê para a frente o que foi acrescentado
    let fins: Vec<(String, nucleo::fim_do_transcript::LeitorDoTranscript, Option<Option<Ms>>)> = fins
        .into_iter()
        .map(|(id, caminho, mut leitor)| {
            let r = leitor.ler(&caminho, agora);
            (id, leitor, r)
        })
        .collect();
    // o nome e, sem a conta do hook, a conta (0.6.1), lidos para a frente pelo leitor de cada
    // sessão (spec 012: só o acrescentado); o transcript do WSL só com a distro rodando
    // (`titulos_a_ler` confere o `pode_tocar`)
    let nomes: Vec<(String, LeitorDoNome)> = ler
        .into_iter()
        .map(|(id, caminho, quer_conta, mut leitor)| {
            leitor.ler(&caminho, quer_conta);
            (id, leitor)
        })
        .collect();
    let lidos: Vec<(String, Option<String>)> = nomes.iter().map(|(id, l)| (id.clone(), l.registro().titulo)).collect();

    // as subpastas das pastas das perguntas de sessão nova (o aviso "vários projetos"), também fora
    // da trava (spec 008): a pasta de rede e a do WSL parado nem são lidas (`ler_varios`)
    let varios: Vec<(String, Option<bool>)> = pastas
        .into_iter()
        .map(|p| {
            let v = crate::estado_app::ler_varios(&p);
            (p, v)
        })
        .collect();

    // 3–5. amostra, tique e gravação
    let mut n = trava(estado);
    let escrevia = n.motor.escrevendo_agora();
    // o "vários projetos" que mudou só muda o aviso: a tela precisa saber
    let varios = n.aplicar_varios(varios, agora);
    // os leitores voltam ao núcleo, com a conta lida
    let mut mud = n.aplicar_contas(nomes);
    mud.extend(n.aplicar_titulos(lidos, agora));
    let segundo_plano = (n.motor.segundo_plano.clone(), n.motor.tarefas.clone());
    mud.extend(n.aplicar_fins(fins, agora));
    // entrar ou sair do "segundo plano" (ou uma tarefa nova, que muda o "até quando" da etiqueta
    // "tarefa rodando"; spec 035) só muda a etiqueta: a tela precisa saber
    let etiqueta_fim = (&n.motor.segundo_plano, &n.motor.tarefas) != (&segundo_plano.0, &segundo_plano.1);
    // spec 016 (revisão final I1): a linha "agora" (o foco que não conta) e as etiquetas "pausado
    // até sair" e "encerrado hoje" mudam com o foco e com a trava que solta, sem `Mudanca`
    let foco_antes = (n.motor.agora_do_foco(), nucleo::snapshot::parado_no_foco_agora(&n.motor));
    n.lembrar_chat(&mut amostra);
    mud.extend(n.motor.amostra(&amostra));
    mud.extend(n.motor.tique(agora));
    n.aplicar_no_ciclo(&mud, &mut erro);
    if let Some(e) = erro {
        return Err(e);
    }
    n.gravar_tique(agora)?;
    // "Zerar sozinho na virada" (ligado): o corte do dia zera os timers
    let zerou = n.zerar_na_virada(agora)?;
    // o "esperando você" vence sem evento nenhum (1 h depois de terminar): a tela precisa saber
    let esperas = n.esperas_mudaram(agora);
    // "lendo" ↔ "escrevendo" só muda a etiqueta: nenhuma `Mudanca`, mas a tela precisa saber
    let etiqueta = n.motor.escrevendo_agora() != escrevia;
    let foco = foco_antes != (n.motor.agora_do_foco(), nucleo::snapshot::parado_no_foco_agora(&n.motor));
    Ok(mudou || !mud.is_empty() || esperas || etiqueta || zerou || etiqueta_fim || varios || foco)
}

/// Spec 001: a amostra (já aplicada no motor) e as consultas lentas dela vão para o diagnóstico
/// da leitura no app do Claude; o arquivo `diagnostico-leitura.json` é gravado fora da trava, no
/// máximo uma vez por minuto (ou na hora, se o estado mudou). Devolve se o estado mudou.
pub fn diagnosticar(estado: &Estado, a: &Amostra, lentas: Lentas, arquivo: &Path) -> bool {
    let (mudou, texto) = {
        let mut n = trava(estado);
        let mudou = n.registrar_leitura_app(a, lentas);
        (mudou, n.diag_leitura.para_gravar(a.t, mudou))
    };
    if let Some(t) = texto {
        // grava ao lado e troca, para nunca deixar o arquivo pela metade
        let tmp = arquivo.with_extension("json.tmp");
        if let Err(e) = std::fs::write(&tmp, t).and_then(|_| std::fs::rename(&tmp, arquivo)) {
            log_debug!("worktimer: diagnóstico da leitura: {e}");
        }
    }
    mudou
}

/// Avisa as janelas e atualiza a bandeja e o título. Chamar sem a trava.
pub fn avisar(app: &AppHandle) {
    let rodando = match app.try_state::<Estado>() {
        Some(e) => trava(&e).rodando(),
        None => 0,
    };
    let _ = app.emit(EVENTO_MUDOU, ());
    bandeja::atualizar(app, rodando);
    janelas::atualizar_titulo(app, rodando);
    // com o dock "Só quando houver uma pergunta", uma pergunta nova o mostra e a última respondida o esconde
    janelas::aplicar_dock(app);
}

pub fn iniciar(app: AppHandle) {
    let r = std::thread::Builder::new().name("worktimer-laco".into()).spawn(move || {
        let mut amostrador = sinais::Amostrador::novo();
        // a UI Automation roda numa thread própria e espera no máximo 300 ms por amostra
        let mut conversa = LeitorConversa::novo();
        // os sinais do Chat (rodada 27): outra thread, o mesmo teto, a cada ciclo, com a janela do
        // app do Claude em uso ou não
        let mut chat = LeitorConversa::do_chat();
        // spec 016: a barra de endereço do navegador em foco, noutra thread, com o mesmo teto; só o
        // domínio sai dela (o `dominio_de` roda lá)
        let mut barra = LeitorConversa::da_barra(nucleo::sites::dominio_de);
        // o último domínio lido na barra, com a janela (só em memória): com a pessoa digitando na
        // barra, ou a consulta sem resposta no prazo, o site segue o de antes (revisão final M2)
        let mut memoria_da_barra = MemoriaDaBarra::default();
        // spec 016, rodada 2: o controle de videogame, olhado só com um programa ligado à frente
        let mut controle = sinais::controle::LeitorDoControle::novo();
        // spec 034: o id da sessão do Claude Code pelo id da página (os metadados do app)
        let mut sessoes_do_app = nucleo::sessoes_do_app::SessoesDoApp::do_usuario();
        let fila = fila::caminhos::fila();
        let backups = fila::caminhos::backups();
        let mut hook_conferido = std::time::Instant::now();
        // o WSL (rodada 28) tem o laço dele, numa thread própria (0.6.1, revisão C1): ele pergunta
        // quais distros rodam e lê as filas logo em seguida
        crate::wsl_app::iniciar(app.clone());
        // o rótulo das contas do `~/.claude.json` do Windows (0.6.1); o das distros, no laço do WSL
        let mut rotulos = crate::wsl_app::LeitorDeRotulos::default();
        let mut rotulos_em: Option<std::time::Instant> = None;
        let mut conferido_em: Option<std::time::Instant> = None;
        let claude_json = fila::caminhos::pasta_do_usuario().join(".claude.json");
        let arquivo_diag = fila::caminhos::base().join("diagnostico-leitura.json");
        // os hooks do Windows que voltam sozinhos (spec 036): o `settings.json` pela assinatura
        let mut olhador = nucleo::religar::Olhador::default();
        let settings = fila::caminhos::settings_claude();
        let comando = crate::comandos::comando_hook();
        // quem ligou os hooks antes desta versão (só ao abrir; revisão M3)
        crate::religar_app::marcar_windows_ja_ligado(&app.state::<Estado>(), &settings, &comando);
        // as horas gravadas antes (revisão I3): o PC é religado quase todo dia
        if let Ok(texto) = std::fs::read_to_string(&arquivo_diag) {
            trava(&app.state::<Estado>()).diag_leitura.carregar(&texto, agora_ms());
        }
        // a busca automática de atualização com o app aberto (spec 008): a abertura já conferiu
        let mut atualizacao_conferida = agora_ms();
        loop {
            if hook_conferido.elapsed() >= CONFERIR_HOOK {
                hook_conferido = std::time::Instant::now();
                if let Err(e) = crate::comandos::copiar_hook() {
                    log_debug!("worktimer: {e}");
                }
                // o hook das distros também é conferido de novo
                crate::wsl_app::conferir_de_novo();
            }
            let r = catch_unwind(AssertUnwindSafe(|| {
                let estado = app.state::<Estado>();
                let (fuso, dia) = fuso_local();
                trava(&estado).atualizar_fuso(fuso, dia);
                let agora = agora_ms();
                let (ocioso, janela, foco) = amostrador.amostrar_com_foco(agora);
                // spec 016: com o Chronn em foco (o clique no dock), as janelas de fora que a linha
                // "agora" olha; elas nunca contam tempo
                let de_fora = janelas_do_agora(
                    foco.as_ref(),
                    janela.as_ref(),
                    janelas::ultima_janela_de_fora,
                    sinais::win::janela_de_programa,
                    std::process::id(),
                );
                let (atrasadas, seguradas, recomecos, refeitos) = (conversa.atrasadas, conversa.seguradas, conversa.recomecos, conversa.refeitos);
                let mut a = amostra_de(
                    agora,
                    ocioso,
                    janela,
                    |hwnd, em_foco| conversa.ler(hwnd, em_foco, LIMITE_CONSULTA),
                    |p| sessoes_do_app.cli_da_sessao(p),
                );
                // spec 016: o programa e o site em foco (o nome e o ícone guardados por executável)
                let atrasadas_barra = barra.atrasadas;
                let ler = |j: Option<JanelaInfo>, ler_site: &mut dyn FnMut(&JanelaInfo) -> Option<String>| {
                    foco_de(
                        j,
                        std::process::id(),
                        |j| match sinais::win::caminho_do_processo(j.pid) {
                            Some(c) => crate::programas::nome_amigavel(&c),
                            None => crate::programas::nome_do_exe(&j.processo),
                        },
                        |j| crate::programas::tela_cheia(j.hwnd, &j.classe),
                        ler_site,
                    )
                };
                let foco = sinais::dona_no_navegador(foco, e_navegador, sinais::win::janela_de_programa);
                a.foco = ler(foco, &mut |j| {
                    let tela_cheia = crate::programas::tela_cheia(j.hwnd, &j.classe);
                    memoria_da_barra.em_foco(j, barra.ler(j.hwnd, true, LIMITE_CONSULTA), tela_cheia)
                });
                ler_as_de_fora(&estado, &mut a, de_fora, |j| {
                    ler(j, &mut |j| memoria_da_barra.de_fora(j, || barra.ler(j.hwnd, true, LIMITE_CONSULTA)))
                });
                // o vídeo atrás do Chronn só vale à vista (spec 016, rodada 2)
                if let (Some(chronn), Some(f)) = (&a.foco, &mut a.foco_de_fora) {
                    f.coberta = crate::programas::coberta(f.janela, chronn.janela);
                }
                if barra.atrasadas != atrasadas_barra {
                    log_debug!("worktimer: a leitura da barra de endereço passou de 300 ms ({} vezes até agora)", barra.atrasadas);
                }
                if conversa.refeitos != refeitos {
                    log_debug!("worktimer: o cliente da UI Automation foi refeito por respostas vazias ({} vezes até agora)", conversa.refeitos);
                }
                if conversa.atrasadas != atrasadas {
                    log_debug!("worktimer: a consulta da conversa passou de 300 ms ({} vezes até agora)", conversa.atrasadas);
                }
                let lentas = Lentas {
                    atrasadas: conversa.atrasadas.saturating_sub(atrasadas) as u32,
                    seguradas: conversa.seguradas.saturating_sub(seguradas) as u32,
                    recomecos: conversa.recomecos.saturating_sub(recomecos),
                    refeitos: conversa.refeitos.saturating_sub(refeitos),
                };
                let atrasadas = chat.atrasadas;
                a.chat = sinais::win::janela_do_app_do_claude()
                    .and_then(|hwnd| chat.ler(hwnd, false, LIMITE_CONSULTA))
                    .map(sinais_para_o_motor);
                if chat.atrasadas != atrasadas {
                    log_debug!("worktimer: os sinais do Chat passaram de 300 ms ({} vezes até agora)", chat.atrasadas);
                }
                a.controle_ms = controle.ha_quanto_ms();
                let a_diag = a.clone();
                let r = ciclo_com_wsl(&estado, &fila, &[], a);
                controle.pedir(trava(&estado).motor.quer_controle());
                let diag = diagnosticar(&estado, &a_diag, lentas, &arquivo_diag);
                let r = r.map(|x| x || diag);
                let copiar = || {
                    if let Err(e) = crate::comandos::copiar_hook() {
                        log_debug!("worktimer: {e}");
                    }
                };
                let hooks = crate::religar_app::passo_windows(&estado, &mut olhador, &settings, &comando, agora_ms(), copiar);
                let r = r.map(|x| x || hooks);
                // os trechos abertos, banco × motor (spec 007): uma linha por item no `avisos.log`,
                // escrita fora da trava
                let r = if conferido_em.is_none_or(|u| u.elapsed() >= CONFERIR_ABERTOS_A_CADA) {
                    conferido_em = Some(std::time::Instant::now());
                    let feito = {
                        let mut n = trava(&estado);
                        let fuso = n.fuso_min;
                        n.conferir_abertos(agora_ms()).map(|v| (v, fuso))
                    };
                    match feito {
                        Ok((itens, fuso)) => {
                            for c in &itens {
                                crate::avisar_no_log(&c.linha(fuso));
                            }
                            let fechou = itens.iter().any(|c| matches!(c, Conferido::Fechou { .. }));
                            r.map(|x| x || fechou)
                        }
                        Err(e) => {
                            crate::avisos::problema(&format!("conferência dos abertos: {e}"));
                            r
                        }
                    }
                } else {
                    r
                };
                // os rótulos das contas, fora da trava (o arquivo tem uns 200 KB; só relido quando
                // muda; revisão M2)
                let r = if rotulos_em.is_none_or(|u| u.elapsed() >= crate::wsl_app::ROTULOS_A_CADA) {
                    rotulos_em = Some(std::time::Instant::now());
                    let lidos: Vec<(String, String)> = rotulos.ler(&claude_json).into_iter().collect();
                    let mudou = match trava(&estado).aplicar_rotulos(&lidos) {
                        Ok(m) => m,
                        Err(e) => {
                            log_debug!("worktimer: rótulos das contas: {e}");
                            false
                        }
                    };
                    r.map(|x| x || mudou)
                } else {
                    r
                };
                // backup a cada 6 h com o app aberto
                if let Err(e) = trava(&estado).backup_se_devido(&backups, chrono::Local::now().naive_local(), false) {
                    crate::avisos::problema(&format!("erro no backup: {e}"));
                }
                r
            }));
            match r {
                Ok(Ok(true)) => avisar(&app),
                // o "Mostrar o dock agora" vence sem mudança nenhuma no núcleo, e a tela cheia do
                // F11 entra e sai sem trocar de janela
                Ok(Ok(false)) => janelas::aplicar_dock(&app),
                Ok(Err(e)) => crate::avisos::problema(&format!("erro no laço: {e}")),
                Err(_) => crate::avisos::problema("pânico no laço; seguindo"),
            }
            // a saúde do dock e o lugar da janela principal (specs 005 e 006), sem a trava
            let r = catch_unwind(AssertUnwindSafe(|| {
                janelas::cuidar_do_dock(&app);
                janelas::guardar_principal_se_mexeu(&app);
            }));
            if r.is_err() {
                crate::avisos::problema("pânico ao cuidar do dock; seguindo");
            }
            // a regra das 24 h da busca automática de atualização, conferida de hora em hora, sem a
            // trava (spec 008: quem só põe o PC para dormir nunca reabre o app)
            let agora = agora_ms();
            if nucleo::atualizacao::hora_de_conferir(atualizacao_conferida, agora) {
                atualizacao_conferida = agora;
                if catch_unwind(AssertUnwindSafe(|| crate::atualizar::buscar_se_devida(&app))).is_err() {
                    crate::avisos::problema("pânico na busca automática de atualização; seguindo");
                }
            }
            std::thread::sleep(INTERVALO);
        }
    });
    if let Err(e) = r {
        crate::avisos::problema(&format!("não consegui iniciar o laço: {e}"));
    }
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::estado_app::Nucleo;
    use chrono::NaiveDate;
    use nucleo::banco::Banco;
    use nucleo::tempo::ms_local;
    use std::io::Write;
    use std::sync::Mutex;

    const F: i32 = -180;
    fn h(hh: u32, mm: u32) -> Ms {
        ms_local(2026, 11, 17, hh, mm, F)
    }
    fn estado(agora: Ms) -> Estado {
        let dia = NaiveDate::from_ymd_opt(2026, 11, 17).unwrap();
        Mutex::new(Nucleo::abrir(Banco::abrir_memoria().unwrap(), agora, F, dia).unwrap())
    }
    fn linha(f: &Path, j: serde_json::Value) {
        std::fs::create_dir_all(f.parent().unwrap()).unwrap();
        let mut a = std::fs::OpenOptions::new().create(true).append(true).open(f).unwrap();
        writeln!(a, "{j}").unwrap();
    }
    /// Amostra sem janela em uso.
    fn am(t: Ms, ocioso_ms: Ms) -> Amostra {
        Amostra { t, ocioso_ms, ..Default::default() }
    }
    /// Acrescenta um nome ao transcript (ele só cresce; spec 012: o nome é lido para a frente).
    fn titulo(p: &Path, t: &str) {
        linha(p, serde_json::json!({"type": "custom-title", "customTitle": t}));
    }

    #[test]
    fn ciclo_le_a_fila_pergunta_e_grava_offset_e_tique() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("fila").join("eventos.jsonl");
        let e = estado(h(9, 0));
        assert!(!ciclo(&e, &f, am(h(9, 0), 0)).unwrap(), "sem fila, nada muda");
        linha(&f, serde_json::json!({"t": h(9, 1), "evento": "UserPromptSubmit", "sessao": "t1", "cwd": "D:\\Novo"}));
        assert!(ciclo(&e, &f, am(h(9, 1) + 5_000, 0)).unwrap());
        let n = trava(&e);
        let s = n.snapshot(h(9, 2)).unwrap();
        assert_eq!(s.perguntas.len(), 1);
        assert_eq!(s.perguntas[0].texto, "Sessão nova do Claude na pasta D:\\Novo. Em qual timer contar?");
        let tamanho = std::fs::metadata(&f).unwrap().len();
        assert_eq!(n.fila_offset, tamanho);
        assert_eq!(n.banco.valor("fila_offset").unwrap(), Some(tamanho.to_string()));
        assert_eq!(n.banco.valor("ultimo_tique").unwrap(), Some((h(9, 1) + 5_000).to_string()));
        drop(n);
        // a mesma linha não é relida
        assert!(!ciclo(&e, &f, am(h(9, 2), 0)).unwrap());
        assert_eq!(trava(&e).motor.perguntas.len(), 1);
    }

    /// 0.6.1: a sessão do terminal (sem o `CLAUDE_CODE_ACCOUNT_UUID`) ganha o nome pelo `aiTitle` e
    /// a conta pelo `session-owner` do transcript; o rótulo vem do `~/.claude.json` em que o resumo
    /// bate. O id nunca vai para o banco.
    #[test]
    fn a_sessao_do_terminal_ganha_nome_conta_e_rotulo_pelo_transcript() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("fila").join("eventos.jsonl");
        let tr = d.path().join("s.jsonl");
        let uuid = "0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0";
        std::fs::write(
            &tr,
            format!(
                "{}\n{}\n",
                serde_json::json!({"type": "session-owner", "accountUuid": uuid, "sessionId": "t1"}),
                serde_json::json!({"type": "ai-title", "aiTitle": "Arrumar o login", "sessionId": "t1"})
            ),
        )
        .unwrap();
        let e = estado(h(9, 0));
        linha(&f, serde_json::json!({"t": h(9, 1), "evento": "UserPromptSubmit", "sessao": "t1", "cwd": "D:\\Novo", "transcript": tr.to_string_lossy(), "origem": "cli"}));
        assert!(ciclo(&e, &f, am(h(9, 1) + 5_000, 0)).unwrap());
        let resumo = fila::resumo_da_conta(Some(uuid)).unwrap();
        {
            let n = trava(&e);
            let s = &n.motor.sessoes["t1"];
            assert_eq!((s.nome.as_deref(), s.conta.as_deref()), (Some("Arrumar o login"), Some(resumo.as_str())));
            let contas = n.banco.contas().unwrap();
            assert_eq!(contas.iter().map(|c| (c.id.as_str(), c.origem.as_deref())).collect::<Vec<_>>(), [(resumo.as_str(), Some("cli"))]);
            let gravada = n.banco.sessoes_desde(0).unwrap().into_iter().find(|x| x.id == "t1").unwrap();
            assert_eq!(gravada.conta.as_deref(), Some(resumo.as_str()));
        }
        // o rótulo: o `~/.claude.json` de outra conta não muda nada; o da mesma conta, sim
        let cj = d.path().join(".claude.json");
        let oauth = |id: &str| serde_json::json!({"oauthAccount": {"accountUuid": id, "displayName": "Ana", "emailAddress": "ana@exemplo.com", "organizationType": "claude_pro"}}).to_string();
        std::fs::write(&cj, oauth("11111111-2222-3333-4444-555555555555")).unwrap();
        let ler = |p: &Path| crate::wsl_app::LeitorDeRotulos::default().ler(p).into_iter().collect::<Vec<_>>();
        assert!(!trava(&e).aplicar_rotulos(&ler(&cj)).unwrap());
        std::fs::write(&cj, oauth(uuid)).unwrap();
        assert!(trava(&e).aplicar_rotulos(&ler(&cj)).unwrap());
        let n = trava(&e);
        let s = n.snapshot(h(9, 2)).unwrap();
        assert_eq!(s.contas[0].rotulo.as_deref(), Some("Ana · an•••@exemplo.com · Pro"));
        let banco = serde_json::to_string(&n.banco.contas().unwrap()).unwrap();
        assert!(!banco.contains(uuid) && !banco.contains("ana@"), "nem o id nem o e-mail inteiro");
    }

    /// Spec 008: o laço lê as subpastas das pastas da pergunta de sessão nova fora da trava e guarda;
    /// a tela é avisada quando o "vários projetos" muda, sem esperar outro evento.
    #[test]
    fn o_aviso_de_varios_projetos_vem_da_leitura_do_laco() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("fila").join("eventos.jsonl");
        let mae = d.path().join("Projetos");
        for p in ["site-novo", "app"] {
            std::fs::create_dir_all(mae.join(p).join(".git")).unwrap();
        }
        let e = estado(h(9, 0));
        linha(&f, serde_json::json!({"t": h(9, 1), "evento": "UserPromptSubmit", "sessao": "t1", "cwd": mae}));
        assert!(ciclo(&e, &f, am(h(9, 1) + 5_000, 0)).unwrap());
        let varios = |e: &Estado| trava(e).snapshot(h(9, 2)).unwrap().perguntas[0].pastas.iter().map(|x| x.varios).collect::<Vec<_>>();
        assert_eq!(varios(&e), [true], "lida no mesmo ciclo da pergunta");
        assert!(!ciclo(&e, &f, am(h(9, 1) + 35_000, 0)).unwrap(), "nada muda");
        // um projeto saiu: relida depois de 1 min, e a tela é avisada
        std::fs::remove_dir_all(mae.join("app")).unwrap();
        assert!(!ciclo(&e, &f, am(h(9, 2), 0)).unwrap(), "antes de 1 min, não relê");
        assert_eq!(varios(&e), [true]);
        assert!(ciclo(&e, &f, am(h(9, 2) + 5_000, 0)).unwrap(), "relida: mudou");
        assert_eq!(varios(&e), [false]);
        // respondida a pergunta, a leitura da pasta é esquecida (nada mais a ler)
        let id = trava(&e).motor.perguntas[0].0;
        trava(&e).responder(id, "nao", h(9, 3)).unwrap();
        ciclo(&e, &f, am(h(9, 3) + 5_000, 0)).unwrap();
        assert!(trava(&e).pastas_a_ler(h(9, 10)).is_empty());
    }

    #[test]
    fn ciclo_recomeca_se_a_fila_encolher() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("eventos.jsonl");
        let e = estado(h(9, 0));
        trava(&e).fila_offset = 10_000;
        linha(&f, serde_json::json!({"t": h(9, 1), "evento": "UserPromptSubmit", "sessao": "t1", "cwd": "D:\\Novo"}));
        ciclo(&e, &f, am(h(9, 2), 0)).unwrap();
        assert_eq!(trava(&e).motor.perguntas.len(), 1);
    }

    /// Um núcleo com o banco num arquivo e, nele, o timer "Cliente A", com a regra de `D:\\Novo`, e o
    /// "Cliente B".
    fn estado_em(banco: &Path, agora: Ms) -> (Estado, i64, i64) {
        let dia = NaiveDate::from_ymd_opt(2026, 11, 17).unwrap();
        let mut n = Nucleo::abrir(Banco::abrir(banco).unwrap(), agora, F, dia).unwrap();
        let a = n.banco.criar_timer(None, "Cliente A", "#a00").unwrap();
        let b = n.banco.criar_timer(None, "Cliente B", "#0a0").unwrap();
        n.criar_regra("D:\\Novo", a).unwrap();
        (Mutex::new(n), a, b)
    }
    /// Outro programa com uma escrita aberta no banco: as do app falham ("database is locked")
    /// até ele soltar (`drop`).
    fn prender(banco: &Path) -> nucleo::rusqlite::Connection {
        let c = nucleo::rusqlite::Connection::open(banco).unwrap();
        c.execute_batch("BEGIN IMMEDIATE").unwrap();
        c
    }
    /// Os ciclos de 30 em 30 s de `de` até `ate` (sem eles, o buraco pareceria o PC dormindo).
    fn seguir(e: &Estado, f: &Path, de: Ms, ate: Ms) {
        let mut t = de;
        while t < ate {
            ciclo(e, f, am(t, 0)).unwrap();
            t += 30_000;
        }
    }
    /// Os trechos do dia no banco: o timer, o início e o fim.
    fn trechos(e: &Estado) -> Vec<(Option<i64>, Ms, Option<Ms>)> {
        trava(e).banco.trechos_entre(h(0, 0), h(23, 59)).unwrap().iter().map(|t| (t.timer_id, t.inicio, t.fim)).collect()
    }
    fn msg(t: Ms, evento: &str) -> serde_json::Value {
        serde_json::json!({"t": t, "evento": evento, "sessao": "t1", "cwd": "D:\\Novo"})
    }

    /// A21 (revisão): o banco preso solta e o app sai antes do próximo ciclo. Ao abrir, o turno que
    /// só entrou no banco na saída conta até a saída, e não fecha no próprio início.
    #[test]
    fn a21_sair_logo_depois_de_o_banco_soltar_guarda_as_horas() {
        let d = tempfile::tempdir().unwrap();
        let (f, banco) = (d.path().join("eventos.jsonl"), d.path().join("w.db"));
        let (e, a, _) = estado_em(&banco, h(9, 0));
        ciclo(&e, &f, am(h(9, 0), 0)).unwrap();
        let preso = prender(&banco);
        linha(&f, msg(h(9, 1), "UserPromptSubmit"));
        assert!(ciclo(&e, &f, am(h(9, 1) + 5_000, 0)).is_err());
        drop(preso);
        crate::atualizar::gravar_antes_de_instalar(&e, h(9, 8));
        drop(e);
        let dia = NaiveDate::from_ymd_opt(2026, 11, 17).unwrap();
        let e: Estado = Mutex::new(Nucleo::abrir(Banco::abrir(&banco).unwrap(), h(9, 30), F, dia).unwrap());
        ciclo(&e, &f, am(h(9, 30), 0)).unwrap();
        assert_eq!(trechos(&e), [(Some(a), h(9, 1), Some(h(9, 8)))], "e a mensagem não é relida");
    }

    /// A21 (revisão): o PC dorme com o ▶ ligado, acorda, e o app sai antes da primeira amostra. O
    /// sono não vira hora.
    #[test]
    fn a21_sair_logo_depois_de_acordar_nao_conta_o_sono() {
        let d = tempfile::tempdir().unwrap();
        let (f, banco) = (d.path().join("eventos.jsonl"), d.path().join("w.db"));
        let (e, a, _) = estado_em(&banco, h(9, 0));
        ciclo(&e, &f, am(h(9, 0), 0)).unwrap();
        {
            let mut n = trava(&e);
            let mud = n.motor.play(a, h(9, 0));
            n.aplicar(&mud).unwrap();
        }
        seguir(&e, &f, h(9, 0) + 30_000, h(9, 5) + 1);
        trava(&e).gravar_ao_sair(h(15, 0)).unwrap();
        drop(e);
        let dia = NaiveDate::from_ymd_opt(2026, 11, 17).unwrap();
        let e: Estado = Mutex::new(Nucleo::abrir(Banco::abrir(&banco).unwrap(), h(15, 30), F, dia).unwrap());
        ciclo(&e, &f, am(h(15, 30), 0)).unwrap();
        assert_eq!(trechos(&e), [(Some(a), h(9, 0), Some(h(9, 5)))]);
    }

    /// A21 (revisão): quem grava o que esperava é um ⏸, e o app fecha antes do próximo ciclo. A
    /// mensagem já contada não é relida ao abrir (reabriria o que você pausou).
    #[test]
    fn a21_a_posicao_da_fila_vai_junto_com_o_que_esperava() {
        let d = tempfile::tempdir().unwrap();
        let (f, banco) = (d.path().join("eventos.jsonl"), d.path().join("w.db"));
        let (e, a, _) = estado_em(&banco, h(9, 0));
        let preso = prender(&banco);
        linha(&f, msg(h(9, 1), "UserPromptSubmit"));
        assert!(ciclo(&e, &f, am(h(9, 1) + 5_000, 0)).is_err());
        drop(preso);
        {
            let mut n = trava(&e);
            let mud = n.motor.pausar(a, h(9, 5));
            n.aplicar(&mud).unwrap();
        }
        drop(e);
        linha(&f, msg(h(9, 7), "Stop"));
        let dia = NaiveDate::from_ymd_opt(2026, 11, 17).unwrap();
        let e: Estado = Mutex::new(Nucleo::abrir(Banco::abrir(&banco).unwrap(), h(9, 30), F, dia).unwrap());
        ciclo(&e, &f, am(h(9, 30), 0)).unwrap();
        assert_eq!(trechos(&e), [(Some(a), h(9, 1), Some(h(9, 5)))]);
    }

    /// A21 (revisão): "Sempre que for na pasta" com o banco preso. A resposta não vale pela metade: a
    /// pergunta fica e, respondida de novo, liga a conversa e cria a regra.
    #[test]
    fn a21_a_resposta_com_regra_e_o_banco_preso_nao_vale_pela_metade() {
        let d = tempfile::tempdir().unwrap();
        let (f, banco) = (d.path().join("eventos.jsonl"), d.path().join("w.db"));
        let (e, _, b) = estado_em(&banco, h(9, 0));
        linha(&f, serde_json::json!({"t": h(9, 1), "evento": "UserPromptSubmit", "sessao": "t1", "cwd": "E:\\Solta"}));
        ciclo(&e, &f, am(h(9, 1) + 5_000, 0)).unwrap();
        let mut n = trava(&e);
        let id = n.motor.perguntas[0].0;
        let regra = |n: &Nucleo| n.motor.regras_pasta.iter().any(|r| r.timer_id == b);
        let preso = prender(&banco);
        assert!(n.responder(id, &format!("ligar:{b}:regra"), h(9, 2)).is_err());
        drop(preso);
        assert!(!regra(&n));
        assert_eq!(n.motor.perguntas.len(), 1, "a pergunta fica");
        n.responder(id, &format!("ligar:{b}:regra"), h(9, 3)).unwrap();
        assert!(regra(&n) && n.motor.perguntas.is_empty());
    }

    /// N22: um erro passageiro ao olhar a fila não faz a fila ser relida do zero. (O caminho com um
    /// nulo é a falha que dá para provocar igual em todo sistema; "não existe" é outro caso.)
    #[test]
    fn n22_um_erro_ao_olhar_a_fila_nao_a_rele_do_zero() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("eventos.jsonl");
        let e = estado(h(9, 0));
        linha(&f, msg(h(9, 1), "UserPromptSubmit"));
        ciclo(&e, &f, am(h(9, 1) + 5_000, 0)).unwrap();
        let lida = std::fs::metadata(&f).unwrap().len();
        assert_eq!(trava(&e).fila_offset, lida);
        let ruim = Path::new("fila\0ruim");
        assert_ne!(std::fs::metadata(ruim).unwrap_err().kind(), std::io::ErrorKind::NotFound);
        ciclo(&e, ruim, am(h(9, 1) + 10_000, 0)).unwrap();
        assert_eq!(trava(&e).fila_offset, lida, "segue de onde estava");
        // a fila apagada de verdade recomeça do início
        std::fs::remove_file(&f).unwrap();
        ciclo(&e, &f, am(h(9, 1) + 15_000, 0)).unwrap();
        assert_eq!(trava(&e).fila_offset, 0);
    }

    /// O dia `n` dias antes, às 9:00.
    fn dias_antes(n: i64) -> Ms {
        h(9, 0) - n * 24 * 60 * nucleo::tempo::MIN
    }
    /// Um app aberto hoje com uma conversa (`t1`, na pasta `cwd`) parada há 10 dias: 30 min contados
    /// em `no_timer` ("Cliente B" ou nada), com o timer e a ligação dados.
    fn com_conversa_antiga(id: &str, cwd: &str, no_timer: bool, timer: bool, ligacao: Option<nucleo::modelo::Ligacao>) -> (Estado, i64, i64) {
        let banco = Banco::abrir_memoria().unwrap();
        let a = banco.criar_timer(None, "Cliente A", "#a00").unwrap();
        let b = banco.criar_timer(None, "Cliente B", "#0a0").unwrap();
        banco.criar_regra_pasta("D:\\Novo", a).unwrap();
        let t = dias_antes(10);
        let fim = t + 30 * nucleo::tempo::MIN;
        let sessao = Some(id.to_string());
        let de = no_timer.then_some(b);
        banco
            .aplicar(&[
                nucleo::modelo::Mudanca::Sessao(nucleo::modelo::Sessao {
                    id: id.into(),
                    cwd: cwd.into(),
                    nome: None,
                    transcript: None,
                    timer_id: timer.then_some(b),
                    estado: nucleo::modelo::EstadoSessao::EsperandoVoce,
                    ultimo_evento: fim,
                    terminou_em: Some(fim),
                    criada_em: t,
                    ligacao,
                    desligada_em: None,
                    origem: None,
                    conta: None,
                }),
                nucleo::modelo::Mudanca::Abriu { timer_id: de, sessao_id: sessao.clone(), origem: nucleo::modelo::Origem::Claude, inicio: t, atividade_id: 1 },
                nucleo::modelo::Mudanca::Fechou { timer_id: de, sessao_id: sessao, origem: nucleo::modelo::Origem::Claude, fim, motivo: nucleo::modelo::MotivoFim::Terminou },
            ])
            .unwrap();
        let dia = NaiveDate::from_ymd_opt(2026, 11, 17).unwrap();
        (Mutex::new(Nucleo::abrir(banco, h(9, 0), F, dia).unwrap()), a, b)
    }
    /// Todos os trechos do banco, os antigos também.
    fn todos(e: &Estado) -> Vec<(Option<i64>, Ms, Option<Ms>)> {
        trava(e).banco.trechos_entre(0, h(23, 59)).unwrap().iter().map(|t| (t.timer_id, t.inicio, t.fim)).collect()
    }

    /// N20: a conversa ligada à mão e parada há mais de 7 dias, retomada com o app reaberto, segue no
    /// timer escolhido, e não no da regra da pasta.
    #[test]
    fn n20_a_conversa_retomada_depois_de_dias_segue_no_timer_escolhido() {
        use nucleo::modelo::Ligacao;
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("eventos.jsonl");
        let (e, _, b) = com_conversa_antiga("t1", "D:\\Novo", true, true, Some(Ligacao::Mao));
        assert!(!trava(&e).motor.sessoes.contains_key("t1"), "fora da memória");
        linha(&f, msg(h(9, 1), "UserPromptSubmit"));
        linha(&f, msg(h(9, 5), "Stop"));
        ciclo(&e, &f, am(h(9, 5) + 5_000, 0)).unwrap();
        let antigo = (Some(b), dias_antes(10), Some(dias_antes(10) + 30 * nucleo::tempo::MIN));
        assert_eq!(todos(&e), [antigo, (Some(b), h(9, 1), Some(h(9, 5)))]);
        let n = trava(&e);
        assert!(n.motor.perguntas.is_empty(), "nada a perguntar: {:?}", n.motor.perguntas);
        let s = n.banco.sessoes_desde(0).unwrap().remove(0);
        assert_eq!((s.timer_id, s.ligacao, s.criada_em), (Some(b), Some(Ligacao::Mao), dias_antes(10)));
    }

    /// N20: o "Não contar" também vale para a conversa retomada depois de 7 dias.
    #[test]
    fn n20_o_nao_contar_vale_depois_de_dias() {
        use nucleo::modelo::Ligacao;
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("eventos.jsonl");
        let (e, _, _) = com_conversa_antiga("t1", "D:\\Novo", false, false, Some(Ligacao::Mao));
        linha(&f, msg(h(9, 1), "UserPromptSubmit"));
        ciclo(&e, &f, am(h(9, 1) + 5_000, 0)).unwrap();
        assert!(todos(&e).iter().all(|t| t.0.is_none()), "{:?}", todos(&e));
        let n = trava(&e);
        assert!(n.motor.perguntas.is_empty(), "{:?}", n.motor.perguntas);
        assert_eq!(n.motor.sessoes["t1"].ligacao, Some(Ligacao::Mao));
    }

    /// N20: a resposta da pergunta leva só o que está sem timer. As horas antigas da conversa em
    /// outro timer (que podem já ter sido lançadas) ficam nele, mesmo com a ligação já perdida.
    #[test]
    fn n20_a_resposta_nao_leva_horas_que_ja_tem_timer() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("eventos.jsonl");
        let (e, a, b) = com_conversa_antiga("t1", "E:\\Solta", true, false, None);
        linha(&f, serde_json::json!({"t": h(9, 1), "evento": "UserPromptSubmit", "sessao": "t1", "cwd": "E:\\Solta"}));
        linha(&f, serde_json::json!({"t": h(9, 3), "evento": "Stop", "sessao": "t1", "cwd": "E:\\Solta"}));
        linha(&f, serde_json::json!({"t": h(9, 4), "evento": "UserPromptSubmit", "sessao": "t1", "cwd": "E:\\Solta"}));
        ciclo(&e, &f, am(h(9, 5), 0)).unwrap();
        {
            let mut n = trava(&e);
            let id = n.motor.perguntas[0].0;
            let mud = n.motor.responder(id, nucleo::modelo::Resposta::LigarA { timer_id: a, criar_regra: false }, h(9, 5));
            n.aplicar(&mud).unwrap();
        }
        let antigo = (Some(b), dias_antes(10), Some(dias_antes(10) + 30 * nucleo::tempo::MIN));
        assert_eq!(todos(&e), [antigo, (Some(a), h(9, 1), Some(h(9, 3))), (Some(a), h(9, 4), None)]);
        assert!(trava(&e).conferir_abertos(h(9, 6)).unwrap().is_empty());
    }

    /// N20: o mesmo para a conversa do WSL e para a do Chat (sem hook, vista na janela).
    #[test]
    fn n20_a_conversa_antiga_do_wsl_e_a_do_chat() {
        use nucleo::modelo::Ligacao;
        let (e, _, b) = com_conversa_antiga("w1", "D:\\Novo", true, true, Some(Ligacao::Mao));
        let ev = fila::EventoHook {
            t: h(9, 1),
            evento: "UserPromptSubmit".into(),
            sessao: "w1".into(),
            cwd: "/mnt/d/Novo".into(),
            transcript: None,
            notificacao: None,
            origem: Some("cli".into()),
            conta: None,
            aviso_de_tarefa: false,
        };
        trava(&e).aplicar_fila_da_distro("Ubuntu", vec![ev], 10, h(9, 2)).unwrap();
        assert_eq!(todos(&e)[1..], [(Some(b), h(9, 1), None)]);

        let d = tempfile::tempdir().unwrap();
        let (e, _, b) = com_conversa_antiga("chat:abc", "", true, true, Some(Ligacao::Mao));
        let mut a = am(h(9, 1), 0);
        a.processo = Some("claude".into());
        a.em_foco = true;
        a.conversa = nucleo::motor::Conversa::Chat { id: "abc".into(), titulo: "Receita".into() };
        ciclo(&e, &d.path().join("nada.jsonl"), a).unwrap();
        let n = trava(&e);
        assert_eq!(n.motor.sessoes["chat:abc"].timer_id, Some(b));
        assert_eq!(n.banco.sessoes_desde(0).unwrap()[0].timer_id, Some(b));
    }

    /// N20 (revisão): a conversa antiga do Code aberta para ler, antes de qualquer mensagem nova.
    #[test]
    fn n20_a_conversa_antiga_do_code_so_lida() {
        use nucleo::modelo::Ligacao;
        let d = tempfile::tempdir().unwrap();
        let (e, _, b) = com_conversa_antiga("c1", "D:\\Novo", true, true, Some(Ligacao::Mao));
        let mut a = am(h(9, 1), 0);
        a.processo = Some("claude".into());
        a.em_foco = true;
        a.conversa = nucleo::motor::Conversa::Code { sessao: "c1".into(), titulo: "Relatório".into() };
        ciclo(&e, &d.path().join("nada.jsonl"), a).unwrap();
        assert_eq!(trava(&e).motor.sessoes.get("c1").map(|s| s.timer_id), Some(Some(b)));
    }

    /// N20 (revisão): o estado que esta versão não conhece não prende a fila.
    #[test]
    fn n20_um_estado_desconhecido_da_sessao_nao_prende_a_fila() {
        use nucleo::modelo::Ligacao;
        let d = tempfile::tempdir().unwrap();
        let banco = d.path().join("w.db");
        let (e, _, b) = estado_em(&banco, h(9, 0));
        trava(&e).banco.aplicar(&[nucleo::modelo::Mudanca::Sessao(nucleo::modelo::Sessao {
            id: "t1".into(), cwd: "D:\\Novo".into(), nome: None, transcript: None, timer_id: Some(b),
            estado: nucleo::modelo::EstadoSessao::Parada, ultimo_evento: h(8, 0), terminou_em: None, criada_em: h(8, 0),
            ligacao: Some(Ligacao::Mao), desligada_em: None, origem: None, conta: None,
        })]).unwrap();
        nucleo::rusqlite::Connection::open(&banco).unwrap().execute("UPDATE sessoes SET estado = 'novidade'", []).unwrap();
        let f = d.path().join("eventos.jsonl");
        linha(&f, msg(h(9, 1), "UserPromptSubmit"));
        ciclo(&e, &f, am(h(9, 1) + 5_000, 0)).unwrap();
        assert_eq!(trechos(&e), [(Some(b), h(9, 1), None)]);
    }

    /// A21: o banco preso no ciclo em que chega a mensagem. O motor já se acha contando e não pede a
    /// abertura de novo: sem repetir a gravação, o turno inteiro some.
    #[test]
    fn a21_banco_preso_na_mensagem_nao_perde_o_turno() {
        let d = tempfile::tempdir().unwrap();
        let (f, banco) = (d.path().join("eventos.jsonl"), d.path().join("w.db"));
        let (e, a, _) = estado_em(&banco, h(9, 0));
        ciclo(&e, &f, am(h(9, 0), 0)).unwrap();
        let preso = prender(&banco);
        linha(&f, msg(h(9, 1), "UserPromptSubmit"));
        assert!(ciclo(&e, &f, am(h(9, 1) + 5_000, 0)).is_err());
        drop(preso);
        assert!(ciclo(&e, &f, am(h(9, 1) + 10_000, 0)).unwrap(), "gravou: a tela é avisada");
        assert_eq!(trechos(&e), [(Some(a), h(9, 1), None)]);
        assert!(trava(&e).conferir_abertos(h(9, 2)).unwrap().is_empty(), "o banco e o motor concordam");
        seguir(&e, &f, h(9, 2), h(9, 6));
        linha(&f, msg(h(9, 6), "Stop"));
        ciclo(&e, &f, am(h(9, 6) + 5_000, 0)).unwrap();
        assert_eq!(trechos(&e), [(Some(a), h(9, 1), Some(h(9, 6)))]);
    }

    /// A21: o turno que abre e fecha com o banco preso também entra; enquanto isso, a posição da
    /// fila no banco não anda: o app que fecha no meio relê os eventos ao abrir.
    #[test]
    fn a21_o_turno_inteiro_com_o_banco_preso_e_o_app_que_fecha_no_meio() {
        let d = tempfile::tempdir().unwrap();
        let (f, banco) = (d.path().join("eventos.jsonl"), d.path().join("w.db"));
        let (e, a, _) = estado_em(&banco, h(9, 0));
        let preso = prender(&banco);
        linha(&f, msg(h(9, 1), "UserPromptSubmit"));
        linha(&f, msg(h(9, 1) + 50_000, "Stop"));
        assert!(ciclo(&e, &f, am(h(9, 2), 0)).is_err());
        assert_eq!(trava(&e).banco.valor("fila_offset").unwrap(), None);
        drop(preso);
        // o app fechou sem gravar: outro abre o mesmo banco e lê a fila de onde o banco parou
        drop(e);
        let dia = NaiveDate::from_ymd_opt(2026, 11, 17).unwrap();
        let e: Estado = Mutex::new(Nucleo::abrir(Banco::abrir(&banco).unwrap(), h(9, 3), F, dia).unwrap());
        ciclo(&e, &f, am(h(9, 3), 0)).unwrap();
        let feito = [(Some(a), h(9, 1), Some(h(9, 1) + 50_000))];
        assert_eq!(trechos(&e), feito);
        let tamanho = std::fs::metadata(&f).unwrap().len();
        assert_eq!(trava(&e).banco.valor("fila_offset").unwrap(), Some(tamanho.to_string()));
        ciclo(&e, &f, am(h(9, 4), 0)).unwrap();
        assert_eq!(trechos(&e), feito, "nada em dobro");
    }

    /// A21: com o banco preso por muitos ciclos, o motor segue recebendo as amostras (a falta delas
    /// pareceria o PC dormindo), e o ▶ à mão não é cortado.
    #[test]
    fn a21_o_banco_preso_nao_tira_as_amostras_do_motor() {
        let d = tempfile::tempdir().unwrap();
        let (f, banco) = (d.path().join("eventos.jsonl"), d.path().join("w.db"));
        let (e, _, b) = estado_em(&banco, h(9, 0));
        let preso = prender(&banco);
        {
            let mut n = trava(&e);
            let mud = n.motor.play(b, h(9, 0));
            assert!(n.aplicar(&mud).is_err());
        }
        assert!(ciclo(&e, &f, am(h(9, 0) + 5_000, 0)).is_err());
        assert_eq!(trava(&e).motor.ultima_amostra, Some(h(9, 0) + 5_000));
        drop(preso);
        let mut t = h(9, 0) + 10_000;
        while t < h(9, 2) {
            ciclo(&e, &f, am(t, 0)).unwrap();
            t += 5_000;
        }
        let mut n = trava(&e);
        let mud = n.motor.pausar(b, h(10, 0));
        n.aplicar(&mud).unwrap();
        drop(n);
        assert_eq!(trechos(&e), [(Some(b), h(9, 0), Some(h(10, 0)))]);
    }

    /// A21: ligar a conversa a outro timer com o banco preso dava erro, o motor trocava e as horas
    /// ficavam no timer antigo.
    #[test]
    fn a21_trocar_de_timer_com_o_banco_preso_leva_as_horas() {
        let d = tempfile::tempdir().unwrap();
        let (f, banco) = (d.path().join("eventos.jsonl"), d.path().join("w.db"));
        let (e, _, b) = estado_em(&banco, h(9, 0));
        linha(&f, msg(h(9, 1), "UserPromptSubmit"));
        ciclo(&e, &f, am(h(9, 1) + 5_000, 0)).unwrap();
        let preso = prender(&banco);
        assert!(trava(&e).ligar_sessao("t1", b, true, false, h(9, 2)).is_err());
        drop(preso);
        seguir(&e, &f, h(9, 2), h(9, 6));
        linha(&f, msg(h(9, 6), "Stop"));
        ciclo(&e, &f, am(h(9, 6) + 5_000, 0)).unwrap();
        assert_eq!(trechos(&e), [(Some(b), h(9, 1), Some(h(9, 6)))]);
    }

    /// A21: o ▶ e o ⏸ à mão com o banco preso. O intervalo entra inteiro quando ele solta.
    #[test]
    fn a21_o_play_com_o_banco_preso() {
        let d = tempfile::tempdir().unwrap();
        let (f, banco) = (d.path().join("eventos.jsonl"), d.path().join("w.db"));
        let (e, a, _) = estado_em(&banco, h(9, 0));
        ciclo(&e, &f, am(h(9, 0), 0)).unwrap();
        let preso = prender(&banco);
        {
            let mut n = trava(&e);
            let mud = n.motor.play(a, h(9, 1));
            assert!(n.aplicar(&mud).is_err());
        }
        drop(preso);
        seguir(&e, &f, h(9, 1) + 5_000, h(9, 6));
        {
            let mut n = trava(&e);
            let mud = n.motor.pausar(a, h(9, 6));
            n.aplicar(&mud).unwrap();
        }
        assert_eq!(trechos(&e), [(Some(a), h(9, 1), Some(h(9, 6)))]);
    }

    /// A21 na fila do WSL: a mesma perda; a posição da fila no banco só anda com tudo gravado.
    #[test]
    fn a21_banco_preso_na_fila_do_wsl() {
        let d = tempfile::tempdir().unwrap();
        let (f, banco, ubuntu) = (d.path().join("eventos.jsonl"), d.path().join("w.db"), d.path().join("ubuntu.jsonl"));
        let (e, a, _) = estado_em(&banco, h(9, 0));
        trava(&e).criar_regra(r"\\wsl.localhost\Ubuntu\home\u\proj", a).unwrap();
        let w = |t: Ms, evento: &str| serde_json::json!({"t": t, "evento": evento, "sessao": "w1", "cwd": "/home/u/proj"});
        linha(&ubuntu, w(h(9, 1), "UserPromptSubmit"));
        let preso = prender(&banco);
        assert!(trava(&e).ler_fila_da_distro("Ubuntu", &ubuntu, h(9, 1) + 5_000).is_err());
        drop(preso);
        assert_eq!(trava(&e).banco.valor("fila_offset_wsl:Ubuntu").unwrap(), None);
        // o laço do Windows grava o que esperava, e a posição junto
        ciclo(&e, &f, am(h(9, 1) + 10_000, 0)).unwrap();
        let tamanho = || std::fs::metadata(&ubuntu).unwrap().len().to_string();
        assert_eq!(trava(&e).banco.valor("fila_offset_wsl:Ubuntu").unwrap(), Some(tamanho()));
        seguir(&e, &f, h(9, 2), h(9, 6));
        linha(&ubuntu, w(h(9, 6), "Stop"));
        trava(&e).ler_fila_da_distro("Ubuntu", &ubuntu, h(9, 6) + 5_000).unwrap();
        assert_eq!(trechos(&e), [(Some(a), h(9, 1), Some(h(9, 6)))]);
        assert_eq!(trava(&e).banco.valor("fila_offset_wsl:Ubuntu").unwrap(), Some(tamanho()));
    }

    /// A21: a gravação que o banco recusa pelo conteúdo (um timer que não existe) não fica na
    /// espera, senão travaria todas as seguintes.
    #[test]
    fn a21_a_gravacao_impossivel_nao_trava_as_seguintes() {
        use nucleo::modelo::{Mudanca, Origem};
        let d = tempfile::tempdir().unwrap();
        let banco = d.path().join("w.db");
        let (e, a, _) = estado_em(&banco, h(9, 0));
        let abre = |t: i64| [Mudanca::Abriu { timer_id: Some(t), sessao_id: None, origem: Origem::Manual, inicio: h(9, 0), atividade_id: 1 }];
        let n = trava(&e);
        assert!(n.aplicar(&abre(999)).is_err());
        // a impossível na espera, atrás do banco preso: sai, e a de agora entra
        let preso = prender(&banco);
        assert!(n.aplicar(&abre(999)).is_err());
        drop(preso);
        n.aplicar(&abre(a)).unwrap();
        drop(n);
        assert_eq!(trechos(&e), [(Some(a), h(9, 0), None)]);
    }

    /// N09 (spec 007): uma linha com o instante fora do intervalo dava pânico dentro da trava; o
    /// offset não andava, e a fila parava de vez (a mesma linha relida a cada ciclo). Vale para a
    /// fila do Windows e para a de cada distro do WSL.
    #[test]
    fn evento_com_instante_absurdo_da_panico() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("win").join("eventos.jsonl");
        let ubuntu = d.path().join("ubuntu").join("eventos.jsonl");
        let e = estado(h(9, 0));
        for (fila, cwd) in [(&f, "D:\\Novo"), (&ubuntu, "/home/u/proj")] {
            for t in [Ms::MAX, Ms::MIN, h(9, 0) - 31 * 24 * 60 * 60_000, h(9, 0) + 6 * 60_000] {
                linha(fila, serde_json::json!({"t": t, "evento": "UserPromptSubmit", "sessao": "x", "cwd": cwd}));
            }
        }
        let filas = vec![("Ubuntu".to_string(), ubuntu.clone())];
        assert!(!ciclo_com_wsl(&e, &f, &filas, am(h(9, 0), 0)).unwrap(), "puladas: nada muda");
        let tam = |p: &Path| std::fs::metadata(p).unwrap().len();
        {
            let n = trava(&e);
            assert!(n.motor.sessoes.is_empty());
            assert_eq!(n.fila_offset, tam(&f), "o offset anda com as linhas ruins");
            assert_eq!(n.banco.valor("fila_offset_wsl:Ubuntu").unwrap(), Some(tam(&ubuntu).to_string()));
        }
        // o ciclo seguinte lê a próxima linha normalmente (5 min à frente ainda vale)
        linha(&f, serde_json::json!({"t": h(9, 1) + 5 * 60_000, "evento": "UserPromptSubmit", "sessao": "t1", "cwd": "D:\\Novo"}));
        linha(&ubuntu, serde_json::json!({"t": h(9, 1) - 29 * 24 * 60 * 60_000, "evento": "UserPromptSubmit", "sessao": "w1", "cwd": "/home/u/proj"}));
        assert!(ciclo_com_wsl(&e, &f, &filas, am(h(9, 1), 0)).unwrap());
        let n = trava(&e);
        assert_eq!(n.motor.sessoes.keys().collect::<Vec<_>>(), ["t1", "w1"]);
    }

    /// N09 (spec 007): um evento um ano no futuro levava o dia do motor junto, e a virada real
    /// seguinte não acontecia (o ▶ não parava à meia-noite).
    #[test]
    fn evento_no_futuro_leva_o_dia_do_motor() {
        use nucleo::modelo::{MotivoFim, Origem};
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("eventos.jsonl");
        let e = estado(h(23, 50));
        let t = {
            let mut n = trava(&e);
            let t = n.banco.criar_timer(None, "Cliente F", "#a00").unwrap();
            let mud = n.motor.play(t, h(23, 50));
            n.aplicar(&mud).unwrap();
            t
        };
        let ano = 365 * 24 * 60 * 60_000;
        linha(&f, serde_json::json!({"t": h(23, 51) + ano, "evento": "UserPromptSubmit", "sessao": "s1", "cwd": "D:\\Novo"}));
        ciclo(&e, &f, am(h(23, 51), 0)).unwrap();
        let d17 = NaiveDate::from_ymd_opt(2026, 11, 17).unwrap();
        assert_eq!(trava(&e).motor.dia, d17, "o dia do motor fica");
        assert!(trava(&e).motor.sessoes.is_empty());
        // a virada real: o ▶ para à meia-noite
        let meia_noite = ms_local(2026, 11, 18, 0, 0, F);
        for t in [h(23, 55), h(23, 59), meia_noite + 5_000] {
            ciclo(&e, &f, am(t, 0)).unwrap();
        }
        let n = trava(&e);
        assert_eq!(n.motor.dia, d17.succ_opt().unwrap());
        let tr = n.banco.trechos_entre(h(0, 0), meia_noite + 60_000).unwrap();
        assert_eq!(
            tr.iter().map(|x| (x.timer_id, x.origem, x.inicio, x.fim, x.motivo_fim)).collect::<Vec<_>>(),
            [(Some(t), Origem::Manual, h(23, 50), Some(meia_noite), Some(MotivoFim::CorteDoDia))]
        );
    }

    /// N12 (spec 007): depois de o relógio do Windows voltar, os eventos da sessão já vista eram
    /// ignorados (mais velhos que o último evento dela) até o relógio alcançá-lo. O laço confere o
    /// relógio antes da fila: o pedido escrito logo depois da volta já vale no mesmo ciclo.
    #[test]
    fn relogio_que_volta_aceita_os_eventos_do_mesmo_ciclo() {
        use nucleo::modelo::{EstadoSessao, Origem};
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("eventos.jsonl");
        let e = estado(h(12, 0));
        let t = trava(&e).banco.criar_timer(None, "Projeto A", "#a00").unwrap();
        trava(&e).criar_regra("C:\\p", t).unwrap();
        // o relógio 3 h adiantado
        for (min, ev) in [(0, "UserPromptSubmit"), (5, "Stop")] {
            linha(&f, serde_json::json!({"t": h(12, min), "evento": ev, "sessao": "s1", "cwd": "C:\\p"}));
        }
        ciclo(&e, &f, am(h(12, 5) + 5_000, 0)).unwrap();
        // o relógio volta: o pedido escrito logo antes do ciclo
        linha(&f, serde_json::json!({"t": h(9, 6), "evento": "UserPromptSubmit", "sessao": "s1", "cwd": "C:\\p"}));
        ciclo(&e, &f, am(h(9, 6) + 5_000, 0)).unwrap();
        {
            let n = trava(&e);
            assert_eq!(n.motor.sessoes["s1"].estado, EstadoSessao::Trabalhando);
            let abertos = n.banco.abertos().unwrap();
            assert_eq!(abertos.iter().map(|x| (x.origem, x.inicio)).collect::<Vec<_>>(), [(Origem::Claude, h(9, 6))]);
        }
        linha(&f, serde_json::json!({"t": h(9, 12), "evento": "Stop", "sessao": "s1", "cwd": "C:\\p"}));
        ciclo(&e, &f, am(h(9, 12) + 5_000, 0)).unwrap();
        let n = trava(&e);
        assert!(n.banco.abertos().unwrap().is_empty());
        let tr = n.banco.trechos_entre(h(9, 0), h(9, 30)).unwrap();
        assert_eq!(tr.iter().map(|x| (x.inicio, x.fim)).collect::<Vec<_>>(), [(h(9, 6), Some(h(9, 12)))]);
    }

    /// Revisão I1 (spec 007): o turno que começou com o relógio adiantado fechava, depois da
    /// volta, com duração zero. No banco ficam os dois pedaços: até a volta e depois dela.
    #[test]
    fn relogio_que_volta_no_meio_do_turno_conta_os_dois_pedacos() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("eventos.jsonl");
        let e = estado(h(12, 0));
        let t = trava(&e).banco.criar_timer(None, "Projeto A", "#a00").unwrap();
        trava(&e).criar_regra("C:\\p", t).unwrap();
        // o relógio 3 h adiantado: o turno às "12:01"
        linha(&f, serde_json::json!({"t": h(12, 1), "evento": "UserPromptSubmit", "sessao": "s1", "cwd": "C:\\p"}));
        ciclo(&e, &f, am(h(12, 1) + 5_000, 0)).unwrap();
        ciclo(&e, &f, am(h(12, 3), 0)).unwrap();
        // o relógio volta para as 09:03; um comando às 09:11 e o Stop às 09:20
        ciclo(&e, &f, am(h(9, 3), 0)).unwrap();
        for (min, ev) in [(11, "PostToolUse"), (20, "Stop")] {
            linha(&f, serde_json::json!({"t": h(9, min), "evento": ev, "sessao": "s1", "cwd": "C:\\p"}));
            ciclo(&e, &f, am(h(9, min) + 5_000, 0)).unwrap();
        }
        let n = trava(&e);
        assert!(n.banco.abertos().unwrap().is_empty());
        let tr = n.banco.trechos_entre(h(9, 0), h(13, 0)).unwrap();
        assert_eq!(tr.iter().map(|x| (x.inicio, x.fim)).collect::<Vec<_>>(), [(h(9, 3), Some(h(9, 20))), (h(12, 1), Some(h(12, 3)))]);
    }

    #[test]
    fn ciclo_amostra_e_pausa_por_inatividade() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("eventos.jsonl");
        let e = estado(h(9, 0));
        let t = {
            let mut n = trava(&e);
            let t = n.banco.criar_timer(None, "Cliente F", "#a00").unwrap();
            let mud = n.motor.play(t, h(9, 0));
            n.aplicar(&mud).unwrap();
            t
        };
        ciclo(&e, &f, am(h(9, 5), 0)).unwrap();
        assert!(ciclo(&e, &f, am(h(9, 20), 11 * 60_000)).unwrap());
        assert!(trava(&e).banco.abertos().unwrap().is_empty());
        ciclo(&e, &f, am(h(9, 35), 0)).unwrap();
        let s = trava(&e).snapshot(h(9, 35)).unwrap();
        assert_eq!(s.perguntas[0].texto, "Você ficou 26 min sem mexer no PC. Retomar Cliente F?");
        assert_eq!(s.grupos[0].timers[0].id, t);
    }

    #[test]
    fn ciclo_nomeia_sessao_com_cache_de_um_minuto() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("eventos.jsonl");
        let tr = d.path().join("s.jsonl");
        titulo(&tr, "Primeiro nome");
        let e = estado(h(9, 0));
        linha(
            &f,
            serde_json::json!({"t": h(9, 0), "evento": "UserPromptSubmit", "sessao": "s1", "cwd": "C:\\p", "transcript": tr}),
        );
        assert!(ciclo(&e, &f, am(h(9, 0), 0)).unwrap());
        let nome = |e: &Estado| trava(e).motor.sessoes["s1"].nome.clone();
        assert_eq!(nome(&e).as_deref(), Some("Primeiro nome"));
        let banco_nome = |e: &Estado| trava(e).banco.sessoes_desde(0).unwrap()[0].nome.clone();
        assert_eq!(banco_nome(&e).as_deref(), Some("Primeiro nome"));
        titulo(&tr, "Segundo nome");
        ciclo(&e, &f, am(h(9, 0) + 30_000, 0)).unwrap();
        assert_eq!(nome(&e).as_deref(), Some("Primeiro nome"), "não relê antes de 1 min");
        assert!(ciclo(&e, &f, am(h(9, 1) + 1_000, 0)).unwrap());
        assert_eq!(nome(&e).as_deref(), Some("Segundo nome"));
        assert_eq!(banco_nome(&e).as_deref(), Some("Segundo nome"));
        // parada: não relê mais
        linha(&f, serde_json::json!({"t": h(9, 2), "evento": "SessionEnd", "sessao": "s1", "cwd": "C:\\p"}));
        ciclo(&e, &f, am(h(9, 3), 0)).unwrap();
        titulo(&tr, "Terceiro");
        ciclo(&e, &f, am(h(9, 10), 0)).unwrap();
        assert_eq!(nome(&e).as_deref(), Some("Segundo nome"));
        let s = trava(&e).snapshot(h(9, 10)).unwrap();
        assert!(s.grupos.is_empty());
    }

    fn janela(processo: &str, classe: &str, pid: u32) -> Option<JanelaInfo> {
        Some(JanelaInfo { processo: processo.into(), titulo: "Claude".into(), classe: classe.into(), pid, hwnd: 42, em_foco: true })
    }

    fn sem_metadados(_: &str) -> Option<String> {
        None
    }

    /// Os fechos do `foco_de` contando as chamadas: (nome, tela cheia, barra).
    struct Chamadas {
        nome: std::cell::Cell<u32>,
        tela: std::cell::Cell<u32>,
        barra: std::cell::Cell<u32>,
    }

    impl Chamadas {
        fn novas() -> Chamadas {
            Chamadas { nome: Default::default(), tela: Default::default(), barra: Default::default() }
        }
        fn foco(&self, j: Option<JanelaInfo>, proprio: u32) -> Option<Foco> {
            foco_de(
                j,
                proprio,
                |j| {
                    self.nome.set(self.nome.get() + 1);
                    format!("Nome de {}", j.processo)
                },
                |_| {
                    self.tela.set(self.tela.get() + 1);
                    true
                },
                |j| {
                    self.barra.set(self.barra.get() + 1);
                    (j.hwnd == 42).then(|| "youtube.com".to_string())
                },
            )
        }
        fn contagem(&self) -> (u32, u32, u32) {
            (self.nome.get(), self.tela.get(), self.barra.get())
        }
    }

    fn janela_titulo(processo: &str, titulo: &str, pid: u32) -> Option<JanelaInfo> {
        Some(JanelaInfo { processo: processo.into(), titulo: titulo.into(), classe: "Chrome_WidgetWin_1".into(), pid, hwnd: 42, em_foco: true })
    }

    /// Spec 026: a janela de exemplo é outro processo do Chronn, e o de uso ao lado dela não a conta
    /// nem pergunta por ela.
    #[test]
    fn a_janela_de_outro_chronn_tambem_e_neutra() {
        let c = Chamadas::novas();
        let f = c.foco(janela("work-timer", "Tauri Window", 9), 7).unwrap();
        assert!(f.neutra);
        assert_eq!(c.contagem(), (0, 0, 0), "nada dela é lido");
        assert!(!c.foco(janela("blender", "GHOST_WindowClass", 9), 7).unwrap().neutra);
        let a = amostra_de(1, 0, janela("work-timer", "Tauri Window", std::process::id() + 1), |_, _| panic!("não lê"), sem_metadados);
        assert!(a.neutra);
        // e não vira a "última janela" da linha "agora"
        let chronn = janela("work-timer", "Tauri Window", 7).unwrap();
        let (ultima, _) = janelas_do_agora(Some(&chronn), None, || Some(1), |_| janela("work-timer", "Tauri Window", 9), 7);
        assert!(ultima.is_none());
    }

    #[test]
    fn foco_de_chronn_e_neutro_sem_ler_nada() {
        let c = Chamadas::novas();
        let f = c.foco(janela_titulo("work-timer", "Chronn", 7), 7).expect("o foco");
        assert!(f.neutra);
        assert_eq!((f.processo.as_str(), f.janela, f.site, f.anonima, f.tela_cheia), ("work-timer", 42, None, false, false));
        assert_eq!(c.contagem(), (0, 0, 0), "nada é pedido na janela do Chronn");
        // nenhuma janela em foco: nenhum foco, nada pedido
        assert_eq!(c.foco(None, 7), None);
        assert_eq!(c.contagem(), (0, 0, 0));
    }

    #[test]
    fn foco_de_anonima_nao_le_a_barra() {
        let c = Chamadas::novas();
        let f = c.foco(janela_titulo("msedge", "Nova guia - [InPrivate] - Microsoft Edge", 8), 7).expect("o foco");
        assert!(f.anonima && !f.neutra);
        assert_eq!(f.site, None);
        assert_eq!(c.contagem().2, 0, "a barra da janela anônima não é lida");
    }

    #[test]
    fn foco_de_fora_do_navegador_nao_le_a_barra() {
        let c = Chamadas::novas();
        let f = c.foco(janela_titulo("blender", "cena.blend - Blender", 8), 7).expect("o foco");
        assert_eq!(f, Foco { processo: "blender".into(), nome: "Nome de blender".into(), janela: 42, neutra: false, site: None, anonima: false, tela_cheia: true, coberta: false });
        assert_eq!(c.contagem(), (1, 1, 0));
    }

    #[test]
    fn foco_de_navegador_le_o_dominio() {
        let c = Chamadas::novas();
        let f = c.foco(janela_titulo("msedge", "Um vídeo - YouTube - Microsoft Edge", 8), 7).expect("o foco");
        assert_eq!(f, Foco { processo: "msedge".into(), nome: "Nome de msedge".into(), janela: 42, neutra: false, site: Some("youtube.com".into()), anonima: false, tela_cheia: true, coberta: false });
        assert_eq!(c.contagem(), (1, 1, 1));
        // o título não entra no foco: o mesmo foco com outro título
        let c = Chamadas::novas();
        assert_eq!(c.foco(janela_titulo("msedge", "Outra página", 8), 7), Some(f));
    }

    /// Revisão final I2 (spec 016): na 0.7.0 só o Edge lê o site (a janela InPrivate dele é a única
    /// conferida). O Chrome e o Firefox seguem como programa: a barra nem é pedida (nenhuma UI
    /// Automation), e o foco fica sem site (sem pergunta "Site novo" e sem site recente).
    #[test]
    fn foco_de_so_o_edge_le_o_site() {
        for processo in ["chrome", "firefox", "brave", "vivaldi", "opera"] {
            let c = Chamadas::novas();
            let f = c.foco(janela_titulo(processo, "Um vídeo - YouTube", 8), 7).expect("o foco");
            assert_eq!((f.processo.as_str(), f.site.as_deref(), f.anonima), (processo, None, false), "{processo}");
            assert_eq!(c.contagem(), (1, 1, 0), "{processo}: a barra não é pedida");
        }
        // as marcas do título valem em todos: a janela anônima nunca conta
        let c = Chamadas::novas();
        assert!(c.foco(janela_titulo("chrome", "Nova guia (Incognito)", 8), 7).expect("o foco").anonima);
        let c = Chamadas::novas();
        assert_eq!(c.foco(janela_titulo("msedge", "Um vídeo - YouTube", 8), 7).expect("o foco").site.as_deref(), Some("youtube.com"));
        assert_eq!(c.contagem().2, 1, "o Edge pede a barra");
    }

    /// Revisão M2 da parte A: o `nucleo::sites::chave_de_programa` reescreve o
    /// `sinais::normalizar_processo` (o `nucleo` não depende do `sinais`); aqui, onde os dois se
    /// encontram, eles não podem divergir.
    #[test]
    fn chave_de_programa_igual_ao_normalizar_processo() {
        for entrada in [r"C:\Programas\Blender\blender.exe", "C:/Programas/Krita/krita.exe", r"C:\x\Code.EXE", "msedge", r"D:\a b\Meu App.exe", "explorer.Exe"] {
            assert_eq!(nucleo::sites::chave_de_programa(entrada), Some(sinais::normalizar_processo(entrada)), "{entrada}");
        }
    }

    #[test]
    fn amostra_acha_a_sessao_do_code_pelo_id_da_pagina() {
        // spec 034: o id da página vira o da sessão do Claude Code pelos metadados do app
        let outro_pid = std::process::id() + 1;
        let app = || janela("claude", "Chrome_WidgetWin_1", outro_pid);
        let lida = |titulo: &str| {
            let titulo = titulo.to_string();
            move |_: isize, _: bool| Some(ConversaLida { titulo, escrevendo: true, chat: None, pagina: Some("local_0a1b".into()) })
        };
        let metadados = |p: &str| (p == "local_0a1b").then(|| "c1d2".to_string());
        let a = amostra_de(h(9, 0), 1_000, app(), lida("Receita"), metadados);
        assert_eq!((a.conversa, a.escrevendo), (Conversa::Code { sessao: "c1d2".into(), titulo: "Receita".into() }, true));
        let a = amostra_de(h(9, 0), 1_000, app(), lida(""), metadados);
        assert_eq!(a.conversa, Conversa::Code { sessao: "c1d2".into(), titulo: String::new() });
        // sem o arquivo da sessão: pelo título, como antes; sem título, "não sei"
        let a = amostra_de(h(9, 0), 1_000, app(), lida("Receita"), sem_metadados);
        assert_eq!(a.conversa, Conversa::App(Some("Receita".into())));
        let a = amostra_de(h(9, 0), 1_000, app(), lida("  "), sem_metadados);
        assert_eq!(a.conversa, Conversa::App(None));
        // a do Chat nunca pergunta aos metadados
        let chat = |_: isize, _: bool| Some(ConversaLida { titulo: "R".into(), escrevendo: false, chat: Some("0a1b".into()), pagina: Some("local_x".into()) });
        let nunca = |_: &str| -> Option<String> { panic!("não devia procurar") };
        assert_eq!(amostra_de(h(9, 0), 1_000, app(), chat, nunca).conversa, Conversa::Chat { id: "0a1b".into(), titulo: "R".into() });
    }

    #[test]
    fn amostra_le_a_conversa_so_no_app_do_claude() {
        let outro_pid = std::process::id() + 1;
        let lida = |hwnd: isize, em_foco: bool| {
            assert!(em_foco, "a janela em foco vai junto");
            Some(ConversaLida { titulo: format!("conversa da janela {hwnd}"), escrevendo: false, chat: None, pagina: None })
        };
        let a = amostra_de(h(9, 0), 1_000, janela("claude", "Chrome_WidgetWin_1", outro_pid), lida, sem_metadados);
        assert_eq!(a.conversa, Conversa::App(Some("conversa da janela 42".into())));
        assert!(!a.neutra && a.em_foco && !a.escrevendo);
        assert_eq!(a.janela, Some(42), "a janela vai junto (rodada 28)");
        // o foco na caixa de mensagem da conversa: a mesma consulta diz "escrevendo"
        let escrevendo = |_: isize, _: bool| Some(ConversaLida { titulo: "x".into(), escrevendo: true, chat: None, pagina: None });
        let a = amostra_de(h(9, 0), 1_000, janela("claude", "Chrome_WidgetWin_1", outro_pid), escrevendo, sem_metadados);
        assert!(a.escrevendo);
        let a = amostra_de(h(9, 0), 1_000, janela("claude", "Chrome_WidgetWin_1", outro_pid), |_, _| None, sem_metadados);
        assert_eq!((a.conversa, a.escrevendo), (Conversa::App(None), false));
        // a conversa do Chat: o id e o título
        let chat = |_: isize, _: bool| Some(ConversaLida { titulo: "Receita".into(), escrevendo: true, chat: Some("0a1b".into()), pagina: None });
        let a = amostra_de(h(9, 0), 1_000, janela("claude", "Chrome_WidgetWin_1", outro_pid), chat, sem_metadados);
        assert_eq!((a.conversa, a.escrevendo), (Conversa::Chat { id: "0a1b".into(), titulo: "Receita".into() }, true));
        // terminal e VS Code: pelo título, sem UI Automation
        let nunca = |_: isize, _: bool| -> Option<ConversaLida> { panic!("não devia consultar") };
        let a = amostra_de(h(9, 0), 1_000, janela("windowsterminal", "CASCADIA_HOSTING_WINDOW_CLASS", outro_pid), nunca, sem_metadados);
        assert_eq!((a.conversa, a.processo.as_deref()), (Conversa::PeloTitulo, Some("windowsterminal")));
        let a = amostra_de(h(9, 0), 1_000, janela("claude", "ConsoleWindowClass", outro_pid), nunca, sem_metadados);
        assert_eq!(a.conversa, Conversa::PeloTitulo);
        // janela do próprio app: neutra
        let a = amostra_de(h(9, 0), 1_000, janela("work-timer", "Chrome_WidgetWin_1", std::process::id()), nunca, sem_metadados);
        assert!(a.neutra);
        let a = amostra_de(h(9, 0), 1_000, None, nunca, sem_metadados);
        assert_eq!((a.processo, a.neutra), (None, false));
    }

    #[test]
    fn ciclo_conta_leitura_da_conversa_aberta() {
        use nucleo::modelo::Origem;
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("eventos.jsonl");
        let tr = d.path().join("s.jsonl");
        titulo(&tr, "Plano do app");
        let e = estado(h(9, 0));
        let t = trava(&e).banco.criar_timer(None, "Projeto A", "#a00").unwrap();
        trava(&e).criar_regra("C:\\p", t).unwrap();
        for (min, ev) in [(0, "UserPromptSubmit"), (5, "Stop")] {
            linha(&f, serde_json::json!({"t": h(9, min), "evento": ev, "sessao": "s1", "cwd": "C:\\p", "transcript": tr}));
        }
        ciclo(&e, &f, am(h(9, 6), 0)).unwrap();
        let app = |t: Ms, conversa: &str| Amostra {
            t,
            ocioso_ms: 1_000,
            processo: Some("claude".into()),
            titulo: Some("Claude".into()),
            conversa: Conversa::App(Some(conversa.into())),
            ..Default::default()
        };
        ciclo(&e, &f, app(h(9, 7), "Outra conversa")).unwrap();
        assert!(trava(&e).motor.lendo_agora().is_none());
        // troca suave: a primeira amostra só começa a espera (a tela não muda); 10 s depois vale,
        // desde quando a conversa apareceu
        let suave = nucleo::motor::TROCA_SUAVE_MS;
        assert!(!ciclo(&e, &f, app(h(9, 8), "plano do app")).unwrap());
        assert!(trava(&e).motor.lendo_agora().is_none());
        assert!(ciclo(&e, &f, app(h(9, 8) + suave, "plano do app")).unwrap());
        let n = trava(&e);
        assert_eq!(n.motor.lendo_agora(), Some("s1"));
        assert_eq!(n.snapshot(h(9, 8) + suave).unwrap().lendo.as_deref(), Some("s1"));
        let tr = n.banco.trechos_entre(h(0, 0), h(23, 0)).unwrap();
        assert!(tr.iter().any(|x| x.origem == Origem::Leitura && x.inicio == h(9, 8) && x.timer_id == Some(t)));
        assert!(!n.snapshot(h(9, 8)).unwrap().escrevendo);
        drop(n);
        // o foco vai para a caixa de mensagem: muda só a etiqueta, quando se mantém (o laço avisa a tela)
        assert!(!ciclo(&e, &f, Amostra { escrevendo: true, ..app(h(9, 9), "plano do app") }).unwrap());
        assert!(ciclo(&e, &f, Amostra { escrevendo: true, ..app(h(9, 9) + suave, "plano do app") }).unwrap());
        let n = trava(&e);
        let s = n.snapshot(h(9, 9) + suave).unwrap();
        assert!(s.escrevendo);
        assert_eq!(s.grupos[0].timers[0].situacao.as_deref(), Some("escrevendo"));
        assert_eq!(n.banco.trechos_entre(h(0, 0), h(23, 0)).unwrap().iter().filter(|x| x.origem == Origem::Leitura).count(), 1);
    }

    /// Spec 001: 30 min de uso do app do Claude sem achar conversa, com uma sessão do app
    /// trabalhando, deixa a leitura "falhando"; a conversa achada volta a "ok". O arquivo tem só
    /// contagens.
    #[test]
    fn diagnostico_da_leitura_no_app_avisa_a_falha() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("eventos.jsonl");
        let tr = d.path().join("s.jsonl");
        let arquivo = d.path().join("diagnostico-leitura.json");
        titulo(&tr, "Plano do app");
        let e = estado(h(9, 0));
        let t = trava(&e).banco.criar_timer(None, "Projeto A", "#a00").unwrap();
        trava(&e).criar_regra("C:\\p", t).unwrap();
        let app = |t: Ms, conversa: Option<&str>| Amostra {
            t,
            ocioso_ms: 1_000,
            processo: Some("claude".into()),
            titulo: Some("Claude".into()),
            conversa: Conversa::App(conversa.map(str::to_string)),
            em_foco: true,
            ..Default::default()
        };
        assert_eq!(trava(&e).snapshot(h(9, 0)).unwrap().leitura_app.estado, "sem_uso");
        linha(&f, serde_json::json!({"t": h(9, 0), "evento": "UserPromptSubmit", "sessao": "s1", "cwd": "C:\\p", "transcript": tr, "origem": "claude-desktop"}));
        ciclo(&e, &f, am(h(9, 0) + 1_000, 0)).unwrap();
        let mut a = app(h(9, 1), Some("Plano do app"));
        assert!(!diagnosticar(&e, &a, Lentas::default(), &arquivo));
        assert_eq!(trava(&e).snapshot(h(9, 1)).unwrap().leitura_app.estado, "ok");
        // o Claude segue trabalhando na sessão do app, e a conversa some da consulta
        let mut mudou = false;
        let mut ms = h(9, 2);
        while ms <= h(9, 40) {
            if ms % (5 * 60_000) == 0 {
                linha(&f, serde_json::json!({"t": ms, "evento": "PostToolUse", "sessao": "s1", "cwd": "C:\\p", "transcript": tr, "origem": "claude-desktop"}));
                ciclo(&e, &f, am(ms, 0)).unwrap();
            }
            a = app(ms, None);
            mudou |= diagnosticar(&e, &a, Lentas { atrasadas: 1, ..Default::default() }, &arquivo);
            ms += 5_000;
        }
        assert!(mudou, "o estado mudou: a tela precisa saber");
        let s = trava(&e).snapshot(h(9, 40)).unwrap().leitura_app;
        assert_eq!((s.estado.as_str(), s.desde), ("falhando", Some(h(9, 2))));
        let texto = std::fs::read_to_string(&arquivo).unwrap();
        assert!(texto.contains("\"falhando\"") && !texto.contains("Plano") && !texto.contains("s1"), "{texto}");
        // duas conversas reconhecidas seguidas voltam a "ok" (revisão M4)
        assert!(!diagnosticar(&e, &app(h(9, 41), Some("plano do app")), Lentas::default(), &arquivo));
        assert!(diagnosticar(&e, &app(h(9, 41) + 5_000, Some("plano do app")), Lentas::default(), &arquivo));
        assert_eq!(trava(&e).snapshot(h(9, 41)).unwrap().leitura_app.estado, "ok");
    }

    #[test]
    fn ciclo_conta_o_chat_pelos_sinais_sem_gravar_o_titulo() {
        use sinais::conversa::ChatAberto as Lido;
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("eventos.jsonl");
        let e = estado(h(9, 0));
        let sinais = |parando: bool, rodando: &[&str]| {
            Some(sinais_para_o_motor(SinaisChat {
                aba_do_chat: true,
                aberta: Some(Lido { id: "0a1b".into(), titulo: "Receita de bolo".into(), parando }),
                rodando: rodando.iter().map(|t| t.to_string()).collect(),
                barra: true,
                repetidos: vec![],
            }))
        };
        // o Claude responde no Chat, com a janela fora de uso: a sessão nasce e pergunta
        assert!(ciclo(&e, &f, Amostra { chat: sinais(true, &["Receita de bolo"]), ..am(h(9, 0), 0) }).unwrap());
        {
            let n = trava(&e);
            let s = &n.motor.sessoes["chat:0a1b"];
            assert_eq!((s.estado, s.nome.as_deref()), (nucleo::modelo::EstadoSessao::Trabalhando, Some("Receita de bolo")));
            assert_eq!(n.motor.perguntas.len(), 1);
            assert_eq!(n.banco.sessoes_desde(0).unwrap()[0].nome, None, "o título fica só em memória");
            assert_eq!(n.banco.abertos().unwrap().len(), 1, "o trecho do Claude");
        }
        // sem sinal (sem a janela): nada muda
        assert!(!ciclo(&e, &f, am(h(9, 1), 0)).unwrap());
        // a resposta acabou
        assert!(ciclo(&e, &f, Amostra { chat: sinais(false, &[]), ..am(h(9, 2), 0) }).unwrap());
        let n = trava(&e);
        assert!(n.banco.abertos().unwrap().is_empty());
        assert_eq!(n.motor.sessoes["chat:0a1b"].estado, nucleo::modelo::EstadoSessao::EsperandoVoce);
    }

    /// Amostra com o foco num programa fora do Chronn (sem conversa do Claude), usando o PC.
    fn no_programa(t: Ms, processo: &str, nome: &str) -> Amostra {
        let foco = Foco { processo: processo.into(), nome: nome.into(), janela: 7, ..Default::default() };
        Amostra { t, foco: Some(foco), ..am(t, 0) }
    }

    /// Revisão final I1 (spec 016): trocar de um programa sem regra a outro só muda a linha
    /// "agora" (nenhuma `Mudanca`), e a tela precisa saber: senão ela mostra o programa de antes, e
    /// o "Ligar" liga o errado.
    #[test]
    fn a_linha_agora_que_muda_avisa_a_tela() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("eventos.jsonl");
        let e = estado(h(9, 0));
        let agora = |e: &Estado, t: Ms| trava(e).snapshot(t).unwrap().foco_agora.map(|a| a.valor);
        assert!(ciclo(&e, &f, no_programa(h(9, 0), "blender", "Blender")).unwrap(), "a linha aparece");
        assert_eq!(agora(&e, h(9, 0)).as_deref(), Some("blender"));
        assert!(!ciclo(&e, &f, no_programa(h(9, 0) + 5_000, "blender", "Blender")).unwrap(), "o mesmo programa: nada muda");
        assert!(ciclo(&e, &f, no_programa(h(9, 0) + 10_000, "krita", "Krita")).unwrap(), "a linha troca de programa");
        assert_eq!(agora(&e, h(9, 0) + 10_000).as_deref(), Some("krita"));
        assert!(trava(&e).motor.perguntas.is_empty(), "nenhuma pergunta no meio");
        // o Chronn em foco não apaga a linha: nada muda
        let mut chronn = no_programa(h(9, 0) + 15_000, "work-timer", "Chronn");
        chronn.foco.as_mut().unwrap().neutra = true;
        assert!(!ciclo(&e, &f, chronn).unwrap());
        // nenhuma janela em foco: a linha some
        assert!(ciclo(&e, &f, am(h(9, 0) + 20_000, 0)).unwrap(), "a linha some");
        assert_eq!(agora(&e, h(9, 0) + 20_000), None);
    }

    /// O bug da 0.7.0 (24/12): o foco no dock (o clique para expandi-lo) e o Edge debaixo do mouse.
    /// A linha aparece e a tela é avisada; a janela InPrivate não aparece nem tem a barra lida.
    #[test]
    fn a_linha_agora_com_o_foco_no_dock_mostra_o_edge() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("eventos.jsonl");
        let e = estado(h(9, 0));
        let proprio = std::process::id();
        let janela = |processo: &str, titulo: &str, pid: u32, hwnd: isize| JanelaInfo { hwnd, ..janela_titulo(processo, titulo, pid).unwrap() };
        let dock = janela("work-timer", "Chronn", proprio, 9);
        // a amostra como o laço a monta, com o dock em foco
        let no_dock = |t: Ms, em_uso: &JanelaInfo, ultima: Option<&JanelaInfo>| {
            let c = Chamadas::novas();
            let abertas = |h: isize| [Some(em_uso), ultima].into_iter().flatten().find(|j| j.hwnd == h).cloned();
            let de_fora = janelas_do_agora(Some(&dock), Some(em_uso), || ultima.map(|j| j.hwnd), abertas, proprio);
            let mut a = amostra_de(t, 0, Some(JanelaInfo { em_foco: em_uso.hwnd == dock.hwnd, ..em_uso.clone() }), |_, _| None, sem_metadados);
            a.foco = c.foco(Some(dock.clone()), proprio);
            ler_as_de_fora(&e, &mut a, de_fora, |j| c.foco(j, proprio));
            (a, c.contagem().2)
        };
        let agora = |t: Ms| trava(&e).snapshot(t).unwrap().foco_agora.map(|a| (a.tipo, a.valor));
        let claude = janela("claude", "Claude", 5, 41);
        let edge = janela("msedge", "Um jogo - Microsoft Edge", 6, 42);
        let privada = janela("msedge", "Um jogo - [InPrivate] - Microsoft Edge", 6, 42);
        let s = |n: i64| h(9, 0) + n * 5_000;
        // do Claude ao dock: nada a mostrar
        ciclo(&e, &f, no_dock(s(0), &dock, Some(&claude)).0).unwrap();
        assert_eq!(agora(s(0)), None);
        // o mouse no Edge, sem clicar nele
        assert!(ciclo(&e, &f, no_dock(s(1), &edge, Some(&claude)).0).unwrap(), "a linha aparece: a tela é avisada");
        assert_eq!(agora(s(1)), Some(("site".into(), "youtube.com".into())));
        // a janela InPrivate debaixo do mouse, e depois como a última que teve o foco
        for (n, uso, ultima) in [(2, &privada, &claude), (3, &dock, &privada)] {
            let (a, barra) = no_dock(s(n), uso, Some(ultima));
            assert_eq!(barra, 0, "a barra da janela InPrivate não é lida");
            ciclo(&e, &f, a).unwrap();
            assert_eq!(agora(s(n)), None);
        }
        // o Edge clicado e largado entre duas amostras, com o mouse já no dock
        assert!(ciclo(&e, &f, no_dock(s(4), &dock, Some(&edge)).0).unwrap());
        assert_eq!(agora(s(4)), Some(("site".into(), "youtube.com".into())));
        // outro Edge debaixo do mouse: a última já responde, e a barra dele não é lida
        let outro = janela("msedge", "Outro - Microsoft Edge", 6, 43);
        let (a, barra) = no_dock(s(5), &outro, Some(&edge));
        assert_eq!((barra, a.sob_mouse), (1, None), "só a barra da última");
        assert!(trava(&e).banco.abertos().unwrap().is_empty(), "nada conta tempo");
    }

    /// Revisão final I1 (spec 016): sair do programa travado pelo ⏸ ("pausado até sair") ou do
    /// timer encerrado pelo ■ ("encerrado hoje") só muda a etiqueta (nenhuma `Mudanca`, e a linha
    /// "agora" fica como estava, sem nada): a tela precisa saber.
    #[test]
    fn a_etiqueta_da_trava_que_sai_avisa_a_tela() {
        etiqueta_do_foco_que_sai(true, "pausado_ate_sair");
        etiqueta_do_foco_que_sai(false, "encerrado_hoje");
    }

    /// O Trabalho contando pelo Blender, parado pelo ⏸ (`pausar`) ou pelo ■; depois, o Krita (a
    /// regra do Pessoal) e o Blender de novo, antes da troca valer.
    fn etiqueta_do_foco_que_sai(pausar: bool, esperada: &str) {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("eventos.jsonl");
        let e = estado(h(9, 0));
        let t = {
            let mut n = trava(&e);
            let t = n.banco.criar_timer(None, "Trabalho", "#a00").unwrap();
            let u = n.banco.criar_timer(None, "Pessoal", "#b00").unwrap();
            n.salvar_regra_janela("programa", "blender", Some("Blender"), t).unwrap();
            n.salvar_regra_janela("programa", "krita", Some("Krita"), u).unwrap();
            t
        };
        let etiqueta = |ms: Ms| {
            let s = trava(&e).snapshot(ms).unwrap();
            s.grupos.iter().flat_map(|g| &g.timers).find(|x| x.id == t).and_then(|x| x.situacao.clone())
        };
        for i in 0..3 {
            ciclo(&e, &f, no_programa(h(9, 0) + i * 5_000, "blender", "Blender")).unwrap();
        }
        assert_eq!(etiqueta(h(9, 0) + 10_000).as_deref(), Some("usando"));
        {
            let mut n = trava(&e);
            let mud = if pausar { n.motor.pausar(t, h(9, 0) + 11_000) } else { n.motor.encerrar(t, h(9, 0) + 11_000) };
            n.aplicar(&mud).unwrap();
        }
        assert!(!ciclo(&e, &f, no_programa(h(9, 0) + 15_000, "blender", "Blender")).unwrap(), "{esperada}: no Blender, nada muda");
        assert_eq!(etiqueta(h(9, 0) + 15_000).as_deref(), Some(esperada));
        // no Krita: a etiqueta sai, sem nenhuma `Mudanca` (a troca espera) e sem a linha "agora"
        assert!(ciclo(&e, &f, no_programa(h(9, 0) + 20_000, "krita", "Krita")).unwrap(), "{esperada}: a etiqueta sai");
        assert_eq!(etiqueta(h(9, 0) + 20_000), None);
        assert_eq!(trava(&e).snapshot(h(9, 0) + 20_000).unwrap().foco_agora, None);
        // de volta ao Blender antes da troca valer: a etiqueta volta
        assert!(ciclo(&e, &f, no_programa(h(9, 0) + 25_000, "blender", "Blender")).unwrap(), "{esperada}: a etiqueta volta");
        assert_eq!(etiqueta(h(9, 0) + 25_000).as_deref(), Some(esperada));
    }

    #[test]
    fn ciclo_le_a_fila_de_cada_distro_com_o_proprio_offset_e_o_cwd_traduzido() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("win").join("eventos.jsonl");
        let ubuntu = d.path().join("ubuntu").join("eventos.jsonl");
        let debian = d.path().join("debian").join("eventos.jsonl");
        let e = estado(h(9, 0));
        let t = trava(&e).banco.criar_timer(None, "Projeto", "#a00").unwrap();
        trava(&e).criar_regra(r"\\wsl.localhost\Ubuntu\home\u\proj", t).unwrap();
        {
            let mut n = trava(&e);
            let mut cfg = n.banco.config_app().unwrap();
            cfg.pastas_ignoradas = vec![r"\\wsl$\Ubuntu\home\u\pessoal".into()];
            n.salvar_config(&cfg, &d.path().join("hook.json"), h(9, 0)).unwrap();
        }
        linha(&ubuntu, serde_json::json!({"t": h(9, 1), "evento": "UserPromptSubmit", "sessao": "w1", "cwd": "/home/u/proj/api", "origem": "cli"}));
        // a defesa em dobro: o hook.json da distro estava velho e deixou passar a pasta ignorada
        linha(&ubuntu, serde_json::json!({"t": h(9, 1), "evento": "UserPromptSubmit", "sessao": "w2", "cwd": "/home/u/pessoal/x", "origem": "cli"}));
        linha(&debian, serde_json::json!({"t": h(9, 2), "evento": "UserPromptSubmit", "sessao": "d1", "cwd": "/mnt/c/Projetos/x", "origem": "claude-vscode"}));
        let filas = vec![("Ubuntu".to_string(), ubuntu.clone()), ("Debian".to_string(), debian.clone())];
        assert!(ciclo_com_wsl(&e, &f, &filas, am(h(9, 3), 0)).unwrap());
        {
            let n = trava(&e);
            let w1 = &n.motor.sessoes["w1"];
            assert_eq!((w1.cwd.as_str(), w1.origem.as_deref(), w1.timer_id), (r"\\wsl.localhost\Ubuntu\home\u\proj\api", Some("wsl"), Some(t)));
            assert!(!n.motor.sessoes.contains_key("w2"), "a pasta ignorada fica de fora");
            let d1 = &n.motor.sessoes["d1"];
            assert_eq!((d1.cwd.as_str(), d1.origem.as_deref()), (r"C:\Projetos\x", Some("claude-vscode")));
            let tam = |p: &Path| std::fs::metadata(p).unwrap().len().to_string();
            assert_eq!(n.banco.valor("fila_offset_wsl:Ubuntu").unwrap(), Some(tam(&ubuntu)));
            assert_eq!(n.banco.valor("fila_offset_wsl:Debian").unwrap(), Some(tam(&debian)));
            assert_eq!(n.banco.valor("fila_offset").unwrap(), None, "a do Windows é outra");
        }
        // a mesma linha não é relida; a distro que parou (sem a fila) não dá erro
        assert!(!ciclo_com_wsl(&e, &f, &filas, am(h(9, 4), 0)).unwrap());
        let parada = vec![("Ubuntu".to_string(), d.path().join("sumiu").join("eventos.jsonl"))];
        assert!(ciclo_com_wsl(&e, &f, &parada, am(h(9, 5), 0)).is_ok());
        // o offset segue depois de reabrir: o do banco
        trava(&e).offsets_wsl.clear();
        assert!(!ciclo_com_wsl(&e, &f, &filas, am(h(9, 6), 0)).unwrap());
        let novas = trava(&e).motor.perguntas.iter().filter(|(_, p)| matches!(p, nucleo::modelo::Pergunta::SessaoNova { .. })).count();
        assert_eq!(novas, 1, "só a d1 pergunta (a w1 tem regra)");
        // 0.6.1: a distro com evento recente fica "quente" (o laço do WSL roda a cada 2 s), até o
        // fim da sessão
        let quente = crate::wsl_app::QUENTE;
        assert!(trava(&e).distro_quente("Ubuntu", quente) && trava(&e).distro_quente("Debian", quente));
        assert!(!trava(&e).distro_quente("Kali", quente), "sem evento nenhum");
        linha(&ubuntu, serde_json::json!({"t": h(9, 7), "evento": "Stop", "sessao": "w1", "cwd": "/home/u/proj/api", "origem": "cli"}));
        assert!(trava(&e).ler_fila_da_distro("Ubuntu", &ubuntu, h(9, 7)).unwrap());
        assert_eq!(trava(&e).motor.sessoes["w1"].estado, nucleo::modelo::EstadoSessao::EsperandoVoce);
        assert!(trava(&e).distro_quente("Ubuntu", quente));
        linha(&ubuntu, serde_json::json!({"t": h(9, 8), "evento": "SessionEnd", "sessao": "w1", "cwd": "/home/u/proj/api", "origem": "cli"}));
        trava(&e).ler_fila_da_distro("Ubuntu", &ubuntu, h(9, 8)).unwrap();
        assert!(!trava(&e).distro_quente("Ubuntu", quente), "depois do fim da sessão, não");
        assert!(!trava(&e).ler_fila_da_distro("Ubuntu", &ubuntu, h(9, 9)).unwrap(), "nada novo");
    }
}
