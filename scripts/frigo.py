# Images du frigo de la Nutrition (Mes aliments).
#
#   python3 -I scripts/frigo.py <dossier des planches>
#
# Le dossier contient les planches reçues, nommées comme dans PLANCHES ci-dessous (fromages.png…),
# plus frigo-vide.png (le frigo ouvert et vide, fond permanent du frigo).
#
# Produit :
#   public/frigo/<aliment>-<empreinte>.webp   un fichier par aliment, fond transparent, 300 px au plus.
#                                             Pas téléchargés à l'installation : le service worker les
#                                             garde au premier affichage (comme les exercices).
#   src/nutrition/frigo/images.json           { aliment: [fichier, largeur, hauteur] }
#   src/assets/img/frigo/fond.webp            le frigo vide
#   src/assets/img/frigo/calques.webp         les bords des étagères, des bacs et des balconnets,
#                                             découpés dans le fond : posés par-dessus les aliments,
#                                             ils les font tenir sur l'étagère ou dans le bac.
#   src/nutrition/frigo/calques.json          { calque: [x, y, largeur, hauteur, position dans calques.webp] }
#
# Les planches ont en principe un vrai fond transparent. Une planche au faux damier (fond peint)
# est détourée avec rembg (modèle isnet-general-use) s'il est installé.
import hashlib, json, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else None
if not SRC or not SRC.is_dir():
    raise SystemExit('usage : python3 -I scripts/frigo.py <dossier des planches>')

PLANCHES = {
    'fromages': ['yaourt-nature', 'mozzarella', 'emmental', 'parmesan', 'feta', 'cottage-cheese-a'],
    'legumineuses': ['semoule', 'lentilles', 'haricots-rouges', 'pois-chiches', 'mais', 'wraps'],
    'petit-dejeuner': ['pain-complet', 'pain-de-mie', 'beurre', 'miel', 'cereales', 'granola'],
    'oleagineux': ['amandes', 'noix', 'noix-cajou', 'pistaches', 'noisettes', 'raisins-secs'],
    'snacks-sales': ['chips', 'popcorn', 'crackers', 'bretzels', 'tortillas', 'houmous'],
    'desserts': ['compote', 'pudding-proteine', 'mousse-proteinee', 'glace-proteinee', 'cookies-proteines', 'confiture'],
    'sauces': ['huile-olive', 'ketchup', 'mayonnaise', 'moutarde', 'sauce-piquante', 'pesto'],
    'boissons': ['eau', 'lait-brique', 'jus-orange', 'boisson-amande', 'grind-energy', 'the-glace'],
    'gourmandises': ['beurre-cacahuete', 'chocolat-noir', 'melange-noix', 'barre-proteinee', 'skyr-pot', 'galettes-riz'],
    'feculents': ['riz', 'pates', 'flocons-avoine', 'pommes-de-terre', 'patates-douces', 'quinoa'],
    'viandes-poissons': ['poulet', 'viande-hachee', 'saumon', 'cabillaud', 'dinde', 'crevettes'],
    'legumes': ['brocoli', 'tomates', 'carottes', 'poivrons', 'concombre', 'avocat'],
    'fruits': ['fraises', 'bananes', 'myrtilles', 'pommes', 'oranges', 'kiwis'],
    'laitiers': ['skyr', 'yaourt-grec', 'fromage-blanc', 'lait-bouteille', 'oeufs', 'cottage-cheese'],
    'viandes-crues': ['poulet-cru', 'saumon-cru', 'boeuf-hache-cru', 'poisson-blanc-cru', 'escalopes-crues', 'crevettes-crues'],
    # deuxième série (décembre 2026). None : produit écarté (emballage trop proche d'une marque connue,
    # à redessiner) ; la planche garde ses 6 places pour que l'ordre reste juste.
    'complements': ['whey', 'creatine', 'boisson-proteinee', 'creme-de-riz', 'vitamines', 'pre-workout'],
    'charcuterie': ['jambon-blanc', 'jambon-cru', 'saucisson', 'saucisses', 'lardons', 'pate'],
    'poissons-proteines': ['thon', 'sardines', 'saumon-fume', 'surimi', 'tofu', 'nuggets'],
    'laitiers-2': ['creme-fraiche', 'camembert', 'chevre', 'fromage-frais', 'creme-dessert', 'blancs-oeufs'],
    'gourmandises-2': ['barre-chocolat', 'biscuits-chocolat', 'petits-beurre', None, 'bonbons', None],
    'boulangerie': ['baguette', 'viennoiseries', 'brioche', 'chocolat-noisette', 'cacao', 'crepes'],
    'boissons-2': [None, None, 'cafe', 'biere', 'vin', 'sirop'],
    'legumes-2': ['laitue', 'courgettes', 'haricots-verts', 'champignons', 'epinards', 'oignons'],
    'fruits-2': ['raisin', 'poires', 'ananas', 'mangue', 'peches', 'framboises'],
    'legumes-3': ['aubergines', 'chou-fleur', 'petits-pois', 'poireaux', 'poelee-legumes', 'butternut'],
    # troisième série : les produits écartés, redessinés, et les plats
    'redessin': ['soda', 'soda-zero', 'chocolat-lait', 'madeleines', 'isotonique', 'smoothie'],
    'plats': ['boite-repas', 'pizza', 'sandwich', 'salade-composee', 'soupe', 'sushis'],
    'fast-food': ['burger', 'frites', 'lasagnes', 'quiche', 'nouilles', 'raviolis'],
    'fruits-3': ['melon', 'pasteque', 'cerises', 'citrons', 'dattes', 'abricots-secs'],
    'sauces-2': ['sauce-soja', 'vinaigrette', 'sauce-tomate', 'olives', 'lait-coco', 'sucre'],
    'laitiers-3': ['yaourt-fruits', 'kefir', 'fromage-rape', 'creme-liquide', 'mini-fromages', 'glace-baton'],
    'boulangerie-2': ['biscottes', 'pains-burger', 'gaufres', 'muffins', 'eclair', 'barre-cereales'],
}
MAX = 300        # plus grand côté d'un aliment (px)
A_MIN = 16       # alpha en dessous : bruit de l'export, mis à zéro
OUT_FOODS = ROOT / 'public/frigo'
OUT_DATA = ROOT / 'src/nutrition/frigo'
OUT_IMG = ROOT / 'src/assets/img/frigo'

