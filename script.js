/* ============================================================
   Agenda Board — shared logic
   ============================================================ */

const WEEKDAYS = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

/* ---------- Pacific-time helpers ---------- */

// Returns { hours, minutes, seconds, weekdayName, isoDate } all evaluated
// in America/Los_Angeles, regardless of the viewer's own device timezone.
function getPacificNow() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    weekday: 'long'
  }).formatToParts(now);

  const get = (type) => parts.find(p => p.type === type)?.value;
  return {
    hours: parseInt(get('hour'), 10),
    minutes: parseInt(get('minute'), 10),
    seconds: parseInt(get('second'), 10),
    weekdayName: get('weekday'),
    isoDate: `${get('year')}-${get('month')}-${get('day')}`
  };
}

function minutesSinceMidnight({ hours, minutes, seconds }) {
  return hours * 60 + minutes + seconds / 60;
}

function hhmmToMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function fmtClock({ hours, minutes, seconds }) {
  const h12 = ((hours + 11) % 12) + 1;
  const ampm = hours >= 12 ? 'PM' : 'AM';
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return { h12, mm, ss, ampm };
}

function fmtCountdown(totalMinutes) {
  const totalSeconds = Math.max(0, Math.round(totalMinutes * 60));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/* ---------- Bell schedule lookup ---------- */

let BELLS_CACHE = null;
async function loadBells() {
  if (BELLS_CACHE) return BELLS_CACHE;
  const res = await fetch('bells.json');
  BELLS_CACHE = await res.json();
  return BELLS_CACHE;
}

// Figures out which schedule type applies to "today" in PT.
// Prefers the schedule declared in today's own data file (handles Minimum
// Days, which don't follow a fixed weekday); falls back to the weekday
// default (Wednesday = shortened, everything else = regular).
async function resolveTodaysSchedule(pacificNow) {
  try {
    const res = await fetch(`data/${pacificNow.isoDate}.json`);
    if (res.ok) {
      const dayData = await res.json();
      if (dayData.schedule) return dayData.schedule;
    }
  } catch (e) { /* fall through to weekday default */ }

  if (pacificNow.weekdayName === 'Wednesday') return 'shortened';
  if (pacificNow.weekdayName === 'Saturday') return 'saturday';
  return 'regular';
}

// Given a schedule's period list and the current time, find the live
// period (if any) and the next upcoming period (if any).
function findCurrentAndNext(periods, nowMin) {
  let current = null;
  let next = null;
  for (const p of periods) {
    const start = hhmmToMinutes(p.start);
    const end = hhmmToMinutes(p.end);
    if (nowMin >= start && nowMin < end) current = p;
    if (start > nowMin && (!next || start < hhmmToMinutes(next.start))) next = p;
  }
  return { current, next };
}

/* ============================================================
   Chimes + room quieting — shared by every page.

   Two five-note chimes, synthesized with Web Audio so there's no
   sound file to fetch (same approach the count-up timer's ticks
   already use):

     - "bell" rings when the green in-session countdown on the clock
       reaches 00:00 — the period genuinely ended. Deliberately slow
       and long-ringing: it has to carry over a talking class.
     - "mode" is a quicker, brighter flourish announcing that Game
       Mode, Clean Up or Stow Chromebooks has taken the board over. Clearly not
       the bell, so nobody starts packing up at the wrong moment.

   Both quiet the room first — whatever music or video is playing is
   paused before the chime sounds, so it isn't competing with a
   YouTube Music playlist for the room's attention.
   ============================================================ */

// One context for the whole page. Browsers cap how many a document may
// open, and the count-up timer's ticks share this one.
let boardAudioCtx = null;
function getBoardAudioCtx() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!boardAudioCtx) boardAudioCtx = new AC();
  // Contexts start out suspended until the page has been interacted
  // with; resuming one that's already running is a no-op.
  if (boardAudioCtx.state === 'suspended') boardAudioCtx.resume();
  return boardAudioCtx;
}

// The board sits untouched on a classroom display all day, and a bell
// is nobody's click — so take the first interaction of the session,
// whatever it was for, as the cue to unlock audio ahead of time.
function initAudioUnlock() {
  const unlock = () => getBoardAudioCtx();
  ['pointerdown', 'keydown'].forEach((evt) => {
    document.addEventListener(evt, unlock, { once: true, capture: true });
  });
}

const CHIMES = {
  bell: {
    notes: [523.25, 659.25, 783.99, 987.77, 1046.50], // C5 E5 G5 B5 C6
    spacing: 0.45,  // s between note onsets — 1.8s of notes, ~3.6s with the ring-out
    decay: 1.8,     // s for one note to ring out; they overlap and bloom
    peak: 0.34,
    type: 'sine',
    // 2.76x is the classic struck-tubular-bell overtone: it's what makes
    // a plain sine read as a bell rather than a test tone.
    partials: [1, 2.76]
  },
  mode: {
    notes: [880.00, 1108.73, 1318.51, 1108.73, 1760.00], // A5 C#6 E6 C#6 A6
    spacing: 0.17,
    decay: 0.6,
    peak: 0.28,
    type: 'triangle',
    partials: [1, 2]
  },
  // A team finishing its row on the VEX board. A straight major arpeggio
  // climbing two octaves: the notes are spaced closer together than they
  // ring out, so they pile up into one bright major chord instead of
  // reading as five separate beeps. The third partial is what gives it
  // the brassy edge a fanfare wants — on a plain sine this lands closer
  // to a doorbell than a trumpet.
  fanfare: {
    notes: [523.25, 659.25, 783.99, 1046.50, 1318.51], // C5 E5 G5 C6 E6
    spacing: 0.12,
    decay: 1.2,
    peak: 0.32,
    type: 'triangle',
    partials: [1, 2, 3]
  }
};

function playChime(name) {
  const spec = CHIMES[name];
  const ctx = getBoardAudioCtx();
  if (!spec || !ctx) return;
  try {
    // a beat of headroom so the first note isn't clipped by scheduling
    const start = ctx.currentTime + 0.05;
    spec.notes.forEach((freq, i) => {
      const at = start + i * spec.spacing;
      spec.partials.forEach((ratio, p) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = spec.type;
        osc.frequency.value = freq * ratio;
        // overtones sit well under the fundamental — they colour the
        // note rather than sounding like a second note on top of it
        const peak = spec.peak / (p + 1);
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(peak, at + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + spec.decay);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(at);
        osc.stop(at + spec.decay + 0.05);
      });
    });
  } catch (e) { /* audio unavailable in this browser/context */ }
}

/* Pauses everything currently making noise on the page. This works by
   inspecting the DOM rather than by keeping a registry of players: the
   board builds videos and playlists in five different places (Now
   Playing, Theater Mode, Study Hall, Indoor Lunch, VEX), and asking
   "what's embedded right now?" can't fall out of date the way a
   registry someone forgot to add to would. */
function pauseAllMedia() {
  document.querySelectorAll('audio, video').forEach((el) => {
    try { if (!el.paused) el.pause(); } catch (e) { /* ignore */ }
  });

  // YouTube embeds are cross-origin, so their contents can't be touched
  // directly — but every one of them is built through the IFrame API,
  // which sets enablejsapi=1, and that API is itself only postMessage
  // underneath. Sending the same command straight to the frame reaches
  // players this page never kept a handle on, and each player's own
  // onStateChange bookkeeping (VEX's play/pause button, say) still
  // updates, because to the player it's an ordinary API pause.
  document.querySelectorAll('iframe').forEach((frame) => {
    if (!/(?:youtube(?:-nocookie)?\.com|youtu\.be)/.test(frame.src || '')) return;
    try {
      frame.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }), '*'
      );
    } catch (e) { /* ignore */ }
  });
}

// the two halves always belong together: hush the room, then chime into
// the quiet it leaves behind
function soundBoardChime(name) {
  pauseAllMedia();
  playChime(name);
}

/* ---------- Clock widget (used on every page) ---------- */

async function initClock() {
  const bells = await loadBells();

  // Pages that only ever care about one fixed end time (e.g. Tutoring,
  // which always ends at 4:00 PM) can opt out of the bell-schedule
  // lookup entirely via data-clock-override-end="16:00" on .box-clock.
  // This matters because some schoolwide blocks overlap on purpose
  // (e.g. "After School Activities" 3:15-4:00 sits inside "ASES
  // Program" 3:00-6:00) — the bell lookup reports whichever of those
  // overlapping blocks comes later in bells.json, which isn't
  // necessarily the one a given page's countdown should reflect.
  const clockBox = document.querySelector('.box-clock');

  /* ---- Bell watch. The green in-session countdown reaching 00:00 *is*
     the bell ringing, so that's what's watched here rather than the
     schedule directly — it means the override countdowns (Tutoring's
     4:00 PM, VEX's Monday club end) ring too, and there's exactly one
     definition of "a bell" per page no matter which countdown it's
     showing. armedBell holds whichever countdown is running now; when
     it goes away, having actually reached its end time, that's a bell. */
  let armedBell = null; // { key, endMin } — the live countdown being watched

  // If the board was asleep or the tab was throttled, the countdown can
  // vanish minutes after the fact. Ringing then would be worse than not
  // ringing at all, so only a fresh ending counts.
  const BELL_LATE_GRACE_MIN = 2;

  function watchBell(nowMin, endMin, key) {
    // key === null means nothing is counting down green at the moment
    if (armedBell && key !== armedBell.key) {
      const reachedItsEnd = nowMin >= armedBell.endMin &&
                            nowMin < armedBell.endMin + BELL_LATE_GRACE_MIN;
      // the other way to lose a countdown is the schedule changing under
      // us (today's data file landing late, or VEX swapping its override
      // by weekday) — that's a re-arm, not a bell
      if (reachedItsEnd) soundBoardChime('bell');
      armedBell = null;
    }
    if (key !== null) armedBell = { key, endMin };
  }

  async function tick() {
    // read per tick, not once at init: vex.html swaps this override on and
    // off by weekday (4:00 PM club end on Mondays, real bells on Saturdays)
    const overrideEnd = clockBox?.dataset.clockOverrideEnd;
    const overrideLabel = clockBox?.dataset.clockOverrideLabel || 'This period';
    const pt = getPacificNow();
    const { h12, mm, ss, ampm } = fmtClock(pt);

    const dateEl = document.getElementById('clock-date');
    if (dateEl) {
      dateEl.textContent = `${pt.isoDate.replaceAll('-', '/')} \u00b7 ${pt.weekdayName.toUpperCase()}`;
    }

    const timeEl = document.getElementById('clock-time');
    if (timeEl) {
      timeEl.innerHTML =
        `${h12}<span class="colon">:</span>${mm} ` +
        `<span class="ampm">${ampm}</span>`;
    }

    const statusEl = document.getElementById('clock-status');
    const labelEl = document.getElementById('clock-status-label');
    const valueEl = document.getElementById('clock-status-value');
    if (!statusEl) return;

    const nowMin = minutesSinceMidnight(pt);

    if (overrideEnd) {
      const remaining = hhmmToMinutes(overrideEnd) - nowMin;
      if (remaining > 0) {
        statusEl.className = 'clock-status in-session';
        labelEl.textContent = `${overrideLabel} ends in`;
        valueEl.textContent = fmtCountdown(remaining);
        watchBell(nowMin, hhmmToMinutes(overrideEnd), `${pt.isoDate}|${overrideEnd}`);
        const oStart = clockBox?.dataset.clockOverrideStart;
        paintAnalogClock(pt, { name: overrideLabel, startMin: oStart ? hhmmToMinutes(oStart) : null, endMin: hhmmToMinutes(overrideEnd) });
      } else {
        statusEl.className = 'clock-status not-in-session';
        labelEl.textContent = `${overrideLabel} is over`;
        valueEl.textContent = '\u2014';
        watchBell(nowMin, null, null);
        paintAnalogClock(pt, null, `${overrideLabel} is over`);
      }
      return;
    }

    const scheduleKey = await resolveTodaysSchedule(pt);
    const scheduleData = bells[scheduleKey];
    if (!scheduleData) return;

    /* A page can name one period on the day's schedule as the class's own —
       VEX's Break — and the analog clock draws it as the rainbow wedge, the
       same mark the agenda board gives game time. Named on .box-clock as
       data-clock-rainbow-period; a name that isn't on today's schedule (every
       weekday, for Break) simply finds nothing and draws nothing. */
    const rainbowName = clockBox?.dataset.clockRainbowPeriod;
    const rainbowPeriod = rainbowName
      ? scheduleData.periods.find(p => p.name === rainbowName)
      : null;
    const rainbowRange = rainbowPeriod
      ? { startMin: hhmmToMinutes(rainbowPeriod.start), endMin: hhmmToMinutes(rainbowPeriod.end) }
      : null;

    const { current, next } = findCurrentAndNext(scheduleData.periods, nowMin);

    if (current) {
      const remaining = hhmmToMinutes(current.end) - nowMin;
      statusEl.className = 'clock-status in-session';
      labelEl.textContent = `${current.name} ends in`;
      valueEl.textContent = fmtCountdown(remaining);
      watchBell(nowMin, hhmmToMinutes(current.end), `${pt.isoDate}|${current.end}`);
      paintAnalogClock(pt, { name: current.name, startMin: hhmmToMinutes(current.start), endMin: hhmmToMinutes(current.end) },
                       null, rainbowRange);
    } else if (next) {
      const until = hhmmToMinutes(next.start) - nowMin;
      statusEl.className = 'clock-status not-in-session';
      labelEl.textContent = `Not in session — ${next.name} starts in`;
      valueEl.textContent = fmtCountdown(until);
      watchBell(nowMin, null, null);
      // the gap since the last bell, as its own (amber) chunk with a countdown
      const ended = scheduleData.periods.map(p => hhmmToMinutes(p.end)).filter(e => e <= nowMin);
      paintAnalogClock(pt, { name: 'Passing', startMin: ended.length ? Math.max(...ended) : null,
                             endMin: hhmmToMinutes(next.start), next: next.name },
                       null, rainbowRange);
    } else {
      statusEl.className = 'clock-status not-in-session';
      labelEl.textContent = 'School day is over';
      valueEl.textContent = '—';
      watchBell(nowMin, null, null);
      paintAnalogClock(pt, null, 'School day is over');
    }
  }

  tick();
  setInterval(tick, 1000);
}

/* ---------- Game Time store ----------
   How many minutes of game time this class has, as a plain number Ms.
   Herrick types into the hover bar. Nothing computes it and nothing
   changes it on a timer: it is whatever was last typed, and it is only
   ever read from here.

   Stamped with the Pacific date it was set on, which is what makes "the
   end of each day" free: a stale stamp reads as 0, so a board opened the
   next morning — or one left running through midnight — starts at zero
   without anything having to fire at a particular moment. The stale
   entry is dropped on the first read that notices it.

   Lives on the device, like the clock-type and Now Playing settings.
   Boards with no Game Time control (VEX, Study Hall) never write one,
   and read 0 on any day they weren't given a number. ---------- */

const GAME_TIME_KEY = 'agendaBoard.gameTimeMinutes';
const GAME_TIME_MAX_MINUTES = 90;

function currentGameTimeMinutes(todayIso) {
  const today = todayIso || getPacificNow().isoDate;
  try {
    const raw = localStorage.getItem(GAME_TIME_KEY);
    if (!raw) return 0;
    const saved = JSON.parse(raw);
    if (!saved || saved.date !== today) {
      // yesterday's number — the day is over, so it is gone
      localStorage.removeItem(GAME_TIME_KEY);
      return 0;
    }
    const n = Number(saved.minutes);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.min(Math.round(n), GAME_TIME_MAX_MINUTES);
  } catch (e) {
    return 0;   // storage disabled, or something else wrote nonsense there
  }
}

function setGameTimeMinutes(minutes) {
  const n = Math.min(Math.max(Math.round(Number(minutes) || 0), 0), GAME_TIME_MAX_MINUTES);
  try {
    if (n <= 0) localStorage.removeItem(GAME_TIME_KEY);
    else localStorage.setItem(GAME_TIME_KEY, JSON.stringify({
      date: getPacificNow().isoDate,
      minutes: n
    }));
  } catch (e) { /* storage disabled — the number just won't survive a reload */ }
  return n;
}

/* ---------- Analog clock: the clock box's other form ----------
   Same box, same footprint, chosen on the index page (Settings → Clock).
   Instead of counting down, it shows time passing: a DS-style face
   (pixel numerals, square dots) with the CURRENT period as a pie chunk on
   the minute ring — the minutes the class occupies — bright for what's
   left, faint for what's gone, so the room can see the minute hand closing
   in on the end. Only the current period gets a chunk, so there's one thing
   to read. A period longer than an hour shows its last 60 minutes. The
   setting lives in localStorage, per device, like the period choice. ----- */

const CLOCK_TYPE_KEY = 'agenda-board-clock-type';   // 'digital' (default) | 'analog'

