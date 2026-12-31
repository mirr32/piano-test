import { createSvg } from './lib/svg.js';
import { getElement } from './lib/dom.js';
import { store, bestScoreKey, parseBestScore } from './lib/storage.js';
import { tone, setSoundEnabled, isSoundEnabled } from './lib/audio.js';
import { pen, handLoop, checkMark } from './lib/annotations.js';
import { prefersReducedMotion } from './lib/motion.js';
import {
  CLEFS,
  NOTES,
  WHITE_SEMI,
  BLACK_KEYS,
  MODES,
  KEY_SEMI,
  symbolOf,
  SHARP_STEP,
  MAX_KEY,
  type Mode,
} from './lib/notes.js';
import { pointsFor } from './lib/scoring.js';
import { BOTTOM, ROUND, NOTE_X, STAFF_W, posOf, yOf, type Question } from './lib/staff2.js';
import { drawStaff, type SigItem } from './lib/staff-view.js';
import { targetSemi, freqOf, fullName, qName, qLabel, semiName, fmtSec } from './lib/pitch.js';
import { makeQueue } from './lib/quiz2-logic.js';

// ---------- DOM ----------
const staffElement = getElement<SVGSVGElement>('#staff');
const msgElement = getElement<HTMLElement>('#msg');
const keysElement = getElement<HTMLElement>('#keys');
const answersElement = getElement<HTMLOListElement>('#answers');
const resultElement = getElement<HTMLElement>('#result');
const timerElement = getElement<HTMLElement>('#timer');
const actionButton = getElement<HTMLButtonElement>('#action');
const soundButton = getElement<HTMLButtonElement>('#sound');
const hintElement = getElement<HTMLElement>('#hint');
const modeButtons = [...document.querySelectorAll<HTMLButtonElement>('.mode')];
const accButtons = [...document.querySelectorAll<HTMLButtonElement>('.acc-toggle')];

const show = (node: Element, on: boolean) => node.toggleAttribute('hidden', !on);

// ---------- 音ボタン ----------
const renderSound = (): void => {
  const soundOn = isSoundEnabled();
  soundButton.setAttribute('aria-pressed', String(soundOn));
  soundButton.textContent = soundOn ? '音：オン' : '音：オフ';
};
soundButton.addEventListener('click', () => {
  const next = !isSoundEnabled();
  setSoundEnabled(next);
  store.set('onpu-sound', next ? 'on' : 'off');
  renderSound();
});

// ---------- 鍵盤 ----------
const keyBySemi: Record<number, HTMLButtonElement> = {};
NOTES.forEach((noteDef, i) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'key';
  button.textContent = noteDef.name;
  button.setAttribute('aria-label', fullName(i));
  button.addEventListener('click', () => answer(WHITE_SEMI[i]));
  keysElement.appendChild(button);
  keyBySemi[WHITE_SEMI[i]] = button;
});
for (const blackKey of BLACK_KEYS) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'black';
  button.style.left = `calc(100% * ${blackKey.after} / 8)`;
  button.addEventListener('click', () => answer(blackKey.semi));
  keysElement.appendChild(button);
  keyBySemi[blackKey.semi] = button;
}

// 黒鍵：♯と♭モードのときだけ答えに使う。名前は調号に合わせて♯か♭で表示
const setBlackKeys = (enabled: boolean, key: number): void => {
  for (const blackKey of BLACK_KEYS) {
    const button = keyBySemi[blackKey.semi];
    button.disabled = !enabled;
    button.tabIndex = enabled ? 0 : -1;
    button.toggleAttribute('aria-hidden', !enabled);
    button.replaceChildren();
    if (!enabled) {
      button.removeAttribute('aria-label');
      continue;
    }
    const [base, sym] = key < 0 ? blackKey.flat : blackKey.sharp;
    const baseSpan = document.createElement('span');
    baseSpan.textContent = base;
    const symSpan = document.createElement('span');
    symSpan.className = 'sym';
    symSpan.textContent = sym;
    button.append(baseSpan, symSpan);
    button.setAttribute('aria-label', base + sym);
  }
};

// ---------- 進行 ----------
let mode: Mode = MODES.includes(store.get('onpu-mode') as Mode) ? (store.get('onpu-mode') as Mode) : 'treble';
let sharpOn = store.get('onpu-sharp') === 'on';
let flatOn = store.get('onpu-flat') === 'on';
if (store.get('onpu-mode') === 'acc') {
  // 前の版の「♯と♭」タブ → まぜる＋♯♭両方
  mode = 'mix';
  sharpOn = flatOn = true;
  store.set('onpu-mode', mode);
  store.set('onpu-sharp', 'on');
  store.set('onpu-flat', 'on');
}
const accOn = () => sharpOn || flatOn;

