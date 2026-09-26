import 'dotenv/config';
import { createApp } from './app.js';
import { anthropic } from './routes/ai.js';

const PORT = process.env.PORT || 3001;

createApp().listen(PORT, () => {
  console.log(`Sprint Health backend listening on http://localhost:${PORT}`);
  if (!anthropic) {
    console.warn('ANTHROPIC_API_KEY is not set — /api/sprint-summary and /api/infer-mapping will return an error until it is.');
  }
});
