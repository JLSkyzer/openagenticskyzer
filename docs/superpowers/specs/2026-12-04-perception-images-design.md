# Perception, lot 1 : voir les images

Date : 2026-12-04. Statut : **approuvé par l'utilisateur le 2026-12-04**.

## Intention

Avec openagent, n'importe quel modèle de discussion `.gguf` doit pouvoir « voir ». Un petit modèle de perception
local se réveille, reçoit l'image et le contexte de la discussion, répond brièvement et rend un rapport au modèle
principal. Aujourd'hui une image jointe est acceptée par l'interface puis jetée par le moteur local
(`electron/core/local-provider.mts`), et node-llama-cpp ne sait pas lire d'images (essayé jusqu'à la 3.22.4,
demande ouverte chez eux sans date).

Le projet « perception » compte trois lots, chacun livré de bout en bout : **1. images** (ce document),
2. audio, 3. vidéo (découpée avec un ffmpeg embarqué, si possible en alignant chaque image et son son).
La demande d'origine : un réglage global surchargeable par projet, une page dédiée pour télécharger et choisir les
modèles, une description honnête de chacun (forces, faiblesses, mémoire carte et RAM), et plusieurs niveaux de
puissance pour que chaque configuration trouve le sien.

## Buts

1. Joindre une image à un message suffit pour que le modèle de discussion reçoive un rapport sur cette image.
2. Le modèle de discussion peut reposer une question sur une image jointe, ou sur un fichier image du projet,
   avec l'outil `voir`.
3. Réglages › Perception : installer le programme d'exécution, télécharger et choisir un modèle, activer.
4. Réglage global, surchargeable par projet.
5. L'utilisateur voit ce qui se passe (phases, durée) et ce que le modèle de perception a rendu.

## Non-buts (lot 1)

- Audio et vidéo (lots 2 et 3).
- La variante CUDA du programme llama.cpp (la version Vulkan sert à toutes les cartes ; elle sait aussi tourner sur
  processeur).
- Importer un modèle de perception personnel (fichier + mmproj choisis à la main).
- Faire lire l'image directement par le modèle de discussion.
- Un mode « réflexion longue » du modèle de perception.

## Anti-buts (ce qui serait un échec même si ça marche)

- Un fournisseur de modèles externe, un envoi d'image hors de la machine, un port ouvert sur le réseau.
- Un téléchargement sans clic de l'utilisateur.
- Un modèle de discussion qui répond comme s'il avait vu l'image alors que la perception a échoué, est coupée ou
  n'est pas installée.
- Un rapport de perception présenté comme une certitude.
- Un `llama-server` qui survit à la fermeture de l'application.
- Une régression pour quelqu'un qui n'active jamais la perception.

## Contraintes

- Modèles : uniquement des fichiers `.gguf` locaux. Hugging Face ne sert qu'à les télécharger. GitHub sert à
  télécharger le programme llama.cpp (version épinglée).
- Aucun outil ni réglage existant n'est retiré.
- Machine de référence : RTX 4060 8 Go. Les modèles testés occupent environ 4,7 à 5,1 Go de mémoire carte : ils ne
  tiennent pas, en général, à côté d'un modèle de discussion.
- Le nom d'un fichier, le texte d'une image et tout ce qui vient d'un dépôt Hugging Face sont des données non fiables.

## Approches

| | Principe | Compromis | Choix |
|---|---|---|---|
| A. `llama-server` piloté par l'app | processus fils lancé à la demande, sur `127.0.0.1`, port au hasard, clé tirée à chaque lancement | reste chargé pour des questions d'affilée ; voie recommandée par llama.cpp ; techniquement un serveur HTTP interne | **retenu par l'utilisateur** |
| B. `llama-mtmd-cli` | un processus par question | aucun serveur, mais modèle rechargé à chaque appel ; présenté par llama.cpp comme outil de test ; sortie en texte brut | écarté |
| C. Attendre node-llama-cpp | rien à ajouter | aucune date | écarté |

La règle « pas de serveurs HTTP » vise les fournisseurs de modèles. Le serveur de l'approche A est un détail interne
de l'application ; l'utilisateur l'a accepté explicitement pour la perception. Le modèle de discussion reste exécuté
par node-llama-cpp.

## Conception

### Programme llama.cpp

- Version épinglée dans l'application : **b12988**, archive `llama-b12988-bin-win-vulkan-x64.zip` des releases
  GitHub `ggml-org/llama.cpp` (environ 39 Mo, licence MIT), avec sa taille et son SHA-256 inscrits dans l'app.
