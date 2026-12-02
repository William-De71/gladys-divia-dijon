// Builds the widget contents of the illustrations with the integration's own
// code: node gen.mjs <repo> <out.json> (run by render.sh)
//
// The departures widget on a real Wednesday evening in Dijon: the open data
// of Divia read on 2026-12-02 at 19:05 and kept in test/fixtures (the GTFS of
// the day and the trip updates of that minute) go through the real code
// (src/gtfs.js, src/departures.js) and the real widget builder
// (src/widgets.js): Darcy alone, then République and Foch Gare in one list.
// The bus 30 trips Divia cancelled that evening fall beyond the rows shown:
// added to show what the widget does, a cancelled tram T1 towards Quetigny.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const [repo, out] = process.argv.slice(2);
const load = (path) => import(pathToFileURL(`${repo}/${path}`).href);
const { buildDeparturesWidget } = await load('src/widgets.js');
const { LANGUAGES } = await load('src/i18n.js');
const { NOW, TZ, fixturePassages } = await load('test/helpers/fixtures.js');
const manifest = JSON.parse(readFileSync(`${repo}/gladys-assistant-integration.json`, 'utf8'));

const passages = await fixturePassages('Darcy');
const quetigny = passages.filter(
  (p) => p.lineId === '4-T1' && p.destination.startsWith('QUETIGNY'),
);
quetigny[1].cancelled = true;
const boards = [
  { title: 'République', passages: await fixturePassages('République'), readAt: NOW },
  { title: 'Foch Gare', passages: await fixturePassages('Foch Gare'), readAt: NOW },
];

const contents = {};
for (const language of LANGUAGES) {
  const options = { count: 8, language, now: NOW, timeZone: TZ };
  contents[language] = {
    departures: buildDeparturesWidget({
      title: 'Darcy',
      passages,
      readAt: NOW,
      ...options,
    }),
    several: buildDeparturesWidget({ boards, ...options, count: 3 }),
  };
}
const card = manifest.widgets.find((w) => w.key === 'departures');
// The second card is the same widget, set to several stops.
const widgets = {
  departures: { icon: card.icon, label: card.label },
  several: { icon: card.icon, label: card.label },
};
writeFileSync(out, JSON.stringify({ now: NOW, widgets, contents }));
