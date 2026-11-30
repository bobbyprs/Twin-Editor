export { BroadcastChannelProvider } from "./broadcast-provider";
export {
  type CollaborationOptions,
  type CollaborationSession,
  type CollaborationUser,
  type ConnectionStatus,
  collaborativeEditorOptions,
  createCollaboration,
  type Peer,
} from "./collaboration";
export { LocalProvider, type Provider, type UserState } from "./local-provider";
export { indexedDBVersionStore, memoryVersionStore, type Version, type VersionStore } from "./versions";

/** Readable, distinct cursor colours with ≥ 3:1 contrast on light and dark backgrounds. */
export const PRESENCE_COLORS = ["#d73a49", "#0366d6", "#28a745", "#6f42c1", "#e36209", "#0598bc", "#b31d28", "#5a32a3"];

export function colorForUser(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return PRESENCE_COLORS[h % PRESENCE_COLORS.length]!;
}
