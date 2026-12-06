"""Build Flowy wordmarks and app icons from the supplied root logo.png."""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
MOBILE = ROOT / 'mobile' / 'assets'
WEB = ROOT / 'web' / 'public'
NAVY = '#000027'


def square_icon(mark, size, mark_size, background):
    icon = Image.new('RGBA', (size, size), background)
    fitted = mark.resize((mark_size, mark_size), Image.Resampling.LANCZOS)
    inset = (size - mark_size) // 2
    icon.alpha_composite(fitted, (inset, inset))
    return icon


def main():
    with Image.open(ROOT / 'logo.png') as original:
        wordmark = original.convert('RGBA')
    wordmark = wordmark.crop(wordmark.getchannel('A').getbbox())

    # Isolate the original mint “o” for small launcher and browser icons.
    mint = Image.new('L', wordmark.size)
    mint.putdata([255 if a > 127 and g > 180 and g > r + 65 and g > b + 32 else 0
                  for r, g, b, a in wordmark.get_flattened_data()])
    left, top, right, bottom = mint.getbbox()
    symbol = wordmark.crop((left - 2, top - 2, right + 2, bottom + 2))
    mark = Image.new('RGBA', symbol.size)
    # Preserve the light waveform against both dark and light backgrounds.
    ImageDraw.Draw(mark).ellipse((5, 5, mark.width - 6, mark.height - 6), fill='white')
    mark.alpha_composite(symbol)

    wordmark.thumbnail((420, 170), Image.Resampling.LANCZOS)
    favicon = square_icon(mark, 64, 54, (0, 0, 0, 0))
    for folder in (MOBILE, WEB):
        folder.mkdir(parents=True, exist_ok=True)
        wordmark.save(folder / 'flowy-wordmark.png', optimize=True)
        favicon.save(folder / 'flowy-favicon.png', optimize=True)
    square_icon(mark, 1024, 600, NAVY).convert('RGB').save(MOBILE / 'flowy-icon.png', optimize=True)
    square_icon(mark, 1024, 600, (0, 0, 0, 0)).save(MOBILE / 'flowy-adaptive-icon.png', optimize=True)


if __name__ == '__main__':
    main()
