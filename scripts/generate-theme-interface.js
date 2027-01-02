/**
 * Script to find all CSS variables (--upmade-*) in the core, engine and editor sources
 * and add the missing ones to the UpmadeTheme interface in theme.interface.ts.
 *
 * Variables of a known category become keys of that category. What the interface has already stays as it is, with its
 * comments: a key that no source reads is only reported, because removing it breaks the themes of apps that set it.
 *
 * Usage: node scripts/generate-theme-interface.js
 */

const fs = require('fs');
const path = require('path');
const ts = require('typescript');

// Configuration
const CORE_SOURCE_DIR = path.join(__dirname, '../libs/core/src');
const ENGINE_SOURCE_DIR = path.join(__dirname, '../libs/engine/core/src');
const EDITOR_SOURCE_DIR = path.join(__dirname, '../libs/editor/core/src');
const THEME_INTERFACE_PATH = path.join(CORE_SOURCE_DIR, 'interfaces', 'theme.interface.ts');
const SOURCE_FILE_PATTERN = /(?<!\.spec|\.d)\.(css|tsx|ts)$/;
// Complete names only: not the start of a name that is put together at runtime, nor `--upmade-dialog-*` in a comment.
const CSS_VARIABLE_PATTERN = /--upmade-([a-z0-9]+(?:-[a-z0-9]+)*)(?![a-zA-Z0-9-])/g;

// Known categories based on component structure
const KNOWN_CATEGORIES = [
  'global',
  'engine',
  'snap',
  'toolbar',
  'tooltip',
  'context-menu',
  'menu',
  'slide-toggle',
  'split-button',
  'dropdown',
  'opacity-slider',
  'stroke-size',
  'line-endings',
  'utility-panel',
  'color-palette',
  'submenu',
  'portal',
  'more-menu',
  'back-to-content',
  'numeric-input',
  'text-input',
  'pill-tabs',
  'shape-fill',
  'settings',
  'notification-card',
  'dialog',
  'export',
  'master-detail',
  'editor',
  'font-size',
  'selection',
  'checkerboard',
  'button',
  'avatar',
  'active-users',
  'share-dialog',
  'login-dialog',
  'current-user-dialog',
  'awareness',
  'watermark',
  'zoom-panel',
  'chat-box',
  'sync-indicator',
  'titlebar',
  'titlebar-menu',
  'widget-menu',
  'element-highlight',
  'loading-placeholder',
  'object',
  'object-appear',
  'dynamic-object',
  'image',
  'iframe',
  'text'
];

// Variables that the components set themselves, so a theme can't.
const INTERNAL_VARIABLES = [
  '--upmade-editor-chat-box-keyboard-bottom',
  '--upmade-iframe-default-cursor',
  '--upmade-iframe-pointer-cursor',
  '--upmade-object-appear-index',
  '--upmade-selection-resize-handle-visibility',
  '--upmade-titlebar-agent-color'
];

/**
 * Recursively find all source files in a directory
 */
function findSourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return findSourceFiles(fullPath);
    }
    return SOURCE_FILE_PATTERN.test(entry.name) ? [fullPath] : [];
  });
}

/**
 * Collect the names of the CSS variables that the sources mention
 */
function findVariables() {
  const files = [CORE_SOURCE_DIR, ENGINE_SOURCE_DIR, EDITOR_SOURCE_DIR].flatMap(findSourceFiles);
  const matches = files.flatMap(file => fs.readFileSync(file, 'utf-8').match(CSS_VARIABLE_PATTERN) ?? []);
  return new Set(matches);
}

/**
 * Determine the category for a CSS variable: the longest one that its name starts with
 */
function getCategoryForVariable(variable) {
  return [...KNOWN_CATEGORIES]
    .sort((a, b) => b.length - a.length)
    .find(category => variable.startsWith(`--upmade-${category}-`));
}

function toCamelCase(name) {
  return name.replace(/-([a-z0-9])/g, (_, letter) => letter.toUpperCase());
}

/**
 * Convert the key of a theme to kebab-case, in the same way as ThemeHelper.camelToKebab
 */
function toKebabCase(key) {
  return key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/**
 * Read the categories of the current interface: their comments and the text of their keys
 */
function readThemeInterface(source) {
  const file = ts.createSourceFile(THEME_INTERFACE_PATH, source, ts.ScriptTarget.Latest, true);
  const declaration = file.statements.find(node => ts.isInterfaceDeclaration(node) && node.name.text === 'UpmadeTheme');
  const groups = declaration.members.filter(member => member.type && ts.isTypeLiteralNode(member.type));
  const getComment = node => source.slice(node.getFullStart(), node.getStart()).trim();

  const categories = new Map(
    groups.map(group => [
      toKebabCase(group.name.text),
      {
        comment: getComment(group),
        keys: new Map(group.type.members.map(key => [key.name.text, key.getFullText().trim()])),
      },
    ]),
  );

  return { categories, start: groups[0].getFullStart(), end: groups[groups.length - 1].end };
}

/**
 * Generate the text of the categories, global first, then alphabetically
 */
function generateCategories(categories) {
  const byName = ([a], [b]) => Number(b === 'global') - Number(a === 'global') || a.localeCompare(b);

  return [...categories].sort(byName).map(([category, { comment, keys }]) => {
    const label = category.replace(/-/g, ' ');
    const lines = [...keys.keys()].sort().map(key => `    ${keys.get(key)}`);
    return [
      '\n',
      `  ${comment || `/** ${label.charAt(0).toUpperCase() + label.slice(1)} variables */`}`,
      `  ${toCamelCase(category)}?: {`,
      ...lines,
      '  };',
    ].join('\n');
  }).join('');
}

function printList(title, names) {
  if (names.length) {
    console.log(`\n${title}\n${names.sort().map(name => `  ${name}`).join('\n')}`);
  }
}

/**
 * Main execution
 */
function main() {
  const source = fs.readFileSync(THEME_INTERFACE_PATH, 'utf-8');
  const { categories, start, end } = readThemeInterface(source);
  const variables = findVariables();
  const added = [];
  const ignored = [];

  for (const variable of variables) {
    const category = getCategoryForVariable(variable);
    if (!category || INTERNAL_VARIABLES.includes(variable)) {
      ignored.push(variable);
      continue;
    }

    if (!categories.has(category)) {
      categories.set(category, { comment: '', keys: new Map() });
    }
    const { keys } = categories.get(category);
    const key = toCamelCase(variable.slice(`--upmade-${category}-`.length));
    if (!keys.has(key)) {
      keys.set(key, `${key}?: string;`);
      added.push(`${toCamelCase(category)}.${key}`);
    }
  }

  const unused = [...categories].flatMap(([category, { keys }]) =>
    [...keys.keys()].map(key => `--upmade-${category}-${toKebabCase(key)}`).filter(variable => !variables.has(variable)),
  );

  fs.writeFileSync(THEME_INTERFACE_PATH, source.slice(0, start) + generateCategories(categories) + source.slice(end), 'utf-8');

  printList('Not part of the theme (internal, or no known category):', ignored);
  printList('In the theme, but not read by any source:', unused);
  printList('Added:', added);
  console.log(`\nUpdated ${path.relative(process.cwd(), THEME_INTERFACE_PATH)}: ${added.length} new keys in ${categories.size} categories`);
}

main();
