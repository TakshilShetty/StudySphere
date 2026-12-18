'use strict';
/** Shared setup for every script: loads .env, connects with the name guard on. */
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const connectDB = require('../config/db');
require('../models'); // register every model once

/** Connects with EXPECTED_DB_NAME enforced, so no script can touch the V1 database. */
async function connect() {
  return connectDB({ enforceName: true });
}

async function disconnect() {
  await mongoose.connection.close();
}

/** Runs a script body, printing a clear message and exiting non-zero on failure. */
function run(name, fn) {
  (async () => {
    const started = Date.now();
    try {
      await connect();
      console.log(`\n── ${name} ──\n`);
      await fn();
      console.log(`\n${name} finished in ${((Date.now() - started) / 1000).toFixed(1)}s\n`);
      await disconnect();
      process.exit(0);
    } catch (err) {
      console.error(`\n${name} failed:\n  ${err.message}\n`);
      if (process.env.NODE_ENV !== 'production' && err.stack) console.error(err.stack);
      await disconnect().catch(() => {});
      process.exit(1);
    }
  })();
}

/** Asks a yes/no question on the terminal. Resolves false when input is not a TTY. */
function confirm(question) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) return resolve(false);
    const readline = require('readline').createInterface({ input: process.stdin, output: process.stdout });
    readline.question(`${question} `, (answer) => {
      readline.close();
      resolve(['y', 'yes'].includes(String(answer).trim().toLowerCase()));
    });
  });
}

/** Reads a value from the terminal, hiding it when `secret` is set. */
function ask(question, { secret = false } = {}) {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) return resolve('');
    const readline = require('readline');
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (secret) {
      // Suppress echo so a password is never printed or left in the scrollback.
      const onData = (char) => {
        if ([ '\n', '\r', '\u0004' ].includes(String(char))) process.stdin.removeListener('data', onData);
        else readline.clearLine(process.stdout, 0) || readline.cursorTo(process.stdout, 0) || process.stdout.write(`${question} `);
      };
      process.stdin.on('data', onData);
    }
    rl.question(`${question} `, (answer) => {
      rl.close();
      if (secret) process.stdout.write('\n');
      resolve(String(answer).trim());
    });
  });
}

module.exports = { connect, disconnect, run, confirm, ask, mongoose };
