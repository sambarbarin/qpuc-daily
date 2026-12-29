import argparse
import datetime
import json
import os
import re
import sys
import tempfile
import time
import unicodedata
from pathlib import Path
from typing import Literal
from zoneinfo import ZoneInfo

from google import genai
from google.genai import types
from pydantic import BaseModel, Field

# ==============================================================================
# 1. CONSTANTES & RÉFÉRENTIEL ÉDITORIAL
# ==============================================================================
TIMEZONE = ZoneInfo("Europe/Paris")

EXPECTED_M1 = 12
EXPECTED_M2_THEMES = 4
EXPECTED_M2_PER_THEME = 4
EXPECTED_M3 = 8
EXPECTED_M3_CLUES = 4

HARD_DEDUP_DAYS = 30
PROMPT_EXCLUSION_DAYS = 45
MAX_EXCLUSION_ITEMS = 420
THEME_EXCLUSION_DAYS = 21
MAX_INDEX_SESSIONS = 120
MAX_MODELS_TO_TRY = 6
MAX_ACCEPTED_FALLBACK_DUPS = 3
MAX_REPAIR_ATTEMPTS = 1
MAX_TRANSIENT_RETRIES = 2

CANONICAL_CATEGORIES = (
    "Histoire",
    "Géographie",
    "Sciences",
    "Littérature",
    "Cinéma",
    "Musique",
    "Arts",
    "Mythologie",
    "Sport",
)

CategoryLiteral = Literal[
    "Histoire",
    "Géographie",
    "Sciences",
    "Littérature",
    "Cinéma",
    "Musique",
    "Arts",
    "Mythologie",
    "Sport",
]

CATEGORY_ALIASES = {
    "histoire": "Histoire",
    "histoire des sciences": "Sciences",
    "histoire de l art": "Arts",
    "personnage historique": "Histoire",
    "personnalite historique": "Histoire",
    "personnalite scientifique": "Sciences",
    "celebrite": "Histoire",
    "invention": "Sciences",
    "animal": "Sciences",
    "antiquite": "Histoire",
    "moyen age": "Histoire",
    "politique": "Histoire",
    "geopolitique": "Histoire",
    "geographie": "Géographie",
    "capitale": "Géographie",
    "pays": "Géographie",
    "patrimoine mondial": "Géographie",
    "patrimoine francais": "Géographie",
    "patrimoine architectural": "Arts",
    "patrimoine": "Histoire",
    "sciences": "Sciences",
    "science": "Sciences",
    "chimie": "Sciences",
    "physique": "Sciences",
    "biologie": "Sciences",
    "astronomie": "Sciences",
    "anatomie": "Sciences",
    "zoologie": "Sciences",
    "botanique": "Sciences",
    "medecine": "Sciences",
    "geologie": "Sciences",
    "mathematiques": "Sciences",
    "informatique": "Sciences",
    "technologie": "Sciences",
    "litterature": "Littérature",
    "philosophie": "Littérature",
    "poesie": "Littérature",
    "theatre": "Littérature",
    "roman": "Littérature",
    "bande dessinee": "Littérature",
    "cinema": "Cinéma",
    "film": "Cinéma",
    "musique": "Musique",
    "musique classique": "Musique",
    "opera": "Musique",
    "jazz": "Musique",
    "chanson": "Musique",
    "arts": "Arts",
    "art": "Arts",
    "beaux arts": "Arts",
    "peinture": "Arts",
    "sculpture": "Arts",
    "architecture": "Arts",
    "monument": "Arts",
    "photographie": "Arts",
    "mythologie": "Mythologie",
    "mythologies": "Mythologie",
    "sport": "Sport",
    "athletisme": "Sport",
    "football": "Sport",
    "tennis": "Sport",
    "cyclisme": "Sport",
    "jeux olympiques": "Sport",
}

GENERIC_CLUE_TOKENS = {
    "bataille",
    "traite",
    "traites",
    "paix",
    "guerre",
    "empire",
    "royaume",
    "programme",
    "tournoi",
    "detroit",
    "fleuve",
    "ocean",
    "grande",
    "grand",
    "saint",
    "sainte",
    "premiere",
    "premier",
    "france",
    "europe",
    "monde",
    "paris",
    "siecle",
    "element",
    "elements",
    "autriche",
    "angleterre",
    "espagne",
    "italie",
    "russie",
    "allemagne",
    "michel",
    "pierre",
    "marie",
    "louis",
    "charles",
    "henri",
    "edouard",
    "francois",
    "alexandre",
    "philippe",
    "joseph",
    "albert",
    "georges",
    "andre",
    "paul",
    "jean",
    "robert",
    "laurent",
}

