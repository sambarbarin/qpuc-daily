let quizData = null;
let state = {
  date: null,
  elapsedSeconds: 0,
  m1: {},
  m2: {},
  m3: {}
};

let customState = {}; // index -> { revealed: bool, correct: bool|null }
let customQuizData = null;
let timerInterval = null;

document.addEventListener("DOMContentLoaded", async () => {
  setupTabs();
  setupCustomTraining();
  document.getElementById("reset-btn").addEventListener("click", resetSession);
  await loadQuiz();
  startTimer();
});

function setupTabs() {
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((b) => {
        b.classList.remove("active", "border-amber-400", "border-indigo-400", "text-white");
        b.classList.add("border-transparent", b.dataset.tab === "custom" ? "text-indigo-400" : "text-slate-400");
      });
      document.querySelectorAll(".tab-panel").forEach((p) => {
        p.classList.add("hidden");
        p.classList.remove("block");
      });

      const isCustom = btn.dataset.tab === "custom";
      btn.classList.add("active", isCustom ? "border-indigo-400" : "border-amber-400", "text-white");
      btn.classList.remove("border-transparent", "text-slate-400", "text-indigo-400");

      const target = btn.dataset.tab;
      const panel = document.getElementById(target);
      panel.classList.remove("hidden");
      panel.classList.add("block");

      if (target === "bilan") renderBilan();
    });
  });
}

