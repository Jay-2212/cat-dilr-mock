import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const bank = JSON.parse(readFileSync(new URL("../data/all-sets.json", import.meta.url), "utf8"));
const solutions = JSON.parse(readFileSync(new URL("../data/solutions.json", import.meta.url), "utf8"));

test("every set and question renders its complete practice context", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#setGrid .set-card")).toHaveCount(16);

  for (const [setIndex, set] of bank.sets.entries()) {
    await page.locator("#setGrid .set-card").nth(setIndex).click();
    await expect(page.locator("#setTitle")).toHaveText(set.title);
    await expect(page.locator("#passage")).not.toBeEmpty();
    expect(normalize(await page.locator("#passage").innerText())).toBe(normalize(set.set_text));

    const expectedRows = (set.structured_data || [])
      .filter((item) => item.type === "table")
      .reduce((sum, item) => sum + item.rows.length, 0);
    await expect(page.locator("#structuredData tr")).toHaveCount(expectedRows);
    await expect(page.locator(".source-figure")).toBeVisible();
    await expect.poll(
      () => page.locator("#sourceImage").evaluate((image) => image.complete && image.naturalWidth > 0)
    ).toBe(true);
    await expect(page.locator(".palette-button")).toHaveCount(4);

    for (const [questionIndex, question] of set.questions.entries()) {
      if (questionIndex > 0) await page.locator(".palette-button").nth(questionIndex).click();
      expect(normalize(await page.locator("#questionText").innerText())).toBe(normalize(question.text));
      if (question.options.length) {
        await expect(page.locator(".option")).toHaveCount(4);
      } else {
        await expect(page.locator("#titaAnswer")).toBeVisible();
      }
    }

    await page.locator("#exitButton").click();
    await expect(page.locator("#setGrid")).toBeVisible();
  }
});

test("all 64 verified solutions render and equivalent TITA formats score correctly", async ({ page }) => {
  await page.goto("/");

  for (const [setIndex, set] of bank.sets.entries()) {
    await page.locator("#setGrid .set-card").nth(setIndex).click();

    for (const [questionIndex, question] of set.questions.entries()) {
      if (question.options.length) {
        const optionIndex = question.options.findIndex((option) => option.label === question.correct_option);
        await page.locator(".option").nth(optionIndex).click();
      } else {
        await page.locator("#titaAnswer").fill(equivalentTitaInput(set.set_id, question.number, question.correct_answer));
      }
      if (questionIndex < set.questions.length - 1) await page.locator("#nextButton").click();
    }

    await page.locator("#submitButton").click();
    await page.locator('#confirmDialog button[value="confirm"]').click();
    await expect(page.locator("#scoreValue")).toHaveText("4");
    await page.locator("#reviewButton").click();

    for (const [questionIndex, question] of set.questions.entries()) {
      const solution = solutions.sets[set.set_id].questions[question.number];
      await expect(page.locator(".solution-verification")).toContainText("2IIM and T.I.M.E. agree");
      await expect(page.locator(".solution-steps li")).toHaveCount(solution.steps.length);
      await expect(page.locator(".solution-conclusion")).toHaveText(solution.conclusion);
      if (questionIndex < set.questions.length - 1) await page.locator("#nextButton").click();
    }

    await page.locator("#exitButton").click();
    await expect(page.locator("#setGrid")).toBeVisible();
  }
});

function equivalentTitaInput(setId, questionNumber, canonical) {
  const specialFormats = {
    "cat-2017-s1-07-3": "40 flights",
    "cat-2017-s1-07-4": "04.0 flights",
    "cat-2017-s2-03-2": "02 flats",
    "cat-2017-s2-03-4": "₹20 lakh",
    "cat-2017-s2-04-2": "19.0 crore",
    "cat-2017-s2-04-3": "3 crores",
    "cat-2017-s2-08-1": "11 outcomes",
    "cat-2017-s2-08-3": "1.5e1 outcomes"
  };
  const key = `${setId}-${questionNumber}`;
  if (specialFormats[key]) return specialFormats[key];
  const number = Number(canonical);
  if (Number.isInteger(number) && number !== 0) return `${number}/${1}`;
  return String(number);
}

function normalize(value) {
  return String(value).replace(/\s+/g, " ").trim();
}
