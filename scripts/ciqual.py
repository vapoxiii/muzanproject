#!/usr/bin/env python3
"""Construit le catalogue d'aliments de Grind depuis la table Ciqual officielle de l'Anses.

    python3 scripts/ciqual.py "Table Ciqual 2020_FR_2020 07 07.xls"          # → public/data/ciqual.json
    python3 scripts/ciqual.py fichier.xlsx --version 2025 --out public/data/ciqual.json
    python3 scripts/ciqual.py --self-test                                     # les contrôles de la conversion

Le fichier vient de la page Téléchargement du site Ciqual de l'Anses (https://ciqual.anses.fr/, table en
français, format Excel), publiée sous Licence Ouverte : réutilisable sans altérer les données ni leur sens, en
citant la source et la version. Lire un .xls demande xlrd, un .xlsx openpyxl (pip install xlrd openpyxl) ; un
.csv (séparateur ; ou ,) se lit sans rien.

Pour chaque aliment, l'app garde : code Ciqual, nom, sous-groupe, énergie (kcal, règlement UE 1169/2011),
protéines (facteur de Jones), glucides et lipides, pour 100 g. Les aliments infantiles sont laissés de côté.
Dans la table, « - » veut dire « pas de donnée » (null), « traces » et « < x » une quantité négligeable (0).
Les valeurs sont arrondies (kcal à l'unité, le reste au dixième) ; un aliment sans énergie dans la table est
laissé de côté (l'app ne la recalcule pas).
"""
import csv
import json
import os
import re
import sys
import unicodedata

SOURCE = "Anses, table de composition nutritionnelle des aliments Ciqual"
LICENCE = "Licence Ouverte / Open Licence (Etalab)"
URL = "https://ciqual.anses.fr/"
SORTIE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "data", "ciqual.json")


def plat(s):
    """Sans accents ni majuscules, espaces simples."""
    s = unicodedata.normalize("NFD", str(s or "")).encode("ascii", "ignore").decode("ascii")
    return re.sub(r"\s+", " ", s).strip().lower()


# Les colonnes utiles, reconnues par leur en-tête (les intitulés changent un peu d'une version à l'autre)
COLONNES = {
    "code": [r"^alim_code$"],
    "nom": [r"^alim_nom_fr$", r"^alim_nom$"],
    "grp": [r"^alim_ssgrp_nom_fr$", r"^alim_grp_nom_fr$"],
    "grp_haut": [r"^alim_grp_nom_fr$"],
    "kcal": [r"^energie.*1169.*kcal", r"^energie.*kcal"],
    "p": [r"^proteines.*jones", r"^proteines"],
    "g": [r"^glucides"],
    "l": [r"^lipides"],
}


def colonnes(entetes):
    """{clé: index} d'après les en-têtes ; lève une erreur si une colonne indispensable manque."""
    plats = [plat(h) for h in entetes]
    trouve = {}
    for cle, motifs in COLONNES.items():
        for m in motifs:
            idx = next((i for i, h in enumerate(plats) if re.search(m, h)), None)
            if idx is not None:
                trouve[cle] = idx
                break
    manque = [c for c in ("code", "nom", "kcal", "p", "g", "l") if c not in trouve]
    if manque:
        raise ValueError("colonnes introuvables : " + ", ".join(manque))
    return trouve


def valeur(x):
    """Une teneur de la table : nombre (virgule française), « - » → None, « traces » ou « < x » → 0."""
    if x is None:
        return None
    if isinstance(x, (int, float)):
        return float(x)
    s = str(x).strip().replace("\u00a0", " ")
    if s in ("", "-", "–", "—", "nd", "NA"):
        return None
    if s.lower().startswith("traces") or s.startswith("<"):
        return 0.0
    s = s.replace(",", ".").replace(" ", "")
    try:
        return float(s)
    except ValueError:
        return None


def arrondi(x, n=1):
    if x is None:
        return None
    r = round(x, n)
    return int(r) if r == int(r) else r


