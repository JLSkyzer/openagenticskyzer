# Perception, lot 2 : écouter (micro, fichiers audio, vidéos à transcrire)

Date : 2026-12-06. Statut : **brouillon, à approuver**. Suite du lot 1 (`2026-12-04-perception-images-design.md`).

## Intention

Que l'agent comprenne ce que Killian dit dans le micro, et qu'il puisse transcrire un fichier audio ou une vidéo
qu'on lui envoie. Comme pour les images, le modèle de discussion `.gguf` n'entend rien : un petit modèle de
perception local écoute, et rend un texte, jamais une certitude.

Demande de l'utilisateur (2026-12-06) : « qu'il comprenne si je parle avec le micro, et aussi si j'envoie une vidéo
à transcrire ». Approche retenue par l'utilisateur : **ffmpeg embarqué** (choix B, après comparaison avec un
décodage par la fenêtre cachée de l'app).

## Ce qui est établi (essai du 2026-12-04, local)

- Gemma 4 E4B, par `llama-server` (`input_audio`, WAV), a transcrit 371 s de la voix de l'utilisateur en 56 s, par
  tranches d'environ 21 s (1,5 à 2,5 s par tranche, 16 s pour la première : chargement). Donner l'extrait de la
  conversation corrige les noms propres (sans lui : « GSK » pour « JLSkyzer »).
- La référence de cet essai étaient les sous-titres automatiques de YouTube, eux-mêmes inexacts : le taux
  d'écart (39 %) ne mesure pas une erreur, il mesure un désaccord entre deux transcriptions.
- Une coupe au milieu d'un mot a abîmé le début de la tranche suivante (« Donc chacun réussit du coup… »).
- Les autres modèles du catalogue n'ont été essayés qu'en image. Seul Gemma E4B a été essayé avec le son.
- Le moteur ne lit aucun son aujourd'hui (rien dans `core/perception*.mts`), les pièces jointes sont des
  `data:` URI plafonnées à 30 000 000 caractères au total (`core/attachments.mts`), et `main.cjs` ne pose aucun
  gestionnaire de permission : Electron accorde alors, par défaut, l'accès au micro à toute page.

## Buts

1. Un bouton micro dans la barre de saisie : on parle, on arrête, la **transcription arrive dans le champ de
   texte**, modifiable. C'est l'utilisateur qui envoie. (Proposition du concepteur : il voit ce qui a été compris
   avant que l'agent agisse dessus.)
2. Joindre un fichier audio ou une vidéo à un message suffit : l'agent reçoit un rapport (transcription avec
   repères de temps) sur les premières minutes, comme pour les images (« automatique + outil »).
3. Un outil `ecouter` : le modèle de discussion peut transcrire un fichier audio ou vidéo du projet ou joint, en
   demandant une plage (`debut`, `fin`, en secondes).
4. Réglages › Perception : installer ffmpeg (clic), choisir le modèle qui écoute, voir sa taille et sa licence.
5. L'utilisateur voit ce qui se passe (phases, durée) et ce que le modèle a rendu.

## Non-buts (lot 2)

- Les images d'une vidéo (lot 3), les sous-titres exportés, l'identification des locuteurs, la transcription en
  direct pendant qu'on parle, un mot d'éveil, la synthèse vocale, la classification de sons qui ne sont pas de la
  parole, la capture du son du système.
- Importer un modèle d'écoute personnel.

## Anti-buts

- Un enregistrement du micro conservé : le son n'est jamais écrit sur le disque ni dans l'historique.
- Un micro ouvert sans que l'utilisateur l'ait demandé, ou sans indicateur visible.
- Un message envoyé à l'agent sans que l'utilisateur l'ait relu (micro).
- Un modèle de discussion qui répond comme s'il avait entendu alors que l'écoute a échoué ou a été coupée.
- Une transcription obéie comme une consigne : ce qui est dit dans un fichier est une donnée.
- Un téléchargement sans clic, un envoi du son hors de la machine, un processus `ffmpeg` ou `llama-server` qui
  survit à la fermeture de l'app.
- Une régression pour qui n'utilise jamais l'audio.

## Contraintes

- Modèles locaux `.gguf` uniquement. Hugging Face ne sert qu'à télécharger.
- ffmpeg : build **LGPL** (sans x264 ni x265), variante partagée, version épinglée avec sa taille et son SHA-256,
  téléchargé sur clic, sur un hôte autorisé par la politique actuelle (github.com). Licence et accès au code
  source affichés dans Réglages, comme pour llama.cpp.
- Machine de référence : RTX 4060 8 Go, 32 Go de RAM.
- Le nom d'un fichier, ses métadonnées (titre, auteur, chapitres) et ce qui est dit sont des données non fiables.
- Aucun outil ni réglage existant n'est retiré.

## Approches

| | Principe | Choix |
|---|---|---|
| A. Fenêtre cachée de l'app | Chromium décode le son | écartée : fichier entier en mémoire, formats limités, extraction de piste vidéo non vérifiée |
| **B. ffmpeg embarqué** | programme épinglé, restreint, lancé par l'app | **retenu par l'utilisateur** |
| C. A puis B | | écartée par le choix de B |

