import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cp, mkdtemp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parseTemplate } from '@angular/compiler';
import ts from 'typescript';
import { compileScript, compileTemplate, parse as parseVue } from '@vue/compiler-sfc';
import { runBrowserSmoke } from './browser-smoke.mjs';
import { smokeWidgetDevServer } from './widget-dev-smoke.mjs';

// Packs the publishable Upmade packages, adds each starter in fixtures/ to its own temporary app and checks
// that every starter compiles against the packed packages and runs in a browser. Also creates and builds widgets
// with the packed kit.
const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDirectory, '../..');
const fixturesRoot = path.join(scriptDirectory, 'fixtures');
// Inside the repository, so the temporary apps resolve React, Vue, Angular and Vite from its node_modules.
const validationRoot = path.join(scriptDirectory, '.validation');
await mkdir(validationRoot, { recursive: true });
const temporaryDirectory = await mkdtemp(path.join(validationRoot, 'templates-'));

function run(command, args, cwd, timeout) {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', shell: process.platform === 'win32', timeout });
  if (result.error || result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed: ${result.error || result.stderr || result.stdout}`);
  }
  return result.stdout.trim();
}

function diagnosticsText(diagnostics) {
  return diagnostics.map(diagnostic => {
    const location = diagnostic.file && diagnostic.start !== undefined
      ? `${diagnostic.file.fileName}:${diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start).line + 1}: `
      : '';
    return `${location}${ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')}`;
  }).join('\n');
}

function checkErrors(errors, label) {
  if (errors.length) throw new Error(`${label} failed:\n${errors.join('\n')}`);
}

function normalizePackResult(result) {
  if (Array.isArray(result)) return result[0];
  if (result && typeof result === 'object' && 'filename' in result) return result;
  if (result && typeof result === 'object') return Object.values(result)[0];
  return undefined;
}

function verifyPackResultFormats() {
  const metadata = { filename: 'upmade.tgz' };
  assert.equal(normalizePackResult([metadata]), metadata, 'npm array pack output should be supported');
  assert.equal(normalizePackResult({ '@upmade/core': metadata }), metadata, 'npm keyed pack output should be supported');
  assert.equal(normalizePackResult(metadata), metadata, 'direct pack metadata should be supported');
}

async function packDependency(name, relativeDirectory) {
  const packageDirectory = path.join(repositoryRoot, relativeDirectory);
  const packedResult = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', temporaryDirectory], packageDirectory));
  const packed = normalizePackResult(packedResult);
  if (!packed?.filename) throw new Error(`npm pack returned no tarball metadata for ${name}.`);
  const archive = path.join(temporaryDirectory, packed.filename);
  const stagingDirectory = path.join(temporaryDirectory, 'unpacked', name);
  await mkdir(stagingDirectory, { recursive: true });
  execFileSync('tar', ['-xzf', archive, '-C', stagingDirectory], { stdio: 'pipe' });

  const targetDirectory = name.startsWith('@')
    ? path.join(temporaryDirectory, 'node_modules', ...name.split('/'))
    : path.join(temporaryDirectory, 'node_modules', '@upmade', name);
  await mkdir(path.dirname(targetDirectory), { recursive: true });
  await rename(path.join(stagingDirectory, 'package'), targetDirectory);
  const manifest = JSON.parse(await readFile(path.join(targetDirectory, 'package.json'), 'utf8'));
  const declarationPath = manifest.types ?? manifest.typings ?? manifest.exports?.['.']?.types;
  if (!name.startsWith('@stencil/')) {
    assert(declarationPath, `${name} package does not declare TypeScript declarations`);
    await readFile(path.join(targetDirectory, ...declarationPath.split('/')));
  }
  return { archive, directory: targetDirectory };
}

/** Every file below a directory, relative to it and with forward slashes. */
async function listFiles(directory, prefix = '') {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await listFiles(path.join(directory, entry.name), relative));
    else files.push(relative);
  }
  return files.sort();
}

