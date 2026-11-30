# 0005 · Yjs, transport-agnostic and offline-first

- Status: Accepted
- Date: 2026-11-24

## Context

Google-Docs-style collaboration must be optional, self-hostable, and the editor must work perfectly offline.

## Decision

Use **Yjs** via `@lexical/yjs`. The collaboration package accepts any `Provider`; defaults to a local provider + IndexedDB. Ship a `BroadcastChannelProvider` for multi-tab. Undo is Yjs' per-user UndoManager. Versions are portable envelope snapshots.

## Consequences

- No vendor lock-in: y-websocket, Hocuspocus, y-webrtc or custom transports.
- Authorization is the server's job (documented).
- Comments live in the same Y.Doc for real-time sync, or any `CommentStore`.

## Alternatives considered

OT (ShareDB): needs a central server, weaker offline story. Proprietary services: violate the self-hosting requirement.
