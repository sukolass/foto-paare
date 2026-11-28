(() => {
  'use strict';

  const PHOTOS = window.PHOTOS || [];
  const TOTAL_PAIRS = 20;
  const PENALTY_LOCK_MS = 4000;

  // Screens
  const menuScreen = document.getElementById('menu-screen');
  const countdownScreen = document.getElementById('countdown-screen');
  const gameScreen = document.getElementById('game-screen');
  const winScreen = document.getElementById('win-screen');

  // Menu elements
  const quickStartBtn = document.getElementById('quick-start-btn');
  const seedInput = document.getElementById('seed-input');
  const timerToggle = document.getElementById('timer-toggle');
  const timerPanel = document.getElementById('timer-panel');
  const startTimeInput = document.getElementById('start-time-input');
  const menuClockEl = document.getElementById('menu-clock');
  const timeErrorEl = document.getElementById('time-error');
  const codeErrorEl = document.getElementById('code-error');
  const seededStartBtn = document.getElementById('seeded-start-btn');
  const chipBtns = document.querySelectorAll('.chip-btn');

  // Countdown elements
  const countdownTargetEl = document.getElementById('countdown-target-time');
  const countdownRemainingEl = document.getElementById('countdown-remaining');
  const countdownClockEl = document.getElementById('countdown-clock');
  const countdownSeedRow = document.getElementById('countdown-seed-row');
  const countdownSeedText = document.getElementById('countdown-seed-text');
  const preloadStatusEl = document.getElementById('preload-status');
  const cancelCountdownBtn = document.getElementById('cancel-countdown-btn');

  // Game HUD & Board
  const menuBtn = document.getElementById('menu-btn');
  const progressBadge = document.getElementById('progress-badge');
  const timerDisplay = document.getElementById('timer-display');
  const errorsBadge = document.getElementById('errors-badge');
  const seedBadge = document.getElementById('seed-badge');
  const restartBtn = document.getElementById('restart-btn');
  const boardEl = document.getElementById('board');

  // Penalty overlay
  const penaltyOverlay = document.getElementById('penalty-overlay');
  const penaltyCountdownEl = document.getElementById('penalty-countdown');

  // Win elements
  const winTotalTimeEl = document.getElementById('win-total-time');
  const winErrorsInfoEl = document.getElementById('win-errors-info');
  const winPenaltyInfoEl = document.getElementById('win-penalty-info');
  const winSeedValueEl = document.getElementById('win-seed-value');
  const copySeedBtn = document.getElementById('copy-seed-btn');
  const playAgainBtn = document.getElementById('play-again-btn');
  const winMenuBtn = document.getElementById('win-menu-btn');

  // Deterministic PRNG: cyrb128 + sfc32
  function normalizeSeed(str) {
    return String(str || '').trim().toLowerCase();
  }

  function cyrb128(str) {
    let h1 = 1779033703;
    let h2 = 3144134277;
    let h3 = 1013904242;
    let h4 = 2773480762;
    for (let i = 0; i < str.length; i++) {
      const k = str.charCodeAt(i);
      h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
      h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
      h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
      h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
    }
    h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
    h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
    h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
    h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
    return [(h1 ^ h2 ^ h3 ^ h4) >>> 0, (h2 ^ h1) >>> 0, (h3 ^ h1) >>> 0, (h4 ^ h1) >>> 0];
  }

  function sfc32(a, b, c, d) {
    return function () {
      a >>>= 0;
      b >>>= 0;
      c >>>= 0;
      d >>>= 0;
      let t = (a + b) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (c << 21) | (c >>> 11);
      d = (d + 1) | 0;
      t = (t + d) | 0;
      c = (c + t) | 0;
      return (t >>> 0) / 4294967296;
    };
  }

  function createRng(seedStr) {
    const [a, b, c, d] = cyrb128(normalizeSeed(seedStr));
    return sfc32(a, b, c, d);
  }

  function shuffleDeterministic(items, rng) {
    const arr = items.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function generateRandomSeed() {
    if (window.crypto && window.crypto.getRandomValues) {
      const buf = new Uint32Array(2);
      window.crypto.getRandomValues(buf);
      return `${buf[0].toString(36)}-${buf[1].toString(36)}`;
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  // Time formatting helpers
  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatClock(date) {
    return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
  }

  function formatElapsed(ms) {
    const safeMs = Math.max(0, ms);
    const totalTenths = Math.floor(safeMs / 100);
    const tenths = totalTenths % 10;
    const totalSec = Math.floor(totalTenths / 10);
    const sec = totalSec % 60;
    const min = Math.floor(totalSec / 60);
    return `${pad2(min)}:${pad2(sec)}.${tenths}`;
  }

  function formatCountdown(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const hrs = Math.floor(totalSec / 3600);
    const min = Math.floor((totalSec % 3600) / 60);
    const sec = totalSec % 60;
    if (hrs > 0) {
      return `${pad2(hrs)}:${pad2(min)}:${pad2(sec)}`;
    }
    return `${pad2(min)}:${pad2(sec)}`;
  }

  // State
  let activeScreen = 'menu';
  let currentSeedDisplay = '';
  let isCustomSeed = false;
  let cardEntries = [];
  let selectedEntry = null;
  let matchedPairs = 0;
  let errorCount = 0;
  let isPenaltyLocked = false;
  let penaltyEndPerf = 0;
  let penaltyTimeoutId = 0;
  let startPerf = 0;
  let rafTimerId = 0;
  let countdownIntervalId = 0;
  let winTimeoutId = 0;
  let loadedImagesCount = 0;

  // Preload all 40 images
  function preloadAllImages() {
    if (!PHOTOS.length) return;
    loadedImagesCount = 0;
    updatePreloadStatus();
    PHOTOS.forEach((photo) => {
      const img = new Image();
      const done = () => {
        loadedImagesCount += 1;
        updatePreloadStatus();
      };
      img.onload = done;
      img.onerror = done;
      img.src = photo.src;
    });
  }

  function updatePreloadStatus() {
    if (loadedImagesCount >= PHOTOS.length && PHOTOS.length > 0) {
      preloadStatusEl.textContent = `Alle ${PHOTOS.length} Bilder geladen \u2713`;
    } else {
      preloadStatusEl.textContent = `Bilder werden geladen (${loadedImagesCount}/${PHOTOS.length})\u2026`;
    }
  }

  function showScreen(name) {
    activeScreen = name;
    menuScreen.classList.toggle('hidden', name !== 'menu');
    countdownScreen.classList.toggle('hidden', name !== 'countdown');
    gameScreen.classList.toggle('hidden', name !== 'game');
    winScreen.classList.toggle('hidden', name !== 'win');
  }

  // Menu clock & default start time
  function setDefaultStartTime(offsetMinutes) {
    const now = new Date();
    const target = new Date(now.getTime() + offsetMinutes * 60 * 1000);
    target.setSeconds(0, 0);
    if (target.getTime() <= now.getTime()) {
      target.setMinutes(target.getMinutes() + 1);
    }
    startTimeInput.value = formatClock(target);
    timeErrorEl.classList.add('hidden');
  }

  function updateSeededStartBtnLabel() {
    const hasSeed = normalizeSeed(seedInput.value).length > 0;
    const hasTimer = timerToggle.checked;
    if (hasTimer && hasSeed) {
      seededStartBtn.textContent = 'Mit Code & Timer starten';
    } else if (hasTimer) {
      seededStartBtn.textContent = 'Timer starten';
    } else {
      seededStartBtn.textContent = 'Mit Code spielen';
    }
  }

  function parseTargetTime(value) {
    const trimmed = String(value || '').trim();
    const parts = trimmed.split(':');
    if (parts.length < 2 || parts.length > 3) return null;
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    const s = parts.length === 3 ? Number(parts[2]) : 0;
    if (
      !Number.isInteger(h) || !Number.isInteger(m) || !Number.isInteger(s) ||
      h < 0 || h > 23 || m < 0 || m > 59 || s < 0 || s > 59
    ) {
      return null;
    }
    const target = new Date();
    target.setHours(h, m, s, 0);
    return target;
  }

  // Countdown flow
  function stopCountdown() {
    if (countdownIntervalId) {
      clearInterval(countdownIntervalId);
      countdownIntervalId = 0;
    }
  }

  function startCountdown(targetDate, seedText, customSeedFlag) {
    stopCountdown();
    showScreen('countdown');
    countdownTargetEl.textContent = formatClock(targetDate);

    if (customSeedFlag && seedText) {
      countdownSeedText.textContent = seedText;
      countdownSeedRow.classList.remove('hidden');
    } else {
      countdownSeedRow.classList.add('hidden');
    }

    const tick = () => {
      const now = Date.now();
      const diff = targetDate.getTime() - now;
      countdownClockEl.textContent = formatClock(new Date(now));

      if (diff <= 0) {
        stopCountdown();
        const finalSeed = customSeedFlag && seedText ? seedText : generateRandomSeed();
        startGame(finalSeed, customSeedFlag && Boolean(seedText));
        return;
      }

      const secLeft = Math.ceil(diff / 1000);
      if (secLeft <= 3) {
        countdownRemainingEl.textContent = String(secLeft);
        countdownRemainingEl.classList.add('final-seconds');
      } else {
        countdownRemainingEl.textContent = formatCountdown(diff);
        countdownRemainingEl.classList.remove('final-seconds');
      }
    };

    tick();
    countdownIntervalId = setInterval(tick, 100);
  }

  const CANDIDATE_GRIDS = [
    [4, 10],
    [5, 8],
    [6, 7],
    [7, 6],
    [8, 5],
    [10, 4],
  ];

  function chooseBestGrid(innerW, innerH, gapX, gapY) {
    let best = CANDIDATE_GRIDS[0];
    let bestArea = -1;

    for (let g = 0; g < CANDIDATE_GRIDS.length; g++) {
      const cols = CANDIDATE_GRIDS[g][0];
      const rows = CANDIDATE_GRIDS[g][1];
      const slotW = (innerW - gapX * (cols - 1)) / cols;
      const slotH = (innerH - gapY * (rows - 1)) / rows;
      if (slotW <= 12 || slotH <= 12) continue;

      let totalArea = 0;
      for (let i = 0; i < cardEntries.length; i++) {
        const entry = cardEntries[i];
        const ar = entry.photo.w / entry.photo.h;
        const rad = (Math.abs(entry.angleDeg) * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const maxHByW = (slotW * 0.96) / (ar * cos + sin);
        const maxHByH = (slotH * 0.96) / (ar * sin + cos);
        const h = Math.max(10, Math.min(maxHByW, maxHByH));
        const w = h * ar;
        totalArea += w * h;
      }

      if (totalArea > bestArea) {
        bestArea = totalArea;
        best = [cols, rows];
      }
    }

    return best;
  }

  // Board geometry & card fitting (guarantees zero overlap & zero scrolling on any viewport)
  function fitCardsToSlots() {
    if (activeScreen !== 'game' || cardEntries.length === 0) return;
    boardEl.style.overflow = 'hidden';

    const cs = getComputedStyle(boardEl);
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    const gapX = parseFloat(cs.columnGap) || 0;
    const gapY = parseFloat(cs.rowGap) || 0;
    const innerW = boardEl.clientWidth - padX;
    const innerH = boardEl.clientHeight - padY;
    if (innerW <= 0 || innerH <= 0) return;

    const [cols, rows] = chooseBestGrid(innerW, innerH, gapX, gapY);
    boardEl.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    boardEl.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
    boardEl.dataset.cols = String(cols);
    boardEl.dataset.rows = String(rows);

    const slotW = (innerW - gapX * (cols - 1)) / cols;
    const slotH = (innerH - gapY * (rows - 1)) / rows;
    if (slotW <= 0 || slotH <= 0) return;

    for (let i = 0; i < cardEntries.length; i++) {
      const entry = cardEntries[i];
      const card = entry.card;

      const ar = entry.photo.w / entry.photo.h;
      const rad = (Math.abs(entry.angleDeg) * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);

      const maxHByW = (slotW * 0.96) / (ar * cos + sin);
      const maxHByH = (slotH * 0.96) / (ar * sin + cos);
      const h = Math.max(20, Math.floor(Math.min(maxHByW, maxHByH)));
      const w = Math.max(16, Math.floor(h * ar));

      const rotW = w * cos + h * sin;
      const rotH = w * sin + h * cos;
      const maxJx = Math.max(0, (slotW - rotW) * 0.25);
      const maxJy = Math.max(0, (slotH - rotH) * 0.25);
      const tx = (entry.jx * maxJx).toFixed(1);
      const ty = (entry.jy * maxJy).toFixed(1);

      card.style.width = `${w}px`;
      card.style.height = `${h}px`;
      card.style.setProperty('--tx', `${tx}px`);
      card.style.setProperty('--ty', `${ty}px`);
      card.style.setProperty('--rot', `${entry.angleDeg.toFixed(2)}deg`);
    }
  }

  const boardResizeObserver = new ResizeObserver(() => {
    fitCardsToSlots();
  });
  boardResizeObserver.observe(boardEl);

  // Penalty lockout helpers
  function clearPenaltyLock() {
    if (penaltyTimeoutId) {
      clearTimeout(penaltyTimeoutId);
      penaltyTimeoutId = 0;
    }
    isPenaltyLocked = false;
    penaltyEndPerf = 0;
    penaltyOverlay.classList.add('hidden');
  }

  // Game lifecycle
  function stopGameLoop() {
    clearPenaltyLock();
    if (rafTimerId) {
      cancelAnimationFrame(rafTimerId);
      rafTimerId = 0;
    }
    if (winTimeoutId) {
      clearTimeout(winTimeoutId);
      winTimeoutId = 0;
    }
  }

  function updateHudTimer() {
    if (activeScreen !== 'game') return;
    const nowPerf = performance.now();
    timerDisplay.textContent = formatElapsed(nowPerf - startPerf);

    if (isPenaltyLocked) {
      const remainingMs = penaltyEndPerf - nowPerf;
      if (remainingMs <= 0) {
        clearPenaltyLock();
      } else {
        penaltyCountdownEl.textContent = `${(remainingMs / 1000).toFixed(1)} s`;
      }
    }

    rafTimerId = requestAnimationFrame(updateHudTimer);
  }

  function startGame(seedText, customFlag) {
    stopCountdown();
    stopGameLoop();

    currentSeedDisplay = seedText;
    isCustomSeed = customFlag;
    selectedEntry = null;
    matchedPairs = 0;
    errorCount = 0;

    progressBadge.textContent = `0 / ${TOTAL_PAIRS}`;
    errorsBadge.textContent = 'Fehler: 0';
    errorsBadge.classList.add('hidden');

    if (isCustomSeed && currentSeedDisplay) {
      seedBadge.textContent = `Code: ${currentSeedDisplay}`;
      seedBadge.classList.remove('hidden');
    } else {
      seedBadge.classList.add('hidden');
    }

    const rng = createRng(currentSeedDisplay);
    const shuffled = shuffleDeterministic(PHOTOS, rng);

    boardEl.innerHTML = '';
    boardEl.scrollTop = 0;
    cardEntries = [];

    const fragment = document.createDocumentFragment();

    for (let i = 0; i < shuffled.length; i++) {
      const photo = shuffled[i];
      const sign = rng() < 0.5 ? -1 : 1;
      const angleDeg = sign * (1.5 + rng() * 5.0); // ±1.5° to ±6.5°, never upside down
      const jx = rng() * 2 - 1;
      const jy = rng() * 2 - 1;

      const slot = document.createElement('div');
      slot.className = 'photo-slot';

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'photo-card';
      card.dataset.id = String(photo.id);
      card.dataset.pair = String(photo.pair);
      card.dataset.angle = angleDeg.toFixed(2);
      card.setAttribute('aria-label', `Foto ${i + 1}`);

      const img = document.createElement('img');
      img.src = photo.src;
      img.alt = `Foto ${i + 1}`;
      img.draggable = false;

      card.appendChild(img);
      slot.appendChild(card);
      fragment.appendChild(slot);

      const entry = {
        photo,
        slot,
        card,
        angleDeg,
        jx,
        jy,
        matched: false,
      };

      card.addEventListener('click', () => handleCardClick(entry));
      cardEntries.push(entry);
    }

    boardEl.appendChild(fragment);
    showScreen('game');
    fitCardsToSlots();

    requestAnimationFrame(() => {
      fitCardsToSlots();
    });

    startPerf = performance.now();
    timerDisplay.textContent = '00:00.0';
    rafTimerId = requestAnimationFrame(updateHudTimer);
  }

  function triggerPenaltyFeedback() {
    errorCount += 1;
    errorsBadge.textContent = `Fehler: ${errorCount}`;
    errorsBadge.classList.remove('hidden');

    if (navigator.vibrate) {
      try {
        navigator.vibrate(45);
      } catch (_) {
        // ignore vibration errors
      }
    }

    if (penaltyTimeoutId) {
      clearTimeout(penaltyTimeoutId);
    }
    isPenaltyLocked = true;
    penaltyEndPerf = performance.now() + PENALTY_LOCK_MS;
    penaltyCountdownEl.textContent = '4.0 s';
    penaltyOverlay.classList.remove('hidden');
    penaltyTimeoutId = setTimeout(clearPenaltyLock, PENALTY_LOCK_MS);
  }

  function handleCardClick(entry) {
    if (activeScreen !== 'game') return;
    if (isPenaltyLocked) return;
    if (entry.matched) return;

    // Deselect if clicking same selected card
    if (selectedEntry === entry) {
      entry.card.classList.remove('selected');
      selectedEntry = null;
      return;
    }

    // First selection
    if (!selectedEntry) {
      selectedEntry = entry;
      entry.card.classList.add('selected');
      return;
    }

    // Second selection
    const first = selectedEntry;
    const second = entry;
    first.card.classList.remove('selected');
    selectedEntry = null;

    if (first.photo.pair === second.photo.pair) {
      first.matched = true;
      second.matched = true;
      matchedPairs += 1;
      progressBadge.textContent = `${matchedPairs} / ${TOTAL_PAIRS}`;

      first.card.classList.add('matched');
      second.card.classList.add('matched');
      setTimeout(() => {
        first.card.classList.add('gone');
        second.card.classList.add('gone');
      }, 260);

      if (matchedPairs === TOTAL_PAIRS) {
        const totalMs = performance.now() - startPerf;
        cancelAnimationFrame(rafTimerId);
        rafTimerId = 0;
        timerDisplay.textContent = formatElapsed(totalMs);

        winTimeoutId = setTimeout(() => {
          showWinScreen(totalMs);
        }, 320);
      }
    } else {
      triggerPenaltyFeedback();
    }
  }

  function showWinScreen(totalMs) {
    winTotalTimeEl.textContent = formatElapsed(totalMs);
    winErrorsInfoEl.textContent = String(errorCount);
    winPenaltyInfoEl.textContent = `${errorCount} × 4s = ${errorCount * 4}s`;

    if (isCustomSeed && currentSeedDisplay) {
      winSeedValueEl.textContent = currentSeedDisplay;
      copySeedBtn.classList.remove('hidden');
      copySeedBtn.textContent = 'Kopieren';
    } else {
      winSeedValueEl.textContent = 'Zufällig';
      copySeedBtn.classList.add('hidden');
    }

    showScreen('win');
  }

  // Event listeners
  boardEl.addEventListener('click', (e) => {
    if (activeScreen !== 'game' || isPenaltyLocked || !selectedEntry) return;
    if (!e.target.closest('.photo-card')) {
      selectedEntry.card.classList.remove('selected');
      selectedEntry = null;
    }
  });

  quickStartBtn.addEventListener('click', () => {
    startGame(generateRandomSeed(), false);
  });

  seedInput.addEventListener('input', () => {
    codeErrorEl.classList.add('hidden');
    updateSeededStartBtnLabel();
  });

  timerToggle.addEventListener('change', () => {
    const enabled = timerToggle.checked;
    timerPanel.classList.toggle('hidden', !enabled);
    if (enabled && !startTimeInput.value) {
      setDefaultStartTime(1);
    }
    timeErrorEl.classList.add('hidden');
    codeErrorEl.classList.add('hidden');
    updateSeededStartBtnLabel();
  });

  chipBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mins = Number(btn.dataset.offsetMin || '1');
      setDefaultStartTime(mins);
    });
  });

  startTimeInput.addEventListener('input', () => {
    timeErrorEl.classList.add('hidden');
  });

  seededStartBtn.addEventListener('click', () => {
    const rawSeed = seedInput.value.trim();
    const hasSeed = normalizeSeed(rawSeed).length > 0;
    const useTimer = timerToggle.checked;
    codeErrorEl.classList.add('hidden');
    timeErrorEl.classList.add('hidden');

    if (!useTimer && !hasSeed) {
      seedInput.focus();
      codeErrorEl.textContent = 'Bitte einen Code eingeben oder „Sofort spielen“ wählen.';
      codeErrorEl.classList.remove('hidden');
      seedInput.style.borderColor = '#dc2626';
      setTimeout(() => {
        seedInput.style.borderColor = '';
      }, 1200);
      return;
    }

    if (useTimer) {
      const target = parseTargetTime(startTimeInput.value);
      if (!target) {
        timeErrorEl.textContent = 'Bitte eine gültige Start-Uhrzeit eingeben.';
        timeErrorEl.classList.remove('hidden');
        return;
      }
      if (target.getTime() <= Date.now()) {
        timeErrorEl.textContent = 'Diese Uhrzeit liegt in der Vergangenheit.';
        timeErrorEl.classList.remove('hidden');
        return;
      }
      startCountdown(target, rawSeed, hasSeed);
    } else {
      startGame(rawSeed, true);
    }
  });

  cancelCountdownBtn.addEventListener('click', () => {
    stopCountdown();
    showScreen('menu');
  });

  menuBtn.addEventListener('click', () => {
    stopGameLoop();
    showScreen('menu');
  });

  restartBtn.addEventListener('click', () => {
    const nextSeed = isCustomSeed ? currentSeedDisplay : generateRandomSeed();
    startGame(nextSeed, isCustomSeed);
  });

  playAgainBtn.addEventListener('click', () => {
    const nextSeed = isCustomSeed ? currentSeedDisplay : generateRandomSeed();
    startGame(nextSeed, isCustomSeed);
  });

  winMenuBtn.addEventListener('click', () => {
    showScreen('menu');
  });

  copySeedBtn.addEventListener('click', async () => {
    if (!currentSeedDisplay) return;
    try {
      await navigator.clipboard.writeText(currentSeedDisplay);
      copySeedBtn.textContent = 'Kopiert!';
    } catch (_) {
      copySeedBtn.textContent = currentSeedDisplay;
    }
  });

  window.addEventListener('resize', () => {
    requestAnimationFrame(fitCardsToSlots);
  });

  window.addEventListener('orientationchange', () => {
    setTimeout(fitCardsToSlots, 120);
  });

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      requestAnimationFrame(fitCardsToSlots);
    });
  }

  // Live menu clock
  function updateMenuClock() {
    menuClockEl.textContent = formatClock(new Date());
  }
  updateMenuClock();
  setInterval(updateMenuClock, 500);

  // Read optional ?seed=...&start=HH:MM:SS URL params
  const params = new URLSearchParams(window.location.search);
  const urlSeed = params.get('seed');
  const urlStart = params.get('start');
  if (urlSeed) {
    seedInput.value = urlSeed;
  }
  if (urlStart) {
    timerToggle.checked = true;
    timerPanel.classList.remove('hidden');
    startTimeInput.value = urlStart;
  }
  updateSeededStartBtnLabel();
  preloadAllImages();
})();
