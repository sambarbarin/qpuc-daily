let quizData = null;
let state = {
  date: null,
  elapsedSeconds: 0,
  m1: {}, // index -> { revealed: bool, correct: bool|null }
  m2: {}, // "themeIdx-qIdx" -> { revealed: bool, correct: bool|null }
  m3: {}  // index -> { cluesShown: number (1..4), revealed: bool, points: number|null }
};

let timerInterval = null;

document.addEventListener("DOMContentLoaded", async () => {
  setupTabs();
  document.getElementById("reset-btn").addEventListener("click", resetSession);
  await loadQuiz();
  startTimer();
});

function setupTabs() {
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      const target = btn.dataset.tab;
      document.getElementById(target).classList.add("active");
      if (target === "bilan") renderBilan();
    });
  });
}

async function loadQuiz() {
  try {
    // Cache-busting pour forcer GitHub Pages à servir la dernière version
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

// --- MANCHE 1 : NEUF POINTS GAGNANTS ---
function renderManche1() {
  const container = document.getElementById("m1-list");
  container.innerHTML = "";

  quizData.neuf_points.forEach((item, idx) => {
    const s = state.m1[idx] || { revealed: false, correct: null };
    const card = document.createElement("div");
    card.className = `card ${s.correct === true ? "answered-correct" : s.correct === false ? "answered-wrong" : ""}`;

    card.innerHTML = `
      <div class="card-top">
        <span class="cat-tag">Question ${idx + 1} • ${escapeHtml(item.categorie)}</span>
        <span>1 pt</span>
      </div>
      <p class="question-text">${escapeHtml(item.question)}</p>
      ${
        !s.revealed
          ? `<button class="btn-primary" onclick="revealM1(${idx})">Voir la réponse</button>`
          : `
            <div class="answer-box">
              <div class="answer-title">Réponse : ${escapeHtml(item.reponse)}</div>
              <div class="answer-exp">${escapeHtml(item.explication)}</div>
              <div class="eval-actions">
                <button class="btn-success ${s.correct === true ? "selected" : ""}" onclick="scoreM1(${idx}, true)">J'avais juste (+1 pt)</button>
                <button class="btn-danger ${s.correct === false ? "selected" : ""}" onclick="scoreM1(${idx}, false)">J'avais faux (0 pt)</button>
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
    block.className = "theme-block";
    block.innerHTML = `
      <div class="theme-header">
        <h3>Thème ${tIdx + 1} : ${escapeHtml(theme.titre)}</h3>
        <p style="color: var(--muted); font-size: 0.9rem;">${escapeHtml(theme.description)}</p>
      </div>
      <div class="cards-stack" id="m2-theme-${tIdx}"></div>
    `;
    container.appendChild(block);

    const stack = block.querySelector(`#m2-theme-${tIdx}`);
    theme.questions.forEach((q, qIdx) => {
      const key = `${tIdx}-${qIdx}`;
      const s = state.m2[key] || { revealed: false, correct: null };
      const card = document.createElement("div");
      card.className = `card ${s.correct === true ? "answered-correct" : s.correct === false ? "answered-wrong" : ""}`;

      card.innerHTML = `
        <div class="card-top">
          <span class="cat-tag">Question ${qIdx + 1}/4 • ${escapeHtml(q.categorie)}</span>
          <span>1 pt</span>
        </div>
        <p class="question-text">${escapeHtml(q.question)}</p>
        ${
          !s.revealed
            ? `<button class="btn-primary" onclick="revealM2('${key}')">Voir la réponse</button>`
            : `
              <div class="answer-box">
                <div class="answer-title">Réponse : ${escapeHtml(q.reponse)}</div>
                <div class="answer-exp">${escapeHtml(q.explication)}</div>
                <div class="eval-actions">
                  <button class="btn-success ${s.correct === true ? "selected" : ""}" onclick="scoreM2('${key}', true)">J'avais juste (+1 pt)</button>
                  <button class="btn-danger ${s.correct === false ? "selected" : ""}" onclick="scoreM2('${key}', false)">J'avais faux (0 pt)</button>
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
    const currentPoints = 5 - s.cluesShown; // 1 indice = 4 pts, 4 indices = 1 pt

    const card = document.createElement("div");
    card.className = `card ${s.points > 0 ? "answered-correct" : s.points === 0 ? "answered-wrong" : ""}`;

    let cluesHtml = "";
    for (let i = 0; i < s.cluesShown; i++) {
      const pts = 4 - i;
      cluesHtml += `
        <li class="clue-item">
          <span class="clue-pts">${pts} pt${pts > 1 ? "s" : ""}</span>
          <span>${escapeHtml(item.indices[i])}</span>
        </li>
      `;
    }

    card.innerHTML = `
      <div class="card-top">
        <span class="cat-tag">Face-à-face ${idx + 1} • ${escapeHtml(item.categorie)}</span>
        <span>Valeur actuelle : <strong>${currentPoints} pt${currentPoints > 1 ? "s" : ""}</strong></span>
      </div>
      <ul class="clue-list">${cluesHtml}</ul>
      ${
        !s.revealed
          ? `
            <div class="eval-actions">
              ${
                s.cluesShown < 4
                  ? `<button class="btn-ghost" onclick="nextClueM3(${idx})">Indice suivant (${currentPoints - 1} pt${currentPoints - 1 > 1 ? "s" : ""})</button>`
                  : ""
              }
              <button class="btn-accent" onclick="revealM3(${idx})">J'ai trouvé ! Voir la réponse</button>
            </div>
          `
          : `
            <div class="answer-box">
              <div class="answer-title">Réponse : ${escapeHtml(item.reponse)}</div>
              <div class="answer-exp">${escapeHtml(item.explication)}</div>
              <div class="eval-actions">
                <button class="btn-success ${s.points === currentPoints ? "selected" : ""}" onclick="scoreM3(${idx}, ${currentPoints})">Validé (+${currentPoints} pt${currentPoints > 1 ? "s" : ""})</button>
                <button class="btn-danger ${s.points === 0 ? "selected" : ""}" onclick="scoreM3(${idx}, 0)">Raté (0 pt)</button>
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
    <h3>Score global : ${total} / 29 points</h3>
    <div class="bilan-grid">
      <div class="bilan-card">
        <div class="stat-label">9 points gagnants</div>
        <div class="stat-value">${m1Score} / 9</div>
      </div>
      <div class="bilan-card">
        <div class="stat-label">4 à la suite</div>
        <div class="stat-value">${m2Score} / 8</div>
      </div>
      <div class="bilan-card">
        <div class="stat-label">Face-à-face</div>
        <div class="stat-value">${m3Score} / 12</div>
      </div>
    </div>

    <h3 style="margin-bottom: 1rem;">Points à réviser aujourd'hui (${missed.length})</h3>
    ${
      missed.length === 0
        ? `<p style="color: var(--muted);">Aucune erreur enregistrée pour le moment. Termine les manches ou évalue tes réponses pour voir apparaître tes fiches de révision ici.</p>`
        : `<div class="cards-stack">
            ${missed
              .map(
                (m) => `
              <div class="card answered-wrong">
                <span class="cat-tag">${escapeHtml(m.manche)}</span>
                <p style="margin: 0.4rem 0; font-weight: 600;">${escapeHtml(m.question)}</p>
                <p style="color: var(--green); font-weight: 700;">Réponse : ${escapeHtml(m.reponse)}</p>
                <p style="color: #cbd5e1; font-size: 0.9rem; margin-top: 0.3rem;">${escapeHtml(m.explication)}</p>
              </div>
            `
              )
              .join("")}
          </div>`
    }
  `;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}