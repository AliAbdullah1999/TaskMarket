"use client";

import { useRef, useState } from "react";
import { inputClass, labelClass } from "@/components/ui";
import {
  QUESTION_RULES,
  QUESTION_TYPES,
  type QuestionInput,
  hasOptions,
  possibleAnswers,
  questionTypeLabels,
  supportsKnockout,
} from "@/lib/screening-rules";

/** A question being edited. Options are kept as typed (one per line) until the form is sent. */
type Draft = Omit<QuestionInput, "options"> & { key: number; optionsText: string };

const NEW_LINE = String.fromCharCode(10);
const smallButton =
  "inline-flex min-h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40";

function optionsOf(draft: Draft) {
  return draft.optionsText.split(NEW_LINE).map((option) => option.trim()).filter(Boolean);
}

function toInput(draft: Draft): QuestionInput {
  const options = hasOptions(draft.type) ? optionsOf(draft) : [];
  const knockout = supportsKnockout(draft.type) && draft.knockoutAction !== "NONE";
  return {
    type: draft.type,
    prompt: draft.prompt,
    required: knockout ? true : draft.required,
    options,
    knockoutAction: knockout ? draft.knockoutAction : "NONE",
    acceptedAnswers: knockout ? possibleAnswers({ type: draft.type, options }).filter((answer) => draft.acceptedAnswers.includes(answer)) : [],
  };
}

/**
 * The screening-question section of the job form. It keeps the questions in state and
 * posts them as one JSON field named `questions`; lib/services/screening.ts validates
 * everything again on the server, including the plan limits shown here.
 */
