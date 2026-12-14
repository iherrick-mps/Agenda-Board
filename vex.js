/* ============================================================
   VEX Robotics Club page — after-school (3:00–4:00 PM) board.
   Own bento layout, reusing the shared clock / Game Mode / confetti /
   click-to-focus plumbing from script.js (same id="board-grid").
   Depends on getPacificNow(), minutesSinceMidnight(), hhmmToMinutes(),
   loadBells(), resolveTodaysSchedule(), findCurrentAndNext(),
   parseYouTubeUrl(), loadYouTubeIframeApi(), and fitAllBoxes(), all
   defined in script.js — load this file after script.js.
   ============================================================ */

/* ---- Team roster — preliminary teams, grouped in roster order.
   Add/edit teams here as rosters change: { name: '92120A', note: 'First Last, First Last, First Last' } ---- */
const VEX_TEAMS = [
  { name: '92120A', note: 'Kyle, Ruslan, Leo' },
  { name: '92120B', note: 'Holden, Sughas, Nathaniel' },
  { name: '92120C', note: 'Cole, Timo, Timothy' },
  { name: '92120D', note: 'Rhys, Ryland, Samuel' },
  { name: '92120E', note: 'Lily, Noelle, Mia' },
  { name: '92120F', note: 'Antonio, Elijah, Roman' },
];

/* ---- Next competition — edit these two lines as new dates are set.
   Everything else that names the date reads them: the countdown, its
   label, and the scrum board's deadlines. ---- */
const VEX_NEXT_COMPETITION = '2027-01-31'; // YYYY-MM-DD
const VEX_NEXT_COMPETITION_LABEL = 'January 31';

/* ---- End of the Monday club session — what the clock box counts down to ---- */
const VEX_SESSION_END = '16:00';   // 4:00 PM
const VEX_SESSION_LABEL = 'VEX';   // renders as "VEX ends in ..."

/* ---- SCRUM board columns — rows are VEX_TEAMS above.

   Every column carries a stable `id`, and progress is stored under that id
   rather than under the column's position. That is the whole point of the
   id: columns get renamed, reordered and dropped as the season changes, and
   an index-keyed store would silently hand one column's ticks to whichever
   column later took its slot.

   A column is one of three kinds:
     type 'check' (the default) — the started/done pair of boxes, for build
                                  work that can be half done.
     type 'binary'              — a single box. Scoring a points target isn't
                                  something a team is partway through: either
                                  they can put up the number or they can't.
     type 'score'               — a number typed straight in. It counts for
                                  no progress; it just records the team's
                                  best and crowns whoever is highest.

   `derivedFrom` is a points threshold on a score column, and
   `derivedFromStage` names which one (the driver High Score if left
   out). A column with a threshold isn't stored or ticked by hand at all
   — it reads off that team's score, so the board can't end up saying a
   team can score 30 while its best on record is 12. The autonomous
   target reads the Auto High Score the same way the driver targets read
   the driver one; before there was a column to record an auto score, it
   had to be ticked by hand.

   `note` is what has to be true to tick the column off, shown on hover over
   its header. Only columns whose bar is something other than "we did this"
   need one. ---- */
const VEX_SCRUM_STAGES = [
  { id: 'drivetrain', name: 'Drivetrain' },
  { id: 'scoring',    name: 'Scoring Mechanism' },
  {
    id: 'driver30',
    name: 'Score 30 Driver Pts',
    type: 'binary',
    derivedFrom: 30,
    note: 'Ticks itself once the team\u2019s High Score reaches 30. Not ticked by hand.'
  },
  {
    id: 'score80',
    name: 'Score 80 pts',
    type: 'binary',
    derivedFrom: 80,
    note: 'Ticks itself once the team\u2019s High Score reaches 80. Not ticked by hand.'
  },
  {
    id: 'auto30',
    name: 'Score 30 Autonomous Pts',
    type: 'binary',
    derivedFrom: 30,
    derivedFromStage: 'autoHighScore',
    note: 'Ticks itself once the team\u2019s Auto High Score reaches 30. Not ticked by hand.'
  },
  {
    id: 'highScore',
    name: 'High Score',
    type: 'score',
    note: "The team's best driver score so far. The highest score on the board wears the crown."
  },
  {
    id: 'autoHighScore',
    name: 'Auto High Score',
    type: 'score',
    note: "The team's best autonomous score so far. The 30-point autonomous column ticks itself off this."
  },
];

/* The shape this board stored before columns had ids: one array slot per
   column, in the order the columns stood in then. Read once, to move an
   existing board onto the id-keyed shape — index 2 was "Iterating on Scoring
   Mechanism", which no longer exists, and indexes 3 and 4 were "Full Team
   Practicing" and "Developing Autonomous", which are now the two 30-point
   columns and have swapped places. */
const VEX_SCRUM_LEGACY_IDS = [
  'drivetrain',   // 0: Build Drivetrain
  'scoring',      // 1: Build Scoring Mechanism
  null,           // 2: Iterating on Scoring Mechanism — dropped
  'driver30',     // 3: Full Team Practicing
  'auto30',       // 4: Developing Autonomous
  'score80',      // 5: Score 100 pts, now Score 80 pts
];

// a column may be written bare or as an object — these are the only places
// that care which
function vexStageId(stage) {
  return typeof stage === 'string' ? stage : (stage && stage.id) || '';
}
function vexStageName(stage) {
  return typeof stage === 'string' ? stage : (stage && stage.name) || '';
}
function vexStageNote(stage) {
  return typeof stage === 'string' ? '' : (stage && stage.note) || '';
}
function vexStageType(stage) {
  return (typeof stage === 'object' && stage && stage.type) || 'check';
}
// every column that holds progress — the started/done pairs and the single
// boxes, but not the typed score
function vexProgressStageIds() {
  return VEX_SCRUM_STAGES.filter(st => vexStageType(st) !== 'score').map(vexStageId);
}
function vexStageById(id) {
  return VEX_SCRUM_STAGES.find(st => vexStageId(st) === id) || null;
}
// the High Score a column needs before it ticks itself, or null if the
// column is ticked by hand
function vexStageThreshold(stage) {
  const t = typeof stage === 'object' && stage ? stage.derivedFrom : null;
  return typeof t === 'number' ? t : null;
}
/* Which score column a derived column reads. Defaults to the driver high
   score, which is what every derived column read when there was only one
   score column to read. */
function vexStageSource(stage) {
  const src = typeof stage === 'object' && stage ? stage.derivedFromStage : null;
  return typeof src === 'string' && src ? src : 'highScore';
}

/* What a column reads for one team: a derived column answers off its
   source score, every other column answers with what was stored. */
function vexStageValueFor(row, stage) {
  if (!row) return 0;
  const threshold = vexStageThreshold(stage);
  if (threshold !== null) {
    const v = vexRowScore(row, vexStageSource(stage));
    return typeof v === 'number' && v >= threshold ? 2 : 0;
  }
  return row.stages[vexStageId(stage)] || 0;
}

// one row's value for a score column, or null if nothing is typed in yet
function vexRowScore(row, stageId) {
  if (!row || !row.scores) return null;
  const v = row.scores[stageId];
  return typeof v === 'number' ? v : null;
}

const VEX_SCRUM_KEY = 'agendaBoard.vexScrum';
const VEX_SCRUM_MAX_SPARKLES = 14; // sparkle count at 100% complete
// each team gets its own progress-bar/checkbox color, cycling through
// this palette in roster order (reuses the site's existing accent colors)
const VEX_SCRUM_TEAM_COLORS = [
  'var(--c-goal)',   // 92120A
  '#5AE8E8',         // 92120B
  '#92120C',         // 92120C
  '#9912BA',         // 92120D
  'var(--c-agenda)', // 92120E
  'var(--c-working)',// 92120F
];

/* ---- FAQ bento — rotates one question at a time.
   Answers below are from the VIQRC Level Up Game Manual (2026-27),
   version 2.0. Re-check them after each manual update; VEX ships
   scheduled revisions through the season. ---- */
const VEX_FAQ_ROTATE_MS = 15000; // 15 seconds per question

/* ---- The match timer that shares the FAQ bento, behind the second
   binder tab. Full volume, because it has to be heard over a room mid
   match, and no loop: a timer that starts itself again the moment it
   ends is worse than one that just stops. It doesn't autoplay either —
   switching to the tab gets the timer ready at zero, and the play
   button starts it, so a 100%-volume countdown can never go off just
   because somebody looked at the tab. ---- */
const VEX_TIMER_URL = 'https://www.youtube.com/watch?v=D9VdmY24T-A';
const VEX_TIMER_VOLUME = 100;
// Keep answers short — the text scales to fill the bento, so every extra
// clause shrinks the font for the whole rotation.
const VEX_FAQS = [
  /* First in the rotation because it is the one they need most often and
     the only one with a wrong answer they can't reason their way to.
     Unlike everything below it, this is OUR classroom's information, not
     the game manual's — a manual update can't make it stale, and only
     Ms. Herrick can say when it changes. */
  {
    q: 'What is our code for the VEX VR website?',
    a: 'Enter 92120A first, then 24PEJ9.'
  },
  {
    q: 'How big can our robot be?',
    a: '11" x 20" x 15" at the start of a match. After that you can expand to 11" x 24" wide, and as tall as you like.'
  },
  {
    q: 'How many people are on a team?',
    a: 'Three at the field: two drivers and one loader. Drivers swap the controller between 0:35 and 0:25.'
  },
  {
    q: "What is this year's game called?",
    a: 'Level Up. Score bean bags into goals for 1, 3, 6, 12, or 16 points. Carry one bag at a time.'
  },
  {
    q: 'How many motors can we have?',
    a: 'Six VEX IQ Smart Motors, one brain, and one battery. Spare motors count against the limit even when they are unplugged.'
  },
  {
    q: 'Where does our robot start a match?',
    a: 'Touching the field wall, inside the starting size, and carrying one yellow bag.'
  },
  {
    q: 'What can we build our robot out of?',
    a: 'VEX IQ parts only. Non-VEX rubber bands are fine. Decorations are allowed, but nothing 3D printed.'
  },
  {
    q: 'How many teams are at a tournament?',
    a: 'Usually 20 to 40. A big one can have up to 60.'
  },
  {
    q: 'Who do we play with at a tournament?',
    a: 'You are randomly paired into alliances with other teams. You get your match schedule that morning \u2014 expect 6 to 8 matches.'
  },
  {
    q: 'How do we make it to the finals?',
    a: 'Your scores from every match add up into a ranking. The top teams go to finals, and the highest score there wins the tournament.'
  },
  {
    q: 'What kinds of matches can we enter?',
    a: 'Teamwork is required and runs in alliances of two. Robot Skills and Programming Skills are optional and you run them alone. All three are 60 seconds.'
  },
  {
    q: 'What is Robot Skills?',
    a: 'You score as many points as you can by yourself. Same rules as teamwork, but the field is set up differently and all the pins load through the red side.'
  },
  {
    q: 'What is Programming Skills?',
    a: 'No driving \u2014 only your code scores. Sensors can start the code or sense things. Same field setup as Robot Skills.'
  },
  {
    q: 'Can we restart in Programming Skills?',
    a: 'Yes, as often as you want: pick the robot up, take out what it is holding, and set it back in a starting position. Use it on purpose.'
  },
];
const VEX_FAQ_COLORS = [
  'var(--c-connect)',
  'var(--c-goal)',
  'var(--c-eld)',
  'var(--c-standard)',
];

/* ---- Now Playing ----
   Two playlists, switched by the button in the top-left of the Now
   Playing box. The first is the default on a device that has never
   picked one; the choice is then remembered per device. Adding a
   third is just another entry here — the button cycles the list. */
const VEX_PLAYLISTS = [
  {
    key: 'class',
    label: 'Class Playlist',
    url: 'https://music.youtube.com/playlist?list=PLKwpsUctVAO8&si=Aio1rMg-SqWJhbM6'
  },
  {
    key: 'gotg',
    label: 'Guardians Mix',
    url: 'https://music.youtube.com/playlist?list=PLmCU3z9bnQ1DpIRRN4a067ZTl9gFoLvzp'
  }
];
const VEX_NOWPLAYING_VOLUME = 10; // 0-100

/* ---- Clean-Up overlay ---- */
const VEX_PACKUP_SONG_URL = 'https://www.youtube.com/watch?v=Ds6IwEKRLUU';
const VEX_PACKUP_VOLUME = 100; // max — it has to carry over a room that's packing up
// Clean-Up takes over this many minutes before the end of the day's last
// build block. Longer than the 7th Period class's 7 minutes: VEX has a
// field and six robots' worth of parts to put away, not Chromebooks.
const VEX_PACKUP_AUTO_MINUTES = 10;

