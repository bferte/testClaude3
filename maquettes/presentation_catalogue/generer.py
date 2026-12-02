"""Génère la maquette « présentation client » à partir de catalogues audio au format ECHO.

Seules les données des fichiers ECHO fournis sont injectées dans la page :
  - enregistrement 00 : nom et date du catalogue
  - enregistrement 03 : noms des marques
  - enregistrement 20 : modèles d'aides auditives (positions de config/formats/echo_audition.yaml)
  - enregistrement 81 : déclinaisons (coloris) de chaque modèle
  - enregistrement 8  : accessoires associés à chaque modèle

Usage :
  python maquettes/presentation_catalogue/generer.py CATALOGUE.csv [CATALOGUE2.csv ...]
      [--sortie maquettes/audio-presentation-catalogue.html] [--artefact] [--date 2026-12-02]
      [--defaut "CODE DISTRIBUTEUR|CODE MODELE" ...]
"""
import argparse
import datetime
import json
from pathlib import Path

ICI = Path(__file__).resolve().parent

# Positions de l'enregistrement 20 (voir config/formats/echo_audition.yaml)
F20 = {
    'fab': 1, 'distrib': 3, 'nom': 5, 'code_produit': 6, 'code': 8, 'alt': 9, 'type': 10, 'marque': 11,
    'bt': 19, 'canaux': 20, 'alim': 21, 'sortie': 22, 'gain': 23, 'cv': 24, 'cf': 25,
    'configs': 36, 'pile': 40, 'debut': 42, 'fin': 43, 'classe': 44,
    'garantie': 53, 'ess': 54, 'depot': 56, 'depotJ': 57, 'doc': 58,
}
FONCTIONS = [  # (clé, position, libellé affiché = nom du champ catalogue)
    ('larsen', 26, 'Anti-larsen'),
    ('acouph', 27, "Réducteur d'acouphène"),
    ('bobine', 28, 'Bobine T'),
    ('synchro', 29, 'Synchronisation binaurale'),
    ('direct', 30, 'Directivité microphonique'),
    ('sonie', 31, 'Apprentissage de sonie'),
    ('reverb', 32, 'Réducteur de réverbération'),
    ('vent', 33, 'Réducteur de bruit du vent'),
    ('env', 34, "Gestion de l'environnement"),
    ('hf', 35, 'Bande passante élargie >= 6000 Hz'),
]


def champ(ligne, i):
    return ligne[i].strip() if i < len(ligne) else ''


def date_fr(s):
    """'12/10/2026 00:00:00' -> '12/10/2026' ; '' -> ''."""
    return s.split(' ')[0] if s else ''


def en_date(s):
    if not s:
        return None
    j, m, a = date_fr(s).split('/')
    return datetime.date(int(a), int(m), int(j))


def lire(fichiers, date_ref):
    catalogues, marques, modeles = [], {}, {}
    coloris, accessoires = {}, {}
    for f in fichiers:
        with open(f, encoding='utf-8') as fh:
            lignes = [l.rstrip('\r\n').split(';') for l in fh if l.strip()]
        for l in lignes:
            t = l[0]
            if t == '00':
                d = champ(l, 3)
                catalogues.append({'nom': champ(l, 4), 'date': f'{d[6:8]}/{d[4:6]}/{d[0:4]}' if len(d) == 8 else d})
            elif t == '03':
                marques[champ(l, 1)] = champ(l, 2)
            elif t == '81':  # 1 fabricant, 2 distributeur, 3 code modèle, 5 nom de la couleur
                coloris.setdefault((champ(l, 2), champ(l, 3)), []).append(champ(l, 5))
            elif t == '8':   # 2 distributeur, 3 code modèle, 8 nom de l'accessoire
                accessoires.setdefault((champ(l, 2), champ(l, 3)), []).append(champ(l, 8))
            elif t == '20':
                fin = en_date(champ(l, F20['fin']))
                if fin and fin < date_ref:
                    continue  # modèle sorti du catalogue à la date de référence
                m = {k: champ(l, i) for k, i in F20.items()}
                m['debut'], m['fin'] = date_fr(m['debut']), date_fr(m['fin'])
                m['b'] = {k: champ(l, i) for k, i, _ in FONCTIONS}
                m['b']['bt'] = m.pop('bt')
                m['id'] = f"{m['distrib']}|{m['code']}"
                modeles[m['id']] = m
    for m in modeles.values():
        cle = (m['distrib'], m['code'])
        m['coloris'] = sorted(set(c for c in coloris.get(cle, []) if c))
        m['acc'] = sorted(set(a for a in accessoires.get(cle, []) if a))
        m['ean'] = m.pop('alt')  # « Code alternatif » : affiché tel quel
    return catalogues, marques, list(modeles.values())


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('catalogues', nargs='+')
    ap.add_argument('--sortie', default=str(ICI.parent / 'audio-presentation-catalogue.html'))
    ap.add_argument('--artefact', action='store_true', help='version à publier en artefact (sans squelette HTML, impression en aperçu)')
    ap.add_argument('--date', default=datetime.date.today().isoformat(), help='date de référence pour la validité des modèles')
    ap.add_argument('--defaut', action='append', default=[], help='"CODE DISTRIBUTEUR|CODE MODELE" présélectionnés (2 ou 3)')
    a = ap.parse_args()

    date_ref = datetime.date.fromisoformat(a.date)
    catalogues, marques, modeles = lire(a.catalogues, date_ref)
    modeles.sort(key=lambda m: (marques.get(m['marque'], m['marque']), m['type'], m['nom']))
    ids = [m['id'] for m in modeles]
    defauts = [d for d in a.defaut if d in ids] or ids[:3]
    manquants = [d for d in a.defaut if d not in ids]
    if manquants:
        print('Modèles par défaut introuvables :', manquants)

    data = {
        'catalogues': catalogues, 'marques': marques, 'modeles': modeles, 'defauts': defauts[:3],
        'fonctions': [[k, lib] for k, _, lib in FONCTIONS],
        'typesPresents': sorted({m['type'] for m in modeles if m['type']}),
        'dateRef': date_ref.strftime('%d/%m/%Y'),
    }
    html = (ICI / 'template.html').read_text(encoding='utf-8')
    html = html.replace('/*__DATA__*/', json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    html = html.replace('/*__ARTEFACT__*/', 'true' if a.artefact else 'false')
    html = html.replace('/*__QR__*/', (ICI / 'qrcode.js').read_text(encoding='utf-8'))
    if a.artefact:
        debut = html.index('<title>')
        html = html[debut:].replace('</style>\n</head>\n<body>\n', '</style>\n').replace('</script>\n</body>\n</html>\n', '</script>\n')
        html = html.replace('<title>AS3.2 Audio – Présentation client (catalogue)</title>', '<title>Présentation Catalogue Audio</title>')
    Path(a.sortie).write_text(html, encoding='utf-8')
    print(f'{len(modeles)} modèles, {len(catalogues)} catalogue(s) -> {a.sortie} ({len(html)//1024} Ko)')


if __name__ == '__main__':
    main()
