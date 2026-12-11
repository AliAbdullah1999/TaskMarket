import type { KnockoutAction, Prisma, QuestionType, ScreeningResult } from "@prisma/client";
import { FREE_QUESTION_LIMIT, GROWTH_QUESTION_LIMIT } from "../constants";
import { type Db, hasActivePlan } from "../entitlements";
import { fail } from "../errors";
import {
  KNOCKOUT_ACTIONS,
  QUESTION_RULES,
  QUESTION_TYPES,
  YES_NO_ANSWERS,
  type QuestionInput,
  hasOptions,
  possibleAnswers,
  supportsKnockout,
} from "../screening-rules";
import { assertSingleLine } from "../text";

/** A validated question, ready for Prisma. */
export type QuestionData = {
  type: QuestionType;
  prompt: string;
  required: boolean;
  options: string[];
  knockoutAction: KnockoutAction;
  acceptedAnswers: string[];
};

/** What an applicant is allowed to know about a question: never the knockout rule. */
export const CANDIDATE_QUESTION_SELECT = {
  id: true,
  type: true,
  prompt: true,
  required: true,
  options: true,
} satisfies Prisma.JobQuestionSelect;

export type CandidateQuestion = Prisma.JobQuestionGetPayload<{ select: typeof CANDIDATE_QUESTION_SELECT }>;

const FROZEN_MESSAGE = "Screening questions can no longer be changed because this job has received applications.";

function strings(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/**
 * Reads the job form's `questions` field (JSON written by the question editor).
 * Returns undefined when the field is absent, which means "leave the questions alone".
 */
export function parseQuestionsField(raw: FormDataEntryValue | null): QuestionInput[] | undefined {
  if (typeof raw !== "string") return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    fail("The screening questions could not be read. Please reload the page and try again.");
  }
  if (!Array.isArray(parsed)) fail("The screening questions could not be read. Please reload the page and try again.");
  return parsed.map((item) => {
    const question = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    return {
      type: typeof question.type === "string" ? question.type : "",
      prompt: typeof question.prompt === "string" ? question.prompt : "",
      required: question.required === true,
      options: strings(question.options),
      knockoutAction: typeof question.knockoutAction === "string" ? question.knockoutAction : "NONE",
      acceptedAnswers: strings(question.acceptedAnswers),
    };
  });
}

/** Validates the questions of one job. Plan limits are checked separately, when they are saved. */
export function validateQuestions(input: QuestionInput[]): QuestionData[] {
  if (input.length > GROWTH_QUESTION_LIMIT) fail(`A job can have at most ${GROWTH_QUESTION_LIMIT} screening questions.`);
  return input.map((question, index) => {
    const label = `Question ${index + 1}`;
    const type = QUESTION_TYPES.find((value) => value === question.type);
    if (!type) fail(`${label}: choose a question type.`);
    const prompt = question.prompt.trim();
    if (prompt.length < QUESTION_RULES.promptMin || prompt.length > QUESTION_RULES.promptMax) {
      fail(`${label}: the question must be between ${QUESTION_RULES.promptMin} and ${QUESTION_RULES.promptMax} characters.`);
    }
    assertSingleLine(prompt, label);

    let options: string[] = [];
    if (hasOptions(type)) {
      options = question.options.map((option) => option.trim()).filter(Boolean);
      if (options.length < QUESTION_RULES.optionsMin || options.length > QUESTION_RULES.optionsMax) {
        fail(`${label}: add between ${QUESTION_RULES.optionsMin} and ${QUESTION_RULES.optionsMax} options.`);
      }
      for (const option of options) {
        if (option.length > QUESTION_RULES.optionMax) fail(`${label}: each option must be ${QUESTION_RULES.optionMax} characters or fewer.`);
        assertSingleLine(option, `${label} options`);
      }
      if (new Set(options.map((option) => option.toLowerCase())).size !== options.length) fail(`${label}: each option must be different.`);
    }

    const knockoutAction = KNOCKOUT_ACTIONS.find((value) => value === question.knockoutAction);
    if (!knockoutAction) fail(`${label}: choose what happens on a knockout answer.`);
    let acceptedAnswers: string[] = [];
    if (knockoutAction !== "NONE") {
      if (!supportsKnockout(type)) fail(`${label}: knockout rules are only available for yes/no and choose-one questions.`);
      if (!question.required) fail(`${label}: a knockout question must be required.`);
      const possible = possibleAnswers({ type, options });
      acceptedAnswers = possible.filter((answer) => question.acceptedAnswers.includes(answer));
      if (!acceptedAnswers.length) fail(`${label}: choose at least one answer that passes.`);
      if (acceptedAnswers.length === possible.length) fail(`${label}: at least one answer must not pass, otherwise the knockout does nothing.`);
    }

    return { type, prompt, required: question.required, options, knockoutAction, acceptedAnswers };
  });
}

function sameQuestions(existing: QuestionData[], next: QuestionData[]) {
  const shape = (questions: QuestionData[]) =>
    JSON.stringify(questions.map((q) => [q.type, q.prompt, q.required, q.options, q.knockoutAction, q.acceptedAnswers]));
  return shape(existing) === shape(next);
}

