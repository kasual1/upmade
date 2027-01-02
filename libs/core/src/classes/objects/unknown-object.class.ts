import { UpmadeMathHelper } from '../../helpers/math.helper';
import { UpmadeCore } from '../core/core.class';
import { UpmadeBaseObject } from './base-object.class';

/** Size of the placeholder when the stored object has none. */
const DEFAULT_WIDTH = 240;
const DEFAULT_HEIGHT = 160;

/** What can be changed on an unknown object, and is saved with it. */
const EDITABLE_FIELDS = ['name', 'translateX', 'translateY', 'width', 'height', 'scale', 'rotation', 'zIndex', 'opacity'] as const;

/**
 * Stands in for a stored object this version can't read, e.g. one of a type that a later version added. The engine
 * draws a placeholder for it.
 *
 * It keeps the stored value and saves it unchanged, including its `__class__`, except for what was changed on the
 * canvas: its position, size, rotation, layer, opacity and name. It can be selected, moved and deleted, but not
 * copied: some of its data may be stored elsewhere in the document, and the copy would lose it.
 */
export class UpmadeUnknownObject extends UpmadeBaseObject<HTMLElement> {
  override __class__: string = 'UpmadeUnknownObject';

  private _stored: Record<string, unknown> = {};
  /** The editable fields as they were read from the stored value, to save only those that changed since. */
  private _initialFields: Record<string, unknown> = {};

  /** The `__class__` of the stored object, if it has one. */
  get storedClass(): string | undefined {
    return typeof this._stored.__class__ === 'string' ? this._stored.__class__ : undefined;
  }

  static override create(core: UpmadeCore): UpmadeUnknownObject {
    const object = new UpmadeUnknownObject();
    object._core = core;
    object.workspaceId = core.store.state.activeWorkspace!.id;
    return object;
  }

  override serialize(): Record<string, unknown> {
    const serialized: Record<string, unknown> = structuredClone(this._stored);
    for (const field of EDITABLE_FIELDS) {
      if (this[field] !== this._initialFields[field]) {
        serialized[field] = this[field];
      }
    }
    return serialized;
  }

  /** Reads what the placeholder needs. Nothing about the stored value is certain, so everything has a fallback. */
  override deserialize<T>(stored: Record<string, unknown>): T {
    const readNumber = (value: unknown, fallback: number) => (UpmadeMathHelper.isFiniteNumber(value) ? value : fallback);
    const readPositive = (value: unknown, fallback: number) => (UpmadeMathHelper.isFiniteNumber(value) && value > 0 ? value : fallback);
    const readString = (value: unknown) => (typeof value === 'string' && value.length > 0 ? value : undefined);

    this._stored = stored;
    this.id = readString(stored.id) ?? this.id;
    this.workspaceId = readString(stored.workspaceId) ?? this.workspaceId;
    this.userId = readString(stored.userId);
    this.name = readString(stored.name);
    this.translateX = readNumber(stored.translateX, 0);
    this.translateY = readNumber(stored.translateY, 0);
    this.width = readPositive(stored.width, DEFAULT_WIDTH);
    this.height = readPositive(stored.height, DEFAULT_HEIGHT);
    this.padding = Math.max(0, readNumber(stored.padding, 0));
    this.scale = readPositive(stored.scale, 1);
    this.rotation = readNumber(stored.rotation, 0);
    this.zIndex = readNumber(stored.zIndex, 0);
    this.opacity = readNumber(stored.opacity, 1);
    this._initialFields = Object.fromEntries(EDITABLE_FIELDS.map(field => [field, this[field]]));
    return this as unknown as T;
  }
}
