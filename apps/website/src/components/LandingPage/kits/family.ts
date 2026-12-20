/**
 * The five family shapes (squircle, circle, triangle, bullet, pill) are the entries of one /agent demo file's `demos`
 * list (Agents/demos/family.tsx), not one file each: familyDemo(key) is that entry's component, for a kit.
 */
import { demos } from "../../Agents/demos/family";
import type { AgentComponent } from "../kit";

/** The entry of family.tsx's `demos` list with this key (the shape, idling). */
export function familyDemo(key: string): AgentComponent {
  const entry = demos.find((d) => d.key === key);
  if (!entry) throw new Error(`Agents/demos/family.tsx has no demo "${key}"`);
  return entry.Demo;
}