type State = 'ready' | 'question' | 'feedback' | 'result';
let state: State = 'ready';
let queue: readonly Question[] = [];
let questionIdx = 0;
interface Result extends Question {
  chosen: number;
  isCorrect: boolean;
  elapsedMs: number;
  points: number;
}
let results: Result[] = [];
let questionStartTime = 0;
let totalMs = 0;
let tickId: ReturnType<typeof setInterval> | undefined;
let advanceId: ReturnType<typeof setTimeout> | undefined;
let sigItems: readonly SigItem[] = [];

const renderModes = (): void => {
  for (const button of modeButtons) button.setAttribute('aria-checked', String(button.dataset.mode === mode));
  for (const button of accButtons)
    button.setAttribute('aria-pressed', String(button.dataset.acc === 'sharp' ? sharpOn : flatOn));
  hintElement.textContent = accOn()
    ? '白鍵 A S D F G H J K・黒鍵 W E T Y U で回答、Enter でスタート'
    : 'A S D F G H J K で回答、Enter でスタート';
};
for (const button of modeButtons) {
  button.addEventListener('click', () => {
    mode = button.dataset.mode as Mode;
    store.set('onpu-mode', mode);
    renderModes();
    showReady();
  });
}
for (const button of accButtons) {
  button.addEventListener('click', () => {
    if (button.dataset.acc === 'sharp') sharpOn = !sharpOn;
    else flatOn = !flatOn;
    store.set('onpu-sharp', sharpOn ? 'on' : 'off');
    store.set('onpu-flat', flatOn ? 'on' : 'off');
    renderModes();
    showReady();
  });
}

const renderAnswers = (): void => {
  answersElement.replaceChildren();
  for (let i = 0; i < ROUND; i++) {
    const listItem = document.createElement('li');
    listItem.setAttribute('aria-label', `第${i + 1}問`);
    createSvg('svg', { class: 'staff-svg', viewBox: '0 0 30 30', 'aria-hidden': 'true' }, listItem);
    answersElement.appendChild(listItem);
  }
};

const renderTimer = (): void => {
  const elapsedMs = totalMs + (state === 'question' ? performance.now() - questionStartTime : 0);
  timerElement.textContent = fmtSec(elapsedMs);
};
const stopTick = (): void => {
  clearInterval(tickId);
  tickId = undefined;
};

const showReady = (): void => {
  clearTimeout(advanceId);
  stopTick();
  state = 'ready';
  queue = makeQueue(mode, { sharpOn, flatOn });
  questionIdx = 0;
  results = [];
  totalMs = 0;
  renderAnswers();
  renderTimer();
  show(resultElement, false);
  show(keysElement, false);
  show(staffElement, true);
  show(msgElement, true);
  show(actionButton, true);
  actionButton.textContent = 'スタート';
  drawStaff(staffElement, STAFF_W, queue[0].clef, [], queue[0].key);
  staffElement.setAttribute('aria-label', '五線譜');
  msgElement.textContent = accOn()
    ? '記号の横の♯・♭（調号）がつく音に注意。黒い鍵盤も使います'
    : '全10問。1問100点で、速く答えるほど点が高くなります';
};

const start = (): void => {
  show(actionButton, false);
  show(keysElement, true);
  show(resultElement, false);
  show(staffElement, true);
  show(msgElement, true);
  showQuestion();
  stopTick();
  tickId = setInterval(renderTimer, 100);
};

const showQuestion = (): void => {
  for (const button of Object.values(keyBySemi)) {
    button.classList.remove('picked-wrong', 'is-answer', 'down');
    button.querySelector('.ring')?.remove();
  }
  [...answersElement.children].forEach((listItem, i) => listItem.classList.toggle('now', i === questionIdx));
  const question = queue[questionIdx];
  setBlackKeys(accOn(), question.key);
  sigItems = drawStaff(
    staffElement,
    STAFF_W,
    question.clef,
    [{ noteIndex: question.noteIndex, x: NOTE_X }],
    question.key,
  ).keySig.items;
  const keyDesc = question.key ? `、調号は${symbolOf(question.key)}が${Math.abs(question.key)}つ` : '';
  staffElement.setAttribute('aria-label', `第${questionIdx + 1}問、${CLEFS[question.clef].name}${keyDesc}の音符`);
  msgElement.textContent = 'この音は？';
  state = 'question';
  questionStartTime = performance.now();
};

const setMsg = (lead: string, name: string, extra: string): void => {
  msgElement.replaceChildren(document.createTextNode(lead));
  if (name) {
    const span = document.createElement('span');
    span.className = 'name';
    span.textContent = name;
    msgElement.appendChild(span);
  }
  if (extra) {
    const span = document.createElement('span');
    span.className = 'pts';
    span.textContent = extra;
    msgElement.appendChild(span);
  }
};

