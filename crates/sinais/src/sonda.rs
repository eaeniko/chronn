// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! Sondas da rodada 26 (só medição, só em teste, ignoradas por padrão): como o Chat e o Cowork do
//! app do Claude aparecem na UI Automation, se o botão de enviar muda de estado, se a barra lateral
//! diz que uma sessão está trabalhando e se o título do terminal traz o nome da sessão.
//!
//! Privacidade: nenhum título, nome de conversa, texto de mensagem ou da caixa é mostrado. Só saem
//! o sufixo de app do nome de um `Document` ("Claude Code", "Claude"…), o tamanho do resto, os
//! tipos e as classes dos elementos, o `AutomationId`, o `IsEnabled` e os nomes de botões que são
//! rótulos do app (enviar, parar…). O texto da caixa nunca é pedido (nada de `ValuePattern`).

/// Palavras de rótulo de botão do app. Um nome só sai inteiro se **todas** as palavras dele estão
/// aqui (fora "Model:" e "Permission mode:", que saem só com o primeiro pedaço); o resto sai só
/// como tamanho, para nenhum título da barra lateral nem linha da conversa escapar.
const ROTULOS: &[&str] = &[
    "send", "message", "enviar", "mensagem", "stop", "response", "parar", "resposta", "interromper", "submit",
    "cancel", "cancelar", "attach", "anexar", "add", "adicionar", "files", "connectors", "and", "more", "use",
    "voice", "mode", "dictate", "microphone", "tools", "upload", "queue", "this", "task", "nested", "session",
    "1", "2", "3",
];

/// Palavras de estado que a barra lateral pode pôr no fim do nome de um item.
const ESTADOS: &[&str] = &[
    "running", "executando", "rodando", "working", "trabalhando", "thinking", "pensando", "waiting", "aguardando",
    "esperando", "needs", "precisa", "idle", "unread", "done", "concluído", "concluída", "error", "erro", "paused",
    "pausado", "pausada", "awaiting", "input", "approval", "aprovação", "permission",
];

/// O nome de um botão, se é um rótulo do app (todas as palavras em `ROTULOS`); "Model: …" e
/// "Permission mode: …" saem só com o pedaço antes dos dois-pontos; o resto, só o tamanho.
pub fn rotulo_ou_tamanho(nome: &str) -> String {
    let m = nome.trim().to_lowercase();
    for prefixo in ["model:", "permission mode:"] {
        if m.starts_with(prefixo) {
            return format!("{:?} <{} car.>", &nome.trim()[..prefixo.len()], m.chars().count() - prefixo.chars().count());
        }
    }
    let palavras: Vec<&str> = m.split(|c: char| !c.is_alphanumeric()).filter(|p| !p.is_empty()).collect();
    if !palavras.is_empty() && palavras.iter().all(|p| ROTULOS.contains(p)) {
        format!("{:?}", nome.trim())
    } else {
        format!("<{} car.>", nome.chars().count())
    }
}

/// O sufixo de app do nome de um `Document` ("… - Claude Code" → "Claude Code") e o tamanho do
/// resto. Sem sufixo com "claude" ou "cowork": só o tamanho.
pub fn sufixo_do_documento(nome: &str) -> String {
    let n = nome.trim();
    if n.is_empty() {
        return "<sem nome>".into();
    }
    for sep in [" - ", " — ", " · ", " | "] {
        if let Some((resto, suf)) = n.rsplit_once(sep) {
            let s = suf.trim().to_lowercase();
            if ["claude", "claude code", "cowork"].contains(&s.as_str()) {
                return format!("<{} car.>{sep}{suf}", resto.chars().count());
            }
        }
    }
    let m = n.to_lowercase();
    if ["claude", "claude code", "cowork", "chat"].contains(&m.as_str()) {
        return format!("{n:?}");
    }
    format!("<{} car., sem sufixo de app>", n.chars().count())
}

/// Se o nome de um item termina numa palavra de estado: a forma, com o título trocado pelo
/// tamanho ("<23 car.>, Running"). Senão, `None`.
pub fn estado_no_fim(nome: &str) -> Option<String> {
    let n = nome.trim_end();
    let m = n.to_lowercase();
    if m.len() != n.len() {
        return None;
    }
    // palavras que podem vir depois do estado ("needs your input"); outras seriam do título
    let ligacao = ["your", "you", "for", "de", "sua", "você", "voce", "a", "o"];
    for e in ESTADOS {
        // a palavra de estado inteira no fim, com só palavras de estado ou de ligação depois
        let Some(i) = m.rfind(e) else { continue };
        let inteira_antes = m[..i].chars().next_back().is_some_and(|c| !c.is_alphanumeric());
        let inteira_depois = m[i + e.len()..].chars().next().is_none_or(|c| !c.is_alphanumeric());
        let depois = &n[i..];
        let palavras: Vec<String> = depois.to_lowercase().split_whitespace().map(|p| p.trim_matches(|c: char| !c.is_alphanumeric()).to_string()).collect();
        let so_estado = palavras.iter().all(|p| p.is_empty() || ligacao.contains(&p.as_str()) || ESTADOS.contains(&p.as_str()));
        if i == 0 || !inteira_antes || !inteira_depois || palavras.len() > 4 || !so_estado {
            continue;
        }
        let antes = &n[..i];
        let titulo = antes.trim_end_matches(|c: char| !c.is_alphanumeric());
        let sep = &antes[titulo.len()..];
        return Some(format!("<{} car.>{sep:?}{depois}", titulo.chars().count()));
    }
    None
}

/// Palavras de nome de tela do app (r27): o resto de um "… - Claude" só sai inteiro se todas as
/// palavras dele estão aqui ("New chat", "Projects"); senão, só o tamanho.
const TELAS: &[&str] = &[
    "new", "chat", "chats", "nova", "novo", "conversa", "conversas", "claude", "projects", "project", "projetos",
    "recents", "recentes", "settings", "configurações", "ajustes", "artifacts", "home", "início", "customize",
    "code", "cowork", "search", "buscar", "library", "biblioteca",
];

/// O nome de um `Document` do app (r27): como o `sufixo_do_documento`, mas o resto sai inteiro se
/// é um nome de tela (`TELAS`).
pub fn tela_do_documento(nome: &str) -> String {
    let n = nome.trim();
    if let Some((resto, suf)) = n.rsplit_once(" - ") {
        let palavras: Vec<String> =
            resto.to_lowercase().split(|c: char| !c.is_alphanumeric()).filter(|p| !p.is_empty()).map(str::to_string).collect();
        if !palavras.is_empty() && palavras.iter().all(|p| TELAS.contains(&p.as_str())) && suf.trim().to_lowercase().starts_with("claude") {
            return format!("{:?} - {}", resto.trim(), suf.trim());
        }
    }
    sufixo_do_documento(nome)
}

