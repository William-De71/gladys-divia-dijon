import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

import {
  fold,
  slug,
  lineOf,
  byLine,
  distance,
  groupStops,
  findLine,
  findStop,
  searchStops,
  gtfsDate,
  createNetwork,
  MODES,
} from '../src/network.js';
import { readGtfs } from '../src/gtfs.js';
import { createDiviaClient } from '../src/divia-api.js';
import { createStore } from '../src/store.js';
import { newDaySince } from '../src/time.js';
import {
  GTFS_ZIP,
  NOW,
  TZ,
  LAST_MODIFIED,
  GTFS_URL,
  TRIP_UPDATES_URL,
  fakeDivia,
  storePath,
  silent,
} from './helpers/fixtures.js';

const reference = await readGtfs(GTFS_ZIP);
const lines = reference.routes.map(lineOf).sort(byLine);
const stops = groupStops(reference.stops, reference.linesByStop);

test('names folded for comparisons, slugs for the ids', () => {
  assert.equal(fold('Monge Cité de la gastronomie'), 'monge cite de la gastronomie');
  assert.equal(fold('Mazen-Sully'), fold('Mazen - Sully'));
  assert.equal(slug("Fontaine d'Ouche"), 'fontaine-d-ouche');
  assert.equal(gtfsDate(NOW, TZ), '20261202');
});

test('lines: route id, public name, mode and colour, trams first', () => {
  assert.deepEqual(
    lines.find((line) => line.id === '4-T1'),
    {
      id: '4-T1',
      name: 'T1',
      longName: 'DIJON Gare <> QUETIGNY Centre La Parenthèse',
      mode: MODES.TRAM,
      color: '#AB0672',
    },
  );
  assert.equal(lineOf({ id: '05', shortName: '05', type: 3 }).name, '5');
  // The staff shuttle 83 of routes.txt is not a line.
  assert.equal(lines.length, 11);
  assert.deepEqual(
    lines.map((line) => [line.name, line.mode]),
    [
      ['T1', 'tram'],
      ['T2', 'tram'],
      ['12', 'bus'],
      ['18', 'bus'],
      ['30', 'bus'],
      ['40', 'bus'],
      ['CITY', 'bus'],
      ['CO', 'bus'],
      ['L3', 'bus'],
      ['L6', 'bus'],
      ['L9', 'bus'],
    ],
  );
});

test('a line is typed the way users read it', () => {
  const name = (typed, list = lines) => findLine(list, typed)?.name ?? null;
  assert.equal(name('T1'), 'T1');
  assert.equal(name('t2'), 'T2');
  assert.equal(name('tram 1'), 'T1');
  assert.equal(name('Tramway 2'), 'T2');
  assert.equal(name('Straßenbahn 1'), 'T1');
  // No bus has the number 1: "1" alone is the tram.
  assert.equal(name('1'), 'T1');
  assert.equal(name('4-T1'), 'T1');
  // The Lianes: "L3", "Liane 3".
  assert.equal(name('L3'), 'L3');
  assert.equal(name('Liane 6'), 'L6');
  assert.equal(name('lianes 9'), 'L9');
  assert.equal(name('liane 7'), null);
  // The Corol and the City.
  assert.equal(name('Corol'), 'CO');
  assert.equal(name('CO'), 'CO');
  assert.equal(name('City'), 'CITY');
  assert.equal(name('ligne 12'), '12');
  assert.equal(name('12'), '12');
  assert.equal(name('bus 40'), '40');
  assert.equal(name('Z9'), null);
  assert.equal(name('tram 3'), null);
  assert.equal(name(''), null);
  // "L5" and "Liane 5", "ligne 05".
  const more = [
    lineOf({ id: '4-L5', shortName: 'L5', type: 3 }),
    lineOf({ id: '4-05', shortName: '05', type: 3 }),
    ...lines,
  ];
  assert.equal(name('L5', more), 'L5');
  assert.equal(name('Liane 5', more), 'L5');
  assert.equal(name('5', more), '5');
  assert.equal(name('ligne 05', more), '5');
});

test('stops: the platforms of one name in one place, their codes and lines', () => {
  assert.equal(stops.length, 257);
  const darcy = stops.find((stop) => stop.name === 'Darcy');
  assert.deepEqual(darcy, {
    code: 'darcy',
    name: 'Darcy',
    ids: ['4-1084', '4-1441', '4-1462', '4-1494'],
    platforms: ['1084', '1441', '1462', '1494'],
    lines: ['4-CITY', '4-18', '4-30', '4-T1', '4-T2'],
    lat: darcy.lat,
    lon: darcy.lon,
  });
  assert.ok(Math.abs(darcy.lat - 47.3237) < 0.01 && Math.abs(darcy.lon - 5.0338) < 0.01);
  // République gathers the platforms of the trams and of the buses.
  assert.equal(stops.find((stop) => stop.code === 'republique').platforms.length, 6);
  // Every code is unique.
  assert.equal(new Set(stops.map((stop) => stop.code)).size, stops.length);
});