# Pool d'axes de thèmes pour forcer la variété des « Quatre à la suite »
DAILY_THEME_POOL = [
    "Histoire médiévale hors d'Europe (califats, empires africains, dynasties asiatiques)",
    "Sciences de la Terre, volcans et phénomènes géologiques",
    "Architecture contemporaine et bâtiments emblématiques du XXe siècle",
    "Bande dessinée francophone, comics et mangas historiques",
    "Inventions techniques et objets du quotidien ayant changé l'Histoire",
    "Cinéma européen (France, Italie, Allemagne, Pologne, Suède)",
    "Cinéma asiatique et latino-américain",
    "Mythologies celtique, slave, égyptienne ou mésopotamienne",
    "Mythologies asiatiques (hindoue, japonaise, chinoise) ou précolombiennes",
    "Langue française, étymologie, figures de style et académiciens",
    "Opéra français, allemand ou slave",
    "Jazz, musiques du monde et chanson française du XXe siècle",
    "Botanique, arbres remarquables et grandes découvertes du vivant",
    "Exploration spatiale, sondes interplanétaires et télescopes",
    "Sports olympiques individuels (escrime, natation, judo, haltérophilie, aviron)",
    "Sports collectifs (rugby, handball, basket-ball, volley-ball, hockey)",
    "Littérature francophone hors de France (Belgique, Suisse, Québec, Maghreb, Afrique, Caraïbes)",
    "Littérature anglo-saxonne ou germanophone des XIXe et XXe siècles",
    "Littérature latino-américaine, russe ou japonaise",
    "Détroits, caps, péninsules et déserts du globe",
    "Îles et archipels méconnus de l'Atlantique, de l'Indien et du Pacifique",
    "Capitales et métropoles d'Asie centrale, du Caucase ou d'Afrique australe",
    "Sculpture, gravure, arts décoratifs et grands musées du monde",
    "Physique fondamentale, optique, thermodynamique et acoustique",
    "Histoire des femmes scientifiques, artistes et dirigeantes",
    "Grandes révolutions industrielles, scientifiques et médicales",
    "Économie, monnaies historiques et grandes institutions internationales",
    "Histoire de l'Antiquité méditerranéenne et proche-orientale (hors clichés)",
    "Gastronomie, appellations, épices et origines géographiques des produits",
    "Grandes œuvres picturales espagnoles, flamandes, anglaises ou japonaises",
    "Théâtre mondial et dramaturges modernes",
    "Grandes expéditions polaires, océanographiques et alpinisme historique",
]


# ==============================================================================
# 2. SCHÉMA PYDANTIC STRICT (CATÉGORIES CANONIQUES)
# ==============================================================================
class QuestionItem(BaseModel):
    categorie: CategoryLiteral = Field(description="Domaine culturel canonique")
    question: str = Field(description="Question précise façon QPUC")
    reponse: str = Field(description="Réponse courte et exacte")
    explication: str = Field(description="Explication pédagogique détaillée")
    moyen_mnemotechnique: str = Field(description="Astuce courte pour retenir la réponse")


class ThemeQuatreALaSuite(BaseModel):
    titre: str = Field(description="Titre précis du thème")
    description: str = Field(description="Périmètre du thème")
    questions: list[QuestionItem] = Field(description="Liste de 4 questions progressives")


class EnigmeFaceAFace(BaseModel):
    categorie: CategoryLiteral = Field(description="Domaine canonique de l'énigme")
    indices: list[str] = Field(description="Liste de 4 indices du plus difficile au plus évident")
    reponse: str = Field(description="Réponse recherchée")
    explication: str = Field(description="Synthèse culturelle complète")
    moyen_mnemotechnique: str = Field(description="Repère mnémotechnique")


class SessionQPUC(BaseModel):
    date_generation: str = Field(description="Date YYYY-MM-DD")
    titre_session: str = Field(description="Titre éditorial original")
    neuf_points: list[QuestionItem] = Field(description="Liste de 12 questions de rapidité")
    quatre_a_la_suite: list[ThemeQuatreALaSuite] = Field(description="Liste de 4 thèmes de 4 questions")
    face_a_face: list[EnigmeFaceAFace] = Field(description="Liste de 8 énigmes à 4 indices")