function clockType() {
  try { return localStorage.getItem(CLOCK_TYPE_KEY) === 'analog' ? 'analog' : 'digital'; }
  catch (e) { return 'digital'; }
}

const ANALOG_NS = 'http://www.w3.org/2000/svg';

function analogSector(cx, cy, r, a1, a2) {
  // degrees clockwise from 12 o'clock; a2 > a1
  const span = a2 - a1;
  if (span <= 0) return '';
  if (span >= 359.9) return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`;
  const pt = (a) => {
    const t = (a - 90) * Math.PI / 180;
    return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
  };
  const [x1, y1] = pt(a1), [x2, y2] = pt(a2);
  return `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${span > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
}

function buildAnalogClock(box) {
  let wrap = box.querySelector('.analog-clock');
  if (wrap) return wrap;
  if (!document.getElementById('ds-pixel-font')) {
    const l = document.createElement('link');
    l.id = 'ds-pixel-font';
    l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=DotGothic16&display=swap';
    document.head.appendChild(l);
  }
  wrap = document.createElement('div');
  wrap.className = 'analog-clock';
  let grid = '';
  for (let g = 18.5; g < 194; g += 12.5) {
    grid += `<line x1="${g}" y1="6" x2="${g}" y2="194"/><line x1="6" y1="${g}" x2="194" y2="${g}"/>`;
  }
  let dots = '';
  [1, 2, 4, 5, 7, 8, 10, 11].forEach((h) => {
    const t = (h * 30 - 90) * Math.PI / 180;
    dots += `<rect x="${(100 + 74 * Math.cos(t) - 3).toFixed(1)}" y="${(100 + 74 * Math.sin(t) - 3).toFixed(1)}" width="6" height="6"/>`;
  });
  /* The game-time wedge is filled from a gradient rather than a flat colour,
     and the gradient's own stops cycle through the hue wheel in CSS, so the
     rainbow moves. Stops are staggered by a negative delay, which starts them
     mid-cycle and makes the band travel across the wedge instead of the whole
     thing flashing one colour at a time. */
  const rainbowStops = [0, 1, 2, 3, 4]
    .map((i) => `<stop offset="${i * 25}%" class="ac-gt-stop ac-gt-stop-${i}"/>`)
    .join('');
  wrap.innerHTML =
    `<svg viewBox="0 0 200 200" role="img" aria-label="Analog clock showing the current period">` +
    `<defs><linearGradient id="ac-gt-rainbow" x1="0" y1="0" x2="1" y2="1">${rainbowStops}</linearGradient></defs>` +
    `<rect class="ac-face" x="6" y="6" width="188" height="188" rx="6"/>` +
    `<g class="ac-grid">${grid}</g>` +
    `<path class="ac-gone"/><path class="ac-left"/><path class="ac-edge"/>` +
    `<path class="ac-gametime" fill="url(#ac-gt-rainbow)"/><path class="ac-gametime-edge"/>` +
    `<g class="ac-spiral"></g>` +
    `<g class="ac-dots">${dots}</g>` +
    `<g class="ac-nums"><text x="100" y="31">12</text><text x="173" y="104">3</text>` +
    `<text x="100" y="169">6</text><text x="27" y="104">9</text></g>` +
    `<line class="ac-hour" x1="100" y1="100" x2="100" y2="58"/>` +
    `<line class="ac-min" x1="100" y1="100" x2="100" y2="36"/>` +
    `<g class="ac-sec"><line class="ac-sec-tail" x1="100" y1="114" x2="100" y2="100"/><line x1="100" y1="100" x2="100" y2="28"/></g>` +
    `<rect class="ac-pin" x="96" y="96" width="8" height="8"/>` +
    `</svg><div class="ac-cap"><span class="ac-now"></span><span class="ac-name"></span>` +
    `<div class="ac-end"><div class="ac-end-label"></div><div class="ac-end-value"></div></div></div>`;
  box.appendChild(wrap);
  return wrap;
}

/* The countdown is set as large as it will go: each of its two lines is grown
   until it just fits the strip beside the face, which the face's 70% leaves at
   whatever width it leaves. Measured rather than clamped in CSS because the
   label changes length — "ENDS IN" during a class, "6TH PERIOD IN" between two
   — so a single clamp would have to be small enough for the longest one. The
   ceiling is a share of the face's own height, so a very wide box (Study Hall,
   Tutoring) doesn't turn the countdown into a banner. Keyed on the text, the
   width and the ceiling so it only re-measures when one of them moves, and
   re-run once the pixel font lands, since it measures wider than the fallback. */
const CAPTION_LINE_MAX = 0.3;   // of the face's height

let acFontEpoch = 0;
if (typeof document !== 'undefined' && document.fonts) {
  document.fonts.ready.then(() => { acFontEpoch++; });
}

function fitCaptionLine(el, availWidth, maxPx) {
  const key = `${el.textContent}|${Math.round(availWidth)}|${Math.round(maxPx)}|${acFontEpoch}`;
  if (el.dataset.fitKey === key) return;
  el.dataset.fitKey = key;
  if (!el.textContent || availWidth <= 0) return;
  el.style.fontSize = '100px';
  const wide = el.scrollWidth || 1;
  el.style.fontSize = `${Math.max(6, Math.min(maxPx, Math.floor(100 * availWidth / wide)))}px`;
}

/* period: { name, startMin, endMin } while something is in session, else null.
   rainbowRange: { startMin, endMin } for a stretch of the day the class owns —
   see the wedge below. Omitted on pages that don't name one. */
function paintAnalogClock(pt, period, waiting, rainbowRange) {
  const box = document.querySelector('.box-clock');
  if (!box) return;
  const on = clockType() === 'analog';
  box.classList.toggle('analog', on);
  if (!on) return;
  const wrap = buildAnalogClock(box);
  const nowMin = minutesSinceMidnight(pt);
  const deg = (m) => ((m % 60) + 60) % 60 * 6;   // a minute's place on the minute ring
  const hourDeg = ((pt.hours % 12) + pt.minutes / 60) * 30;
  wrap.querySelector('.ac-hour').setAttribute('transform', `rotate(${hourDeg} 100 100)`);
  wrap.querySelector('.ac-min').setAttribute('transform', `rotate(${(pt.minutes + pt.seconds / 60) * 6} 100 100)`);
  wrap.querySelector('.ac-sec').setAttribute('transform', `rotate(${pt.seconds * 6} 100 100)`);
  /* 24-hour, no AM/PM (2026-11-05): the face itself can't say which half of the
     day it is, so the caption spells it out — 13:15, not an ambiguous 1:15. */
  const { mm } = fmtClock(pt);
  wrap.querySelector('.ac-now').textContent = `${String(pt.hours).padStart(2, '0')}:${mm}`;
  const gone = wrap.querySelector('.ac-gone'), left = wrap.querySelector('.ac-left');
  const spiral = wrap.querySelector('.ac-spiral'), name = wrap.querySelector('.ac-name');
  const gameTime = wrap.querySelector('.ac-gametime');
  const gameTimeEdge = wrap.querySelector('.ac-gametime-edge');
  const endLabel = wrap.querySelector('.ac-end-label'), endValue = wrap.querySelector('.ac-end-value');
  if (period && period.endMin > nowMin) {
    /* The chunk sits on the MINUTE ring (2026-11-05): it covers the minutes the
       class actually occupies — 4th period, 11:19 to 12:10, is the dial from the
       19 to the 10, the same arc the minute hand is walking. That's a chunk big
       enough to read from the back of the room, and the minute hand splits it
       into gone and left as it goes. On the hour scale the same period was a 25°
       sliver stacked on the 12. Only the current period is ever drawn, so there's
       still just one thing to read. The ring only holds an hour, so a longer
       stretch (Tutoring's 4:00 PM, the ASES block) spirals inward instead —
       see the loop below. */
    const RING = 59.9;                                  // one hour, minus a hair so a full chunk never closes up
    const remaining = period.endMin - nowMin;
    const shown = Math.min(remaining, RING);
    const elapsed = Math.min(Math.max(nowMin - (period.startMin ?? nowMin), 0), RING - shown);
    const aNow = deg(nowMin);
    const chunk = remaining < RING || elapsed > 0;
    gone.setAttribute('d', chunk && elapsed > 0 ? analogSector(100, 100, 84, aNow - elapsed * 6, aNow) : '');
    left.setAttribute('d', chunk ? analogSector(100, 100, 84, aNow, aNow + shown * 6) : '');
    wrap.querySelector('.ac-edge').setAttribute('d',
      chunk ? analogSector(100, 100, 84, aNow - elapsed * 6, aNow + shown * 6) : '');
    /* More than an hour to go — Tutoring until 4:00, the ASES block — doesn't
       fit one trip round the ring, so it spirals inward (2026-11-05): one loop
       per hour still to come, each a step smaller than the last and laid over
       it, so three hours left is three rings deep and the middle of the face is
       the greenest. The innermost loop is the part hour, and it's the one that
       empties first, so the green peels away from the centre outward and the
       last hour is an ordinary chunk on the ring again. */
    drawSpiral(spiral, chunk ? 0 : remaining, aNow);

    /* The rainbow wedge: the stretch of the dial that belongs to the class
       rather than to the lesson. Two things feed it, and they draw the same
       way because they mean the same thing to the room.

         - Game time (the agenda board): the TAIL of the current period, its
           last however-many minutes, so the rainbow sits at the far end of
           the green.
         - A named period (VEX's Break, via data-clock-rainbow-period): its
           own place on the dial, which is usually still ahead — the whole of
           it once it arrives, and the leading edge of it before that.

       A named period wins where both could apply: on VEX the stored game-time
       number is whatever the agenda board last put in this device's storage,
       and it has nothing to do with club.

       Clamped at both ends either way. It never reaches back past now — time
       already spent can't be anybody's — and never past the ring, so a stretch
       more than an hour out draws nothing yet and comes into view at the dial's
       edge as it approaches. The `chunk` guard keeps it off the face entirely
       while the current period is spiralling, where a wedge on the outer ring
       would be read against the wrong scale. */
    const gt = currentGameTimeMinutes(pt.isoDate);
    const claim = rainbowRange
      ? { from: rainbowRange.startMin, to: rainbowRange.endMin }
      : (gt > 0 ? { from: period.endMin - gt, to: period.endMin } : null);

    let rPath = '';
    if (claim && chunk) {
      const from = Math.max(claim.from, nowMin);
      const span = Math.min(claim.to, nowMin + RING) - from;
      if (span > 0) rPath = analogSector(100, 100, 84, deg(from), deg(from) + span * 6);
    }
    gameTime.setAttribute('d', rPath);
    gameTimeEdge.setAttribute('d', rPath);

    name.textContent = period.name.toUpperCase();
    // the countdown stays (2026-11-05): "ENDS IN 12:34", the same figure the digital clock shows;
    // between periods it counts to the next one instead ("6TH PERIOD IN 03:12"). Label and
    // figure get a line each so neither has to wrap in the narrow strip beside the face.
    endLabel.textContent = period.next ? `${period.next.toUpperCase()} IN` : 'ENDS IN';
    endValue.textContent = fmtCountdown(period.endMin - nowMin);
    wrap.classList.toggle('passing', !!period.next);
    wrap.classList.remove('waiting');
  } else {
    gone.setAttribute('d', '');
    left.setAttribute('d', '');
    wrap.querySelector('.ac-edge').setAttribute('d', '');
    gameTime.setAttribute('d', '');
    gameTimeEdge.setAttribute('d', '');
    drawSpiral(spiral, 0, 0);
    name.textContent = waiting ? waiting.toUpperCase() : 'NOT IN SESSION';
    endLabel.textContent = '';
    endValue.textContent = '';
    wrap.classList.add('waiting');
  }

  const cap = wrap.querySelector('.ac-cap');
  const maxPx = Math.max(8, wrap.querySelector('svg').getBoundingClientRect().height * CAPTION_LINE_MAX);
  fitCaptionLine(endLabel, cap.clientWidth, maxPx);
  fitCaptionLine(endValue, cap.clientWidth, maxPx);
}

/* One loop per hour still to come, winding in toward the middle of the face.
   Each loop is drawn over the one outside it, so the overlay stacks up and the
   centre reads greenest; beyond SPIRAL_MAX hours it stops adding rings rather
   than shading the pin. minutes <= 0 clears it. */
const SPIRAL_MAX = 5;

function drawSpiral(g, minutes, aNow) {
  let html = '';
  for (let i = 0; i < Math.min(Math.ceil(minutes / 60), SPIRAL_MAX); i++) {
    const mins = Math.min(minutes - i * 60, 60);
    const r = 84 - i * 15;
    const d = mins >= 59.9 ? analogSector(100, 100, r, 0, 360)
                           : analogSector(100, 100, r, aNow, aNow + mins * 6);
    html += `<path d="${d}" opacity="${(0.15 + i * 0.07).toFixed(2)}"/>`;
  }
  if (g.dataset.spiral !== html) { g.innerHTML = html; g.dataset.spiral = html; }
}

/* ---------- Settings on the index page ---------- */
function initBoardSettings() {
  const seg = document.getElementById('set-clock');
  if (!seg) return;
  const paint = () => seg.querySelectorAll('button').forEach((b) => {
    b.classList.toggle('on', b.dataset.v === clockType());
    b.setAttribute('aria-pressed', String(b.dataset.v === clockType()));
  });
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    try { localStorage.setItem(CLOCK_TYPE_KEY, b.dataset.v); } catch (err) { /* storage disabled */ }
    paint();
  });
  paint();
}

/* ============================================================
   Auto-fit text — shrinks/grows a box's font-size so its content
   fills the box with no overflow (and therefore no scrolling).
   ============================================================ */

// max is deliberately generous: since the rotating bentos show one slide
// at a time in a box that used to hold two boxes' worth of content, short
// text should be allowed to grow a long way before it stops. The binary
// search checks width as well as height, so nothing can overflow.
function fitBoxText(contentEl, { min = 9, max = 240 } = {}) {
  if (!contentEl || contentEl.clientHeight === 0) return;
  let lo = min, hi = max;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    contentEl.style.fontSize = mid + 'px';
    const overflowing =
      contentEl.scrollHeight > contentEl.clientHeight + 0.5 ||
      contentEl.scrollWidth > contentEl.clientWidth + 0.5;
    if (overflowing) hi = mid; else lo = mid;
  }
  contentEl.style.fontSize = lo + 'px';
}

function fitAllBoxes() {
  document.querySelectorAll('.box-content').forEach(el => fitBoxText(el));
}

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(fitAllBoxes, 150);
});

/* ============================================================
   Periods — shared by the index page and the agenda page.
   The chosen period travels in the URL (?period=4) so a link to
   "6th Period on Aug 20" is a real, shareable address.
   ============================================================ */

const PERIOD_ORDER = ['4th Period', '6th Period', '7th Period'];

const PERIOD_SLUG = {
  '4th Period': '4',
  '6th Period': '6',
  '7th Period': '7'
};

const PERIOD_COLOR = {
  '4th Period': 'var(--c-goal)',
  '6th Period': 'var(--c-standard)',
  '7th Period': 'var(--c-eld)'
};

const PERIOD_STORAGE_KEY = 'agendaBoard.period';

// accepts "4", "4th", "4th Period", "4th%20Period" — anything whose digits
// match a known period — and returns the canonical name, or null
function normalizePeriod(raw) {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, '');
  return PERIOD_ORDER.find(p => PERIOD_SLUG[p] === digits) || null;
}

function agendaUrl(dateStr, period) {
  const p = normalizePeriod(period);
  return `agenda.html?date=${dateStr}` + (p ? `&period=${PERIOD_SLUG[p]}` : '');
}

let DATES_CACHE = null;

function currentWeekDates() {
  const today = getPacificNow().isoDate;
  const date = new Date(`${today}T00:00:00Z`);
  const mondayOffset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - mondayOffset);

  return Array.from({ length: 7 }, (_, index) => {
    const weekDate = new Date(date);
    weekDate.setUTCDate(date.getUTCDate() + index);
    return weekDate.toISOString().slice(0, 10);
  });
}

async function loadDates() {
  if (DATES_CACHE) return DATES_CACHE;

  let dates = [];
  try {
    const res = await fetch(`data/index.json?t=${Date.now()}`);
    if (res.ok) dates = await res.json();
  } catch (e) { /* current-week probes still provide new entries */ }

  const discovered = await Promise.all(currentWeekDates().map(async date => {
    try {
      const res = await fetch(`data/${date}.json?t=${Date.now()}`, { method: 'HEAD' });
      return res.ok ? date : null;
    } catch (e) {
      return null;
    }
  }));

  DATES_CACHE = [...new Set([
    ...dates.filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date)),
    ...discovered.filter(Boolean)
  ])].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return DATES_CACHE;
}

/* ============================================================
   Index page — pick a period first, then a day from the month
   calendar (with the full date list still available below).
   ============================================================ */

// the calendar never scrolls back past the start of the school year
const CAL_FIRST_YEAR = 2026;
const CAL_FIRST_MONTH = 7; // 0-indexed: 7 = August

