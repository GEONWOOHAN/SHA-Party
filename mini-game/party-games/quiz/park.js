'use strict';
// PASSWORD BASEBALL. Load order: park.js, quiz.js. player1 is the drawn pitcher, player2 to player4 bat in turn.

const guess = document.getElementById('guess');
const world = document.querySelector('.world');
const digits = [...document.querySelectorAll('.slots b')];
const kids = [...document.querySelectorAll('.kid')];
const wait = ms => new Promise(done => setTimeout(done, ms));
// Milliseconds until the verdict shows and until the scene is over. Both follow the animations in park.css.
const timing = {hit:[1470, 2300], miss:[1010, 2100], homer:[1690, 3100]};
let queued = 0, landed = 0;   // guesses given to the stage, guesses whose verdict is on the board
let scene = null;             // the guess being pitched
let scenes = Promise.resolve();
let turn, turnEnd = 0;

const pitching = () => state.raid.role === 'defender';
const myTurn = () => state.raid.phase === (pitching() ? 'defense' : 'attack') && (pitching() || state.raid.turn_player === state.player);

function say(text, tone = '') {
  $('note').textContent = text;
  $('note').dataset.tone = tone;
}

const hint = () => pitching() ? '지난 판정과 맞는 번호만 돼요.' : '0~9와 A~F를 쳐요.';

// The four baseballs: my own number while it is my turn, otherwise the pitcher's password or the last guess.
function drawBalls() {
  const {raid} = state, mine = myTurn();
  const text = mine ? guess.value : pitching() ? raid.password :
    scene ? scene[0] : raid.phase === 'defense' ? raid.history.at(-1)?.[0] || '' : '';
  const caret = mine && document.activeElement === guess ? guess.selectionStart : -1;
  digits.forEach((ball, i) => {
    ball.textContent = (text[i] || '').toUpperCase();
    ball.classList.toggle('caret', i === caret);
  });
}

function drawBoard() {
  const shown = state.raid.history.slice(0, landed);
  $('guesses').replaceChildren(...shown.map(([number, strikes, balls, player]) => {
    const row = label('tr', '');
    row.append(label('td', nameFor(player)), label('td', number.toUpperCase()), label('td', strikes), label('td', balls));
    row.title = nameFor(player);
    return row;
  }).reverse());
  const [, strikes = 0, balls = 0] = shown.at(-1) || [];
  for (const [id, lit] of [['strikes', strikes], ['balls', balls]]) {
    $(id).setAttribute('aria-label', (id === 'strikes' ? '스트라이크 ' : '볼 ') + lit);
    [...$(id).children].forEach((lamp, i) => lamp.classList.toggle('on', i < lit));
  }
  $('count').textContent = '추측 ' + landed + '번';
}

// The batter stands at the plate until the next one is up. The pitcher sees all three on the bench between pitches.
function placeKids() {
  const {turn_player, next_player, attackers, phase, winner} = state.raid;
  const spots = ['plate', 'far', 'near'];
  let first = scene ? scene[3] : turn_player || attackers[0];
  if (!scene && !winner && main.dataset.mode === 'play' && pitching() && phase === 'defense') {
    first = next_player;
    spots[0] = 'deck';
  }
  for (const kid of kids) {
    const player = 'player' + (Number(kid.dataset.seat) + 1);
    kid.dataset.spot = spots[(attackers.indexOf(player) - attackers.indexOf(first) + 3) % 3];
    kid.classList.toggle('me', player === state.player);
  }
}

function askFor() {
  const {phase, turn_player, history} = state.raid;
  if (phase === 'attack') return myTurn() ? '네 자리를 맞혀요!' : nameFor(turn_player) + ' 타석!';
  return myTurn() ? '번호를 바꿀까요?' : history.length ? '투수가 생각 중…' : '투수가 먼저!';
}

function showTurn() {
  const {raid} = state, {phase, turn_player, next_player, attackers} = raid;
  const mine = myTurn(), defense = phase === 'defense';
  const batter = nameFor(defense ? next_player : turn_player);
  main.dataset.turn = mine ? 'mine' : 'other';
  main.dataset.phase = phase;
  $('upNow').textContent = $('upNow').title = defense ? '투수 ' + nameFor(raid.defender) : batter + ' 타석';
  $('order').replaceChildren(...attackers.map(player => {
    const chip = label('li', nameFor(player), player === (defense ? next_player : turn_player) ? defense ? 'next' : 'on' : '');
    chip.title = nameFor(player);
    return chip;
  }));
  $('submit').textContent = pitching() ? '던지기' : '스윙!';
  $('question').textContent = askFor();
  say(mine ? hint() : defense ? '번호를 정하면 ' + batter + ' 차례예요.' : pitching() ? '이 번호를 지켜 봐요!' : '어떤 판정이 나올까요?');
  guess.readOnly = !mine;
  guess.value = mine && defense ? state.raid.password.toUpperCase() : '';
  if (mine) {
    guess.focus({preventScroll:true});
    guess.setSelectionRange(4, 4);
  }
}

function showClock() {
  if (main.dataset.mode !== 'play' || !state || state.raid.winner) return; // a stopped clock keeps the home run a surprise
  const left = Math.max(0, Math.ceil((turnEnd - performance.now()) / 1000));
  $('turnTime').textContent = (state.raid.phase === 'defense' ? '번호 정하기 ' : myTurn() ? '이번 차례 ' : '공격 차례 ') + left + '초';
  $('turnTime').classList.toggle('hurry', myTurn() && left <= 5);
  // A full number is swung with the last second. One second also covers a hidden tab, whose timers run that slowly.
  if (!pending && !pitching() && myTurn() && turnEnd - performance.now() < 1000 && /^[0-9a-f]{4}$/i.test(guess.value)) submitRaid();
  if (!left) refresh();
}

