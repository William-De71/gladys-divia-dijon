# Gladys Divia Dijon

[English](README.md) · **Français** · [Deutsch](README.de.md) · [Español](README.es.md)

[![Licence : Apache-2.0](https://img.shields.io/badge/licence-Apache--2.0-blue.svg)](LICENSE)
[![Dernière version](https://img.shields.io/github/v/release/William-De71/gladys-divia-dijon?sort=semver)](https://github.com/William-De71/gladys-divia-dijon/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-divia-dijon/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-divia-dijon/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![Divia Dijon pour Gladys Assistant](cover.jpg)

Intégration externe [Gladys Assistant](https://gladysassistant.com) pour **Divia**, les trams et bus de Dijon et de sa Métropole : les prochains départs à vos arrêts, corrigés en temps réel, avec leur retard et les courses supprimées, avec scènes et widget de tableau de bord. Elle lit l’open data officiel du réseau (GTFS et GTFS-RT), sans compte ni clé.

Documentation utilisateur : [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Intégration communautaire, ni affiliée ni approuvée par DiviaMobilités, Keolis Dijon ou Dijon Métropole.

## Fonctionnalités

- **Un appareil par arrêt suivi** (trois dans le formulaire, jusqu’à 10 de plus avec le bouton **Ajouter un arrêt**), saisi par son nom ou un code de quai, et filtré par **ligne** et **direction** : prochain départ, attente des deux prochains départs, retard du prochain.
- **Temps réel** : l’heure estimée et le retard dès que la course est suivie, les horaires sinon (signalés comme tels), les courses supprimées et les arrêts non desservis.
- **2 déclencheurs de scène**, **1 action de scène** et **1 widget de tableau de bord** (ci-dessous).
- **Une seule requête pour tous les arrêts suivis** : le temps réel de tout le réseau toutes les minutes par défaut (30 s à 5 min, toutes les 10 min la nuit quand rien n’est annoncé), les horaires une fois par jour seulement s’ils ont changé (gardés dans `/data`).
- Boutons de configuration : tester la connexion, chercher un arrêt (codes de quai, lignes), ajouter / retirer / lister des arrêts, diagnostic.
- Quatre langues partout : anglais, français, allemand, espagnol.

Pas disponible : le **trafic des lignes**. Divia ne publie pas d’alerte trafic en open data (pas d’alerte dans son flux GTFS-RT).

## Fonctionnement

![Architecture : Gladys parle au conteneur de l’intégration, qui lit l’open data de Divia sur internet (illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[Gladys Assistant] <-->|REST /api/integration/v1/* + WebSocket| I[conteneur gladys-divia-dijon]
  I -->|HTTPS, sans clé| C[www.data.gouv.fr<br/>zip GTFS]
  I -->|HTTPS, sans clé| A[proxy.transport.data.gouv.fr<br/>GTFS-RT, mises à jour des courses]
  I --- D[(/data<br/>zip des horaires, lignes, arrêts, événements vus)]
```

Au démarrage, l’intégration télécharge les horaires (zip GTFS, 7,5 Mo) et les garde dans `/data` ; les jours suivants, elle les redemande avec `If-Modified-Since` et ne télécharge qu’un nouveau zip. Elle lit les lignes (`routes.txt`) et regroupe les quais d’un même nom au même endroit en un arrêt (`stops.txt` : « Darcy » réunit les quais des deux lignes de tram et des bus ; le même nom à 500 m ou plus est un autre arrêt). Elle résout ensuite ce que vous avez saisi : « tram 1 » est la ligne `T1`, « Liane 5 » la ligne `L5`, « Corol » la ligne `CO`, « darcy » l’arrêt Darcy, « 1462 » l’arrêt de ce quai. Les navettes du personnel et les courses sans voyageurs sont écartées. Du zip, elle extrait les départs des arrêts suivis sur huit jours (`stop_times.txt` est décompressé en flux et lu ligne à ligne, sans jamais garder ses 44 Mo en mémoire). Sur son propre minuteur, elle lit les mises à jour des courses de tout le réseau (une requête quel que soit le nombre d’arrêts) et corrige chaque départ de sa course avec l’estimation du quai. Chaque lecture est comparée à la précédente pour lancer les déclencheurs de scène.

```mermaid
sequenceDiagram
  participant U as Utilisateur
  participant G as Gladys
  participant I as Intégration
  participant A as Open data Divia
  I->>A: zip GTFS (une fois par jour, If-Modified-Since)
  I->>G: appareils découverts (arrêts)
  U->>G: crée « Divia Darcy (T1 → QUETIGNY Centre) »
  G->>I: device-created
  loop chaque minute
    I->>A: mises à jour des courses (tout le réseau)
    A-->>I: flux GTFS-RT
    I->>G: états (prochain départ, attentes, retard)
    I->>G: événements de scène (départ bientôt, supprimé)
  end
  G->>I: widget-get / action de scène
  I-->>G: contenu de la dernière lecture (relue si plus vieille que 90 s)
```

### Transport

Cloud uniquement (`"transports": ["cloud"]`) : le catalogue affiche le badge cloud. L’intégration contacte `www.data.gouv.fr` (et `static.data.gouv.fr`) pour les horaires et `proxy.transport.data.gouv.fr` pour le temps réel : la plateforme nationale des données ouvertes de transport. Il n’existe pas d’alternative locale, donc pas de bouton « Préférer la connexion locale ».

## Appareils et fonctionnalités

| Appareil        | Fonctionnalité              | Catégorie / type       | Valeurs                                             |
| --------------- | --------------------------- | ---------------------- | --------------------------------------------------- |
| Divia \<arrêt\> | Prochain passage            | `text` / `text`        | « T1 → QUETIGNY Centre · 3 min (+2 min de retard) » |
| Divia \<arrêt\> | Attente, attente du suivant | `duration` / `integer` | 0 … 180 min                                         |
| Divia \<arrêt\> | Retard du prochain passage  | `duration` / `integer` | 0 … 120 min                                         |

Sans départ dans les trois heures, l’arrêt montre le premier départ du matin ; le retard n’est publié que pour un départ suivi en temps réel (un départ annoncé en avance compte 0).

## Déclencheurs, actions et widgets

![Le widget des départs : un arrêt, et plusieurs arrêts dans une liste (illustration générée, pas une capture d’écran)](docs/assets/widgets.fr.png)

**Déclencheurs de scène** (une fois par transition ; la première lecture sert de référence et ne déclenche rien) :

- **Départ bientôt** : un départ à un arrêt suivi part dans 2, 3, 5, 10, 15 ou 20 minutes, sur son heure estimée en temps réel. Filtres : arrêt, minutes.
- **Départ supprimé** : une course de l’heure à venir à un arrêt suivi est supprimée ou ne le dessert pas. Filtre : arrêt.

**Action de scène** : **prochains départs** d’un arrêt (ligne, destination, attente, heure, temps réel ou non, retard, le suivant, une phrase).

**Widget** : **Départs Divia** (un arrêt suivi, plusieurs dans une liste, ou n’importe quel arrêt saisi dans les réglages).

Exemples :

- Quand **le tram T1 vers Quetigny part de Darcy dans 5 minutes** → allumer la lampe de l’entrée en vert.
- Quand **un départ de votre arrêt est supprimé** → envoyer `{{triggerEvent.data.summary}}` sur votre téléphone.
- Chaque jour de semaine à 7 h 30 → **lire les prochains départs** de votre arrêt et faire dire le `summary` par l’enceinte de la cuisine.

## Prérequis

- Gladys Assistant **5.3.0** ou plus récent (widgets et déclencheurs de scène des intégrations externes, mots-clés et pays du catalogue de Gladys 5.3). Les instances plus anciennes ne peuvent pas installer l’intégration.
- Rien d’autre : l’open data de Divia ne demande ni compte ni clé.

## Installation

- **Depuis le store** de Gladys (Intégrations → Intégrations externes), en un clic, une fois indexée.
- **Depuis l’URL du dépôt** : `https://github.com/William-De71/gladys-divia-dijon`.
- **Mode développeur** : construisez l’image en local (`docker build -t gladys-divia-dijon .`) et installez-la depuis Gladys.

## Configuration

| Champ                 | Description                                                                             |
| --------------------- | --------------------------------------------------------------------------------------- |
| Arrêt (1 à 3)         | Un nom tel qu’écrit à l’arrêt (« Darcy », « Foch Gare ») ou un code de quai (« 1462 »). |
| Ligne                 | « T1 », « tram 2 », « L5 », « Corol », « 12 ». Vide : toutes les lignes de l’arrêt.     |
| Direction             | Mots de la destination : « Quetigny », « Chenôve \| Valmy ». Vide : les deux.           |
| Lecture du temps réel | 30 s, 1 min (par défaut), 2 min ou 5 min.                                               |
| Langue des textes     | Noms des appareils, résumés et sorties des scènes.                                      |

Boutons : **Tester la connexion**, **Chercher un arrêt** (codes de quai et lignes de chaque arrêt trouvé), **Ajouter un arrêt**, **Retirer un arrêt**, **Lister les arrêts** (les arrêts au-delà des trois du formulaire, gardés dans la configuration de Gladys) et **Diagnostic** (écrit les arrêts, les horaires gardés, les derniers départs, les erreurs et les requêtes dans l’onglet Journaux).

## Utilisation

1. Saisissez un à trois arrêts — plus avec **Ajouter un arrêt** — (avec leur ligne et leur direction si vous voulez), puis enregistrez.
2. Dans l’onglet **Découvrir**, créez les appareils « Divia … ».
3. Ajoutez le widget **Départs Divia** à un tableau de bord, et construisez des scènes avec les déclencheurs ci-dessus.

## Développement

```bash
npm install
npm test                       # node --test, ne touche jamais le réseau
npm run lint && npm run format:check
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg depuis docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next
```

En local, le SDK lit `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` et `GLADYS_INTEGRATION_SELECTOR` ; `DIVIA_GTFS_URL` et `DIVIA_TRIP_UPDATES_URL` dirigent l’intégration vers d’autres flux (un simulateur) ; `DEBUG=gladys-integration-sdk` affiche les journaux du SDK et vérifie chaque contenu de widget. Les tests utilisent de vraies données ouvertes de Divia, réduites (`test/fixtures/`, Licence Ouverte 2.0) : le zip est construit et les flux encodés par `test/helpers/fixtures.js`. Les règles du projet sont dans [CLAUDE.md](CLAUDE.md).

## Processus de release

![Pipeline de release (illustration)](docs/assets/release-pipeline.svg)

Chaque fusion sur `main` lance la CI, puis calcule la version d’après les [Conventional Commits](https://www.conventionalcommits.org/) depuis le dernier tag : `feat` → mineure, `fix` / `perf` → correctif, `!` ou `BREAKING CHANGE` → majeure (une mineure avant 1.0.0) ; `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` seuls ne publient rien. La section du changelog est générée, le tag poussé, l’image multi-architecture construite, puis `main` reçoit le commit de release, la GitHub Release est créée et un dernier job vérifie l’image publique, le validateur du store et le topic.

- Le titre de la pull request devient le commit squash, puis la ligne du changelog : écrivez-le en anglais, pour l’utilisateur (`pr-title.yml` le vérifie). N’éditez jamais `CHANGELOG.md` à la main.
- La 1.0.0 est une décision : Actions → Release → Run workflow avec `release-as: 1.0.0`. `dry-run` montre la version et les notes sans rien publier.
- **Branche protégée** : des rulesets imposent une pull request sur `main` et verrouillent les tags `v*` ; seuls le mainteneur et les deploy keys passent. La release pousse avec la deploy key de l’environnement `release` (secret `RELEASE_DEPLOY_KEY`, `main` seulement) : un run lancé depuis une autre branche ne l’obtient jamais. `build.yml` et `github-release.yml` ne démarrent pas sur un tag : la release les appelle, ou lancez-les à la main (Actions → Run workflow, avec `version` pour l’image) pour terminer une release.
- Après la première release, rendez public le paquet `ghcr.io` (Package settings → Change visibility), sinon Gladys ne peut pas le télécharger.

## Dépannage

Voir [docs/fr.md](docs/fr.md#dépannage). Signalez les problèmes avec les versions de Gladys et de l’intégration, l’arrêt concerné, et les lignes du bouton **Diagnostic**.

## Contribuer

Issues et pull requests bienvenues. Lancez `npm run format:check && npm run lint && npm test` avant d’ouvrir une pull request, et gardez inchangés tous les identifiants externes et clés stockées (voir [CLAUDE.md](CLAUDE.md)).

## Sécurité

Voir [SECURITY.md](SECURITY.md) : signalez les vulnérabilités en privé. L’intégration n’a besoin d’aucun secret : elle ne lit que des données ouvertes publiques, et tourne en lecture seule, sous un utilisateur non root, dans son conteneur.

## Captures à venir

Les images ci-dessus sont des illustrations, pas des captures d’écran. Les vraies captures iront dans `docs/assets/screenshots/` (PNG, 1280 × 800) : `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## Licence

[Licence Apache 2.0](LICENSE) — voir aussi [NOTICE](NOTICE). Les horaires et le temps réel sont des données ouvertes de DiviaMobilités (Dijon Métropole) sous [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/) : les widgets affichent la source et l’heure de chaque lecture. Merci à la documentation et au SDK de Gladys, et à Dijon Métropole et DiviaMobilités de publier ces données en temps réel.