function typecheckGeneratedFiles(sourceFiles) {
  const program = ts.createProgram(sourceFiles, {
    strict: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    experimentalDecorators: true,
    types: ['node'],
    noEmit: true,
  });
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length) throw new Error(`Generated template typecheck failed:\n${diagnosticsText(diagnostics)}`);
}

/**
 * The modules a bundle loads: import and export-from declarations, import() and require() calls (also esbuild's
 * __require shim), and node: specifiers anywhere. Read from the syntax tree, so comments and strings don't count.
 */
function moduleLoads(file, source) {
  const loads = [];
  const visit = node => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
      loads.push(node.getText());
    } else if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const isRequire = ts.isIdentifier(callee) && /^(__)?require$/.test(callee.text);
      if (isRequire || callee.kind === ts.SyntaxKind.ImportKeyword) loads.push(node.getText());
    } else if (ts.isStringLiteralLike(node) && node.text.startsWith('node:')) {
      loads.push(node.getText());
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS));
  return loads;
}

/** Runs a fake model through the packed handler: one chat request, answered with exactly two NDJSON lines. */
const serverSmokeCheck = `
async function check(server) {
  const handler = server.createChatHandler({
    model: {
      provider: 'fake',
      model: 'fake',
      async *stream() {
        yield { type: 'text-delta', text: 'hi' };
        yield { type: 'finish', stopReason: 'end' };
      },
    },
  });
  const response = await handler(new Request('http://localhost/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      version: 1,
      mode: 'user',
      messages: [{ role: 'user', parts: [{ type: 'text', text: 'hi' }] }],
      tools: [],
    }),
  }));
  const body = await response.text();
  assert.equal(response.status, 200, body);
  assert.match(response.headers.get('content-type') ?? '', /^application\\/x-ndjson\\b/);
  assert(body.endsWith('\\n'), \`The answer should end with a newline: \${JSON.stringify(body)}\`);
  assert.deepEqual(body.slice(0, -1).split('\\n').map(line => JSON.parse(line)), [
    { type: 'text-delta', text: 'hi' },
    { type: 'finish', stopReason: 'end' },
  ]);
}
`;

const serverSmokeScripts = {
  'server-smoke.mjs': `import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as server from '@upmade/server';
${serverSmokeCheck}
// Both builds export the same API, and errors of one are recognised by the other: an app can load both.
const required = createRequire(import.meta.url)('@upmade/server');
assert.deepEqual(Object.keys(required).sort(), Object.keys(server).sort());
assert(server.isUpmadeChatError(new required.UpmadeChatError('Busy.', 429)));
await check(server);
`,
  'server-smoke.cjs': `'use strict';
const assert = require('node:assert/strict');
const server = require('@upmade/server');
${serverSmokeCheck}
check(server).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
`,
};

