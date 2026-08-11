(() => {
  const CIRCUMFERENCE = 2 * Math.PI * 135;

  const modeColors = { focus: '#ff6b6b', short: '#4ecdc4', long: '#6c8cff' };
  const modeLabels = { focus: 'Enfoque', short: 'Descanso corto', long: 'Descanso largo' };

  const els = {
    modes: document.getElementById('modes'),
    time: document.getElementById('timeDisplay'),
    cycleLabel: document.getElementById('cycleLabel'),
    ring: document.getElementById('ringProgress'),
    startBtn: document.getElementById('startBtn'),
    resetBtn: document.getElementById('resetBtn'),
    skipBtn: document.getElementById('skipBtn'),
    statSessions: document.getElementById('statSessions'),
    statMinutes: document.getElementById('statMinutes'),
    statStreak: document.getElementById('statStreak'),
    weekChart: document.getElementById('weekChart'),
    settingsBtn: document.getElementById('settingsBtn'),
    settingsOverlay: document.getElementById('settingsOverlay'),
    closeSettingsBtn: document.getElementById('closeSettingsBtn'),
    focusInput: document.getElementById('focusInput'),
    shortInput: document.getElementById('shortInput'),
    longInput: document.getElementById('longInput'),
    cyclesInput: document.getElementById('cyclesInput'),
    autoStartInput: document.getElementById('autoStartInput'),
  };

  els.ring.style.strokeDasharray = `${CIRCUMFERENCE}`;

  const defaultSettings = { focus: 25, short: 5, long: 15, cyclesUntilLong: 4, autoStart: false };
  let settings = { ...defaultSettings, ...loadJSON('pomodoro_settings', {}) };

  let state = {
    mode: 'focus',
    secondsLeft: settings.focus * 60,
    totalSeconds: settings.focus * 60,
    running: false,
    pomodoroCount: 0, // completed focus sessions since last long break
  };

  let intervalId = null;

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function getHistory() {
    return loadJSON('pomodoro_history', {});
  }

  function saveHistory(history) {
    saveJSON('pomodoro_history', history);
  }

  function recordCompletedFocus(minutes) {
    const history = getHistory();
    const key = todayKey();
    if (!history[key]) history[key] = { sessions: 0, minutes: 0 };
    history[key].sessions += 1;
    history[key].minutes += minutes;
    saveHistory(history);
    renderStats();
  }

  function formatTime(totalSeconds) {
    const m = Math.floor(totalSeconds / 60);
    const s = totalSeconds % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function updateDisplay() {
    els.time.textContent = formatTime(state.secondsLeft);
    const progress = 1 - state.secondsLeft / state.totalSeconds;
    els.ring.style.strokeDashoffset = `${CIRCUMFERENCE * progress}`;
    els.ring.style.stroke = modeColors[state.mode];
    els.cycleLabel.textContent = state.mode === 'focus'
      ? `Sesión ${state.pomodoroCount + 1}`
      : modeLabels[state.mode];
    document.title = `${formatTime(state.secondsLeft)} · ${modeLabels[state.mode]}`;
  }

  function setMode(mode, { resetCount = false } = {}) {
    state.mode = mode;
    state.totalSeconds = settings[mode === 'focus' ? 'focus' : mode] * 60;
    state.secondsLeft = state.totalSeconds;
    if (resetCount) state.pomodoroCount = 0;
    pause();
    [...els.modes.children].forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });
    updateDisplay();
  }

  function tick() {
    state.secondsLeft -= 1;
    if (state.secondsLeft <= 0) {
      completeSession();
      return;
    }
    updateDisplay();
  }

  function completeSession() {
    pause();
    playChime();

    if (state.mode === 'focus') {
      recordCompletedFocus(settings.focus);
      state.pomodoroCount += 1;
      const nextMode = state.pomodoroCount % settings.cyclesUntilLong === 0 ? 'long' : 'short';
      setMode(nextMode);
    } else {
      setMode('focus');
    }

    if (settings.autoStart) {
      start();
    }
  }

  function start() {
    if (state.running) return;
    state.running = true;
    els.startBtn.textContent = 'Pausar';
    intervalId = setInterval(tick, 1000);
  }

  function pause() {
    state.running = false;
    els.startBtn.textContent = 'Iniciar';
    clearInterval(intervalId);
    intervalId = null;
  }

  function toggleStartPause() {
    state.running ? pause() : start();
  }

  function reset() {
    state.secondsLeft = state.totalSeconds;
    pause();
    updateDisplay();
  }

  function skip() {
    completeSessionSkip();
  }

  function completeSessionSkip() {
    pause();
    if (state.mode === 'focus') {
      state.pomodoroCount += 1;
      const nextMode = state.pomodoroCount % settings.cyclesUntilLong === 0 ? 'long' : 'short';
      setMode(nextMode);
    } else {
      setMode('focus');
    }
  }

  function playChime() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const now = ctx.currentTime;
      [660, 880].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0, now + i * 0.18);
        gain.gain.linearRampToValueAtTime(0.2, now + i * 0.18 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.18 + 0.4);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now + i * 0.18);
        osc.stop(now + i * 0.18 + 0.4);
      });
    } catch {
      // audio not available; ignore
    }
  }

  function renderStats() {
    const history = getHistory();
    const today = history[todayKey()] || { sessions: 0, minutes: 0 };
    els.statSessions.textContent = today.sessions;
    els.statMinutes.textContent = today.minutes;
    els.statStreak.textContent = computeStreak(history);
    renderWeekChart(history);
  }

  function computeStreak(history) {
    let streak = 0;
    const d = new Date();
    while (true) {
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      if (history[key] && history[key].sessions > 0) {
        streak += 1;
        d.setDate(d.getDate() - 1);
      } else {
        break;
      }
    }
    return streak;
  }

  function renderWeekChart(history) {
    const days = [];
    const dayLabels = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
    const d = new Date();
    d.setDate(d.getDate() - 6);
    let maxSessions = 1;
    for (let i = 0; i < 7; i++) {
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const sessions = (history[key] && history[key].sessions) || 0;
      maxSessions = Math.max(maxSessions, sessions);
      days.push({ label: dayLabels[d.getDay()], sessions });
      d.setDate(d.getDate() + 1);
    }
    els.weekChart.innerHTML = days.map(day => `
      <div class="day-bar">
        <div class="bar" style="height: ${Math.max(3, (day.sessions / maxSessions) * 100)}%"></div>
        <div class="day-label">${day.label}</div>
      </div>
    `).join('');
  }

  function openSettings() {
    els.focusInput.value = settings.focus;
    els.shortInput.value = settings.short;
    els.longInput.value = settings.long;
    els.cyclesInput.value = settings.cyclesUntilLong;
    els.autoStartInput.checked = settings.autoStart;
    els.settingsOverlay.classList.add('open');
  }

  function closeSettings() {
    settings = {
      focus: clampInt(els.focusInput.value, 1, 120, defaultSettings.focus),
      short: clampInt(els.shortInput.value, 1, 60, defaultSettings.short),
      long: clampInt(els.longInput.value, 1, 90, defaultSettings.long),
      cyclesUntilLong: clampInt(els.cyclesInput.value, 1, 12, defaultSettings.cyclesUntilLong),
      autoStart: els.autoStartInput.checked,
    };
    saveJSON('pomodoro_settings', settings);
    els.settingsOverlay.classList.remove('open');
    setMode(state.mode, { resetCount: false });
  }

  function clampInt(value, min, max, fallback) {
    const n = parseInt(value, 10);
    if (Number.isNaN(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  els.modes.addEventListener('click', e => {
    const btn = e.target.closest('.mode-btn');
    if (!btn) return;
    setMode(btn.dataset.mode);
  });

  els.startBtn.addEventListener('click', toggleStartPause);
  els.resetBtn.addEventListener('click', reset);
  els.skipBtn.addEventListener('click', skip);
  els.settingsBtn.addEventListener('click', openSettings);
  els.closeSettingsBtn.addEventListener('click', closeSettings);
  els.settingsOverlay.addEventListener('click', e => {
    if (e.target === els.settingsOverlay) closeSettings();
  });

  document.addEventListener('keydown', e => {
    if (e.code === 'Space' && els.settingsOverlay.classList.contains('open') === false) {
      e.preventDefault();
      toggleStartPause();
    }
  });

  updateDisplay();
  renderStats();
})();
