const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createGame, ROOT, html, scripts} = require('./helpers/game-harness.cjs');
const plain = value => JSON.parse(JSON.stringify(value));

