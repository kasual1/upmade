import { IUpmadeUser } from './user.interface';

/** Where a collaborator's caret is while they edit a text or a shape's text (awareness field `textCaret`). */
export interface UpmadeRemoteTextCaret {
  /** The text or shape they edit. */
  objectId: string;
  /** The caret's position in the text's document (a ProseMirror position). */
  head: number;
}

export interface UpmadeRemoteCursorState {
  clientId: number;
  user: IUpmadeUser;
  cursor: { x: number; y: number } | null;
  /** What the collaborator is doing, shown in place of their name on the label; `null` when nothing. */
  status: string | null;
  activeObjectId: string | null;
  selectionBox: { x: number; y: number; width: number; height: number } | null;
  /** Their caret while they edit a text or a shape's text; `null` (or absent) otherwise. */
  textCaret?: UpmadeRemoteTextCaret | null;
  lastUpdated: number;
  lastCursorMove: number;
}