# ==============================================================================
# 3. NORMALISATION, ANTI-DOUBLONS & DÉTECTION DE FUITES D'INDICES
# ==============================================================================
def normalize_text(text: str) -> str:
    """Normalise un texte français (accents, casse, ponctuation, articles initiaux)."""
    s = unicodedata.normalize("NFD", str(text or ""))
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    s = s.lower()
    s = re.sub(r"[-'’‘\"«».,;:!?()\[\]{}/]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"^(?:l|le|la|les|un|une|des|du)\s+", "", s)
    return s.strip()


def normalize_category(raw: str) -> str:
    """Ramène une catégorie vers l'un des 9 domaines canoniques QPUC."""
    key = normalize_text(raw)
    if key in CATEGORY_ALIASES:
        return CATEGORY_ALIASES[key]
    for canonical in CANONICAL_CATEGORIES:
        if normalize_text(canonical) == key:
            return canonical
    # Correspondance partielle légère
    for alias, target in CATEGORY_ALIASES.items():
        if alias in key and len(alias) >= 4:
            return target
    return str(raw or "Culture Générale").strip() or "Culture Générale"


def extract_session_answers(content: dict) -> list[str]:
    answers = []
    for q in content.get("neuf_points", []):
        if q.get("reponse"):
            answers.append(str(q["reponse"]).strip())
    for t in content.get("quatre_a_la_suite", []):
        for q in t.get("questions", []):
            if q.get("reponse"):
                answers.append(str(q["reponse"]).strip())
    for f in content.get("face_a_face", []):
        if f.get("reponse"):
            answers.append(str(f["reponse"]).strip())
    return answers


def list_archive_files(data_dir: Path, before_date: str | None = None) -> list[tuple[str, Path]]:
    """Liste les archives datées YYYY-MM-DD.json triées de la plus récente à la plus ancienne."""
    archives_dir = data_dir / "archives"
    if not archives_dir.exists():
        return []
    entries = []
    date_re = re.compile(r"^\d{4}-\d{2}-\d{2}$")
    for path in archives_dir.glob("*.json"):
        stem = path.stem
        if not date_re.match(stem):
            continue
        if before_date and stem > before_date:
            continue
        entries.append((stem, path))
    entries.sort(key=lambda pair: pair[0], reverse=True)
    return entries


def load_history(data_dir: Path, target_date: str | None = None) -> dict:
    """Charge l'historique des réponses et thèmes directement depuis data/archives/*.json."""
    archives = list_archive_files(data_dir, before_date=target_date)
    prompt_answers: list[str] = []
    prompt_seen: set[str] = set()
    hard_blocked_norm: set[str] = set()
    recent_themes: list[str] = []
    recent_themes_seen: set[str] = set()

    for idx, (_, fpath) in enumerate(archives):
        try:
            content = json.loads(fpath.read_text(encoding="utf-8"))
        except Exception:
            continue

        for ans in extract_session_answers(content):
            norm = normalize_text(ans)
            if not norm:
                continue
            if idx < HARD_DEDUP_DAYS:
                hard_blocked_norm.add(norm)
            if idx < PROMPT_EXCLUSION_DAYS and norm not in prompt_seen:
                prompt_seen.add(norm)
                prompt_answers.append(ans)

        if idx < THEME_EXCLUSION_DAYS:
            for theme in content.get("quatre_a_la_suite", []):
                title = str(theme.get("titre", "")).strip()
                tnorm = normalize_text(title)
                if title and tnorm not in recent_themes_seen:
                    recent_themes_seen.add(tnorm)
                    recent_themes.append(title)

    # Repli si aucune archive n'existe encore
    if not prompt_answers and (data_dir / "questions.json").exists():
        try:
            content = json.loads((data_dir / "questions.json").read_text(encoding="utf-8"))
            for ans in extract_session_answers(content):
                norm = normalize_text(ans)
                if norm and norm not in prompt_seen:
                    prompt_seen.add(norm)
                    prompt_answers.append(ans)
                    hard_blocked_norm.add(norm)
        except Exception:
            pass

    return {
        "archive_count": len(archives),
        "prompt_answers": prompt_answers[:MAX_EXCLUSION_ITEMS],
        "hard_blocked_norm": hard_blocked_norm,
        "recent_themes": recent_themes[:60],
    }


def find_clue_leaks(reponse: str, indices: list[str]) -> list[str]:
    """Détecte si la réponse apparaît explicitement dans un indice du Face-à-face."""
    norm_rep = normalize_text(reponse)
    if not norm_rep:
        return []

    leaks = []
    full_pattern = (
        re.compile(rf"(?<!\w){re.escape(norm_rep)}(?!\w)") if len(norm_rep) >= 4 else None
    )
    # Pour les réponses d'un seul mot long (ex. « encéphale »), repère aussi les composés (« prosencéphale »)
    tokens = [t for t in norm_rep.split() if len(t) >= 4 and t not in GENERIC_CLUE_TOKENS]
    single_word_substr = len(norm_rep.split()) == 1 and len(norm_rep) >= 6

    for clue_idx, clue in enumerate(indices, start=1):
        norm_clue = normalize_text(clue)
        if not norm_clue:
            continue
        if full_pattern and full_pattern.search(norm_clue):
            leaks.append(f"indice {clue_idx} contient la réponse « {reponse} »")
            continue
        if single_word_substr and norm_rep in norm_clue:
            leaks.append(f"indice {clue_idx} contient le radical « {norm_rep} » de « {reponse} »")
            continue
        # Pour les noms propres multi-mots (ex. « Osaka » ou « Gustave Eiffel »), vérifie le nom de famille (>= 5 car.)
        if len(norm_rep.split()) >= 2 and tokens:
            surname = tokens[-1]
            if len(surname) >= 5 and re.search(rf"(?<!\w){re.escape(surname)}(?!\w)", norm_clue):
                # Ignore si c'est simplement un prénom/mot très commun dans une phrase légitime
                leaks.append(f"indice {clue_idx} contient le terme « {surname} » de « {reponse} »")

    return leaks


def normalize_session_categories(payload: dict) -> dict:
    for q in payload.get("neuf_points", []):
        q["categorie"] = normalize_category(q.get("categorie", ""))
    for t in payload.get("quatre_a_la_suite", []):
        for q in t.get("questions", []):
            q["categorie"] = normalize_category(q.get("categorie", ""))
    for f in payload.get("face_a_face", []):
        f["categorie"] = normalize_category(f.get("categorie", ""))
    return payload


def validate_session(
    payload: dict,
    blocked_norm: set[str] | None = None,
    check_quality: bool = True,
) -> dict:
    """
    Valide structure et qualité d'une édition.
    Retourne un dictionnaire séparant :
      - fatal_errors : structure invalide, champs vides, doublons intra-jour, fuites d'indices
      - duplicate_answers : réponses déjà présentes dans l'historique récent
    """
    fatal_errors: list[str] = []
    duplicate_answers: list[str] = []

    if not isinstance(payload, dict):
        return {"fatal_errors": ["Payload JSON non objet."], "duplicate_answers": []}

    titre = str(payload.get("titre_session", "")).strip()
    if len(titre) < 5:
        fatal_errors.append("titre_session manquant ou trop court.")

    m1 = payload.get("neuf_points")
    if not isinstance(m1, list) or len(m1) != EXPECTED_M1:
        fatal_errors.append(
            f"Manche 1 invalide : {len(m1) if isinstance(m1, list) else 'absent'} questions au lieu de {EXPECTED_M1}."
        )
        m1 = m1 if isinstance(m1, list) else []

    m2 = payload.get("quatre_a_la_suite")
    if not isinstance(m2, list) or len(m2) != EXPECTED_M2_THEMES:
        fatal_errors.append(
            f"Manche 2 invalide : {len(m2) if isinstance(m2, list) else 'absent'} thèmes au lieu de {EXPECTED_M2_THEMES}."
        )
        m2 = m2 if isinstance(m2, list) else []

    m3 = payload.get("face_a_face")
    if not isinstance(m3, list) or len(m3) != EXPECTED_M3:
        fatal_errors.append(
            f"Manche 3 invalide : {len(m3) if isinstance(m3, list) else 'absent'} énigmes au lieu de {EXPECTED_M3}."
        )
        m3 = m3 if isinstance(m3, list) else []

    seen_today: dict[str, str] = {}
    blocked = blocked_norm or set()

    def check_item_fields(item: dict, label: str, require_question: bool = True) -> None:
        if not isinstance(item, dict):
            fatal_errors.append(f"{label} n'est pas un objet.")
            return
        fields = ["categorie", "reponse", "explication", "moyen_mnemotechnique"]
        if require_question:
            fields.append("question")
        for field in fields:
            val = str(item.get(field, "")).strip()
            if not val:
                fatal_errors.append(f"{label} : champ '{field}' vide.")
        if not check_quality:
            return
        rep = str(item.get("reponse", "")).strip()
        norm_rep = normalize_text(rep)
        if not norm_rep:
            fatal_errors.append(f"{label} : réponse invalide.")
            return
        if norm_rep in seen_today:
            fatal_errors.append(
                f"Doublon intra-session : « {rep} » ({label}) déjà utilisé ({seen_today[norm_rep]})."
            )
        else:
            seen_today[norm_rep] = label
        if norm_rep in blocked and rep not in duplicate_answers:
            duplicate_answers.append(rep)

    for i, q in enumerate(m1, start=1):
        check_item_fields(q, f"M1 Q{i}", require_question=True)

    if check_quality and len(m1) == EXPECTED_M1:
        m1_cats = {normalize_category(q.get("categorie", "")) for q in m1 if isinstance(q, dict)}
        if len(m1_cats) < 7:
            fatal_errors.append(
                f"Diversité M1 insuffisante : seulement {len(m1_cats)} catégories distinctes (minimum 7)."
            )

    for t_idx, theme in enumerate(m2, start=1):
        if not isinstance(theme, dict):
            fatal_errors.append(f"Thème {t_idx} invalide.")
            continue
        if not str(theme.get("titre", "")).strip():
            fatal_errors.append(f"Thème {t_idx} : titre vide.")
        if not str(theme.get("description", "")).strip():
            fatal_errors.append(f"Thème {t_idx} : description vide.")
        qs = theme.get("questions")
        if not isinstance(qs, list) or len(qs) != EXPECTED_M2_PER_THEME:
            fatal_errors.append(
                f"Thème {t_idx} invalide : {len(qs) if isinstance(qs, list) else 'absent'} questions au lieu de {EXPECTED_M2_PER_THEME}."
            )
            continue
        for q_idx, q in enumerate(qs, start=1):
            check_item_fields(q, f"M2 T{t_idx}-Q{q_idx}", require_question=True)

    for e_idx, enigme in enumerate(m3, start=1):
        check_item_fields(enigme, f"M3 E{e_idx}", require_question=False)
        if not isinstance(enigme, dict):
            continue
        indices = enigme.get("indices")
        if not isinstance(indices, list) or len(indices) != EXPECTED_M3_CLUES:
            fatal_errors.append(
                f"Énigme {e_idx} invalide : {len(indices) if isinstance(indices, list) else 'absent'} indices au lieu de {EXPECTED_M3_CLUES}."
            )
            continue
        cleaned_clues = [str(ind or "").strip() for ind in indices]
        if any(len(c) < 12 for c in cleaned_clues):
            fatal_errors.append(f"Énigme {e_idx} : un indice est vide ou trop court.")
        if len({normalize_text(c) for c in cleaned_clues}) < EXPECTED_M3_CLUES:
            fatal_errors.append(f"Énigme {e_idx} : indices en double.")
        if check_quality:
            for leak in find_clue_leaks(str(enigme.get("reponse", "")), cleaned_clues):
                fatal_errors.append(f"Énigme {e_idx} fuite : {leak}.")

    return {
        "fatal_errors": fatal_errors,
        "duplicate_answers": duplicate_answers,
    }


# ==============================================================================
# 4. SÉLECTION DES MODÈLES GEMINI & GESTION DES ERREURS
# ==============================================================================
def get_ranked_text_models(client: genai.Client) -> list[str]:
    excluded = (
        "embedding",
        "imagen",
        "veo",
        "aqa",
        "tts",
        "audio",
        "robotics",
        "computer-use",
        "deep-research",
        "-image",
        "nano-banana",
        "omni",
        "live",
        "lyria",
        "transcribe",
    )
    candidates = []

    for m in client.models.list():
        actions = getattr(m, "supported_actions", None) or getattr(m, "supported_generation_methods", []) or []
        if "generateContent" not in actions:
            continue
        name = m.name.replace("models/", "")
        if name.startswith("gemini-") and not any(kw in name for kw in excluded):
            candidates.append(name)

    def score_model(name: str) -> tuple:
        version_match = re.search(r"gemini-(\d+)(?:\.(\d+))?", name)
        major = int(version_match.group(1)) if version_match else 0
        minor = int(version_match.group(2)) if (version_match and version_match.group(2)) else 0

        is_codename = any(code in name for code in ("hydrogen", "carbon", "neon", "argon"))

        # Qualité : Pro (3) > Flash (2) > Flash-Lite (1)
        if "flash-lite" in name:
            tier = 1
        elif "flash" in name:
            tier = 2
        elif "pro" in name:
            tier = 3
        else:
            tier = 0

        is_stable = 0 if ("exp" in name or "preview" in name) else 1
        is_alias = 1 if (name.endswith("-latest") or not re.search(r"-\d{3,}$", name)) else 0

        return (not is_codename, major, minor, tier, is_stable, is_alias)

    ranked = sorted(set(candidates), key=score_model, reverse=True)
    if not ranked:
        raise RuntimeError("Aucun modèle texte compatible trouvé sur cette clé API.")
    return ranked


def classify_api_error(exc: Exception) -> str:
    msg = str(exc).lower()
    if any(k in msg for k in ("api_key_invalid", "api key not valid", "permission_denied", "401", "403")):
        return "auth"
    if "per day" in msg or "perday" in msg or "daily quota" in msg:
        return "daily_quota"
    if any(k in msg for k in ("429", "resource_exhausted", "500", "502", "503", "504", "unavailable", "deadline", "timeout")):
        return "transient"
    return "other"


def call_model_with_retry(
    client: genai.Client,
    model_name: str,
    system_instruction: str,
    prompt: str,
    temperature: float,
) -> dict:
    """Appelle Gemini avec backoff exponentiel sur erreurs transitoires."""
    for attempt in range(MAX_TRANSIENT_RETRIES + 1):
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    response_mime_type="application/json",
                    response_schema=SessionQPUC,
                    temperature=temperature,
                ),
            )
            text = (response.text or "").strip()
            if not text:
                raise ValueError("Réponse vide reçue du modèle.")
            return json.loads(text)
        except Exception as exc:
            kind = classify_api_error(exc)
            if kind == "auth":
                raise RuntimeError(f"Erreur d'authentification API Gemini : {exc}") from exc
            if kind == "transient" and attempt < MAX_TRANSIENT_RETRIES:
                delay = 3 * (2 ** attempt)
                print(f"  ↻ Erreur transitoire sur {model_name} (essai {attempt + 1}/{MAX_TRANSIENT_RETRIES + 1}), nouvelle tentative dans {delay}s : {exc}")
                time.sleep(delay)
                continue
            raise


