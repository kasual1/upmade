import { dereference, validate, type OutputUnit, type Schema } from '@cfworker/json-schema';
import type { UpmadeJsonSchema } from '../interfaces/widget.interface';
import { JsonHelper, type JsonObject, type JsonPath, type JsonValue } from './json.helper';

/** Why a value doesn't match its schema. */
export interface JsonSchemaError {
  /** A short sentence that names the value, such as `"items.a.text" must be a string.` */
  message: string;
  /** Where the value is, as a JSON Pointer. */
  path: string;
}

type SchemaNode = Schema | boolean;

interface CompiledSchema {
  root: SchemaNode;
  /** Every part of the schema by its URI, for references. */
  lookup: Record<string, SchemaNode>;
  /** Whether the value of a key can be checked alone. The target of a dynamic reference depends on the way to it. */
  divisible: boolean;
}

interface Problem {
  path: JsonPath;
  /** The rest of the sentence after the value's name. */
  reason: string;
  /**
   * `false` if the problem may only follow from another one, for example in a branch of `oneOf` that wasn't meant.
   * It isn't reported then, but still counts as known when it is the only one left after a change.
   */
  certain: boolean;
}

const DRAFT = '2020-12';

/** More don't help anyone to correct a value. */
const MAX_ERRORS = 10;

/** Longest value or pattern quoted in a message. */
const MAX_QUOTE_LENGTH = 200;

/** Longest list of allowed values in a message. */
const MAX_LIST_LENGTH = 1_000;

/** Keywords that look at an object as a whole, so that a change of one key can make any other key invalid. */
const WHOLE_OBJECT_KEYWORDS = [
  '$ref',
  'const',
  'enum',
  'not',
  'anyOf',
  'allOf',
  'oneOf',
  'if',
  'dependentRequired',
  'dependentSchemas',
  'dependencies',
  'unevaluatedProperties',
];

/** Keywords that don't change what a reference next to them means. */
const ANNOTATIONS = new Set(['$ref', '$comment', 'title', 'description', 'default', 'examples', 'deprecated']);

const TYPE_LABELS: Record<string, string> = {
  array: 'an array',
  boolean: 'true or false',
  integer: 'a whole number',
  null: 'null',
  number: 'a number',
  object: 'an object',
  string: 'a string',
};

const compiledSchemas = new WeakMap<object, CompiledSchema>();

/**
 * Checks JSON against a JSON Schema (2020-12). Schemas are prepared once per object, so they must not change.
 * Throws if the schema itself is broken.
 */
export class JsonSchemaHelper {
  /** Checks a whole value. `root` names it in messages, for example `input`. Returns at most 10 errors. */
  static validate(schema: UpmadeJsonSchema, value: JsonValue, root?: string): JsonSchemaError[] {
    const compiled = compile(schema);
    return toErrors(check(compiled, compiled.root, value, []), root);
  }

  /**
   * Checks an object after a change and returns only errors that weren't there before. `patches` are merge patches
   * that turned `before` into `after`; only what they touch is checked. Returns at most 10 errors.
   */
  static validateChange(
    schema: UpmadeJsonSchema,
    before: JsonObject,
    after: JsonObject,
    patches: readonly JsonObject[],
  ): JsonSchemaError[] {
    const compiled = compile(schema);
    return toErrors(checkChange(compiled, compiled.root, before, after, compiled.divisible ? patches : null, []));
  }
}

function compile(schema: UpmadeJsonSchema): CompiledSchema {
  let compiled = compiledSchemas.get(schema);
  if (!compiled) {
    // A copy, because the library adds properties to it and definitions are frozen.
    const text = JSON.stringify(schema);
    const root: SchemaNode = JSON.parse(text);
    const lookup = dereference(root);
    Object.values(lookup).forEach(node => assertUsable(node, lookup));
    compiled = { root, lookup, divisible: !/"\$(dynamic|recursive)Ref"/.test(text) };
    compiledSchemas.set(schema, compiled);
  }
  return compiled;
}

