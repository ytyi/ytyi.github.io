'use strict';

const root = document.documentElement;
const byId = id => document.getElementById(id);
const theme = byId('theme');
const prefersDark = matchMedia('(prefers-color-scheme: dark)');
function setTheme(dark) {
  root.dataset.theme = dark ? 'dark' : 'light';
  theme.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
}
setTheme(root.dataset.theme ? root.dataset.theme === 'dark' : prefersDark.matches);
theme.addEventListener('click', () => {
  setTheme(root.dataset.theme !== 'dark');
  try { localStorage.setItem('ty-theme', root.dataset.theme); } catch { /* Keep the current choice in this page. */ }
});
prefersDark.addEventListener('change', event => {
  try { if (localStorage.getItem('ty-theme')) return; } catch { /* Use the system preference. */ }
  setTheme(event.matches);
});

const menu = byId('menu');
const navigation = byId('section-links');
function setMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  navigation.classList.toggle('open', open);
}
matchMedia('(max-width: 760px)').addEventListener('change', () => setMenu(false));
menu.addEventListener('click', event => {
  const open = menu.getAttribute('aria-expanded') !== 'true';
  setMenu(open);
  if (open && event.detail === 0) navigation.querySelector('a').focus();
});
document.addEventListener('click', event => {
  if (menu.contains(event.target)) return;
  if (!navigation.contains(event.target) || event.target.closest('a')) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    menu.focus();
  }
});
for (const details of document.querySelectorAll('details')) {
  const summary = details.querySelector('summary');
  const sync = () => summary.setAttribute('aria-expanded', String(details.open));
  sync();
  details.addEventListener('toggle', sync);
}

let toastTimer;
function announce(message) {
  clearTimeout(toastTimer);
  byId('status').textContent = message;
  toastTimer = setTimeout(() => { byId('status').textContent = ''; }, 2600);
}
async function copyText(value) {
  try { await navigator.clipboard.writeText(value); return true; } catch { /* Try the selection-based clipboard. */ }
  const previous = document.activeElement;
  const field = document.createElement('textarea');
  field.value = value;
  field.style.cssText = 'position:fixed;left:-10000px;top:0';
  document.body.append(field);
  field.select();
  try { return document.execCommand('copy'); } catch { return false; }
  finally { field.remove(); previous?.focus({ preventScroll: true }); }
}
for (const button of document.querySelectorAll('[data-copy]')) {
  let timer;
  button.addEventListener('click', async () => {
    const copied = await copyText(byId(button.dataset.copy).textContent);
    announce(copied ? 'BibTeX copied' : 'Select the citation to copy it manually.');
    if (copied) {
      clearTimeout(timer);
      button.textContent = 'Copied';
      timer = setTimeout(() => { button.textContent = 'Copy BibTeX'; }, 2200);
    }
  });
}

// The interval is sufficient. The paper gives no per-distance count outside it.
function setupCertificate() {
  const slider = byId('distance');
  const routes = [byId('north'), byId('south')];
  const lines = document.querySelectorAll('.travel');
  const markers = document.querySelectorAll('.endpoint');
  const score = byId('passed');

  function draw() {
    const metres = Number(slider.value);
    const certified = metres >= 29.67 && metres <= 82.49;
    const label = metres.toFixed(2) + ' m';
    byId('metres').textContent = label;
    score.textContent = certified ? '60 / 60' : 'Uncertified';
    score.classList.toggle('outside', !certified);
    slider.setAttribute('aria-valuetext', label + (certified ? ', 60 of 60 paired histories pass' : ', outside the certified interval'));
    routes.forEach((route, i) => {
      const length = route.getTotalLength();
      const position = length * metres / Number(slider.max);
      const point = route.getPointAtLength(position);
      markers[i].setAttribute('cx', point.x);
      markers[i].setAttribute('cy', point.y);
      lines[i].setAttribute('stroke-dasharray', position + ' ' + length);
    });
  }
  slider.addEventListener('input', draw);
  draw();
}

