// Reading a Search Console export ZIP (modules/seo/lib/gsc-export.ts). Pure: no database. The rows below are shaped
// like a real export from a site under a month old (2026-12-14): its first day had no impressions, so Google left
// CTR and Position blank, which used to reject the whole report.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readGscExport, combineGscExports } from '../modules/seo/lib/gsc-export.ts';

/** A minimal ZIP with stored (uncompressed) entries, the same layout Google writes. */
function zip(files: Record<string, string>) {
  const locals: Buffer[] = [], centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(name), data = Buffer.from(text);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(n.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(n.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, n, data); centrals.push(central, n);
    offset += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(centrals.length / 2, 8); end.writeUInt16LE(centrals.length / 2, 10);
  end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

const report = (range: string, chart: string) => zip({
  'Filters.csv': `Filter,Value\nSearch type,Web (text-based)\nDate,${range}\n`,
  'Queries.csv': 'Top queries,Clicks,Impressions,CTR,Position\nai girlfriend app,1,3,33.33%,19\n',
  'Pages.csv': 'Top pages,Clicks,Impressions,CTR,Position\nhttps://example.com/,17,172,9.88%,8.25\n',
  'Chart.csv': 'Date,Clicks,Impressions,CTR,Position\n' + chart,
});

test('a day with no impressions (blank CTR and Position) is read as zero, not an error', () => {
  const r = readGscExport(report('Last 28 days', '2026-11-25,0,0,,\n2026-11-26,2,19,10.53%,8.9\n2026-11-27,0,17,0%,5.2\n'), 'example.com');
  assert.equal(r.days, 28);
  assert.deepEqual(r.dates.map((d) => [d.day, d.clicks, d.impressions]), [['2026-11-25', 0, 0], ['2026-11-26', 2, 19], ['2026-11-27', 0, 17]]);
  const { totals } = combineGscExports([r]);
  assert.equal(totals.clicks, 2);
  assert.equal(totals.impressions, 36);
});

test('a blank position on a day that had impressions is still rejected', () => {
  assert.throws(() => readGscExport(report('Last 28 days', '2026-11-26,2,19,10.53%,\n'), 'example.com'), /couldn’t be read \(row 2026-11-26\)/);
});

test('blank clicks or impressions are rejected', () => {
  assert.throws(() => readGscExport(report('Last 28 days', '2026-11-25,,0,,\n'), 'example.com'), /couldn’t be read/);
  assert.throws(() => readGscExport(report('Last 28 days', '2026-11-25,0,,,\n'), 'example.com'), /couldn’t be read/);
});
