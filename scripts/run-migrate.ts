import dotenv from 'dotenv';
dotenv.config();
import { runMigrations } from '../src/database/migrate.js';

runMigrations()
  .then(() => {
    console.log('MIGRATIONS COMPLETED SUCCESSFULLY');
    process.exit(0);
  })
  .catch((err) => {
    console.error('MIGRATION ERROR:', err);
    process.exit(1);
  });
