import glob
import json
import os
import re
import sys
from datetime import datetime
from zoneinfo import ZoneInfo
from pydantic import BaseModel, Field
from google import genai
from google.genai import types

# --- Définition du schéma strict (Structured Outputs) ---

class QuestionSimple(BaseModel):
    categorie: str = Field(description="Catégorie courte (ex: Histoire, Sciences, Littérature, Géographie, Cinéma, Musique, Arts, Sport, Mythologie)")
    question: str = Field(description="Énoncé précis et sans ambiguïté")
    reponse: str = Field(description="Réponse exacte et concise")
    explication: str = Field(description="Explication détaillée, contexte historique ou scientifique (3-4 phrases)")
    moyen_mnemotechnique: str = Field(description="Une astuce courte, un repère visuel ou un moyen mnémotechnique percutant pour ne jamais oublier cette réponse")

class ThemeQuatreALaSuite(BaseModel):
    titre: str = Field(description="Titre accrocheur du thème")
    description: str = Field(description="Courte phrase d'introduction au thème")
    questions: list[QuestionSimple] = Field(min_length=4, max_length=4, description="Exactement 4 questions progressives sur ce thème")

class QuestionFaceAFace(BaseModel):
    categorie: str = Field(description="Type de sujet (ex: Personnage historique, Œuvre d'art, Concept scientifique, Lieu célèbre)")
    indices: list[str] = Field(
        min_length=4,
        max_length=4,
        description="Exactement 4 indices classés du plus difficile (4 pts) au plus évident (1 pt)."
    )
    reponse: str = Field(description="La réponse attendue")
    explication: str = Field(description="Synthèse des points clés à retenir pour Questions pour un champion")
    moyen_mnemotechnique: str = Field(description="Astuce courte ou repère chronologique pour mémoriser durablement le sujet")

class SessionQPUC(BaseModel):
    date_generation: str = Field(description="Date au format YYYY-MM-DD")
    titre_session: str = Field(description="Titre général de la session du jour")
    neuf_points: list[QuestionSimple] = Field(min_length=9, max_length=9, description="9 questions de rapidité sur des domaines variés")
    quatre_a_la_suite: list[ThemeQuatreALaSuite] = Field(min_length=4, max_length=4, description="4 thèmes distincts et variés de 4 questions chacun")
    face_a_face: list[QuestionFaceAFace] = Field(min_length=5, max_length=5, description="5 énigmes progressives à 4 indices sur des domaines variés")


