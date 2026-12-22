import {
  UpmadeBaseObject,
  UpmadeShape,
  ShapeType,
} from '@upmade/angular-editor';

/** A square, a circle and a triangle, named so that titlebars and chat chips read "Square" and not "Shape". */
export function createSeedObjects(): UpmadeBaseObject[] {
  return [
    new UpmadeShape({
      name: 'Square',
      translateX: 20,
      translateY: -150,
      width: 120,
      height: 120,
      shapeType: ShapeType.Rectangle,
      fillColor: { light: '#ffd5ea', dark: '#7a2e55' },
      strokeColor: { light: '#ff6ab5', dark: '#ff6ab5' },
      strokeWidth: 3,
    }),
    new UpmadeShape({
      name: 'Circle',
      translateX: -140,
      translateY: -170,
      width: 120,
      height: 120,
      shapeType: ShapeType.Ellipse,
      fillColor: { light: '#d7eeff', dark: '#2b5674' },
      strokeColor: { light: '#6fc3ff', dark: '#6fc3ff' },
      strokeWidth: 3,
    }),
    new UpmadeShape({
      name: 'Triangle',
      translateX: -60,
      translateY: 10,
      width: 120,
      height: 110,
      shapeType: ShapeType.Triangle,
      fillColor: { light: '#ccf6db', dark: '#22603a' },
      strokeColor: { light: '#4ade80', dark: '#4ade80' },
      strokeWidth: 3,
    }),
  ];
}
