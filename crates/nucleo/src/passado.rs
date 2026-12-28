// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! O tempo de antes (spec 026, US 026.1): quanto a pessoa já trabalhou, antes de o Chronn contar,
//! estimado pelo histórico que o Claude Code guarda neste PC (`~\.claude\projects`).
//!
//! Cada linha de mensagem de um transcript tem o horário (`timestamp`) e a pasta (`cwd`). Só esses
//! dois campos saem daqui: o resto da linha (o texto da conversa) é pulado pelo serde sem ser
//! montado em memória, e nada é gravado por este módulo. Os arquivos nunca são alterados.
//!
//! A estimativa: entre duas mensagens seguidas da mesma sessão, uma pausa de até `PAUSA_MAX_MS`
//! conta como trabalho. Sai quase sempre para menos (uma mensagem sozinha vale zero, e a leitura não
//! aparece).

use std::collections::{BTreeMap, BTreeSet};
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

use chrono::NaiveDate;
use fila::pasta_ignorada;
use serde::Deserialize;

use crate::motor::{chave_de_pasta, pasta_larga, raiz_do_projeto, regra_da_pasta, sugestao_de_pasta};
use crate::pastas::dentro_de;
use crate::recentes::{modificado_em, Filtro};
use crate::tempo::{dia_de, proximo_corte, Ms, MIN};

/// Quantos dias para trás entram.
pub const DIAS_DO_PASSADO: u32 = 30;
/// A maior pausa entre duas mensagens que ainda conta como trabalho.
pub const PAUSA_MAX_MS: Ms = 5 * MIN;
/// A pasta com menos que isto fica de fora (uma sessão aberta por engano).
pub const MINIMO_DA_PASTA_MS: Ms = MIN;
/// Quantas pastas dentro de pastas são olhadas (os subagentes ficam em `<sessão>\subagents`).
const FUNDO: u32 = 6;
/// Quantos arquivos são lidos ao mesmo tempo, no máximo.
const LEITORES_MAX: usize = 6;

/// Um intervalo `[início, fim)`.
pub type Intervalo = (Ms, Ms);

/// Os horários de um transcript: as pastas vistas e, de cada mensagem, o instante e a pasta (o lugar
/// dela em `pastas`).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Horarios {
    pub pastas: Vec<String>,
    pub mensagens: Vec<(Ms, usize)>,
}

/// Uma pasta do passado: o tempo estimado nela e o timer da regra que vale para ela, se há.
#[derive(Clone, Debug, PartialEq)]
pub struct PastaDoPassado {
    pub pasta: String,
    pub nome: String,
    pub timer_id: Option<i64>,
    /// Em ordem e sem sobreposição.
    pub trechos: Vec<Intervalo>,
}

impl PastaDoPassado {
    pub fn ms(&self) -> Ms {
        soma(&self.trechos)
    }
}

/// O que se achou, da pasta com mais tempo para a com menos.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Passado {
    pub pastas: Vec<PastaDoPassado>,
}

/// A pasta e o timer que a pessoa escolheu para ela.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Escolha {
    pub pasta: String,
    pub timer_id: i64,
}

/// Uma linha do transcript vista só pelo horário e pela pasta: o serde pula o resto (o texto da
/// conversa) sem montá-lo em memória. Uma linha com um dos dois de outro tipo não é lida.
#[derive(Deserialize)]
struct SoHoraEPasta {
    timestamp: Option<String>,
    cwd: Option<String>,
}

/// Uma linha com imagens pode ter muitos MB: depois dela, a memória da linha é devolvida.
const LINHA_GRANDE: usize = 8 * 1024 * 1024;

/// Os horários das mensagens de um transcript em `[de, ate]`, na ordem do arquivo. Lê linha a linha,
/// sem carregar o arquivo; a linha que não se entende é pulada. `parar`: a pessoa saiu do passo (o
/// que foi lido até ali volta).
pub fn horarios(arquivo: &Path, de: Ms, ate: Ms, parar: &(dyn Fn() -> bool + Sync)) -> Horarios {
    let mut h = Horarios::default();
    let Ok(f) = std::fs::File::open(arquivo) else { return h };
    let mut f = BufReader::with_capacity(256 * 1024, f);
    let mut linha = Vec::new();
    loop {
        linha.clear();
        if linha.capacity() > LINHA_GRANDE {
            linha = Vec::new();
        }
        if parar() || !f.read_until(b'\n', &mut linha).is_ok_and(|n| n > 0) {
            return h;
        }
        let Ok(l) = serde_json::from_slice::<SoHoraEPasta>(&linha) else { continue };
        let (Some(quando), Some(cwd)) = (l.timestamp, l.cwd) else { continue };
        let Ok(t) = chrono::DateTime::parse_from_rfc3339(&quando) else { continue };
        let t = t.timestamp_millis();
        if t < de || t > ate || cwd.trim().is_empty() {
            continue;
        }
        let i = h.pastas.iter().position(|p| *p == cwd).unwrap_or_else(|| {
            h.pastas.push(cwd);
            h.pastas.len() - 1
        });
        h.mensagens.push((t, i));
    }
}

