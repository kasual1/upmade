import {
  PDFDict,
  PDFName,
  PDFNumber,
  PDFOperator,
  PDFOperatorNames as Ops,
  type PDFArray,
  type PDFContext,
  type PDFRef,
} from '@cantoo/pdf-lib';
import type { Rect } from '../layout';

type Operand = number | string | PDFName | PDFArray;
type ResourceKind = 'Font' | 'XObject' | 'ExtGState';

/** Distance of the control points that turns a Bézier curve into a quarter of a circle. */
const ARC = 0.5522847498;
/** The largest page in points that PDF viewers support. */
const MAX_PAGE = 14_400;

/** A page or a transparent layer: collects drawing commands and the fonts and images they use. Units are points. */
export class Surface {
  readonly operators: PDFOperator[] = [];
  readonly resources: PDFDict;
  private readonly names = new Map<PDFRef, PDFName>();

  constructor(readonly context: PDFContext) {
    this.resources = context.obj({});
  }

  push(operator: Ops, ...operands: Operand[]): void {
    this.operators.push(
      PDFOperator.of(
        operator,
        operands.map(operand => (typeof operand === 'number' ? PDFNumber.of(shorten(operand)) : operand)),
      ),
    );
  }

  /** Moves the origin to the lower left corner of `box` and turns everything clockwise around the box's centre. */
  moveInto(box: Rect, rotation: number): void {
    const angle = (rotation * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const centerX = box.width / 2;
    const centerY = box.height / 2;
    this.push(
      Ops.ConcatTransformationMatrix,
      cos,
      -sin,
      sin,
      cos,
      box.x + centerX - cos * centerX - sin * centerY,
      box.y + centerY - cos * centerY + sin * centerX,
    );
  }

  /** The name under which the commands of this surface refer to a font, an image or a state. */
  use(kind: ResourceKind, ref: PDFRef): PDFName {
    const known = this.names.get(ref);
    if (known) {
      return known;
    }
    const name = PDFName.of(`R${this.names.size + 1}`);
    this.names.set(ref, name);
    const key = PDFName.of(kind);
    const entries = this.resources.lookupMaybe(key, PDFDict) ?? this.context.obj({});
    entries.set(name, ref);
    this.resources.set(key, entries);
    return name;
  }

  setColor(operator: Ops.NonStrokingColorRgb | Ops.StrokingColorRgb, color: string): void {
    const channels = [1, 3, 5].map(start => parseInt(color.slice(start, start + 2), 16) / 255);
    this.push(operator, ...channels);
  }

  /** Adds a rectangle with round corners to the current path. `y` is the lower edge. */
  addBox({ x, y, width, height }: Rect, radius: number): void {
    const r = Math.min(radius, width / 2, height / 2);
    if (r <= 0) {
      this.push(Ops.AppendRectangle, x, y, width, height);
      return;
    }
    const right = x + width;
    const top = y + height;
    const c = r * (1 - ARC);
    this.push(Ops.MoveTo, x + r, y);
    this.push(Ops.LineTo, right - r, y);
    this.push(Ops.AppendBezierCurve, right - c, y, right, y + c, right, y + r);
    this.push(Ops.LineTo, right, top - r);
    this.push(Ops.AppendBezierCurve, right, top - c, right - c, top, right - r, top);
    this.push(Ops.LineTo, x + r, top);
    this.push(Ops.AppendBezierCurve, x + c, top, x, top - c, x, top - r);
    this.push(Ops.LineTo, x, y + r);
    this.push(Ops.AppendBezierCurve, x, y + c, x + c, y, x + r, y);
    this.push(Ops.ClosePath);
  }

  /** Draws `layer` as one picture, so that its parts don't shine through each other. */
  drawLayer(layer: Surface, opacity: number): void {
    const form = this.context.formXObject(layer.operators, {
      BBox: [-MAX_PAGE, -MAX_PAGE, MAX_PAGE, MAX_PAGE],
      Resources: layer.resources,
      Group: { S: 'Transparency' },
    });
    const state = this.context.obj({ Type: 'ExtGState', ca: opacity, CA: opacity });
    this.push(Ops.SetGraphicsStateParams, this.use('ExtGState', this.context.register(state)));
    this.push(Ops.DrawObject, this.use('XObject', this.context.register(form)));
  }
}

/** Four decimals of a point are far below what a printer resolves and keep the file small. */
function shorten(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}
