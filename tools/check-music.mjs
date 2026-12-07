#!/usr/bin/env node
/* ============================================================
   music.txt checker.

   Every link in music.txt is background music the board picks at
   random and embeds. A link that 404s, that the owner has blocked
   from embedding, or that is three seconds of silence, shows up as a
   dead box on a projector in front of a class — and nobody finds out
   until it does. So each link is checked before it lands in the file:

     clean      canonical https://www.youtube.com/watch?v=<id>, with
                no ?t=, &list=, &si= or other tracking junk
     unique     not already in music.txt
     loads      YouTube will actually play it IN AN EMBED. This is the
                check that needs a real browser: a video can be public
                and still refuse to embed (error 101/150), which is
                invisible to a plain HTTP request for the watch page
     long       longer than MIN_SECONDS, so the die roll can't land on
                a sting or a clip that ends before anyone hears it. A
                24/7 stream reports no duration at all and passes: it
                is endless, which is the opposite of too short

   USAGE
     node tools/check-music.mjs                      check the file as it stands
     node tools/check-music.mjs --add <url> [<url>]  check, then append the good ones
     node tools/check-music.mjs --fix                drop duplicates, rewrite the file
     node tools/check-music.mjs --only <url> [...]   check these links only, change nothing

   Exits non-zero if anything failed, so it can gate a commit.
   ============================================================ */

import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

/* Playwright is installed globally in this environment, not as a
   dependency of this repo. A bare `import` only searches the package
   tree and would fail here; CommonJS resolution also consults the
   global folders, so go through that. */
const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('This needs Playwright. Install it (npm i -g playwright) and try again.');
  process.exit(2);
}

const LIST = 'music.txt';
const MIN_SECONDS = 30;
const PROBE_TIMEOUT_MS = 20000;

/* Pull the video id out of whatever form a link arrives in — a copied
   watch URL with tracking params, a youtu.be share link, a /shorts/ or
   /embed/ URL, or a bare id. Returns null for anything that isn't one
   video (a playlist-only link, say), which the caller reports rather
   than silently dropping. */