# ==============================================================================
# 5. CONSTRUCTION DU PROMPT & ANGLE ÉDITORIAL DU JOUR
# ==============================================================================
SYSTEM_INSTRUCTION = (
    "Tu es le rédacteur en chef et vérificateur factuel de l'émission télévisée française "
    "« Questions pour un champion ». Tu produis des éditions quotidiennement renouvelées, "
    "variées, rigoureusement exactes et sans jamais recycler les réponses récentes."
)


def pick_daily_themes(target_date: datetime.date, recent_themes: list[str]) -> list[str]:
    recent_norm = " | ".join(normalize_text(t) for t in recent_themes)
    pool_len = len(DAILY_THEME_POOL)
    # Utilise un pas premier (7) pour disperser les domaines sur une même édition
    start = (target_date.toordinal() * 5) % pool_len
    stride = 7
    selected: list[str] = []
    for step in range(pool_len):
        candidate = DAILY_THEME_POOL[(start + step * stride) % pool_len]
        if candidate in selected:
            continue
        key_words = [w for w in normalize_text(candidate).split() if len(w) >= 6][:2]
        if key_words and recent_norm and all(w in recent_norm for w in key_words):
            continue
        selected.append(candidate)
        if len(selected) == EXPECTED_M2_THEMES:
            break
    if len(selected) < EXPECTED_M2_THEMES:
        for step in range(pool_len):
            candidate = DAILY_THEME_POOL[(start + step * stride) % pool_len]
            if candidate not in selected:
                selected.append(candidate)
            if len(selected) == EXPECTED_M2_THEMES:
                break
    return selected


