let quizData = null;
let currentSourceFile = "data/questions.json";
let isViewingArchive = false;
let archiveSessions = [];

let state = {
  date: null,
  m1: {},
  m2: {},
  m3: {}
};

let profile = {
  streak: 0,
  lastActiveDate: null,
  totalCareerPoints: 0,
  awardedByDate: {},
  categoryStats: {},
  soundEnabled: true,
  mistakeDeck: []
};

let customState = {};
let customQuizData = null;

let activeBuzzer = {
  idx: null,
  intervalId: null,
  progress: 100
};

document.addEventListener("DOMContentLoaded", async () => {
  loadProfile();
  setupTabs();
  setupCompactMobileHeader();
  setupCustomTraining();
  setupKeyboardShortcuts();
  setupArchiveControls();
  setupWorldModule();

  document.getElementById("reset-btn").addEventListener("click", resetSession);
  document.getElementById("sound-btn").addEventListener("click", toggleSound);

  await loadArchiveIndex();
  await loadQuiz("data/questions.json", false);

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.protocol === "http:")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
});

// --- ICONES & BADGES VISUELS PAR CATEGORIE ---
function getCategoryBadge(cat) {
  const c = (cat || "").toLowerCase();
  if (c.includes("hist")) return { icon: "🏛️", color: "text-amber-400 bg-amber-400/10 border-amber-400/20" };
  if (c.includes("scien") || c.includes("anat") || c.includes("phys") || c.includes("chim")) return { icon: "🔬", color: "text-cyan-400 bg-cyan-400/10 border-cyan-400/20" };
  if (c.includes("litt") || c.includes("écri") || c.includes("philo")) return { icon: "📖", color: "text-purple-400 bg-purple-400/10 border-purple-400/20" };
  if (c.includes("géo")) return { icon: "🌍", color: "text-emerald-400 bg-emerald-400/10 border-emerald-400/20" };
  if (c.includes("ciné") || c.includes("film")) return { icon: "🎬", color: "text-rose-400 bg-rose-400/10 border-rose-400/20" };
  if (c.includes("musi")) return { icon: "🎼", color: "text-pink-400 bg-pink-400/10 border-pink-400/20" };
  if (c.includes("art") || c.includes("arch")) return { icon: "🎨", color: "text-orange-400 bg-orange-400/10 border-orange-400/20" };
  if (c.includes("myth")) return { icon: "⚡", color: "text-yellow-400 bg-yellow-400/10 border-yellow-400/20" };
  if (c.includes("sport")) return { icon: "🏅", color: "text-lime-400 bg-lime-400/10 border-lime-400/20" };
  if (c.includes("éco") || c.includes("cult")) return { icon: "🧭", color: "text-sky-400 bg-sky-400/10 border-sky-400/20" };
  return { icon: "✨", color: "text-amber-400 bg-amber-400/10 border-amber-400/20" };
}

// --- EFFETS SONORES (WEB AUDIO API) ---
const AudioEngine = {
  ctx: null,
  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
  },
  playTone(freq, type, duration, vol = 0.15) {
    if (!profile.soundEnabled) return;
    this.init();
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
    gain.gain.setValueAtTime(vol, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + duration);
  },
  buzz() {
    this.playTone(150, "sawtooth", 0.35, 0.25);
    setTimeout(() => this.playTone(110, "sawtooth", 0.3, 0.2), 80);
  },
  success() {
    this.playTone(523.25, "sine", 0.15, 0.15);
    setTimeout(() => this.playTone(659.25, "sine", 0.25, 0.15), 110);
  },
  fanfare() {
    this.playTone(523.25, "triangle", 0.15, 0.18);
    setTimeout(() => this.playTone(659.25, "triangle", 0.15, 0.18), 120);
    setTimeout(() => this.playTone(783.99, "triangle", 0.15, 0.18), 240);
    setTimeout(() => this.playTone(1046.5, "triangle", 0.4, 0.2), 360);
  },
  wrong() {
    this.playTone(220, "triangle", 0.25, 0.15);
    setTimeout(() => this.playTone(175, "triangle", 0.35, 0.15), 160);
  }
};

function toggleSound() {
  profile.soundEnabled = !profile.soundEnabled;
  saveProfile();
  updateProfileUI();
}

// --- GESTION DES ARCHIVES & SELECTEUR DE DATE ---
function syncArchiveSelectors(value) {
  ["archive-selector", "archive-selector-mobile"].forEach((id) => {
    const el = document.getElementById(id);
    if (el && el.value !== value) el.value = value;
  });
}

async function handleArchiveSelection(val) {
  syncArchiveSelectors(val);
  if (val === "latest") {
    await loadQuiz("data/questions.json", false);
  } else {
    await loadQuiz(val, true);
  }
}

async function loadRandomArchive() {
  if (archiveSessions.length === 0) return;
  const currentDate = quizData?.date_generation;
  const pool = archiveSessions.filter((s) => s.date !== currentDate);
  const candidates = pool.length > 0 ? pool : archiveSessions;
  const pick = candidates[Math.floor(Math.random() * candidates.length)];
  await handleArchiveSelection(pick.file);
}

function setupArchiveControls() {
  ["archive-selector", "archive-selector-mobile"].forEach((id) => {
    const selector = document.getElementById(id);
    if (selector) {
      selector.addEventListener("change", (e) => handleArchiveSelection(e.target.value));
    }
  });

  ["random-archive-btn", "random-archive-btn-mobile"].forEach((id) => {
    const btn = document.getElementById(id);
    if (btn) btn.addEventListener("click", loadRandomArchive);
  });

  const backBtn = document.getElementById("back-to-latest-btn");
  if (backBtn) {
    backBtn.addEventListener("click", () => handleArchiveSelection("latest"));
  }
}

async function loadArchiveIndex() {
  const selectors = ["archive-selector", "archive-selector-mobile"]
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  if (selectors.length === 0) return;

  try {
    const res = await fetch(`data/index.json?t=${Date.now()}`);
    if (!res.ok) return;
    const data = await res.json();
    archiveSessions = data.sessions || [];

    selectors.forEach((selector) => {
      selector.innerHTML = `<option value="latest">📅 Édition du jour</option>`;
      archiveSessions.forEach((s) => {
        const opt = document.createElement("option");
        opt.value = s.file;
        opt.textContent = `📁 ${s.date} — ${s.titre}`;
        selector.appendChild(opt);
      });
    });
  } catch (_) {}
}

// --- PROFIL, STREAK & CARNET D'ERREURS ---
function loadProfile() {
  const raw = localStorage.getItem("qpuc_user_profile");
  if (raw) {
    try {
      profile = { ...profile, ...JSON.parse(raw) };
      if (!profile.awardedByDate) profile.awardedByDate = {};
      if (!profile.categoryStats) profile.categoryStats = {};
    } catch (_) {}
  }
  updateProfileUI();
}

function saveProfile() {
  localStorage.setItem("qpuc_user_profile", JSON.stringify(profile));
  updateProfileUI();
}

function updateProfileUI() {
  document.getElementById("sound-btn").textContent = profile.soundEnabled ? "🔊" : "🔇";
  document.getElementById("streak-display").textContent = `🔥 ${profile.streak}j`;
  document.getElementById("badge-carnet").textContent = profile.mistakeDeck.length;

  let rank = "Candidat";
  if (profile.totalCareerPoints >= 500) rank = "Super Champion";
  else if (profile.totalCareerPoints >= 200) rank = "Champion";
  else if (profile.totalCareerPoints >= 60) rank = "Finaliste";
  const rankBadge = document.getElementById("rank-badge");
  if (rankBadge) rankBadge.textContent = `${rank} • ${profile.totalCareerPoints} pts`;
}