/// Os intervalos de trabalho de uma sessão, com a pasta de cada um (o lugar dela em `h.pastas`): entre
/// duas mensagens seguidas, a pausa de até `PAUSA_MAX_MS` conta, na pasta da primeira das duas.
pub fn intervalos(h: &Horarios) -> Vec<(usize, Ms, Ms)> {
    let mut m = h.mensagens.clone();
    m.sort_by_key(|(t, _)| *t);
    let mut v: Vec<(usize, Ms, Ms)> = vec![];
    for par in m.windows(2) {
        let ((a, pasta), (b, _)) = (par[0], par[1]);
        if b <= a || b - a > PAUSA_MAX_MS {
            continue;
        }
        match v.last_mut() {
            Some((p, _, fim)) if *p == pasta && *fim == a => *fim = b,
            _ => v.push((pasta, a, b)),
        }
    }
    v
}

fn soma(v: &[Intervalo]) -> Ms {
    v.iter().map(|(i, f)| f - i).sum()
}

/// Os intervalos em ordem e sem sobreposição (os que se encostam viram um).
pub fn uniao(mut v: Vec<Intervalo>) -> Vec<Intervalo> {
    v.retain(|(i, f)| f > i);
    v.sort_unstable();
    let mut r: Vec<Intervalo> = Vec::with_capacity(v.len());
    for (i, f) in v {
        match r.last_mut() {
            Some((_, af)) if i <= *af => *af = (*af).max(f),
            _ => r.push((i, f)),
        }
    }
    r
}

/// O que sobra de `v` (em ordem e sem sobreposição) sem o que está em `fora`.
pub fn menos(v: &[Intervalo], fora: &[Intervalo]) -> Vec<Intervalo> {
    let fora = uniao(fora.to_vec());
    let mut r = vec![];
    let mut k = 0;
    for &(ini, fim) in v {
        // os de antes deste não tocam mais nenhum
        while k < fora.len() && fora[k].1 <= ini {
            k += 1;
        }
        let mut de = ini;
        for &(fi, ff) in fora[k..].iter().take_while(|(fi, _)| *fi < fim) {
            if fi > de {
                r.push((de, fi));
            }
            de = de.max(ff);
        }
        if de < fim {
            r.push((de, fim));
        }
    }
    r
}

/// O intervalo que cruza o corte do dia vira um em cada dia de trabalho.
pub fn dividir_no_corte(v: &[Intervalo], corte_min: u32, fuso_min: i32) -> Vec<Intervalo> {
    let mut r = Vec::with_capacity(v.len());
    for &(mut de, fim) in v {
        while de < fim {
            let ate = proximo_corte(de, corte_min, fuso_min).min(fim);
            r.push((de, ate));
            de = ate;
        }
    }
    r
}

/// Em quantos dias de trabalho há tempo.
pub fn dias_com_trabalho(p: &Passado, corte_min: u32, fuso_min: i32) -> usize {
    let mut dias: BTreeSet<NaiveDate> = BTreeSet::new();
    for (de, _) in p.pastas.iter().flat_map(|x| dividir_no_corte(&x.trechos, corte_min, fuso_min)) {
        dias.insert(dia_de(de, corte_min, fuso_min));
    }
    dias.len()
}

/// Um transcript: o arquivo, a sessão dele e o tamanho.
struct Transcript {
    arquivo: PathBuf,
    sessao: String,
    bytes: u64,
}

