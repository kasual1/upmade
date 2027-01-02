/** Outlines on a grid of 24 by 24, drawn with the text colour. */
const PATHS = {
  text: 'M5 7V5h14v2M12 5v14M9 19h6',
  image: 'M4 5h16v14H4zM4 16l4.5-4.5 4 4L15 13l5 4.5M15.5 9.2v.1',
  shape: 'M4 4h10v10H4zM10 14v6h10V10h-6',
  rect: 'M4 6h16v12H4z',
  line: 'M5 19 19 5',
  labels: 'M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z',
  page: 'M14 3H6v18h12V7zM14 3v4h4M12 11v6M9 14h6',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  download: 'M12 4v11M7 10.5l5 5 5-5M5 20h14',
  bold: 'M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z',
  italic: 'M10 5h8M6 19h8M14 5l-4 14',
  underline: 'M7 4v7a5 5 0 0 0 10 0V4M6 20h12',
  alignLeft: 'M4 6h16M4 10h10M4 14h16M4 18h10',
  alignCenter: 'M4 6h16M7 10h10M4 14h16M7 18h10',
  alignRight: 'M4 6h16M10 10h10M4 14h16M10 18h10',
  top: 'M4 4h16M12 20V9M8 13l4-4 4 4',
  middle: 'M4 12h16M12 3v5M12 21v-5M10 6l2 2 2-2M10 18l2-2 2 2',
  bottom: 'M4 20h16M12 4v11M8 11l4 4 4-4',
  paint: 'M5 11 12 4l7 7-7 7zM5 11h14M20 15s1.5 2 1.5 3.2a1.5 1.5 0 0 1-3 0C18.5 17 20 15 20 15z',
  arrange: 'M12 4 4 8l8 4 8-4zM4 12l8 4 8-4M4 16l8 4 8-4',
  front: 'M8 8h8v8H8zM8 5V4H4v4h1M16 19v1h4v-4h-1',
  forward: 'M12 4 4 8.5l8 4.5 8-4.5zM4 15l8 4.5 8-4.5M12 11V7M10.3 8.3 12 6.7l1.7 1.6',
  backward: 'M12 20l8-4.5-8-4.5-8 4.5zM4 9l8-4.5L20 9M12 13v4M10.3 15.7 12 17.3l1.7-1.6',
  back: 'M4 4h8v8H4zM12 12h8v8h-8zM15 9V7M9 15H7',
  boxLeft: 'M4 4v16M8 7h12v4H8zM8 14h7v4H8z',
  boxCenter: 'M12 4v3M12 11v3M12 18v2M5 7h14v4H5zM8 14h8v4H8z',
  boxRight: 'M20 4v16M4 7h12v4H4zM9 14h7v4H9z',
  boxTop: 'M4 4h16M7 8v12h4V8zM14 8v7h4V8z',
  boxMiddle: 'M4 12h3M11 12h3M18 12h2M7 5v14h4V5zM14 8v8h4V8z',
  boxBottom: 'M4 20h16M7 4v12h4V4zM14 9v7h4V9z',
  duplicate: 'M9 9h11v11H9zM15 9V4H4v11h5M14.5 12v5M12 14.5h5',
  cut: 'M8.5 8.2 19 19M8.5 15.8 19 5M9 6.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
  paste: 'M9 5H5v15h14V5h-4M9 3.5h6v3H9z',
  selectAll: 'M4 4h16v16H4zM8 12l3 3 5-6',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5',
  contain: 'M4 5h16v14H4zM8 9h8v6H8z',
  cover: 'M6 8h12v8H6zM3 11V5h6M21 13v6h-6',
  replace: 'M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5',
  portrait: 'M7 3h10v18H7z',
  landscape: 'M3 7h18v10H3z',
  margins: 'M4 4h16v16H4zM8 4v16M16 4v16M4 8h16M4 16h16',
  more: 'M5.5 11.5v1M12 11.5v1M18.5 11.5v1',
  up: 'm6 15 6-6 6 6',
  down: 'm6 9 6 6 6-6',
  previous: 'm15 6-6 6 6 6',
  next: 'm9 6 6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  warning: 'M12 4 2.5 20h19zM12 10v4.5M12 17.4v.01',
  close: 'M6 6l12 12M18 6 6 18',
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
