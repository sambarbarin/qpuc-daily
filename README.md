# 🏆 Studio QPUC — Entraînement Quotidien à la Culture Générale

[![Génération des questions (Gemini)](https://github.com/sambarbarin/qpuc-daily/actions/workflows/fetch-questions.yml/badge.svg)](https://github.com/sambarbarin/qpuc-daily/actions/workflows/fetch-questions.yml)
[![Déploiement GitHub Pages](https://github.com/sambarbarin/qpuc-daily/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/sambarbarin/qpuc-daily/actions/workflows/deploy-pages.yml)
[![Validation (CI)](https://github.com/sambarbarin/qpuc-daily/actions/workflows/validate.yml/badge.svg)](https://github.com/sambarbarin/qpuc-daily/actions/workflows/validate.yml)

Application web progressive (PWA) d'entraînement quotidien inspirée de l'émission **Questions pour un champion**, enrichie d'un module dédié à la **géographie mondiale (195 États souverains)** et d'un **générateur de sessions thématiques par IA**.

🌐 **Application en ligne :** [https://sambarbarin.github.io/qpuc-daily/](https://sambarbarin.github.io/qpuc-daily/)

---

## ✨ Fonctionnalités principales

### 1. Les 3 manches officielles (60 points au total)
Chaque édition quotidienne (générée automatiquement et archivée) reproduit le déroulé complet d'une émission :
* **Manche 1 — Le « Neuf points gagnants » (12 pts)** : 12 questions directes de rapidité à 1 point avec explication détaillée et astuce mnémotechnique.
* **Manche 2 — Le « Quatre à la suite » (16 pts)** : 4 thèmes au choix de 4 questions chacun. Un compteur visuel suit tes séries consécutives (avec célébration sonore et confettis sur un 4/4).
* **Manche 3 — Le « Face-à-face » Mode Buzzer (32 pts)** : 8 énigmes à 4 indices dégressifs (4, 3, 2, puis 1 point). Lance le défilement automatique (6 secondes par indice) et déclenche le buzzer à la souris ou avec la barre `Espace`.

### 2. Bilan analytique & Archives
* **Historique des éditions** : Sélecteur accessible sur desktop et mobile + bouton *Édition aléatoire* (`🎲`) permettant de rejouer n'importe quelle édition précédente avec progression sauvegardée par date.
* **Courbe de progression (14 jours)** : Graphique des dernières éditions jouées avec moyenne et record personnel.
* **Radar par matière** : Calcul du taux de réussite cumulé sur les 9 domaines canoniques QPUC (Histoire, Géographie, Sciences, Littérature, Cinéma, Musique, Arts, Mythologie, Sport).
* **Système de grades & Série quotidienne** : Suivi des jours consécutifs d'entraînement (`🔥`) et évolution du grade (*Candidat → Finaliste → Champion → Super Champion*).

### 3. Carnet d'erreurs & Répétition espacée
* Toutes les questions QPUC manquées sont automatiquement ajoutées au **Carnet d'erreurs**.
* Pour valider définitivement une notion et la sortir du carnet, il faut réussir à y répondre **2 fois consécutives** sans erreur (avec bonus de points à la clé).

### 4. 🌍 Module Monde, Drapeaux & Capitales (100 % autonome, 0 token IA)
Un espace entièrement indépendant du mode QPUC regroupant les **195 États souverains** (193 membres de l'ONU + Vatican et Palestine) :
* **Configurateur de Quiz** :
  * **Filtrage par zone & maîtrise** : Monde entier (195), Afrique (54), Amériques (35), Asie (48), Europe (44) ou Océanie (14), avec option *Non maîtrisés uniquement*.
  * **3 types d'épreuves** : *Drapeau → Pays*, *Pays → Capitale*, ou *Capitale → Pays*.
  * **2 formats de réponse** : *QCM (4 propositions cohérentes par continent)* ou *Écriture libre* avec correction tolérante (accents, casse, articles, variantes officielles et fautes de frappe via distance de Levenshtein).
* **Atlas & Révision** : Catalogue visuel filtrable par continent et par recherche instantanée, avec suivi du nombre de pays maîtrisés (`X / 195`).

### 5. ✦ Entraînement ciblé par IA (BYOK — Bring Your Own Key)
* Saisis n'importe quel thème précis et choisis un niveau (*Découverte*, *Intermédiaire*, *Expert QPUC*) pour générer instantanément une fiche de synthèse, des liens documentaires vérifiés et 6 questions progressives.
* **Confidentialité** : Ta clé API Google Gemini est stockée uniquement en local dans le `localStorage` de ton navigateur et n'est jamais envoyée sur un serveur tiers.

### 6. Expérience utilisateur, Mobile-First & PWA
* **Installable (PWA)** : Manifeste web, icône vectorielle et *Service Worker* pour lancer l'app depuis l'écran d'accueil et mettre en cache la coquille applicative.
* **Effets sonores synthétisés** (Web Audio API — buzzer, validation, fanfare) activables/désactivables à tout moment.
* **En-tête adaptatif** : Navigation centrée sur grand écran et barre auto-rétractable au défilement sur smartphone pour maximiser l'espace de lecture.

---

## ⚙️ Pipelines & Statut en direct

| Pipeline | Déclenchement | Rôle | Statut |
| :--- | :--- | :--- | :--- |
| **1. Génération des questions (Gemini)** | Cron quotidien `05:06 UTC` (`6 5 * * *`) ou manuel (`force`, `date`) | Génère l'édition du jour (36 entrées), valide la structure, bloque les doublons et fuites d'indices, archive dans `data/archives/` et met à jour `data/index.json` | [![Génération](https://github.com/sambarbarin/qpuc-daily/actions/workflows/fetch-questions.yml/badge.svg)](https://github.com/sambarbarin/qpuc-daily/actions/workflows/fetch-questions.yml) |
| **2. Déploiement GitHub Pages** | Après succès du workflow 1, push sur `main` ou manuel | Construit et déploie le site statique (`index.html`, `app.js`, PWA, `data/`) sur GitHub Pages | [![Déploiement](https://github.com/sambarbarin/qpuc-daily/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/sambarbarin/qpuc-daily/actions/workflows/deploy-pages.yml) |
| **3. Validation (CI)** | Push ou pull request sur `main` | Vérifie la syntaxe Python/JS et valide `questions.json`, `index.json`, `world.json` et `manifest.webmanifest` | [![Validation](https://github.com/sambarbarin/qpuc-daily/actions/workflows/validate.yml/badge.svg)](https://github.com/sambarbarin/qpuc-daily/actions/workflows/validate.yml) |

> Les badges ci-dessus reflètent automatiquement l'état de la dernière exécution sur GitHub Actions. Pour rattraper ou régénérer une date, lance le workflow **1. Génération des questions (Gemini)** manuellement avec les paramètres optionnels `date` (`YYYY-MM-DD`) et `force` (`true`/`false`).

---

## 🛠️ Technologies utilisées

| Couche | Technologies |
| :--- | :--- |
| **Frontend** | HTML5, JavaScript (Vanilla ES6+), [Tailwind CSS](https://tailwindcss.com/) (CDN), Google Fonts (*Plus Jakarta Sans*), `canvas-confetti`, Web Audio API |
| **Stockage client** | `localStorage` (progression par date, série, grades, carnet d'erreurs, pays maîtrisés, clé API locale) & `sessionStorage` (cache des modèles) |
| **Module Monde** | Données statiques JSON (`data/world.json`, 195 États), distance de Levenshtein (correction tolérante), drapeaux via [FlagCDN](https://flagcdn.com/) |
| **Script de génération** | Python 3.12, SDK `google-genai` (API Google Gemini + `response_schema`), Pydantic, `zoneinfo` (`Europe/Paris`) |
| **IA côté client (BYOK)** | API REST Google Gemini (`v1beta`) avec *Google Search grounding* optionnel |
| **Données & CI/CD** | JSON versionné dans Git (`data/archives/`), GitHub Actions, GitHub Pages |

---

## 🗂️ Structure du projet

```text
├── index.html                      # Interface principale & navigation responsive
├── app.js                          # Logique des manches, buzzer, carnet, quiz Monde & API Gemini
├── manifest.webmanifest            # Manifeste PWA (installation mobile)
├── sw.js                           # Service Worker (cache coquille & secours hors-ligne)
├── icon.svg                        # Icône vectorielle de l'application
├── scripts/
│   └── generate_quiz.py            # Génération quotidienne, anti-doublons, contrôle des fuites & archivage
├── data/
│   ├── questions.json              # Édition QPUC du jour
│   ├── index.json                  # Index des éditions archivées (jusqu'à 120 sessions)
│   ├── archives/                   # Archives datées YYYY-MM-DD.json
│   └── world.json                  # Base statique des 195 États souverains (drapeaux, capitales, continents)
└── .github/workflows/
    ├── fetch-questions.yml         # Pipeline 1 : génération quotidienne via Gemini & commit des données
    ├── deploy-pages.yml            # Pipeline 2 : build & déploiement sur GitHub Pages
    └── validate.yml                # Pipeline 3 : vérification Python, JSON & JS
```
