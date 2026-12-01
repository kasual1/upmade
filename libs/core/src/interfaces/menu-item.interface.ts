import { UpmadeIconName } from '../classes/registries/icon-registry.class';

export interface IUpmadeMenuItem<T = any> {
  id: string;
  label: string;
  icon?: UpmadeIconName;
  /** Colour of the icon only, e.g. to tell items apart by colour while their labels stay readable. Defaults to `color`. */
  iconColor?: string;
  /**
   * An image shown in place of `icon`, as a URL (e.g. a `data:` URL of SVG markup), such as an agent's face. Supported
   * by the drill-down menu (`upmade-drilldown-menu`).
   */
  iconSrc?: string;
  iconTooltip?: string;
  color?: string;
  value?: T;
  children?: IUpmadeMenuItem[];
  isSelectable?: boolean;
  isSelected?: boolean;
  /** Makes the item a checkbox in menus that support it, such as the chat box's "+" menu: shows a check mark while `true`. */
  isChecked?: boolean;
  isEditing?: boolean;
  isDisabled?: boolean;
  isVisible?: boolean | (() => boolean | Promise<boolean>);
  isChildMenuOpen?: boolean;
  isNewItem?: boolean;
  childMenuAnchor?: HTMLElement;
  unchangedState?: Partial<IUpmadeMenuItem>;
  action?: (item: IUpmadeMenuItem, parent: IUpmadeMenuItem) => void;
}

export interface IUpmadeMenuItemSelectEvent {
  item: IUpmadeMenuItem;
  parent: IUpmadeMenuItem;
}

export interface IUpmadeMenuItemToggleChildMenuEvent {
  item: IUpmadeMenuItem;
  childMenuAnchor: HTMLElement;
}
