// engine/data/owid.mjs of the math and data kit, with a pretend Our World in Data
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const OWID = path.resolve(import.meta.dirname, '../factory/by-hand/math-and-data/kit/engine/data/owid.mjs');
const CSV = 'entity,code,year,solar\nGermany,DEU,2022,10\nItaly,ITA,2022,8\nSpain,ESP,2022,12\n';
const META = { chart: { title: 'Solar' }, columns: { solar: { shortUnit: '%', citationShort: 'Ember' } } };

function get(t, ...options) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chart-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const fake = `globalThis.fetch = async (url) =>
    url.includes('.csv?') ? new Response(${JSON.stringify(CSV)}) : Response.json(${JSON.stringify(META)});`;
  const preload = `data:text/javascript,${encodeURIComponent(fake)}`;
  const out = path.join(dir, 'data.json');
  const run = spawnSync(process.execPath, ['--import', preload, OWID, 'solar', out, ...options], { encoding: 'utf8' });
  return { ...run, data: fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : undefined };
}

for (const codes of ['ITA,DEU', 'ita,deu', 'ITA, DEU'])
  test(`--codes "${codes}" takes these two countries`, (t) => {
    const { status, stderr, data } = get(t, '--codes', codes);
    assert.equal(status, 0, stderr);
    assert.deepEqual(Object.keys(data.countries).sort(), ['DEU', 'ITA']);
  });

for (const options of [
  ['--codes', 'XXX'],
  ['--from', '2030'],
])
  test(`${options.join(' ')} leaves no numbers, so no file is written`, (t) => {
    const { status, stderr, data } = get(t, ...options);
    assert.equal(status, 1);
    assert.match(stderr, /No numbers are left/);
    assert.equal(data, undefined);
  });

test('an unquoted space after a comma keeps the next code and stops at the next flag', (t) => {
  const { status, stderr, data } = get(t, '--codes', 'ita,', 'DEU', '--from', '2022');
  assert.equal(status, 0, stderr);
  assert.deepEqual(Object.keys(data.countries).sort(), ['DEU', 'ITA']);
});