/** Finds mistakes that would otherwise only surface with certain values. */
function assertUsable(node: SchemaNode, lookup: CompiledSchema['lookup']): void {
  if (typeof node === 'boolean') {
    return;
  }
  const visited = new Set<SchemaNode>();
  for (let target: SchemaNode = node; typeof target === 'object' && typeof target.$ref === 'string'; ) {
    visited.add(target);
    const next: SchemaNode | undefined = lookup[target.__absolute_ref__ ?? target.$ref];
    if (next === undefined) {
      throw new Error(`The schema refers to "${target.$ref}", which doesn't exist.`);
    }
    if (visited.has(next)) {
      throw new Error(`The schema's reference "${target.$ref}" leads back to itself.`);
    }
    target = next;
  }
  for (const pattern of [node.pattern, ...Object.keys(node.patternProperties ?? {})]) {
    if (typeof pattern === 'string') {
      try {
        new RegExp(pattern, 'u');
      } catch {
        throw new Error(`The schema's pattern "${pattern}" is not a valid regular expression.`);
      }
    }
  }
}

/** Follows references that have nothing but descriptions next to them. */
function resolve(compiled: CompiledSchema, schema: SchemaNode): SchemaNode {
  let node = schema;
  while (typeof node === 'object' && typeof node.$ref === 'string' && Object.keys(node).every(key => ANNOTATIONS.has(key))) {
    node = compiled.lookup[node.__absolute_ref__ ?? node.$ref];
  }
  return node;
}

/** Problems that a change caused. Without `patches`, the value is checked as a whole. */
function checkChange(
  compiled: CompiledSchema,
  schema: SchemaNode,
  before: JsonValue | undefined,
  after: JsonValue,
  patches: readonly JsonValue[] | null,
  path: JsonPath,
): Problem[] {
  if (before === after) {
    return [];
  }
  const node = resolve(compiled, schema);
  if (
    typeof node === 'object' &&
    patches?.every(JsonHelper.isObject) &&
    JsonHelper.isObject(before) &&
    JsonHelper.isObject(after) &&
    !WHOLE_OBJECT_KEYWORDS.some(keyword => node[keyword] !== undefined)
  ) {
    return checkChangedKeys(compiled, node, before, after, patches as readonly JsonObject[], path);
  }
  const problems = check(compiled, node, after, path).filter(problem => problem.certain);
  if (problems.length === 0 || before === undefined) {
    return problems;
  }
  const known = new Set(check(compiled, node, before, path).map(toId));
  return problems.filter(problem => !known.has(toId(problem)));
}

function checkChangedKeys(
  compiled: CompiledSchema,
  schema: Schema,
  before: JsonObject,
  after: JsonObject,
  patches: readonly JsonObject[],
  path: JsonPath,
): Problem[] {
  const problems: Problem[] = [];
  const touched = new Set(patches.flatMap(patch => Object.keys(patch)));
  const { minProperties, maxProperties } = schema;
  // Counting the keys of a large object takes long, and most changes don't add or remove any.
  const growth = [...touched].reduce(
    (sum, key) => sum + Number(Object.hasOwn(after, key)) - Number(Object.hasOwn(before, key)),
    0,
  );
  if (growth !== 0 && (minProperties !== undefined || maxProperties !== undefined)) {
    const countBefore = Object.keys(before).length;
    const countAfter = countBefore + growth;
    if (countAfter < minProperties! && countBefore >= minProperties!) {
      problems.push({ path, reason: atLeast(minProperties!, 'entry', 'entries'), certain: true });
    }
    if (countAfter > maxProperties! && countBefore <= maxProperties!) {
      problems.push({ path, reason: atMost(maxProperties!, 'entry', 'entries'), certain: true });
    }
  }

  for (const key of touched) {
    const valueBefore = JsonHelper.get(before, key);
    const valueAfter = JsonHelper.get(after, key);
    const keyPath = [...path, key];
    if (valueAfter === undefined) {
      if (valueBefore !== undefined && schema.required?.includes(key)) {
        problems.push({ path: keyPath, reason: 'is required', certain: true });
      }
      continue;
    }
    if (valueBefore === undefined && schema.propertyNames !== undefined) {
      problems.push(...checkName(compiled, schema.propertyNames, keyPath));
    }
    const patchesBelow = patches.filter(patch => Object.hasOwn(patch, key)).map(patch => patch[key]);
    for (const child of schemasForKey(schema, key)) {
      problems.push(...checkChange(compiled, child, valueBefore, valueAfter, patchesBelow, keyPath));
    }
  }
  return problems;
}

