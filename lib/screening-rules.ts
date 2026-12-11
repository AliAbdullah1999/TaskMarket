/**
 * Screening-question rules shared by the server (lib/services/screening.ts) and the
 * question editor in the browser. Nothing here touches the database.
 */
export const QUESTION_TYPES = ["SHORT_TEXT", "LONG_TEXT", "YES_NO", "SINGLE_CHOICE", "MULTIPLE_CHOICE"] as const;
export type QuestionTypeName = (typeof QUESTION_TYPES)[number];

export const KNOCKOUT_ACTIONS = ["NONE", "FLAG", "REJECT"] as const;
export type KnockoutActionName = (typeof KNOCKOUT_ACTIONS)[number];

export const questionTypeLabels: Record<string, string> = {
  SHORT_TEXT: "Short answer",
  LONG_TEXT: "Long answer",
  YES_NO: "Yes / No",
  SINGLE_CHOICE: "Choose one",
  MULTIPLE_CHOICE: "Choose any",
};

export const YES_NO_ANSWERS = ["Yes", "No"];

export const QUESTION_RULES = {
  promptMin: 5,
  promptMax: 300,
  optionsMin: 2,
  optionsMax: 10,
  optionMax: 100,
  shortAnswerMax: 300,
  longAnswerMax: 2000,
} as const;

/** Apply-form fields are named `answer.<questionId>`. */
export const ANSWER_FIELD_PREFIX = "answer.";

/** What the job form sends for one question. Validated by `validateQuestions`. */
export type QuestionInput = {
  type: string;
  prompt: string;
  required: boolean;
  options: string[];
  knockoutAction: string;
  acceptedAnswers: string[];
};

export function hasOptions(type: string) {
  return type === "SINGLE_CHOICE" || type === "MULTIPLE_CHOICE";
}

/** A knockout needs exactly one answer to compare, so only these types can have one. */
export function supportsKnockout(type: string) {
  return type === "YES_NO" || type === "SINGLE_CHOICE";
}

/** The answers a candidate can give to a knockout-capable question. */
export function possibleAnswers(question: { type: string; options: string[] }) {
  return question.type === "YES_NO" ? YES_NO_ANSWERS : question.options;
}

/** One line of text for an answer, whatever the question type. */
export function answerText(answer: { text: string | null; choices: string[] }) {
  return answer.text ?? answer.choices.join(", ");
}