/* ---------- helpers ---------- */

function vexParseIsoDateLocal(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d); // local midnight — no UTC offset surprises
}

/* ---- Build time left ----
   The countdown is not wall-clock time until the competition — it's how
   much time the teams actually have their hands on the robot before
   then. Sitting through Thanksgiving break doesn't build anything, so
   only real sessions count.

   Which days those are lives in vex-sessions.json: Saturdays marked
   "Saturday School" on the Saturday-school calendar, and Mondays the
   academic calendar shows as ordinary school days (no-school, minimum
   and shortened-schedule Mondays have no club). The hours of each come
   from the same file. */
let vexSessionsPromise = null;
function loadVexSessions() {
  if (!vexSessionsPromise) {
    vexSessionsPromise = fetch('vex-sessions.json')
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null);
  }
  return vexSessionsPromise;
}

/* How far Los Angeles is from UTC at a given instant, in ms (negative —
   LA is behind). Reads it from Intl rather than hard-coding -7/-8 so
   the DST changeover in November needs no maintenance. */
function vexPacificOffsetMs(ts) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
  const p = {};
  for (const part of dtf.formatToParts(new Date(ts))) p[part.type] = part.value;
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - ts;
}

/* The instant at which the Pacific wall clock reads `isoDate hhmm`.
   Session times are school times — 8:00 means 8:00 in the classroom —
   so they're anchored to Pacific the same way getPacificNow() is,
   rather than to whatever zone the viewing machine happens to be set
   to. Applying the offset twice settles the DST-weekend case, where
   the first guess can land on the wrong side of the change. */
function vexPacificInstant(isoDate, hhmm) {
  const [y, mo, d] = isoDate.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  let ts = wall - vexPacificOffsetMs(wall);
  ts = wall - vexPacificOffsetMs(ts);
  return new Date(ts);
}

// A session block as real instants, so a block already under way counts
// only the part still ahead.
function vexBlockBounds(isoDate, block) {
  return {
    start: vexPacificInstant(isoDate, block.start),
    end: vexPacificInstant(isoDate, block.end)
  };
}

/* Minutes of build time between `now` and `deadline`. A block already
   under way counts only the part still ahead, so the number ticks down
   live during club instead of dropping in one lump at the bell. */
function vexBuildMinutesLeft(data, now, deadline) {
  if (!data || !Array.isArray(data.sessions)) return null;
  let minutes = 0;
  for (const session of data.sessions) {
    const blocks = (data.blocks && data.blocks[session.kind]) || [];
    for (const block of blocks) {
      const { start, end } = vexBlockBounds(session.date, block);
      if (end <= now) continue;          // already spent
      if (start >= deadline) continue;   // after the competition
      const from = start < now ? now : start;
      const to = end > deadline ? deadline : end;
      if (to > from) minutes += (to - from) / 60000;
    }
  }
  return minutes;
}

/* ---- A deadline per build stage ----
   "Assuming every part takes an equal amount of time, which meeting
   should each part be done by?" Split the build time still ahead into
   one equal share per stage, then walk the meetings in order and report
   the one where each share runs out.

   Measured from the season's FIRST meeting, not from today, so the plan
   is fixed: the same five dates all season, the ones the teams can learn
   and work against. Measuring from today would quietly re-cut the
   schedule every morning, and a deadline that moves when you miss it
   is not a deadline — it is also what makes "behind" mean anything,
   since early dates have to be allowed to fall into the past.

   Returns one ISO date per stage, earliest first, or null when there is
   no build time in the file at all. ---- */
function vexStageDeadlines(data, now, deadline, stageCount) {
  if (!data || !Array.isArray(data.sessions) || stageCount <= 0) return null;

  // each meeting between now and the competition, with the minutes it
  // still offers — a meeting already under way counts only what is left
  const upcoming = [];
  for (const session of data.sessions) {
    const blocks = (data.blocks && data.blocks[session.kind]) || [];
    let minutes = 0;
    for (const block of blocks) {
      const { start, end } = vexBlockBounds(session.date, block);
      if (end <= now) continue;
      if (start >= deadline) continue;
      const from = start < now ? now : start;
      const to = end > deadline ? deadline : end;
      if (to > from) minutes += (to - from) / 60000;
    }
    if (minutes > 0) upcoming.push({ date: session.date, minutes });
  }
  if (!upcoming.length) return null;
  upcoming.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const share = upcoming.reduce((sum, u) => sum + u.minutes, 0) / stageCount;
  if (!(share > 0)) return null;

  const out = [];
  let acc = 0;
  for (const u of upcoming) {
    acc += u.minutes;
    // one meeting can satisfy several shares at once — near the end,
    // the last meeting left carries every share still unassigned
    while (out.length < stageCount && acc + 1e-6 >= share * (out.length + 1)) {
      out.push(u.date);
    }
    if (out.length >= stageCount) break;
  }
  // floating-point shortfall on the final share: it belongs to the last
  // meeting, which is the only one it can belong to
  while (out.length < stageCount) out.push(upcoming[upcoming.length - 1].date);
  return out;
}

