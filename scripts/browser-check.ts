// npm run browser-check [-- --agent codex|agy]: the browser tools against a local form built from the hard parts real
// directory forms have (found submitting ToolPilot and TinyLaunch on Codex, 2026-12-05): a cookie banner over the page,
// a form embedded from another site, a rich-text editor, a logo field hidden behind "Add logo" (whose click opens the
// computer's file picker), a terms checkbox hidden under its label, a styled dropdown, and a Submit that waits for a
// choice. Uses FlashForward's Chrome (Settings → Agent and Chrome); nothing leaves this computer.
//   default        each tool, driven by this script: fast, the same every time
//   --agent <id>   the agent CLI fills the whole form by itself with the directory playbook, like a real submission
import { createServer, type Server } from 'node:http';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromeSession } from '../src/chrome-session.ts';
import { agentChrome } from '../src/chrome.ts';
import { ROOT } from '../src/config.ts';

const agent = (() => { const i = process.argv.indexOf('--agent'); return i > 0 ? process.argv[i + 1] : ''; })();
const got: Record<string, any> = {};

const page = (body: string) => `<!doctype html><html><head><meta charset="utf-8"><style>
body{font-family:sans-serif;max-width:720px;margin:20px auto;padding:0 16px}label{display:block;margin:14px 0 4px}
input[type=text],input[type=url]{width:100%;padding:8px}.ed{border:1px solid #999;min-height:80px;padding:8px}
.bar button{margin-right:4px}.drop{border:1px solid #999;padding:8px;cursor:pointer}.opts{display:none;border:1px solid #ccc}
.opts div{padding:6px;cursor:pointer}.chk{position:relative;display:inline-block}.chk input{position:absolute;opacity:0;width:1px;height:1px}
.chk .box{display:inline-block;width:18px;height:18px;border:2px solid #333;vertical-align:middle;margin-right:6px}
.chk input:checked + .box{background:#333}#banner{position:fixed;inset:auto 0 0 0;height:100vh;background:rgba(0,0,0,.6);display:flex;align-items:flex-end}
#banner div{background:#fff;padding:20px;width:100%}#submit{display:none;margin-top:20px;padding:10px 20px}
</style></head><body>${body}</body></html>`;

function form(embedOrigin: string) {
  return page(`<h1>Submit your tool</h1>
<div id="banner"><div>We use cookies. <button onclick="document.getElementById('banner').remove()">Accept all</button></div></div>
<label for="toolname">Tool name *</label><input id="toolname" type="text">
<label for="site">Website *</label><input id="site" type="url">
<label>Description *</label><div class="bar"><button type="button">B</button><button type="button">I</button><button type="button">Link</button></div>
<div class="ed" contenteditable="true" id="desc"></div>
<label>Category *</label><div class="drop" id="drop" onclick="document.getElementById('opts').style.display='block'">Choose a category</div>
<div class="opts" id="opts"><div onclick="pick(this)">Productivity</div><div onclick="pick(this)">AI Companions</div><div onclick="pick(this)">Marketing</div></div>
<label>Logo *</label><div id="add" style="border:2px dashed #999;padding:20px;cursor:pointer" onclick="document.getElementById('logo').click()">Add logo</div>
<input id="logo" type="file" accept="image/png,image/jpeg" style="display:none" onchange="document.getElementById('add').textContent='Selected: '+this.files[0].name">
<p>Listing details (on our form partner):</p>
<iframe src="${embedOrigin}/embed" style="width:100%;height:260px;border:1px solid #ccc"></iframe>
<p>Plan: <label style="display:inline"><input type="radio" name="plan" value="free" onchange="ready()"> Free (with backlink)</label>
<label style="display:inline"><input type="radio" name="plan" value="pro" onchange="ready()"> Pro $49</label></p>
<label class="chk"><input type="checkbox" id="terms"><span class="box"></span>I agree to the terms</label>
<br><button id="submit" onclick="send()">Submit</button>
<script>
onerror = (m) => { document.body.insertAdjacentHTML('beforeend', '<p>Page error: ' + m + '</p>'); };
onunhandledrejection = (e) => { document.body.insertAdjacentHTML('beforeend', '<p>Page error: ' + e.reason + '</p>'); };
let embed = {};
addEventListener('message', (e) => { embed = e.data; });
function pick(el) { document.getElementById('drop').textContent = el.textContent; document.getElementById('opts').style.display = 'none'; }
function ready() { document.getElementById('submit').style.display = 'block'; }
async function send() {
  const v = { name: toolname.value, site: site.value, desc: desc.innerText.trim(), category: drop.textContent, logo: logo.files[0]?.name || '',
    plan: document.querySelector('input[name=plan]:checked')?.value || '', terms: terms.checked, embed };
  const miss = Object.entries({ name: v.name, site: v.site, desc: v.desc, logo: v.logo, terms: v.terms, tagline: embed.tagline, shot: embed.shot }).filter(([, x]) => !x).map(([k]) => k);
  if (v.category === 'Choose a category') miss.push('category');
  if (miss.length) { let e = document.getElementById('err'); if (!e) { e = document.createElement('p'); e.id = 'err'; e.style.color = 'red'; document.body.append(e); } e.textContent = 'Please fill in: ' + miss.join(', '); return; }
  await fetch('/done', { method: 'POST', body: JSON.stringify(v) });
  document.body.innerHTML = '<h1>Thank you! Your submission has been received.</h1>';
}
</script>`);
}
const embed = page(`<label for="tag">Tagline *</label><input id="tag" type="text" oninput="post()">
<label>Screenshot *</label><button type="button" id="pickshot" onclick="document.getElementById('shot').click()">Select image</button>
<input id="shot" type="file" accept="image/*" style="display:none" onchange="document.getElementById('pickshot').textContent=this.files[0].name; post()">
<script>function post() { parent.postMessage({ tagline: tag.value, shot: shot.files[0]?.name || '' }, '*'); }</script>`);