// Each tab group owns its own panel IDs. A shared URL restores both the
// selected tab and the relevant part of the page, even after a reload.
function setupTabs(tablist) {
  const tabs = [...tablist.querySelectorAll('[role="tab"]')];
  const panels = tabs.map(tab => byId(tab.getAttribute('aria-controls')));
  const stage = tablist.parentElement;

  function show(index) {
    tabs.forEach((tab, i) => {
      const active = i === index;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      panels[i].hidden = !active;
      if (!active) panels[i].querySelectorAll('video').forEach(video => video.pause());
    });
  }

  function activate(index) {
    show(index);
    const hash = '#' + panels[index].id;
    if (location.hash !== hash) history.pushState(null, '', hash);
    tabs[index].focus({preventScroll: true});
    const box = stage.getBoundingClientRect();
    if (box.bottom > innerHeight && box.top > 95) {
      stage.scrollIntoView({block: 'nearest'});
    }
  }

  function followLink() {
    const target = location.hash.slice(1);
    const index = panels.findIndex(panel => panel.id === target);
    if (index >= 0) {
      show(index);
      stage.scrollIntoView({block: 'start'});
    } else if (!target || target === stage.id || target === stage.parentElement.id) {
      show(0);
    }
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activate(index));
    tab.addEventListener('keydown', event => {
      const last = tabs.length - 1;
      const next = {
        ArrowRight: (index + 1) % tabs.length,
        ArrowLeft: (index + last) % tabs.length,
        Home: 0, End: last
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      activate(next);
    });
  });
  show(0);
  window.addEventListener('hashchange', followLink);
  followLink();
}

const frameDescriptions = {
  plan: {
    turn: 'Right turn with green candidate paths and a red recorded path.',
    junction: 'Multiple predicted left-turn paths at an intersection. Red marks the recorded path.',
    straight: 'Straight-ahead candidate plans aligned with the red recorded path at a traffic light.'
  },
  crossing: {
    9: 'The simulated car approaches an intersection with the pedestrian by the sidewalk.',
    10: 'The pedestrian steps into the road from the right.',
    11: 'A pedestrian crosses the lane ahead of the vehicle.',
    13: 'The pedestrian has reached the opposite lane. The traffic light inset is red.',
    17: 'The pedestrian is no longer visible in the lane. The signal remains red.'
  }
};

// Update synchronized views together. Never pair a late frame with an earlier one.
function setupFrames(figure) {
  const images = [...figure.querySelectorAll('img[data-series]')];
  const buttons = [...figure.querySelectorAll('button[data-frame]')];
  const wipe = figure.querySelector('.wipe');
  const notice = document.createElement('p');
  notice.className = 'frame-error';
  notice.setAttribute('role', 'status');
  notice.hidden = true;
  figure.querySelector('figcaption').before(notice);
  function unavailable() {
    notice.hidden = false;
    notice.textContent = 'Image unavailable. Choose another sample or follow the source link below.';
    if (wipe) {
      wipe.hidden = true;
      byId('center-wipe').disabled = true;
    }
  }
  images.forEach(image => {
    image.addEventListener('error', unavailable);
    if (image.complete && !image.naturalWidth) unavailable();
  });
  let requested;
  async function select(button) {
    requested = button;
    const frame = button.dataset.frame;
    const next = images.map(image => {
      const source = image.dataset.series;
      const candidate = new Image();
      candidate.src = new URL(source + '-' + frame + '.webp', image.src).href;
      if (source === 'original' || source === 'bus') {
        const description = source === 'bus' ? 'Bus added after generation' : 'Original forecast';
        candidate.alt = description + ', sampled at ' + frame + (frame === '1' ? ' second.' : ' seconds.');
      } else {
        candidate.alt = frameDescriptions[source][frame];
      }
      return candidate;
    });
    try {
      await Promise.all(next.map(image => image.decode()));
    } catch {
      if (requested === button) announce('The sample could not load. Select it again to retry.');
      return;
    }
    if (requested !== button) return;
    images.forEach((image, i) => {
      image.src = next[i].src;
      image.alt = next[i].alt;
    });
    notice.hidden = true;
    if (wipe) {
      wipe.hidden = false;
      byId('center-wipe').disabled = false;
    }
    buttons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  }
  buttons.forEach(button => button.addEventListener('click', () => select(button)));
}