const MONTHS_FULL = ['January','February','March','April','May','June',
  'July','August','September','October','November','December'];

const monthIndex = (year, month) => year * 12 + month;

async function initIndexPage() {
  const pickerEl = document.getElementById('period-picker');
  const gridEl = document.getElementById('cal-grid');
  const listEl = document.getElementById('date-list');
  if (!pickerEl || !gridEl) return;

  const dates = await loadDates();
  const dateSet = new Set(dates);
  const today = getPacificNow().isoDate;

  if (dates.length === 0) {
    gridEl.outerHTML = '<div class="empty-note">No agenda files found yet.</div>';
    return;
  }

  /* ---- month range: August 2026 through the last available agenda ---- */
  const minIdx = monthIndex(CAL_FIRST_YEAR, CAL_FIRST_MONTH);
  const lastDate = dates[dates.length - 1];
  const lastDt = new Date(`${lastDate}T00:00:00Z`);
  const maxIdx = Math.max(minIdx, monthIndex(lastDt.getUTCFullYear(), lastDt.getUTCMonth()));

  // open on the current month when it's inside the range, otherwise the first
  const todayDt = new Date(`${today}T00:00:00Z`);
  const todayIdx = monthIndex(todayDt.getUTCFullYear(), todayDt.getUTCMonth());
  let viewIdx = Math.min(Math.max(todayIdx, minIdx), maxIdx);

  /* ---- selected period (restored from last visit on this device) ---- */
  let selectedPeriod = normalizePeriod(
    new URLSearchParams(window.location.search).get('period')
  );
  if (!selectedPeriod) {
    try {
      selectedPeriod = normalizePeriod(localStorage.getItem(PERIOD_STORAGE_KEY));
    } catch (e) { /* private browsing / storage disabled */ }
  }

  const titleEl = document.getElementById('cal-title');
  const prevBtn = document.getElementById('cal-prev');
  const nextBtn = document.getElementById('cal-next');
  const hintEl = document.getElementById('cal-hint');

  function renderPicker() {
    pickerEl.querySelectorAll('.period-choice').forEach(btn => {
      btn.classList.toggle('selected', btn.dataset.period === selectedPeriod);
    });
  }

  function renderHint() {
    if (!hintEl) return;
    hintEl.classList.remove('is-warning');
    hintEl.textContent = selectedPeriod
      ? `Showing ${selectedPeriod}. Click any highlighted day to open its agenda.`
      : 'Pick a period above, then click a highlighted day.';
  }

  function renderCalendar() {
    const year = Math.floor(viewIdx / 12);
    const month = viewIdx % 12;
    titleEl.textContent = `${MONTHS_FULL[month]} ${year}`;
    prevBtn.disabled = viewIdx <= minIdx;
    nextBtn.disabled = viewIdx >= maxIdx;

    const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

    const cells = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push('<span class="cal-day is-blank"></span>');
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const classes = ['cal-day'];
      if (dateSet.has(iso)) classes.push('has-agenda');
      if (iso === today) classes.push('is-today');

      if (dateSet.has(iso)) {
        const color = selectedPeriod ? PERIOD_COLOR[selectedPeriod] : 'var(--ink)';
        cells.push(
          `<a class="${classes.join(' ')}" href="${agendaUrl(iso, selectedPeriod)}"` +
          ` data-date="${iso}" style="--sel-color:${color}"` +
          ` title="${iso}${iso === today ? ' (today)' : ''}">${day}</a>`
        );
      } else {
        cells.push(`<span class="${classes.join(' ')}">${day}</span>`);
      }
    }
    gridEl.innerHTML = cells.join('');
  }

  function renderList() {
    if (!listEl) return;
    const hasToday = dateSet.has(today);
    const rest = dates.filter(d => d !== today)
      .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0)); // furthest future -> oldest
    const ordered = hasToday ? [today, ...rest] : rest;

    listEl.innerHTML = ordered.map(d => {
      const dt = new Date(`${d}T00:00:00Z`);
      const weekday = WEEKDAYS[dt.getUTCDay()];
      const month = MONTHS[dt.getUTCMonth()];
      const isToday = d === today;
      return `
        <li class="${isToday ? 'is-today' : ''}">
          <a href="${agendaUrl(d, selectedPeriod)}">
            <span>
              <span class="date-main">${month} ${dt.getUTCDate()}, ${dt.getUTCFullYear()}</span>${isToday ? '<span class="today-tag">TODAY</span>' : ''}<br>
              <span class="date-weekday">${weekday}</span>
            </span>
            <span class="date-arrow">View agenda &rarr;</span>
          </a>
        </li>`;
    }).join('');
  }

  function renderAll() {
    renderPicker();
    renderCalendar();
    renderList();
    renderHint();
  }

  pickerEl.querySelectorAll('.period-choice').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedPeriod = normalizePeriod(btn.dataset.period);
      try { localStorage.setItem(PERIOD_STORAGE_KEY, PERIOD_SLUG[selectedPeriod]); }
      catch (e) { /* storage disabled — the choice still works this session */ }
      renderAll();
    });
  });

  prevBtn.addEventListener('click', () => {
    if (viewIdx > minIdx) { viewIdx--; renderCalendar(); }
  });
  nextBtn.addEventListener('click', () => {
    if (viewIdx < maxIdx) { viewIdx++; renderCalendar(); }
  });

  // clicking a day before choosing a period sends you back to step 1 rather
  // than opening whichever period happens to be listed first that day
  gridEl.addEventListener('click', (e) => {
    const cell = e.target.closest('a.cal-day');
    if (!cell || selectedPeriod) return;
    e.preventDefault();
    pickerEl.classList.remove('nudge');
    void pickerEl.offsetWidth; // restart the animation
    pickerEl.classList.add('nudge');
    if (hintEl) {
      hintEl.textContent = 'Pick your period first (step 1), then choose that day.';
      hintEl.classList.add('is-warning');
    }
  });

  renderAll();
}

/* ============================================================
   Agenda page — persistent bento board + period tabs
   ============================================================ */

/* ============================================================
   Rotating bentos.

   Each box carries one or more of the old board's boxes and swaps
   between them on its own timer (see `seconds` in ROTATOR_SPECS
   below — a box without one falls back to ROTATE_SECONDS). A slide
   owns three things: the
   label above the text, the text itself, and the box's accent
   color — so the color is always a reliable signal for which of
   the two you're reading, on the board and from across the room.

   A box left with one slide just sits still on it and hides its
   countdown — whether that's because the spec only gives it one
   (Agenda / Steps, which must stay put for the whole period) or
   because the day's JSON only filled one of two (a day with no
   Connections written).
   ============================================================ */

// fallback rotation interval, in seconds, for any box that doesn't set
// its own `seconds` in ROTATOR_SPECS
const ROTATE_SECONDS = 30;

// how long the fade-out lasts — must match the .box-rot transition in
// styles.css, so the text is swapped while it's invisible
const ROTATE_SWAP_MS = 240;

const ROTATOR_SPECS = [
  {
    boxId: 'box-deliver',
    seconds: 45,
    labelId: 'label-deliver',
    contentId: 'content-deliver',
    timerId: 'rot-timer-deliver',
    slides: [
      { field: 'weeklyDeliverable', label: 'Due on Sunday', color: 'var(--c-deliverable)' },
      { field: 'connections',       label: 'Connections',   color: 'var(--c-connect)' }
    ]
  },
  {
    boxId: 'box-focus',
    seconds: 30,
    labelId: 'label-focus',
    contentId: 'content-focus',
    timerId: 'rot-timer-focus',
    slides: [
      { field: 'workingNow', label: 'What should I be working on right now?', color: 'var(--c-working)' },
      { field: 'smartGoal',  label: 'SMART Goal',                             color: 'var(--c-goal)' }
    ]
  },
  {
    boxId: 'box-agenda',
    seconds: 45,
    labelId: 'label-agenda',
    contentId: 'content-agenda',
    timerId: 'rot-timer-agenda',
    // one slide on purpose: the steps are the thing the class checks
    // against all period, so this box never swaps out from under them.
    // Connections moved to the Due on Sunday box below.
    slides: [
      { field: 'agenda', label: 'Agenda / Steps', color: 'var(--c-agenda)' }
    ]
  },
  {
    boxId: 'box-standards',
    seconds: 15,
    labelId: 'label-standards',
    contentId: 'content-standards',
    timerId: 'rot-timer-standards',
    slides: [
      { field: 'contentStandard', label: 'Content Standard', color: 'var(--c-standard)' },
      { field: 'eldStandard',     label: 'ELD Standard',     color: 'var(--c-eld)' }
    ]
  }
];

function hasSlideContent(value) {
  if (Array.isArray(value)) return value.length > 0;
  return value !== null && value !== undefined && String(value).trim() !== '';
}

function createRotator(spec) {
  const box = document.getElementById(spec.boxId);
  const labelEl = document.getElementById(spec.labelId);
  const contentEl = document.getElementById(spec.contentId);
  const timerEl = document.getElementById(spec.timerId);
  if (!box || !labelEl || !contentEl) return null;

  const rotateSeconds = Number(spec.seconds) > 0 ? Number(spec.seconds) : ROTATE_SECONDS;

  let data = {};
  let slides = spec.slides;
  let index = 0;        // the slide on screen right now
  // the slide we're heading to. Only differs from `index` during a fade,
  // which is exactly when a second arrow-key press can land — stepping from
  // this rather than from `index` is what lets two quick presses move two
  // slides instead of cancelling each other and moving one.
  let targetIndex = 0;
  let secondsLeft = rotateSeconds;
  let tickHandle = null;
  let swapHandle = null;

  function apply(i) {
    const slide = slides[i];
    if (!slide) return;
    box.style.setProperty('--box-color', slide.color);
    labelEl.textContent = slide.label;
    contentEl.style.fontSize = '';
    contentEl.innerHTML = renderBoxValue(data[slide.field]);
    // which of the day's fields is on screen right now — the step
    // highlight below needs to know, since a box may also show a slide
    // with no timeline (Connections)
    contentEl.dataset.field = slide.field;
    // the list it marks up was just replaced, so put the mark back on
    // in the same breath rather than waiting for the next tick
    paintAgendaStepNow();
    // measure on the frame after the new text is in the DOM, then fade
    // back in — fitting happens while the box is still transparent, so
    // students never see a flash of mis-sized text
    requestAnimationFrame(() => requestAnimationFrame(() => {
      fitBoxText(contentEl);
      box.classList.remove('is-swapping');
    }));
  }

  /* Commits the slide index only when the new text actually lands, so a
     swap dropped mid-fade (below) leaves the box exactly as it was. */
  function show(i, animate, force) {
    clearTimeout(swapHandle);
    targetIndex = i;
    if (!animate) {
      box.classList.remove('is-swapping');
      index = i;
      apply(i);
      return;
    }
    box.classList.add('is-swapping');
    swapHandle = setTimeout(() => {
      /* Focused during the fade — fade back in on the slide that's already
         there rather than pulling the text out from under someone who just
         leaned in. `force` is the exception: an arrow-key press is someone
         asking for the next slide, so it isn't the timer to protect them
         from, and holding it would mean the keys did nothing. */
      if (!force && isBoxFocused(box)) {
        targetIndex = index;
        box.classList.remove('is-swapping');
        return;
      }
      index = i;
      apply(i);
    }, ROTATE_SWAP_MS);
  }

  /* Arrow keys while the box is maximized — see initFocusMode. Loops in
     either direction, keeps the box's own cross-fade, and puts a full
     interval back on the clock so letting go of focus doesn't immediately
     flip past the slide that was just chosen by hand. Returns false when
     there is nothing to step through, so the key stays unhandled and the
     page can do whatever it would otherwise do with it. */
  function step(delta) {
    if (slides.length < 2) return false;
    const next = ((targetIndex + delta) % slides.length + slides.length) % slides.length;
    show(next, true, true);
    secondsLeft = rotateSeconds;
    paintTimer();
    return true;
  }

  function paintTimer() {
    if (timerEl) timerEl.textContent = secondsLeft;
  }

  /* Clicking a bento blows it up to fill the screen (initFocusMode), and
     a slide swapping out mid-sentence is the one moment that must not
     happen. So a focused box holds: the countdown stops where it is and
     picks up from that number once focus is released, rather than
     running down behind the enlarged box and swapping the instant the
     class looks away. */
  function tick() {
    if (isBoxFocused(box)) return;
    secondsLeft -= 1;
    if (secondsLeft <= 0) {
      show((targetIndex + 1) % slides.length, true);
      secondsLeft = rotateSeconds;
    }
    paintTimer();
  }

  function stop() {
    if (tickHandle) { clearInterval(tickHandle); tickHandle = null; }
    clearTimeout(swapHandle);
  }

  function setData(periodData) {
    stop();
    data = periodData || {};
    const filled = spec.slides.filter(s => hasSlideContent(data[s.field]));
    slides = filled.length > 0 ? filled : [spec.slides[0]];
    index = 0;
    targetIndex = 0;
    secondsLeft = rotateSeconds;
    show(0, false);

    if (slides.length > 1) {
      if (timerEl) timerEl.hidden = false;
      paintTimer();
      tickHandle = setInterval(tick, 1000);
    } else if (timerEl) {
      timerEl.hidden = true;
    }
  }

  registerSlideStepper(box, step);

  return { box, setData, stop, step, slideCount: () => slides.length };
}

let boardRotators = null;

function getBoardRotators() {
  if (!boardRotators) {
    boardRotators = ROTATOR_SPECS.map(createRotator).filter(Boolean);
  }
  return boardRotators;
}

/* Bentos whose slides the arrow keys can walk while the box is maximized.

   A registry rather than a lookup into the board's own rotators, because
   "rotating bento" isn't one implementation: the board has createRotator
   below, and VEX's FAQ keeps its own index and dots. Each registers the one
   thing focus mode needs — a step(delta) that moves by that many slides,
   wrapping, and answers false when there is nothing to walk.

   Page scripts load after this one, so they can register on their own init
   (see initVexFaq in vex.js). A box that never registers simply leaves the
   arrow keys alone. */
const slideSteppers = new Map();   // box element -> step(delta) => boolean

function registerSlideStepper(box, step) {
  if (box && typeof step === 'function') slideSteppers.set(box, step);
}

function slideStepperForBox(boxEl) {
  return (boxEl && slideSteppers.get(boxEl)) || null;
}

// wraps trailing "(N min)"-style durations in a span so they can be
// styled distinctly from the rest of the step text
function highlightDurations(text) {
  return String(text).replace(
    /\((\d+(?:-\d+)?\s*min(?:ute)?s?)\)/gi,
    '<span class="duration">($1)</span>'
  );
}

function renderBoxValue(value) {
  if (Array.isArray(value)) {
    return `<ul>${value.map(item => `<li>${highlightDurations(item)}</li>`).join('')}</ul>`;
  }
  return value ?? '';
}

/* ============================================================
   "You are here" in the Agenda / Steps bento.

   Every step carries its own length — "Blooket quiz (5 min)" — and
   the bell says when step one begins, so the plan is already a
   timeline: lay the steps end to end from the period's start and
   whichever one the clock is inside is the one the room should be
   on. That step gets the same light dotted box every other schedule
   in the app uses for "now" (see styles.css), so a student looking
   up mid-class can find their place without being told.

   It only appears on today's board while that period is actually
   ringing: a plan for Thursday, or for the class after this one,
   has no "now" to point at. A step written without a "(N min)"
   can't be placed on the timeline, so it keeps its spot in the
   list and simply never takes a turn in the box.
   ============================================================ */

// matches the same "(N min)" / "(N-M min)" shape highlightDurations styles
const AGENDA_STEP_MINUTES = /\((\d+)(?:\s*-\s*(\d+))?\s*min(?:ute)?s?\)/i;

/* How long a step is planned to take, or null when it doesn't say. A
   range ("10-12 min") is read as its longer end, so the highlight never
   steps off something that may still be going. */
function agendaStepMinutes(step) {
  const m = AGENDA_STEP_MINUTES.exec(String(step));
  if (!m) return null;
  return Number(m[2] || m[1]);
}

/* The live period's plan: { dateStr, steps, startMin, endMin }, or null
   when the viewed period has no step list. Whether it's *today* and
   whether the bell is actually ringing are decided at paint time, not
   here, so a board left open overnight stops marking a step on its own. */
let agendaStepPlan = null;

function setAgendaStepPlan(plan) {
  agendaStepPlan = plan;
  paintAgendaStepNow();
}

function currentAgendaStepIndex(plan, nowMin) {
  let at = plan.startMin;
  let lastTimed = -1;
  for (let i = 0; i < plan.steps.length; i++) {
    const mins = agendaStepMinutes(plan.steps[i]);
    if (mins === null) continue;        // no stated length — can't be placed
    if (nowMin < at + mins) return i;
    at += mins;
    lastTimed = i;
  }
  // the written plan ran shorter than the period: the last timed step
  // holds the box until the bell rather than leaving nothing marked
  return lastTimed;
}

