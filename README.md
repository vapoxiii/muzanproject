# MON-SUIVI

Suivi entraînement, nutrition, mesures et photos — app web installable sur l’écran d’accueil.
Version 2 : même app à l’écran, mais un vrai projet derrière.

- **Données sur le téléphone** dans IndexedDB (plus de limite de 5 Mo), photos en vrais fichiers.
  Reprise automatique des données de l’ancienne version au premier lancement.
- **Compte facultatif** (Supabase, hébergé dans l’UE) : sauvegarde et synchronisation entre appareils,
  connexion par code reçu par e-mail. Sans compte, tout reste en local, comme avant.
- **IA côté serveur** : l’analyse des repas passe par une fonction serveur avec la clé du projet et un
  quota par jour (gratuit 3, Pro 20, Pro+ illimité). La clé personnelle reste possible.
- **Hors ligne** : l’app s’ouvre sans réseau ; une nouvelle version s’installe au démarrage suivant.
- **Programme modifiable** : 352 exercices de musculation, classés par portion ou fonction travaillée
  (longue portion du biceps, haut des pectoraux…), séances et jours au choix, séries, répétitions et repos
  réglés au curseur. Ou construit avec le coach : ses questions, puis ses séances, où l’on choisit chaque
  exercice parmi ceux qui travaillent pareil. En séance : charges et répétitions notées série par série, pré-remplies
  avec la dernière fois, minuteur de repos, records.

---

## 1. Mettre la nouvelle version en ligne (sans compte)

1. **Avant tout**, dans l’app actuelle : Profil → *Exporter mes données*, et garde le fichier.
2. Mets le contenu de ce dossier **dans le même dépôt GitHub** que l’app actuelle (remplace les fichiers).
   Même dépôt = même adresse : l’icône de l’écran d’accueil ouvre la nouvelle version et les données sont
   reprises toutes seules. L’ancienne adresse `…/mon-suivi-app.html` continue de fonctionner.
3. Sur GitHub : *Settings → Pages → Source : GitHub Actions*. À chaque envoi sur `main`, le workflow
   `.github/workflows/deploy.yml` vérifie, construit et publie.
4. Si les données n’apparaissent pas (autre adresse, autre appareil) : Profil → *Importer une sauvegarde*
   avec le fichier exporté à l’étape 1. Le format est le même dans les deux sens.

L’ancien `localStorage` n’est pas effacé : revenir à l’ancienne version reste possible.

## 2. Activer les comptes (Supabase)

1. **Projet** : sur supabase.com, *New project*, région **Europe (Paris ou Francfort)**.
2. **Base** : *SQL Editor* → colle le contenu de `supabase/migrations/20261026120000_comptes_synchro_ia.sql` → *Run*,
   puis, dans une nouvelle requête, celui de `supabase/migrations/20261118120000_social.sql` (le Social) → *Run*,
   puis celui de `supabase/migrations/20261210120000_personnage.sql` (dessins du personnage) → *Run*,
   puis `supabase/migrations/20261223120000_ia_remboursement.sql` (analyses rendues) et
   `supabase/migrations/20261223180000_ren_ia.sql` (Ren IA : messages par jour) → *Run*.
   Les scripts peuvent être rejoués sans risque. Le Social déjà en place avec seulement le premier script :
   lance juste le second.
3. **Connexion par code** : *Authentication → Emails → Templates*. Dans **Magic Link** et dans
   **Confirm signup**, remplace le contenu par un message qui contient le code, par exemple :

   ```html
   <h2>Ton code Grind</h2>
   <p>Saisis ce code dans l’app : <strong style="font-size:24px">{{ .Token }}</strong></p>
   <p>Il est valable une heure. Si tu n’as rien demandé, ignore ce message.</p>
   ```

   Garde la longueur du code à 6 chiffres (*Authentication → Providers → Email*).
4. **Fonctions serveur** (IA des repas, suppression de compte, personnage dessiné, Ren IA), avec la CLI Supabase :

   ```sh
   npx supabase login
   npx supabase link --project-ref <reference-du-projet>
   npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-... OPENAI_API_KEY=sk-... ALLOWED_ORIGINS=https://<ton-compte>.github.io
   npx supabase functions deploy
   ```

   (Mets la référence du projet dans `supabase/config.toml`. `verify_jwt = false` y est voulu : le jeton
   est vérifié dans la fonction.) Le personnage est dessiné par OpenAI (`gpt-image-2.6-sunburst` : il sait rendre
   un fond transparent) ; l'organisation OpenAI doit être **vérifiée** pour ses modèles d'image
   (*Settings → Organization → General*). Réglages facultatifs : `AVATAR_MODEL`, `AVATAR_QUALITY`
   (`low`, `medium` par défaut, `high`), `AVATAR_ANALYSIS_MODEL` (`gpt-6.2-sol` par défaut : lit la
   carrure sur la photo avant le dessin). Ren IA (fonction `ren`) utilise la même clé `OPENAI_API_KEY` ;
   réglages facultatifs : `REN_MODEL` (`gpt-6-luna` par défaut), `REN_EFFORT` (`low` par défaut),
   `OPENAI_BASE_URL` (`https://eu.api.openai.com` pour un projet OpenAI en Europe).
5. **Brancher l’app** : *Project Settings → API* → URL du projet et clé *anon* (ou *publishable*).
   Sur GitHub : *Settings → Secrets and variables → Actions → Variables* :
   `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`. Relance le workflow. Le bloc **Compte** apparaît
   en haut du Profil.
6. **Ton offre** : une fois connecté une première fois, dans le *SQL Editor* :

   ```sql
   update public.profiles set plan = 'pro_plus'
   where id = (select id from auth.users where email = 'ton@adresse.fr');
   ```

7. **Offre gratuite de Supabase** : un projet sans activité pendant une semaine est mis en pause.
   L’app continue de marcher en local ; la synchronisation reprend quand le projet est relancé
   (bouton *Restore* dans le tableau de bord).
8. **Avant d’ouvrir à d’autres personnes** : l’envoi d’e-mails par défaut de Supabase est très limité
   (quelques messages par heure, destinataires restreints). Configure un SMTP (*Authentication → SMTP*,
   ex. Resend), et relis `public/confidentialite.html` (projet de notice, points « à vérifier »).

## 3. Ce qui change à l’usage

- Rien à l’écran, sauf le bloc **Compte** du Profil (seulement si Supabase est configuré).
- **Nouveau téléphone** : à l’accueil, *J’ai déjà un compte ou une sauvegarde*, puis le code reçu par e-mail.
- **Synchronisation** : automatique (après chaque modification, au retour dans l’app, au retour du réseau).
  Sans réseau, les changements attendent. Si la même donnée a été modifiée sur deux appareils, les deux
  versions sont fusionnées (repas, mesures, coches… rien n’est écrasé) ; pour une valeur simple, la
  modification la plus récente l’emporte. Une copie de sécurité locale est faite avant la première
  synchronisation d’un téléphone qui avait déjà ses propres données.
