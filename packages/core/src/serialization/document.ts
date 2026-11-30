import type { SerializedEditorState } from "lexical";
import { DOCUMENT_FORMAT, DOCUMENT_SCHEMA_VERSION, type EditorDocument } from "../types";

/**
 * Versioned document envelope + forward migrations.
 *
 * The persisted format is decoupled from Lexical's internal serialization
 * version: when either changes, a migration is added here and
 * DOCUMENT_SCHEMA_VERSION is bumped. Migrations must be pure and total.
 */
export type DocumentMigration = (doc: EditorDocument) => EditorDocument;

const migrations = new Map<number, DocumentMigration>();

/** Register a migration from `fromVersion` to `fromVersion + 1`. */
export function registerDocumentMigration(fromVersion: number, migrate: DocumentMigration): void {
  if (migrations.has(fromVersion)) throw new Error(`[editor] Migration from v${fromVersion} already registered.`);
  migrations.set(fromVersion, migrate);
}

export function isEditorDocument(value: unknown): value is EditorDocument {
  return (
    !!value &&
    typeof value === "object" &&
    (value as EditorDocument).format === DOCUMENT_FORMAT &&
    typeof (value as EditorDocument).schemaVersion === "number" &&
    typeof (value as EditorDocument).content === "object"
  );
}

export function createDocument(content: SerializedEditorState, meta?: Record<string, unknown>): EditorDocument {
  return { format: DOCUMENT_FORMAT, schemaVersion: DOCUMENT_SCHEMA_VERSION, content, ...(meta ? { meta } : {}) };
}

export function migrateDocument(doc: EditorDocument): EditorDocument {
  if (doc.schemaVersion > DOCUMENT_SCHEMA_VERSION) {
    throw new Error(
      `[editor] Document schema v${doc.schemaVersion} is newer than this editor (v${DOCUMENT_SCHEMA_VERSION}). Upgrade @nemotron/core.`,
    );
  }
  let current = doc;
  while (current.schemaVersion < DOCUMENT_SCHEMA_VERSION) {
    const step = migrations.get(current.schemaVersion);
    if (!step) throw new Error(`[editor] No migration from document schema v${current.schemaVersion}.`);
    current = { ...step(current), schemaVersion: current.schemaVersion + 1 };
  }
  return current;
}

/** Accepts an envelope, a bare Lexical state, or a JSON string of either. */
export function parseDocument(input: unknown): EditorDocument {
  const value = typeof input === "string" ? (JSON.parse(input) as unknown) : input;
  if (isEditorDocument(value)) return migrateDocument(value);
  if (value && typeof value === "object" && "root" in value) {
    return createDocument(value as SerializedEditorState);
  }
  throw new Error("[editor] Not an editor document.");
}