def convertir(lignes, version, date=""):
    """lignes : la table, en-têtes compris. Rend (catalogue, bilan)."""
    it = iter(lignes)
    entetes = next(it)
    col = colonnes(entetes)
    groupes, gi = [], {}
    aliments, bilan = [], {"lues": 0, "gardees": 0, "sans_energie": 0, "infantiles": 0, "doublons": 0}
    vus = set()
    for r in it:
        if not r or all(c in (None, "") for c in r):
            continue
        bilan["lues"] += 1
        get = lambda k: r[col[k]] if k in col and col[k] < len(r) else None
        haut = plat(get("grp_haut") or "")
        if "infantile" in haut:
            bilan["infantiles"] += 1
            continue
        code = get("code")
        try:
            code = int(float(str(code).strip()))
        except (TypeError, ValueError):
            continue
        nom = re.sub(r"\s+", " ", str(get("nom") or "")).strip()
        if not nom:
            continue
        if code in vus:
            bilan["doublons"] += 1
            continue
        k = valeur(get("kcal"))
        if k is None:
            bilan["sans_energie"] += 1
            continue
        g_nom = re.sub(r"\s+", " ", str(get("grp") or "")).strip()
        if g_nom not in gi:
            gi[g_nom] = len(groupes)
            groupes.append(g_nom)
        vus.add(code)
        aliments.append([code, nom, gi[g_nom], arrondi(k, 0), arrondi(valeur(get("p"))), arrondi(valeur(get("g"))), arrondi(valeur(get("l")))])
    aliments.sort(key=lambda a: (plat(a[1]), a[0]))
    bilan["gardees"] = len(aliments)
    cat = {"source": SOURCE, "version": str(version or ""), "date": str(date or ""), "licence": LICENCE, "url": URL, "groupes": groupes, "aliments": aliments}
    return cat, bilan


def lire(chemin):
    ext = os.path.splitext(chemin)[1].lower()
    if ext == ".xls":
        import xlrd  # pip install xlrd
        feuille = xlrd.open_workbook(chemin).sheet_by_index(0)
        return [feuille.row_values(i) for i in range(feuille.nrows)]
    if ext == ".xlsx":
        import openpyxl  # pip install openpyxl
        feuille = openpyxl.load_workbook(chemin, read_only=True, data_only=True).worksheets[0]
        return [list(r) for r in feuille.iter_rows(values_only=True)]
    if ext in (".csv", ".txt"):
        with open(chemin, newline="", encoding="utf-8-sig") as f:
            debut = f.read(4096)
            f.seek(0)
            sep = ";" if debut.count(";") > debut.count(",") else ","
            return list(csv.reader(f, delimiter=sep))
    raise ValueError("format non pris en charge : " + ext + " (.xls, .xlsx ou .csv)")


def version_de(chemin):
    m = re.search(r"(20\d\d)", os.path.basename(chemin))
    return m.group(1) if m else ""


def date_de(chemin):
    """La date de publication écrite dans le nom du fichier (« …_FR_2025_11_03.xlsx » → 2025-11-03)."""
    m = re.search(r"(20\d\d)[ _-](\d\d)[ _-](\d\d)(?!.*20\d\d[ _-]\d\d[ _-]\d\d)", os.path.basename(chemin))
    return "-".join(m.groups()) if m else ""