def build_prompt(target_date: datetime.date, history: dict) -> str:
    today_str = target_date.isoformat()
    suggested_themes = pick_daily_themes(target_date, history["recent_themes"])

    themes_block = "\n".join(f"  {i}. {t}" for i, t in enumerate(suggested_themes, start=1))

    recent_themes_block = ""
    if history["recent_themes"]:
        recent_themes_block = (
            "\nThèmes déjà traités récemment en « Quatre à la suite » (NE PAS reprendre ni paraphraser) :\n"
            + ", ".join(history["recent_themes"][:40])
            + "\n"
        )

    exclusion_block = ""
    if history["prompt_answers"]:
        exclusion_block = (
            f"\nLISTE STRICTE D'EXCLUSION ({len(history['prompt_answers'])} réponses utilisées sur les derniers jours — "
            "INTERDICTION ABSOLUE d'en réutiliser une seule, ni sous une variante proche) :\n"
            + ", ".join(history["prompt_answers"])
            + "\n"
        )

    return f"""
Génère l'édition complète et rigoureusement vérifiée du {today_str} pour « Questions pour un champion ».

QUANTITÉS EXACTES (CRITIQUE) :
- "neuf_points" : EXACTEMENT {EXPECTED_M1} questions de rapidité (index 0 à 11), couvrant les 9 catégories canoniques ({", ".join(CANONICAL_CATEGORIES)}). Ne t'arrête pas à 9 questions malgré le nom historique.
- "quatre_a_la_suite" : EXACTEMENT {EXPECTED_M2_THEMES} thèmes distincts, avec EXACTEMENT {EXPECTED_M2_PER_THEME} questions progressives par thème (16 questions au total).
- "face_a_face" : EXACTEMENT {EXPECTED_M3} énigmes progressives (index 0 à 7), chacune ayant EXACTEMENT {EXPECTED_M3_CLUES} indices du plus pointu (4 pts) au plus évident (1 pt).

DIRECTIONS THÉMATIQUES DU JOUR pour « quatre_a_la_suite » (inspire-toi de ces 4 axes pour renouveler le répertoire) :
{themes_block}

RÈGLES DE QUALITÉ IMPÉRATIVES :
1. Zéro réponse en double au sein de la même session ET zéro réponse provenant de la liste d'exclusion ci-dessous.
2. Évite les grands classiques surexploités des manuels scolaires : privilégie des personnages, œuvres, lieux, batailles, découvertes et notions authentiquement dignes de QPUC mais renouvelés.
3. Dans "face_a_face", AUCUN indice ne doit jamais contenir la réponse, son nom de famille, ou un dérivé direct (ne termine JAMAIS le 4e indice par « C'est X » ou « Il s'appelait X »).
4. Utilise UNIQUEMENT ces 9 valeurs exactes pour le champ "categorie" : {", ".join(CANONICAL_CATEGORIES)}.
5. Rédaction élégante en français soutenu, faits 100 % exacts et vérifiables, explication pédagogique et moyen mnémotechnique concret pour chaque entrée.
6. Donne un "titre_session" original lié au contenu du jour (pas de titre générique).
{recent_themes_block}{exclusion_block}
""".strip()