const answer = (semi: number): void => {
  if (state !== 'question') return;
  if (!accOn() && !WHITE_SEMI.includes(semi)) return;
  const elapsedMs = performance.now() - questionStartTime;
  totalMs += elapsedMs;
  state = 'feedback';
  renderTimer();

  const question = queue[questionIdx];
  const target = targetSemi(question);
  const isCorrect = semi === target;
  const points = pointsFor(isCorrect, elapsedMs / 1000);
  results.push({ ...question, chosen: semi, isCorrect, elapsedMs, points });

  const button = keyBySemi[semi];
  button.classList.add('down');
  setTimeout(() => button.classList.remove('down'), 140);
  tone(freqOf(question.clef, semi));

  const group = staffElement.querySelector('g')!;
  const y = yOf(posOf(question));
  const box = answersElement.children[questionIdx].querySelector('svg')!;

  if (isCorrect) {
    pen(group, handLoop(NOTE_X, y, 31, 23));
    pen(box, handLoop(15, 15, 9.5, 9.5), { width: 2.2 });
    setMsg('正解', qName(question), `${fmtSec(elapsedMs)}　${points}点`);
    advanceId = setTimeout(next, 850);
    return;
  }

  pen(group, checkMark(NOTE_X, y));
  const text = createSvg(
    'text',
    {
      x: NOTE_X + 44,
      y: y + 9,
      fill: 'var(--red)',
      class: 'hand-text',
      'font-size': 26,
    },
    group,
  );
  text.textContent = qLabel(question);
  if (!prefersReducedMotion())
    text.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 200, fill: 'backwards' });
  pen(box, checkMark(15, 16, 0.5), { width: 2.2 });

  // この音にかかっている調号の記号に赤丸
  if (question.accidental) {
    const sigItem = sigItems.find((item) => item.letter === NOTES[question.noteIndex].letter);
    if (sigItem)
      pen(group, handLoop(sigItem.centerX, sigItem.centerY, sigItem.radiusX, sigItem.radiusY), {
        width: 2.6,
        delay: 250,
      });
  }

  button.classList.add('picked-wrong');
  const right = keyBySemi[target];
  right.classList.add('is-answer');
  const black = right.classList.contains('black');
  const ring = createSvg(
    'svg',
    { class: 'ring', viewBox: black ? '0 0 40 48' : '0 0 56 44', 'aria-hidden': 'true' },
    right,
  );
  pen(ring, black ? handLoop(20, 26, 15, 21) : handLoop(28, 27, 21, 15), {
    width: 2.6,
    delay: 180,
    color: black ? '#FF6B72' : undefined,
  });
  tone(freqOf(question.clef, target), 0.45);

  const base = WHITE_SEMI[question.noteIndex];
  let lead = '正しくは';
  let extra = '';
  if (question.accidental) extra = `調号の${symbolOf(question.accidental)}がつく音`;
  if (question.accidental && semi === base) lead = 'おしい。正しくは';
  else if (!question.accidental && question.key && Math.abs(semi - base) === 1) {
    lead = 'おしい。正しくは';
    extra = '調号はつかない音';
  } else if ((semi === 0 && target === 12) || (semi === 12 && target === 0)) lead = 'おしい。正しくは';
  setMsg(lead, qName(question), extra);
  advanceId = setTimeout(next, question.key ? 2300 : 1900);
};

const next = (): void => {
  questionIdx++;
  if (questionIdx >= ROUND) showResult();
  else showQuestion();
};

// 見直し用の音名（赤：正しい答え、灰色に斜線：選んだ答え）
const drawReviewLabels = (group: SVGGElement, x: number, labelY: number, question: Question, chosen: number): void => {
  const correctText = createSvg(
    'text',
    {
      x,
      y: labelY,
      'text-anchor': 'middle',
      fill: 'var(--red)',
      class: 'hand-text',
      'font-size': 20,
    },
    group,
  );
  correctText.textContent = qLabel(question);
  const chosenText = createSvg(
    'text',
    { x, y: labelY + 25, 'text-anchor': 'middle', fill: 'var(--muted)', 'font-size': 16 },
    group,
  );
  chosenText.textContent = semiName(chosen, question.key);
  const textHalfWidth = (chosenText as SVGTextElement).getComputedTextLength() / 2 + 4;
  createSvg(
    'line',
    {
      x1: x - textHalfWidth,
      x2: x + textHalfWidth,
      y1: labelY + 26,
      y2: labelY + 12,
      stroke: 'var(--red)',
      'stroke-width': 1.2,
      'stroke-linecap': 'round',
      opacity: 0.85,
    },
    group,
  );
};