/// Os transcripts mexidos desde `desde`: os `.jsonl` de cada pasta de projeto (o nome é o da sessão)
/// e os de dentro da pasta de uma sessão (`<sessão>\subagents\…`), que são dela.
fn transcripts(pasta_projetos: &Path, desde: Ms) -> Vec<Transcript> {
    fn olhar(dir: &Path, sessao: Option<&str>, fundo: u32, desde: Ms, v: &mut Vec<Transcript>) {
        let Ok(itens) = std::fs::read_dir(dir) else { return };
        for e in itens.filter_map(Result::ok) {
            // um atalho de pasta (link, junction) não é seguido
            let Ok(tipo) = e.file_type() else { continue };
            let p = e.path();
            if tipo.is_dir() {
                if fundo > 0 {
                    let nome = e.file_name().to_string_lossy().into_owned();
                    olhar(&p, Some(sessao.unwrap_or(&nome)), fundo - 1, desde, v);
                }
                continue;
            }
            if !tipo.is_file() || !p.extension().is_some_and(|x| x.eq_ignore_ascii_case("jsonl")) {
                continue;
            }
            if modificado_em(&p).is_none_or(|m| m < desde) {
                continue;
            }
            let nome = p.file_stem().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            let bytes = e.metadata().map_or(0, |m| m.len());
            v.push(Transcript { arquivo: p, sessao: sessao.map_or(nome, str::to_string), bytes });
        }
    }
    let mut v = vec![];
    let Ok(projetos) = std::fs::read_dir(pasta_projetos) else { return v };
    for e in projetos.filter_map(Result::ok).filter(|e| e.file_type().is_ok_and(|t| t.is_dir())) {
        olhar(&e.path(), None, FUNDO, desde, &mut v);
    }
    // sempre na mesma ordem (o nome mostrado de uma pasta é o do primeiro arquivo)
    v.sort_by(|a, b| a.arquivo.cmp(&b.arquivo));
    v
}

/// Em que pasta da lista entra cada pasta vista numa sessão: a da regra que vale para ela (com o
/// timer); sem regra, aquela em que a sessão começou, se esta está dentro dela; senão, ela mesma (num
/// worktree, a raiz do projeto). Nula: a que nunca conta, a raiz de um drive e a pasta do usuário.
fn lugar_das_pastas(pastas: &[String], filtro: &Filtro) -> Vec<Option<(String, Option<i64>)>> {
    let mut comeco: Option<String> = None;
    pastas
        .iter()
        .map(|cwd| {
            let raiz = raiz_do_projeto(cwd).trim_end_matches(['\\', '/']);
            if raiz.is_empty()
                || pasta_larga(raiz, filtro.perfil)
                || pasta_ignorada(cwd, filtro.ignoradas)
                || pasta_ignorada(raiz, filtro.ignoradas)
            {
                return None;
            }
            if let Some(r) = regra_da_pasta(filtro.regras, raiz) {
                return Some((r.pasta.trim_end_matches(['\\', '/']).to_string(), Some(r.timer_id)));
            }
            let c = comeco.get_or_insert_with(|| raiz.to_string());
            Some((if dentro_de(raiz, c) { c.clone() } else { raiz.to_string() }, None))
        })
        .collect()
}

