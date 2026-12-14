# Chronn — © 2026 Nikolai Cinotti (@eaeniko). Veja LICENSE.
"""Os ícones do Chronn (spec 017, US 017.3): o G "Ilha", a pílula do dock com o ponto.

Cada tamanho pequeno tem o desenho dele, com as bordas retas encaixadas na grade de pixels (só as
curvas ficam suavizadas): o `cargo tauri icon` a partir de um SVG só encolhe o de 128 e borra o de
16 px. Os de 64 px para cima saem do desenho de 128 do `mockup-logos-v2.html`.

    python scripts/icones.py <pasta>            # os PNG de cada tamanho e estado, para conferir
    python scripts/icones.py --app <icons>      # o .ico, os PNG e o .icns de src-tauri/icons
    python scripts/icones.py --folha <png>      # a folha ampliada, para conferir os pixels

Precisa do Python 3 com o numpy e o Pillow. Só a build do desenvolvedor usa: o app lê os PNG e o
.ico já gerados.
"""
import io
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SS = 16  # subamostras por lado de cada pixel (a cobertura das curvas)

# As cores (a paleta 4, "Grafite com um sinal só"): o coral é o "agora" e o "sua vez".
GRAFITE_CIMA = (0x30, 0x30, 0x35)
GRAFITE_BAIXO = (0x15, 0x15, 0x17)
BRANCO = (0xFF, 0xFF, 0xFF)
CORAL = (0xFF, 0x6B, 0x4A)
TEMPO = (0x1C, 0x1C, 0x1F)  # a barra do tempo, dentro da pílula
# A bandeja: o desenho de uma cor só, a do texto da barra; o ponto com a cor do estado.
BANDEJA = {
    "escura": {"traco": (0xFF, 0xFF, 0xFF), "rodando": (0x34, 0xD0, 0x7F), "sua_vez": (0xFF, 0x7A, 0x4F)},
    "clara": {"traco": (0x1C, 0x1C, 0x1E), "rodando": (0x12, 0x7A, 0x45), "sua_vez": (0xE0, 0x4E, 0x27)},
}

# ---------------------------------------------------------------- o ícone do app, por tamanho
# ladrilho (x0, y0, x1, y1, raio); pílula (x0, y0, x1, y1); ponto (cx, cy, r); halo (r de fora,
# r de dentro, opacidade) ou None; tempo (x0, y0, x1, y1). A pílula e o tempo têm as pontas
# redondas (raio = metade da altura). As bordas retas caem em pixel inteiro.
APP = {
    16: {"ladrilho": (0, 0, 16, 16, 3.5), "pilula": (2, 5, 14, 11), "ponto": (5, 8, 1.75), "halo": None, "tempo": (8, 7, 12, 9)},
    20: {"ladrilho": (0, 0, 20, 20, 4.5), "pilula": (2, 6, 18, 14), "ponto": (6, 10, 2.1), "halo": None, "tempo": (10, 9, 15, 11)},
    24: {"ladrilho": (1, 1, 23, 23, 5.25), "pilula": (3, 7, 21, 17), "ponto": (8, 12, 2.6), "halo": None, "tempo": (12, 11, 18, 13)},
    32: {"ladrilho": (1, 1, 31, 31, 7.5), "pilula": (4, 10, 28, 22), "ponto": (10, 16, 3.0), "halo": None, "tempo": (16, 14, 24, 18)},
    48: {"ladrilho": (2, 2, 46, 46, 10.5), "pilula": (6, 15, 42, 33), "ponto": (16, 24, 4.0), "halo": None, "tempo": (25, 22, 36, 26)},
}
# O desenho de 128 do mockup (os tamanhos grandes saem dele, em escala).
APP_128 = {"ladrilho": (6, 6, 122, 122, 27), "pilula": (16, 40, 112, 88), "ponto": (42, 64, 10), "halo": (17.1, 13.9, 0.32), "tempo": (66, 57, 96, 71)}

