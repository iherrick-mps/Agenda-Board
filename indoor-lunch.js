/* ============================================================
   Indoor Lunch page.

   Two independent widgets, both auto-starting on load with no
   student interaction:

   1) Big video box — plays the current show's video (not editable
      by students, unlike the Now Playing boxes elsewhere in the app):
      a random pick from a playlist, or a single video on loop. Starts at max volume,
      pinned to the best resolution YouTube reports (same
      getAvailableQualityLevels()-based approach as Theater Mode
      in script.js), and with captions on by default.

   2) Trivia bento — cycles a random question from the current
      show's pool: 30s showing the question + 4 choices,
      then 10s highlighting the correct one, then on to a new
      question. Never repeats a question twice in a row; reshuffles
      once every question in the pool has been shown.

   Depends on loadYouTubeIframeApi(), makeBestQualityPinner(), and
   ROTATE_SWAP_MS, all defined in script.js — load this file after
   script.js.
   ============================================================ */

/* ---------- Which show the board is running ----------
   One setting picks the video and the trivia pool together, chosen from
   the dropdown in the hover bar and remembered per device so the
   classroom machine keeps whatever was set last.

   A theme supplies EITHER a `playlist` (with roughly how many videos are
   in it, used only to pick a random starting point) or a single
   `videoId`, which is looped so an unattended board doesn't end up
   sitting on a stopped player for the rest of lunch.

   Adding another show is one entry here plus its trivia file — the
   dropdown is built from this object. ---- */
const LUNCH_THEMES = {
  scooby: {
    label: 'Scooby-Doo',
    triviaLabel: 'Scooby-Doo Trivia',
    trivia: 'scooby-trivia.json',
    playlist: 'PLTue1tY6L2toERPgcq30laM64vVd863F3',
    playlistLength: 163
  },
  gumball: {
    label: 'Gumball',
    triviaLabel: 'Gumball Trivia',
    trivia: 'gumball-trivia.json',
    // "Best Gumball Episodes!" on the official Cartoon Network channel,
    // 2h 6m. Length is here for the same reason playlistLength is above:
    // to pick a random starting point. Without one a single video opens
    // on the same scene every lunch, where the playlist gets a fresh
    // pick each load.
    videoId: '9xgN_532XTk',
    videoLength: 7567
  }
};
// how much of a single video must still be ahead of a random start —
// comfortably longer than a lunch period, so it never runs dry
const LUNCH_VIDEO_TAIL_SECONDS = 2400; // 40 minutes
const LUNCH_THEME_KEY = 'agendaBoard.lunchTheme';
const LUNCH_THEME_DEFAULT = 'scooby';

function lunchThemeKey() {
  try {
    const saved = localStorage.getItem(LUNCH_THEME_KEY);
    if (saved && LUNCH_THEMES[saved]) return saved;
  } catch (e) { /* storage disabled — the default it is */ }
  return LUNCH_THEME_DEFAULT;
}

function lunchTheme() {
  return LUNCH_THEMES[lunchThemeKey()];
}

/* Fills the dropdown from LUNCH_THEMES and reloads on a change. A reload
   rather than a live swap: the YouTube player is built once and the
   trivia loop owns an interval and a shuffled queue, so starting the
   page over is both shorter and safer than unpicking all of that, and
   switching shows is a once-a-lunch action, not something anyone does
   mid-episode. */
function initIndoorLunchThemePicker() {
  const sel = document.getElementById('lunch-theme-select');
  if (!sel) return;
  const current = lunchThemeKey();

  sel.innerHTML = '';
  Object.keys(LUNCH_THEMES).forEach((key) => {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = LUNCH_THEMES[key].label;
    if (key === current) opt.selected = true;
    sel.appendChild(opt);
  });

  sel.addEventListener('change', () => {
    if (!LUNCH_THEMES[sel.value]) return;
    try { localStorage.setItem(LUNCH_THEME_KEY, sel.value); }
    catch (e) { /* storage disabled — this one load only */ }
    location.reload();
  });
}

/* ---------- Big video box ---------- */