// "Nov 23" — the year is never in doubt on a board counting down to one
// competition, and the column is too narrow to spend characters on it
function vexFmtShortDate(iso) {
  try {
    return vexParseIsoDateLocal(iso)
      .toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch (e) { return iso; }
}

/* HH:MM:SS of build time. Hours run on rather than rolling into days —
   a whole season is about 80 hours, and "03:08:45:00" reads like a
   date, where "80:45:00" reads like a clock running out.

   The seconds only move while a session is actually running. Outside
   club hours no build time is being spent, so a still clock is the
   honest reading rather than a broken one. */
function vexFormatBuildClock(totalMinutes) {
  const total = Math.max(0, Math.floor(totalMinutes * 60));
  const hh = Math.floor(total / 3600);
  const mm = Math.floor((total % 3600) / 60);
  const ss = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(hh)}:${pad(mm)}:${pad(ss)}`;
}

function vexFmt12(hhmm) {
  let [h, m] = hhmm.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = ((h + 11) % 12) + 1;
  return `${h}:${String(m).padStart(2, '0')} ${ampm}`;
}

/* ---------- Countdown to next competition ---------- */

function initVexCountdown() {
  const numEl = document.getElementById('vex-countdown-number');
  const subEl = document.getElementById('vex-countdown-sub');
  const labelEl = document.getElementById('vex-countdown-label');
  if (!numEl) return;

  /* The label is written from the date rather than left in the markup.
     It used to be typed into vex.html, which meant moving the
     competition took three edits and the box went on announcing the old
     date from the two that were made — the countdown underneath it
     disagreeing with it in the same bento. Short form ("Jan 31") rather
     than the label constant, because the full month name wraps the
     label line on a narrow board. */
  if (labelEl) {
    labelEl.textContent = 'Next Competition \u2014 ' +
      vexParseIsoDateLocal(VEX_NEXT_COMPETITION)
        .toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  async function paint() {
    const pt = getPacificNow();
    const today = vexParseIsoDateLocal(pt.isoDate);
    const target = vexParseIsoDateLocal(VEX_NEXT_COMPETITION);

    if (today >= target) {
      numEl.textContent = 'Today!';
      if (subEl) subEl.textContent = VEX_NEXT_COMPETITION_LABEL;
      return;
    }

    const data = await loadVexSessions();
    const minutes = vexBuildMinutesLeft(
      data, new Date(), vexPacificInstant(VEX_NEXT_COMPETITION, '00:00'));

    // No session file (or an unreadable one) must not read as "no time
    // left" — that would tell the room the opposite of the truth.
    if (minutes === null) {
      numEl.textContent = '--:--:--';
      if (subEl) subEl.textContent = `of build time until ${VEX_NEXT_COMPETITION_LABEL}`;
      return;
    }

    numEl.textContent = vexFormatBuildClock(minutes);
    if (subEl) {
      subEl.textContent = minutes <= 0
        ? `no build time left before ${VEX_NEXT_COMPETITION_LABEL}`
        : `HH:MM:SS of build time until ${VEX_NEXT_COMPETITION_LABEL}`;
    }
  }

  paint();
  // once a second now that seconds are on the face. The session file is
  // fetched once and cached, so a tick is only arithmetic.
  setInterval(paint, 1000);
}

/* ---------- Clock box: count down to the end of club ----------
   Without this the clock box asks bells.json what block we're in, and
   on a regular day "ASES Program" (3:00-6:00 PM) overlaps and outranks
   "After School Activities" (3:15-4:00 PM) — so the board counted down
   to 6:00 PM. Weekdays get a hard 4:00 PM override instead.
   Saturdays keep the real bell schedule, because Saturday club follows
   the saturday bells (Drop-off through Dismissal at 11:15 AM), not a
   4:00 PM end. ---------- */

function initVexClockOverride() {
  const clockBox = document.querySelector('.box-clock');
  if (!clockBox) return;

  function paint() {
    const isSaturday = getPacificNow().weekdayName === 'Saturday';
    if (isSaturday) {
      delete clockBox.dataset.clockOverrideEnd;
      delete clockBox.dataset.clockOverrideStart;
      delete clockBox.dataset.clockOverrideLabel;
    } else {
      clockBox.dataset.clockOverrideStart = '15:15';   // After School Activities start (the analog clock's chunk)
      clockBox.dataset.clockOverrideEnd = VEX_SESSION_END;
      clockBox.dataset.clockOverrideLabel = VEX_SESSION_LABEL;
    }
  }

  paint();
  setInterval(paint, 60 * 1000); // catches a board left running past midnight
}

/* ---------- SCRUM board — teams x build stages, checkboxes, saved to
   localStorage, with a per-row progress-bar fill + intensity-scaled
   sparkles as more of that team's stages get checked off ---------- */

/* A checkbox column holds one of three values: 0 = not started,
   1 = in progress, 2 = finished. The board's very first shape stored a
   bare boolean, which reads as finished. */
function vexStageValue(v, type) {
  const n = v === true ? 2 : (v === 1 || v === 2) ? v : 0;
  // a binary column has no half-way house. A board that recorded one as
  // merely "started" under the old pair of boxes hadn't hit the number, so
  // that reads as not done rather than as done.
  if (type === 'binary') return n === 2 ? 2 : 0;
  return n;
}

/* Reads saved state and reshapes it to exactly match the current team and
   column lists. New teams and new columns start empty; data belonging to a
   team or column that no longer exists is ignored rather than deleted, so
   putting a dropped column back brings its ticks back with it.

   A row is { stages: { <columnId>: 0|1|2 },
              scores: { <scoreColumnId>: number|null } }.
   An array is the pre-id shape and gets mapped through
   VEX_SCRUM_LEGACY_IDS; a bare `highScore` is the shape from when there
   was only one score column, and becomes scores.highScore. */
function vexLoadScrumState() {
  let saved = {};
  try {
    const raw = localStorage.getItem(VEX_SCRUM_KEY);
    if (raw) saved = JSON.parse(raw) || {};
  } catch (e) { /* storage disabled or corrupt JSON — start fresh */ }

  const state = {};
  VEX_TEAMS.forEach(t => {
    const prev = saved[t.name];
    const stages = {};
    const scores = {};

    const typeOf = (id) => vexStageType(vexStageById(id) || '');

    if (Array.isArray(prev)) {
      VEX_SCRUM_LEGACY_IDS.forEach((id, i) => {
        if (id) stages[id] = vexStageValue(prev[i], typeOf(id));
      });
    } else if (prev && typeof prev === 'object') {
      const src = prev.stages && typeof prev.stages === 'object' ? prev.stages : {};
      Object.keys(src).forEach(id => { stages[id] = vexStageValue(src[id], typeOf(id)); });

      const savedScores = prev.scores && typeof prev.scores === 'object' ? prev.scores : {};
      Object.keys(savedScores).forEach(id => { scores[id] = vexScoreValue(savedScores[id]); });
      // the shape from when High Score was the only score column — read it
      // only if the new shape hasn't already supplied that column, so a
      // stale top-level value can't overwrite a newer one
      if (scores.highScore === undefined || scores.highScore === null) {
        const legacy = vexScoreValue(prev.highScore);
        if (legacy !== null) scores.highScore = legacy;
      }
    }

    // only the columns on the board today end up in the row
    const row = { stages: {}, scores: {} };
    VEX_SCRUM_STAGES.forEach(st => {
      const id = vexStageId(st);
      if (vexStageType(st) === 'score') {
        row.scores[id] = scores[id] === undefined ? null : scores[id];
        return;
      }
      if (vexStageThreshold(st) !== null) return;   // derived — nothing to store
      row.stages[id] = stages[id] || 0;
    });
    state[t.name] = row;
  });
  return state;
}

// a high score is a whole number of points, or null for "not set yet"
function vexScoreValue(raw) {
  const n = Number(raw);
  if (raw === null || raw === undefined || raw === '' || !Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

function vexSaveScrumState(state) {
  try { localStorage.setItem(VEX_SCRUM_KEY, JSON.stringify(state)); } catch (e) { /* storage disabled */ }
}

/* In-progress columns earn half credit, so a row's fill creeps forward as
   work starts rather than only jumping when a column is finished. Only the
   progress columns count — High Score is a record, not a rung on the ladder,
   and a team with a big number shouldn't read as further along for it. A
   binary column is all or nothing, so it never lands on the half. */
function vexScrumPercent(row) {
  const stages = VEX_SCRUM_STAGES.filter(st => vexStageType(st) !== 'score');
  if (!row || !stages.length) return 0;
  const earned = stages.reduce((sum, st) => {
    const v = vexStageValueFor(row, st);
    return sum + (v === 2 ? 1 : v === 1 ? 0.5 : 0);
  }, 0);
  /* Deliberately not rounded. This number is read as a position on the
     board, not as a score: the bar's 0-100% now spans exactly the part
     columns, so k parts done has to come out at exactly the k-th column
     edge. Rounding a third to 33% would leave the bar a hair short of
     the line it is supposed to land on. */
  return (earned / stages.length) * 100;
}

/* Whoever is top of the driver High Score column, as a Set so a tie
   crowns every team that reached it. A board with no scores yet crowns
   nobody — zero is not a lead.

   Deliberately still the driver score alone, now that there are two:
   one crown on the board means something, and two would just be two
   stickers. */
function vexHighScoreLeaders(state) {
  let best = 0;
  VEX_TEAMS.forEach(t => {
    const v = vexRowScore(state[t.name], 'highScore');
    if (typeof v === 'number' && v > best) best = v;
  });
  const leaders = new Set();
  if (best <= 0) return leaders;
  VEX_TEAMS.forEach(t => {
    if (vexRowScore(state[t.name], 'highScore') === best) leaders.add(t.name);
  });
  return leaders;
}

// (re)fills a row's sparkle layer — more sparkles, bigger and brighter,
// the closer that row is to 100%; empty at 0%. Sparkles glow white at
// low completion and pick up more of the team's own color as it climbs.
function vexRenderSparkles(layerEl, percent, color) {
  layerEl.innerHTML = '';
  if (percent <= 0) return;

  const intensity = percent / 100; // 0..1
  const count = Math.max(1, Math.round(intensity * VEX_SCRUM_MAX_SPARKLES));

  for (let i = 0; i < count; i++) {
    const s = document.createElement('span');
    s.className = 'vex-sparkle';
    s.textContent = '\u2726'; // ✦
    s.style.left = `${Math.random() * Math.max(4, percent - 4)}%`;
    s.style.top = `${8 + Math.random() * 82}%`;
    s.style.setProperty('--sparkle-size', `${7 + intensity * 9}px`);
    s.style.setProperty('--sparkle-opacity', String(0.5 + intensity * 0.5));
    s.style.setProperty('--sparkle-dur', `${1.1 + Math.random() * 1.3}s`);
    s.style.setProperty('--sparkle-delay', `${Math.random() * 1.6}s`);
    if (color) s.style.setProperty('--sparkle-color', color);
    layerEl.appendChild(s);
  }
}

/* ============================================================
   Row complete — the celebration.

   Fires on the transition into 100%, never on arrival at it: a board
   reopened on Monday with three rows already finished must not throw
   three parties at an empty room, and paintRow() also runs on the
   initial build and on every score edit. So the previous percent is
   remembered per team and the celebration is gated on crossing the
   line, with the first paint seeding the baseline silently.

   A row can leave 100% again (unticking a box, or a high score edited
   back down below 80), and crossing back up then celebrates again. That
   is deliberate: the bar coming off rainbow is the signal that the row
   is no longer finished, so earning it back should feel the same as
   earning it the first time.
   ============================================================ */

const VEX_BURST_PIECES = 70;
const VEX_BURST_MIN_SIZE = 7;    // px
const VEX_BURST_MAX_SIZE = 16;   // px
const VEX_BURST_MIN_DIST = 140;  // px, how far the weakest piece is thrown
const VEX_BURST_MAX_DIST = 520;  // px, ...and the strongest
const VEX_SHAKE_MS = 600;        // must match .vex-celebrating in styles.css

function vexPrefersReducedMotion() {
  try {
    return window.matchMedia &&
           window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) { return false; }
}

/* Confetti thrown outward from one point. Angles are spread evenly around
   the circle with a little jitter rather than picked at random for each
   piece: pure randomness clumps, and a burst with a bald patch on one
   side reads as a glitch. */
function vexSpawnBurst(layerEl, originX, originY) {
  if (!layerEl) return;
  const frag = document.createDocumentFragment();
  // held onto as they are built: appendChild(frag) empties the fragment,
  // so asking it what it contained afterwards gets nothing back
  const pieces = [];

  for (let i = 0; i < VEX_BURST_PIECES; i++) {
    const piece = document.createElement('span');
    piece.className = 'vex-burst-piece';
    const inner = document.createElement('span');
    inner.className = 'vex-burst-piece-inner';
    piece.appendChild(inner);

    const angle = (i / VEX_BURST_PIECES) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
    const dist = VEX_BURST_MIN_DIST + Math.random() * (VEX_BURST_MAX_DIST - VEX_BURST_MIN_DIST);
    // squashed vertically so the burst reads as a spray along the row
    // rather than a perfect circle fighting the shape it came out of
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist * 0.62;
    const size = VEX_BURST_MIN_SIZE + Math.random() * (VEX_BURST_MAX_SIZE - VEX_BURST_MIN_SIZE);
    const dur = 1.1 + Math.random() * 0.9;

    piece.style.width = `${size}px`;
    piece.style.height = `${size * 1.6}px`;
    piece.style.setProperty('--burst-x', `${originX}px`);
    piece.style.setProperty('--burst-y', `${originY}px`);
    piece.style.setProperty('--burst-dx', `${dx}px`);
    piece.style.setProperty('--burst-dy', `${dy}px`);
    // heavier pieces fall further after the throw runs out
    piece.style.setProperty('--burst-fall', `${90 + Math.random() * 240}px`);
    piece.style.setProperty('--burst-rot', `${(Math.random() - 0.5) * 900}deg`);
    piece.style.setProperty('--burst-dur', `${dur}s`);
    piece.style.setProperty('--burst-spin', `${0.5 + Math.random() * 0.8}s`);

    inner.style.background = CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)];
    inner.style.borderRadius = Math.random() < 0.5 ? '50%' : '2px';

    pieces.push(piece);
    frag.appendChild(piece);
  }

  layerEl.appendChild(frag);

  /* Clean up this burst and only this burst. The layer is never emptied
     wholesale, because two teams can finish within a second of each other
     and that would cut the first burst off mid-flight. */
  window.setTimeout(() => {
    pieces.forEach(el => { if (el.parentNode === layerEl) layerEl.removeChild(el); });
  }, 2600);
}

/* Shake the board, not the body: <body> is the scroll container on a
   narrow screen, and translating it there fights the scroll position
   and can show a sliver of background down the side. */
function vexShakeScreen() {
  const target = document.getElementById('board-grid') || document.body;
  if (!target) return;
  target.classList.remove('vex-celebrating');
  // reading offsetWidth forces the class removal to take effect before
  // it goes back on, so a second celebration restarts the animation
  // instead of being swallowed as "already has that class"
  void target.offsetWidth;
  target.classList.add('vex-celebrating');
  window.setTimeout(() => target.classList.remove('vex-celebrating'), VEX_SHAKE_MS + 60);
}

function vexCelebrateRow(fillEl) {
  // playChime, not soundBoardChime: the latter pauses every player on the
  // page first, and club music going silent because a team ticked a box
  // is a worse trade than the fanfare sharing the room with it.
  try { playChime('fanfare'); } catch (e) { /* audio unavailable */ }

  if (vexPrefersReducedMotion()) return;

  vexShakeScreen();

  const layer = document.getElementById('vex-burst-layer');
  if (!layer || !fillEl) return;
  const r = fillEl.getBoundingClientRect();
  // the far end of the bar — where the row was just finished
  vexSpawnBurst(layer, r.right - Math.min(90, r.width * 0.12), r.top + r.height / 2);
}

function initVexScrumBoard() {
  const tableEl = document.getElementById('vex-scrum-table');
  if (!tableEl || VEX_TEAMS.length === 0) return;

  const state = vexLoadScrumState();
  const rowRefs = {}; // team name -> { fillEl, sparkleEl }
  tableEl.innerHTML = '';
  // the stage count lives here rather than in a hard-coded repeat() in the
  // stylesheet, so adding a column above is a one-line change
  tableEl.style.setProperty('--scrum-stages', String(VEX_SCRUM_STAGES.length));

  /* Stages whose due meeting has already gone by. Empty until
     vex-sessions.json lands, so a board with no file (or no network)
     simply never calls anyone behind. */
  let overdueStageIds = [];

  /* ---- Row 1: the title, and a deadline over each build stage.

     "Team Progress" lives in this row rather than in the bento's own
     label above, so the dates can share the line with it. It has to be
     inside the table for a second reason: .vex-scrum-wrap scrolls
     sideways on a narrow screen, and a date strip outside the table
     would slide out of register with the columns it labels. ---- */
  const title = document.createElement('div');
  title.className = 'vex-scrum-cell vex-scrum-title';
  title.textContent = 'Team Progress';
  title.style.gridRow = '1';
  title.style.gridColumn = '1';
  tableEl.appendChild(title);

  /* The last column a team can tick off, and the grid line just past it.
     Everything after it is a typed score, which the progress bar must
     not run under and which the heavy rule below is drawn against. */
  const lastProgressIdx = VEX_SCRUM_STAGES.reduce(
    (last, st, i) => (vexStageType(st) === 'score' ? last : i), -1);
  const progressEndLine = lastProgressIdx + 3;

  // one cell per stage, filled in once vex-sessions.json lands
  const dueCells = {};
  VEX_SCRUM_STAGES.forEach((stage, colIdx) => {
    const due = document.createElement('div');
    due.className = 'vex-scrum-cell vex-scrum-due';
    due.style.gridRow = '1';
    due.style.gridColumn = String(colIdx + 2);
    // the High Score column records a number, it isn't a part to finish,
    // so it gets no deadline and no divider
    if (vexStageType(stage) !== 'score') {
      dueCells[vexStageId(stage)] = due;
      /* The divider separates this part's stretch of the season from the
         next one's. The last progress column has no next part — and is
         where the heavy rule falls — so it gets no dotted one. */
      if (colIdx !== lastProgressIdx) due.classList.add('has-rule');
    }
    tableEl.appendChild(due);
  });

  /* Fails quiet: no sessions file, no network, or a competition already
     past leaves the row blank and the board exactly as it was. */
  (async () => {
    try {
      const data = await loadVexSessions();
      // the season starts at its earliest meeting, whatever that is —
      // read from the file rather than written down twice
      const first = (data && Array.isArray(data.sessions) && data.sessions.length)
        ? data.sessions.map(x => x.date).sort()[0]
        : null;
      if (!first) return;
      const dates = vexStageDeadlines(
        data, vexPacificInstant(first, '00:00'),
        vexPacificInstant(VEX_NEXT_COMPETITION, '00:00'),
        Object.keys(dueCells).length
      );
      if (!dates) return;

      const todayIso = getPacificNow().isoDate;
      const overdue = [];
      Object.keys(dueCells).forEach((id, i) => {
        if (!dates[i]) return;
        dueCells[id].textContent = vexFmtShortDate(dates[i]);
        dueCells[id].title =
          `Finish ${vexStageName(vexStageById(id))} by the meeting on ` +
          `${vexFmtShortDate(dates[i])} to stay on pace for ` +
          `${VEX_NEXT_COMPETITION_LABEL}.`;
        /* Past, not today: the date IS the meeting it is due at, so a
           team still has that whole meeting to finish it. ISO dates
           compare correctly as plain strings. */
        if (dates[i] < todayIso) {
          dueCells[id].classList.add('is-past');
          overdue.push(id);
        }
      });

      overdueStageIds = overdue;
      VEX_TEAMS.forEach(t => paintRow(t.name));
    } catch (e) { /* leave the row blank */ }
  })();

  VEX_SCRUM_STAGES.forEach((stage, colIdx) => {
    const head = document.createElement('div');
    head.className = 'vex-scrum-cell vex-scrum-head';
    head.style.gridRow = '2';
    head.style.gridColumn = String(colIdx + 2);

    const note = vexStageNote(stage);
    if (note) {
      head.title = note;
      head.classList.add('has-note');
    }

    const headName = document.createElement('span');
    headName.className = 'vex-scrum-head-name';
    headName.textContent = vexStageName(stage);
    head.appendChild(headName);

    // tells the room which of the two boxes below is which. A binary column
    // has one box and nothing to tell apart, so it gets no sub-label at all.
    const stageType = vexStageType(stage);
    if (stageType !== 'binary') {
      const headSub = document.createElement('span');
      headSub.className = 'vex-scrum-head-sub';
      headSub.textContent = stageType === 'score' ? 'best so far' : 'started \u00B7 done';
      head.appendChild(headSub);
    }

    tableEl.appendChild(head);
  });

  /* Set while the board is being built, so the first paint of each row
     records where that row stands without celebrating it. Cleared once
     the whole board is up. */
  let seedingRows = true;

  function paintRow(teamName) {
    const refs = rowRefs[teamName];
    if (!refs) return;
    const percent = vexScrumPercent(state[teamName]);
    refs.barEl.style.setProperty('--fill-percent', `${percent}%`);
    vexRenderSparkles(refs.sparkleEl, percent, refs.color);

    // the rainbow is derived, not stored: it is on exactly while the row
    // is finished, so a row that comes apart loses it and gets it back on
    // the way up without anything extra to keep in sync
    const complete = percent >= 100;
    refs.barEl.classList.toggle('is-complete', complete);

    /* Where they should be by now: the share of the board whose
       deadlines have already gone by, on the same 0-100 scale the fill
       uses. Behind is simply standing short of that mark, and the gap
       between the two is what gets flashed.

       Comparing totals rather than asking "is any overdue part
       unfinished" on purpose: a team that skipped part one but finished
       two later ones has done the work, and a board that flashed at
       them for it would be counting the calendar instead of the
       robot. */
    const progressCount =
      VEX_SCRUM_STAGES.filter(st => vexStageType(st) !== 'score').length;
    const expected = progressCount
      ? (overdueStageIds.length / progressCount) * 100
      : 0;
    refs.barEl.style.setProperty('--behind-percent', `${expected}%`);
    // the 0.01 keeps a team sitting exactly on the mark off the board
    refs.barEl.classList.toggle('is-behind', percent < expected - 0.01);

    const was = refs.lastPercent;
    refs.lastPercent = percent;
    if (!seedingRows && complete && was < 100) vexCelebrateRow(refs.barEl);
  }

  /* The crown is a board-wide answer, not a row-wide one: one team's new
     score can take it off another team. So every score edit repaints all of
     them rather than just the row that changed. */
  /* A derived column is a view of that team's high score, so it is
     repainted when the score changes rather than when a box is clicked —
     there is no box to click. */
  function paintDerived(teamName) {
    const row = state[teamName];
    VEX_SCRUM_STAGES.forEach(stage => {
      if (vexStageThreshold(stage) === null) return;
      const sel = `.vex-scrum-check[data-team="${CSS.escape(teamName)}"]` +
                  `[data-stage="${CSS.escape(vexStageId(stage))}"]`;
      const cell = tableEl.querySelector(sel);
      if (!cell) return;
      const v = vexStageValueFor(row, stage);
      cell.classList.toggle('is-done', v === 2);
      cell.querySelectorAll('input[type="checkbox"]').forEach(b => { b.checked = v === 2; });
    });
  }

  function paintCrowns() {
    const leaders = vexHighScoreLeaders(state);
    VEX_TEAMS.forEach(t => {
      const refs = rowRefs[t.name];
      if (refs && refs.crownEl) refs.crownEl.hidden = !leaders.has(t.name);
    });
  }

  VEX_TEAMS.forEach((team, rowIdx) => {
    // +3: the due-date row and the column-header row sit above the teams
    const gridRow = rowIdx + 3;
    const color = VEX_SCRUM_TEAM_COLORS[rowIdx % VEX_SCRUM_TEAM_COLORS.length];

    /* Two layers, because they cover different widths. The fill runs the
       whole row and carries the row's stripe and the rule under it. The
       bar carries the progress gradient and covers exactly the columns a
       team can tick off — it starts at the first part rather than under
       the team's name, and stops at the last part, so both of its ends
       are part boundaries and so is every position in between. DOM order = paint order, so both stay
       behind the team label and checkboxes appended after them. */
    const fill = document.createElement('div');
    fill.className = 'vex-scrum-fill';
    fill.classList.add(rowIdx % 2 === 0 ? 'vex-scrum-row-even' : 'vex-scrum-row-odd');
    fill.style.gridRow = String(gridRow);
    fill.style.gridColumn = '1 / -1';
    tableEl.appendChild(fill);

    /* Column 2 — not 1 — so the bar covers the part columns and nothing
       else. Those columns are all 1fr, so a fill of k/N parts lands
       exactly on the k-th column's edge, which is the whole point: a
       finished part reads as a full column. Including the team-name
       column here is what used to break that, because it is wider than
       a part column (minmax(118px, 1.4fr)), so the fill never lined up
       with the lines students were comparing it against. */
    const bar = document.createElement('div');
    bar.className = 'vex-scrum-bar';
    bar.style.gridRow = String(gridRow);
    bar.style.gridColumn = `2 / ${progressEndLine}`;
    bar.style.setProperty('--team-color', color);
    tableEl.appendChild(bar);

    const sparkleLayer = document.createElement('div');
    sparkleLayer.className = 'vex-scrum-sparkles';
    sparkleLayer.style.gridRow = String(gridRow);
    // same span as the bar, so a percentage means the same thing in both
    // and the sparkles sit over the filled part rather than drifting on
    // past the heavy rule
    sparkleLayer.style.gridColumn = `2 / ${progressEndLine}`;
    tableEl.appendChild(sparkleLayer);

    rowRefs[team.name] = { fillEl: fill, barEl: bar, sparkleEl: sparkleLayer,
                           color, crownEl: null, lastPercent: 0 };

    // team number on top, that team's roster underneath it — this is
    // where the old VEX Teams bento's names live now
    const label = document.createElement('div');
    label.className = 'vex-scrum-cell vex-scrum-team';
    label.style.gridRow = String(gridRow);
    label.style.gridColumn = '1';
    label.style.setProperty('--team-color', color);

    /* Number and roster stack in their own column, and the crown sits
       beside them as the cell's second item. It gets a slot of its own
       rather than hanging off the end of the name because the first
       column is narrow: a crown big enough to read from the back of the
       room, hung off "92120C", lands squarely on that team's roster. */
    const labelText = document.createElement('div');
    labelText.className = 'vex-scrum-team-text';

    const labelName = document.createElement('span');
    labelName.className = 'vex-scrum-team-name';
    labelName.textContent = team.name;
    labelText.appendChild(labelName);

    if (team.note) {
      const labelRoster = document.createElement('span');
      labelRoster.className = 'vex-scrum-team-roster';
      labelRoster.textContent = team.note;
      labelText.appendChild(labelRoster);
    }

    label.appendChild(labelText);

    // worn by whoever tops the High Score column; hidden until someone does
    const crown = document.createElement('span');
    crown.className = 'vex-scrum-crown';
    crown.textContent = '\u{1F451}';
    crown.title = 'Highest score on the board';
    crown.hidden = true;
    label.appendChild(crown);
    rowRefs[team.name].crownEl = crown;

    tableEl.appendChild(label);

    VEX_SCRUM_STAGES.forEach((stage, colIdx) => {
      const stageId = vexStageId(stage);

      if (vexStageType(stage) === 'score') {
        const scoreCell = document.createElement('div');
        scoreCell.className = 'vex-scrum-cell vex-scrum-score';
        scoreCell.style.gridRow = String(gridRow);
        scoreCell.style.gridColumn = String(colIdx + 2);

        const scoreInput = document.createElement('input');
        scoreInput.type = 'number';
        scoreInput.min = '0';
        scoreInput.step = '1';
        scoreInput.className = 'vex-scrum-score-input';
        scoreInput.placeholder = '\u2014';
        const shown = vexRowScore(state[team.name], stageId);
        scoreInput.value = shown === null ? '' : String(shown);
        scoreInput.dataset.team = team.name;
        scoreInput.dataset.score = stageId;
        scoreInput.setAttribute('aria-label', `${team.name} \u2014 ${vexStageName(stage)}`);
        scoreInput.style.setProperty('--team-color', color);
        // the bento behind this takes a click as "blow me up to full screen",
        // and a double-click as fullscreen — neither is what typing wants
        scoreInput.addEventListener('click', (e) => e.stopPropagation());
        scoreInput.addEventListener('dblclick', (e) => e.stopPropagation());

        scoreCell.appendChild(scoreInput);
        tableEl.appendChild(scoreCell);
        return;
      }

      const derived = vexStageThreshold(stage) !== null;
      const value = vexStageValueFor(state[team.name], stage);
      const isBinary = vexStageType(stage) === 'binary';

      const cell = document.createElement('div');
      cell.className = 'vex-scrum-cell vex-scrum-check';
      cell.classList.toggle('is-binary', isBinary);
      cell.classList.toggle('is-derived', derived);
      // a derived cell is repainted whenever that team's high score moves
      cell.dataset.team = team.name;
      cell.dataset.stage = stageId;
      cell.style.gridRow = String(gridRow);
      cell.style.gridColumn = String(colIdx + 2);
      cell.classList.toggle('is-wip', value === 1);
      cell.classList.toggle('is-done', value === 2);

      /* Two boxes for a stage that can be half done — "started" and
         "done" — kept coherent by the change handler below, so you can
         never end up with done ticked and started empty. A binary column
         gets the one box, because there is no halfway. */
      const kinds = isBinary ? [['done', 'done']] : [['wip', 'in progress'], ['done', 'finished']];
      kinds.forEach(([kind, what]) => {
        const mark = document.createElement('label');
        mark.className = `vex-scrum-mark vex-scrum-mark--${kind}`;

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = kind === 'wip' ? value >= 1 : value === 2;
        checkbox.setAttribute('aria-label', `${team.name} \u2014 ${vexStageName(stage)} \u2014 ${what}`);
        checkbox.dataset.team = team.name;
        checkbox.dataset.stage = stageId;
        checkbox.dataset.kind = kind;
        if (isBinary) checkbox.dataset.binary = '1';
        if (derived) {
          // read-only on purpose: the high score is the single answer to
          // "can they put up this number", so there is nothing to click
          checkbox.disabled = true;
          checkbox.title = `Ticks itself once High Score reaches ${vexStageThreshold(stage)}`;
        }
        checkbox.style.accentColor = color;

        mark.appendChild(checkbox);
        cell.appendChild(mark);
      });

      tableEl.appendChild(cell);
    });

    paintRow(team.name);
  });

  /* The finish line between what a team builds and what gets typed in.
     One element spanning every row rather than a border on each cell, so
     the checkered strip runs unbroken from the dates down to the last
     team. It sits above the cells and takes no clicks. */
  if (lastProgressIdx >= 0 && lastProgressIdx < VEX_SCRUM_STAGES.length - 1) {
    const divider = document.createElement('div');
    divider.className = 'vex-scrum-divider';
    divider.setAttribute('aria-hidden', 'true');
    divider.style.gridColumn = String(lastProgressIdx + 2);
    /* Every row explicitly, not `1 / -1`: the team rows are implicit
       (grid-auto-rows), and -1 means the end of the EXPLICIT grid, which
       here is one row — so the rule stopped under the dates. Row 1 is
       the dates, row 2 the headers, then one per team. */
    divider.style.gridRow = `1 / ${VEX_TEAMS.length + 3}`;
    tableEl.appendChild(divider);
  }

  paintCrowns();
  // every row has recorded its starting percent — from here on, crossing
  // into 100% is a team finishing in front of the room
  seedingRows = false;

  tableEl.addEventListener('change', (e) => {
    const cb = e.target;
    if (!(cb instanceof HTMLInputElement)) return;

    /* A typed score — store it under the column it was typed into, echo
       back what was actually stored (blank for anything that isn't a
       score), then repaint. paintDerived redraws every derived column,
       not just the ones reading this score, which costs nothing and
       means neither side has to know which column feeds which. */
    if (cb.dataset.score) {
      const scoreTeam = cb.dataset.team;
      const scoreId = cb.dataset.score;
      if (!scoreTeam || !state[scoreTeam]) return;
      if (!state[scoreTeam].scores) state[scoreTeam].scores = {};
      const stored = vexScoreValue(cb.value.trim());
      state[scoreTeam].scores[scoreId] = stored;
      cb.value = stored === null ? '' : String(stored);
      vexSaveScrumState(state);
      paintDerived(scoreTeam);   // the columns that tick off a score
      paintRow(scoreTeam);       // ...so the progress fill moves with it too
      paintCrowns();
      return;
    }

    if (cb.type !== 'checkbox') return;
    const team = cb.dataset.team;
    const stageId = cb.dataset.stage;
    const kind = cb.dataset.kind;
    if (!team || !stageId || !state[team]) return;
    // derived columns are disabled, so this shouldn't fire — but never let
    // a stray event write a value that the high score is the authority on
    if (vexStageThreshold(vexStageById(stageId)) !== null) return;

    let value = state[team].stages[stageId];
    if (cb.dataset.binary) {
      // one box, two states — hit the number or didn't
      value = cb.checked ? 2 : 0;
    } else if (kind === 'wip') {
      // unticking "started" abandons the stage entirely, done included
      value = cb.checked ? Math.max(value, 1) : 0;
    } else {
      // unticking "done" drops back to in progress, not to nothing
      value = cb.checked ? 2 : 1;
    }
    state[team].stages[stageId] = value;
    vexSaveScrumState(state);

    // re-sync both boxes in this cell from the single source of truth,
    // so the pair can never display a contradictory combination
    const cell = cb.closest('.vex-scrum-check');
    if (cell) {
      cell.querySelectorAll('input[type="checkbox"]').forEach(box => {
        box.checked = box.dataset.kind === 'wip' ? value >= 1 : value === 2;
      });
      cell.classList.toggle('is-wip', value === 1);
      cell.classList.toggle('is-done', value === 2);
    }
    paintRow(team);
  });
}

/* ---------- The field bento: three slides, one slot ----------
   The slot along the top of the board holds the starting-positions
   diagram, the Saturday schedule and the score calculator. They take
   turns in it rather than one losing out. data-field-slide on the grid
   names the one that is up; the timer below and the arrow keys both
   move it.

   Which slides exist depends on the day. The schedule is a Saturday
   thing and is simply not in the rotation otherwise. The diagram and
   the calculator are every club day.

   Any day with more than one slide rotates: Saturdays through all
   three, Mondays between the diagram and the calculator. Nothing can
   leave the slot empty — an unknown slide falls back to the diagram,
   and a day down to a single slide simply stops rotating. */
const VEX_FIELD_ALTERNATE_MS = 20000; // 20s each — long enough to read a schedule

/* In rotation order. Each name is both the data-field-slide value the
   stylesheet matches on and the key of the box it shows. */
const VEX_FIELD_SLIDES = ['diagram', 'schedule', 'calc'];

async function initVexSaturdaySchedule() {
  const grid = document.getElementById('board-grid');
  const listEl = document.getElementById('vex-schedule-list');
  if (!grid) return;

  let alternateTimer = null;

  const slideBoxes = {
    diagram:  document.querySelector('.box-start'),
    schedule: document.querySelector('.box-schedule'),
    calc:     document.getElementById('box-calc'),
  };

  // the slides this board actually has today, in rotation order
  function slidesToday() {
    const saturday = grid.classList.contains('is-saturday');
    return VEX_FIELD_SLIDES.filter(name =>
      slideBoxes[name] && (name !== 'schedule' || saturday));
  }

  /* What is up now. Anything the board cannot show today — a stale
     attribute, a schedule on a Monday — reads as the diagram, which is
     also what the stylesheet falls back to, so the two can't disagree. */
  function currentSlide() {
    const name = grid.dataset.fieldSlide || 'diagram';
    return slidesToday().includes(name) ? name : 'diagram';
  }

  function showSlide(name) {
    grid.dataset.fieldSlide = name;
    // every slide sizes its text to fit, and the one coming up was
    // display:none a moment ago, so it has never been measured
    requestAnimationFrame(() => requestAnimationFrame(fitAllBoxes));
  }

  /* Clicking a bento blows it up to fill the screen (initFocusMode in
     script.js). While one of these is up, someone is reading it, so the
     swap waits — the same rule the FAQ and the trivia bento follow.
     Pulling a schedule out from under someone mid-read is worse than
     letting it sit a turn longer; the next tick after they click away
     carries on as normal.

     The calculator holds the rotation on a second count as well: a
     half-entered match score is someone mid-thought just as much as a
     half-read schedule is, and they have not necessarily blown the box
     up to type into it. */
  function alternationIsHeld() {
    if (VEX_FIELD_SLIDES.some(name => isBoxFocused(slideBoxes[name]))) return true;
    const calc = slideBoxes.calc;
    const active = document.activeElement;
    return !!(calc && active && active !== document.body && calc.contains(active));
  }

  function startAlternating() {
    if (alternateTimer) return;   // already running — don't stack timers
    alternateTimer = setInterval(() => {
      if (alternationIsHeld()) return;
      const slides = slidesToday();
      if (slides.length < 2) return;
      const i = slides.indexOf(currentSlide());
      showSlide(slides[(i + 1) % slides.length]);
    }, VEX_FIELD_ALTERNATE_MS);
  }

  // just the timer; which slide is up is left alone
  function stopAlternatingTimer() {
    if (alternateTimer) { clearInterval(alternateTimer); alternateTimer = null; }
  }

  function stopAlternating() {
    stopAlternatingTimer();
    /* Only reclaim the slot if what is up cannot be shown today — a
       Saturday board that ran past midnight with the schedule up. A
       Monday board someone stepped to the calculator stays on the
       calculator: the timer stopping is not a reason to take it off
       them. */
    const name = grid.dataset.fieldSlide || 'diagram';
    if (!slidesToday().includes(name)) showSlide('diagram');
  }

  async function paint() {
    const pt = getPacificNow();
    const isSaturday = pt.weekdayName === 'Saturday';
    grid.classList.toggle('is-saturday', isSaturday);
    /* Rotate whenever the day has more than one slide to rotate, which
       is every club day now that the calculator is in. Driven off the
       slide list rather than off Saturday so the two cannot disagree: a
       board left open overnight picks up Saturday's third slide in the
       morning and drops it again afterwards, without a reload, and a
       day left with only the diagram quietly stops. */
    if (slidesToday().length > 1) startAlternating(); else stopAlternating();
    if (!isSaturday || !listEl) return;

    const bells = await loadBells();
    const sched = bells.saturday;
    if (!sched) {
      listEl.innerHTML = '<li>No Saturday schedule found in bells.json.</li>';
      return;
    }

    const nowMin = minutesSinceMidnight(getPacificNow());
    listEl.innerHTML = sched.periods.map(p => {
      const start = hhmmToMinutes(p.start);
      const end = hhmmToMinutes(p.end);
      const isNow = nowMin >= start && nowMin < end;
      return `<li class="${isNow ? 'is-now' : ''}">` +
        `<span class="vex-sched-name">${p.name}</span>` +
        `<span class="vex-sched-time">${vexFmt12(p.start)}&ndash;${vexFmt12(p.end)}</span>` +
        `</li>`;
    }).join('');

    requestAnimationFrame(() => requestAnimationFrame(fitAllBoxes));
  }

  /* Arrow keys while one of the slides is maximized (see initFocusMode
     in script.js). This is the one rotating bento whose slides are
     separate boxes, so stepping swaps which is shown AND carries the
     zoom onto the one that appears — otherwise the maximized box would
     vanish under the reader and leave the next sitting small behind it.

     With a day that has only one slide there is nothing to step to and
     the keys are left alone for whatever else wants them. */
  const step = (delta) => {
    const slides = slidesToday();
    if (slides.length < 2) return false;
    const i = slides.indexOf(currentSlide());
    const next = slides[(i + (delta < 0 ? -1 : 1) + slides.length) % slides.length];
    showSlide(next);
    if (window.__boardFocus && slideBoxes[next]) {
      window.__boardFocus.focus(slideBoxes[next]);
    }
    // give what was just chosen a full turn, the way the FAQ does
    if (alternateTimer) { stopAlternatingTimer(); startAlternating(); }
    return true;
  };
  VEX_FIELD_SLIDES.forEach(name => {
    if (slideBoxes[name]) registerSlideStepper(slideBoxes[name], step);
  });

  await paint();
  setInterval(paint, 30 * 1000);
}

/* ---------- Auto Game Mode during the club's break ----------
   Saturday's break is a real bell: the Saturday schedule in bells.json
   has a period named "Break" and this reads it straight off. Monday
   club has no bell schedule of its own — the school day's bells have
   ended by 3pm — so its break is the fixed window below, and it has to
   be written down somewhere. Here and in vex-sessions.json 'blocks',
   which leaves the same quarter hour out of the build-time countdown:
   a break is not build time, the same way Saturday's is not. Change one
   and change the other. ---- */
const VEX_MONDAY_BREAK = { start: '15:00', end: '15:15' };

function initVexBreakAutoGameMode() {
  let activatedByAuto = false;
  let autoKey = null;        // the break we switched Game Mode on for
  let overriddenKey = null;  // a break she switched back off by hand

  /* Returns the break happening now and an id for it, so one break can
     be told from the next. The id is what lets a manual override last
     exactly as long as the break it was made in. */
  async function breakNow(pt) {
    const nowMin = minutesSinceMidnight(pt);

    if (pt.weekdayName === 'Monday') {
      const inWindow = nowMin >= hhmmToMinutes(VEX_MONDAY_BREAK.start)
                    && nowMin < hhmmToMinutes(VEX_MONDAY_BREAK.end);
      return {
        isBreak: inWindow,
        key: inWindow ? `${pt.isoDate}#monday` : null,
        endsAt: inWindow ? vexPacificInstant(pt.isoDate, VEX_MONDAY_BREAK.end).getTime() : null,
      };
    }
    if (pt.weekdayName !== 'Saturday') return { isBreak: false, key: null, endsAt: null };

    const scheduleKey = await resolveTodaysSchedule(pt);
    const bells = await loadBells();
    const scheduleData = bells[scheduleKey];
    if (!scheduleData) return { isBreak: false, key: null, endsAt: null };

    const { current } = findCurrentAndNext(scheduleData.periods, nowMin);
    const isBreak = !!(current && current.name.trim().toLowerCase() === 'break');
    return {
      isBreak,
      key: isBreak ? `${pt.isoDate}#${current.name}` : null,
      endsAt: isBreak ? vexPacificInstant(pt.isoDate, current.end).getTime() : null,
    };
  }

  /* Runs every second, which is why the override matters: without it,
     switching Game Mode off during a break put it straight back on a
     second later, and there was no way to turn it off at all until the
     break ended. Turning it off by hand now means off for the rest of
     THAT break — the next one starts fresh. */
  async function check() {
    const gm = window.__gameMode;
    if (!gm) return;

    const { isBreak, key, endsAt } = await breakNow(getPacificNow());

    if (!isBreak) {
      // out of the break: undo our own doing, never a manual toggle
      if (activatedByAuto && gm.isActive()) gm.turnOff();
      activatedByAuto = false;
      autoKey = null;
      overriddenKey = null;   // the next break gets a clean slate
      return;
    }

    if (activatedByAuto && autoKey === key && !gm.isActive()) {
      // we turned it on for this break and it is off again, so she
      // turned it off. Leave it alone until this break is over.
      activatedByAuto = false;
      overriddenKey = key;
      return;
    }

    if (!gm.isActive() && overriddenKey !== key) {
      // count to the end of the break, not to the next school bell
      gm.turnOn({ countdownToMs: endsAt });
      activatedByAuto = true;
      autoKey = key;
    }
  }

  check();
  setInterval(check, 1000);
}