- **Photos** : restent sur le téléphone tant que tu n’actives pas *Photos → Compte* dans le Profil.
- **Personnage dessiné** (Profil → *Mon personnage*, ou à l’onboarding) : on règle sa silhouette et son
  style comme dans un jeu, photo facultative (18 ans et plus), puis Ren le dessine (fonction `avatar`,
  OpenAI). Seule une description en mots part (jamais les mesures en chiffres ni le prénom) ; la photo
  n’est pas gardée ; le dessin reste sur le téléphone (non synchronisé). Le corps dessiné est le vrai :
  même masse grasse (RFM avec le dernier tour de taille, sinon IMC, âge et sexe) et même masse musculaire
  (FFMI, bornée par l’ancienneté en musculation), traduites en mots. Avec une photo, la fonction lit
  d’abord la carrure sur la photo (modèle de vision, sortie JSON imposée, rien de gardé chez OpenAI) et, si
  la photo montre le corps, remplace la ligne « BODY READING » du profil par la sienne
  (`supabase/functions/_shared/perso-corps.js`, partagé par l’app et la fonction). Le prompt de Grind
  (« one-shot », `src/core/perso-prompt.js`) : la photo dit QUI (visage, corps, tenue), l’image de
  référence de style, toujours la même, dit COMMENT (anime shonen d’action sombre, encre marquée, ombres contrastées) ; sans
  photo, la description choisie (teint, cheveux, carrure, tenue, dont torse nu pour les hommes). Il
  interdit d’idéaliser. 3 dessins par mois en gratuit,
  10 en Pro, illimité en Pro+ ; un dessin raté ou refusé n’est pas compté.
- **Analyse IA** : avec un compte, plus besoin de clé (3 analyses par jour en gratuit). Avec une clé
  personnelle enregistrée, c’est elle qui est utilisée, sans quota.
- **Photo du plat** (*Nutrition → Repas → Photo*, ou *Décrire → Prendre le plat en photo*) : la photo,
  réduite à 1024 px en JPEG, part avec la demande ; l’IA liste les aliments qu’elle voit (ceux qu’elle
  devine, comme l’huile de cuisson, décochés d’office) et pose une question de quantité par aliment
  (petite, moyenne, grande, curseur précis ou produit scanné). On décoche ce qui n’est pas dans
  l’assiette ; le total se met à jour, puis le repas s’ajoute à la journée. Une photo compte pour une
  analyse. Elle n’est gardée nulle part (ni dans l’app, ni sur le serveur, ni dans les journaux).
- **Décrire un repas** (lot 5) : l’IA lit la description aliment par aliment, comme une photo ; chaque
  aliment dit d’où vient sa valeur (*quantité donnée*, *quantité estimée*, *mes aliments*, *produit
  scanné*) et le total porte « Estimation de l’IA » tant qu’une valeur vient d’elle. *Avec mon aliment*
  remplace l’estimation par les valeurs d’un aliment de *Mes aliments* pour les mêmes grammes ;
  *Ajouter un aliment oublié* en prend un dans la liste, sans appel à l’IA. En tapant, ce qui est déjà
  dans *Mes aliments* (une recette, un repas habituel) se note en un toucher, sans analyse. La même photo
  ou la même description dans les 30 minutes reprend l’analyse déjà faite (pas de nouvel appel, pas
  d’analyse du quota).
- **Modèle IA** : Claude Haiku 5.5 (`claude-haiku-5-5`), dans l’app (clé personnelle) comme dans la
  fonction serveur, réflexion préalable coupée (même comportement qu’avec Haiku 4.5, coût et délai
  prévisibles), longueurs relevées de 30 % pour son découpage en jetons. Une demande refusée par l’IA le
  dit clairement et rend la description pour la reformuler. Le secret `AI_MODEL`, s’il est défini dans
  Supabase, remplace le modèle de la fonction serveur.
- **Repas analysé, aliment par aliment** : photo ou description, chaque aliment gardé devient sa ligne dans
  *Mes repas*, avec sa quantité (modifiable ensuite). Un aliment de *Mes aliments* ou un produit scanné se
  note tel quel ; une estimation de l’IA devient un aliment ponctuel, caché de *Mes aliments*. *Repas
  habituel* (coché d’office) garde aussi le repas entier en favori, sans le recopier s’il y est déjà.
- **Analyse inutilisable, non comptée** : une réponse de l’IA tronquée (longueur atteinte) ou refusée est
  rendue par la fonction serveur, sans son texte partiel, 3 fois par jour au plus et pour une demande de
  longueur normale (migration `20261223120000_ia_remboursement.sql`). L’app l’indique.
- **Créneaux de repas** : *Mes repas* se range en petit-déjeuner, déjeuner, collation et dîner (« sans
  créneau » pour ce qui a été noté avant). Un ajout tombe dans le créneau choisi dans *Ajouter un
  aliment* (ou la section d’où on l’ouvre), sinon celui de l’heure ; la quantité précise range un aliment
  dans un autre repas. Une entrée du journal garde `q` (le total) et prend `s`, ses portions par créneau :
  rien n’est réécrit, la synchronisation fusionne toujours par aliment.
- **Produit scanné en double** : le même code-barres scanné sur deux téléphones hors connexion ne fait
  plus qu’un aliment après la synchronisation (l’autre est caché, ses jours gardent leurs calories).
- **Catalogue d’aliments** (lot catalogue) : dans *Chercher*, dès deux lettres, sous *Mes aliments* : les
  aliments génériques de la **table Ciqual de l’Anses** (valeurs pour 100 g ; rangée dans l’app, chercher
  n’envoie rien), puis, à la demande, les **produits de marque d’Open Food Facts** (le nom cherché part chez
  Open Food Facts, 10 recherches par minute au plus). Un aliment choisi s’ouvre sur la fiche du scanner
  (quantité, portions) et rejoint *Mes aliments* en étant noté, avec sa source (`ciq` : code Ciqual, `bc` :
  code-barres) : jamais deux fois, même choisi sur deux téléphones. Ren IA cherche aussi dans le catalogue et
  peut proposer un de ses aliments ; il ne rejoint *Mes aliments* que si le repas est noté. La table livrée est
  **Ciqual 2025** (publiée le 3 novembre 2025, page *Téléchargement* de ciqual.anses.fr, Licence Ouverte : source
  et version citées dans l’app) : 3 304 aliments, sans les 39 aliments infantiles ni les 141 aliments sans
  valeur d’énergie dans la table (jamais recalculée) ; kcal à l’unité, le reste au dixième ; « traces » et
  « < x » comptent 0. Pour la mettre à jour : `python3 scripts/ciqual.py <fichier .xls ou .xlsx>` réécrit
  `public/data/ciqual.json` (xlrd ou openpyxl ; `--self-test` pour ses contrôles).
