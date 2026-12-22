import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD, appPath, parseAppPath } from './appPath.ts';

test('every route survives a round trip', () => {
  for (const route of [DASHBOARD, { page: 'exercise', id: 'ex-1_a' }, { page: 'recap', id: 'a2c439b8-d2c3' }] as const) {
    assert.deepEqual(parseAppPath(appPath(route)), route);
  }
  assert.deepEqual(parseAppPath('/app/exercise/a/'), { page: 'exercise', id: 'a' });
});

test('unknown or malformed addresses under /app are the dashboard', () => {
  for (const path of ['/app/', '/app/nope', '/app/exercise', '/app/exercise/', '/app/exercise/a/b', '/app/exercise/%E0%A4%A', '/app/recap/%2F%2Fevil.example', '/app/recap/..']) {
    assert.deepEqual(parseAppPath(path), DASHBOARD, path);
  }
});

test('nothing outside /app is ever restored', () => {
  for (const path of ['/', '/login', '/application', '//evil.example/app', 'https://evil.example/app']) {
    assert.equal(parseAppPath(path), null, path);
  }
});
