import { UpmadeIconRegistry, type UpmadeIconName } from '../classes/registries/icon-registry.class';
import type { UpmadeRegisteredWidget } from '../classes/registries/widget.registry';
import type { UpmadeWidgetDefinition, UpmadeWidgetInfo } from '../interfaces/widget.interface';
import { LocalizationHelper } from './localization.helper';

/** Shown for a widget without an icon of its own. */
const DEFAULT_ICON: UpmadeIconName = 'layoutTemplate';

/** What people see of a widget. */
export class UpmadeWidgetInfoHelper {
  /** The widget's icon: a `data:image/` URL, or the name of a registered icon. */
  static resolveIcon(definition: UpmadeWidgetDefinition | undefined): UpmadeIconName {
    const icon = definition?.icon;
    return icon && (UpmadeWidgetInfoHelper.isImage(icon) || UpmadeIconRegistry.has(icon)) ? icon : DEFAULT_ICON;
  }

  /** Whether an icon is an image, which is shown with an `<img>`, and not the name of a registered icon. */
  static isImage(icon: string): boolean {
    return icon.startsWith('data:image/');
  }

  static describe({ definition, options }: UpmadeRegisteredWidget, locale: string): UpmadeWidgetInfo {
    return {
      id: definition.id,
      title: LocalizationHelper.resolveText(definition.title, locale),
      description: LocalizationHelper.resolveText(definition.description, locale),
      icon: UpmadeWidgetInfoHelper.resolveIcon(definition),
      size: { width: definition.size.width, height: definition.size.height },
      isInsertable: options.insertable !== false,
    };
  }
}