async function loadQuiz() {
  try {
    const res = await fetch(`data/questions.json?t=${Date.now()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    quizData = await res.json();

    document.getElementById("session-meta").textContent =
      `${quizData.titre_session} • Édition du ${quizData.date_generation}`;

    loadSavedState(quizData.date_generation);
    renderAll();
  } catch (err) {
    const banner = document.getElementById("error-banner");
    banner.textContent = `Impossible de charger les questions du jour (${err.message}). Vérifie que data/questions.json est valide.`;
    banner.classList.remove("hidden");
  }
}

function loadSavedState(currentDate) {
  const raw = localStorage.getItem("qpuc_daily_state");
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed.date === currentDate) {
        state = parsed;
        return;
      }
    } catch (_) {}
  }
  state = { date: currentDate, elapsedSeconds: 0, m1: {}, m2: {}, m3: {} };
  saveState();
}

function saveState() {
  localStorage.setItem("qpuc_daily_state", JSON.stringify(state));
  updateScoreUI();
}

function resetSession() {
  if (!confirm("Veux-tu réinitialiser ta progression et ton chronomètre pour cette session ?")) return;
  state = { date: quizData.date_generation, elapsedSeconds: 0, m1: {}, m2: {}, m3: {} };
  saveState();
  renderAll();
}

function startTimer() {
  if (timerInterval) clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    state.elapsedSeconds += 1;
    const mins = String(Math.floor(state.elapsedSeconds / 60)).padStart(2, "0");
    const secs = String(state.elapsedSeconds % 60).padStart(2, "0");
    document.getElementById("timer").textContent = `${mins}:${secs}`;
    if (state.elapsedSeconds % 5 === 0) saveState();
  }, 1000);
}

function renderAll() {
  renderManche1();
  renderManche2();
  renderManche3();
  updateScoreUI();
}

function cardBorderClass(status) {
  if (status === true) return "border-emerald-500/60 bg-emerald-950/10";
  if (status === false) return "border-rose-500/60 bg-rose-950/10";
  return "border-slate-800 bg-slate-900/70";
}

// --- MANCHE 1 : NEUF POINTS GAGNANTS ---
function renderManche1() {
  const container = document.getElementById("m1-list");
  container.innerHTML = "";

  quizData.neuf_points.forEach((item, idx) => {
    const s = state.m1[idx] || { revealed: false, correct: null };
    const card = document.createElement("div");
    card.className = `border ${cardBorderClass(s.correct)} rounded-2xl p-5 sm:p-6 transition-all shadow-sm`;

    card.innerHTML = `
      <div class="flex items-center justify-between mb-3">
        <span class="text-xs font-bold uppercase tracking-wider text-amber-400 bg-amber-400/10 px-2.5 py-1 rounded-md">
          Question ${idx + 1} • ${escapeHtml(item.categorie)}
        </span>
        <span class="text-xs font-semibold text-slate-400">1 pt</span>
      </div>
      <p class="text-base sm:text-lg font-medium text-slate-100 mb-4 leading-relaxed">${escapeHtml(item.question)}</p>
      ${
        !s.revealed
          ? `<button onclick="revealM1(${idx})" class="bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold px-4 py-2.5 rounded-xl transition shadow-md shadow-blue-600/20">
              Voir la réponse
            </button>`
          : `
            <div class="mt-4 p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-2.5">
              <div class="text-base font-bold text-emerald-400">Réponse : ${escapeHtml(item.reponse)}</div>
              <p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(item.explication)}</p>
              <div class="flex flex-wrap gap-2.5 pt-2">
                <button onclick="scoreM1(${idx}, true)" class="text-xs sm:text-sm font-semibold px-4 py-2 rounded-xl border transition ${
                  s.correct === true
                    ? "bg-emerald-500 text-slate-950 border-emerald-500"
                    : "bg-emerald-500/10 text-emerald-400 border-emerald-500/40 hover:bg-emerald-500/20"
                }">
                  ✓ J'avais juste (+1 pt)
                </button>
                <button onclick="scoreM1(${idx}, false)" class="text-xs sm:text-sm font-semibold px-4 py-2 rounded-xl border transition ${
                  s.correct === false
                    ? "bg-rose-500 text-white border-rose-500"
                    : "bg-rose-500/10 text-rose-400 border-rose-500/40 hover:bg-rose-500/20"
                }">
                  ✕ J'avais faux (0 pt)
                </button>
              </div>
            </div>
          `
      }
    `;
    container.appendChild(card);
  });
}

window.revealM1 = (idx) => {
  state.m1[idx] = { revealed: true, correct: null };
  saveState();
  renderManche1();
};

window.scoreM1 = (idx, isCorrect) => {
  state.m1[idx] = { revealed: true, correct: isCorrect };
  saveState();
  renderManche1();
};

// --- MANCHE 2 : QUATRE À LA SUITE ---
function renderManche2() {
  const container = document.getElementById("m2-list");
  container.innerHTML = "";

  quizData.quatre_a_la_suite.forEach((theme, tIdx) => {
    const block = document.createElement("div");
    block.className = "space-y-4";
    block.innerHTML = `
      <div class="bg-slate-900 border-l-4 border-amber-400 rounded-r-2xl p-4 sm:p-5">
        <h3 class="text-lg font-bold text-white">Thème ${tIdx + 1} : ${escapeHtml(theme.titre)}</h3>
        <p class="text-sm text-slate-400 mt-0.5">${escapeHtml(theme.description)}</p>
      </div>
      <div class="space-y-3" id="m2-theme-${tIdx}"></div>
    `;
    container.appendChild(block);

    const stack = block.querySelector(`#m2-theme-${tIdx}`);
    theme.questions.forEach((q, qIdx) => {
      const key = `${tIdx}-${qIdx}`;
      const s = state.m2[key] || { revealed: false, correct: null };
      const card = document.createElement("div");
      card.className = `border ${cardBorderClass(s.correct)} rounded-2xl p-5 transition-all`;

      card.innerHTML = `
        <div class="flex items-center justify-between mb-2.5">
          <span class="text-xs font-bold uppercase tracking-wider text-blue-400">
            Question ${qIdx + 1}/4 • ${escapeHtml(q.categorie)}
          </span>
          <span class="text-xs font-semibold text-slate-400">1 pt</span>
        </div>
        <p class="text-base font-medium text-slate-100 mb-4">${escapeHtml(q.question)}</p>
        ${
          !s.revealed
            ? `<button onclick="revealM2('${key}')" class="bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold px-4 py-2 rounded-xl transition">
                Voir la réponse
              </button>`
            : `
              <div class="mt-3 p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-2">
                <div class="text-base font-bold text-emerald-400">Réponse : ${escapeHtml(q.reponse)}</div>
                <p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(q.explication)}</p>
                <div class="flex flex-wrap gap-2.5 pt-2">
                  <button onclick="scoreM2('${key}', true)" class="text-xs sm:text-sm font-semibold px-4 py-2 rounded-xl border transition ${
                    s.correct === true
                      ? "bg-emerald-500 text-slate-950 border-emerald-500"
                      : "bg-emerald-500/10 text-emerald-400 border-emerald-500/40 hover:bg-emerald-500/20"
                  }">
                    ✓ J'avais juste (+1 pt)
                  </button>
                  <button onclick="scoreM2('${key}', false)" class="text-xs sm:text-sm font-semibold px-4 py-2 rounded-xl border transition ${
                    s.correct === false
                      ? "bg-rose-500 text-white border-rose-500"
                      : "bg-rose-500/10 text-rose-400 border-rose-500/40 hover:bg-rose-500/20"
                  }">
                    ✕ J'avais faux (0 pt)
                  </button>
                </div>
              </div>
            `
        }
      `;
      stack.appendChild(card);
    });
  });
}