def build_repair_prompt(base_prompt: str, validation: dict) -> str:
    issues = []
    if validation["fatal_errors"]:
        issues.append("Erreurs bloquantes à corriger :\n- " + "\n- ".join(validation["fatal_errors"][:15]))
    if validation["duplicate_answers"]:
        issues.append(
            "Réponses en doublon avec les éditions récentes (à REMPLACER impérativement par des sujets totalement différents) :\n- "
            + "\n- ".join(validation["duplicate_answers"][:25])
        )
    return (
        base_prompt
        + "\n\nCORRECTION DEMANDÉE SUR LA TENTATIVE PRÉCÉDENTE :\n"
        + "\n\n".join(issues)
        + "\nRégénère l'intégralité du JSON corrigé en éliminant absolument toutes ces erreurs."
    )


# ==============================================================================
# 6. ÉCRITURE ATOMIQUE, INDEX & RAPPORT CI
# ==============================================================================
def write_json_atomic(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=path.parent, delete=False, suffix=".tmp"
    ) as tmp:
        json.dump(data, tmp, ensure_ascii=False, indent=2)
        tmp.write("\n")
        tmp_path = Path(tmp.name)
    tmp_path.replace(path)


def rebuild_index(data_dir: Path) -> int:
    """Reconstruit data/index.json de manière déterministe à partir de data/archives/*.json."""
    archives = list_archive_files(data_dir)
    sessions = []
    for date_str, fpath in archives[:MAX_INDEX_SESSIONS]:
        try:
            content = json.loads(fpath.read_text(encoding="utf-8"))
            titre = str(content.get("titre_session") or f"Édition du {date_str}").strip()
        except Exception:
            titre = f"Édition du {date_str}"
        sessions.append({
            "date": date_str,
            "titre": titre,
            "file": f"data/archives/{date_str}.json",
        })

    index_path = data_dir / "index.json"
    write_json_atomic(index_path, {"sessions": sessions})
    return len(sessions)


