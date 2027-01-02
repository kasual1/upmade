import { dereference, format, validate, type OutputUnit, type Schema } from '@cfworker/json-schema';

/** What the checks found. Each entry is one sentence that starts with where it is. */
export interface Report {
  /** What doesn't work on a board. */
  problems: string[];
  /** What works, but should be looked at. */
  warnings: string[];
  /** What would be good to have. */
  hints: string[];
}

/** Returns what is wrong with a value, one sentence per mistake. */
export type ValueCheck = (value: unknown, path: string) => string[];

const DRAFT = '2020-12';
const DIALECT = `https://json-schema.org/draft/${DRAFT}/schema`;

/** The board compares every item of such a list with every other one, each time the list changes. */
const MAX_UNIQUE_ITEMS = 1000;
const MAX_MISTAKES = 3;

const TYPES = ['array', 'boolean', 'integer', 'null', 'number', 'object', 'string'];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isSchema = (value: unknown) => isObject(value) || typeof value === 'boolean';
const isText = (value: unknown) => typeof value === 'string';
const isListOf = (isItem: (value: unknown) => boolean) => (value: unknown) =>
  Array.isArray(value) && value.every(isItem) && new Set(value).size === value.length;
const isType = (value: unknown) => TYPES.includes(value as string);
const isNameList = isListOf(isText);

/** What values can be. */
const KINDS = {
  schema: { label: 'a schema', fits: isSchema },
  schemas: { label: 'a list of schemas', fits: (value: unknown) => Array.isArray(value) && value.length > 0 },
  schemasByName: { label: 'an object with schemas', fits: isObject },
  text: { label: 'a text', fits: isText },
  number: { label: 'a number', fits: (value: unknown) => Number.isFinite(value) },
  positive: { label: 'a number above 0', fits: (value: unknown) => Number.isFinite(value) && (value as number) > 0 },
  count: {
    label: 'a whole number from 0',
    fits: (value: unknown) => Number.isInteger(value) && (value as number) >= 0,
  },
  flag: { label: 'true or false', fits: (value: unknown) => typeof value === 'boolean' },
  names: { label: 'a list of different names', fits: isNameList },
  namesByName: {
    label: 'an object with lists of names',
    fits: (value: unknown) => isObject(value) && Object.values(value).every(isNameList),
  },
  list: { label: 'a list', fits: Array.isArray },
  type: {
    label: `one or several of ${TYPES.join(', ')}`,
    fits: (value: unknown) => isType(value) || (isListOf(isType)(value) && (value as unknown[]).length > 0),
  },
  any: { label: 'anything', fits: () => true },
};

/** The keywords of JSON Schema 2020-12, which is what the board supports, by what their values have to be. */
const KEYWORDS = new Map<string, keyof typeof KINDS>(
  (
    [
      [
        'schema',
        'additionalProperties contains contentSchema else if items not propertyNames then unevaluatedItems unevaluatedProperties',
      ],
      ['schemas', 'allOf anyOf oneOf prefixItems'],
      ['schemasByName', '$defs dependentSchemas patternProperties properties'],
      [
        'text',
        '$anchor $comment $dynamicAnchor $dynamicRef $id $ref $schema contentEncoding contentMediaType description format pattern title',
      ],
      ['number', 'exclusiveMaximum exclusiveMinimum maximum minimum'],
      ['positive', 'multipleOf'],
      ['count', 'maxContains maxItems maxLength maxProperties minContains minItems minLength minProperties'],
      ['flag', 'deprecated readOnly uniqueItems writeOnly'],
      ['names', 'required'],
      ['namesByName', 'dependentRequired'],
      ['list', 'enum examples'],
      ['type', 'type'],
      ['any', 'const default'],
    ] as const
  ).flatMap(([kind, names]) => names.split(' ').map(name => [name, kind] as const)),
);

/** What to write in place of keywords of older drafts and of OpenAPI. */
const REPLACEMENTS: Record<string, string> = {
  $recursiveAnchor: '"$dynamicAnchor"',
  $recursiveRef: '"$dynamicRef"',
  additionalItems: '"items" next to "prefixItems"',
  definitions: '"$defs"',
  dependencies: '"dependentRequired" or "dependentSchemas"',
  id: '"$id"',
  nullable: 'a list such as ["string", "null"] in "type"',
};

const quote = (value: unknown) => JSON.stringify(value);

/**
 * Checks a schema and returns a function that checks values like the board does, or `null` if the schema can't be used.
 * References and the branches of `oneOf` are checked with the definition.
 */
export function checkSchema(schema: object, path: string, report: Report): ValueCheck | null {
  const mistakes = report.problems.length;
  checkKeywords(schema as Record<string, unknown>, path, report);
  if (report.problems.length > mistakes) {
    return null;
  }

  // A copy, because the library adds properties to it and definitions are frozen.
  const root = JSON.parse(JSON.stringify(schema)) as Schema;
  let lookup: Record<string, Schema | boolean>;
  try {
    lookup = dereference(root);
  } catch (error) {
    report.problems.push(`${path} can't be used. ${(error as Error).message}`);
    return null;
  }
  for (const reference of findCircularReferences(lookup)) {
    report.problems.push(`${path} has the reference ${quote(reference)}, which leads back to itself.`);
  }
  if (report.problems.length > mistakes) {
    return null;
  }
  return (value, valuePath) => {
    const { errors } = validate(value, root, DRAFT, lookup, false);
    const sentences = [...new Set(errors.filter(isCause).map(unit => toSentence(unit, valuePath)))];
    const more = sentences.length - MAX_MISTAKES;
    return more > 0
      ? [...sentences.slice(0, MAX_MISTAKES), `${valuePath} has ${more} more mistakes like these.`]
      : sentences;
  };
}

