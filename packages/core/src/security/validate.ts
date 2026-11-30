import type { ContentLimits } from "../types";

export const DEFAULT_LIMITS: ContentLimits = {
  maxCharacters: 5_000_000,
  maxDepth: 64,
  maxNodes: 500_000,
};

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  stats: { nodes: number; characters: number; depth: number };
}

interface SerializedLike {
  type?: unknown;
  text?: unknown;
  children?: unknown;
}

/**
 * Structural validation of untrusted serialized content: imports, API input,
 * and remote collaboration snapshots. Iterative, so hostile deeply-nested
 * input cannot overflow the stack.
 */
export function validateSerializedTree(
  root: unknown,
  knownTypes: ReadonlySet<string>,
  limits: ContentLimits = DEFAULT_LIMITS,
): ValidationResult {
  const errors: string[] = [];
  const stats = { nodes: 0, characters: 0, depth: 0 };
  if (!root || typeof root !== "object") {
    return { ok: false, errors: ["Document root must be an object."], stats };
  }

  const stack: Array<{ node: SerializedLike; depth: number; path: string }> = [
    { node: root as SerializedLike, depth: 0, path: "root" },
  ];
  while (stack.length > 0) {
    const { node, depth, path } = stack.pop()!;
    stats.nodes++;
    stats.depth = Math.max(stats.depth, depth);
    if (stats.nodes > limits.maxNodes) {
      errors.push(`Too many nodes (> ${limits.maxNodes}).`);
      break;
    }
    if (depth > limits.maxDepth) {
      errors.push(`Nesting too deep at ${path} (> ${limits.maxDepth}).`);
      break;
    }
    if (typeof node.type !== "string" || !knownTypes.has(node.type)) {
      errors.push(`Unknown node type ${JSON.stringify(node.type)} at ${path}.`);
      continue;
    }
    if (typeof node.text === "string") {
      stats.characters += node.text.length;
      if (stats.characters > limits.maxCharacters) {
        errors.push(`Too many characters (> ${limits.maxCharacters}).`);
        break;
      }
    }
    if (node.children !== undefined) {
      if (!Array.isArray(node.children)) {
        errors.push(`"children" must be an array at ${path}.`);
        continue;
      }
      for (let i = node.children.length - 1; i >= 0; i--) {
        const child: unknown = node.children[i];
        if (!child || typeof child !== "object") {
          errors.push(`Invalid child at ${path}.children[${i}].`);
          continue;
        }
        stack.push({ node: child as SerializedLike, depth: depth + 1, path: `${path}.children[${i}]` });
      }
    }
  }
  return { ok: errors.length === 0, errors, stats };
}