def write_github_summary(lines: list[str]) -> None:
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if not summary_path:
        return
    try:
        with open(summary_path, "a", encoding="utf-8") as fh:
            fh.write("\n".join(lines) + "\n")
    except Exception:
        pass


# ==============================================================================
# 7. ORCHESTRATION PRINCIPALE
# ==============================================================================
def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Génère et archive l'édition quotidienne QPUC.")
    parser.add_argument(
        "--date",
        help="Date cible YYYY-MM-DD (défaut : aujourd'hui en Europe/Paris).",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Régénère l'édition même si une archive valide existe déjà pour cette date.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Génère et valide sans écrire dans data/.",
    )
    parser.add_argument(
        "--data-dir",
        default="data",
        help="Dossier des données (défaut : data).",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    data_dir = Path(args.data_dir)
    archives_dir = data_dir / "archives"
    archives_dir.mkdir(parents=True, exist_ok=True)

    if args.date:
        target_date = datetime.date.fromisoformat(args.date)
    else:
        target_date = datetime.datetime.now(TIMEZONE).date()
    today_str = target_date.isoformat()

    archive_path = archives_dir / f"{today_str}.json"
    latest_path = data_dir / "questions.json"

    # Idempotence : ne régénère pas si l'édition du jour est déjà présente et valide
    if archive_path.exists() and not args.force:
        try:
            existing = json.loads(archive_path.read_text(encoding="utf-8"))
            check = validate_session(existing, check_quality=False)
            if not check["fatal_errors"]:
                print(f"Édition du {today_str} déjà présente et valide ({archive_path}). Aucune génération requise (utilisez --force pour régénérer).")
                # Garantit que questions.json reflète la dernière édition disponible
                newest = list_archive_files(data_dir)
                if newest and newest[0][0] == today_str and not args.dry_run:
                    write_json_atomic(latest_path, existing)
                    rebuild_index(data_dir)
                return
        except Exception as exc:
            print(f"Archive existante illisible ({exc}), régénération...")

    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("La variable d'environnement GEMINI_API_KEY est manquante.")

    client = genai.Client(api_key=api_key)
    history = load_history(data_dir, target_date=today_str)
    print(
        f"Historique chargé : {history['archive_count']} archives | "
        f"{len(history['hard_blocked_norm'])} réponses bloquées ({HARD_DEDUP_DAYS}j) | "
        f"{len(history['recent_themes'])} thèmes récents ({THEME_EXCLUSION_DAYS}j)."
    )

    base_prompt = build_prompt(target_date, history)
    ranked_models = get_ranked_text_models(client)[:MAX_MODELS_TO_TRY]
    print(f"Modèles retenus par ordre de priorité : {', '.join(ranked_models)}")

    session_data = None
    used_model = None
    used_duplicates: list[str] = []
    best_fallback: tuple[int, str, dict, list[str]] | None = None
    last_error = None
    start_ts = time.monotonic()

    for model_name in ranked_models:
        current_prompt = base_prompt
        for repair_round in range(MAX_REPAIR_ATTEMPTS + 1):
            label = model_name if repair_round == 0 else f"{model_name} (correction #{repair_round})"
            print(f"Tentative de génération avec {label}...")
            try:
                raw_payload = call_model_with_retry(
                    client=client,
                    model_name=model_name,
                    system_instruction=SYSTEM_INSTRUCTION,
                    prompt=current_prompt,
                    temperature=0.85 if repair_round == 0 else 0.75,
                )
            except RuntimeError:
                raise
            except Exception as exc:
                last_error = exc
                print(f"  ✕ Échec API avec {label} : {exc}")
                break

            raw_payload["date_generation"] = today_str
            normalize_session_categories(raw_payload)
            validation = validate_session(raw_payload, blocked_norm=history["hard_blocked_norm"])
            fatal = validation["fatal_errors"]
            dups = validation["duplicate_answers"]

            if not fatal and not dups:
                session_data = raw_payload
                used_model = label
                used_duplicates = []
                print(f"  ✓ Succès parfait avec {label} (36 questions uniques, 0 fuite d'indice) !")
                break

            if not fatal and dups:
                dup_count = len(dups)
                print(f"  ⚠ Structure valide mais {dup_count} doublon(s) récent(s) : {', '.join(dups[:10])}")
                if best_fallback is None or dup_count < best_fallback[0]:
                    best_fallback = (dup_count, label, raw_payload, dups)
            else:
                print(f"  ✕ Validation échouée avec {label} : {' | '.join(fatal[:4])}")
                if dups:
                    print(f"    + {len(dups)} doublon(s) : {', '.join(dups[:8])}")

            if repair_round < MAX_REPAIR_ATTEMPTS:
                current_prompt = build_repair_prompt(base_prompt, validation)
            else:
                last_error = RuntimeError(
                    f"{len(fatal)} erreur(s) fatale(s), {len(dups)} doublon(s) récent(s)"
                )

        if session_data is not None:
            break

    # Filet de sécurité : évite de manquer une journée entière si tous les modèles gardent 1-3 doublons mineurs
    if session_data is None and best_fallback is not None:
        dup_count, label, payload, dups = best_fallback
        if dup_count <= MAX_ACCEPTED_FALLBACK_DUPS:
            session_data = payload
            used_model = f"{label} [fallback]"
            used_duplicates = dups
            print(
                f"⚠ Aucun candidat 0-doublon trouvé ; conservation du meilleur candidat valide ({label}, "
                f"{dup_count} doublon(s) : {', '.join(dups)})."
            )

    if session_data is None:
        raise RuntimeError(f"Impossible de générer une session valide : {last_error}")

    elapsed = time.monotonic() - start_ts
    m1_cats = sorted({q["categorie"] for q in session_data["neuf_points"]})
    m2_themes = [t["titre"] for t in session_data["quatre_a_la_suite"]]

    summary_lines = [
        f"### Édition QPUC du `{today_str}`",
        f"- **Titre** : {session_data.get('titre_session', '')}",
        f"- **Modèle** : `{used_model}` ({elapsed:.1f}s)",
        f"- **Contenu** : {EXPECTED_M1} Neuf points + {EXPECTED_M2_THEMES}×{EXPECTED_M2_PER_THEME} Quatre à la suite + {EXPECTED_M3} Face-à-face (60 pts max)",
        f"- **Thèmes M2** : " + " • ".join(m2_themes),
        f"- **Catégories M1 ({len(m1_cats)})** : " + ", ".join(m1_cats),
        f"- **Doublons tolérés (fallback)** : {len(used_duplicates)}" + (f" ({', '.join(used_duplicates)})" if used_duplicates else ""),
    ]

    if args.dry_run:
        print("\n[DRY RUN] Aucun fichier écrit.")
        print("\n".join(summary_lines))
        return

    # 1. Écriture atomique de l'archive datée
    write_json_atomic(archive_path, session_data)

    # 2. Mise à jour de data/questions.json uniquement si c'est l'édition la plus récente
    all_archives = list_archive_files(data_dir)
    if all_archives and all_archives[0][0] == today_str:
        write_json_atomic(latest_path, session_data)
    else:
        print(f"Archive {today_str} enregistrée sans écraser questions.json (une édition plus récente existe : {all_archives[0][0]}).")

    # 3. Reconstruction déterministe de data/index.json
    total_indexed = rebuild_index(data_dir)

    print(f"Édition enregistrée ({archive_path}), index reconstruit ({total_indexed} sessions).")
    write_github_summary(summary_lines)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERREUR FATALE : {exc}", file=sys.stderr)
        sys.exit(1)
