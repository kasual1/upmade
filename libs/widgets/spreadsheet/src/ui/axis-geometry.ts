/** Where rows or columns begin and how large they are, in pixels. */
export class AxisGeometry {
  /** The start of each line, and the end of the last one. */
  private readonly offsets: Float64Array;

  constructor(ids: readonly string[], sizeOf: (id: string, index: number) => number) {
    this.offsets = new Float64Array(ids.length + 1);
    for (let i = 0; i < ids.length; i++) this.offsets[i + 1] = this.offsets[i] + sizeOf(ids[i], i);
  }

  public get count(): number {
    return this.offsets.length - 1;
  }

  /** Where a line starts. The one after the last starts where the axis ends. */
  public start(index: number): number {
    return this.offsets[Math.min(Math.max(index, 0), this.count)];
  }

  public size(index: number): number {
    return this.start(index + 1) - this.start(index);
  }

  /** The line at a position. Positions outside belong to the first or the last one. */
  public indexAt(position: number): number {
    let low = 0;
    let high = this.count - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (this.offsets[middle] <= position) low = middle;
      else high = middle - 1;
    }
    return low;
  }
}