async function pitch(entry) {
  const [, strikes, balls] = entry;
  const act = strikes === 4 ? 'homer' : strikes + balls ? 'hit' : 'miss';
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const verdict = () => {
    landed++;
    drawBoard();
    say(act === 'homer' ? '네 자리를 모두 맞혔어요!' : act === 'hit' ? strikes + '스트라이크 ' + balls + '볼!' : '하나도 안 맞았어요. 아웃!', act === 'miss' ? 'bad' : 'good');
  };
  if (still || document.hidden) return verdict();
  scene = entry;
  placeKids();
  drawBalls();
  if (!myTurn()) $('question').textContent = nameFor(entry[3]) + ', 스윙!';
  $('raid').dataset.act = act;
  await wait(timing[act][0]);
  verdict();
  await wait(timing[act][1] - timing[act][0]);
  delete $('raid').dataset.act;
  scene = null;
  if (main.dataset.mode !== 'play') return;
  $('question').textContent = askFor();
  placeKids();
  drawBalls();
}

function follow(history) {
  const {start} = state;
  for (const entry of history.slice(queued)) scenes = scenes.then(() => state?.start === start && main.dataset.mode === 'play' && pitch(entry));
  queued = history.length;
}

// A home run ends the match at once. The result waits for the ball to leave the park.
function playFinale(view) {
  if (main.dataset.mode !== 'play' || view.start !== state?.start || view.raid?.winner !== 'attackers' || view.raid.history.length <= queued) return false;
  state = view;
  pending = true;
  follow(view.raid.history);
  scenes.then(() => {
    pending = false;
    update(view);
  });
  return true;
}

function showRaid(entering) {
  const {raid} = state, mode = main.dataset.mode;
  showSides(raid, '투수', '타자');
  $('secret').childNodes.forEach((digit, i) => digit.textContent = mode === 'result' ? raid.password[i].toUpperCase() : '?');
  if (!raid) return;
  if (mode === 'result') {
    const won = raid.winner === 'attackers';
    main.dataset.winner = raid.winner;
    heading.textContent = won ? '홈런! 타자 승리!' : '투수 승리!';
    $('outcome').textContent = won ? nameFor(raid.history.at(-1)[3]) + ', 네 자리를 모두 맞혔어요!' : nameFor(raid.defender) + ', 끝까지 번호를 지켰어요!';
    $('detail').textContent = won ? '타자 셋이 함께 이겼어요.' : '5분 동안 홈런이 나오지 않았어요.';
  } else if (mode === 'play') {
    turnEnd = performance.now() + (raid.turn_ends - state.now) * 1000;
    if (entering) {
      heading.textContent = title;
      queued = landed = raid.history.length;
      drawBoard();
    }
    if (entering || turn !== raid.turn_ends) showTurn();
    turn = raid.turn_ends;
    follow(raid.history);
    drawBalls();
    showClock();
  }
  if (!scene || mode !== 'play') placeKids();
}

async function submitRaid() {
  if (!myTurn()) return;
  if (guess.value.length < 4) return say('네 자리를 다 채워 주세요.', 'bad');
  pending = true;
  let next;
  try {
    const response = await post('/api/action', {action:'guess', value:guess.value.toUpperCase()});
    if (response.status === 401) return intro();
    const result = await response.json();
    if (response.ok) next = result.state;
    else say(result.error || '제출하지 못했어요.', 'bad');
  } catch { message('제출 결과를 확인하지 못했어요. 연결을 확인해 주세요.'); }
  finally { pending = false; }
  if (next) update(next);
}

guess.addEventListener('beforeinput', event => {
  if (!event.data) return;
  if (/[^0-9a-f]/i.test(event.data)) {
    event.preventDefault();
    say('0~9와 A~F만 쓸 수 있어요.', 'bad');
  } else if (guess.value.length === 4 && guess.selectionStart === guess.selectionEnd) say('Backspace로 지우고 고쳐요.', 'bad');
});
guess.addEventListener('input', event => {
  // A Korean keyboard does not let beforeinput refuse a letter.
  const clean = guess.value.replace(/[^0-9a-f]/gi, '');
  if (clean === guess.value) say(!pitching() && clean.length === 4 ? '시간이 다 되면 저절로 쳐요.' : hint());
  else if (!event.isComposing) guess.value = clean;
  if (event.isComposing) say('한/영 키를 눌러 영문으로 바꿔 주세요.', 'bad');
});
guess.addEventListener('compositionend', () => {
  guess.value = guess.value.replace(/[^0-9a-f]/gi, '');
  drawBalls();
});
guess.addEventListener('click', event => {
  const i = Math.floor(event.offsetX / guess.offsetWidth * 4);
  guess.setSelectionRange(i, i + 1);
});
for (const type of ['input', 'keyup', 'click', 'focus', 'blur']) guess.addEventListener(type, () => state?.raid && drawBalls());
// The button and the stage must not take the focus: the next key belongs to the balls.
guess.form.addEventListener('mousedown', event => {
  if (event.target !== guess && !event.target.closest('table')) event.preventDefault();
});
document.addEventListener('keydown', event => {
  if (main.dataset.mode === 'play' && event.target === document.body && myTurn()) guess.focus({preventScroll:true});
});
document.addEventListener('DOMContentLoaded', () => { // quiz.js has run by then
  setInterval(showClock, 250);
  // A turn lasts ten seconds, so the next batter must hear of it sooner than in the other games.
  setInterval(() => { if (main.dataset.mode === 'play') refresh(); }, 600);
});
