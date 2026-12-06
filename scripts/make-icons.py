# Regenerates the web + Android icons/splash from assets/logo-source.png (Siri Nono robot logo).
# Usage: python3 scripts/make-icons.py   (needs Pillow)
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / 'android/app/src/main/res'
src = Image.open(ROOT / 'assets/logo-source.png').convert('RGB')
w, h = src.size
side = min(w, h)
left = min(max(0, (w - side) // 2 + 6), w - side)
square = src.crop((left, 0, left + side, side)).resize((1024, 1024), Image.LANCZOS)


def rounded(img, radius_ratio=0.22):
    s = img.size[0]
    mask = Image.new('L', (s * 4, s * 4), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, s * 4 - 1, s * 4 - 1), radius=int(s * 4 * radius_ratio), fill=255)
    out = img.convert('RGBA')
    out.putalpha(mask.resize((s, s), Image.LANCZOS))
    return out


def circle(img):
    s = img.size[0]
    mask = Image.new('L', (s * 4, s * 4), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, s * 4 - 1, s * 4 - 1), fill=255)
    out = img.convert('RGBA')
    out.putalpha(mask.resize((s, s), Image.LANCZOS))
    return out


# Web
square.resize((384, 384), Image.LANCZOS).save(ROOT / 'www/logo.jpg', quality=88, optimize=True)
square.resize((512, 512), Image.LANCZOS).save(ROOT / 'www/icon-512.png', optimize=True)
square.resize((192, 192), Image.LANCZOS).save(ROOT / 'www/icon-192.png', optimize=True)

# Android legacy + round launcher icons
for folder, px in {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}.items():
    small = square.resize((px, px), Image.LANCZOS)
    rounded(small, 0.18).save(RES / f'mipmap-{folder}/ic_launcher.png', optimize=True)
    circle(small).save(RES / f'mipmap-{folder}/ic_launcher_round.png', optimize=True)

# Adaptive icon: blurred logo as full-bleed background, sharp logo inside the 66dp safe zone.
for folder, px in {'mdpi': 108, 'hdpi': 162, 'xhdpi': 216, 'xxhdpi': 324, 'xxxhdpi': 432}.items():
    bg = square.resize((px, px), Image.LANCZOS).filter(ImageFilter.GaussianBlur(px / 10))
    bg.save(RES / f'mipmap-{folder}/ic_launcher_background.png', optimize=True)
    fg = Image.new('RGBA', (px, px), (0, 0, 0, 0))
    inner = round(px * 56 / 108)
    off = (px - inner) // 2
    logo = square.resize((inner, inner), Image.LANCZOS).convert('RGBA')
    pad = max(1, inner // 14)
    mask = Image.new('L', (inner, inner), 0)
    ImageDraw.Draw(mask).rounded_rectangle((pad, pad, inner - pad - 1, inner - pad - 1), radius=inner // 5, fill=255)
    logo.putalpha(mask.filter(ImageFilter.GaussianBlur(pad * 0.8)))
    fg.alpha_composite(logo, (off, off))
    fg.save(RES / f'mipmap-{folder}/ic_launcher_foreground.png', optimize=True)

# Splash
rounded(square.resize((288, 288), Image.LANCZOS), 0.2).save(RES / 'drawable/splash_icon.png', optimize=True)
print('icons written')
