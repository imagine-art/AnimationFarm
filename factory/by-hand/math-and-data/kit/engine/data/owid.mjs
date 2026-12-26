// Gets the numbers of a chart from Our World in Data, with the name of the source, and writes data.json for a project.
//
//   node engine/data/owid.mjs share-electricity-solar <project>/data.json --from 2008 --to 2025
//   options: --codes ITA,DEU,ESP              only these countries
//            --large electricity-generation:20   only countries that reach 20 in that other chart, in the last year
//
// The first word is the last part of the chart's address: https://ourworldindata.org/grapher/share-electricity-solar
// What Our World in Data made is CC BY 4.0. Numbers by others keep the licence of their maker: read "source" in data.json.
import fs from 'node:fs';

const [slug, out, ...rest] = process.argv.slice(2);
const option = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : null);
if (!slug || !out) {
  console.log('Usage: node engine/data/owid.mjs <chart> <project>/data.json [--from 2000] [--to 2025] [--codes ITA,DEU] [--large chart:20]');
  process.exit(1);
}
const page = (name, kind) => `https://ourworldindata.org/grapher/${name}.${kind}?v=1&csvType=full&useColumnShortNames=true`;

async function get(name, kind) {
  const answer = await fetch(page(name, kind), { headers: { 'User-Agent': 'moving-chart' } });
  if (!answer.ok) throw new Error(`${answer.status}: is "${name}" the last part of a chart address on ourworldindata.org/grapher?`);
  return kind === 'csv' ? answer.text() : answer.json();
}

// In: a line of a CSV file   Out: its fields. A name with a comma stands in quotes
const fields = (line) => [...line.matchAll(/("([^"]|"")*"|[^,]*)(,|$)/g)].slice(0, -1).map((m) => m[1].replace(/^"|"$/g, '').replaceAll('""', '"'));

async function table(name) {
  const [head, ...lines] = (await get(name, 'csv')).trim().split('\n');
  const names = fields(`${head.trim()},`).map((n) => n.toLowerCase());
  const column = names.findIndex((n, i) => i > 2 && n && !/^(owid_region|time)$/.test(n));
  return lines.map((line) => {
    const f = fields(`${line.trim()},`);
    return { name: f[0], code: f[1], year: Number(f[2]), value: f[column] === '' ? null : Number(f[column]) };
  });
}

const from = Number(option('--from') ?? -9999);
const to = Number(option('--to') ?? 9999);
let rows = (await table(slug)).filter((r) => /^[A-Z]{3}$/.test(r.code) && r.value !== null && r.year >= from && r.year <= to);
const codesAt = rest.indexOf('--codes');
if (codesAt !== -1) {
  // A shell splits --codes ITA, DEU into two arguments unless the list is quoted.
  const codes = new Set();
  for (const part of rest.slice(codesAt + 1)) {
    if (part.startsWith('--')) break;
    for (const code of part.toUpperCase().split(/[\s,]+/)) if (code) codes.add(code);
  }
  rows = rows.filter((r) => codes.has(r.code));
}
let limit = null;
if (option('--large')) {
  const [other, least] = option('--large').split(':');
  const last = new Map();
  for (const r of await table(other)) if (r.value !== null && r.year <= to && r.year >= (last.get(r.code)?.year ?? 0)) last.set(r.code, r);
  rows = rows.filter((r) => (last.get(r.code)?.value ?? 0) >= Number(least));
  limit = { chart: `https://ourworldindata.org/grapher/${other}`, least: Number(least) };
}
if (!rows.length) throw new Error('No numbers are left. Check --codes, --from, --to and --large. Nothing was written.');
const { chart, columns } = await get(slug, 'metadata.json');
const about = Object.values(columns)[0];
const countries = {};
for (const r of rows) (countries[r.code] ??= { name: r.name, values: {} }).values[r.year] = r.value;
fs.writeFileSync(
  out,
  JSON.stringify(
    {
      title: chart.title,
      unit: about.shortUnit ?? about.unit ?? '',
      source: about.citationShort,
      long_source: about.citationLong,
      page: `https://ourworldindata.org/grapher/${slug}`,
      taken: new Date().toISOString().slice(0, 10),
      limit,
      countries,
    },
    null,
    1,
  ),
);
console.log(
  `${Object.keys(countries).length} countries, ${Math.min(...rows.map((r) => r.year))} to ${Math.max(...rows.map((r) => r.year))}. Write this on the screen: ${about.citationShort}`,
);
