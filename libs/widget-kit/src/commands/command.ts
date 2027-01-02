export interface CommandContext {
  cwd: string;
  log(message: string): void;
  warn(message: string): void;
}

export interface Command {
  /** One sentence for the help. */
  summary: string;
  /** What each argument does, for the help. */
  options?: Record<string, string>;
  /** Rejects with an `UpmadeWidgetBuildError` if the author has to fix something. */
  run(args: string[], context: CommandContext): Promise<void>;
}
