import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createDiviaClient, USER_AGENT, GTFS_URL, TRIP_UPDATES_URL } from '../src/divia-api.js';
import {
  fakeDivia,
  LAST_MODIFIED,
  GTFS_ZIP,
  GTFS_URL as TEST_GTFS_URL,
  TRIP_UPDATES_URL as TEST_TRIP_UPDATES_URL,
} from './helpers/fixtures.js';

const urls = { gtfsUrl: TEST_GTFS_URL, tripUpdatesUrl: TEST_TRIP_UPDATES_URL };

test('the official feeds of DiviaMobilités by default', () => {
  // The stable link of data.gouv.fr (a redirection to the current zip) and
  // the GTFS-RT proxy of transport.data.gouv.fr.
  assert.equal(
    GTFS_URL,
    'https://www.data.gouv.fr/api/1/datasets/r/e0dbd217-15cd-4e28-9459-211a27511a34',
  );
  assert.equal(
    TRIP_UPDATES_URL,
    'https://proxy.transport.data.gouv.fr/resource/divia-dijon-gtfs-rt-trip-update',
  );
  assert.match(USER_AGENT, /^gladys-divia-dijon\//);
});

test('the timetable, then 304 while unchanged; the trip updates decoded', async () => {
  const fetch = fakeDivia();
  const api = createDiviaClient({ fetch, ...urls });
  const answer = await api.gtfs();
  assert.equal(answer.lastModified, LAST_MODIFIED);
  assert.equal(answer.zip.length, GTFS_ZIP.length);
  assert.equal(await api.gtfs(LAST_MODIFIED), null);
  assert.equal((await api.tripUpdates()).tripUpdates.length, 87);
  assert.deepEqual(api.requests.byEndpoint, { gtfs: 2, trip_updates: 1 });
  assert.equal(api.requests.notModified, 1);
  assert.deepEqual(
    fetch.calls.map((call) => call.path),
    [TEST_GTFS_URL, TEST_GTFS_URL, TEST_TRIP_UPDATES_URL],
  );
});

test('errors: unreachable, busy, invalid', async () => {
  const fetch = fakeDivia();
  const api = createDiviaClient({ fetch, ...urls });
  fetch.state.fail = 'network';
  await assert.rejects(api.tripUpdates(), { kind: 'unreachable', message: 'ECONNREFUSED' });
  fetch.state.fail = 503;
  await assert.rejects(api.tripUpdates(), { kind: 'busy', status: 503 });
  fetch.state.fail = 404;
  await assert.rejects(api.gtfs(), { kind: 'invalid' });
  fetch.state.fail = null;
  fetch.state.tripUpdates = Buffer.from('<html>oops</html>');
  await assert.rejects(api.tripUpdates(), { kind: 'invalid' });
  assert.equal(api.requests.failed, 4);
});
