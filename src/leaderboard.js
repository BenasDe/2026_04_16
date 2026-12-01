window.createLeaderboard = function (formatStopwatch) {
  const FIREBASE_DB_URL = "https://pyspark-survivor-default-rtdb.europe-west1.firebasedatabase.app".replace(/\/+$/, '');
  const LEADERBOARD_KEY = 'pyspark_survivor_leaderboard';

  const getFuel = (record) => record.fuel ?? record.espresso ?? record.redBulls ?? 0;
  const storedFuelFields = (fuel) => ({ espresso: fuel, redBulls: fuel });

  async function getLeaderboard() {
    if (FIREBASE_DB_URL) {
      try {
        const response = await fetch(`${FIREBASE_DB_URL}/scores.json`, { cache: 'no-store' });
        if (response.ok) {
          const data = await response.json();
          if (data) {
            const list = Object.values(data);
            list.sort((a, b) => {
              if (a.timeMs !== b.timeMs) return a.timeMs - b.timeMs;
              return getFuel(b) - getFuel(a);
            });
            const trimmed = list.slice(0, 25);
            try { localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(trimmed)); } catch (e) {}
            return trimmed;
          }
          return [];
        }
      } catch (err) {
        console.warn('Firebase sync offline, falling back to local storage', err);
      }
    }

    try {
      const raw = localStorage.getItem(LEADERBOARD_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (err) {
      console.error('Failed to parse local leaderboard', err);
    }
    return [];
  }

  async function saveLeaderboardRecord(name, timeMs, fuel) {
    const timeFormatted = formatStopwatch(timeMs);
    const dateStr = new Date().toISOString().split('T')[0];
    const record = {
      name: (name || 'ANON_DE').trim().toUpperCase().substring(0, 15),
      timeMs,
      timeFormatted,
      ...storedFuelFields(fuel),
      date: dateStr,
      timestamp: Date.now()
    };

    let localList = [];
    try {
      const raw = localStorage.getItem(LEADERBOARD_KEY);
      if (raw) localList = JSON.parse(raw) || [];
    } catch (e) {}
    localList.push(record);
    localList.sort((a, b) => {
      if (a.timeMs !== b.timeMs) return a.timeMs - b.timeMs;
      return getFuel(b) - getFuel(a);
    });
    localList = localList.slice(0, 25);
    try { localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(localList)); } catch (e) {}

    if (FIREBASE_DB_URL) {
      try {
        const response = await fetch(`${FIREBASE_DB_URL}/scores.json`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(record)
        });
        if (!response.ok) console.error('Firebase response error:', response.status, await response.text());
      } catch (err) {
        console.error('Failed to publish score to Firebase Cloud', err);
      }
    }

    return localList;
  }

  function appendTextCell(row, text, style = {}) {
    const td = document.createElement('td');
    // Scores may come from Firebase or an old local cache. Always render them
    // as text, including formatted times, dates and translated fuel counts.
    td.textContent = text ?? '';
    Object.assign(td.style, style);
    row.appendChild(td);
    return td;
  }

  function appendMessageCell(row, message, style) {
    const td = appendTextCell(row, message, {
      textAlign: 'center',
      fontFamily: "'Fira Code', monospace",
      ...style
    });
    td.colSpan = 5;
  }

  async function renderLeaderboard() {
    const tbody = document.getElementById('leaderboard-body');
    if (!tbody) return;

    const connectingMsg = window.i18n ? window.i18n.t('lb_connecting') : 'Connecting to leaderboard...';
    const loadingRow = document.createElement('tr');
    appendMessageCell(loadingRow, connectingMsg, { color: '#888888', padding: '22px 12px' });
    tbody.textContent = '';
    tbody.appendChild(loadingRow);

    const records = await getLeaderboard();
    tbody.textContent = '';

    if (records.length === 0) {
      const emptyMsg = window.i18n
        ? window.i18n.t('lb_empty')
        : 'No completed pipeline runs yet. Deploy every level in the campaign to claim #1.';
      const tr = document.createElement('tr');
      appendMessageCell(tr, emptyMsg, {
        color: '#777777', padding: '28px 12px', fontStyle: 'italic'
      });
      tbody.appendChild(tr);
      return;
    }

    records.forEach((rec, idx) => {
      const tr = document.createElement('tr');
      const fuel = getFuel(rec);
      const fuelText = window.i18n ? window.i18n.t('lb_fuel_units', { count: fuel }) : `${fuel} fuel units`;
      appendTextCell(tr, `#${idx + 1}`, {
        fontWeight: '700',
        color: idx === 0 ? '#facc15' : idx === 1 ? '#e2e8f0' : idx === 2 ? '#b45309' : '#ffffff'
      });
      appendTextCell(tr, rec.name, { fontWeight: '600', color: '#ffffff' });
      appendTextCell(tr, rec.timeFormatted, { fontFamily: "'Fira Code'", fontWeight: '700' });
      appendTextCell(tr, fuelText);
      appendTextCell(tr, rec.date || '-', { color: '#777777' });
      tbody.appendChild(tr);
    });
  }

  function openLeaderboard() {
    renderLeaderboard();
    const modal = document.getElementById('leaderboard-modal');
    if (modal) modal.style.display = 'flex';
  }

  function closeLeaderboard() {
    const modal = document.getElementById('leaderboard-modal');
    if (modal) modal.style.display = 'none';
  }

  function clearLocalLeaderboard() {
    localStorage.removeItem(LEADERBOARD_KEY);
    renderLeaderboard();
  }

  if (window.i18n) {
    window.i18n.onLanguageChange(() => {
      const modal = document.getElementById('leaderboard-modal');
      if (modal && modal.style.display === 'flex') renderLeaderboard();
    });
  }

  return {
    getLeaderboard,
    saveLeaderboardRecord,
    renderLeaderboard,
    openLeaderboard,
    closeLeaderboard,
    clearLocalLeaderboard
  };
};
