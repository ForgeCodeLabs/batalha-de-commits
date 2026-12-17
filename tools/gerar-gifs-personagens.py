#!/usr/bin/env python3
"""Regenera os GIFs animados dos personagens com fundo transparente.

Fonte: assets/personagens/<nome>-svg.png (RGBA transparente).
Saida: assets/personagens/<nome>.gif (240x300, 16 quadros, loop).

O GIF usa transparencia binaria: indice 255 da paleta e reservado para
pixels com alfa < 128. Nenhum fundo (preto ou de outra cor) e desenhado,
entao o GIF compoe sobre qualquer tema do GitHub (claro ou escuro).
"""
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw

BASE = Path(__file__).resolve().parent.parent / "assets" / "personagens"
CANVAS = (240, 300)
FRAMES = 16
CHAR_HEIGHT = 276
TRANSPARENT_INDEX = 255

CHARACTERS = {
    "campeao": (167, 139, 250),    # Midnight Purple
    "cavaleiro": (56, 189, 248),   # azul
    "mago": (34, 211, 238),        # gelo ciano
    "arqueiro": (74, 222, 128),    # verde
    "berserker": (248, 113, 113),  # vermelho
}


def load_character(name: str) -> Image.Image:
    src = Image.open(BASE / f"{name}-svg.png").convert("RGBA")
    width = round(src.width * CHAR_HEIGHT / src.height)
    return src.resize((width, CHAR_HEIGHT), Image.LANCZOS)


def make_frame(char: Image.Image, color: tuple, index: int, seed: int) -> Image.Image:
    frame = Image.new("RGBA", CANVAS, (0, 0, 0, 0))
    draw = ImageDraw.Draw(frame)
    phase = 2 * math.pi * index / FRAMES

    # Particulas de poder na cor presetada, subindo e cintilando.
    rng = random.Random(seed)
    for _ in range(26):
        x = rng.uniform(8, CANVAS[0] - 8)
        base_y = rng.uniform(10, CANVAS[1] - 30)
        speed = rng.uniform(18, 46)
        y = (base_y - speed * index / FRAMES) % (CANVAS[1] - 16) + 8
        twinkle = 0.55 + 0.45 * math.sin(phase * 2 + rng.uniform(0, 6.28))
        r = rng.uniform(1.2, 3.2) * twinkle
        if r < 0.7:
            continue
        draw.ellipse([x - r, y - r, x + r, y + r], fill=(*color, 255))

    # Personagem flutuando (sobe e desce em loop suave).
    bob = round(5 * math.sin(phase))
    x = (CANVAS[0] - char.width) // 2
    y = (CANVAS[1] - char.height) // 2 + bob
    frame.alpha_composite(char, (x, y))
    return frame


def to_gif_frame(rgba: Image.Image) -> Image.Image:
    """Converte RGBA para paleta com indice transparente reservado."""
    alpha = rgba.getchannel("A")
    paletted = rgba.convert("RGB").quantize(colors=160, method=Image.MEDIANCUT)
    # Garante paleta completa (256 entradas) para o indice transparente.
    palette = paletted.getpalette() or []
    palette += [0] * (768 - len(palette))
    paletted.putpalette(palette)
    mask = alpha.point(lambda a: TRANSPARENT_INDEX if a < 128 else 0)
    paletted.paste(TRANSPARENT_INDEX, mask=mask.point(lambda v: 255 if v else 0))
    return paletted


def main() -> None:
    for seed, (name, color) in enumerate(CHARACTERS.items()):
        char = load_character(name)
        frames = [to_gif_frame(make_frame(char, color, i, seed)) for i in range(FRAMES)]
        out = BASE / f"{name}.gif"
        frames[0].save(
            out,
            save_all=True,
            append_images=frames[1:],
            duration=90,
            loop=0,
            transparency=TRANSPARENT_INDEX,
            disposal=2,  # restaura fundo transparente entre quadros
            optimize=True,
        )
        print(f"{out.name}: {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