# Calques découpés dans le fond (coordonnées du fond, 1199 × 1312) : bords avant des quatre étagères,
# rebords et façades des deux bacs, façades des six balconnets des portes.
CALQUES = {
    'rebord-1': (505, 369, 996, 393), 'rebord-2': (505, 517, 996, 541),
    'rebord-3': (505, 674, 996, 698), 'rebord-4': (505, 825, 996, 849),
    'bac-g-bord': (507, 855, 748, 879), 'bac-g': (507, 879, 748, 1016),
    'bac-d-bord': (759, 855, 997, 879), 'bac-d': (759, 879, 997, 1016),
    'porte-g1': (349, 300, 499, 375), 'porte-g2': (349, 550, 499, 611), 'porte-g3': (349, 800, 499, 865),
    'porte-d1': (995, 300, 1125, 375), 'porte-d2': (995, 552, 1125, 613), 'porte-d3': (995, 802, 1125, 869),
}


def sheet_rgba(path):
    a = np.array(Image.open(path).convert('RGBA'))
    al = a[..., 3]
    murky = ((al > 8) & (al < 240)).mean()
    if murky > 0.15:   # faux damier : on détoure
        try:
            from rembg import remove, new_session
        except ImportError:
            raise SystemExit(f'{path.name} : fond peint, installer rembg pour la détourer')
        out = remove(Image.open(path).convert('RGB'), session=new_session('isnet-general-use'))
        a = np.array(out.convert('RGBA'))
    a[..., 3] = np.where(a[..., 3] < A_MIN, 0, a[..., 3])
    return a