function paintAgendaStepNow() {
  const contentEl = document.getElementById('content-agenda');
  if (!contentEl) return;

  let index = -1;
  // the box no longer rotates, so this is always the steps — the field
  // check stays as a guard in case a second slide is ever added back,
  // since only the steps have a timeline to be somewhere in
  if (agendaStepPlan && contentEl.dataset.field === 'agenda') {
    const pt = getPacificNow();
    const nowMin = minutesSinceMidnight(pt);
    const live = pt.isoDate === agendaStepPlan.dateStr &&
                 nowMin >= agendaStepPlan.startMin &&
                 nowMin < agendaStepPlan.endMin;
    if (live) index = currentAgendaStepIndex(agendaStepPlan, nowMin);
  }

  contentEl.querySelectorAll('li').forEach((li, i) => {
    li.classList.toggle('is-now', i === index);
  });
}

function renderPeriodContent(periodData) {
  // every content box on the board is a rotator now, even the ones with a
  // single slide — hand the same period data to each. Each resets to its
  // first slide and restarts its clock, so switching period tabs doesn't
  // leave one box mid-cycle showing the old class's text.
  getBoardRotators().forEach(r => r.setData(periodData));

  // wait for web fonts to finish loading (not just a layout frame) before
  // measuring — fitting against a fallback font's metrics, then having the
  // real font swap in wider/taller afterward, is what causes clipped text
  const fontsReady = (document.fonts && document.fonts.ready)
    ? document.fonts.ready
    : Promise.resolve();
  fontsReady.then(() => {
    requestAnimationFrame(() => requestAnimationFrame(fitAllBoxes));
  });
}

// Computes, from a bell schedule + which of Ms. Herrick's periods actually
// meet that day, the "effective" period for the current moment: the first
// one that hasn't ended yet (or the last one, once the whole day is over).
// This steps forward at each period's END time rather than its START time,
// so the board flips to the next class the instant the previous one ends —
// it doesn't sit on the just-finished period through the passing
// period/lunch in between.
function computeEffectivePeriod(scheduleData, periodsPresent, nowMin) {
  if (!scheduleData) return null;
  const relevantBells = periodsPresent
    .map(p => scheduleData.periods.find(bp => bp.name === p))
    .filter(Boolean);
  if (relevantBells.length === 0) return null;
  const upcoming = relevantBells.find(bp => nowMin < hhmmToMinutes(bp.end));
  return (upcoming || relevantBells[relevantBells.length - 1]).name;
}

// Figures out "right now, in Pacific time, what should the board be
// showing?" Used by current-day.html to decide what to embed — pulls the
// same data file and bell logic the agenda page itself uses, so the two
// never disagree.
//
// Returns one of:
//   { type: 'agenda', dateStr, period }  — a live class period
//   { type: 'overview', dateStr }        — Day Overview (1st through 3rd period)
//   { type: 'study-hall' }               — default / nothing else scheduled
//   { type: 'vex' }                      — VEX Club (Mon 3pm+, Sat 8am+)
//   { type: 'tutoring' }                 — Tutoring (Tue 3pm+)
//
// Precedence:
//   1. The fixed after-school/before-school specials below always win,
//      regardless of whether a class is technically still "the last one
//      computed" — they're keyed to the wall clock, not to her periods.
//   2. Otherwise, if "now" falls between the end of 3rd period and the end
//      of her last taught period today, show the live class agenda.
//   3. Otherwise (before school, or after her day ends with no special
//      active — e.g. Thursday/Friday afternoons) — Study Hall.
async function resolveLivePage() {
  const pt = getPacificNow();
  const dateStr = pt.isoDate;
  const nowMin = minutesSinceMidnight(pt);
  const weekday = pt.weekdayName;

  // 1. Fixed after-school / before-school specials.
  if (weekday === 'Wednesday' && nowMin >= hhmmToMinutes('15:00')) return { type: 'study-hall' };
  if (weekday === 'Monday' && nowMin >= hhmmToMinutes('15:00')) return { type: 'vex' };
  if (weekday === 'Saturday' && nowMin >= hhmmToMinutes('08:00')) return { type: 'vex' };
  if (weekday === 'Tuesday' && nowMin >= hhmmToMinutes('15:00')) return { type: 'tutoring' };

  // 2. Is "now" inside her teaching block today (end of 3rd period through
  //    the end of her last period)? If so, show the live class agenda.
  let dayData;
  try {
    const res = await fetch(`data/${dateStr}.json`);
    if (!res.ok) throw new Error('not found');
    dayData = await res.json();
  } catch (e) {
    return { type: 'study-hall' };
  }

  const periodsPresent = PERIOD_ORDER.filter(p => dayData.periods && dayData.periods[p]);
  if (periodsPresent.length === 0) return { type: 'study-hall' };

  const bells = await loadBells();
  const scheduleData = bells[dayData.schedule];
  if (!scheduleData) return { type: 'study-hall' };

  const thirdPeriodBell = scheduleData.periods.find(bp => bp.name === '3rd Period');
  const firstPeriodBell = scheduleData.periods.find(bp => bp.name === '1st Period');
  const lastPeriodBell = scheduleData.periods.find(
    bp => bp.name === periodsPresent[periodsPresent.length - 1]
  );
  const blockStart = thirdPeriodBell ? hhmmToMinutes(thirdPeriodBell.end) : -Infinity;
  const blockEnd = lastPeriodBell ? hhmmToMinutes(lastPeriodBell.end) : Infinity;

  // 2a. 1st through 3rd period — she isn't teaching yet, so the board shows
  //     the Day Overview (both tracks side by side) instead of Study Hall.
  //     Nutrition Break sits inside this window on purpose: it's one
  //     continuous stretch from the 1st period bell to the 3rd period bell.
  if (firstPeriodBell && thirdPeriodBell &&
      nowMin >= hhmmToMinutes(firstPeriodBell.start) && nowMin < blockStart) {
    return { type: 'overview', dateStr };
  }

  // 3. Before 3rd period ends, or after her day's last period ends (with no
  //    special active) — Study Hall.
  if (nowMin < blockStart || nowMin >= blockEnd) return { type: 'study-hall' };

  const period = computeEffectivePeriod(scheduleData, periodsPresent, nowMin) || periodsPresent[0];
  return { type: 'agenda', dateStr, period };
}

async function initAgendaPage() {
  const boardGrid = document.getElementById('board-grid');
  if (!boardGrid) return;

  const params = new URLSearchParams(window.location.search);
  const dateStr = params.get('date');
  const urlPeriod = normalizePeriod(params.get('period'));
  const headerDateEl = document.getElementById('agenda-date');
  const scheduleEl = document.getElementById('agenda-schedule');
  const tabsEl = document.getElementById('period-tabs');

  if (!dateStr) {
    if (headerDateEl) headerDateEl.textContent = 'No date specified';
    return;
  }

  // the back link and prev/next buttons keep whichever period you're viewing
  const backLink = document.querySelector('.back-link-inline');
  if (backLink && urlPeriod) {
    backLink.href = `index.html?period=${PERIOD_SLUG[urlPeriod]}`;
  }

  initDayNav(dateStr, urlPeriod);

  let dayData;
  try {
    const res = await fetch(`data/${dateStr}.json`);
    if (!res.ok) throw new Error('not found');
    dayData = await res.json();
  } catch (e) {
    headerDateEl.textContent = dateStr;
    const focusEl = document.getElementById('content-focus');
    if (focusEl) focusEl.textContent = `No agenda file found for ${dateStr}.`;
    return;
  }

  const dt = new Date(`${dateStr}T00:00:00Z`);
  const weekday = WEEKDAYS[dt.getUTCDay()];
  const month = MONTHS[dt.getUTCMonth()];
  headerDateEl.textContent = `${weekday}, ${month} ${dt.getUTCDate()}, ${dt.getUTCFullYear()}`;

  const bells = await loadBells();
  scheduleEl.textContent = bells[dayData.schedule]?.label || dayData.schedule;

  const periodsPresent = PERIOD_ORDER.filter(p => dayData.periods && dayData.periods[p]);

  // Is the *viewed* date today (in PT)? If so, which of Ms. Herrick's
  // periods is "live" right now? (See computeEffectivePeriod above.)
  const pt = getPacificNow();
  let livePeriodName = null;
  if (pt.isoDate === dateStr) {
    const nowMin = minutesSinceMidnight(pt);
    livePeriodName = computeEffectivePeriod(bells[dayData.schedule], periodsPresent, nowMin);
  }

  tabsEl.innerHTML = periodsPresent.map(p => {
    const isLive = p === livePeriodName;
    return `<button class="period-tab${isLive ? ' is-now' : ''}" data-period="${p}" style="--pin-color:${PERIOD_COLOR[p] || '#cdd8e6'}">${p} &middot; ${dayData.periods[p].grade || ''}</button>`;
  }).join('');

  function selectPeriod(period) {
    tabsEl.querySelectorAll('.period-tab').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.period === period);
    });
    renderPeriodContent(dayData.periods[period]);

    /* Hand this period's steps and its bell window to the step highlight
       (see setAgendaStepPlan). It marks a step only while the bell is
       ringing on the day being viewed, so passing the plan for any
       period, on any date, is safe — an old board simply never lights
       one up. */
    const bell = (bells[dayData.schedule]?.periods || []).find(b => b.name === period);
    const steps = dayData.periods[period].agenda;
    setAgendaStepPlan(bell && Array.isArray(steps) ? {
      dateStr,
      steps,
      startMin: hhmmToMinutes(bell.start),
      endMin: hhmmToMinutes(bell.end)
    } : null);

    // keep the address bar honest, so the page can be bookmarked, projected,
    // or handed to a student as a link to exactly this period's board
    const next = new URLSearchParams(window.location.search);
    next.set('date', dateStr);
    next.set('period', PERIOD_SLUG[period]);
    history.replaceState(null, '', `${window.location.pathname}?${next}`);

    try { localStorage.setItem(PERIOD_STORAGE_KEY, PERIOD_SLUG[period]); }
    catch (e) { /* storage disabled */ }

    initDayNav(dateStr, period);
    const back = document.querySelector('.back-link-inline');
    if (back) back.href = `index.html?period=${PERIOD_SLUG[period]}`;
  }

  tabsEl.querySelectorAll('.period-tab').forEach(btn => {
    btn.addEventListener('click', () => selectPeriod(btn.dataset.period));
  });

  // ?period wins; then whichever period is live right now (only meaningful
  // when you're looking at today); then the first period that meets that day
  const defaultPeriod =
    (urlPeriod && periodsPresent.includes(urlPeriod)) ? urlPeriod
    : (livePeriodName && periodsPresent.includes(livePeriodName)) ? livePeriodName
    : periodsPresent[0];
  if (defaultPeriod) selectPeriod(defaultPeriod);

  // the plan doesn't change, but the time does — the box walks down the
  // list on its own as the period runs, and switches itself off at the bell
  setInterval(paintAgendaStepNow, 1000);
}

/* ============================================================
   Double-click anywhere to toggle fullscreen
   ============================================================ */

function initFullscreenToggle() {
  document.addEventListener('dblclick', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {
        /* some browsers block this without a prior user gesture context —
           the double-click itself counts as one, so this is mostly a
           safety net for unsupported browsers */
      });
    } else {
      document.exitFullscreen().catch(() => {});
    }
  });

  // the viewport size changes the instant fullscreen toggles, so re-fit
  // box text right away rather than waiting on the debounced resize handler
  document.addEventListener('fullscreenchange', () => {
    setTimeout(fitAllBoxes, 50);
  });
}

/* ============================================================
   Click-to-focus — clicking a box dims everything else; clicking
   the focused box again, or clicking outside all boxes, undims.
   ============================================================ */

/* The one place that answers "is someone reading this box right now?"

   Focus is the board's only signal that a bento has an audience rather
   than a glance, so anything on a timer that would change what a box
   says checks this first and holds instead: the rotating bentos here,
   the trivia bento on Indoor Lunch, the FAQ bento on VEX. Those page
   scripts load after this one, so they share the predicate rather than
   each spelling out the class name. */
function isBoxFocused(box) {
  return !!box && box.classList.contains('is-focused');
}

function initFocusMode() {
  const boardGrid = document.getElementById('board-grid');
  if (!boardGrid) return;

  // how much of the viewport the enlarged box is allowed to fill
  const FOCUS_MAX_WIDTH_FRAC = 0.86;
  const FOCUS_MAX_HEIGHT_FRAC = 0.86;
  const FOCUS_MAX_SCALE = 3.2;

  function focusBox(box) {
    // measure before any class changes — a box being newly focused is
    // always at its normal (untransformed) grid position at this point
    const rect = box.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const boxCenterX = rect.left + rect.width / 2;
    const boxCenterY = rect.top + rect.height / 2;

    const scale = Math.min(
      Math.max(
        Math.min((vw * FOCUS_MAX_WIDTH_FRAC) / rect.width, (vh * FOCUS_MAX_HEIGHT_FRAC) / rect.height),
        1
      ),
      FOCUS_MAX_SCALE
    );

    box.style.setProperty('--focus-x', `${vw / 2 - boxCenterX}px`);
    box.style.setProperty('--focus-y', `${vh / 2 - boxCenterY}px`);
    box.style.setProperty('--focus-scale', scale);

    boardGrid.classList.add('has-focus');
    boardGrid.querySelectorAll('.agenda-box').forEach(b => b.classList.remove('is-focused'));
    box.classList.add('is-focused');
  }

  function clearFocus() {
    boardGrid.classList.remove('has-focus');
    boardGrid.querySelectorAll('.agenda-box').forEach(b => b.classList.remove('is-focused'));
  }

  boardGrid.querySelectorAll('.agenda-box:not(.box-gamemode):not(.box-scrum)').forEach(box => {
    box.addEventListener('click', (e) => {
      e.stopPropagation();
      if (box.classList.contains('is-focused')) {
        clearFocus();
      } else {
        focusBox(box);
      }
    });
  });

  // clicking anywhere else (background, gaps between boxes) clears focus
  document.addEventListener('click', () => {
    if (boardGrid.classList.contains('has-focus')) clearFocus();
  });

  /* Escape clears focus; the arrow keys walk the maximized box's slides.

     The arrows only do anything while a ROTATING bento is maximized, and
     only when it has more than one slide to walk — a maximized clock, or an
     Agenda / Steps box that no longer rotates, leaves them alone. Stepping
     by hand overrides the hold that focus normally puts on a box (see
     `force` in createRotator): the whole point of pressing the key is to
     change what's on screen.

     Left/Up go back, Right/Down go forward, and both ends wrap. Nothing is
     swallowed unless it was acted on, so a key that does nothing here still
     behaves normally everywhere else — including the arrow keys' usual job
     of stepping a number input, which is why a keystroke aimed at a field
     is left alone entirely. */
  const EDITABLE = /^(INPUT|TEXTAREA|SELECT)$/;

  document.addEventListener('keydown', (e) => {
    if (!boardGrid.classList.contains('has-focus')) return;

    if (e.key === 'Escape') { clearFocus(); return; }

    const t = e.target;
    if (t && (EDITABLE.test(t.tagName) || t.isContentEditable)) return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;

    let delta = 0;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') delta = 1;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') delta = -1;
    if (!delta) return;

    const step = slideStepperForBox(boardGrid.querySelector('.agenda-box.is-focused'));
    // step() answers false for a box with nothing to walk, and then the
    // keypress is none of our business
    if (step && step(delta)) e.preventDefault();
  });

  // keep the focused box centered if the window is resized/rotated
  window.addEventListener('resize', () => {
    const focused = boardGrid.querySelector('.agenda-box.is-focused');
    if (focused) focusBox(focused);
  });

  /* Exposed for the one case where stepping a "rotating bento" moves to a
     DIFFERENT element: the VEX board's starting-positions diagram and
     Saturday schedule are two bentos sharing a slot, so walking from one
     to the other has to carry the zoom across with it. Everything else
     swaps its own contents and never needs this. */
  window.__boardFocus = { focus: focusBox, clear: clearFocus };
}

/* ============================================================
   Prev / Next day navigation — steps to the next-highest or
  next-lowest date present in the agenda data (not necessarily the
   adjacent calendar day).
   ============================================================ */

async function initDayNav(currentDate, period) {
  const prevBtn = document.getElementById('prev-day-btn');
  const nextBtn = document.getElementById('next-day-btn');
  if (!prevBtn || !nextBtn) return;

  const dates = await loadDates();

  const idx = dates.indexOf(currentDate);

  // if the viewed date isn't itself in the data index, fall back to the
  // nearest neighbors by comparison rather than array index
  let prevDate, nextDate;
  if (idx !== -1) {
    prevDate = idx > 0 ? dates[idx - 1] : null;
    nextDate = idx < dates.length - 1 ? dates[idx + 1] : null;
  } else {
    prevDate = [...dates].reverse().find(d => d < currentDate) || null;
    nextDate = dates.find(d => d > currentDate) || null;
  }

  // assigned (not addEventListener'd) because this runs again every time the
  // period changes — a stacked listener would fire two navigations at once
  prevBtn.disabled = !prevDate;
  prevBtn.onclick = prevDate
    ? () => { window.location.href = agendaUrl(prevDate, period); }
    : null;

  nextBtn.disabled = !nextDate;
  nextBtn.onclick = nextDate
    ? () => { window.location.href = agendaUrl(nextDate, period); }
    : null;
}