function setupFilm() {
  const dialog = byId('film-dialog');
  if (typeof dialog.showModal !== 'function') return;
  const trigger = byId('watch-film');
  const film = dialog.querySelector('video');
  const chapters = [...dialog.querySelectorAll('[data-start]')];
  const cues = [...dialog.querySelectorAll('[data-cue]')];
  setupTransport(film);

  function play() {
    film.play().catch(error => {
      if (error.name === 'NotAllowedError') byId('film-play').focus();
    });
  }
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    byId('pose-pair').pause();
    if (!film.poster) film.poster = film.dataset.poster;
    dialog.showModal();
    dialog.scrollTop = 0;
    if (!film.hidden) play();
  });
  dialog.querySelector('.film-head button').addEventListener('click', () => dialog.close());
  dialog.querySelector('a[href="#sources"]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => film.pause());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
  chapters.forEach(button => button.addEventListener('click', () => {
    film.currentTime = Number(button.dataset.start);
    play();
  }));
  film.addEventListener('timeupdate', () => {
    const cue = cues.filter(text => Number(text.dataset.cue) <= film.currentTime).pop();
    cues.forEach(text => { text.hidden = text !== cue; });
    const active = chapters.filter(button => Number(button.dataset.start) <= film.currentTime).pop();
    chapters.forEach(button => {
      if (button === active) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      film.pause();
      byId('pose-pair').pause();
    }
  });
}

// These wide comparisons carry measurements near the bottom of the image.
// Keep controls below the frame, with native controls for full-screen playback.
function setupTransport(video) {
  const bar = video.nextElementSibling;
  const failure = byId(video.id + '-error');
  const retry = failure.querySelector('button');
  const dialog = video.closest('dialog');
  const toggle = bar.querySelector('button');
  const seek = bar.querySelector('input');
  const clock = bar.querySelector('output');
  const open = bar.querySelector('a');
  const total = Number(seek.max);
  const playLabel = toggle.textContent;
  const stamp = time => total < 10 ? time.toFixed(1) + ' s' : '0:' + String(Math.floor(time)).padStart(2, '0');
  let pendingTime = null;
  function setUnavailable(unavailable) {
    video.hidden = bar.hidden = unavailable;
    failure.hidden = !unavailable;
    if (dialog) {
      dialog.querySelector('.chapters').hidden = unavailable;
      byId('film-caption').hidden = unavailable;
      if (unavailable) dialog.querySelector('details').open = true;
    }
  }
  if (!video.canPlayType('video/mp4')) {
    retry.hidden = true;
    setUnavailable(true);
    return;
  }
  // A failed <source> fires a non-bubbling error. Capture both source and
  // decoder failures, keeping the transcript and project links reachable.
  video.addEventListener('error', () => {
    pendingTime = null;
    setUnavailable(true);
  }, true);
  retry.addEventListener('click', () => {
    setUnavailable(false);
    toggle.focus({preventScroll: true});
    video.load();
    playOrPause();
  });
  function refresh() {
    const t = pendingTime ?? video.currentTime;
    const label = video.ended ? 'Replay' : video.paused ? playLabel : 'Pause';
    if (label !== toggle.textContent) toggle.textContent = label;
    seek.value = t;
    clock.textContent = stamp(t);
    seek.setAttribute('aria-valuetext', t.toFixed(1) + ' of ' + total + ' seconds');
  }
  function playOrPause() {
    if (!video.paused) video.pause();
    else video.play().catch(error => {
      if (error.name !== 'AbortError') video.controls = true;
      refresh();
    });
  }
  function syncControls() {
    video.controls = document.fullscreenElement === video || !!video.webkitDisplayingFullscreen;
  }
  syncControls();
  toggle.addEventListener('click', playOrPause);
  video.addEventListener('click', () => { if (!video.controls) playOrPause(); });
  seek.addEventListener('input', () => {
    video.pause();
    const t = Number(seek.value);
    if (video.readyState === HTMLMediaElement.HAVE_NOTHING) {
      pendingTime = t;
      video.preload = 'auto';
      if (video.networkState !== HTMLMediaElement.NETWORK_LOADING) video.load();
    } else video.currentTime = t;
    refresh();
  });
  video.addEventListener('loadedmetadata', () => {
    if (pendingTime === null) return;
    video.currentTime = pendingTime;
    pendingTime = null;
    refresh();
  });
  open.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (video.readyState === HTMLMediaElement.HAVE_NOTHING) return;
    if (video.requestFullscreen && document.fullscreenEnabled) {
      event.preventDefault();
      video.requestFullscreen().catch(() => { location.href = open.href; });
    } else if (video.webkitEnterFullscreen) {
      event.preventDefault();
      video.webkitEnterFullscreen();
    }
  });
  document.addEventListener('fullscreenchange', syncControls);
  video.addEventListener('webkitbeginfullscreen', syncControls);
  video.addEventListener('webkitendfullscreen', syncControls);
  for (const event of ['timeupdate', 'play', 'pause', 'ended', 'seeked']) {
    video.addEventListener(event, refresh);
  }
  refresh();
}

