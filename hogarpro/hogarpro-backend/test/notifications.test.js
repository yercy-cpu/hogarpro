import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initialize } from '../scripts/init-db.js';
import { makePool } from '../src/db.js';
import { createApp } from '../src/app.js';

const database = process.env.HOGARPRO_TEST_DATABASE ?? 'hogarpro_test_notifications';
let pool, server, base;

async function call(path, { method = 'GET', cookie, body } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return {
    status: response.status,
    data: response.status === 204 ? undefined : await response.json(),
    cookie: response.headers.getSetCookie().map(value => value.split(';')[0]).find(value => /^hogarpro_session=.+/.test(value)),
  };
}

async function login(email) {
  const result = await call('/auth/login', { method: 'POST', body: { email, password: 'HogarPro2026!' } });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.ok(result.cookie);
  return { id: result.data.user.id, cookie: result.cookie };
}

const inbox = user => call('/notifications', user);
const read = (user, id) => call(id ? '/notifications/' + id + '/read' : '/notifications/read-all', { ...user, method: 'PATCH' });

before(async () => {
  assert.match(database, /^hogarpro_test(?:_[a-z0-9]+)?$/);
  assert.equal(process.env.DB_HOST ?? '127.0.0.1', '127.0.0.1');
  await initialize(database);
  pool = makePool(database);
  server = createApp(pool).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = 'http://127.0.0.1:' + server.address().port + '/api';
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  if (pool) await pool.end();
});

test('Genera avisos de eventos reales para su destinatario y conserva la lectura sin duplicados', async () => {
  const [client, professional, other] = await Promise.all([
    login('cliente@hogarpro.local'), login('carlos@hogarpro.local'), login('maria@hogarpro.local'),
  ]);
  const [[category]] = await pool.execute("SELECT id FROM categories WHERE slug='gasfiteria'");
  assert.equal((await call('/notifications')).status, 401);
  const application = {
    category_id: category.id,
    professional_id: professional.id,
    description: 'Hay una fuga de agua debajo del lavadero.',
    address: 'Domicilio de prueba 123',
    district: 'Tamburco',
    preferred_when: 'soon',
    submission_key: randomUUID(),
  };
  const created = await call('/requests', { ...client, method: 'POST', body: application });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const request = created.data.id;
  const repeated = await call('/requests', { ...client, method: 'POST', body: application });
  assert.equal(repeated.status, 200);
  assert.equal(repeated.data.id, request);

  const incoming = (await inbox(professional)).data.items.filter(item => item.request_id === request);
  assert.deepEqual(incoming.map(item => [item.kind, item.read]), [['new_request', false]]);
  assert.equal((await inbox(client)).data.items.some(item => item.request_id === request), false);
  assert.equal((await inbox(other)).data.items.some(item => item.request_id === request), false);
  assert.equal((await read(other, incoming[0].id)).status, 404);
  assert.equal((await inbox(professional)).data.items.find(item => item.id === incoming[0].id).read, false);
  const marks = await Promise.all([read(professional, incoming[0].id), read(professional, incoming[0].id)]);
  assert.deepEqual(marks.map(value => value.status), [204, 204]);
  assert.equal((await inbox(professional)).data.items.find(item => item.id === incoming[0].id).read, true);
  const [[receipt]] = await pool.execute('SELECT COUNT(*) total FROM request_notification_reads WHERE event_id=?', [incoming[0].id]);
  assert.equal(Number(receipt.total), 1);

  const schedule = { weekly: Array.from({length: 7}, (_, weekday) => ({weekday, start:'08:00', end:'18:00'})), blocks: [] };
  assert.equal((await call('/me/schedule', { ...professional, method: 'PUT', body: schedule })).status, 200);
  const quote = { amount: 125.5, scope: 'Revisar y reparar la junta del lavadero.', conditions: 'Incluye mano de obra.', date: '2099-11-03', time: '09:00', duration: 60 };
  const sent = await call('/requests/' + request + '/quotes', { ...professional, method: 'POST', body: quote });
  assert.equal(sent.status, 201, JSON.stringify(sent.data));
  const duplicateQuote = await call('/requests/' + request + '/quotes', { ...professional, method: 'POST', body: quote });
  assert.equal(duplicateQuote.status, 200, JSON.stringify(duplicateQuote.data));
  assert.equal(duplicateQuote.data.id, sent.data.id);
  const resent = await call('/requests/' + request + '/quotes', { ...professional, method: 'POST', body: { ...quote, time: '11:00' } });
  assert.equal(resent.status, 201, JSON.stringify(resent.data));
  const clientRows = (await inbox(client)).data.items.filter(item => item.request_id === request);
  assert.deepEqual(clientRows.map(item => [item.kind, item.read]), [['schedule_changed', false], ['new_quote', false]]);
  assert.equal((await call('/notifications?summary=1', client)).data.unread, (await inbox(client)).data.unread);
  assert.equal((await read(client)).status, 204);
  assert.equal((await inbox(client)).data.unread, 0);
  assert.ok((await inbox(client)).data.items.filter(item => item.request_id === request).every(item => item.read));
  const nextPage = (await call('/notifications?before=' + clientRows[0].id, client)).data;
  assert.equal(nextPage.items.some(item => item.id === clientRows[0].id), false);
  assert.equal(nextPage.items.some(item => item.id === clientRows[1].id), true);

  const accepted = await call('/requests/' + request + '/quotes/' + resent.data.id + '/respond', { ...client, method: 'POST', body: { accept: true } });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.data));
  const cancelled = await call('/requests/' + request + '/status', { ...client, method: 'PATCH', body: { status: 'cancelled', note: 'No podrÃ© recibir la visita.' } });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.data));
  const proRows = (await inbox(professional)).data.items.filter(item => item.request_id === request);
  assert.deepEqual(proRows.map(item => [item.kind, item.read]), [['cancelled', false], ['contracted', false], ['new_request', true]]);
  assert.equal(new Set(proRows.map(item => item.id)).size, proRows.length);
  assert.equal((await inbox(other)).data.items.some(item => item.request_id === request), false);
});


