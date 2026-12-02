// The traps of the Gladys core that the fake Gladys does not catch
// (community feedback, thread 11005): a device is only polled with
// should_poll AND poll_frequency, every feature needs min / max / read_only /
// has_feedback, a wrong category / type pair shows no icon nor label, and a
// single invalid field rejects the whole discovery batch.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';

import {
  stopKey,
  followedName,
  idsOf,
  parseExternalId,
  buildStopDevice,
  buildStopStates,
  DEVICE_TYPES,
} from '../src/device.js';
import { LANGUAGES } from '../src/i18n.js';
import { fakeGladys, NOW, TZ, passage } from './helpers/fixtures.js';

const DARCY_T1 = {
  stop: { code: 'darcy', name: 'Darcy' },
  line: { id: '4-T1', name: 'T1', mode: 'tram' },
  direction: 'Quetigny',
};
DARCY_T1.key = stopKey(DARCY_T1.stop, DARCY_T1.line, DARCY_T1.direction);
DARCY_T1.name = followedName(DARCY_T1);
const FOCH = {
  stop: { code: 'foch-gare', name: 'Foch Gare' },
  line: null,
  direction: '',
};
FOCH.key = stopKey(FOCH.stop, null, '');
FOCH.name = followedName(FOCH);
const COROL = {
  stop: { code: 'inspe', name: 'INSPE' },
  line: { id: '4-CO', name: 'CO', mode: 'bus' },
  direction: '',
};
COROL.key = stopKey(COROL.stop, COROL.line, '');
COROL.name = followedName(COROL);
const PASSAGES = [
  passage({ time: '19:20', delay: 1 }),
  passage({ time: '19:35', delay: 0 }),
  passage({ time: '19:12', line: 'T2', destination: 'DIJON Valmy' }),
];
const forStop = (list) =>
  list.filter((entry) => entry.lineId === '4-T1').sort((a, b) => a.at - b.at);

const devices = (language) => [
  buildStopDevice(fakeGladys, DARCY_T1, language),
  buildStopDevice(fakeGladys, FOCH, language),
  buildStopDevice(fakeGladys, COROL, language),
];

// Pairs with an icon and a label in the Gladys front (front/src/utils/consts.js).
const PAIRS = [
  [DEVICE_FEATURE_CATEGORIES.TEXT, DEVICE_FEATURE_TYPES.TEXT.TEXT, undefined],
  [
    DEVICE_FEATURE_CATEGORIES.DURATION,
    DEVICE_FEATURE_TYPES.DURATION.INTEGER,
    DEVICE_FEATURE_UNITS.MINUTES,
  ],
];

test('devices are never polled by Gladys: the integration has its own timer', () => {
  for (const device of devices('en')) {
    assert.equal(device.should_poll, false, device.external_id);
    assert.equal(device.poll_frequency, undefined);
  }
});

test('every feature carries min, max, read_only and has_feedback, in every language', () => {
  for (const language of LANGUAGES) {
    for (const device of devices(language)) {
      for (const feature of device.features) {
        for (const key of ['min', 'max']) {
          assert.equal(typeof feature[key], 'number', `${feature.external_id}.${key}`);
        }
        assert.ok(feature.min <= feature.max, feature.external_id);
        assert.equal(feature.read_only, true, feature.external_id);
        assert.equal(feature.has_feedback, false, feature.external_id);
        assert.ok(feature.name.length > 0 && feature.name.length <= 255);
      }
      const names = new Set(device.features.map((feature) => feature.name));
      assert.equal(names.size, device.features.length, 'every feature has its own name');
    }
  }
});

test('category / type / unit pairs known to the Gladys front, from the SDK constants', () => {
  for (const feature of devices('en').flatMap((device) => device.features)) {
    assert.ok(
      PAIRS.some(
        ([category, type, unit]) =>
          feature.category === category && feature.type === type && feature.unit === unit,
      ),
      `${feature.external_id}: ${feature.category}/${feature.type}/${feature.unit}`,
    );
  }
});