- **Parler à Ren** (lot 5, première version, sans IA) : dans *Nutrition*, sous la phrase du coach. Ren (ou
  Aya) répond avec la journée calculée par Grind : ce qui reste (calories, protéines, glucides, lipides),
  le bilan, la part de chaque repas, l’activité comptée, les valeurs d’un aliment de *Mes aliments*
  (« combien de protéines dans 200 g de poulet ? »). « J’ai mangé 200 g de poulet et 150 g de riz » : l’ajout est montré et chiffré,
  puis noté seulement après *Ajouter*. Un aliment inconnu se crée, ou se décrit à l’analyse IA
  existante. Sans Ren IA (ci-dessous), aucun appel à l’IA ; l’historique (20 messages) reste sur le téléphone, sans synchronisation.
- **La mémoire alimentaire de Ren** (lot 5 bis, sans IA) : « J’aime le poulet, je n’aime pas les champignons, je
  cuisine rarement plus de 20 minutes », « j’ai du riz, des œufs et du thon chez moi » : Ren montre ce qu’il a
  compris dans une carte *À retenir*, et ne l’enregistre qu’après *Retenir*. Une phrase incertaine devient une
  question ; une hypothèse (« si j’aimais… »), une question ou une phrase sur quelqu’un d’autre ne sont jamais
  retenues ; « ce soir » ne vaut que pour la soirée. Corriger (« en fait j’aime… ») et oublier (« oublie… »)
  passent par la même confirmation. *Ce que je sais* (en haut de la conversation) montre tout : préférences,
  habitudes (et ce qui est seulement observé dans le journal), aliments habituels, aliments disponibles avec
  leur statut (chez toi, sans doute encore là, à vérifier, épuisé) ; chaque ligne se corrige ou s’efface.
  « Qu’est-ce que je peux manger ce soir ? » : deux ou trois idées calculées par Grind (recette du livre, repas
  habituel ou assiette composée) avec ce qu’il y a chez soi, les goûts, le régime et le temps de cuisine ; sans
  stocks connus, Ren demande. « Je n’ai pas de thon », « autre chose », « plus rapide » adaptent les idées sans
  tout recommencer ; une idée se note d’un geste au bon créneau. « Qu’as-tu remarqué ? » : ce qui se répète dans
  le journal (14 jours, 5 jours notés au moins), sans jugement ni conclusion médicale. Le frigo montre les
  mêmes stocks (*Épuisé*, *J’en ai*) ; une recette peut avoir un temps de préparation. Clé `memoire`,
  synchronisée avec le compte ; calculs dans `src/nutrition/memoire.js` et `conseil.js`, écrans dans
  `parler.js` et `memoire-vue.js`.
- **Ren IA** (chantier 6, lot 6.1) : avec un compte, Ren propose une fois, par téléphone, de répondre avec une IA
  (un modèle d’OpenAI, `gpt-6-luna` ; carte de consentement : ce qui part, ce qui ne part jamais, les 30 jours de
  conservation chez OpenAI). Activé, chaque message part à la fonction serveur `ren` avec un contexte compact de la
  journée (objectifs, restes, repas du jour, mémoire confirmée, ce qu’il y a chez soi, 40 aliments habituels avec
  leurs valeurs, recettes) et les 10 derniers échanges ; jamais le poids, les mesures, les photos, l’e-mail ni le
  prénom. Les consignes de Ren et ses outils sont écrits sur le serveur. Le modèle lit les données par des outils
  exécutés sur le téléphone (`journee`, `historique`, `chercher_aliment`, `chercher_recette`, `frigo`, `calculer`,
  3 allers-retours au plus) et propose sur des cartes : un repas (valeurs calculées par Grind, noté d’un geste,
  *Noter au dîner*), ce qu’il faut retenir (la carte du lot 5 bis). Rien n’est écrit sans confirmation. Quota à
  part des analyses : 10, 50 ou 150 messages par jour (Gratuit, Pro, Pro+), 6 par minute au plus, un plafond de
  jetons ; un message raté est rendu. Sans réseau, quota atteint ou IA en panne, Ren répond sans IA et l’écrit sous
  la réponse (« Réponse locale, sans IA · … ») ; *Répondre sans IA*, en bas de l’écran, coupe l’IA. Le choix reste
  sur le téléphone (clé `ren:ia`). Code : `supabase/functions/ren/` (fonction, consignes, outils),
  `src/core/ren-ia.js` (appel), `src/nutrition/ren-contexte.js`, `ren-outils.js`, `ren-tour.js`.
- **Jamais envoyé** au serveur ni mis dans les sauvegardes : la clé IA personnelle.
- **Programme** : *Training → Programme* (ou *Profil → Programme → Modifier*). Séances, jours (un jour =
  une activité), exercices de la bibliothèque (recherche, y compris par portion : « longue portion » ;
  filtres par muscle et matériel, un muscle choisi étant rangé par portion ; exercice créé soi-même),
  réglages au curseur. *Remplacer* propose d’abord les exercices de la même portion. Tout s’enregistre tout de suite. Les semaines passées gardent le
  programme avec lequel elles ont été faites : l’XP, les scores et la série ne bougent pas quand on change
  de programme. Sans modification, c’est le programme d’origine, à l’identique.
- **Construire avec Ren** : en haut de *Mon programme*, et à la fin du premier lancement. Ren pose ses
  questions une par une : nombre de séances, type de programme, jours (les sports gardent les leurs),
  durée, lieu (salle, maison avec haltères, sans matériel), niveau, façon de travailler (lourd, équilibré,
  léger), zone prioritaire. Pour le type, il conseille selon le nombre de séances : full body jusqu’à 3,
  haut / bas à 4, push / pull / legs à 5 ou 6 (à 5, complété d’un haut / bas). Il dit combien de fois
  chaque muscle travaille dans la semaine, réagit si l’on choisit autre chose et grise ce qui ne tient pas.
  Ses séances sont faites de portions : le jour du tirage, longue portion du biceps, brachial, et la courte
  portion si les bras sont prioritaires ; le jour de la poussée, longue et latérale du triceps, etc.
  Puis deux chemins :
  *Ren propose les séances* (un onglet par séance ; chaque exercice indique sa portion ; touché, il montre
  ceux qui travaillent pareil, avec le matériel disponible et une phrase de Ren sur ce qui les rassemble ;
  on choisit le sien, ou dans toute la bibliothèque ; retirer, ajouter, puis valider) ou *Je choisis mes
  exercices* (séances vides, la bibliothèque s’ouvre sur la première).
  Rien n’est remplacé sans confirmation, et ses réponses sont reprises la fois suivante.
- **Accueil : le personnage, et sa roue** : l’accueil, c’est Ren en grand (sa pose suit la semaine :
  au repos, prêt, concentré, en forme, dans la zone), avec le rang et sa marche suivante (« Rang A dans … XP »), le niveau, la barre d’XP en
  segments, sa phrase du jour dans une bulle, et deux infos du jour : la séance (ou le sport, ou le
  repos) et les calories qui restent avec les protéines. Sous sa phrase, le chrono : le rond le lance
  ou le met en pause sans rien ouvrir (pendant qu’il tourne, le temps s’affiche et un anneau fait le
  tour de la minute), le reste ouvre la fenêtre *Chrono* (tours, remise à zéro, minuteur), la même que
  dans *Training*.
