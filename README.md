# 🏆 Studio QPUC — Entraînement Quotidien à la Culture Générale

Application web interactive d'entraînement inspirée de l'émission **Questions pour un champion**, enrichie d'un module dédié à la **géographie mondiale (195 États souverains)** et d'un **générateur de sessions thématiques par IA**.

---

## ✨ Fonctionnalités principales

### 1. Les 3 manches officielles (60 points au total)
Chaque édition quotidienne (générée automatiquement et archivée) reproduit le déroulé complet d'une émission :
* **Manche 1 — Le « Neuf points gagnants » (12 pts)** : 12 questions directes de rapidité à 1 point avec explication détaillée et astuce mnémotechnique.
* **Manche 2 — Le « Quatre à la suite » (16 pts)** : 4 thèmes au choix de 4 questions chacun. Un compteur visuel suit tes séries consécutives (avec célébration sonore et confettis sur un 4/4).
* **Manche 3 — Le « Face-à-face » Mode Buzzer (32 pts)** : 8 énigmes à 4 indices dégressifs (4, 3, 2, puis 1 point). Lance le défilement automatique (6 secondes par indice) et déclenche le buzzer à la souris ou avec la barre `Espace`.

### 2. Bilan analytique & Archives
* **Historique des éditions** : Sélecteur permettant de rejouer n'importe quelle édition précédente, avec sauvegarde indépendante de la progression par date.
* **Radar par matière** : Calcul du taux de réussite cumulé par domaine (Histoire, Sciences, Littérature, Cinéma, Arts, Sport, etc.).
* **Système de grades & Série quotidienne** : Suivi des jours consécutifs d'entraînement (`🔥`) et évolution du grade (*Candidat → Finaliste → Champion → Super Champion*).

### 3. Carnet d'erreurs & Répétition espacée
* Toutes les questions QPUC manquées sont automatiquement ajoutées au **Carnet d'erreurs**.
* Pour valider définitivement une notion et la sortir du carnet, il faut réussir à y répondre **2 fois consécutives** sans erreur (avec bonus de points à la clé).

### 4. 🌍 Module Monde, Drapeaux & Capitales (100 % autonome, 0 token IA)
Un espace entièrement indépendant du mode QPUC regroupant les **195 États souverains** (193 membres de l'ONU + Vatican et Palestine) :
* **Configurateur de Quiz** :
  * **Filtrage par zone** : Monde entier (195), Afrique (54), Amériques (35), Asie (48), Europe (44) ou Océanie (14).
  * **3 types d'épreuves** : *Drapeau → Pays*, *Pays → Capitale*, ou *Capitale → Pays*.
  * **2 formats de réponse** : *QCM (4 propositions cohérentes par continent)* ou *Écriture libre* avec correction tolérante (accents, casse, articles, variantes officielles et fautes de frappe via distance de Levenshtein).
* **Atlas & Révision** : Catalogue visuel filtrable par continent et par recherche instantanée, avec suivi du nombre de pays maîtrisés (`X / 195`).

### 5. ✦ Entraînement ciblé par IA (BYOK — Bring Your Own Key)
* Saisis n'importe quel thème précis et choisis un niveau (*Découverte*, *Intermédiaire*, *Expert QPUC*) pour générer instantanément une fiche de synthèse, des liens documentaires vérifiés et 6 questions progressives.
* **Confidentialité** : Ta clé API Google Gemini est stockée uniquement en local dans le `localStorage` de ton navigateur et n'est jamais envoyée sur un serveur tiers.

### 6. Expérience utilisateur & Mobile-First
* **Effets sonores synthétisés** (Web Audio API — buzzer, validation, fanfare) activables/désactivables à tout moment.
* **En-tête adaptatif** : Navigation centrée sur grand écran et barre auto-rétractable au défilement sur smartphone pour maximiser l'espace de lecture.

---

## 🗂️ Structure du projet

```text
├── index.html                    # Interface principale & navigation responsive
├── app.js                        # Logique des manches, buzzer, carnet, quiz Monde & API Gemini
├── data/
│   ├── questions.json            # Édition QPUC du jour
│   ├── index.json                # Index des éditions archivées
│   └── world.json                # Base statique des 195 États souverains (drapeaux, capitales, continents)
└── .github/workflows/
    └── deploy-pages.yml          # Pipeline CI/CD de déploiement sur GitHub Pages