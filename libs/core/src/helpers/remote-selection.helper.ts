import type { UpmadeCore } from '../classes/core/core.class';
import { UpmadeSelectionGroup } from '../classes/objects/selection-group.class';

/** A collaborator's selection: the objects in it and the collaborator's color. */
export interface UpmadeCollaboratorSelection {
  color: string;
  objectIds: readonly string[];
}

/**
 * Whether a selection group in the store is a collaborator's: another user's, or the same user's in another tab or
 * device that is still connected.
 */
export function isRemoteSelectionGroup(core: UpmadeCore, group: UpmadeSelectionGroup): boolean {
  const localUserId = core.user?.id;
  if (group.userId == null || localUserId == null) return false;
  if (group.userId !== localUserId) return true;
  const localClientId = core.store.objects?.localClientId;
  return (
    group.clientId != null &&
    localClientId != null &&
    group.clientId !== localClientId &&
    core.store.objects?.awareness?.getStates().has(group.clientId) === true
  );
}

/**
 * Color of the collaborator a selection group belongs to, from their awareness state: the tab the group is stamped
 * with, else any tab of its user. `undefined` when they are not connected or have no color.
 */
export function getSelectionGroupColor(core: UpmadeCore, group: UpmadeSelectionGroup): string | undefined {
  const states = core.store.objects?.awareness?.getStates();
  if (!states) return undefined;
  if (group.clientId != null) {
    const color = colorOf(states.get(group.clientId));
    if (color) return color;
  }
  for (const state of states.values()) {
    const user = (state as { user?: { id?: unknown } } | undefined)?.user;
    if (user?.id != null && user.id === group.userId) {
      const color = colorOf(state);
      if (color) return color;
    }
  }
  return undefined;
}

/** The selections of connected collaborators that have objects selected, in store order. */
export function getCollaboratorSelections(core: UpmadeCore): UpmadeCollaboratorSelection[] {
  const groups = (core.store.objects?.filter?.(object => object instanceof UpmadeSelectionGroup) ?? []) as UpmadeSelectionGroup[];
  const selections: UpmadeCollaboratorSelection[] = [];
  for (const group of groups) {
    if (group.objectIds.length === 0 || !isRemoteSelectionGroup(core, group)) continue;
    const color = getSelectionGroupColor(core, group);
    if (color) selections.push({ color, objectIds: group.objectIds });
  }
  return selections;
}

function colorOf(state: unknown): string | undefined {
  const color = (state as { user?: { color?: unknown } } | undefined)?.user?.color;
  return typeof color === 'string' && color ? color : undefined;
}