window.revealM2 = (key) => {
  state.m2[key] = { revealed: true, correct: null };
  saveState();
  renderManche2();
};

window.scoreM2 = (key, isCorrect) => {
  state.m2[key] = { revealed: true, correct: isCorrect };
  saveState();
  renderManche2();
};

// --- MANCHE 3 : FACE-À-FACE ---
function renderManche3() {
  const container = document.getElementById("m3-list");
  container.innerHTML = "";

  quizData.face_a_face.forEach((item, idx) => {
    const s = state.m3[idx] || { cluesShown: 1, revealed: false, points: null };
    const currentPoints = 5 - s.cluesShown;
    const status = s.points > 0 ? true : s.points === 0 ? false : null;

    const card = document.createElement("div");
    card.className = `border ${cardBorderClass(status)} rounded-2xl p-5 sm:p-6 transition-all`;

    let cluesHtml = "";
    for (let i = 0; i < s.cluesShown; i++) {
      const pts = 4 - i;
      cluesHtml += `
        <li class="flex items-start gap-3 bg-slate-950/90 border border-slate-800/90 p-3.5 rounded-xl">
          <span class="bg-amber-400 text-slate-950 font-extrabold text-xs px-2.5 py-1 rounded-md shrink-0 mt-0.5">
            ${pts} pt${pts > 1 ? "s" : ""}
          </span>
          <span class="text-sm sm:text-base text-slate-200 leading-relaxed">${escapeHtml(item.indices[i])}</span>
        </li>
      `;
    }

    card.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
        <span class="text-xs font-bold uppercase tracking-wider text-amber-400 bg-amber-400/10 px-2.5 py-1 rounded-md">
          Face-à-face ${idx + 1} • ${escapeHtml(item.categorie)}
        </span>
        <span class="text-xs font-semibold text-slate-300 bg-slate-800 px-3 py-1 rounded-full">
          En jeu : <strong class="text-amber-400">${currentPoints} pt${currentPoints > 1 ? "s" : ""}</strong>
        </span>
      </div>
      <ul class="space-y-2.5 mb-4">${cluesHtml}</ul>
      ${
        !s.revealed
          ? `
            <div class="flex flex-wrap gap-3">
              ${
                s.cluesShown < 4
                  ? `<button onclick="nextClueM3(${idx})" class="bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-semibold px-4 py-2.5 rounded-xl border border-slate-700 transition">
                      Indice suivant (${currentPoints - 1} pt${currentPoints - 1 > 1 ? "s" : ""})
                    </button>`
                  : ""
              }
              <button onclick="revealM3(${idx})" class="bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold px-4 py-2.5 rounded-xl transition shadow-md shadow-amber-500/20">
                J'ai trouvé ! Voir la réponse
              </button>
            </div>
          `
          : `
            <div class="mt-4 p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-2.5">
              <div class="text-base font-bold text-emerald-400">Réponse : ${escapeHtml(item.reponse)}</div>
              <p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(item.explication)}</p>
              <div class="flex flex-wrap gap-2.5 pt-2">
                <button onclick="scoreM3(${idx}, ${currentPoints})" class="text-xs sm:text-sm font-semibold px-4 py-2 rounded-xl border transition ${
                  s.points === currentPoints
                    ? "bg-emerald-500 text-slate-950 border-emerald-500"
                    : "bg-emerald-500/10 text-emerald-400 border-emerald-500/40 hover:bg-emerald-500/20"
                }">
                  ✓ Validé (+${currentPoints} pt${currentPoints > 1 ? "s" : ""})
                </button>
                <button onclick="scoreM3(${idx}, 0)" class="text-xs sm:text-sm font-semibold px-4 py-2 rounded-xl border transition ${
                  s.points === 0
                    ? "bg-rose-500 text-white border-rose-500"
                    : "bg-rose-500/10 text-rose-400 border-rose-500/40 hover:bg-rose-500/20"
                }">
                  ✕ Raté (0 pt)
                </button>
              </div>
            </div>
          `
      }
    `;
    container.appendChild(card);
  });
}

window.nextClueM3 = (idx) => {
  const s = state.m3[idx] || { cluesShown: 1, revealed: false, points: null };
  if (s.cluesShown < 4) {
    s.cluesShown += 1;
    state.m3[idx] = s;
    saveState();
    renderManche3();
  }
};

window.revealM3 = (idx) => {
  const s = state.m3[idx] || { cluesShown: 1, revealed: false, points: null };
  s.revealed = true;
  state.m3[idx] = s;
  saveState();
  renderManche3();
};

window.scoreM3 = (idx, pts) => {
  const s = state.m3[idx] || { cluesShown: 1, revealed: true, points: null };
  s.points = pts;
  state.m3[idx] = s;
  saveState();
  renderManche3();
};

// --- SCORING & BILAN ---
function computeScores() {
  const m1Score = Object.values(state.m1).filter((v) => v.correct === true).length;
  const m2Score = Object.values(state.m2).filter((v) => v.correct === true).length;
  const m3Score = Object.values(state.m3).reduce((acc, v) => acc + (v.points || 0), 0);
  return { m1Score, m2Score, m3Score, total: m1Score + m2Score + m3Score };
}

function updateScoreUI() {
  const { m1Score, m2Score, m3Score, total } = computeScores();
  document.getElementById("score-display").textContent = `${total} / 29 pts`;
  document.getElementById("badge-m1").textContent = `${m1Score}/9`;
  document.getElementById("badge-m2").textContent = `${m2Score}/8`;
  document.getElementById("badge-m3").textContent = `${m3Score}/12`;
}

function renderBilan() {
  const { m1Score, m2Score, m3Score, total } = computeScores();
  const container = document.getElementById("bilan-content");

  const missed = [];
  quizData.neuf_points.forEach((q, idx) => {
    if (state.m1[idx]?.correct === false) missed.push({ manche: "9 points", ...q });
  });
  quizData.quatre_a_la_suite.forEach((t, tIdx) => {
    t.questions.forEach((q, qIdx) => {
      if (state.m2[`${tIdx}-${qIdx}`]?.correct === false) {
        missed.push({ manche: `4 à la suite (${t.titre})`, ...q });
      }
    });
  });
  quizData.face_a_face.forEach((f, idx) => {
    if (state.m3[idx]?.points === 0) {
      missed.push({ manche: "Face-à-face", question: f.indices[3], reponse: f.reponse, explication: f.explication });
    }
  });

  container.innerHTML = `
    <div class="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-6">
      <div class="flex items-center justify-between border-b border-slate-800 pb-4">
        <span class="text-slate-400 font-medium">Score total de la session</span>
        <span class="text-2xl font-extrabold text-amber-400">${total} / 29 pts</span>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div class="bg-slate-950 border border-slate-800 p-4 rounded-xl text-center">
          <div class="text-xs uppercase tracking-wider text-slate-400 font-semibold">9 points gagnants</div>
          <div class="text-xl font-bold text-white mt-1">${m1Score} / 9</div>
        </div>
        <div class="bg-slate-950 border border-slate-800 p-4 rounded-xl text-center">
          <div class="text-xs uppercase tracking-wider text-slate-400 font-semibold">4 à la suite</div>
          <div class="text-xl font-bold text-white mt-1">${m2Score} / 8</div>
        </div>
        <div class="bg-slate-950 border border-slate-800 p-4 rounded-xl text-center">
          <div class="text-xs uppercase tracking-wider text-slate-400 font-semibold">Face-à-face</div>
          <div class="text-xl font-bold text-white mt-1">${m3Score} / 12</div>
        </div>
      </div>

      <div class="pt-2">
        <h3 class="text-lg font-bold text-white mb-4">Fiches de révision du jour (${missed.length})</h3>
        ${
          missed.length === 0
            ? `<p class="text-sm text-slate-400 bg-slate-950/60 border border-slate-800 p-4 rounded-xl">Aucune erreur enregistrée pour le moment. Termine les manches ou évalue tes réponses pour voir apparaître tes fiches de révision ici.</p>`
            : `<div class="space-y-3">
                ${missed
                  .map(
                    (m) => `
                  <div class="bg-slate-950 border border-rose-500/40 rounded-xl p-4 space-y-1.5">
                    <span class="text-xs font-bold uppercase tracking-wider text-rose-400">${escapeHtml(m.manche)}</span>
                    <p class="text-sm font-semibold text-slate-100">${escapeHtml(m.question)}</p>
                    <p class="text-sm font-bold text-emerald-400">Réponse : ${escapeHtml(m.reponse)}</p>
                    <p class="text-xs sm:text-sm text-slate-300 leading-relaxed">${escapeHtml(m.explication)}</p>
                  </div>
                `
                  )
                  .join("")}
              </div>`
        }
      </div>
    </div>
  `;
}

// --- MODE ENTRAINEMENT CIBLE (DÉCOUVERTE DYNAMIQUE + CASCADE DE FALLBACK) ---
function setupCustomTraining() {
  const savedKey = localStorage.getItem("qpuc_user_gemini_key");
  const keyInput = document.getElementById("user-api-key");
  const keyPanel = document.getElementById("api-key-panel");

  if (savedKey) {
    keyInput.value = savedKey;
  } else {
    keyPanel.classList.remove("hidden");
  }

  document.getElementById("toggle-api-config").addEventListener("click", () => {
    keyPanel.classList.toggle("hidden");
  });

  document.getElementById("save-api-key").addEventListener("click", () => {
    const val = keyInput.value.trim();
    if (!val) return alert("Veuillez saisir une clé API valide.");
    localStorage.setItem("qpuc_user_gemini_key", val);
    // Réinitialise le cache des modèles découverts si la clé change
    sessionStorage.removeItem("qpuc_ranked_models");
    keyPanel.classList.add("hidden");
    alert("Clé API enregistrée localement !");
  });

  document.getElementById("custom-quiz-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const apiKey = localStorage.getItem("qpuc_user_gemini_key");
    if (!apiKey) {
      keyPanel.classList.remove("hidden");
      return alert("Configure d'abord ta clé API Gemini pour utiliser le mode d'entraînement ciblé.");
    }

    const topic = document.getElementById("custom-topic").value.trim();
    const level = document.getElementById("custom-level").value;
    if (!topic) return;

    await generateCustomSession(apiKey, topic, level);
  });
}

// Interroge l'API pour lister et classer les meilleurs modèles texte disponibles
async function getRankedTextModels(apiKey) {
  const cached = sessionStorage.getItem("qpuc_ranked_models");
  if (cached) {
    try {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch (_) {}
  }

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error?.message || `Impossible de lister les modèles (HTTP ${res.status})`);
  }

  const data = await res.json();
  const excludedKeywords = ["embedding", "imagen", "veo", "aqa", "tts", "audio", "robotics", "computer-use", "deep-research"];

  const textModels = (data.models || [])
    .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""))
    .filter((name) => name.startsWith("gemini-") && !excludedKeywords.some((kw) => name.includes(kw)));

  // Fonction de score pour classer du plus pertinent/rapide au moins prioritaire
  function scoreModel(name) {
    let score = 0;
    // Version du modèle
    if (name.includes("gemini-3")) score += 300;
    else if (name.includes("gemini-2.5")) score += 200;
    else if (name.includes("gemini-2.0")) score += 100;

    // Architecture (Flash & Lite ont les meilleurs quotas gratuits et latences)
    if (name.includes("flash-lite")) score += 60;
    else if (name.includes("flash")) score += 50;
    else if (name.includes("pro")) score += 30;

    // Pénalité légère pour les versions expérimentales / preview instables
    if (name.includes("exp") || name.includes("preview")) score -= 15;
    // Bonus pour les alias stables (-latest ou sans suffixe de date)
    if (name.endsWith("-latest") || !/-\d{3,}$/.test(name)) score += 10;

    return score;
  }

  const ranked = [...new Set(textModels)].sort((a, b) => scoreModel(b) - scoreModel(a));
  if (ranked.length === 0) {
    throw new Error("Aucun modèle de génération de texte compatible trouvé pour cette clé API.");
  }

  sessionStorage.setItem("qpuc_ranked_models", JSON.stringify(ranked));
  return ranked;
}

async function generateCustomSession(apiKey, topic, level) {
  const btn = document.getElementById("generate-custom-btn");
  const statusBox = document.getElementById("custom-status");
  const statusText = document.getElementById("custom-status-text");
  const resultsBox = document.getElementById("custom-results");

  btn.disabled = true;
  resultsBox.classList.add("hidden");
  statusBox.classList.remove("hidden");
  statusText.textContent = "Détection des meilleurs modèles disponibles sur ta clé...";

  const prompt = `
    Tu es un coach de culture générale pour 'Questions pour un champion'.
    L'utilisateur souhaite s'entraîner sur le thème : "${topic}" (Niveau : ${level}).

    Réponds UNIQUEMENT avec un objet JSON valide (sans balises markdown \`\`\`json) respectant exactement cette structure :
    {
      "synthese": "Un paragraphe pédagogique de 4-5 phrases résumant les repères essentiels à maîtriser sur ce thème.",
      "mots_cles_recherche": ["Expression exacte 1 à rechercher", "Expression exacte 2", "Expression exacte 3"],
      "questions": [
        {
          "question": "Question précise façon QPUC",
          "reponse": "Réponse exacte",
          "explication": "Explication détaillée avec contexte et anecdote."
        }
      ]
    }
    Génère exactement 6 questions progressives (de la plus accessible à la plus pointue).
  `;

  async function callGemini(model, useSearch) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const body = {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.7 }
    };
    if (useSearch) {
      body.tools = [{ google_search: {} }];
    } else {
      body.generationConfig.responseMimeType = "application/json";
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      const err = new Error(errData.error?.message || `Erreur HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  try {
    const rankedModels = await getRankedTextModels(apiKey);
    // On construit une liste de tentatives ordonnées :
    // 1. Les 2 meilleurs modèles AVEC Google Search Grounding
    // 2. Tous les modèles disponibles SANS Google Search (mode JSON pur, quota beaucoup plus large)
    const attempts = [];
    rankedModels.slice(0, 2).forEach((m) => attempts.push({ model: m, useSearch: true }));
    rankedModels.forEach((m) => attempts.push({ model: m, useSearch: false }));

    let data = null;
    let successfulAttempt = null;
    let lastError = null;

    for (const attempt of attempts) {
      try {
        statusText.textContent = `Génération via ${attempt.model}${attempt.useSearch ? " (avec recherche web)" : " (mode JSON direct)"}...`;
        data = await callGemini(attempt.model, attempt.useSearch);
        successfulAttempt = attempt;
        break; // Succès, on sort de la boucle de fallback
      } catch (err) {
        lastError = err;
        // Si erreur d'authentification (400/403 clé invalide), inutile de tester les autres modèles
        if (err.status === 400 || err.status === 403) {
          throw err;
        }
        console.warn(`Échec sur ${attempt.model} (search=${attempt.useSearch}) : ${err.message}. Passage au fallback suivant...`);
      }
    }

    if (!data) {
      throw new Error(`Tous les modèles disponibles ont échoué (Dernière erreur : ${lastError?.message})`);
    }

    const candidate = data.candidates?.[0];
    const rawText = candidate?.content?.parts?.map((p) => p.text || "").join("") || "";
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("Format de réponse invalide reçu de l'IA.");
    customQuizData = JSON.parse(jsonMatch[0]);

    // Extraction des liens vérifiés si Google Search Grounding a abouti
    const chunks = candidate?.groundingMetadata?.groundingChunks || [];
    const verifiedLinks = [];
    const seenUrls = new Set();

    chunks.forEach((chunk) => {
      if (chunk.web?.uri && !seenUrls.has(chunk.web.uri)) {
        seenUrls.add(chunk.web.uri);
        verifiedLinks.push({
          title: chunk.web.title || "Ressource documentaire",
          uri: chunk.web.uri
        });
      }
    });

    // Fallback liens : si le modèle est passé en JSON pur sans Grounding, propose des recherches Wikipédia ciblées
    if (verifiedLinks.length === 0 && Array.isArray(customQuizData.mots_cles_recherche)) {
      customQuizData.mots_cles_recherche.forEach((kw) => {
        verifiedLinks.push({
          title: `Fiche encyclopédique : ${kw}`,
          uri: `https://fr.wikipedia.org/w/index.php?search=${encodeURIComponent(kw)}`
        });
      });
    }

    customState = {};
    renderCustomResults(customQuizData, verifiedLinks);
    statusBox.classList.add("hidden");
    resultsBox.classList.remove("hidden");
  } catch (err) {
    statusBox.classList.add("hidden");
    alert(`Erreur : ${err.message}`);
  } finally {
    btn.disabled = false;
  }
}

