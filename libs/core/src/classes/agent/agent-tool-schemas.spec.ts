import { AGENT_TOOL_SPECS, agentToolInputSchema, type UpmadeJsonSchemaNode } from './agent-tool-schemas';
import { UPMADE_CANVAS_TOOLS } from './canvas-tool-definitions';
import { bindCanvasTool, canvasToolSchema, canvasToolText, isCanvasToolOffered, type UpmadeCanvasToolEnv } from './canvas-tool';
import { AGENTIC_ACTION_EXECUTORS, getAgenticActionExecutor } from '../registries/agentic-action-executor.registry';
import {
  AGENTIC_ANCHORS,
  AGENTIC_ARROW_HEAD_STYLES,
  AGENTIC_RESIZE_HANDLES,
  AGENTIC_SHAPE_TYPES,
} from '../../helpers/agentic-validation.helper';
import { AGENTIC_ANCHOR_FACTORS } from '../../helpers/agentic-geometry.helper';
import { ShapeType } from '../../enums/shape-type.enum';
import { createDefinition } from '../../__fixtures__/widget-board';
import type { UpmadeCore } from '../core/core.class';
import type { UpmadeAgentToolsOptions } from '../../interfaces/agent.interface';
import type { UpmadeAgenticActionType } from '../../interfaces/agentic-action.interface';

const ALLOWED_KEYWORDS = new Set(['type', 'description', 'properties', 'required', 'items', 'enum', 'minItems', 'additionalProperties']);

const WIDGETS = [{ definition: createDefinition(), options: {}, approvedHosts: [], services: {} }] as unknown as UpmadeCanvasToolEnv['widgets'];

/** Every way a tool can be bound: both actor kinds, with the option values and widgets that change texts or schemas. */
const ENVS: UpmadeCanvasToolEnv[] = (['agent', 'user'] as const).flatMap(kind =>
  ([{ iframes: true }, { iframes: true, images: { urls: true } }] as UpmadeAgentToolsOptions[]).flatMap(options => [
    { kind, options, widgets: [] },
    { kind, options, widgets: WIDGETS },
  ]),
);

function walk(node: UpmadeJsonSchemaNode, path: string, visit: (node: UpmadeJsonSchemaNode, path: string) => void): void {
  visit(node, path);
  Object.entries(node.properties ?? {}).forEach(([key, child]) => walk(child, `${path}.${key}`, visit));
  if (node.items) {
    walk(node.items, `${path}[]`, visit);
  }
}

/** An actor whose actions all complete. */
const fakeActor = ({ kind, widgets }: UpmadeCanvasToolEnv) => ({
  kind,
  isAdded: true,
  _owner: { widgetRegistry: { getAll: () => widgets }, store: {} } as unknown as UpmadeCore,
  perform: jest.fn().mockResolvedValue({ completed: true, objectIds: ['new-1'] }),
  observe: jest.fn().mockResolvedValue({ objects: [], totalObjects: 0 }),
  _whenIdle: jest.fn().mockResolvedValue(undefined),
  _describeObjects: jest.fn(() => []),
  _inspectElements: jest.fn(async () => ({ completed: true, objectIds: [], elements: [] })),
});

