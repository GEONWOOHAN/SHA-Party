'use strict';
// EVAL. Load order: seesaw.js, quiz.js. In a match player1 and player2 are pair A on the left, player3 and player4 pair B.

const answer = document.getElementById('answer');
const ground = document.getElementById('ground');
const plank = document.querySelector('.plank');
const nodeOf = (part, team) => document.querySelector(`${part}[data-team=${team}]`);
// Where the balloons float above their handle, in em, by how many lives are left. The last ones are in front.
const bunches = [[], [[0, -6.8]], [[-2.5, -6.6], [2.5, -7]], [[0, -10.6], [-2.8, -6.2], [2.8, -6.2]],
  [[-2.5, -10.8], [2.5, -10.8], [-2.9, -6], [2.9, -6]], [[0, -11.4], [-4.7, -10.2], [4.7, -10.2], [-2.5, -6], [2.5, -6]]];
const lean = [0, 2, 3.6, 4.8, 5.6, 6.2]; // degrees, by how many lives one team is ahead
const timers = {};
let seen = null;    // the state.eval on the stage
let sumEnd = 0;
let own = '';       // 'right' or 'wrong' while the block shows the verdict on my own number
let note = '';
let finale;         // the start of the match whose last balloon was seen

const teamOf = player => Number(player.slice(-1)) < 3 ? 'A' : 'B';
const crewNames = team => (team === 'A' ? ['player1', 'player2'] : ['player3', 'player4']).map(nameFor).join(' · ');
const gone = () => 7 - (sumEnd - performance.now()) / 1000 + 's'; // of the seven seconds

function later(name, ms, done) {
  clearTimeout(timers[name]);
  timers[name] = setTimeout(done, ms);
}

function pop(node, text, ms) {
  node.textContent = text;
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  node.animate(still ? [{opacity:1}, {opacity:1}] : [{opacity:0, scale:.4}, {opacity:1, scale:1.12, offset:.1},
    {opacity:1, scale:1, offset:.2}, {opacity:1, scale:1, offset:.85}, {opacity:0, scale:1}], ms);
}

function say(text) {
  note = text;
  if (state?.eval) drawAnswer();
  if (text) later('note', 1800, () => say(''));
}

function showLives(health) {
  const ahead = health.A - health.B;
  plank.style.setProperty('--tilt', Math.sign(ahead) * lean[Math.abs(ahead)] + 'deg');
  for (const team of 'AB') {
    const lives = health[team], chip = nodeOf('li', team);
    nodeOf('.crew', team).querySelectorAll('.bunch i').forEach((balloon, i) => {
      const spot = bunches[lives][i];
      balloon.hidden = !spot;
      if (spot) ['--x', '--y'].forEach((name, k) => balloon.style.setProperty(name, spot[k]));
    });
    chip.querySelector('em').textContent = `생명 ${lives} / 5`;
    chip.querySelectorAll('i').forEach((cell, i) => cell.classList.toggle('on', i < lives));
  }
}

// cheer, oops, sit or nothing. Without a time the crew keeps it.
function mood(team, name, ms) {
  nodeOf('.crew', team).dataset.mood = name;
  clearTimeout(timers['mood' + team]);
  if (ms) later('mood' + team, ms, () => mood(team, ''));
}

// A burr hangs over the balloons of a team that still owes the answer, and comes down with the seven seconds.
function hang(team) {
  const e = state?.eval;
  if (!e) return;
  const burr = nodeOf('.burr', team);
  burr.style.setProperty('--gone', gone());
  burr.dataset.act = 'away';
  void burr.offsetWidth; // a new burr starts its seven seconds from the top
  burr.dataset.act = !e.winner && !e.answered.includes(team) ? 'hang' : 'away';
}

// hit: the team was right and the burr bounces off. miss: it lands on a balloon. Both follow seesaw.css.
function playBurr(team, act) {
  nodeOf('.burr', team).dataset.act = act;
  later('burr' + team, act === 'miss' ? 900 : 600, () => hang(team));
}

