import io
import os
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal

from PIL import Image, ImageOps, UnidentifiedImageError

MAX_UPLOAD = 10 * 1024 * 1024
MAX_PIXELS = 24_000_000
MAX_PAGES = 4
MAX_TEXT = 14_000
IMAGE_MIME = {'JPEG': 'image/jpeg', 'PNG': 'image/png', 'WEBP': 'image/webp'}


class InvalidDocument(Exception):
    pass


class OCRUnavailable(Exception):
    pass


@dataclass
class Scan:
    type: Literal['pdf', 'image']
    mime: str
    text: str


def _run(args: list[str], *, invalid: str | None = None) -> str:
    try:
        result = subprocess.run(args, check=False, capture_output=True, timeout=20, env={**os.environ, 'LC_ALL': 'C'})
    except FileNotFoundError as exc:
        raise OCRUnavailable('Document processing tools are unavailable.') from exc
    except subprocess.TimeoutExpired as exc:
        raise InvalidDocument('Document processing timed out. Try a smaller or clearer file.') from exc
    if result.returncode:
        if invalid:
            raise InvalidDocument(invalid)
        raise OCRUnavailable('OCR failed. Check the configured Tesseract languages and try again.')
    return result.stdout.decode('utf-8', errors='replace')


def _image(path: Path, image: Image.Image) -> None:
    if image.width * image.height > MAX_PIXELS:
        raise InvalidDocument('Image is too large. Use a photo under 24 megapixels.')
    grayscale = ImageOps.exif_transpose(image).convert('L')
    grayscale.thumbnail((2500, 2500))
    ImageOps.autocontrast(grayscale).save(path)


def scan_document(content: bytes, languages: str) -> Scan:
    with TemporaryDirectory(prefix='insight-ocr-') as folder:
        work = Path(folder)
        if content.startswith(b'%PDF-'):
            pdf = work / 'source.pdf'
            pdf.write_bytes(content)
            error = 'Unable to open the PDF. Use an unprotected, valid PDF.'
            info = _run(['pdfinfo', str(pdf)], invalid=error)
            pages = re.search(r'^Pages:\s+(\d+)', info, re.M)
            if not pages or not 1 <= int(pages[1]) <= MAX_PAGES:
                raise InvalidDocument(f'Use a PDF with one to {MAX_PAGES} pages.')
            _run(['pdftoppm', '-png', '-scale-to', '2200', str(pdf), str(work / 'page')], invalid=error)
            paths = sorted(work.glob('page-*.png'))
            if not paths:
                raise InvalidDocument(error)
            kind, mime = 'pdf', 'application/pdf'
        else:
            path = work / 'image.png'
            try:
                with Image.open(io.BytesIO(content), formats=list(IMAGE_MIME)) as image:
                    mime = IMAGE_MIME[image.format]
                    _image(path, image)
            except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
                raise InvalidDocument('Upload a valid JPEG, PNG, WebP, or PDF.') from exc
            paths, kind = [path], 'image'
        text = '\n'.join(_run(['tesseract', str(path), 'stdout', '-l', languages, '--psm', '6']) for path in paths)
        return Scan(kind, mime, text.strip()[:MAX_TEXT])
