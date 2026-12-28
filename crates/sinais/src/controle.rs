// Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
//! O controle de videogame como uso (spec 016, US 016.3). O Windows não conta o controle como
//! entrada (`GetLastInputInfo` só vê o mouse e o teclado), então ele é lido pelo XInput, que atende
//! os controles de Xbox e os que se apresentam como um (o Steam, o DS4Windows).
//!
//! Só "há quanto tempo foi usado" sai daqui. Nenhum botão nem posição é guardado além da última
//! leitura, em memória, e nada vai para log, arquivo ou banco. Os controles só são olhados enquanto
//! alguém pede (`LeitorDoControle::pedir`): com um programa ligado a um timer em foco.
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::Duration;

/// Quantos controles o XInput atende.
pub const LUGARES: usize = 4;
/// De quanto em quanto tempo os controles ligados são olhados. Um toque curto entre duas leituras
/// passa sem ser visto, o que não importa: quem joga mexe de novo.
pub const A_CADA: Duration = Duration::from_millis(100);
/// Um lugar vazio é conferido a cada tantas leituras, um por vez (perguntar por um lugar vazio é
/// mais caro que ler um controle).
const VAZIO_A_CADA: u32 = 10;
/// Quanto um direcional (de -32768 a 32767) ou um gatilho (de 0 a 255) precisa andar, desde a última
/// referência, para ser uso: uns 10%. O tremor do direcional parado e a folga da mola ficam abaixo.
const PASSO_DO_EIXO: i32 = 3_277;
const PASSO_DO_GATILHO: i32 = 26;

/// O que um controle mostra numa leitura.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Leitura {
    pub botoes: u16,
    pub gatilhos: [u8; 2],
    /// Os dois direcionais, em x e y.
    pub eixos: [i16; 4],
}

/// De `antes` para `agora` alguém usou o controle: um botão mudou, ou um gatilho ou direcional andou
/// o bastante.
pub fn usou(antes: &Leitura, agora: &Leitura) -> bool {
    let andou = |a: i32, b: i32, passo: i32| (a - b).abs() >= passo;
    antes.botoes != agora.botoes
        || (0..2).any(|i| andou(antes.gatilhos[i].into(), agora.gatilhos[i].into(), PASSO_DO_GATILHO))
        || (0..4).any(|i| andou(antes.eixos[i].into(), agora.eixos[i].into(), PASSO_DO_EIXO))
}

/// A última referência de cada controle: a primeira leitura, ou a do último uso.
#[derive(Debug, Default)]
pub struct Memoria {
    referencia: [Option<Leitura>; LUGARES],
    /// Quantas leituras já foram feitas (a vez dos lugares vazios).
    rodada: u32,
}

impl Memoria {
    /// Olha os controles com `ler` (`None`: o lugar está vazio). Devolve se algum foi usado. A
    /// primeira leitura de um controle só vira a referência: ligar o controle, ou voltar ao jogo, não
    /// é uso. Sem uso, a referência fica: quem empurra o direcional devagar também passa do limite.
    pub fn olhar(&mut self, mut ler: impl FnMut(usize) -> Option<Leitura>) -> bool {
        // na primeira rodada, todos; depois, os ligados sempre e um dos vazios de vez em quando
        let vez = (self.rodada.is_multiple_of(VAZIO_A_CADA)).then_some((self.rodada / VAZIO_A_CADA) as usize % LUGARES);
        let primeira = self.rodada == 0;
        self.rodada = self.rodada.wrapping_add(1).max(1);
        let mut houve = false;
        for (i, referencia) in self.referencia.iter_mut().enumerate() {
            if referencia.is_none() && !primeira && vez != Some(i) {
                continue;
            }
            match (ler(i), &referencia) {
                (None, _) => *referencia = None,
                (Some(l), None) => *referencia = Some(l),
                (Some(l), Some(antes)) if usou(antes, &l) => {
                    *referencia = Some(l);
                    houve = true;
                }
                (Some(_), Some(_)) => {}
            }
        }
        houve
    }
}

/// O que a thread e o laço dividem.
#[derive(Default)]
struct Dividido {
    pedido: Mutex<bool>,
    mudou: Condvar,
    /// O instante do último uso, no relógio desde que o PC ligou (`agora`); 0: nenhum.
    usado_em: AtomicU64,
}

fn trava(m: &Mutex<bool>) -> MutexGuard<'_, bool> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// Olha os controles numa thread própria, só enquanto alguém pede. Sem o XInput no Windows (ou sem a
/// thread), nunca há uso.
pub struct LeitorDoControle {
    dividido: Arc<Dividido>,
    thread: bool,
}