function setupCurve() {
  // Read the visible table so the plotted values and the accessible data agree.
  const rows = Array.from(byId('fresh-data').tBodies[0].rows, row =>
    Array.from(row.cells, cell => Number(cell.textContent))
  );
  const slider = byId('age');
  const graph = document.querySelector('.plot');
  const pointLayer = byId('curve-points');
  const x = index => 40 + 99 * index;
  const y = score => 30 + (92 - score) * 17;
  const line = col => rows.map((row, i) => [x(i), y(row[col])]);
  const live = line(1);
  const masked = line(2);
  byId('live-line').setAttribute('d', 'M' + live.join('L'));
  byId('masked-line').setAttribute('d', 'M' + masked.join('L'));
  byId('gap-area').setAttribute('d', 'M' + live.concat([...masked].reverse()).join('L') + 'Z');

  for (const [series, points] of [live, masked].entries()) {
    for (const [cx, cy] of points) {
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', cx);
      circle.setAttribute('cy', cy);
      circle.setAttribute('r', 4);
      circle.setAttribute('class', series === 0 ? 'dot-on' : 'dot-off');
      pointLayer.append(circle);
    }
  }
  function inspect(index) {
    const [age, on, off, gap] = rows[index].map(number => number.toFixed(1));
    slider.value = index;
    const output = age + ' s · Live ' + on + ' · Masked ' + off + ' · Gap ' + gap;
    byId('live-values').textContent = output;
    slider.setAttribute('aria-valuetext', output);
    const guide = byId('cursor-line');
    guide.setAttribute('x1', x(index));
    guide.setAttribute('x2', x(index));
    [...pointLayer.children].forEach((point, i) => {
      point.setAttribute('r', i % rows.length === index ? 5.5 : 3.5);
    });
  }
  function hover(event) {
    const box = graph.getBoundingClientRect();
    const coordinate = (event.clientX - box.left) * 460 / box.width;
    const index = Math.round((coordinate - x(0)) / 99);
    if (index >= 0 && index < rows.length && index !== Number(slider.value)) inspect(index);
  }
  slider.addEventListener('input', () => inspect(Number(slider.value)));
  graph.addEventListener('pointermove', event => {
    if (event.pointerType === 'mouse' && !event.buttons) hover(event);
  });
  graph.addEventListener('click', hover);
  inspect(Number(slider.value));
}

// Theorem 1. Rows block straight/turn, columns request turn/straight.
// Use integer decimetres so strict inequalities remain exact on a slider tick.
function fourWay(scores) {
  const [a, b, c, d] = scores;
  const u = (a + b + c + d) / 4;
  const P = (a + b - c - d) / 4;
  const Q = (a - b + c - d) / 4;
  const J = (a - b - c + d) / 4;
  const small = Math.min(Math.abs(P), Math.abs(Q));
  const large = Math.max(Math.abs(P), Math.abs(Q));
  const minGo = Math.min(a, d);
  const maxWait = Math.max(b, c);
  return {
    u, P, Q, J, small, large, minGo, maxWait,
    exclusion: Math.abs(J) - small,
    margin: J - large,
    passed: [a, -b, -c, d].filter(value => value > 0).length
  };
}