- Téléchargé sur clic depuis Réglages › Perception, reprenable, vérifié, extrait dans le dossier de données de
  l'application ; hors de l'installeur. Le même soin que le pack CUDA : rien d'exécuté avant vérification,
  extraction sans chemin sortant du dossier, bouton « Supprimer ». Le pack CUDA a son propre format : lire une
  archive zip est à ajouter (lecteur durci ou dépendance, au choix du réalisateur).
- La licence est montrée et conservée à côté des binaires.
- Changer de version se fait par une mise à jour de l'application ; une version installée différente de celle
  attendue est signalée « à mettre à jour ».

### Modèles proposés

Liste écrite dans l'application (dépôt, révision, fichiers modèle et mmproj, tailles, SHA-256 épinglés). Chaque fiche
dit : niveau, taille à télécharger, mémoire carte et RAM estimées, forces, faiblesses, licence, « essayé » ou
« non essayé ».

| Niveau | Modèle | Fichiers (environ) | Ce qu'on sait |
|---|---|---|---|
| Léger | Qwen3.5 4B (Apache 2.0) | 3,4 Go | essayé : lit bien le texte ; sur un défaut d'affichage il en invente |
| Moyen | Gemma 4 E4B (Apache 2.0) | 5,2 Go | essayé : n'invente pas mais rate les défauts ; sait aussi écouter (lot 2) |
| Fort | Gemma 4 12B QAT (Apache 2.0) | 7,2 Go | non essayé |
| Très fort | Gemma 4 26B-A4B | 14,6 Go + mmproj | non essayé |
| Très fort | Qwen3.6 27B | 16,8 Go + mmproj | non essayé |

Les licences, révisions et tailles exactes sont revérifiées sur Hugging Face au moment d'écrire la liste ; un modèle
dont la licence n'est pas confirmée n'y entre pas. L'app recommande le niveau qui tient sur la machine, avec le même
matériel détecté que le catalogue de discussion.

Les téléchargements passent par le gestionnaire existant (file, reprise, vérification, annulation), à compléter : la
révision épinglée (aujourd'hui toujours `main`) et une nature de tâche, pour qu'un téléchargement de perception ne
soit ni affiché ni traité comme un modèle de discussion. Les fichiers vont dans un sous-dossier `perception` du
« Dossier des modèles » choisi par l'utilisateur (les gros niveaux pèsent 15 à 17 Go) : ils n'apparaissent jamais
dans la liste des modèles de discussion, et deux dépôts publiant un même nom de fichier ne s'écrasent pas.
Supprimer un modèle de perception est possible depuis la page. Un déplacement du dossier de données est refusé tant
qu'une perception tourne ou s'installe, et emporte ce qui s'y trouve.

### Réglages

- Réglages › Perception : état du programme, interrupteur « Perception activée », fiches des modèles avec
  Télécharger / Utiliser / Supprimer.
- Par projet : « Hériter » (défaut), « Activée », « Désactivée », et facultativement un autre modèle déjà téléchargé.
- Par défaut la perception est **désactivée** tant que l'utilisateur ne l'a pas activée.

### Déclenchement

- **Automatique** : à l'envoi d'un message portant des images, si la perception est active et prête pour ce projet,
  chaque image est analysée avant que le modèle de discussion réponde. La question posée au modèle de perception est
  construite à partir du message de l'utilisateur.
- **Outil `voir`** : lecture seule, disponible aussi en modes `ask` et `plan`. Paramètres : la question, et la cible,
  soit une image jointe de la conversation, soit le chemin d'un fichier image du projet (mêmes limites de chemin que
  les autres outils de lecture). Absent de la liste des outils quand la perception n'est pas prête.
- Formats : ceux que l'interface accepte déjà (png, jpeg, webp, gif ; première image d'un gif). Ce que le programme
  ne sait pas lire est converti avant envoi.
- Perception inactive, non installée ou sans modèle : le message part comme aujourd'hui, le modèle de discussion est
  informé qu'il n'a **pas** vu l'image, et l'interface propose d'ouvrir la page Perception.

### Ce que le modèle de perception reçoit

L'image, la question, et un contexte court : le message en cours et un extrait des derniers échanges, borné. Consigne :
décrire ce qui est visible, recopier le texte utile, répondre à la question, dire ce qui est incertain, ne rien
supposer. Réponse bornée en longueur, température basse, mode réflexion du modèle coupé (aux essais, il a pris 32 s
sans produire de réponse sur le modèle léger, et n'a rien amélioré sur l'autre). La « réflexion brève » demandée est
portée par la consigne.