impl LeitorDoControle {
    pub fn novo() -> Self {
        Self { dividido: Arc::default(), thread: false }
    }

    /// Liga ou desliga a leitura. A thread nasce no primeiro pedido e dorme enquanto não há outro.
    pub fn pedir(&mut self, quer: bool) {
        if quer && !self.thread {
            let d = self.dividido.clone();
            self.thread = true;
            // sem a thread, fica sem uso visto, e a próxima tentativa é só ao reabrir o app
            let _ = std::thread::Builder::new().name("worktimer-controle".into()).spawn(move || olhar_sempre(&d));
        }
        let mut pedido = trava(&self.dividido.pedido);
        if *pedido != quer {
            *pedido = quer;
            self.dividido.mudou.notify_all();
        }
    }

    /// Há quantos ms um controle foi usado; `None`: nenhum uso visto.
    pub fn ha_quanto_ms(&self) -> Option<i64> {
        match self.dividido.usado_em.load(Ordering::Relaxed) {
            0 => None,
            t => Some(agora().saturating_sub(t) as i64),
        }
    }
}

impl Default for LeitorDoControle {
    fn default() -> Self {
        Self::novo()
    }
}

fn olhar_sempre(d: &Dividido) {
    let Some(xinput) = xinput::XInput::carregar() else { return };
    loop {
        {
            let mut pedido = trava(&d.pedido);
            while !*pedido {
                pedido = d.mudou.wait(pedido).unwrap_or_else(|e| e.into_inner());
            }
        }
        // cada pedido recomeça as referências: o que mudou enquanto ninguém olhava não é uso
        let mut memoria = Memoria::default();
        while *trava(&d.pedido) {
            if memoria.olhar(|i| xinput.ler(i as u32)) {
                d.usado_em.store(agora(), Ordering::Relaxed);
            }
            std::thread::sleep(A_CADA);
        }
    }
}

/// Milissegundos desde que o PC ligou, contando o tempo dormido (o relógio do `ociosidade_ms`).
#[cfg(windows)]
fn agora() -> u64 {
    // SAFETY: sem pré-condições
    unsafe { windows::Win32::System::SystemInformation::GetTickCount64() }.max(1)
}

#[cfg(not(windows))]
fn agora() -> u64 {
    1
}

#[cfg(windows)]
mod xinput {
    use super::Leitura;
    use windows::Win32::System::LibraryLoader::{GetProcAddress, LOAD_LIBRARY_SEARCH_SYSTEM32, LoadLibraryExW};
    use windows::Win32::UI::Input::XboxController::XINPUT_STATE;
    use windows::core::{s, w};

    type GetState = unsafe extern "system" fn(u32, *mut XINPUT_STATE) -> u32;

    /// O `XInputGetState`, achado na hora: num Windows sem a DLL, o app abre do mesmo jeito.
    pub struct XInput(GetState);

    impl XInput {
        pub fn carregar() -> Option<Self> {
            // SAFETY: a DLL é a do Windows (só a pasta do sistema); ela fica carregada até o fim
            unsafe {
                let dll = LoadLibraryExW(w!("xinput1_4.dll"), None, LOAD_LIBRARY_SEARCH_SYSTEM32).ok()?;
                let f = GetProcAddress(dll, s!("XInputGetState"))?;
                // SAFETY: a assinatura é a documentada do `XInputGetState`
                Some(Self(std::mem::transmute::<unsafe extern "system" fn() -> isize, GetState>(f)))
            }
        }

        /// O controle do lugar `i`; `None`: vazio.
        pub fn ler(&self, i: u32) -> Option<Leitura> {
            let mut e = XINPUT_STATE::default();
            // SAFETY: o endereço de um `XINPUT_STATE` válido
            if unsafe { (self.0)(i, &mut e) } != 0 {
                return None;
            }
            let g = e.Gamepad;
            Some(Leitura {
                botoes: g.wButtons.0,
                gatilhos: [g.bLeftTrigger, g.bRightTrigger],
                eixos: [g.sThumbLX, g.sThumbLY, g.sThumbRX, g.sThumbRY],
            })
        }
    }
}

#[cfg(not(windows))]
mod xinput {
    use super::Leitura;

    pub struct XInput;

    impl XInput {
        pub fn carregar() -> Option<Self> {
            None
        }
        pub fn ler(&self, _i: u32) -> Option<Leitura> {
            None
        }
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    const PARADO: Leitura = Leitura { botoes: 0, gatilhos: [0, 0], eixos: [120, -300, 80, 0] };

