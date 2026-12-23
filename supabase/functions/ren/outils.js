// Les outils de Ren IA (lot 6.1), définis sur le serveur. L'app les exécute sur ses propres données et renvoie
// le résultat ; le modèle n'a aucun autre accès. Deux familles :
//   lecture       journee, historique, chercher_aliment, chercher_recette, frigo, calculer
//   proposition   proposer_repas, proposer_memoire : l'app montre une carte, rien n'est écrit sans confirmation
// Schémas stricts : chaque champ est présent (null quand il ne sert pas), aucun champ en plus.

const str = (description) => ({ type: 'string', description });
const strOuNul = (description) => ({ type: ['string', 'null'], description });
const aliments = {
  type: 'array',
  description: 'Aliments de Grind et leurs quantités, en unités de l’aliment (1,5 pour 150 g si l’unité est « 100 g »)',
  items: {
    type: 'object',
    properties: { id: str('Identifiant de l’aliment : celui de Mes aliments, ou ciqual:<code> pour un aliment du catalogue'), quantite: { type: 'number', description: 'Nombre d’unités de l’aliment' } },
    required: ['id', 'quantite'],
    additionalProperties: false,
  },
};
const objet = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

export const OUTILS = [
  {
    type: 'function', name: 'journee', strict: true,
    description: 'Objectifs, consommé, reste et repas d’un jour : hier, un jour passé ou demain (aujourd’hui est déjà dans le contexte).',
    parameters: objet({ date: str('Le jour, au format AAAA-MM-JJ') }),
  },
  {
    type: 'function', name: 'historique', strict: true,
    description: 'Totaux par jour (kcal, protéines) et aliments les plus notés sur les derniers jours.',
    parameters: objet({ jours: { type: 'integer', description: 'Nombre de jours, de 1 à 14' } }),
  },
  {
    type: 'function', name: 'chercher_aliment', strict: true,
    description: 'Cherche dans Mes aliments, puis dans le catalogue Ciqual de l’Anses (aliments génériques, pour 100 g, identifiants ciqual:…) : identifiant, nom, unité et valeurs par unité (kcal, protéines, glucides, lipides).',
    parameters: objet({ texte: str('Le nom cherché, par exemple « poulet » ou « skyr »') }),
  },
  {
    type: 'function', name: 'chercher_recette', strict: true,
    description: 'Cherche dans les recettes de l’utilisateur : parts, temps, ingrédients et valeurs par part. Texte nul : toutes les recettes.',
    parameters: objet({ texte: strOuNul('Le nom ou un ingrédient cherché, ou null') }),
  },
  {
    type: 'function', name: 'frigo', strict: true,
    description: 'Ce que l’utilisateur a chez lui, avec le statut de chaque aliment (confirmé, estimé, habituel, à vérifier, épuisé). Aucune quantité n’est connue.',
    parameters: objet({}),
  },
  {
    type: 'function', name: 'calculer', strict: true,
    description: 'Totaux exacts (kcal, protéines, glucides, lipides) calculés par Grind pour des aliments et leurs quantités.',
    parameters: objet({ aliments }),
  },
  {
    type: 'function', name: 'proposer_repas', strict: true,
    description: 'Montre un repas sur une carte, avec ses totaux calculés par Grind ; l’utilisateur le note dans son journal s’il le veut (un aliment du catalogue rejoint alors Mes aliments). Un appel par repas proposé.',
    parameters: objet({
      titre: str('Le nom du repas, court : « Dinde, riz et brocoli »'),
      creneau: { type: 'string', enum: ['pdj', 'dej', 'col', 'din'], description: 'Petit-déjeuner, déjeuner, collation ou dîner' },
      jour: { type: 'string', enum: ['aujourdhui', 'demain'], description: 'Le jour du repas' },
      aliments,
      remarque: strOuNul('Une courte raison du choix, ou null'),
    }),
  },
  {
    type: 'function', name: 'proposer_memoire', strict: true,
    description: 'Propose de retenir, corriger ou oublier ce que l’utilisateur a dit de lui : goûts, régime, habitudes, temps de cuisine, équipement, ce qu’il a ou n’a plus chez lui. Il confirme sur une carte.',
    parameters: objet({
      preferences: {
        type: 'array', description: 'Préférences et habitudes',
        items: objet({
          type: { type: 'string', enum: ['aime', 'aimepas', 'evite', 'plat', 'regime', 'habitude', 'repas', 'cuisine', 'temps', 'equipement'],
            description: 'aime, aimepas, evite (allergie ou choix), plat préféré, regime (vegetarien, pescetarien, vegan, flexitarien), habitude, repas habituel, cuisine aimée, temps de cuisine, equipement' },
          texte: str('Avec les mots de l’utilisateur, court : « poulet », « cuisine italienne », « je saute le petit-déjeuner »'),
          aliment_id: strOuNul('L’identifiant Grind de l’aliment concerné, ou null'),
          minutes: { type: ['integer', 'null'], description: 'Pour temps : minutes de cuisine au plus ; sinon null' },
          creneau: { type: ['string', 'null'], enum: ['pdj', 'dej', 'col', 'din', null], description: 'Pour habitude ou repas : le créneau concerné, ou null' },
          absent: { type: 'boolean', description: 'Vrai pour une absence : pas de four (equipement), saute ce repas (habitude)' },
        }),
      },
      chez_moi: {
        type: 'array', description: 'Ce qu’il a chez lui',
        items: objet({
          texte: str('Le nom de l’aliment'),
          aliment_id: strOuNul('L’identifiant Grind, ou null'),
          habituel: { type: 'boolean', description: 'Vrai s’il en a toujours' },
          aujourdhui: { type: 'boolean', description: 'Vrai si c’est seulement pour aujourd’hui' },
        }),
      },
      epuise: {
        type: 'array', description: 'Ce qu’il n’a plus',
        items: objet({ texte: str('Le nom de l’aliment'), aliment_id: strOuNul('L’identifiant Grind, ou null') }),
      },
      oublier: { type: 'array', description: 'Ce qu’il demande d’oublier', items: { type: 'string' } },
    }),
  },
];

export const NOMS = new Set(OUTILS.map((o) => o.name));
export const LECTURE = new Set(['journee', 'historique', 'chercher_aliment', 'chercher_recette', 'frigo', 'calculer']);
export const PROPOSITION = new Set(['proposer_repas', 'proposer_memoire']);
