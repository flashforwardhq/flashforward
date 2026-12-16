// Build the music index (modules/social/music/index.json, committed) from swayam1998/CC0-1.0-Music: CC0 / public
// domain tracks, linked, not copied. Nothing is downloaded here: a Reel downloads a track the first time it uses it
// and keeps it in modules/social/music/cache/ (lib/reel.ts → musicFor).
//
// Only the tracks picked below go in, each with the mood Flash asks for (upbeat, chill, warm, funny, epic,
// festive). They're picked and given a mood by their titles, from FreePD and Pixabay (made as background music);
// horror, war and game-battle tracks are left out because they don't suit a small business's Reels.
//
//   node scripts/music-index.ts [--branch main]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../src/config.ts';

const REPO = 'swayam1998/CC0-1.0-Music';
const i = process.argv.indexOf('--branch');
const branch = i > 0 ? process.argv[i + 1] : 'main';
const MAX_BYTES = 12_000_000;

const PICKS: Record<string, string[]> = {
  upbeat: [
    'And Here We Go', 'Advertime', 'Backbeat', 'Be Jammin', 'Beat One', 'Bollywood Groove', 'Breaking Bollywood', 'Busybody',
    'City Run', 'City Sunshine', 'Downtown Boogie', 'Energizing', 'Funkeriffic', 'Funky Energy Loop', 'Funshine',
    'Gotta Keep On Movin', 'Groovin', 'Happy Whistling Ukulele', 'Hippety Hop', 'Lucky Break', 'Patience Party',
    'Pump up your Graduation', 'Rush', 'Shenzhen Nightlife', 'Sunny Rasta', 'Take the Ride', 'Ukulele Song', 'Vintage Party',
  ],
  chill: [
    '3 am West End', 'Aquarium', 'Bass Meant Jazz', 'Be Chillin', 'Compy Jazz', 'Coy Koi', 'Flutey Jazz',
    'Kalimba Relaxation Music', 'Martini Sunset', 'Meditating Beat', 'Midnight in the Green House', 'Pina Colada', 'Pond',
    'River Meditation', 'Screen Saver', 'Slice of Life', 'Study and Relax', 'Sunday Dub', 'Take the Sting Out - Jazz Fi',
    'guitar-mellow-beat-20221122-128596', 'green-sky-125179',
  ],
  warm: [
    'Adding the Sun', 'Connecting Rainbows', 'Elevate Inspirate', 'Finally See The Light', 'Hold Me, Love Me', 'Hopeful',
    'Infinite Peace', 'Infinite Wonder', 'Inspiration', "Joey's Song", 'Journey of Hope', 'Lovely Piano Song',
    'Nostalgic Piano', 'One Step Closer', 'Relaxing Ballad', 'Romantic Inspiration', 'Shining Stars', 'Wisdom in the Sun',
  ],
  funny: [
    'Big Eyes', 'Comic Game Loop - Mischief', 'Dance of the Tuba Plum Fairy', 'Fake It Til You Fake It', 'Fancy Family',
    'Foam Rubber', 'Frogs Legs Rag', 'Going Bananas', 'Hillbilly Swing', 'Hold on a Sec', 'Improved Ice Cream Truck',
    'Le Baguette', 'Llama in Pajama', 'Lukewarm Banjo', 'Managing Mischief', 'Maple Leaf Rag', 'My Giant Bunny Friend',
    'Opener Comedy', 'Pickled Pink', 'Silly Boy', 'Silly Intro', 'Spring Chicken', 'The Entertainer', 'Wakka Wakka',
  ],
  epic: [
    'Action Strike', 'Adventure', 'Apex', 'Emotional Blockbuster 2', 'Epic Blockbuster 2', 'Fanfare X', 'Heroic Adventure',
    'Horizon Flare', 'Inventing Flight', 'Kings Trailer', 'New Hero in Town', 'Strength of the Titans', 'Video Game Blockbuster',
  ],
  festive: [
    'Celebration', 'Deck the Halls', 'Fireworks', 'Holiday Weasel', 'We Wish You a Merry Christmas',
    'a-french-christmas-patapan-intro-125325', 'christmas-intro-o-little-town-of-bethlehem-125582', 'happy-thanksgiving-148908',
  ],
};
const moodOf = new Map(Object.entries(PICKS).flatMap(([mood, titles]) => titles.map((t) => [t, mood] as const)));

const res = await fetch(`https://api.github.com/repos/${REPO}/git/trees/${encodeURIComponent(branch)}?recursive=1`, { headers: { 'User-Agent': 'FlashForward', Accept: 'application/vnd.github+json' } });
if (!res.ok) { console.error(`GitHub: ${res.status} ${await res.text()}`); process.exit(1); }
const tree: any = await res.json();
const items: { file: string; url: string; size: number; mood: string; title: string }[] = [];
const found = new Set<string>();
let big = 0;
for (const t of tree.tree ?? []) {
  if (t.type !== 'blob' || !/^(freepd\.com|pixbay\.com)\/[^/]+\.mp3$/i.test(t.path)) continue;
  const title = t.path.split('/')[1].replace(/\.mp3$/i, '');
  const mood = moodOf.get(title);
  if (!mood) continue;
  found.add(title);
  if (t.size > MAX_BYTES) { big++; continue; }
  const url = `https://raw.githubusercontent.com/${REPO}/${encodeURIComponent(branch)}/${t.path.split('/').map(encodeURIComponent).join('/')}`;
  items.push({ file: t.path, url, size: t.size, mood, title: title.replace(/-\d{5,}$/, '').replace(/-/g, ' ') });
}
const missing = [...moodOf.keys()].filter((t) => !found.has(t));
const dir = join(ROOT, 'modules', 'social', 'music');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'index.json'), `${JSON.stringify({ source: `https://github.com/${REPO}`, licence: 'CC0-1.0 (public domain)', branch, built: new Date().toISOString(), items }, null, 2)}\n`);
const by = Object.keys(PICKS).map((m) => `${m} ${items.filter((x) => x.mood === m).length}`).join(', ');
console.log(`${items.length} tracks indexed (${by}); ${big} left out as over ${MAX_BYTES / 1e6} MB → modules/social/music/index.json`);
if (missing.length) console.log(`Not in the repo: ${missing.join(', ')}`);