def split6(a, name):
    al = a[..., 3].astype(np.int32)
    mask = al > 60
    for it in (9, 5, 3, 1, 0):   # objets très proches : on dilate moins pour ne pas les souder
        grown = ndimage.binary_dilation(mask, iterations=it) if it else mask
        lab, n = ndimage.label(grown)
        sizes = ndimage.sum(np.ones_like(lab), lab, index=range(1, n + 1))
        order = np.argsort(sizes)[::-1]
        big = [int(i) + 1 for i in order[:6]]
        if len(big) == 6 and sizes[order[5]] > 0.15 * sizes[order[0]]:
            break
    else:
        raise SystemExit(f'{name} : impossible de séparer 6 aliments')
    cents = {l: ndimage.center_of_mass(grown, lab, l) for l in range(1, n + 1)}
    sz = {l: sizes[l - 1] for l in range(1, n + 1)}
    glab = np.zeros_like(lab)
    for l in range(1, n + 1):
        if l in big:
            glab[lab == l] = l
            continue
        # miettes, graines, gouttes : rattachées à l'aliment le plus proche… sauf une poussière isolée
        cy, cx = cents[l]
        b = min(big, key=lambda b: (cents[b][0] - cy) ** 2 + (cents[b][1] - cx) ** 2)
        ys, xs = np.where(lab == b)
        far = cy < ys.min() - 30 or cy > ys.max() + 30 or cx < xs.min() - 30 or cx > xs.max() + 30
        if far and sz[l] < 0.004 * sz[b]:
            continue
        glab[lab == l] = b
    H = a.shape[0]
    rows = sorted(big, key=lambda b: (0 if cents[b][0] < H / 2 else 1, cents[b][1]))
    parts = []
    for g in rows:
        sel = glab == g
        ys, xs = np.where(sel & (al > 0))
        y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        crop = a[y0:y1, x0:x1].copy()
        crop[..., 3] = np.where(sel[y0:y1, x0:x1], crop[..., 3], 0)
        im = Image.fromarray(crop)
        im = im.crop(im.getchannel('A').point(lambda v: 255 if v > A_MIN else 0).getbbox())
        parts.append(im)
    return parts


def save_food(im, fid):
    w, h = im.size
    k = min(1.0, MAX / max(w, h))
    if k < 1:
        im = im.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
    tmp = OUT_FOODS / f'{fid}.tmp.webp'
    im.save(tmp, 'WEBP', quality=80, method=6, alpha_quality=88)
    digest = hashlib.sha256(tmp.read_bytes()).hexdigest()[:8]
    name = f'{fid}-{digest}.webp'
    tmp.replace(OUT_FOODS / name)
    return [name, im.size[0], im.size[1]]


OUT_FOODS.mkdir(parents=True, exist_ok=True)
OUT_DATA.mkdir(parents=True, exist_ok=True)
OUT_IMG.mkdir(parents=True, exist_ok=True)
for old in OUT_FOODS.glob('*.webp'):
    old.unlink()
index = {}
for planche, ids in PLANCHES.items():
    p = SRC / f'{planche}.png'
    if not p.exists():
        raise SystemExit(f'planche manquante : {p.name}')
    for fid, im in zip(ids, split6(sheet_rgba(p), planche)):
        if fid:
            index[fid] = save_food(im, fid)
    print(f'{planche} : {", ".join(i or "—" for i in ids)}')
(OUT_DATA / 'images.json').write_text(json.dumps(index, ensure_ascii=False, separators=(',', ':')) + '\n')

# Le fond, et les calques côte à côte dans une seule image (un seul téléchargement)
fond = Image.open(SRC / 'frigo-vide.png').convert('RGB')
if fond.size != (1199, 1312):
    raise SystemExit(f'frigo-vide.png : {fond.size}, 1199 × 1312 attendu (les emplacements en dépendent)')
fond.save(OUT_IMG / 'fond.webp', 'WEBP', quality=82, method=6)
crops = {k: fond.crop(r) for k, r in CALQUES.items()}
W = sum(c.size[0] for c in crops.values()) + 2 * len(crops)
Hc = max(c.size[1] for c in crops.values())
sprite = Image.new('RGB', (W, Hc), (0, 0, 0))
pos, x = {}, 0
for k, c in crops.items():
    sprite.paste(c, (x, 0))
    r = CALQUES[k]
    pos[k] = [r[0], r[1], r[2] - r[0], r[3] - r[1], x]
    x += c.size[0] + 2
sprite.save(OUT_IMG / 'calques.webp', 'WEBP', quality=84, method=6)
(OUT_DATA / 'calques.json').write_text(json.dumps({'w': W, 'h': Hc, 'c': pos}, separators=(',', ':')) + '\n')

kb = sum((OUT_FOODS / v[0]).stat().st_size for v in index.values()) / 1024
print(f'{len(index)} aliments, {kb:.0f} Ko ; fond {(OUT_IMG / "fond.webp").stat().st_size / 1024:.0f} Ko ; '
      f'calques {(OUT_IMG / "calques.webp").stat().st_size / 1024:.0f} Ko')