function getLocalDateKey(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function recordActivityForStreak() {
  const today = getLocalDateKey();
  if (profile.lastActiveDate === today) return;

  const yDate = new Date();
  yDate.setDate(yDate.getDate() - 1);
  const yesterday = getLocalDateKey(yDate);
  if (profile.lastActiveDate === yesterday) {
    profile.streak += 1;
  } else {
    profile.streak = 1;
  }
  profile.lastActiveDate = today;
  saveProfile();
}

function recordCategoryStat(category, isCorrect) {
  const cat = category || "Culture Générale";
  if (!profile.categoryStats[cat]) {
    profile.categoryStats[cat] = { right: 0, total: 0 };
  }
  profile.categoryStats[cat].total += 1;
  if (isCorrect) profile.categoryStats[cat].right += 1;
  saveProfile();
}

function buildMistakeId(item) {
  const raw = `${item.question || ""}|${item.reponse || ""}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `m_${(hash >>> 0).toString(36)}`;
}

function addToMistakeDeck(item) {
  const id = buildMistakeId(item);
  const legacyId = (item.question || "").slice(0, 60);
  const exists = profile.mistakeDeck.some((m) => m.id === id || m.id === legacyId);
  if (!exists) {
    profile.mistakeDeck.push({
      id,
      question: item.question,
      reponse: item.reponse,
      explication: item.explication,
      mnemo: item.moyen_mnemotechnique || "",
      streakSuccess: 0,
      revealed: false
    });
    saveProfile();
  }
}

// --- NAVIGATION EN PILULES CENTREES & HEADER MOBILE AUTO-RETRACTABLE ---
function setupTabs() {
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });
}

function setupCompactMobileHeader() {
  const navWrapper = document.getElementById("header-nav-wrapper");
  const toggleBtn = document.getElementById("mobile-nav-toggle");
  if (!navWrapper || !toggleBtn) return;

  let manualOpen = false;
  let lastScrollY = window.scrollY;

  function collapseNav() {
    if (window.innerWidth >= 768) return;
    navWrapper.classList.add("hidden");
    navWrapper.classList.remove("flex");
    toggleBtn.classList.remove("hidden");
    toggleBtn.classList.add("inline-flex");
    toggleBtn.setAttribute("aria-expanded", "false");
  }

  function expandNav() {
    navWrapper.classList.remove("hidden");
    navWrapper.classList.add("flex");
    toggleBtn.classList.add("hidden");
    toggleBtn.classList.remove("inline-flex");
    toggleBtn.setAttribute("aria-expanded", "true");
  }

  toggleBtn.addEventListener("click", () => {
    manualOpen = true;
    expandNav();
  });

  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      manualOpen = false;
      if (window.scrollY > 90 && window.innerWidth < 768) {
        collapseNav();
      }
    });
  });

  window.addEventListener("scroll", () => {
    if (window.innerWidth >= 768) {
      expandNav();
      return;
    }

    const currentY = window.scrollY;
    if (currentY > 90 && currentY > lastScrollY + 8 && !manualOpen) {
      collapseNav();
    } else if (currentY <= 40) {
      manualOpen = false;
      expandNav();
    }
    lastScrollY = currentY;
  }, { passive: true });
}

function switchTab(target) {
  stopActiveBuzzer();
  document.querySelectorAll(".tab").forEach((b) => {
    b.classList.remove(
      "active", "text-white",
      "border-amber-400/60", "bg-amber-500/15",
      "border-emerald-400/60", "bg-emerald-500/15",
      "border-rose-400/60", "bg-rose-500/15",
      "border-indigo-400/60", "bg-indigo-500/15"
    );
    const defaultColor =
      b.dataset.tab === "custom" ? "text-indigo-400" :
      b.dataset.tab === "carnet" ? "text-rose-400" :
      b.dataset.tab === "world" ? "text-emerald-400" :
      "text-slate-400";
    b.classList.add("border-transparent", defaultColor);
  });

  document.querySelectorAll(".tab-panel").forEach((p) => {
    p.classList.add("hidden");
    p.classList.remove("block");
  });

  const activeBtn = document.querySelector(`.tab[data-tab="${target}"]`);
  if (activeBtn) {
    const activeStyles =
      target === "custom" ? ["border-indigo-400/60", "bg-indigo-500/15"] :
      target === "carnet" ? ["border-rose-400/60", "bg-rose-500/15"] :
      target === "world" ? ["border-emerald-400/60", "bg-emerald-500/15"] :
      ["border-amber-400/60", "bg-amber-500/15"];
    activeBtn.classList.add("active", "text-white", ...activeStyles);
    activeBtn.classList.remove("border-transparent", "text-slate-400", "text-indigo-400", "text-rose-400", "text-emerald-400");
  }

  const panel = document.getElementById(target);
  if (panel) {
    panel.classList.remove("hidden");
    panel.classList.add("block");
  }

  if (target === "bilan") renderBilan();
  if (target === "carnet") renderCarnet();
  if (target === "world") ensureWorldDataLoaded();
  if (target === "custom" && !localStorage.getItem("qpuc_user_gemini_key")) {
    const keyPanel = document.getElementById("api-key-panel");
    if (keyPanel) keyPanel.classList.remove("hidden");
  }
}

function setupKeyboardShortcuts() {
  document.addEventListener("keydown", (e) => {
    if (e.code === "Space" && activeBuzzer.idx !== null) {
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
      e.preventDefault();
      buzzM3(activeBuzzer.idx);
    }
  });

  document.addEventListener("click", (e) => {
    const digBtn = e.target.closest("[data-dig-topic]");
    if (digBtn) {
      window.digDeeper(digBtn.dataset.digTopic);
    }
  });
}

window.digDeeper = (topic) => {
  switchTab("custom");
  const input = document.getElementById("custom-topic");
  input.value = topic;
  input.focus();
  const apiKey = localStorage.getItem("qpuc_user_gemini_key");
  if (apiKey) {
    generateCustomSession(apiKey, topic, document.getElementById("custom-level").value);
  }
};

// --- CHARGEMENT & ETAT PAR EDITION ---
async function loadQuiz(sourcePath, archiveMode) {
  stopActiveBuzzer();
  currentSourceFile = sourcePath;
  isViewingArchive = archiveMode;

  const archiveNotice = document.getElementById("archive-notice");
  if (archiveNotice) {
    if (isViewingArchive) {
      archiveNotice.classList.remove("hidden");
    } else {
      archiveNotice.classList.add("hidden");
    }
  }

  try {
    const res = await fetch(`${sourcePath}?t=${Date.now()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    quizData = await res.json();

    const banner = document.getElementById("error-banner");
    if (banner) {
      banner.textContent = "";
      banner.classList.add("hidden");
    }

    const metaEl = document.getElementById("session-meta");
    if (metaEl) {
      metaEl.textContent = `${quizData.titre_session} • ${quizData.date_generation}`;
    }

    loadSavedStateForDate(quizData.date_generation);
    reconcileCareerPoints();
    renderAll();
  } catch (err) {
    const banner = document.getElementById("error-banner");
    banner.textContent = `Impossible de charger l'édition sélectionnée (${err.message}).`;
    banner.classList.remove("hidden");
  }
}

function getStorageKeyForDate(dateStr) {
  return `qpuc_session_${dateStr}`;
}

function loadSavedStateForDate(dateStr) {
  const raw = localStorage.getItem(getStorageKeyForDate(dateStr));
  if (raw) {
    try {
      state = JSON.parse(raw);
      return;
    } catch (_) {}
  }
  state = { date: dateStr, m1: {}, m2: {}, m3: {} };
  saveState();
}

function saveState() {
  if (!state.date) return;
  localStorage.setItem(getStorageKeyForDate(state.date), JSON.stringify(state));
  updateScoreUI();
}

function resetSession() {
  if (!confirm(`Veux-tu réinitialiser ta progression pour l'édition du ${quizData.date_generation} ?`)) return;
  stopActiveBuzzer();
  state = { date: quizData.date_generation, m1: {}, m2: {}, m3: {} };
  saveState();
  reconcileCareerPoints();
  renderAll();
}

function renderAll() {
  renderManche1();
  renderManche2();
  renderManche3();
  updateScoreUI();
  if (document.getElementById("bilan").classList.contains("block")) {
    renderBilan();
  }
}

function cardBorderClass(status) {
  if (status === true) return "border-emerald-500/60 bg-emerald-950/15 shadow-lg shadow-emerald-950/20";
  if (status === false) return "border-rose-500/60 bg-rose-950/15";
  return "border-slate-800/90 bg-slate-900/65 hover:border-slate-700/90";
}

function renderMnemoAndDig(item) {
  const mnemoHtml = item.moyen_mnemotechnique
    ? `<div class="bg-amber-500/10 border border-amber-500/30 rounded-xl px-3.5 py-2.5 text-xs text-amber-200 flex items-start gap-2">
         <span class="text-sm">💡</span>
         <div><strong>Astuce mémo :</strong> ${escapeHtml(item.moyen_mnemotechnique)}</div>
       </div>`
    : "";

  return `
    ${mnemoHtml}
    <div class="pt-1">
      <button type="button" data-dig-topic="${escapeHtml(item.reponse)}" class="text-xs font-semibold text-indigo-400 hover:text-indigo-300 underline underline-offset-4">
        ✦ Approfondir « ${escapeHtml(item.reponse)} » en entraînement ciblé →
      </button>
    </div>
  `;
}

// --- MANCHE 1 : NEUF POINTS GAGNANTS ---
function renderManche1() {
  const container = document.getElementById("m1-list");
  container.innerHTML = "";

  quizData.neuf_points.forEach((item, idx) => {
    const s = state.m1[idx] || { revealed: false, correct: null };
    const badge = getCategoryBadge(item.categorie);
    const card = document.createElement("div");
    card.className = `border ${cardBorderClass(s.correct)} backdrop-blur-sm rounded-2xl p-5 sm:p-6 transition-all`;

    card.innerHTML = `
      <div class="flex items-center justify-between mb-3">
        <span class="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider border ${badge.color} px-2.5 py-1 rounded-lg">
          <span>${badge.icon}</span>
          <span>Q${idx + 1}/${quizData.neuf_points.length} • ${escapeHtml(item.categorie)}</span>
        </span>
        <span class="text-xs font-bold text-slate-400 bg-slate-950/70 px-2.5 py-1 rounded-md border border-slate-800">1 pt</span>
      </div>
      <p class="text-base sm:text-lg font-medium text-slate-100 mb-4 leading-relaxed">${escapeHtml(item.question)}</p>
      ${
        !s.revealed
          ? `<button onclick="revealM1(${idx})" class="bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold px-4 py-2.5 rounded-xl transition shadow-md shadow-blue-600/20">
              Voir la réponse
            </button>`
          : `
            <div class="mt-4 p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-3">
              <div class="text-base font-bold text-emerald-400">Réponse : ${escapeHtml(item.reponse)}</div>
              <p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(item.explication)}</p>
              ${renderMnemoAndDig(item)}
              <div class="flex flex-wrap gap-2.5 pt-2 border-t border-slate-800/80">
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
  const prev = state.m1[idx]?.correct;
  state.m1[idx] = { revealed: true, correct: isCorrect };
  recordActivityForStreak();
  if (prev === null || prev === undefined) {
    recordCategoryStat(quizData.neuf_points[idx].categorie, isCorrect);
  }
  if (isCorrect) {
    AudioEngine.success();
  } else {
    AudioEngine.wrong();
    addToMistakeDeck(quizData.neuf_points[idx]);
  }
  saveState();
  reconcileCareerPoints();
  renderManche1();
};

// --- MANCHE 2 : QUATRE À LA SUITE ---
function renderManche2() {
  const container = document.getElementById("m2-list");
  container.innerHTML = "";

  quizData.quatre_a_la_suite.forEach((theme, tIdx) => {
    let consecutive = 0;
    let maxStreak = 0;
    theme.questions.forEach((_, qIdx) => {
      if (state.m2[`${tIdx}-${qIdx}`]?.correct === true) {
        consecutive += 1;
        if (consecutive > maxStreak) maxStreak = consecutive;
      } else {
        consecutive = 0;
      }
    });

    const isFourInARow = maxStreak === 4;
    const block = document.createElement("div");
    block.className = "space-y-4";
    block.innerHTML = `
      <div class="bg-slate-900/90 border-l-4 ${isFourInARow ? "border-emerald-400" : "border-amber-400"} rounded-r-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-md">
        <div>
          <h3 class="text-lg font-extrabold text-white">Thème ${tIdx + 1} : ${escapeHtml(theme.titre)}</h3>
          <p class="text-sm text-slate-400 mt-0.5">${escapeHtml(theme.description)}</p>
        </div>
        <div class="flex items-center gap-1.5">
          ${[1, 2, 3, 4]
            .map(
              (step) => `
            <span class="w-8 h-8 rounded-lg flex items-center justify-center font-extrabold text-xs border transition-all ${
              maxStreak >= step
                ? "bg-amber-400 text-slate-950 border-amber-400 scale-105 shadow-md shadow-amber-400/30"
                : "bg-slate-950 text-slate-500 border-slate-800"
            }">${step}</span>
          `
            )
            .join("")}
        </div>
      </div>
      <div class="space-y-3" id="m2-theme-${tIdx}"></div>
    `;
    container.appendChild(block);

    const stack = block.querySelector(`#m2-theme-${tIdx}`);
    theme.questions.forEach((q, qIdx) => {
      const key = `${tIdx}-${qIdx}`;
      const s = state.m2[key] || { revealed: false, correct: null };
      const badge = getCategoryBadge(q.categorie);
      const card = document.createElement("div");
      card.className = `border ${cardBorderClass(s.correct)} backdrop-blur-sm rounded-2xl p-5 transition-all`;

      card.innerHTML = `
        <div class="flex items-center justify-between mb-2.5">
          <span class="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider border ${badge.color} px-2.5 py-0.5 rounded-md">
            <span>${badge.icon}</span>
            <span>Question ${qIdx + 1}/4 • ${escapeHtml(q.categorie)}</span>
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
              <div class="mt-3 p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-3">
                <div class="text-base font-bold text-emerald-400">Réponse : ${escapeHtml(q.reponse)}</div>
                <p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(q.explication)}</p>
                ${renderMnemoAndDig(q)}
                <div class="flex flex-wrap gap-2.5 pt-2 border-t border-slate-800/80">
                  <button onclick="scoreM2('${key}', true, ${tIdx})" class="text-xs sm:text-sm font-semibold px-4 py-2 rounded-xl border transition ${
                    s.correct === true
                      ? "bg-emerald-500 text-slate-950 border-emerald-500"
                      : "bg-emerald-500/10 text-emerald-400 border-emerald-500/40 hover:bg-emerald-500/20"
                  }">
                    ✓ J'avais juste (+1 pt)
                  </button>
                  <button onclick="scoreM2('${key}', false, ${tIdx})" class="text-xs sm:text-sm font-semibold px-4 py-2 rounded-xl border transition ${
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

window.scoreM2 = (key, isCorrect, tIdx) => {
  const prev = state.m2[key]?.correct;
  state.m2[key] = { revealed: true, correct: isCorrect };
  recordActivityForStreak();

  const qIdx = Number(key.split("-")[1]);
  const questionObj = quizData.quatre_a_la_suite[tIdx].questions[qIdx];

  if (prev === null || prev === undefined) {
    recordCategoryStat(questionObj.categorie, isCorrect);
  }

  if (isCorrect) {
    const allFour = [0, 1, 2, 3].every((i) => state.m2[`${tIdx}-${i}`]?.correct === true);
    if (allFour) {
      AudioEngine.fanfare();
      if (typeof confetti === "function") {
        confetti({ particleCount: 70, spread: 60, origin: { y: 0.7 } });
      }
    } else {
      AudioEngine.success();
    }
  } else {
    AudioEngine.wrong();
    addToMistakeDeck(questionObj);
  }
  saveState();
  reconcileCareerPoints();
  renderManche2();
};

// --- MANCHE 3 : FACE-À-FACE ---
function stopActiveBuzzer() {
  if (activeBuzzer.intervalId) {
    clearInterval(activeBuzzer.intervalId);
    activeBuzzer.intervalId = null;
  }
  activeBuzzer.idx = null;
  activeBuzzer.progress = 100;
}

window.startBuzzerM3 = (idx) => {
  stopActiveBuzzer();
  const s = state.m3[idx] || { cluesShown: 1, revealed: false, points: null };
  if (s.revealed) return;

  activeBuzzer.idx = idx;
  activeBuzzer.progress = 100;
  renderManche3();

  activeBuzzer.intervalId = setInterval(() => {
    activeBuzzer.progress -= 100 / 60;
    const bar = document.getElementById(`buzzer-bar-${idx}`);
    if (bar) bar.style.width = `${Math.max(0, activeBuzzer.progress)}%`;

    if (activeBuzzer.progress <= 0) {
      const current = state.m3[idx] || { cluesShown: 1, revealed: false, points: null };
      if (current.cluesShown < 4) {
        current.cluesShown += 1;
        state.m3[idx] = current;
        activeBuzzer.progress = 100;
        AudioEngine.playTone(330, "sine", 0.1, 0.08);
        saveState();
        renderManche3();
      } else {
        stopActiveBuzzer();
        renderManche3();
      }
    }
  }, 100);
};

window.buzzM3 = (idx) => {
  stopActiveBuzzer();
  AudioEngine.buzz();
  const s = state.m3[idx] || { cluesShown: 1, revealed: false, points: null };
  s.revealed = true;
  state.m3[idx] = s;
  saveState();
  renderManche3();
};

function renderManche3() {
  const container = document.getElementById("m3-list");
  container.innerHTML = "";

  quizData.face_a_face.forEach((item, idx) => {
    const s = state.m3[idx] || { cluesShown: 1, revealed: false, points: null };
    const currentPoints = 5 - s.cluesShown;
    const status = s.points > 0 ? true : s.points === 0 ? false : null;
    const isRunning = activeBuzzer.idx === idx;
    const badge = getCategoryBadge(item.categorie);

    const card = document.createElement("div");
    card.className = `border ${isRunning ? "border-amber-400 ring-2 ring-amber-400/20 bg-slate-900" : cardBorderClass(status)} backdrop-blur-sm rounded-2xl p-5 sm:p-6 transition-all`;

    let cluesHtml = "";
    for (let i = 0; i < s.cluesShown; i++) {
      const pts = 4 - i;
      cluesHtml += `
        <li class="flex items-start gap-3 bg-slate-950/90 border border-slate-800/90 p-3.5 rounded-xl">
          <span class="bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 font-extrabold text-xs px-2.5 py-1 rounded-md shrink-0 mt-0.5 shadow-sm">
            ${pts} pt${pts > 1 ? "s" : ""}
          </span>
          <span class="text-sm sm:text-base text-slate-200 leading-relaxed">${escapeHtml(item.indices[i])}</span>
        </li>
      `;
    }

    card.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
        <span class="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider border ${badge.color} px-2.5 py-1 rounded-lg">
          <span>${badge.icon}</span>
          <span>Face-à-face ${idx + 1}/${quizData.face_a_face.length} • ${escapeHtml(item.categorie)}</span>
        </span>
        <span class="text-xs font-semibold text-slate-300 bg-slate-950 border border-slate-800 px-3 py-1 rounded-full">
          En jeu : <strong class="text-amber-400">${currentPoints} pt${currentPoints > 1 ? "s" : ""}</strong>
        </span>
      </div>

      ${
        isRunning
          ? `<div class="w-full h-2 bg-slate-800 rounded-full overflow-hidden mb-4">
               <div id="buzzer-bar-${idx}" class="h-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all duration-100" style="width: ${activeBuzzer.progress}%"></div>
             </div>`
          : ""
      }

      <ul class="space-y-2.5 mb-4">${cluesHtml}</ul>

      ${
        !s.revealed
          ? `
            <div class="flex flex-wrap items-center gap-3">
              ${
                !isRunning
                  ? `<button onclick="startBuzzerM3(${idx})" class="bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold px-4 py-2.5 rounded-xl transition">
                      ▶ Lancer le défilement (6s/indice)
                    </button>`
                  : ""
              }
              <button onclick="buzzM3(${idx})" class="bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 text-sm font-extrabold px-5 py-2.5 rounded-xl transition shadow-lg shadow-amber-500/25">
                🔔 BUZZER ! (Espace)
              </button>
              ${
                s.cluesShown < 4
                  ? `<button onclick="nextClueM3(${idx})" class="bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs sm:text-sm font-semibold px-3.5 py-2.5 rounded-xl border border-slate-700 transition">
                      Indice suivant (${currentPoints - 1} pt${currentPoints - 1 > 1 ? "s" : ""})
                    </button>`
                  : ""
              }
            </div>
          `
          : `
            <div class="mt-4 p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-3">
              <div class="text-base font-bold text-emerald-400">Réponse : ${escapeHtml(item.reponse)}</div>
              <p class="text-sm text-slate-300 leading-relaxed">${escapeHtml(item.explication)}</p>
              ${renderMnemoAndDig(item)}
              <div class="flex flex-wrap gap-2.5 pt-2 border-t border-slate-800/80">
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
    activeBuzzer.progress = 100;
    saveState();
    renderManche3();
  }
};

window.scoreM3 = (idx, pts) => {
  const prev = state.m3[idx]?.points;
  const s = state.m3[idx] || { cluesShown: 1, revealed: true, points: null };
  s.points = pts;
  state.m3[idx] = s;
  recordActivityForStreak();

  const f = quizData.face_a_face[idx];
  if (prev === null || prev === undefined) {
    recordCategoryStat(f.categorie, pts > 0);
  }

  if (pts > 0) {
    if (pts === 4) {
      AudioEngine.fanfare();
      if (typeof confetti === "function") {
        confetti({ particleCount: 50, spread: 50, origin: { y: 0.7 } });
      }
    } else {
      AudioEngine.success();
    }
  } else {
    AudioEngine.wrong();
    addToMistakeDeck({
      question: `[Face-à-face] ${f.indices[0]} / ${f.indices[3]}`,
      reponse: f.reponse,
      explication: f.explication,
      moyen_mnemotechnique: f.moyen_mnemotechnique
    });
  }
  saveState();
  reconcileCareerPoints();
  renderManche3();
};

// --- SCORING DYNAMIQUE, PROGRESSION & BILAN ANALYTIQUE ---
function computeScores() {
  const m1Max = quizData?.neuf_points?.length || 12;
  const m2QuestionsCount = quizData?.quatre_a_la_suite?.reduce((acc, t) => acc + (t.questions?.length || 0), 0) || 16;
  const m2Max = m2QuestionsCount;
  const m3Count = quizData?.face_a_face?.length || 8;
  const m3Max = m3Count * 4;
  const maxTotal = m1Max + m2Max + m3Max;
  const totalQuestions = m1Max + m2QuestionsCount + m3Count;

  const m1Score = Object.values(state.m1).filter((v) => v.correct === true).length;
  const m2Score = Object.values(state.m2).filter((v) => v.correct === true).length;
  const m3Score = Object.values(state.m3).reduce((acc, v) => acc + (v.points || 0), 0);
  const total = m1Score + m2Score + m3Score;

  const answeredM1 = Object.values(state.m1).filter((v) => v.correct !== null && v.correct !== undefined).length;
  const answeredM2 = Object.values(state.m2).filter((v) => v.correct !== null && v.correct !== undefined).length;
  const answeredM3 = Object.values(state.m3).filter((v) => v.points !== null && v.points !== undefined).length;
  const completionPct = Math.round(((answeredM1 + answeredM2 + answeredM3) / Math.max(1, totalQuestions)) * 100);
  return { m1Score, m1Max, m2Score, m2Max, m3Score, m3Max, total, maxTotal, completionPct };
}

function reconcileCareerPoints() {
  if (!quizData || !quizData.date_generation) return;
  const { total } = computeScores();
  const d = quizData.date_generation;
  const prevAwarded = profile.awardedByDate[d] || 0;
  const diff = total - prevAwarded;
  if (diff !== 0) {
    profile.totalCareerPoints = Math.max(0, profile.totalCareerPoints + diff);
    profile.awardedByDate[d] = total;
    saveProfile();
  }
}

function updateScoreUI() {
  const { m1Score, m1Max, m2Score, m2Max, m3Score, m3Max, total, maxTotal, completionPct } = computeScores();
  document.getElementById("score-display").textContent = `${total} / ${maxTotal}`;
  document.getElementById("badge-m1").textContent = `${m1Score}/${m1Max}`;
  document.getElementById("badge-m2").textContent = `${m2Score}/${m2Max}`;
  document.getElementById("badge-m3").textContent = `${m3Score}/${m3Max}`;
  document.getElementById("global-progress-bar").style.width = `${completionPct}%`;
}

function renderBilan() {
  const { m1Score, m1Max, m2Score, m2Max, m3Score, m3Max, total, maxTotal, completionPct } = computeScores();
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
      missed.push({ manche: "Face-à-face", question: f.indices[3], reponse: f.reponse, explication: f.explication, moyen_mnemotechnique: f.moyen_mnemotechnique });
    }
  });

  const catEntries = Object.entries(profile.categoryStats)
    .map(([name, st]) => ({
      name,
      right: st.right,
      total: st.total,
      pct: Math.round((st.right / Math.max(1, st.total)) * 100)
    }))
    .sort((a, b) => b.pct - a.pct);

  const catHtml = catEntries.length === 0
    ? `<p class="text-xs text-slate-400">Réponds à quelques questions pour débloquer ton radar par matière.</p>`
    : `<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        ${catEntries.map((c) => {
          const badge = getCategoryBadge(c.name);
          const barColor = c.pct >= 75 ? "bg-emerald-400" : c.pct >= 50 ? "bg-amber-400" : "bg-rose-400";
          return `
            <div class="bg-slate-950/90 border border-slate-800 p-3.5 rounded-xl space-y-2">
              <div class="flex items-center justify-between text-xs font-bold">
                <span class="text-slate-200">${badge.icon} ${escapeHtml(c.name)}</span>
                <span class="text-slate-400">${c.right}/${c.total} (${c.pct}%)</span>
              </div>
              <div class="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div class="h-full ${barColor} rounded-full" style="width: ${c.pct}%"></div>
              </div>
            </div>
          `;
        }).join("")}
      </div>`;

  const historyEntries = Object.entries(profile.awardedByDate || {})
    .filter(([, pts]) => typeof pts === "number" && pts >= 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14);

  const historyChartHtml = historyEntries.length === 0
    ? `<p class="text-xs text-slate-400">Joue au moins une édition pour suivre ta courbe de progression sur 14 jours.</p>`
    : (() => {
        const scores = historyEntries.map(([, pts]) => pts);
        const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
        const best = Math.max(...scores);
        const scaleMax = Math.max(60, maxTotal, best);
        return `
          <div class="space-y-3">
            <div class="flex flex-wrap items-center gap-3 text-xs text-slate-300">
              <span class="bg-slate-950 border border-slate-800 px-2.5 py-1 rounded-lg">Éditions jouées : <strong class="text-white">${Object.keys(profile.awardedByDate).length}</strong></span>
              <span class="bg-slate-950 border border-slate-800 px-2.5 py-1 rounded-lg">Moyenne (14j) : <strong class="text-amber-400">${avg} pts</strong></span>
              <span class="bg-slate-950 border border-slate-800 px-2.5 py-1 rounded-lg">Record : <strong class="text-emerald-400">${best} pts</strong></span>
            </div>
            <div class="bg-slate-950/90 border border-slate-800 rounded-xl p-4">
              <div class="flex items-end gap-1.5 sm:gap-2 h-28">
                ${historyEntries.map(([dateStr, pts]) => {
                  const pct = Math.max(4, Math.round((pts / scaleMax) * 100));
                  const isCurrent = dateStr === quizData.date_generation;
                  const barColor = isCurrent ? "bg-amber-400" : pts >= avg ? "bg-emerald-400/80" : "bg-blue-400/70";
                  const shortDate = dateStr.slice(5).replace("-", "/");
                  return `
                    <div class="flex-1 flex flex-col items-center justify-end gap-1 h-full min-w-0" title="${escapeHtml(dateStr)} : ${pts} pts">
                      <span class="text-[9px] font-bold text-slate-400 hidden sm:block">${pts}</span>
                      <div class="w-full max-w-[28px] rounded-t-md ${barColor} transition-all" style="height: ${pct}%"></div>
                      <span class="text-[9px] text-slate-500 truncate w-full text-center">${escapeHtml(shortDate)}</span>
                    </div>
                  `;
                }).join("")}
              </div>
            </div>
          </div>
        `;
      })();

  container.innerHTML = `
    <div class="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-6">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-4">
        <div>
          <span class="text-slate-400 font-medium block">Édition du ${escapeHtml(quizData.date_generation)}</span>
          <span class="text-xs text-slate-500">Progression : ${completionPct}% complété</span>
        </div>
        <span class="text-2xl font-extrabold text-amber-400">${total} / ${maxTotal} pts</span>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div class="bg-slate-950 border border-slate-800 p-4 rounded-xl text-center">
          <div class="text-xs uppercase tracking-wider text-slate-400 font-semibold">9 points gagnants</div>
          <div class="text-xl font-bold text-white mt-1">${m1Score} / ${m1Max}</div>
        </div>
        <div class="bg-slate-950 border border-slate-800 p-4 rounded-xl text-center">
          <div class="text-xs uppercase tracking-wider text-slate-400 font-semibold">4 à la suite</div>
          <div class="text-xl font-bold text-white mt-1">${m2Score} / ${m2Max}</div>
        </div>
        <div class="bg-slate-950 border border-slate-800 p-4 rounded-xl text-center">
          <div class="text-xs uppercase tracking-wider text-slate-400 font-semibold">Face-à-face</div>
          <div class="text-xl font-bold text-white mt-1">${m3Score} / ${m3Max}</div>
        </div>
      </div>

      <div class="pt-2 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-base font-bold text-white">📈 Évolution des scores (14 dernières éditions jouées)</h3>
          <button type="button" onclick="loadRandomArchive()" class="text-xs font-bold bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 px-3 py-1.5 rounded-lg transition">
            🎲 Rejouer une archive aléatoire
          </button>
        </div>
        ${historyChartHtml}
      </div>

      <div class="pt-2 space-y-3">
        <h3 class="text-base font-bold text-white">📊 Taux de réussite cumulé par matière</h3>
        ${catHtml}
      </div>

      <div class="pt-2">
        <h3 class="text-base font-bold text-white mb-3">Erreurs de cette session (${missed.length})</h3>
        ${
          missed.length === 0
            ? `<p class="text-sm text-slate-400 bg-slate-950/60 border border-slate-800 p-4 rounded-xl">Aucune erreur enregistrée sur cette session.</p>`
            : `<div class="space-y-3">
                ${missed
                  .map(
                    (m) => `
                  <div class="bg-slate-950 border border-rose-500/40 rounded-xl p-4 space-y-2">
                    <span class="text-xs font-bold uppercase tracking-wider text-rose-400">${escapeHtml(m.manche)}</span>
                    <p class="text-sm font-semibold text-slate-100">${escapeHtml(m.question)}</p>
                    <p class="text-sm font-bold text-emerald-400">Réponse : ${escapeHtml(m.reponse)}</p>
                    <p class="text-xs sm:text-sm text-slate-300 leading-relaxed">${escapeHtml(m.explication)}</p>
                    ${renderMnemoAndDig(m)}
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

// --- CARNET D'ERREURS ---
function renderCarnet() {
  const container = document.getElementById("carnet-content");
  container.innerHTML = "";

  if (profile.mistakeDeck.length === 0) {
    container.innerHTML = `
      <div class="bg-slate-900/70 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
        <div class="text-2xl">🏆</div>
        <h3 class="text-base font-bold text-white">Ton carnet d'erreurs est vide !</h3>
        <p class="text-sm text-slate-400">Toutes les questions que tu rateras lors de tes entraînements apparaîtront ici pour être révisées.</p>
      </div>
    `;
    return;
  }

  profile.mistakeDeck.forEach((item, idx) => {
    const card = document.createElement("div");
    card.className = "bg-slate-900/80 border border-rose-500/30 rounded-2xl p-5 space-y-3";

    card.innerHTML = `
      <div class="flex items-center justify-between">
        <span class="text-xs font-bold uppercase tracking-wider text-rose-400">À maîtriser</span>
        <span class="text-xs font-semibold text-slate-300 bg-slate-950 border border-slate-800 px-2.5 py-1 rounded-full">
          Validations consécutives : <strong class="text-emerald-400">${item.streakSuccess} / 2</strong>
        </span>
      </div>
      <p class="text-base font-medium text-slate-100">${escapeHtml(item.question)}</p>
      ${
        !item.revealed
          ? `<button onclick="revealCarnet(${idx})" class="bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold px-4 py-2 rounded-xl transition">
              Tester ma mémoire
            </button>`
          : `
            <div class="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
              <div class="text-base font-bold text-emerald-400">Réponse : ${escapeHtml(item.reponse)}</div>
              <p class="text-sm text-slate-300">${escapeHtml(item.explication)}</p>
              ${item.mnemo ? `<div class="bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 text-xs text-amber-200"><strong>💡 Astuce mémo :</strong> ${escapeHtml(item.mnemo)}</div>` : ""}
              <div class="flex flex-wrap gap-2.5 pt-2">
                <button onclick="gradeCarnet(${idx}, true)" class="bg-emerald-500/15 hover:bg-emerald-500 text-emerald-400 hover:text-slate-950 border border-emerald-500/40 text-xs sm:text-sm font-semibold px-4 py-2 rounded-xl transition">
                  ✓ Je m'en souvenais (+1 validation)
                </button>
                <button onclick="gradeCarnet(${idx}, false)" class="bg-rose-500/15 hover:bg-rose-500 text-rose-400 hover:text-white border border-rose-500/40 text-xs sm:text-sm font-semibold px-4 py-2 rounded-xl transition">
                  ✕ Encore oublié (reset à 0/2)
                </button>
              </div>
            </div>
          `
      }
    `;
    container.appendChild(card);
  });
}

window.revealCarnet = (idx) => {
  profile.mistakeDeck[idx].revealed = true;
  renderCarnet();
};

window.gradeCarnet = (idx, remembered) => {
  const item = profile.mistakeDeck[idx];
  if (!item) return;

  if (remembered) {
    AudioEngine.success();
    item.streakSuccess += 1;
    item.revealed = false;
    if (item.streakSuccess >= 2) {
      profile.mistakeDeck.splice(idx, 1);
      profile.totalCareerPoints += 2;
      if (typeof confetti === "function") {
        confetti({ particleCount: 40, spread: 45, origin: { y: 0.7 } });
      }
    }
  } else {
    AudioEngine.wrong();
    item.streakSuccess = 0;
    item.revealed = false;
  }
  saveProfile();
  renderCarnet();
};

// =========================================================================
// MODULE MONDE, DRAPEAUX & CAPITALES (100% AUTONOME, 0 TOKEN IA)
// =========================================================================
let worldCountries = [];
let worldMastered = new Set();

let worldConfig = {
  continent: "Tous",
  mode: "flag-to-country",
  input: "qcm",
  length: "10",
  unmasteredOnly: false
};

let worldSession = {
  questions: [],
  currentIndex: 0,
  score: 0,
  streak: 0,
  bestStreak: 0,
  missed: [],
  answered: false
};

let atlasFilter = {
  continent: "Tous",
  search: ""
};

function loadWorldMastery() {
  try {
    const saved = JSON.parse(localStorage.getItem("qpuc_world_mastered") || "[]");
    worldMastered = new Set(saved);
  } catch (_) {
    worldMastered = new Set();
  }
  updateWorldMasteryUI();
}

function saveWorldMastery() {
  localStorage.setItem("qpuc_world_mastered", JSON.stringify([...worldMastered]));
  updateWorldMasteryUI();
}

function updateWorldMasteryUI() {
  const badge = document.getElementById("world-mastery-badge");
  if (badge) {
    badge.textContent = `${worldMastered.size} / 195 maîtrisés`;
  }
  const unmasteredEl = document.getElementById("world-unmastered-count");
  if (unmasteredEl && worldCountries.length > 0) {
    const scope = worldConfig.continent === "Tous"
      ? worldCountries
      : worldCountries.filter((c) => c.continent === worldConfig.continent);
    const remaining = scope.filter((c) => !worldMastered.has(c.code)).length;
    unmasteredEl.textContent = `(${remaining} restant${remaining > 1 ? "s" : ""})`;
  }
}

async function ensureWorldDataLoaded() {
  if (worldCountries.length > 0) return;

  if (Array.isArray(window.WORLD_COUNTRIES) && window.WORLD_COUNTRIES.length > 0) {
    worldCountries = window.WORLD_COUNTRIES;
    updateWorldMasteryUI();
    renderAtlasGrid();
    return;
  }

  try {
    const res = await fetch(`data/world.json?t=${Date.now()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    worldCountries = await res.json();
    updateWorldMasteryUI();
    renderAtlasGrid();
  } catch (err) {
    alert(`Impossible de charger la base des 195 pays (${err.message}).`);
  }
}

function setupWorldModule() {
  loadWorldMastery();

  const quizViewBtn = document.getElementById("world-view-quiz-btn");
  const atlasViewBtn = document.getElementById("world-view-atlas-btn");
  const quizView = document.getElementById("world-quiz-view");
  const atlasView = document.getElementById("world-atlas-view");

  quizViewBtn.addEventListener("click", () => {
    quizView.classList.remove("hidden");
    atlasView.classList.add("hidden");
    quizViewBtn.className = "px-4 py-2 rounded-lg text-xs sm:text-sm font-bold bg-emerald-500 text-slate-950 transition";
    atlasViewBtn.className = "px-4 py-2 rounded-lg text-xs sm:text-sm font-bold text-slate-400 hover:text-white transition";
  });

  atlasViewBtn.addEventListener("click", async () => {
    await ensureWorldDataLoaded();
    atlasView.classList.remove("hidden");
    quizView.classList.add("hidden");
    atlasViewBtn.className = "px-4 py-2 rounded-lg text-xs sm:text-sm font-bold bg-emerald-500 text-slate-950 transition";
    quizViewBtn.className = "px-4 py-2 rounded-lg text-xs sm:text-sm font-bold text-slate-400 hover:text-white transition";
    renderAtlasGrid();
  });

  document.querySelectorAll(".world-opt-continent").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".world-opt-continent").forEach((b) => {
        b.className = "world-opt-continent bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600 border rounded-xl py-2.5 px-3 text-xs font-bold transition";
      });
      btn.className = "world-opt-continent active bg-emerald-500/20 border-emerald-500 text-emerald-300 border rounded-xl py-2.5 px-3 text-xs font-bold transition";
      worldConfig.continent = btn.dataset.continent;
      updateWorldConfigSummary();
    });
  });

  document.querySelectorAll(".world-opt-mode").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".world-opt-mode").forEach((b) => {
        b.className = "world-opt-mode text-left bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600 border rounded-xl p-4 transition";
      });
      btn.className = "world-opt-mode active text-left bg-emerald-500/15 border-emerald-500 text-white border rounded-xl p-4 transition";
      worldConfig.mode = btn.dataset.mode;
      updateWorldConfigSummary();
    });
  });

  document.querySelectorAll(".world-opt-input").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".world-opt-input").forEach((b) => {
        b.className = "world-opt-input bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600 border rounded-xl py-3 px-3 text-xs sm:text-sm font-bold transition";
      });
      btn.className = "world-opt-input active bg-emerald-500/20 border-emerald-500 text-emerald-300 border rounded-xl py-3 px-3 text-xs sm:text-sm font-bold transition";
      worldConfig.input = btn.dataset.input;
      updateWorldConfigSummary();
    });
  });

  document.querySelectorAll(".world-opt-length").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".world-opt-length").forEach((b) => {
        b.className = "world-opt-length bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600 border rounded-xl py-3 px-3 text-xs sm:text-sm font-bold transition";
      });
      btn.className = "world-opt-length active bg-emerald-500/20 border-emerald-500 text-emerald-300 border rounded-xl py-3 px-3 text-xs sm:text-sm font-bold transition";
      worldConfig.length = btn.dataset.length;
      updateWorldConfigSummary();
    });
  });

  const unmasteredToggle = document.getElementById("world-unmastered-toggle");
  if (unmasteredToggle) {
    unmasteredToggle.addEventListener("change", (e) => {
      worldConfig.unmasteredOnly = e.target.checked;
      updateWorldConfigSummary();
    });
  }

  document.getElementById("world-start-btn").addEventListener("click", startWorldQuiz);
  document.getElementById("world-quit-btn").addEventListener("click", () => {
    document.getElementById("world-play-panel").classList.add("hidden");
    document.getElementById("world-summary-panel").classList.add("hidden");
    document.getElementById("world-config-panel").classList.remove("hidden");
  });

  document.querySelectorAll(".atlas-cont-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".atlas-cont-btn").forEach((b) => {
        b.className = "atlas-cont-btn bg-slate-950 text-slate-300 hover:text-white border border-slate-800 text-xs font-bold px-3 py-1.5 rounded-lg transition";
      });
      btn.className = "atlas-cont-btn active bg-emerald-500 text-slate-950 text-xs font-bold px-3 py-1.5 rounded-lg transition";
      atlasFilter.continent = btn.dataset.atlasCont;
      renderAtlasGrid();
    });
  });

  document.getElementById("atlas-search").addEventListener("input", (e) => {
    atlasFilter.search = e.target.value.trim();
    renderAtlasGrid();
  });
}