describe('agent tool schemas', () => {
  const specs = Object.entries(AGENT_TOOL_SPECS).filter(([, spec]) => spec !== null) as [UpmadeAgenticActionType, NonNullable<(typeof AGENT_TOOL_SPECS)[UpmadeAgenticActionType]>][];

  it('has a decision for every action type', () => {
    expect(Object.keys(AGENT_TOOL_SPECS).sort()).toEqual(Object.keys(AGENTIC_ACTION_EXECUTORS).sort());
    expect(AGENT_TOOL_SPECS.addObject).toBeNull();
  });

  it('defines every tool once, with a unique snake_case name', () => {
    const names = UPMADE_CANVAS_TOOLS.map(definition => definition.name);
    names.forEach(name => expect(name).toMatch(/^[a-z][a-z0-9_]{0,63}$/));
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(
      expect.arrayContaining(['observe_canvas', 'inspect_elements', 'create_image', 'create_iframe', 'read_iframe', 'update_iframe', 'create_widget', 'read_widget', 'update_widget', 'call_widget', 'set_viewport', 'fit_viewport', ...specs.map(([, spec]) => spec.name)]),
    );
    expect(names).toHaveLength(specs.length + 12);
  });

  it('uses only portable keywords, closes every object and keeps required fields defined, in every environment', () => {
    for (const env of ENVS) {
      for (const definition of UPMADE_CANVAS_TOOLS) {
        const { length } = canvasToolText(definition.description, env);
        expect({ name: definition.name, isShort: length > 0 && length <= 1024 }).toEqual({ name: definition.name, isShort: true });
        walk(canvasToolSchema(definition, env) as unknown as UpmadeJsonSchemaNode, `${definition.name} (${env.kind})`, (node, path) => {
          Object.keys(node).forEach(key => expect({ path, key, allowed: ALLOWED_KEYWORDS.has(key) }).toEqual({ path, key, allowed: true }));
          if (node.type === 'object') {
            expect({ path, additionalProperties: node.additionalProperties }).toEqual({ path, additionalProperties: false });
            (node.required ?? []).forEach(key => expect(Object.keys(node.properties ?? {})).toContain(key));
          }
          (node.enum ?? []).forEach(value => expect(typeof value).toBe('string'));
        });
      }
    }
  });

  it.each(UPMADE_CANVAS_TOOLS.map(definition => definition.name))('runs %s with its example wherever it is offered', async name => {
    const definition = UPMADE_CANVAS_TOOLS.find(candidate => candidate.name === name)!;
    for (const env of ENVS.filter(candidate => isCanvasToolOffered(definition, candidate))) {
      const actor = fakeActor(env);
      const answer = JSON.parse(await bindCanvasTool(actor, definition, env.options).run(definition.example));
      expect({ name, kind: env.kind, invalid: answer.reason === 'invalid-input' ? answer.message : undefined }).toEqual({ name, kind: env.kind, invalid: undefined });
    }
  });

  it('offers undo and redo only to agents, as the history executor refuses actors working as the user', () => {
    expect(AGENT_TOOL_SPECS.undo!.actors).toEqual(['agent']);
    expect(AGENT_TOOL_SPECS.redo!.actors).toEqual(['agent']);
  });

  it('takes enums from the runtime constants', () => {
    expect(AGENTIC_ANCHORS).toEqual(Object.keys(AGENTIC_ANCHOR_FACTORS));
    expect(AGENTIC_SHAPE_TYPES).toEqual(Object.values(ShapeType));
    const move = agentToolInputSchema(AGENT_TOOL_SPECS.moveObject!) as any;
    expect(move.properties.align.enum).toEqual(AGENTIC_ANCHORS);
    expect((agentToolInputSchema(AGENT_TOOL_SPECS.resizeObject!) as any).properties.handle.enum).toEqual(AGENTIC_RESIZE_HANDLES);
    expect((agentToolInputSchema(AGENT_TOOL_SPECS.createShape!) as any).properties.shapeType.enum).toEqual(AGENTIC_SHAPE_TYPES);
    expect((agentToolInputSchema(AGENT_TOOL_SPECS.connect!) as any).properties.style.properties.arrows.properties.end.properties.style.enum).toEqual(
      AGENTIC_ARROW_HEAD_STYLES,
    );
  });

  it.each(specs.map(([type]) => type))('accepts the %s example and refuses it without a required field', type => {
    const example = AGENT_TOOL_SPECS[type]!.example as Record<string, unknown>;
    const validate = getAgenticActionExecutor(type)!.validate;
    expect(() => validate({ ...example, type } as any)).not.toThrow();

    const schema = agentToolInputSchema(AGENT_TOOL_SPECS[type]!);
    for (const key of schema.required ?? []) {
      const { [key]: _removed, ...rest } = example;
      expect(() => validate({ ...rest, type } as any)).toThrow();
    }
  });
});
