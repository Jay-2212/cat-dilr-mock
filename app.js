const DATA_URL = "data/all-sets.json";
const SOLUTIONS_URL = "data/solutions.json";
const STORAGE_KEY = "cat-dilr-mock-progress-v1";

const state = {
  sets: [],
  progress: loadProgress(),
  activeSet: null,
  answers: {},
  questionIndex: 0,
  elapsedSeconds: 0,
  timerId: null,
  reviewMode: false,
  lastResult: null,
};

const elements = Object.fromEntries([
  "loadingView", "homeView", "practiceView", "resultView", "setGrid", "completedStat",
  "accuracyStat", "streakStat", "homeButton", "exportButton", "importInput", "exitButton",
  "setMeta", "setTitle", "timer", "passage", "structuredData", "sourceImage", "questionCounter",
  "answeredCounter", "questionText", "answerArea", "reviewFeedback", "previousButton", "clearButton",
  "nextButton", "questionPalette", "submitButton", "confirmDialog", "submitMessage", "resultsHomeButton",
  "resultTitle", "scoreValue", "scoreTotal", "resultSummary", "resultTime", "correctCount",
  "attemptedCount", "reviewButton", "retryButton", "toast",
].map((id) => [id, document.getElementById(id)]));

init();

async function init() {
  bindEvents();
  try {
    const [dataResponse, solutionsResponse] = await Promise.all([fetch(DATA_URL), fetch(SOLUTIONS_URL)]);
    if (!dataResponse.ok) throw new Error(`Question bank failed to load (${dataResponse.status})`);
    if (!solutionsResponse.ok) throw new Error(`Solutions failed to load (${solutionsResponse.status})`);
    const [data, solutions] = await Promise.all([dataResponse.json(), solutionsResponse.json()]);
    validateData(data);
    attachSolutions(data, solutions);
    state.sets = data.sets;
    renderHome();
    showView("homeView");
  } catch (error) {
    elements.loadingView.innerHTML = `<h1>Question bank unavailable</h1><p>${escapeHtml(error.message)}</p>`;
  }
}

function attachSolutions(data, solutions) {
  data.sets.forEach((set) => {
    set.questions.forEach((question) => {
      const solution = solutions?.sets?.[set.set_id]?.questions?.[question.number];
      if (!solution) throw new Error(`Verified solution missing for ${set.set_id} question ${question.number}`);
      question.solution = solution;
    });
  });
}

function validateData(data) {
  if (!data || !Array.isArray(data.sets) || data.sets.length === 0) throw new Error("No sets found in all-sets.json");
  const ids = data.sets.map((set) => set.set_id);
  if (new Set(ids).size !== ids.length) throw new Error("Duplicate set IDs found in the question bank");
  data.sets.forEach((set) => {
    if (!set.set_id || !set.title || !Array.isArray(set.questions)) throw new Error("A set is missing required schema fields");
    set.questions.forEach((question) => {
      if (!question.number || !question.text || question.correct_answer == null) throw new Error(`Invalid question in ${set.set_id}`);
    });
  });
}

function bindEvents() {
  elements.homeButton.addEventListener("click", goHome);
  elements.resultsHomeButton.addEventListener("click", goHome);
  elements.exitButton.addEventListener("click", () => {
    if (state.reviewMode || Object.keys(state.answers).length === 0 || confirm("Leave this attempt? Your current answers will not be saved.")) goHome();
  });
  elements.previousButton.addEventListener("click", () => navigateQuestion(-1));
  elements.nextButton.addEventListener("click", () => navigateQuestion(1));
  elements.clearButton.addEventListener("click", clearCurrentAnswer);
  elements.submitButton.addEventListener("click", openSubmitDialog);
  elements.confirmDialog.addEventListener("close", () => {
    if (elements.confirmDialog.returnValue === "confirm") finishAttempt();
  });
  elements.reviewButton.addEventListener("click", enterReviewMode);
  elements.retryButton.addEventListener("click", () => startSet(state.activeSet.set_id));
  elements.exportButton.addEventListener("click", exportProgress);
  elements.importInput.addEventListener("change", importProgress);
  document.addEventListener("keydown", handleKeyboard);
}

