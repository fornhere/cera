import { Tiktoken } from "js-tiktoken/lite";
import ranks from "js-tiktoken/ranks/o200k_base";

// Loaded on demand so config inspection, probes and basic CLI writes stay cheap.
const encoder = new Tiktoken(ranks);

export function countTokens(text: string): number {
  // User notes may literally contain a special-token marker.
  return encoder.encode(text, [], []).length;
}