- **Création de personnage mise de côté** : pour l’instant, l’accueil et l’onboarding montrent les
  illustrations du coach, et le profil l’initiale du prénom. L’onboarding ne pose plus les questions d’avatar (morphologie,
  style) et se termine sur le rang ; *Profil → Mon profil* ouvre la fiche du profil. Les avatars déjà créés
  restent enregistrés : il suffit de repasser `AVATAR_ON` à `true` (`src/legacy/14-profil-coach.js`) et
  de réafficher la ligne *Accueil* du profil pour les retrouver.
- **La barre du bas** : cinq onglets nommés, *Accueil*, *Training*, *Nutrition*, *Progression* et *Profil*.
  Celui de la partie affichée s’allume : *Sports* et *Course* sous *Training*, *Corps* sous *Progression*,
  *Social* et *Mon univers* sous *Accueil*. L’onglet de la partie où l’on est ramène à son entrée, en haut.
- **Ren et sa roue** : toucher le personnage de l’accueil ouvre une roue de cinq parts autour de lui, pour
  ce qui n’est pas dans la barre : *Sports* en haut, *Course* à droite, *Corps* en bas à droite, *Social*
  en bas à gauche, *Mon univers* à gauche. L’indice « Touche Ren pour choisir où aller » le rappelle sous
  le personnage. On peut aussi appuyer sur lui, glisser jusqu’à une part et lâcher ; au clavier, Entrée
  l’ouvre, les flèches passent d’une part à l’autre, Échap la referme. *Mon univers* et le *Social* (avec
  le nombre de nouveautés) ont aussi leur entrée sur l’accueil, sous le chrono.
- **Training, au jour le jour** : l’entrée de *Training*, c’est aujourd’hui. La date, les séances
  faites cette semaine, puis Ren et sa proposition : la séance prévue aujourd’hui ; si elle est déjà
  faite, la suivante ; un jour sans muscu, le sport prévu (il mène à *Sports*) ou le repos, avec
  « Je m’entraîne quand même » ; une séance faite aujourd’hui, la suivante annoncée ; la semaine
  bouclée, la séance en bonus. Dessous, une carte par séance du programme (où elle en est : faite
  lundi, prévue jeudi, à rattraper, en bonus ; exercices, durée, la dernière fois) : on les fait
  glisser pour en choisir une autre, la carte du centre se lance d’un toucher, et un bouton ramène à
  la proposition. « C’est parti » (ou « Reprendre », « Voir la séance ») ouvre la séance seule : ses
  exercices, leurs séries, l’écran de repos, avec un retour vers l’entrée. Rien de nouveau n’est
  enregistré : une séance est faite quand elle est validée, et son jour vient de la date de ses séries
  notées (cochée sans séries : « faite cette semaine »). Une séance déjà faite dans la semaine se
  rouvre telle quelle ; la semaine entière se lit dans *Progression → Semaines*. Couvertures
  provisoires : l’illustration d’un exercice de la séance, sinon un motif et un mot. La phrase de Ren à
  l’accueil, la carte du jour et cette entrée lisent le même état du jour (`src/training/day.js` : la
  séance ou le sport prévus, la séance proposée, ce qui est fait aujourd’hui) et disent donc la même
  chose. À minuit, ou quand l’app revient au premier plan le lendemain, tout est relu ; une nouvelle
  semaine se charge (une séance ouverte garde la sienne jusqu’à ce qu’on la quitte).
- **La salle de Training** : l’entrée de *Training* se passe dans une salle de sport dont l’ambiance
  suit le soleil, comme la cuisine (jour, coucher de soleil, nuit : `src/nutrition/kitchen.js`,
  `gymFor`). Ren s’y tient debout, à côté du banc, dans la pose du moment. L’horloge murale donne
  l’heure du téléphone (sept segments dessinés sur l’écran de l’image, à la minute) et ouvre le chrono ;
  le tableau blanc montre au feutre l’objectif de la semaine (une case par séance) et le dernier record,
  et ouvre *Objectifs et records* (la semaine, le rang, la meilleure série de chaque exercice du
  programme : `bestSet` dans `src/training/log.js`) ; le rack d’haltères ouvre le programme ; le banc
  lance la séance au centre, comme le bouton ; le sac ouvre les autres sports. Les boutons *Chrono* et
  *Programme* restent en haut (sur un petit écran, les cartes cachent le bas de la salle). Les cartes
  des séances passent en verre sombre, sur le sol. La nuit, le voile du haut devient sombre et le texte
  clair. Images dans `src/assets/img/salle/` (941 × 1672, même cadrage pour les trois), écran dans
  `src/legacy/23-salle.js` ; l’écriture du tableau est en Caveat (`@fontsource/caveat`, licence OFL).
- **Interface « Dark Manga Premium »** : noir profond, cartes graphite sans contour, violet réservé à
  l’action, à la progression et à la sélection. *Nutrition* : une carte pour le jour (calories restantes, protéines, activité),
  puis les repas ; « Ajouter un aliment » en action principale. *Profil* : une carte d’identité (initiale,
  rang en médaillon, niveau). Un nouveau rang s’affiche dans le moment « Séance validée ».
- **Glucides et lipides** : chaque aliment a ses protéines, glucides (hors fibres, comme sur les
  étiquettes) et lipides par portion. Les aliments de base les ont d'office (ceux déjà enregistrés
  les reçoivent à l'ouverture, s'ils n'ont pas été modifiés) ; un aliment créé à la main les a en
  option, le scanner les lit dans Open Food Facts, l'analyse IA les estime. Dans *Nutrition → Repas*,
  la carte du jour montre les trois avec un repère : protéines du profil, lipides à 30 % de l'objectif
  calorique, glucides pour le reste (expliqué dans *Objectif*). Un aliment sans ces valeurs est
  signalé, à compléter dans *Ajouter un aliment → Gérer mes aliments* ; rien n'est inventé.
- **Quantités et Mes aliments** (lot 5) : dans *Mes repas*, les grammes s’affichent à côté du nom quand la
  portion se mesure ; toucher le nombre de portions ouvre la quantité précise (grammes ou ml, sinon
  portions). *Ajouter un aliment* montre d’abord les favoris et les habitudes, et cherche sans accents
  (« oeuf » trouve « Œuf »). Retirer un aliment déjà noté le cache sans effacer ses calories des jours
  passés (5 s pour annuler). Le frigo laisse choisir la quantité avant de noter. Le scanner reprend un
  produit déjà connu sans réseau ; un produit inconnu (ou sans réseau) se saisit depuis l’emballage et sera
  reconnu ensuite ; un seul aliment par produit, pour 100 g. Minuit passé l’app ouverte, *Mes repas*
  suit le nouveau jour. Le calcul de la journée (totaux, objectif, activité, quantités, recherche) est
  dans `src/nutrition/journee.js` (`NUT`), le même partout. Modifier les valeurs ou la portion d’un
  aliment déjà noté les jours passés demande *Corriger aussi les jours passés ?* : *Oui* recalcule ces
  jours ; *Non, à partir d’aujourd’hui* leur garde l’ancienne version (un aliment caché, `of` = l’aliment),
  l’aliment gardant son identité (favori, frigo, recettes, code-barres).
