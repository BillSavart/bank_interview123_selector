// Run via stdin in both the outgoing and incoming API containers. Keep this
// snapshot outside the app-*.db rotation. Never restore or change live rows here.
const Database = require('better-sqlite3');
const { mkdirSync, existsSync } = require('node:fs');
const { dirname } = require('node:path');

const [, , mode, snapshot] = process.argv;
if (!['1', 'true'].includes(process.env.USE_SQLITE) || !process.env.DB_FILE || !snapshot || !['backup', 'verify'].includes(mode)) {
  throw new Error('Expected an existing SQLite store and a feature pause snapshot path');
}

const db = new Database(process.env.DB_FILE, { readonly: true, fileMustExist: true });
if (mode === 'backup') {
  process.umask(0o077);
  mkdirSync(dirname(snapshot), { recursive: true });
  if (existsSync(snapshot)) throw new Error('Refusing to replace an existing backup');
  db.prepare('VACUUM INTO ?').run(snapshot);
}
if (!existsSync(snapshot)) throw new Error('Feature pause snapshot missing from the mounted volume');
db.prepare('ATTACH DATABASE ? AS saved').run(snapshot);
if (db.pragma('saved.quick_check', { simple: true }) !== 'ok') {
  throw new Error('Snapshot quick_check failed');
}

// Compare whole saved rows, including hidden/pending articles and both games.
// Allow new rows arriving between the online backup and the container switch.
for (const query of [
  'SELECT * FROM main.posts',
  'SELECT * FROM main.post_votes',
  "SELECT * FROM main.comments WHERE board = 'post'",
  "SELECT * FROM main.comment_votes WHERE comment_id IN (SELECT id FROM main.comments WHERE board = 'post')",
  'SELECT * FROM main.leaderboard',
]) {
  const saved = query.replaceAll('main.', 'saved.');
  if (db.prepare(`${saved} EXCEPT ${query} LIMIT 1`).get()) {
    throw new Error(`Saved rows missing or changed for ${query}`);
  }
}
db.close();
console.log(`Feature pause data check passed (${mode}): ${snapshot}`);