/* ============================================================
   Now Playing — paste a YouTube video, playlist, or (usually)
   YouTube Music playlist link and it embeds inline. Persisted in
   localStorage on this device so it survives refreshes. Uses the
   YouTube IFrame API (not a plain <iframe src>) so we can set the
   starting volume low rather than relying on a URL parameter,
   which YouTube doesn't reliably support.
   ============================================================ */

const NOWPLAYING_START_VOLUME = 10; // 0-100, "one notch above mute"

function parseYouTubeUrl(rawUrl) {
  try {
    const u = new URL(rawUrl.trim());
    let videoId = null;
    let listId = u.searchParams.get('list');

    if (u.hostname.includes('youtu.be')) {
      videoId = u.pathname.slice(1).split('/')[0] || null;
    } else if (u.hostname.includes('youtube.com') || u.hostname.includes('music.youtube.com')) {
      videoId = u.searchParams.get('v');
      if (!videoId && u.pathname.startsWith('/embed/')) {
        videoId = u.pathname.split('/embed/')[1]?.split('/')[0] || null;
      }
      if (!videoId && u.pathname.startsWith('/shorts/')) {
        videoId = u.pathname.split('/shorts/')[1]?.split('/')[0] || null;
      }
    }
    return { videoId: videoId || null, listId: listId || null };
  } catch (e) {
    return { videoId: null, listId: null };
  }
}

// lazily loads the YouTube IFrame API script exactly once, no matter
// how many times a new link gets pasted in
let ytApiPromise = null;
function loadYouTubeIframeApi() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      resolve(window.YT);
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
  });
  return ytApiPromise;
}

/* ============================================================
   Shared random-track machinery for every Now Playing box that has
   an editable link field (agenda, tutoring, study hall). Backs two
   behaviors: auto-filling a track when nothing is saved yet, and the
   die-shaped button that swaps in a new random pick on demand.

   music.txt lives at the repo root, one YouTube link per line.
   Fetched once and cached for the life of the page.
   ============================================================ */

let musicListPromise = null;
function loadMusicList() {
  if (!musicListPromise) {
    musicListPromise = fetch('music.txt')
      .then(r => r.ok ? r.text() : '')
      .then(text => text.split('\n').map(l => l.trim()).filter(Boolean))
      .catch(() => []);
  }
  return musicListPromise;
}

async function pickRandomMusicUrl() {
  const list = await loadMusicList();
  if (!list.length) return null;
  return list[Math.floor(Math.random() * list.length)];
}

// Same idea as loadMusicList/pickRandomMusicUrl above, but for Theater
// Mode's separate pool — theater.txt lives at the repo root, one
// YouTube link per line, fetched once and cached for the life of the
// page. Kept deliberately separate from music.txt so background music
// picks and theater-mode video picks never draw from the same list.
let theaterListPromise = null;
function loadTheaterList() {
  if (!theaterListPromise) {
    theaterListPromise = fetch('theater.txt')
      .then(r => r.ok ? r.text() : '')
      .then(text => text.split('\n').map(l => l.trim()).filter(Boolean))
      .catch(() => []);
  }
  return theaterListPromise;
}

async function pickRandomTheaterUrl() {
  const list = await loadTheaterList();
  if (!list.length) return null;
  return list[Math.floor(Math.random() * list.length)];
}

// Returns a YT onStateChange handler: once the video actually starts
// playing, it checks the real duration exactly once. Anything longer
// than an hour gets a fresh random start point somewhere between 0:00
// and one hour before the very end (so it never always opens on the
// same stretch, but always leaves a full hour to play). Anything an
// hour or shorter just plays normally from 0:00. Calls onJump(seconds)
// only when a jump actually happens, so the caller can update its
// input field to match.
function makeRandomStartHandler(YT, onJump) {
  let checked = false;
  return (e) => {
    if (checked || e.data !== YT.PlayerState.PLAYING) return;
    checked = true;
    const duration = e.target.getDuration ? e.target.getDuration() : 0;
    if (duration > 3600) {
      const start = Math.floor(Math.random() * (duration - 3600));
      e.target.seekTo(start, true);
      onJump(start);
    }
  };
}

// Wires a die-shaped randomize button that sits on the same row as a
// Now Playing link input: clicking it hands a fresh music.txt pick to
// the box's own load function, same as if it had been typed in.
function wireRandomButton(btn, loadFn) {
  if (!btn) return;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    loadFn();
  });
  btn.addEventListener('dblclick', (e) => e.stopPropagation());
}

function initNowPlaying() {
  const input = document.getElementById('nowplaying-input');
  const embedContainer = document.getElementById('nowplaying-embed');
  const box = document.querySelector('.box-nowplaying');
  const randomBtn = document.getElementById('nowplaying-random-btn');
  if (!input || !embedContainer || !box) return;

  const STORAGE_KEY = 'agendaBoard.nowPlayingUrl';
  let player = null;

  // opts.isRandom marks a link that came from music.txt (auto-fill or the
  // die button) rather than something pasted in by hand: those get muted
  // autoplay (so they start without a click) and the >1hr random-start
  // check from makeRandomStartHandler(). A manually pasted link never
  // autoplays and is never randomly seeked.
  async function renderFromUrl(url, opts = {}) {
    const isRandom = !!opts.isRandom;
    const { videoId, listId } = parseYouTubeUrl(url);
    if (!videoId && !listId) {
      embedContainer.innerHTML = '';
      box.classList.remove('has-video');
      return;
    }

    embedContainer.innerHTML = '<div id="nowplaying-player"></div>';
    box.classList.add('has-video');

    const YT = await loadYouTubeIframeApi();
    if (player && player.destroy) {
      try { player.destroy(); } catch (e) { /* ignore */ }
    }

    const playerVars = { autoplay: isRandom ? 1 : 0, rel: 0, loop: 1 };
    if (isRandom) playerVars.mute = 1; // muted autoplay is allowed without a click; unmuted below
    if (listId) {
      playerVars.listType = 'playlist';
      playerVars.list = listId;
    } else if (videoId) {
      // YouTube only loops a single video if `playlist` is also set to
      // that same video's ID — loop:1 alone is silently ignored here.
      playerVars.playlist = videoId;
    }

    const onRandomStart = isRandom ? makeRandomStartHandler(YT, (start) => {
      input.value = `${url}&t=${start}s`;
    }) : null;

    player = new YT.Player('nowplaying-player', {
      width: '100%',
      height: '100%',
      // omit videoId entirely for playlist-only links — passing
      // `videoId: undefined` explicitly makes the IFrame API try to load
      // a video literally called "undefined" and throw "Invalid video id"
      ...(videoId ? { videoId } : {}),
      playerVars,
      events: {
        onReady: (e) => {
          e.target.setVolume(NOWPLAYING_START_VOLUME);
          if (isRandom) e.target.unMute();
        },
        ...(onRandomStart ? { onStateChange: onRandomStart } : {})
      }
    });
  }

  function commit() {
    const url = input.value.trim();
    if (!url) {
      localStorage.removeItem(STORAGE_KEY);
      embedContainer.innerHTML = '';
      box.classList.remove('has-video');
      return;
    }
    localStorage.setItem(STORAGE_KEY, url);
    renderFromUrl(url, { isRandom: false });
  }

  async function playRandomTrack() {
    const url = await pickRandomMusicUrl();
    if (!url) return;
    input.value = url;
    localStorage.setItem(STORAGE_KEY, url);
    renderFromUrl(url, { isRandom: true });
  }

  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    input.value = saved;
    renderFromUrl(saved, { isRandom: false });
  } else {
    // nothing saved yet on this device — start with a random track from
    // music.txt instead of sitting empty
    playRandomTrack();
  }

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { commit(); input.blur(); }
  });
  input.addEventListener('blur', commit);
  // keep typing/selecting text from triggering the focus-mode or
  // double-click-fullscreen handlers on the box behind it
  input.addEventListener('click', (e) => e.stopPropagation());
  input.addEventListener('dblclick', (e) => e.stopPropagation());

  wireRandomButton(randomBtn, playRandomTrack);

  /* Lets a full-board takeover that brings its own audio — Clean Up's
     clean-up song — hush the class playlist for the duration and hand
     it back afterwards, rather than having two things playing over each
     other. Same shape as vex.js's __vexNowPlaying.

     resume() only un-pauses something that was actually playing when
     pause() was called, so dismissing the mode never starts music in a
     silent room. */
  let pausedByMode = false;
  window.__nowPlaying = {
    pause() {
      if (!player || !player.pauseVideo) return;
      try {
        pausedByMode = player.getPlayerState
          ? player.getPlayerState() === 1   // 1 === YT.PlayerState.PLAYING
          : false;
        if (pausedByMode) player.pauseVideo();
      } catch (e) { /* player not ready — nothing to hush */ }
    },
    resume() {
      if (!player || !player.playVideo || !pausedByMode) return;
      pausedByMode = false;
      try { player.playVideo(); } catch (e) { /* ignore */ }
    }
  };
}

/* ============================================================
   Count-up timer — a stopwatch for timing work blocks, logins,
   and transitions. Start / Stop / Clear, counting minutes and
   seconds (it rolls over to H:MM:SS past an hour).
   ============================================================ */

/* The only bells that start the timer by themselves: the three periods
   Ms. Herrick teaches, which are also the only ones a transition record
   is kept for (see TRANSITION_PERIODS in transitions-record.js). Names
   match bells.json exactly. */
/* ============================================================
   Transition Timer — passcode gate.

   WHAT THIS IS FOR
   Students can reach the agenda board on their own Chromebooks, and
   every copy of the board shares one Firestore row per class period
   (`YYYY-MM-DD_<period>`). A student pressing Stop on their own tab
   therefore files a *stopped* reading over the real one. The
   recorder already refuses to let a never-stopped tab clobber a
   stopped record, but it has no way to tell her Stop from theirs.
   Locking the buttons is what tells them apart.

   WHAT IT IS NOT
   This is a public static site, so this is a lock on a door, not a
   wall. The hash below is checkable by anyone who opens the page
   source, and four digits is only 10,000 guesses — someone who wants
   in can script it in a minute. It stops a student who pokes at the
   buttons, which is the actual problem. Anyone who can reach the
   board can still write to the collection directly through the
   Firebase config, which is also public; closing *that* needs
   Firebase Auth and tightened rules, not a passcode.

   WHAT IS DELIBERATELY NOT GATED
   The bell still auto-starts the timer, and the end-of-period record
   still files itself, on a board nobody has unlocked. Those are what
   keep the table honest when no one touches anything, and gating
   them would mean a locked projector silently recording nothing.
   Only the three click handlers are behind the code.

   CHANGING THE CODE
   The stored value is SHA-256 of TIMER_PASSCODE_SALT + the digits.
   To set a new one, run this in any browser console and paste the
   result over TIMER_PASSCODE_HASH:

     await (async c => [...new Uint8Array(await crypto.subtle.digest(
       'SHA-256', new TextEncoder().encode(
         'agenda-board/transition-timer/v1:' + c)))]
       .map(b => b.toString(16).padStart(2, '0')).join(''))('1234')

   Changing it does not re-lock devices that are already unlocked —
   use the padlock button on the board for that, or clear the site's
   data in that browser.
   ============================================================ */

// bumping the salt invalidates nothing on its own; it just means an old
// hash no longer matches, so change both together
const TIMER_PASSCODE_SALT = 'agenda-board/transition-timer/v1:';
const TIMER_PASSCODE_HASH = 'a3334ec8129d3892bcf6a7c5ec5747c1d0f49d0b202abbf087b86296856c1446';
const TIMER_UNLOCK_KEY = 'agendaBoard.timerUnlocked';

/* Needs crypto.subtle, which browsers only expose in a secure context
   (https, or localhost). The board is served over https and local
   testing runs on localhost, so this resolves everywhere it actually
   runs; anywhere else it fails closed — a gate that opens when the
   check is unavailable is not a gate. */
async function timerPasscodeMatches(code) {
  try {
    if (!window.crypto || !crypto.subtle) return false;
    const bytes = new TextEncoder().encode(TIMER_PASSCODE_SALT + String(code));
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest))
      .map(b => b.toString(16).padStart(2, '0')).join('');
    return hex === TIMER_PASSCODE_HASH;
  } catch (e) {
    return false;
  }
}

// Unlocking is remembered per browser, so the code is typed once on the
// classroom machine and never again. A student's own Chromebook has its
// own storage and stays locked.
function timerIsUnlocked() {
  try { return localStorage.getItem(TIMER_UNLOCK_KEY) === '1'; }
  catch (e) { return false; }   // storage disabled — locked, and stays locked
}
function timerSetUnlocked(on) {
  try {
    if (on) localStorage.setItem(TIMER_UNLOCK_KEY, '1');
    else localStorage.removeItem(TIMER_UNLOCK_KEY);
  } catch (e) { /* storage disabled — this session only */ }
}

const TIMED_PERIODS = new Set(['4th Period', '6th Period', '7th Period']);
// Days the Transition Timer is switched off entirely (hidden, no auto-start,
// no record filed): 2026-11-19, a guest teacher covers 4th period.
const TIMER_OFF_DATES = new Set(['2026-11-19']);