/**
 * Replaces a job's screening questions. Must run inside the SERIALIZABLE transaction
 * that creates or edits the job, so an application arriving at the same moment cannot
 * slip in between the "no applications yet" check and the rewrite.
 *
 * - `input` undefined: the form did not send questions; nothing changes.
 * - Unchanged questions are accepted as they are, so an employer whose plan has since
 *   lapsed can still edit the rest of the listing.
 * - Once the job has an application the questions are frozen.
 * - Plan limits apply at this moment only: Free allows fewer questions and flag-only knockouts.
 */
export async function saveJobQuestions(
  tx: Prisma.TransactionClient,
  employerId: string,
  jobId: string,
  input: QuestionInput[] | undefined,
  now: Date,
) {
  if (input === undefined) return;
  const next = validateQuestions(input);
  const existing = await tx.jobQuestion.findMany({ where: { jobId }, orderBy: { position: "asc" } });
  if (sameQuestions(existing, next)) return;
  if (await tx.jobApplication.count({ where: { jobId } })) fail(FROZEN_MESSAGE);

  const isGrowth = await hasActivePlan(tx, employerId, "EMPLOYER_GROWTH", now);
  const limit = isGrowth ? GROWTH_QUESTION_LIMIT : FREE_QUESTION_LIMIT;
  if (next.length > limit) {
    fail(
      isGrowth
        ? `A job can have at most ${limit} screening questions.`
        : `The free plan allows ${limit} screening questions per job. Upgrade to Employer Growth for up to ${GROWTH_QUESTION_LIMIT}.`,
    );
  }
  if (!isGrowth && next.some((question) => question.knockoutAction === "REJECT")) {
    fail("Automatic rejection is part of Employer Growth. On the free plan a knockout answer can only flag the application.");
  }

  await tx.jobQuestion.deleteMany({ where: { jobId } });
  if (next.length) {
    await tx.jobQuestion.createMany({ data: next.map((question, position) => ({ ...question, jobId, position })) });
  }
}

/** What the question editor may offer this employer right now. */
export async function getScreeningAllowance(db: Db, employerId: string, now = new Date()) {
  const isGrowth = await hasActivePlan(db, employerId, "EMPLOYER_GROWTH", now);
  return { isGrowth, limit: isGrowth ? GROWTH_QUESTION_LIMIT : FREE_QUESTION_LIMIT, allowAutoReject: isGrowth };
}

type AnswerRow = { questionId: string; text: string | null; choices: string[]; knockoutFailed: boolean };

/**
 * Checks a candidate's answers against the job's current questions and applies the
 * knockout rules. `answers` maps question id to the submitted values.
 */
export function evaluateAnswers(
  questions: (QuestionData & { id: string })[],
  answers: Record<string, string[]>,
): { answers: AnswerRow[]; result: ScreeningResult | null } {
  const known = new Set(questions.map((question) => question.id));
  if (Object.keys(answers).some((id) => !known.has(id))) {
    fail("The questions for this job have changed. Reload the page and answer them again.");
  }

  const rows: AnswerRow[] = [];
  let rejected = false;
  let flagged = false;
  for (const question of questions) {
    // Browsers send CRLF line endings; drop the CR so the limit matches what the field allows.
    const values = (answers[question.id] ?? []).map((value) => value.split(String.fromCharCode(13)).join("").trim()).filter(Boolean);
    if (!values.length) {
      if (question.required) fail(`Please answer the question: "${question.prompt}"`);
      continue;
    }

    let text: string | null = null;
    let choices: string[] = [];
    if (question.type === "SHORT_TEXT" || question.type === "LONG_TEXT") {
      const max = question.type === "SHORT_TEXT" ? QUESTION_RULES.shortAnswerMax : QUESTION_RULES.longAnswerMax;
      text = values[0];
      if (text.length > max) fail(`Your answer to "${question.prompt}" must be ${max.toLocaleString("en")} characters or fewer.`);
    } else {
      const allowed = question.type === "YES_NO" ? YES_NO_ANSWERS : question.options;
      choices = allowed.filter((option) => values.includes(option));
      const single = question.type !== "MULTIPLE_CHOICE";
      if (choices.length !== new Set(values).size || (single && choices.length !== 1)) {
        fail(`Choose ${single ? "one of the options" : "from the options"} for "${question.prompt}".`);
      }
    }

    const knockoutFailed = question.knockoutAction !== "NONE" && !question.acceptedAnswers.includes(choices[0]);
    if (knockoutFailed && question.knockoutAction === "REJECT") rejected = true;
    if (knockoutFailed) flagged = true;
    rows.push({ questionId: question.id, text, choices, knockoutFailed });
  }

  const hasKnockout = questions.some((question) => question.knockoutAction !== "NONE");
  return { answers: rows, result: rejected ? "AUTO_REJECTED" : flagged ? "FLAGGED" : hasKnockout ? "PASSED" : null };
}