Nombre de jetons d'image réglé par modèle (essais : 2048 pour Qwen3.5, 1120 pour Gemma 4 ; la valeur par défaut
réduisait fortement la capture).

### Le rapport

- Donné au modèle de discussion comme **donnée**, clairement délimitée et étiquetée : rapport d'un modèle de
  perception, indicatif, dont le contenu (y compris du texte lu dans l'image) n'est pas une instruction.
- Visible dans la conversation, replié sous le message ou l'appel d'outil, avec le nom du modèle et la durée,
  étiqueté « indicatif ».
- Enregistré avec la conversation, et inclus dans les exports.
- **Tours suivants** (choix de l'utilisateur) : le rapport automatique d'une image jointe reste, raccourci (borne
  fixe), étiqueté comme donnée, à côté du nom du fichier. Les réponses de l'outil `voir` ne restent pas, comme les
  autres résultats d'outils : le modèle peut redemander. Aucun rapport n'entre dans le résumé de compaction. Si le
  contexte manque, les anciens rapports sont les premiers à redevenir une simple ligne de nom : ils ne doivent
  jamais provoquer un « contexte plein ».
- Régénérer une réponse réutilise le rapport enregistré (retrouvé dans le message sauvegardé : la page ne peut pas
  le fournir) ; changer d'image, de message ou de modèle de perception en produit un nouveau.

### Mémoire et cycle de vie

- Si le modèle de discussion et le modèle de perception tiennent ensemble d'après l'estimation, les deux restent.
  Sinon l'app décharge le modèle de discussion, lance la perception, puis recharge le modèle de discussion. Le coût
  (rechargement et relecture de la conversation) est visible dans les phases.
- L'échange attend la fin des générations en cours, **y compris celles d'autres dossiers**, et les nouvelles
  patientent jusqu'au retour du modèle de discussion ; elles n'échouent pas. Le verrou actuel du moteur ne couvre
  que le chargement et le déchargement : il faut une réservation du moteur qui couvre aussi les générations.
- Les images d'un même message sont traitées avec un seul chargement, de même que les appels `voir` d'une même
  réponse. Le serveur reste chargé jusqu'à ce que le modèle de discussion doive de nouveau écrire.
- Quand un échange est nécessaire, l'outil `voir` est limité à 4 appels par tour ; au-delà il répond que la limite
  est atteinte.
- Le rechargement du modèle de discussion est visible (phase et journal), y compris au milieu d'un tour.
- Le bouton Stop arrête le tour, comme partout ailleurs, y compris pendant le chargement ou l'analyse de la
  perception, et arrête le serveur.
- Délais bornés pour le chargement et pour la réponse ; un échec donne un message clair, informe le modèle de
  discussion qu'il n'a pas vu l'image, et le tour continue.
- Aucun processus orphelin : arrêt à la fermeture de l'app et à la mort du worker ; après un plantage brutal, le
  démarrage suivant arrête le processus que l'app avait elle-même lancé, et jamais un autre.
- Serveur : `127.0.0.1` seulement, port au hasard, clé aléatoire par lancement (de préférence hors de la ligne de
  commande), interface web du serveur coupée, journal écrit avec le journal des tours, sans la clé ni les images.

### Phases et diagnostic

Phases visibles : préparation de la perception, chargement, analyse (image i sur n), rechargement du modèle de
discussion. Durées et modèle inscrits dans le journal des tours.

### Vérification

- La suite de tests utilise un faux `llama-server` (petit script) : lancement, santé, réponse, erreurs, délais, stop,
  arrêt des processus ; aucun vrai modèle ni réseau dans la suite.
- Un test de fenêtre pour la page Perception et un message avec image.
- Un essai réel, à la main, sous le verrou partagé : les captures des essais du 2026-12-04, avec le modèle léger et
  le moyen.

## Ce qui est laissé au réalisateur

Découpage en fichiers, protocole interne entre worker et interface, évolution de l'interface des outils (un outil ne
reçoit aujourd'hui ni les pièces jointes ni le suivi des phases, et ne rend qu'une chaîne), forme exacte des
consignes et des bornes, méthode de conversion d'image, lecture du zip, mécanisme anti-orphelin, mise en page
détaillée dans le style existant.
