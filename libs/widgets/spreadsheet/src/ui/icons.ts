/** Outlines on a grid of 24 by 24, drawn with the text colour. */
const PATHS = {
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z',
  italic: 'M10 5h8M6 19h8M14 5l-4 14',
  strike: 'M4 12h16M16.5 8c0-2-2-3-4.5-3S7.5 6.2 7.5 8.2c0 1.3.8 2.2 2 2.8M7.5 16c0 2 2 3 4.5 3s4.5-1.2 4.5-3.2c0-.8-.3-1.5-.8-2',
  textColor: 'm7 15 5-11 5 11M8.7 11.5h6.6',
  fillColor: 'M11 4 4.8 10.2a1.5 1.5 0 0 0 0 2.1l4 4a1.5 1.5 0 0 0 2.1 0L17 10zM9 2l2 2M4.8 11.5h10.5M19.5 12.5s1.8 2 1.8 3.2a1.8 1.8 0 0 1-3.6 0c0-1.2 1.8-3.2 1.8-3.2z',
  bordersAll: 'M4 4h16v16H4zM12 4v16M4 12h16',
  bordersOutline: 'M4 4h16v16H4zM12 8v.01M12 12v.01M12 16v.01M8 12v.01M16 12v.01',
  bordersTop: 'M4 4h16M4 8v.01M4 12v.01M4 16v.01M4 20v.01M8 20v.01M12 20v.01M16 20v.01M20 20v.01M20 16v.01M20 12v.01M20 8v.01',
  bordersBottom: 'M4 20h16M4 16v.01M4 12v.01M4 8v.01M4 4v.01M8 4v.01M12 4v.01M16 4v.01M20 4v.01M20 8v.01M20 12v.01M20 16v.01',
  bordersNone: 'M4 4v.01M8 4v.01M12 4v.01M16 4v.01M20 4v.01M20 8v.01M20 12v.01M20 16v.01M20 20v.01M16 20v.01M12 20v.01M8 20v.01M4 20v.01M4 16v.01M4 12v.01M4 8v.01M12 8v.01M12 12v.01M12 16v.01M8 12v.01M16 12v.01',
  alignAuto: 'M4 6h16M4 12h16M4 18h16',
  alignLeft: 'M4 6h16M4 10h10M4 14h16M4 18h10',
  alignCenter: 'M4 6h16M7 10h10M4 14h16M7 18h10',
  alignRight: 'M4 6h16M10 10h10M4 14h16M10 18h10',
  wrap: 'M4 6h16M4 12h13a3 3 0 0 1 0 6h-4M15.5 15.5 13 18l2.5 2.5M4 18h5',
  lines: 'M4 5h16v14H4zM4 10h16M10 5v14',
  sort: 'M8 5v14M4.5 15.5 8 19l3.5-3.5M14 6h6M14 11h4.5M14 16h3',
  sortDescending: 'M8 5v14M4.5 15.5 8 19l3.5-3.5M14 6h3M14 11h4.5M14 16h6',
  file: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14',
  upload: 'M12 15V4M7.5 8.5 12 4l4.5 4.5M5 20h14',
  more: 'M6 12v.01M12 12v.01M18 12v.01',
  rowAbove: 'M4 13h16v7H4zM12 4v6M9 7h6',
  rowBelow: 'M4 4h16v7H4zM12 14v6M9 17h6',
  columnLeft: 'M13 4h7v16h-7zM4 12h6M7 9v6',
  columnRight: 'M4 4h7v16H4zM14 12h6M17 9v6',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6 6 18',
  down: 'm7 10 5 5 5-5',
  cut: 'M8.5 8.2 19 19M8.5 15.8 19 5M9 6.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
  paste: 'M9 5H5v15h14V5h-4M9 3.5h6v3H9z',
} as const;

export type IconName = keyof typeof PATHS;

const NAMESPACE = 'http://www.w3.org/2000/svg';

export function icon(name: IconName): SVGElement {
  const svg = document.createElementNS(NAMESPACE, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NAMESPACE, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}