- **Sports** : en plus des séances, 165 sports rangés en 16 catégories (aquatiques, course et marche,
  vélo, cardio en salle, fitness, corps et esprit, combat, collectifs, raquette, glisse, montagne et
  escalade, danse, gym, force, précision, autres), avec recherche (« foot », « muay », « zumba »…) et
  sport créé soi-même. Ils ont leur partie, *Sports* : une ligne par sport avec ses jours et une coche
  par séance prévue (+30 XP comme la natation) ; le toucher ouvre ses réglages (jours — un jour = une
  activité —, durée d’une séance, intensité), *Ajouter* ouvre le catalogue (aussi dans *Mon programme →
  Sports*). Chaque sport a aussi son jour dans la semaine de la Progression et une phrase de Ren. La dépense
  vient du Compendium des activités physiques : (MET × intensité − 1) × poids × durée, arrondie à
  50 kcal ; elle s'ajoute à l'objectif du jour en cochant le sport dans *Nutrition → Activité du jour*,
  où *Autre sport* ajoute un sport fait hors programme, avec sa durée. La natation reste enregistrée
  comme avant (champ `swim` des semaines), les autres sports dans `sport`.
- **Illustrations des exercices** : Ren fait le mouvement, le muscle travaillé brille en violet.
  En séance, l'image est à côté du rappel de la dernière fois (un toucher l'ouvre en grand) ; dans la
  bibliothèque, en vignette ; dans les réglages d'un exercice, au-dessus des curseurs. Un exercice pas
  encore illustré garde un pictogramme. Les images ne sont pas téléchargées à l'installation : elles
  sont gardées au premier affichage, puis disponibles hors ligne.
- **Parties en rubriques** : la Nutrition s’ouvre sur son entrée — Ren, sa phrase du moment (« Il te
  reste … kcal, dont … g de protéines à trouver »), le jour en une ligne et cinq tuiles : *Photo du plat*
  (l’action principale), *Ajouter un aliment*, *Mes repas*, *Protéines et habitudes*, *Objectif* (avec un
  point quand une nouvelle base est proposée). Une rubrique s’ouvre seule, avec un retour vers l’entrée
  en haut et la maison en bas ; le choix du jour vaut pour les repas et les protéines. La tuile des
  calories de l’accueil mène directement à *Mes repas*. La Progression se lit en *Rang* et *Semaines* ; le Corps en
  *Mesures* (poids, tour de taille) et *Photos*. Une catégorie à la fois, au toucher ou aux flèches du
  clavier ; les raccourcis de l’accueil (rang, séance du jour, calories) ouvrent directement la bonne.
  Un aliment s’ajoute depuis une fenêtre du bas (recherche, création, gestion de la liste).
- **Livre de recettes** (Nutrition, les ustensiles de la cuisine, ou la balance) : on écrit une recette une
  fois — ses ingrédients pris dans *Mes aliments*, scannés ou créés, en grammes, millilitres ou portions,
  le nombre de parts, la préparation si on veut — et l’app calcule une part. Quand on la refait, *+* dans
  le livre (ou la puce de la recette sous la balance) note une part dans la journée ; la page de la
  recette permet d’en noter une demie, une et demie… Chaque recette a son aliment « 1 part » dans
  *Mes aliments* (recherche, aliments fréquents) ; la modifier ou la supprimer ne change pas les jours
  déjà notés (l’ancienne version reste pour l’historique). Clé `recettes`, synchronisée ; calculs dans
  `src/nutrition/recettes.js`, écrans dans `src/legacy/20-recettes.js`.
- **Mon frigo** (Nutrition, les bocaux de la cuisine : « Mes aliments ») : les portes s’ouvrent, la caméra
  avance, puis tes aliments apparaissent, chacun à son étage — compléments et en-cas en haut, produits
  laitiers, viandes et poissons, féculents, fruits et légumes dans les bacs, boissons et sauces dans les
  portes. Y entrent tes favoris, ce que tu manges souvent (3 fois en 30 jours) ou récemment (7 jours), et
  ce que tu y ranges toi-même (*+*). Un nouveau favori y tombe à sa place ; un aliment retiré des favoris
  reste si tu en prends souvent ; jamais deux fois le même produit ; faute de place, le plus important
  passe devant et les autres attendent (*En attente*). Toucher un produit ouvre sa fiche : ses valeurs
  (celles de *Mes aliments*, jamais inventées ; pour 100 g quand la portion le permet), *Noter une
  portion*, favori, *Changer de place* (les places s’affichent, on touche la nouvelle ; échange si elle
  est prise), *Changer l’image*, *Retirer du frigo*. Un produit de marque prend l’image du produit
  générique (Kinder Country → barre chocolatée, Nutella → pâte à tartiner), un plat celle de son plat (« Bowl
  poulet riz » → boîte repas, pizza, salade composée…) ; un produit du quotidien ne prend jamais l’image d’un
  produit fitness. Un aliment dont le nom ne dit rien (marque inconnue, nom inventé) prend une image
  approchante du même rayon, devinée d’après ses valeurs (part des protéines, glucides et lipides, densité,
  boisson ou non) ; sa fiche l’indique et propose d’en choisir une plus juste. Deux aliments qui tombent sur
  la même image ne s’affichent pas en double : le second prend une variante, sinon l’image la plus proche de
  la même famille (`familles.js`). *Liste* ouvre la recherche d’aliments par-dessus. Sur un téléphone,
  l’intérieur tient à l’écran et l’on glisse pour voir les portes ; le mouvement réduit du téléphone est
  respecté. Clé `frigo` (places, ajouts et retraits à la main, images choisies), synchronisée ; logique
  dans `src/nutrition/frigo/` (bibliothèque des 188 produits, plan des 34 emplacements, placement, usages,
  familles d’images, images approchantes, inventaire), cadrage dans `src/nutrition/scene.js` (réutilisable pour le livre), écrans dans
  `src/legacy/22-frigo.js`, styles dans `src/styles/frigo.css`. Les images ne sont pas téléchargées à
  l’installation : gardées au premier affichage, puis disponibles hors ligne.
