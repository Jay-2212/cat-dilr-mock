import { access, readFile, readdir } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const readJson = async (relativePath) => JSON.parse(await readFile(path.join(root, relativePath), "utf8"));
const [config, data, solutions] = await Promise.all([
  readJson("data/bank-config.json"),
  readJson("data/all-sets.json"),
  readJson("data/solutions.json"),
]);
const errors = [];

if (!Array.isArray(data.sets) || data.sets.length === 0) errors.push("Question bank has no sets.");
if (!solutions?.verification_sources?.["2iim"] || !solutions?.verification_sources?.time) {
  errors.push("Solutions must declare both 2IIM and T.I.M.E. verification sources.");
}

const expected = new Map(config.expected_inventory.map((item) => [`${item.year}-${item.slot}`, item]));
const actual = new Map();
const ids = new Set();
const referencedAssets = new Set();
let questionCount = 0;
let verifiedSolutionCount = 0;

for (const [setIndex, set] of (data.sets || []).entries()) {
  const label = set.set_id || `set at index ${setIndex}`;
  if (!set.set_id) errors.push(`${label}: missing set_id.`);
  if (ids.has(set.set_id)) errors.push(`${label}: duplicate set_id.`);
  ids.add(set.set_id);
  if (!set.title || !set.year || !set.slot || !set.section) errors.push(`${label}: missing identity metadata.`);
  if (typeof set.set_text !== "string" || set.set_text.trim().length < 40) {
    errors.push(`${label}: missing required setup/context text.`);
  }
  if (!Array.isArray(set.questions) || set.questions.length !== 4) {
    errors.push(`${label}: expected exactly 4 questions, found ${set.questions?.length ?? 0}.`);
  }

  const inventoryKey = `${set.year}-${set.slot}`;
  const bucket = actual.get(inventoryKey) || { sets: 0, questions: 0 };
  bucket.sets += 1;
  bucket.questions += set.questions?.length || 0;
  actual.set(inventoryKey, bucket);

  const questionNumbers = (set.questions || []).map((question) => question.number);
  if (questionNumbers.join(",") !== "1,2,3,4") {
    errors.push(`${label}: question numbers must be exactly 1,2,3,4.`);
  }

  for (const question of set.questions || []) {
    questionCount += 1;
    const questionLabel = `${label} question ${question.number || "unknown"}`;
    if (!question.number || typeof question.text !== "string" || question.text.trim().length < 20) {
      errors.push(`${questionLabel}: missing or implausibly short question text.`);
    }
    if ("solution" in question) {
      errors.push(`${questionLabel}: inline solution data is not allowed; use data/solutions.json.`);
    }

    const isMcq = Array.isArray(question.options) && question.options.length > 0;
    if (isMcq) {
      if (question.options.length !== 4) errors.push(`${questionLabel}: MCQ must have exactly four options.`);
      const labels = question.options.map((option) => option.label);
      if (labels.join(",") !== "A,B,C,D") errors.push(`${questionLabel}: option labels must be A,B,C,D.`);
      if (!question.options.every((option) => typeof option.text === "string" && option.text.trim())) {
        errors.push(`${questionLabel}: option text is missing.`);
      }
      const keyedOption = question.options.find((option) => option.label === question.correct_option);
      if (!keyedOption) {
        errors.push(`${questionLabel}: correct_option does not identify an option.`);
      } else if (normalizeDisplay(keyedOption.text) !== normalizeDisplay(question.correct_answer)) {
        errors.push(`${questionLabel}: correct_answer does not match the keyed option text.`);
      }
    } else {
      if (question.correct_option != null) errors.push(`${questionLabel}: TITA question cannot have correct_option.`);
      if (!isCanonicalNumber(question.correct_answer)) {
        errors.push(`${questionLabel}: TITA correct_answer must be a canonical numeric string.`);
      }
    }

    if (question.options?.some((option) => /\n(?:Suppose|Assume|The table below|However)\b/i.test(option.text))) {
      errors.push(`${questionLabel}: probable setup text spillover in options.`);
    }

    const solution = solutions.sets?.[set.set_id]?.questions?.[question.number];
    if (!solution) {
      errors.push(`${questionLabel}: verified solution is missing.`);
    } else {
      if (!["agreed", "disputed"].includes(solution.verification)) {
        errors.push(`${questionLabel}: solution verification must be agreed or disputed.`);
      }
      if (solution.verification === "disputed" && !solution.disagreement_note?.trim()) {
        errors.push(`${questionLabel}: disputed solution must explain the source disagreement.`);
      }
      if (!Array.isArray(solution.steps) || solution.steps.length < 2 || solution.steps.some((step) => step.trim().length < 20)) {
        errors.push(`${questionLabel}: solution needs at least two substantive reasoning steps.`);
      }
      if (typeof solution.conclusion !== "string" || solution.conclusion.trim().length < 10) {
        errors.push(`${questionLabel}: solution conclusion is missing.`);
      }
      if (solution.verification === "agreed") verifiedSolutionCount += 1;
    }
  }

  for (const item of set.structured_data || []) {
    if (item.type !== "table") errors.push(`${label}: unsupported structured_data type ${item.type}.`);
    if (!Array.isArray(item.rows) || item.rows.length < 2) errors.push(`${label}: table has too few rows.`);
    const widths = item.rows?.map((row) => row.length) || [];
    if (new Set(widths).size > 1) errors.push(`${label}: table rows are not rectangular.`);
  }

  if (!Array.isArray(set.figures) || set.figures.length === 0) errors.push(`${label}: source figure is missing.`);
  for (const figure of set.figures || []) {
    if (!figure.path || !figure.description) {
      errors.push(`${label}: figure metadata is incomplete.`);
      continue;
    }
    referencedAssets.add(figure.path);
    const figurePath = path.join(root, figure.path);
    try {
      await access(figurePath);
      const bytes = await readFile(figurePath);
      const pngSignature = "89504e470d0a1a0a";
      if (bytes.length < 1024 || bytes.subarray(0, 8).toString("hex") !== pngSignature) {
        errors.push(`${label}: figure ${figure.path} is not a valid non-empty PNG.`);
      }
    } catch {
      errors.push(`${label}: missing figure ${figure.path}.`);
    }
  }

  const source = set.source;
  if (!source?.publisher || !isHttpUrl(source?.pdf_url) || !isHttpUrl(source?.supplemental_readable_pdf_url)) {
    errors.push(`${label}: source publisher and question-paper URLs are required.`);
  }
  if (!Array.isArray(source?.page_references) || source.page_references.length === 0 || !source?.supplemental_page_reference) {
    errors.push(`${label}: source page references are required.`);
  }
}

