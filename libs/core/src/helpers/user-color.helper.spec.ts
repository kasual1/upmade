import { UpmadeColorHelper } from './color.helper';
import { DEFAULT_USER_COLORS, UpmadeUserColorHelper } from './user-color.helper';

describe('UpmadeUserColorHelper', () => {
  const names = ['Ada Lovelace', 'Grace Hopper', 'Katherine Johnson', 'Margaret Hamilton', 'Guest', 'Anonymous', 'Agent', 'User', 'Zoë', '李雷', ''];

  it('gives every name one of the default colors, always the same one', () => {
    for (const name of names) {
      const color = UpmadeUserColorHelper.generateColorFromName(name);
      expect(DEFAULT_USER_COLORS).toContain(color);
      expect(UpmadeUserColorHelper.generateColorFromName(name)).toBe(color);
    }
  });

  it('uses all default colors', () => {
    const colors = new Set(Array.from({ length: 100 }, (_, index) => UpmadeUserColorHelper.generateColorFromName(`User ${index}`)));
    expect([...colors].sort()).toEqual([...DEFAULT_USER_COLORS].sort());
  });

  it('only has light default colors, which take dark text', () => {
    for (const color of DEFAULT_USER_COLORS) {
      expect(UpmadeColorHelper.getContrastColor(color)).toBe('#000000');
    }
  });
});
