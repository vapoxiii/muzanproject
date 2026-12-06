// Bibliothèque des aliments illustrés du frigo : une fiche par illustration.
// Les images sont dans public/frigo, produites par scripts/frigo.py à partir des planches reçues
// (images.json : fichier, largeur, hauteur). Une catégorie se rattache à un compartiment du frigo
// (plan.js) ; ajouter une catégorie ou un aliment ne demande que des lignes ici.
//
// Une fiche { id, n, cat, t, keys, seed?, zone?, alt?, var? } :
//   n     le nom affiché
//   cat   la catégorie (CATEGORIES)
//   t     la taille réelle du produit en cm : hauteur (nombre) ou largeur ({ w }) ; placement.js
//         s'en sert pour garder les proportions entre produits
//   keys  les mots qui le reconnaissent dans le nom d'un aliment de l'utilisateur
//   seed  l'aliment de départ de Grind qui lui correspond (04-aliments.js) : ses valeurs servent de
//         repère nutritionnel. Pas de seed : pas de valeurs ; rien n'est inventé.
//   zone, alt  compartiment conseillé et compartiments de repli, s'ils diffèrent de la catégorie
//   var   d'autres illustrations du même produit (proposées en premier pour changer d'image,
//         et utilisées pour ne jamais montrer deux fois la même)
import IMAGES from './images.json';
import { unitAmount } from '../recettes.js';

const BASE = (import.meta.env && import.meta.env.BASE_URL) || './';

export const CATEGORIES = [
  { id: 'complements', nom: 'Compléments', zone: 'e1', alt: ['e4', 'portes'] },
  { id: 'gourmandises', nom: 'Snacks et plaisirs gourmands', zone: 'e1', alt: ['e4', 'portes'] },
  { id: 'oleagineux', nom: 'Fruits secs et oléagineux', zone: 'e1', alt: ['e4', 'portes'] },
  { id: 'snacks', nom: 'Snacks salés', zone: 'e1', alt: ['e4'] },
  { id: 'laitiers', nom: 'Produits laitiers et fromages', zone: 'e2', alt: ['e1', 'portes'] },
  { id: 'desserts', nom: 'Desserts', zone: 'e2', alt: ['e1'] },
  { id: 'viandes', nom: 'Viandes, poissons et protéines', zone: 'e3', alt: ['e2', 'e4'] },
  { id: 'feculents', nom: 'Féculents et céréales', zone: 'e4', alt: ['e1', 'e3'] },
  { id: 'legumineuses', nom: 'Légumineuses et accompagnements', zone: 'e4', alt: ['e1', 'e3'] },
  { id: 'petit-dej', nom: 'Petit-déjeuner', zone: 'e4', alt: ['e1', 'portes'] },
  { id: 'fruits', nom: 'Fruits frais', zone: 'fruits', alt: ['e1', 'e2'] },
  { id: 'legumes', nom: 'Légumes', zone: 'legumes', alt: ['e4', 'e3'] },
  { id: 'sauces', nom: 'Sauces et condiments', zone: 'portes', alt: ['e2', 'e1'] },
  { id: 'boissons', nom: 'Boissons', zone: 'portes', alt: ['e1'] },
];

