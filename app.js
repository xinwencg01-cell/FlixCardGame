/* ============================================================
   听见记忆 · 翻牌配对
   纯前端 / 无第三方依赖
   交互：触屏点击 + 浏览器语音识别（Web Speech API）
   输出：翻牌动画 + 语音合成 + 震动 + 计时 / 进度
   ============================================================ */
(() => {
  'use strict';

  const FRUITS = [
    { id: 'apple', name: '苹果', emoji: '🍎' },
    { id: 'banana', name: '香蕉', emoji: '🍌' },
    { id: 'grape', name: '葡萄', emoji: '🍇' },
    { id: 'strawberry', name: '草莓', emoji: '🍓' },
    { id: 'peach', name: '桃子', emoji: '🍑' },
    { id: 'watermelon', name: '西瓜', emoji: '🍉' },
    { id: 'orange', name: '橘子', emoji: '🍊' },
    { id: 'kiwi', name: '猕猴桃', emoji: '🥝' },
    { id: 'pineapple', name: '菠萝', emoji: '🍍' },
    { id: 'coconut', name: '椰子', emoji: '🥥' },
    { id: 'cherry', name: '樱桃', emoji: '🍒' },
    { id: 'lemon', name: '柠檬', emoji: '🍋' }
  ];

  const DIFFICULTIES = {
    8: { pairs: 4, label: '轻松', short: '4 对', kicker: '轻松模式 · 4 对' },
    16: { pairs: 8, label: '标准', short: '8 对', kicker: '标准模式 · 8 对' },
    24: { pairs: 12, label: '挑战', short: '12 对', kicker: '挑战模式 · 12 对' }
  };

  const BEST_KEY = 'tingjianjiyi.best.v1';
  const SOUND_KEY = 'tingjianjiyi.sound.v1';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const dom = {
    screens: {
      home: $('#screen-home'),
      game: $('#screen-game'),
      result: $('#screen-result')
    },
    homeBest: $('#homeBest'),
    startBtn: $('#startBtn'),
    difficultyBtns: $$('.difficulty'),
    homeSoundBtn: $('#homeSoundBtn'),
    gameSoundBtn: $('#gameSoundBtn'),
    voiceTestBtn: $('#voiceTestBtn'),
    voicePill: $('#voicePill'),
    voicePillText: $('#voicePillText'),
    backBtn: $('#backBtn'),
    gameKicker: $('#gameKicker'),
    timeValue: $('#timeValue'),
    movesValue: $('#movesValue'),
    pairsValue: $('#pairsValue'),
    pairsTotal: $('#pairsTotal'),
    progressBar: $('#progressBar'),
    board: $('#board'),
    boardHint: $('#boardHint'),
    micBtn: $('#micBtn'),
    keyboardBtn: $('#keyboardBtn'),
    voiceCaption: $('#voiceCaption'),
    voiceCaptionText: $('#voiceCaptionText'),
    pauseBtn: $('#pauseBtn'),
    voiceInputSheet: $('#voiceInputSheet'),
    voiceCommandInput: $('#voiceCommandInput'),
    voiceCommandSend: $('#voiceCommandSend'),
    helpKeyboardBtn: $('#helpKeyboardBtn'),
    resultDifficulty: $('#resultDifficulty'),
    resultTitle: $('#result-title'),
    resultStars: $('#resultStars'),
    resultSub: $('#resultSub'),
    resultTime: $('#resultTime'),
    resultMoves: $('#resultMoves'),
    resultAccuracy: $('#resultAccuracy'),
    bestBanner: $('#bestBanner'),
    bestBannerText: $('#bestBannerText'),
    againBtn: $('#againBtn'),
    changeBtn: $('#changeBtn'),
    confetti: $('#confetti'),
    scrim: $('#scrim'),
    helpSheet: $('#helpSheet'),
    pauseSheet: $('#pauseSheet'),
    restartSheet: $('#restartSheet'),
    resumeBtn: $('#resumeBtn'),
    pauseHomeBtn: $('#pauseHomeBtn'),
    confirmRestartBtn: $('#confirmRestartBtn'),
    supportNote: $('#supportNote'),
    toast: $('#toast')
  };

  const state = {
    screen: 'home',
    difficulty: 8,
    cards: [],
    pairs: 4,
    first: null,
    matchedPairs: 0,
    moves: 0,
    seconds: 0,
    started: false,
    paused: false,
    finished: false,
    lock: false,
    timerId: null,
    resultTimer: null,
    gameToken: 0,
    uid: 0,
    sound: true,
    voiceSupported: false,
    listening: false,
    voiceStopRequested: false,
    voiceFailed: false,
    openSheet: null,
    preview: false,
    recognition: null,
    lastResult: null,
    lastFocus: null
  };

  let toastTimer = null;
  let captionTimer = null;

  /* ---------- 基础工具 ---------- */
  function shuffle(list) {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function formatTime(totalSeconds) {
    const safe = Math.max(0, Number(totalSeconds) || 0);
    const minutes = Math.floor(safe / 60);
    const seconds = safe % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  function readBests() {
    try {
      const raw = localStorage.getItem(BEST_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (error) {
      return {};
    }
  }

  function writeBests(bests) {
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify(bests));
    } catch (error) {
      /* 隐私模式下 localStorage 可能不可用，游戏本身不受影响 */
    }
  }

  function showToast(message, duration = 2400) {
    dom.toast.textContent = message;
    dom.toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.classList.remove('is-visible');
    }, duration);
  }

  function vibrate(pattern) {
    if (!state.sound) return;
    if (navigator.vibrate) {
      try {
        navigator.vibrate(pattern);
      } catch (error) {
        /* 部分 iOS 浏览器不支持震动 */
      }
    }
  }

  /* ---------- 声音 / 语音合成 ---------- */
  let zhVoice = null;

  function pickChineseVoice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;
    return (
      voices.find((voice) => /zh[-_]CN/i.test(voice.lang) && /Xiaoxiao|Huihui|Yaoyao|Tingting|Mei/i.test(voice.name)) ||
      voices.find((voice) => /zh[-_]CN/i.test(voice.lang)) ||
      voices.find((voice) => /^zh/i.test(voice.lang)) ||
      null
    );
  }

  if ('speechSynthesis' in window) {
    zhVoice = pickChineseVoice();
    window.speechSynthesis.addEventListener?.('voiceschanged', () => {
      zhVoice = pickChineseVoice();
    });
  }

  function speak(text, options = {}) {
    if (!state.sound || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    if (options.interrupt !== false) synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = options.rate ?? 1.02;
    utterance.pitch = options.pitch ?? 1.04;
    utterance.volume = 1;
    if (zhVoice) utterance.voice = zhVoice;
    synth.speak(utterance);
  }

  function stopSpeaking() {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }

  function reflectSound() {
    [dom.homeSoundBtn, dom.gameSoundBtn].forEach((button) => {
      button.classList.toggle('is-muted', !state.sound);
      button.setAttribute('aria-pressed', String(state.sound));
      button.setAttribute('aria-label', state.sound ? '关闭声音和震动' : '打开声音和震动');
    });
  }

  function setSound(next) {
    state.sound = Boolean(next);
    try {
      localStorage.setItem(SOUND_KEY, String(state.sound));
    } catch (error) {
      /* ignore */
    }
    reflectSound();
    if (!state.sound) {
      stopSpeaking();
      showToast('已静音，震动也一起关闭了');
    } else {
      showToast('声音和震动已开启');
      speak('声音已开启');
    }
  }

  /* ---------- 语音识别 ---------- */
  function isSecureForMic() {
    if (window.isSecureContext) return true;
    // 本地打开 file:// 时部分浏览器也允许麦克风；其余 http 局域网地址会被拦截。
    return location.protocol === 'file:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  }

  function setupRecognition() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      state.voiceSupported = false;
      updateVoiceAvailability();
      return;
    }

    const recognition = new Recognition();
    recognition.lang = 'zh-CN';
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      state.listening = true;
      state.voiceFailed = false;
      dom.micBtn.classList.add('is-listening');
      dom.micBtn.setAttribute('aria-pressed', 'true');
      dom.voiceCaption.classList.remove('is-fallback');
      dom.voiceCaption.classList.add('is-listening');
      setVoiceCaption('正在听…说「翻牌」或「第一行第二张」', true);
    };

    recognition.onresult = (event) => {
      let interim = '';
      let finalText = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalText += transcript;
        else interim += transcript;
      }
      if (interim) setVoiceCaption(`听到：${interim}`, true);
      if (finalText.trim()) {
        state.voiceFailed = false;
        dom.voiceCaption.classList.remove('is-fallback');
        handleVoiceCommand(finalText.trim());
      }
    };

    recognition.onerror = (event) => {
      state.listening = false;
      dom.micBtn.classList.remove('is-listening');
      dom.micBtn.setAttribute('aria-pressed', 'false');
      dom.voiceCaption.classList.remove('is-listening');

      const code = event.error;
      if (code === 'aborted') {
        if (state.voiceStopRequested) return;
        state.voiceFailed = true;
        setVoiceCaption('语音被系统中断 · 点键盘图标继续', false);
        dom.voiceCaption.classList.add('is-fallback');
        showToast('手机语音服务不可用，可点键盘图标用系统语音输入');
        return;
      }
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        state.voiceFailed = true;
        setVoiceCaption('麦克风未授权 · 可点键盘图标继续', false);
        dom.voiceCaption.classList.add('is-fallback');
        showToast('需要允许麦克风权限；触屏依然可以继续玩');
      } else if (code === 'no-speech') {
        setVoiceCaption('没听到声音，靠近一点再说一次', false);
      } else if (code === 'network') {
        state.voiceFailed = true;
        setVoiceCaption('语音服务连接失败 · 可点键盘图标继续', false);
        dom.voiceCaption.classList.add('is-fallback');
        showToast('语音识别需要网络；可点键盘图标或触屏继续');
      } else {
        setVoiceCaption('语音没听清，再试一次', false);
      }
    };

    recognition.onend = () => {
      state.listening = false;
      dom.micBtn.classList.remove('is-listening');
      dom.micBtn.setAttribute('aria-pressed', 'false');
      dom.voiceCaption.classList.remove('is-listening');
      if (!dom.voiceCaptionText.textContent.includes('听到')) {
        resetVoiceCaptionLater(1500);
      }
    };

    state.recognition = recognition;
    state.voiceSupported = true;
    updateVoiceAvailability();
  }

  function updateVoiceAvailability() {
    const secure = isSecureForMic();
    if (!state.voiceSupported) {
      dom.voicePill.classList.add('is-offline');
      dom.voicePillText.textContent = '触屏模式';
      dom.voiceTestBtn.textContent = '查看玩法';
      dom.supportNote.textContent =
        '当前浏览器没有提供语音识别接口，触屏玩法完全可用。若想体验语音，请用安卓 Chrome / Edge 打开，或部署到 HTTPS 地址。';
      dom.micBtn.setAttribute('aria-label', '当前浏览器不支持语音识别，点击查看说明');
      return;
    }
    if (!secure) {
      dom.voicePill.classList.add('is-offline');
      dom.voicePillText.textContent = '需 HTTPS';
      dom.supportNote.textContent =
        '当前页面不是 HTTPS / localhost，浏览器会拦截麦克风。部署到 HTTPS 后语音即可使用；触屏玩法不受影响。';
      dom.micBtn.setAttribute('aria-label', '当前页面不是安全环境，语音可能被浏览器拦截');
      return;
    }
    dom.voicePill.classList.remove('is-offline');
    dom.voicePillText.textContent = '语音就绪';
    dom.supportNote.textContent =
      '语音识别调用浏览器原生 Web Speech API，首次使用需允许麦克风；不支持时可继续用触屏。';
  }

  function startVoice() {
    if (state.screen !== 'game' || state.finished) {
      showToast('进入游戏后就能用语音翻牌');
      return;
    }
    if (state.paused) {
      showToast('先继续游戏，再使用语音');
      return;
    }
    if (!state.voiceSupported) {
      openSheet('help');
      showToast('该浏览器不支持语音识别，可以用触屏继续');
      return;
    }
    if (!isSecureForMic()) {
      showToast('语音需要 HTTPS 或 localhost 环境');
      openSheet('help');
      return;
    }
    if (state.listening) {
      stopVoice();
      return;
    }
    state.voiceStopRequested = false;
    state.voiceFailed = false;
    try {
      state.recognition.start();
    } catch (error) {
      showToast('语音启动失败，请再试一次');
    }
  }

  function stopVoice() {
    if (!state.recognition) return;
    state.voiceStopRequested = true;
    try {
      state.recognition.stop();
    } catch (error) {
      /* ignore */
    }
    setTimeout(() => {
      state.voiceStopRequested = false;
    }, 600);
  }

  function setVoiceCaption(text, listening = false) {
    dom.voiceCaptionText.textContent = text;
    dom.voiceCaption.classList.toggle('is-listening', listening);
    dom.voiceCaption.classList.toggle('is-fallback', !listening && /键盘|中断/.test(text));
    clearTimeout(captionTimer);
  }

  function resetVoiceCaptionLater(delay = 3800) {
    clearTimeout(captionTimer);
    captionTimer = setTimeout(() => {
      if (state.screen !== 'game' || state.paused || state.listening) return;
      setVoiceCaption(defaultVoiceHint());
    }, delay);
  }

  function defaultVoiceHint() {
    if (state.voiceFailed) return '语音被系统中断 · 点键盘图标继续';
    return state.voiceSupported && isSecureForMic()
      ? '点麦克风，说「翻牌」'
      : '轻触卡片也能完成配对';
  }

  function openVoiceInput() {
    if (state.screen === 'home') {
      startGame(state.difficulty);
    } else if (state.screen !== 'game') {
      showToast('进入游戏后就能输入语音指令');
      return;
    }
    if (state.listening) stopVoice();
    openSheet('voiceInput');
    setTimeout(() => {
      if (dom.voiceCommandInput) dom.voiceCommandInput.focus();
    }, 380);
  }

  function submitVoiceCommand() {
    const text = dom.voiceCommandInput.value.trim();
    if (!text) {
      showToast('先输入或说一条指令，例如「翻牌」');
      dom.voiceCommandInput.focus();
      return;
    }
    closeSheets(true);
    state.voiceFailed = false;
    setVoiceCaption(`指令：${text}`, false);
    handleVoiceCommand(text);
  }

  /* ---------- 语音指令解析 ---------- */
  const CN_NUMBERS = {
    零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4,
    五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10
  };

  function parseNumber(value) {
    if (/^\d+$/.test(value)) return Number(value);
    if (value === '十') return 10;
    if (value.includes('十')) {
      const [tens, ones] = value.split('十');
      const high = tens ? CN_NUMBERS[tens] : 1;
      const low = ones ? CN_NUMBERS[ones] : 0;
      return (high || 0) * 10 + (low || 0);
    }
    return CN_NUMBERS[value] ?? NaN;
  }

  function normalizeCommand(text) {
    return text
      .replace(/[\s,，。.!！?？、；;：:'"“”‘’]/g, '')
      .replace(/please|麻烦/g, '')
      .toLowerCase();
  }

  function handleVoiceCommand(rawText) {
    const text = normalizeCommand(rawText);
    if (!text) return;

    setVoiceCaption(`听到：${rawText}`, false);
    resetVoiceCaptionLater(4200);

    if (/重开|重新开始|重新来|洗牌|再来一局/.test(text)) {
      openSheet('restart');
      speak('要重新洗牌吗');
      return;
    }

    if (/帮助|怎么玩|规则|不会玩/.test(text)) {
      openSheet('help');
      speak('我来说一下玩法');
      return;
    }

    if (state.paused) {
      if (/继续|接着来|开始/.test(text)) {
        resumeGame();
      } else {
        showToast('游戏暂停中，说「继续」可以恢复');
      }
      return;
    }

    if (/暂停|停一下|休息|稍等/.test(text)) {
      pauseGame();
      speak('已暂停');
      return;
    }

    if (/关掉声音|关闭声音|静音|关声音|声音关/.test(text)) {
      setSound(false);
      return;
    }
    if (/打开声音|开启声音|声音开|别静音/.test(text)) {
      setSound(true);
      return;
    }

    if (/回首页|退出|返回首页/.test(text)) {
      pauseGame();
      showToast('可从暂停面板退出本局');
      return;
    }

    if (/最后一张/.test(text)) {
      const available = state.cards.filter((card) => !card.matched && !card.flipped);
      if (!available.length) {
        showToast('没有可以翻的牌了');
        return;
      }
      flipCardAt(state.cards.indexOf(available[available.length - 1]), 'voice');
      return;
    }

    const gridMatch = text.match(/第?([一二三四五六七八九十两\d]+)[行排]第?([一二三四五六七八九十两\d]+)[张列个]?/);
    if (gridMatch) {
      const row = parseNumber(gridMatch[1]);
      const col = parseNumber(gridMatch[2]);
      if (!Number.isFinite(row) || !Number.isFinite(col) || row < 1 || row > 6 || col < 1 || col > 4) {
        showToast('坐标超出范围，试试「第一行第二张」');
        return;
      }
      const index = (row - 1) * 4 + (col - 1);
      if (index >= state.cards.length) {
        showToast(`这个难度没有第 ${row} 行`);
        return;
      }
      flipCardAt(index, 'voice');
      return;
    }

    const cornerMatch = text.match(/(左上|右上|左下|右下)/);
    if (cornerMatch) {
      const rows = Math.ceil(state.cards.length / 4);
      const row = cornerMatch[1].includes('下') ? rows : 1;
      const col = cornerMatch[1].includes('右') ? 4 : 1;
      flipCardAt((row - 1) * 4 + (col - 1), 'voice');
      return;
    }

    const nthMatch = text.match(/第?([一二三四五六七八九十两\d]+)张/);
    if (nthMatch) {
      const nth = parseNumber(nthMatch[1]);
      const available = state.cards.filter((card) => !card.matched && !card.flipped);
      if (!Number.isFinite(nth) || nth < 1 || nth > available.length) {
        showToast(`现在只剩 ${available.length} 张没翻，换个位置试试`);
        return;
      }
      flipCardAt(state.cards.indexOf(available[nth - 1]), 'voice');
      return;
    }

    if (/翻牌|翻开|翻一张|下一张|随便翻|帮我翻|选一张/.test(text)) {
      const next = state.cards.findIndex((card) => !card.matched && !card.flipped);
      if (next === -1) {
        showToast('没有可以翻的牌了');
        return;
      }
      flipCardAt(next, 'voice');
      return;
    }

    if (/再来|下一局/.test(text)) {
      openSheet('restart');
      return;
    }

    showToast('没听清，试试说「翻牌」或「第一行第二张」');
    setVoiceCaption('没听清 · 试试「翻牌」或「第一行第二张」', false);
  }

  /* ---------- 页面 / 面板 ---------- */
  function showScreen(name) {
    state.screen = name;
    Object.entries(dom.screens).forEach(([key, element]) => {
      element.classList.toggle('is-active', key === name);
    });
    window.scrollTo(0, 0);
  }

  function openSheet(name) {
    if (state.openSheet === name) return;
    closeSheets(true);
    const sheet = dom[`${name}Sheet`];
    if (!sheet) return;
    state.openSheet = name;
    state.lastFocus = document.activeElement;
    dom.scrim.hidden = false;
    sheet.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => {
      dom.scrim.classList.add('is-visible');
      sheet.classList.add('is-open');
      document.body.classList.add('is-locked');
      const focusTarget = sheet.querySelector('button');
      focusTarget?.focus({ preventScroll: true });
    });
  }

  function closeSheets(immediate = false) {
    const sheet = state.openSheet ? dom[`${state.openSheet}Sheet`] : null;
    state.openSheet = null;
    if (!sheet) {
      dom.scrim.classList.remove('is-visible');
      if (immediate) dom.scrim.hidden = true;
      document.body.classList.remove('is-locked');
      return;
    }
    sheet.classList.remove('is-open');
    sheet.setAttribute('aria-hidden', 'true');
    dom.scrim.classList.remove('is-visible');
    document.body.classList.remove('is-locked');
    const finish = () => {
      dom.scrim.hidden = true;
      if (state.lastFocus && typeof state.lastFocus.focus === 'function') {
        state.lastFocus.focus({ preventScroll: true });
      }
      state.lastFocus = null;
    };
    if (immediate) finish();
    else setTimeout(finish, 330);
  }

  function setHint(text, live = false) {
    dom.boardHint.textContent = text;
    dom.boardHint.classList.toggle('is-live', live);
  }

  /* ---------- 游戏逻辑 ---------- */
  function buildDeck(pairCount) {
    const picked = shuffle(FRUITS).slice(0, pairCount);
    const cards = [];
    picked.forEach((fruit) => {
      cards.push({ uid: ++state.uid, fruit, flipped: false, matched: false });
      cards.push({ uid: ++state.uid, fruit, flipped: false, matched: false });
    });
    return shuffle(cards);
  }

  function cardAria(card, index) {
    const row = Math.floor(index / 4) + 1;
    const col = (index % 4) + 1;
    if (card.matched) return `第${row}行第${col}列，${card.fruit.name}，已配对`;
    if (card.flipped) return `第${row}行第${col}列，${card.fruit.name}，已翻开`;
    return `第${row}行第${col}列，未翻开的卡片`;
  }

  function renderBoard() {
    const config = DIFFICULTIES[state.difficulty];
    dom.board.dataset.count = String(state.difficulty);
    dom.board.innerHTML = state.cards
      .map((card, index) => `
        <button class="card" type="button" data-uid="${card.uid}" style="--i:${index}" aria-label="${cardAria(card, index)}">
          <span class="card-inner" aria-hidden="true">
            <span class="card-face card-back">
              <span class="card-mark">记</span>
              <span class="card-index">${String(index + 1).padStart(2, '0')}</span>
            </span>
            <span class="card-face card-front">
              <span class="card-emoji">${card.fruit.emoji}</span>
              <span class="card-name">${card.fruit.name}</span>
            </span>
          </span>
        </button>`)
      .join('');
    dom.pairsTotal.textContent = String(config.pairs);
  }

  function paintCard(card) {
    const element = dom.board.querySelector(`[data-uid="${card.uid}"]`);
    if (!element) return;
    const index = state.cards.indexOf(card);
    element.classList.toggle('is-flipped', card.flipped && !card.matched);
    element.classList.toggle('is-matched', card.matched);
    element.setAttribute('aria-label', cardAria(card, index));
  }

  function updateHud() {
    dom.timeValue.textContent = formatTime(state.seconds);
    dom.movesValue.textContent = String(state.moves);
    dom.pairsValue.textContent = String(state.matchedPairs);
    const percent = state.pairs ? Math.round((state.matchedPairs / state.pairs) * 100) : 0;
    dom.progressBar.style.width = `${percent}%`;
  }

  function startTimer() {
    if (state.started || state.preview) return;
    state.started = true;
    clearInterval(state.timerId);
    state.timerId = setInterval(() => {
      if (state.paused || state.finished) return;
      state.seconds += 1;
      updateHud();
    }, 1000);
    setHint('计时开始 · 记住它们的位置', true);
  }

  function stopTimer() {
    clearInterval(state.timerId);
    state.timerId = null;
  }

  function startGame(difficulty = state.difficulty, options = {}) {
    const nextDifficulty = DIFFICULTIES[difficulty] ? difficulty : 8;
    closeSheets(true);
    stopTimer();
    stopSpeaking();
    stopVoice();
    clearTimeout(state.resultTimer);
    state.resultTimer = null;
    state.gameToken += 1;

    state.difficulty = nextDifficulty;
    state.pairs = DIFFICULTIES[nextDifficulty].pairs;
    state.cards = buildDeck(state.pairs);
    state.first = null;
    state.matchedPairs = 0;
    state.moves = 0;
    state.seconds = 0;
    state.started = false;
    state.paused = false;
    state.finished = false;
    state.lock = false;
    state.preview = Boolean(options.preview);
    state.lastResult = null;

    dom.gameKicker.textContent = DIFFICULTIES[nextDifficulty].kicker;
    dom.pairsTotal.textContent = String(state.pairs);
    setVoiceCaption(defaultVoiceHint());
    renderBoard();
    updateHud();
    setHint('点击任意卡片开始计时', false);
    syncDifficultyButtons();
    showScreen('game');

    if (!state.preview) {
      speak(`${DIFFICULTIES[nextDifficulty].label}难度，${state.pairs} 对水果，开始吧`);
    }
  }

  function flipCardAt(index, source = 'tap') {
    if (state.screen !== 'game' || state.finished || state.paused || state.lock) return;
    const card = state.cards[index];
    if (!card) return;

    if (card.matched) {
      if (source === 'voice') showToast('这张已经配对啦，换一张');
      return;
    }
    if (card.flipped) {
      if (source === 'voice') showToast('这张已经翻开了，换一张');
      return;
    }

    if (!state.started) startTimer();

    card.flipped = true;
    paintCard(card);

    if (!state.first) {
      state.first = card;
      speak(card.fruit.name);
      setHint('再翻一张，看看是不是同款', true);
      return;
    }

    state.moves += 1;
    updateHud();

    const first = state.first;
    if (first.fruit.id === card.fruit.id) {
      state.lock = true;
      state.matchedPairs += 1;
      first.matched = true;
      card.matched = true;
      paintCard(first);
      paintCard(card);
      state.first = null;
      updateHud();
      vibrate([18, 36, 24]);
      speak(`${card.fruit.name}，配对成功`);
      setHint(`配对成功 · 还剩 ${state.pairs - state.matchedPairs} 对`, true);

      if (state.matchedPairs === state.pairs) {
        finishGame();
      } else {
        const token = state.gameToken;
        setTimeout(() => {
          if (token !== state.gameToken) return;
          state.lock = false;
          if (!state.preview) resetVoiceCaptionLater(1200);
        }, 440);
      }
      return;
    }

    state.lock = true;
    const token = state.gameToken;
    const firstElement = dom.board.querySelector(`[data-uid="${first.uid}"]`);
    const secondElement = dom.board.querySelector(`[data-uid="${card.uid}"]`);
    firstElement?.classList.add('is-wrong');
    secondElement?.classList.add('is-wrong');
    vibrate(70);
    speak('不是一对，再试试');
    setHint('不是一对 · 记住它们的位置', true);

    setTimeout(() => {
      if (token !== state.gameToken) return;
      first.flipped = false;
      card.flipped = false;
      firstElement?.classList.remove('is-wrong');
      secondElement?.classList.remove('is-wrong');
      paintCard(first);
      paintCard(card);
      state.first = null;
      state.lock = false;
      if (!state.finished) setHint('继续找 · 你可以用语音说「翻牌」', false);
    }, 820);
  }

  function calculateStars(moves, pairs) {
    if (moves <= pairs * 1.5) return 3;
    if (moves <= pairs * 2) return 2;
    return 1;
  }

  function saveBestIfNeeded(result) {
    const bests = readBests();
    const previous = bests[result.difficulty];
    const better =
      !previous ||
      result.moves < previous.moves ||
      (result.moves === previous.moves && result.seconds < previous.seconds);
    if (better) {
      bests[result.difficulty] = {
        moves: result.moves,
        seconds: result.seconds,
        date: new Date().toISOString()
      };
      writeBests(bests);
      return true;
    }
    return false;
  }

  function finishGame() {
    if (state.finished) return;
    state.finished = true;
    stopTimer();
    stopVoice();
    const result = {
      difficulty: state.difficulty,
      pairs: state.pairs,
      moves: state.moves,
      seconds: state.seconds,
      stars: calculateStars(state.moves, state.pairs)
    };
    state.lastResult = result;
    const isNewBest = state.preview ? false : saveBestIfNeeded(result);
    if (!state.preview) {
      speak(`太棒了，全部配对成功，用时${formatTime(result.seconds)}，一共${result.moves}步`);
    }
    const token = state.gameToken;
    clearTimeout(state.resultTimer);
    state.resultTimer = setTimeout(() => {
      if (token !== state.gameToken) return;
      showResult(result, isNewBest);
    }, state.preview ? 40 : 1050);
  }

  function starSubtitle(stars) {
    if (stars === 3) return '耳朵和记忆都在线，漂亮的一局。';
    if (stars === 2) return '稳稳当当，再少几步就满星了。';
    return '全都找到啦，下一局试试先记住四个角。';
  }

  function showResult(result, isNewBest) {
    state.finished = true;
    state.paused = false;
    stopTimer();
    dom.resultDifficulty.textContent = `${DIFFICULTIES[result.difficulty].label} · ${result.pairs} 对`;
    dom.resultTime.textContent = formatTime(result.seconds);
    dom.resultMoves.textContent = String(result.moves);
    const accuracy = Math.min(100, Math.round((result.pairs / Math.max(1, result.moves)) * 100));
    dom.resultAccuracy.innerHTML = `${accuracy}<small>%</small>`;
    dom.resultSub.textContent = starSubtitle(result.stars);
    $$('span', dom.resultStars).forEach((star, index) => {
      star.classList.toggle('is-on', index < result.stars);
    });

    if (isNewBest) {
      dom.bestBanner.classList.remove('is-muted');
      dom.bestBannerText.textContent = '新的最佳纪录！已保存到本机';
    } else {
      const best = readBests()[result.difficulty];
      dom.bestBanner.classList.add('is-muted');
      dom.bestBannerText.textContent = best
        ? `本机最佳：${best.moves} 步 · ${formatTime(best.seconds)}`
        : '成绩已保存，下次可以挑战更少步数';
    }

    burstConfetti(result.stars);
    showScreen('result');
    vibrate([20, 60, 20, 60, 40]);
  }

  function burstConfetti(stars = 3) {
    dom.confetti.innerHTML = '';
    const colors = ['#ff7b61', '#f4c95d', '#2e8a68', '#7c6cf0', '#f7b7a3', '#ffffff'];
    const count = state.preview ? 22 : 34 + stars * 5;
    for (let i = 0; i < count; i += 1) {
      const piece = document.createElement('i');
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = colors[i % colors.length];
      piece.style.setProperty('--drift', `${(Math.random() - 0.5) * 180}px`);
      piece.style.setProperty('--spin', `${Math.random() * 900 - 450}deg`);
      piece.style.animationDelay = `${Math.random() * 0.7}s`;
      piece.style.width = `${4 + Math.random() * 6}px`;
      piece.style.height = `${8 + Math.random() * 9}px`;
      if (state.preview) {
        piece.style.top = `${8 + Math.random() * 72}%`;
        piece.style.opacity = '0.7';
        piece.style.transform = `rotate(${Math.random() * 360}deg)`;
      }
      dom.confetti.appendChild(piece);
    }
  }

  function pauseGame() {
    if (state.screen !== 'game' || state.finished) return;
    state.paused = true;
    stopTimer();
    stopVoice();
    openSheet('pause');
  }

  function resumeGame() {
    state.paused = false;
    closeSheets();
    if (state.started && !state.finished) {
      state.timerId = setInterval(() => {
        if (state.paused || state.finished) return;
        state.seconds += 1;
        updateHud();
      }, 1000);
    }
    setVoiceCaption(defaultVoiceHint());
    showToast('继续找吧');
  }

  function goHome() {
    stopTimer();
    stopVoice();
    stopSpeaking();
    clearTimeout(state.resultTimer);
    state.resultTimer = null;
    state.gameToken += 1;
    state.paused = false;
    state.finished = false;
    state.preview = false;
    closeSheets(true);
    renderBest();
    syncDifficultyButtons();
    showScreen('home');
  }

  /* ---------- 难度 / 首页 ---------- */
  function syncDifficultyButtons() {
    dom.difficultyBtns.forEach((button) => {
      const active = Number(button.dataset.difficulty) === state.difficulty;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-checked', String(active));
    });
  }

  function renderBest() {
    const bests = readBests();
    const best = bests[state.difficulty];
    if (!best) {
      dom.homeBest.textContent = '暂无纪录';
      return;
    }
    dom.homeBest.textContent = `最佳 ${best.moves} 步 · ${formatTime(best.seconds)}`;
  }

  function selectDifficulty(difficulty) {
    if (!DIFFICULTIES[difficulty]) return;
    state.difficulty = difficulty;
    syncDifficultyButtons();
    renderBest();
  }

  /* ---------- 预览模式（用于生成报告截图） ---------- */
  function stagePreviewBoard() {
    const chosen = [
      FRUITS.find((fruit) => fruit.id === 'apple'),
      FRUITS.find((fruit) => fruit.id === 'banana'),
      FRUITS.find((fruit) => fruit.id === 'grape'),
      FRUITS.find((fruit) => fruit.id === 'strawberry')
    ];
    const layout = [chosen[0], chosen[1], chosen[2], chosen[3], chosen[0], chosen[1], chosen[2], chosen[3]];
    state.cards = layout.map((fruit) => ({ uid: ++state.uid, fruit, flipped: false, matched: false }));
    state.cards[0].matched = true;
    state.cards[4].matched = true;
    state.cards[2].flipped = true;
    state.first = state.cards[2];
    state.pairs = 4;
    state.matchedPairs = 1;
    state.moves = 3;
    state.seconds = 67;
    state.started = true;
    state.lock = false;
    renderBoard();
    updateHud();
    setHint('再翻一张 · 语音说「翻开第二行第一张」也可以', true);
    requestAnimationFrame(() => {
      paintCard(state.cards[0]);
      paintCard(state.cards[4]);
      paintCard(state.cards[2]);
    });
  }

  function setupPreview() {
    const params = new URLSearchParams(location.search);
    const preview = params.get('preview');
    if (!preview) return;

    state.preview = true;
    reflectSound();
    document.body.classList.add('is-preview');

    // 仅预览模式暴露测试入口，方便做自动化验收；正常游戏不挂载。
    window.__memoryFlipDebug = {
      state,
      handleVoiceCommand,
      flipCardAt,
      startGame
    };

    if (preview === 'help') {
      openSheet('help');
      return;
    }

    if (preview === 'game' || preview === 'voice') {
      startGame(8, { preview: true });
      stagePreviewBoard();
      if (preview === 'voice') {
        state.listening = true;
        dom.micBtn.classList.add('is-listening');
        dom.micBtn.setAttribute('aria-pressed', 'true');
        dom.voiceCaption.classList.add('is-listening');
        setVoiceCaption('听到：翻开第二行第一张', true);
      }
      return;
    }

    if (preview === 'win') {
      startGame(8, { preview: true });
      state.cards.forEach((card) => { card.matched = true; card.flipped = false; });
      state.matchedPairs = state.pairs;
      state.moves = 6;
      state.seconds = 52;
      state.started = true;
      renderBoard();
      updateHud();
      showResult(
        { difficulty: 8, pairs: 4, moves: 6, seconds: 52, stars: 3 },
        true
      );
    }
  }

  /* ---------- 事件绑定 ---------- */
  function bindEvents() {
    dom.difficultyBtns.forEach((button) => {
      button.addEventListener('click', () => {
        selectDifficulty(Number(button.dataset.difficulty));
      });
    });

    dom.startBtn.addEventListener('click', () => startGame(state.difficulty));
    dom.voiceTestBtn.addEventListener('click', () => {
      if (!state.voiceSupported) {
        openSheet('help');
        showToast('当前浏览器不支持语音识别，可先用触屏玩');
        return;
      }
      startGame(state.difficulty);
      showToast('看到麦克风图标后，允许权限并说话');
      setTimeout(() => {
        stopSpeaking();
        startVoice();
      }, 420);
    });

    [dom.homeSoundBtn, dom.gameSoundBtn].forEach((button) => {
      button.addEventListener('click', () => setSound(!state.sound));
    });

    dom.backBtn.addEventListener('click', () => {
      if (state.started && state.moves > 0 && !state.finished) pauseGame();
      else goHome();
    });

    dom.pauseBtn.addEventListener('click', pauseGame);
    dom.resumeBtn.addEventListener('click', resumeGame);
    dom.pauseHomeBtn.addEventListener('click', goHome);
    dom.confirmRestartBtn.addEventListener('click', () => {
      const difficulty = state.difficulty;
      closeSheets(true);
      startGame(difficulty);
    });

    dom.board.addEventListener('click', (event) => {
      const cardElement = event.target.closest('.card');
      if (!cardElement) return;
      const uid = Number(cardElement.dataset.uid);
      const index = state.cards.findIndex((card) => card.uid === uid);
      if (index >= 0) flipCardAt(index, 'tap');
    });

    dom.micBtn.addEventListener('click', startVoice);
    dom.keyboardBtn.addEventListener('click', openVoiceInput);
    dom.helpKeyboardBtn.addEventListener('click', openVoiceInput);
    dom.voiceCommandSend.addEventListener('click', submitVoiceCommand);
    dom.voiceCommandInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        submitVoiceCommand();
      }
    });

    dom.againBtn.addEventListener('click', () => {
      startGame(state.difficulty);
    });
    dom.changeBtn.addEventListener('click', goHome);

    $$('[data-open]').forEach((button) => {
      button.addEventListener('click', () => openSheet(button.dataset.open));
    });

    $$('[data-close]').forEach((button) => {
      button.addEventListener('click', () => closeSheets());
    });

    dom.scrim.addEventListener('click', () => closeSheets());

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (state.openSheet) closeSheets();
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && state.screen === 'game' && state.started && !state.finished && !state.paused) {
        pauseGame();
      }
    });

    ['pointerdown', 'keydown', 'touchstart'].forEach((eventName) => {
      document.addEventListener(eventName, () => {
        if ('speechSynthesis' in window && !zhVoice) {
          zhVoice = pickChineseVoice();
        }
      }, { once: true, passive: true });
    });
  }

  /* ---------- 启动 ---------- */
  function init() {
    try {
      state.sound = localStorage.getItem(SOUND_KEY) !== 'false';
    } catch (error) {
      state.sound = true;
    }
    reflectSound();
    setupRecognition();
    bindEvents();
    renderBest();
    syncDifficultyButtons();
    setupPreview();

    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {
          /* 离线缓存不可用不影响游戏 */
        });
      });
    }
  }

  init();
})();