function vexFormatNowPlayingTitle(data) {
  if (!data || !data.title) return null;
  const author = (data.author || '').replace(/\s*-\s*Topic$/i, '').trim();
  return author ? `${data.title} by ${author}` : data.title;
}

/* ---------- Now Playing: title-only by default + custom controls ---------- */

function initVexNowPlaying() {
  const box = document.getElementById('vex-nowplaying-box');
  const embedContainer = document.getElementById('vex-nowplaying-embed');
  const toggleBtn = document.getElementById('vex-visuals-toggle');
  const titleText = document.getElementById('vex-title-text');
  const playPauseBtn = document.getElementById('vex-playpause-btn');
  const prevBtn = document.getElementById('vex-prev-btn');
  const nextBtn = document.getElementById('vex-next-btn');
  const shuffleBtn = document.getElementById('vex-shuffle-btn');
  const repeatBtn = document.getElementById('vex-repeat-btn');
  const resetQueueBtn = document.getElementById('vex-resetqueue-btn');
  const progressEl = document.getElementById('vex-progress');
  const progressFillEl = document.getElementById('vex-progress-fill');
  const playlistBtn = document.getElementById('vex-playlist-btn');
  if (!box || !embedContainer) return;

  const HIDDEN_KEY = 'agendaBoard.vexVisualsHidden';
  const SHUFFLE_KEY = 'agendaBoard.vexShuffle';
  const REPEAT_ONE_KEY = 'agendaBoard.vexRepeatOne';
  const PLAYLIST_KEY = 'agendaBoard.vexPlaylist';
  /* Which tracks this device has already heard in the current shuffle
     cycle, stored as VIDEO IDS. Kept per playlist and across reloads:
     the board gets refreshed several times a club session, and starting
     a fresh cycle each time meant the same handful of songs came round
     again all afternoon while most of the list never played.

     Ids rather than playlist positions, so the memory survives the
     playlist being edited. Positions move when songs are reordered or
     removed from the middle, and the record would then point at the
     wrong songs; an id means the same song whatever position it ends up
     in. Cleared only when a cycle genuinely completes. */
  const PLAYED_KEY_PREFIX = 'agendaBoard.vexPlayed.';

  // which of VEX_PLAYLISTS is playing; remembered per device, and falls
  // back to the first entry if the stored key no longer exists
  let playlistIndex = 0;
  try {
    const savedKey = localStorage.getItem(PLAYLIST_KEY);
    const found = VEX_PLAYLISTS.findIndex(pl => pl.key === savedKey);
    if (found >= 0) playlistIndex = found;
  } catch (e) { /* storage disabled */ }
  // pick the shuffle cycle back up where the last page load left it
  // (resetPlaylistState does the same on a playlist switch)
  let player = null;
  let isPlaying = false;
  let shuffleBag = [];      // indices left to play in this shuffle cycle
  let playedIds = new Set(); // video ids already played in this cycle
  let bagSize = 0;          // playlist length the current bag was built for
  let playHistory = [];     // indices in the order they were played, for Prev
  let advancing = false;    // guards against double-advancing on ENDED
  playedIds = loadPlayed();

  // shuffle defaults ON; repeat-one defaults OFF; the whole playlist
  // always loops (see setLoop(true) in onReady) regardless of either
  let shuffleOn = true;
  let repeatOneOn = false;
  try {
    const s = localStorage.getItem(SHUFFLE_KEY);
    if (s !== null) shuffleOn = s === '1';
  } catch (e) { /* storage disabled */ }
  try {
    const r = localStorage.getItem(REPEAT_ONE_KEY);
    if (r !== null) repeatOneOn = r === '1';
  } catch (e) { /* storage disabled */ }

  function setHidden(hidden) {
    box.classList.toggle('visuals-hidden', hidden);
    if (toggleBtn) toggleBtn.textContent = hidden ? 'Show Video' : 'Hide Video';
    try { localStorage.setItem(HIDDEN_KEY, hidden ? '1' : '0'); } catch (e) { /* storage disabled */ }
  }

  function updatePlayPauseIcon() {
    if (playPauseBtn) playPauseBtn.textContent = isPlaying ? '\u23F8' : '\u25B6';
  }

  // NOTE: YouTube's own player.setShuffle() is unreliable here — it only
  // reorders the *upcoming* queue, silently no-ops if the playlist hasn't
  // finished loading, and has no working "un-shuffle". So shuffle is done
  // by hand: we read the playlist once and pick our own next index.
  function setShuffle(on) {
    shuffleOn = on;
    // while shuffle was off the playlist ran in order, untracked, so the
    // half-finished cycle is meaningless — start a fresh one
    if (on) {
      shuffleBag = [];
      playedIds = new Set();
      savePlayed();
      bagSize = 0;
    }
    if (shuffleBtn) shuffleBtn.classList.toggle('is-active', on);
    try { localStorage.setItem(SHUFFLE_KEY, on ? '1' : '0'); } catch (e) { /* storage disabled */ }
  }

  // Read the length fresh every single time. YouTube fills getPlaylist()
  // in incrementally — it reports only the first chunk of a long list at
  // first and grows over the next several seconds — so caching whatever
  // number it happened to report first permanently strands us inside
  // that opening chunk.
  // the player's own list of video ids, index for index
  function playlistIds() {
    if (!player || !player.getPlaylist) return [];
    const list = player.getPlaylist();
    return Array.isArray(list) ? list : [];
  }

  function playlistLength() {
    return playlistIds().length;
  }

  // An id we cannot resolve counts as unplayed: better to play a track
  // twice than to stall the cycle on a position we know nothing about.
  function hasPlayed(i) {
    const id = playlistIds()[i];
    return !!id && playedIds.has(id);
  }

  function markPlayed(i) {
    const id = playlistIds()[i];
    if (!id) return;
    playedIds.add(id);
    savePlayed();
  }

  function playedKey() {
    return PLAYED_KEY_PREFIX + currentPlaylist().key;
  }

  function loadPlayed() {
    try {
      const raw = localStorage.getItem(playedKey());
      if (!raw) return new Set();
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return new Set();
      /* Video ids. An earlier build stored playlist positions as
         numbers; those cannot be matched back to a song, so they are
         dropped and that one cycle starts over. A corrupt entry costs
         the cycle's memory, never the player. */
      return new Set(arr.filter((v) => typeof v === 'string' && v));
    } catch (e) {
      return new Set();
    }
  }

  function savePlayed() {
    try { localStorage.setItem(playedKey(), JSON.stringify(Array.from(playedIds))); }
    catch (e) { /* storage disabled — this session only */ }
  }

  function shuffleInPlace(arr) {              // Fisher-Yates
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  // Shuffle bag: hold every index, hand them out in random order, and only
  // reshuffle once every track has had its turn. That guarantees the whole
  // playlist plays through before any song comes round again — picking a
  // fresh random number each time is what lets one song repeat four times.
  //
  // `playedIds` is the half of this that matters: YouTube reports the
  // playlist length incrementally, so the bag has to be rebuilt as the list
  // grows, and rebuilding from the full range would quietly put songs that
  // already played back in the running mid-cycle. Holding ids rather than
  // positions also means songs added, removed or reordered in the playlist
  // do not shift what the record refers to.
  function refillBagFromUnplayed(length) {
    const ids = playlistIds();
    const bag = [];
    for (let i = 0; i < length; i++) {
      const id = ids[i];
      if (!id || !playedIds.has(id)) bag.push(i);
    }
    shuffleBag = shuffleInPlace(bag);
    bagSize = length;
  }

  // every track has had its turn — open a fresh cycle with all of them back
  // in, just not the one playing right now (no song straight after itself)
  function startNewCycle(length, current) {
    playedIds = new Set();
    savePlayed();                 // the whole list has played; start over
    const bag = [];
    for (let i = 0; i < length; i++) bag.push(i);
    shuffleInPlace(bag);
    const last = bag.length - 1;   // pop() takes from the end
    if (bag.length > 1 && bag[last] === current) {
      const j = Math.floor(Math.random() * last);
      [bag[last], bag[j]] = [bag[j], bag[last]];
    }
    shuffleBag = bag;
    bagSize = length;
  }

  // countCurrent is false only for the jump off the track YouTube auto-started
  // on at page load — a second or two of it doesn't count as its turn
  function nextShuffledIndex(countCurrent = true) {
    const length = playlistLength();
    if (length <= 1) return 0;
    const current = player.getPlaylistIndex ? player.getPlaylistIndex() : -1;
    // whatever actually played counts, including anything YouTube advanced
    // to on its own before our ENDED handler could get there
    if (countCurrent && current >= 0 && current < length) markPlayed(current);
    if (length !== bagSize) refillBagFromUnplayed(length);

    let next;
    while (shuffleBag.length) {
      const candidate = shuffleBag.pop();
      if (!hasPlayed(candidate)) { next = candidate; break; }
    }
    if (typeof next !== 'number') {       // cycle complete — everyone's played
      startNewCycle(length, current);
      next = shuffleBag.pop();
    }
    if (typeof next !== 'number') return 0;

    markPlayed(next);
    playHistory.push(next);
    if (playHistory.length > 500) playHistory.shift();
    return next;
  }

  /* How far through the current song, repainted on a timer rather than
     driven by player events — YouTube reports no "time moved" event, and
     a half-second tick is cheap and smooth enough at this size.
     A live stream reports no duration, so there is no progress to show
     and the bar hides rather than sitting empty or full. */
  function paintProgress() {
    if (!progressEl || !progressFillEl) return;
    if (!player || !player.getDuration || !player.getCurrentTime) {
      progressEl.hidden = true;
      return;
    }
    let duration = 0;
    let elapsed = 0;
    try {
      duration = player.getDuration();
      elapsed = player.getCurrentTime();
    } catch (e) { /* player not ready */ }

    if (!(duration > 0)) { progressEl.hidden = true; return; }
    progressEl.hidden = false;
    const pct = Math.max(0, Math.min(100, (elapsed / duration) * 100));
    progressFillEl.style.width = `${pct}%`;
  }

  function advanceTrack() {
    if (!player) return;
    if (shuffleOn && playlistLength() > 1 && player.playVideoAt) {
      player.playVideoAt(nextShuffledIndex());
    } else if (player.nextVideo) {
      player.nextVideo();
    }
  }

  // Prev walks back through what shuffle actually played rather than the
  // playlist's own order. Replaying a track doesn't spend anything from the
  // bag, so the rest of the cycle is unaffected.
  function previousTrack() {
    if (!player) return;
    if (shuffleOn && playHistory.length > 1 && player.playVideoAt) {
      playHistory.pop();                       // drop the one playing now
      player.playVideoAt(playHistory[playHistory.length - 1]);
    } else if (player.previousVideo) {
      player.previousVideo();
    }
  }

  // playerVars/list are applied asynchronously, so the playlist is usually
  // empty at onReady and then arrives in pieces over the next few seconds.
  // Keep looking for a full 20s rather than stopping at the first non-empty
  // answer. The bag itself is built lazily on the first track change and
  // rebuilt whenever the reported length grows, so a late-arriving tail of
  // the playlist gets picked up either way.
  let loopSet = false;
  let jumpedToRandomStart = false;
  let lastSeenLength = 0;
  /* Bumped on every playlist switch. waitForPlaylist reschedules itself
     for up to 20 seconds, so without this a switch would leave the old
     loop running against the new playlist — two pollers fighting over
     the same player, one of them still holding the previous list's
     lengths and random-start flag. */
  let playlistGeneration = 0;
  function waitForPlaylist(tries = 0, gen = playlistGeneration) {
    if (gen !== playlistGeneration) return;   // a switch happened — this chain is stale
    if (!player || !player.getPlaylist) return;
    const length = playlistLength();

    if (!loopSet && length && player.setLoop) {
      player.setLoop(true);
      loopSet = true;
    }

    // Jump to a random track on page load, so the board doesn't open on
    // the same song every afternoon. Wait for two consecutive polls that
    // report the same length — YouTube delivers a long playlist in
    // chunks, and jumping on the first chunk would only ever land in the
    // opening handful of tracks.
    if (!jumpedToRandomStart && shuffleOn && length > 1 && length === lastSeenLength) {
      jumpedToRandomStart = true;
      if (player.playVideoAt) player.playVideoAt(nextShuffledIndex(false));
    }
    lastSeenLength = length;

    if (tries < 80) {
      setTimeout(() => waitForPlaylist(tries + 1, gen), 250);
      return;
    }

    /* Twenty seconds and the playlist still has nothing in it. A
       playlist can be perfectly viewable on YouTube and still refuse to
       load in an embed — the usual cause is that its visibility is
       Unlisted rather than Public, which the player rejects while the
       website serves it happily. Nothing useful comes back to say so,
       so without this the board sits on "Loading…" with one track stuck
       on screen and no hint of why. */
    if (length === 0 && titleText) {
      titleText.textContent =
        `“${currentPlaylist().label}” wouldn\u2019t load \u2014 check its visibility is Public.`;
    }
  }

  /* ---- Playlist switching ----
     Everything shuffle tracks is indices into one specific playlist —
     the bag, the played set, the Prev history — so all of it is
     meaningless the moment the list changes and has to be thrown away,
     not carried over. loadPlaylist() swaps the list inside the existing
     iframe, which keeps the player (and its volume) rather than
     rebuilding the embed and re-triggering autoplay policy. */
  function resetPlaylistState() {
    playlistGeneration += 1;
    shuffleBag = [];
    // the new playlist's own history, not a blank slate — switching
    // across and back should not lose where either one had got to
    playedIds = loadPlayed();
    bagSize = 0;
    playHistory = [];
    advancing = false;
    loopSet = false;
    jumpedToRandomStart = false;
    lastSeenLength = 0;
  }

  function currentPlaylist() {
    return VEX_PLAYLISTS[playlistIndex] || VEX_PLAYLISTS[0];
  }

  function updatePlaylistButton() {
    if (!playlistBtn) return;
    const next = VEX_PLAYLISTS[(playlistIndex + 1) % VEX_PLAYLISTS.length];
    playlistBtn.textContent = currentPlaylist().label;
    playlistBtn.title = `Playing the ${currentPlaylist().label} \u2014 click to switch to the ${next.label}`;
  }

  function switchPlaylist(index) {
    playlistIndex = ((index % VEX_PLAYLISTS.length) + VEX_PLAYLISTS.length) % VEX_PLAYLISTS.length;
    try { localStorage.setItem(PLAYLIST_KEY, currentPlaylist().key); } catch (e) { /* storage disabled */ }
    updatePlaylistButton();

    const { listId } = parseYouTubeUrl(currentPlaylist().url);
    if (!player || !listId || !player.loadPlaylist) return;

    resetPlaylistState();
    player.loadPlaylist({ listType: 'playlist', list: listId, index: 0 });
    if (player.setLoop) player.setLoop(true);
    if (titleText) titleText.textContent = 'Loading\u2026';
    waitForPlaylist(0, playlistGeneration);
  }

  if (playlistBtn) {
    updatePlaylistButton();
    playlistBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      switchPlaylist(playlistIndex + 1);
    });
    playlistBtn.addEventListener('dblclick', (e) => e.stopPropagation());
  }

  function setRepeatOne(on) {
    repeatOneOn = on;
    if (repeatBtn) repeatBtn.classList.toggle('is-active', on);
    try { localStorage.setItem(REPEAT_ONE_KEY, on ? '1' : '0'); } catch (e) { /* storage disabled */ }
  }

  // reflect saved/default state on the buttons right away, even before
  // the player exists — setShuffle()/setRepeatOne() below re-apply once ready
  if (shuffleBtn) shuffleBtn.classList.toggle('is-active', shuffleOn);
  if (repeatBtn) repeatBtn.classList.toggle('is-active', repeatOneOn);

  async function init() {
    const { videoId, listId } = parseYouTubeUrl(currentPlaylist().url);

    embedContainer.innerHTML = '<div id="vex-nowplaying-player"></div>';
    box.classList.add('has-video');

    const YT = await loadYouTubeIframeApi();

    // Autoplay-with-sound is blocked by most browsers unless the video
    // starts muted; unmute and set the real (quiet) volume once it's ready.
    const playerVars = { autoplay: 1, rel: 0, mute: 1 };
    if (listId) {
      playerVars.listType = 'playlist';
      playerVars.list = listId;
      playerVars.loop = 1; // whole playlist loops back to the start by default
    }

    player = new YT.Player('vex-nowplaying-player', {
      width: '100%',
      height: '100%',
      // omit videoId entirely for playlist-only links (e.g. our music
      // playlist default) — passing `videoId: undefined` explicitly makes
      // the IFrame API try to load a video literally called "undefined"
      // and throw "Invalid video id" instead of just starting the list
      ...(videoId ? { videoId } : {}),
      playerVars,
      events: {
        onReady: (e) => {
          e.target.setVolume(VEX_NOWPLAYING_VOLUME);
          e.target.unMute();
          // setLoop/setShuffle are the reliable way to control a playlist
          // that's already loaded — playerVars.loop above is a backup
          if (e.target.setLoop) e.target.setLoop(true);
          waitForPlaylist();
        },
        onStateChange: (e) => {
          isPlaying = e.data === YT.PlayerState.PLAYING;
          updatePlayPauseIcon();
          if (titleText && e.target.getVideoData) {
            const formatted = vexFormatNowPlayingTitle(e.target.getVideoData());
            if (formatted) titleText.textContent = formatted;
          }
          // "repeat current song": replay it instead of letting the
          // playlist advance to the next track
          if (e.data === YT.PlayerState.ENDED) {
            if (repeatOneOn) {
              e.target.seekTo(0);
              e.target.playVideo();
            } else if (shuffleOn && playlistLength() > 1 && !advancing) {
              // beat the player's own sequential auto-advance to the punch
              advancing = true;
              advanceTrack();
              setTimeout(() => { advancing = false; }, 1000);
            }
          }
        }
      }
    });
  }

  init();

  // hidden (title-only) by default — only an explicit "0" turns it off
  let savedHidden = null;
  try { savedHidden = localStorage.getItem(HIDDEN_KEY); } catch (e) { /* storage disabled */ }
  setHidden(savedHidden === null ? true : savedHidden === '1');

  if (toggleBtn) {
    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setHidden(!box.classList.contains('visuals-hidden'));
    });
    toggleBtn.addEventListener('dblclick', (e) => e.stopPropagation());
  }
  if (playPauseBtn) {
    playPauseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!player) return;
      if (isPlaying) player.pauseVideo(); else player.playVideo();
    });
  }
  if (prevBtn) {
    prevBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      previousTrack();
    });
  }
  if (nextBtn) {
    nextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      advanceTrack();
    });
  }
  if (shuffleBtn) {
    shuffleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setShuffle(!shuffleOn);
    });
  }
  /* Reset queue: every song counts as unplayed again and the order
     ahead is reshuffled, which is exactly what happens on its own once
     a cycle finishes — startNewCycle also keeps the song that is
     playing from being the very next one. Playback is untouched; only
     what comes after changes. */
  paintProgress();
  setInterval(paintProgress, 500);

  if (resetQueueBtn) {
    resetQueueBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const length = playlistLength();
      if (length <= 0) return;
      const current = player && player.getPlaylistIndex ? player.getPlaylistIndex() : -1;
      startNewCycle(length, current);
      // the effect is invisible until the next track, so say something
      resetQueueBtn.classList.remove('is-flash');
      void resetQueueBtn.offsetWidth;      // restart the animation
      resetQueueBtn.classList.add('is-flash');
      window.setTimeout(() => resetQueueBtn.classList.remove('is-flash'), 700);
    });
    resetQueueBtn.addEventListener('dblclick', (e) => e.stopPropagation());
  }

  if (repeatBtn) {
    repeatBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setRepeatOne(!repeatOneOn);
    });
  }

  // lets the Clean-Up overlay silence the work playlist without
  // reaching into this function's private player handle
  window.__vexNowPlaying = {
    pause: () => { if (player && player.pauseVideo) player.pauseVideo(); },
    resume: () => { if (player && player.playVideo) player.playVideo(); },
  };
}