# ---------------------------------------------------------------- a bandeja, por tamanho
# pílula (x0, y0, x1, y1); traço do contorno (parado); ponto (cx, cy, r) e tempo (x0, y0, x1, y1)
# do parado; furo (r) em volta do ponto, ponto (r) e tempo (x0, y0, x1, y1) do cheio.
BANDEJA_TAM = {
    16: {"pilula": (0, 4, 16, 12), "traco": 1.0, "ponto_p": (5, 8, 1.6), "tempo_p": (8, 7, 12, 9),
         "ponto_c": (5, 8, 1.9), "furo": 2.9, "tempo_c": (9, 7, 13, 9)},
    20: {"pilula": (0, 5, 20, 15), "traco": 1.0, "ponto_p": (6, 10, 2.0), "tempo_p": (10, 9, 15, 11),
         "ponto_c": (6, 10, 2.4), "furo": 3.55, "tempo_c": (11, 9, 16, 11)},
    24: {"pilula": (0, 6, 24, 18), "traco": 2.0, "ponto_p": (8, 12, 2.4), "tempo_p": (13, 11, 19, 13),
         "ponto_c": (8, 12, 2.9), "furo": 4.2, "tempo_c": (14, 11, 20, 13)},
    32: {"pilula": (0, 8, 32, 24), "traco": 2.0, "ponto_p": (10, 16, 3.2), "tempo_p": (16, 14, 24, 18),
         "ponto_c": (10, 16, 3.9), "furo": 5.6, "tempo_c": (17, 14, 25, 18)},
}
ESTADOS = ("parado", "rodando", "sua_vez")
TEMAS = ("escura", "clara")


class Tela:
    """Uma tela RGBA (pré-multiplicada, em 0..1) com cobertura por subamostras."""

    def __init__(self, n):
        self.n = n
        c = (np.arange(n * SS) + 0.5) / SS
        self.x, self.y = np.meshgrid(c, c)
        self.rgb = np.zeros((n, n, 3))
        self.a = np.zeros((n, n))

    def cobertura(self, dentro):
        return dentro.reshape(self.n, SS, self.n, SS).mean(axis=(1, 3))

    def pintar(self, cob, cor, opacidade=1.0):
        """`cor` é uma cor (r, g, b) ou uma tela de cores (n, n, 3), em 0..255."""
        cor = np.asarray(cor, dtype=float) / 255.0
        k = cob * opacidade
        self.rgb = self.rgb * (1 - k)[..., None] + cor * k[..., None]
        self.a = self.a * (1 - k) + k

    def furar(self, cob):
        self.rgb *= (1 - cob)[..., None]
        self.a *= 1 - cob

    def imagem(self):
        a = self.a
        com = np.where(a > 0, a, 1)[..., None]
        rgb = np.clip(self.rgb / com, 0, 1)
        dados = np.dstack([rgb, a[..., None]])
        return Image.fromarray(np.round(dados * 255).astype(np.uint8), "RGBA")


def retangulo_redondo(t, x0, y0, x1, y1, r):
    cx = np.clip(t.x, x0 + r, x1 - r)
    cy = np.clip(t.y, y0 + r, y1 - r)
    return t.cobertura(((t.x - cx) ** 2 + (t.y - cy) ** 2 <= r * r) & (t.x >= x0) & (t.x <= x1) & (t.y >= y0) & (t.y <= y1))


def capsula(t, x0, y0, x1, y1):
    return retangulo_redondo(t, x0, y0, x1, y1, (y1 - y0) / 2)


def circulo(t, cx, cy, r):
    return t.cobertura((t.x - cx) ** 2 + (t.y - cy) ** 2 <= r * r)


def anel(t, cx, cy, r_fora, r_dentro):
    d = (t.x - cx) ** 2 + (t.y - cy) ** 2
    return t.cobertura((d <= r_fora * r_fora) & (d > r_dentro * r_dentro))


