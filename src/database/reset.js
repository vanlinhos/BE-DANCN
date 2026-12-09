import { initDatabase } from './db.js';

await initDatabase({ forceReset: true });
console.log('Database reset and seeded successfully.');
