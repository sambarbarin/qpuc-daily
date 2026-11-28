import datetime
import json
import os
import re
from pathlib import Path
from zoneinfo import ZoneInfo

from google import genai
from google.genai import types
from pydantic import BaseModel, Field


# ==============================================================================
# 1. SCHÉMA PYDANTIC STRICT (12 + 16 + 8)
# ==============================================================================
class QuestionItem(BaseModel):
    categorie: str = Field(
        description="Domaine précis : Histoire, Géographie, Sciences, Littérature, Cinéma, Musique, Arts, Mythologie, Sport ou Culture Générale"
    )
    question: str = Field(
        description="Question précise, factuelle et sans ambiguïté façon Questions pour un champion"
    )
    reponse: str = Field(
        description="Réponse courte, exacte et canonique"
    )
    explication: str = Field(
        description="Explication pédagogique détaillée avec contexte historique ou scientifique"
    )
    moyen_mnemotechnique: str = Field(
        description="Astuce courte et percutante pour retenir facilement la réponse"
    )


class ThemeQuatreALaSuite(BaseModel):
    titre: str = Field(description="Titre accrocheur du thème")
    description: str = Field(description="Sous-titre précisant le périmètre exact du thème")
    questions: list[QuestionItem] = Field(
        min_length=4,
        max_length=4,
        description="OBLIGATOIRE : liste de exactement 4 questions progressives sur ce thème."
    )


class EnigmeFaceAFace(BaseModel):
    categorie: str = Field(description="Domaine de l'énigme")
    indices: list[str] = Field(
        min_length=4,
        max_length=4,
        description="OBLIGATOIRE : liste de exactement 4 indices du plus difficile (4 pts) au plus évident (1 pt), sans jamais citer la réponse."
    )
    reponse: str = Field(description="Personnage, lieu, œuvre, notion ou événement recherché")
    explication: str = Field(description="Synthèse culturelle complète sur la réponse")
    moyen_mnemotechnique: str = Field(description="Repère mnémotechnique efficace")


class SessionQPUC(BaseModel):
    date_generation: str = Field(description="Date au format YYYY-MM-DD")
    titre_session: str = Field(description="Titre éditorial de l'édition du jour")
    neuf_points: list[QuestionItem] = Field(
        min_length=12,
        max_length=12,
        description="OBLIGATOIRE : liste de exactement 12 questions de rapidité (ni 9, ni 10, exactement 12 éléments)."
    )
    quatre_a_la_suite: list[ThemeQuatreALaSuite] = Field(
        min_length=4,
        max_length=4,
        description="OBLIGATOIRE : liste de exactement 4 thèmes distincts contenant chacun 4 questions."
    )
    face_a_face: list[EnigmeFaceAFace] = Field(
        min_length=8,
        max_length=8,
        description="OBLIGATOIRE : liste de exactement 8 énigmes progressives à 4 indices (ni 5, exactement 8 éléments)."
    )


# ==============================================================================
# 2. SÉLECTION ET TRI INTELLIGENT DES MODÈLES GEMINI
# ==============================================================================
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
        version_match = re.search(r"gemini-(\d+)(?:\.(\d+))?", name)
        major = int(version_match.group(1)) if version_match else 0
        minor = int(version_match.group(2)) if (version_match and version_match.group(2)) else 0

        is_codename = any(code in name for code in ("hydrogen", "carbon", "neon", "argon"))

        # Hiérarchie de qualité : Pro (3) > Flash (2) > Flash-Lite (1)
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


# ==============================================================================
# 3. ANTI-DOUBLONS & VALIDATION STRUCTURELLE
# ==============================================================================
def get_recent_answers(data_dir: Path, max_sessions: int = 7) -> list[str]:
    """Récupère les réponses des dernières éditions pour éviter toute répétition."""
    recent = []
    index_file = data_dir / "index.json"
    files_to_check = []

    if index_file.exists():
        try:
            idx_data = json.loads(index_file.read_text(encoding="utf-8"))
            for s in idx_data.get("sessions", [])[:max_sessions]:
                files_to_check.append(Path(s["file"]))
        except Exception:
            pass

    if not files_to_check and (data_dir / "questions.json").exists():
        files_to_check.append(data_dir / "questions.json")

    for fpath in files_to_check:
        if not fpath.exists():
            continue
        try:
            content = json.loads(fpath.read_text(encoding="utf-8"))
            for q in content.get("neuf_points", []):
                recent.append(q.get("reponse", ""))
            for t in content.get("quatre_a_la_suite", []):
                for q in t.get("questions", []):
                    recent.append(q.get("reponse", ""))
            for f in content.get("face_a_face", []):
                recent.append(f.get("reponse", ""))
        except Exception:
            continue

    return [r for r in dict.fromkeys(recent) if r]