function renderHome() {
  const attempts = Object.values(state.progress.sets);
  const completed = attempts.filter((entry) => entry.attempts > 0);
  elements.completedStat.textContent = completed.length;
  elements.accuracyStat.textContent = completed.length
    ? `${Math.round(completed.reduce((sum, entry) => sum + entry.lastScore / entry.totalQuestions, 0) / completed.length * 100)}%`
    : "—";
  elements.streakStat.textContent = calculateStreak(state.progress.activityDates);
  elements.setGrid.innerHTML = "";
  state.sets.forEach((set, index) => {
    const result = state.progress.sets[set.set_id];
    const issues = getSetIssues(set);
    const card = document.createElement("button");
    card.type = "button";
    card.className = `set-card${result ? " completed" : ""}${issues.length ? " unavailable" : ""}`;
    card.disabled = issues.length > 0;
    if (issues.length) card.title = issues.join(" ");
    card.innerHTML = `
      <span class="set-number">SET ${String(index + 1).padStart(2, "0")}</span>
      <h3>${escapeHtml(set.title)}</h3>
      <div class="set-tags"><span>${set.section} · Slot ${set.slot}</span>${issues.length ? '<span class="set-warning">Context missing</span>' : result ? `<span class="set-result">${result.lastScore}/${result.totalQuestions}</span>` : "<span>4 questions</span>"}</div>`;
    card.addEventListener("click", () => startSet(set.set_id));
    elements.setGrid.appendChild(card);
  });
}

function startSet(setId) {
  stopTimer();
  const selectedSet = state.sets.find((set) => set.set_id === setId);
  const issues = getSetIssues(selectedSet);
  if (issues.length) {
    showToast(`Cannot start this set: ${issues.join(" ")}`);
    return;
  }
  state.activeSet = selectedSet;
  state.answers = {};
  state.questionIndex = 0;
  state.elapsedSeconds = 0;
  state.reviewMode = false;
  state.lastResult = null;
  elements.setMeta.textContent = `CAT ${state.activeSet.year} · SLOT ${state.activeSet.slot} · ${state.activeSet.section}`;
  elements.setTitle.textContent = state.activeSet.title;
  renderPassage(state.activeSet.set_text);
  renderStructuredData(state.activeSet.structured_data || []);
  const figurePath = state.activeSet.figures?.[0]?.path;
  elements.sourceImage.src = figurePath || "";
  elements.sourceImage.closest("details").hidden = !figurePath;
  updateTimer();
  showView("practiceView");
  renderQuestion();
  state.timerId = window.setInterval(() => {
    state.elapsedSeconds += 1;
    updateTimer();
  }, 1000);
}

function getSetIssues(set) {
  if (!set) return ["Set data was not found."];
  const issues = [];
  if (typeof set.set_text !== "string" || set.set_text.trim().length < 40) issues.push("Required setup text is unavailable.");
  if (!Array.isArray(set.questions) || set.questions.length === 0) issues.push("Questions are unavailable.");
  return issues;
}

function renderPassage(text) {
  elements.passage.innerHTML = "";
  String(text).trim().split(/\n\s*\n/).filter(Boolean).forEach((paragraph) => {
    const node = document.createElement("p");
    node.textContent = paragraph.replace(/\s*\n\s*/g, " ");
    elements.passage.appendChild(node);
  });
}

function renderStructuredData(items) {
  elements.structuredData.innerHTML = "";
  items.filter((item) => item.type === "table" && meaningfulTable(item.rows)).forEach((item) => {
    const table = document.createElement("table");
    table.className = "data-table";
    item.rows.forEach((row, rowIndex) => {
      const tr = document.createElement("tr");
      row.forEach((cell) => {
        const node = document.createElement(rowIndex === 0 ? "th" : "td");
        node.textContent = cell;
        tr.appendChild(node);
      });
      table.appendChild(tr);
    });
    elements.structuredData.appendChild(table);
  });
}

function meaningfulTable(rows) {
  const text = rows.flat().join(" ").replace(/\s+/g, " ").trim();
  return text.length > 10 && !/^\d* Question Paper$/i.test(text);
}

function renderQuestion() {
  const question = currentQuestion();
  const total = state.activeSet.questions.length;
  elements.questionCounter.textContent = `Question ${state.questionIndex + 1} of ${total}`;
  elements.answeredCounter.textContent = `${Object.keys(state.answers).length} answered`;
  elements.questionText.textContent = question.text;
  elements.previousButton.disabled = state.questionIndex === 0;
  elements.nextButton.textContent = state.questionIndex === total - 1 ? "Finish review" : "Save & next";
  elements.clearButton.hidden = state.reviewMode;
  elements.submitButton.hidden = state.reviewMode;
  renderAnswerArea(question);
  renderPalette();
  renderReviewFeedback(question);
}