def get_ranked_text_models(client: genai.Client) -> list[str]:
    excluded = (
        "embedding", "imagen", "veo", "aqa", "tts", "audio",
        "robotics", "computer-use", "deep-research",
        "-image", "nano-banana", "omni"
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
        # 1. Extraction précise de la version majeure et mineure (ex: gemini-3.8 -> (3, 8))
        version_match = re.search(r"gemini-(\d+)(?:\.(\d+))?", name)
        major = int(version_match.group(1)) if version_match else 0
        minor = int(version_match.group(2)) if (version_match and version_match.group(2)) else 0

        # Ignorer les noms de code expérimentaux non numériques ou spéciaux si nécessaire
        is_codename = any(code in name for code in ("hydrogen", "carbon", "neon", "argon"))

        # 2. Hiérarchie de qualité pour la culture générale QPUC : pro > flash > flash-lite
        if "flash-lite" in name:
            tier = 1
        elif "flash" in name:
            tier = 2
        elif "pro" in name:
            tier = 3
        else:
            tier = 0

        # 3. Stabilité (les versions stables passent avant preview/exp à version égale)
        is_stable = 0 if ("exp" in name or "preview" in name) else 1
        is_alias = 1 if (name.endswith("-latest") or not re.search(r"-\d{3,}$", name)) else 0

        # Le tuple garantit un tri déterministe :
        # D'abord éviter les noms de code exotiques, puis la version (major, minor), puis le tier (Pro > Flash > Lite)
        return (not is_codename, major, minor, tier, is_stable, is_alias)

    ranked = sorted(set(candidates), key=score_model, reverse=True)
    if not ranked:
        raise RuntimeError("Aucun modèle texte compatible trouvé sur cette clé API.")
    return ranked
    
def load_history(history_path: str) -> list[str]:
    if not os.path.exists(history_path):
        return []
    try:
        with open(history_path, "r", encoding="utf-8") as f:
            return json.load(f).get("recent_answers", [])
    except Exception:
        return []


def save_history(history_path: str, existing: list[str], new_answers: list[str]) -> None:
    combined = (existing + new_answers)[-200:]
    with open(history_path, "w", encoding="utf-8") as f:
        json.dump({"recent_answers": combined}, f, ensure_ascii=False, indent=2)


def update_archive_index(archives_dir: str, index_path: str) -> None:
    """Scanne data/archives/*.json et génère data/index.json trié du plus récent au plus ancien."""
    entries = []
    for filepath in glob.glob(os.path.join(archives_dir, "*.json")):
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                data = json.load(f)
                date_str = data.get("date_generation") or os.path.splitext(os.path.basename(filepath))[0]
                titre = data.get("titre_session", f"Édition du {date_str}")
                entries.append({
                    "date": date_str,
                    "titre": titre,
                    "file": f"data/archives/{date_str}.json"
                })
        except Exception as e:
            print(f"Avertissement : fichier d'archive ignoré ({filepath}) : {e}", file=sys.stderr)

    entries.sort(key=lambda x: x["date"], reverse=True)
    with open(index_path, "w", encoding="utf-8") as f:
        json.dump({"sessions": entries}, f, ensure_ascii=False, indent=2)


def main():
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        print("Erreur : La variable d'environnement GEMINI_API_KEY est manquante.", file=sys.stderr)
        sys.exit(1)

    archives_dir = os.path.join("data", "archives")
    os.makedirs(archives_dir, exist_ok=True)

    questions_path = os.path.join("data", "questions.json")
    history_path = os.path.join("data", "history.json")
    index_path = os.path.join("data", "index.json")

    today_paris = datetime.now(ZoneInfo("Europe/Paris")).strftime("%Y-%m-%d")
    archive_file_path = os.path.join(archives_dir, f"{today_paris}.json")
    recent_answers = load_history(history_path)

    client = genai.Client(api_key=api_key)
    ranked_models = get_ranked_text_models(client)
    print(f"Modèles détectés par ordre de priorité : {', '.join(ranked_models)}")

    prompt = f"""
    Tu es le rédacteur en chef des questions de l'émission télévisée 'Questions pour un champion'.
    Génère une session d'entraînement complète et exigeante de culture générale pour la date du {today_paris}.

    Structure obligatoire :
    - 12 questions de rapidité (Neuf points gagnants)
    - 4 thèmes distincts de 4 questions chacun (Quatre à la suite — 16 questions au total)
    - 8 énigmes progressives à 4 indices (Face-à-face)

    Règles de qualité impératives :
    1. Variété : Couvre des domaines équilibrés (Histoire, Géographie, Sciences, Littérature, Arts, Cinéma, Musique, Mythologie, Philosophie, Sport, Jeux vidéos).
    2. Précision : Aucune ambiguïté dans les formulations. Les explications doivent être riches et pédagogiques.
    3. Moyen mnémotechnique : Fournis systématiquement une astuce courte et maligne pour ancrer la réponse en mémoire.
    4. Face-à-face : L'indice 1 (4 pts) est pointu mais exact ; l'indice 2 (3 pts) précise le contexte ; l'indice 3 (2 pts) donne un élément célèbre ; l'indice 4 (1 pt) rend la réponse quasi évidente et se termine par 'Je suis...'.
    5. Évite absolument d'utiliser les sujets ou réponses suivants déjà tombés récemment :
       {", ".join(recent_answers) if recent_answers else "Aucun historique pour le moment."}
    """

    response_text = None
    last_error = None

    for model_name in ranked_models:
        try:
            print(f"Tentative de génération avec {model_name}...")
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=SessionQPUC,
                    temperature=0.8,
                ),
            )
            if response.text:
                response_text = response.text
                print(f"Succès avec le modèle {model_name} !")
                break
        except Exception as e:
            last_error = e
            print(f"Échec avec {model_name} ({e}). Passage au modèle de secours suivant...", file=sys.stderr)

    if not response_text:
        print(f"Erreur fatale : Tous les modèles ont échoué. Dernière erreur : {last_error}", file=sys.stderr)
        sys.exit(1)

    session_data = json.loads(response_text)
    session_data["date_generation"] = today_paris

    # 1. Écriture du fichier courant (data/questions.json)
    with open(questions_path, "w", encoding="utf-8") as f:
        json.dump(session_data, f, ensure_ascii=False, indent=2)

    # 2. Sauvegarde dans l'archive datée (data/archives/YYYY-MM-DD.json)
    with open(archive_file_path, "w", encoding="utf-8") as f:
        json.dump(session_data, f, ensure_ascii=False, indent=2)

    # 3. Mise à jour de l'index des archives (data/index.json)
    update_archive_index(archives_dir, index_path)

    # 4. Mise à jour de l'historique anti-doublon
    new_answers = (
        [q["reponse"] for q in session_data["neuf_points"]]
        + [q["reponse"] for t in session_data["quatre_a_la_suite"] for q in t["questions"]]
        + [f["reponse"] for f in session_data["face_a_face"]]
    )
    save_history(history_path, recent_answers, new_answers)

    print(f"Succès : Session sauvegardée dans {questions_path} et archivée dans {archive_file_path}.")


if __name__ == "__main__":
    main()
