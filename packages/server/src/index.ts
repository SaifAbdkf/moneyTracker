import { createApp } from './app.ts';

const HOST = '127.0.0.1'; // localhost only — this serves your bank data
const PORT = Number(process.env.PORT ?? 3001);

createApp().listen(PORT, HOST, () => {
  console.log(`moneyTracker API on http://${HOST}:${PORT}`);
});
