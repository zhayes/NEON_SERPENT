import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const GAME_ROOT = path.join(ROOT, 'src/game');
const STATE_ROOT = path.join(ROOT, 'src/state');

function listTypeScriptFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      return listTypeScriptFiles(fullPath);
    }

    return /\.(?:ts|tsx)$/.test(entry.name) ? [fullPath] : [];
  });
}

function importSpecifiers(filePath: string): string[] {
  const source = readFileSync(filePath, 'utf8');
  const specifiers: string[] = [];
  const pattern = /(?:from\s*|import\s*\(\s*)['"]([^'"]+)['"]/g;
  let match = pattern.exec(source);

  while (match) {
    if (match[1]) {
      specifiers.push(match[1]);
    }

    match = pattern.exec(source);
  }

  return specifiers;
}

function resolvesToState(filePath: string, specifier: string): boolean {
  if (specifier === '@/state' || specifier.startsWith('@/state/')) {
    return true;
  }

  if (!specifier.startsWith('.')) {
    return false;
  }

  const resolved = path.resolve(path.dirname(filePath), specifier);
  return resolved === STATE_ROOT || resolved.startsWith(`${STATE_ROOT}${path.sep}`);
}

describe('module boundaries', () => {
  it('keeps src/game/** free of src/state/** imports', () => {
    const violations = listTypeScriptFiles(GAME_ROOT).flatMap((filePath) =>
      importSpecifiers(filePath)
        .filter((specifier) => resolvesToState(filePath, specifier))
        .map((specifier) => `${path.relative(ROOT, filePath)} → ${specifier}`),
    );

    expect(violations).toEqual([]);
  });

  it('keeps src/state/** free of React imports', () => {
    const violations = listTypeScriptFiles(STATE_ROOT).flatMap((filePath) =>
      importSpecifiers(filePath)
        .filter((specifier) => specifier === 'react' || specifier.startsWith('react/'))
        .map((specifier) => `${path.relative(ROOT, filePath)} → ${specifier}`),
    );

    expect(violations).toEqual([]);
  });
});