/** Uses the public API as an app would; the @ts-expect-error lines fail if the declarations lose their types. */
const serverUsageSource = `import {
  anthropic,
  createChatHandler,
  gemini,
  isUpmadeChatError,
  openai,
  UPMADE_CHAT_PROTOCOL_VERSION,
  UpmadeChatError,
  type UpmadeChatHandler,
  type UpmadeChatModel,
  type UpmadeChatRequest,
  type UpmadeChatStreamEvent,
  type UpmadeChatUsage,
  type UpmadeNodeRequest,
  type UpmadeNodeResponse,
} from '@upmade/server';

const echo: UpmadeChatModel = {
  provider: 'echo',
  model: 'echo-1',
  async *stream(request: UpmadeChatRequest, { signal }): AsyncIterable<UpmadeChatStreamEvent> {
    if (!signal.aborted) yield { type: 'text-delta', text: \`\${request.messages.length} messages\` };
    yield { type: 'finish', stopReason: 'end' };
  },
};

const models: UpmadeChatModel[] = [
  anthropic('claude-sonnet-4-5', { fallbackModels: ['claude-haiku-4-5'], maxTokens: 8000 }),
  openai('gpt-5-mini', { baseURL: 'https://llm.example.com/v1', headers: { 'x-team': 'upmade' } }),
  gemini('gemini-3-flash-preview', {
    apiKey: 'key',
    params: { temperature: 0.2 },
    fetch: (url, init) => fetch(url, init),
  }),
  echo,
];

const chat: UpmadeChatHandler<{ userId: string }> = createChatHandler<{ userId: string }>({
  model: models[0],
  instructions: 'Keep answers short.',
  limits: { maxBodyBytes: 512_000, maxMessages: 120, maxTools: 40, allowImageUrls: false },
  stream: { commitAfterMs: 45_000, heartbeatMs: 0 },
  onRequest(request, { userId }) {
    if (!userId) throw new UpmadeChatError('Sign in to chat.', 401);
    if (request.version !== UPMADE_CHAT_PROTOCOL_VERSION) throw new UpmadeChatError('Update the app.', 400);
    return { ...request, tools: request.tools.slice(0, 10) };
  },
  onUsage(usage: UpmadeChatUsage, { userId }) {
    console.log(userId, usage.model, usage.inputTokens + usage.outputTokens, usage.cachedInputTokens ?? 0);
  },
  onRetry: retry => console.log(retry.reason, retry.retryInMs ?? retry.nextModel),
  onError: error => console.error(isUpmadeChatError(error) ? \`\${error.status} \${error.retryAfter ?? ''}\` : error),
});

export function POST(request: Request): Promise<Response> {
  return chat(request, { userId: 'user-1' });
}

export function expressRoute(req: UpmadeNodeRequest, res: UpmadeNodeResponse): Promise<void> {
  return chat.node(req, res, { userId: 'user-1' }, { body: { version: 1 } });
}

export const anonymous = (request: Request): Promise<Response> => createChatHandler({ model: echo })(request);

// @ts-expect-error The context is required when the handler declares one.
chat(new Request('http://localhost/api/chat'));
// @ts-expect-error Adapters need a model name.
gemini();
`;

/**
 * Type-checks the usage file against the installed declarations, with their own files checked too: as a Web app
 * (bundler resolution, DOM, no Node types: Workers, Next.js, Deno) and as a Node app without DOM types (NodeNext,
 * once as CommonJS and once as an ES module, like a Nest API).
 */
function typecheckServerUsage(directory) {
  const usageFile = path.join(directory, 'server-usage.ts');
  const setups = [
    ['Web', [usageFile], {
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      types: [],
    }],
    ['Node', [usageFile, path.join(directory, 'server-usage.mts')], {
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      lib: ['lib.es2022.d.ts'],
      types: ['node'],
      // The smoke directory is outside the repository, which provides @types/node.
      typeRoots: [path.join(repositoryRoot, 'node_modules', '@types')],
    }],
  ];
  for (const [label, rootNames, options] of setups) {
    const program = ts.createProgram(rootNames, {
      strict: true,
      skipLibCheck: false,
      skipDefaultLibCheck: true,
      target: ts.ScriptTarget.ES2022,
      noEmit: true,
      ...options,
    });
    const diagnostics = ts.getPreEmitDiagnostics(program);
    if (diagnostics.length) {
      throw new Error(`@upmade/server ${label} typecheck failed:\n${diagnosticsText(diagnostics)}`);
    }
  }
}

/**
 * Installs the packed @upmade/server in a directory outside the repository, so nothing can resolve from the
 * monorepo's node_modules, and checks that the bundles load no other module (no node: built-ins, which edge
 * runtimes lack), that a fake model answers through both builds, and that the declarations type-check.
 */
