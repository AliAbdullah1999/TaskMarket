import { Badge, inputClass, labelClass } from "@/components/ui";
import { ANSWER_FIELD_PREFIX, QUESTION_RULES, YES_NO_ANSWERS, answerText, questionTypeLabels } from "@/lib/screening-rules";
import type { CandidateQuestion } from "@/lib/services/screening";

const choiceClass = "flex items-start gap-2.5 text-sm leading-6 text-slate-700";

/**
 * The screening questions inside the apply form. Each field is named `answer.<questionId>`.
 * It receives only what a candidate may know: the knockout rules are never passed in.
 */
export function ScreeningFields({ questions, defaults = {} }: { questions: CandidateQuestion[]; defaults?: Record<string, string[]> }) {
  return (
    <>
      {questions.map((question) => {
        const name = `${ANSWER_FIELD_PREFIX}${question.id}`;
        const label = question.required ? question.prompt : `${question.prompt} (optional)`;
        const previous = defaults[question.id] ?? [];
        if (question.type === "SHORT_TEXT" || question.type === "LONG_TEXT") {
          return (
            <label key={question.id} className="block">
              <span className={labelClass}>{label}</span>
              {question.type === "SHORT_TEXT" ? (
                <input name={name} required={question.required} maxLength={QUESTION_RULES.shortAnswerMax} defaultValue={previous[0]} className={inputClass} />
              ) : (
                <textarea name={name} required={question.required} maxLength={QUESTION_RULES.longAnswerMax} rows={4} defaultValue={previous[0]} className={inputClass} />
              )}
            </label>
          );
        }
        const multiple = question.type === "MULTIPLE_CHOICE";
        const options = question.type === "YES_NO" ? YES_NO_ANSWERS : question.options;
        return (
          <fieldset key={question.id}>
            <legend className={labelClass}>{label}</legend>
            {multiple ? <p className="mb-1.5 text-xs text-slate-500">Choose all that apply.</p> : null}
            <div className="space-y-1.5">
              {options.map((option) => (
                <label key={option} className={choiceClass}>
                  <input
                    type={multiple ? "checkbox" : "radio"}
                    name={name}
                    value={option}
                    defaultChecked={previous.includes(option)}
                    // A required checkbox group cannot be expressed in HTML; the server checks it.
                    required={!multiple && question.required}
                    className="mt-1.5 accent-emerald-600"
                  />
                  <span>{option}</span>
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
    </>
  );
}

type AnswerView = { text: string | null; choices: string[]; knockoutFailed?: boolean; question: { prompt: string } };

/** A candidate's answers. `knockoutFailed` is only selected, and so only shown, for the employer. */
export function AnswerList({ answers }: { answers: AnswerView[] }) {
  return (
    <dl className="space-y-3">
      {answers.map((answer, index) => (
        <div key={index}>
          <dt className="text-xs font-semibold text-slate-500">{answer.question.prompt}</dt>
          <dd className="mt-0.5 whitespace-pre-line break-words leading-6 text-slate-800">
            {answerText(answer)}
            {answer.knockoutFailed ? <span className="ml-2 align-middle"><Badge tone="amber">Knockout answer</Badge></span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

type QuestionView = {
  type: string;
  prompt: string;
  required: boolean;
  options: string[];
  knockoutAction: string;
  acceptedAnswers: string[];
};

/** Read-only list of a job's questions with their knockout rules, for the employer and administrators. */
export function QuestionSummary({ questions }: { questions: QuestionView[] }) {
  return (
    <ol className="space-y-3">
      {questions.map((question, index) => (
        <li key={index} className="rounded-lg border border-line bg-surface-muted p-3 text-sm leading-6 text-slate-700">
          <p className="font-semibold text-slate-900">{index + 1}. {question.prompt}</p>
          <p className="text-xs text-slate-500">
            {questionTypeLabels[question.type] ?? question.type} · {question.required ? "Required" : "Optional"}
            {question.options.length ? ` · Options: ${question.options.join(", ")}` : ""}
          </p>
          {question.knockoutAction !== "NONE" ? (
            <p className="mt-1 text-xs text-slate-700">
              <span className="font-semibold">{question.knockoutAction === "REJECT" ? "Rejects automatically" : "Flags the application"}</span>
              {` unless the answer is: ${question.acceptedAnswers.join(" or ")}`}
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