/* ---------- FAQ rotator ---------- */

function initVexFaq() {
  const box = document.getElementById('box-faq');
  const wrapEl = document.getElementById('vex-faq');
  const qEl = document.getElementById('vex-faq-q');
  const aEl = document.getElementById('vex-faq-a');
  const dotsEl = document.getElementById('vex-faq-dots');
  if (!box || !wrapEl || !qEl || !aEl || VEX_FAQS.length === 0) return;

  if (dotsEl) {
    dotsEl.innerHTML = VEX_FAQS
      .map((faq, i) => `<button type="button" class="vex-faq-dot" data-faq="${i}" ` +
                       `aria-label="Question ${i + 1}"></button>`)
      .join('');
  }

  let idx = 0;
  let rotateTimer = null;

  /* ---- Binder tabs: the questions, or the timer ---- */
  const tabsEl = document.getElementById('vex-faq-tabs');
  const labelEl = document.getElementById('vex-faq-label');
  const faqPane = document.getElementById('vex-faq-pane');
  const timerPane = document.getElementById('vex-timer-pane');
  const timerEmbed = document.getElementById('vex-timer-embed');

  let pane = 'faq';
  let timerPlayer = null;
  let buildingTimer = false;

  async function ensureTimerPlayer() {
    if (timerPlayer || buildingTimer || !timerEmbed) return;
    buildingTimer = true;

    const { videoId } = parseYouTubeUrl(VEX_TIMER_URL);
    if (!videoId) { buildingTimer = false; return; }

    timerEmbed.innerHTML = '<div id="vex-timer-player"></div>';
    const YT = await loadYouTubeIframeApi();

    timerPlayer = new YT.Player('vex-timer-player', {
      width: '100%',
      height: '100%',
      videoId,
      // no autoplay and no `playlist` companion — `playlist` is what makes
      // YouTube loop a single video, and this one must stop when it stops
      playerVars: { autoplay: 0, rel: 0, loop: 0, controls: 1, playsinline: 1 },
      events: {
        onReady: (e) => {
          e.target.setVolume(VEX_TIMER_VOLUME);
          e.target.unMute();
        }
      }
    });
    buildingTimer = false;
  }

  function showPane(next) {
    if (next === pane) return;
    pane = next;
    const onTimer = pane === 'timer';

    if (faqPane) faqPane.hidden = onTimer;
    if (timerPane) timerPane.hidden = !onTimer;
    if (box) box.classList.toggle('showing-timer', onTimer);
    if (labelEl) labelEl.textContent = onTimer ? 'Timer' : 'FAQ';

    if (tabsEl) {
      tabsEl.querySelectorAll('.vex-tab').forEach(t => {
        const on = t.dataset.pane === pane;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-selected', String(on));
      });
    }

    if (onTimer) {
      // every visit to this tab hands back a timer sitting at zero
      if (!timerPlayer) ensureTimerPlayer();
      else {
        try { timerPlayer.pauseVideo(); timerPlayer.seekTo(0); } catch (e) { /* not ready yet */ }
      }
    } else if (timerPlayer && timerPlayer.pauseVideo) {
      // never leave a countdown running behind the questions
      try { timerPlayer.pauseVideo(); } catch (e) { /* ignore */ }
    }

    // the questions hold while the timer is in front, and pick up again
    // with a full turn when they come back
    startRotation();
    requestAnimationFrame(() => requestAnimationFrame(fitAllBoxes));
  }

  if (tabsEl) {
    tabsEl.addEventListener('click', (e) => {
      const tab = e.target.closest('.vex-tab');
      if (!tab) return;
      // the bento itself takes a click as "blow me up to full screen"
      e.stopPropagation();
      showPane(tab.dataset.pane === 'timer' ? 'timer' : 'faq');
    });
    tabsEl.addEventListener('dblclick', (e) => e.stopPropagation());
  }

  function paint(i) {
    const faq = VEX_FAQS[i];
    qEl.textContent = faq.q;
    aEl.textContent = faq.a;
    box.style.setProperty('--box-color', VEX_FAQ_COLORS[i % VEX_FAQ_COLORS.length]);
    if (dotsEl) {
      Array.from(dotsEl.children).forEach((dot, n) => {
        dot.classList.toggle('is-active', n === i);
      });
    }
    // answers vary a lot in length, so re-fit the text after each swap
    requestAnimationFrame(() => requestAnimationFrame(fitAllBoxes));
  }

  // clicking a bento blows it up to fill the screen (initFocusMode in
  // script.js) — if this one is up, someone is reading it
  const isFocused = () => isBoxFocused(box);

  function advance() {
    if (isFocused() || pane !== 'faq') return;
    wrapEl.classList.add('is-fading');
    // wait out the CSS fade (0.3s) before swapping the text, so the
    // question never visibly changes mid-transition
    setTimeout(() => {
      // focused during the fade — drop the swap rather than pull the
      // question out from under someone who just leaned in
      if (isFocused()) { wrapEl.classList.remove('is-fading'); return; }
      idx = (idx + 1) % VEX_FAQS.length;
      paint(idx);
      wrapEl.classList.remove('is-fading');
    }, 300);
  }

  /* The single place that decides whether the rotation is running.
     While the bento is focused it stays stopped; the observer below
     calls back in once focus is released. */
  function startRotation() {
    clearInterval(rotateTimer);
    rotateTimer = null;
    if (VEX_FAQS.length === 1 || isFocused() || pane !== 'faq') return;
    rotateTimer = setInterval(advance, VEX_FAQ_ROTATE_MS);
  }

  /* Hold the rotation while this bento is focused. A question swapping
     out mid-sentence is the one moment it must not happen, and focus is
     exactly the signal that someone is reading rather than glancing.
     Releasing focus starts a fresh interval rather than resuming a
     part-spent one, so the question on screen gets a full turn before
     it moves on. */
  new MutationObserver(() => {
    if (isFocused()) {
      clearInterval(rotateTimer);
      rotateTimer = null;
    } else if (!rotateTimer) {
      startRotation();
    }
  }).observe(box, { attributes: true, attributeFilter: ['class'] });

  /* Tapping a dot jumps straight to that question, with no fade — the
     point of asking for it is to see it now. The rotation timer restarts
     from zero so the question you just picked gets a full turn instead
     of whatever was left of the previous one. */
  if (dotsEl) {
    dotsEl.addEventListener('click', (e) => {
      const dot = e.target.closest('.vex-faq-dot');
      if (!dot) return;
      e.stopPropagation();   // the bento itself handles click-to-focus
      const i = Number(dot.dataset.faq);
      if (!Number.isInteger(i) || i < 0 || i >= VEX_FAQS.length) return;
      wrapEl.classList.remove('is-fading');
      idx = i;
      paint(idx);
      startRotation();
    });
    dotsEl.addEventListener('dblclick', (e) => e.stopPropagation());
  }

  /* Arrow keys while this bento is maximized (see initFocusMode in
     script.js). Same move the dots make — jump straight there, no fade,
     and restart the rotation so the question just chosen gets a full turn
     — only relative, and wrapping at both ends. */
  registerSlideStepper(box, (delta) => {
    if (pane !== 'faq' || VEX_FAQS.length < 2) return false;
    wrapEl.classList.remove('is-fading');
    idx = ((idx + delta) % VEX_FAQS.length + VEX_FAQS.length) % VEX_FAQS.length;
    paint(idx);
    startRotation();
    return true;
  });

  paint(0);
  startRotation();
}

