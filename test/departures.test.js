import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  directionTerms,
  serviceStart,
  indexTripUpdates,
  applyRealtime,
  buildPassages,
  minutesLeft,
  upcomingPassages,
  cancelledPassages,
  routeOf,
} from '../src/departures.js';
import { decodeFeed } from '../src/gtfs-rt.js';
import { NOW, encodeFeed, paris, passage, fixturePassages } from './helpers/fixtures.js';

const MINUTE = 60 * 1000;
const index = (tripUpdates) => indexTripUpdates(decodeFeed(encodeFeed({ tripUpdates })));

test('GTFS times count from noon minus 12 hours, even when the clocks change', () => {
  assert.equal(serviceStart('20261027'), Date.parse('2026-10-26T23:00:00Z'));
  // 25 October 2026: back to winter time at 03:00. Noon minus 12 hours is
  // 01:00 summer time, not midnight.
  assert.equal(serviceStart('20261025'), Date.parse('2026-10-24T23:00:00Z'));
  assert.deepEqual(directionTerms('Quetigny | Chenôve'), ['quetigny', 'chenove']);
  assert.deepEqual(directionTerms(''), []);
});

test('real time: the estimate of the platform, the closest one on a loop line', () => {
  const scheduled = paris('19:10');
  const at = (minutes) => (scheduled + minutes * MINUTE) / 1000;
  const updates = index([
    {
      tripId: 'T_1',
      stops: [
        { stopId: '4-1462', sequence: 1, time: at(-40), delay: 0 },
        { stopId: '4-1084', sequence: 2, time: at(-5), delay: 30 },
        { stopId: '4-1462', sequence: 3, time: at(3), delay: 120 },
      ],
    },
    { tripId: 'T_2', cancelled: true },
    { tripId: 'T_3', stops: [{ stopId: '4-1462', sequence: 4, skipped: true }] },
    // A time without a delay.
    { tripId: 'T_4', stops: [{ stopId: '4-1462', sequence: 5, time: at(-4) }] },
  ]);
  assert.deepEqual(applyRealtime(updates.get('T_1'), '4-1462', scheduled, NOW), {
    at: scheduled + 3 * MINUTE,
    realtime: true,
    cancelled: false,
  });
  // No estimate for this platform: the delay of the platform before it.
  assert.deepEqual(applyRealtime(updates.get('T_1'), '4-1999', scheduled, NOW), {
    at: scheduled + 30000,
    realtime: true,
    cancelled: false,
  });
  assert.equal(applyRealtime(updates.get('T_2'), '4-1462', scheduled, NOW).cancelled, true);
  // A cancelled trip of today says nothing of tomorrow.
  assert.equal(
    applyRealtime(updates.get('T_2'), '4-1462', scheduled + 24 * 60 * MINUTE, NOW).cancelled,
    false,
  );
  assert.equal(applyRealtime(updates.get('T_3'), '4-1462', scheduled, NOW).cancelled, true);
  // A time without a delay: announced early, the passage keeps its estimate.
  assert.deepEqual(applyRealtime(updates.get('T_4'), '4-1462', scheduled, NOW), {
    at: scheduled - 4 * MINUTE,
    realtime: true,
    cancelled: false,
  });
  // Without a delay, a platform without its own estimate stays on the timetable.
  assert.equal(applyRealtime(updates.get('T_4'), '4-1999', scheduled, NOW).realtime, false);
  // No update, or one of another day: the timetable only.
  assert.deepEqual(applyRealtime(undefined, '4-1462', scheduled, NOW), {
    at: scheduled,
    realtime: false,
    cancelled: false,
  });
  assert.equal(
    applyRealtime(updates.get('T_1'), '4-1462', scheduled + 24 * 60 * MINUTE, NOW).realtime,
    false,
  );
});

test('the passages of a real stop: timetable, real time, filters', async () => {
  const darcy = await fixturePassages('Darcy');
  assert.equal(darcy.length, 37);
  assert.ok(darcy.every((p, i) => i === 0 || darcy[i - 1].at <= p.at));
  // The trams in service are followed; a trip not started yet is the timetable.
  const [first] = darcy;
  assert.deepEqual(
    [first.line, first.destination, first.realtime, first.delay, minutesLeft(first, NOW)],
    ['T2', 'DIJON Valmy', true, 1, 1],
  );
  assert.equal(darcy.filter((p) => !p.realtime).length, 3);
  assert.equal(darcy.filter((p) => p.realtime && p.delay > 0).length, 5);
  // Two trips of the line 30 towards Hauteville are cancelled.
  assert.deepEqual(
    darcy.filter((p) => p.cancelled).map((p) => [p.line, p.destination, minutesLeft(p, NOW)]),
    [
      ['30', 'HAUTEVILLE', 11],
      ['30', 'HAUTEVILLE', 41],
    ],
  );
  assert.ok(darcy.every((p) => p.at > NOW - 30000 && p.at <= NOW + 24 * 60 * MINUTE));
  // The next three hours, eight per route at most.
  const routes = Map.groupBy(darcy, routeOf);
  assert.ok([...routes.values()].every((list) => list.length <= 8));
  const timetable = await fixturePassages('Darcy', { realtime: false });
  assert.ok(timetable.every((p) => !p.realtime && p.delay === 0));
  const t1 = await fixturePassages('Darcy', { lineId: '4-T1', direction: 'quetigny' });
  assert.deepEqual(
    t1.map((p) => [p.destination, minutesLeft(p, NOW), p.realtime]),
    [
      ['QUETIGNY Centre', 2, false],
      ['QUETIGNY Centre', 10, true],
      ['QUETIGNY Centre', 17, true],
      ['QUETIGNY Centre', 26, true],
      ['QUETIGNY Centre', 35, true],
      ['QUETIGNY Centre', 46, true],
    ],
  );
  // Some trams T1 end at Foch Gare.
  const foch = await fixturePassages('Darcy', { direction: 'foch' });
  assert.ok(foch.length > 0 && foch.every((p) => p.line === 'T1'));
  // INSPE is skipped by the Corol and the 12 (works): every passage cancelled.
  const inspe = await fixturePassages('INSPE');
  assert.ok(inspe.length > 0 && inspe.every((p) => p.cancelled));
  assert.deepEqual(buildPassages({ timetable: null, stop: { ids: [] }, now: NOW }), []);
});

test('waits, the passages to come, the cancelled ones', () => {
  const list = [
    passage({ time: '19:05' }),
    passage({ time: '19:10', cancelled: true }),
    passage({ time: '19:20' }),
  ];
  assert.equal(minutesLeft(list[2], NOW), 14);
  assert.equal(minutesLeft(list[0], NOW), 0);
  assert.deepEqual(
    upcomingPassages(list, NOW).map((p) => p.trip),
    ['T1-19:20'],
  );
  assert.deepEqual(
    cancelledPassages(list, NOW).map((p) => p.trip),
    ['T1-19:10'],
  );
  assert.equal(routeOf(list[0]), '4-T1|quetigny centre');
});
