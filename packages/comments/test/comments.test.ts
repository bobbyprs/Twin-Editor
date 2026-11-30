import { createEditor, type EditorInstance } from "@nemotron/core";
import { $createRangeSelection, $getRoot, $isTextNode, $setSelection } from "lexical";
import { afterEach, describe, expect, it } from "vitest";
import { Doc } from "yjs";
import { createComments, yjsCommentStore } from "../src";

let editor: EditorInstance;
afterEach(() => editor?.destroy());

const user = { id: "u1", name: "Ada" };

/** Select characters [start, end) of the first text node. */
function select(e: EditorInstance, start: number, end: number) {
  e.lexical.update(
    () => {
      const text = $getRoot().getFirstDescendant();
      if (!$isTextNode(text)) throw new Error("no text");
      const sel = $createRangeSelection();
      sel.anchor.set(text.getKey(), start, "text");
      sel.focus.set(text.getKey(), end, "text");
      $setSelection(sel);
    },
    { discrete: true },
  );
}

function setup(text: string) {
  const comments = createComments({ user });
  editor = createEditor({ plugins: [comments.plugin], initialContent: text, initialFormat: "text" });
  return comments;
}

describe("comments", () => {
  it("anchors a thread to the selection with a mark", () => {
    const c = setup("The quick brown fox");
    select(editor, 4, 9);
    const id = c.addThread("Is 'quick' right?")!;
    expect(id).toBeTruthy();
    const [thread] = c.threads();
    expect(thread).toMatchObject({ id, quote: "quick", resolved: false, anchored: true });
    expect(thread!.comments[0]!.body).toBe("Is 'quick' right?");
    // Anchors persist in the document JSON; Lexical keeps them out of exported/copied HTML by design.
    expect(JSON.stringify(editor.getDocument())).toContain('"type":"mark"');
    expect(editor.export("html")).not.toContain("<mark");
  });

  it("refuses to comment on an empty selection", () => {
    const c = setup("text");
    editor.lexical.update(() => $getRoot().selectEnd(), { discrete: true });
    expect(c.addThread("x")).toBeNull();
  });

  it("replies, resolves and removes threads (unwrapping marks)", () => {
    const c = setup("hello world");
    select(editor, 0, 5);
    const id = c.addThread("first")!;
    c.reply(id, "second");
    expect(c.threads()[0]!.comments.map((x) => x.body)).toEqual(["first", "second"]);
    c.resolve(id);
    expect(c.threads()[0]!.resolved).toBe(true);
    c.remove(id);
    expect(c.threads()).toHaveLength(0);
    expect(JSON.stringify(editor.getDocument())).not.toContain('"type":"mark"');
    expect(editor.export("text")).toBe("hello world");
  });

  it("marks threads detached when their text is deleted", async () => {
    const c = setup("delete me");
    select(editor, 0, 6);
    c.addThread("note");
    editor.import("something else", "text");
    await Promise.resolve();
    expect(c.threads()[0]!.anchored).toBe(false);
  });

  it("accepts suggestions by replacing the anchored text", () => {
    const c = setup("The quick brown fox");
    select(editor, 4, 9);
    const id = c.propose("slow", "Tone it down")!;
    expect(c.accept(id)).toBe(true);
    expect(editor.export("text")).toBe("The slow brown fox");
    expect(c.threads()[0]!.suggestion!.status).toBe("accepted");
  });

  it("rejects suggestions, keeping the original text", () => {
    const c = setup("The quick brown fox");
    select(editor, 4, 9);
    const id = c.propose("slow")!;
    c.reject(id);
    expect(editor.export("text")).toBe("The quick brown fox");
    expect(c.threads()[0]!.suggestion!.status).toBe("rejected");
  });

  it("stores threads in Yjs for real-time sharing", () => {
    const doc = new Doc();
    const c = createComments({ user, store: yjsCommentStore(doc) });
    editor = createEditor({ plugins: [c.plugin], initialContent: "shared", initialFormat: "text" });
    select(editor, 0, 6);
    const id = c.addThread("synced")!;
    expect((doc.getMap("comments").get(id) as { comments: unknown[] }).comments).toHaveLength(1);
  });
});
