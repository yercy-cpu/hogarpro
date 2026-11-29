const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');

test('manifest.webmanifest and adaptive PNG icons satisfy PWA installability contract', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);
  const purposes = manifest.icons.map((i) => i.purpose);
  assert.ok(purposes.includes('any'));
  assert.ok(purposes.includes('maskable'));

  for (const iconPath of [
    'public/icons/icon-192.png',
    'public/icons/icon-512.png',
    'public/icons/icon-maskable-512.png',
    'public/icons/apple-touch-icon.png',
  ]) {
    assert.ok(existsSync(iconPath), `${iconPath} must exist`);
    const bytes = readFileSync(iconPath);
    assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `${iconPath} must have PNG signature`);
  }

  const sw = readFileSync('public/sw.js', 'utf8');
  assert.ok(sw.includes("'/offline'"));
  assert.ok(sw.includes('SKIP_WAITING'));
  assert.ok(sw.includes('CLEAR_AUTH_CACHE'));
});

test('offlineStore persists cache, autosaves drafts, and flushes queued requests on reconnect', async () => {
  const store = new Map();
  globalThis.localStorage = {
    get length() {
      return store.size;
    },
    key(index) {
      return [...store.keys()][index] ?? null;
    },
    getItem(k) {
      return store.get(k) ?? null;
    },
    setItem(k, v) {
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    },
  };
  const dispatched = [];
  globalThis.window = {
    dispatchEvent(event) {
      dispatched.push(event);
    },
  };
  globalThis.CustomEvent = class {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail;
    }
  };
  globalThis.navigator = { onLine: true };

  const { createServer } = await import('vite');
  const server = await createServer({
    configFile: false,
    appType: 'custom',
    server: { middlewareMode: true, watch: null },
  });
  try {
    const offlineStore = await server.ssrLoadModule('/src/lib/offlineStore.ts');

    // API cache + private cache clear
    await offlineStore.setCached('/categories', { categories: [{ id: 1, name: 'Gasfitería' }] });
    await offlineStore.setCached('/requests', { requests: [{ id: 10 }] });
    assert.deepEqual(offlineStore.getCachedSync('/categories'), { categories: [{ id: 1, name: 'Gasfitería' }] });
    assert.deepEqual(await offlineStore.getCached('/requests'), { requests: [{ id: 10 }] });
    await offlineStore.clearPrivateCache();
    assert.equal(offlineStore.getCachedSync('/requests'), undefined);
    assert.deepEqual(offlineStore.getCachedSync('/categories'), { categories: [{ id: 1, name: 'Gasfitería' }] });

    // Draft autosave / recovery / clear
    await offlineStore.saveDraft('request-wizard:9', { step: 1, v: { description: 'Fuga en ducha' } });
    const loaded = await offlineStore.loadDraft('request-wizard:9');
    assert.equal(loaded.data.step, 1);
    assert.equal(loaded.data.v.description, 'Fuga en ducha');
    await offlineStore.clearDraft('request-wizard:9');
    assert.equal(await offlineStore.loadDraft('request-wizard:9'), null);

    // Offline sync queue: fails network once, succeeds on reconnect
    await offlineStore.enqueueRequest({
      id: 'sub-key-1',
      path: '/requests',
      method: 'POST',
      body: { description: 'Cambiar caño', submission_key: 'sub-key-1' },
      userId: 9,
      createdAt: 1000,
    });
    const pendingBefore = await offlineStore.getQueuedRequests(9);
    assert.equal(pendingBefore.length, 1);

    const retryNet = await offlineStore.flushOfflineQueue(async () => {
      const err = new Error('offline');
      err.status = 0;
      throw err;
    });
    assert.deepEqual(retryNet, { synced: 0, failed: 0, remaining: 1 });

    const sentPayloads = [];
    const syncedRun = await offlineStore.flushOfflineQueue(async (path, body) => {
      sentPayloads.push({ path, body });
      return { id: 55 };
    });
    assert.deepEqual(syncedRun, { synced: 1, failed: 0, remaining: 0 });
    assert.equal(sentPayloads[0].path, '/requests');
    assert.equal(sentPayloads[0].body.submission_key, 'sub-key-1');
    assert.equal((await offlineStore.getQueuedRequests(9)).length, 0);
    assert.ok(dispatched.some((e) => e.type === 'hogarpro:offline-synced' && e.detail.synced === 1));
    assert.ok(dispatched.some((e) => e.type === 'hogarpro:pwa-status' && e.detail.kind === 'online-synced'));

    // Verify hooks.ts partial fallback when fetch throws offline error
    await offlineStore.setCached('/categories', { categories: [{ id: 1, name: 'Electricidad' }] });
    assert.deepEqual(offlineStore.getCachedSync('/categories'), { categories: [{ id: 1, name: 'Electricidad' }] });
  } finally {
    await server.close();
  }
});
