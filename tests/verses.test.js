// engine/verses/get.mjs of the motion graphics kit, with pretend sources. The texts are as the two sources write them.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const GET = path.resolve(import.meta.dirname, '../factory/by-hand/motion-graphics/kit/engine/verses/get.mjs');
const OPENING = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';
const WITH_SHADDA = OPENING.replace('\u0628', '\u0628\u0651'); // alquran.cloud writes chapters 95 and 97 like this

// Runs the script for a verse whose first source sends `sent` and whose second source sends `other`
function get(t, key, sent, other = sent) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verse-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const [chapter, number] = key.split(':').map(Number);
  const first = key === '1:1' ? sent : OPENING;
  const fake = `
    const answers = {
      '/v1/ayah/1:1/quran-uthmani': { data: { text: ${JSON.stringify(`\uFEFF${first}`)} } },
      '/v1/ayah/${key}/editions/quran-uthmani,en.pickthall': { data: [
        { text: ${JSON.stringify(sent)}, numberInSurah: ${number}, surah: { number: ${chapter}, englishName: 'A chapter' } },
        { text: 'A translation', edition: { englishName: 'A translator' } },
      ] },
      '/api/v4/quran/verses/uthmani': { verses: [{ verse_key: '${key}', text_uthmani: ${JSON.stringify(other)} }] },
    };
    globalThis.fetch = async (url) => Response.json(answers[decodeURIComponent(new URL(url).pathname)]);
  `;
  const preload = `data:text/javascript,${encodeURIComponent(fake)}`;
  const run = spawnSync(process.execPath, ['--import', preload, GET, key, dir], { encoding: 'utf8' });
  const file = path.join(dir, 'verses.json');
  return { ...run, verse: fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8'))[key] : undefined };
}

for (const [key, opening, words] of [
  ['2:1', OPENING, 'الٓمٓ'],
  ['95:1', WITH_SHADDA, 'وَٱلتِّينِ وَٱلزَّيْتُونِ'],
  ['97:1', WITH_SHADDA, 'إِنَّآ أَنزَلْنَٰهُ فِى لَيْلَةِ ٱلْقَدْرِ'],
])
  test(`verse ${key} is saved without the opening words of its chapter`, (t) => {
    const { status, stderr, verse } = get(t, key, `${opening} ${words}`, words);
    assert.equal(status, 0, stderr);
    assert.equal(verse.arabic, words);
  });

test('verse 1:1 is the opening words themselves and stays whole', (t) => {
  const { status, stderr, verse } = get(t, '1:1', OPENING);
  assert.equal(status, 0, stderr);
  assert.equal(verse.arabic, OPENING);
});

test('a verse whose letters differ between the sources is still not saved', (t) => {
  const { status, stderr, verse } = get(t, '95:1', `${WITH_SHADDA} وَٱلتِّينِ`, 'وَٱلزَّيْتُونِ');
  assert.equal(status, 1);
  assert.match(stderr, /do not have the same letters/);
  assert.equal(verse, undefined);
});
