const assert = require('node:assert/strict');
const test = require('node:test');
const { createGame } = require('./helpers/game-harness.cjs');

const STORAGE_KEY = 'pyspark_survivor_leaderboard';

function protectLeaderboardDOM(game) {
  const rejectHTML = () => { throw new Error('Leaderboard must not parse HTML'); };
  const protect = element => {
    for (const property of ['innerHTML', 'outerHTML']) {
      Object.defineProperty(element, property, { set: rejectHTML });
    }
    element.insertAdjacentHTML = rejectHTML;
    return element;
  };
  const document = game.context.document;
  const createElement = document.createElement;
  document.createElement = tag => protect(createElement(tag));
  return protect(game.byId.get('leaderboard-body'));
}

function assertTextRow(row, expected) {
  assert.equal(row.tagName, 'TR');
  assert.deepEqual(row.children.map(cell => cell.textContent), expected);
  for (const cell of row.children) {
    assert.equal(cell.tagName, 'TD');
    assert.equal(cell.children.length, 0, 'a score field must not create elements');
  }
}

const hostileRecords = [
  {
    name: '<img src=x onerror="alert(1)">',
    timeMs: 1000,
    timeFormatted: '<svg onload="alert(2)"></svg>',
    fuel: '<img src=x onerror="alert(3)">',
    date: '</td></tr><script>alert(4)</script><tr><td>'
  },
  {
    name: 'Ąžuolas & <b>friends</b> "quoted"',
    timeMs: 2000,
    timeFormatted: '00:02.00',
    espresso: '<svg onload="alert(5)"></svg>',
    redBulls: 99,
    date: '&lt;img src=x onerror=alert(6)&gt;'
  },
  {
    name: 'LEGACY', timeMs: 3000, timeFormatted: '00:03.00',
    redBulls: '</td><img src=x onerror="alert(7)"><td>', date: ''
  }
];

for (const source of ['Firebase', 'local cache']) {
  for (const language of ['en', 'lt']) {
    for (const fuelType of ['espresso', 'redbull']) {
      test(`${source}, ${language}, ${fuelType}: every score field stays literal text`, async () => {
        const game = createGame({ language, fuelType });
        const body = protectLeaderboardDOM(game);
        const data = JSON.parse(JSON.stringify(hostileRecords));
        if (source === 'Firebase') {
          game.context.fetch = async () => ({ ok: true, json: async () => ({ ...data }) });
        } else {
          game.storage.set(STORAGE_KEY, JSON.stringify(data));
          game.context.fetch = async () => { throw new Error('offline'); };
        }
        const leaderboard = game.context.createLeaderboard(game.context.Utils.formatStopwatch);
        await leaderboard.renderLeaderboard();

        const checkRows = () => {
          assert.equal(body.children.length, data.length);
          data.forEach((record, index) => {
            const fuel = record.fuel ?? record.espresso ?? record.redBulls ?? 0;
            assertTextRow(body.children[index], [
              `#${index + 1}`, record.name, record.timeFormatted,
              game.context.i18n.t('lb_fuel_units', { count: fuel }), record.date || '-'
            ]);
          });
        };
        checkRows();
        game.context.fetch = async () => { throw new Error('offline'); };
        await leaderboard.renderLeaderboard();
        checkRows();
      });
    }
  }
}

test('score rendering stays safe when translations are unavailable', async () => {
  const game = createGame();
  game.context.i18n = undefined;
  const body = protectLeaderboardDOM(game);
  const record = hostileRecords[0];
  game.context.fetch = async () => ({ ok: true, json: async () => ({ record }) });
  await game.context.createLeaderboard(game.context.Utils.formatStopwatch).renderLeaderboard();
  assertTextRow(body.children[0], [
    '#1', record.name, record.timeFormatted, `${record.fuel} fuel units`, record.date
  ]);
});

for (const translated of [true, false]) {
  test(`loading and empty states use one styled text cell (${translated ? 'localized' : 'fallback'})`, async () => {
    const game = createGame();
    const messages = {
      lb_connecting: 'Connecting <img src=x onerror="alert(1)"> & waiting',
      lb_empty: 'Empty <svg onload="alert(2)"></svg>'
    };
    game.context.i18n = translated ? { t: key => messages[key], onLanguageChange() {} } : undefined;
    const body = protectLeaderboardDOM(game);
    let resolveFetch;
    game.context.fetch = () => new Promise(resolve => { resolveFetch = resolve; });
    const rendering = game.context.createLeaderboard(game.context.Utils.formatStopwatch).renderLeaderboard();
    assert.equal(body.children.length, 1);
    assertTextRow(body.children[0], [translated ? messages.lb_connecting : 'Connecting to leaderboard...']);
    assert.equal(body.children[0].children[0].colSpan, 5);
    assert.equal(body.children[0].children[0].style.padding, '22px 12px');

    resolveFetch({ ok: true, json: async () => null });
    await rendering;
    assert.equal(body.children.length, 1);
    const emptyRow = body.children[0];
    if (translated) assertTextRow(emptyRow, [messages.lb_empty]);
    else assert.match(emptyRow.children[0].textContent, /^No completed pipeline runs yet\./);
    assert.equal(emptyRow.children[0].colSpan, 5);
    assert.equal(emptyRow.children[0].style.fontStyle, 'italic');
    assert.equal(emptyRow.children[0].style.padding, '28px 12px');
  });
}

test('normal scores retain top-25 ordering, medal colors, zero fuel and date fallback', async () => {
  const game = createGame({ language: 'en', fuelType: 'espresso' });
  const body = protectLeaderboardDOM(game);
  const records = Array.from({ length: 30 }, (_, index) => ({
    name: `ENGINEER_${index}`, timeMs: 1000 + Math.floor(index / 2),
    timeFormatted: '00:01.00', espresso: index % 2, redBulls: 99
  }));
  game.context.fetch = async () => ({ ok: true, json: async () => ({ ...records.reverse() }) });
  await game.context.createLeaderboard(game.context.Utils.formatStopwatch).renderLeaderboard();
  const expected = records.slice().sort((a, b) => a.timeMs - b.timeMs || b.espresso - a.espresso).slice(0, 25);
  assert.equal(body.children.length, 25);
  expected.forEach((record, index) => {
    assertTextRow(body.children[index], [
      `#${index + 1}`, record.name, record.timeFormatted,
      game.context.i18n.t('lb_fuel_units', { count: record.espresso }), '-'
    ]);
  });
  assert.deepEqual(body.children.slice(0, 4).map(row => row.children[0].style.color),
    ['#facc15', '#e2e8f0', '#b45309', '#ffffff']);
  assert.equal(body.children[0].children[1].style.fontWeight, '600');
  assert.equal(body.children[0].children[2].style.fontFamily, "'Fira Code'");
});