async function smokeServerPackage(archive) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'upmade-server-'));
  try {
    const smokeManifest = { name: 'server-smoke', private: true };
    await writeFile(path.join(directory, 'package.json'), `${JSON.stringify(smokeManifest)}\n`, 'utf8');
    run('npm', ['install', archive, '--no-audit', '--no-fund'], directory);
    const packageDirectory = path.join(directory, 'node_modules', '@upmade', 'server');
    const manifest = JSON.parse(await readFile(path.join(packageDirectory, 'package.json'), 'utf8'));
    for (const bundle of ['dist/esm/index.mjs', 'dist/cjs/index.cjs']) {
      const file = path.join(packageDirectory, ...bundle.split('/'));
      const loads = moduleLoads(file, await readFile(file, 'utf8'));
      checkErrors(loads.map(load => `${bundle} loads another module: ${load}`), '@upmade/server bundle check');
    }
    for (const [file, source] of Object.entries(serverSmokeScripts)) {
      await writeFile(path.join(directory, file), source, 'utf8');
      run('node', [file], directory, 60_000);
    }
    await writeFile(path.join(directory, 'server-usage.ts'), serverUsageSource, 'utf8');
    await writeFile(path.join(directory, 'server-usage.mts'), serverUsageSource, 'utf8');
    typecheckServerUsage(directory);
    console.log(`Smoke-tested packed @upmade/server ${manifest.version}: imported and required, it answers a chat `
      + 'request, loads no other module and its declarations type-check.');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

/** Loads all parts of the widgets in the given packages, like a board does. */
const widgetSmokeScript = `import assert from 'node:assert/strict';
import { isWidgetDefinition } from '@upmade/widget';

for (const name of process.argv.slice(2)) {
  const widgets = Object.values(await import(name));
  assert(widgets.length > 0, \`\${name} exports nothing\`);
  for (const widget of widgets) {
    assert(isWidgetDefinition(widget), \`\${name} exports something that is not a widget\`);
    assert((await widget.content()).script, \`\${widget.id} has no script\`);
    for (const [resource, load] of Object.entries(widget.resources ?? {})) {
      assert((await load()).length > 0, \`\${widget.id} has an empty resource "\${resource}"\`);
    }
  }
}
`;

/**
 * Creates a widget for each framework with the packed kit, outside the repository, so nothing can resolve from the
 * monorepo's node_modules. Checks, tests, builds and packs each, and loads them and our own widgets in an app.
 */
async function smokeWidgetPackages(packed) {
  const archives = names => names.map(name => packed.get(name).archive);
  const directory = await mkdtemp(path.join(os.tmpdir(), 'upmade-widgets-'));
  try {
    const appDirectory = path.join(directory, 'app');
    await mkdir(appDirectory);
    await writeFile(path.join(appDirectory, 'package.json'), '{ "name": "widget-smoke", "private": true }\n', 'utf8');
    await writeFile(path.join(appDirectory, 'smoke.mjs'), widgetSmokeScript, 'utf8');
    const install = (files, cwd, ...options) => run('npm', ['install', ...files, ...options, '--no-audit', '--no-fund'], cwd);
    install(archives(['widget', 'widget-kit', 'widget-document', 'widget-spreadsheet']), appDirectory);

    const names = ['@upmade/widget-document', '@upmade/widget-spreadsheet'];
    for (const framework of ['vanilla', 'react', 'vue', 'svelte']) {
      const name = `acme-widget-${framework}-list`;
      const widgetDirectory = path.join(directory, name);
      run('npx', ['upmade-widget', 'init', `../${name}`, '--framework', framework], appDirectory);
      install(archives(['widget', 'widget-kit']), widgetDirectory, '--no-save');
      for (const script of ['typecheck', 'test', 'build']) run('npm', ['run', script], widgetDirectory, 120_000);
      run('npm', ['run', 'check', '--', '--strict'], widgetDirectory, 120_000);
      await smokeWidgetDevServer(widgetDirectory, framework);
      const pack = run('npm', ['pack', '--json'], widgetDirectory);
      install([path.join(widgetDirectory, normalizePackResult(JSON.parse(pack)).filename)], appDirectory);
      names.push(name);
    }
    run('node', ['smoke.mjs', ...names], appDirectory, 60_000);
    console.log(`Smoke-tested packed @upmade/widget-kit: created, checked, tested, built and `
      + `changed a widget in the dev server for 4 frameworks, and `
      + `loaded ${names.length} widget packages.`);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function main() {
  verifyPackResultFormats();
  const engineManifest = JSON.parse(await readFile(path.join(repositoryRoot, 'libs/engine/core/package.json'), 'utf8'));
  const release = engineManifest.version;
  if (typeof release !== 'string' || release.length === 0) {
    throw new Error('The engine package manifest does not declare a release version.');
  }
  const vuePackageRequire = createRequire(path.join(repositoryRoot, 'libs/engine/vue/package.json'));
  const vueRuntimePackage = path.resolve(path.dirname(vuePackageRequire.resolve('@stencil/vue-output-target/runtime')), '..');
  const packages = [
    ['core', 'libs/core'],
    ['engine', 'libs/engine/core'],
    ['editor', 'libs/editor/core'],
    ['angular-engine', 'libs/engine/angular/dist/lib'],
    ['react-engine', 'libs/engine/react'],
    ['vue-engine', 'libs/engine/vue'],
    ['angular-editor', 'libs/editor/angular/dist/lib'],
    ['react-editor', 'libs/editor/react'],
    ['vue-editor', 'libs/editor/vue'],
    ['server', 'libs/server'],
    ['widget', 'libs/widget'],
    ['widget-kit', 'libs/widget-kit'],
    ['widget-document', 'libs/widgets/document'],
    ['widget-spreadsheet', 'libs/widgets/spreadsheet'],
    ['@stencil/vue-output-target', path.relative(repositoryRoot, vueRuntimePackage)],
  ];
  const packed = new Map();
  for (const [name, directory] of packages) packed.set(name, await packDependency(name, directory));
  await smokeServerPackage(packed.get('server').archive);
  await smokeWidgetPackages(packed);

  const contexts = [];
  const generatedSources = [];
  const combinations = [
    ['angular', 'editor'],
    ['angular', 'engine'],
    ['react', 'editor'],
    ['react', 'engine'],
    ['vue', 'editor'],
    ['vue', 'engine'],
  ];

  for (const [framework, component] of combinations) {
    const appDirectory = path.join(temporaryDirectory, 'apps', `${framework}-${component}`);
    const fixtureDirectory = path.join(fixturesRoot, `${framework}-${component}`);
    await cp(fixtureDirectory, appDirectory, { recursive: true });
    const generated = (await listFiles(fixtureDirectory)).map(file => path.join(appDirectory, ...file.split('/')));
    assert(generated.length > 0, `${fixtureDirectory} holds no starter files`);

    for (const file of generated.filter(candidate => candidate.endsWith('.html'))) {
      const template = parseTemplate(await readFile(file, 'utf8'), file);
      checkErrors((template.errors ?? []).map(String), file);
    }

    if (framework === 'vue') {
      const file = generated.find(candidate => candidate.endsWith('.vue'));
      assert(file, `${framework} ${component} template file was not generated`);
      const source = await readFile(file, 'utf8');
      const parsed = parseVue(source, { filename: file });
      checkErrors(parsed.errors.map(String), file);
      assert(parsed.descriptor.scriptSetup, `${file} is missing <script setup lang="ts">`);
      const script = compileScript(parsed.descriptor, { id: `${framework}-${component}` });
      const template = compileTemplate({
        source: parsed.descriptor.template?.content ?? '',
        filename: file,
        id: `${framework}-${component}`,
        compilerOptions: { bindingMetadata: script.bindings },
      });
      checkErrors(template.errors.map(String), file);
      const typecheckFile = `${file}.ts`;
      await writeFile(typecheckFile, script.content, 'utf8');
      generatedSources.push(typecheckFile);
    } else {
      generatedSources.push(...generated.filter(file => /\.(tsx?|ts)$/.test(file)));
    }
    contexts.push({ framework, component, files: generated });
  }

  typecheckGeneratedFiles(generatedSources);
  console.log(`Validated ${contexts.length} starters against packed Upmade ${release} packages: Angular, React and Vue editor/engine templates compile.`);
  await runBrowserSmoke(contexts, temporaryDirectory);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await rm(temporaryDirectory, { recursive: true, force: true });
}