/// Um pedaço de caminho parece um id (uuid ou hexadecimal/letras e números longos).
fn parece_id(p: &str) -> bool {
    let so_id = p.chars().all(|c| c.is_ascii_hexdigit() || c == '-' || c == '_');
    (p.len() >= 16 && so_id) || (p.len() >= 20 && p.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'))
}

/// A forma de um endereço (r27): o esquema, o host se é do app (`claude.ai`, `localhost`…) e os
/// pedaços do caminho que são palavras de tela; um id vira `<id>`, o resto só o tamanho. Sem
/// consulta nem fragmento. Vazio: `<sem url>`.
pub fn forma_da_url(url: &str) -> String {
    let u = url.trim();
    if u.is_empty() {
        return "<sem url>".into();
    }
    let (esquema, resto) = u.split_once("://").unwrap_or(("", u));
    let resto = resto.split(['?', '#']).next().unwrap_or("");
    let (host, caminho) = resto.split_once('/').unwrap_or((resto, ""));
    let hosts = ["claude.ai", "www.claude.ai", "localhost", "claude.com", "app.claude.ai"];
    let host = if hosts.contains(&host.to_lowercase().as_str()) || host.starts_with("localhost:") {
        host.to_string()
    } else {
        format!("<host {} car.>", host.chars().count())
    };
    let pedacos: Vec<String> = caminho
        .split('/')
        .filter(|p| !p.is_empty())
        .map(|p| {
            if TELAS.contains(&p.to_lowercase().as_str()) || ["code", "session", "sessions", "local", "project", "c", "p"].contains(&p) {
                p.to_string()
            } else if parece_id(p) {
                "<id>".into()
            } else {
                format!("<{} car.>", p.chars().count())
            }
        })
        .collect();
    format!("{esquema}://{host}/{}", pedacos.join("/"))
}

/// O id do fim de um endereço (o último pedaço que parece id), só para comparar em memória.
pub fn id_da_url(url: &str) -> Option<String> {
    let resto = url.split(['?', '#']).next()?;
    resto.split('/').filter(|p| parece_id(p)).last().map(str::to_lowercase)
}

/// Spec 034: a relação de um nome (de um `Document`) com os títulos das sessões do app, sem
/// mostrar título: "= título", "título + <resto>", "<resto> + título", "contém título" ou "sem
/// título". O resto sai inteiro só se é feito de palavras de tela (`TELAS`, como " - Claude
/// Code"); senão, só o tamanho. Vale o título mais longo que bate (3 letras ou mais).
pub fn relacao_com_titulos(nome: &str, titulos: &[String]) -> String {
    let n = nome.trim();
    if n.is_empty() {
        return "sem nome".into();
    }
    let (mut melhor, mut tam) = (None, 0);
    for t in titulos {
        let t = t.trim();
        let c = t.chars().count();
        if c < 3 || c <= tam {
            continue;
        }
        let r = if n == t {
            "= título".to_string()
        } else if let Some(resto) = n.strip_prefix(t) {
            format!("título + {}", forma_do_resto(resto))
        } else if let Some(resto) = n.strip_suffix(t) {
            format!("{} + título", forma_do_resto(resto))
        } else if n.contains(t) {
            "contém título".to_string()
        } else {
            continue;
        };
        (melhor, tam) = (Some(r), c);
    }
    melhor.unwrap_or_else(|| "sem título".into())
}

/// O resto de um nome em volta do título: inteiro se é só pontuação e palavras de tela.
fn forma_do_resto(resto: &str) -> String {
    let ok = resto.chars().count() <= 24
        && resto.to_lowercase().split(|c: char| !c.is_alphanumeric()).filter(|p| !p.is_empty()).all(|p| TELAS.contains(&p));
    if ok { format!("{resto:?}") } else { format!("<{} car.>", resto.chars().count()) }
}

/// Os campos de texto e de número do nível de cima de um objeto JSON, sem dependência nenhuma
/// (só para a sonda ler os metadados das sessões do app: `title`, `sessionId`, `cliSessionId`,
/// `lastFocusedAt`). Os objetos e as listas de dentro são pulados. JSON inválido: o que deu.
pub fn campos_de_cima(json: &str) -> Vec<(String, String)> {
    let mut l = LeitorJson { b: json.as_bytes(), i: 0 };
    let mut v = vec![];
    l.espacos();
    if l.b.get(l.i) != Some(&b'{') {
        return v;
    }
    l.i += 1;
    loop {
        l.espacos();
        if l.b.get(l.i) != Some(&b'"') {
            return v;
        }
        let Some(chave) = l.texto() else { return v };
        l.espacos();
        if l.b.get(l.i) != Some(&b':') {
            return v;
        }
        l.i += 1;
        l.espacos();
        match l.b.get(l.i) {
            Some(b'"') => match l.texto() {
                Some(t) => v.push((chave, t)),
                None => return v,
            },
            Some(c) if c.is_ascii_digit() || *c == b'-' => {
                let ini = l.i;
                while l.b.get(l.i).is_some_and(|c| c.is_ascii_digit() || matches!(c, b'-' | b'+' | b'.' | b'e' | b'E')) {
                    l.i += 1;
                }
                v.push((chave, String::from_utf8_lossy(&l.b[ini..l.i]).into_owned()));
            }
            Some(_) => {
                if l.pular().is_none() {
                    return v;
                }
            }
            None => return v,
        }
        l.espacos();
        match l.b.get(l.i) {
            Some(b',') => l.i += 1,
            _ => return v,
        }
    }
}

struct LeitorJson<'a> {
    b: &'a [u8],
    i: usize,
}

impl LeitorJson<'_> {
    fn espacos(&mut self) {
        while self.b.get(self.i).is_some_and(|c| c.is_ascii_whitespace()) {
            self.i += 1;
        }
    }

    fn hex4(&self, i: usize) -> Option<u32> {
        u32::from_str_radix(std::str::from_utf8(self.b.get(i..i + 4)?).ok()?, 16).ok()
    }

    /// Um texto JSON (o cursor nas aspas de abrir).
    fn texto(&mut self) -> Option<String> {
        self.i += 1;
        let mut out: Vec<u8> = vec![];
        loop {
            let c = *self.b.get(self.i)?;
            self.i += 1;
            match c {
                b'"' => break,
                b'\\' => {
                    let e = *self.b.get(self.i)?;
                    self.i += 1;
                    let ch = match e {
                        b'n' => '\n',
                        b't' => '\t',
                        b'r' => '\r',
                        b'b' => '\u{8}',
                        b'f' => '\u{c}',
                        b'u' => {
                            let mut cp = self.hex4(self.i)?;
                            self.i += 4;
                            if (0xD800..0xDC00).contains(&cp) && self.b.get(self.i..self.i + 2) == Some(b"\\u") {
                                let baixo = self.hex4(self.i + 2)?;
                                self.i += 6;
                                cp = 0x10000 + ((cp - 0xD800) << 10) + baixo.saturating_sub(0xDC00);
                            }
                            char::from_u32(cp).unwrap_or('\u{FFFD}')
                        }
                        outro => outro as char,
                    };
                    let mut buf = [0u8; 4];
                    out.extend_from_slice(ch.encode_utf8(&mut buf).as_bytes());
                }
                c => out.push(c),
            }
        }
        Some(String::from_utf8_lossy(&out).into_owned())
    }

    /// Pula um valor que não é texto nem número (objeto, lista, true, false, null).
    fn pular(&mut self) -> Option<()> {
        let mut prof = 0i32;
        loop {
            let c = *self.b.get(self.i)?;
            match c {
                b'"' => {
                    self.texto()?;
                    if prof == 0 {
                        return Some(());
                    }
                    continue;
                }
                b'{' | b'[' => prof += 1,
                b'}' | b']' => {
                    prof -= 1;
                    if prof <= 0 {
                        self.i += 1;
                        return Some(());
                    }
                }
                b',' if prof == 0 => return Some(()),
                _ => {}
            }
            self.i += 1;
        }
    }
}

/// Um resumo curto (FNV-1a, 4 dígitos) de um id, para a sonda dizer "mudou" sem mostrar o id.
pub fn resumo_curto(id: &str) -> String {
    let mut h: u32 = 0x811c9dc5;
    for b in id.bytes() {
        h = (h ^ b as u32).wrapping_mul(0x01000193);
    }
    format!("{:04x}", h & 0xffff)
}

/// A primeira letra de um título de janela, se não é letra nem número (o ícone de estado do
/// Claude Code no terminal, por exemplo): o código dela. Letra ou número: "letra".
pub fn primeiro_simbolo(titulo: &str) -> String {
    match titulo.chars().next() {
        None => "<vazio>".into(),
        Some(c) if c.is_alphanumeric() => "letra".into(),
        Some(c) => format!("U+{:04X}", c as u32),
    }
}

#[cfg(all(test, windows))]
mod medir {
    use super::*;
    use std::collections::BTreeMap;
    use std::ffi::c_void;
    use std::io::Write;
    use std::mem::ManuallyDrop;
    use std::time::{Duration, Instant};

