#!/usr/bin/env node
// Make the Trail Scribe author account, or set a new password with --reset.
//   node trail-scribe/scripts/create-author.js <username>
//   node trail-scribe/scripts/create-author.js <username> --reset
// The password is read from the terminal without echo (or from stdin when
// piped). It is hashed with argon2id and never printed or stored in plain text.
// Needs Node 24.7+ and TRAIL_SCRIBE_DATABASE_URL or DATABASE_URL.

const { Pool } = require('pg');
const auth = require('../lib/auth');

function readPassword(prompt) {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) {
      let data = '';
      stdin.setEncoding('utf8');
      stdin.on('data', (chunk) => { data += chunk; });
      stdin.on('end', () => resolve(data.replace(/\r?\n$/, '')));
      stdin.on('error', reject);
      return;
    }
    process.stdout.write(prompt);
    let value = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const onData = (ch) => {
      if (ch === '\u0003') { process.stdout.write('\n'); process.exit(130); }
      if (ch === '\r' || ch === '\n' || ch === '\u0004') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        resolve(value);
        return;
      }
      if (ch === '\u007f' || ch === '\b') { value = value.slice(0, -1); return; }
      value += ch;
    };
    stdin.on('data', onData);
  });
}

async function main() {
  const [username, flag] = process.argv.slice(2);
  if (!username) {
    console.error('Usage: node trail-scribe/scripts/create-author.js <username> [--reset]');
    process.exit(2);
  }
  if (!auth.argon2Available()) {
    console.error('Node 24.7 or newer is needed (built-in argon2id).');
    process.exit(1);
  }
  const url = process.env.TRAIL_SCRIBE_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) {
    console.error('Set TRAIL_SCRIBE_DATABASE_URL or DATABASE_URL.');
    process.exit(1);
  }
  const password = await readPassword(`Password for ${username} (${auth.MIN_PASSWORD}+ characters): `);
  if (process.stdin.isTTY) {
    const again = await readPassword('Same password again: ');
    if (again !== password) {
      console.error('The passwords did not match.');
      process.exit(1);
    }
  }
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    if (flag === '--reset') {
      await auth.setPassword(pool, username, password);
      console.log(`Password set for ${username.trim().toLowerCase()}. Existing sessions are signed out.`);
    } else {
      const author = await auth.createAuthor(pool, username, password);
      console.log(`Author ${author.username} created.`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