function schemasForKey(schema: Schema, key: string): SchemaNode[] {
  const schemas = Object.entries(schema.patternProperties ?? {})
    .filter(([pattern]) => new RegExp(pattern, 'u').test(key))
    .map(([, child]) => child);
  if (schema.properties && Object.hasOwn(schema.properties, key)) {
    schemas.unshift(schema.properties[key]);
  }
  return schemas.length === 0 && schema.additionalProperties !== undefined ? [schema.additionalProperties] : schemas;
}

/** All problems of a value, including uncertain ones. */
function check(compiled: CompiledSchema, schema: SchemaNode, value: JsonValue, path: JsonPath): Problem[] {
  const dynamicScope = compiled.divisible ? null : [];
  const run = (stopAtFirst: boolean) =>
    validate(value, schema, DRAFT, compiled.lookup, stopAtFirst, null, '#', '#', undefined, dynamicScope).errors;
  let units: OutputUnit[];
  try {
    units = run(false);
  } catch (error) {
    // The library passes errors on as arguments, which fails for tens of thousands.
    if (!(error instanceof RangeError)) {
      throw error;
    }
    units = run(true);
  }
  return units.length > 0 ? new ProblemReader(compiled, schema, value, path).read(units) : [];
}

function checkName(compiled: CompiledSchema, schema: SchemaNode, path: JsonPath): Problem[] {
  const [problem] = check(compiled, schema, String(path[path.length - 1]), []);
  return problem ? [{ path, reason: toNameReason(problem), certain: true }] : [];
}

/**
 * Turns the output of the library into problems. The output is a flat list, in which the errors of a part follow
 * the error of the whole. A location there is a URI fragment with a JSON Pointer.
 */
class ProblemReader {
  private readonly _problems = new Map<string, Problem>();
  private readonly _masked = new Map<string, boolean>();

  constructor(
    private readonly _compiled: CompiledSchema,
    private readonly _schema: SchemaNode,
    private readonly _value: JsonValue,
    private readonly _basePath: JsonPath,
  ) {}

  read(units: OutputUnit[]): Problem[] {
    this.readUnits(withoutPartialMatches(units), true);
    return [...this._problems.values()];
  }

  private readUnits(units: readonly OutputUnit[], certain: boolean): void {
    for (let index = 0; index < units.length; index++) {
      const unit = units[index];
      const below = PARTS_KEYWORDS.has(unit.keyword) ? unitsBelow(units, index) : [];
      switch (unit.keyword) {
        case 'oneOf':
        case 'anyOf':
          this.readUnion(unit, below, certain);
          break;
        case 'propertyNames':
          this.readName(below, certain);
          break;
        case 'unevaluatedProperties':
        case 'unevaluatedItems':
          this.readUnits(below, certain && !this.isMasked(units, index));
          break;
        default:
          this.readUnit(unit, certain);
      }
      index += below.length;
    }
  }

  private readUnit(unit: OutputUnit, certain: boolean): void {
    const { path, value } = this.locate(unit);
    if (unit.keyword === 'false') {
      this.add({ path, reason: 'is not allowed', certain });
      return;
    }
    const schema = this.schemaOf(unit);
    for (const { key, reason } of missingKeys(unit.keyword, schema, value)) {
      this.add({ path: [...path, key], reason, certain });
    }
    const reason = toReason(unit.keyword, schema);
    if (reason) {
      this.add({ path, reason, certain });
    }
  }

  /** The value's name is checked like a string of its own, so its problems have to say that they are about the name. */
  private readName(units: readonly OutputUnit[], certain: boolean): void {
    const reader = new ProblemReader(this._compiled, this._schema, this._value, this._basePath);
    reader.readUnits(units, true);
    const [problem] = reader._problems.values();
    if (problem) {
      this.add({ path: problem.path, reason: toNameReason(problem), certain });
    }
  }

