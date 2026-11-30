import { createEditor, type EditorInstance } from "@nemotron/core";
import { $createTextNode, $getRoot, $isElementNode } from "lexical";
import { afterEach, describe, expect, it } from "vitest";
import { applyUpdate, Doc } from "yjs";
import { type CollaborationSession, collaborativeEditorOptions, colorForUser, createCollaboration } from "../src";

const tick = () => new Promise((r) => setTimeout(r, 0));
async function settle() {
  for (let i = 0; i < 5; i++) await tick();
}

/** In-memory network: every update is delivered asynchronously to the other docs, like a real socket. */
function relay(...docs: Doc[]) {
  for (const d of docs) {
    d.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin === "relay") return;
      setTimeout(() => {
        for (const other of docs) if (other !== d) applyUpdate(other, update, "relay");
      }, 0);
    });
  }
}

let cleanup: Array<() => void> = [];
afterEach(() => {
  for (const c of cleanup) c();
  cleanup = [];
});

function peer(doc: Doc, name: string, bootstrap: boolean): { editor: EditorInstance; session: CollaborationSession } {
  const session = createCollaboration({
    id: "doc-1",
    doc,
    user: { name, color: colorForUser(name) },
    persistence: false,
    bootstrap,
  });
  const editor = createEditor({ ...collaborativeEditorOptions, plugins: [session.plugin] });
  cleanup.push(() => {
    editor.destroy();
    session.destroy();
  });
  return { editor, session };
}

function appendText(editor: EditorInstance, text: string) {
  editor.lexical.update(
    () => {
      const p = $getRoot().getLastChild();
      if ($isElementNode(p)) p.append($createTextNode(text));
    },
    { discrete: true },
  );
}

describe("collaboration", () => {
  it("works fully offline with a single client", async () => {
    const { editor, session } = peer(new Doc(), "Ada", true);
    await settle();
    expect(session.status()).toBe("offline");
    appendText(editor, "offline works");
    expect(editor.export("text")).toBe("offline works");
  });

  it("syncs edits between two clients", async () => {
    const a = new Doc();
    const b = new Doc();
    relay(a, b);
    const A = peer(a, "Ada", true);
    const B = peer(b, "Bob", false);
    await settle();
    appendText(A.editor, "Hello from A");
    await settle();
    expect(B.editor.export("text")).toBe("Hello from A");
    appendText(B.editor, " + B");
    await settle();
    expect(A.editor.export("text")).toBe("Hello from A + B");
  });

  it("converges after concurrent edits", async () => {
    const a = new Doc();
    const b = new Doc();
    relay(a, b);
    const A = peer(a, "Ada", true);
    const B = peer(b, "Bob", false);
    await settle();
    appendText(A.editor, "x");
    appendText(B.editor, "y");
    await settle();
    expect(A.editor.export("text")).toBe(B.editor.export("text"));
    expect(A.editor.export("text").split("").sort().join("")).toBe("xy");
  });

  it("uses the Yjs undo manager", async () => {
    const { editor } = peer(new Doc(), "Ada", true);
    await settle();
    appendText(editor, "typed");
    await settle();
    expect(editor.export("text")).toBe("typed");
    editor.exec("history.undo");
    await settle();
    expect(editor.export("text")).toBe("");
  });

  it("exposes local presence", async () => {
    const { session } = peer(new Doc(), "Ada", true);
    await settle();
    const peers = session.peers();
    expect(peers).toHaveLength(1);
    expect(peers[0]).toMatchObject({ name: "Ada", isLocal: true });
  });

  it("saves and restores versions", async () => {
    const { editor, session } = peer(new Doc(), "Ada", true);
    await settle();
    appendText(editor, "v1");
    const v1 = await session.saveVersion("first");
    appendText(editor, " then v2");
    expect(editor.export("text")).toBe("v1 then v2");
    expect((await session.listVersions()).map((v) => v.label)).toEqual(["first"]);
    expect(await session.restoreVersion(v1.id)).toBe(true);
    await settle();
    expect(editor.export("text")).toBe("v1");
  });
});