function setupInteraction() {
  const cells = [...document.querySelectorAll('.matrix button')];
  const labels = cells.map(cell => cell.getAttribute('aria-label'));
  const presets = [...document.querySelectorAll('[data-stop]')];
  const progress = byId('forward');
  const path = byId('requested-path');
  const track = document.querySelector('.axis-track');
  const plots = {
    late: [30, 10, 10, 30],
    early: [10, -10, -10, 10],
    bias: [50, -50, 10, -10]
  };
  const line = 60;
  let scores;
  let selected = cells.findIndex(cell => cell.getAttribute('aria-pressed') === 'true');
  const metres = dm => String(dm / 10).replace('-', '−');
  const signed = dm => (dm > 0 ? '+' : '') + metres(dm);
  const position = dm => (100 * (dm + line) / 120) + '%';

  function showCheck(id, expression, value, yes, no) {
    const row = byId(id);
    const relation = value > 0 ? ' > 0' : value < 0 ? ' < 0' : '';
    row.dataset.pass = String(value > 0);
    row.querySelector('span').textContent = value > 0 ? yes : no;
    row.querySelector('strong').textContent = expression + ' = ' + metres(value) + relation;
  }

  function drawBounds(stats) {
    const {minGo, maxWait, margin, passed} = stats;
    byId('max-wait').textContent = signed(maxWait) + ' m';
    byId('min-go').textContent = signed(minGo) + ' m';
    track.style.setProperty('--wait-at', position(maxWait));
    track.style.setProperty('--go-at', position(minGo));
    track.dataset.feasible = String(margin > 0);
    const t = metres((minGo + maxWait) / 2);
    const explanation = byId('threshold-explanation');
    const lesson = byId('case-lesson');
    if (margin > 0) {
      explanation.textContent = 'A shared threshold can lie strictly between ' + signed(maxWait) +
        ' m and ' + signed(minGo) + ' m. The midpoint is ' + t + ' m.';
      lesson.textContent = passed === 4
        ? 'The fixed threshold of zero already works. Both blocked requests stop short of the line, and both open requests cross it.'
        : 'The scores can be separated. Moving the threshold to ' + t + ' m would fix all four decisions. At zero, ' + passed + ' of 4 pass.';
    } else {
      explanation.textContent = margin === 0
        ? 'The scores tie at ' + signed(minGo) + ' m. A tie cannot satisfy both strict inequalities.'
        : 'A shared threshold would have to be above ' + signed(maxWait) + ' m and below ' + signed(minGo) + ' m at the same time.';
      lesson.textContent = stats.exclusion > 0
        ? 'The interaction rules out every monotone transformation of an additive score. Even so, changing the threshold alone cannot recover all four decisions.'
        : 'A monotone transformation of an additive score can explain this table. No single threshold separates the required decisions.';
    }
  }

  function updatePanel() {
    const stats = fourWay(scores);
    cells.forEach((cell, i) => {
      const stop = cell.dataset.block === cell.dataset.request;
      const correct = stop ? scores[i] < 0 : scores[i] > 0;
      const value = signed(scores[i]) + ' m';
      cell.querySelector('small').textContent = value;
      cell.dataset.correct = String(correct);
      cell.setAttribute('aria-label', labels[i] + ', Y = ' + value + (correct ? ', pass' : ', fail'));
    });
    const {u, P, Q, J, small, large, passed} = stats;
    byId('panel-score').textContent = passed + ' / 4 correct at zero · J = ' + metres(J) + ' m';
    byId('model-terms').textContent = 'u = ' + metres(u) + ' · P = ' + metres(P) +
      ' · Q = ' + metres(Q) + ' · J = ' + metres(J) + ' · ℓ = ' + metres(small) + ' · L = ' + metres(large) + ' (m)';
    showCheck('monotone-check', '|J| − ℓ', stats.exclusion, 'Monotone-additive excluded', 'Monotone-additive possible');
    showCheck('threshold-check', 'J − L', stats.margin, 'A shared threshold works', 'Any threshold fails');
    drawBounds(stats);
    presets.forEach(button => {
      const active = plots[button.dataset.stop].every((value, i) => value === scores[i]);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  function drawCar() {
    const {block, request} = cells[selected].dataset;
    const wait = block === request;
    const score = scores[selected];
    const forward = (score + line) / 10;
    const target = wait ? 'WAIT' : 'GO';
    const correct = wait ? score < 0 : score > 0;
    const outcome = score === 0 ? 'On the line · Fail' : (correct ? 'Pass' : 'Fail');
    byId('forward-value').textContent = forward.toFixed(1) + ' m';
    byId('test-margin').textContent = 'Y = ' + signed(score) + ' m · ' + outcome;
    byId('action-result').textContent = 'Target ' + target + '. The requested exit is ' + (wait ? 'blocked.' : 'clear.');
    progress.setAttribute('aria-valuetext', forward.toFixed(1) + ' metres, ' + outcome + ' for ' + target);

    // The paths share the initial forward axis, 18 drawing units per metre.
    // The turn is monotone in x, so the forward distance locates a unique point.
    const desiredX = 28 + 18 * forward;
    let low = 0;
    let high = path.getTotalLength();
    for (let i = 0; i < 16; i++) {
      const mid = (low + high) / 2;
      if (path.getPointAtLength(mid).x < desiredX) low = mid;
      else high = mid;
    }
    const point = path.getPointAtLength(high);
    byId('test-car').setAttribute('transform', 'translate(' + point.x + ' ' + point.y + ')');
  }

  function choose(i) {
    selected = i;
    progress.value = (scores[i] + line) / 10;
    cells.forEach((cell, index) => cell.setAttribute('aria-pressed', String(index === i)));
    const {block, request} = cells[i].dataset;
    byId('blocker').setAttribute('transform', block === 'straight' ? 'translate(208 120)' : 'translate(208 46)');
    path.setAttribute('d', request === 'straight' ? 'M28 120H260' : 'M28 120H44C93 120 103 46 171 46H260');
    drawCar();
  }

  function applyExample(key) {
    scores = [...plots[key]];
    updatePanel();
    choose(selected);
  }
  cells.forEach((button, i) => {
    button.append(document.createElement('small'));
    button.disabled = false;
    button.addEventListener('click', () => choose(i));
  });
  presets.forEach(button => button.addEventListener('click', () => applyExample(button.dataset.stop)));
  progress.addEventListener('input', () => {
    scores[selected] = Math.round(Number(progress.value) * 10) - line;
    updatePanel();
    drawCar();
  });
  const requested = new URLSearchParams(location.search).get('example');
  applyExample(presets.find(button => button.dataset.stop === requested)?.dataset.stop ?? 'late');
}

function setupObserver() {
  const reveal = byId('reveal');
  function update() {
    reveal.parentElement.style.setProperty('--split', reveal.value + '%');
    reveal.setAttribute('aria-valuetext', reveal.value + '% original, ' + (100 - Number(reveal.value)) + '% edited');
  }
  reveal.addEventListener('input', update);
  byId('center-wipe').addEventListener('click', () => {
    reveal.value = 50;
    update();
  });
  update();
}

function openLinkedDetails() {
  const target = byId(location.hash.slice(1));
  if (target && target.id === 'scaling') {
    byId('training').open = true;
    byId('serving').open = true;
  }
  if (target instanceof HTMLDetailsElement) target.open = true;
}
root.classList.add('js');
setupCertificate();
document.querySelectorAll('[data-frames]').forEach(setupFrames);
if (byId('swift')) {
  setupCurve();
  document.querySelectorAll('[role="tablist"]').forEach(setupTabs);
  setupFilm();
  setupTransport(byId('pose-pair'));
} else {
  setupInteraction();
  setupObserver();
}
openLinkedDetails();
window.addEventListener('hashchange', openLinkedDetails);

// A URL can be restored before fonts load or before a collapsed panel opens.
// Align direct links once. Never pull a reader back after they start scrolling.
const initialHash = location.hash;
if (initialHash && performance.getEntriesByType('navigation')[0]?.type !== 'back_forward') {
  const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
  let interacted = false;
  const markInteraction = () => { interacted = true; };
  events.forEach(type => window.addEventListener(type, markInteraction, {once: true, passive: true}));
  window.addEventListener('pageshow', async () => {
    await document.fonts.ready;
    requestAnimationFrame(() => {
      events.forEach(type => window.removeEventListener(type, markInteraction));
      if (interacted || location.hash !== initialHash) return;
      const target = byId(initialHash.slice(1));
      if (!target) return;
      const anchor = target.matches('[role="tabpanel"]') ? target.parentElement : target;
      anchor.scrollIntoView({block: 'start'});
    });
  }, {once: true});
}
if (new URLSearchParams(location.search).get('cv') === 'print') {
  window.addEventListener('load', () => {
    document.body.classList.add('cv-print');
    window.print();
  }, {once: true});
  window.addEventListener('afterprint', () => document.body.classList.remove('cv-print'));
}
