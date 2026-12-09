import { ENV } from './config/env.js';
import { initStore } from './database/store.js';
import { createApp } from './app.js';

await initStore();

const app = createApp();
app.listen(ENV.PORT, () => {
  console.log(`[IS063-BE] REST API running at http://localhost:${ENV.PORT}/api/v1 (DB_DRIVER=${ENV.DB_DRIVER})`);
});