def validate_session_structure(payload: dict) -> None:
    """Vérifie que les compteurs exacts 12 + (4x4) + (8x4) sont respectés."""
    m1 = payload.get("neuf_points", [])
    if len(m1) != 12:
        raise ValueError(f"Manche 1 invalide : {len(m1)} questions reçues au lieu de 12.")

    m2 = payload.get("quatre_a_la_suite", [])
    if len(m2) != 4:
        raise ValueError(f"Manche 2 invalide : {len(m2)} thèmes reçus au lieu de 4.")
    for i, theme in enumerate(m2, start=1):
        qs = theme.get("questions", [])
        if len(qs) != 4:
            raise ValueError(f"Thème {i} invalide : {len(qs)} questions reçues au lieu de 4.")

    m3 = payload.get("face_a_face", [])
    if len(m3) != 8:
        raise ValueError(f"Manche 3 invalide : {len(m3)} énigmes reçues au lieu de 8.")
    for i, enigme in enumerate(m3, start=1):
        indices = enigme.get("indices", [])
        if len(indices) != 4:
            raise ValueError(f"Énigme {i} invalide : {len(indices)} indices reçus au lieu de 4.")


# ==============================================================================
# 4. GÉNÉRATION & ARCHIVAGE
# ==============================================================================
def main() -> None:
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("La variable d'environnement GEMINI_API_KEY est manquante.")

    client = genai.Client(api_key=api_key)
    today_str = datetime.datetime.now(ZoneInfo("Europe/Paris")).strftime("%Y-%m-%d")

    data_dir = Path("data")
    archives_dir = data_dir / "archives"
    archives_dir.mkdir(parents=True, exist_ok=True)

    recent_answers = get_recent_answers(data_dir)
    exclusion_block = ""
    if recent_answers:
        exclusion_block = (
            "\nRéponses déjà utilisées récemment (NE PAS les réutiliser) :\n- "
            + "\n- ".join(recent_answers[:120])
        )

    prompt = f"""
Tu es le rédacteur en chef et auteur principal des questions de l'émission « Questions pour un champion ».
Génère l'édition complète et rigoureusement vérifiée du {today_str}.

ATTENTION AUX QUANTITÉS EXACTES (CRITIQUE) :
- Le tableau JSON "neuf_points" DOIT contenir EXACTEMENT 12 objets questions (index 0 à 11) couvrant des domaines variés (Histoire, Géographie, Sciences, Littérature, Cinéma, Musique, Arts, Mythologie, Sport). Ne t'arrête surtout pas à 9 questions malgré le nom historique de la manche.
- Le tableau JSON "quatre_a_la_suite" DOIT contenir EXACTEMENT 4 thèmes distincts, avec EXACTEMENT 4 questions par thème (16 questions au total), avec progression logique de difficulté au sein de chaque thème.
- Le tableau JSON "face_a_face" DOIT contenir EXACTEMENT 8 énigmes progressives (index 0 à 7), chacune ayant EXACTEMENT 4 indices, du premier indice très pointu (4 pts) au quatrième indice évident (1 pt), sans jamais mentionner la réponse dans les indices.

Exigences éditoriales :
- Faits 100 % exacts, vérifiables et sans ambiguïté.
- Rédaction élégante en français soutenu, digne du jeu télévisé.
- Pour chaque question ou énigme, fournis une explication enrichissante et un moyen mnémotechnique concret.
{exclusion_block}
""".strip()

    ranked_models = get_ranked_text_models(client)
    print(f"Modèles détectés par ordre de priorité : {', '.join(ranked_models)}")

    session_data = None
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
                    temperature=0.7,
                ),
            )
            raw_payload = json.loads(response.text)
            raw_payload["date_generation"] = today_str
            validate_session_structure(raw_payload)
            session_data = raw_payload
            print(f"Succès avec le modèle {model_name} (12 + 16 + 8 = 36 questions validées) !")
            break
        except Exception as exc:
            last_error = exc
            print(f"Échec avec {model_name} : {exc}")

    if session_data is None:
        raise RuntimeError(f"Impossible de générer une session valide : {last_error}")

    # 1. Écriture de l'édition du jour
    latest_path = data_dir / "questions.json"
    latest_path.write_text(json.dumps(session_data, ensure_ascii=False, indent=2), encoding="utf-8")

    # 2. Sauvegarde dans les archives datées
    archive_rel_path = f"data/archives/{today_str}.json"
    archive_path = Path(archive_rel_path)
    archive_path.write_text(json.dumps(session_data, ensure_ascii=False, indent=2), encoding="utf-8")

    # 3. Mise à jour de data/index.json
    index_path = data_dir / "index.json"
    sessions = []
    if index_path.exists():
        try:
            existing = json.loads(index_path.read_text(encoding="utf-8"))
            sessions = existing.get("sessions", [])
        except Exception:
            sessions = []

    sessions = [s for s in sessions if s.get("date") != today_str]
    sessions.insert(0, {
        "date": today_str,
        "titre": session_data.get("titre_session", f"Édition du {today_str}"),
        "file": archive_rel_path,
    })

    index_path.write_text(
        json.dumps({"sessions": sessions[:60]}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"Édition enregistrée dans {latest_path} et archivée dans {archive_path}.")


if __name__ == "__main__":
    main()
