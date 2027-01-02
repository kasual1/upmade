/** Something the author has to fix. `problems` has one sentence per mistake. */
export class UpmadeWidgetBuildError extends Error {
  override name = 'UpmadeWidgetBuildError';
  readonly problems: readonly string[];

  constructor(problems: readonly string[], options?: ErrorOptions) {
    super(problems.join('\n'), options);
    this.problems = problems;
  }
}
