// Des noms d'aliments tels qu'on les note dans une appli de suivi en France : produits de base, marques,
// plats, boissons. Sert à mesurer combien trouvent une illustration dans le frigo.
// Liste écrite avant d'élargir les mots-clés, pour ne pas la caler sur eux.
export const NOMS_COURANTS = [
  // petit-déjeuner, boulangerie
  'Pain complet', 'Pain de mie complet', 'Baguette', 'Pain aux céréales', 'Pain de seigle', 'Pain d’épices', 'Croissant', 'Pain au chocolat',
  'Brioche tranchée', 'Biscottes', 'Céréales Chocapic', 'Corn flakes', 'Muesli', 'Granola maison', 'Flocons d’avoine', 'Porridge', 'Pancakes',
  'Crêpe', 'Gaufre', 'Tartine beurre confiture', 'Confiture de fraises', 'Miel', 'Nutella', 'Beurre doux', 'Margarine', 'Chocolat chaud',
  'Café noir', 'Café au lait', 'Cappuccino', 'Thé vert', 'Infusion', 'Jus d’orange pressé', 'Jus de pomme', 'Lait demi-écrémé', 'Lait d’avoine',
  'Lait de soja', 'Yaourt nature', 'Yaourt grec', 'Skyr vanille', 'Fromage blanc 0%', 'Compote de pommes',
  // viandes, poissons, protéines
  'Blanc de poulet', 'Cuisse de poulet', 'Poulet rôti', 'Escalope de dinde', 'Steak haché 5%', 'Steak haché 15%', 'Entrecôte', 'Bavette',
  'Rôti de bœuf', 'Côte de porc', 'Filet mignon de porc', 'Rôti de porc', 'Escalope de veau', 'Gigot d’agneau', 'Merguez', 'Chipolatas',
  'Saucisse de Toulouse', 'Magret de canard', 'Lapin à la moutarde', 'Jambon blanc', 'Jambon cru', 'Bacon', 'Lardons', 'Chorizo', 'Saucisson',
  'Rillettes', 'Pâté', 'Foie gras', 'Œufs', 'Œufs durs', 'Omelette', 'Blancs d’œufs', 'Saumon', 'Saumon fumé', 'Pavé de saumon',
  'Thon en boîte', 'Steak de thon', 'Cabillaud', 'Colin', 'Lieu noir', 'Merlu', 'Dorade', 'Bar', 'Truite', 'Sardines à l’huile', 'Maquereau',
  'Crevettes', 'Moules', 'Calamars', 'Gambas', 'Noix de Saint-Jacques', 'Surimi', 'Tofu', 'Tempeh', 'Seitan', 'Steak végétal', 'Falafel',
  'Lentilles corail', 'Pois chiches', 'Haricots rouges', 'Haricots blancs', 'Edamame',
  // féculents
  'Riz basmati', 'Riz complet', 'Riz thaï', 'Pâtes complètes', 'Spaghetti', 'Penne', 'Tagliatelles', 'Nouilles chinoises', 'Quinoa',
  'Boulgour', 'Semoule', 'Couscous', 'Blé', 'Polenta', 'Pommes de terre', 'Patate douce', 'Purée de pommes de terre', 'Frites', 'Potatoes',
  'Gnocchi', 'Pain pita', 'Tortilla', 'Wrap', 'Galette de sarrasin', 'Galettes de riz', 'Riz au lait', 'Farine', 'Maïzena',
  // légumes
  'Brocoli', 'Haricots verts', 'Courgette', 'Aubergine', 'Poivron rouge', 'Tomates cerises', 'Concombre', 'Carottes', 'Carottes râpées',
  'Salade verte', 'Laitue', 'Mâche', 'Roquette', 'Épinards', 'Champignons de Paris', 'Oignon', 'Ail', 'Poireau', 'Chou-fleur', 'Chou rouge',
  'Choux de Bruxelles', 'Petits pois', 'Maïs', 'Betterave', 'Radis', 'Céleri', 'Fenouil', 'Asperges', 'Artichaut', 'Endive', 'Potiron',
  'Butternut', 'Avocat', 'Cornichons', 'Légumes surgelés', 'Ratatouille', 'Poêlée de légumes', 'Soupe de légumes', 'Gaspacho', 'Navet', 'Patisson',
  // fruits
  'Pomme', 'Poire', 'Banane', 'Orange', 'Clémentine', 'Mandarine', 'Pamplemousse', 'Citron', 'Kiwi', 'Fraises', 'Framboises', 'Myrtilles',
  'Mûres', 'Cerises', 'Raisin', 'Melon', 'Pastèque', 'Ananas', 'Mangue', 'Papaye', 'Fruit de la passion', 'Litchi', 'Grenade', 'Figue',
  'Abricot', 'Pêche', 'Nectarine', 'Prune', 'Dattes', 'Abricots secs', 'Pruneaux', 'Raisins secs', 'Compote', 'Salade de fruits', 'Smoothie',
  // laitiers, fromages
  'Emmental', 'Comté', 'Gruyère râpé', 'Parmesan', 'Mozzarella', 'Burrata', 'Feta', 'Halloumi', 'Camembert', 'Brie', 'Roquefort', 'Chèvre',
  'Raclette', 'Reblochon', 'Babybel', 'Vache qui rit', 'Kiri', 'Boursin', 'Saint Môret', 'Cottage cheese', 'Ricotta', 'Mascarpone',
  'Crème fraîche', 'Crème liquide', 'Lait entier', 'Lait écrémé', 'Kéfir', 'Yaourt aux fruits', 'Danette', 'Flan', 'Crème dessert',
  'Petit suisse', 'Activia', 'Fromage blanc', 'Fromage', 'Tomme de brebis', 'Fromage de brebis',
  // snacks, sucré
  'Amandes', 'Noix', 'Noix de cajou', 'Pistaches', 'Noisettes', 'Cacahuètes', 'Beurre de cacahuète', 'Mélange de noix', 'Chips', 'Pringles',
  'Popcorn', 'Crackers', 'Bretzels', 'Tuc', 'Biscuits apéritif', 'Olives', 'Houmous', 'Guacamole', 'Tzatziki', 'Barre protéinée',
  'Barre de céréales', 'Kinder Bueno', 'Kinder Country', 'Mars', 'Snickers', 'Twix', 'KitKat', 'Chocolat noir 70%', 'Chocolat au lait',
  'Milka', 'M&M’s', 'Haribo', 'Bonbons', 'Carambar', 'Prince', 'BN', 'Oreo', 'Petit beurre', 'Cookies', 'Madeleines', 'Brownie', 'Muffin',
  'Gâteau au chocolat', 'Tarte aux pommes', 'Éclair', 'Macarons', 'Glace vanille', 'Magnum', 'Sorbet', 'Crème glacée', 'Pudding protéiné',
  'Mousse au chocolat', 'Gaufrette', 'Meringue', 'Nougat', 'Pâte de fruits', 'Caramel', 'Chantilly', 'Speculoos', 'Pain d’épices',
  // sauces, condiments, épicerie
  'Huile d’olive', 'Huile de colza', 'Vinaigrette', 'Vinaigre balsamique', 'Mayonnaise', 'Ketchup', 'Moutarde', 'Sauce soja', 'Sauce tomate',
  'Pesto', 'Sauce piquante', 'Sriracha', 'Sauce barbecue', 'Sauce blanche', 'Sauce algérienne', 'Sauce samouraï', 'Sauce curry', 'Sel',
  'Poivre', 'Sucre', 'Édulcorant', 'Sirop d’érable', 'Bouillon cube', 'Épices',
  // boissons
  'Eau', 'Eau gazeuse', 'Perrier', 'Coca-Cola', 'Coca zéro', 'Pepsi Max', 'Fanta', 'Sprite', 'Orangina', 'Ice Tea', 'Lipton Ice Tea',
  'Red Bull', 'Monster', 'Jus de raisin', 'Jus multifruits', 'Kombucha', 'Bière', 'Vin rouge', 'Vin blanc', 'Rosé', 'Champagne', 'Cidre',
  'Whisky', 'Vodka', 'Rhum', 'Pastis', 'Cocktail', 'Mojito', 'Spritz', 'Café', 'Thé', 'Tisane', 'Lait de coco', 'Boisson protéinée',
  'Shaker whey', 'Gatorade', 'Powerade',
  // compléments
  'Whey protéine', 'Caséine', 'Créatine', 'BCAA', 'Oméga 3', 'Multivitamines', 'Magnésium', 'Gainer', 'Pré-workout', 'Crème de riz',
  'Collagène', 'Protéine végétale',
  // plats
  'Bowl poulet riz', 'Poke bowl', 'Buddha bowl', 'Salade César', 'Salade niçoise', 'Taboulé', 'Pizza margherita', 'Burger', 'Cheeseburger',
  'Big Mac', 'Tacos', 'Kebab', 'Sandwich jambon beurre', 'Croque-monsieur', 'Panini', 'Hot-dog', 'Wrap poulet', 'Quiche lorraine', 'Lasagnes',
  'Gratin dauphinois', 'Hachis parmentier', 'Tartiflette', 'Fondue', 'Cassoulet', 'Choucroute', 'Blanquette de veau', 'Bœuf bourguignon',
  'Pot-au-feu', 'Couscous royal', 'Tajine', 'Paella', 'Risotto', 'Curry de poulet', 'Chili con carne', 'Poulet tikka masala', 'Riz cantonais',
  'Nems', 'Sushis', 'Maki', 'Ramen', 'Pad thaï', 'Nouilles sautées', 'Bo bun', 'Pho', 'Spaghetti bolognaise', 'Pâtes carbonara',
  'Pâtes au pesto', 'Raviolis', 'Œufs brouillés', 'Croque madame', 'Fish and chips', 'Nuggets', 'Cordon bleu', 'Steak frites', 'Poulet frites',
  'Soupe', 'Velouté de potiron', 'Plat du jour', 'Menu Best Of', 'Repas maison', 'Crêpe complète', 'Galette complète', 'Dahl de lentilles',
  'Lentilles saucisses', 'Purée jambon', 'Gratin de courgettes', 'Samoussa', 'Moussaka', 'Lasagnes végétariennes', 'Tarte salée',
];
