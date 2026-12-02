// The whole integration against the fake Gladys of the SDK
// (`@gladysassistant/integration-sdk/testing`), which checks the discovered
// devices, the states and the scene events like the host API does, and a
// fake DiviaMobilités serving real (reduced) open data.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';

import { createApp, SCENE_ACTIONS, ACTIONS, IDLE_INTERVAL_MS } from '../src/app.js';
import { WIDGETS } from '../src/widgets.js';
import { TRIGGERS } from '../src/events.js';
import { formatTime } from '../src/time.js';
import {
  fakeDivia,
  storePath,
  silent,
  encodeFeed,
  NOW,
  TZ,
  GTFS_URL,
  TRIP_UPDATES_URL,
} from './helpers/fixtures.js';

const CONFIG = {
  stop_1: 'Darcy',
  stop_1_line: 'tram 1',
  stop_1_direction: 'Quetigny',
  stop_2: 'foch gare',
  // Three stops hold "gare": ambiguous.
  stop_3: 'gare',
  interval: '60',
  language: 'fr',
};
const PREFIX = 'ext:test-integration';
const DARCY_T1 = `${PREFIX}:stop:darcy_t1_quetigny`;
const FOCH = `${PREFIX}:stop:foch-gare`;
const MINUTE = 60 * 1000;
const TRIP_UPDATES = 'trip_updates';

/**
 * @description The integration on a fake Gladys and a fake DiviaMobilités.
 * @param {object} gladys - The fake Gladys.
 * @param {object} options - `{ api, path, clock, logger }`.
 * @returns {object} The app.
 */
const appOn = (gladys, { api, path, clock, logger = silent }) =>
  createApp(gladys, {
    fetch: api,
    gtfsUrl: GTFS_URL,
    tripUpdatesUrl: TRIP_UPDATES_URL,
    storePath: path,
    now: () => clock.now,
    timeZone: TZ,
    timers: false,
    logger,
  });

/**
 * @description The integration, connected to a fake Gladys and a fake DiviaMobilités.
 * @param {object} [options] - `{ config, path, start, logger }`: `start` the
 * time of the clock (ms).
 * @returns {Promise<object>} `{ gladys, app, api, clock, path }`.
 */
async function startApp({ config = CONFIG, path = storePath(), start = NOW, logger } = {}) {
  const clock = { now: start };
  const api = fakeDivia();
  const gladys = createFakeGladys({ config });
  const app = appOn(gladys, { api, path, clock, logger });
  await gladys.connect();
  await app.whenReady();
  return { gladys, app, api, clock, path };
}

const created = async (gladys, externalId) => {
  const device = gladys.fake.discoveredDevices.find((d) => d.external_id === externalId);
  assert.ok(device, `${externalId} is offered`);
  await gladys.fake.deviceCreated(device);
  return device;
};
const eventsOf = (gladys, key) => gladys.fake.sceneEvents.filter((event) => event.key === key);
const realtimeReads = (app) => app.api.requests.byEndpoint[TRIP_UPDATES] ?? 0;
const tripOf = (passage) => passage.trip.split('@')[0];

test('two stops become two devices; an ambiguous name is reported', async (t) => {
  const { gladys, api } = await startApp();
  t.after(() => gladys.fake.shutdown());
  assert.deepEqual(
    gladys.fake.discoveredDevices.map((device) => [device.external_id, device.name]),
    [
      [DARCY_T1, 'Divia Darcy (T1 → Quetigny)'],
      [FOCH, 'Divia Foch Gare'],
    ],
  );
  const status = gladys.fake.connectionStatus;
  assert.equal(status.connected, true);
  assert.equal(
    status.message.fr,
    'Connecté à Divia : 2 arrêt(s), temps réel lu toutes les 60 s. Inconnu ou ambigu : gare.',
  );
  // The timetable once, the real time of both stops in one request.
  assert.deepEqual(
    api.calls.map((call) => call.path),
    [GTFS_URL, TRIP_UPDATES_URL],
  );
  // The first readings are a baseline: nothing fires.
  assert.deepEqual(gladys.fake.sceneEvents, []);
});