  /** Reports only the branch that was meant, because one wrong value leads to errors in every branch. */
  private readUnion(unit: OutputUnit, below: readonly OutputUnit[], certain: boolean): void {
    const { path, value } = this.locate(unit);
    const schemas: SchemaNode[] = this.schemaOf(unit)[unit.keyword] ?? [];
    const branches: UnionBranch[] = [];
    for (const branchUnit of below) {
      const index = Number(branchUnit.keywordLocation.slice(unit.keywordLocation.length + 1).split('/')[0]);
      let branch = branches[branches.length - 1];
      // The error of the schema `false` has no location of its own.
      if (!branch || (branch.index !== index && branchUnit.keyword !== 'false')) {
        branch = { index, schema: schemas[index], units: [] };
        branches.push(branch);
      }
      branch.units.push(branchUnit);
    }

    const verdict: Problem | UnionBranch =
      unit.keyword === 'oneOf' && branches.length < schemas.length
        ? { path, reason: 'matches more than one of the allowed forms', certain }
        : this.judgeUnion(branches, path, value, unit.instanceLocation);
    branches.forEach(branch => this.readUnits(branch.units, certain && branch === verdict));
    if ('reason' in verdict) {
      this.add({ ...verdict, certain });
    }
  }

  /** The one branch that was meant, or what is wrong with the value if that can't be told. */
  private judgeUnion(
    branches: readonly UnionBranch[],
    path: JsonPath,
    value: JsonValue | undefined,
    location: string,
  ): Problem | UnionBranch {
    let candidates = branches;
    const discriminator = this.findDiscriminator(branches);
    if (discriminator && JsonHelper.isObject(value)) {
      const { key, values } = discriminator;
      const keyPath = [...path, key];
      if (Object.hasOwn(value, key)) {
        candidates = branches.filter((_, index) => values[index].includes(value[key]));
        if (candidates.length === 0) {
          return { path: keyPath, reason: oneOf(values.flat()), certain: true };
        }
      } else if (branches.every(({ units }) => units.some(unit => this.requires(unit, location, key)))) {
        return { path: keyPath, reason: 'is required', certain: true };
      }
    }

    const typeUnits = new Map<UnionBranch, OutputUnit>();
    for (const branch of candidates) {
      const unit = branch.units.find(({ keyword, instanceLocation }) => keyword === 'type' && instanceLocation === location);
      if (unit) {
        typeUnits.set(branch, unit);
      }
    }
    const fitting = candidates.filter(branch => !typeUnits.has(branch));
    if (fitting.length === 1) {
      return fitting[0];
    }
    if (fitting.length === 0) {
      return { path, reason: mustBe([...typeUnits.values()].flatMap(unit => this.schemaOf(unit).type ?? [])), certain: true };
    }
    const values = candidates.map(({ schema }) => allowedValues(resolve(this._compiled, schema)));
    return {
      path,
      reason: values.every(allowed => allowed.length > 0) ? oneOf(values.flat()) : 'does not match any of the allowed forms',
      certain: true,
    };
  }

  /** The key whose value tells the branches apart, such as `kind`, with the values each branch allows. */
  private findDiscriminator(branches: readonly UnionBranch[]): { key: string; values: JsonValue[][] } | undefined {
    const [first] = branches;
    for (const key of first ? this.keysWithFixedValues(first.schema) : []) {
      const values = branches.map(({ schema }) => this.fixedValues(schema, key));
      if (values.every(allowed => allowed.length > 0) && new Set(values.flat()).size > values[0].length) {
        return { key, values };
      }
    }
    return undefined;
  }

  private keysWithFixedValues(schema: SchemaNode): string[] {
    return this.withParts(schema).flatMap(part =>
      Object.keys(part.properties ?? {}).filter(key => this.fixedValues(schema, key).length > 0),
    );
  }

  private fixedValues(schema: SchemaNode, key: string): JsonValue[] {
    for (const part of this.withParts(schema)) {
      if (part.properties && Object.hasOwn(part.properties, key)) {
        const values = allowedValues(resolve(this._compiled, part.properties[key]));
        if (values.length > 0) {
          return values;
        }
      }
    }
    return [];
  }

  /** A schema and what it includes with `allOf`. */
  private withParts(schema: SchemaNode): Schema[] {
    const node = resolve(this._compiled, schema);
    if (typeof node === 'boolean') {
      return [];
    }
    const parts = (node.allOf ?? []).map(part => resolve(this._compiled, part));
    return [node, ...parts.filter((part): part is Schema => typeof part === 'object')];
  }