/** Where a schema has lists of objects. It must be one that `checkSchema` can use. */
export function findObjectLists(schema: object, path: string): string[] {
  const lookup = dereference(JSON.parse(JSON.stringify(schema)) as Schema);
  const allowsObjects = (node: unknown): boolean =>
    isObject(node) &&
    ([node['type']].flat().includes('object') ||
      getSchemasOfSameValue(node, lookup).some(({ target }) => allowsObjects(target)));
  return Object.entries(lookup)
    .filter(([, node]) => typeof node === 'object' && allowsObjects(node.items))
    .map(([uri]) => path + decodeURIComponent(uri.slice(uri.indexOf('#') + 1)).replaceAll('/', '.'));
}

function checkKeywords(schema: Record<string, unknown>, path: string, report: Report): void {
  const { problems, warnings } = report;
  for (const [keyword, value] of Object.entries(schema)) {
    const keywordPath = `${path}.${keyword}`;
    const kind = KEYWORDS.get(keyword);
    if (!kind) {
      if (Object.hasOwn(REPLACEMENTS, keyword)) {
        warnings.push(`${keywordPath} is not part of JSON Schema ${DRAFT}. Use ${REPLACEMENTS[keyword]}.`);
      } else if (!keyword.startsWith('x-')) {
        warnings.push(`${keywordPath} is not a keyword of JSON Schema ${DRAFT}, so it has no effect.`);
      }
      continue;
    }
    const { label, fits } = KINDS[kind];
    if (!fits(value)) {
      const isOldTuple = keyword === 'items' && Array.isArray(value);
      problems.push(`${keywordPath} must be ${label}.${isOldTuple ? ' Use "prefixItems" for a list of schemas.' : ''}`);
      continue;
    }
    if (kind === 'schema') {
      checkChild(value, keywordPath, report);
    } else if (kind === 'schemas') {
      (value as unknown[]).forEach((child, index) => checkChild(child, `${keywordPath}[${index}]`, report));
    } else if (kind === 'schemasByName') {
      Object.entries(value as object).forEach(([name, child]) => checkChild(child, `${keywordPath}.${name}`, report));
    }
  }

  const { $schema: dialect, format: formatName, maxItems, pattern, patternProperties, uniqueItems } = schema;
  if (typeof dialect === 'string' && dialect.replace(/#$/, '') !== DIALECT) {
    problems.push(`${path}.$schema must be "${DIALECT}". The board supports no other version.`);
  }
  if (typeof formatName === 'string' && !Object.hasOwn(format, formatName)) {
    warnings.push(`${path}.format is ${quote(formatName)}, which is unknown, so it has no effect.`);
  }
  if (uniqueItems === true && !((maxItems as number) <= MAX_UNIQUE_ITEMS)) {
    warnings.push(
      `${path}.uniqueItems is slow for long lists. Add a "maxItems" of at most ${MAX_UNIQUE_ITEMS}, or use an object with ids in place of the list.`,
    );
  }
  for (const source of [pattern, ...Object.keys(isObject(patternProperties) ? patternProperties : {})]) {
    if (typeof source === 'string') {
      try {
        new RegExp(source, 'u');
      } catch (error) {
        problems.push(`${path} has an invalid pattern. ${(error as Error).message}.`);
      }
    }
  }
}

function checkChild(child: unknown, path: string, report: Report): void {
  if (isObject(child)) {
    checkKeywords(child, path, report);
  } else if (!isSchema(child)) {
    report.problems.push(`${path} must be ${KINDS.schema.label}.`);
  }
}

/** The schemas that have to fit the same value as this one, with the reference that leads to them, if it is one. */
function getSchemasOfSameValue(
  node: Schema,
  lookup: Record<string, Schema | boolean>,
): { target: Schema | boolean | undefined; reference?: string }[] {
  const { $ref: reference, allOf = [], anyOf = [], oneOf = [], dependentSchemas = {} } = node;
  return [
    ...(reference === undefined ? [] : [{ target: lookup[node.__absolute_ref__ ?? reference], reference }]),
    ...[...allOf, ...anyOf, ...oneOf, ...Object.values(dependentSchemas)].map(target => ({ target })),
    ...[node.if, node.then, node.else, node.not].map(target => ({ target })),
  ];
}

/** References that lead back to themselves without a step into the value, so checking a value would never end. */
function findCircularReferences(lookup: Record<string, Schema | boolean>): Set<string> {
  const circular = new Set<string>();
  const finished = new Set<Schema>();
  const visit = (node: Schema | boolean | undefined, parents: { node: Schema; reference?: string }[]) => {
    if (typeof node !== 'object' || finished.has(node)) {
      return;
    }
    for (const { target, reference } of getSchemasOfSameValue(node, lookup)) {
      const path = [...parents, { node, reference }];
      const start = path.findIndex(parent => parent.node === target);
      if (start < 0) {
        visit(target, path);
      } else {
        // A schema can't contain itself, so at least one of these steps is a reference.
        circular.add(path.slice(start).find(step => step.reference !== undefined)!.reference!);
      }
    }
    finished.add(node);
  };
  Object.values(lookup).forEach(node => visit(node, []));
  return circular;
}

/** The library also reports everything around a mistake. */
const isCause = ({ keyword, keywordLocation }: OutputUnit, index: number, units: readonly OutputUnit[]): boolean => {
  const next = units[index + 1];
  return keyword !== 'false' && !next?.keywordLocation.startsWith(`${keywordLocation}/`);
};

function toSentence({ instanceLocation, error }: OutputUnit, path: string): string {
  return `${path}${decodeURIComponent(instanceLocation.slice(1))} doesn't match its schema. ${error}`;
}