test('places: one name close by is one stop, far apart two; spellings merged', () => {
  const at = (id, name, lat, lon) => ({ id, code: id, name, lat, lon });
  const grouped = groupStops(
    [
      at('A1', 'Mazen - Sully', 47.32, 5.05),
      at('A2', 'Mazen-Sully', 47.32, 5.051),
      at('A3', 'Mazen - Sully', 47.32, 5.0515),
      // A platform between two places joins them (chained within 500 m).
      at('B1', 'Mairie', 47.28, 5.0),
      at('B3', 'Mairie', 47.28, 5.01),
      at('B2', 'Mairie', 47.28, 5.005),
      // The same name in another town: another stop.
      at('C1', 'Mairie', 47.35, 5.1),
    ],
    { A2: ['4-PL'], B1: ['4-15'] },
  );
  assert.deepEqual(
    grouped.map((stop) => [stop.code, stop.name, stop.ids, stop.lines]),
    [
      ['mairie', 'Mairie', ['B1', 'B2', 'B3'], ['4-15']],
      ['mairie-2', 'Mairie', ['C1'], []],
      ['mazen-sully', 'Mazen - Sully', ['A1', 'A2', 'A3'], ['4-PL']],
    ],
  );
  // Two places of one name: their codes say which; other words say nothing.
  assert.equal(findStop(grouped, 'mairie').ids[0], 'B1');
  assert.equal(findStop(grouped, 'mairie-2').ids[0], 'C1');
  assert.equal(findStop(grouped, 'mair'), null);
  // 0.005° of longitude at 47.28° N: about 377 m.
  assert.ok(Math.abs(distance(at('', '', 47.28, 5.0), at('', '', 47.28, 5.005)) - 377) < 5);
});

test('a stop is typed by its name, a few of its words or a platform code', () => {
  const code = (typed) => findStop(stops, typed)?.code ?? null;
  assert.equal(code('darcy'), 'darcy');
  assert.equal(code('Foch Gare'), 'foch-gare');
  assert.equal(code('foch'), 'foch-gare');
  assert.equal(code('REPUBLIQUE'), 'republique');
  assert.equal(code('monge cite'), 'monge-cite-de-la-gastronomie');
  // A platform code, or a platform id.
  assert.equal(code('1462'), 'darcy');
  assert.equal(code('4-1499'), 'foch-gare');
  // Several stops hold "gare": the user says which.
  assert.equal(code('gare'), null);
  assert.equal(code('Nulle part'), null);
  assert.equal(code(''), null);
  assert.deepEqual(
    searchStops(stops, 'darcy').map((stop) => stop.name),
    ['Darcy', 'Darcy Devosge', 'Darcy Sévigné', 'Square Darcy'],
  );
  assert.deepEqual(searchStops(stops, '  '), []);
});

/**
 * @description A network on the fake DiviaMobilités, with its store.
 * @param {object} [options] - `{ path, clock }`.
 * @returns {Promise<object>} `{ network, api, fetch, store, clock, path }`.
 */
async function network({ path = storePath(), clock = { now: NOW } } = {}) {
  const fetch = fakeDivia();
  const api = createDiviaClient({
    fetch,
    now: () => clock.now,
    gtfsUrl: GTFS_URL,
    tripUpdatesUrl: TRIP_UPDATES_URL,
  });
  const store = createStore({ path });
  await store.load();
  return {
    network: createNetwork({
      api,
      store,
      zipPath: join(dirname(path), 'divia-dijon-gtfs.zip'),
      now: () => clock.now,
      isNewDay: (since) => newDaySince(since, clock.now, TZ),
      timeZone: TZ,
      logger: silent,
    }),
    api,
    fetch,
    store,
    clock,
    path,
  };
}

test('the timetable is read once, kept with the zip, asked again daily (304)', async () => {
  const first = await network();
  assert.equal((await first.network.lines()).length, 11);
  assert.equal((await first.network.stops()).length, 257);
  await first.network.resolveStop('darcy');
  assert.equal(first.fetch.calls.length, 1);
  assert.equal(first.store.data.network.lastModified, LAST_MODIFIED);
  assert.ok(existsSync(join(dirname(first.path), 'divia-dijon-gtfs.zip')));
  // A restart: the store and the zip, nothing downloaded.
  const restart = await network({ path: first.path });
  assert.equal((await restart.network.resolveLine('tram 2')).id, '4-T2');
  assert.equal(restart.fetch.calls.length, 0);
  // The next day: asked again with If-Modified-Since, unchanged.
  restart.clock.now = NOW + 24 * 3600 * 1000;
  await restart.network.lines();
  assert.deepEqual(restart.fetch.calls, [{ path: GTFS_URL, since: LAST_MODIFIED }]);
  assert.equal(restart.api.requests.notModified, 1);
  // A failure keeps what is known.
  restart.fetch.state.fail = 503;
  assert.equal((await restart.network.lines(true)).length, 11);
});

test('without anything kept, a failure is an error', async () => {
  const { network: net, fetch } = await network();
  fetch.state.fail = 'network';
  await assert.rejects(net.lines(), { kind: 'unreachable' });
});

test('the timetable of the stops: built from the zip, kept while it holds them', async () => {
  const { network: net } = await network();
  const darcy = await net.resolveStop('darcy');
  const foch = await net.resolveStop('foch gare');
  const first = await net.timetable([darcy]);
  assert.deepEqual(first.codes, ['darcy']);
  assert.equal(first.from, '20261201');
  assert.equal(first.to, '20261208');
  assert.ok(first.rows.length > 20);
  assert.ok(first.rows.every(([, stopId]) => darcy.ids.includes(stopId)));
  // Kept as is for the same stop.
  assert.equal(await net.timetable([darcy]), first);
  // Another stop: both.
  const both = await net.timetable([foch]);
  assert.deepEqual(both.codes, ['darcy', 'foch-gare']);
  assert.equal(net.describeTimetable().stops.length, 2);
  // The lines of the whole stop of a platform.
  assert.deepEqual(net.linesOfPlatform('4-1462'), ['4-CITY', '4-18', '4-30', '4-T1', '4-T2']);
  assert.equal(net.peekLine('4-CO').name, 'CO');
});