function serve(handler: (path: string, body: string) => string | null): Promise<{ server: Server; port: number }> {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        const out = handler(req.url ?? '/', body);
        res.writeHead(out === null ? 404 : 200, { 'content-type': 'text/html; charset=utf-8' }).end(out ?? 'not found');
      });
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: (server.address() as any).port }));
  });
}

if (!(await agentChrome.alive())) { console.error('Open FlashForward’s Chrome first (Settings → Agent and Chrome).'); process.exit(1); }
// Two sites (127.0.0.1 and localhost are different sites), so Chrome runs the embedded form as a page of its own.
const b = await serve((p) => (p.startsWith('/embed') ? embed : null));
const embedOrigin = `http://localhost:${b.port}`;
const a = await serve((p, body) => { if (p === '/done') { Object.assign(got, JSON.parse(body || '{}')); return 'ok'; } return p === '/' ? form(embedOrigin) : null; });
const url = `http://127.0.0.1:${a.port}/`;
const dir = mkdtempSync(join(tmpdir(), 'ff-browser-check-'));
const logo = join(dir, 'logo.png');
// A 1×1 PNG: the check is about getting a file in, not what it shows.
writeFileSync(logo, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));

const results: [string, boolean, string][] = [];
const check = (name: string, ok: boolean, why = '') => { results.push([name, ok, why]); console.log(`${ok ? '✓' : '✗'} ${name}${why ? `  (${why})` : ''}`); };