/// O que se trabalhou nos últimos `dias` antes de `agora`, por pasta, pelos transcripts de
/// `pasta_projetos` (`~\.claude\projects`). Do `filtro`, as regras não tiram a pasta: dão o timer dela.
/// `ja_contadas`: de cada sessão que o Chronn conhece, o instante desde o qual o tempo dela é com ele
/// (dali em diante não é passado). `parar` verdadeiro no meio devolve vazio.
pub fn ler(
    pasta_projetos: &Path,
    agora: Ms,
    dias: u32,
    filtro: &Filtro,
    ja_contadas: &BTreeMap<String, Ms>,
    parar: &(dyn Fn() -> bool + Sync),
) -> Passado {
    type Achado = (String, Option<i64>, Vec<Intervalo>);
    let desde = agora - Ms::from(dias) * 24 * 60 * MIN;
    let arquivos = transcripts(pasta_projetos, desde);
    let um = |t: &Transcript| -> Vec<Achado> {
        let ate = ja_contadas.get(&t.sessao).copied().unwrap_or(Ms::MAX);
        let h = horarios(&t.arquivo, desde, agora, parar);
        let lugares = lugar_das_pastas(&h.pastas, filtro);
        let mut v: Vec<Achado> = vec![];
        for (i, de, fim) in intervalos(&h) {
            let (Some((pasta, timer)), true) = (&lugares[i], de < ate) else { continue };
            let trecho = (de, fim.min(ate));
            match v.iter_mut().find(|(p, ..)| p == pasta) {
                Some((.., trechos)) => trechos.push(trecho),
                None => v.push((pasta.clone(), *timer, vec![trecho])),
            }
        }
        v
    };
    // vários ao mesmo tempo, os maiores primeiro (um só deles pode ter 1 GB); no máximo metade do
    // processador, para o PC seguir livre
    let mut ordem: Vec<usize> = (0..arquivos.len()).collect();
    ordem.sort_by_key(|&i| std::cmp::Reverse(arquivos[i].bytes));
    let leitores = std::thread::available_parallelism().map_or(1, |n| n.get() / 2).clamp(1, LEITORES_MAX);
    let (vez, achados) = (AtomicUsize::new(0), Mutex::new(vec![vec![]; arquivos.len()]));
    std::thread::scope(|s| {
        for _ in 0..leitores.min(arquivos.len()) {
            s.spawn(|| {
                while let Some(&i) = ordem.get(vez.fetch_add(1, Ordering::Relaxed)) {
                    let v = um(&arquivos[i]);
                    achados.lock().unwrap_or_else(|e| e.into_inner())[i] = v;
                }
            });
        }
    });
    if parar() {
        return Passado::default();
    }
    let mut pastas: Vec<PastaDoPassado> = vec![];
    let mut lugar: BTreeMap<String, usize> = BTreeMap::new();
    for (pasta, timer_id, trechos) in achados.into_inner().unwrap_or_else(|e| e.into_inner()).into_iter().flatten() {
        let i = *lugar.entry(chave_de_pasta(&pasta)).or_insert_with(|| {
            pastas.push(PastaDoPassado { nome: sugestao_de_pasta(&pasta), pasta, timer_id, trechos: vec![] });
            pastas.len() - 1
        });
        pastas[i].trechos.extend(trechos);
    }
    for p in &mut pastas {
        p.trechos = uniao(std::mem::take(&mut p.trechos));
    }
    pastas.retain(|p| p.ms() >= MINIMO_DA_PASTA_MS);
    pastas.sort_by(|a, b| b.ms().cmp(&a.ms()).then_with(|| a.pasta.cmp(&b.pasta)));
    Passado { pastas }
}

/// Do que já foi trazido (timer e trecho), o que veio destes trechos de uma pasta. A pasta não fica
/// gravada; o que a denuncia é o instante exato (em ms) do começo ou do fim de um trecho dela. Um timer
/// que tem um pedaço assim recebeu o trecho inteiro, então os outros pedaços dele ali contam também. Uma
/// pasta trabalhada na mesma hora não tem esses instantes, e segue valendo para as duas.
pub fn ja_veio(trechos: &[Intervalo], trazidos: &[(i64, Intervalo)]) -> Vec<(i64, Intervalo)> {
    let mut r = vec![];
    for &(ini, fim) in trechos {
        let ali: Vec<&(i64, Intervalo)> = trazidos.iter().filter(|(_, (de, ate))| *de < fim && ini < *ate).collect();
        let dela = |timer: i64| ali.iter().any(|(t, (de, ate))| *t == timer && (*de == ini || *ate == fim));
        r.extend(ali.iter().filter(|(t, _)| dela(*t)).map(|(t, (de, ate))| (*t, (ini.max(*de), fim.min(*ate)))));
    }
    r
}

