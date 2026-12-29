'use strict';
// FORTRESS. Load order: hill.js, quiz.js. The server draws the pairs. The first team of a pair drives the tank and the second one fires.

const world = document.querySelector('.world');
const tanks = Object.fromEntries([...document.querySelectorAll('.tank')].map(node => [node.dataset.side, node]));
const crews = Object.fromEntries([...document.querySelectorAll('.crew')].map(node => [node.dataset.side, node]));
const pairs = {A:['player1', 'player2'], B:['player3', 'player4']};
// The four lanes of the 1440 x 810 stage in em: x of cell 0, width of a cell, y of the wheels, tank width.
const lanes = [[20, 10.4, 45.08, 21.6], [17.33, 10.93, 51.33, 23.76], [14.67, 11.47, 57.57, 25.92], [12, 12, 63.82, 28.08]];
const heads = {driver:[17, 24, 35, 45], gunner:[78, 85, 95, 106]}; // see --head in hill.css
const RELOAD = 2, SPEED = 5;   // seconds, cells per second: the same numbers as in game.py
const steps = {ArrowUp:'up', ArrowDown:'down', ArrowLeft:'left', ArrowRight:'right'};
const balls = new Map();
const taps = [];
let held = null, moving = false, firing = false;
let ahead = -Infinity;         // server time minus performance time; the fastest answer gives the best estimate
let finale;

const serverNow = () => performance.now() / 1000 + ahead;
const mySide = () => state.player < 'player3' ? 'A' : 'B';
const driving = () => state.player === pairs[mySide()][0];
const inPlay = () => main.dataset.mode === 'play' && !state.fortress.winner;

function replay(node, name) {
  node.classList.remove(name);
  void node.offsetWidth; // restarts the animation
  node.classList.add(name);
}

function call(text) {
  $('call').textContent = text;
  replay($('call'), 'on');
}

function placeTank(side, pos, lane, flipped) {
  const [x, cell, y, width] = lanes[lane], {style} = tanks[side];
  style.left = x + cell * pos + 'em';
  style.top = y + 'em';
  style.width = width + 'em';
  style.zIndex = lane * 2 + 2;
  tanks[side].dataset.lane = lane;
  tanks[side].classList.toggle('flipped', flipped);
}

// Every team keeps its own character: data-seat is the place in this match, seat-N the picture.
function seatCrews(looks = [0, 1, 2, 3]) {
  for (const node of document.querySelectorAll('[data-seat]')) node.className = node.className.replace(/seat-\d/, 'seat-' + looks[node.dataset.seat]);
  [...'AB'].forEach((side, i) => {
    const {style} = tanks[side].querySelector('.body');
    style.setProperty('--driver', looks[i * 2]);
    style.setProperty('--gunner', looks[i * 2 + 1]);
  });
  main.style.setProperty('--head', heads[main.dataset.role][looks[Number(state.player.slice(-1)) - 1]]);
  $('mate').querySelector('.face').className = 'face seat-' + looks[Number(state.player.slice(-1)) - 1 ^ 1];
}

function drawBalls() {
  requestAnimationFrame(drawBalls);
  if (!state?.fortress || main.dataset.mode !== 'play') return;
  const {pos, lane, last_attack} = state.fortress, now = serverNow();
  for (const [id, shot] of balls) {
    const at = shot.pos + shot.direction * SPEED * Math.max(0, now - shot.at);
    const other = shot.team === 'A' ? 'B' : 'A';
    // It waits inside the tank it reached until the server says who was hit.
    const reached = !shot.free && shot.lane === lane[other] && (at - pos[other]) * shot.direction >= 0 && (pos[other] - shot.pos) * shot.direction >= 0;
    if (at < -3 || at > 13) {
      shot.node.remove();
      balls.delete(id);
      continue;
    }
    const [x, cell, y, width] = lanes[shot.lane];
    shot.node.style.transform = `translate(${x + cell * at}em,${y - width * .45}em) scale(${width / 24.84})`;
    shot.node.hidden = reached;
  }
  const load = Math.min(1, Math.max(0, (now - last_attack[mySide()]) / RELOAD));
  main.style.setProperty('--load', load * 100 + '%');
  const ready = load === 1;
  if ($('fire').classList.contains('ready') !== ready) {
    $('fire').classList.toggle('ready', ready);
    $('mate').classList.toggle('ready', ready);
    $('fire').lastElementChild.textContent = ready ? '스페이스바 발사!' : '장전 중';
  }
}