function drawSum() {
  const {expression} = state.eval;
  own = answer.value = '';
  for (const shout of $('call').getAnimations()) shout.cancel(); // it was about the last expression
  const chalk = label('i', '', 'chalk');
  chalk.style.setProperty('--gone', gone());
  $('sum').setAttribute('aria-label', expression);
  const code = label('b', '', 'code'), equals = label('b', '', 'op');
  code.append(...expression.match(/"[^"]*"|0[xb][\dA-F]+|[A-Za-z]+|\d+|[^"A-Za-z\d]+/g).map(text =>
    label('span', text, text[0] === '"' ? 'text' : /^\d/.test(text) ? 'number' : /^[A-Za-z]/.test(text) ? 'name' : '')));
  equals.append(label('span', '='));
  $('sum').replaceChildren(code, equals, chalk);
  answer.focus({preventScroll:true});
}

function drawAnswer() {
  const e = state.eval, team = teamOf(state.player);
  const solved = e.answered.includes(team);
  const over = e.winner || !solved && e.attempts[team] > 0;
  ground.dataset.verdict = solved ? 'right' : over ? own || 'locked' : own;
  answer.readOnly = solved || over;
  if (solved && own !== 'right') answer.value = 'OK'; // my teammate found it
  if (over && own !== 'wrong') answer.value = '';
  $('hint').textContent = note || (e.winner ? '경기가 끝났어요' : over ? '아쉬워요! 다음 문제를 기다려요' :
    solved ? (own === 'right' ? '' : '우리 편 정답! ') + '다음 문제를 기다려요' : '숫자를 치고 Enter · 기회는 한 번');
}

function react(right) {
  $('call').dataset.tone = right ? 'good' : 'bad';
  pop($('call'), right ? '정답!' : '땡!', 1500);
}

function showRaid(entering) {
  const mode = main.dataset.mode, drawn = state.game || state.scheduled, mine = drawn ? teamOf(state.player) : '';
  main.style.setProperty('--seat', (Number(state.player.slice(-1)) - 1) % 2);
  for (const node of document.querySelectorAll('li[data-team],.who')) node.classList.toggle('mine', node.dataset.team === mine);
  // The pairs are drawn for every match. A team keeps its own character in any seat.
  for (const node of document.querySelectorAll('[data-seat]')) {
    node.className = node.className.replace(/seat-\d/, 'seat-' + (state.looks?.[node.dataset.seat] ?? node.dataset.seat));
  }
  if (mode !== 'result' && entering) {
    heading.textContent = title;
    delete main.dataset.winner;
    for (const team of 'AB') mood(team, '');
  }
  if (mode === 'waiting') {
    if (drawn) {
      $('headline').textContent = `우리 팀은 ${mine}조예요!`;
      $('lineup').replaceChildren(label('b', 'A조'), crewNames('A'), label('br', ''), label('b', 'B조'), crewNames('B'));
    } else $('lineup').textContent = '시작 시각이 정해지면 짝을 뽑아요.';
    return showLives({A:5, B:5});
  }
  const e = state.eval, {A, B} = e.health;
  if (mode === 'result') {
    const winner = A > B ? 'A' : B > A ? 'B' : '';
    main.dataset.winner = winner || 'draw';
    heading.textContent = winner ? winner + '조 승리!' : '무승부!';
    $('outcome').textContent = $('outcome').title = winner ? crewNames(winner) + ', 함께 이겼어요!' : '남은 생명이 같아요!';
    $('detail').textContent = `남은 생명\u2002A조 ${A}개\u2002/\u2002B조 ${B}개`;
    if (winner) for (const team of 'AB') mood(team, team === winner ? 'cheer' : 'sit');
    return showLives(e.health);
  }
  sumEnd = performance.now() + (e.next - state.now) * 1000;
  later('due', Math.max(0, sumEnd - performance.now()) + 30, refresh);
  if (entering) {
    seen = null;
    if (state.now - state.start < 3) pop($('shout'), '경기 시작!', 1500);
  }
  const fresh = seen?.next !== e.next; // every expression has its own deadline
  if (fresh) drawSum();
  for (const team of 'AB') {
    const lost = seen && e.health[team] < seen.health[team];
    // Two right answers bring the next expression at once, so the second one is only seen as a life that was kept.
    const right = seen && !seen.answered.includes(team) && (fresh ? !lost && seen.health[team] > 0 : e.answered.includes(team));
    const wrong = seen && !fresh && !right && e.attempts[team] > seen.attempts[team];
    if (lost || right) playBurr(team, lost ? 'miss' : 'hit');
    else if (fresh) {
      clearTimeout(timers['burr' + team]);
      hang(team);
    }
    if (lost || right || wrong) mood(team, right ? 'cheer' : 'oops', 1300);
    if (team !== mine) continue;
    if (wrong && !own) say('우리 편 답이 틀렸어요');
    if (right && fresh) say('앞 문제를 맞혔어요!');
    else if (right || wrong) react(right);
  }
  seen = e;
  showLives(e.health);
  drawAnswer();
}

