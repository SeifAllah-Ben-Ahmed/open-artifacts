import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { chunkPureFiles, discoverTestFiles, partitionTestFiles, repoRoot } from './run-tests.mjs';

test('discovers workspace test files and partitions pure vs isolated pools cleanly', () => {
  const files = discoverTestFiles();
  assert.ok(files.length > 1500, `expected >1500 test files, got ${files.length}`);
  const { pure, isolated } = partitionTestFiles(files);
  assert.equal(pure.length + isolated.length, files.length);
  assert.ok(pure.length > 1000, `expected >1000 pure files, got ${pure.length}`);
  assert.ok(isolated.length > 200, `expected >200 isolated files, got ${isolated.length}`);

  const rel = (list) => new Set(list.map((f) => path.relative(repoRoot, f).split(path.sep).join('/')));
  const isoSet = rel(isolated);
  // Files with module hooks, daemon helpers, servers, or Zustand stores must stay process-isolated.
  for (const mustIsolate of [
    'packages/design-editor/test/theme-tab.test.ts',
    'packages/design-editor/test/history-steps.test.ts',
    'packages/docs-editor/test/binding.test.ts',
    'packages/whiteboard-editor/test/drawing-layers.test.ts',
    'packages/host/test/postgres-catalog.test.ts',
    'packages/server-sdk/test/frame-snapshot.test.ts',
    'packages/daemon/test/config.test.ts',
  ]) {
    assert.ok(isoSet.has(mustIsolate), `${mustIsolate} must be isolated`);
  }

  // Slowest isolated tests start first.
  const firstThree = isolated.slice(0, 3).map((f) => path.relative(repoRoot, f).split(path.sep).join('/'));
  assert.deepEqual(firstThree, [
    'packages/host-cloudflare/test/catalog-d1.test.ts',
    'packages/server-sdk/test/frame-snapshot.test.ts',
    'packages/host/test/postgres-catalog.test.ts',
  ]);

  // Pure chunks cover every pure file exactly once.
  const chunks = chunkPureFiles(pure);
  assert.equal(chunks.reduce((sum, c) => sum + c.files.length, 0), pure.length);
});
