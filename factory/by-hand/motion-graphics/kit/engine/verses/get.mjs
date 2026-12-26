// Gets a verse of the Quran and its translation from a checked source, compares it with a second one, and saves it in the project.
// Nobody types a verse, and no AI writes one. If the two sources differ in one letter, nothing is saved.
//
//   node engine/verses/get.mjs 16:68 <project folder>              translation: Pickthall, 1930
//   node engine/verses/get.mjs 16:68 <project folder> en.sahih     another edition of alquran.cloud, see the note below
//
// Arabic: the Uthmani text of the Tanzil Project (tanzil.net, CC BY 3.0, copies must be exact), through alquran.cloud.
// Compared with: api.quran.com. Many newer translations belong to a publisher: ask before you publish them.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const seal = (v) =>
  crypto
    .createHash('sha256')
    .update(JSON.stringify([v.key, v.arabic, v.translation, v.translator]))
    .digest('hex');

// The two sources write the small reading signs above the line differently. Letters and vowels have to be the same
const letters = (text) =>
  text
    .normalize('NFC')
    .replace(/[\u06D6-\u06ED\u0640\u200C-\u200F\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

async function get(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${answer.status} from ${new URL(url).host}`);
  return answer.json();
}

async function main([key, dir, edition = 'en.pickthall']) {
  if (!/^\d{1,3}:\d{1,3}$/.test(key ?? '') || !dir) throw new Error('Usage: node engine/verses/get.mjs <chapter:verse> <project folder> [edition]');
  const { data } = await get(`https://api.alquran.cloud/v1/ayah/${key}/editions/quran-uthmani,${edition}`);
  const [arabic, translation] = data;
  const { verses } = await get(`https://api.quran.com/api/v4/quran/verses/uthmani?verse_key=${key}`);
  if (`${arabic.surah.number}:${arabic.numberInSurah}` !== key || verses[0]?.verse_key !== key) throw new Error(`The sources did not send verse ${key}. Nothing was saved.`);
  // alquran.cloud writes the opening words of a chapter in front of its first verse. They are verse 1:1, so exactly that is taken off
  if (/^([2-9]|\d\d+):1$/.test(key)) {
    const opening = (await get('https://api.alquran.cloud/v1/ayah/1:1/quran-uthmani')).data.text.replace(/^\uFEFF/, '').trim();
    const text = arabic.text.replace(/^\uFEFF/, '');
    // In chapters 95 and 97 the first letter of the opening words also has a shadda
    const found = [opening, opening.replace('\u0628', '\u0628\u0651')].find((words) => text.startsWith(words));
    if (found) arabic.text = text.slice(found.length).trim();
  }
  if (letters(arabic.text) !== letters(verses[0].text_uthmani))
    throw new Error(`The two sources do not have the same letters for ${key}. Nothing was saved. Look at the verse yourself on tanzil.net and quran.com.`);
  const verse = {
    key,
    chapter: arabic.surah.englishName,
    arabic: arabic.text.replace(/^\uFEFF/, '').trim(),
    translation: translation.text,
    translator: translation.edition.englishName,
    source: 'Tanzil Project, tanzil.net',
    taken_from: 'alquran.cloud',
    compared_with: 'api.quran.com',
    taken: new Date().toISOString().slice(0, 10),
  };
  const file = path.join(dir, 'verses.json');
  const all = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  all[key] = { ...verse, seal: seal(verse) };
  fs.writeFileSync(file, JSON.stringify(all, null, 1));
  console.log(
    `${key} (${verse.chapter}) is in ${file}\n${verse.arabic}\n${verse.translation}\nTranslation: ${verse.translator}. Both sources agree. Now read it once yourself on quran.com/${key.replace(':', '/')}.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  await main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