- **Social** (l’entrée *Social* de l’accueil, ou la roue ; il faut un compte, puis un profil social) : un *@pseudo*, un
  prénom, une couleur, une bio ; compte **privé** par défaut (on accepte chaque abonné), ou public. On
  cherche quelqu’un par pseudo ou prénom, on le suit (*Demandes* à accepter ou refuser dans *Amis*).
  - **Stories de 24 h**, en haut : des cartes, pas de photos — dernière séance (exercice par exercice, avec
    ses records ; une séance cochée sans séries notées montre « fait »), record, rang, série, recette,
    programme, exercice, ou un mot sur fond de couleur. Visibles par les abonnés acceptés (tout le monde
    si le compte est public). On y réagit (🔥 💪 👏 😮) ou on répond : ça arrive en message.
  - **Messages privés** entre personnes qui se suivent l’une l’autre : texte, et les mêmes cartes avec *+*.
    « Vu » sous son dernier message lu ; la conversation se met à jour toute seule.
  - **Ajouter chez soi en un geste** : une recette reçue va dans le livre de recettes, un programme ou une
    séance dans *Mon programme* (sans jour : on les place soi-même ; 14 séances au plus), un exercice
    dans la séance choisie.
  - **Partager depuis l’app** : *Partager* à côté de *Continuer* dans « Séance validée » (la séance, ou le
    nouveau rang), et *Partager avec mes amis* sur la page d’une recette : en story ou à un ami.
  - **Sécurité** : bloquer (plus d’abonnement ni de messages, dans les deux sens), signaler (raison,
    copie du contenu, blocage proposé), règles de la communauté acceptées à la création, 15 ans et plus.
    Jamais de poids, de mesures, de photos ni de calories du jour. *Quitter le social* efface le profil,
    les abonnements, les stories et les messages ; les données d’entraînement ne bougent pas.
  - **Pastilles** : messages non lus et demandes, en nombre sur l’entrée *Social* de l’accueil, sur la part
    *Social* de la roue et sur les onglets.
  - **Modération** (*SQL Editor*) : `select * from public.reports order by created_at desc;` pour les
    signalements ; `update public.social_profiles set banned = true where handle = 'pseudo';` suspend un
    compte (il disparaît des recherches, ne peut plus publier ni écrire) ; `delete from public.stories
    where id = '…';` ou `delete from public.messages where id = '…';` retire un contenu.
  Le serveur décide de tout ce qui est permis (règles d’accès et fonctions de
  `supabase/migrations/20261118120000_social.sql`, limites par jour contre le spam) ; écrans dans
  `src/legacy/21-social.js`, accès au serveur dans `src/social/api.js`, cartes (construites, vérifiées,
  affichées, importées) dans `src/social/cards.js`.
- **Poids** (Corps → Mesures) : la courbe suit la tendance lissée (les pesées sont des points) ;
  au-dessus, la tendance du jour et la vitesse sur 3 semaines. Plus on se pèse (3 à 4 fois par semaine),
  plus elle est fiable.
- **Mon profil** (*Profil → Mon profil*) : une fiche avec toutes les réponses du premier lancement,
  groupées (toi, corps, au quotidien, objectif, entraînement, coach). Chaque ligne ouvre une petite
  fenêtre pour cette seule donnée (choix, curseur, texte) ; *Annuler*, Échap et le retour n’écrivent rien.
  Le poids devient la pesée du jour, comme dans *Corps → Mesures* (le tour de taille du jour est gardé).
  Les objectifs (protéines, base au repos) ne changent que sur accord : la fenêtre « Tes objectifs
  changent » montre l’avant et l’après, seulement pour ce que la modification fait bouger. Mêmes règles
  d’âge qu’au premier lancement (« Perte de gras » pas avant 18 ans, accord d’un parent avant 15 ans).
  *Profil → Coach* ouvre le choix du coach seul. Sans profil, *Créer* lance le questionnaire. Les mêmes clés
  qu’avant (`profile`, `bodylog`, `coach`), donc la même synchronisation.
- **Calories adaptatives** : une fois par semaine, Nutrition → Objectif propose une nouvelle base au
  repos (un point sur « Objectif » et une ligne dans Repas le signalent).
  Avec au moins 14 jours de repas notés sur 3 semaines, l’app mesure ta dépense réelle (ce que tu manges,
  corrigé de l’évolution du poids) ; sinon, elle corrige la moitié de l’écart entre ta vitesse et celle
  visée par ton objectif. Jamais plus de 200 kcal d’un coup ; tu appliques ou tu gardes.
- **Séance** : toucher un exercice ouvre ses séries, pré-remplies avec la dernière fois (et +1 cran de
  charge quand toutes les séries ont atteint le haut de la fourchette). ✓ valide une série et lance le
  minuteur de repos ; la dernière série prévue coche l’exercice, avec la même XP qu’avant. La coche
  directe, sans rien noter, marche toujours.
- **Écran de repos** : à chaque série validée, Ren tend son poignet. Sa montre donne l’heure du
  téléphone et le décompte du repos, avec un anneau violet qui suit le temps qui reste ; dessous :
  recommencer, pause ou reprise (aussi sur la montre), passer. En haut, l’avancée de la séance ; en bas,
  la suite (série suivante, exercice suivant ou fin de séance), qui mène à ses séries. La flèche de
  retour laisse le repos dans la barre de la séance, et un toucher sur la barre rouvre l’écran. Le
  minuteur garde une heure de fin, pas un décompte : rien ne dérive si l’app ralentit, passe en
  arrière-plan ou si l’écran se met en veille.
- **Se déconnecter** garde les données sur le téléphone. **Supprimer le compte** efface tout ce qui est
  en ligne (données, photos, compte) ; le téléphone garde les siennes.

- **Course GPS** (Sports → *Course GPS*, ou la tuile du jour quand le programme prévoit une sortie) :
  façon Strava. Avant le départ, le signal GPS et le sport (course, footing, fractionné, trail,
  marche…) ; pendant, la durée, la distance, l’allure du moment et la moyenne, la carte, un verrou
  « poche » et une annonce vocale à chaque kilomètre ; à la fin, le bilan (splits au kilomètre,
  dénivelé, calories, meilleurs efforts) puis l’historique et les records (1 km, 5 km, 10 km, semi,
  marathon, plus longue sortie). Une course enregistrée coche la séance de la semaine et ajoute sa
  dépense mesurée à l’objectif du jour. Fermée en route, l’app reprend la course en pause. Dans la web
  app, l’écran reste allumé pendant la course (un iPhone coupe le GPS d’une web app écran verrouillé) ;
  dans l’app native, elle continue écran verrouillé. Carte : OpenFreeMap (gratuit, sans clé, chargé
  seulement à l’ouverture d’une carte), sinon le tracé seul en SVG. Moteur : `src/run/` (direct :
  filtre de Kalman ; bilan : mesures lissées sur une fenêtre centrée, sans retard).
- **Apple Santé / Health Connect, Apple Watch** : préparés pour l’app native, invisibles dans la web
  app — voir `docs/APP-NATIVE.md`.