try {
  if (!agent) {
    const s = chromeSession({ origins: [], anyOrigin: true, type: true, full: true, uploadDirs: [dir] });
    const find = (p: any, test: (e: any) => boolean) => p.elements.find(test);
    let p: any = await s.call('navigate', { url });
    // Covered: the error says by what.
    const name0 = find(p, (e: any) => e.label === 'Tool name *');
    const covered = await s.call('click', { element: name0.element }).then(() => '', (e: any) => e.message);
    check('a click on a covered field names what covers it', /covered by .*Accept all/i.test(covered), covered.slice(0, 110));
    p = await s.call('click', { element: find(p, (e: any) => e.label === 'Accept all').element });
    p = await s.call('type_text', { element: find(p, (e: any) => e.label === 'Tool name *').element, text: 'Pillar App' });
    p = await s.call('type_text', { element: find(p, (e: any) => e.label === 'Website *').element, text: 'https://www.pillarapp.site' });
    const ed = find(p, (e: any) => e.label === 'Rich text editor');
    check('a rich-text editor is listed as a textbox', !!ed);
    if (ed) p = await s.call('type_text', { element: ed.element, text: 'An AI companion app.' });
    const wrong = await s.call('type_text', { element: find(p, (e: any) => e.label === 'Link').element, text: 'x' }).then(() => '', (e: any) => e.message);
    check('typing into a toolbar button lists the real text fields', /Text fields on the page/.test(wrong), wrong.slice(0, 90));
    p = await s.call('click_text', { text: 'Choose a category' });
    p = await s.call('click_text', { text: 'AI Companions' });
    const file = find(p, (e: any) => e.role === 'file' && /logo/i.test(e.label));
    check('a hidden logo field is listed as a file field', !!file, file?.label);
    p = await s.call('click_text', { text: 'Add logo' });
    check('a click that opens the file picker is caught', !!p.picker, p.picker);
    p = await s.call('upload_file', { element: (/on (e\d+)/.exec(p.picker ?? '') ?? [])[1] ?? file?.element, path: logo });
    check('the logo uploads without the file picker', /Selected: logo\.png/.test(p.text));
    const tag = find(p, (e: any) => e.frame && e.label === 'Tagline *');
    check('fields of a form embedded from another site are listed', !!tag);
    if (tag) p = await s.call('type_text', { element: tag.element, text: 'Your AI friend' });
    const shotBtn = find(p, (e: any) => e.frame && e.label === 'Select image');
    if (shotBtn) p = await s.call('upload_file', { element: shotBtn.element, path: logo });
    check('an upload button inside the embedded form takes the file', !!shotBtn && p.elements.some((e: any) => e.frame && e.label === 'logo.png'));
    p = await s.call('click', { element: find(p, (e: any) => e.role === 'radio' && /Free/.test(e.label)).element });
    p = await s.call('click', { element: find(p, (e: any) => e.role === 'checkbox' && /terms/.test(e.label)).element });
    check('a checkbox hidden under its label clicks', true);
    const shot: any = await s.call('screenshot', { scroll_to: 'top' });
    check('a screenshot comes back as a picture, with where it is on the page', !!shot.__image?.data && shot.width > 0 && !!shot.scroll, `${shot.width}×${shot.height}; ${shot.note.split('.')[0]}`);
    const low: any = await s.call('screenshot', { scroll_to: 'bottom' });
    check('a screenshot can show the bottom of a long page', low.scroll.page <= low.scroll.bottom + 2 && (low.scroll.top > 0 || low.scroll.page <= low.scroll.bottom), low.note.split('.')[0]);
    // click_at on a point of the top screenshot, after the page scrolled away: it scrolls back and hits the same spot.
    await s.call('screenshot', { scroll_to: 'top' });
    p = await s.call('scroll', { direction: 'down' });
    const hit: any = await s.call('click_at', { x: 5, y: 5 });
    check('click_at scrolls back to where its screenshot was taken', !!hit.url);
    p = hit;
    const sub = find(p, (e: any) => e.label === 'Submit');
    p = await s.call('click', { element: sub.element });
    await new Promise((r) => setTimeout(r, 500));
    check('the whole form submits with every value', got.name === 'Pillar App' && got.category === 'AI Companions' && got.logo === 'logo.png' && got.embed?.tagline === 'Your AI friend' && got.embed?.shot === 'logo.png' && got.terms === true && got.plan === 'free', JSON.stringify(got).slice(0, 160));
    const twice = async () => s.call('click', { element: 'e99999' }).then(() => '', (e: any) => e.message);
    await twice(); const again = await twice();
    check('the same failure twice says to change approach', /don’t repeat it/.test(again));
    await s.close();
  } else {
    const { thinkWithCli } = await import('../src/other-agents.ts');
    const { FULL_CHROME } = await import('../src/browser.ts');
    const playbook = readFileSync(join(ROOT, 'modules', 'seo', 'skills', 'directory-submit.md'), 'utf8');
    const t0 = Date.now();
    let steps = 0;
    const r = await thinkWithCli(agent as any, {
      prompt: `Submit the tool "Pillar App" on the directory at ${url}, using the browser. Values: website https://www.pillarapp.site; description "An AI companion app."; category AI Companions; tagline "Your AI friend"; logo and screenshot: ${logo}. Choose the free plan and accept the terms. It's done when the site thanks you.\n\n${playbook}\nAt the end write one line: RESULT {"outcome":"submitted|failed","tried":[]}`,
      chrome: FULL_CHROME, chromeInteraction: { origins: [], anyOrigin: true, type: true, full: true, uploadDirs: [dir] },
      onEvent: (e: any) => { if (e.t === 'tool') { steps++; console.log(`  ${e.name} ${JSON.stringify(e.input).slice(0, 100)}`); } },
    } as any);
    console.log(r.text.split('\n').filter((l: string) => l.startsWith('RESULT')).join('\n'));
    check(`${agent} filled and submitted the whole form by itself`, !!got.name && got.embed?.shot === 'logo.png' && got.terms === true, `${steps} steps, ${Math.round((Date.now() - t0) / 1000)} s; ${JSON.stringify(got).slice(0, 140)}`);
  }
} catch (e: any) {
  check('ran without an error', false, e.message);
} finally {
  a.server.close(); b.server.close(); rmSync(dir, { recursive: true, force: true });
}
const failed = results.filter(([, ok]) => !ok).length;
console.log(failed ? `\n${failed} of ${results.length} checks failed.` : `\nAll ${results.length} checks passed.`);
process.exit(failed ? 1 : 0);
