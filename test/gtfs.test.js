import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  zipEntries,
  readEntry,
  eachEntryRow,
  splitCsvLine,
  eachRow,
  gtfsSeconds,
  serviceDates,
  readGtfs,
} from '../src/gtfs.js';
import { GTFS_ZIP, makeZip, gtfsFiles } from './helpers/fixtures.js';

test('a zip, deflated or stored, read through its central directory', async () => {
  for (const store of [false, true]) {
    const zip = makeZip({ 'a.txt': 'héllo', 'dir/b.txt': 'b' }, { store });
    const entries = zipEntries(zip);
    assert.deepEqual([...entries.keys()], ['a.txt', 'b.txt']);
    assert.equal((await readEntry(zip, entries, 'a.txt')).toString('utf8'), 'héllo');
    assert.equal(await readEntry(zip, entries, 'none.txt'), null);
  }
  assert.throws(() => zipEntries(Buffer.from('not a zip at all, not at all')), {
    kind: 'invalid',
  });
});

test('CSV: quotes, CRLF, a byte order mark', () => {
  assert.deepEqual(splitCsvLine('a,"b, c",d'), ['a', 'b, c', 'd']);
  assert.deepEqual(splitCsvLine('"say ""hi""",x'), ['say "hi"', 'x']);
  const rows = [];
  eachRow(Buffer.from('﻿id,name\r\n1,"Foch, Gare"\r\n\r\n2,République'), (row, column) =>
    rows.push([row[column('id')], row[column('name')]]),
  );
  assert.deepEqual(rows, [
    ['1', 'Foch, Gare'],
    ['2', 'République'],
  ]);
  eachRow(null, () => assert.fail('no row'));
});

test('GTFS times beyond midnight; the dates of the services', () => {
  assert.equal(gtfsSeconds('06:43:00'), 6 * 3600 + 43 * 60);
  assert.equal(gtfsSeconds('25:10:30'), 25 * 3600 + 10 * 60 + 30);
  assert.equal(gtfsSeconds('soon'), null);
  const calendar = Buffer.from(
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n' +
      'WEEK,1,1,1,1,1,0,0,20261001,20261231\n',
  );
  const dates = Buffer.from(
    'service_id,date,exception_type\nWEEK,20261028,2\nSUN,20261101,1\nOLD,20250101,1\n',
  );
  assert.deepEqual(Object.fromEntries(serviceDates(calendar, dates, '20261026', '20261102')), {
    WEEK: ['20261026', '20261027', '20261029', '20261030', '20261102'],
    SUN: ['20261101'],
  });
});

test('a big file inflated as a stream: lines across chunks, CRLF, no final newline', async () => {
  // Over 1 MB of rows of every length: many cut between two chunks of 256 KB.
  const lines = ['trip_id,stop_id,name'];
  for (let index = 0; lines.join('\r\n').length < 1200000; index += 1) {
    lines.push(`T${index},${index % 977},"Arrêt, ${'é'.repeat(index % 53)}"`);
  }
  const text = `\uFEFF${lines.join('\r\n')}`;
  const expected = [];
  eachRow(Buffer.from(text), (row, column) => expected.push(row[column('name')]));
  assert.equal(expected.length, lines.length - 1);
  for (const store of [false, true]) {
    const zip = makeZip({ 'stop_times.txt': text }, { store });
    const rows = [];
    await eachEntryRow(zip, zipEntries(zip), 'stop_times.txt', (row, column) => {
      rows.push(row[column('name')]);
    });
    assert.deepEqual(rows, expected);
  }
  // The last line, without its line break, is read too.
  assert.equal(expected.at(-1), `Arrêt, ${'é'.repeat((lines.length - 2) % 53)}`);
  const zip = makeZip({ 'a.txt': 'a' });
  await eachEntryRow(zip, zipEntries(zip), 'none.txt', () => assert.fail('no row'));
});