  private requires(unit: OutputUnit, location: string, key: string): boolean {
    return (
      unit.keyword === 'required' &&
      unit.instanceLocation === location &&
      this.schemaOf(unit).required?.includes(key) === true
    );
  }

  /** Any other problem below the same part makes the library take described keys for undescribed ones. */
  private isMasked(units: readonly OutputUnit[], index: number): boolean {
    const { keyword, keywordLocation, instanceLocation } = units[index];
    const id = `${keywordLocation} ${instanceLocation}`;
    let masked = this._masked.get(id);
    if (masked === undefined) {
      const part = keywordLocation.slice(0, -keyword.length);
      masked = units
        .slice(0, index)
        .some(
          unit =>
            unit.keywordLocation.startsWith(part) &&
            unit.keywordLocation.slice(part.length).includes('/') &&
            `${unit.instanceLocation}/`.startsWith(`${instanceLocation}/`),
        );
      this._masked.set(id, masked);
    }
    return masked;
  }

  private add(problem: Problem): void {
    const id = toId(problem);
    if (problem.certain || !this._problems.has(id)) {
      this._problems.set(id, problem);
    }
  }

  private locate(unit: OutputUnit): { path: JsonPath; value: JsonValue | undefined } {
    const path: (string | number)[] = [...this._basePath];
    let value: JsonValue | undefined = this._value;
    for (const step of stepsOf(unit.instanceLocation)) {
      const isArray = Array.isArray(value);
      path.push(isArray ? Number(step) : step);
      value = isArray ? value[Number(step)] : JsonHelper.isObject(value) ? JsonHelper.get(value, step) : undefined;
    }
    return { path, value };
  }

  /** The part of the schema that has the keyword of this error. */
  private schemaOf(unit: OutputUnit): Schema {
    let node: any = this._schema;
    for (const step of stepsOf(unit.keywordLocation).slice(0, -1)) {
      // A property can be called "$ref" as well.
      const isReference = step === '$ref' && typeof node?.$ref === 'string';
      node = isReference ? this._compiled.lookup[node.__absolute_ref__ ?? node.$ref] : node?.[step];
    }
    // Unknown below a dynamic reference.
    return node ?? {};
  }
}

/** The errors of one branch of `oneOf` or `anyOf`. */
interface UnionBranch {
  index: number;
  schema: SchemaNode;
  units: OutputUnit[];
}

/** Keywords whose errors are followed by errors of their parts that need a closer look. */
const PARTS_KEYWORDS = new Set(['oneOf', 'anyOf', 'propertyNames', 'unevaluatedProperties', 'unevaluatedItems', 'contains']);

function unitsBelow(units: readonly OutputUnit[], index: number): OutputUnit[] {
  const prefix = `${units[index].keywordLocation}/`;
  let end = index + 1;
  // The library gives the error of the schema `false` the location of the value.
  while (end < units.length && (units[end].keyword === 'false' || units[end].keywordLocation.startsWith(prefix))) {
    end++;
  }
  return units.slice(index + 1, end);
}

/** Leaves out the errors of single items before `minContains`: not every item has to match. */
function withoutPartialMatches(units: OutputUnit[]): OutputUnit[] {
  const counts = units.filter(unit => unit.keyword === 'minContains');
  return counts.length === 0
    ? units
    : units.filter(
        unit =>
          !counts.some(
            count =>
              unit.keywordLocation.startsWith(count.keywordLocation.replace(/minContains$/, 'contains/')) &&
              unit.instanceLocation.startsWith(`${count.instanceLocation}/`),
          ),
      );
}

function stepsOf(location: string): string[] {
  return location
    .split('/')
    .slice(1)
    .map(step => {
      try {
        return JsonHelper.unescapeKey(decodeURIComponent(step));
      } catch {
        return step;
      }
    });
}

function allowedValues(schema: SchemaNode): JsonValue[] {
  if (typeof schema === 'boolean') {
    return [];
  }
  return schema.const !== undefined ? [schema.const] : (schema.enum ?? []);
}