/// O que cada escolha traz, na ordem delas: o tempo da pasta sem o que o timer já tem (`ja_tem`: o
/// medido, mesmo descartado, e o trazido antes), sem o que esta pasta já deu a outro timer (`trazidos`,
/// de todos eles) e sem o que uma escolha anterior já deu ao mesmo timer. A soma das escolhas é, assim,
/// exatamente o que entra.
pub fn a_trazer(
    p: &Passado,
    escolhas: &[Escolha],
    ja_tem: &BTreeMap<i64, Vec<Intervalo>>,
    trazidos: &[(i64, Intervalo)],
) -> Vec<Vec<Intervalo>> {
    let mut ja_tem = ja_tem.clone();
    escolhas
        .iter()
        .map(|e| {
            let chave = chave_de_pasta(&e.pasta);
            let Some(pasta) = p.pastas.iter().find(|x| chave_de_pasta(&x.pasta) == chave) else { return vec![] };
            let dele = ja_tem.entry(e.timer_id).or_default();
            let em_outro: Vec<Intervalo> = ja_veio(&pasta.trechos, trazidos).into_iter().map(|(_, t)| t).collect();
            let v = menos(&menos(&pasta.trechos, &em_outro), dele);
            dele.extend(&v);
            v
        })
        .collect()
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::modelo::RegraPasta;
    use crate::tempo::ms_local;
    use std::time::{Duration, SystemTime, UNIX_EPOCH};

    const F: i32 = -180;
    const DIA: Ms = 24 * 60 * MIN;
    /// Um meio-dia fixo, para as contas.
    fn h(hh: u32, mm: u32) -> Ms {
        ms_local(2026, 11, 20, hh, mm, F)
    }
    fn iso(t: Ms) -> String {
        chrono::DateTime::from_timestamp_millis(t).unwrap().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
    }
    fn msg(t: Ms, cwd: &str) -> String {
        serde_json::json!({ "type": "user", "message": { "role": "user", "content": "SEGREDO da conversa" }, "timestamp": iso(t), "cwd": cwd }).to_string()
    }
    /// Um arquivo em `base/caminho`, com a data de modificação em `quando`.
    fn arquivo(base: &Path, caminho: &str, linhas: &[String], quando: Ms) -> PathBuf {
        let p = base.join(caminho);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(&p, linhas.join("\n")).unwrap();
        let t = UNIX_EPOCH + Duration::from_millis(quando as u64);
        std::fs::File::options().write(true).open(&p).unwrap().set_modified(t).unwrap();
        p
    }
    const PERFIL: &str = "C:\\Users\\usuario";
    fn sem_filtro() -> Filtro<'static> {
        Filtro { regras: &[], ignoradas: &[], perfil: Some(PERFIL) }
    }
    fn le(base: &Path, agora: Ms, filtro: &Filtro) -> Passado {
        ler(base, agora, DIAS_DO_PASSADO, filtro, &BTreeMap::new(), &|| false)
    }
    fn resumo(p: &Passado) -> Vec<(String, Ms, Option<i64>)> {
        p.pastas.iter().map(|x| (x.pasta.clone(), x.ms() / MIN, x.timer_id)).collect()
    }

    #[test]
    fn do_transcript_so_saem_o_horario_e_a_pasta() {
        let d = tempfile::tempdir().unwrap();
        let linhas = vec![
            msg(h(9, 0), "D:\\p\\loja"),
            "{ linha quebrada".to_string(),
            // sem horário, sem pasta, com o horário só dentro da mensagem: não contam
            serde_json::json!({ "type": "user", "cwd": "D:\\p\\loja", "message": "SEGREDO" }).to_string(),
            serde_json::json!({ "type": "queue-operation", "timestamp": iso(h(9, 1)), "content": "SEGREDO" }).to_string(),
            serde_json::json!({ "message": { "timestamp": iso(h(9, 1)), "cwd": "D:\\Errada" } }).to_string(),
            serde_json::json!({ "timestamp": 12, "cwd": "D:\\p\\loja" }).to_string(),
            serde_json::json!({ "timestamp": "ontem", "cwd": "D:\\p\\loja" }).to_string(),
            String::new(),
            msg(h(9, 2), "D:\\p\\site"),
            msg(h(9, 3), "D:\\p\\loja"),
        ];
        let p = arquivo(d.path(), "a/1.jsonl", &linhas, h(9, 3));
        let r = horarios(&p, 0, Ms::MAX, &|| false);
        assert_eq!(r.pastas, ["D:\\p\\loja", "D:\\p\\site"]);
        assert_eq!(r.mensagens, [(h(9, 0), 0), (h(9, 2), 1), (h(9, 3), 0)]);
        assert!(!format!("{r:?}").contains("SEGREDO"), "o texto da conversa não sai do leitor");
        // só o que está entre os dois instantes
        assert_eq!(horarios(&p, h(9, 1), h(9, 2), &|| false).mensagens, [(h(9, 2), 0)]);
        assert_eq!(horarios(&d.path().join("nao-existe.jsonl"), 0, Ms::MAX, &|| false), Horarios::default());
    }

    #[test]
    fn a_pausa_de_ate_5_min_conta_e_a_mensagem_sozinha_vale_zero() {
        let uma = |v: &[Ms]| Horarios { pastas: vec!["D:\\p".into()], mensagens: v.iter().map(|t| (*t, 0)).collect() };
        let t = h(9, 0);
        assert_eq!(intervalos(&uma(&[t, t + 5 * MIN])), [(0, t, t + 5 * MIN)], "5 min contam");
        assert_eq!(intervalos(&uma(&[t, t + 5 * MIN + 1])), [], "5 min e 1 ms, não");
        assert_eq!(intervalos(&uma(&[t])), []);
        assert_eq!(intervalos(&uma(&[])), []);
        // seguidas, viram um trecho só; fora de ordem, o mesmo
        let junto = [(0, t, t + 8 * MIN)];
        assert_eq!(intervalos(&uma(&[t, t + 4 * MIN, t + 8 * MIN])), junto);
        assert_eq!(intervalos(&uma(&[t + 8 * MIN, t, t + 4 * MIN])), junto);
        // duas pastas na mesma sessão: o tempo até a mensagem seguinte é da pasta em que se estava
        let duas = Horarios { pastas: vec!["D:\\a".into(), "D:\\b".into()], mensagens: vec![(t, 0), (t + MIN, 1), (t + 3 * MIN, 1)] };
        assert_eq!(intervalos(&duas), [(0, t, t + MIN), (1, t + MIN, t + 3 * MIN)]);
    }

    #[test]
    fn juntar_e_tirar_intervalos() {
        assert_eq!(uniao(vec![(5, 9), (0, 3), (2, 4), (4, 5), (7, 7)]), [(0, 9)]);
        assert_eq!(uniao(vec![(0, 3), (4, 5)]), [(0, 3), (4, 5)]);
        assert_eq!(menos(&[(0, 10)], &[(2, 4), (6, 7)]), [(0, 2), (4, 6), (7, 10)]);
        assert_eq!(menos(&[(0, 10), (20, 30)], &[(5, 25)]), [(0, 5), (25, 30)]);
        assert_eq!(menos(&[(0, 10)], &[(0, 10)]), []);
        assert_eq!(menos(&[(0, 10)], &[]), [(0, 10)]);
        // fora de ordem e sobrepostos também valem
        assert_eq!(menos(&[(0, 10)], &[(6, 8), (1, 3), (2, 4)]), [(0, 1), (4, 6), (8, 10)]);
    }

    #[test]
    fn o_trecho_que_cruza_o_corte_do_dia_e_dividido() {
        let meia_noite = ms_local(2026, 11, 21, 0, 0, F);
        let v = [(meia_noite - 10 * MIN, meia_noite + 5 * MIN)];
        assert_eq!(dividir_no_corte(&v, 0, F), [(meia_noite - 10 * MIN, meia_noite), (meia_noite, meia_noite + 5 * MIN)]);
        // com o corte às 3h, o mesmo trecho é de um dia só
        assert_eq!(dividir_no_corte(&v, 180, F), v);
    }

    #[test]
    fn le_todos_os_transcripts_dos_30_dias_e_os_dos_subagentes() {
        let d = tempfile::tempdir().unwrap();
        let agora = h(18, 0);
        // dois arquivos na mesma pasta: o mais novo e o mais velho contam
        arquivo(d.path(), "p/novo.jsonl", &[msg(h(9, 0), "D:\\p\\loja"), msg(h(9, 4), "D:\\p\\loja")], h(9, 4));
        let velho = h(9, 0) - 10 * DIA;
        arquivo(d.path(), "p/velho.jsonl", &[msg(velho, "D:\\p\\loja"), msg(velho + 3 * MIN, "D:\\p\\loja")], velho);
        // o do subagente, na mesma hora da sessão, não dobra; o que passa dela, soma
        arquivo(d.path(), "p/novo/subagents/agent-1.jsonl", &[msg(h(9, 2), "D:\\p\\loja"), msg(h(9, 6), "D:\\p\\loja")], h(9, 6));
        // num worktree, vale a raiz do projeto
        let w = "D:\\p\\loja\\.claude\\worktrees\\x";
        arquivo(d.path(), "w/1.jsonl", &[msg(h(10, 0), w), msg(h(10, 1), w)], h(10, 1));
        // mais de 30 dias: fora, mesmo num arquivo mexido há pouco
        let antigo = agora - 31 * DIA;
        arquivo(d.path(), "q/1.jsonl", &[msg(antigo, "D:\\p\\velha"), msg(antigo + 4 * MIN, "D:\\p\\velha")], agora);
        // outro tipo de arquivo não conta
        arquivo(d.path(), "p/notas.txt", &[msg(h(11, 0), "D:\\p\\txt"), msg(h(11, 4), "D:\\p\\txt")], agora);
        let r = le(d.path(), agora, &sem_filtro());
        assert_eq!(resumo(&r), [("D:\\p\\loja".to_string(), 6 + 3 + 1, None)]);
        assert_eq!(r.pastas[0].nome, "loja");
        assert_eq!(r.pastas[0].trechos.first(), Some(&(velho, velho + 3 * MIN)), "em ordem");
        assert_eq!(dias_com_trabalho(&r, 0, F), 2);
        // sem a pasta do Claude Code: nada
        assert_eq!(le(&d.path().join("nao-existe"), agora, &sem_filtro()), Passado::default());
    }

    #[test]
    fn duas_sessoes_ao_mesmo_tempo_na_mesma_pasta_nao_dobram_e_em_duas_pastas_somam() {
        let d = tempfile::tempdir().unwrap();
        let agora = h(18, 0);
        arquivo(d.path(), "a/1.jsonl", &[msg(h(9, 0), "D:\\p\\loja"), msg(h(9, 4), "D:\\p\\loja")], agora);
        arquivo(d.path(), "a/2.jsonl", &[msg(h(9, 1), "d:/p/LOJA/"), msg(h(9, 5), "d:/p/LOJA/")], agora);
        arquivo(d.path(), "b/3.jsonl", &[msg(h(9, 0), "D:\\p\\site"), msg(h(9, 3), "D:\\p\\site")], agora);
        let r = le(d.path(), agora, &sem_filtro());
        assert_eq!(resumo(&r), [("D:\\p\\loja".to_string(), 5, None), ("D:\\p\\site".to_string(), 3, None)]);
        // as mensagens de sessões diferentes não se emendam: 9:00 de uma e 9:04 da outra não são 4 min
        let d = tempfile::tempdir().unwrap();
        arquivo(d.path(), "a/1.jsonl", &[msg(h(9, 0), "D:\\p\\x")], agora);
        arquivo(d.path(), "a/2.jsonl", &[msg(h(9, 4), "D:\\p\\x")], agora);
        assert_eq!(le(d.path(), agora, &sem_filtro()), Passado::default());
    }

    #[test]
    fn a_subpasta_da_sessao_conta_na_pasta_em_que_ela_comecou() {
        let d = tempfile::tempdir().unwrap();
        let agora = h(18, 0);
        let linhas = [msg(h(9, 0), "D:\\p\\loja"), msg(h(9, 2), "D:\\p\\loja\\app"), msg(h(9, 4), "D:\\outra"), msg(h(9, 6), "D:\\outra")];
        arquivo(d.path(), "a/1.jsonl", &linhas, agora);
        assert_eq!(resumo(&le(d.path(), agora, &sem_filtro())), [("D:\\p\\loja".to_string(), 4, None), ("D:\\outra".to_string(), 2, None)]);
    }

    #[test]
    fn a_pasta_ligada_fica_com_o_timer_e_a_que_nunca_conta_sai() {
        let d = tempfile::tempdir().unwrap();
        let agora = h(18, 0);
        for (i, cwd) in ["G:\\Empresa\\Projeto A\\sub", "G:\\Empresa\\Projeto A", "D:\\pessoal\\notas", "C:\\Users\\usuario", "D:\\"].iter().enumerate() {
            let t = h(9, 0) + i as Ms * 10 * MIN;
            arquivo(d.path(), &format!("p{i}/1.jsonl"), &[msg(t, cwd), msg(t + 2 * MIN, cwd)], agora);
        }
        let regras = [RegraPasta { id: 1, pasta: "G:\\Empresa\\Projeto A".into(), timer_id: 7 }];
        let ignoradas = ["D:\\pessoal".to_string()];
        let filtro = Filtro { regras: &regras, ignoradas: &ignoradas, perfil: Some(PERFIL) };
        assert_eq!(resumo(&le(d.path(), agora, &filtro)), [("G:\\Empresa\\Projeto A".to_string(), 4, Some(7))]);
    }

    #[test]
    fn a_sessao_que_o_chronn_ja_contou_fica_fora_dali_em_diante() {
        let d = tempfile::tempdir().unwrap();
        let agora = h(18, 0);
        let v: Vec<String> = (0..=5).map(|i| msg(h(9, 0) + i * 4 * MIN, "D:\\p\\loja")).collect();
        arquivo(d.path(), "a/s1.jsonl", &v, agora);
        // o subagente é da mesma sessão (a pasta dele tem o nome dela)
        arquivo(d.path(), "a/s1/subagents/agent-1.jsonl", &v, agora);
        let contadas = BTreeMap::from([("s1".to_string(), h(9, 8))]);
        let r = ler(d.path(), agora, 30, &sem_filtro(), &contadas, &|| false);
        assert_eq!(resumo(&r), [("D:\\p\\loja".to_string(), 8, None)], "só o que veio antes do primeiro trecho");
        let contadas = BTreeMap::from([("s1".to_string(), h(8, 0))]);
        assert_eq!(ler(d.path(), agora, 30, &sem_filtro(), &contadas, &|| false), Passado::default());
    }

    #[test]
    fn menos_de_um_minuto_fica_de_fora_e_parar_devolve_vazio() {
        let d = tempfile::tempdir().unwrap();
        let agora = h(18, 0);
        arquivo(d.path(), "a/1.jsonl", &[msg(h(9, 0), "D:\\p\\x"), msg(h(9, 0) + 59_000, "D:\\p\\x")], agora);
        assert_eq!(le(d.path(), agora, &sem_filtro()), Passado::default());
        arquivo(d.path(), "b/1.jsonl", &[msg(h(9, 0), "D:\\p\\y"), msg(h(9, 1), "D:\\p\\y")], agora);
        assert_eq!(resumo(&le(d.path(), agora, &sem_filtro())), [("D:\\p\\y".to_string(), 1, None)]);
        // a pessoa saiu do passo no meio da leitura
        assert_eq!(ler(d.path(), agora, 30, &sem_filtro(), &BTreeMap::new(), &|| true), Passado::default());
    }

    #[test]
    fn a_trazer_tira_o_que_o_timer_ja_tem_e_nao_repete_entre_as_pastas() {
        let pasta = |p: &str, v: &[Intervalo]| PastaDoPassado { pasta: p.into(), nome: p.into(), timer_id: None, trechos: v.to_vec() };
        let p = Passado { pastas: vec![pasta("D:\\a", &[(0, 100)]), pasta("D:\\b", &[(50, 150)]), pasta("D:\\c", &[(0, 10)])] };
        let e = |p: &str, t: i64| Escolha { pasta: p.into(), timer_id: t };
        let nada = BTreeMap::new();
        // duas pastas no mesmo timer: a hora das duas entra uma vez; em timers diferentes, nas duas
        assert_eq!(a_trazer(&p, &[e("D:\\a", 1), e("D:\\b", 1)], &nada, &[]), [vec![(0, 100)], vec![(100, 150)]]);
        assert_eq!(a_trazer(&p, &[e("D:\\a", 1), e("D:\\b", 2)], &nada, &[]), [vec![(0, 100)], vec![(50, 150)]]);
        // o que o timer já tem (medido ou trazido antes) sai
        let ja = BTreeMap::from([(1, vec![(20, 30)])]);
        assert_eq!(a_trazer(&p, &[e("d:/a/", 1)], &ja, &[]), [vec![(0, 20), (30, 100)]]);
        assert_eq!(a_trazer(&p, &[e("D:\\a", 1)], &BTreeMap::from([(1, vec![(0, 100)])]), &[]), [vec![]]);
        // uma pasta que não foi achada, ou repetida, não traz nada
        assert_eq!(a_trazer(&p, &[e("D:\\z", 1), e("D:\\c", 1), e("D:\\c", 1)], &nada, &[]), [vec![], vec![(0, 10)], vec![]]);
    }

    /// A página manda só a pasta e o timer: uma hora mandada junto é recusada.
    #[test]
    fn a_escolha_nao_aceita_horas() {
        let boa: Escolha = serde_json::from_str(r#"{"pasta":"D:\\a","timer_id":1}"#).unwrap();
        assert_eq!(boa, Escolha { pasta: "D:\\a".into(), timer_id: 1 });
        assert!(serde_json::from_str::<Escolha>(r#"{"pasta":"D:\\a","timer_id":1,"ms":3600000}"#).is_err());
    }

    /// A medida no PC de verdade (só os números; nenhum nome de pasta sai): `cargo test --release -p
    /// nucleo medir_o_passado -- --ignored --nocapture`.
    #[test]
    #[ignore = "lê o ~/.claude de verdade: só para medir"]
    fn medir_o_passado_deste_pc() {
        let base = PathBuf::from(std::env::var("USERPROFILE").unwrap()).join(".claude").join("projects");
        let agora = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_millis() as Ms;
        let perfil = std::env::var("USERPROFILE").ok();
        let t = std::time::Instant::now();
        let filtro = Filtro { regras: &[], ignoradas: &[], perfil: perfil.as_deref() };
        let r = le(&base, agora, &filtro);
        println!(
            "{} ms · {} pastas · {} trechos · {} min · {} dias",
            t.elapsed().as_millis(),
            r.pastas.len(),
            r.pastas.iter().map(|p| p.trechos.len()).sum::<usize>(),
            r.pastas.iter().map(PastaDoPassado::ms).sum::<Ms>() / MIN,
            dias_com_trabalho(&r, 0, F)
        );
    }
}