const showResult = (): void => {
  state = 'result';
  stopTick();
  renderTimer();
  [...answersElement.children].forEach((listItem) => listItem.classList.remove('now'));
  const correct = results.filter((result) => result.isCorrect).length;
  const score = results.reduce((sum, result) => sum + result.points, 0);
  const misses = results.filter((result) => !result.isCorrect);

  // 自己ベストは「記号 × 調号の組み合わせ」ごと
  const bestKey = bestScoreKey(mode, { sharpOn, flatOn });
  const prev = parseBestScore(store.get(bestKey));
  const isNewBest = prev === null || score > prev;
  if (isNewBest) store.set(bestKey, String(score));

  show(keysElement, false);
  show(staffElement, false);
  show(msgElement, false);
  show(resultElement, true);
  show(actionButton, true);
  actionButton.textContent = 'もう一度';
  resultElement.replaceChildren();

  const addParagraph = (cls: string, text: string): HTMLParagraphElement => {
    const paragraph = document.createElement('p');
    paragraph.className = cls;
    paragraph.textContent = text;
    resultElement.appendChild(paragraph);
    return paragraph;
  };
  const scoreElement = addParagraph('score', String(score));
  const unit = document.createElement('small');
  unit.textContent = '点';
  scoreElement.appendChild(unit);
  addParagraph('sub', `${ROUND}問中 ${correct}問正解、合計 ${fmtSec(totalMs)}`);
  if (prev !== null) {
    if (isNewBest) addParagraph('best new', `自己ベスト更新（これまで ${prev}点）`);
    else addParagraph('best', `自己ベスト ${prev}点`);
  }

  if (misses.length) {
    addParagraph('review-label', 'まちがえた音（赤が正しい答え）');
    if (accOn()) {
      const grid = document.createElement('div');
      grid.className = 'review-grid';
      resultElement.appendChild(grid);
      const x = CLEFS.bass.sigX + MAX_KEY * SHARP_STEP + 40;
      const width = x + 44;
      const labelY = yOf(-2) + 42;
      for (const miss of misses) {
        const svg = createSvg('svg', { class: 'staff-svg', role: 'img' }, grid);
        svg.setAttribute(
          'aria-label',
          `${CLEFS[miss.clef].name}、正しくは${qName(miss)}、答えは${semiName(miss.chosen, miss.key)}`,
        );
        const { group } = drawStaff(svg, width, miss.clef, [{ noteIndex: miss.noteIndex, x }], miss.key);
        svg.setAttribute('viewBox', `0 34 ${width} ${labelY + 30 - 34}`);
        drawReviewLabels(group, x, labelY, miss, miss.chosen);
      }
    } else {
      for (const clef of ['treble', 'bass'] as const) {
        const list = misses.filter((miss) => miss.clef === clef);
        if (!list.length) continue;
        const gap = 62,
          startX = 122;
        const width = Math.max(360, startX + 6 + list.length * gap);
        const svg = createSvg('svg', { class: 'review staff-svg', role: 'img' }, resultElement);
        svg.setAttribute('aria-label', `${CLEFS[clef].name}でまちがえた音：` + list.map(qName).join('、'));
        const { group } = drawStaff(
          svg,
          width,
          clef,
          list.map((miss, i) => ({ noteIndex: miss.noteIndex, x: startX + i * gap })),
        );
        const labelY = Math.max(BOTTOM, ...list.map((miss) => yOf(posOf(miss)))) + 42;
        svg.setAttribute('viewBox', `0 34 ${width} ${labelY + 30 - 34}`);
        list.forEach((miss, i) => drawReviewLabels(group, startX + i * gap, labelY, miss, miss.chosen));
      }
    }
  }
  actionButton.focus({ preventScroll: true });
};

actionButton.addEventListener('click', () => {
  if (state === 'result') showReady();
  if (state === 'ready') start();
});

document.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
  if (state === 'question') {
    let semi = KEY_SEMI[event.key.toLowerCase()];
    if (semi === undefined && /^[1-8]$/.test(event.key)) semi = WHITE_SEMI[Number(event.key) - 1];
    if (semi !== undefined) {
      event.preventDefault();
      answer(semi);
    }
    return;
  }
  if ((state === 'ready' || state === 'result') && (event.key === 'Enter' || event.key === ' ')) {
    const activeElement = document.activeElement;
    // ボタンにフォーカスがあるときはそのボタンに任せる（ただし選択中のモードのタブならスタート）
    if (
      activeElement &&
      activeElement.tagName === 'BUTTON' &&
      !(activeElement.classList.contains('mode') && (activeElement as HTMLButtonElement).dataset.mode === mode)
    )
      return;
    event.preventDefault();
    actionButton.click();
  }
});

setSoundEnabled(store.get('onpu-sound') !== 'off');
renderSound();
renderModes();
setBlackKeys(false, 0);
showReady();