    /// Só o controle do lugar 0 está ligado, com esta leitura.
    fn um(l: Leitura) -> impl FnMut(usize) -> Option<Leitura> {
        move |i| (i == 0).then_some(l)
    }

    #[test]
    fn botao_gatilho_e_direcional_sao_uso() {
        assert!(!usou(&PARADO, &PARADO));
        assert!(usou(&PARADO, &Leitura { botoes: 0x1000, ..PARADO }), "apertar");
        assert!(usou(&Leitura { botoes: 0x1000, ..PARADO }, &PARADO), "soltar");
        assert!(usou(&PARADO, &Leitura { gatilhos: [0, 200], ..PARADO }));
        assert!(usou(&PARADO, &Leitura { eixos: [120, -300, -20_000, 0], ..PARADO }));
        // de uma ponta à outra, sem estourar a conta
        let ponta = |v: i16| Leitura { eixos: [v; 4], ..PARADO };
        assert!(usou(&ponta(i16::MIN), &ponta(i16::MAX)));
    }

    #[test]
    fn o_tremor_do_direcional_parado_nao_e_uso() {
        let mut m = Memoria::default();
        assert!(!m.olhar(um(PARADO)));
        for i in 0..200i16 {
            let tremor = Leitura { gatilhos: [(i % 3) as u8, 0], eixos: [120 + (i % 7) * 150, -300, 80, -(i % 5) * 200], ..PARADO };
            assert!(!m.olhar(um(tremor)), "{i}");
        }
    }

    #[test]
    fn empurrar_devagar_tambem_e_uso() {
        let mut m = Memoria::default();
        let usos = (0..100i16).filter(|i| m.olhar(um(Leitura { eixos: [i * 200, 0, 0, 0], ..PARADO }))).count();
        assert!((4..=7).contains(&usos), "{usos}");
    }

    #[test]
    fn ligar_o_controle_nao_e_uso() {
        let mut m = Memoria::default();
        assert!(!m.olhar(|_| None));
        // o controle ligado depois aparece na vez do lugar dele, e a primeira leitura é a referência
        let apertado = Leitura { botoes: 1, ..PARADO };
        for _ in 0..VAZIO_A_CADA * LUGARES as u32 {
            assert!(!m.olhar(um(apertado)));
        }
        assert!(m.olhar(um(PARADO)), "soltar o botão é uso");
        // desligado e ligado de novo: outra referência
        assert!(!m.olhar(|_| None));
        for _ in 0..VAZIO_A_CADA * LUGARES as u32 {
            assert!(!m.olhar(um(apertado)));
        }
    }

    #[test]
    fn os_lugares_vazios_sao_olhados_um_por_vez() {
        let mut m = Memoria::default();
        let mut contar = |vezes: u32| {
            let mut olhados = [0u32; LUGARES];
            for _ in 0..vezes {
                m.olhar(|i| {
                    olhados[i] += 1;
                    (i == 2).then_some(PARADO)
                });
            }
            olhados
        };
        assert_eq!(contar(1), [1; 4], "na primeira, todos");
        let depois = contar(VAZIO_A_CADA * LUGARES as u32);
        assert_eq!(depois[2], VAZIO_A_CADA * LUGARES as u32, "o ligado, sempre");
        assert!(depois.iter().enumerate().all(|(i, n)| i == 2 || *n == 1), "{depois:?}");
    }

    #[test]
    fn sem_pedido_nao_ha_uso_nem_thread() {
        let mut l = LeitorDoControle::novo();
        assert_eq!(l.ha_quanto_ms(), None);
        l.pedir(false);
        assert!(!l.thread);
        // com o pedido, a thread roda e para, com controle ou sem
        l.pedir(true);
        std::thread::sleep(A_CADA * 3);
        l.pedir(false);
        assert!(l.thread && l.ha_quanto_ms().is_none_or(|ms| ms >= 0));
    }

    /// Com o seu controle na mão: 5 s parado e depois mexendo. Só mostra "usado" ou "parado" a cada
    /// segundo. `cargo test -p sinais fumaça_controle -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn fumaça_controle() {
        let mut l = LeitorDoControle::novo();
        l.pedir(true);
        let segundos: u64 = std::env::var("WT_SONDA_S").ok().and_then(|v| v.parse().ok()).unwrap_or(30);
        for s in 1..=segundos {
            std::thread::sleep(Duration::from_secs(1));
            println!("{s:>3} s: {}", if l.ha_quanto_ms().is_some_and(|ms| ms < 1_000) { "usado" } else { "parado" });
        }
    }
}