const W = (w) => ({ w });
export const ALIMENTS = [
  // produits laitiers et fromages
  { id: 'skyr', n: 'Skyr', cat: 'laitiers', t: 10, keys: ['skyr'], seed: 'f1', var: ['skyr-pot'] },
  { id: 'skyr-pot', n: 'Skyr', cat: 'laitiers', t: 8, keys: [], seed: 'f1', var: ['skyr'] },
  { id: 'yaourt-grec', n: 'Yaourt grec', cat: 'laitiers', t: 10, keys: ['yaourt grec', 'yogourt grec', 'fromage grec'], seed: 'f15' },
  { id: 'yaourt-nature', n: 'Yaourt nature', cat: 'laitiers', t: 8, keys: ['yaourt', 'yogourt', 'yoghourt'] },
  { id: 'fromage-blanc', n: 'Fromage blanc', cat: 'laitiers', t: 9, keys: ['fromage blanc', 'faisselle'], seed: 'f2' },
  { id: 'cottage-cheese', n: 'Cottage cheese', cat: 'laitiers', t: 9, keys: ['cottage'], var: ['cottage-cheese-a'] },
  { id: 'cottage-cheese-a', n: 'Cottage cheese', cat: 'laitiers', t: 9, keys: [], var: ['cottage-cheese'] },
  { id: 'oeufs', n: 'Œufs', cat: 'laitiers', t: W(16), keys: ['oeuf'], seed: 'f3' },
  { id: 'mozzarella', n: 'Mozzarella', cat: 'laitiers', t: W(16), keys: ['mozzarella', 'mozza', 'burrata'] },
  { id: 'emmental', n: 'Emmental', cat: 'laitiers', t: W(15), keys: ['emmental', 'gruyere', 'comte', 'fromage rape', 'fromage'], seed: 'f18' },
  { id: 'parmesan', n: 'Parmesan', cat: 'laitiers', t: 13, keys: ['parmesan', 'parmigiano', 'grana padano'] },
  { id: 'feta', n: 'Feta', cat: 'laitiers', t: 9, keys: ['feta'] },
  { id: 'beurre', n: 'Beurre', cat: 'laitiers', zone: 'portes', alt: ['e2'], t: W(15), keys: ['beurre'] },
  { id: 'lait-brique', n: 'Lait', cat: 'boissons', t: 22, keys: ['lait'], seed: 'f16', var: ['lait-bouteille'] },
  { id: 'lait-bouteille', n: 'Lait', cat: 'boissons', t: 24, keys: [], seed: 'f16', var: ['lait-brique'] },
  // viandes, poissons et protéines (barquettes ; les pièces crues sont d'autres illustrations)
  { id: 'poulet', n: 'Poulet', cat: 'viandes', t: W(20), keys: ['blanc de poulet', 'filet de poulet', 'poulet', 'aiguillette'], seed: 'f4', var: ['poulet-cru'] },
  { id: 'dinde', n: 'Dinde', cat: 'viandes', t: W(20), keys: ['dinde'], var: ['escalopes-crues'] },
  { id: 'viande-hachee', n: 'Viande hachée', cat: 'viandes', t: W(20), keys: ['steak hache', 'viande hachee', 'boeuf hache', 'hache', 'steak', 'boeuf'], seed: 'f19', var: ['boeuf-hache-cru'] },
  { id: 'saumon', n: 'Saumon', cat: 'viandes', t: W(20), keys: ['saumon'], seed: 'f20', var: ['saumon-cru'] },
  { id: 'cabillaud', n: 'Cabillaud', cat: 'viandes', t: W(20), keys: ['cabillaud', 'colin', 'lieu noir', 'merlu', 'poisson blanc', 'poisson', 'tilapia', 'sole'], var: ['poisson-blanc-cru'] },
  { id: 'crevettes', n: 'Crevettes', cat: 'viandes', t: W(20), keys: ['crevette', 'gambas'], var: ['crevettes-crues'] },
  { id: 'poulet-cru', n: 'Poulet', cat: 'viandes', t: W(19), keys: [], seed: 'f4', var: ['poulet'] },
  { id: 'escalopes-crues', n: 'Escalopes', cat: 'viandes', t: W(18), keys: ['escalope', 'veau', 'porc', 'filet mignon'], var: ['dinde'] },
  { id: 'boeuf-hache-cru', n: 'Viande hachée', cat: 'viandes', t: W(17), keys: [], seed: 'f19', var: ['viande-hachee'] },
  { id: 'saumon-cru', n: 'Saumon', cat: 'viandes', t: W(17), keys: [], seed: 'f20', var: ['saumon'] },
  { id: 'poisson-blanc-cru', n: 'Poisson blanc', cat: 'viandes', t: W(18), keys: [], var: ['cabillaud'] },
  { id: 'crevettes-crues', n: 'Crevettes', cat: 'viandes', t: W(16), keys: [], var: ['crevettes'] },
  // féculents et céréales
  { id: 'riz', n: 'Riz', cat: 'feculents', t: 21, keys: ['riz'], seed: 'f6' },
  { id: 'pates', n: 'Pâtes', cat: 'feculents', t: 22, keys: ['pates', 'penne', 'spaghetti', 'tagliatelle', 'macaroni', 'fusilli', 'coquillettes', 'nouilles', 'linguine'], seed: 'f7' },
  { id: 'flocons-avoine', n: 'Flocons d’avoine', cat: 'feculents', t: 21, keys: ['flocons d avoine', 'avoine', 'porridge'], seed: 'f8' },
  { id: 'quinoa', n: 'Quinoa', cat: 'feculents', t: 21, keys: ['quinoa'] },
  { id: 'pommes-de-terre', n: 'Pommes de terre', cat: 'feculents', alt: ['legumes', 'e1'], t: 21, keys: ['pomme de terre', 'patate', 'puree'], seed: 'f23' },
  { id: 'patates-douces', n: 'Patates douces', cat: 'feculents', alt: ['legumes', 'e1'], t: 21, keys: ['patate douce'] },
  { id: 'wraps', n: 'Wraps', cat: 'feculents', t: W(22), keys: ['wrap'], var: ['tortillas'] },
  { id: 'tortillas', n: 'Tortillas', cat: 'feculents', t: W(22), keys: ['tortilla', 'fajita'], var: ['wraps'] },
  // légumineuses et accompagnements
  { id: 'lentilles', n: 'Lentilles', cat: 'legumineuses', t: 15, keys: ['lentille'], seed: 'f21' },
  { id: 'pois-chiches', n: 'Pois chiches', cat: 'legumineuses', t: 12, keys: ['pois chiche'] },
  { id: 'haricots-rouges', n: 'Haricots rouges', cat: 'legumineuses', t: 12, keys: ['haricots rouges', 'haricot rouge', 'haricots blancs', 'haricot blanc', 'kidney'] },
  { id: 'mais', n: 'Maïs', cat: 'legumineuses', t: 12, keys: ['mais'] },
  { id: 'semoule', n: 'Semoule', cat: 'legumineuses', t: 19, keys: ['semoule', 'couscous', 'boulgour'] },
  // petit-déjeuner
  { id: 'pain-complet', n: 'Pain complet', cat: 'petit-dej', t: 20, keys: ['pain complet', 'pain aux cereales', 'pain de seigle', 'pain'], seed: 'f11' },
  { id: 'pain-de-mie', n: 'Pain de mie', cat: 'petit-dej', t: 19, keys: ['pain de mie', 'toast'] },
  { id: 'cereales', n: 'Céréales', cat: 'petit-dej', t: 24, keys: ['cereales', 'corn flakes', 'cornflakes', 'petales de mais'] },
  { id: 'granola', n: 'Granola', cat: 'petit-dej', t: 20, keys: ['granola', 'muesli'] },
  { id: 'miel', n: 'Miel', cat: 'petit-dej', zone: 'portes', alt: ['e1'], t: 13, keys: ['miel'] },
  // fruits secs et oléagineux
  { id: 'amandes', n: 'Amandes', cat: 'oleagineux', t: W(13), keys: ['amande'], seed: 'f14' },
  { id: 'noix', n: 'Noix', cat: 'oleagineux', t: W(13), keys: ['noix', 'cerneaux'] },
  { id: 'noix-cajou', n: 'Noix de cajou', cat: 'oleagineux', t: W(13), keys: ['cajou'] },
  { id: 'pistaches', n: 'Pistaches', cat: 'oleagineux', t: W(13), keys: ['pistache'] },
  { id: 'noisettes', n: 'Noisettes', cat: 'oleagineux', t: W(13), keys: ['noisette'] },
  { id: 'raisins-secs', n: 'Raisins secs', cat: 'oleagineux', t: W(13), keys: ['raisins secs', 'raisin sec'] },
  { id: 'melange-noix', n: 'Mélange de noix', cat: 'oleagineux', t: W(14), keys: ['melange de noix', 'mix de noix', 'fruits a coque', 'trail mix'] },
  // snacks
  { id: 'barre-proteinee', n: 'Barre protéinée', cat: 'gourmandises', t: W(13), keys: ['barre proteinee', 'barre', 'protein bar'] },
  { id: 'cookies-proteines', n: 'Cookies', cat: 'gourmandises', t: W(15), keys: ['cookie'] },
  { id: 'chocolat-noir', n: 'Chocolat noir', cat: 'gourmandises', t: 15, keys: ['chocolat'] },
  { id: 'beurre-cacahuete', n: 'Beurre de cacahuète', cat: 'gourmandises', zone: 'portes', alt: ['e1'], t: 12, keys: ['beurre de cacahuete', 'cacahuete', 'peanut'] },
  { id: 'galettes-riz', n: 'Galettes de riz', cat: 'snacks', t: 17, keys: ['galettes de riz', 'galette de riz', 'galette'] },
  { id: 'chips', n: 'Chips', cat: 'snacks', t: 20, keys: ['chips'] },
  { id: 'popcorn', n: 'Pop-corn', cat: 'snacks', t: 15, keys: ['pop corn', 'popcorn'] },
  { id: 'crackers', n: 'Crackers', cat: 'snacks', t: W(16), keys: ['cracker'] },
  { id: 'bretzels', n: 'Bretzels', cat: 'snacks', t: 19, keys: ['bretzel', 'pretzel'] },
  { id: 'houmous', n: 'Houmous', cat: 'sauces', zone: 'e2', alt: ['portes', 'e1'], t: 9, keys: ['houmous', 'hummus', 'houmos'] },
  // desserts
  { id: 'compote', n: 'Compote', cat: 'desserts', t: 6, keys: ['compote'] },
  { id: 'pudding-proteine', n: 'Pudding protéiné', cat: 'desserts', t: 8, keys: ['pudding'] },
  { id: 'mousse-proteinee', n: 'Mousse au chocolat', cat: 'desserts', t: 8, keys: ['mousse au chocolat', 'mousse'] },
  { id: 'glace-proteinee', n: 'Glace', cat: 'desserts', t: 12, keys: ['glace', 'creme glacee'] },
  { id: 'confiture', n: 'Confiture', cat: 'sauces', alt: ['e1'], t: 11, keys: ['confiture'] },
  // sauces et condiments
  { id: 'huile-olive', n: 'Huile d’olive', cat: 'sauces', t: 27, keys: ['huile'], seed: 'f13' },
  { id: 'ketchup', n: 'Ketchup', cat: 'sauces', t: 19, keys: ['ketchup'] },
  { id: 'mayonnaise', n: 'Mayonnaise', cat: 'sauces', t: 19, keys: ['mayonnaise', 'mayo'] },
  { id: 'moutarde', n: 'Moutarde', cat: 'sauces', t: 10, keys: ['moutarde'] },
  { id: 'sauce-piquante', n: 'Sauce piquante', cat: 'sauces', t: 14, keys: ['sauce piquante', 'tabasco', 'sriracha'] },
  { id: 'pesto', n: 'Pesto', cat: 'sauces', t: 9, keys: ['pesto'] },
  // boissons
  { id: 'eau', n: 'Eau', cat: 'boissons', t: 22, keys: ['eau'] },
  { id: 'jus-orange', n: 'Jus d’orange', cat: 'boissons', t: 21, keys: ['jus d orange', 'jus de fruit', 'jus'] },
  { id: 'boisson-amande', n: 'Boisson végétale', cat: 'boissons', t: 22, keys: ['lait d amande', 'boisson amande', 'boisson vegetale', 'lait vegetal', 'lait d avoine', 'lait de soja', 'boisson soja', 'boisson avoine'] },
  { id: 'the-glace', n: 'Thé glacé', cat: 'boissons', t: 21, keys: ['the glace', 'ice tea', 'iced tea', 'the'] },
  { id: 'grind-energy', n: 'Boisson énergisante', cat: 'boissons', t: 14, keys: ['energy', 'energisante'] },
  // fruits frais
  { id: 'bananes', n: 'Bananes', cat: 'fruits', t: 17, keys: ['banane'], seed: 'f9' },
  { id: 'pommes', n: 'Pommes', cat: 'fruits', t: W(16), keys: ['pomme'], seed: 'f10' },
  { id: 'fraises', n: 'Fraises', cat: 'fruits', t: W(15), keys: ['fraise'] },
  { id: 'myrtilles', n: 'Myrtilles', cat: 'fruits', t: W(13), keys: ['myrtille', 'fruits rouges'] },
  { id: 'oranges', n: 'Oranges', cat: 'fruits', t: 18, keys: ['orange', 'clementine', 'mandarine'] },
  { id: 'kiwis', n: 'Kiwis', cat: 'fruits', t: W(15), keys: ['kiwi'] },
  // légumes
  { id: 'avocat', n: 'Avocat', cat: 'legumes', t: W(16), keys: ['avocat'], seed: 'f22' },
  { id: 'brocoli', n: 'Brocoli', cat: 'legumes', t: W(18), keys: ['brocoli'] },
  { id: 'tomates', n: 'Tomates', cat: 'legumes', t: W(18), keys: ['tomate'] },
  { id: 'carottes', n: 'Carottes', cat: 'legumes', t: 20, keys: ['carotte'] },
  { id: 'poivrons', n: 'Poivrons', cat: 'legumes', t: W(18), keys: ['poivron'] },
  { id: 'concombre', n: 'Concombre', cat: 'legumes', t: W(18), keys: ['concombre'] },
];