function followShots(shots, hurt) {
  const seen = new Set();
  for (const shot of shots) {
    const id = shot.team + shot.fired;
    seen.add(id);
    let ball = balls.get(id);
    if (!ball) {
      ball = {node:label('i', '', 'ball')};
      ball.node.dataset.side = shot.team;
      ball.node.style.zIndex = shot.lane * 2 + 1;
      world.append(ball.node);
      balls.set(id, ball);
    }
    Object.assign(ball, shot);
  }
  for (const [id, ball] of balls) {
    if (seen.has(id) || ball.free) continue;
    // The server drops a ball at the last cell. One that hit nobody flies on out of the picture.
    const at = ball.pos + ball.direction * SPEED * (serverNow() - ball.at);
    if (!hurt[ball.team === 'A' ? 'B' : 'A'] && (at < .7 || at > 9.3)) ball.free = true;
    else {
      ball.node.remove();
      balls.delete(id);
    }
  }
}

function clearBalls() {
  for (const {node} of balls.values()) node.remove();
  balls.clear();
}

function drawField(before) {
  const {pos, lane, health, shots} = state.fortress, hurt = {};
  for (const side of 'AB') {
    placeTank(side, pos[side], lane[side], side === 'A' ? pos.A > pos.B || pos.A === 10 : pos.B < pos.A || pos.B === 0);
    const crew = crews[side];
    crew.querySelector('.hp').textContent = 'HP ' + health[side] + ' / 10';
    [...crew.querySelector('.pips').children].forEach((pip, i) => pip.classList.toggle('on', i < health[side]));
    hurt[side] = before && health[side] < before.health[side];
    if (hurt[side]) {
      tanks[side].querySelector('.shout').textContent = side === mySide() ? '앗!' : '명중!';
      replay(tanks[side], 'hit');
    }
  }
  followShots(shots, hurt);
}

function showHill(entering) {
  const mode = main.dataset.mode, drawn = state.game || state.scheduled, mine = drawn ? mySide() : '';
  main.dataset.role = driving() ? 'driver' : 'gunner';
  seatCrews(state.looks);
  for (const node of document.querySelectorAll('.crew,.who')) node.classList.toggle('mine', node.dataset.side === mine);
  for (const side of 'AB') tanks[side].classList.toggle('ours', side === mine);
  if (entering) {
    clearBalls();
    ahead = -Infinity;
    letGo();
    for (const tank of Object.values(tanks)) {
      tank.removeAttribute('style');
      tank.classList.remove('hit', 'flipped');
    }
    $('call').classList.remove('on');
  }
  if (mode !== 'result') delete main.dataset.winner;
  if (mode === 'waiting') {
    if (!drawn) return void ($('lineup').textContent = '시작 시각이 정해지면 짝과 역할을 뽑아요.');
    $('headline').textContent = '우리 팀은 ' + (driving() ? '운전수예요!' : '포수예요!');
    $('lineup').replaceChildren(...Object.entries(pairs).flatMap(([side, [driver, gunner]]) => [
      label('b', side + '조'), '운전 ' + nameFor(driver) + ' · 발사 ' + nameFor(gunner), label('br', '')]));
    return;
  }
  const {fortress} = state;
  if (mode === 'result') {
    const {winner, health} = fortress;
    main.dataset.winner = winner;
    heading.textContent = winner === 'draw' ? '무승부!' : winner + '조 승리!';
    $('outcome').textContent = winner === 'draw' ? '남은 체력이 같아요!' : pairs[winner].map(nameFor).join(' · ') + ', 이겼어요!';
    $('detail').textContent = `남은 체력  A조 ${health.A} HP  /  B조 ${health.B} HP`;
    return;
  }
  ahead = Math.max(ahead, state.now - performance.now() / 1000);
  if (entering) {
    heading.textContent = title;
    const mate = pairs[mine][driving() ? 1 : 0];
    $('mate').title = $('mate').querySelector('b').textContent = (driving() ? '발사는 ' : '운전은 ') + nameFor(mate) + '!';
    if (state.now - state.start < 2.5) call('경기 시작!');
  }
  drawField(entering ? null : showHill.before);
  showHill.before = fortress;
}