test('created devices get their states, sent again after the creation', async (t) => {
  const { gladys, app, api, clock } = await startApp();
  t.after(() => gladys.fake.shutdown());
  await created(gladys, DARCY_T1);
  await created(gladys, FOCH);
  // The next T1 towards Quetigny has not left its terminus: the timetable.
  const [next] = app.getSnapshot('darcy_t1_quetigny').passages;
  assert.equal(next.destination, 'QUETIGNY Centre');
  assert.equal(gladys.fake.lastState(`${DARCY_T1}:wait`), Math.floor((next.at - NOW) / MINUTE));
  assert.equal(
    gladys.fake.lastState(`${DARCY_T1}:next`),
    'T1 → QUETIGNY Centre · 2 min (théorique)',
  );
  assert.equal(gladys.fake.lastState(`${DARCY_T1}:following`), 10);
  assert.equal(
    gladys.fake.lastState(`${FOCH}:next`),
    'T2 → DIJON Valmy · À l’approche (+1 min de retard)',
  );
  // The tram leaves, four minutes late.
  api.state.tripUpdates = encodeFeed({
    timestamp: (NOW + MINUTE) / 1000,
    tripUpdates: [
      {
        tripId: tripOf(next),
        routeId: '4-T1',
        stops: [{ stopId: next.platform, time: (next.scheduled + 4 * MINUTE) / 1000 }],
      },
    ],
  });
  clock.now += MINUTE;
  await app.readStops();
  assert.equal(gladys.fake.lastState(`${DARCY_T1}:delay`), 4);
  assert.match(gladys.fake.lastState(`${DARCY_T1}:next`), /\(\+4 min de retard\)$/);
});

test('departure soon: fired close to its mark, once, between two readings too', async (t) => {
  const { gladys, app, api, clock } = await startApp({
    config: {
      stop_1: 'Foch Gare',
      stop_1_line: 'T1',
      stop_1_direction: 'quetigny',
      language: 'en',
    },
  });
  t.after(() => gladys.fake.shutdown());
  const passage = app
    .getSnapshot('foch-gare_t1_quetigny')
    .passages.find((entry) => entry.scheduled > NOW + 20 * MINUTE);
  clock.now += MINUTE;
  const at = clock.now + 12 * MINUTE;
  api.state.tripUpdates = encodeFeed({
    timestamp: clock.now / 1000,
    tripUpdates: [
      {
        tripId: tripOf(passage),
        routeId: '4-T1',
        stops: [{ stopId: passage.platform, time: at / 1000 }],
      },
    ],
  });
  await app.readStops({ force: true });
  const ours = () =>
    eventsOf(gladys, TRIGGERS.DEPARTURE_SOON).filter(
      (event) => event.data.time === formatTime(at, TZ),
    );
  assert.deepEqual(ours(), []);
  // Seven minutes later, without a reading: the 5-minute mark (between readings).
  clock.now += 7 * MINUTE + 10000;
  await app.checkReminders();
  assert.deepEqual(
    ours().map((event) => [event.data.minutes, event.data.line, event.data.destination]),
    [['5', 'T1', 'QUETIGNY Centre']],
  );
  assert.equal(ours()[0].data.stop, `${PREFIX}:stop:foch-gare_t1_quetigny`);
  assert.match(
    ours()[0].data.summary,
    new RegExp(`^T1 towards QUETIGNY Centre leaves Foch Gare in 5 min \\(${formatTime(at, TZ)}`),
  );
  await app.checkReminders();
  await app.readStops({ force: true });
  assert.equal(ours().length, 1);
});