/* ---------- Clean-Up overlay ----------
   Full-board takeover in the same shape as Game Mode: hide every VEX
   bento, put the checklist on the right and a plain single-video Now
   Playing bento on the left. The work playlist pauses while it's up
   and resumes when it's dismissed.

   Called "packup" in the code because script.js already owns both
   `cleanup-mode-active` (the agenda board's own Clean Up mode) and
   `stow-mode-active` (the 7th Period Chromebook claw machine).
   ------------------------------------------------------------------ */

function initVexPackUp() {
  const boardGrid = document.getElementById('board-grid');
  const toggleBtn = document.getElementById('packup-toggle-btn');
  const embedEl = document.getElementById('vex-packup-embed');
  if (!boardGrid || !toggleBtn || !embedEl) return;

  let active = false;
  let packupPlayer = null;
  let building = false;

  async function ensurePlayer() {
    if (packupPlayer || building) return;
    building = true;

    const { videoId } = parseYouTubeUrl(VEX_PACKUP_SONG_URL);
    if (!videoId) { building = false; return; }

    embedEl.innerHTML = '<div id="vex-packup-player"></div>';
    const YT = await loadYouTubeIframeApi();

    packupPlayer = new YT.Player('vex-packup-player', {
      width: '100%',
      height: '100%',
      videoId,
      // loop on a single video only works if that video is also named as
      // a one-item playlist — otherwise YouTube ignores loop entirely
      playerVars: { autoplay: 1, rel: 0, mute: 1, loop: 1, playlist: videoId },
      events: {
        onReady: (e) => {
          e.target.setVolume(VEX_PACKUP_VOLUME);
          e.target.unMute();
          if (active) e.target.playVideo();
        }
      }
    });
    building = false;
  }

  function turnOn() {
    if (active) return;
    // never stack two full-board takeovers
    if (window.__gameMode && window.__gameMode.isActive()) window.__gameMode.turnOff();

    active = true;
    boardGrid.classList.add('packup-mode-active');
    toggleBtn.classList.add('is-active');

    if (window.__vexNowPlaying) window.__vexNowPlaying.pause();

    if (!packupPlayer) {
      ensurePlayer();
    } else {
      packupPlayer.seekTo(0);
      packupPlayer.playVideo();
    }

    requestAnimationFrame(() => requestAnimationFrame(fitAllBoxes));
  }

  function turnOff() {
    if (!active) return;
    active = false;
    boardGrid.classList.remove('packup-mode-active');
    toggleBtn.classList.remove('is-active');

    if (packupPlayer && packupPlayer.pauseVideo) packupPlayer.pauseVideo();
    if (window.__vexNowPlaying) window.__vexNowPlaying.resume();

    requestAnimationFrame(() => requestAnimationFrame(fitAllBoxes));
  }

  toggleBtn.addEventListener('click', () => (active ? turnOff() : turnOn()));

  // Game Mode has no hook for "something else is taking over", so wrap its
  // turnOn once. This covers both the toolbar button and vex.js's automatic
  // Game Mode during the Saturday Break.
  if (window.__gameMode && !window.__gameMode.__packupWrapped) {
    const originalTurnOn = window.__gameMode.turnOn;
    window.__gameMode.turnOn = function (...args) {
      turnOff();
      return originalTurnOn.apply(this, args);
    };
    window.__gameMode.__packupWrapped = true;
  }

  /* ---- Auto-trigger — VEX_PACKUP_AUTO_MINUTES before the end of the
     day's last build block, on club days only.

     The end comes from vex-sessions.json rather than a time written in
     here, so it follows whatever the session actually is: 16:00 on a
     Monday, 10:45 on a Saturday (the end of the second work period,
     before snack and dismissal). That is also the file the competition
     countdown reads, so the two can never disagree about when building
     stops.

     Fires once per date, so dismissing it by hand doesn't bring it
     straight back. A day with no session in the file — a holiday, a
     no-school Monday — never fires at all. ---- */

  let packupFiredForDate = null;

  async function autoCheck() {
    if (active) return;
    const data = await loadVexSessions();
    if (!data || !Array.isArray(data.sessions)) return;

    const pt = getPacificNow();
    if (packupFiredForDate === pt.isoDate) return;

    const session = data.sessions.find(s => s.date === pt.isoDate);
    if (!session) return;                       // not a club day
    const blocks = (data.blocks && data.blocks[session.kind]) || [];
    if (!blocks.length) return;

    const endsAt = vexPacificInstant(session.date, blocks[blocks.length - 1].end);
    const minutesLeft = (endsAt - Date.now()) / 60000;
    // the upper bound only; past the end there is nothing left to pack
    // up for, and a board opened that evening shouldn't fire on load
    if (minutesLeft > 0 && minutesLeft <= VEX_PACKUP_AUTO_MINUTES) {
      packupFiredForDate = pt.isoDate;
      turnOn();
    }
  }

  autoCheck();
  setInterval(autoCheck, 1000);

  window.__vexPackUp = { turnOn, turnOff, isActive: () => active };
}