- **Lancement** : à la première ouverture sur un téléphone, une cinématique d’environ 8,7 s — la route de
  nuit vers la ville (« Chaque jour, la même route. »), une coupe en diagonale comme entre deux cases de
  manga, la salle dont les néons s’allument (« La même salle. »), Ren de dos qui se retourne (« Mais toi,
  tu changes. ») — puis l’app telle qu’elle est : l’onboarding, où Ren se présente, ou l’accueil. *Passer*
  (ou Échap) mène tout de suite à l’app. Elle ne revient plus ensuite (état « vue » ou « passée » gardé sur
  le téléphone, clé `grind:intro`, jamais synchronisée), sauf *Profil → Introduction → Revoir*. Images de
  l’app seulement (décors du thème sombre, Ren « dans la zone »), transformations et opacités seulement ;
  images indisponibles : l’app s’ouvre normalement et la cinématique attendra le lancement suivant. Aux
  ouvertures suivantes : l’écran de lancement (sombre en thème sombre, 0,45 s au moins) s’efface pendant que
  l’accueil fait son entrée habituelle, en moins de 1,5 s, sans rien bloquer. Réglage iOS *Réduire les
  animations* : la cinématique en fondus (6 s), sans zoom ni coupe. Code dans `src/lancement/`, branchements
  dans `src/legacy/28-lancement.js`, styles dans `src/styles/lancement.css`.
- **Moments de progression** (une fois chacun, liés à de vraies actions, jamais au démarrage ni au retour sur
  un écran) : une séance validée garde son écran *Séance validée* (XP, niveau, nouveau rang) et y ajoute les
  records de la séance et *Semaine validée* quand la semaine passe 60 % (la règle de la série) ; hors séance
  (sport, natation, protéines, créatine), un bandeau discret en haut annonce un nouveau rang, une semaine
  validée ou un niveau, avec les XP gagnées, puis s’efface (le toucher ouvre la Progression) ; pour une
  course, la ligne *Nouveau record* du bilan s’anime. Les moments déjà montrés sont retenus sur le téléphone
  (`grind:moments`) : décocher puis recocher ne les rejoue pas.
- **Retour** (bouton retour d’Android, retour du navigateur, geste de retour de Safari) : un pas à la fois,
  la fenêtre du dessus d’abord (y compris les anciennes fenêtres, le frigo, *Séance validée*, la cinématique
  revue, la question précédente de l’onboarding), puis la roue, la maison ou le vestiaire de *Mon univers*,
  puis l’écran d’où l’on vient, à la position où on l’avait laissé. Les boutons de la barre repartent de
  l’accueil ; sur l’accueil sans rien d’ouvert, le retour quitte l’app. Une fenêtre où l’on a écrit
  quelque chose qui ne s’enregistre qu’à la validation (un message, un pseudo, un aliment à ranger, la clé
  de l’IA) demande *Quitter sans enregistrer ?* au retour, à Échap et au toucher à côté ; une course en
  cours et son bilan pas encore enregistré ne se ferment jamais par le retour. L’adresse de la page ne
  change pas.

## 4. Développer

```sh
npm ci
npm run dev        # http://127.0.0.1:5173 (sans .env : mode local)
npm run build      # dist/
npm run preview    # sert dist/ sur http://127.0.0.1:4173
npm run build:app  # dist-app/ : l'app native (sans service worker) ; app:ios / app:android l'ouvrent dans Xcode / Android Studio
```

Structure :

| Dossier | Contenu |
|---|---|
| `index.html` | balisage de l’app (l’accueil du personnage, les parties et leurs catégories, la maison) |
| `src/main.js` | démarrage : stockage, reprise, compte, puis l’app |
| `src/legacy/NN-*.js` | code d’origine découpé par domaine (programme, séance et séries, semaine, mesures, aliments, calories, photos, scanner, historique, IA, habitudes, accueil, Training du jour, sauvegarde, avatar, profil, onboarding, master avatar, compte, cuisine, recettes, Social, frigo, salle de Training, Mon univers, personnage, course GPS, Apple Santé, lancement et moments, fiche « Mon profil », navigation, « Parler à Ren »). Les fichiers partagent une seule portée et sont mis bout à bout dans l’ordre des noms (greffon dans `vite.config.js`), précédés des imports `TR` (entraînement), `TRUI` (son interface), `TB` (tendance du poids), `HOME` (roue de l’accueil), `KIT` (cuisine de la Nutrition), `BRAND` (logo), `RCP` (recettes), `FRG` (frigo), `SOC` (cartes du Social), `RUN` et `RUNUI` (course GPS), `HEALTH` (Apple Santé), `LCH` (lancement et moments), `PRF` (fiche « Mon profil »), `NAV` (navigation) et `REN` (« Parler à Ren », avec sa mémoire alimentaire `REN.MEM`). |
| `src/training/` | bibliothèque d’exercices et leurs cibles (portion, fonction : `exercises.js`), programme (`program.js`), programme du coach : types, séances par cible, dosage, remplaçants de la même cible (`coach.js`), semaine enregistrée avec l’instantané de son programme (`week.js`), le jour d’entraînement : ce qui est prévu, proposé et fait aujourd’hui, lu par l’accueil, la salle et la course (`day.js`), séries, conseil de charge et records (`log.js`), catalogue des sports et leur dépense (`sports.js`), minuteur de repos (`rest.js`) ; `ui/` : constructeur, catalogue et réglages des sports, questions du coach, curseurs, fenêtres, écran de repos (`rest.js` ; ses huit éléments — salle, Ren, boîtier, écran de la montre, décompte, commandes, avancée, carte de la suite — se règlent chacun dans `training.css`, « Écran de repos ») |
| `src/core/` | stockage (`storage.js`), fusion (`merge.js`), photos, sauvegarde, compte (`auth.js`), synchronisation (`sync.js`, `remote.js`, `cloud.js`), IA (`ai.js`), service worker (`pwa.js`), scanner (`quagga.js`) |
| `src/nutrition/` | la journée (`journee.js`, `NUT` : totaux, objectif et activité, quantités, recherche, code-barres connu, réponse de l’IA à revoir), le catalogue d’aliments (`catalogue.js`, `CATA` : table Ciqual, produits de marque d’Open Food Facts), recettes (`recettes.js`, `RCP`), cuisine (`kitchen.js`), l’assistant « Parler à Ren » (`assistant.js` : réponses et ajouts sans IA ; `parler.js`, `REN` : son écran) |
| `src/nutrition/frigo/` | le frigo : bibliothèque des produits illustrés, leurs catégories et compartiments, reconnaissance d’un aliment par son nom (`bibliotheque.js`), plan du frigo mesuré sur l’image du fond (`plan.js`), taille et position d’un produit (`placement.js`), usages des 30 derniers jours (`usage.js`), choix et rangement de l’inventaire, retouches à la main (`inventaire.js`) ; `images.json` et `calques.json` sont écrits par `scripts/frigo.py` |
| `src/social/` | le Social : accès au serveur (`api.js`), cartes partagées (`cards.js`) |
| `src/run/` | course GPS (`RUN`, `RUNUI` dans le code d’origine) : géométrie et encodage du tracé (`geo.js`), enregistrement point par point (`track.js`), bilan, splits, meilleurs efforts, fiche enregistrée (`stats.js`), records et semaines (`history.js`), GPS, écran allumé et voix (`gps.js`), carte MapLibre/OpenFreeMap ou SVG (`map.js`, `carte.js` chargé à la demande), écrans (`ui.js`) ; branchement dans `src/legacy/26-course.js` |
| `src/health/` | Apple Santé / Health Connect (`HEALTH`, app native seulement) : lecture (`index.js`), traduction des entraînements de la montre en courses et en calories (`map.js`) ; branchement dans `src/legacy/27-sante.js` |
| `src/profil/` | fiche « Mon profil » : groupes, lignes, textes des valeurs, plages, règles d’âge, objectifs proposés (`fiche.js`, sans navigateur), la fiche et ses fenêtres (`ui.js`) ; branchement dans `src/legacy/29-mon-profil.js` (`PRF` dans le code d’origine) |
| `src/nav/` | socle de navigation (`NAV` dans le code d’origine) : la pile des écrans, la façon dont chaque navigation la change et l’ordre des fenêtres (`pile.js`), le lien avec l’historique du navigateur — une entrée par retour possible, ajoutée seulement après un geste ; quand l’app ferme quelque chose d’elle-même, l’entrée reste (le retour suivant fait quand même un vrai pas) et l’historique revient à sa base quand il ne reste rien, pour que le retour quitte l’app ; les rechargements de l’app partent de la base (`historique.js`), la saisie en cours qui fait demander avant de fermer (`saisie.js`) ; tout sans navigateur ; branchement dans `src/legacy/30-navigation.js` |
| `src/lancement/` | lancement de l’app et moments de progression (`LCH` dans le code d’origine) : état de la cinématique et mode du lancement (`etat.js`), la cinématique, son minutage et « Passer » (`cinematique.js`), événements de progression, bandeau et déjà-vus (`moments.js`, `banniere.js`) ; branchement dans `src/legacy/28-lancement.js` |
| `ios/`, `android/` | coques natives Capacitor, prêtes mais pas publiées (`docs/APP-NATIVE.md`) |
| `src/home/` | roue de l’accueil : les cinq parts, la part sous le doigt, la taille selon l’écran, les gestes (toucher, glisser, clavier) (`wheel.js`) |
| `src/styles/` | `app.css` (système visuel : jetons de couleur, typographie, composants partagés — surtitre, en-tête de section, statut, barre, tuiles —, pages), `training.css` (séance, constructeur, curseurs), `cloud.css` (compte), `social.css` (Social), `frigo.css` (frigo) |
| `src/ui/account.js` | bloc Compte, fenêtre de connexion, bandeaux |
| `src/assets/` | images extraites de l’ancien fichier (poses de Ren, calques du master avatar), portrait recadré de Ren pour les pastilles du coach, Ren qui montre sa montre (`img/ren-montre.webp`, provisoire : découpé dans la maquette, écran vidé ; la place du cadran sur le poignet tient dans les variables `--rw-*` de `.rr-ren`) |
| `public/` | icônes, manifeste, QuaggaJS, notice de confidentialité ; `exos/` : une illustration par exercice (480 × 480, nom avec empreinte) ; `frigo/` : un produit par image (fond transparent, 300 px au plus, nom avec empreinte) |
| `scripts/frigo.py` | `python3 -I scripts/frigo.py <dossier des planches>` : découpe les planches d’aliments (6 par planche, fond détouré au besoin) en images de `public/frigo/`, et écrit le fond du frigo et ses calques (bords d’étagère, bacs, balconnets posés devant les produits) dans `src/assets/img/frigo/`. Direction artistique des planches : manga semi-réaliste, emballages génériques sans marque ni imitation d’un emballage connu ; le noir et violet de Grind est réservé aux produits fitness (whey, barres et desserts protéinés…), les produits du quotidien ont des couleurs neutres |
| `illustrations/` | demandes envoyées à ChatGPT (`lots.json`, `descriptions.js` ; couvertures de séance, emblèmes de rang, expressions de Ren et écran de repos dans `direction-artistique.js`), planches reçues (`recues/`), cases refaites (`retouches.json`) ; `python3 scripts/illustrations.py` découpe les planches en images d'exercices et écrit `src/training/illus-index.json` |
| `supabase/` | migrations SQL (comptes et synchronisation ; Social), fonctions `ai` et `account` |
| `tests/` | tests unitaires, de bout en bout, et serveur local de test |

