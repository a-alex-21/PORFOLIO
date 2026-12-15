"""Rebuild responsive album previews. Requires Pillow; originals stay untouched."""
from pathlib import Path
import argparse
import math
import re
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
WIDTHS = (480, 960, 1600)


def row_fractions(dimensions, columns, final_pair):
    if final_pair:
        return row_fractions(dimensions[:-2], columns, False) + row_fractions(dimensions[-2:], 2, False)
    count = len(dimensions)
    rows = math.ceil(count / columns)
    result = []
    offset = 0
    for row in range(rows):
        size = count // rows + (row < count % rows)
        ratios = [w / h for w, h in dimensions[offset:offset + size]]
        result.extend((ratio / sum(ratios), size) for ratio in ratios)
        offset += size
    return result


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--album', choices=('FG', 'KONICA'), help='Rebuild only this album.')
args = parser.parse_args()

for album in ([args.album] if args.album else ('FG', 'KONICA')):
    page = ROOT / album / 'index.html'
    html = page.read_text()
    board = re.search(r'<main\b[^>]*class="album-board"[^>]*>(.*?)</main>', html, re.S)[1]
    tags = re.findall(r'<img\b[^>]+>', board)
    sources = [(re.search(r'data-original="([^"]+)"', tag) or re.search(r'src="([^"]+)"', tag))[1] for tag in tags]
    dimensions = []
    variants = []
    for source in sources:
        filename, separator, query = source.partition('?')
        path = (page.parent / filename).resolve()
        with Image.open(path) as image:
            image = ImageOps.exif_transpose(image)
            dimensions.append(image.size)
            candidates = []
            for width in WIDTHS:
                if width >= image.width:
                    continue
                target = ROOT / 'photos' / 'previews' / f'{path.stem}-{width}.webp'
                target.parent.mkdir(exist_ok=True)
                preview = image.resize((width, round(image.height * width / image.width)), Image.Resampling.LANCZOS)
                # Lossless encoding adds no compression artifacts to the resized image.
                preview.save(target, 'WEBP', lossless=True, method=6, icc_profile=image.info.get('icc_profile', b''))
                candidates.append((f'../photos/previews/{target.name}{separator}{query}', width))
            candidates.append((source, image.width))
            variants.append(candidates)
    final_pair = 'data-final-pair' in html
    desktop = row_fractions(dimensions, 3, final_pair)
    mobile = row_fractions(dimensions, 2, False)
    for index, (tag, source, candidates) in enumerate(zip(tags, sources, variants)):
        fraction, count = desktop[index]
        mf, mc = mobile[index]
        mobile_width = f'calc({mf * 100:.5f}vw - {(24 + (mc - 1) * 5) * mf:.5f}px)'
        mobile_sizes = [f'(max-width: 600px) {mobile_width}']
        if final_pair:
            mobile_sizes.append(f'(hover: none) and (pointer: coarse) and (orientation: landscape) and (max-height: 600px) {mobile_width}')
        sizes = ', '.join([
            *mobile_sizes,
            f'(max-width: 900px) calc({fraction * 100:.5f}vw - {(48 + (count - 1) * 8) * fraction:.5f}px)',
            f'(max-width: 1600px) calc({fraction * 100:.5f}vw - {(96 + (count - 1) * 8) * fraction:.5f}px)',
            f'{(1600 - 96 - (count - 1) * 8) * fraction:.5f}px',
        ])
        clean = re.sub(r'\s(?:src|srcset|sizes|data-original|loading|fetchpriority)="[^"]*"', '', tag)
        attrs = f' src="{candidates[0][0]}" data-original="{source}" srcset="' + ', '.join(f'{url} {w}w' for url, w in candidates) + f'" sizes="{sizes}" loading="{"eager" if index < 3 else "lazy"}"'
        if index == 0:
            attrs += ' fetchpriority="high"'
        html = html.replace(tag, clean.replace('<img', '<img' + attrs), 1)
    html = html.replace('album.js?v=direct-entry-1', 'album.js?v=responsive-photos-1')
    page.write_text(html)
    (ROOT / 'albums' / f'{album}.html').write_text(html)
    print(f'{album}: generated previews for {len(tags)} photos', flush=True)
