import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { UpmadeWidgetBuildError } from '../errors.js';
import type { PackageJson } from './package-json.js';

/** The options of the package's tsconfig.json, or sensible ones if it has none. */
function getCompilerOptions(root: string): ts.CompilerOptions {
  const file = path.join(root, 'tsconfig.json');
  const options: ts.CompilerOptions = ts.sys.fileExists(file)
    ? ts.parseJsonConfigFileContent(ts.readConfigFile(file, ts.sys.readFile).config, ts.sys, root).options
    : {
        strict: true,
        skipLibCheck: true,
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
      };
  return {
    ...options,
    allowJs: true,
    noEmit: false,
    declaration: true,
    emitDeclarationOnly: true,
    declarationMap: false,
    composite: false,
    incremental: false,
    isolatedDeclarations: false,
    tsBuildInfoFile: undefined,
    rootDir: undefined,
    outDir: undefined,
    declarationDir: undefined,
  };
}

/**
 * The types of `widget.config.ts` and of all files they come from, by path below `dist`. Relative imports get file
 * extensions, so that the types also work in apps that resolve modules like Node.
 */
export function createDeclarations(
  root: string,
  file: string,
  { dependencies, peerDependencies }: PackageJson,
): { files: Map<string, string>; warnings: string[] } {
  // TypeScript uses slashes on Windows too.
  const configFile = file.replaceAll('\\', '/');
  const options = getCompilerOptions(root);
  const host = ts.createCompilerHost(options);
  // For configs that import icons and other assets through Vite.
  const assetTypes = ts.resolveModuleName('vite/client', fileURLToPath(import.meta.url), options, host).resolvedModule;
  const program = ts.createProgram({
    rootNames: [configFile, ...(assetTypes ? [assetTypes.resolvedFileName] : [])],
    options,
    host,
  });

  const declarations = new Map<string, string>();
  const problems: string[] = [];
  /** What apps install with the widget. There is a warning of its own for `@upmade/widget`. */
  const installed = { '@upmade/widget': '', ...dependencies, ...peerDependencies };
  /** The packages that apps don't install, with the first file that imports their types. */
  const missing = new Map<string, string>();
  /** Without extension. Files outside of the package, such as `../shared/types.ts`, go to `types/_`. */
  const getOutputPath = (source: string) => {
    const relative = path.relative(root, source).replaceAll('\\', '/').replaceAll('../', '_/');
    return source === configFile ? 'index' : `types/${relative.replace(/(?:\.d)?\.[cm]?[jt]sx?$/, '')}`;
  };

  const add = (source: ts.SourceFile) => {
    const outputPath = getOutputPath(source.fileName);
    if (declarations.has(`${outputPath}.d.ts`)) {
      return;
    }
    let text = source.text;
    if (!source.isDeclarationFile) {
      problems.push(...getProblems(program, source, root));
      program.emit(source, (_file, emitted) => (text = emitted), undefined, true);
    }
    declarations.set(`${outputPath}.d.ts`, text);

    let result = '';
    let position = 0;
    for (const { fileName, pos } of ts.preProcessFile(text).importedFiles) {
      const resolved = ts.resolveModuleName(fileName, source.fileName, options, host).resolvedModule;
      const imported = resolved && program.getSourceFile(resolved.resolvedFileName);
      if (imported && !resolved.isExternalLibraryImport) {
        add(imported);
        const target = path.posix.relative(path.posix.dirname(outputPath), getOutputPath(imported.fileName));
        // `pos` is where the quote is.
        result += `${text.slice(position, pos + 1)}${target.startsWith('.') ? '' : './'}${target}.js`;
        position = pos + 1 + fileName.length;
      } else if (resolved?.isExternalLibraryImport) {
        // `@types/library` if the package has no types of its own.
        const name = resolved.packageId?.name ?? fileName.split('/', fileName.startsWith('@') ? 2 : 1).join('/');
        if (!Object.hasOwn(installed, name) && !missing.has(name)) {
          missing.set(name, `${outputPath}.d.ts`);
        }
      }
    }
    declarations.set(`${outputPath}.d.ts`, result + text.slice(position));
  };
  add(program.getSourceFile(configFile)!);

  if (problems.length) {
    throw new UpmadeWidgetBuildError(problems);
  }
  return {
    files: declarations,
    warnings: [...missing].map(
      ([name, source]) =>
        `dist/${source} imports "${name}", which apps don't install with your widget, so they lose its types. Write the types without it, or put it into "dependencies".`,
    ),
  };
}

/** What TypeScript finds wrong in a file whose types become part of the package. */
function getProblems(program: ts.Program, source: ts.SourceFile, root: string): string[] {
  const diagnostics = [
    ...program.getSyntacticDiagnostics(source),
    ...program.getSemanticDiagnostics(source),
    ...program.getDeclarationDiagnostics(source),
  ];
  return ts.sortAndDeduplicateDiagnostics(diagnostics).map(({ start, messageText, code }) => {
    const { line, character } = source.getLineAndCharacterOfPosition(start ?? 0);
    const message = ts.flattenDiagnosticMessageText(messageText, '\n');
    return `${path.relative(root, source.fileName)}:${line + 1}:${character + 1} ${message} (TS${code})`;
  });
}