function initCountUpTimer() {
  const box = document.querySelector('.box-timer');
  const displayEl = document.getElementById('timer-display');
  const startBtn = document.getElementById('timer-start');
  const stopBtn = document.getElementById('timer-stop');
  const clearBtn = document.getElementById('timer-clear');
  if (!box || !displayEl || !startBtn || !stopBtn || !clearBtn) return;
  if (TIMER_OFF_DATES.has(getPacificNow().isoDate)) { box.style.display = 'none'; return; }

  let elapsedMs = 0;     // time banked from previous run segments
  let startedAt = null;  // wall-clock ms when the current segment began
  let ticker = null;
  let lastTickSecond = -1; // last whole second we've already played a tick for
  let stoppedMs = null;  // reading on the clock at the most recent deliberate Stop
  let activeBell = null; // the *timed* period this run belongs to (set by checkAutoStart)
  let lastBellKey = null;  // last bell we've already reacted to, timed or not
  let autoStarted = false; // did the bell start this run, or did a person?
  let restoredRun = false; // this run came back from localStorage, not from a Start

  /* ---- Surviving a refresh.

     The board gets reloaded mid-class more often than anyone plans —
     a projector cable, a stuck video, a data file edited during the
     period — and the reading on the clock is a measurement someone is
     about to record, not decoration. So the whole run is written to
     localStorage and picked back up on load: a timer that was going is
     still going, and the seconds the page spent reloading are counted,
     because they passed in the room too.

     The reading is stored as (banked ms, the wall-clock instant the
     current segment started) rather than as a number of seconds, so
     the restored clock is right no matter how long the reload took.

     It's stamped with the Pacific date, so the first board of the
     morning never opens on yesterday's class, and with the bell that
     owned the run, which checkAutoStart uses below to tell "same
     period, just reloaded" from "a different period entirely". ---- */
  const TIMER_STATE_KEY = 'agendaBoard.timer';

  function saveState() {
    try {
      localStorage.setItem(TIMER_STATE_KEY, JSON.stringify({
        v: 1,
        date: getPacificNow().isoDate,
        elapsedMs,
        startedAt,
        stoppedMs,
        bellKey: lastBellKey,
        activeBell,
        autoStarted
      }));
    } catch (e) { /* storage disabled — the timer just won't survive a reload */ }
  }

  function restoreState() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(TIMER_STATE_KEY) || 'null'); }
    catch (e) { return; }
    if (!saved || saved.v !== 1) return;
    if (saved.date !== getPacificNow().isoDate) return;   // a new day starts clean

    elapsedMs = Number(saved.elapsedMs) || 0;
    startedAt = typeof saved.startedAt === 'number' ? saved.startedAt : null;
    stoppedMs = typeof saved.stoppedMs === 'number' ? saved.stoppedMs : null;
    activeBell = saved.activeBell || null;
    autoStarted = !!saved.autoStarted;
    lastBellKey = saved.bellKey || null;
    restoredRun = true;

    // a run that was going when the page went away is still going; the
    // tick sound stays quiet until someone touches the page, the same
    // way it does for a run the bell started
    if (startedAt !== null) runTicker();
    paint();
  }

  /* Hands the current reading to the transition recorder, if one is loaded
     on this page (transitions-record.js defines window.recordTransition;
     every page without Firebase simply has no recorder and this is a
     no-op). Nothing here ever throws into the timer itself — a failed or
     missing network write must not stop the clock on the wall. */
  function report(reason) {
    if (typeof window.recordTransition !== 'function' || !activeBell) return;
    try {
      window.recordTransition({
        reason,                                  // 'stop' | 'period-end'
        date: activeBell.date,
        periodName: activeBell.name,
        schedule: activeBell.schedule,
        bellStart: activeBell.start,
        bellEnd: activeBell.end,
        stopped: stoppedMs !== null,
        // when she stopped it, that's the transition; when she never did,
        // send the raw elapsed so the record exists but is flagged
        seconds: Math.round((stoppedMs === null ? totalMs() : stoppedMs) / 1000)
      });
    } catch (e) { /* recorder unavailable — the timer keeps working */ }
  }

  // measured against Date.now() rather than counting interval fires, so a
  // throttled background tab can't make the timer drift slow
  const totalMs = () => elapsedMs + (startedAt === null ? 0 : Date.now() - startedAt);

  /* ---- ticking sound — synthesized with Web Audio so there's no sound
     file to fetch. A soft tick plays once per elapsed second while the
     timer is running; every 30th second gets a louder, lower tick so
     the room can hear time passing without anyone watching the clock. */
  const getAudioCtx = getBoardAudioCtx; // shared with the bell chimes

  function playTick(loud) {
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = loud ? 1500 : 2700;
      const peak = loud ? 0.4 : 0.1;
      const dur = loud ? 0.11 : 0.035;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch (e) { /* audio unavailable in this browser/context */ }
  }

  function checkTick() {
    if (startedAt === null) return;
    const totalSeconds = Math.floor(totalMs() / 1000);
    if (totalSeconds > lastTickSecond) {
      lastTickSecond = totalSeconds;
      playTick(totalSeconds > 0 && totalSeconds % 30 === 0);
    }
  }

  function format(ms) {
    const total = Math.floor(ms / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const mm = String(m).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function paint() {
    displayEl.textContent = format(totalMs());
    const running = startedAt !== null;
    box.classList.toggle('is-running', running);
    box.classList.toggle('is-banked', !running && stoppedMs !== null);
    startBtn.disabled = running;
    stopBtn.disabled = !running;
    clearBtn.disabled = !running && totalMs() === 0;
    checkTick();
  }

  // starts (or picks back up) the 250ms repaint loop. Separate from
  // start() because a run restored after a reload is already under way:
  // it needs the loop running again, but not a new startedAt.
  function runTicker() {
    clearInterval(ticker);
    // don't replay a tick for the second we're resuming within
    lastTickSecond = Math.floor(totalMs() / 1000);
    ticker = setInterval(paint, 250);
  }

  function start() {
    if (startedAt !== null) return;
    getAudioCtx(); // create/resume from this click — a real user gesture
    startedAt = Date.now();
    runTicker();
    paint();
    saveState();
  }

  function stop(opts = {}) {
    if (startedAt === null) return;
    elapsedMs += Date.now() - startedAt;
    startedAt = null;
    clearInterval(ticker);
    ticker = null;
    // A deliberate Stop is what marks "the class is settled" — that reading
    // is the transition time, so bank it and report it right away rather
    // than waiting for the bell (if the board gets closed mid-period, the
    // record is already safe in Firestore). clear() stops silently, since
    // clearing means she's about to re-time something. Banking happens
    // before paint() so the box picks up its "recorded" state in the same
    // frame the clock stops.
    if (!opts.silent) stoppedMs = elapsedMs;
    paint();
    saveState();
    if (!opts.silent) report('stop');
  }

  function clear() {
    stop({ silent: true });
    elapsedMs = 0;
    stoppedMs = null;
    lastTickSecond = -1;
    paint();
    saveState();
  }

  /* ---- The passcode gate (see TIMER_PASSCODE_HASH above).

     Gating the three listeners, not start()/stop()/clear() themselves:
     the bell calls those functions directly, and a locked board must
     still auto-start and still file its end-of-period record. ---- */
  const controlsEl = document.getElementById('timer-controls');
  const lockEl = document.getElementById('timer-lock');
  const lockOpenBtn = document.getElementById('timer-lock-open');
  const lockInput = document.getElementById('timer-lock-input');
  const relockBtn = document.getElementById('timer-relock');
  // older copies of agenda.html have the buttons but none of the gate
  // markup — those boards keep working unlocked rather than breaking
  const hasGate = !!(controlsEl && lockEl && lockOpenBtn && lockInput && relockBtn);

  function paintLock() {
    if (!hasGate) return;
    const open = timerIsUnlocked();
    controlsEl.hidden = !open;
    lockEl.hidden = open;
    if (open) {
      lockInput.hidden = true;
      lockOpenBtn.hidden = false;
      lockInput.value = '';
    }
  }

  // only the first four digits typed matter, and the check runs as soon
  // as the fourth lands — nobody at a projector wants to find the Enter
  // key to start a stopwatch
  async function tryCode() {
    const code = lockInput.value.replace(/\D/g, '').slice(0, 4);
    if (code.length < 4) return;
    if (await timerPasscodeMatches(code)) {
      timerSetUnlocked(true);
      paintLock();
      return;
    }
    lockInput.classList.add('is-wrong');
    window.setTimeout(() => {
      lockInput.classList.remove('is-wrong');
      lockInput.value = '';
      lockInput.focus();
    }, 420);
  }

  if (hasGate) {
    lockOpenBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      lockOpenBtn.hidden = true;
      lockInput.hidden = false;
      lockInput.value = '';
      lockInput.focus();
    });
    lockInput.addEventListener('input', () => { tryCode(); });
    lockInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); tryCode(); }
      if (e.key === 'Escape') { paintLock(); }
    });
    // the bento underneath is click-to-focus / double-click-to-fullscreen
    [lockEl, lockInput].forEach(el => {
      el.addEventListener('click', (e) => e.stopPropagation());
      el.addEventListener('dblclick', (e) => e.stopPropagation());
    });
    relockBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      timerSetUnlocked(false);
      paintLock();
    });
    paintLock();
  }

  // a locked board ignores the click entirely — the gate is drawn over
  // the buttons, so this is belt-and-braces against a stray dispatch
  const gated = (fn) => (e) => {
    if (hasGate && !timerIsUnlocked()) { if (e) e.stopPropagation(); return; }
    fn();
  };

  startBtn.addEventListener('click', gated(start));
  stopBtn.addEventListener('click', gated(stop));
  clearBtn.addEventListener('click', gated(clear));

  // the buttons sit inside a bento box that also handles click-to-focus and
  // double-click-to-fullscreen — keep those from firing on timer clicks.
  // Touching any of them also hands the timer back to whoever clicked:
  // whatever is on the clock from here on is theirs, so the next bell
  // won't stop it out from under them.
  [startBtn, stopBtn, clearBtn].forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      // a click that the gate refused changed nothing, so it must not
      // hand the run over either — the bell still owns it
      if (hasGate && !timerIsUnlocked()) return;
      autoStarted = false;
      saveState();   // this run is hers now, and a reload has to know that
    });
    btn.addEventListener('dblclick', (e) => e.stopPropagation());
  });

  /* ---- Auto-start at the bell — watches the same bell schedule the
     clock widget uses (loadBells / resolveTodaysSchedule /
     findCurrentAndNext). The instant one of *her* periods becomes
     "current" (the bell for it rings), the timer clears and starts on
     its own, so it's already running class time without anyone
     touching Start.

     Only the three periods she teaches auto-start (TIMED_PERIODS).
     Every other bell — Advisory, 1st through 3rd, both lunches, after
     school, ASES — leaves the timer alone: nothing she'd be timing
     transitions for, and a stopwatch that starts itself at 3pm and
     ticks until 6 is just noise. Start is still there for timing
     anything else by hand, and a hand-started run is never cut short
     by a bell — only a run the bell itself started gets stopped when
     that class ends.

     Only a period *change* triggers any of this — manual Stop/Clear
     during a period are respected until the next bell, so it's still
     usable as a general stopwatch mid-period. Note: since this isn't
     a real click, the browser may block the tick sound's audio
     context until a user interacts with the page once; the visible
     count is unaffected either way, since it's timed off Date.now(). */
  async function checkAutoStart() {
    try {
      const bells = await loadBells();
      const pt = getPacificNow();
      const nowMin = minutesSinceMidnight(pt);
      const scheduleKey = await resolveTodaysSchedule(pt);
      const scheduleData = bells[scheduleKey];
      if (!scheduleData) return;

      const { current } = findCurrentAndNext(scheduleData.periods, nowMin);
      const key = current ? `${pt.isoDate}|${current.start}` : null;

      /* First pass after a reload (see restoreState above) — the first
         moment anything here knows which bell is actually ringing. If
         it's still the bell that owned the restored run, this is the
         same class mid-period: the key comparison below matches, the
         run carries on, and nothing clears it. If the bell has moved
         on, that reading can't be trusted — a timer left running also
         counts however long the board sat closed — so it's dropped
         rather than filed, and this period starts the way it always
         does. A hand-started run owns no bell and is left alone either
         way. */
      if (restoredRun) {
        restoredRun = false;
        if (activeBell && key !== lastBellKey) {
          activeBell = null;
          clear();
        }
      }

      // tracked separately from activeBell: outside her three periods there
      // is no active bell, and comparing against a null activeBell would
      // re-run this whole block every second all afternoon
      if (key === lastBellKey) return;
      lastBellKey = key;

      // A bell just rang. Whatever is on the clock belongs to the period
      // that's ending, so file the final record for it *before* the reset
      // wipes the reading. This is the "record at the end of each class"
      // write — it fires whether or not she ever pressed Stop, so a period
      // she forgot about still leaves a (flagged) row in the table.
      if (activeBell) report('period-end');
      activeBell = null;

      if (current && TIMED_PERIODS.has(current.name)) {
        activeBell = {
          key,
          name: current.name,
          date: pt.isoDate,
          start: current.start,
          end: current.end,
          schedule: scheduleKey
        };
        clear();
        start();
        autoStarted = true;
      } else if (autoStarted) {
        // her class just ended — the reading is already filed above, so
        // stop counting but leave it on the display. A run someone started
        // by hand isn't touched.
        stop({ silent: true });
        autoStarted = false;
      }
      // the bell this run belongs to is part of what a reload restores
      saveState();
    } catch (e) { /* bell data unavailable — leave timer manual-only */ }
  }

  restoreState();
  checkAutoStart();
  setInterval(checkAutoStart, 1000);

  paint();
}

/* ============================================================
   Game Mode — a toggle button in the top hover-bar that swaps
   Agenda/Content Standard/Connections/SMART Goal for one big
   celebratory countdown to the next bell, plus screen-wide falling
   confetti. Toggled off again the same way.
   ============================================================ */

const CONFETTI_COLORS = ['#ff5e5e', '#ffb347', '#ffe066', '#6ee7b7', '#38bdf8', '#a78bfa', '#f472b6'];
const CONFETTI_COUNT = 90;
const CONFETTI_MIN_SIZE = 6;   // px, smallest confetti piece (falls fastest)
const CONFETTI_MAX_SIZE = 22;  // px, largest confetti piece (falls slowest)
const CONFETTI_MIN_FALL = 2.6; // s, fall duration for the smallest pieces
const CONFETTI_MAX_FALL = 8;   // s, fall duration for the largest pieces
const CONFETTI_MIN_DRIFT = 18; // px, narrowest side-to-side sway
const CONFETTI_MAX_DRIFT = 55; // px, widest side-to-side sway

function spawnConfetti(layer) {
  layer.innerHTML = '';
  for (let i = 0; i < CONFETTI_COUNT; i++) {
    const piece = document.createElement('span');
    piece.className = 'confetti-piece';
    const inner = document.createElement('span');
    inner.className = 'confetti-piece-inner';
    piece.appendChild(inner);

    const left = Math.random() * 100;
    // size drives everything else: bigger piece -> slower fall (inverse
    // relationship), so pick the size first and derive fall duration from it
    const sizeT = Math.random(); // 0 = smallest, 1 = largest
    const size = CONFETTI_MIN_SIZE + sizeT * (CONFETTI_MAX_SIZE - CONFETTI_MIN_SIZE);
    const fallDuration = CONFETTI_MIN_FALL + sizeT * (CONFETTI_MAX_FALL - CONFETTI_MIN_FALL);
    const spinDuration = 0.8 + Math.random() * 1.4;
    const delay = Math.random() * 6;
    const drift = CONFETTI_MIN_DRIFT + Math.random() * (CONFETTI_MAX_DRIFT - CONFETTI_MIN_DRIFT);
    const color = CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)];

    piece.style.left = `${left}vw`;
    piece.style.width = `${size}px`;
    piece.style.height = `${size * 1.6}px`;
    piece.style.setProperty('--drift', `${drift}px`);
    piece.style.animationDuration = `${fallDuration}s`;
    piece.style.animationDelay = `${delay}s`;

    inner.style.background = color;
    inner.style.borderRadius = Math.random() < 0.5 ? '50%' : '2px';
    inner.style.animationDuration = `${spinDuration}s`;
    inner.style.animationDelay = `${delay}s`;

    layer.appendChild(piece);
  }
}

