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

function setupSwift() {
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  const panels = tabs.map(tab => byId(tab.getAttribute('aria-controls')));
  const explorer = document.querySelector('.swift-explorer');

  function show(index) {
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
      panels[i].hidden = i !== index;
    });
  }
  function activate(index) {
    show(index);
    const hash = '#' + panels[index].id;
    if (location.hash !== hash) history.pushState(null, '', hash);
    tabs[index].focus({preventScroll: true});
  }
  function followLink() {
    const target = location.hash.slice(1);
    const index = panels.findIndex(panel => panel.id === target);
    if (index >= 0) {
      show(index);
      explorer.scrollIntoView({block: 'start'});
    } else if (['', 'swift', 'research'].includes(target)) {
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
  window.addEventListener('load', followLink, {once: true});
  followLink();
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

function setupInteraction() {
  const choices = document.querySelectorAll('.matrix button');
  function choose(button) {
    choices.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    const {block, request} = button.dataset;
    const wait = block === request;
    const straight = request === 'straight';
    const obstruction = block === 'straight' ? 'translate(185 104)' : 'translate(146 27) rotate(90)';
    const straightPath = wait ? 'M28 104H140' : 'M28 104H218';
    const turnPath = wait ? 'M28 104H68C114 104 132 90 136 68' : 'M28 104H68C138 104 146 75 146 8';
    byId('blocker').setAttribute('transform', obstruction);
    byId('requested-path').setAttribute('d', straight ? straightPath : turnPath);
    const stop = byId('stop-line');
    stop.setAttribute('visibility', wait ? 'visible' : 'hidden');
    stop.setAttribute('d', straight ? 'M142 90V118' : 'M120 66H152');
    const route = straight ? 'straight path' : 'turn';
    byId('action-result').textContent = (wait ? 'WAIT. The requested ' : 'GO. The requested ') +
      route + (wait ? ' is blocked.' : ' is clear.');
  }
  choices.forEach(button => {
    button.disabled = false;
    button.addEventListener('click', () => choose(button));
  });
  choose(choices[0]);
}

function setupObserver() {
  const buttons = document.querySelectorAll('[data-edit]');
  function select(button) {
    buttons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    const edited = button.dataset.edit === 'bus';
    const travel = edited ? 0.80 : 9.42;
    byId('bus-overlay').setAttribute('visibility', edited ? 'visible' : 'hidden');
    byId('travel-bar').style.width = (travel * 10) + '%';
    byId('verdict').textContent = travel.toFixed(2) + ' m · ' + (travel > 5.20 ? 'GO' : 'WAIT');
  }
  buttons.forEach(button => button.addEventListener('click', () => select(button)));
  select(buttons[0]);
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
if (byId('swift')) {
  setupCurve();
  setupSwift();
} else {
  setupInteraction();
  setupObserver();
}
openLinkedDetails();
window.addEventListener('hashchange', openLinkedDetails);
if (new URLSearchParams(location.search).get('cv') === 'print') {
  window.addEventListener('load', () => {
    document.body.classList.add('cv-print');
    window.print();
  }, {once: true});
  window.addEventListener('afterprint', () => document.body.classList.remove('cv-print'));
}
