import { inflateRawSync } from 'node:zlib';
import { textOf, num, parseCsv, table } from './downloads.ts';

export const GSC_ZIP_LIMIT = 8 * 1024 * 1024;
const wanted = new Set(['filters.csv', 'queries.csv', 'pages.csv', 'chart.csv', 'dates.csv']);

export const gscExportName = (host: string) => new RegExp(
  '(?:^|[^a-z0-9.-])(?:www\\.)?' + host.replace(/[.*+?^$+{}()|[\]\\]/g, '\\$&') + '[-_]+Performance-on-Search.*\\.zip$', 'i');

/** Google writes a small, single-volume ZIP. Read only the report tables, without extracting files or requiring unzip. */
function csvEntries(zip: Buffer) {
  const files = new Map<string, string[][]>();
  if (zip.length < 22 || zip.length > GSC_ZIP_LIMIT) throw new Error('Choose a Search Console ZIP under 8 MB.');
  const invalid = () => new Error('That ZIP couldn’t be read. Export a fresh CSV ZIP from Search Console.');
  let end = zip.length - 22;
  while (end >= Math.max(0, zip.length - 65_557)) {
    if (zip.readUInt32LE(end) === 0x06054b50 && end + 22 + zip.readUInt16LE(end + 20) === zip.length) break;
    end--;
  }
  if (end < Math.max(0, zip.length - 65_557) || zip.readUInt32LE(end + 4) !== 0) throw invalid();
  const count = zip.readUInt16LE(end + 10);
  let offset = zip.readUInt32LE(end + 16);
  if (count > 100 || zip.readUInt32LE(end + 12) !== end - offset) throw invalid();
  for (let i = 0; i < count; i++) {
    if (offset + 46 > end || zip.readUInt32LE(offset) !== 0x02014b50) throw invalid();
    const nameEnd = offset + 46 + zip.readUInt16LE(offset + 28);
    const next = nameEnd + zip.readUInt16LE(offset + 30) + zip.readUInt16LE(offset + 32);
    if (next > end) throw invalid();
    const name = zip.toString('utf8', offset + 46, nameEnd).toLowerCase();
    if (wanted.has(name)) {
      const method = zip.readUInt16LE(offset + 10);
      const size = zip.readUInt32LE(offset + 24);
      const compressed = zip.readUInt32LE(offset + 20);
      const local = zip.readUInt32LE(offset + 42);
      if (files.has(name) || size > GSC_ZIP_LIMIT || (zip.readUInt16LE(offset + 8) & 1) ||
          local + 30 > end || zip.readUInt32LE(local) !== 0x04034b50) throw invalid();
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      if (start + compressed > end || (method !== 0 && method !== 8)) throw invalid();
      let csv = zip.subarray(start, start + compressed);
      try { if (method === 8) csv = inflateRawSync(csv, { maxOutputLength: Math.max(size, 1) }); }
      catch { throw invalid(); }
      if (csv.length !== size) throw invalid();
      files.set(name, parseCsv(textOf(csv)));
    }
    offset = next;
  }
  return files;
}

type Range = 7 | 28 | 90;
/** `wider` (SEO 1.12.0): the export is of a bigger property (the whole domain the site is part of, picked by the owner):
 *  pages outside the site are left out instead of refusing the file. */
export function readGscExport(zip: Buffer, host: string, opts: { wider?: boolean } = {}) {
  const files = csvEntries(zip);
  const filters = table(files.get('filters.csv') ?? [], [/^Filter$/i, /^Value$/i]);
  const date = filters.find((row) => row.Filter.toLowerCase() === 'date')?.Value ?? '';
  const search = filters.find((row) => row.Filter.toLowerCase() === 'search type')?.Value ?? '';
  const days: Range | undefined = /^last 28 days$/i.test(date) ? 28 : /^last 7 days$/i.test(date) ? 7 :
    /^last (?:3 months|90 days)$/i.test(date) ? 90 : undefined;
  if (!days || !/^web(?: \(text-based\))?$/i.test(search) || filters.some((r) => !/^(date|search type)$/i.test(r.Filter))) {
    throw new Error('Export an unfiltered Web report from Search Console for the last 28 days, 7 days, or 3 months.');
  }
  const headers = ['Clicks', 'Impressions', 'Position'];
  function read(name: string, first: string) {
    const csv = files.get(name);
    const columns = [first, ...headers];
    if (!csv || !columns.every((column) => csv[0]?.includes(column)) || csv.length > 1001) {
      throw new Error('That file is missing a Search Console report table. Choose the ZIP from Export → Download CSV.');
    }
    return table(csv, columns.map((column) => new RegExp('^' + column + '$')));
  }
  const metrics = (x: Record<string, string>) => ({ clicks: num(x.Clicks), impressions: num(x.Impressions), position: num(x.Position) });
  const queries = read('queries.csv', 'Top queries').filter((x) => x['Top queries']).map((x) => ({ key: x['Top queries'], ...metrics(x) }));
  const outside = (page: { key: string }) => {
    try { const name = new URL(page.key).hostname; return name !== host && !name.endsWith('.' + host); }
    catch { return true; }
  };
  const pages = read('pages.csv', 'Top pages').filter((x) => x['Top pages']).map((x) => ({ key: x['Top pages'], ...metrics(x) }))
    .filter((page) => !opts.wider || !outside(page));
  if (pages.some(outside)) throw new Error('This export includes pages outside the business website. Select the correct Search Console property and export again.');
  const seen = new Set<string>();
  const dates = read(files.has('chart.csv') ? 'chart.csv' : 'dates.csv', 'Date').map((x) => {
    const day = x.Date;
    const parsed = new Date(day);
    const number = (key: string) => /^\d[\d,]*(?:\.\d+)?$/.test(x[key] ?? '');
    // A day with no impressions has no position: Google leaves Position (and CTR) blank. New sites have many of these.
    const unseen = number('Impressions') && num(x.Impressions) === 0 && !(x.Position ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== day || seen.has(day) ||
        !number('Clicks') || !number('Impressions') || (!unseen && !number('Position'))) {
      throw new Error(`The daily clicks and impressions in this export couldn’t be read (row ${day || 'without a date'}).`);
    }
    seen.add(day);
    const m = metrics(x);
    return { day, ...m, ctr: m.impressions ? m.clicks / m.impressions : 0 };
  });
  return { days, queries, pages, dates };
}

export function combineGscExports(reports: ReturnType<typeof readGscExport>[]) {
  const required = reports.findLast((r) => r.days === 28);
  if (!required) throw new Error('Choose the Search Console ZIP for the last 28 days. The 7-day and 3-month reports are optional.');
  const week = reports.findLast((r) => r.days === 7);
  const quarter = reports.findLast((r) => r.days === 90);
  const byDay = new Map([...quarter?.dates ?? [], ...required.dates].map((x) => [x.day, x]));
  const daily = [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
  const clicks = required.dates.reduce((total, row) => total + row.clicks, 0);
  const impressions = required.dates.reduce((total, row) => total + row.impressions, 0);
  const position = impressions ? required.dates.reduce((total, row) => total + row.position * row.impressions, 0) / impressions : 0;
  return {
    daily, queries: required.queries, pages: required.pages, queries7: week?.queries, pages7: week?.pages, queries90: quarter?.queries, pages90: quarter?.pages,
    totals: { clicks, impressions, ctr: impressions ? clicks / impressions : 0, position: Math.round(position * 10) / 10, days: 28,
      asOf: required.dates.reduce((latest, row) => row.day > latest ? row.day : latest, ''),
      missingRanges: [!week && '7 days', !quarter && '3 months'].filter(Boolean) },
  };
}
