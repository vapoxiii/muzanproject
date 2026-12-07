// Familles d'illustrations : les images d'un même thème, rangées de la plus proche à la plus lointaine.
// Quand l'image d'un aliment est déjà prise dans le frigo, il prend la plus proche de sa famille
// (voisins) plutôt que d'attendre. Une image peut être dans deux familles : la première citée est la sienne.
// Le noir et violet des produits fitness reste chez eux : aucune famille du quotidien ne les mêle.
export const FAMILLES = {
  volaille: ['poulet', 'poulet-cru', 'dinde', 'escalopes-crues', 'nuggets'],
  viande: ['viande-hachee', 'boeuf-hache-cru', 'escalopes-crues', 'dinde', 'poulet'],
  charcuterie: ['jambon-blanc', 'jambon-cru', 'saucisson', 'saucisses', 'lardons', 'pate'],
  poisson: ['cabillaud', 'poisson-blanc-cru', 'saumon', 'saumon-cru', 'saumon-fume', 'thon', 'sardines', 'surimi'],
  'fruits-de-mer': ['crevettes', 'crevettes-crues', 'surimi', 'sushis'],
  oeufs: ['oeufs', 'blancs-oeufs'],
  vegetal: ['tofu', 'pois-chiches', 'lentilles', 'haricots-rouges', 'mais'],
  'laitiers-frais': ['skyr', 'skyr-pot', 'yaourt-grec', 'fromage-blanc', 'yaourt-nature', 'yaourt-fruits', 'cottage-cheese', 'cottage-cheese-a', 'kefir'],
  fromages: ['emmental', 'fromage-rape', 'parmesan', 'mozzarella', 'feta', 'camembert', 'chevre', 'mini-fromages', 'fromage-frais'],
  cremes: ['creme-fraiche', 'creme-liquide', 'beurre'],
  laits: ['lait-brique', 'lait-bouteille', 'boisson-amande'],
  gourmandises: ['barre-chocolat', 'chocolat-lait', 'chocolat-noir', 'biscuits-chocolat', 'petits-beurre', 'barre-cereales', 'madeleines', 'muffins', 'gaufres', 'bonbons'],
  desserts: ['creme-dessert', 'compote', 'eclair', 'glace-baton', 'madeleines', 'muffins'],
  fitness: ['barre-proteinee', 'cookies-proteines', 'pudding-proteine', 'mousse-proteinee', 'glace-proteinee', 'grind-energy'],
  complements: ['whey', 'boisson-proteinee', 'creme-de-riz', 'creatine', 'pre-workout', 'vitamines'],
  feculents: ['riz', 'quinoa', 'semoule', 'pates', 'raviolis', 'pommes-de-terre', 'patates-douces', 'flocons-avoine'],
  pains: ['pain-complet', 'pain-de-mie', 'baguette', 'brioche', 'pains-burger', 'biscottes', 'wraps', 'tortillas'],
  'petit-dej': ['cereales', 'granola', 'crepes', 'gaufres', 'viennoiseries', 'cacao'],
  tartinables: ['confiture', 'miel', 'chocolat-noisette', 'beurre-cacahuete'],
  snacks: ['chips', 'crackers', 'bretzels', 'popcorn', 'galettes-riz'],
  oleagineux: ['amandes', 'noisettes', 'noix', 'noix-cajou', 'pistaches', 'melange-noix', 'raisins-secs', 'dattes', 'abricots-secs'],
  fruits: ['pommes', 'poires', 'peches', 'oranges', 'citrons', 'kiwis', 'bananes', 'mangue', 'ananas', 'raisin', 'cerises', 'fraises', 'framboises', 'myrtilles', 'melon', 'pasteque'],
  legumes: ['poelee-legumes', 'brocoli', 'chou-fleur', 'haricots-verts', 'petits-pois', 'courgettes', 'concombre', 'poivrons', 'tomates',
    'aubergines', 'carottes', 'butternut', 'epinards', 'laitue', 'champignons', 'oignons', 'poireaux', 'avocat'],
  sauces: ['mayonnaise', 'ketchup', 'moutarde', 'sauce-piquante', 'sauce-soja', 'vinaigrette', 'pesto', 'sauce-tomate', 'houmous', 'olives', 'huile-olive', 'lait-coco'],
  epicerie: ['sucre'],
  boissons: ['eau', 'the-glace', 'jus-orange', 'smoothie', 'soda', 'soda-zero', 'isotonique', 'sirop', 'cafe'],
  alcools: ['biere', 'vin'],
  plats: ['boite-repas', 'salade-composee', 'lasagnes', 'quiche', 'pizza', 'burger', 'sandwich', 'soupe', 'nouilles', 'sushis', 'frites'],
};

const FAMILLE = new Map();
for (const [nom, ids] of Object.entries(FAMILLES)) for (const id of ids) if (!FAMILLE.has(id)) FAMILLE.set(id, nom);

export function familleDe(id) { return FAMILLE.get(id) || null; }

// Les autres images de sa famille, de la plus proche à la plus lointaine (voisines dans la liste d'abord)
export function voisins(id) {
  const nom = familleDe(id);
  if (!nom) return [];
  const l = FAMILLES[nom], i = l.indexOf(id), out = [];
  for (let d = 1; d < l.length; d++) {
    if (i + d < l.length) out.push(l[i + d]);
    if (i - d >= 0) out.push(l[i - d]);
  }
  return out;
}