def auto_controle():
    assert valeur("12,5") == 12.5 and valeur("-") is None and valeur("traces") == 0.0 and valeur("< 0,5") == 0.0
    assert valeur(" 3 ") == 3.0 and valeur(7) == 7.0 and valeur("") is None and valeur("abc") is None
    assert arrondi(129.6, 0) == 130 and arrondi(2.66) == 2.7 and arrondi(None) is None and arrondi(4.0) == 4
    entetes = ["alim_grp_code", "alim_grp_nom_fr", "alim_ssgrp_nom_fr", "alim_code", "alim_nom_fr",
               "Energie, Règlement UE N° 1169/2011 (kJ/100 g)", "Energie, Règlement UE N° 1169/2011 (kcal/100 g)",
               "Protéines, N x facteur de Jones (g/100 g)", "Protéines, N x 6.25 (g/100 g)", "Glucides (g/100 g)", "Lipides (g/100 g)"]
    col = colonnes(entetes)
    assert col["kcal"] == 6 and col["p"] == 7 and col["g"] == 9 and col["l"] == 10 and col["grp"] == 2, col
    lignes = [entetes,
              ["03", "produits céréaliers", "pâtes, riz et céréales", "9100", "Riz  blanc, cuit ", "544", "130", "2,66", "2,8", "28,6", "0,3"],
              ["11", "aliments infantiles", "petits pots", "13000", "Petit pot légumes", "200", "48", "1", "1", "8", "1"],
              ["04", "viandes, œufs, poissons", "poissons crus", "26037", "Saumon, cru", "-", "-", "20", "20", "0", "13"],
              ["04", "viandes, œufs, poissons", "poissons crus", "26038", "Thon, cru", "", "108", "24", "24", "traces", "< 0,5"],
              ["03", "produits céréaliers", "pâtes, riz et céréales", "9100", "Riz blanc, cuit (doublon)", "544", "130", "2", "2", "28", "0"]]
    cat, bilan = convertir(lignes, "2020")
    assert bilan == {"lues": 5, "gardees": 2, "sans_energie": 1, "infantiles": 1, "doublons": 1}, bilan
    assert cat["groupes"] == ["pâtes, riz et céréales", "poissons crus"], cat["groupes"]
    assert cat["aliments"] == [[9100, "Riz blanc, cuit", 0, 130, 2.7, 28.6, 0.3], [26038, "Thon, cru", 1, 108, 24, 0, 0]], cat["aliments"]
    assert cat["version"] == "2020" and cat["licence"].startswith("Licence Ouverte")
    try:
        colonnes(["alim_code", "alim_nom_fr"])
        raise AssertionError("colonnes manquantes non signalées")
    except ValueError:
        pass
    assert version_de("Table Ciqual 2020_FR_2020 07 07.xls") == "2020"
    assert date_de("Table Ciqual 2020_FR_2020 07 07.xls") == "2020-07-07"
    assert date_de("Table_Ciqual_2025_FR_2025_11_03.xlsx") == "2025-11-03" and date_de("ciqual.xlsx") == ""
    print("ciqual.py : contrôles OK")


def main(argv):
    if "--self-test" in argv:
        auto_controle()
        return 0
    args = [a for a in argv if not a.startswith("--")]
    opts = {a.split("=")[0]: a.split("=", 1)[1] for a in argv if a.startswith("--") and "=" in a}
    for i, a in enumerate(argv):
        if a in ("--version", "--out", "--date") and i + 1 < len(argv):
            opts[a] = argv[i + 1]
            if argv[i + 1] in args:
                args.remove(argv[i + 1])
    if not args:
        print(__doc__)
        return 2
    chemin = args[0]
    cat, bilan = convertir(lire(chemin), opts.get("--version") or version_de(chemin), opts.get("--date") or date_de(chemin))
    sortie = os.path.abspath(opts.get("--out") or SORTIE)
    os.makedirs(os.path.dirname(sortie), exist_ok=True)
    with open(sortie, "w", encoding="utf-8") as f:
        json.dump(cat, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    print(f"{bilan['gardees']} aliments gardés sur {bilan['lues']} lus "
          f"({bilan['infantiles']} infantiles, {bilan['sans_energie']} sans énergie, {bilan['doublons']} doublons) "
          f"· {len(cat['groupes'])} sous-groupes · Ciqual {cat['version'] or '?'} du {cat['date'] or '?'} → {sortie} ({os.path.getsize(sortie) // 1024} Ko)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
