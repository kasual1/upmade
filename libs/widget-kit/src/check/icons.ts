/** The names of the icons that every board has, as in `defaultIcons` of @upmade/core. */
export const ICONS: ReadonlySet<string> = new Set(
  `
    align alignCenterHorizontal alignCenterVertical alignEndHorizontal alignEndVertical alignStartHorizontal
    alignStartVertical arrow arrowDownFromDot arrowUp arrowUpFromDot atSign bot braces bringToFront check
    chevronDown chevronLeft chevronRight chevronsLeft chevronUp command copy cursor cut delete download
    ellipsisVertical eraser facebook file github google group hand handGrab heart highlighter image imageOff
    info layoutTemplate logOut minus mousePointer moveVertical ordering palette paste pen play plus pointer redo
    refresh selectAll sendToBack settings shapeEllipse shapeRectangle shapes shapeTriangle share square type
    undo ungroup upload usersRound viewport x
  `.trim().split(/\s+/),
);