function updateWorldConfigSummary() {
  const modeLabels = {
    "flag-to-country": "Drapeau → Pays",
    "country-to-capital": "Pays → Capitale",
    "capital-to-country": "Capitale → Pays"
  };
  const inputLabel = worldConfig.input === "qcm" ? "QCM (4 choix)" : "Écriture libre";
  const lenLabel = worldConfig.length === "all" ? "Tout le continent" : `${worldConfig.length} questions`;
  const filterLabel = worldConfig.unmasteredOnly ? " • Non maîtrisés" : "";
  document.getElementById("world-config-summary").textContent =
    `Sélection : ${worldConfig.continent} • ${modeLabels[worldConfig.mode]} • ${inputLabel} • ${lenLabel}${filterLabel}`;
  updateWorldMasteryUI();
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

async function startWorldQuiz() {
  await ensureWorldDataLoaded();
  if (worldCountries.length === 0) return;

  let pool = worldConfig.continent === "Tous"
    ? [...worldCountries]
    : worldCountries.filter((c) => c.continent === worldConfig.continent);

  if (worldConfig.unmasteredOnly) {
    pool = pool.filter((c) => !worldMastered.has(c.code));
    if (pool.length === 0) {
      alert(`Bravo ! Tous les pays de la zone « ${worldConfig.continent} » sont déjà maîtrisés.`);
      return;
    }
  }

  const shuffled = shuffleArray(pool);
  const count = worldConfig.length === "all" ? shuffled.length : Math.min(Number(worldConfig.length), shuffled.length);

  worldSession = {
    questions: shuffled.slice(0, count),
    currentIndex: 0,
    score: 0,
    streak: 0,
    bestStreak: 0,
    missed: [],
    answered: false
  };

  document.getElementById("world-config-panel").classList.add("hidden");
  document.getElementById("world-summary-panel").classList.add("hidden");
  document.getElementById("world-play-panel").classList.remove("hidden");

  renderWorldQuestion();
}

function getFlagUrl(code, width = 320) {
  return `https://flagcdn.com/w${width}/${code.toLowerCase()}.png`;
}

function renderWorldQuestion() {
  const total = worldSession.questions.length;
  const idx = worldSession.currentIndex;
  const current = worldSession.questions[idx];
  worldSession.answered = false;

  document.getElementById("world-progress-label").textContent = `Question ${idx + 1} / ${total}`;
  document.getElementById("world-streak-pill").textContent = `Série : ${worldSession.streak}`;
  document.getElementById("world-score-pill").textContent = `Score : ${worldSession.score} / ${total}`;
  document.getElementById("world-quiz-bar").style.width = `${Math.round((idx / total) * 100)}%`;

  const questionStage = document.getElementById("world-question-stage");
  const answerStage = document.getElementById("world-answer-stage");
  const feedbackStage = document.getElementById("world-feedback-stage");

  feedbackStage.classList.add("hidden");
  feedbackStage.innerHTML = "";

  if (worldConfig.mode === "flag-to-country") {
    questionStage.innerHTML = `
      <span class="inline-block text-xs font-bold uppercase tracking-wider text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-3 py-1 rounded-full">${escapeHtml(current.continent)}</span>
      <h3 class="text-lg sm:text-xl font-extrabold text-white">À quel pays appartient ce drapeau ?</h3>
      <div class="flex justify-center py-2">
        <img src="${getFlagUrl(current.code, 320)}" alt="Drapeau à identifier" class="h-36 sm:h-44 w-auto rounded-xl border-2 border-slate-700 shadow-2xl object-contain bg-slate-950" />
      </div>
    `;
  } else if (worldConfig.mode === "country-to-capital") {
    questionStage.innerHTML = `
      <span class="inline-block text-xs font-bold uppercase tracking-wider text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-3 py-1 rounded-full">${escapeHtml(current.continent)}</span>
      <h3 class="text-lg sm:text-xl font-extrabold text-white">Quelle est la capitale de ce pays ?</h3>
      <div class="flex flex-col items-center justify-center gap-3 py-2">
        <img src="${getFlagUrl(current.code, 160)}" alt="Drapeau ${escapeHtml(current.pays)}" class="h-14 w-auto rounded-lg border border-slate-700 shadow-md" />
        <div class="text-2xl sm:text-3xl font-black text-amber-300 tracking-tight">${escapeHtml(current.pays)}</div>
      </div>
    `;
  } else {
    questionStage.innerHTML = `
      <span class="inline-block text-xs font-bold uppercase tracking-wider text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-3 py-1 rounded-full">${escapeHtml(current.continent)}</span>
      <h3 class="text-lg sm:text-xl font-extrabold text-white">De quel pays cette ville est-elle la capitale ?</h3>
      <div class="py-4">
        <div class="inline-block bg-slate-950 border border-slate-800 px-6 py-4 rounded-2xl text-2xl sm:text-3xl font-black text-amber-300 shadow-inner">
          📍 ${escapeHtml(current.capitale)}
        </div>
      </div>
    `;
  }

  if (worldConfig.input === "qcm") {
    const choices = buildWorldQcmChoices(current);
    answerStage.innerHTML = `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        ${choices.map((choice) => `
          <button type="button" data-choice="${escapeHtml(choice)}" class="world-qcm-btn text-left bg-slate-950 hover:bg-slate-800 border border-slate-700 hover:border-emerald-400 text-slate-100 font-semibold text-sm sm:text-base px-4 py-3.5 rounded-xl transition">
            ${escapeHtml(choice)}
          </button>
        `).join("")}
      </div>
    `;

    answerStage.querySelectorAll(".world-qcm-btn").forEach((btn) => {
      btn.addEventListener("click", () => handleWorldAnswer(btn.dataset.choice));
    });
  } else {
    const placeholder = worldConfig.mode === "country-to-capital" ? "Saisis le nom de la capitale..." : "Saisis le nom du pays...";
    answerStage.innerHTML = `
      <form id="world-text-form" class="space-y-3">
        <div class="flex flex-col sm:flex-row gap-2.5">
          <input type="text" id="world-text-input" autocomplete="off" placeholder="${placeholder}" class="flex-1 bg-slate-950 border border-slate-700 focus:border-emerald-400 rounded-xl px-4 py-3 text-base text-white placeholder-slate-500 focus:outline-none" />
          <button type="submit" class="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm px-6 py-3 rounded-xl transition">
            Valider
          </button>
        </div>
        <div class="text-center">
          <button type="button" id="world-skip-btn" class="text-xs text-slate-400 hover:text-slate-200 underline underline-offset-4">
            Je ne sais pas, voir la réponse
          </button>
        </div>
      </form>
    `;

    const inputEl = document.getElementById("world-text-input");
    inputEl.focus();

    document.getElementById("world-text-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const val = inputEl.value.trim();
      if (!val) return;
      handleWorldAnswer(val);
    });

    document.getElementById("world-skip-btn").addEventListener("click", () => {
      handleWorldAnswer("__SKIP__");
    });
  }
}

