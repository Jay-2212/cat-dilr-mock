import { access, readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const dataPath = path.join(root, "data", "all-sets.json");
const data = JSON.parse(await readFile(dataPath, "utf8"));
const errors = [];

if (!Array.isArray(data.sets) || data.sets.length === 0) errors.push("Question bank has no sets.");

const ids = new Set();
for (const [index, set] of (data.sets || []).entries()) {
  const label = set.set_id || `set at index ${index}`;
  if (!set.set_id) errors.push(`${label}: missing set_id.`);
  if (ids.has(set.set_id)) errors.push(`${label}: duplicate set_id.`);
  ids.add(set.set_id);
  if (!set.title) errors.push(`${label}: missing title.`);
  if (typeof set.set_text !== "string" || set.set_text.trim().length < 40) errors.push(`${label}: missing required setup/context text.`);
  if (!Array.isArray(set.questions) || set.questions.length === 0) errors.push(`${label}: missing questions.`);

  for (const question of set.questions || []) {
    if (!question.number || !question.text || question.correct_answer == null) errors.push(`${label}: invalid question ${question.number || "unknown"}.`);
    if (question.options?.some((option) => /\n(?:Suppose|Assume|The table below|However)\b/i.test(option.text))) {
      errors.push(`${label}: probable setup text spillover in question ${question.number} options.`);
    }
  }

  for (const figure of set.figures || []) {
    if (!figure.path) continue;
    try {
      await access(path.join(root, figure.path));
    } catch {
      errors.push(`${label}: missing figure ${figure.path}.`);
    }
  }
}

if (errors.length) {
  console.error(`Data validation failed with ${errors.length} error${errors.length === 1 ? "" : "s"}:`);
  errors.forEach((error) => console.error(`- ${error}`));
  process.exit(1);
}

console.log(`Validated ${data.sets.length} sets with required context, questions, answers, and figures.`);