test('departure cancelled: fired once per trip, never again after a restart', async (t) => {
  const path = storePath();
  const config = { stop_1: 'Foch Gare', language: 'fr' };
  const { gladys, app, api, clock } = await startApp({ config, path });
  t.after(() => gladys.fake.shutdown());
  const passage = app
    .getSnapshot('foch-gare')
    .passages.find(
      (entry) =>
        entry.lineId === '4-T2' &&
        entry.destination === 'CHENOVE Centre' &&
        entry.scheduled > NOW + 10 * MINUTE,
    );
  api.state.tripUpdates = encodeFeed({
    tripUpdates: [{ tripId: tripOf(passage), routeId: '4-T2', cancelled: true }],
  });
  await app.readStops({ force: true });
  await app.readStops({ force: true });
  const time = formatTime(passage.scheduled, TZ);
  const cancelled = eventsOf(gladys, TRIGGERS.DEPARTURE_CANCELLED);
  assert.deepEqual(
    cancelled.map((event) => [event.data.line, event.data.time, event.data.stop]),
    [['T2', time, FOCH]],
  );
  assert.equal(
    cancelled[0].data.summary,
    `Le T2 de ${time} vers CHENOVE Centre à Foch Gare est supprimé.`,
  );
  // Shown in the widget, left out of the waits.
  const widget = await gladys.fake.widgetGet(WIDGETS.DEPARTURES, { settings: {}, language: 'fr' });
  assert.ok(
    widget.data.content.components[2].items.some((item) => item.value.includes(`supprimé ${time}`)),
  );
  // A restart on the same /data: nothing replayed, nothing downloaded again.
  const second = createFakeGladys({ config });
  t.after(() => second.fake.shutdown());
  const calls = api.calls.length;
  const restarted = appOn(second, { api, path, clock });
  await second.connect();
  await restarted.whenReady();
  assert.deepEqual(second.fake.sceneEvents, []);
  assert.ok(!api.calls.slice(calls).some((call) => call.path === GTFS_URL));
});

test('one request for every stop; quiet stops every 10 minutes', async (t) => {
  const { gladys, app, clock } = await startApp({
    config: {
      stop_1: 'Foch Gare',
      stop_2: 'Darcy',
      stop_2_line: '30',
      interval: '30',
      added_stops: [
        { stop: 'republique', line: '', direction: '' },
        { stop: 'grangier', line: '4-L9', direction: '' },
      ],
    },
  });
  t.after(() => gladys.fake.shutdown());
  assert.equal(app.getStops().length, 4);
  const before = realtimeReads(app);
  clock.now += 31 * 1000;
  await app.readStops();
  assert.equal(realtimeReads(app), before + 1, 'four devices, one request');
  // Late in the evening the fixture announces nothing before another day:
  // the stop is read every 10 minutes.
  const quiet = await startApp({ config: { stop_1: 'Darcy' }, start: NOW + 3 * 60 * MINUTE });
  t.after(() => quiet.gladys.fake.shutdown());
  const reads = realtimeReads(quiet.app);
  quiet.clock.now += 2 * MINUTE;
  await quiet.app.readStops();
  assert.equal(realtimeReads(quiet.app), reads);
  quiet.clock.now += IDLE_INTERVAL_MS;
  await quiet.app.readStops();
  assert.equal(realtimeReads(quiet.app), reads + 1);
});

test('the open data down: a clear status; without real time, the timetable', async (t) => {
  const { gladys, app, api, clock } = await startApp();
  t.after(() => gladys.fake.shutdown());
  await created(gladys, FOCH);
  api.state.fail = 503;
  clock.now += 2 * MINUTE;
  await app.readStops();
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /do not answer \(trip_updates: HTTP 503\)/);
  // The timetable kept in memory still gives the departures.
  assert.match(gladys.fake.lastState(`${FOCH}:next`), /\(théorique\)$/);
  api.state.fail = null;
  clock.now += 2 * MINUTE;
  await app.readStops();
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.doesNotMatch(gladys.fake.lastState(`${FOCH}:next`), /théorique/);
  // The real time alone failing: the timetable meanwhile, and the status says it.
  api.state.failRealtime = 502;
  clock.now += 2 * MINUTE;
  await app.readStops();
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.lastState(`${FOCH}:next`), /\(théorique\)$/);
});

