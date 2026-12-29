'use strict';

const command = document.getElementById('typing');
const drops = document.getElementById('drops');
const impact = document.getElementById('impact');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let nextAt, fall, reactionTimer, fellWhileTyping = false;
impact.addEventListener('animationend', event => {
  if (event.animationName === 'miss') event.target.remove();
});

command.addEventListener('paste', event => {
  event.preventDefault();
  message('붙여넣기는 쓸 수 없어요. 직접 입력하세요.');
});
command.addEventListener('drop', event => event.preventDefault());
command.addEventListener('keydown', event => {
  if (event.key === 'Enter' && (event.isComposing || event.repeat)) event.preventDefault();
});
command.addEventListener('input', () => {
  $('keyboard').classList.toggle('ready', !!command.value && command.value === state.typing.target);
});

function react(verdict) {
  const result = $('reaction');
  const [text, detail] = {
    right: ['방어 성공!', '+1'],
    wrong: ['앗, 오타예요!', '생명 −1, 다음 줄로 넘어가요'],
    lost: ['한 줄 놓쳤어요!', '5줄이 쌓여 생명 −1']
  }[verdict];
  result.replaceChildren(text, label('span', detail));
  main.dataset.verdict = verdict;
  if (!reducedMotion.matches) {
    result.animate([{translate:'0 1rem', opacity:0}, {translate:'0 0', opacity:1}],
      {duration:160, delay:verdict === 'lost' ? 200 : 0, fill:'backwards'});
  }
  clearTimeout(reactionTimer);
  reactionTimer = setTimeout(() => {
    delete main.dataset.verdict;
    result.replaceChildren();
  }, verdict === 'right' ? 720 : 1200);
}

function showField(previous) {
  const t = state.typing;
  if (!previous) {
    typingTitle();
    drops.replaceChildren();
    impact.replaceChildren();
    command.focus({preventScroll:true});
  }
  if (previous?.line !== t.line) {
    fellWhileTyping = !!command.value && !pending;
    command.value = '';
    $('keyboard').classList.remove('ready');
  }
  if (previous?.health > t.health && previous.next === t.next) react('wrong'); // no new line came down: it was a typo
  else if (previous?.health > t.health) {
    react('lost');
    // Let the missed key finish at the goal, outside the moving queue.
    if (!reducedMotion.matches && previous.backlog === 4 && previous.line + 1 === t.line) {
      impact.replaceChildren(drops.firstElementChild);
    }
  }
  $('lives').setAttribute('aria-label', '남은 생명 ' + t.health + '개');
  [...$('lives').children].forEach((heart, i) => heart.classList.toggle('spent', i >= t.health));
  $('lines').textContent = t.correct;
  $('backlog').textContent = t.backlog + ' / 5';
  $('arena').classList.toggle('danger', t.backlog === 4);
  $('enter').disabled = command.readOnly = !t.target;

  // Keep each line in its lane as it falls. Only the oldest line accepts input.
  for (const key of [...drops.children]) {
    if (Number(key.dataset.line) < t.line) key.remove();
  }
  t.queue.forEach((value, i) => {
    const line = t.line + i;
    let key = drops.children[i];
    if (!key) {
      key = label('div', '', 'drop');
      key.dataset.line = line;
      key.dataset.lane = line % 4;
      const letters = value.replace(/[^ -~]/g, 'XX').length;
      key.classList.toggle('wide', letters > 22);
      key.style.setProperty('--letters', letters);
      const cap = label('div', value, 'cap');
      cap.append(label('i', '', 'wings'));
      key.append(cap, label('i', '', 'arrow'));
      drops.append(key);
    }
    key.style.setProperty('--row', t.queue.length - 1 - i);
    key.firstChild.classList.toggle('gold', i === 0);
  });
  command.setAttribute('aria-description', t.target || '다음 줄을 기다리고 있어요');
  nextAt = performance.now() + (t.next - state.now) * 1000;
  if (reducedMotion.matches) {
    fall?.cancel();
    fall = null;
  } else {
    if (!fall || previous?.next !== t.next) {
      fall?.cancel();
      fall = drops.animate([{transform:'translateY(0)'}, {transform:'translateY(25%)'}],
        {duration:t.every * 1000, fill:'forwards'});
    }
    const elapsed = Math.max(0, (state.now + t.every - t.next) * 1000);
    if (elapsed - fall.currentTime > 50) fall.currentTime = elapsed;
  }
}

function tickTyping() {
  const left = Math.ceil((nextAt - performance.now()) / 1000);
  const final = state.typing.next >= state.start + state.duration;
  if (left <= 0 && !final) refresh();
  command.placeholder = state.typing.target ? '노란 키의 명령어를 입력하세요' :
    final ? '모든 줄을 방어했어요!' : '다음 줄까지 ' + Math.max(0, left) + '초';
}

async function submitLine() {
  const value = command.value;
  if (!state.typing.target || !value.trim()) return;
  // The rest of a command that fell under the fingers is no answer to the next one.
  const leftover = fellWhileTyping && value.trim() !== state.typing.target;
  fellWhileTyping = false;
  if (leftover) {
    command.value = '';
    return message('줄이 떨어졌어요. 노란 키를 처음부터 치세요.');
  }
  pending = true;
  $('enter').disabled = true;
  command.focus({preventScroll:true});
  try {
    const response = await post('/api/action', {action:'answer', line:state.typing.line, value});
    if (response.status === 401) return intro();
    const result = await response.json();
    if (response.status === 409 && result.state) {
      if (state.typing.health === result.state.typing.health) message(result.error);
      return update(result.state);
    }
    if (!response.ok) return message(result.error || '제출하지 못했어요.');
    update(result.state);
    react(result.ok ? 'right' : 'wrong');
  } catch {
    message('제출 결과를 확인하지 못했어요. 연결을 확인해 주세요.');
  } finally {
    pending = false;
    $('enter').disabled = command.readOnly;
    if (command.value) refresh();
  }
}

function typingTitle(highlight = '터미널', rest = ' 타자 디펜스') {
  heading.replaceChildren(label('span', highlight), rest);
  heading.title = heading.textContent;
  fitHeading();
}

function showTypingResult(mode) {
  const leader = state.ranking[0];
  const name = nameFor(leader.player);
  const alive = state.typing.health > 0;
  const live = mode === 'score';
  const alone = state.ranking.filter(team => team.health).length === 1;
  main.toggleAttribute('data-lost', live && !alive);
  if (live) typingTitle('', alive ? '현재 순위' : '생명을 모두 잃었어요');
  else if (!leader.score) typingTitle('', '공동 1위');
  else typingTitle(name, alone ? (name.endsWith('팀') ? '' : ' 팀') + '이 끝까지 지켜냈어요!' : ' 우승!');
  $('ribbon').textContent = live ? (alive ? '게임으로 돌아가기' : '현재 순위') : title;
}