test('the GTFS of DiviaMobilités: reference data, then the departures of some platforms', async () => {
  const reference = await readGtfs(GTFS_ZIP);
  // 12 routes in routes.txt: the staff shuttle 83 is left out.
  assert.equal(reference.routes.length, 11);
  assert.ok(!reference.routes.some((route) => route.id === '4-83'));
  assert.equal(reference.stops.length, 525);
  assert.equal(reference.timetable, null);
  // Darcy, a platform of the trams T1 and T2 towards Quetigny and Valmy.
  assert.deepEqual(reference.linesByStop['4-1462'], ['4-T1', '4-T2']);
  const { timetable } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set(['4-1462']),
    from: '20261201',
    to: '20261203',
  });
  assert.equal(timetable.rows.length, 15);
  for (const [tripId, stopId, seconds] of timetable.rows) {
    assert.equal(stopId, '4-1462');
    assert.ok(seconds > 18 * 3600 && seconds < 20 * 3600);
    const trip = timetable.trips[tripId];
    assert.ok(['4-T1', '4-T2'].includes(trip[0]), tripId);
    assert.ok(['QUETIGNY Centre', 'DIJON Valmy'].includes(trip[2]), trip[2]);
    // The services come from calendar_dates.txt only (calendar.txt is empty).
    assert.ok(timetable.services[trip[1]].includes('20261202'));
  }
  // A terminus is an arrival, never a departure (the rows are not in order).
  const rows = gtfsFiles()
    ['stop_times.txt'].trim()
    .split('\n')
    .slice(1)
    .map((l) => l.split(','));
  const [tripId] = rows[0];
  const last = rows
    .filter((row) => row[0] === tripId)
    .sort((a, b) => Number(b[4]) - Number(a[4]))[0];
  const { timetable: end } = await readGtfs(GTFS_ZIP, {
    stopIds: new Set([last[3]]),
    from: '20261201',
    to: '20261203',
  });
  assert.ok(!end.rows.some((row) => row[0] === tripId));
});

test('a trip without a headsign, or headed "Divia", heads for its last stop', async () => {
  const zip = makeZip({
    'routes.txt': 'route_id,route_short_name,route_long_name,route_type\nX,X,Navette,3\n',
    'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\nA,Alpha,47.3,5.0\nB,Bêta,47.3,5.1\n',
    'trips.txt':
      'route_id,service_id,trip_id,trip_headsign\nX,S,T1,\nX,S,T2,Ailleurs\nX,S,T3,Divia\n',
    'calendar_dates.txt': 'service_id,date,exception_type\nS,20261202,1\n',
    'stop_times.txt':
      'trip_id,arrival_time,departure_time,stop_id,stop_sequence\n' +
      'T1,10:00:00,10:00:00,A,1\nT1,10:10:00,10:10:00,B,2\n' +
      'T2,11:00:00,11:00:00,A,1\nT2,11:10:00,11:10:00,B,2\n' +
      'T3,12:00:00,12:00:00,A,1\nT3,12:10:00,12:10:00,B,2\n',
  });
  const small = await readGtfs(zip, { stopIds: new Set(['A']), from: '20261202', to: '20261202' });
  assert.equal(small.timetable.trips.T1[2], 'Bêta');
  assert.equal(small.timetable.trips.T2[2], 'Ailleurs');
  assert.equal(small.timetable.trips.T3[2], 'Bêta');
});

test('staff routes, trips without passengers and routes without a trip are left out', async () => {
  const zip = makeZip({
    'routes.txt':
      'route_id,route_short_name,route_long_name,route_type\n' +
      '4-12,12,PLOMBIERES <> Parc de la Colombiere,3\n' +
      '4-83,83,Navette personnel,3\n' +
      '4-98,98,Services ateliers,3\n' +
      '4-99,99,Services speciaux,3\n' +
      '4-PB,PB,PLAN B,3\n',
    'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\nA,Alpha,47.3,5.0\nB,Bêta,47.3,5.1\n',
    'trips.txt':
      'route_id,service_id,trip_id,trip_headsign\n' +
      '4-12,S,P1,PLOMBIERES\n4-12,S,P2,Ne prend pas de voyageurs\n' +
      '4-83,S,N1,Divia\n4-98,S,W1,Dépôt\n4-99,S,W2,Dépôt\n',
    'calendar_dates.txt': 'service_id,date,exception_type\nS,20261202,1\n',
    // A header holding spaces, as in the GTFS of Divia.
    'stop_times.txt':
      'trip_id,arrival_time,departure_time,stop_id,stop_sequence, pickup_type,drop_off_type\n' +
      ['P1', 'P2', 'N1', 'W1', 'W2']
        .map((trip) => `${trip},10:00:00,10:00:00,A,1,0,0\n${trip},10:10:00,10:10:00,B,2,0,0\n`)
        .join(''),
  });
  const gtfs = await readGtfs(zip, { stopIds: new Set(['A']), from: '20261202', to: '20261202' });
  assert.deepEqual(
    gtfs.routes.map((route) => route.id),
    ['4-12'],
  );
  assert.deepEqual(gtfs.linesByStop.A, ['4-12']);
  assert.deepEqual(Object.keys(gtfs.timetable.trips), ['P1']);
  assert.deepEqual(gtfs.timetable.rows, [['P1', 'A', 10 * 3600]]);
});

test('a GTFS without its files is refused', async () => {
  await assert.rejects(readGtfs(makeZip({ 'agency.txt': 'agency_id\nKD\n' })), {
    kind: 'invalid',
  });
});