def degrade(t, y0, y1, cima, baixo):
    """As cores de um degradê vertical, por pixel (o centro do pixel)."""
    yy = (np.arange(t.n) + 0.5)
    k = np.clip((yy - y0) / max(y1 - y0, 1e-9), 0, 1)[:, None, None]
    linha = np.asarray(cima, float) * (1 - k) + np.asarray(baixo, float) * k
    return np.broadcast_to(linha, (t.n, t.n, 3))


def desenhar_app(n, g, escala=1.0):
    t = Tela(n)
    e = lambda v: v * escala
    x0, y0, x1, y1, r = (e(v) for v in g["ladrilho"])
    t.pintar(retangulo_redondo(t, x0, y0, x1, y1, r), degrade(t, y0, y1, GRAFITE_CIMA, GRAFITE_BAIXO))
    t.pintar(capsula(t, *(e(v) for v in g["pilula"])), BRANCO)
    cx, cy, rp = (e(v) for v in g["ponto"])
    if g["halo"]:
        fora, dentro, op = g["halo"]
        t.pintar(anel(t, cx, cy, e(fora), e(dentro)), CORAL, op)
    t.pintar(circulo(t, cx, cy, rp), CORAL)
    t.pintar(capsula(t, *(e(v) for v in g["tempo"])), TEMPO)
    return t.imagem()


def desenhar_bandeja(n, estado, tema):
    g = BANDEJA_TAM[n]
    cores = BANDEJA[tema]
    t = Tela(n)
    x0, y0, x1, y1 = g["pilula"]
    if estado == "parado":
        # o contorno da pílula, o ponto e o tempo, tudo na cor do traço (uma cor só)
        w = g["traco"]
        fora = capsula(t, x0, y0, x1, y1)
        dentro = retangulo_redondo(t, x0 + w, y0 + w, x1 - w, y1 - w, (y1 - y0) / 2 - w)
        t.pintar(np.clip(fora - dentro, 0, 1), cores["traco"])
        t.pintar(circulo(t, *g["ponto_p"]), cores["traco"])
        t.pintar(capsula(t, *g["tempo_p"]), cores["traco"])
    else:
        # a pílula cheia, com o furo em volta do ponto e o tempo vazados; o ponto na cor do estado
        t.pintar(capsula(t, x0, y0, x1, y1), cores["traco"])
        cx, cy, _ = g["ponto_c"]
        t.furar(circulo(t, cx, cy, g["furo"]))
        t.furar(capsula(t, *g["tempo_c"]))
        t.pintar(circulo(t, *g["ponto_c"]), cores[estado])
    return t.imagem()


def app(n):
    """O ícone do app no tamanho `n`: o desenho do tamanho, ou o de 128 em escala."""
    if n in APP:
        return desenhar_app(n, APP[n])
    return desenhar_app(n, APP_128, n / 128)