function renderCustomResults(data, links) {
  document.getElementById("custom-summary").textContent = data.synthese || "";

  const linksContainer = document.getElementById("custom-links");
  if (links.length === 0) {
    linksContainer.innerHTML = `<p class="text-xs text-slate-400 col-span-2">Aucun lien externe retourné pour cette requête.</p>`;
  } else {
    linksContainer.innerHTML = links
      .slice(0, 6)
      .map(
        (link) => `
        <a href="${escapeHtml(link.uri)}" target="_blank" rel="noopener noreferrer"
           class="flex items-center justify-between gap-3 bg-slate-950 hover:bg-slate-800/80 border border-slate-800 hover:border-indigo-500/50 p-3.5 rounded-xl transition group">
          <div class="min-w-0">
            <div class="text-sm font-semibold text-indigo-300 group-hover:text-indigo-200 truncate">${escapeHtml(link.title)}</div>
            <div class="text-[11px] text-slate-500 truncate">${escapeHtml(link.uri)}</div>
          </div>
          <span class="text-slate-400 group-hover:text-white text-sm shrink-0">↗</span>
        </a>
      `
      )
      .join("");
  }

  renderCustomQuestions();
}

function renderCustomQuestions() {
  const container = document.getElementById("custom-questions-list");
  container.innerHTML = "";

  (customQuizData.questions || []).forEach((item, idx) => {
    const s = customState[idx] || { revealed: false, correct: null };
    const card = document.createElement("div");
    card.className = `border ${cardBorderClass(s.correct)} rounded-2xl p-5 transition-all`;

    card.innerHTML = `
      <div class="flex items-center justify-between mb-2.5">
        <span class="text-xs font-bold uppercase tracking-wider text-indigo-400 bg-indigo-400/10 px-2.5 py-1 rounded-md">
          Question ${idx + 1} / ${customQuizData.questions.length}
        </span>
      </div>
      <p class="text-base font-medium text-slate-100 mb-4 leading-relaxed">${escapeHtml(item.question)}</p>
      ${
        !s.revealed
          ? `<button onclick="revealCustom(${idx})" class="bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold px-4 py-2 rounded-xl transition">
              Voir la réponse
            </button>`
          : `
            <div class="mt-3 p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-2.5">
              <div class="text-base font-bold text-emerald-400">Réponse : ${escapeHtml(item.reponse)}</div>
              <p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(item.explication)}</p>
              <div class="flex flex-wrap gap-2.5 pt-2">
                <button onclick="scoreCustom(${idx}, true)" class="text-xs sm:text-sm font-semibold px-4 py-2 rounded-xl border transition ${
                  s.correct === true
                    ? "bg-emerald-500 text-slate-950 border-emerald-500"
                    : "bg-emerald-500/10 text-emerald-400 border-emerald-500/40 hover:bg-emerald-500/20"
                }">
                  ✓ J'avais juste
                </button>
                <button onclick="scoreCustom(${idx}, false)" class="text-xs sm:text-sm font-semibold px-4 py-2 rounded-xl border transition ${
                  s.correct === false
                    ? "bg-rose-500 text-white border-rose-500"
                    : "bg-rose-500/10 text-rose-400 border-rose-500/40 hover:bg-rose-500/20"
                }">
                  ✕ À revoir
                </button>
              </div>
            </div>
          `
      }
    `;
    container.appendChild(card);
  });
}

window.revealCustom = (idx) => {
  customState[idx] = { revealed: true, correct: null };
  renderCustomQuestions();
};

window.scoreCustom = (idx, isCorrect) => {
  customState[idx] = { revealed: true, correct: isCorrect };
  renderCustomQuestions();
};

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
