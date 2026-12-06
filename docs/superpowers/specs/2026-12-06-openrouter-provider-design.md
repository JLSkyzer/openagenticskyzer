# Fournisseur OpenRouter (modèles en ligne, clé de l'utilisateur)

Date : 2026-12-06. Statut : **court, validé par délégation** (« je te laisse faire »). Les choix marqués *(mon choix)* sont ceux du concepteur.

## Intention

Poursuivre le travail quand le quota de Claude est épuisé, sans quitter l'app : un second fournisseur en ligne, OpenRouter, avec la propre clé de l'utilisateur. Suite prévue : Google AI Studio, puis l'ordre de repli entre fournisseurs (global et par projet). Ce document ne couvre que OpenRouter ; le repli est un lot suivant.

## Établi (observation du 2026-12-06)

- `GET https://openrouter.ai/api/v1/models` (public, sans clé) liste les modèles. `openrouter/free` y figure : routeur de modèles gratuits, prix 0, contexte 200 000, entrée texte et image, paramètres `tools`, `tool_choice`, `structured_outputs`. 12 modèles en `:free` à cette date. La page de documentation n'a pas été lue en entier.
- Le routeur choisit un modèle gratuit au hasard à chaque requête : la qualité et la gestion des outils peuvent varier d'un appel à l'autre.

## Buts

1. Réglages › Modèles en ligne › OpenRouter : champ de clé (saisie par l'utilisateur seul), liste de modèles par identifiant, `openrouter/free` proposé par défaut. Bouton « Vérifier » qui interroge `/models` avec la clé.
2. Texte clair dans l'app expliquant comment créer la clé (compte sur openrouter.ai, « Keys », créer une clé, la coller ici) et rappelant que les conversations quittent la machine.
3. Le modèle choisi s'utilise comme tout autre modèle de discussion, avec les outils.
4. Un refus de quota (HTTP 429, ou message de quota dépassé) est reconnu et signalé comme tel, pour que le lot suivant (repli) puisse passer au fournisseur d'après.

## Non-buts

Facturation, crédits, achat de modèles, streaming de raisonnement dédié, l'ordre de repli (lot suivant), Google AI Studio (lot suivant).

## Anti-buts

- Une clé écrite dans un journal, une trace d'erreur, un message d'historique, le dépôt, ou envoyée ailleurs qu'à `openrouter.ai`.
- Un envoi vers OpenRouter sans que l'utilisateur l'ait choisi : aucun fournisseur en ligne n'est utilisé tant qu'il n'est pas sélectionné.
- Confondre « quota épuisé » et « clé invalide » : la seconde n'ouvre jamais un repli silencieux.

## Contraintes

- Même discipline que la clé Claude : stockée comme elle (voir `core/settings.mts` pour Claude), jamais renvoyée en clair à l'interface (masquée), jamais dans les journaux.
- Hôte autorisé : `openrouter.ai` seulement, https, sans redirection vers un autre hôte.
- Le texte renvoyé par OpenRouter (noms de modèles, messages d'erreur) est une donnée non fiable.
- Aucun réglage ni outil existant retiré ; zéro régression pour qui n'utilise pas OpenRouter.

## Approches

| | Principe | Choix |
|---|---|---|
| A. Clé + liste libre de modèles | l'utilisateur ajoute les identifiants qu'il veut | **retenu** *(mon choix)*, `openrouter/free` en entrée par défaut |
| B. Clé + `openrouter/free` seul | un seul modèle | inclus dans A, mais trop pauvre seul : le routeur change de modèle à chaque appel |
| C. Client « compatible OpenAI » générique | adresse, clé, modèles libres | repoussé : à reprendre quand on ajoutera d'autres fournisseurs |

## À la charge du constructeur

Où le code de Claude choisit son client (`core/agent.mts`, réglages Anthropic) pour y brancher OpenRouter par l'API compatible OpenAI (`https://openrouter.ai/api/v1/chat/completions`) ; forme de la liste de modèles dans `config.json` ; reconnaissance du 429 ; tests avec un faux serveur local (aucun appel réel dans la suite) ; essai réel unique, par l'utilisateur, avec sa clé.
