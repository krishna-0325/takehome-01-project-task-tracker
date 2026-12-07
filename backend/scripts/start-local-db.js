const path = require('path');
const fs = require('fs');
const EmbeddedPostgres = require('embedded-postgres').default;

const dataDir = path.resolve(__dirname, '..', '.pgdata');
const isInitialized = fs.existsSync(path.join(dataDir, 'PG_VERSION'));

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'postgres',
  password: 'postgres',
  port: 5432,
  persistent: true,
});

async function main() {
  if (!isInitialized) {
    console.log('Initializing local PostgreSQL cluster in', dataDir);
    await pg.initialise();
  }
  await pg.start();
  if (!isInitialized) {
    try {
      await pg.createDatabase('task_tracker');
      console.log('Created database: task_tracker');
    } catch (err) {
      if (!String(err.message).includes('already exists')) throw err;
    }
  }
  console.log('Local PostgreSQL is running on postgresql://postgres:postgres@localhost:5432/task_tracker');
}

const shutdown = async () => {
  console.log('\nStopping local PostgreSQL...');
  await pg.stop();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

main().catch((err) => {
  console.error('Failed to start local PostgreSQL:', err);
  process.exit(1);
});