// The last balloon bursts before the result.
function playFinale(view) {
  if (main.dataset.mode !== 'play' || !view.eval?.winner || !view.remaining || view.start !== state?.start || finale === view.start) return false;
  if (pending) return true;
  pending = true;
  state = view;
  showRaid(false);
  setTimeout(() => {
    pending = false;
    finale = view.start;
    update(view);
  }, 1200);
  return true;
}

async function submitRaid() {
  if (own || answer.readOnly) return;
  if (!/\d/.test(answer.value)) return say('숫자를 먼저 쳐요');
  pending = true;
  let result;
  try {
    const response = await post('/api/action', {action:'answer', value:answer.value, line:state.eval.expression});
    if (response.status === 401) return intro();
    result = await response.json();
  } catch { message('제출 결과를 확인하지 못했어요. 연결을 확인해 주세요.'); }
  finally { pending = false; }
  if (!result) return;
  if (result.error) say(result.error); // a late answer brings the next expression and costs nothing
  else own = result.ok ? 'right' : 'wrong';
  if (!result.state) return refresh();
  update(result.state);
  if (!result.error && !result.ok && !own) say('앞 문제는 틀렸어요'); // the other team had answered, so the next one is already here
}

const numeric = text => text.normalize('NFKC').replace(/[−–—]/g, '-').replace(/[^-+.\d]/g, '');
answer.addEventListener('beforeinput', event => {
  if (event.data && !numeric(event.data)) {
    event.preventDefault();
    say('숫자만 쳐요');
  }
});
for (const type of ['input', 'compositionend']) answer.addEventListener(type, event => {
  // A Korean keyboard does not let beforeinput refuse a letter.
  if (!event.isComposing && numeric(answer.value) !== answer.value) answer.value = numeric(answer.value);
  drawAnswer();
});
// The button and the stage must not take the focus: the next key belongs to the answer.
answer.form.addEventListener('mousedown', event => { if (event.target !== answer) event.preventDefault(); });
document.addEventListener('keydown', event => {
  if (main.dataset.mode === 'play' && event.target === document.body) answer.focus({preventScroll:true});
});
document.addEventListener('DOMContentLoaded', () => { // quiz.js has run by then
  setInterval(() => {
    if (main.dataset.mode !== 'play') return;
    const left = Math.max(0, Math.ceil((sumEnd - performance.now()) / 1000));
    for (const second of document.querySelectorAll('.burr b')) second.textContent = left;
  }, 100);
  // An expression lasts seven seconds, so an answer of the others must show sooner than in the other games.
  setInterval(() => { if (main.dataset.mode === 'play') refresh(); }, 600);
});
showLives({A:5, B:5});
