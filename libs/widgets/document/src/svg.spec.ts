/** @jest-environment jsdom */
import { createSvgFile } from './svg';

const readMarkup = (file: Blob) =>
  new Promise<string>(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsText(file);
  });

describe('createSvgFile', () => {
  it('adds the namespace and the size from the view box', async () => {
    const { file, size } = createSvgFile('<svg viewBox="0 0 40 20"><path d="M0 0h40v20z"/></svg>');
    expect(size).toEqual({ width: 40, height: 20 });
    expect(file.type).toBe('image/svg+xml');
    const markup = await readMarkup(file);
    expect(markup).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(markup).toContain('width="40"');
    expect(markup).toContain('<path d="M0 0h40v20z"');
  });

  it.each([
    ['width="30" height="10px"', { width: 30, height: 10 }],
    ['width="25.4mm" height="1in"', { width: 96, height: 96 }],
    ['width="80" viewBox="0 0 40 20"', { width: 80, height: 40 }],
    ['width="100%" height="100%" viewBox="0,0,40,20"', { width: 40, height: 20 }],
    ['', { width: 300, height: 150 }],
  ])('reads the size of <svg %s>', (attributes, expected) => {
    const { size } = createSvgFile(`<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" ${attributes}/>`);
    expect(size.width).toBeCloseTo(expected.width);
    expect(size.height).toBeCloseTo(expected.height);
  });

  it.each([
    '<image href="https://example.com/photo.jpg" width="40" height="20"/>',
    '<image xlink:href="photo.jpg" xmlns:xlink="http://www.w3.org/1999/xlink"/>',
    '<use href="shapes.svg#star"/>',
  ])('explains that other files can’t be loaded: %s', content => {
    expect(() => createSvgFile(`<svg viewBox="0 0 40 20">${content}</svg>`)).toThrow(
      /refers to another file.*data: URL/,
    );
  });

  it('accepts what it contains itself, and links', () => {
    const content =
      '<path id="a" d="M0 0h9"/><use href="#a"/><image href="data:image/png;base64,AA=="/><a href="https://example.com/"/>';
    expect(createSvgFile(`<svg viewBox="0 0 40 20">${content}</svg>`).size).toEqual({ width: 40, height: 20 });
  });

  it('rejects everything else', () => {
    expect(() => createSvgFile('<svg><path></svg>')).toThrow('not a valid SVG image');
    expect(() => createSvgFile('<html></html>')).toThrow('not a valid SVG image');
    expect(() => createSvgFile('a picture of a cat')).toThrow('not a valid SVG image');
  });
});