test('widgets: followed stops, a typed stop; valid in every language', async (t) => {
  const { gladys } = await startApp();
  t.after(() => gladys.fake.shutdown());
  for (const language of ['en', 'fr', 'de', 'es']) {
    const answers = [
      await gladys.fake.widgetGet(WIDGETS.DEPARTURES, { settings: {}, language }),
      await gladys.fake.widgetGet(WIDGETS.DEPARTURES, {
        settings: { stops: [DARCY_T1, FOCH] },
        language,
      }),
      await gladys.fake.widgetGet(WIDGETS.DEPARTURES, {
        settings: { stop_name: 'Grangier', line: 'L9' },
        language,
      }),
    ];
    for (const answer of answers) {
      assert.equal(answer.success, true);
      assert.deepEqual(validateWidgetContent(answer.data.content), [], language);
    }
  }
  const typed = await gladys.fake.widgetGet(WIDGETS.DEPARTURES, {
    settings: { stop_name: 'Grangier', line: 'L9' },
    language: 'fr',
  });
  const [heading, , status] = typed.data.content.components;
  assert.equal(heading.text, 'Grangier (L9)');
  assert.ok(status.items.length > 0);
  assert.ok(status.items.every((item) => item.label.startsWith('L9 → ')));
  const unknown = await gladys.fake.widgetGet(WIDGETS.DEPARTURES, {
    settings: { stop_name: 'gare' },
    language: 'en',
  });
  assert.equal(unknown.data.content.components[0].text, 'Unknown or ambiguous: gare.');
});

test('scene action: the next departures of a stop', async (t) => {
  const { gladys } = await startApp();
  t.after(() => gladys.fake.shutdown());
  const next = await gladys.fake.sceneAction(SCENE_ACTIONS.GET_NEXT_DEPARTURES, { stop: FOCH });
  assert.equal(next.success, true);
  const { outputs } = next.data;
  assert.deepEqual(
    [outputs.found, outputs.line, outputs.destination, outputs.minutes, outputs.realtime],
    [true, 'T2', 'DIJON Valmy', 0, true],
  );
  assert.equal(outputs.delay_minutes, 1);
  assert.equal(
    outputs.summary,
    'Prochain passage à Foch Gare : T2 vers DIJON Valmy à l’approche. Le suivant à l’approche.',
  );
  // Without a stop: the first one followed, here on the timetable.
  const first = await gladys.fake.sceneAction(SCENE_ACTIONS.GET_NEXT_DEPARTURES, {});
  assert.deepEqual(
    [
      first.data.outputs.stop_name,
      first.data.outputs.minutes,
      first.data.outputs.realtime,
      first.data.outputs.following_minutes,
    ],
    ['Darcy (T1 → Quetigny)', 2, false, 10],
  );
  const lonely = await startApp({ config: {} });
  t.after(() => lonely.gladys.fake.shutdown());
  const none = await lonely.gladys.fake.sceneAction(SCENE_ACTIONS.GET_NEXT_DEPARTURES, {});
  assert.equal(none.success, false);
});

