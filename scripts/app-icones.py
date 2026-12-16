#!/usr/bin/env python3
"""Icônes et écrans de lancement de l'app native (ios/, android/), à partir du kit du logo (brand/).

Le logo n'est ni redessiné ni déformé : on réutilise l'icône officielle (brand/grind-icone-1024.png),
le cœur seul (brand/grind-coeur.png) et le logo empilé clair (brand/grind-logo-empile-clair.png),
seulement redimensionnés et posés sur un fond uni. À relancer si le kit du logo change :

    python3 scripts/app-icones.py
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BRAND = ROOT / 'brand'
ICON = Image.open(BRAND / 'grind-icone-1024.png').convert('RGB')
HEART = Image.open(BRAND / 'grind-coeur.png').convert('RGBA')
STACK = Image.open(BRAND / 'grind-logo-empile-clair.png').convert('RGBA')
BG_APP = (0x17, 0x15, 0x1D)        # fond de l'app (thème sombre)
BG_ICON = '#1C0B38'                # fond violet nuit de l'icône (icône adaptative Android)


def fit(img, w):
    return img.resize((w, round(img.height * w / img.width)), Image.LANCZOS)


def splash(size_w, size_h, logo_w):
    out = Image.new('RGB', (size_w, size_h), BG_APP)
    logo = fit(STACK, logo_w)
    out.paste(logo, ((size_w - logo.width) // 2, (size_h - logo.height) // 2), logo)
    return out


# ---- iOS ----
ios = ROOT / 'ios/App/App/Assets.xcassets'
if ios.exists():
    ICON.save(ios / 'AppIcon.appiconset/AppIcon-512@2x.png')                  # 1024 × 1024, sans transparence
    s = splash(2732, 2732, 620)
    for name in ('splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'):
        s.save(ios / 'Splash.imageset' / name)

# ---- Android ----
res = ROOT / 'android/app/src/main/res'
if res.exists():
    dens = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
    for d, k in dens.items():
        n = round(48 * k)
        ic = ICON.resize((n, n), Image.LANCZOS)
        ic.save(res / f'mipmap-{d}/ic_launcher.png')
        mask = Image.new('L', (n * 4, n * 4), 0)
        ImageDraw.Draw(mask).ellipse((0, 0, n * 4 - 1, n * 4 - 1), fill=255)
        rnd = ic.convert('RGBA')
        rnd.putalpha(mask.resize((n, n), Image.LANCZOS))
        rnd.save(res / f'mipmap-{d}/ic_launcher_round.png')
        # icône adaptative : le cœur dans la zone sûre (cercle de 66 dp sur 108), fond uni à part
        f = round(108 * k)
        fg = Image.new('RGBA', (f, f), (0, 0, 0, 0))
        heart = fit(HEART, round(f * 0.5))
        fg.paste(heart, ((f - heart.width) // 2, (f - heart.height) // 2), heart)
        fg.save(res / f'mipmap-{d}/ic_launcher_foreground.png')
    (res / 'values/ic_launcher_background.xml').write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">' + BG_ICON + '</color>\n</resources>\n')
    # écrans de lancement : mêmes tailles que ceux du modèle Capacitor
    for p in sorted(res.glob('drawable*/splash.png')):
        w, h = Image.open(p).size
        splash(w, h, round(min(w, h) * 0.34)).save(p)

print('Icônes et écrans de lancement mis à jour.')
