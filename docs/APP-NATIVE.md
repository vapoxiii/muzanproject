# L’app iPhone et Android (préparée, pas encore publiée)

Grind est aujourd’hui une web app (GitHub Pages). Tout est prêt pour en faire une vraie app
iPhone et Android avec **Capacitor** : la même app, dans une coque native qui donne accès à ce
qu’une web app n’a pas.

| | Web app (aujourd’hui) | App native (quand on la publiera) |
|---|---|---|
| Course GPS (parcours, allure, splits, records) | oui, **écran allumé** (Grind le garde allumé) | oui, **écran verrouillé** aussi |
| Annonces vocales à chaque kilomètre | oui, écran allumé | oui |
| Pas du jour | non | oui, Apple Santé / Health Connect |
| Apple Watch : sorties (tracé, cardio), calories des entraînements | non | oui, tout seul à chaque ouverture |
| Mises à jour | automatiques (service worker) | par l’App Store / le Play Store |

Rien de natif ne s’affiche dans la web app : la partie Santé du Profil, la puce des pas de
l’accueil et la proposition « Relier Apple Santé » n’apparaissent que dans l’app native.

## Ce qui est en place

- `capacitor.config.json` : identifiant `io.github.vapoxiii.grind` (modifiable tant que l’app n’est
  pas publiée), nom « Grind », fond `#17151D`.
- `npm run build:app` : construit l’app dans `dist-app/`, **sans service worker** (inutile dans
  l’app installée). `npm run app:ios` / `npm run app:android` : construit, copie dans le projet
  natif et l’ouvre dans Xcode / Android Studio.
- `ios/` (projet Xcode, Swift Package Manager) :
  - `Info.plist` : textes des autorisations (Santé en lecture, position pendant la course et écran
    verrouillé), `UIBackgroundModes: location`, langue française, portrait ;
  - `App/App.entitlements` : capacité **HealthKit** (lecture seule).
- `android/` (projet Gradle, minSdk 26) : permissions Health Connect **limitées à ce que Grind lit**
  (pas, énergie active, entraînements et leur tracé, distance, fréquence cardiaque — le greffon en
  déclare plus, retirés), position et service au premier plan pour la course écran verrouillé,
  écran d’explication Health Connect.
- Greffons : `capacitor-health` (Apple Santé et Health Connect), `@capacitor-community/background-geolocation`
  (GPS en arrière-plan). Ils ne sont chargés que dans l’app native (fichiers `assets/natif-*`).
- Code : `src/core/native.js` (app native ou web ?), `src/run/gps.js` (GPS web ou natif, écran
  allumé, voix), `src/health/` (lecture de Santé, traduction des entraînements), `src/legacy/27-sante.js`
  (synchro, puce des pas, fiche Activité, Profil).
- Icônes et écrans de lancement tirés du kit du logo : `python3 scripts/app-icones.py`.
- Compilation automatique : `.github/workflows/app-native.yml` (iPhone pour le simulateur, sans
  signature ; APK Android de test dans les artefacts). Onglet Actions → « App native (compilation) ».

Le compte marche tel quel dans l’app : la connexion se fait par un code reçu par e-mail, sans lien
à ouvrir.

## Publier sur l’App Store

1. **Compte Apple Developer** (abonnement annuel, 99 $ à ce jour : à vérifier sur developer.apple.com)
   et un **Mac avec Xcode** (ou un service de Mac dans le cloud).
2. `npm ci`, puis `npm run app:ios` : Xcode s’ouvre.
3. Cible *App* → *Signing & Capabilities* : choisir l’équipe ; vérifier que **HealthKit** et
   **Background Modes → Location updates** sont là (ils viennent des fichiers du dépôt).
4. Essayer sur un iPhone branché (bouton ▶) : au premier lancement, Grind propose de relier Apple
   Santé ; une course demande la position (« Lorsque l’app est active », puis « Toujours » pour
   l’écran verrouillé).
5. *Product → Archive*, puis *Distribute App* → TestFlight, puis l’App Store.

Points d’attention pour la validation d’Apple :
- une **politique de confidentialité en ligne** (la notice `confidentialite.html`, à finaliser :
  responsable du traitement, contact) ;
- les données de Santé ne servent qu’au suivi : jamais de publicité, jamais de revente, jamais
  dans iCloud ;
- la position en arrière-plan doit se justifier dans l’app (c’est le cas : uniquement pendant une
  course lancée par l’utilisateur).

## Publier sur le Play Store

1. **Compte Google Play Console** (frais d’inscription uniques : à vérifier).
2. `npm run app:android` : Android Studio s’ouvre ; *Build → Generate Signed App Bundle*.
3. Dans la Play Console : déclaration des **permissions Health Connect** (formulaire « Santé »,
   avec la politique de confidentialité) et déclaration du **service au premier plan de type
   localisation** (Android 14 et plus).

## Plus tard

- Passer à Capacitor 9 au moment de publier : `npx cap migrate`.
- Une app Apple Watch autonome (lancer une course depuis la montre) demanderait du code watchOS :
  ce n’est pas nécessaire pour récupérer les données de la montre, qui passent par Apple Santé.
- Strava : leur API limite une nouvelle app à quelques athlètes tant que Strava ne l’a pas
  validée ; les sorties de la montre arrivent déjà par Apple Santé.
