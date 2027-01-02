export type SpreadsheetErrorCode = 'range' | 'limit' | 'layout';

/** A change the sheet can't make. The message is for agents, the interface picks its own text by `code`. */
export class SpreadsheetError extends Error {
  public readonly code: SpreadsheetErrorCode;

  constructor(code: SpreadsheetErrorCode, message: string) {
    super(message);
    this.name = 'SpreadsheetError';
    this.code = code;
  }
}
