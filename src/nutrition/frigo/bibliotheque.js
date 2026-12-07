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
  { id: 'plats', nom: 'Plats préparés', zone: 'e3', alt: ['e2', 'e4'] },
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
  { id: 'yaourt-grec', n: 'Yaourt grec', cat: 'laitiers', t: 10, keys: ['yaourt grec', 'yogourt grec', 'fromage grec', 'fage', 'tzatziki'], seed: 'f15' },
  { id: 'yaourt-nature', n: 'Yaourt nature', cat: 'laitiers', t: 8, keys: ['yaourt', 'yogourt', 'yoghourt'] },
  { id: 'fromage-blanc', n: 'Fromage blanc', cat: 'laitiers', t: 9, keys: ['fromage blanc', 'faisselle'], seed: 'f2' },
  { id: 'cottage-cheese', n: 'Cottage cheese', cat: 'laitiers', t: 9, keys: ['cottage'], var: ['cottage-cheese-a'] },
  { id: 'cottage-cheese-a', n: 'Cottage cheese', cat: 'laitiers', t: 9, keys: [], var: ['cottage-cheese'] },
  { id: 'oeufs', n: 'Œufs', cat: 'laitiers', t: W(16), keys: ['oeuf', 'omelette'], seed: 'f3' },
  { id: 'mozzarella', n: 'Mozzarella', cat: 'laitiers', t: W(16), keys: ['mozzarella', 'mozza', 'burrata'] },
  { id: 'emmental', n: 'Emmental', cat: 'laitiers', t: W(15), keys: ['emmental', 'gruyere', 'comte', 'fromage', 'leerdammer', 'cheddar', 'gouda', 'raclette', 'tomme', 'cantal', 'mimolette', 'beaufort', 'abondance', 'edam', 'maasdam', 'fondue', 'brebis', 'ossau iraty', 'saint nectaire', 'morbier', 'cancoillotte'], seed: 'f18' },
  { id: 'parmesan', n: 'Parmesan', cat: 'laitiers', t: 13, keys: ['parmesan', 'parmigiano', 'grana padano'] },
  { id: 'feta', n: 'Feta', cat: 'laitiers', t: 9, keys: ['feta', 'halloumi'] },
  { id: 'beurre', n: 'Beurre', cat: 'laitiers', zone: 'portes', alt: ['e2'], t: W(15), keys: ['beurre', 'margarine', 'beurre doux', 'beurre demi sel', 'ghee'] },
  { id: 'creme-fraiche', n: 'Crème fraîche', cat: 'laitiers', t: 9, keys: ['creme fraiche', 'creme epaisse', 'creme legere', 'creme entiere', 'creme semi epaisse', 'creme cuisine', 'creme aigre', 'sour cream', 'chantilly', 'creme chantilly'] },
  { id: 'camembert', n: 'Camembert', cat: 'laitiers', t: W(13), keys: ['camembert', 'brie', 'coulommiers', 'chaource', 'neufchatel', 'munster', 'reblochon', 'saint marcellin', 'mont d or', 'vacherin', 'carre de l est', 'roquefort', 'bleu d auvergne', 'gorgonzola', 'fourme d ambert', 'saint agur', 'fromage bleu'] },
  { id: 'chevre', n: 'Chèvre', cat: 'laitiers', t: W(16), keys: ['chevre', 'fromage de chevre', 'buche de chevre', 'crottin', 'sainte maure', 'picodon', 'rocamadour', 'valencay', 'chabichou'] },
  { id: 'fromage-frais', n: 'Fromage frais', cat: 'laitiers', t: 9, keys: ['fromage frais', 'fromage a tartiner', 'st moret', 'saint moret', 'philadelphia', 'boursin', 'kiri', 'vache qui rit', 'carre frais', 'ricotta', 'mascarpone', 'cream cheese', 'petit suisse'] },
  { id: 'blancs-oeufs', n: 'Blancs d’œufs', cat: 'laitiers', alt: ['portes', 'e1'], t: 19, keys: ['blanc d oeuf', 'blanc oeuf', 'egg white'] },
  { id: 'yaourt-fruits', n: 'Yaourt aux fruits', cat: 'laitiers', t: 8, keys: ['yaourt aux fruits', 'yaourt fruits', 'yaourt a la fraise', 'yaourt fraise', 'yaourt aromatise', 'activia'] },
  { id: 'kefir', n: 'Kéfir', cat: 'laitiers', alt: ['portes', 'e1'], t: 15, keys: ['kefir', 'lait fermente', 'yaourt a boire', 'yop', 'actimel', 'lassi', 'lait ribot', 'ayran'] },
  { id: 'fromage-rape', n: 'Fromage râpé', cat: 'laitiers', t: 18, keys: ['fromage rape', 'emmental rape', 'gruyere rape', 'parmesan rape', 'rape'] },
  { id: 'creme-liquide', n: 'Crème liquide', cat: 'laitiers', alt: ['portes', 'e1'], t: 17, keys: ['creme liquide', 'creme fleurette', 'creme entiere liquide', 'creme de soja', 'creme cuisine liquide'] },
  { id: 'mini-fromages', n: 'Mini fromages', cat: 'laitiers', t: 16, keys: ['mini fromage', 'babybel', 'fromage portion', 'portion de fromage', 'petit fromage', 'apericube'] },
  { id: 'lait-brique', n: 'Lait', cat: 'boissons', t: 22, keys: ['lait'], seed: 'f16', var: ['lait-bouteille'] },
  { id: 'lait-bouteille', n: 'Lait', cat: 'boissons', t: 24, keys: [], seed: 'f16', var: ['lait-brique'] },
  // viandes, poissons et protéines (barquettes ; les pièces crues sont d'autres illustrations)
  { id: 'poulet', n: 'Poulet', cat: 'viandes', t: W(20), keys: ['blanc de poulet', 'filet de poulet', 'poulet', 'aiguillette', 'poitrine de poulet', 'lapin', 'pintade', 'caille', 'volaille', 'cuisse de poulet', 'pilon', 'aile de poulet'], seed: 'f4', var: ['poulet-cru'] },
  { id: 'dinde', n: 'Dinde', cat: 'viandes', t: W(20), keys: ['dinde'], var: ['escalopes-crues'] },
  { id: 'viande-hachee', n: 'Viande hachée', cat: 'viandes', t: W(20), keys: ['steak hache', 'viande hachee', 'boeuf hache', 'hache', 'steak', 'boeuf', 'entrecote', 'bavette', 'faux filet', 'rumsteck', 'onglet', 'cote de boeuf', 'roti de boeuf', 'tournedos', 'paleron', 'viande rouge', 'viande', 'cheval'], seed: 'f19', var: ['boeuf-hache-cru'] },
  { id: 'saumon', n: 'Saumon', cat: 'viandes', t: W(20), keys: ['saumon', 'truite', 'pave de saumon'], seed: 'f20', var: ['saumon-cru'] },
  { id: 'cabillaud', n: 'Cabillaud', cat: 'viandes', t: W(20), keys: ['cabillaud', 'colin', 'lieu noir', 'merlu', 'poisson blanc', 'poisson', 'tilapia', 'sole', 'dorade', 'daurade', 'bar', 'loup', 'rouget', 'eglefin', 'pangasius', 'flétan', 'fletan', 'raie', 'lotte', 'merlan', 'saint pierre', 'turbot', 'perche', 'brochet', 'filet de poisson'], var: ['poisson-blanc-cru'] },
  { id: 'crevettes', n: 'Crevettes', cat: 'viandes', t: W(20), keys: ['crevette', 'gambas', 'moule', 'calamar', 'encornet', 'poulpe', 'seiche', 'langoustine', 'homard', 'saint jacques', 'st jacques', 'noix de saint jacques', 'huitre', 'fruits de mer', 'coque', 'bulot', 'crustace'], var: ['crevettes-crues'] },
  { id: 'poulet-cru', n: 'Poulet', cat: 'viandes', t: W(19), keys: [], seed: 'f4', var: ['poulet'] },
  { id: 'escalopes-crues', n: 'Escalopes', cat: 'viandes', t: W(18), keys: ['escalope', 'veau', 'porc', 'filet mignon', 'agneau', 'gigot', 'cotelette', 'mouton', 'canard', 'magret', 'roti de porc', 'travers', 'cote de porc', 'jarret', 'foie', 'rognon'], var: ['dinde'] },
  { id: 'boeuf-hache-cru', n: 'Viande hachée', cat: 'viandes', t: W(17), keys: [], seed: 'f19', var: ['viande-hachee'] },
  { id: 'saumon-cru', n: 'Saumon', cat: 'viandes', t: W(17), keys: [], seed: 'f20', var: ['saumon'] },
  { id: 'poisson-blanc-cru', n: 'Poisson blanc', cat: 'viandes', t: W(18), keys: [], var: ['cabillaud'] },
  { id: 'crevettes-crues', n: 'Crevettes', cat: 'viandes', t: W(16), keys: [], var: ['crevettes'] },
  // charcuterie
  { id: 'jambon-blanc', n: 'Jambon blanc', cat: 'viandes', t: W(20), keys: ['jambon blanc', 'jambon', 'jambon cuit', 'jambon de paris', 'jambon de dinde', 'jambon de poulet', 'blanc de dinde', 'bon paris'], seed: 'f17' },
  { id: 'jambon-cru', n: 'Jambon cru', cat: 'viandes', t: W(20), keys: ['jambon cru', 'jambon sec', 'jambon de bayonne', 'jambon serrano', 'serrano', 'jambon de parme', 'prosciutto', 'speck', 'bresaola', 'viande des grisons', 'coppa', 'jambon iberique'] },
  { id: 'saucisson', n: 'Saucisson', cat: 'viandes', t: W(22), keys: ['saucisson', 'chorizo', 'salami', 'rosette', 'fuet', 'pepperoni'] },
  { id: 'saucisses', n: 'Saucisses', cat: 'viandes', t: W(18), keys: ['saucisse', 'knacki', 'chipolata', 'merguez', 'francfort', 'strasbourg', 'hot dog', 'boudin', 'andouillette', 'cervelas'] },
  { id: 'lardons', n: 'Lardons', cat: 'viandes', t: W(18), keys: ['lardon', 'bacon', 'pancetta', 'poitrine fumee', 'poitrine'] },
  { id: 'pate', n: 'Pâté', cat: 'viandes', t: 11, keys: ['pate de campagne', 'pate de foie', 'pate en croute', 'pate de lapin', 'pate breton', 'pate henaff', 'rillette', 'terrine', 'foie gras', 'mousse de canard'] },
  // poissons et protéines
  { id: 'thon', n: 'Thon', cat: 'viandes', t: W(10), keys: ['thon', 'miettes de thon', 'steak de thon', 'pave de thon', 'thon frais'], seed: 'f5' },
  { id: 'sardines', n: 'Sardines', cat: 'viandes', t: W(12), keys: ['sardine', 'maquereau', 'anchois', 'hareng'] },
  { id: 'saumon-fume', n: 'Saumon fumé', cat: 'viandes', t: W(18), keys: ['saumon fume', 'truite fumee', 'gravlax', 'poisson fume'] },
  { id: 'surimi', n: 'Surimi', cat: 'viandes', t: W(16), keys: ['surimi', 'baton de crabe', 'crabe'] },
  { id: 'tofu', n: 'Tofu', cat: 'viandes', t: W(15), keys: ['tofu', 'tempeh', 'seitan', 'proteine de soja', 'soja texture', 'steak vegetal', 'hache vegetal', 'galette vegetale'] },
  { id: 'nuggets', n: 'Nuggets', cat: 'viandes', t: W(16), keys: ['nugget', 'pane', 'panee', 'poulet pane', 'escalope panee', 'poisson pane', 'cordon bleu', 'tender', 'croquette', 'fish and chips', 'nem', 'samoussa', 'samosa', 'accras', 'beignet de crevette', 'friture'] },
  // plats préparés
  { id: 'boite-repas', n: 'Boîte repas', cat: 'plats', t: W(18), keys: ['bowl', 'plat', 'meal prep', 'menu', 'repas', 'assiette', 'curry', 'risotto', 'chili', 'paella', 'tajine', 'blanquette', 'boeuf bourguignon', 'pot au feu', 'plat cuisine', 'gamelle', 'riz cantonais', 'riz saute', 'wok', 'cassoulet', 'choucroute', 'petit sale', 'potee', 'navarin', 'osso buco', 'goulash', 'bibimbap', 'biryani', 'dahl', 'dal', 'poulet tikka', 'tikka masala', 'colombo', 'mafe', 'rougail', 'yassa', 'plat maison', 'restes'] },
  { id: 'pizza', n: 'Pizza', cat: 'plats', t: W(22), keys: ['pizza', 'calzone', 'flammekueche', 'tarte flambee'] },
  { id: 'sandwich', n: 'Sandwich', cat: 'plats', t: 13, keys: ['sandwich', 'croque', 'croque monsieur', 'panini', 'tartine', 'club sandwich', 'jambon beurre'] },
  { id: 'salade-composee', n: 'Salade composée', cat: 'plats', t: W(17), keys: ['salade', 'salade composee', 'salade cesar', 'poke', 'poke bowl', 'buddha', 'buddha bowl', 'taboule', 'salade nicoise', 'coleslaw', 'salade de pates', 'salade de riz', 'salade de quinoa', 'crudites'] },
  { id: 'soupe', n: 'Soupe', cat: 'plats', t: 19, keys: ['soupe', 'veloute', 'gaspacho', 'bouillon', 'potage', 'minestrone', 'creme de legumes'] },
  { id: 'sushis', n: 'Sushis', cat: 'plats', t: W(19), keys: ['sushi', 'maki', 'california', 'sashimi', 'chirashi', 'temaki', 'onigiri', 'rouleau de printemps'] },
  { id: 'burger', n: 'Burger', cat: 'plats', t: W(14), keys: ['burger', 'cheeseburger', 'hamburger', 'big mac', 'whopper', 'chicken burger'] },
  { id: 'frites', n: 'Frites', cat: 'plats', t: 16, keys: ['frite', 'potatoes', 'pommes frites', 'pommes noisettes', 'pommes dauphines', 'pommes sautees', 'rosti'] },
  { id: 'lasagnes', n: 'Lasagnes', cat: 'plats', t: W(20), keys: ['lasagne', 'gratin', 'gratin dauphinois', 'hachis parmentier', 'parmentier', 'moussaka', 'cannelloni', 'plat au four', 'tartiflette', 'brandade', 'gratin de courgettes', 'plat gratine'] },
  { id: 'quiche', n: 'Quiche', cat: 'plats', t: W(22), keys: ['quiche', 'tarte salee', 'quiche lorraine', 'tourte', 'tarte aux poireaux', 'tarte au thon'] },
  { id: 'nouilles', n: 'Nouilles', cat: 'plats', t: 17, keys: ['nouille', 'ramen', 'pho', 'yum yum', 'udon', 'soba', 'pad thai', 'nouilles instantanees', 'bo bun', 'vermicelle', 'nouilles de riz'] },
  { id: 'raviolis', n: 'Raviolis', cat: 'plats', t: W(19), keys: ['ravioli', 'raviole', 'tortellini', 'gnocchi', 'cappelletti', 'gyoza', 'dim sum'] },
  // féculents et céréales
  { id: 'riz', n: 'Riz', cat: 'feculents', t: 21, keys: ['riz', 'basmati'], seed: 'f6' },
  { id: 'pates', n: 'Pâtes', cat: 'feculents', t: 22, keys: ['pates', 'penne', 'spaghetti', 'tagliatelle', 'macaroni', 'fusilli', 'coquillettes', 'linguine', 'farfalle', 'rigatoni'], seed: 'f7' },
  { id: 'flocons-avoine', n: 'Flocons d’avoine', cat: 'feculents', t: 21, keys: ['flocons d avoine', 'avoine', 'porridge'], seed: 'f8' },
  { id: 'quinoa', n: 'Quinoa', cat: 'feculents', t: 21, keys: ['quinoa'] },
  { id: 'pommes-de-terre', n: 'Pommes de terre', cat: 'feculents', alt: ['legumes', 'e1'], t: 21, keys: ['pomme de terre', 'patate', 'puree'], seed: 'f23' },
  { id: 'patates-douces', n: 'Patates douces', cat: 'feculents', alt: ['legumes', 'e1'], t: 21, keys: ['patate douce'] },
  { id: 'wraps', n: 'Wraps', cat: 'feculents', t: W(22), keys: ['wrap', 'kebab', 'tacos', 'burrito'], var: ['tortillas'] },
  { id: 'tortillas', n: 'Tortillas', cat: 'feculents', t: W(22), keys: ['tortilla', 'fajita'], var: ['wraps'] },
  // légumineuses et accompagnements
  { id: 'lentilles', n: 'Lentilles', cat: 'legumineuses', t: 15, keys: ['lentille'], seed: 'f21' },
  { id: 'pois-chiches', n: 'Pois chiches', cat: 'legumineuses', t: 12, keys: ['pois chiche', 'falafel'] },
  { id: 'haricots-rouges', n: 'Haricots rouges', cat: 'legumineuses', t: 12, keys: ['haricots rouges', 'haricot rouge', 'haricots blancs', 'haricot blanc', 'kidney'] },
  { id: 'mais', n: 'Maïs', cat: 'legumineuses', t: 12, keys: ['mais'] },
  { id: 'semoule', n: 'Semoule', cat: 'legumineuses', t: 19, keys: ['semoule', 'couscous', 'boulgour', 'ble', 'ebly', 'polenta', 'farine', 'maizena', 'fecule', 'epeautre', 'sarrasin', 'millet', 'orge', 'avoine complete'] },
  // petit-déjeuner
  { id: 'pain-complet', n: 'Pain complet', cat: 'petit-dej', t: 20, keys: ['pain complet', 'pain aux cereales', 'pain de seigle', 'pain'], seed: 'f11' },
  { id: 'pain-de-mie', n: 'Pain de mie', cat: 'petit-dej', t: 19, keys: ['pain de mie', 'toast', 'harrys', 'american sandwich'] },
  { id: 'cereales', n: 'Céréales', cat: 'petit-dej', t: 24, keys: ['cereales', 'corn flakes', 'cornflakes', 'petales de mais', 'chocapic', 'tresor', 'special k', 'miel pops', 'frosties', 'coco pops', 'smacks', 'golden grahams'] },
  { id: 'granola', n: 'Granola', cat: 'petit-dej', t: 20, keys: ['granola', 'muesli'] },
  { id: 'miel', n: 'Miel', cat: 'petit-dej', zone: 'portes', alt: ['e1'], t: 13, keys: ['miel', 'sirop d erable', 'sirop d agave'] },
  { id: 'baguette', n: 'Baguette', cat: 'petit-dej', t: 30, keys: ['baguette', 'pain blanc', 'tradition', 'pain de campagne', 'flute', 'ficelle'] },
  { id: 'viennoiseries', n: 'Viennoiseries', cat: 'petit-dej', t: W(20), keys: ['croissant', 'pain au chocolat', 'chocolatine', 'viennoiserie', 'pain aux raisins', 'chausson aux pommes', 'pain suisse'] },
  { id: 'brioche', n: 'Brioche', cat: 'petit-dej', t: 19, keys: ['brioche', 'pain au lait', 'pitch', 'pasquier', 'gache', 'pain brioche'] },
  { id: 'chocolat-noisette', n: 'Pâte à tartiner', cat: 'petit-dej', zone: 'portes', alt: ['e1', 'e4'], t: 13, keys: ['pate a tartiner', 'nutella', 'chocolat noisette', 'nocciolata', 'creme de noisette', 'pate chocolat'] },
  { id: 'cacao', n: 'Cacao', cat: 'petit-dej', t: 15, keys: ['cacao', 'chocolat en poudre', 'chocolat chaud', 'nesquik', 'banania', 'poulain', 'van houten', 'ovomaltine', 'boisson chocolatee'] },
  { id: 'biscottes', n: 'Biscottes', cat: 'petit-dej', t: 17, keys: ['biscotte', 'pain grille', 'krisprolls', 'cracotte', 'heudebert', 'pain suedois'] },
  { id: 'pains-burger', n: 'Pains burger', cat: 'petit-dej', t: W(18), keys: ['pain burger', 'pain a burger', 'pain hamburger', 'bun', 'pain hot dog', 'pain pita', 'pita', 'bagel'] },
  { id: 'sucre', n: 'Sucre', cat: 'petit-dej', t: 12, keys: ['sucre', 'sucre en poudre', 'sucre roux', 'cassonade', 'sucre de canne', 'edulcorant', 'stevia', 'canderel', 'sel', 'sel fin', 'gros sel'] },
  { id: 'crepes', n: 'Crêpes', cat: 'petit-dej', t: W(19), keys: ['crepe', 'pancake', 'blini', 'galette de sarrasin', 'galette complete', 'crepe complete', 'crepe salee'] },
  // fruits secs et oléagineux
  { id: 'amandes', n: 'Amandes', cat: 'oleagineux', t: W(13), keys: ['amande'], seed: 'f14' },
  { id: 'noix', n: 'Noix', cat: 'oleagineux', t: W(13), keys: ['noix', 'cerneaux'] },
  { id: 'noix-cajou', n: 'Noix de cajou', cat: 'oleagineux', t: W(13), keys: ['cajou'] },
  { id: 'pistaches', n: 'Pistaches', cat: 'oleagineux', t: W(13), keys: ['pistache'] },
  { id: 'noisettes', n: 'Noisettes', cat: 'oleagineux', t: W(13), keys: ['noisette'] },
  { id: 'raisins-secs', n: 'Raisins secs', cat: 'oleagineux', t: W(13), keys: ['raisins secs', 'raisin sec', 'cranberries sechees'] },
  { id: 'dattes', n: 'Dattes', cat: 'oleagineux', t: W(16), keys: ['datte', 'medjool', 'deglet nour'] },
  { id: 'abricots-secs', n: 'Abricots secs', cat: 'oleagineux', t: 17, keys: ['abricot sec', 'pruneau', 'figue seche', 'fruit sec', 'mangue sechee', 'banane sechee'] },
  { id: 'melange-noix', n: 'Mélange de noix', cat: 'oleagineux', t: W(14), keys: ['melange de noix', 'mix de noix', 'fruits a coque', 'trail mix', 'mixed nuts'] },
  // compléments
  { id: 'whey', n: 'Whey', cat: 'complements', t: 24, keys: ['whey', 'proteine en poudre', 'proteine', 'isolate', 'caseine', 'gainer', 'impact whey', 'gold standard'], seed: 'f12' },
  { id: 'creatine', n: 'Créatine', cat: 'complements', t: 12, keys: ['creatine', 'creapure'] },
  { id: 'boisson-proteinee', n: 'Boisson protéinée', cat: 'complements', zone: 'portes', alt: ['e1'], t: 19, keys: ['boisson proteinee', 'shake proteine', 'protein shake', 'milkshake proteine', 'shaker', 'boisson lactee proteinee'] },
  { id: 'creme-de-riz', n: 'Crème de riz', cat: 'complements', t: 19, keys: ['creme de riz'] },
  { id: 'vitamines', n: 'Vitamines', cat: 'complements', t: 11, keys: ['vitamine', 'multivitamine', 'omega 3', 'omega', 'magnesium', 'zinc', 'gelule', 'complement alimentaire', 'huile de poisson', 'collagene', 'melatonine', 'ashwagandha', 'spiruline'] },
  { id: 'pre-workout', n: 'Pré-workout', cat: 'complements', t: 12, keys: ['pre workout', 'preworkout', 'pre training', 'bcaa', 'eaa', 'citrulline', 'beta alanine', 'electrolyte', 'booster'] },
  // snacks
  { id: 'barre-proteinee', n: 'Barre protéinée', cat: 'gourmandises', t: W(13), keys: ['barre proteinee', 'barre', 'protein bar'] },
  { id: 'cookies-proteines', n: 'Cookies', cat: 'gourmandises', t: W(15), keys: ['cookie proteine', 'protein cookie'] },
  { id: 'chocolat-noir', n: 'Chocolat noir', cat: 'gourmandises', t: 15, keys: ['chocolat', 'chocolat noir'] },
  { id: 'beurre-cacahuete', n: 'Beurre de cacahuète', cat: 'gourmandises', zone: 'portes', alt: ['e1'], t: 12, keys: ['beurre de cacahuete', 'cacahuete', 'peanut', 'skippy'] },
  { id: 'barre-chocolat', n: 'Barre chocolatée', cat: 'gourmandises', t: W(14), keys: ['barre chocolatee', 'barre chocolat', 'barre au chocolat', 'kinder', 'kinder country', 'kinder bueno', 'bueno', 'kinder maxi', 'mars', 'snickers', 'twix', 'bounty', 'kit kat', 'kitkat', 'lion', 'balisto', 'milky way', 'toblerone', 'crunch', 'nuts'] },
  { id: 'biscuits-chocolat', n: 'Biscuits au chocolat', cat: 'gourmandises', t: W(17), keys: ['biscuit chocolat', 'biscuit au chocolat', 'biscuit fourre', 'prince', 'bn', 'choco bn', 'oreo', 'pepito', 'petit ecolier', 'pims', 'delichoc', 'cookie'] },
  { id: 'petits-beurre', n: 'Petits-beurre', cat: 'gourmandises', t: W(17), keys: ['petit beurre', 'biscuit', 'biscuit sec', 'sable', 'speculoos', 'galette bretonne', 'st michel', 'saint michel', 'palet breton', 'boudoir', 'langue de chat'] },
  { id: 'bonbons', n: 'Bonbons', cat: 'gourmandises', t: 17, keys: ['bonbon', 'haribo', 'dragibus', 'tagada', 'fraise tagada', 'carambar', 'chewing gum', 'reglisse', 'guimauve', 'marshmallow', 'sucette', 'confiserie', 'smarties', 'm m', 'skittles', 'pastille', 'crocodile', 'nougat', 'pate de fruit', 'caramel', 'praline', 'dragee', 'calisson', 'barbe a papa'] },
  { id: 'chocolat-lait', n: 'Chocolat au lait', cat: 'gourmandises', t: 15, keys: ['chocolat au lait', 'chocolat lait', 'chocolat blanc', 'milka', 'kinder chocolat'] },
  { id: 'madeleines', n: 'Madeleines', cat: 'gourmandises', t: W(16), keys: ['madeleine', 'gateau', 'cake', 'quatre quarts', 'savane', 'financier', 'marbre', 'gateau au yaourt', 'pain d epices'] },
  { id: 'gaufres', n: 'Gaufres', cat: 'gourmandises', t: W(18), keys: ['gaufre', 'gaufrette', 'waffle'] },
  { id: 'muffins', n: 'Muffins', cat: 'gourmandises', t: W(14), keys: ['muffin', 'brownie', 'cupcake', 'gateau au chocolat', 'fondant au chocolat', 'moelleux au chocolat'] },
  { id: 'barre-cereales', n: 'Barre de céréales', cat: 'gourmandises', t: W(14), keys: ['barre de cereales', 'barre cereales', 'barre aux cereales', 'grany', 'nature valley', 'barre granola', 'barre muesli', 'barre aux fruits'] },
  { id: 'galettes-riz', n: 'Galettes de riz', cat: 'snacks', t: 17, keys: ['galettes de riz', 'galette de riz', 'galette'] },
  { id: 'chips', n: 'Chips', cat: 'snacks', t: 20, keys: ['chips', 'pringles', 'lays', 'doritos', 'monster munch', 'curly', 'tortilla chips'] },
  { id: 'popcorn', n: 'Pop-corn', cat: 'snacks', t: 15, keys: ['pop corn', 'popcorn'] },
  { id: 'crackers', n: 'Crackers', cat: 'snacks', t: W(16), keys: ['cracker', 'biscuit aperitif', 'tuc'] },
  { id: 'bretzels', n: 'Bretzels', cat: 'snacks', t: 19, keys: ['bretzel', 'pretzel'] },
  { id: 'houmous', n: 'Houmous', cat: 'sauces', zone: 'e2', alt: ['portes', 'e1'], t: 9, keys: ['houmous', 'hummus', 'houmos', 'tarama', 'caviar d aubergine', 'dip'] },
  // desserts
  { id: 'compote', n: 'Compote', cat: 'desserts', t: 6, keys: ['compote', 'pom pote', 'pom potes'] },
  { id: 'pudding-proteine', n: 'Pudding protéiné', cat: 'desserts', t: 8, keys: ['pudding proteine', 'protein pudding'] },
  { id: 'mousse-proteinee', n: 'Mousse au chocolat', cat: 'desserts', t: 8, keys: ['mousse proteinee', 'mousse au chocolat proteinee'] },
  { id: 'glace-proteinee', n: 'Glace', cat: 'desserts', t: 12, keys: ['glace proteinee', 'creme glacee proteinee', 'protein ice cream'] },
  { id: 'creme-dessert', n: 'Crème dessert', cat: 'desserts', t: W(14), keys: ['creme dessert', 'danette', 'flan', 'liegeois', 'riz au lait', 'semoule au lait', 'creme au chocolat', 'creme chocolat', 'creme a la vanille', 'creme vanille', 'creme caramel', 'creme brulee', 'ile flottante', 'panna cotta', 'mont blanc', 'dessert lacte', 'pudding', 'mousse au chocolat', 'mousse'] },
  { id: 'eclair', n: 'Pâtisserie', cat: 'desserts', t: W(15), keys: ['eclair', 'patisserie', 'tarte', 'tartelette', 'mille feuille', 'paris brest', 'religieuse', 'chou a la creme', 'profiterole', 'flan patissier', 'macaron', 'beignet', 'donut', 'churros', 'baba au rhum', 'fraisier', 'meringue', 'galette des rois', 'kouign amann', 'canele'] },
  { id: 'glace-baton', n: 'Glace', cat: 'desserts', t: 15, keys: ['glace', 'creme glacee', 'sorbet', 'esquimau', 'magnum', 'cornetto', 'batonnet glace', 'ben jerry', 'haagen dazs', 'glace a l eau', 'calippo', 'cone glace'] },
  { id: 'confiture', n: 'Confiture', cat: 'sauces', alt: ['e1'], t: 11, keys: ['confiture'] },
  // sauces et condiments
  { id: 'huile-olive', n: 'Huile d’olive', cat: 'sauces', t: 27, keys: ['huile'], seed: 'f13' },
  { id: 'ketchup', n: 'Ketchup', cat: 'sauces', t: 19, keys: ['ketchup', 'sauce barbecue', 'barbecue', 'bbq', 'sauce bbq'] },
  { id: 'mayonnaise', n: 'Mayonnaise', cat: 'sauces', t: 19, keys: ['mayonnaise', 'mayo', 'sauce', 'sauce blanche', 'sauce algerienne', 'samourai', 'sauce burger', 'bearnaise', 'hollandaise', 'aioli', 'sauce fromagere', 'sauce curry', 'remoulade', 'tartare sauce'] },
  { id: 'moutarde', n: 'Moutarde', cat: 'sauces', t: 10, keys: ['moutarde'] },
  { id: 'sauce-piquante', n: 'Sauce piquante', cat: 'sauces', t: 14, keys: ['sauce piquante', 'tabasco', 'sriracha', 'harissa', 'piment', 'epice', 'poivre', 'paprika', 'cumin', 'curry en poudre', 'herbes de provence', 'cannelle', 'gingembre', 'curcuma'] },
  { id: 'pesto', n: 'Pesto', cat: 'sauces', t: 9, keys: ['pesto', 'sauce pesto'] },
  { id: 'sauce-soja', n: 'Sauce soja', cat: 'sauces', t: 15, keys: ['sauce soja', 'soja sale', 'tamari', 'teriyaki'] },
  { id: 'vinaigrette', n: 'Vinaigrette', cat: 'sauces', t: 19, keys: ['vinaigrette', 'sauce salade', 'vinaigre', 'balsamique', 'creme balsamique'] },
  { id: 'sauce-tomate', n: 'Sauce tomate', cat: 'sauces', t: 14, keys: ['sauce tomate', 'coulis', 'passata', 'tomate concassee', 'bolognaise', 'sauce bolognaise', 'napolitaine', 'arrabbiata', 'puree de tomate', 'concentre de tomate'] },
  { id: 'olives', n: 'Olives', cat: 'sauces', t: 13, keys: ['olive', 'tapenade'] },
  { id: 'lait-coco', n: 'Lait de coco', cat: 'sauces', t: 11, keys: ['lait de coco', 'creme de coco', 'noix de coco', 'coco'] },
  // boissons
  { id: 'eau', n: 'Eau', cat: 'boissons', t: 22, keys: ['eau', 'eau gazeuse', 'eau petillante', 'perrier', 'san pellegrino', 'evian', 'vittel', 'badoit', 'volvic', 'cristaline', 'contrex', 'hepar'] },
  { id: 'jus-orange', n: 'Jus d’orange', cat: 'boissons', t: 21, keys: ['jus d orange', 'jus de fruit', 'jus', 'nectar', 'tropicana', 'oasis', 'capri sun'] },
  { id: 'boisson-amande', n: 'Boisson végétale', cat: 'boissons', t: 22, keys: ['lait d amande', 'boisson amande', 'boisson vegetale', 'lait vegetal', 'lait d avoine', 'lait de soja', 'boisson soja', 'boisson avoine'] },
  { id: 'the-glace', n: 'Thé glacé', cat: 'boissons', t: 21, keys: ['the glace', 'ice tea', 'iced tea', 'the', 'infusion', 'tisane', 'kombucha', 'the vert', 'the noir', 'matcha', 'verveine', 'camomille'] },
  { id: 'grind-energy', n: 'Boisson énergisante', cat: 'boissons', t: 14, keys: ['energy', 'energisante', 'red bull', 'redbull', 'monster', 'boisson energetique'] },
  { id: 'cafe', n: 'Café', cat: 'boissons', t: 15, keys: ['cafe', 'expresso', 'espresso', 'cappuccino', 'latte', 'cafe au lait', 'americano', 'macchiato', 'mocha', 'frappuccino', 'starbucks'] },
  { id: 'biere', n: 'Bière', cat: 'boissons', t: 21, keys: ['biere', 'panache', 'heineken', 'kronenbourg', '1664', 'leffe', 'desperados', 'corona', 'grimbergen', 'affligem', 'pelforth', 'carlsberg', 'hoegaarden', 'ipa'] },
  { id: 'vin', n: 'Vin', cat: 'boissons', t: 28, keys: ['vin', 'vin rouge', 'vin blanc', 'vin rose', 'champagne', 'cidre', 'sangria', 'porto', 'martini', 'kir', 'prosecco', 'spritz', 'aperol', 'muscat', 'whisky', 'vodka', 'rhum', 'pastis', 'ricard', 'gin', 'tequila', 'cognac', 'armagnac', 'calvados', 'liqueur', 'cocktail', 'mojito', 'margarita', 'punch', 'aperitif', 'alcool', 'digestif', 'limoncello'] },
  { id: 'sirop', n: 'Sirop', cat: 'boissons', t: 23, keys: ['sirop', 'grenadine', 'diabolo', 'teisseire'] },
  { id: 'soda', n: 'Soda', cat: 'boissons', t: 12, keys: ['soda', 'coca', 'coca cola', 'cola', 'pepsi', 'fanta', 'sprite', 'orangina', 'schweppes', 'limonade', '7up', 'dr pepper', 'boisson gazeuse', 'ginger ale', 'tonic'] },
  { id: 'soda-zero', n: 'Soda zéro', cat: 'boissons', t: 12, keys: ['soda zero', 'coca zero', 'coca cola zero', 'coca light', 'coca cola light', 'pepsi max', 'pepsi zero', 'fanta zero', 'sprite zero', 'orangina zero', 'schweppes zero', 'cola zero', 'zero sucre'] },
  { id: 'isotonique', n: 'Boisson isotonique', cat: 'boissons', t: 21, keys: ['isotonique', 'powerade', 'gatorade', 'aquarius', 'boisson de l effort', 'boisson sportive'] },
  { id: 'smoothie', n: 'Smoothie', cat: 'boissons', t: 17, keys: ['smoothie', 'milkshake', 'innocent'] },
  // fruits frais
  { id: 'bananes', n: 'Bananes', cat: 'fruits', t: 17, keys: ['banane'], seed: 'f9' },
  { id: 'pommes', n: 'Pommes', cat: 'fruits', t: W(16), keys: ['pomme'], seed: 'f10' },
  { id: 'fraises', n: 'Fraises', cat: 'fruits', t: W(15), keys: ['fraise'] },
  { id: 'myrtilles', n: 'Myrtilles', cat: 'fruits', t: W(13), keys: ['myrtille', 'fruits rouges'] },
  { id: 'oranges', n: 'Oranges', cat: 'fruits', t: 18, keys: ['orange', 'clementine', 'mandarine', 'kumquat', 'pomelo'] },
  { id: 'kiwis', n: 'Kiwis', cat: 'fruits', t: W(15), keys: ['kiwi'] },
  { id: 'raisin', n: 'Raisin', cat: 'fruits', t: W(15), keys: ['raisin', 'grappe', 'litchi', 'longane'] },
  { id: 'poires', n: 'Poires', cat: 'fruits', t: 14, keys: ['poire', 'nashi', 'coing'] },
  { id: 'ananas', n: 'Ananas', cat: 'fruits', t: 26, keys: ['ananas'] },
  { id: 'mangue', n: 'Mangue', cat: 'fruits', t: W(15), keys: ['mangue', 'papaye', 'fruit de la passion', 'maracuja', 'goyave', 'fruit exotique'] },
  { id: 'peches', n: 'Pêches', cat: 'fruits', t: W(15), keys: ['peche', 'nectarine', 'brugnon', 'abricot', 'prune', 'mirabelle', 'reine claude', 'quetsche', 'figue', 'kaki'] },
  { id: 'framboises', n: 'Framboises', cat: 'fruits', t: W(14), keys: ['framboise', 'mure', 'groseille', 'cassis', 'fruits des bois', 'grenade', 'rhubarbe', 'salade de fruits', 'fruits rouges melanges'] },
  { id: 'melon', n: 'Melon', cat: 'fruits', t: W(16), keys: ['melon'] },
  { id: 'pasteque', n: 'Pastèque', cat: 'fruits', t: W(20), keys: ['pasteque'] },
  { id: 'cerises', n: 'Cerises', cat: 'fruits', t: W(13), keys: ['cerise', 'griotte'] },
  { id: 'citrons', n: 'Citrons', cat: 'fruits', t: W(14), keys: ['citron', 'citron vert', 'lime', 'jus de citron', 'pamplemousse', 'yuzu'] },
  // légumes
  { id: 'avocat', n: 'Avocat', cat: 'legumes', t: W(16), keys: ['avocat', 'guacamole'], seed: 'f22' },
  { id: 'brocoli', n: 'Brocoli', cat: 'legumes', t: W(18), keys: ['brocoli', 'artichaut'] },
  { id: 'tomates', n: 'Tomates', cat: 'legumes', t: W(18), keys: ['tomate'] },
  { id: 'carottes', n: 'Carottes', cat: 'legumes', t: 20, keys: ['carotte', 'betterave', 'radis', 'navet', 'panais', 'topinambour', 'celeri rave', 'rutabaga', 'legume racine'] },
  { id: 'poivrons', n: 'Poivrons', cat: 'legumes', t: W(18), keys: ['poivron'] },
  { id: 'concombre', n: 'Concombre', cat: 'legumes', t: W(18), keys: ['concombre', 'cornichon'] },
  { id: 'laitue', n: 'Salade', cat: 'legumes', t: W(18), keys: ['salade verte', 'laitue', 'mache', 'roquette', 'mesclun', 'iceberg', 'batavia', 'romaine', 'jeunes pousses', 'feuille de chene', 'cresson', 'scarole', 'frisee', 'salade iceberg', 'salade romaine', 'salade batavia', 'salade mache', 'salade roquette', 'salade feuille de chene', 'salade frisee', 'salade laitue', 'endive', 'chicoree'] },
  { id: 'courgettes', n: 'Courgettes', cat: 'legumes', t: W(20), keys: ['courgette'] },
  { id: 'haricots-verts', n: 'Haricots verts', cat: 'legumes', t: W(18), keys: ['haricots verts', 'haricot vert', 'haricots plats', 'haricot beurre'] },
  { id: 'champignons', n: 'Champignons', cat: 'legumes', t: W(17), keys: ['champignon', 'cepe', 'girolle', 'pleurote', 'shiitake'] },
  { id: 'epinards', n: 'Épinards', cat: 'legumes', t: 19, keys: ['epinard', 'jeunes pousses d epinard', 'pousses d epinard', 'blette'] },
  { id: 'oignons', n: 'Oignons et ail', cat: 'legumes', t: W(16), keys: ['oignon', 'ail', 'gousse d ail', 'echalote', 'oignon rouge', 'oignon nouveau', 'cebette'] },
  { id: 'aubergines', n: 'Aubergines', cat: 'legumes', t: W(19), keys: ['aubergine'] },
  { id: 'chou-fleur', n: 'Chou-fleur', cat: 'legumes', t: W(18), keys: ['chou fleur', 'chou', 'chou rouge', 'chou blanc', 'chou vert', 'chou de bruxelles', 'romanesco', 'kale'] },
  { id: 'petits-pois', n: 'Petits pois', cat: 'legumes', t: 19, keys: ['petit pois', 'pois gourmand', 'pois mange tout', 'edamame'] },
  { id: 'poireaux', n: 'Poireaux', cat: 'legumes', t: 28, keys: ['poireau', 'asperge', 'fenouil', 'celeri', 'celeri branche'] },
  { id: 'poelee-legumes', n: 'Poêlée de légumes', cat: 'legumes', t: 19, keys: ['poelee', 'poelee de legumes', 'legumes surgeles', 'wok de legumes', 'jardiniere', 'macedoine', 'ratatouille', 'legume', 'melange de legumes', 'legumes grilles', 'legumes vapeur', 'julienne'] },
  { id: 'butternut', n: 'Butternut', cat: 'legumes', t: 22, keys: ['butternut', 'courge', 'potiron', 'citrouille', 'potimarron', 'patisson'] },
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
// Noms d'un seul mot qu'un mot-clé confondrait : « Pâté » (et non « pâte »), « Rosé », « Salade » (verte)
const EXACT = { pate: 'pate', rose: 'vin', rouge: 'vin', salade: 'laitue' };
export function reconnaitre(nom) {
  const n = normalise(nom);
  if (!n) return null;
  if (EXACT[n]) return EXACT[n];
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