for (const [key, inventory] of expected) {
  const found = actual.get(key) || { sets: 0, questions: 0 };
  const expectedQuestions = inventory.sets * inventory.questions_per_set;
  if (found.sets !== inventory.sets || found.questions !== expectedQuestions) {
    errors.push(`${key}: expected ${inventory.sets} sets/${expectedQuestions} questions, found ${found.sets}/${found.questions}.`);
  }
}
for (const key of actual.keys()) {
  if (!expected.has(key)) errors.push(`${key}: data exists without an expected_inventory entry.`);
}

const solutionSetIds = Object.keys(solutions.sets || {});
for (const setId of solutionSetIds) {
  if (!ids.has(setId)) errors.push(`${setId}: orphaned solution set.`);
  const validQuestionNumbers = new Set((data.sets.find((set) => set.set_id === setId)?.questions || []).map((question) => String(question.number)));
  for (const questionNumber of Object.keys(solutions.sets[setId].questions || {})) {
    if (!validQuestionNumbers.has(questionNumber)) errors.push(`${setId} question ${questionNumber}: orphaned solution.`);
  }
}

const assetFiles = (await readdir(path.join(root, "assets"))).map((file) => `assets/${file}`);
for (const asset of assetFiles) {
  if (!referencedAssets.has(asset)) errors.push(`${asset}: orphaned asset.`);
}

if (errors.length) {
  console.error(`Data validation failed with ${errors.length} error${errors.length === 1 ? "" : "s"}:`);
  errors.forEach((error) => console.error(`- ${error}`));
  process.exit(1);
}

console.log(`Validated ${data.sets.length} sets, ${questionCount} questions, ${verifiedSolutionCount} agreed solutions, canonical answer keys, sources, tables, and figures.`);

function normalizeDisplay(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[.]/g, "");
}

function isCanonicalNumber(value) {
  return /^[+-]?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(String(value));
}

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}
