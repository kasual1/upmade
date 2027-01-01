jest.mock('@stencil/core', () => ({
  ...jest.requireActual('@stencil/core/internal/testing'),
  Component: () => (cls: any) => cls,
  Prop: () => () => {},
  State: () => () => {},
  Watch: () => () => {},
  Host: (props: any, children: any[]) => ({ type: 'Host', props, children }),
  h: (tag: any, props: any, ...children: any[]) => ({ type: tag, props, children }),
}));

import { DEFAULT_USER_COLORS, UpmadeUserColorHelper } from '@upmade/core';
import { UpmadeAvatar } from './upmade-avatar';

function initialsStyle(props: Partial<UpmadeAvatar>): Record<string, string> {
  const component = Object.assign(new UpmadeAvatar(), props);
  const initials = (component.render() as any).children.flat().find((child: any) => child?.props?.class === 'avatar-initials');
  return initials.props.style;
}

describe('upmade-avatar', () => {
  it('gives users without a color the default color of their name, with dark initials', () => {
    const style = initialsStyle({ user: { id: 'ada', displayName: 'Ada Lovelace' } });

    expect(DEFAULT_USER_COLORS).toContain(style.backgroundColor);
    expect(style).toEqual({
      backgroundColor: UpmadeUserColorHelper.generateColorFromName('Ada Lovelace'),
      '--_avatar-initials-color': '#000000',
    });
  });

  it.each([
    ['#6fc3ff', '#000000'],
    ['#FFF', '#000000'],
    ['#0f766e', '#ffffff'],
    ['rebeccapurple', '#ffffff'],
  ])('keeps the color %s of a user, with initials in %s', (color, initialsColor) => {
    expect(initialsStyle({ user: { id: 'ada', displayName: 'Ada Lovelace', color } })).toEqual({
      backgroundColor: color,
      '--_avatar-initials-color': initialsColor,
    });
  });
});