Pour faire évoluer le code d’origine, on peut sortir peu à peu un domaine de `src/legacy/` en vrai module
dans `src/` : `npm run check` signale tout nom resté non déclaré.

## 5. Aperçu de test

```sh
npm run apercu        # .tmp/apercu/page.html + files.json : l'app en mode local, avec un exemple
```

C’est la page publiée dans Claude pour essayer l’app sans l’installer : pas de service worker,
données d’exemple (« Alex ») au premier lancement, et en bas du Profil un bloc pour recharger
l’exemple ou repartir de zéro (absent de l’app installée). Le scanner, l’IA, l’export et le compte n’y fonctionnent pas.

## 6. Tests

```sh
npm test               # unitaires : fusion, stockage, synchro entre appareils, fonctions serveur
npm run check          # code d'origine : aucun nom non déclaré (mode strict)
npx playwright install chromium   # une fois, pour les tests dans le navigateur
npm run build && npm run test:e2e
                       # navigateur : mêmes données que l'ancienne app (valeur par valeur),
                       # reprise des données, sauvegardes dans les deux sens, hors ligne, mise à jour,
                       # catégories et raccourcis, constructeur de programme, programme construit
                       # avec Ren (séances proposées ou vides), séries et minuteur, écran de repos
                       # (horloge simulée), Training au jour le jour (proposition de Ren selon le
                       # jour, cartes, séance ouverte), la salle (ambiance, horloge, tableau, objets),
                       # lancement (cinématique, Passer, mouvement réduit, hors ligne, arrivée rapide)
                       # et moments de progression, glucides et lipides, scanner (caméra
                       # simulée qui montre un code-barres), illustrations, retour du téléphone
                       # (écrans, fenêtres, saisie en cours, course en cours, défilement, relance)
CAPTURES=1 npx playwright test tests/e2e/zz-salle-shots.spec.js
                       # captures de la salle de Training : jour, coucher, nuit, séances, objectifs
                       # et records, trois tailles d'écran (.tmp/salle-shots/)
```

Avec PostgreSQL 15+ et le binaire PostgREST 12 installés en local :

```sh
export MS_PG=postgres://postgres@127.0.0.1:5432/postgres MS_POSTGREST=/chemin/vers/postgrest
npm test               # + migrations sur un vrai PostgreSQL (dont le Social : demandes, visibilité,
                       #   messages, blocage, bannissement, limites) et serveur complet sans navigateur
npm run test:e2e:cloud # deux navigateurs, un compte : connexion, reprise, synchro, IA, photos, suppression ;
                       # Social à deux comptes : profils, demande acceptée, story et réaction, programme
                       # envoyé puis ajouté, « Séance validée » partagée, message, blocage ; retour du
                       # téléphone avec un compte (fenêtre du compte, Social)
CAPTURES=1 npx playwright test -c playwright.cloud.config.js tests/e2e-cloud/zz-social-shots.spec.js
                       # captures des écrans du Social à trois comptes (.tmp/social/)
```