function missingKeys(keyword: string, schema: Schema, value: JsonValue | undefined): { key: string; reason: string }[] {
  if (!JsonHelper.isObject(value)) {
    return [];
  }
  if (keyword === 'required') {
    const missing = (schema.required ?? []).filter(key => !Object.hasOwn(value, key));
    return missing.map(key => ({ key, reason: 'is required' }));
  }
  if (keyword === 'dependentRequired' || keyword === 'dependencies') {
    return Object.entries(schema[keyword] ?? {}).flatMap(([key, needed]) =>
      Array.isArray(needed) && Object.hasOwn(value, key)
        ? needed
            .filter(other => !Object.hasOwn(value, other))
            .map(other => ({ key: other, reason: `is required next to ${quote(key)}` }))
        : [],
    );
  }
  return [];
}

/** What is wrong with a value, or `undefined` for errors that only say that a part has an error. */
function toReason(keyword: string, schema: Schema): string | undefined {
  const limit = schema[keyword];
  switch (keyword) {
    case 'type':
      return mustBe([limit ?? []].flat());
    case 'const':
      return oneOf([limit]);
    case 'enum':
      return oneOf(limit ?? []);
    case 'minimum':
      return `must be at least ${limit}`;
    case 'maximum':
      return `must be at most ${limit}`;
    case 'exclusiveMinimum':
      return `must be greater than ${limit}`;
    case 'exclusiveMaximum':
      return `must be less than ${limit}`;
    case 'multipleOf':
      return `must be a multiple of ${limit}`;
    case 'minLength':
      return limit === 1 ? 'must not be empty' : atLeast(limit, 'character', 'characters');
    case 'maxLength':
      return atMost(limit, 'character', 'characters');
    case 'pattern':
      return `must match the pattern ${shorten(String(limit))}`;
    case 'format':
      return `must have the format ${quote(limit)}`;
    case 'minItems':
      return atLeast(limit, 'item', 'items');
    case 'maxItems':
      return atMost(limit, 'item', 'items');
    case 'uniqueItems':
      return 'must not contain the same item twice';
    case 'contains':
      return 'must have at least 1 item of the required form';
    case 'minContains':
      return `${atLeast(limit, 'item', 'items')} of the required form`;
    case 'maxContains':
      return `${atMost(limit, 'item', 'items')} of the given form`;
    case 'minProperties':
      return atLeast(limit, 'entry', 'entries');
    case 'maxProperties':
      return atMost(limit, 'entry', 'entries');
    case 'not':
      return 'has a form that is not allowed';
    default:
      return undefined;
  }
}

function toNameReason(problem: Problem): string {
  return problem.reason === 'is not allowed' ? problem.reason : `is not an allowed name: it ${problem.reason}`;
}

function atLeast(count: number, one: string, many: string): string {
  return `must have at least ${count} ${count === 1 ? one : many}`;
}

function atMost(count: number, one: string, many: string): string {
  return `must have at most ${count} ${count === 1 ? one : many}`;
}

function mustBe(types: readonly string[]): string {
  const labels = [...new Set(types)].map(type => TYPE_LABELS[type] ?? type);
  const last = labels.pop();
  return `must be ${labels.length > 0 ? `${labels.join(', ')} or ${last}` : last}`;
}

function oneOf(values: readonly JsonValue[]): string {
  const unique = [...new Set(values.map(quote))];
  let length = 0;
  const shown = unique.filter(value => (length += value.length + 2) <= MAX_LIST_LENGTH);
  const rest = unique.length - shown.length;
  return `must be ${unique.length > 1 ? 'one of ' : ''}${shown.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}`;
}

function quote(value: unknown): string {
  return shorten(JSON.stringify(value));
}

function shorten(text: string): string {
  return text.length > MAX_QUOTE_LENGTH ? `${text.slice(0, MAX_QUOTE_LENGTH)}…` : text;
}

function toId({ path, reason }: Problem): string {
  return `${JsonHelper.toPointer(path)} ${reason}`;
}

function toErrors(problems: readonly Problem[], root?: string): JsonSchemaError[] {
  const reported = new Map(problems.filter(problem => problem.certain).map(problem => [toId(problem), problem]));
  return [...reported.values()].slice(0, MAX_ERRORS).map(({ path, reason }) => ({
    message: `"${JsonHelper.toLabel(path, root)}" ${reason}.`,
    path: JsonHelper.toPointer(path),
  }));
}