/* ---------- boot ---------- */

/* ---------- Match score calculator ----------
   The third slide of the field bento.

   Rebuilt rather than embedded: roboticsmastery.com serves its
   calculator under "frame-ancestors 'self' *.marketing.ai
   *.myclickfunnels.com", so a browser will not put that page in a frame
   on this origin, and an iframe would be a blank box on the projector.
   The numbers below are the game's, not theirs.

   Two rule sets. VEX scores the bean bags alone; RECF scores them
   higher and adds parking. One table drives the labels, the arithmetic
   and the limits, so a rules change is one line here. ---- */
const VEX_CALC_RULES = {
  vex: {
    title: 'Level Up Calculator',
    points: { l4: 16, l3: 12, l2: 6, l1: 3, l0: 1 },
    parking: false,
  },
  recf: {
    title: 'Tier Takeover Calculator',
    points: { l4: 50, l3: 25, l2: 10, l1: 5, l0: 1 },
    parking: true,
  },
};

// highest level first, the way they stack on the field
const VEX_CALC_LEVELS = [
  { id: 'l4', name: 'Level 4', max: 6 },   // only six bean bags fit up there
  { id: 'l3', name: 'Level 3' },
  { id: 'l2', name: 'Level 2' },
  { id: 'l1', name: 'Level 1' },
  { id: 'l0', name: 'Level 0' },
];