export function QuestionEditor({
  initial,
  limit,
  allowAutoReject,
}: {
  initial: QuestionInput[];
  limit: number;
  allowAutoReject: boolean;
}) {
  const nextKey = useRef(initial.length);
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    initial.map((question, key) => ({ ...question, key, optionsText: question.options.join(NEW_LINE) })),
  );

  function update(key: number, changes: Partial<Draft>) {
    setDrafts((current) => current.map((draft) => (draft.key === key ? { ...draft, ...changes } : draft)));
  }

  function move(index: number, by: number) {
    setDrafts((current) => {
      const target = index + by;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function add() {
    const key = nextKey.current;
    nextKey.current += 1;
    setDrafts((current) => [
      ...current,
      { key, type: "SHORT_TEXT", prompt: "", required: true, optionsText: "", knockoutAction: "NONE", acceptedAnswers: [] },
    ]);
  }

  return (
    <fieldset className="rounded-xl border border-line p-4 sm:p-5">
      <legend className="px-1 text-sm font-semibold text-slate-900">Screening questions</legend>
      <p className="text-xs leading-5 text-slate-500">
        Optional. Candidates answer these when they apply, and you see the answers with each application. Up to {limit} questions on your plan
        {allowAutoReject ? "." : "; knockout answers are flagged for you. Employer Growth adds more questions and automatic rejection."}{" "}
        Questions cannot be changed after the first application arrives, and must not ask about protected characteristics such as religion, gender or marital status.
      </p>
      <input type="hidden" name="questions" value={JSON.stringify(drafts.map(toInput))} />

      <ol className="mt-4 space-y-4">
        {drafts.map((draft, index) => {
          const knockoutCapable = supportsKnockout(draft.type);
          const knockout = knockoutCapable && draft.knockoutAction !== "NONE";
          const answers = knockoutCapable ? possibleAnswers({ type: draft.type, options: optionsOf(draft) }) : [];
          return (
            <li key={draft.key} className="rounded-lg border border-line bg-surface-muted p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">Question {index + 1}</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={smallButton} disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Move question ${index + 1} up`}>↑</button>
                  <button type="button" className={smallButton} disabled={index === drafts.length - 1} onClick={() => move(index, 1)} aria-label={`Move question ${index + 1} down`}>↓</button>
                  <button type="button" className={`${smallButton} text-rose-700`} onClick={() => setDrafts((current) => current.filter((item) => item.key !== draft.key))}>
                    Remove<span className="sr-only"> question {index + 1}</span>
                  </button>
                </div>
              </div>

              <div className="mt-3 grid gap-4 sm:grid-cols-[minmax(0,1fr)_200px]">
                <label className="block">
                  <span className={labelClass}>Question</span>
                  <input
                    value={draft.prompt}
                    onChange={(event) => update(draft.key, { prompt: event.target.value })}
                    // Enter would otherwise publish the whole job form.
                    onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
                    required
                    minLength={QUESTION_RULES.promptMin}
                    maxLength={QUESTION_RULES.promptMax}
                    placeholder="e.g. Are you able to work on-site in Lahore?"
                    className={inputClass}
                  />
                </label>
                <label className="block">
                  <span className={labelClass}>Answer type</span>
                  <select
                    value={draft.type}
                    onChange={(event) => update(draft.key, { type: event.target.value, knockoutAction: "NONE", acceptedAnswers: [] })}
                    className={inputClass}
                  >
                    {QUESTION_TYPES.map((type) => <option key={type} value={type}>{questionTypeLabels[type]}</option>)}
                  </select>
                </label>
              </div>

              {hasOptions(draft.type) ? (
                <label className="mt-4 block">
                  <span className={labelClass}>Options</span>
                  <textarea
                    value={draft.optionsText}
                    onChange={(event) => update(draft.key, { optionsText: event.target.value })}
                    rows={4}
                    required
                    placeholder="One option per line"
                    className={inputClass}
                  />
                  <span className="mt-1.5 block text-xs leading-5 text-slate-500">
                    One per line, {QUESTION_RULES.optionsMin}–{QUESTION_RULES.optionsMax} options.
                  </span>
                </label>
              ) : null}

              <label className="mt-4 flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={knockout || draft.required}
                  disabled={knockout}
                  onChange={(event) => update(draft.key, { required: event.target.checked })}
                  className="accent-emerald-600"
                />
                Candidates must answer this question
              </label>

              {knockoutCapable ? (
                <div className="mt-4 border-t border-line pt-4">
                  <label className="block">
                    <span className={labelClass}>Knockout rule</span>
                    <select
                      value={draft.knockoutAction}
                      onChange={(event) => update(draft.key, { knockoutAction: event.target.value })}
                      className={inputClass}
                    >
                      <option value="NONE">None: every answer is fine</option>
                      <option value="FLAG">Flag the application for my attention</option>
                      <option value="REJECT" disabled={!allowAutoReject && draft.knockoutAction !== "REJECT"}>
                        Reject the application automatically{allowAutoReject ? "" : " (Employer Growth)"}
                      </option>
                    </select>
                  </label>
                  {knockout ? (
                    <div className="mt-3">
                      <p className={labelClass}>Answers that pass</p>
                      {answers.length ? (
                        <div className="flex flex-wrap gap-x-5 gap-y-2">
                          {answers.map((answer) => (
                            <label key={answer} className="flex items-center gap-2 text-sm text-slate-700">
                              <input
                                type="checkbox"
                                checked={draft.acceptedAnswers.includes(answer)}
                                onChange={(event) =>
                                  update(draft.key, {
                                    acceptedAnswers: event.target.checked
                                      ? [...draft.acceptedAnswers, answer]
                                      : draft.acceptedAnswers.filter((item) => item !== answer),
                                  })
                                }
                                className="accent-emerald-600"
                              />
                              {answer}
                            </label>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500">Add the options first.</p>
                      )}
                      <p className="mt-2 text-xs leading-5 text-slate-500">
                        Any other answer {draft.knockoutAction === "REJECT"
                          ? "rejects the application as soon as it is submitted. You can still reconsider it from the applicant list."
                          : "marks the application as flagged. Nothing else changes."}{" "}
                        Candidates never see this rule.
                      </p>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" className={smallButton} disabled={drafts.length >= limit} onClick={add}>+ Add a question</button>
        <span className="text-xs text-slate-500">{drafts.length} of {limit} used</span>
      </div>
    </fieldset>
  );
}