async function initIndoorLunchVideo() {
  const embedContainer = document.getElementById('lunchvideo-embed');
  const messageEl = document.getElementById('lunchvideo-message');
  if (!embedContainer) return;

  embedContainer.innerHTML = '<div id="lunchvideo-player"></div>';

  const theme = lunchTheme();
  const YT = await loadYouTubeIframeApi();

  // vq is only a hint (YouTube may ignore it outright) — pinBestQuality
  // below does the real work, same as Theater Mode.
  const playerVars = {
    autoplay: 1,
    mute: 1,   // muted autoplay is allowed without a click; unmuted in onReady
    rel: 0,
    vq: 'hd1080',
    cc_load_policy: 1, // captions/subtitles on by default when available
    cc_lang_pref: 'en',
    hl: 'en'
  };

  if (theme.playlist) {
    playerVars.listType = 'playlist';
    playerVars.list = theme.playlist;
    playerVars.index = Math.floor(Math.random() * (theme.playlistLength || 1));
  } else {
    // the video itself goes in the Player options below, not here —
    // playerVars become query params on the embed, and videoId is not
    // one of them. Looping a single video takes both of these: `loop`
    // alone is ignored unless `playlist` names the video to loop over.
    playerVars.loop = 1;
    playerVars.playlist = theme.videoId;

    /* Drop in at a random point, so the board isn't replaying the same
       opening every lunch. The tail is held back so a late start can't
       run out mid-period: a lunch is about half an hour, and leaving
       LUNCH_VIDEO_TAIL_SECONDS of runway keeps the pick comfortably
       clear of the end. A video too short to spare that just starts at
       the beginning. */
    const runway = (theme.videoLength || 0) - LUNCH_VIDEO_TAIL_SECONDS;
    playerVars.start = runway > 0 ? Math.floor(Math.random() * runway) : 0;
  }

  const pinBestQuality = makeBestQualityPinner();

  new YT.Player('lunchvideo-player', {
    width: '100%',
    height: '100%',
    ...(theme.videoId ? { videoId: theme.videoId } : {}),
    playerVars,
    events: {
      onReady: (e) => {
        e.target.setVolume(100);
        e.target.unMute();
        pinBestQuality(e.target);
      },
      onStateChange: (e) => {
        // quality levels aren't reported until playback is underway
        if (e.data === YT.PlayerState.PLAYING) pinBestQuality(e.target);
      },
      // fires when YouTube's adaptive streaming moves the video —
      // our cue to put it back up top
      onPlaybackQualityChange: (e) => pinBestQuality(e.target),
      onError: () => {
        if (messageEl) {
          messageEl.textContent = 'This video isn\u2019t available right now \u2014 reload the page for another pick.';
        }
      }
    }
  });
}

/* ---------- Trivia bento ---------- */

const TRIVIA_QUESTION_SECONDS = 30;
const TRIVIA_ANSWER_SECONDS = 10;
const TRIVIA_LETTERS = ['A', 'B', 'C', 'D'];