function buildWorldQcmChoices(target) {
  const isCapitalTarget = worldConfig.mode === "country-to-capital";
  const correctValue = isCapitalTarget ? target.capitale : target.pays;

  let sameContinent = worldCountries.filter((c) => c.code !== target.code && c.continent === target.continent);
  if (sameContinent.length < 3) {
    sameContinent = worldCountries.filter((c) => c.code !== target.code);
  }

  const distractors = shuffleArray(sameContinent)
    .map((c) => (isCapitalTarget ? c.capitale : c.pays))
    .filter((val, idx, arr) => val !== correctValue && arr.indexOf(val) === idx)
    .slice(0, 3);

  return shuffleArray([correctValue, ...distractors]);
}

function normalizeGeoString(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[-'’.,()]/g, " ")
    .replace(/\b(le|la|les|l|du|des|de|d|saint|sainte|st|ste|iles|ile)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshteinDistance(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function isGeoAnswerCorrect(userRaw, countryObj) {
  if (!userRaw || userRaw === "__SKIP__") return false;

  const isCapitalMode = worldConfig.mode === "country-to-capital";
  const acceptedList = isCapitalMode
    ? [countryObj.capitale, ...(countryObj.capAliases || [])]
    : [countryObj.pays, ...(countryObj.aliases || [])];

  if (worldConfig.input === "qcm") {
    return acceptedList.includes(userRaw);
  }

  const normUser = normalizeGeoString(userRaw);
  if (!normUser) return false;

  return acceptedList.some((candidate) => {
    const normCand = normalizeGeoString(candidate);
    if (normUser === normCand) return true;
    const maxTypos = normCand.length >= 9 ? 2 : normCand.length >= 5 ? 1 : 0;
    return maxTypos > 0 && levenshteinDistance(normUser, normCand) <= maxTypos;
  });
}

function handleWorldAnswer(userInput) {
  if (worldSession.answered) return;
  worldSession.answered = true;

  const current = worldSession.questions[worldSession.currentIndex];
  const isCorrect = isGeoAnswerCorrect(userInput, current);
  const expectedText = worldConfig.mode === "country-to-capital" ? current.capitale : current.pays;

  if (isCorrect) {
    AudioEngine.success();
    worldSession.score += 1;
    worldSession.streak += 1;
    if (worldSession.streak > worldSession.bestStreak) worldSession.bestStreak = worldSession.streak;
    worldMastered.add(current.code);
    saveWorldMastery();
  } else {
    AudioEngine.wrong();
    worldSession.streak = 0;
    worldSession.missed.push(current);
  }

  if (worldConfig.input === "qcm") {
    document.querySelectorAll(".world-qcm-btn").forEach((btn) => {
      btn.disabled = true;
      const val = btn.dataset.choice;
      if (val === expectedText) {
        btn.className = "world-qcm-btn text-left bg-emerald-500 text-slate-950 border border-emerald-400 font-extrabold text-sm sm:text-base px-4 py-3.5 rounded-xl";
      } else if (val === userInput && !isCorrect) {
        btn.className = "world-qcm-btn text-left bg-rose-500 text-white border border-rose-400 font-bold text-sm sm:text-base px-4 py-3.5 rounded-xl";
      } else {
        btn.className = "world-qcm-btn text-left bg-slate-950/50 border border-slate-800/60 text-slate-500 font-semibold text-sm sm:text-base px-4 py-3.5 rounded-xl";
      }
    });
  } else {
    const inputEl = document.getElementById("world-text-input");
    if (inputEl) inputEl.disabled = true;
  }

  document.getElementById("world-streak-pill").textContent = `Série : ${worldSession.streak}`;
  document.getElementById("world-score-pill").textContent = `Score : ${worldSession.score} / ${worldSession.questions.length}`;

  const feedbackStage = document.getElementById("world-feedback-stage");
  feedbackStage.classList.remove("hidden");
  feedbackStage.className = `max-w-xl mx-auto rounded-xl p-4 border space-y-3 ${
    isCorrect ? "bg-emerald-950/30 border-emerald-500/40" : "bg-rose-950/30 border-rose-500/40"
  }`;

  const isLast = worldSession.currentIndex + 1 >= worldSession.questions.length;
  feedbackStage.innerHTML = `
    <div class="flex items-center justify-between gap-3">
      <div>
        <div class="text-sm font-extrabold ${isCorrect ? "text-emerald-400" : "text-rose-400"}">
          ${isCorrect ? "✓ Bonne réponse !" : `✕ Réponse attendue : ${escapeHtml(expectedText)}`}
        </div>
        <div class="text-xs text-slate-300 mt-1 flex items-center gap-2">
          <img src="${getFlagUrl(current.code, 80)}" alt="" class="h-4 w-auto rounded-sm" />
          <span><strong>${escapeHtml(current.pays)}</strong> • Capitale : <strong>${escapeHtml(current.capitale)}</strong> (${escapeHtml(current.continent)})</span>
        </div>
      </div>
      <button id="world-next-btn" type="button" class="bg-white hover:bg-slate-200 text-slate-950 font-extrabold text-xs sm:text-sm px-4 py-2.5 rounded-xl shrink-0 transition">
        ${isLast ? "Voir le résultat →" : "Suivant →"}
      </button>
    </div>
  `;

  const nextBtn = document.getElementById("world-next-btn");
  nextBtn.focus();
  nextBtn.addEventListener("click", () => {
    if (isLast) {
      finishWorldQuiz();
    } else {
      worldSession.currentIndex += 1;
      renderWorldQuestion();
    }
  });
}

function finishWorldQuiz() {
  document.getElementById("world-play-panel").classList.add("hidden");
  const summaryPanel = document.getElementById("world-summary-panel");
  summaryPanel.classList.remove("hidden");

  const total = worldSession.questions.length;
  const pct = Math.round((worldSession.score / total) * 100);

  if (pct >= 80 && typeof confetti === "function") {
    AudioEngine.fanfare();
    confetti({ particleCount: 80, spread: 65, origin: { y: 0.6 } });
  }

  const missedHtml = worldSession.missed.length === 0
    ? `<p class="text-sm text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 p-4 rounded-xl">Sans faute ! Tous les pays de cette série sont validés.</p>`
    : `<div class="text-left space-y-2 max-w-2xl mx-auto">
        <h4 class="text-xs font-bold uppercase tracking-wider text-rose-400">À revoir (${worldSession.missed.length}) :</h4>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          ${worldSession.missed.map((m) => `
            <div class="flex items-center gap-3 bg-slate-950 border border-rose-500/30 p-3 rounded-xl">
              <img src="${getFlagUrl(m.code, 80)}" alt="${escapeHtml(m.pays)}" class="h-7 w-10 object-cover rounded border border-slate-700 shrink-0" />
              <div class="min-w-0">
                <div class="text-xs font-extrabold text-white truncate">${escapeHtml(m.pays)}</div>
                <div class="text-[11px] text-slate-400 truncate">Capitale : ${escapeHtml(m.capitale)}</div>
              </div>
            </div>
          `).join("")}
        </div>
      </div>`;

  summaryPanel.innerHTML = `
    <div class="space-y-2">
      <div class="text-4xl">${pct >= 80 ? "🏆" : pct >= 50 ? "👏" : "🧭"}</div>
      <h3 class="text-2xl font-black text-white">Session terminée : ${worldSession.score} / ${total} (${pct} %)</h3>
      <p class="text-xs sm:text-sm text-slate-400">Meilleure série : <strong class="text-amber-400">${worldSession.bestStreak}</strong> • Progression globale : <strong class="text-emerald-400">${worldMastered.size} / 195 pays maîtrisés</strong></p>
    </div>

    ${missedHtml}

    <div class="flex flex-wrap justify-center gap-3 pt-2">
      <button id="world-replay-btn" type="button" class="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm px-5 py-2.5 rounded-xl transition">
        ↻ Rejouer avec les mêmes options
      </button>
      <button id="world-reconfig-btn" type="button" class="bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm px-5 py-2.5 rounded-xl border border-slate-700 transition">
        ⚙ Changer de continent / mode
      </button>
    </div>
  `;

  document.getElementById("world-replay-btn").addEventListener("click", startWorldQuiz);
  document.getElementById("world-reconfig-btn").addEventListener("click", () => {
    summaryPanel.classList.add("hidden");
    document.getElementById("world-config-panel").classList.remove("hidden");
  });
}

function renderAtlasGrid() {
  const grid = document.getElementById("atlas-grid");
  if (!grid) return;

  const normSearch = normalizeGeoString(atlasFilter.search);
  const filtered = worldCountries.filter((c) => {
    const matchCont = atlasFilter.continent === "Tous" || c.continent === atlasFilter.continent;
    if (!matchCont) return false;
    if (!normSearch) return true;
    return (
      normalizeGeoString(c.pays).includes(normSearch) ||
      normalizeGeoString(c.capitale).includes(normSearch)
    );
  });

  if (filtered.length === 0) {
    grid.innerHTML = `<p class="text-sm text-slate-400 col-span-full text-center py-8">Aucun pays ne correspond à cette recherche.</p>`;
    return;
  }

  grid.innerHTML = filtered
    .map((c) => {
      const isMastered = worldMastered.has(c.code);
      return `
        <div class="bg-slate-900/80 border ${isMastered ? "border-emerald-500/40" : "border-slate-800"} rounded-2xl p-4 flex items-center gap-3.5 transition hover:border-slate-600">
          <img src="${getFlagUrl(c.code, 160)}" alt="Drapeau ${escapeHtml(c.pays)}" loading="lazy" class="w-16 h-11 object-cover rounded-lg border border-slate-700 shrink-0 bg-slate-950" />
          <div class="min-w-0 flex-1">
            <div class="flex items-center justify-between gap-1">
              <h4 class="text-sm font-extrabold text-white truncate">${escapeHtml(c.pays)}</h4>
              ${isMastered ? `<span class="text-emerald-400 text-xs shrink-0" title="Maîtrisé">✓</span>` : ""}
            </div>
            <p class="text-xs text-amber-300 font-semibold truncate mt-0.5">📍 ${escapeHtml(c.capitale)}</p>
            <span class="inline-block text-[10px] text-slate-400 mt-1">${escapeHtml(c.continent)}</span>
          </div>
        </div>
      `;
    })
    .join("");
}

// --- MODE ENTRAINEMENT CIBLE ---
function updateApiKeyStatusUI() {
  const savedKey = localStorage.getItem("qpuc_user_gemini_key");
  const statusBadge = document.getElementById("api-key-status-badge");
  const deleteBtn = document.getElementById("delete-api-key");
  const headerDot = document.getElementById("header-api-dot");

  if (savedKey) {
    statusBadge.classList.remove("hidden");
    statusBadge.classList.add("inline-flex");
    deleteBtn.classList.remove("hidden");
    if (headerDot) {
      headerDot.className = "w-2 h-2 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400";
      headerDot.title = "Clé API Gemini active";
    }
  } else {
    statusBadge.classList.add("hidden");
    statusBadge.classList.remove("inline-flex");
    deleteBtn.classList.add("hidden");
    if (headerDot) {
      headerDot.className = "w-2 h-2 rounded-full bg-slate-600";
      headerDot.title = "Clé API Gemini non configurée";
    }
  }
}

function showApiTestFeedback(message, type) {
  const box = document.getElementById("api-test-feedback");
  box.textContent = message;
  box.classList.remove(
    "hidden",
    "bg-emerald-500/15", "border-emerald-500/40", "text-emerald-300",
    "bg-rose-500/15", "border-rose-500/40", "text-rose-300",
    "bg-slate-800/80", "border-slate-700", "text-slate-300"
  );

  if (type === "success") {
    box.classList.add("bg-emerald-500/15", "border-emerald-500/40", "text-emerald-300");
  } else if (type === "error") {
    box.classList.add("bg-rose-500/15", "border-rose-500/40", "text-rose-300");
  } else {
    box.classList.add("bg-slate-800/80", "border-slate-700", "text-slate-300");
  }
}

function setupCustomTraining() {
  const savedKey = localStorage.getItem("qpuc_user_gemini_key");
  const keyInput = document.getElementById("user-api-key");
  const keyPanel = document.getElementById("api-key-panel");
  const testBtn = document.getElementById("test-api-key");

  if (savedKey) {
    keyInput.value = savedKey;
  } else {
    keyPanel.classList.remove("hidden");
  }
  updateApiKeyStatusUI();

  document.getElementById("toggle-api-config").addEventListener("click", () => {
    keyPanel.classList.toggle("hidden");
  });

  testBtn.addEventListener("click", async () => {
    const candidateKey = keyInput.value.trim();
    if (!candidateKey) {
      showApiTestFeedback("⚠️ Saisis d'abord une clé API dans le champ ci-dessus.", "error");
      return;
    }

    testBtn.disabled = true;
    testBtn.textContent = "⏳ Test...";
    showApiTestFeedback("Connexion à Google AI Studio en cours...", "info");

    try {
      sessionStorage.removeItem("qpuc_ranked_models");
      const models = await getRankedTextModels(candidateKey);
      AudioEngine.success();
      showApiTestFeedback(
        `✅ Clé API valide ! ${models.length} modèles disponibles (modèle principal : ${models[0]}).`,
        "success"
      );
    } catch (err) {
      AudioEngine.wrong();
      showApiTestFeedback(`❌ Clé invalide ou refusée : ${err.message}`, "error");
    } finally {
      testBtn.disabled = false;
      testBtn.textContent = "⚡ Tester la clé";
    }
  });

  document.getElementById("save-api-key").addEventListener("click", () => {
    const val = keyInput.value.trim();
    if (!val) return alert("Veuillez saisir une clé API valide.");
    localStorage.setItem("qpuc_user_gemini_key", val);
    sessionStorage.removeItem("qpuc_ranked_models");
    document.getElementById("api-test-feedback").classList.add("hidden");
    updateApiKeyStatusUI();
    keyPanel.classList.add("hidden");
  });

  document.getElementById("delete-api-key").addEventListener("click", () => {
    if (!confirm("Supprimer la clé API Gemini enregistrée dans ce navigateur ?")) return;
    localStorage.removeItem("qpuc_user_gemini_key");
    sessionStorage.removeItem("qpuc_ranked_models");
    keyInput.value = "";
    document.getElementById("api-test-feedback").classList.add("hidden");
    updateApiKeyStatusUI();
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
  const excludedKeywords = [
    "embedding", "imagen", "veo", "aqa", "tts", "audio",
    "robotics", "computer-use", "deep-research",
    "-image", "nano-banana", "omni"
  ];

  const textModels = (data.models || [])
    .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""))
    .filter((name) => name.startsWith("gemini-") && !excludedKeywords.some((kw) => name.includes(kw)));

  function getModelMetrics(name) {
    const versionMatch = name.match(/gemini-(\d+)(?:\.(\d+))?/);
    const major = versionMatch ? parseInt(versionMatch[1], 10) : 0;
    const minor = (versionMatch && versionMatch[2]) ? parseInt(versionMatch[2], 10) : 0;

    const isCodename = ["hydrogen", "carbon", "neon", "argon"].some((code) => name.includes(code));

    let tier = 0;
    if (name.includes("flash-lite")) tier = 1;
    else if (name.includes("flash")) tier = 2;
    else if (name.includes("pro")) tier = 3;

    const isStable = (name.includes("exp") || name.includes("preview")) ? 0 : 1;
    const isAlias = (name.endsWith("-latest") || !/-\d{3,}$/.test(name)) ? 1 : 0;

    return {
      notCodename: isCodename ? 0 : 1,
      major,
      minor,
      tier,
      isStable,
      isAlias
    };
  }

  const ranked = [...new Set(textModels)].sort((a, b) => {
    const mA = getModelMetrics(a);
    const mB = getModelMetrics(b);

    return (
      (mB.notCodename - mA.notCodename) ||
      (mB.major - mA.major) ||
      (mB.minor - mA.minor) ||
      (mB.tier - mA.tier) ||
      (mB.isStable - mA.isStable) ||
      (mB.isAlias - mA.isAlias)
    );
  });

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
          "explication": "Explication détaillée avec contexte et anecdote.",
          "moyen_mnemotechnique": "Astuce courte pour mémoriser cette réponse"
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
        break;
      } catch (err) {
        lastError = err;
        if (err.status === 400 || err.status === 403) throw err;
      }
    }

    if (!data) {
      throw new Error(`Tous les modèles disponibles ont échoué (${lastError?.message})`);
    }

    const candidate = data.candidates?.[0];
    const rawText = candidate?.content?.parts?.map((p) => p.text || "").join("") || "";
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("Format de réponse invalide reçu de l'IA.");
    customQuizData = JSON.parse(jsonMatch[0]);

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

    if (verifiedLinks.length === 0 && Array.isArray(customQuizData.mots_cles_recherche)) {
      customQuizData.mots_cles_recherche.forEach((kw) => {
        verifiedLinks.push({
          title: `Fiche encyclopédique : ${kw}`,
          uri: `https://fr.wikipedia.org/w/index.php?search=${encodeURIComponent(kw)}`
        });
      });
    }

    document.getElementById("custom-model-badge").textContent =
      `${successfulAttempt.model}${successfulAttempt.useSearch ? " • Google Search" : " • Mode direct"}`;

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
              ${item.moyen_mnemotechnique ? `<div class="bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 text-xs text-amber-200"><strong>💡 Astuce mémo :</strong> ${escapeHtml(item.moyen_mnemotechnique)}</div>` : ""}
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
                  ✕ À revoir (+Carnet)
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
  if (isCorrect) {
    AudioEngine.success();
  } else {
    AudioEngine.wrong();
    addToMistakeDeck(customQuizData.questions[idx]);
  }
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
