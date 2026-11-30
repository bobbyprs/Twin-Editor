import type { AIMessage } from "./types";

export type AIActionMode = "replace" | "insertBelow";

export interface AIAction {
  id: string;
  title: string;
  description?: string;
  /** Slash triggers (without "/"). */
  triggers?: string[];
  /** Replace the target text, or insert the answer below it. */
  mode: AIActionMode;
  temperature?: number;
  messages(text: string, args: { language?: string; instruction?: string }): AIMessage[];
}

export const SYSTEM_PROMPT = [
  "You are a writing assistant embedded in a rich text editor.",
  "Return ONLY the resulting text: no preamble, no explanations, no surrounding quotes.",
  "Preserve the author's meaning, voice and language unless asked otherwise.",
  "Use plain text with blank lines between paragraphs.",
].join(" ");

const task =
  (instruction: string) =>
  (text: string): AIMessage[] => [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: `${instruction}\n\n<text>\n${text}\n</text>` },
  ];

export const BUILTIN_ACTIONS: AIAction[] = [
  {
    id: "rewrite",
    title: "Rewrite",
    description: "Rephrase with the same meaning",
    triggers: ["rewrite"],
    mode: "replace",
    temperature: 0.7,
    messages: task("Rewrite the text with the same meaning and length, using different wording."),
  },
  {
    id: "improve",
    title: "Improve writing",
    description: "Clearer, more concise, better flow",
    triggers: ["improve"],
    mode: "replace",
    temperature: 0.4,
    messages: task("Improve the writing: clarity, concision and flow. Keep the meaning and tone."),
  },
  {
    id: "fixgrammar",
    title: "Fix spelling & grammar",
    triggers: ["fixgrammar", "grammar", "spellcheck"],
    mode: "replace",
    temperature: 0,
    messages: task("Fix spelling, grammar and punctuation. Change nothing else."),
  },
  {
    id: "shorten",
    title: "Make shorter",
    triggers: ["shorten", "shorter"],
    mode: "replace",
    temperature: 0.3,
    messages: task("Make the text about half as long while keeping the key points."),
  },
  {
    id: "expand",
    title: "Make longer",
    triggers: ["expand", "longer"],
    mode: "replace",
    temperature: 0.7,
    messages: task("Expand the text with relevant detail and examples, about twice as long."),
  },
  {
    id: "summarize",
    title: "Summarize",
    description: "Insert a summary below",
    triggers: ["summarize", "summary", "tldr"],
    mode: "insertBelow",
    temperature: 0.2,
    messages: task("Summarize the text in 1–3 sentences."),
  },
  {
    id: "explain",
    title: "Explain",
    description: "Insert a plain-language explanation below",
    triggers: ["explain"],
    mode: "insertBelow",
    temperature: 0.3,
    messages: task("Explain the text in simple terms for a non-expert reader."),
  },
  {
    id: "translate",
    title: "Translate",
    triggers: ["translate"],
    mode: "replace",
    temperature: 0.1,
    messages: (text, { language = "English" }) =>
      task(`Translate the text into ${language}. Keep formatting, names and code unchanged.`)(text),
  },
];
