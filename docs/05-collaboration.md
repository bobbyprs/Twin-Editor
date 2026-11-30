# 05 · Collaboration

## Architecture

```mermaid
flowchart LR
  subgraph Client["Each client (works alone)"]
    LX["Lexical EditorState"] <-->|"@lexical/yjs binding"| YD["Y.Doc (CRDT)"]
    YD <--> IDB[("IndexedDB<br/>y-indexeddb")]
    YD --- AW["Awareness<br/>presence · cursors"]
    YD --- CM["Y.Map 'comments'"]
    UM["Y.UndoManager"] --- YD
  end
  YD <-->|"Provider (optional)"| T{{"Transport"}}
  T --- WS["y-websocket / Hocuspocus<br/>(self-hosted)"]
  T --- BC["BroadcastChannel<br/>(same device, no server)"]
  T --- RTC["y-webrtc / custom"]
```

- **Offline-first.** With no provider, `LocalProvider` supplies awareness and the doc persists to IndexedDB. Edits made offline merge automatically on reconnect, because that is what CRDTs are for.
- **Transport-agnostic.** Anything implementing Lexical's `Provider` interface works: y-websocket, Hocuspocus, y-webrtc, Liveblocks-compatible adapters, your own.
- **The CRDT is the source of truth.** On attach, the local seed paragraph is cleared so it never syncs as a duplicate. Exactly one client bootstraps an empty document.
- **Yjs owns undo/redo.** Use `collaborativeEditorOptions` (it disables local history). The plugin also intercepts `UNDO/REDO` at a higher priority. Each user undoes only their own changes.

## API

```ts
import { createCollaboration, collaborativeEditorOptions, colorForUser } from "@nemotron/collaboration";
import { WebsocketProvider } from "y-websocket";

const session = createCollaboration({
  id: "doc-42",
  user: { name: "Ada", color: colorForUser("ada"), data: { avatar: "/a.png" } },
  provider: (doc, id) => new WebsocketProvider("wss://collab.example.com", id, doc, { connect: false }),
  // persistence: true (default in browsers), versions: indexedDBVersionStore()
});
const editor = createEditor({ ...collaborativeEditorOptions, plugins: [session.plugin] });
session.connect();

session.peers(); // [{ clientId, name, color, focusing, isLocal, data }]
session.onPeers(render);
session.onStatus(render);
await session.saveVersion("Before legal review");
await session.restoreVersion(id); // a normal edit: synced to all peers and undoable
```

| Feature                                                 | Status  | Implementation                                                                                           |
| ------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------- |
| Multi-user editing                                      | ✓       | `@lexical/yjs` binding (`createBinding`, `syncLexicalUpdateToYjs`, `syncYjsChangesToLexical`)            |
| Presence                                                | ✓       | Awareness states through `peers()` / `onPeers()`                                                         |
| User cursors & live selections                          | ✓       | `syncCursorPositions` into an `aria-hidden` overlay positioned over the editor                           |
| Comments                                                | ✓       | `@nemotron/comments` with `yjsCommentStore(doc)`: threads in a `Y.Map`, anchors as marks in the document |
| Suggestions                                             | ✓       | Comment threads carrying a proposed replacement, with `accept()` / `reject()` and a conflict check       |
| Track changes (inline insert/delete marks while typing) | Planned | See the [roadmap](13-roadmap.md), phase 3                                                                |
| Version history                                         | ✓       | Portable `EditorDocument` snapshots in a pluggable `VersionStore` (memory, IndexedDB, your API)          |
| Offline                                                 | ✓       | `LocalProvider` + `y-indexeddb`. `BroadcastChannelProvider` for multi-tab                                |

## Why versions are snapshots and not Yjs snapshots

`Y.snapshot` requires `gc: false` (unbounded tombstones) and is only readable through Yjs. Envelope snapshots are compact, human-inspectable and restorable by any editor. Restoring one is an ordinary edit, so it propagates to peers and can be undone. Diffing two versions is a JSON tree diff: planned, see the roadmap.

## Running a server (self-hosted)

Any y-websocket-compatible server works. The minimum is `npx y-websocket` (port 1234). For production, Hocuspocus adds auth hooks, persistence (Postgres, S3, Redis) and webhooks. Authorize in the server's `onAuthenticate`: the editor never decides access control.

## Known edge

The Yjs binding skips Lexical updates tagged `collaboration`. If a remote change and a local edit were batched into the _same_ Lexical update, the local half would not sync. Real transports deliver asynchronously, so this cannot happen in practice. Tests must use an async relay (as `collaboration.test.ts` does).
