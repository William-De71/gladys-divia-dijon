import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeConfig,
  readLanguage,
  readInterval,
  parseAddedStops,
  DEFAULT_INTERVAL,
  MAX_ADDED_STOPS,
} from '../src/config.js';

test('stops, interval and language from the raw config', () => {
  const config = normalizeConfig({
    stop_1: ' Darcy ',
    stop_1_line: 'T1',
    stop_1_direction: 'Quetigny',
    stop_2: '',
    stop_3: 'grangier',
    interval: '30',
    language: 'de',
  });
  assert.deepEqual(config, {
    stops: [
      { slot: 1, stop: 'Darcy', line: 'T1', direction: 'Quetigny' },
      { slot: 3, stop: 'grangier', line: '', direction: '' },
    ],
    addedStops: [],
    interval: 30,
    language: 'de',
  });
  assert.deepEqual(normalizeConfig(null), {
    stops: [],
    addedStops: [],
    interval: DEFAULT_INTERVAL,
    language: 'auto',
  });
});

test('bounds: the intervals offered, the stored language', () => {
  assert.equal(readInterval(45), DEFAULT_INTERVAL);
  assert.equal(readInterval(300), 300);
  assert.equal(readLanguage({ last_language: 'es' }, 'fr'), 'es');
  assert.equal(readLanguage({ last_language: 'español' }, 'fr'), 'fr');
  assert.equal(readLanguage(undefined, 'en'), 'en');
});

test('the stops added with the buttons follow the three of the form', () => {
  const added = [
    { stop: 'darcy', line: '4-T2', direction: '' },
    { stop: ' Grangier ', line: '', direction: 'Toison' },
    { stop: '', line: '4-L9' },
    'Grangier',
  ];
  const config = normalizeConfig({ stop_2: 'République', added_stops: added });
  assert.deepEqual(config.stops, [
    { slot: 2, stop: 'République', line: '', direction: '' },
    { slot: null, added: 1, stop: 'darcy', line: '4-T2', direction: '' },
    { slot: null, added: 2, stop: 'Grangier', line: '', direction: 'Toison' },
  ]);
  assert.equal(config.addedStops.length, 2);
  // Stored as JSON text by an older core: read the same.
  assert.deepEqual(parseAddedStops(JSON.stringify(added)), config.addedStops);
  assert.deepEqual(parseAddedStops('not json'), []);
  assert.deepEqual(parseAddedStops(undefined), []);
  const many = Array.from({ length: 20 }, (_, n) => ({ stop: `S${n}` }));
  assert.equal(parseAddedStops(many).length, MAX_ADDED_STOPS);
});
