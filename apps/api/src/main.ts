import { createApp } from './bootstrap.js';
import { env } from './config/env.js';

const app = await createApp();
await app.listen({ port: env().PORT, host: '0.0.0.0' });