test('ids from the code of the stop, the line name and the direction; read back', () => {
  const [darcy, foch, corol] = devices('fr');
  // The line name ("T1"), not the route id ("4-T1").
  assert.equal(darcy.external_id, 'ext:divia-dijon:stop:darcy_t1_quetigny');
  assert.equal(darcy.name, 'Divia Darcy (T1 → Quetigny)');
  assert.equal(darcy.model, 'DiviaMobilités');
  assert.equal(foch.external_id, 'ext:divia-dijon:stop:foch-gare');
  assert.equal(foch.name, 'Divia Foch Gare');
  assert.deepEqual(
    [corol.external_id, corol.name],
    ['ext:divia-dijon:stop:inspe_co', 'Divia INSPE (CO)'],
  );
  assert.equal(stopKey({ code: 'darcy' }, { id: '4-T1', name: 'T1' }, ''), 'darcy_t1');
  assert.deepEqual(parseExternalId('ext:divia-dijon:stop:foch-gare:wait'), {
    type: 'stop',
    key: 'foch-gare',
  });
  assert.deepEqual(parseExternalId('ext:divia-dijon:stop:darcy_t1'), {
    type: 'stop',
    key: 'darcy_t1',
  });
  // No line device.
  assert.equal(parseExternalId('ext:divia-dijon:line:T1'), null);
  assert.equal(parseExternalId('something'), null);
  // Other accents or case in the direction: the same device.
  assert.equal(stopKey(DARCY_T1.stop, DARCY_T1.line, 'QUÉTIGNY'), DARCY_T1.key);
  assert.deepEqual(
    darcy.params.map((param) => [param.name, param.value]),
    [
      ['DIVIA_STOP', 'Darcy'],
      ['DIVIA_LINE', 'T1'],
      ['DIVIA_DIRECTION', 'Quetigny'],
    ],
  );
});

test('stop states: the next passage, the two waits and the delay', () => {
  const states = buildStopStates(fakeGladys, DARCY_T1, forStop(PASSAGES), {
    language: 'fr',
    now: NOW,
    timeZone: TZ,
  });
  const byKey = Object.fromEntries(
    states.map((s) => [s.device_feature_external_id.split(':').pop(), s.state ?? s.text]),
  );
  // 19:05:33: the T1 of 19:20, 1 min late (19:21), then the one of 19:35.
  assert.equal(byKey.wait, 15);
  assert.equal(byKey.following, 29);
  assert.equal(byKey.delay, 1);
  assert.equal(byKey.next, 'T1 → QUETIGNY Centre · 15 min (+1 min de retard)');
  // Announced early: no negative delay.
  const early = buildStopStates(fakeGladys, DARCY_T1, [passage({ time: '19:20', delay: -4 })], {
    language: 'en',
    now: NOW,
    timeZone: TZ,
  });
  assert.equal(early.find((s) => s.device_feature_external_id.endsWith(':delay')).state, 0);
  assert.equal(early[0].text, 'T1 → QUETIGNY Centre · 10 min');
  // The timetable only: no delay published, the text says it.
  const scheduled = buildStopStates(
    fakeGladys,
    DARCY_T1,
    [passage({ time: '19:15', realtime: false })],
    { language: 'en', now: NOW, timeZone: TZ },
  );
  assert.deepEqual(
    scheduled.map((s) => s.device_feature_external_id.split(':').pop()),
    ['next', 'wait'],
  );
  assert.equal(scheduled[0].text, 'T1 → QUETIGNY Centre · 9 min (timetable)');
  // Nothing announced: the waits are left untouched.
  const empty = buildStopStates(fakeGladys, FOCH, [], { language: 'es', now: NOW });
  assert.deepEqual(
    empty.map((s) => s.text),
    ['Ningún paso anunciado'],
  );
});

test('the discovery batch and the states pass the checks of the fake host API', async (t) => {
  const gladys = createFakeGladys({});
  t.after(() => gladys.fake.shutdown());
  await gladys.connect();
  for (const language of LANGUAGES) {
    await gladys.publishDiscoveredDevices([
      buildStopDevice(gladys, DARCY_T1, language),
      buildStopDevice(gladys, FOCH, language),
    ]);
  }
  const [stop] = gladys.fake.discoveredDevices;
  await gladys.fake.deviceCreated(stop);
  await gladys.publishStates(
    buildStopStates(gladys, DARCY_T1, forStop(PASSAGES), { language: 'en', now: NOW }),
  );
  assert.equal(idsOf(gladys, DEVICE_TYPES.STOP, DARCY_T1.key).device, stop.external_id);
  assert.equal(gladys.fake.lastState(`${stop.external_id}:wait`), 15);
});
