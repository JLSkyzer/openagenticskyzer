// Catalogue français : la source de vérité. Une clé = un texte ; `{nom}` est une variable ; `clé.one` / `clé.other`
// donnent un pluriel (choisi par Intl.PluralRules selon la langue courante). Ne jamais renommer une clé sans la migrer
// dans en.mts : le test de parité refuse toute différence.
export const fr: Record<string, string> = {
  'language.label': 'Langue',
  'language.hint': "Langue de l'interface et des textes envoyés au modèle. « Automatique » suit la langue de Windows.",
  'language.auto': 'Automatique',
  'language.fr': 'Français',
  'language.en': 'English',
};
