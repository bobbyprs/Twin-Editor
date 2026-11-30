import { describe, expect, it } from "vitest";
import {
  DuplicateRegistrationError,
  detectSlashQuery,
  formatShortcut,
  matchShortcut,
  matchSlashCommands,
  parseDocument,
  parseShortcut,
  Registry,
  type SlashCommand,
  sortPlugins,
  ThemeEngine,
} from "../src";

const cmd = (id: string, title: string, triggers: string[], keywords?: string[]): SlashCommand => ({
  id,
  title,
  triggers,
  ...(keywords ? { keywords } : {}),
  run: () => {},
});

describe("slash matching", () => {
  const commands = [
    cmd("h1", "Heading 1", ["heading", "h1"]),
    cmd("h2", "Heading 2", ["h2"]),
    cmd("table", "Table", ["table"]),
    cmd("todo", "Checklist", ["todo", "check"], ["task"]),
    cmd("mermaid", "Mermaid diagram", ["mermaid"], ["flowchart"]),
  ];

  it("ranks exact trigger first", () => {
    expect(matchSlashCommands(commands, "h2")[0]!.command.id).toBe("h2");
    expect(matchSlashCommands(commands, "table")[0]!.command.id).toBe("table");
  });

  it("matches by prefix, keyword and fuzzy", () => {
    expect(matchSlashCommands(commands, "head")[0]!.command.id).toBe("h1");
    expect(matchSlashCommands(commands, "flow")[0]!.command.id).toBe("mermaid");
    expect(matchSlashCommands(commands, "task")[0]!.command.id).toBe("todo");
    expect(matchSlashCommands(commands, "mrmd")[0]!.command.id).toBe("mermaid");
  });

  it("keeps groups contiguous, ordered by best match", () => {
    const grouped = [
      { ...cmd("a", "Alpha", ["alpha"]), group: "G1" },
      { ...cmd("b", "Beta", ["beta"]), group: "G2" },
      { ...cmd("c", "Charlie", ["charlie"]), group: "G1" },
    ];
    expect(matchSlashCommands(grouped, "").map((m) => m.command.id)).toEqual(["a", "c", "b"]);
    expect(matchSlashCommands(grouped, "beta")[0]!.command.id).toBe("b");
  });

  it("returns everything for an empty query and nothing for garbage", () => {
    expect(matchSlashCommands(commands, "")).toHaveLength(5);
    expect(matchSlashCommands(commands, "zzzzqqq")).toHaveLength(0);
  });

  it("detects slash queries only at word boundaries", () => {
    expect(detectSlashQuery("/")).toBe("");
    expect(detectSlashQuery("hello /tab")).toBe("tab");
    expect(detectSlashQuery("a/b")).toBeNull();
    expect(detectSlashQuery("https://x.com/path")).toBeNull();
    expect(detectSlashQuery("/two words")).toBeNull();
  });
});

describe("keymap", () => {
  const ev = (init: KeyboardEventInit) => new KeyboardEvent("keydown", init);

  it("parses and matches Mod across platforms", () => {
    const s = parseShortcut("Mod-Shift-7");
    expect(matchShortcut(s, ev({ key: "&", code: "Digit7", ctrlKey: true, shiftKey: true }), false)).toBe(true);
    expect(matchShortcut(s, ev({ key: "&", code: "Digit7", metaKey: true, shiftKey: true }), true)).toBe(true);
    expect(matchShortcut(s, ev({ key: "7", code: "Digit7", ctrlKey: true }), false)).toBe(false);
  });

  it("handles keys containing dashes", () => {
    expect(parseShortcut("Mod--").key).toBe("-");
  });

  it("formats shortcuts per platform", () => {
    expect(formatShortcut("Mod-Shift-x", true)).toBe("⇧⌘X");
    expect(formatShortcut("Mod-Shift-x", false)).toBe("Ctrl+Shift+X");
  });

  it("rejects unknown modifiers", () => {
    expect(() => parseShortcut("Hyper-x")).toThrow(/Unknown modifier/);
  });
});

describe("registry", () => {
  it("rejects duplicates and disposes cleanly", () => {
    const r = new Registry<{ id: string }>("Thing", (t) => t.id);
    const dispose = r.register({ id: "a" });
    expect(() => r.register({ id: "a" })).toThrow(DuplicateRegistrationError);
    dispose();
    expect(r.has("a")).toBe(false);
    r.register({ id: "a" });
  });

  it("notifies subscribers and caches ordered values", () => {
    const r = new Registry<{ id: string; order: number }>(
      "X",
      (t) => t.id,
      (a, b) => a.order - b.order,
    );
    let calls = 0;
    r.subscribe(() => calls++);
    r.register({ id: "b", order: 2 });
    r.register({ id: "a", order: 1 });
    expect(r.values().map((v) => v.id)).toEqual(["a", "b"]);
    expect(r.values()).toBe(r.values());
    expect(calls).toBe(2);
  });
});

describe("sortPlugins", () => {
  it("orders by dependencies", () => {
    const sorted = sortPlugins([{ name: "c", dependencies: ["b"] }, { name: "a" }, { name: "b", dependencies: ["a"] }]);
    expect(sorted.map((p) => p.name)).toEqual(["a", "b", "c"]);
  });

  it("reports cycles and missing deps", () => {
    expect(() =>
      sortPlugins([
        { name: "a", dependencies: ["b"] },
        { name: "b", dependencies: ["a"] },
      ]),
    ).toThrow(/cycle/);
    expect(() => sortPlugins([{ name: "a", dependencies: ["x"] }])).toThrow(/requires "x"/);
  });
});

describe("ThemeEngine", () => {
  it("resolves inheritance chains", () => {
    const t = new ThemeEngine();
    t.register({ name: "brand", colorScheme: "dark", extends: "dark", tokens: { accent: "hotpink" } });
    const tokens = t.resolve("brand");
    expect(tokens.accent).toBe("hotpink");
    expect(tokens.bg).toBe("#0d1117"); // from dark
    expect(tokens["font-mono"]).toContain("monospace"); // from light
  });

  it("applies tokens as CSS variables and switches at runtime", () => {
    const t = new ThemeEngine();
    const el = document.createElement("div");
    t.set("light");
    t.attach(el);
    expect(el.style.getPropertyValue("--ed-bg")).toBe("#ffffff");
    t.set("dark");
    expect(el.style.getPropertyValue("--ed-bg")).toBe("#0d1117");
    expect(el.dataset.edTheme).toBe("dark");
  });

  it("detects cycles", () => {
    const t = new ThemeEngine([]);
    t.register({ name: "a", colorScheme: "light", extends: "b", tokens: {} });
    t.register({ name: "b", colorScheme: "light", extends: "a", tokens: {} });
    expect(() => t.resolve("a")).toThrow(/cycle/);
  });
});

describe("document envelope", () => {
  it("wraps bare Lexical state and rejects newer schemas", () => {
    const doc = parseDocument({ root: { type: "root", children: [] } });
    expect(doc.format).toBe("editor-document");
    expect(() => parseDocument({ format: "editor-document", schemaVersion: 999, content: { root: {} } })).toThrow(/newer/);
  });
});