test('configuration actions: test, find a stop, diagnostic', async (t) => {
  const { gladys, api } = await startApp();
  t.after(() => gladys.fake.shutdown());
  const tested = await gladys.fake.action(ACTIONS.TEST_CONNECTION);
  assert.equal(tested.success, true);
  const fr = tested.data.message.fr;
  assert.match(fr, /^Open data Divia joint : 11 lignes, 257 arrêts/);
  assert.match(fr, /Darcy \(T1 → Quetigny\) : 6 passage\(s\), prochain T1 dans 2 min/);
  assert.match(fr, /Foch Gare : 26 passage\(s\), prochain T2 à l’approche/);
  assert.match(fr, /inconnu ou ambigu : gare/);
  // The timetable asked again, unchanged.
  assert.notEqual(api.calls.filter((call) => call.path === GTFS_URL).at(-1).since, '');
  const found = await gladys.fake.action(ACTIONS.SEARCH_STOP, { query: 'darcy' });
  const text = found.data.message.fr;
  assert.match(text, /^Saisissez le nom/);
  assert.match(text, /\n• Darcy \[1084, 1441, 1462, 1494\] → T1, T2, 18, 30, CITY\n/);
  // Three stops hold "gare": their names and platform codes tell them apart.
  const gare = await gladys.fake.action(ACTIONS.SEARCH_STOP, { query: 'gare' });
  assert.match(gare.data.message.fr, /• DIJON Gare \[1551, 1585\] → T1/);
  assert.match(gare.data.message.fr, /• Foch Gare \[1467, 1499\] → T1, T2/);
  const short = await gladys.fake.action(ACTIONS.SEARCH_STOP, { query: 'r' });
  assert.match(short.data.message.en, /at least two letters/);
  const none = await gladys.fake.action(ACTIONS.SEARCH_STOP, { query: 'zzz' });
  assert.equal(none.data.message.en, 'No stop matches "zzz".');
  const diagnostic = await gladys.fake.action(ACTIONS.DIAGNOSTIC);
  assert.match(diagnostic.data.message.en, /Divia diagnostic/);
});

test('add, list and remove stops with the buttons, beyond the three of the form', async (t) => {
  const { gladys, app } = await startApp();
  t.after(() => gladys.fake.shutdown());
  const added = await gladys.fake.action(ACTIONS.ADD_STOP, { stop: 'grangier', line: 'Liane 9' });
  assert.match(added.data.message.en, /^Stop added: Grangier \(L9\)\. 3 stop\(s\)/);
  // Stored with the route id; the device id holds the line name.
  assert.deepEqual(gladys.fake.config.added_stops, [
    { stop: 'grangier', line: '4-L9', direction: '' },
  ]);
  assert.ok(
    gladys.fake.discoveredDevices.some(
      (device) => device.external_id === `${PREFIX}:stop:grangier_l9`,
    ),
  );
  const snapshot = app.getSnapshot('grangier_l9');
  assert.ok(snapshot.passages.length > 0);
  assert.ok(snapshot.passages.every((p) => p.lineId === '4-L9'));
  const again = await gladys.fake.action(ACTIONS.ADD_STOP, { stop: 'Grangier', line: 'L9' });
  assert.match(again.data.message.en, /already followed/);
  const unknown = await gladys.fake.action(ACTIONS.ADD_STOP, { stop: 'Nowhere' });
  assert.equal(unknown.data.message.en, 'Unknown or ambiguous: Nowhere.');
  // A stop by the code of one of its platforms.
  const inspe = await gladys.fake.action(ACTIONS.ADD_STOP, { stop: '412' });
  assert.match(inspe.data.message.en, /^Stop added: INSPE\. 4 stop\(s\)/);
  assert.equal(gladys.fake.config.added_stops[1].stop, 'inspe');
  const list = await gladys.fake.action(ACTIONS.LIST_STOPS);
  assert.equal(
    list.data.message.fr,
    '5 arrêt(s) suivi(s) :\n' +
      '1. Darcy (T1 → Quetigny) (formulaire, arrêt 1)\n' +
      '2. Foch Gare (formulaire, arrêt 2)\n' +
      '3. gare (formulaire, arrêt 3, inconnu ou ambigu)\n' +
      '4. Grangier (L9)\n' +
      '5. INSPE',
  );
  const inForm = await gladys.fake.action(ACTIONS.REMOVE_STOP, { stop: '2' });
  assert.match(inForm.data.message.en, /is stop 2 of the form/);
  const removed = await gladys.fake.action(ACTIONS.REMOVE_STOP, { stop: '4' });
  assert.match(removed.data.message.en, /^Stop removed: Grangier \(L9\)/);
  assert.deepEqual(gladys.fake.config.added_stops, [{ stop: 'inspe', line: '', direction: '' }]);
  assert.equal(app.getStops().length, 3);
});