function renderAnswerArea(question) {
  elements.answerArea.innerHTML = "";
  if (question.options?.length) {
    const list = document.createElement("div");
    list.className = "option-list";
    question.options.forEach((option) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "option";
      const selected = state.answers[question.number] === option.label;
      if (selected) button.classList.add("selected");
      if (state.reviewMode && option.label === question.correct_option) button.classList.add("correct");
      if (state.reviewMode && selected && option.label !== question.correct_option) button.classList.add("incorrect");
      button.disabled = state.reviewMode;
      button.innerHTML = `<span class="option-label">${escapeHtml(option.label)}</span><span class="option-text">${escapeHtml(option.text)}</span>`;
      button.addEventListener("click", () => {
        state.answers[question.number] = option.label;
        renderQuestion();
      });
      list.appendChild(button);
    });
    elements.answerArea.appendChild(list);
  } else {
    const label = document.createElement("label");
    label.className = "tita-label";
    label.htmlFor = "titaAnswer";
    label.textContent = "Type your answer (TITA)";
    const input = document.createElement("input");
    input.id = "titaAnswer";
    input.className = "tita-input";
    input.type = "text";
    input.autocomplete = "off";
    input.value = state.answers[question.number] || "";
    input.disabled = state.reviewMode;
    input.addEventListener("input", () => {
      const value = input.value.trim();
      if (value) state.answers[question.number] = value;
      else delete state.answers[question.number];
      elements.answeredCounter.textContent = `${Object.keys(state.answers).length} answered`;
      renderPalette();
    });
    elements.answerArea.append(label, input);
  }
}

function renderPalette() {
  elements.questionPalette.innerHTML = "";
  state.activeSet.questions.forEach((question, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "palette-button";
    if (state.answers[question.number] != null && state.answers[question.number] !== "") button.classList.add("answered");
    if (index === state.questionIndex) button.classList.add("current");
    button.textContent = index + 1;
    button.setAttribute("aria-label", `Go to question ${index + 1}`);
    button.addEventListener("click", () => {
      state.questionIndex = index;
      renderQuestion();
    });
    elements.questionPalette.appendChild(button);
  });
}

function renderReviewFeedback(question) {
  elements.reviewFeedback.hidden = !state.reviewMode;
  if (!state.reviewMode) return;
  const answer = state.answers[question.number];
  const correct = isCorrect(question, answer);
  const shownAnswer = question.correct_option ? `${question.correct_option} — ${question.correct_answer}` : question.correct_answer;
  elements.reviewFeedback.innerHTML = "";
  const result = document.createElement("strong");
  result.textContent = correct ? "Correct" : `Correct answer: ${shownAnswer}`;
  const verification = document.createElement("p");
  verification.className = `solution-verification ${question.solution.verification}`;
  verification.textContent = question.solution.verification === "agreed"
    ? "Verified independently: 2IIM and T.I.M.E. agree."
    : `Source disagreement: ${question.solution.disagreement_note}`;
  const steps = document.createElement("ol");
  steps.className = "solution-steps";
  question.solution.steps.forEach((step) => {
    const item = document.createElement("li");
    item.textContent = step;
    steps.appendChild(item);
  });
  const conclusion = document.createElement("p");
  conclusion.className = "solution-conclusion";
  conclusion.textContent = question.solution.conclusion;
  elements.reviewFeedback.append(result, verification, steps, conclusion);
}

function navigateQuestion(delta) {
  const nextIndex = state.questionIndex + delta;
  if (nextIndex >= 0 && nextIndex < state.activeSet.questions.length) {
    state.questionIndex = nextIndex;
    renderQuestion();
  } else if (state.reviewMode && nextIndex >= state.activeSet.questions.length) {
    showResults();
  }
}

function clearCurrentAnswer() {
  delete state.answers[currentQuestion().number];
  renderQuestion();
}

function openSubmitDialog() {
  const unanswered = state.activeSet.questions.length - Object.keys(state.answers).length;
  elements.submitMessage.textContent = unanswered
    ? `You still have ${unanswered} unanswered question${unanswered === 1 ? "" : "s"}.`
    : "All questions have a response.";
  elements.confirmDialog.showModal();
}

function finishAttempt() {
  stopTimer();
  const questions = state.activeSet.questions;
  const score = questions.filter((question) => isCorrect(question, state.answers[question.number])).length;
  const attempted = questions.filter((question) => state.answers[question.number] != null && state.answers[question.number] !== "").length;
  state.lastResult = { score, attempted, total: questions.length, seconds: state.elapsedSeconds };
  saveAttempt(state.activeSet.set_id, state.lastResult);
  showResults();
}

function showResults() {
  const result = state.lastResult;
  elements.resultTitle.textContent = state.activeSet.title;
  elements.scoreValue.textContent = result.score;
  elements.scoreTotal.textContent = `/ ${result.total}`;
  elements.resultTime.textContent = formatTime(result.seconds);
  elements.correctCount.textContent = result.score;
  elements.attemptedCount.textContent = `${result.attempted}/${result.total}`;
  const percentage = Math.round(result.score / result.total * 100);
  elements.resultSummary.textContent = percentage === 100 ? "Perfect set. Review the logic, then move on." : percentage >= 75 ? "Strong attempt. Review the miss before the next set." : "Use review mode to identify the exact gaps.";
  showView("resultView");
}

function enterReviewMode() {
  state.reviewMode = true;
  state.questionIndex = 0;
  showView("practiceView");
  renderQuestion();
}