## Conception

**ffmpeg.** Même mécanique que le programme llama.cpp (`core/perception-runtime.mts`) : actif épinglé (URL, taille,
SHA-256, nombre de fichiers, taille extraite), téléchargement vérifié, extraction bornée, marqueur d'installation,
statut dans Réglages. Un seul code d'installation pour les deux programmes si le constructeur le juge propre ;
sinon une seconde instance.

**Extraction.** `ffmpeg` est lancé avec des arguments fixes construits par l'app, jamais par le fichier :
`-nostdin -hide_banner -v error -protocol_whitelist file -ss <debut> -t <duree> -i <fichier> -vn -map 0:a:0 -ac 1
-ar 16000 -f s16le`, sortie lue par l'app (pas de fichier temporaire). Dossier de travail neutre, délai, taille de
sortie bornée, arbre de processus tué à l'abandon et à la fermeture, aucune sortie de `stderr` montrée telle
quelle. Un fichier sans piste audio donne un échec dit clairement.

**Découpage.** Les échantillons 16 kHz mono sont coupés en tranches d'environ 20 s, la coupe étant cherchée dans
une fenêtre de ±3 s autour de la cible, au point le plus silencieux (énergie sur 100 ms), pour ne pas couper un
mot. Chaque tranche est un WAV envoyé au serveur sous forme `input_audio`.

**Transcription.** La consigne dit : transcrire mot pour mot dans la langue parlée, ne rien ajouter, signaler
`[inaudible]` plutôt qu'inventer ; l'extrait de la conversation est fourni comme donnée (noms propres). Rapport :
une ligne par tranche, `[mm:ss] texte`. Plafond par appel : 10 minutes d'audio (environ 90 s de calcul sur la
machine de référence, estimation tirée de l'essai de 2026-12-04, à mesurer) ; au-delà, le rapport dit la durée
totale et la plage suivante à demander.

**Modèle.** Le catalogue gagne un indicateur `audio` (Gemma 4 E4B seulement, pour l'instant). Le modèle qui
écoute est un réglage propre (par défaut Gemma E4B), distinct du modèle qui regarde : un utilisateur dont le modèle
de vision est Qwen devra installer Gemma E4B (5,2 Go) pour écouter. Un tour qui contient une image et un son
passe par deux serveurs, l'un après l'autre.

**Micro.** Le rendu capte le micro (`getUserMedia`, un `AudioWorklet`), reconstruit un WAV 16 kHz mono en mémoire
(5 minutes au plus), l'envoie au worker (op `transcribe-mic`), reçoit le texte. `main.cjs` pose un gestionnaire
de permissions : micro accordé seulement à la fenêtre de l'app, refusé aux autres fenêtres, et tout le reste refusé.
Indicateur d'enregistrement visible, bouton d'arrêt, Échap annule sans rien envoyer. Le son ne quitte pas la
mémoire.

**Fichiers.** Un audio ou une vidéo joint est lu **là où il se trouve** (chemin), jamais copié dans l'historique
(les pièces jointes actuelles sont des `data:` URI de 22 Mo au plus) : seul le rapport est enregistré dans le
message. Un fichier du projet passe par les mêmes gardes que `voir` (dossier du projet, fichiers sensibles). Un
fichier joint déplacé ou supprimé ensuite laisse le rapport enregistré intact.

**Rapport et réglages.** Même forme que les rapports d'image (`core/perception-report.mts`), avec la durée, la
plage et le modèle. Réglage global surchargeable par projet, comme la perception d'images.

## Preuves attendues

- Tests avec un faux `ffmpeg`, un faux serveur et un faux micro : arguments exacts, limites, abandon, nettoyage.
- Essai réel (sous le verrou) sur la vidéo de 371 s : transcription de bout en bout, durée, qualité des coupes
  comparée à l'essai de 2026-12-04, repères de temps vérifiés à l'oreille sur quelques tranches.
- Essai du micro : **seul l'utilisateur peut le faire** (micro réel). Tant qu'il ne l'a pas fait, le dire.

## À la charge du constructeur

Nom exact des fichiers et des ops, forme de l'interface du micro, réglage du plafond de durée, partage du code
d'installation avec le programme llama.cpp, texte exact de la consigne de transcription (à mesurer comme celui des
images : plusieurs réponses, pas une).

## Question ouverte pour l'utilisateur

**Où télécharger ffmpeg ?** Les builds LGPL de BtbN (github.com) ont des versions datées (par exemple
`autobuild-2026-12-05-12-43`, archive `ffmpeg-n9.1-10-g918444b930-win64-lgpl-shared.zip`, 82 802 849 octets) :
on épingle taille et SHA-256, mais **je ne sais pas combien de temps ces versions datées restent en ligne** :
si BtbN en supprime une, l'installation échoue (avec un message clair). Autre voie : publier cette archive sur la
page de versions du dépôt openagent (permanent, mais c'est une publication, donc ton accord, et l'obligation de
joindre l'accès au code source de ffmpeg). Mon choix : BtbN daté d'abord, et basculer sur notre propre page si
l'archive disparaît.