# ---------------------------------------------------------------- o .ico
def _entrada_bmp(img):
    """Uma entrada do .ico em BMP de 32 bits (BGRA de baixo para cima, mais a máscara AND)."""
    n = img.width
    px = np.asarray(img, dtype=np.uint8)
    bgra = px[::-1, :, [2, 1, 0, 3]].tobytes()
    linha_mascara = ((n + 31) // 32) * 4
    mascara = bytearray()
    for y in range(n - 1, -1, -1):
        bits = bytearray(linha_mascara)
        for x in range(n):
            if px[y, x, 3] == 0:
                bits[x // 8] |= 0x80 >> (x % 8)
        mascara += bits
    cab = struct.pack("<IiiHHIIiiII", 40, n, n * 2, 1, 32, 0, len(bgra) + len(mascara), 0, 0, 0, 0)
    return cab + bgra + bytes(mascara)


def _entrada_png(img):
    b = io.BytesIO()
    img.save(b, "PNG", optimize=True)
    return b.getvalue()


def montar_ico(imagens):
    """O .ico com as camadas dadas: até 128 px em BMP (todo Windows e o NSIS leem), 256 em PNG."""
    imagens = sorted(imagens, key=lambda i: i.width)
    dados = [(_entrada_png(i) if i.width >= 256 else _entrada_bmp(i)) for i in imagens]
    saida = struct.pack("<HHH", 0, 1, len(imagens))
    pos = 6 + 16 * len(imagens)
    for img, d in zip(imagens, dados):
        lado = 0 if img.width >= 256 else img.width
        saida += struct.pack("<BBBBHHII", lado, lado, 0, 0, 1, 32, len(d), pos)
        pos += len(d)
    return saida + b"".join(dados)


# ---------------------------------------------------------------- saídas
def gerar_pngs(pasta):
    pasta = Path(pasta)
    pasta.mkdir(parents=True, exist_ok=True)
    for n in (16, 20, 24, 32, 48, 64, 128, 256):
        app(n).save(pasta / f"app-{n}.png")
    for n in BANDEJA_TAM:
        for tema in TEMAS:
            for estado in ESTADOS:
                desenhar_bandeja(n, estado, tema).save(pasta / f"bandeja-{estado}-{tema}-{n}.png")


def gerar_app(icons):
    """Os arquivos de `src-tauri/icons/` e os da bandeja (`icons/bandeja/`)."""
    icons = Path(icons)
    # 16, 20, 24, 32 e 48 desenhados à mão; 30 e 36 são o botão da barra de tarefas a 125% e 150%
    # (o ícone grande da janela, `icone_janela.rs`), e 40 o ícone grande clássico a 125%
    camadas = [app(n) for n in (16, 20, 24, 30, 32, 36, 40, 48, 64, 128, 256)]
    (icons / "icon.ico").write_bytes(montar_ico(camadas))
    app(32).save(icons / "32x32.png")
    app(64).save(icons / "64x64.png")
    app(128).save(icons / "128x128.png")
    app(256).save(icons / "128x128@2x.png")
    app(512).save(icons / "icon.png")
    app(1024).save(icons / "icon.icns")
    for nome, n in (("StoreLogo", 50), ("Square30x30Logo", 30), ("Square44x44Logo", 44), ("Square71x71Logo", 71),
                    ("Square89x89Logo", 89), ("Square107x107Logo", 107), ("Square142x142Logo", 142),
                    ("Square150x150Logo", 150), ("Square284x284Logo", 284), ("Square310x310Logo", 310)):
        app(n).save(icons / f"{nome}.png")
    bandeja = icons / "bandeja"
    bandeja.mkdir(exist_ok=True)
    for n in BANDEJA_TAM:
        for tema in TEMAS:
            for estado in ESTADOS:
                desenhar_bandeja(n, estado, tema).save(bandeja / f"{estado}-{tema}-{n}.png")


def folha(saida, zoom=10):
    """Todos os tamanhos ampliados (pixel a pixel), na barra escura e na clara."""
    fundos = {"escura": (0x1C, 0x1C, 0x1C), "clara": (0xEE, 0xEE, 0xEE)}
    linhas = []
    for tema, fundo in fundos.items():
        pecas = [app(n) for n in (16, 20, 24, 32, 48)]
        for estado in ESTADOS:
            pecas += [desenhar_bandeja(n, estado, tema) for n in BANDEJA_TAM]
        larg = sum(p.width * zoom + 12 for p in pecas) + 12
        alt = 48 * zoom + 24
        tela = Image.new("RGB", (larg, alt), fundo)
        x = 12
        for p in pecas:
            grande = p.resize((p.width * zoom, p.height * zoom), Image.NEAREST)
            tela.paste(grande, (x, 12), grande)
            x += p.width * zoom + 12
        linhas.append(tela)
    larg = max(l.width for l in linhas)
    total = Image.new("RGB", (larg, sum(l.height for l in linhas)), (0x80, 0x80, 0x80))
    y = 0
    for l in linhas:
        total.paste(l, (0, y))
        y += l.height
    total.save(saida)


if __name__ == "__main__":
    args = sys.argv[1:]
    if len(args) == 2 and args[0] == "--app":
        gerar_app(args[1])
    elif len(args) == 2 and args[0] == "--folha":
        folha(args[1])
    elif len(args) == 1:
        gerar_pngs(args[0])
    else:
        print(__doc__)
        sys.exit(2)
