import { UPMADE_WIDGET_LIMITS } from './protocol';
import { toErrorData } from './shared/errors';
import { copyJson, copyJsonObject, isObject } from './shared/json';

export interface UpmadeWidgetValidationOptions {
  /** Allows ids that start with `upmade.`. For the official packages only. */
  official?: boolean;
}

const MAX_ID = 64;
const MAX_TITLE = 60;
const MAX_DESCRIPTION = 200;
const MAX_REASON = 200;
const MAX_ACTION_DESCRIPTION = 1000;
const MAX_INSTRUCTIONS = 4000;

const ID = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/;
const ACTION = /^[a-z][a-z0-9_]*$/;
const EXPORT = /^[a-z][a-z0-9_-]*$/;
const SERVICE = /^[a-z][a-z0-9-]*$/;
const RESOURCE = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
const ICON = /^(?:data:image\/|[a-zA-Z][a-zA-Z0-9_-]*$)/;
const LOCALE = /^[a-z]{2,3}(?:-[a-zA-Z0-9]+)*$/;
const EXTENSION = /^[a-z0-9]+(?:\.[a-z0-9]+)*$/;
const MIME_TYPE = /^[a-z]+\/[a-z0-9][a-z0-9.+-]*$/;
const HOST =
  /^(?=[^:]{1,253}(?::|$))[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*(?::\d{1,5})?$/;

/** Keywords of JSON Schema by where their schemas are. */
const SCHEMA_KEYWORDS = new Set(
  'additionalProperties contains else if items not propertyNames then unevaluatedItems unevaluatedProperties'.split(
    ' ',
  ),
);
const SCHEMA_LISTS = new Set(['allOf', 'anyOf', 'oneOf', 'prefixItems']);
const SCHEMA_MAPS = new Set(['$defs', 'dependentSchemas', 'patternProperties', 'properties']);

/**
 * Checks what an author passes to `defineWidget`, or a built definition. Returns one message per problem, each
 * starting with the path, e.g. `size.width must be a positive number.` An empty list means that all is well.
 */
export function validateWidgetConfig(config: unknown, options: UpmadeWidgetValidationOptions = {}): string[] {
  const problems: string[] = [];
  const check = (isValid: boolean, path: string, message: string): boolean => {
    if (!isValid) {
      problems.push(`${path} ${message}`);
    }
    return isValid;
  };

  const text = (value: unknown, path: string, maxLength: number) => {
    if (check(typeof value === 'string' && value.trim() !== '', path, 'must be a text.')) {
      const { length } = value as string;
      check(length <= maxLength, path, `has ${length} characters. At most ${maxLength} are allowed.`);
    }
  };

  const localized = (value: unknown, path: string, maxLength: number) => {
    if (!isObject(value)) {
      text(value, path, maxLength);
      return;
    }
    check(Object.hasOwn(value, 'en'), path, 'needs an English text in "en".');
    for (const [locale, translation] of Object.entries(value)) {
      check(LOCALE.test(locale), `${path}.${locale}`, 'is not a locale such as "de" or "de-AT".');
      text(translation, `${path}.${locale}`, maxLength);
    }
  };

  /** Calls `visit` for each entry of an optional object. */
  const entries = (
    value: unknown,
    path: string,
    pattern: RegExp,
    visit: (entry: Record<string, unknown>, path: string) => void,
  ) => {
    if (value === undefined || !check(isObject(value), path, 'must be an object.')) {
      return;
    }
    for (const [name, entry] of Object.entries(value as object)) {
      const entryPath = `${path}.${name}`;
      check(pattern.test(name), entryPath, `must have a name that matches ${pattern.source}.`);
      if (check(isObject(entry), entryPath, 'must be an object.')) {
        visit(entry, entryPath);
      }
    }
  };

  const schema = (value: unknown, path: string, { optional = false, object = true } = {}) => {
    if (value === undefined && optional) {
      return;
    }
    if (!check(isObject(value), path, 'must be a JSON Schema.')) {
      return;
    }
    const root = value as Record<string, unknown>;
    try {
      copyJson(root, true);
    } catch (error) {
      check(false, path, `must be JSON: ${toErrorData(error).message}`);
      return;
    }
    check(!object || root['type'] === 'object', path, 'must have "type": "object".');
    checkSubschemas(root, path, root, check);
  };

  if (!isObject(config)) {
    return ['The widget must be an object.'];
  }
  const { id, title, description, icon, size, data, agents, permissions } = config;

  if (
    check(typeof id === 'string' && ID.test(id), 'id', 'must be lowercase and have a dot, such as "acme.checklist".')
  ) {
    check((id as string).length <= MAX_ID, 'id', `must have at most ${MAX_ID} characters.`);
    check(options.official === true || !(id as string).startsWith('upmade.'), 'id', 'must not start with "upmade.".');
  }
  localized(title, 'title', MAX_TITLE);
  localized(description, 'description', MAX_DESCRIPTION);
  check(
    icon === undefined || (typeof icon === 'string' && ICON.test(icon)),
    'icon',
    'must be a "data:image/" URL or the name of a built-in icon.',
  );

  if (check(isObject(size), 'size', 'must be an object with "width" and "height".')) {
    const sizes = size as Record<string, unknown>;
    for (const side of ['width', 'height']) {
      const minimum = `min${side[0]!.toUpperCase()}${side.slice(1)}`;
      const isPositive = (value: unknown) => Number.isFinite(value) && (value as number) > 0;
      const isSet = check(isPositive(sizes[side]), `size.${side}`, 'must be a positive number.');
      if (sizes[minimum] !== undefined) {
        check(isPositive(sizes[minimum]), `size.${minimum}`, 'must be a positive number.');
        check(
          !isSet || !(Number(sizes[minimum]) > Number(sizes[side])),
          `size.${minimum}`,
          `is larger than size.${side}.`,
        );
      }
    }
  }

  // What `defineWidget` makes of an author's config has both.
  const isBuilt = 'content' in config && !('entry' in config);
  if (isBuilt) {
    check(typeof config['content'] === 'function', 'content', 'must be a function that loads the code.');
    check(typeof config['version'] === 'string' && config['version'] !== '', 'version', 'must be a text.');
  } else {
    check(isRelativePath(config['entry']), 'entry', 'must be a relative path, such as "./src/main.ts".');
  }
  const { resources } = config;
  if (resources !== undefined && check(isObject(resources), 'resources', 'must be an object.')) {
    for (const [name, resource] of Object.entries(resources as object)) {
      check(RESOURCE.test(name), `resources.${name}`, `must have a name that matches ${RESOURCE.source}.`);
      if (isBuilt) {
        check(typeof resource === 'function', `resources.${name}`, 'must be a function that loads the file.');
      } else {
        check(
          isRelativePath(resource),
          `resources.${name}`,
          'must be a relative path, such as "./src/pdf.ts", or a file in an npm package, such as "library/engine.wasm".',
        );
      }
    }
  }

  if (check(isObject(data), 'data', 'must be an object with "version", "schema" and "initial".')) {
    const { version, schema: dataSchema, initial } = data as Record<string, unknown>;
    check(Number.isInteger(version) && (version as number) >= 1, 'data.version', 'must be a whole number from 1.');
    schema(dataSchema, 'data.schema');
    try {
      copyJsonObject(initial, false);
    } catch (error) {
      check(false, 'data.initial', `is not valid: ${toErrorData(error).message}`);
    }
  }

  entries(config['actions'], 'actions', ACTION, (action, path) => {
    const { timeoutMs, examples, annotations } = action;
    if (action['title'] !== undefined) {
      localized(action['title'], `${path}.title`, MAX_TITLE);
    }
    text(action['description'], `${path}.description`, MAX_ACTION_DESCRIPTION);
    schema(action['inputSchema'], `${path}.inputSchema`);
    schema(action['outputSchema'], `${path}.outputSchema`, { optional: true, object: false });
    check(annotations === undefined || isObject(annotations), `${path}.annotations`, 'must be an object.');
    const longest = UPMADE_WIDGET_LIMITS.actionTimeMax;
    check(
      timeoutMs === undefined ||
        (Number.isInteger(timeoutMs) && (timeoutMs as number) > 0 && (timeoutMs as number) <= longest),
      `${path}.timeoutMs`,
      `must be a whole number from 1 to ${longest}.`,
    );
    if (examples !== undefined && check(Array.isArray(examples), `${path}.examples`, 'must be a list of inputs.')) {
      (examples as unknown[]).forEach((example, index) => {
        try {
          copyJsonObject(example, true);
        } catch (error) {
          check(false, `${path}.examples[${index}]`, `is not valid: ${toErrorData(error).message}`);
        }
      });
    }
  });

  entries(config['exports'], 'exports', EXPORT, ({ title: name, extension, mimeType }, path) => {
    localized(name, `${path}.title`, MAX_TITLE);
    check(
      typeof extension === 'string' && EXTENSION.test(extension),
      `${path}.extension`,
      'must be lowercase without a leading dot, such as "csv".',
    );
    check(
      typeof mimeType === 'string' && MIME_TYPE.test(mimeType),
      `${path}.mimeType`,
      'must be a type such as "text/csv".',
    );
  });

  if (agents !== undefined && check(isObject(agents), 'agents', 'must be an object.')) {
    const { instructions, data: access } = agents as Record<string, unknown>;
    if (instructions !== undefined) {
      text(instructions, 'agents.instructions', MAX_INSTRUCTIONS);
    }
    check(
      access === undefined || ['write', 'read', 'none'].includes(access as string),
      'agents.data',
      'must be "write", "read" or "none".',
    );
  }

  if (permissions !== undefined && check(isObject(permissions), 'permissions', 'must be an object.')) {
    const { network, services } = permissions as Record<string, unknown>;
    if (network !== undefined && check(Array.isArray(network), 'permissions.network', 'must be a list.')) {
      (network as unknown[]).forEach((server, index) => {
        const path = `permissions.network[${index}]`;
        if (check(isObject(server), path, 'must be an object with "host" and "reason".')) {
          const { host, reason } = server as Record<string, unknown>;
          check(isHost(host), `${path}.host`, 'must be a host name with an optional port, such as "api.acme.com".');
          text(reason, `${path}.reason`, MAX_REASON);
        }
      });
    }
    entries(services, 'permissions.services', SERVICE, (service, path) => {
      text(service['reason'], `${path}.reason`, MAX_REASON);
      schema(service['inputSchema'], `${path}.inputSchema`, { optional: true, object: false });
      schema(service['outputSchema'], `${path}.outputSchema`, { optional: true, object: false });
    });
  }
  return problems;
}

const isRelativePath = (value: unknown): boolean =>
  typeof value === 'string' && value !== '' && !/^(?:[\\/]|[a-zA-Z][a-zA-Z0-9+.-]*:)/.test(value);

const isHost = (value: unknown): boolean =>
  typeof value === 'string' && HOST.test(value) && Number(value.split(':')[1] ?? 1) <= 65535;

/** The schema a local `$ref` points to, or `undefined`. */
function resolveReference(root: Record<string, unknown>, reference: unknown): unknown {
  if (typeof reference !== 'string' || !/^#(?:\/|$)/.test(reference)) {
    return undefined;
  }
  return reference
    .split('/')
    .slice(1)
    .map(key => key.replaceAll('~1', '/').replaceAll('~0', '~'))
    .reduce<unknown>(
      (value, key) =>
        (isObject(value) || Array.isArray(value)) && Object.hasOwn(value, key)
          ? (value as Record<string, unknown>)[key]
          : undefined,
      root,
    );
}

/** Checks references and `oneOf` in all schemas inside `schema`. */
function checkSubschemas(
  schema: Record<string, unknown>,
  path: string,
  root: Record<string, unknown>,
  check: (isValid: boolean, path: string, message: string) => boolean,
): void {
  const { $ref: reference } = schema;
  if (reference !== undefined) {
    const isFound = resolveReference(root, reference) !== undefined;
    check(isFound, `${path}.$ref`, `points to "${reference}", which is not in this schema.`);
  }
  for (const [keyword, value] of Object.entries(schema)) {
    const children: [string, unknown][] = SCHEMA_KEYWORDS.has(keyword)
      ? [[keyword, value]]
      : SCHEMA_LISTS.has(keyword) && Array.isArray(value)
        ? value.map((child, index) => [`${keyword}[${index}]`, child])
        : SCHEMA_MAPS.has(keyword) && isObject(value)
          ? Object.entries(value).map(([name, child]) => [`${keyword}.${name}`, child])
          : [];
    for (const [name, child] of children) {
      if (isObject(child)) {
        checkSubschemas(child, `${path}.${name}`, root, check);
      }
    }
    if (keyword === 'oneOf' && Array.isArray(value)) {
      check(
        hasDiscriminator(value.map(branch => (isObject(branch) && resolveReference(root, branch['$ref'])) || branch)),
        `${path}.oneOf`,
        'needs a property with a different "const" in each of its objects, such as "kind".',
      );
    }
  }
}

/** Whether one property tells the object schemas among `branches` apart. Other types need nothing. */
function hasDiscriminator(branches: unknown[]): boolean {
  const properties = branches.flatMap(branch =>
    isObject(branch) && (branch['type'] === 'object' || isObject(branch['properties']))
      ? [branch['properties'] ?? {}]
      : [],
  ) as Record<string, { const?: unknown } | undefined>[];
  return (
    properties.length < 2 ||
    Object.keys(properties[0]!).some(key => {
      const values = properties.map(each => (Object.hasOwn(each, key) ? each[key]?.const : undefined));
      return values.every(value => value !== undefined) && new Set(values).size === values.length;
    })
  );
}
