import type { CalloutVariant } from "../blocks/callout-node";
import type { KeyboardShortcut, SlashCommand } from "../types";

const exec =
  (command: string, args?: unknown): SlashCommand["run"] =>
  (editor) => {
    editor.exec(command, args);
  };

const callout = (variant: CalloutVariant, title: string, triggers: string[], description: string): SlashCommand => ({
  id: `callout.${variant}`,
  title,
  description,
  group: "Callouts",
  icon: variant,
  triggers,
  keywords: ["callout", "admonition", "box"],
  run: exec("block.callout", variant),
});

export function createDefaultSlashCommands(): SlashCommand[] {
  const headings: SlashCommand[] = [1, 2, 3, 4, 5, 6].map((level) => ({
    id: `heading.${level}`,
    title: `Heading ${level}`,
    description: level === 1 ? "Large section heading" : `Level ${level} heading`,
    group: "Basic blocks",
    icon: `h${level}`,
    triggers: level === 1 ? ["heading", "h1"] : [`h${level}`, `heading${level}`],
    keywords: ["title", "header"],
    run: exec("block.heading", level),
  }));

  return [
    {
      id: "text",
      title: "Text",
      description: "Plain paragraph",
      group: "Basic blocks",
      icon: "text",
      triggers: ["text", "paragraph", "p"],
      run: exec("block.paragraph"),
    },
    ...headings,
    {
      id: "list.bullet",
      title: "Bulleted list",
      group: "Basic blocks",
      icon: "list",
      triggers: ["bullet", "ul", "list"],
      run: exec("list.bullet"),
    },
    {
      id: "list.number",
      title: "Numbered list",
      group: "Basic blocks",
      icon: "list-ordered",
      triggers: ["numbered", "ol", "number"],
      run: exec("list.number"),
    },
    {
      id: "list.check",
      title: "Checklist",
      group: "Basic blocks",
      icon: "checklist",
      triggers: ["todo", "checklist", "check", "task"],
      run: exec("list.check"),
    },
    {
      id: "quote",
      title: "Quote",
      group: "Basic blocks",
      icon: "quote",
      triggers: ["quote", "blockquote"],
      run: exec("block.quote"),
    },
    {
      id: "code",
      title: "Code block",
      description: "Monospaced code with syntax highlighting",
      group: "Basic blocks",
      icon: "code",
      triggers: ["code", "pre", "snippet"],
      run: exec("block.code"),
    },
    {
      id: "table",
      title: "Table",
      description: "3 × 3 table with header row",
      group: "Basic blocks",
      icon: "table",
      triggers: ["table", "grid"],
      run: exec("table.insert", { rows: 3, columns: 3 }),
    },
    {
      id: "divider",
      title: "Divider",
      group: "Basic blocks",
      icon: "divider",
      triggers: ["divider", "hr", "line"],
      run: exec("insert.divider"),
    },
    callout("info", "Information box", ["info", "information"], "Highlight helpful context"),
    callout("note", "Note", ["note", "callout"], "A neutral side note"),
    callout("tip", "Tip", ["tip", "hint"], "A helpful suggestion"),
    callout("success", "Success", ["success", "done"], "Positive outcome"),
    callout("warning", "Warning", ["warning", "caution"], "Something to be careful about"),
    callout("alert", "Alert", ["alert", "danger", "error"], "Critical information"),
  ];
}

export function createDefaultShortcuts(): KeyboardShortcut[] {
  // Mod-b / Mod-i / Mod-u / Mod-z are handled natively by Lexical rich text.
  const s: KeyboardShortcut[] = [
    { keys: "Mod-Shift-x", command: "format.strikethrough" },
    { keys: "Mod-e", command: "format.code" },
    { keys: "Mod-.", command: "format.superscript" },
    { keys: "Mod-,", command: "format.subscript" },
    { keys: "Mod-\\", command: "format.clear" },
    { keys: "Mod-Alt-0", command: "block.paragraph" },
    { keys: "Mod-Shift-7", command: "list.number" },
    { keys: "Mod-Shift-8", command: "list.bullet" },
    { keys: "Mod-Shift-9", command: "list.check" },
    { keys: "Mod-Shift-b", command: "block.quote" },
    { keys: "Mod-Alt-c", command: "block.code" },
    { keys: "Mod-Shift-l", command: "paragraph.align", args: "left" },
    { keys: "Mod-Shift-e", command: "paragraph.align", args: "center" },
    { keys: "Mod-Shift-r", command: "paragraph.align", args: "right" },
    { keys: "Mod-Shift-j", command: "paragraph.align", args: "justify" },
    { keys: "Alt-Shift-ArrowUp", command: "block.moveUp" },
    { keys: "Alt-Shift-ArrowDown", command: "block.moveDown" },
  ];
  for (let level = 1; level <= 6; level++) s.push({ keys: `Mod-Alt-${level}`, command: "block.heading", args: level });
  return s.map((x) => ({ id: `${x.command}:${x.keys}`, ...x }));
}