function isCorrect(question, answer) {
  if (answer == null || answer === "") return false;
  if (question.correct_option) return normalize(answer) === normalize(question.correct_option);
  const actual = parseNumericAnswer(answer);
  const expected = parseNumericAnswer(question.correct_answer);
  return actual != null && expected != null && Math.abs(actual - expected) <= 1e-9;
}

function parseNumericAnswer(value) {
  let text = String(value ?? "").trim().toLowerCase().replace(/[−–—]/g, "-");
  text = text
    .replace(/^(?:₹|rs\.?|inr)\s*/i, "")
    .replace(/\s*(?:%|percent|flights?|flats?|outcomes?|minutes?|lakhs?|crores?)\.?$/i, "")
    .replace(/,/g, "")
    .trim();
  const numberPattern = "[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:e[+-]?\\d+)?";
  const fraction = text.match(new RegExp(`^(${numberPattern})\\s*\\/\\s*(${numberPattern})$`, "i"));
  if (fraction) {
    const denominator = Number(fraction[2]);
    return denominator === 0 ? null : Number(fraction[1]) / denominator;
  }
  if (!new RegExp(`^${numberPattern}$`, "i").test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

function saveAttempt(setId, result) {
  const previous = state.progress.sets[setId];
  state.progress.sets[setId] = {
    attempts: (previous?.attempts || 0) + 1,
    bestTime: previous?.bestTime ? Math.min(previous.bestTime, result.seconds) : result.seconds,
    bestScore: Math.max(previous?.bestScore || 0, result.score),
    lastScore: result.score,
    lastTime: result.seconds,
    totalQuestions: result.total,
    completedAt: new Date().toISOString(),
  };
  const today = localDateKey(new Date());
  if (!state.progress.activityDates.includes(today)) state.progress.activityDates.push(today);
  state.progress.updatedAt = new Date().toISOString();
  persistProgress();
}

function exportProgress() {
  const payload = { app: "cat-dilr-mock", version: 1, exportedAt: new Date().toISOString(), progress: state.progress };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `cat-dilr-progress-${localDateKey(new Date())}.json`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("Progress exported");
}

async function importProgress(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const payload = JSON.parse(await file.text());
    if (payload.app !== "cat-dilr-mock" || !payload.progress?.sets) throw new Error("This is not a CAT DILR progress export");
    state.progress = sanitizeProgress(payload.progress);
    persistProgress();
    renderHome();
    showToast("Progress imported");
  } catch (error) {
    showToast(error.message);
  } finally {
    event.target.value = "";
  }
}

function handleKeyboard(event) {
  if (elements.practiceView.hidden || event.target.matches("input")) return;
  if (event.key === "ArrowLeft") navigateQuestion(-1);
  if (event.key === "ArrowRight") navigateQuestion(1);
  const question = currentQuestion();
  if (!state.reviewMode && question.options?.length && /^[1-4]$/.test(event.key)) {
    const option = question.options[Number(event.key) - 1];
    if (option) {
      state.answers[question.number] = option.label;
      renderQuestion();
    }
  }
}

function goHome() {
  stopTimer();
  renderHome();
  showView("homeView");
}

function showView(viewId) {
  ["loadingView", "homeView", "practiceView", "resultView"].forEach((id) => { elements[id].hidden = id !== viewId; });
  window.scrollTo({ top: 0, behavior: "smooth" });
  document.getElementById("main").focus({ preventScroll: true });
}

function currentQuestion() { return state.activeSet.questions[state.questionIndex]; }
function stopTimer() { if (state.timerId) window.clearInterval(state.timerId); state.timerId = null; }
function updateTimer() { elements.timer.textContent = formatTime(state.elapsedSeconds); }
function formatTime(seconds) { return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`; }
function normalize(value) { return String(value).trim().toLowerCase().replace(/\s+/g, " "); }
function localDateKey(date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
function escapeHtml(value) { const div = document.createElement("div"); div.textContent = String(value ?? ""); return div.innerHTML; }

function calculateStreak(dates) {
  const unique = new Set(dates || []);
  let cursor = new Date();
  let streak = 0;
  if (!unique.has(localDateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (unique.has(localDateKey(cursor))) { streak += 1; cursor.setDate(cursor.getDate() - 1); }
  return streak;
}

function loadProgress() {
  try { return sanitizeProgress(JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}); }
  catch { return sanitizeProgress({}); }
}
function sanitizeProgress(progress) { return { version: 1, sets: progress.sets && typeof progress.sets === "object" ? progress.sets : {}, activityDates: Array.isArray(progress.activityDates) ? progress.activityDates : [], updatedAt: progress.updatedAt || null }; }
function persistProgress() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress)); }
function showToast(message) { elements.toast.textContent = message; elements.toast.classList.add("show"); window.setTimeout(() => elements.toast.classList.remove("show"), 2400); }
