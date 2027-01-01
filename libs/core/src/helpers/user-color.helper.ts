/**
 * The colors given to users and agents without a color of their own: those of the agents on the website
 * (apps/website/src/components/Agents/tokens.ts). All are light, so text on them has to be dark.
 */
export const DEFAULT_USER_COLORS: readonly string[] = ['#ff6ab5', '#b79cff', '#6fc3ff', '#ffd60a', '#4ade80', '#ff9f5a'];

export class UpmadeUserColorHelper {
  /**
   * Picks one of `DEFAULT_USER_COLORS` from a name, always the same one for the same name (used for avatars and for
   * user and agentic cursor colors).
   */
  static generateColorFromName(name: string): string {
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    return DEFAULT_USER_COLORS[Math.abs(hash % DEFAULT_USER_COLORS.length)];
  }
}