const VEX_CALC_MAX_BAGS = 38;                       // all that are in the game
const VEX_CALC_PARKING = { points: 25, max: 2 };    // RECF only, one per robot

function initVexScoreCalculator() {
  const box = document.getElementById('box-calc');
  const levelsEl = document.getElementById('vex-calc-levels');
  const totalEl = document.getElementById('vex-calc-total');
  const errorsEl = document.getElementById('vex-calc-errors');
  const titleEl = document.getElementById('vex-calc-label');
  const resetBtn = document.getElementById('vex-calc-reset');
  const contentEl = box && box.querySelector('.box-content');
  if (!box || !levelsEl || !totalEl || !errorsEl) return;

  let mode = 'vex';
  const cells = {};

  function addCell(id, name, max) {
    const cell = document.createElement('div');
    cell.className = 'vex-calc-level';

    const nameEl = document.createElement('span');
    nameEl.className = 'vex-calc-level-name';
    nameEl.textContent = name;

    const ptsEl = document.createElement('span');
    ptsEl.className = 'vex-calc-level-pts';

    const input = document.createElement('input');
    input.type = 'number';
    input.className = 'vex-calc-input';
    input.min = '0';
    input.value = '0';
    input.inputMode = 'numeric';
    if (max != null) input.max = String(max);
    input.setAttribute('aria-label', name);

    cell.append(nameEl, ptsEl, input);
    levelsEl.appendChild(cell);
    cells[id] = { cell, input, ptsEl };
  }

  VEX_CALC_LEVELS.forEach(lvl => addCell(lvl.id, lvl.name, lvl.max));
  addCell('parking', 'Parking', VEX_CALC_PARKING.max);

  // a blank box is nought, and the spinners stop at nought, so nothing
  // here has to make sense of a negative pile of bean bags
  function count(id) {
    return Math.max(0, parseInt(cells[id].input.value, 10) || 0);
  }

  function ptsLabel(n) { return n + (n === 1 ? ' pt' : ' pts'); }

  function calculate() {
    const rules = VEX_CALC_RULES[mode];
    const bags = VEX_CALC_LEVELS.reduce((n, lvl) => n + count(lvl.id), 0);
    const parked = rules.parking ? count('parking') : 0;

    let score = VEX_CALC_LEVELS.reduce(
      (n, lvl) => n + count(lvl.id) * rules.points[lvl.id], 0);
    score += parked * VEX_CALC_PARKING.points;

    /* What the field cannot hold. Said as a sentence rather than a code,
       because the person reading it is twelve and the point is to learn
       the rule, not to be told the entry was rejected. */
    const problems = [];
    const l4Max = VEX_CALC_LEVELS[0].max;
    if (count('l4') > l4Max) {
      problems.push('Only ' + l4Max + ' bean bags fit on Level 4.');
    }
    if (bags > VEX_CALC_MAX_BAGS) {
      problems.push('There are only ' + VEX_CALC_MAX_BAGS +
                    ' bean bags in the game — that is ' + bags + '.');
    }
    if (rules.parking && parked > VEX_CALC_PARKING.max) {
      problems.push('Only ' + VEX_CALC_PARKING.max + ' robots can park.');
    }

    if (problems.length) {
      errorsEl.textContent = problems.join('  ');
      errorsEl.hidden = false;
      totalEl.textContent = 'Not possible';
      totalEl.classList.add('is-invalid');
    } else {
      errorsEl.hidden = true;
      totalEl.textContent = String(score);
      totalEl.classList.remove('is-invalid');
    }

    // the total changes width as it counts up; refit this box alone
    // rather than the whole board on every keystroke
    requestAnimationFrame(() => fitBoxText(contentEl));
  }

  function render() {
    const rules = VEX_CALC_RULES[mode];
    if (titleEl) titleEl.textContent = rules.title;
    box.querySelectorAll('.vex-calc-mode').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.mode === mode);
      btn.setAttribute('aria-pressed', String(btn.dataset.mode === mode));
    });
    VEX_CALC_LEVELS.forEach(lvl => {
      cells[lvl.id].ptsEl.textContent = ptsLabel(rules.points[lvl.id]);
    });
    cells.parking.ptsEl.textContent = ptsLabel(VEX_CALC_PARKING.points);
    // leaving a parked robot behind in the score when the rules no
    // longer have parking would be a quiet 25 points out of nowhere
    cells.parking.cell.hidden = !rules.parking;
    if (!rules.parking) cells.parking.input.value = '0';
    calculate();
  }

  /* Every control swallows its own click. A bento toggles maximized
     when clicked (initFocusMode), and typing a score into a box that
     blows up and shrinks again under the pointer is unusable. */
  Object.values(cells).forEach(({ input }) => {
    input.addEventListener('input', calculate);
    input.addEventListener('click', (e) => e.stopPropagation());
  });

  box.querySelectorAll('.vex-calc-mode').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (VEX_CALC_RULES[btn.dataset.mode]) {
        mode = btn.dataset.mode;
        render();
      }
    });
  });

  if (resetBtn) {
    resetBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      Object.values(cells).forEach(({ input }) => { input.value = '0'; });
      calculate();
    });
  }

  render();
}

document.addEventListener('DOMContentLoaded', () => {
  initVexClockOverride();
  initVexCountdown();
  initVexScrumBoard();
  initVexSaturdaySchedule();
  initVexScoreCalculator();
  initVexFaq();
  initVexNowPlaying();
  initVexPackUp();
  initVexBreakAutoGameMode();
});