let triviaListPromise = null;
function loadTriviaList() {
  if (!triviaListPromise) {
    triviaListPromise = fetch(lunchTheme().trivia)
      .then(r => r.ok ? r.json() : [])
      .catch(() => []);
  }
  return triviaListPromise;
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// Fisher-Yates shuffle of [0..n). If the freshly-shuffled order would
// open on the same question that just finished (avoidFirst), swap it
// out of the lead slot so a reshuffle never plays one question twice
// in a row.
function shuffledIndices(n, avoidFirst) {
  const arr = Array.from({ length: n }, (_, i) => i);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (avoidFirst !== null && arr.length > 1 && arr[0] === avoidFirst) {
    [arr[0], arr[1]] = [arr[1], arr[0]];
  }
  return arr;
}

async function initIndoorLunchTrivia() {
  const box = document.getElementById('trivia-box');
  const questionEl = document.getElementById('trivia-question');
  const optionsEl = document.getElementById('trivia-options');
  const phaseLabelEl = document.getElementById('trivia-phase-label');
  const timerEl = document.getElementById('trivia-timer');
  if (!box || !questionEl || !optionsEl) return;

  const theme = lunchTheme();
  const labelEl = document.getElementById('trivia-box-label');
  if (labelEl) labelEl.textContent = theme.triviaLabel;

  const list = await loadTriviaList();
  if (!list.length) {
    questionEl.textContent = `Add questions to ${theme.trivia} to use Trivia.`;
    optionsEl.innerHTML = '';
    return;
  }

  let queue = shuffledIndices(list.length, null);
  let queuePos = 0;
  let lastIndex = null;
  let currentItem = null;
  let phase = 'question'; // 'question' | 'answer'
  let secondsLeft = TRIVIA_QUESTION_SECONDS;
  let swapHandle = null;

  function nextQuestionIndex() {
    if (queuePos >= queue.length) {
      queue = shuffledIndices(list.length, lastIndex);
      queuePos = 0;
    }
    const idx = queue[queuePos];
    queuePos += 1;
    lastIndex = idx;
    return idx;
  }

  function renderQuestionPhase() {
    currentItem = list[nextQuestionIndex()];
    questionEl.textContent = currentItem.q;
    optionsEl.innerHTML = currentItem.options.map((opt, i) => `
      <div class="trivia-option" data-idx="${i}">
        <span class="opt-letter">${TRIVIA_LETTERS[i]}</span>
        <span class="opt-text">${escapeHtml(opt)}</span>
      </div>
    `).join('');
    if (phaseLabelEl) phaseLabelEl.textContent = 'Question';
  }

  function renderAnswerPhase() {
    optionsEl.querySelectorAll('.trivia-option').forEach((el) => {
      const idx = Number(el.dataset.idx);
      const isCorrect = idx === currentItem.correctIndex;
      el.classList.toggle('is-correct', isCorrect);
      el.classList.toggle('is-dimmed', !isCorrect);
    });
    if (phaseLabelEl) phaseLabelEl.textContent = 'Answer';
  }

  function phaseSeconds(p) {
    return p === 'question' ? TRIVIA_QUESTION_SECONDS : TRIVIA_ANSWER_SECONDS;
  }

  // same fade-out-swap-fade-in shape as the main board's rotating
  // bentos (see createRotator() in script.js) — ROTATE_SWAP_MS must
  // match the .box-rot transition duration in styles.css. The phase
  // changes only when the new text lands, so a swap dropped mid-fade
  // leaves the bento consistent with what's on screen.
  function swapTo(nextPhase) {
    clearTimeout(swapHandle);
    box.classList.add('is-swapping');
    secondsLeft = phaseSeconds(nextPhase);
    swapHandle = setTimeout(() => {
      // focused during the fade — fade back in on what's already there
      // and give it a full turn rather than swapping the question out
      // from under someone who just leaned in
      if (isBoxFocused(box)) {
        box.classList.remove('is-swapping');
        secondsLeft = phaseSeconds(phase);
        paintTimer();
        return;
      }
      phase = nextPhase;
      if (phase === 'answer') renderAnswerPhase(); else renderQuestionPhase();
      requestAnimationFrame(() => requestAnimationFrame(() => {
        box.classList.remove('is-swapping');
      }));
    }, ROTATE_SWAP_MS);
  }

  function paintTimer() {
    if (timerEl) timerEl.textContent = secondsLeft;
  }

  /* Clicking a bento blows it up to fill the screen (initFocusMode in
     script.js). While this one is up someone is reading the question,
     so the countdown holds where it is and the answer waits — a
     question that vanishes mid-read is worse than one that lingers. */
  function tick() {
    if (isBoxFocused(box)) return;
    secondsLeft -= 1;
    if (secondsLeft <= 0) {
      swapTo(phase === 'question' ? 'answer' : 'question');
    }
    paintTimer();
  }

  // first render — nothing to fade from yet
  renderQuestionPhase();
  if (timerEl) timerEl.hidden = false;
  paintTimer();
  setInterval(tick, 1000);
}

document.addEventListener('DOMContentLoaded', () => {
  initIndoorLunchThemePicker();
  initIndoorLunchVideo();
  initIndoorLunchTrivia();
});