const BY_ID = new Map(ALIMENTS.map((a) => [a.id, a]));
const CAT_BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));

export function aliment(id) { return BY_ID.get(id) || null; }
export function categorie(id) { return CAT_BY_ID.get(id) || null; }

// Compartiments où l'aliment peut aller : le conseillé d'abord, puis les replis (sans doublon)
export function zones(a) {
  const c = categorie(a && a.cat);
  const first = (a && a.zone) || (c && c.zone) || 'e1';
  const alt = (a && a.alt) || (c && c.alt) || [];
  return [first, ...alt.filter((z) => z !== first)];
}

// Image : adresse et dimensions du fichier (null si l'illustration manque)
export function image(id) {
  const r = IMAGES[id];
  return r ? { src: BASE + 'frigo/' + r[0], w: r[1], h: r[2] } : null;
}

// ---- Reconnaître un aliment de l'utilisateur ----
// « Blanc de poulet », « Steak haché 5% », « Skyr fraise » → l'illustration du produit : le mot-clé trouvé
// le plus tôt dans le nom (en français, le produit vient avant son parfum ou sa garniture), et à égalité
// le plus long (« pomme de terre » plutôt que « pomme ») ; mots entiers, pluriel admis.
export function normalise(s) {
  return String(s ?? '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}
const RX = new Map();
function rx(key) {
  let r = RX.get(key);
  if (!r) {
    r = new RegExp('(?:^| )' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, 's? ') + '(?:s|x)?(?= |$)');
    RX.set(key, r);
  }
  return r;
}
// Un plat composé (« Bowl poulet riz », « Salade César ») n'est pas un produit du frigo : pas d'image d'office
const PLAT = /^(bowl|plat|salade|sandwich|burger|pizza|poke|tacos|kebab|menu|repas|assiette|soupe|veloute|gratin|lasagnes?|quiche|omelette|curry|risotto|tartine|croque|panini|buddha)\b/;
export function reconnaitre(nom) {
  const n = normalise(nom);
  if (!n || PLAT.test(n)) return null;
  let best = null, at = Infinity, len = 0;
  for (const a of ALIMENTS) {
    for (const k of a.keys) {
      const m = rx(k).exec(n);
      if (m && (m.index < at || (m.index === at && k.length > len))) { best = a.id; at = m.index; len = k.length; }
    }
  }
  return best;
}

// ---- Repère nutritionnel ----
// Les valeurs de l'aliment de départ de Grind correspondant (seeds : FOOD_SEED), par portion et, si la
// portion se mesure en grammes ou millilitres, pour 100 g (ou 100 ml). Sans aliment de départ : null.
export function repere(a, seeds) {
  if (!a || !a.seed || !Array.isArray(seeds)) return null;
  const s = seeds.find((x) => x.id === a.seed);
  if (!s) return null;
  const am = unitAmount(s.u);
  const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
  const per100 = am ? (x) => (x == null ? null : r1(x * 100 / am.per)) : null;
  return {
    nom: s.n, u: s.u, k: s.k, p: s.p, g: s.g ?? null, l: s.l ?? null,
    cent: per100 ? { unit: am.unit, k: Math.round(s.k * 100 / am.per), p: per100(s.p), g: per100(s.g), l: per100(s.l) } : null,
  };
}
