import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const root = path.resolve(import.meta.dirname, "..");
const readJson = async (relativePath) => JSON.parse(await readFile(path.join(root, relativePath), "utf8"));
const [config, data, solutions] = await Promise.all([
  readJson("data/bank-config.json"),
  readJson("data/all-sets.json"),
  readJson("data/solutions.json"),
]);

const manifest = buildManifest(config, data, solutions);
const output = `${JSON.stringify(manifest, null, 2)}\n`;
const manifestPath = path.join(root, "data", "manifest.json");

if (process.argv.includes("--check")) {
  const current = await readFile(manifestPath, "utf8");
  if (current !== output) {
    console.error("data/manifest.json is stale. Run npm run manifest:update.");
    process.exit(1);
  }
  console.log("Generated manifest is current.");
} else {
  await writeFile(manifestPath, output);
  console.log("Updated data/manifest.json from canonical data.");
}

function buildManifest(config, data, solutions) {
  const sets = data.sets.map((set) => ({
    set_id: set.set_id,
    year: set.year,
    slot: set.slot,
    title: set.title,
    section: set.section,
    question_count: set.questions.length,
    structured_item_count: set.structured_data?.length || 0,
    figure_count: set.figures?.length || 0,
    verified_solution_count: set.questions.filter((question) => (
      solutions.sets?.[set.set_id]?.questions?.[question.number]?.verification === "agreed"
    )).length,
    data_file: "data/all-sets.json",
    solutions_file: "data/solutions.json"
  }));

  const years = {};
  for (const set of data.sets) {
    const year = years[set.year] ||= { sets: 0, questions: 0, slots: {} };
    year.sets += 1;
    year.questions += set.questions.length;
    const slot = year.slots[set.slot] ||= { sets: 0, questions: 0 };
    slot.sets += 1;
    slot.questions += set.questions.length;
  }

  return {
    schema_version: "2.0",
    generated: true,
    title: config.title,
    scope: config.scope,
    totals: {
      sets: data.sets.length,
      questions: data.sets.reduce((sum, set) => sum + set.questions.length, 0),
      verified_solutions: sets.reduce((sum, set) => sum + set.verified_solution_count, 0)
    },
    counts_by_year: years,
    sets,
    verification_sources: Object.entries(solutions.verification_sources).map(([id, source]) => ({
      id,
      publisher: source.publisher,
      role: source.role,
      slot_1_url: source.slot_1_url,
      slot_2_url: source.slot_2_url
    }))
  };
}
