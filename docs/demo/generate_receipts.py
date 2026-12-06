"""Rebuild the two fictional receipt assets with Pillow from the backend lockfile."""

from pathlib import Path
from random import Random
from time import gmtime

from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUTPUT = Path(__file__).resolve().parent / 'receipts'
SIZE = (920, 560)


def render(merchant, total, *, tilt, seed):
    rng = Random(seed)
    paper = Image.new('RGB', SIZE)
    paper.putdata([
        (tone + 7, tone + 4, tone - 5)
        for y in range(SIZE[1]) for _ in range(SIZE[0])
        for tone in [224 + (y // 75) + rng.randrange(-4, 5)]
    ])
    draw = ImageDraw.Draw(paper)
    draw.multiline_text((85, 70), f'{merchant}\nDate: 12/11/2026 16:24\n'
                        f'SUBTOTAL: 22,100 TND\nTOTAL TTC: {total} TND',
                        font=ImageFont.load_default(size=39), fill='#292721', spacing=21)
    draw.line((83, 355, 805, 355), fill='#b6ad99', width=2)
    draw.text((85, 385), 'INSIGHT DEMO - SPECIMEN', fill='#4a483e', font=ImageFont.load_default(size=24))
    return paper.rotate(tilt, resample=Image.Resampling.BICUBIC, fillcolor='#d5ccbc').filter(ImageFilter.GaussianBlur(.32))


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    render('PAPETERIE JASMIN', '32,500', tilt=.75, seed=1).save(OUTPUT / 'receipt-papeterie.jpg', quality=83)
    render('MARCHE ATLAS', '49,300', tilt=-.5, seed=2).save(
        OUTPUT / 'invoice-marche-atlas.pdf', resolution=100, quality=85,
        title='Marche Atlas - synthetic demo invoice', creationDate=gmtime(0), modDate=gmtime(0),
    )


if __name__ == '__main__':
    main()
