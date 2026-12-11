// Apply trail-scribe/db/schema.sql. Safe to run more than once.
// Usage: DATABASE_URL=<url> node trail-scribe/scripts/migrate.js

const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

async function migrate(connectionString) {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  const url = process.env.TRAIL_SCRIBE_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) {
    console.error('Set DATABASE_URL (or TRAIL_SCRIBE_DATABASE_URL) first.');
    process.exit(1);
  }
  migrate(url)
    .then(() => console.log('Trail Scribe schema is up to date.'))
    .catch((err) => {
      console.error('Migration failed:', err.message);
      process.exit(1);
    });
}

module.exports = { migrate };