function initGameMode() {
  const boardGrid = document.getElementById('board-grid');
  const toggleBtn = document.getElementById('gamemode-toggle-btn');
  const countdownEl = document.getElementById('gamemode-countdown');
  const confettiLayer = document.getElementById('confetti-layer');
  const minutesInput = document.getElementById('gametime-minutes-input');
  const gameTimeBtn = document.getElementById('gametime-toggle-btn');
  const gameTimeLabel = document.getElementById('gametime-label');
  if (!boardGrid || !toggleBtn || !countdownEl || !confettiLayer) return;

  let active = false;
  let tickHandle = null;
  // set when a run has a fixed length (the Game Time button); null means
  // the old behaviour, counting down to the end of the period
  let endsAtMs = null;
  /* When a run is tied to something that is not a bell — the VEX club's
     Monday break, which the school day has no bell for — the caller
     passes the instant it ends and the number counts to that instead.
     Without it the display falls back to the next bell, which on a
     Monday afternoon is Study Hall at 4:00: a quarter-hour break that
     said an hour was left. */
  let countdownToMs = null;
  // assigned by the Game Time blocks below, so turnOff() can put the
  // button's label back however the mode was switched off, and the
  // midnight rollover can clear the box
  let refreshGameTimeLabel = () => {};
  let refreshGameTimeInput = () => {};

  async function tick() {
    /* The number on screen is always the time left until the next bell,
       however the run started — that's the one countdown the class can
       check against the clock on the wall without doing arithmetic.

       A run started from the Game Time button still lasts exactly as
       long as that class earned: endsAtMs is its own clock and it stops
       the run at zero, it just isn't what gets displayed. */
    if (endsAtMs !== null && endsAtMs - Date.now() <= 0) { turnOff(); return; }

    if (countdownToMs !== null) {
      countdownEl.textContent = fmtCountdown(Math.max(0, countdownToMs - Date.now()) / 60000);
      return;
    }

    const pt = getPacificNow();
    const scheduleKey = await resolveTodaysSchedule(pt);
    const bells = await loadBells();
    const scheduleData = bells[scheduleKey];
    if (!scheduleData) { countdownEl.textContent = '00:00'; return; }

    const nowMin = minutesSinceMidnight(pt);
    const { current, next } = findCurrentAndNext(scheduleData.periods, nowMin);

    // in a period the next bell ends it; between periods (or before the
    // first one) the next bell is the one that starts the next period
    if (current) {
      countdownEl.textContent = fmtCountdown(hhmmToMinutes(current.end) - nowMin);
    } else if (next) {
      countdownEl.textContent = fmtCountdown(hhmmToMinutes(next.start) - nowMin);
    } else {
      countdownEl.textContent = '00:00';
    }
  }

  function turnOn(opts = {}) {
    endsAtMs = typeof opts.durationMinutes === 'number'
      ? Date.now() + opts.durationMinutes * 60000
      : null;
    countdownToMs = typeof opts.countdownToMs === 'number' ? opts.countdownToMs : null;
    // Stow Chromebooks, Clean Up and Theater Mode are their own
    // full-board takeovers — never show more than one at once.
    if (window.__stowMode && window.__stowMode.isActive()) window.__stowMode.turnOff();
    if (window.__cleanupMode && window.__cleanupMode.isActive()) window.__cleanupMode.turnOff();
    if (window.__theaterMode && window.__theaterMode.isActive()) window.__theaterMode.turnOff();
    // announce the takeover and hush whatever was playing — the same
    // courtesy the bell gets, with its own chime so the two never get
    // mistaken for each other
    if (!active) soundBoardChime('mode');
    active = true;
    boardGrid.classList.add('game-mode-active');
    toggleBtn.classList.add('is-active');
    spawnConfetti(confettiLayer);
    tick();
    tickHandle = setInterval(tick, 1000);
    // Working/Deliver/SMART Goal just changed size (moved into the
    // left column) — re-fit their text to the new box dimensions.
    requestAnimationFrame(() => requestAnimationFrame(fitAllBoxes));
  }

  function turnOff() {
    active = false;
    endsAtMs = null;
    countdownToMs = null;
    boardGrid.classList.remove('game-mode-active');
    toggleBtn.classList.remove('is-active');
    confettiLayer.innerHTML = '';
    if (tickHandle) { clearInterval(tickHandle); tickHandle = null; }
    refreshGameTimeLabel();
    requestAnimationFrame(() => requestAnimationFrame(fitAllBoxes));
  }

  toggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (active) turnOff(); else turnOn();
  });

  /* ---- Game Time — a number Ms. Herrick types, and nothing else.

     There used to be two automatic paths into this and both are gone.
     One was a Friday auto-start that watched the countdown and switched
     Game Mode on by itself once the minutes left hit a threshold. The
     other was the earned calculation behind the button: 20 minutes minus
     that grade's average transition for the week, read from Firestore
     (window.transitionsEarnedGameMinutes, since deleted along with its
     half of transitions-record.js).

     Both are removed on purpose. Game time is now exactly the number in
     the hover-bar box: nothing derives it, nothing adjusts it, and
     nothing starts Game Mode without the button being pressed. The
     transition records themselves are untouched — the Transition Timer
     still writes them and transitions.html still reports on them. They
     just no longer decide anybody's game time.

     The number is stamped with today's date, so it is 0 again the next
     day (see the Game Time store above). ---- */

  if (minutesInput) {
    function paintInput() {
      const mins = currentGameTimeMinutes();
      // blank rather than "0", so the placeholder shows and the box reads
      // as empty-until-set instead of as a number somebody chose
      minutesInput.value = mins > 0 ? String(mins) : '';
      minutesInput.classList.toggle('is-armed', mins > 0);
    }

    minutesInput.addEventListener('click', (e) => e.stopPropagation());
    minutesInput.addEventListener('dblclick', (e) => e.stopPropagation());
    minutesInput.addEventListener('change', () => {
      const raw = minutesInput.value.trim();
      const num = raw === '' ? 0 : Number(raw);
      // reject junk by putting the stored number back, rather than
      // silently banking a NaN
      if (!Number.isFinite(num) || num < 0) { paintInput(); return; }
      setGameTimeMinutes(num);
      paintInput();
      refreshGameTimeLabel();
    });

    paintInput();
    refreshGameTimeInput = paintInput;
  }

  /* ---- Game Time button — starts Game Mode for the minutes in the box.

     Runs against its own clock and stops itself at zero rather than
     running to the bell; pressing it again stops it early. The label
     carries the number so the class can see what they have before it
     starts. No network and no waiting: the answer is already on the
     device. ---- */

  if (gameTimeBtn && gameTimeLabel) {
    let flashTimer = null;

    function updateLabel() {
      if (active && endsAtMs !== null) { gameTimeLabel.textContent = 'Stop Game Time'; return; }
      const mins = currentGameTimeMinutes();
      gameTimeLabel.textContent = mins > 0 ? `Game Time \u00b7 ${mins}m` : 'Game Time';
      gameTimeBtn.classList.toggle('is-armed', mins > 0);
    }
    refreshGameTimeLabel = updateLabel;

    // say why nothing happened, then go back to the normal label
    function flash(text) {
      gameTimeLabel.textContent = text;
      clearTimeout(flashTimer);
      flashTimer = setTimeout(updateLabel, 4000);
    }

    gameTimeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      clearTimeout(flashTimer);

      if (active && endsAtMs !== null) { turnOff(); return; }   // turnOff relabels

      const mins = currentGameTimeMinutes();
      if (mins <= 0) { flash('None set'); return; }

      turnOn({ durationMinutes: mins });
      gameTimeLabel.textContent = 'Stop Game Time';
    });

    gameTimeBtn.addEventListener('dblclick', (e) => e.stopPropagation());
    updateLabel();

    /* The only thing on a timer here is the midnight rollover. A board left
       running overnight still has yesterday's number in the box; this is what
       notices the date has moved and puts the box and the label back to zero.
       It never sets game time — it can only clear it. */
    setInterval(() => { refreshGameTimeInput(); updateLabel(); }, 30000);
  }

  // lets other scripts on the page (e.g. vex.js's "auto Game Mode during
  // Break" logic) trigger Game Mode without re-implementing turnOn/turnOff
  window.__gameMode = { turnOn, turnOff, isActive: () => active };
}

/* ============================================================
   Stow Chromebooks Mode — 7th Period only, Monday through Thursday. Always
   auto-starts the moment STOW_AUTO_MINUTES remain in 7th Period
   (no input to configure — this one's fixed, unlike Game Mode's
   auto-trigger). Draws numbers 1-36 with no repeats over 5 minutes
   via a little claw-machine animation: whoever's number comes up
   puts their Chromebook away. The draw is shorter than the window,
   so there is slack at the end rather than a scramble at the bell.
   Same full-board-takeover shape as Game Mode, but sparkles
   instead of confetti — and turning one mode on turns the other
   off, so they never show at the same time.
   ============================================================ */

const STOW_PERIOD_NAME = '7th Period';
const STOW_AUTO_MINUTES = 7;        // fixed — always starts w/ 7 min left
const STOW_NUMBER_COUNT = 36;
const STOW_TOTAL_MS = 5 * 60 * 1000; // get through all 36 numbers in 5 min
const STOW_DROP_MS = 900;
const STOW_GRAB_MS = 280;
const STOW_LIFT_MS = 900;
const STOW_PIT_BALL_COUNT = 10;

// flat colors cycled for the "already pulled" jar chips — deliberately flat
// (no gradient) per the ball-pit/claw balls, which are rendered as glassy
// gradients so the jar chips read as a visually distinct, simpler token
const STOW_JAR_COLORS = ['#fbbf24', '#38bdf8', '#a78bfa', '#4ade80', '#fb7185', '#f97316'];

const SPARKLE_COUNT = 70;
const SPARKLE_MIN_SIZE = 5;
const SPARKLE_MAX_SIZE = 16;
const SPARKLE_MIN_FALL = 3;
const SPARKLE_MAX_FALL = 9;
const SPARKLE_MIN_DRIFT = 14;
const SPARKLE_MAX_DRIFT = 46;

function spawnSparkles(layer) {
  layer.innerHTML = '';
  for (let i = 0; i < SPARKLE_COUNT; i++) {
    const piece = document.createElement('span');
    piece.className = 'sparkle-piece';
    const inner = document.createElement('span');
    inner.className = 'sparkle-piece-inner';
    piece.appendChild(inner);

    const left = Math.random() * 100;
    const sizeT = Math.random();
    const size = SPARKLE_MIN_SIZE + sizeT * (SPARKLE_MAX_SIZE - SPARKLE_MIN_SIZE);
    const fallDuration = SPARKLE_MIN_FALL + sizeT * (SPARKLE_MAX_FALL - SPARKLE_MIN_FALL);
    const twinkleDuration = 0.9 + Math.random() * 1.6;
    const delay = Math.random() * 6;
    const drift = SPARKLE_MIN_DRIFT + Math.random() * (SPARKLE_MAX_DRIFT - SPARKLE_MIN_DRIFT);

    piece.style.left = `${left}vw`;
    piece.style.width = `${size}px`;
    piece.style.height = `${size}px`;
    piece.style.setProperty('--drift', `${drift}px`);
    piece.style.animationDuration = `${fallDuration}s`;
    piece.style.animationDelay = `${delay}s`;

    inner.style.animationDuration = `${twinkleDuration}s`;
    inner.style.animationDelay = `${delay}s`;

    layer.appendChild(piece);
  }
}

// Fisher-Yates — returns [1..count] in random order, no repeats.
function shuffledNumbers(count) {
  const arr = Array.from({ length: count }, (_, i) => i + 1);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Reads each number aloud via the browser's built-in speech synthesis
// (no external service, no setup) — silently does nothing if the
// browser doesn't support it or a voice isn't available yet.
function speakStowNumber(n) {
  try {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel(); // don't let calls stack up/overlap
    const utter = new SpeechSynthesisUtterance(`Number ${n}`);
    utter.rate = 0.95;
    window.speechSynthesis.speak(utter);
  } catch (e) { /* speech synthesis unavailable — silently skip */ }
}

function initStowMode() {
  const boardGrid = document.getElementById('board-grid');
  const toggleBtn = document.getElementById('stow-toggle-btn');
  const sparkleLayer = document.getElementById('sparkle-layer');
  const clawArm = document.getElementById('stow-claw-arm');
  const numberEl = document.getElementById('stow-number');
  const countdownEl = document.getElementById('stow-countdown');
  const messageEl = document.getElementById('stow-message');
  const calledListEl = document.getElementById('stow-called-list');
  const pitEl = document.getElementById('stow-ball-pit');
  const jarEl = document.getElementById('stow-jar');
  if (!boardGrid || !toggleBtn || !sparkleLayer || !clawArm || !numberEl || !countdownEl) return;

  // decorative resting balls in the claw-machine pit — placed once,
  // never move or mean anything, just set the scene
  if (pitEl && !pitEl.dataset.seeded) {
    pitEl.dataset.seeded = 'true';
    for (let i = 0; i < STOW_PIT_BALL_COUNT; i++) {
      const ball = document.createElement('span');
      ball.className = 'pit-ball';
      ball.style.left = `${8 + Math.random() * 78}%`;
      ball.style.bottom = `${Math.random() * 55}%`;
      pitEl.appendChild(ball);
    }
  }

  let active = false;
  let sequenceTimeout = null;
  let countdownHandle = null;
  let queue = [];
  let queueIndex = 0;
  let sequenceEndsAt = 0;
  let sequenceComplete = false;

  function resetClaw() {
    clawArm.classList.remove('is-dropping', 'is-grabbing', 'is-lifting');
  }

  function tickCountdown() {
    const msLeft = Math.max(0, sequenceEndsAt - Date.now());
    countdownEl.textContent = fmtCountdown(msLeft / 60000);
    if (msLeft <= 0 && countdownHandle) { clearInterval(countdownHandle); countdownHandle = null; }
  }

  function finishSequence() {
    sequenceComplete = true;
    if (messageEl) messageEl.textContent = 'Chromebooks all stowed — thank you!';
  }

  function scheduleNext() {
    if (!active) return;
    if (queueIndex >= STOW_NUMBER_COUNT) { finishSequence(); return; }
    // pace remaining draws evenly across whatever time is actually left,
    // rather than a fixed gap, so the sequence still lands on time even
    // if a tab was backgrounded and timers got throttled/delayed
    const remainingNumbers = STOW_NUMBER_COUNT - queueIndex;
    const remainingMs = Math.max(0, sequenceEndsAt - Date.now());
    const gap = remainingMs / remainingNumbers;
    sequenceTimeout = setTimeout(pullNextBall, gap);
  }

  function pullNextBall() {
    if (!active) return;
    if (queueIndex >= queue.length) { finishSequence(); return; }
    const number = queue[queueIndex];
    queueIndex++;

    resetClaw();
    requestAnimationFrame(() => clawArm.classList.add('is-dropping'));

    sequenceTimeout = setTimeout(() => {
      clawArm.classList.add('is-grabbing');

      sequenceTimeout = setTimeout(() => {
        clawArm.classList.remove('is-dropping');
        clawArm.classList.add('is-lifting');

        numberEl.textContent = String(number);
        numberEl.classList.remove('is-revealing');
        void numberEl.offsetWidth; // restart the reveal animation
        numberEl.classList.add('is-revealing');
        speakStowNumber(number);

        if (calledListEl) {
          const chip = document.createElement('span');
          chip.className = 'stow-called-chip';
          chip.textContent = number;
          calledListEl.appendChild(chip);
        }
        if (jarEl) {
          // drop a flat, numbered circle into the jar behind the big
          // number — the accumulating pile of everyone who's already
          // been called
          const jarBall = document.createElement('span');
          jarBall.className = 'stow-jar-ball';
          jarBall.textContent = number;
          jarBall.style.setProperty(
            '--jar-ball-color',
            STOW_JAR_COLORS[(number - 1) % STOW_JAR_COLORS.length]
          );
          jarEl.appendChild(jarBall);
        }
        if (messageEl) {
          messageEl.textContent = `Number ${number} — put your Chromebook away!`;
        }

        sequenceTimeout = setTimeout(() => {
          resetClaw();
          scheduleNext();
        }, STOW_LIFT_MS);
      }, STOW_GRAB_MS);
    }, STOW_DROP_MS);
  }

  function turnOn() {
    if (active) return;
    // Game Mode, Clean Up and Theater Mode are their own full-board
    // takeovers — never show more than one at once.
    if (window.__gameMode && window.__gameMode.isActive()) window.__gameMode.turnOff();
    if (window.__cleanupMode && window.__cleanupMode.isActive()) window.__cleanupMode.turnOff();
    if (window.__theaterMode && window.__theaterMode.isActive()) window.__theaterMode.turnOff();

    // same announcement as Game Mode, and doubly worth the quiet here:
    // the numbers that follow are called out loud by speechSynthesis
    soundBoardChime('mode');

    active = true;
    boardGrid.classList.add('stow-mode-active');
    toggleBtn.classList.add('is-active');
    spawnSparkles(sparkleLayer);

    queue = shuffledNumbers(STOW_NUMBER_COUNT);
    queueIndex = 0;
    sequenceComplete = false;
    sequenceEndsAt = Date.now() + STOW_TOTAL_MS;
    numberEl.textContent = '?';
    numberEl.classList.remove('is-revealing');
    if (calledListEl) calledListEl.innerHTML = '';
    if (jarEl) jarEl.innerHTML = '';
    if (messageEl) messageEl.textContent = 'Here we go — watch for your number!';

    tickCountdown();
    countdownHandle = setInterval(tickCountdown, 1000);
    pullNextBall();

    requestAnimationFrame(() => requestAnimationFrame(fitAllBoxes));
  }

  function turnOff() {
    if (!active) return;
    active = false;
    boardGrid.classList.remove('stow-mode-active');
    toggleBtn.classList.remove('is-active');
    sparkleLayer.innerHTML = '';
    resetClaw();
    if (sequenceTimeout) { clearTimeout(sequenceTimeout); sequenceTimeout = null; }
    if (countdownHandle) { clearInterval(countdownHandle); countdownHandle = null; }
    try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    requestAnimationFrame(() => requestAnimationFrame(fitAllBoxes));
  }

  toggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (active) turnOff(); else turnOn();
  });

  // lets Game Mode's turnOn() switch this back off, same pattern as
  // window.__gameMode above
  window.__stowMode = {
    turnOn,
    turnOff,
    isActive: () => active,
    isComplete: () => sequenceComplete
  };

  /* ---- Auto-trigger — 7th Period only, Monday through Thursday,
     fires once the live countdown hits STOW_AUTO_MINUTES. This is the
     only mode left that starts itself: Game Mode's auto-trigger is
     gone, and STOW_AUTO_MINUTES is a fixed default rather than
     something Ms. Herrick sets per device, so it just works without
     setup.

     Not on Fridays: 7th Period ends the week on game time (see the
     Game Time box), and a claw machine calling numbers over the top of
     it would cut that short. The Stow Chromebooks button still works
     by hand any day, Fridays included. ---- */

  let firedForPeriodKey = null;

  async function autoCheck() {
    if (active) return;
    const pt = getPacificNow();
    if (pt.weekdayName === 'Friday') return;
    const scheduleKey = await resolveTodaysSchedule(pt);
    const bells = await loadBells();
    const scheduleData = bells[scheduleKey];
    if (!scheduleData) return;

    const nowMin = minutesSinceMidnight(pt);
    const { current } = findCurrentAndNext(scheduleData.periods, nowMin);
    if (!current || current.name !== STOW_PERIOD_NAME) return;

    const remaining = hhmmToMinutes(current.end) - nowMin;
    const periodKey = `${pt.isoDate}|${current.name}`;
    if (remaining <= STOW_AUTO_MINUTES && firedForPeriodKey !== periodKey) {
      firedForPeriodKey = periodKey;
      turnOn();
    }
  }

  autoCheck();
  setInterval(autoCheck, 1000);
}

/* ============================================================
   Clean Up Mode — hand-only, any period. This is the room itself:
   chairs, floor, tables, bins. It plays the clean-up song on a loop
   and puts "what a clean room looks like" on the board next to it,
   so the class has both a soundtrack and a checklist to work from.

   Deliberately separate from Stow Chromebooks above. Stowing is its
   own job with its own claw machine and its own auto-trigger, and
   putting Chromebooks away is explicitly NOT on this checklist —
   the note at the bottom of the bento says so, because the two used
   to be one mode and the habit of stacking Chromebooks the moment
   music starts is the thing worth unlearning. Either mode can run
   without the other, and (like every other takeover here) turning
   one on turns the others off.

   No auto-trigger: it starts when the Clean Up button is pressed and
   at no other time. Stow Chromebooks still fires on its own at
   STOW_AUTO_MINUTES, and a second mode auto-firing in the same
   stretch of 7th Period would just fight it for the board. If this
   ever needs to auto-start, model it on Stow Chromebooks' autoCheck.
   ============================================================ */