export function videoId(raw) {
  const s = String(raw).trim();
  if (!s) return null;
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  let u;
  try { u = new URL(s); } catch { return null; }
  const host = u.hostname.replace(/^www\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else {
      const m = u.pathname.match(/^\/(?:embed|shorts|v|live)\/([^/?#]+)/);
      if (m) id = m[1];
    }
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

export const cleanUrl = (id) => `https://www.youtube.com/watch?v=${id}`;

/* A page that builds a player for ONE video, taken from its query
   string. One page load per video, which is slower than reusing a
   player and calling loadVideoById — but loadVideoById does not work
   here. The player fetches fresh media data for a re-load, and if that
   fetch is blocked (a restricted network, an offline runner) it sits in
   BUFFERING forever: no duration, no error, just a 20-second timeout
   on every single video. Metadata for the video a player is CONSTRUCTED
   with arrives with the player itself, so building one per video
   reports a real duration or a real error every time. */
const PROBE_PAGE = `<!DOCTYPE html><html><body><div id="p"></div>
<script src="https://www.youtube.com/iframe_api"></script>
<script>
window.result=null;
const id=new URLSearchParams(location.search).get('v');
function onYouTubeIframeAPIReady(){
  new YT.Player('p',{width:320,height:180,videoId:id,
    playerVars:{autoplay:0,mute:1,rel:0},
    events:{
      onReady:(e)=>{
        /* Duration can land a beat after onReady, so poll rather than
           read once. If it never arrives, that is usually not a fault:
           a 24/7 radio stream has no fixed length, so getDuration()
           stays 0 forever. Those are the best entries in a background
           music pool, not broken ones — tell them apart by whether the
           player says the video is playable and raised no error. */
        let tries=0;
        const read=()=>{
          let d=0,vd={};
          try{d=e.target.getDuration();}catch(x){}
          try{vd=e.target.getVideoData()||{};}catch(x){}
          if(d>0){ window.result={duration:d,title:vd.title||''}; return; }
          if(++tries>16){
            window.result = (vd.isPlayable && !vd.errorCode)
              ? {endless:true,title:vd.title||''}
              : {error:'no-duration'};
            return;
          }
          setTimeout(read,250);
        };
        read();
      },
      onError:(e)=>{ window.result={error:'yt-'+e.data}; }
    }});
}
</script></body></html>`;

// YouTube's onError codes, in words a person can act on
const YT_ERRORS = {
  'yt-2':   'YouTube rejected the id (malformed link)',
  'yt-5':   'the player could not play it',
  'yt-100': 'video not found — deleted or private',
  'yt-101': 'the owner does not allow embedding',
  'yt-150': 'the owner does not allow embedding',
  'no-duration': 'the player reported no duration',
  'timeout': 'no response from the player in time',
};
const why = (e) => YT_ERRORS[e] || e;

async function probeAll(ids, log = () => {}) {
  if (!ids.length) return new Map();
  const server = createServer((_, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(PROBE_PAGE);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  const browser = await chromium.launch();
  const out = new Map();
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 220 } });
    for (let i = 0; i < ids.length; i++) {
      let r;
      try {
        await page.goto(`http://127.0.0.1:${port}/?v=${ids[i]}`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.result !== null, null, { timeout: PROBE_TIMEOUT_MS });
        r = await page.evaluate(() => window.result);
      } catch {
        r = { error: 'timeout' };
      }
      out.set(ids[i], r);
      log(i + 1, ids.length, ids[i], r);
    }
  } finally {
    await browser.close();
    server.close();
  }
  return out;
}

async function main() {
  const argv = process.argv.slice(2);
  const mode = argv.find((a) => a.startsWith('--')) || '';
  const urls = argv.filter((a) => !a.startsWith('--'));

  const existing = readFileSync(LIST, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
  const existingIds = existing.map(videoId);
  const seen = new Map();
  const dupes = [];
  existingIds.forEach((id, i) => {
    if (id === null) return;
    if (seen.has(id)) dupes.push({ id, lines: [seen.get(id) + 1, i + 1] });
    else seen.set(id, i);
  });
  const malformed = existing.filter((l, i) => existingIds[i] === null);
  const unclean = existing.filter((l, i) => existingIds[i] !== null && l !== cleanUrl(existingIds[i]));

  let targets;
  if (mode === '--only' || mode === '--add') {
    targets = urls.map((u) => ({ raw: u, id: videoId(u) }));
  } else {
    targets = existing.map((l, i) => ({ raw: l, id: existingIds[i] }));
  }

  console.log(`music.txt: ${existing.length} lines, ${seen.size} unique videos`);
  if (malformed.length) { console.log(`\nNOT A VIDEO LINK (${malformed.length}):`); malformed.forEach((l) => console.log('  ' + l)); }
  if (unclean.length)   { console.log(`\nNOT CANONICAL (${unclean.length}):`);     unclean.forEach((l) => console.log('  ' + l + '  ->  ' + cleanUrl(videoId(l)))); }
  if (dupes.length)     { console.log(`\nDUPLICATES (${dupes.length}):`);          dupes.forEach((d) => console.log(`  ${d.id}  lines ${d.lines.join(' and ')}`)); }

  const toProbe = [...new Set(targets.filter((t) => t.id).map((t) => t.id))];
  console.log(`\nprobing ${toProbe.length} video(s)...`);
  const res = await probeAll(toProbe, (n, total, id, r) => {
    const tag = r.error ? `FAIL ${why(r.error)}` : r.endless ? 'live / endless stream' : `${Math.round(r.duration)}s`;
    console.log(`  ${String(n).padStart(3)}/${total}  ${id}  ${tag}`);
  });

  const failed = [], short = [], passed = [];
  for (const id of toProbe) {
    const r = res.get(id);
    if (!r || r.error) failed.push({ id, why: why(r?.error || 'no result') });
    else if (r.endless) passed.push({ id, ...r });          // a stream never runs short
    else if (r.duration <= MIN_SECONDS) short.push({ id, ...r });
    else passed.push({ id, ...r });
  }

  console.log(`\n== ${passed.length} ok | ${failed.length} will not play | ${short.length} <= ${MIN_SECONDS}s ==`);
  failed.forEach((f) => console.log(`  WILL NOT PLAY  ${cleanUrl(f.id)}  (${f.why})`));
  short.forEach((s) => console.log(`  TOO SHORT      ${cleanUrl(s.id)}  ${Math.round(s.duration)}s  ${s.title}`));

  if (mode === '--add') {
    const add = passed.filter((p) => !seen.has(p.id));
    const already = passed.filter((p) => seen.has(p.id));
    already.forEach((p) => console.log(`  ALREADY IN LIST  ${cleanUrl(p.id)}`));
    if (add.length) {
      writeFileSync(LIST, existing.concat(add.map((p) => cleanUrl(p.id))).join('\n') + '\n');
      console.log(`\nadded ${add.length}:`);
      add.forEach((p) => console.log(`  ${cleanUrl(p.id)}  ${p.endless ? 'live' : Math.round(p.duration) + 's'}  ${p.title}`));
    } else console.log('\nnothing added.');
  }

  if (mode === '--fix') {
    const keep = [];
    const dropped = new Set();
    existingIds.forEach((id, i) => {
      if (id === null) return;                       // malformed lines are reported, not guessed at
      if (keep.some((k) => videoId(k) === id)) { dropped.add(id); return; }
      keep.push(cleanUrl(id));
    });
    writeFileSync(LIST, keep.join('\n') + '\n');
    console.log(`\nrewrote ${LIST}: ${keep.length} lines (removed ${existing.length - keep.length})`);
  }

  process.exit(failed.length || short.length || dupes.length || malformed.length || unclean.length ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