// The last hit is seen before the result.
function playFinale(view) {
  if (main.dataset.mode !== 'play' || !view.fortress?.winner || !view.remaining || view.start !== state?.start || finale === view.start) return false;
  if (pending) return true;
  pending = true;
  letGo();
  state = view;
  drawField(showHill.before);
  setTimeout(() => {
    pending = false;
    finale = view.start;
    update(view);
  }, 1200);
  return true;
}

async function act(action, value = '') {
  try {
    const response = await post('/api/action', {action, value});
    if (response.status === 401) return intro();
    const result = await response.json();
    if (!response.ok) return message(result.error || '조작하지 못했어요.');
    // Answers can overtake each other: an older view would throw the tank back.
    if (state && result.state.now >= state.now) update(result.state);
    return result.ok;
  } catch { message('연결을 확인해 주세요.'); }
}

function letGo() {
  held = null;
  taps.length = 0;
}

// One step at a time. The server takes a step every 0.25 s and answers false to one that comes sooner.
async function drive() {
  if (moving) return;
  moving = true;
  while (state?.fortress && inPlay() && driving() && (taps.length || held)) {
    const step = taps.shift() || held;
    const began = performance.now();
    const ok = await act('move', step);
    if (ok == null) letGo();
    else if (!ok) taps.unshift(step);
    await new Promise(done => setTimeout(done, ok === false ? 40 : 260 - (performance.now() - began)));
  }
  moving = false;
}

function press(step) {
  if (!state?.fortress || !inPlay() || !driving()) return;
  // There are only four lanes: one press is one lane, however long it lasts. Left and right go on while held.
  if (step === 'left' || step === 'right') held = step;
  if (taps.length < 3) taps.push(step);
  drive();
}

async function fire() {
  if (firing || !state?.fortress || !inPlay() || driving()) return;
  if (serverNow() - state.fortress.last_attack[mySide()] < RELOAD) return;
  firing = true;
  await act('attack');
  firing = false;
}

for (const {lastElementChild:info} of Object.values(crews)) info.querySelector('.pips').append(...Array.from({length:10}, () => document.createElement('i')));

document.addEventListener('keydown', event => {
  if (main.dataset.mode !== 'play' || event.ctrlKey || event.altKey || event.metaKey) return;
  const step = steps[event.key];
  if (step) {
    event.preventDefault();
    if (!event.repeat) press(step);
  } else if (event.code === 'Space') {
    event.preventDefault(); // also keeps a focused button from being clicked by the same key
    fire();
  }
});
document.addEventListener('keyup', event => {
  if (steps[event.key] === held) held = null;
  if (event.code === 'Space' && main.dataset.mode === 'play') event.preventDefault();
});
addEventListener('blur', letGo);
for (const button of document.querySelectorAll('#pad button')) {
  button.addEventListener('pointerdown', event => {
    event.preventDefault();
    press(button.dataset.move);
  });
  button.addEventListener('contextmenu', event => event.preventDefault()); // a long press on a phone
  button.addEventListener('click', event => { // keyboard and screen readers
    if (event.detail) return;
    press(button.dataset.move);
    held = null;
  });
}
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { held = null; });
document.getElementById('fire').addEventListener('click', fire);
// Four players dodge the same balls, so the page asks far more often than the other games.
document.addEventListener('DOMContentLoaded', () => { // quiz.js has run by then
  setInterval(() => { if (main.dataset.mode === 'play') refresh(); }, 150);
  drawBalls();
});