// Shared with the VEX board's clean-up overlay (VEX_PACKUP_SONG_URL in
// vex.js) — same song, same job, two different boards.
const CLEANUP_SONG_URL = 'https://www.youtube.com/watch?v=Ds6IwEKRLUU';
const CLEANUP_VOLUME = 100; // max — it has to carry over a room that's cleaning

// The chime's pauseAllMedia() sweep reaches players by postMessage, which
// lands a tick or two later. Starting the song straight away would race
// that sweep and get paused by it, so let the chime have the quiet it
// asked for and come in just behind it.
const CLEANUP_SONG_START_DELAY_MS = 600;

function initCleanupMode() {
  const boardGrid = document.getElementById('board-grid');
  const toggleBtn = document.getElementById('cleanup-toggle-btn');
  const embedEl = document.getElementById('cleanup-embed');
  if (!boardGrid || !toggleBtn || !embedEl) return;

  let active = false;
  let player = null;
  let building = false;
  let startTimeout = null;

  async function ensurePlayer() {
    if (player || building) return;
    building = true;

    const { videoId } = parseYouTubeUrl(CLEANUP_SONG_URL);
    if (!videoId) { building = false; return; }

    embedEl.innerHTML = '<div id="cleanup-player"></div>';
    const YT = await loadYouTubeIframeApi();

    player = new YT.Player('cleanup-player', {
      width: '100%',
      height: '100%',
      videoId,
      // loop on a single video only works if that video is also named as
      // a one-item playlist — otherwise YouTube ignores loop entirely
      playerVars: { autoplay: 1, rel: 0, mute: 1, loop: 1, playlist: videoId },
      events: {
        onReady: (e) => {
          e.target.setVolume(CLEANUP_VOLUME);
          e.target.unMute();
          // dismissed again before the API finished loading — don't
          // start singing into a board that has moved on
          if (active) e.target.playVideo();
        }
      }
    });
    building = false;
  }

  function startSong() {
    if (!player) { ensurePlayer(); return; }
    try {
      player.seekTo(0);
      player.playVideo();
    } catch (e) { /* player not ready — onReady will start it */ }
  }

  function turnOn() {
    if (active) return;
    // Game Mode, Stow Chromebooks and Theater Mode are their own
    // full-board takeovers — never show more than one at once.
    if (window.__gameMode && window.__gameMode.isActive()) window.__gameMode.turnOff();
    if (window.__stowMode && window.__stowMode.isActive()) window.__stowMode.turnOff();
    if (window.__theaterMode && window.__theaterMode.isActive()) window.__theaterMode.turnOff();

    // hush the class playlist before the chime, so it's still reading as
    // "playing" and resume() can hand it back on dismissal
    if (window.__nowPlaying) window.__nowPlaying.pause();

    // same announcement as the other takeovers
    soundBoardChime('mode');

    active = true;
    boardGrid.classList.add('cleanup-mode-active');
    toggleBtn.classList.add('is-active');

    if (startTimeout) clearTimeout(startTimeout);
    startTimeout = setTimeout(() => {
      startTimeout = null;
      if (active) startSong();
    }, CLEANUP_SONG_START_DELAY_MS);

    requestAnimationFrame(() => requestAnimationFrame(fitAllBoxes));
  }

  function turnOff() {
    if (!active) return;
    active = false;
    boardGrid.classList.remove('cleanup-mode-active');
    toggleBtn.classList.remove('is-active');

    if (startTimeout) { clearTimeout(startTimeout); startTimeout = null; }
    // kept alive rather than destroyed: the song is always the same one,
    // so a second clean-up just seeks back to the top of a warm player
    if (player && player.pauseVideo) {
      try { player.pauseVideo(); } catch (e) { /* ignore */ }
    }
    if (window.__nowPlaying) window.__nowPlaying.resume();

    requestAnimationFrame(() => requestAnimationFrame(fitAllBoxes));
  }

  toggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (active) turnOff(); else turnOn();
  });

  // lets the other modes' turnOn() switch this back off, same pattern as
  // window.__gameMode / window.__stowMode above
  window.__cleanupMode = { turnOn, turnOff, isActive: () => active };
}

/* ============================================================
   Theater Mode — manual only. It turns on when the Theater button
   in the hover-bar is pressed, in any period, and never starts on
   its own: unlike Game Mode and Stow Chromebooks there is no bell-driven
   auto-trigger here at all. Same full-board-takeover shape as
   Game Mode and Stow Chromebooks, but instead of a countdown/animation
   panel, the entire right-hand panel is one huge YouTube player
   showing a random pick from theater.txt (a separate list from
   music.txt's background-music links). Turning this mode on turns
   the other two off, and vice versa, so only one ever shows at once.
   The player is pinned to the best quality YouTube reports as
   available, and re-pinned if adaptive streaming drops it back down.
   ============================================================ */

// Best-to-worst, matching YouTube's own quality level strings. Anything
// the API reports that isn't in this list sorts last.
const THEATER_QUALITY_ORDER = [
  'highres', 'hd2880', 'hd2160', 'hd1440', 'hd1080',
  'hd720', 'large', 'medium', 'small', 'tiny'
];

// YouTube picks quality adaptively and will quietly step a video down
// mid-playback (and setPlaybackQuality is only ever treated as a
// suggestion). So instead of setting it once, we ask what's actually
// available and re-assert the top of that list a handful of times —
// on ready, on first play, and whenever YouTube reports it changed.
// The attempt cap keeps a stubborn video from ping-ponging forever.
function makeBestQualityPinner(maxAttempts = 8) {
  let attempts = 0;
  return function pinBestQuality(target) {
    if (!target || attempts >= maxAttempts) return;
    let levels = [];
    try {
      levels = target.getAvailableQualityLevels
        ? target.getAvailableQualityLevels()
        : [];
    } catch (e) { return; }
    // Empty until playback actually starts — don't burn an attempt on it.
    if (!levels.length) return;

    const best = levels
      .slice()
      .sort((a, b) => {
        const ai = THEATER_QUALITY_ORDER.indexOf(a);
        const bi = THEATER_QUALITY_ORDER.indexOf(b);
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
      })[0];
    if (!best) return;

    let currentQ = null;
    try {
      currentQ = target.getPlaybackQuality ? target.getPlaybackQuality() : null;
    } catch (e) { /* ignore */ }
    if (currentQ === best) return; // already there, nothing to do

    attempts += 1;
    try { target.setPlaybackQuality(best); } catch (e) { /* ignore */ }
  };
}

function initTheaterMode() {
  const boardGrid = document.getElementById('board-grid');
  const toggleBtn = document.getElementById('theater-toggle-btn');
  const embedContainer = document.getElementById('theater-embed');
  const messageEl = document.getElementById('theater-message');
  if (!boardGrid || !toggleBtn || !embedContainer) return;

  let active = false;
  let player = null;

  async function renderRandomVideo() {
    if (messageEl) messageEl.textContent = '';
    embedContainer.innerHTML = '';

    const url = await pickRandomTheaterUrl();
    if (!url) {
      if (messageEl) messageEl.textContent = 'Add video links to theater.txt to use Theater Mode.';
      return;
    }

    const { videoId, listId } = parseYouTubeUrl(url);
    if (!videoId && !listId) {
      if (messageEl) messageEl.textContent = 'Add video links to theater.txt to use Theater Mode.';
      return;
    }

    embedContainer.innerHTML = '<div id="theater-player"></div>';

    const YT = await loadYouTubeIframeApi();
    if (player && player.destroy) {
      try { player.destroy(); } catch (e) { /* ignore */ }
    }

    // Same muted-autoplay-then-unmute dance as Now Playing's random
    // picks (see initNowPlaying) — muted autoplay is allowed without a
    // click, then we unmute once the player reports ready.
    // vq is only a hint (YouTube may ignore it outright), so the real
    // work happens in pinBestQuality below — this just nudges the
    // initial stream request upward before playback begins.
    const playerVars = { autoplay: 1, rel: 0, mute: 1, vq: 'hd1080' };
    if (listId) {
      playerVars.listType = 'playlist';
      playerVars.list = listId;
    }

    // reuses the same >1hr random-start logic Now Playing uses for its
    // random music.txt picks, so a long video doesn't always open on
    // the same opening stretch
    const onRandomStart = makeRandomStartHandler(YT, () => { /* no input field to sync here */ });
    const pinBestQuality = makeBestQualityPinner();

    player = new YT.Player('theater-player', {
      width: '100%',
      height: '100%',
      ...(videoId ? { videoId } : {}),
      playerVars,
      events: {
        onReady: (e) => {
          e.target.setVolume(NOWPLAYING_START_VOLUME);
          e.target.unMute();
          pinBestQuality(e.target);
        },
        onStateChange: (e) => {
          onRandomStart(e);
          // Quality levels aren't reported until playback is underway,
          // so this is the first call that usually has anything to act on.
          if (e.data === YT.PlayerState.PLAYING) pinBestQuality(e.target);
        },
        // Fires when YouTube's adaptive streaming moves the video — our
        // cue to put it back up top.
        onPlaybackQualityChange: (e) => pinBestQuality(e.target)
      }
    });
  }

  function turnOn() {
    if (active) return;
    // Game Mode, Stow Chromebooks and Clean Up are their own full-board
    // takeovers — never show more than one at once.
    if (window.__gameMode && window.__gameMode.isActive()) window.__gameMode.turnOff();
    if (window.__stowMode && window.__stowMode.isActive()) window.__stowMode.turnOff();
    if (window.__cleanupMode && window.__cleanupMode.isActive()) window.__cleanupMode.turnOff();

    active = true;
    boardGrid.classList.add('theater-mode-active');
    toggleBtn.classList.add('is-active');
    renderRandomVideo();

    requestAnimationFrame(() => requestAnimationFrame(fitAllBoxes));
  }

  function turnOff() {
    if (!active) return;
    active = false;
    boardGrid.classList.remove('theater-mode-active');
    toggleBtn.classList.remove('is-active');
    if (player && player.destroy) {
      try { player.destroy(); } catch (e) { /* ignore */ }
    }
    player = null;
    embedContainer.innerHTML = '';
    if (messageEl) messageEl.textContent = '';
    requestAnimationFrame(() => requestAnimationFrame(fitAllBoxes));
  }

  toggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (active) turnOff(); else turnOn();
  });

  // lets the other modes' turnOn() switch this back off,
  // same pattern as window.__gameMode / window.__stowMode above
  window.__theaterMode = { turnOn, turnOff, isActive: () => active };

  /* ---- No auto-trigger. Theater Mode is deliberately hand-only: it
     starts when the Theater button is pressed and at no other time.
     Unlike Game Mode and Stow Chromebooks, nothing here watches the bell
     schedule, so there is no path by which a period ending, a date
     rolling over, or a board left running overnight can turn it on by
     itself. If Theater ever needs to auto-start again, model it on
     Stow Chromebooks' autoCheck rather than reviving this comment. ---- */
}

/* ============================================================
   Month calendar bento — sits in the half of the old clock slot
   the clock gave up. Shows the current (Pacific) month with today
   highlighted. Re-renders once a minute so a board left running
   overnight rolls over to the new day on its own.
   ============================================================ */

const CAL_DOW_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function initMiniCalendar() {
  const gridEl = document.getElementById('cal-mini-grid');
  const titleEl = document.getElementById('cal-mini-title');
  if (!gridEl || !titleEl) return;

  let lastRendered = null;
  // Days with a plan (data/<date>.json, via the same list the index's calendar
  // uses) get a shade, so the month shows which days there's class (2026-11-05).
  let classDays = new Set();
  loadDates().then((dates) => { classDays = new Set(dates); lastRendered = null; render(); }).catch(() => {});

  function render() {
    const pt = getPacificNow();
    if (pt.isoDate === lastRendered) return;
    lastRendered = pt.isoDate;

    const [year, month, day] = pt.isoDate.split('-').map(Number);
    const monthIdx = month - 1;

    titleEl.textContent = `${MONTHS_FULL[monthIdx]} ${year}`;

    const firstWeekday = new Date(Date.UTC(year, monthIdx, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();

    const cells = CAL_DOW_LETTERS.map(
      letter => `<span class="cal-mini-dow">${letter}</span>`
    );
    for (let i = 0; i < firstWeekday; i++) {
      cells.push('<span class="cal-mini-blank"></span>');
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const weekday = (firstWeekday + d - 1) % 7;
      const classes = ['cal-mini-day'];
      if (weekday === 0 || weekday === 6) classes.push('is-weekend');
      if (d === day) classes.push('is-today');
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (classDays.has(iso)) classes.push('has-class');
      cells.push(`<span class="${classes.join(' ')}"${classDays.has(iso) ? ' title="Class day"' : ''}>${d}</span>`);
    }

    gridEl.innerHTML = cells.join('');
  }

  render();
  setInterval(render, 60000);
}

/* ============================================================
   In-class Help Queue bento.

   Same behaviour as the Tutoring page's queue box — paste a room
   link, it's remembered on this device, and the input tucks itself
   away until you hover — but packed into one small bento that also
   carries its own "Join the queue at" banner.

   Uses its own storage key so pasting a room code for a class
   period never quietly rewrites what the Tutoring board is showing
   after school.
   ============================================================ */

/* Shared Help Queue parsing — used by the in-class bento below and by the
   Tutoring page's queue box in tutoring.js.

   The board only ever shows students the five-character room code; the full
   link lives on Google Classroom. Accepts either a pasted room link or the
   bare code, and hands back both the code to display and the URL to embed. */

const QUEUE_BASE_URL = 'https://iherrick-mps.github.io/queue/';

function parseQueueRoom(raw) {
  const text = String(raw || '').trim();
  if (!text) return { code: '', url: '' };

  // just the code typed in on its own — build the names-only room link around it
  if (/^[A-Za-z0-9]{4,8}$/.test(text)) {
    const code = text.toUpperCase();
    return { code: code, url: QUEUE_BASE_URL + '?room=' + code + '&view=names' };
  }

  // otherwise it's a link — pull ?room=XXXXX out of it
  let code = '';
  try {
    code = new URL(text).searchParams.get('room') || '';
  } catch (e) {
    const m = text.match(/[?&]room=([^&#\s]+)/i);
    if (m) code = m[1];
  }
  code = code.toUpperCase();
  return {
    code: code,
    url: code ? QUEUE_BASE_URL + '?room=' + encodeURIComponent(code) + '&view=names' : text
  };
}

function initClassQueue() {
  const input = document.getElementById('class-queue-input');
  const embedContainer = document.getElementById('class-queue-embed');
  const box = document.getElementById('class-queue-box');
  const codeEl = document.getElementById('class-queue-code');
  if (!input || !embedContainer || !box) return;

  const STORAGE_KEY = 'agendaBoard.classQueueUrl';

  function renderFromUrl(raw) {
    const room = parseQueueRoom(raw);
    const url = room.url;
    if (codeEl) codeEl.textContent = room.code;

    if (!url) {
      embedContainer.innerHTML = '';
      box.classList.remove('has-queue');
      return;
    }

    const iframe = document.createElement('iframe');
    iframe.src = url;
    iframe.title = 'Help Queue';
    iframe.allow = 'clipboard-write';

    embedContainer.innerHTML = '';
    embedContainer.appendChild(iframe);
    box.classList.add('has-queue');
  }

  function commit() {
    const url = input.value.trim();
    if (!url) {
      localStorage.removeItem(STORAGE_KEY);
      renderFromUrl('');
      return;
    }
    localStorage.setItem(STORAGE_KEY, url);
    renderFromUrl(url);
  }

  let saved = null;
  try { saved = localStorage.getItem(STORAGE_KEY); }
  catch (e) { /* storage disabled */ }
  if (saved) {
    input.value = saved;
    renderFromUrl(saved);
  }

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { commit(); input.blur(); }
  });
  input.addEventListener('blur', commit);
  // keep typing/selecting from triggering click-to-focus or the
  // double-click-fullscreen handler on the box behind it
  input.addEventListener('click', (e) => e.stopPropagation());
  input.addEventListener('dblclick', (e) => e.stopPropagation());
}

/* ---------- boot ---------- */

document.addEventListener('DOMContentLoaded', () => {
  initAudioUnlock();
  initClock();
  initBoardSettings();
  window.addEventListener('storage', (e) => { if (e.key === CLOCK_TYPE_KEY) document.querySelector('.box-clock')?.classList.toggle('analog', clockType() === 'analog'); });
  initIndexPage();
  initAgendaPage();
  initFullscreenToggle();
  initFocusMode();
  initNowPlaying();
  initCountUpTimer();
  initGameMode();
  initStowMode();
  initCleanupMode();
  initTheaterMode();
  initMiniCalendar();
  initClassQueue();

  // belt-and-suspenders: re-fit everything once web fonts are confirmed
  // loaded, in case something rendered/measured before that point
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => fitAllBoxes());
  }
});