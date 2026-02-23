'use strict';

/* ═══════════════════════════ STORAGE ════════════════════════════ */
const STORAGE_KEY = 'bse_vocab_v2';

function defaultProgress() {
  return { lp: {}, mistakes: {} };
}
function loadProgress() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || defaultProgress(); }
  catch { return defaultProgress(); }
}
function saveProgress(p) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
}

/* ═══════════════════════════ STATE ══════════════════════════════ */
let S = {
  mode: null,
  tIdx: null,
  topic: null,
  words: [],
  fcIdx: 0,
  fcSeen: new Set(),
  quizIdx: 0,
  quizScore: 0,
  quizMistakes: [],
};

/* ═══════════════════════════ DOM ════════════════════════════════ */
const $ = id => document.getElementById(id);

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(id).classList.add('active');
  window.scrollTo(0, 0);
}

/* ═══════════════════════════ AUDIO ══════════════════════════════ */
let _actx = null;

function getAudioCtx() {
  if (!_actx) _actx = new (window.AudioContext || window.webkitAudioContext)();
  if (_actx.state === 'suspended') _actx.resume();
  return _actx;
}

function tone(freq, type, dur, vol, delay) {
  vol   = vol   || 0.28;
  delay = delay || 0;
  const c = getAudioCtx();
  const o = c.createOscillator();
  const g = c.createGain();
  o.connect(g);
  g.connect(c.destination);
  o.type = type;
  o.frequency.value = freq;
  const t = c.currentTime + delay;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function playPop() {
  tone(750, 'sine', 0.07, 0.25, 0);
  tone(600, 'sine', 0.05, 0.1, 0.04);
}

function playDing() {
  tone(523, 'sine', 0.4,  0.28, 0);
  tone(659, 'sine', 0.4,  0.22, 0.1);
  tone(784, 'sine', 0.55, 0.18, 0.22);
}

function playBuzzer() {
  tone(200, 'sawtooth', 0.18, 0.25, 0);
  tone(160, 'sawtooth', 0.22, 0.2,  0.18);
  tone(120, 'sawtooth', 0.18, 0.15, 0.36);
}

/* ═══════════════════════════ SPEECH ═════════════════════════════ */
function speak(word) {
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(word);
  u.lang = 'en-US';
  u.rate = 0.88;
  u.pitch = 1;
  speechSynthesis.speak(u);
}

function speakCurrent() {
  if (S.words[S.fcIdx]) speak(S.words[S.fcIdx].word);
}

/* ═══════════════════════════ HELPERS ════════════════════════════ */
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function topicLabel(topic) {
  return topic.name.replace(/^\d+\.\s*/, '').trim();
}

function getDistractors(correctWord, count) {
  count = count || 3;
  let samePool = [];
  if (S.topic) {
    samePool = S.topic.words.map(w => w.word).filter(w => w !== correctWord);
  }
  const otherPool = VOCAB_DATA
    .flatMap(t => t.words.map(w => w.word))
    .filter(w => w !== correctWord && samePool.indexOf(w) === -1);

  const picked = shuffle(samePool).slice(0, count);
  if (picked.length < count) {
    picked.push.apply(picked, shuffle(otherPool).slice(0, count - picked.length));
  }
  return shuffle(picked).slice(0, count);
}

/* ═══════════════════════════ DASHBOARD ══════════════════════════ */
function renderDashboard() {
  const prog = loadProgress();

  const doneLessons = Object.values(prog.lp).filter(p => p.qDone).length;
  const totalWords  = VOCAB_DATA.reduce(function(s, t) { return s + t.words.length; }, 0);
  const scores      = Object.values(prog.lp)
    .filter(function(p) { return p.qDone && p.qTotal; })
    .map(function(p) { return p.qScore / p.qTotal * 100; });
  const avg = scores.length
    ? Math.round(scores.reduce(function(a, b) { return a + b; }, 0) / scores.length)
    : null;

  $('stat-done').textContent  = doneLessons + '/' + VOCAB_DATA.length;
  $('stat-words').textContent = totalWords;
  $('stat-avg').textContent   = avg !== null ? avg + '%' : '--';

  const allMistakes = Object.values(prog.mistakes).reduce(function(acc, arr) {
    return acc.concat(arr);
  }, []);
  const revBtn = $('review-btn');
  revBtn.classList.remove('hidden');
  if (allMistakes.length > 0) {
    revBtn.disabled = false;
    revBtn.classList.remove('btn-review-empty');
    $('review-count').textContent = allMistakes.length;
  } else {
    revBtn.disabled = true;
    revBtn.classList.add('btn-review-empty');
    $('review-count').textContent = '0';
  }

  const grid = $('lessons-grid');
  grid.innerHTML = '';

  VOCAB_DATA.forEach(function(topic, i) {
    const p   = prog.lp[topic.name] || {};
    const pct = p.qDone ? Math.round(p.qScore / p.qTotal * 100) : null;
    const mc  = (prog.mistakes[topic.name] || []).length;

    const card = document.createElement('div');
    card.className = 'lesson-card' + (p.qDone ? ' done' : p.fcDone ? ' fc-done' : '');

    const scoreHtml = pct !== null
      ? '<div class="lesson-score ' + (pct >= 80 ? 's-gold' : pct >= 50 ? 's-silver' : 's-bronze') + '">' + pct + '%</div>'
      : '';
    const errHtml = mc > 0 ? '<div class="lesson-err">!</div>' : '';

    card.innerHTML =
      '<div class="lesson-num">' + String(i + 1).padStart(2, '0') + '</div>' +
      '<div class="lesson-info">' +
        '<div class="lesson-name">' + topicLabel(topic) + '</div>' +
        '<div class="lesson-meta">' + topic.words.length + ' words' +
          (p.qDone ? ' &middot; ' + pct + '%' : p.fcDone ? ' &middot; FC &check;' : '') +
        '</div>' +
      '</div>' +
      scoreHtml + errHtml;

    card.onclick = function() { startLesson(i); };
    grid.appendChild(card);
  });

  showScreen('screen-dashboard');
}

/* ═══════════════════════════ FLASHCARD ══════════════════════════ */
function startLesson(tIdx) {
  S.mode  = 'fc';
  S.tIdx  = tIdx;
  S.topic = VOCAB_DATA[tIdx];
  S.words = shuffle(S.topic.words);
  S.fcIdx = 0;
  S.fcSeen = new Set();
  loadFlashcard();
  showScreen('screen-flashcard');
}

function loadFlashcard() {
  const w = S.words[S.fcIdx];
  S.fcSeen.add(S.fcIdx);

  $('fc-topic').textContent   = topicLabel(S.topic);
  $('fc-counter').textContent = (S.fcIdx + 1) + ' / ' + S.words.length;
  $('fc-seen').textContent    = 'Seen: ' + S.fcSeen.size + '/' + S.words.length;
  $('fc-img').src             = w.images[0];
  $('fc-img').alt             = w.word;
  $('fc-word').textContent    = w.word;
  $('fc-card-inner').classList.remove('flipped');

  const pct = Math.round(S.fcSeen.size / S.words.length * 100);
  $('fc-bar-fill').style.width = pct + '%';
}

function flipCard() {
  const inner = $('fc-card-inner');
  if (!inner.classList.contains('flipped')) {
    playPop();
    inner.classList.add('flipped');
    speak(S.words[S.fcIdx].word);
  } else {
    inner.classList.remove('flipped');
  }
}

function fcNext() {
  if (S.fcIdx < S.words.length - 1) {
    S.fcIdx++;
    loadFlashcard();
  }
}

function fcPrev() {
  if (S.fcIdx > 0) {
    S.fcIdx--;
    loadFlashcard();
  }
}

function proceedToQuiz() {
  const prog = loadProgress();
  if (!prog.lp[S.topic.name]) prog.lp[S.topic.name] = {};
  prog.lp[S.topic.name].fcDone = true;
  saveProgress(prog);
  startQuizMode(S.topic.words, S.tIdx, false);
}

/* ═══════════════════════════ QUIZ ═══════════════════════════════ */
function startQuizMode(words, tIdx, isReview) {
  S.mode        = isReview ? 'review' : 'quiz';
  S.tIdx        = tIdx;
  S.topic       = (isReview || tIdx === null) ? null : VOCAB_DATA[tIdx];
  S.words       = shuffle(words.slice());
  S.quizIdx     = 0;
  S.quizScore   = 0;
  S.quizMistakes = [];
  loadQuestion();
  showScreen('screen-quiz');
}

function loadQuestion() {
  if (S.quizIdx >= S.words.length) {
    showResults();
    return;
  }

  const w = S.words[S.quizIdx];
  const label = S.topic ? topicLabel(S.topic) : 'Review Mistakes';

  $('quiz-topic').textContent   = label;
  $('quiz-counter').textContent = (S.quizIdx + 1) + ' / ' + S.words.length;
  $('quiz-score').textContent   = '&#10003; ' + S.quizScore;
  $('quiz-img').src             = w.images[0];
  $('quiz-img').alt             = '';

  const distractors = getDistractors(w.word, 3);
  const options     = shuffle([w.word].concat(distractors));

  const cont = $('quiz-opts');
  cont.innerHTML = '';
  options.forEach(function(opt) {
    const btn = document.createElement('button');
    btn.className   = 'opt-btn';
    btn.textContent = opt;
    btn.onclick = function() { checkAnswer(opt, w.word, w); };
    cont.appendChild(btn);
  });

  $('quiz-feedback').className = 'quiz-feedback hidden';
  $('quiz-feedback').textContent = '';
  $('quiz-next-btn').classList.add('hidden');
}

function checkAnswer(chosen, correct, wordObj) {
  document.querySelectorAll('.opt-btn').forEach(function(b) {
    b.disabled = true;
    if (b.textContent === correct)               b.classList.add('correct');
    else if (b.textContent === chosen)           b.classList.add('wrong');
  });

  const fb = $('quiz-feedback');
  if (chosen === correct) {
    S.quizScore++;
    fb.textContent = 'Correct!';
    fb.className   = 'quiz-feedback fb-correct';
    playDing();
    speak(correct);
  } else {
    fb.textContent = 'Answer: ' + correct;
    fb.className   = 'quiz-feedback fb-wrong';
    playBuzzer();
    speak(correct);
    S.quizMistakes.push(Object.assign({}, wordObj, {
      _topicName: S.topic ? S.topic.name : (wordObj._topicName || '__review__')
    }));
  }

  $('quiz-next-btn').classList.remove('hidden');
  $('quiz-score').innerHTML = '&#10003; ' + S.quizScore;
}

function quizNext() {
  S.quizIdx++;
  loadQuestion();
}

/* ═══════════════════════════ RESULTS ════════════════════════════ */
function showResults() {
  const total = S.words.length;
  const score = S.quizScore;
  const pct   = Math.round(score / total * 100);

  $('res-icon').textContent    = pct >= 80 ? '\uD83C\uDFC6' : pct >= 50 ? '\uD83D\uDC4D' : '\uD83D\uDCAA';
  $('res-heading').textContent = pct >= 80 ? 'Excellent!' : pct >= 50 ? 'Good Job!' : 'Keep Practising!';
  $('res-score').textContent   = 'Score: ' + score + ' / ' + total + '  (' + pct + '%)';

  const prog = loadProgress();

  if (S.mode === 'quiz' && S.topic) {
    if (!prog.lp[S.topic.name]) prog.lp[S.topic.name] = {};
    prog.lp[S.topic.name].qDone  = true;
    prog.lp[S.topic.name].qScore = score;
    prog.lp[S.topic.name].qTotal = total;

    if (S.quizMistakes.length > 0) {
      prog.mistakes[S.topic.name] = S.quizMistakes;
    } else {
      delete prog.mistakes[S.topic.name];
    }
    saveProgress(prog);
  } else if (S.mode === 'review') {
    prog.mistakes = {};
    S.quizMistakes.forEach(function(w) {
      const tn = w._topicName || '__review__';
      if (!prog.mistakes[tn]) prog.mistakes[tn] = [];
      prog.mistakes[tn].push(w);
    });
    saveProgress(prog);
  }

  const mistDiv = $('res-mistakes');
  if (S.quizMistakes.length > 0) {
    const tags = S.quizMistakes.map(function(w) {
      return '<span>' + w.word + '</span>';
    }).join('');
    mistDiv.innerHTML =
      '<p class="mist-label">Words to practise (' + S.quizMistakes.length + '):</p>' +
      '<div class="mist-list">' + tags + '</div>';
    mistDiv.classList.remove('hidden');
  } else {
    mistDiv.classList.add('hidden');
  }

  showScreen('screen-results');
}

function retryQuiz() {
  if (S.mode === 'review') {
    startReview();
  } else if (S.topic) {
    startQuizMode(S.topic.words, S.tIdx, false);
  }
}

/* ═══════════════════════════ REVIEW MISTAKES ════════════════════ */
function startReview() {
  const prog = loadProgress();
  const allMistakes = Object.values(prog.mistakes).reduce(function(acc, arr) {
    return acc.concat(arr);
  }, []);
  if (!allMistakes.length) { renderDashboard(); return; }
  S.topic = null;
  startQuizMode(allMistakes, null, true);
}

/* ═══════════════════════════ BACK ═══════════════════════════════ */
function backToDashboard() {
  closeWordDetail();
  renderDashboard();
}

/* ═══════════════════════════ INDEX / SEARCH ═════════════════════ */

/* Build a flat sorted list of all words once */
var _allWordsFlat = null;
function getAllWordsFlat() {
  if (_allWordsFlat) return _allWordsFlat;
  var list = [];
  VOCAB_DATA.forEach(function(topic) {
    var label = topicLabel(topic);
    topic.words.forEach(function(w) {
      list.push({ word: w.word, image: w.images[0], topicName: label });
    });
  });
  list.sort(function(a, b) { return a.word.toLowerCase().localeCompare(b.word.toLowerCase()); });
  _allWordsFlat = list;
  return list;
}

var _currentFilter = 'all';

function showIndex() {
  _currentFilter = 'all';
  document.querySelectorAll('.filter-btn').forEach(function(b) { b.classList.remove('active'); });
  document.querySelectorAll('.filter-btn')[0].classList.add('active');
  $('search-input').value = '';
  $('search-clear').classList.add('hidden');
  renderIndex('');
  showScreen('screen-index');
  $('search-input').focus();
}

function setFilter(range, btn) {
  _currentFilter = range;
  document.querySelectorAll('.filter-btn').forEach(function(b) { b.classList.remove('active'); });
  btn.classList.add('active');
  renderIndex($('search-input').value.trim());
}

function onSearchInput() {
  var q = $('search-input').value.trim();
  $('search-clear').classList.toggle('hidden', q.length === 0);
  _currentFilter = 'all';
  document.querySelectorAll('.filter-btn').forEach(function(b) { b.classList.remove('active'); });
  document.querySelectorAll('.filter-btn')[0].classList.add('active');
  renderIndex(q);
}

function clearSearch() {
  $('search-input').value = '';
  $('search-clear').classList.add('hidden');
  $('search-input').focus();
  renderIndex('');
}

function letterInRange(letter, range) {
  if (range === 'all') return true;
  letter = letter.toUpperCase();
  if (range === 'A-F') return letter >= 'A' && letter <= 'F';
  if (range === 'G-L') return letter >= 'G' && letter <= 'L';
  if (range === 'M-R') return letter >= 'M' && letter <= 'R';
  if (range === 'S-Z') return letter >= 'S' && letter <= 'Z';
  return true;
}

function renderIndex(query) {
  var all  = getAllWordsFlat();
  var q    = query.toLowerCase();
  var list = all.filter(function(w) {
    var matchSearch = !q || w.word.toLowerCase().indexOf(q) !== -1 || w.topicName.toLowerCase().indexOf(q) !== -1;
    var matchFilter = letterInRange(w.word.charAt(0), _currentFilter);
    return matchSearch && matchFilter;
  });

  $('index-count').textContent = list.length + ' word' + (list.length !== 1 ? 's' : '');

  var container = $('index-list');
  container.innerHTML = '';

  if (list.length === 0) {
    container.innerHTML = '<div class="index-empty">No words found for "' + query + '"</div>';
    return;
  }

  /* If no search query, group by letter; otherwise flat grid */
  if (!q && _currentFilter !== 'all') {
    renderCards(container, list);
  } else if (!q) {
    var currentLetter = '';
    list.forEach(function(w) {
      var letter = w.word.charAt(0).toUpperCase();
      if (letter !== currentLetter) {
        currentLetter = letter;
        var heading = document.createElement('div');
        heading.className = 'index-letter-group';
        heading.innerHTML = '<div class="index-letter-heading">' + letter + '</div>';
        container.appendChild(heading);
      }
      container.appendChild(makeWordCard(w));
    });
  } else {
    renderCards(container, list);
  }
}

function renderCards(container, list) {
  list.forEach(function(w) { container.appendChild(makeWordCard(w)); });
}

function makeWordCard(w) {
  var card = document.createElement('div');
  card.className = 'index-word-card';
  card.innerHTML =
    '<img src="' + w.image + '" alt="' + w.word + '" loading="lazy" />' +
    '<div class="index-card-label">' +
      '<div class="index-card-word">' + w.word + '</div>' +
      '<div class="index-card-topic">' + w.topicName + '</div>' +
    '</div>';
  card.onclick = function() { openWordDetail(w); };
  return card;
}

/* ═══════════════════════════ WORD DETAIL OVERLAY ════════════════ */
function openWordDetail(w) {
  $('ov-img').src        = w.image;
  $('ov-img').alt        = w.word;
  $('ov-word').textContent  = w.word;
  $('ov-topic').textContent = w.topicName;
  $('word-overlay').classList.remove('hidden');
  speak(w.word);
}

function closeWordDetail() {
  $('word-overlay').classList.add('hidden');
  if (window.speechSynthesis) speechSynthesis.cancel();
}

function closeOverlay(e) {
  if (e.target === $('word-overlay')) closeWordDetail();
}

/* ═══════════════════════════ INIT ═══════════════════════════════ */
renderDashboard();
