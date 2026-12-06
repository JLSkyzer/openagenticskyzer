# `voir` : regarder une zone d'une image

Date : 2026-12-06. Conception approuvée par l'utilisateur (« Oui », approche A).

## Pourquoi

Le modèle de perception réduit l'image avant de la lire : sur une capture d'écran entière, les petits détails se perdent (essai du lot images : le bouton dupliqué n'a pas été vu, Qwen l'avait vu sur une image zoomée).

## Approches

- **A, choisie** : `voir` reçoit une zone nommée ; l'app découpe l'image avant de l'envoyer. Simple, utilisable par un petit modèle. Contrepartie : le modèle de discussion doit penser à zoomer.
- B, découpage automatique en quarts : environ cinq fois plus lent, remplit le contexte.
- C, rectangle libre en pourcentages : un petit modèle qui n'a pas vu l'image vise mal.

## Comportement

- Paramètre `zone` de `voir` : `entiere` (défaut, aussi quand il est absent), `haut-gauche`, `haut-droite`, `bas-gauche`, `bas-droite`, `centre`, `haut`, `bas`, `gauche`, `droite`.
- Quarts et moitiés prennent 55 % du côté coupé, pour qu'un élément sur la frontière reste entier ; `centre` prend la moitié centrale de chaque côté.
- Le découpage se fait dans la fenêtre cachée et isolée qui convertit déjà le WebP (`image-convert.cjs`), pour PNG, JPEG et WebP (un GIF est refusé : les dimensions de ses images ne tiennent pas dans son seul en-tête). Les dimensions annoncées par l'en-tête sont vérifiées avant tout décodage (8192 px par côté au plus). Le résultat est un PNG, ou un JPEG s'il dépasse 10 Mio. Pas d'agrandissement.
- Le rapport enregistré porte la zone ; son bloc transmis au modèle de discussion la nomme.
- Pour une grande image PNG (ou WebP convertie en PNG) regardée entière (plus de 1600 px sur un côté), le bloc transmis ajoute qu'on peut redemander une zone avec `voir`.
- Un découpage qui échoue donne un rapport « échec » avec sa raison ; jamais l'image entière à la place, sans le dire.

## Hors périmètre

Découpage automatique, rectangle libre, réglage utilisateur.

## Preuve

Tests avec un faux serveur de vision et une fausse fenêtre. L'utilité réelle (bouton dupliqué) se mesure ensuite avec un vrai modèle, après avoir prévenu l'utilisateur.