    use windows::core::w;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED};
    use windows::Win32::System::Variant::{VARIANT, VARIANT_0, VARIANT_0_0, VARIANT_0_0_0, VT_I4};
    use windows::Win32::UI::Accessibility::*;
    use windows::Win32::UI::WindowsAndMessaging::FindWindowW;

    fn variant_i4(v: i32) -> VARIANT {
        VARIANT {
            Anonymous: VARIANT_0 {
                Anonymous: ManuallyDrop::new(VARIANT_0_0 {
                    vt: VT_I4,
                    wReserved1: 0,
                    wReserved2: 0,
                    wReserved3: 0,
                    Anonymous: VARIANT_0_0_0 { lVal: v },
                }),
            },
        }
    }

    struct Cliente {
        auto: IUIAutomation,
        cache: IUIAutomationCacheRequest,
        botoes: IUIAutomationCondition,
        docs: IUIAutomationCondition,
        itens: IUIAutomationCondition,
        links: IUIAutomationCondition,
        textos: IUIAutomationCondition,
    }

    fn tipo(id: i32) -> String {
        match id {
            50000 => "Button".into(),
            50004 => "Edit".into(),
            50007 => "ListItem".into(),
            50008 => "List".into(),
            50005 => "Hyperlink".into(),
            50024 => "TreeItem".into(),
            50026 => "Group".into(),
            50030 => "Document".into(),
            50033 => "Pane".into(),
            50020 => "Text".into(),
            50018 => "TabItem".into(),
            50019 => "Tab".into(),
            50032 => "Window".into(),
            50025 => "Custom".into(),
            50021 => "ToolBar".into(),
            50011 => "MenuItem".into(),
            50013 => "RadioButton".into(),
            outro => outro.to_string(),
        }
    }

    impl Cliente {
        fn novo() -> Cliente {
            // SAFETY: COM nesta thread; VARIANTs inteiros.
            unsafe {
                let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
                let auto: IUIAutomation = CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER).unwrap();
                let cache = auto.CreateCacheRequest().unwrap();
                for p in [
                    UIA_NamePropertyId,
                    UIA_ControlTypePropertyId,
                    UIA_ClassNamePropertyId,
                    UIA_AutomationIdPropertyId,
                    UIA_IsEnabledPropertyId,
                    UIA_IsOffscreenPropertyId,
                    UIA_ProcessIdPropertyId,
                    UIA_HasKeyboardFocusPropertyId,
                    UIA_ValueValuePropertyId,
                ] {
                    cache.AddProperty(p).unwrap();
                }
                let c = |t: UIA_CONTROLTYPE_ID| auto.CreatePropertyCondition(UIA_ControlTypePropertyId, &variant_i4(t.0)).unwrap();
                let botoes = c(UIA_ButtonControlTypeId);
                let docs = c(UIA_DocumentControlTypeId);
                let itens = auto
                    .CreateOrCondition(
                        &auto.CreateOrCondition(&c(UIA_ButtonControlTypeId), &c(UIA_ListItemControlTypeId)).unwrap(),
                        &auto.CreateOrCondition(&c(UIA_HyperlinkControlTypeId), &c(UIA_TreeItemControlTypeId)).unwrap(),
                    )
                    .unwrap();
                let itens = auto
                    .CreateOrCondition(&itens, &auto.CreateOrCondition(&c(UIA_TabItemControlTypeId), &c(UIA_RadioButtonControlTypeId)).unwrap())
                    .unwrap();
                let links = c(UIA_HyperlinkControlTypeId);
                let textos = c(UIA_TextControlTypeId);
                Cliente { auto, cache, botoes, docs, itens, links, textos }
            }
        }
    }

    fn nome(e: &IUIAutomationElement) -> String {
        unsafe { e.CachedName() }.map(|b| b.to_string()).unwrap_or_default()
    }
    fn tipo_de(e: &IUIAutomationElement) -> i32 {
        unsafe { e.CachedControlType() }.map(|t| t.0).unwrap_or(0)
    }
    fn classe(e: &IUIAutomationElement) -> String {
        let c = unsafe { e.CachedClassName() }.map(|b| b.to_string()).unwrap_or_default();
        c.chars().take(30).collect()
    }
    fn auto_id(e: &IUIAutomationElement) -> String {
        let a = unsafe { e.CachedAutomationId() }.map(|b| b.to_string()).unwrap_or_default();
        a.chars().take(30).collect()
    }
    fn ativo(e: &IUIAutomationElement) -> bool {
        unsafe { e.CachedIsEnabled() }.is_ok_and(|b| b.as_bool())
    }
    fn fora(e: &IUIAutomationElement) -> bool {
        unsafe { e.CachedIsOffscreen() }.is_ok_and(|b| b.as_bool())
    }

    fn todos(cl: &Cliente, raiz: &IUIAutomationElement, cond: &IUIAutomationCondition) -> Vec<IUIAutomationElement> {
        // SAFETY: interfaces COM válidas.
        unsafe {
            let Ok(a) = raiz.FindAllBuildCache(TreeScope_Descendants, cond, &cl.cache) else { return vec![] };
            (0..a.Length().unwrap_or(0)).filter_map(|i| a.GetElement(i).ok()).collect()
        }
    }

    fn descreve_botao(e: &IUIAutomationElement) -> String {
        let id = auto_id(e);
        let id = if id.is_empty() { String::new() } else { format!(" #{id}") };
        format!("{}{}{}", rotulo_ou_tamanho(&nome(e)), id, if ativo(e) { " ativo" } else { " INATIVO" })
    }

    /// Os botões ao lado de `e` (nos irmãos dele: o próprio irmão, se é botão, ou os botões dentro
    /// dele, se são poucos), com o nome cru (só para achar enviar/parar) e a descrição que sai.
    fn botoes_ao_lado(cl: &Cliente, e: &IUIAutomationElement) -> Option<Vec<(String, String)>> {
        // SAFETY: interfaces COM válidas; um elemento que sumiu só faz a chamada falhar.
        unsafe {
            let w = cl.auto.ControlViewWalker().ok()?;
            let pai = w.GetParentElementBuildCache(e, &cl.cache).ok()?;
            let filhos = pai.FindAllBuildCache(TreeScope_Children, &cl.auto.CreateTrueCondition().ok()?, &cl.cache).ok()?;
            let mut v = vec![];
            for i in 0..filhos.Length().ok()? {
                let f = filhos.GetElement(i).ok()?;
                if cl.auto.CompareElements(&f, e).is_ok_and(|b| b.as_bool()) {
                    continue;
                }
                let bs = if tipo_de(&f) == UIA_ButtonControlTypeId.0 { vec![f] } else { todos(cl, &f, &cl.botoes) };
                if bs.len() <= 14 {
                    v.extend(bs.iter().filter(|b| !fora(b)).map(|b| (nome(b), descreve_botao(b))));
                }
            }
            Some(v)
        }
    }

    /// Onde fica o botão de enviar ou parar em relação ao campo: o primeiro ancestral do campo que
    /// o contém (nível), quantos níveis abaixo dele o botão está e quantos filhos o ancestral tem.
    fn rota_do_enviar(cl: &Cliente, campo: &IUIAutomationElement) -> String {
        // SAFETY: interfaces COM válidas; um elemento que sumiu só faz a chamada falhar.
        unsafe {
            let Ok(w) = cl.auto.ControlViewWalker() else { return "sem walker".into() };
            let mut a = campo.clone();
            for nivel in 1..=4 {
                let Ok(p) = w.GetParentElementBuildCache(&a, &cl.cache) else { break };
                a = p;
                let bs = todos(cl, &a, &cl.botoes);
                let filhos = a
                    .FindAllBuildCache(TreeScope_Children, &cl.auto.CreateTrueCondition().unwrap(), &cl.cache)
                    .map(|f| f.Length().unwrap_or(0))
                    .unwrap_or(0);
                let mut achados = vec![];
                for b in &bs {
                    let n = nome(b).to_lowercase();
                    if !["send", "enviar", "stop", "parar", "submit", "interromper"].iter().any(|k| n.contains(k)) {
                        continue;
                    }
                    let mut x = b.clone();
                    let mut prof = 0;
                    while prof < 12 {
                        if cl.auto.CompareElements(&x, &a).is_ok_and(|v| v.as_bool()) {
                            break;
                        }
                        let Ok(p) = w.GetParentElementBuildCache(&x, &cl.cache) else { break };
                        x = p;
                        prof += 1;
                    }
                    let pai = w.GetParentElementBuildCache(b, &cl.cache).ok();
                    let pai = pai.map(|p| format!("{}[{}]", tipo(tipo_de(&p)), classe(&p))).unwrap_or_default();
                    achados.push(format!("{} profundidade {prof} (pai {pai})", descreve_botao(b)));
                }
                if !achados.is_empty() {
                    return format!("nível {nivel} {}[{}] ({filhos} filhos, {} botões): {}", tipo(tipo_de(&a)), classe(&a), bs.len(), achados.join(" | "));
                }
            }
            "não achado até o nível 4".into()
        }
    }

    /// Uma amostra do app do Claude: o caminho do foco até a raiz, os `Document`s, os botões perto
    /// da caixa de mensagem e os itens com estado no fim do nome.
    fn amostra_claude(cl: &Cliente, hwnd: isize, caixa: &mut Option<(IUIAutomationElement, usize)>) -> Vec<String> {
        let mut linhas = vec![];
        // SAFETY: interfaces COM válidas; elementos que sumiram só fazem a chamada falhar.
        unsafe {
            let Ok(raiz) = cl.auto.ElementFromHandleBuildCache(HWND(hwnd as *mut c_void), &cl.cache) else {
                return vec!["sem raiz".into()];
            };
            let processo = raiz.CachedProcessId().unwrap_or(0);
            // 1. o foco e o caminho até a raiz
            if let Ok(f) = cl.auto.GetFocusedElementBuildCache(&cl.cache) {
                if f.CachedProcessId().unwrap_or(-1) == processo {
                    let mut cadeia = vec![];
                    let subir = cl.auto.ControlViewWalker().unwrap();
                    let mut e = f.clone();
                    let mut niveis = 0;
                    let mut doc = String::from("nenhum");
                    loop {
                        let t = tipo_de(&e);
                        if t == UIA_DocumentControlTypeId.0 && doc == "nenhum" {
                            doc = sufixo_do_documento(&nome(&e));
                        }
                        if cadeia.len() < 14 {
                            cadeia.push(format!("{}[{}]{}", tipo(t), classe(&e), if auto_id(&e).is_empty() { String::new() } else { format!("#{}", auto_id(&e)) }));
                        }
                        niveis += 1;
                        let Ok(p) = subir.GetParentElementBuildCache(&e, &cl.cache) else { break };
                        if niveis > 60 {
                            break;
                        }
                        e = p;
                    }
                    linhas.push(format!("foco: {} (níveis {niveis}); 1º Document acima: {doc}", tipo(tipo_de(&f))));
                    linhas.push(format!("  cadeia: {}", cadeia.join(" < ")));
                    // a caixa: o foco num Edit; sobe até um nível em que os irmãos do caminho têm
                    // um botão de enviar ou parar (os botões da caixa ficam ao lado do editor)
                    if tipo_de(&f) == UIA_EditControlTypeId.0 {
                        linhas.push(format!("  rota do enviar: {}", rota_do_enviar(cl, &f)));
                        let mut a = f.clone();
                        for nivel in 1..=5 {
                            let Some(v) = botoes_ao_lado(cl, &a) else { break };
                            let tem = v.iter().any(|(n, _)| {
                                let n = n.to_lowercase();
                                ["send", "enviar", "stop", "parar", "submit", "interromper"].iter().any(|k| n.contains(k))
                            });
                            if tem {
                                *caixa = Some((a.clone(), nivel));
                                break;
                            }
                            let Ok(p) = subir.GetParentElementBuildCache(&a, &cl.cache) else { break };
                            a = p;
                        }
                    }
                } else {
                    linhas.push("foco: fora do app do Claude".into());
                }
            }
            // 2. os botões da caixa guardada (a última em que o foco esteve)
            match caixa {
                Some((c, nivel)) => match c.BuildUpdatedCache(&cl.cache).ok().and_then(|c2| botoes_ao_lado(cl, &c2)) {
                    Some(v) => {
                        let v: Vec<String> = v.into_iter().map(|(_, d)| d).collect();
                        linhas.push(format!("caixa (irmãos do nível {nivel} acima do Edit, {} botões): {}", v.len(), v.join(" | ")));
                    }
                    None => {
                        linhas.push("caixa: sumiu (troca de conversa?)".into());
                        *caixa = None;
                    }
                },
                None => linhas.push("caixa: ainda não achada (clique na caixa de mensagem)".into()),
            }
            // 3. os Documents
            let docs: Vec<String> = todos(cl, &raiz, &cl.docs)
                .iter()
                .map(|d| format!("{}{}", sufixo_do_documento(&nome(d)), if fora(d) { " (fora de vista)" } else { "" }))
                .collect();
            linhas.push(format!("documents: {}", docs.join(" | ")));
            // 4. itens com estado no fim do nome (barra lateral) e as abas do app
            let mut estados: BTreeMap<String, u32> = BTreeMap::new();
            let mut abas = vec![];
            for it in todos(cl, &raiz, &cl.itens) {
                let n = nome(&it);
                if let Some(forma) = estado_no_fim(&n) {
                    // só a forma sem o tamanho, para contar
                    let chave = format!(
                        "{}[{}]{} {}",
                        tipo(tipo_de(&it)),
                        classe(&it),
                        if auto_id(&it).is_empty() { String::new() } else { format!("#{}", auto_id(&it)) },
                        forma
                    );
                    *estados.entry(chave).or_default() += 1;
                }
                if ["chat", "cowork", "code"].contains(&n.trim().to_lowercase().as_str()) {
                    abas.push(format!("{}:{}{}", n.trim(), tipo(tipo_de(&it)), if ativo(&it) { "" } else { " inativo" }));
                }
            }
            linhas.push(format!("itens com estado no fim: {estados:?}"));
            linhas.push(format!("abas do app: {}", abas.join(" ")));
        }
        linhas
    }

    /// Uma amostra da janela em foco, se é um terminal: o processo, a classe, o símbolo do começo
    /// do título e se ele contém o nome de teste da sessão (`WT_SONDA_NOME`). O título não sai.
    fn amostra_terminal(nome_teste: &str) -> Option<String> {
        let j = crate::win::janela_em_foco()?;
        let terminais = ["windowsterminal", "openconsole", "conhost", "powershell", "pwsh", "cmd"];
        if !terminais.contains(&j.processo.as_str()) && j.classe != "ConsoleWindowClass" {
            return None;
        }
        let t = j.titulo.to_lowercase();
        Some(format!(
            "terminal: processo {} classe {}; título com {} car., começa com {}; contém o nome de teste: {}; contém \"claude\": {}",
            j.processo,
            j.classe,
            j.titulo.chars().count(),
            primeiro_simbolo(&j.titulo),
            !nome_teste.is_empty() && t.contains(&nome_teste.to_lowercase()),
            t.contains("claude"),
        ))
    }

    /// Uma vez: cada caixa de mensagem (`Edit` com classe ProseMirror) do app do Claude e os botões
    /// dos ancestrais dela, nível a nível (até 30 botões por nível), com o `IsEnabled`.
    /// `cargo test -p sinais sonda_caixa_r26 -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn sonda_caixa_r26() {
        let cl = Cliente::novo();
        // SAFETY: só procura a janela pela classe e o título; interfaces COM válidas.
        unsafe {
            let h = FindWindowW(w!("Chrome_WidgetWin_1"), w!("Claude")).expect("app do Claude aberto");
            let raiz = cl.auto.ElementFromHandleBuildCache(h, &cl.cache).unwrap();
            let edit = cl.auto.CreatePropertyCondition(UIA_ControlTypePropertyId, &variant_i4(UIA_EditControlTypeId.0)).unwrap();
            let subir = cl.auto.ControlViewWalker().unwrap();
            let edits = todos(&cl, &raiz, &edit);
            println!("{} campos Edit", edits.len());
            for (k, ed) in edits.iter().enumerate() {
                println!("Edit {k}: [{}] foco {} fora {}", classe(ed), ed.CachedHasKeyboardFocus().is_ok_and(|b| b.as_bool()), fora(ed));
                let mut a = ed.clone();
                for nivel in 1..=7 {
                    let Ok(p) = subir.GetParentElementBuildCache(&a, &cl.cache) else { break };
                    a = p;
                    let bs = todos(&cl, &a, &cl.botoes);
                    if bs.len() > 30 {
                        println!("  nível {nivel} {}[{}]: {} botões (muitos); os filhos:", tipo(tipo_de(&a)), classe(&a), bs.len());
                        let filhos = a.FindAllBuildCache(TreeScope_Children, &cl.auto.CreateTrueCondition().unwrap(), &cl.cache).unwrap();
                        let n = filhos.Length().unwrap_or(0);
                        // os últimos filhos (a caixa fica no fim da conversa)
                        for i in n.saturating_sub(8)..n {
                            let f = filhos.GetElement(i).unwrap();
                            let bf = todos(&cl, &f, &cl.botoes);
                            let v: Vec<String> = if bf.len() <= 14 {
                                bf.iter().map(|b| format!("{}[{}]{}", descreve_botao(b), classe(b), if fora(b) { " fora" } else { "" })).collect()
                            } else {
                                vec![]
                            };
                            println!("    filho {i}/{n} {}[{}]: {} botões: {}", tipo(tipo_de(&f)), classe(&f), bf.len(), v.join(" | "));
                        }
                        break;
                    }
                    let v: Vec<String> =
                        bs.iter().map(|b| format!("{}[{}]{}", descreve_botao(b), classe(b), if fora(b) { " fora" } else { "" })).collect();
                    println!("  nível {nivel} {}[{}]: {} botões: {}", tipo(tipo_de(&a)), classe(&a), bs.len(), v.join(" | "));
                }
            }
        }
    }

    /// Com o VS Code ou o Windows Terminal em foco: se o título da janela contém o nome de teste e
    /// quais elementos da UI Automation (abas, painéis) têm o nome de teste no nome. Só saem os
    /// tipos e as classes; nenhum nome.
    fn amostra_editor(cl: &Cliente, nome_teste: &str) -> Option<String> {
        let j = crate::win::janela_em_foco()?;
        if !["code", "windowsterminal"].contains(&j.processo.as_str()) || nome_teste.is_empty() {
            return None;
        }
        let no_titulo = j.titulo.to_lowercase().contains(&nome_teste.to_lowercase());
        // SAFETY: interfaces COM válidas; o HWND pode ter sumido, e aí a chamada só falha.
        let achados = unsafe {
            let raiz = cl.auto.ElementFromHandle(HWND(j.hwnd as *mut c_void)).ok()?;
            let alvo = windows::core::BSTR::from(nome_teste);
            let v = VARIANT::from(alvo);
            let cond = cl
                .auto
                .CreatePropertyConditionEx(UIA_NamePropertyId, &v, PropertyConditionFlags(PropertyConditionFlags_IgnoreCase.0 | PropertyConditionFlags_MatchSubstring.0))
                .ok()?;
            let t = Instant::now();
            let a = raiz.FindAllBuildCache(TreeScope_Descendants, &cond, &cl.cache).ok()?;
            let mut v = vec![];
            for i in 0..a.Length().unwrap_or(0).min(8) {
                let e = a.GetElement(i).ok()?;
                v.push(format!("{}[{}]{}", tipo(tipo_de(&e)), classe(&e), if fora(&e) { " fora" } else { "" }));
            }
            format!("{} ({} ms)", v.join(" | "), t.elapsed().as_millis())
        };
        Some(format!(
            "{}: título com {} car., começa com {}, contém o nome de teste: {no_titulo}; elementos com o nome de teste: {achados}",
            j.processo,
            j.titulo.chars().count(),
            primeiro_simbolo(&j.titulo)
        ))
    }

    /// Amostra a cada `WT_SONDA_PASSO_MS` (padrão 1000) por `WT_SONDA_S` segundos (padrão 600) e
    /// escreve em `WT_SONDA_SAIDA` (ou na tela) só quando algo muda, com o segundo da mudança.
    /// `cargo test -p sinais sonda_r26 -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn sonda_r26() {
        let segundos: u64 = std::env::var("WT_SONDA_S").ok().and_then(|v| v.parse().ok()).unwrap_or(600);
        let passo: u64 = std::env::var("WT_SONDA_PASSO_MS").ok().and_then(|v| v.parse().ok()).unwrap_or(1000);
        let nome_teste = std::env::var("WT_SONDA_NOME").unwrap_or_default();
        let mut saida: Box<dyn Write> = match std::env::var("WT_SONDA_SAIDA") {
            Ok(p) => Box::new(std::fs::File::create(p).unwrap()),
            Err(_) => Box::new(std::io::stdout()),
        };
        let cl = Cliente::novo();
        let mut uia = crate::uia::Uia::novo();
        let inicio = Instant::now();
        let mut anterior: Vec<String> = vec![];
        let mut caixa = None;
        let mut tempos = vec![];
        while inicio.elapsed() < Duration::from_secs(segundos) {
            let t = Instant::now();
            let mut linhas = vec![];
            let fg = crate::win::janela_em_foco();
            linhas.push(format!(
                "em foco: {}",
                fg.as_ref().map(|j| format!("{} [{}]", j.processo, j.classe)).unwrap_or_else(|| "nada".into())
            ));
            if let Some(l) = amostra_terminal(&nome_teste) {
                linhas.push(l);
            }
            if let Some(l) = amostra_editor(&cl, &nome_teste) {
                linhas.push(l);
            }
            // SAFETY: só procura a janela pela classe e o título.
            match unsafe { FindWindowW(w!("Chrome_WidgetWin_1"), w!("Claude")) } {
                Ok(h) if !h.0.is_null() => {
                    linhas.extend(amostra_claude(&cl, h.0 as isize, &mut caixa));
                    // o que o app leria (regra A): sem conversa, lendo ou escrevendo
                    let em_foco = fg.as_ref().is_some_and(|j| j.hwnd == h.0 as isize);
                    let antes = uia.as_ref().map(|u| u.por_caminho).unwrap_or_default();
                    let t_ler = Instant::now();
                    let lida = uia.as_mut().and_then(|u| u.ler(h.0 as isize, em_foco));
                    let ms = t_ler.elapsed().as_millis();
                    let depois = uia.as_ref().map(|u| u.por_caminho).unwrap_or_default();
                    // spec 001: por qual caminho, quanto demorou (em faixas, para não mudar a cada
                    // amostra) e o tamanho do título achado (nunca o título)
                    let caminho = ["pelo foco", "guardados", "busca inteira"]
                        .iter()
                        .zip(antes.iter().zip(depois.iter()))
                        .find(|(_, (a, d))| d > a)
                        .map(|(n, _)| *n)
                        .unwrap_or("?");
                    let faixa = match ms {
                        0..=99 => "<100 ms",
                        100..=299 => "100-299 ms",
                        _ => ">=300 ms (seria \"não sei\")",
                    };
                    linhas.push(format!(
                        "Uia::ler: {} | {caminho} | {faixa}",
                        match &lida {
                            None => "sem conversa".to_string(),
                            Some(c) if c.escrevendo => format!("ESCREVENDO <{} car.>", c.titulo.chars().count()),
                            Some(c) => format!("lendo <{} car.>", c.titulo.chars().count()),
                        }
                    ));
                }
                _ => linhas.push("app do Claude: janela não achada".into()),
            }
            tempos.push(t.elapsed().as_millis());
            if linhas != anterior {
                // a hora local (UTC-3), para cruzar com o que o usuário fez
                let s = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
                let l = (s + 86_400 - 3 * 3_600) % 86_400;
                let _ = writeln!(saida, "--- {:>4} s ({:02}:{:02}:{:02})", inicio.elapsed().as_secs(), l / 3_600, l / 60 % 60, l % 60);
                for l in &linhas {
                    let _ = writeln!(saida, "{l}");
                }
                let _ = saida.flush();
                anterior = linhas;
            }
            std::thread::sleep(Duration::from_millis(passo));
        }
        tempos.sort_unstable();
        let n = tempos.len();
        let _ = writeln!(saida, "=== {n} amostras; consulta: mediana {} ms, p90 {} ms, máx {} ms", tempos[n / 2], tempos[n * 9 / 10], tempos[n - 1]);
    }
    /// O `Value` (em cache) de um `Document` ou `Hyperlink`: no Chromium, o endereço. Nunca de um
    /// campo (`Edit`), onde o `Value` é o texto.
    fn endereco(e: &IUIAutomationElement) -> String {
        let t = tipo_de(e);
        if t != UIA_DocumentControlTypeId.0 && t != UIA_HyperlinkControlTypeId.0 {
            return String::new();
        }
        // SAFETY: interface COM válida, com o cache pedido.
        unsafe {
            let Ok(mut v) = e.GetCachedPropertyValue(UIA_ValueValuePropertyId) else { return String::new() };
            let texto = if v.Anonymous.Anonymous.vt == windows::Win32::System::Variant::VT_BSTR {
                v.Anonymous.Anonymous.Anonymous.bstrVal.to_string()
            } else {
                String::new()
            };
            let _ = windows::Win32::System::Variant::VariantClear(&mut v);
            texto
        }
    }

    fn classe_inteira(e: &IUIAutomationElement) -> String {
        unsafe { e.CachedClassName() }.map(|b| b.to_string()).unwrap_or_default()
    }

    /// O link do item da barra lateral: ele mesmo ou um ancestral (até 3), ou um filho.
    fn link_do_item(cl: &Cliente, it: &IUIAutomationElement) -> String {
        // SAFETY: interfaces COM válidas; elementos que sumiram só fazem a chamada falhar.
        unsafe {
            let subir = cl.auto.ControlViewWalker().unwrap();
            let mut e = it.clone();
            for _ in 0..4 {
                if tipo_de(&e) == UIA_HyperlinkControlTypeId.0 {
                    return endereco(&e);
                }
                let Ok(p) = subir.GetParentElementBuildCache(&e, &cl.cache) else { break };
                e = p;
            }
        }
        todos(cl, it, &cl.links).first().map(endereco).unwrap_or_default()
    }

    /// Uma amostra do Chat (r27): os `Document`s (tela e forma do endereço), os itens da barra
    /// lateral (quantos, quantos com " Running", se o do "Running" é a conversa aberta), os botões
    /// de parar por documento e o chip de tarefa em segundo plano. Nada de título.
    fn amostra_chat(cl: &Cliente, hwnd: isize) -> Vec<String> {
        let mut linhas = vec![];
        // SAFETY: interfaces COM válidas; elementos que sumiram só fazem a chamada falhar.
        unsafe {
            let Ok(raiz) = cl.auto.ElementFromHandleBuildCache(HWND(hwnd as *mut c_void), &cl.cache) else {
                return vec!["sem raiz".into()];
            };
            let subir = cl.auto.ControlViewWalker().unwrap();
            // o Document que contém o foco
            let mut doc_do_foco = None;
            if let Ok(f) = cl.auto.GetFocusedElementBuildCache(&cl.cache) {
                let mut e = f;
                for _ in 0..60 {
                    if tipo_de(&e) == UIA_DocumentControlTypeId.0 && !nome(&e).trim().is_empty() {
                        doc_do_foco = Some(nome(&e));
                        break;
                    }
                    let Ok(p) = subir.GetParentElementBuildCache(&e, &cl.cache) else { break };
                    e = p;
                }
            }
            // os Documents
            let docs = todos(cl, &raiz, &cl.docs);
            let mut abertos: Vec<(String, Option<String>)> = vec![];
            for d in &docs {
                let n = nome(d);
                let url = endereco(d);
                if n.trim().is_empty() && url.is_empty() {
                    continue;
                }
                let paradas: Vec<String> = todos(cl, d, &cl.botoes)
                    .iter()
                    .filter(|b| {
                        let m = nome(b).trim().to_lowercase();
                        m.starts_with("stop") || m.starts_with("parar") || m.starts_with("interromper")
                    })
                    .map(|b| format!("{}{}", rotulo_ou_tamanho(&nome(b)), if fora(b) { " fora" } else { "" }))
                    .collect();
                let chips = todos(cl, d, &cl.itens)
                    .iter()
                    .chain(todos(cl, d, &cl.textos).iter())
                    .filter(|e| nome(e).to_lowercase().contains("background task"))
                    .count();
                linhas.push(format!(
                    "document: {} | url {} |{}{} paradas [{}] | chips de tarefa em segundo plano {chips}",
                    tela_do_documento(&n),
                    forma_da_url(&url),
                    if fora(d) { " fora de vista |" } else { "" },
                    if doc_do_foco.as_deref() == Some(n.as_str()) { " FOCO dentro |" } else { "" },
                    paradas.join(", "),
                ));
                if !fora(d) && n.trim_end().ends_with(" - Claude") {
                    abertos.push((n.trim_end().trim_end_matches(" - Claude").trim().to_lowercase(), id_da_url(&url)));
                }
            }
            // a barra lateral: Buttons com a classe do item
            let itens: Vec<IUIAutomationElement> =
                todos(cl, &raiz, &cl.botoes).into_iter().filter(|b| classe_inteira(b).starts_with("w-full shrink-0 border-none")).collect();
            let mut running = vec![];
            let mut link_da_aberta = 0;
            let mut iguais = 0;
            let mut formas: BTreeMap<String, u32> = BTreeMap::new();
            for it in &itens {
                let n = nome(it);
                let url = link_do_item(cl, it);
                *formas.entry(forma_da_url(&url)).or_default() += 1;
                if let Some(id) = id_da_url(&url) {
                    if abertos.iter().any(|(_, a)| a.as_deref() == Some(id.as_str())) {
                        link_da_aberta += 1;
                    }
                }
                let sem = n.strip_suffix(" Running");
                let base = sem.unwrap_or(&n).trim().to_lowercase();
                let igual = abertos.iter().any(|(t, _)| *t == base);
                iguais += igual as u32;
                if let Some(sem) = sem {
                    running.push(format!(
                        "<{} car.> Running (fora {}, título = conversa aberta: {igual}, link {})",
                        sem.chars().count(),
                        fora(it),
                        forma_da_url(&url)
                    ));
                }
            }
            linhas.push(format!(
                "barra lateral: {} itens, {link_da_aberta} com o link da conversa aberta, {iguais} com o título dela; links: {formas:?}",
                itens.len()
            ));
            linhas.push(format!("running: [{}]", running.join("; ")));
        }
        linhas
    }

    /// Rodada 27: o Chat do app do Claude. Amostra a cada `WT_SONDA_PASSO_MS` (padrão 1000) por
    /// `WT_SONDA_S` segundos (padrão 900) e escreve em `WT_SONDA_SAIDA` (ou na tela) só quando algo
    /// muda. `cargo test -p sinais sonda_r27 -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn sonda_r27() {
        let segundos: u64 = std::env::var("WT_SONDA_S").ok().and_then(|v| v.parse().ok()).unwrap_or(900);
        let passo: u64 = std::env::var("WT_SONDA_PASSO_MS").ok().and_then(|v| v.parse().ok()).unwrap_or(1000);
        let mut saida: Box<dyn Write> = match std::env::var("WT_SONDA_SAIDA") {
            Ok(p) => Box::new(std::fs::File::create(p).unwrap()),
            Err(_) => Box::new(std::io::stdout()),
        };
        let cl = Cliente::novo();
        let mut uia = crate::uia::Uia::novo();
        let inicio = Instant::now();
        let mut anterior: Vec<String> = vec![];
        let mut tempos = vec![];
        while inicio.elapsed() < Duration::from_secs(segundos) {
            let t = Instant::now();
            let mut linhas = vec![];
            let fg = crate::win::janela_em_foco();
            linhas.push(format!("em foco: {}", fg.as_ref().map(|j| format!("{} [{}]", j.processo, j.classe)).unwrap_or_else(|| "nada".into())));
            // SAFETY: só procura a janela pela classe e o título.
            match unsafe { FindWindowW(w!("Chrome_WidgetWin_1"), w!("Claude")) } {
                Ok(h) if !h.0.is_null() => {
                    linhas.extend(amostra_chat(&cl, h.0 as isize));
                    let em_foco = fg.as_ref().is_some_and(|j| j.hwnd == h.0 as isize);
                    let antes = uia.as_ref().map(|u| u.por_caminho).unwrap_or_default();
                    let t_ler = Instant::now();
                    let lida = uia.as_mut().and_then(|u| u.ler(h.0 as isize, em_foco));
                    let ms = t_ler.elapsed().as_millis();
                    let depois = uia.as_ref().map(|u| u.por_caminho).unwrap_or_default();
                    // spec 001: por qual caminho, quanto demorou (em faixas, para não mudar a cada
                    // amostra) e o tamanho do título achado (nunca o título)
                    let caminho = ["pelo foco", "guardados", "busca inteira"]
                        .iter()
                        .zip(antes.iter().zip(depois.iter()))
                        .find(|(_, (a, d))| d > a)
                        .map(|(n, _)| *n)
                        .unwrap_or("?");
                    let faixa = match ms {
                        0..=99 => "<100 ms",
                        100..=299 => "100-299 ms",
                        _ => ">=300 ms (seria \"não sei\")",
                    };
                    linhas.push(format!(
                        "Uia::ler: {} | {caminho} | {faixa}",
                        match &lida {
                            None => "sem conversa".to_string(),
                            Some(c) if c.escrevendo => format!("ESCREVENDO <{} car.>", c.titulo.chars().count()),
                            Some(c) => format!("lendo <{} car.>", c.titulo.chars().count()),
                        }
                    ));
                }
                _ => linhas.push("app do Claude: janela não achada".into()),
            }
            let ms = t.elapsed().as_millis();
            tempos.push(ms);
            if linhas != anterior {
                let _ = writeln!(saida, "--- {:>4} s ({ms} ms)", inicio.elapsed().as_secs());
                for l in &linhas {
                    let _ = writeln!(saida, "{l}");
                }
                let _ = saida.flush();
                anterior = linhas;
            }
            std::thread::sleep(Duration::from_millis(passo));
        }
        tempos.sort_unstable();
        let n = tempos.len();
        let _ = writeln!(saida, "=== {n} amostras; consulta: mediana {} ms, p90 {} ms, máx {} ms", tempos[n / 2], tempos[n * 9 / 10], tempos[n - 1]);
    }

    /// Spec 034: uma sessão do app pelos metadados (`local_*.json`), só em memória.
    struct Meta {
        titulo: String,
        ids: Vec<String>,
        foco: i64,
    }

    /// Os `local_*.json` de `%LOCALAPPDATA%\Claude-Data\*\claude-code-sessions\**`.
    fn metadados() -> Vec<Meta> {
        fn andar(p: &std::path::Path, prof: u32, v: &mut Vec<Meta>) {
            let Ok(rd) = std::fs::read_dir(p) else { return };
            for e in rd.flatten() {
                let caminho = e.path();
                if caminho.is_dir() {
                    if prof < 4 {
                        andar(&caminho, prof + 1, v);
                    }
                    continue;
                }
                let nome = e.file_name().to_string_lossy().to_string();
                if !(nome.starts_with("local_") && nome.ends_with(".json")) {
                    continue;
                }
                let Ok(texto) = std::fs::read_to_string(&caminho) else { continue };
                let campos = campos_de_cima(&texto);
                let campo = |k: &str| campos.iter().find(|(c, _)| c == k).map(|(_, v)| v.clone());
                let mut ids: Vec<String> = ["sessionId", "cliSessionId"].iter().map(|k| campo(k).unwrap_or_default()).collect();
                ids.push(nome.trim_end_matches(".json").to_string());
                v.push(Meta {
                    titulo: campo("title").unwrap_or_default(),
                    ids,
                    foco: campo("lastFocusedAt").and_then(|s| s.parse().ok()).unwrap_or(0),
                });
            }
        }
        let mut v = vec![];
        let base = std::path::PathBuf::from(std::env::var("LOCALAPPDATA").unwrap_or_default()).join("Claude-Data");
        if let Ok(rd) = std::fs::read_dir(&base) {
            for e in rd.flatten() {
                andar(&e.path().join("claude-code-sessions"), 0, &mut v);
            }
        }
        v
    }

    fn hora_local(ms: i64) -> String {
        let s = ms.div_euclid(1000);
        let l = (s - 3 * 3_600).rem_euclid(86_400);
        format!("{:02}:{:02}:{:02}", l / 3_600, l / 60 % 60, l % 60)
    }

    /// As janelas de nível de cima `Chrome_WidgetWin_1` com o título "Claude" do processo `claude`:
    /// o HWND e se está visível.
    fn janelas_claude() -> Vec<(isize, bool)> {
        use windows::Win32::Foundation::LPARAM;
        use windows::Win32::UI::WindowsAndMessaging::{EnumWindows, GetClassNameW, GetWindowTextW, IsWindowVisible};
        unsafe extern "system" fn cada(h: HWND, l: LPARAM) -> windows::core::BOOL {
            // SAFETY: `l` é o endereço da lista desta chamada.
            let v = unsafe { &mut *(l.0 as *mut Vec<(isize, bool)>) };
            let mut cls = [0u16; 64];
            let n = unsafe { GetClassNameW(h, &mut cls) };
            let mut tit = [0u16; 16];
            let m = unsafe { GetWindowTextW(h, &mut tit) };
            if String::from_utf16_lossy(&cls[..n.max(0) as usize]) == "Chrome_WidgetWin_1" && String::from_utf16_lossy(&tit[..m.max(0) as usize]) == "Claude" {
                v.push((h.0 as isize, unsafe { IsWindowVisible(h) }.as_bool()));
            }
            true.into()
        }
        let mut v: Vec<(isize, bool)> = vec![];
        // SAFETY: o ponteiro vive até o fim da chamada.
        let _ = unsafe { EnumWindows(Some(cada), LPARAM(&mut v as *mut _ as isize)) };
        v
    }

    /// As janelas visíveis de nível de cima do processo `pid`: quantas e as classes.
    fn janelas_do_processo(pid: u32) -> Vec<String> {
        use windows::Win32::Foundation::LPARAM;
        use windows::Win32::UI::WindowsAndMessaging::{EnumWindows, GetClassNameW, GetWindowThreadProcessId, IsWindowVisible};
        unsafe extern "system" fn cada(h: HWND, l: LPARAM) -> windows::core::BOOL {
            // SAFETY: `l` é o endereço do par (pid, lista) desta chamada.
            let (pid, v) = unsafe { &mut *(l.0 as *mut (u32, Vec<String>)) };
            let mut p = 0u32;
            unsafe { GetWindowThreadProcessId(h, Some(&mut p)) };
            if p == *pid && unsafe { IsWindowVisible(h) }.as_bool() {
                let mut cls = [0u16; 128];
                let n = unsafe { GetClassNameW(h, &mut cls) };
                v.push(String::from_utf16_lossy(&cls[..n.max(0) as usize]));
            }
            true.into()
        }
        let mut par: (u32, Vec<String>) = (pid, vec![]);
        // SAFETY: o ponteiro vive até o fim da chamada.
        let _ = unsafe { EnumWindows(Some(cada), LPARAM(&mut par as *mut _ as isize)) };
        par.1
    }

    /// Spec 034, a medição ao vivo: a cada `WT_SONDA_PASSO_MS` (padrão 1000) por `WT_SONDA_S`
    /// segundos (padrão 1200), o caminho do foco (com os `Document`s dele), todos os `Document`s
    /// (o sufixo, a forma do endereço e a relação do nome com os títulos das sessões do app,
    /// comparados só em memória), a sessão focada pelos metadados (`lastFocusedAt`), o que o
    /// `Uia::ler` acha e os sinais do Chat (os botões " Running", os de parar e as abas). Escreve
    /// em `WT_SONDA_SAIDA` (ou na tela) só quando algo muda. Nenhum título, id ou texto sai.
    /// `cargo test -p sinais sonda_034 -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn sonda_034() {
        let segundos: u64 = std::env::var("WT_SONDA_S").ok().and_then(|v| v.parse().ok()).unwrap_or(1200);
        let passo: u64 = std::env::var("WT_SONDA_PASSO_MS").ok().and_then(|v| v.parse().ok()).unwrap_or(1000);
        let mut saida: Box<dyn Write> = match std::env::var("WT_SONDA_SAIDA") {
            Ok(p) => Box::new(std::fs::File::create(p).unwrap()),
            Err(_) => Box::new(std::io::stdout()),
        };
        let cl = Cliente::novo();
        let mut uia = crate::uia::Uia::novo();
        let inicio = Instant::now();
        let mut anterior: Vec<String> = vec![];
        let mut tempos = vec![];
        let mut metas: Vec<Meta> = vec![];
        let mut metas_em: Option<Instant> = None;
        // a mesma escolha de janela e a mesma consulta do laço do Chronn
        let mut amostrador = crate::Amostrador::novo();
        let mut uia_chronn = crate::uia::Uia::novo();
        let radios = unsafe {
            cl.auto
                .CreateOrCondition(
                    &cl.auto.CreatePropertyCondition(UIA_ControlTypePropertyId, &variant_i4(UIA_RadioButtonControlTypeId.0)).unwrap(),
                    &cl.auto.CreatePropertyCondition(UIA_ControlTypePropertyId, &variant_i4(UIA_TabItemControlTypeId.0)).unwrap(),
                )
                .unwrap()
        };
        while inicio.elapsed() < Duration::from_secs(segundos) {
            let t = Instant::now();
            if metas_em.is_none_or(|m| m.elapsed() >= Duration::from_secs(3)) {
                metas = metadados();
                metas_em = Some(Instant::now());
            }
            let titulos: Vec<String> = metas.iter().map(|m| m.titulo.clone()).filter(|t| !t.is_empty()).collect();
            let focada = metas.iter().filter(|m| m.foco > 0).max_by_key(|m| m.foco);
            let mut linhas = vec![];
            let fg = crate::win::janela_em_foco();
            // SAFETY: só procura a janela pela classe e o título.
            let achada = unsafe { FindWindowW(w!("Chrome_WidgetWin_1"), w!("Claude")) }.ok().filter(|h| !h.0.is_null()).map(|h| h.0 as isize);
            // o app agora tem uma janela "Claude" escondida: vale a visível
            let todas = janelas_claude();
            let app = todas.iter().find(|(_, v)| *v).map(|(h, _)| *h).or(achada);
            linhas.push(format!(
                "janelas \"Claude\": {} ({} visíveis); o FindWindow acha a {}",
                todas.len(),
                todas.iter().filter(|(_, v)| *v).count(),
                match achada {
                    Some(h) if todas.iter().any(|(x, v)| *x == h && *v) => "visível",
                    Some(_) => "ESCONDIDA",
                    None => "nenhuma",
                }
            ));
            // como o Chronn: a janela em uso (debaixo do mouse, se ele mexeu nos últimos 30 s) e a consulta
            let agora = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0);
            let (_, em_uso) = amostrador.amostrar(agora);
            let sob = crate::win::janela_sob_mouse();
            let qual = |j: &crate::JanelaInfo| -> String {
                if Some(j.hwnd) == app {
                    "a janela \"Claude\"".to_string()
                } else if j.processo == "claude" {
                    format!("OUTRA janela do app [{}] título com {} car.", j.classe, j.titulo.chars().count())
                } else {
                    format!("{} [{}]", j.processo, j.classe)
                }
            };
            linhas.push(format!("sob o mouse: {}", sob.as_ref().map(&qual).unwrap_or_else(|| "nada".into())));
            linhas.push(match &em_uso {
                Some(j) if crate::conversa::e_app_do_claude(j) => {
                    let r = uia_chronn.as_mut().and_then(|u| u.ler(j.hwnd, j.em_foco));
                    format!(
                        "como o Chronn: {} (em foco {}) -> {}",
                        qual(j),
                        j.em_foco,
                        match &r {
                            None => "SEM CONVERSA".to_string(),
                            Some(c) => format!("{} {}", if c.chat.is_some() { "Chat" } else { "Code" }, if c.escrevendo { "ESCREVENDO" } else { "lendo" }),
                        }
                    )
                }
                Some(j) => format!("como o Chronn: em uso {} (não é o app)", qual(j)),
                None => "como o Chronn: nada em uso".into(),
            });
            linhas.push(format!(
                "em foco: {}{}",
                fg.as_ref().map(|j| format!("{} [{}]", j.processo, j.classe)).unwrap_or_else(|| "nada".into()),
                match (&fg, app) {
                    (Some(j), Some(a)) if j.hwnd == a => " = a janela \"Claude\"".to_string(),
                    (Some(j), _) if j.processo == "claude" => format!(" (outra janela do app, título com {} car.)", j.titulo.chars().count()),
                    _ => String::new(),
                }
            ));
            linhas.push(format!(
                "metadados: {} sessões; a última focada: {}",
                metas.len(),
                focada
                    .map(|m| format!("{} às {} (título com {} car.)", resumo_curto(m.ids.first().map(String::as_str).unwrap_or("")), hora_local(m.foco), m.titulo.chars().count()))
                    .unwrap_or_else(|| "nenhuma".into())
            ));
            let Some(hwnd) = app else {
                linhas.push("app do Claude: janela não achada".into());
                if linhas != anterior {
                    let _ = writeln!(saida, "--- {:>4} s", inicio.elapsed().as_secs());
                    for l in &linhas {
                        let _ = writeln!(saida, "{l}");
                    }
                    anterior = linhas;
                }
                std::thread::sleep(Duration::from_millis(passo));
                continue;
            };
            // a relação de um Document com os títulos e os ids das sessões
            let rel = |n: &str, url: &str| -> String {
                let r = relacao_com_titulos(n, &titulos);
                let r = match focada {
                    Some(f) if !f.titulo.is_empty() && r != "sem título" && r != "sem nome" => {
                        let da_focada = relacao_com_titulos(n, std::slice::from_ref(&f.titulo)) != "sem título";
                        format!("{r}{}", if da_focada { " (da última focada)" } else { " (de outra sessão)" })
                    }
                    _ => r,
                };
                let u = url.to_lowercase();
                let com_id = metas.iter().find_map(|m| {
                    let k = m.ids.iter().position(|id| id.len() >= 8 && u.contains(&id.to_lowercase()))?;
                    Some((m, ["sessionId", "cliSessionId", "nome do arquivo"].get(k).copied().unwrap_or("?")))
                });
                let id = match com_id {
                    Some((m, qual)) => format!(
                        "; url com o {qual} de uma sessão ({})",
                        if focada.is_some_and(|f| f.ids == m.ids) { "a última focada" } else { "outra" }
                    ),
                    None => String::new(),
                };
                format!("{r}{id}")
            };
            // SAFETY: interfaces COM válidas; elementos que sumiram só fazem a chamada falhar.
            unsafe {
                let Ok(raiz) = cl.auto.ElementFromHandleBuildCache(HWND(hwnd as *mut c_void), &cl.cache) else {
                    let _ = writeln!(saida, "--- {:>4} s: sem raiz", inicio.elapsed().as_secs());
                    std::thread::sleep(Duration::from_millis(passo));
                    continue;
                };
                let processo = raiz.CachedProcessId().unwrap_or(0);
                let js = janelas_do_processo(processo as u32);
                linhas.push(format!("janelas visíveis do app: {} {:?}", js.len(), js));
                // 1. o caminho do foco, com os Documents dele
                if let Ok(f) = cl.auto.GetFocusedElementBuildCache(&cl.cache) {
                    let pf = f.CachedProcessId().unwrap_or(-1);
                    if pf == processo {
                        let subir = cl.auto.ControlViewWalker().unwrap();
                        let (mut cadeia, mut docs_acima, mut e, mut niveis) = (vec![], vec![], f.clone(), 0);
                        loop {
                            let tp = tipo_de(&e);
                            if tp == UIA_DocumentControlTypeId.0 {
                                let n = nome(&e);
                                let url = endereco(&e);
                                docs_acima.push(format!("nível {niveis}: {} | {} | {}", sufixo_do_documento(&n), forma_da_url(&url), rel(&n, &url)));
                            }
                            if cadeia.len() < 16 {
                                cadeia.push(format!("{}[{}]{}", tipo(tp), classe(&e), if auto_id(&e).is_empty() { String::new() } else { format!("#{}", auto_id(&e)) }));
                            }
                            niveis += 1;
                            if niveis > 80 {
                                break;
                            }
                            let Ok(p) = subir.GetParentElementBuildCache(&e, &cl.cache) else { break };
                            e = p;
                        }
                        linhas.push(format!("foco: {} (níveis {niveis})", tipo(tipo_de(&f))));
                        linhas.push(format!("  cadeia: {}", cadeia.join(" < ")));
                        linhas.push(format!("  Documents acima do foco: {}", if docs_acima.is_empty() { "nenhum".to_string() } else { docs_acima.join(" || ") }));
                    } else {
                        linhas.push(format!("foco: fora do app do Claude (processo do foco {})", if pf == -1 { "?" } else { "outro" }));
                    }
                }
                // 2. todos os Documents
                let docs = todos(&cl, &raiz, &cl.docs);
                linhas.push(format!("documents ({}):", docs.len()));
                for d in &docs {
                    let n = nome(d);
                    let url = endereco(d);
                    linhas.push(format!(
                        "  {} | {} | {}{}",
                        sufixo_do_documento(&n),
                        forma_da_url(&url),
                        rel(&n, &url),
                        if fora(d) { " | fora de vista" } else { "" }
                    ));
                }
                // 3. os botões: " Running" (classes), os de parar e as abas do app
                let botoes = todos(&cl, &raiz, &cl.botoes);
                let mut running: BTreeMap<String, u32> = BTreeMap::new();
                let mut paradas: BTreeMap<String, u32> = BTreeMap::new();
                for b in &botoes {
                    let n = nome(b);
                    if let Some(forma) = estado_no_fim(&n) {
                        let forma = forma.split_once('>').map(|(_, r)| r.to_string()).unwrap_or(forma);
                        *running.entry(format!("[{}] {forma}", classe(b))).or_default() += 1;
                    }
                    let m = n.trim().to_lowercase();
                    if m.starts_with("stop") || m.starts_with("parar") || m.starts_with("interromper") || e_botao_de_enviar_sonda(&m) {
                        *paradas.entry(format!("{}{}", rotulo_ou_tamanho(&n), if ativo(b) { "" } else { " inativo" })).or_default() += 1;
                    }
                }
                linhas.push(format!("botões: {}; com estado no fim: {running:?}", botoes.len()));
                linhas.push(format!("  enviar/parar: {paradas:?}"));
                let abas: Vec<String> = todos(&cl, &raiz, &radios)
                    .iter()
                    .map(|r| {
                        let n = nome(r);
                        let ok = n.chars().count() <= 20
                            && n.to_lowercase().split(|c: char| !c.is_alphanumeric()).filter(|p| !p.is_empty()).all(|p| TELAS.contains(&p));
                        format!("{}:{}{}", if ok { format!("{:?}", n.trim()) } else { format!("<{} car.>", n.chars().count()) }, tipo(tipo_de(r)), if ativo(r) { "" } else { " inativo" })
                    })
                    .collect();
                linhas.push(format!("abas/rádios: {}", abas.join(" ")));
            }
            // 4. o que o app leria
            let em_foco = fg.as_ref().is_some_and(|j| j.hwnd == hwnd);
            let antes = uia.as_ref().map(|u| u.por_caminho).unwrap_or_default();
            let t_ler = Instant::now();
            let lida = uia.as_mut().and_then(|u| u.ler(hwnd, em_foco));
            let ms = t_ler.elapsed().as_millis();
            let depois = uia.as_ref().map(|u| u.por_caminho).unwrap_or_default();
            let caminho = ["pelo foco", "guardados", "busca inteira"]
                .iter()
                .zip(antes.iter().zip(depois.iter()))
                .find(|(_, (a, d))| d > a)
                .map(|(n, _)| *n)
                .unwrap_or("?");
            let faixa = match ms {
                0..=99 => "<100 ms",
                100..=299 => "100-299 ms",
                _ => ">=300 ms",
            };
            linhas.push(format!(
                "Uia::ler: {} | {caminho} | {faixa}",
                match &lida {
                    None => "sem conversa".to_string(),
                    Some(c) => format!(
                        "{} {} ({})",
                        if c.chat.is_some() { "Chat" } else { "Code" },
                        if c.escrevendo { "ESCREVENDO" } else { "lendo" },
                        relacao_com_titulos(&c.titulo, &titulos)
                    ),
                }
            ));
            tempos.push(t.elapsed().as_millis());
            if linhas != anterior {
                let s = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0);
                let _ = writeln!(saida, "--- {:>4} s ({}, {} ms)", inicio.elapsed().as_secs(), hora_local(s), t.elapsed().as_millis());
                for l in &linhas {
                    let _ = writeln!(saida, "{l}");
                }
                let _ = saida.flush();
                anterior = linhas;
            }
            std::thread::sleep(Duration::from_millis(passo));
        }
        tempos.sort_unstable();
        let n = tempos.len().max(1);
        let _ = writeln!(
            saida,
            "=== {} amostras; amostra inteira: mediana {} ms, p90 {} ms, máx {} ms",
            tempos.len(),
            tempos.get(n / 2).copied().unwrap_or(0),
            tempos.get(n * 9 / 10).copied().unwrap_or(0),
            tempos.last().copied().unwrap_or(0)
        );
    }

    fn e_botao_de_enviar_sonda(m: &str) -> bool {
        crate::conversa::e_botao_de_enviar(m)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sonda_nao_mostra_titulos() {
        assert_eq!(sufixo_do_documento("Projeto: tela - Claude Code"), "<13 car.> - Claude Code");
        assert_eq!(sufixo_do_documento("Receita de bolo"), "<15 car., sem sufixo de app>");
        assert_eq!(sufixo_do_documento(""), "<sem nome>");
        assert_eq!(estado_no_fim("Spec 018: algo… Running").as_deref(), Some("<14 car.>\"… \"Running"));
        assert_eq!(estado_no_fim("Spec 018: algo"), None);
        assert_eq!(estado_no_fim("Plano doneRelatório em x"), None, "palavra inteira");
        assert_eq!(estado_no_fim("Bug running tests"), None, "depois do estado vem título");
        assert_eq!(estado_no_fim("Bug, needs your input").as_deref(), Some("<3 car.>\", \"needs your input"));
        assert_eq!(rotulo_ou_tamanho("Send message"), "\"Send message\"");
        assert_eq!(rotulo_ou_tamanho("Stop response"), "\"Stop response\"");
        assert_eq!(rotulo_ou_tamanho("Model: Opus 5.5 High"), "\"Model:\" <14 car.>");
        assert_eq!(rotulo_ou_tamanho("Cliente X"), "<9 car.>");
        // títulos e linhas de ferramenta com uma palavra da lista não saem
        assert_eq!(rotulo_ou_tamanho("Plano 2: dock"), "<13 car.>");
        assert_eq!(rotulo_ou_tamanho("git add -A"), "<10 car.>");
        assert_eq!(rotulo_ou_tamanho("planilha.xlsx"), "<13 car.>");
        assert_eq!(sufixo_do_documento("A - Claude Code de B"), "<20 car., sem sufixo de app>");
        assert_eq!(estado_no_fim("Bug ao lidar"), None, "palavra que só começa com um estado");
        assert_eq!(estado_no_fim("Corrigir erros"), None);
        assert_eq!(primeiro_simbolo("✳ algo"), "U+2733");
        assert_eq!(primeiro_simbolo("PowerShell"), "letra");
    }

    #[test]
    fn sonda_034_compara_com_os_titulos_sem_mostrar() {
        let t = |v: &[&str]| v.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        let titulos = t(&["Spec 034: leitura", "Plano", "ab"]);
        assert_eq!(relacao_com_titulos("Spec 034: leitura", &titulos), "= título");
        assert_eq!(relacao_com_titulos("Spec 034: leitura - Claude Code", &titulos), "título + \" - Claude Code\"");
        assert_eq!(relacao_com_titulos("Spec 034: leitura · segredo", &titulos), "título + <10 car.>");
        assert_eq!(relacao_com_titulos("Claude · Plano", &titulos), "\"Claude · \" + título");
        assert_eq!(relacao_com_titulos("Um Plano novo", &titulos), "contém título");
        assert_eq!(relacao_com_titulos("Outra coisa", &titulos), "sem título");
        assert_eq!(relacao_com_titulos("ab", &titulos), "sem título", "título curto demais não conta");
        assert_eq!(relacao_com_titulos("  ", &titulos), "sem nome");
        // vale o título mais longo
        let titulos = t(&["Spec", "Spec 034: leitura"]);
        assert_eq!(relacao_com_titulos("Spec 034: leitura - Claude", &titulos), "título + \" - Claude\"");
    }

    #[test]
    fn campos_de_cima_le_texto_e_numero_e_pula_o_resto() {
        let j = r#"{"a":{"title":"dentro"},"title":"Plano \"x\" é 😀 ok","lista":[1,{"b":"c"}],"lastFocusedAt":1797266901524,"nulo":null,"sim":true,"sessionId":"local_1"}"#;
        let c = campos_de_cima(j);
        let v = |k: &str| c.iter().find(|(x, _)| x == k).map(|(_, v)| v.as_str());
        assert_eq!(v("title"), Some("Plano \"x\" é 😀 ok"));
        assert_eq!(v("lastFocusedAt"), Some("1797266901524"));
        assert_eq!(v("sessionId"), Some("local_1"));
        assert_eq!(v("a"), None);
        assert_eq!(c.iter().filter(|(k, _)| k == "title").count(), 1, "o de dentro não conta");
        assert!(campos_de_cima("não é json").is_empty());
        assert!(campos_de_cima(r#"{"title":"Ação"#).is_empty(), "cortado: nada");
        assert_eq!(resumo_curto("local_1").len(), 4);
        assert_ne!(resumo_curto("local_1"), resumo_curto("local_2"));
    }

    #[test]
    fn sonda_r27_nao_mostra_titulos_nem_enderecos() {
        assert_eq!(tela_do_documento("New chat - Claude"), "\"New chat\" - Claude");
        assert_eq!(tela_do_documento("Receita de bolo - Claude"), "<15 car.> - Claude");
        assert_eq!(tela_do_documento("Projeto: login - Claude Code"), "<14 car.> - Claude Code");
        assert_eq!(tela_do_documento("Claude"), "\"Claude\"");
        assert_eq!(
            forma_da_url("https://claude.ai/chat/0f5c2a1e-1234-4abc-9def-00112233aabb?x=segredo#f"),
            "https://claude.ai/chat/<id>"
        );
        assert_eq!(forma_da_url("https://claude.ai/new"), "https://claude.ai/new");
        assert_eq!(forma_da_url("https://exemplo.com/receita-de-bolo"), "https://<host 11 car.>/<15 car.>");
        assert_eq!(forma_da_url("https://claude.ai/project/abcdef0123456789abcd/minha-pasta"), "https://claude.ai/project/<id>/<11 car.>");
        assert_eq!(forma_da_url(""), "<sem url>");
        assert_eq!(id_da_url("https://claude.ai/chat/0F5C2A1E-1234-4abc-9def-00112233aabb").as_deref(), Some("0f5c2a1e-1234-4abc-9def-00112233aabb"));
        assert_eq!(id_da_url("https://claude.ai/new"), None);
    }
}
