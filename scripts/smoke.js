// One small live AI call to confirm the key, model and response format work.
// Costs a few cents. Run: npm run smoke
import { config } from '../server/config.js';
import { db } from '../server/db.js';
import { smokeTest } from '../server/ai.js';

if (config.aiMode !== 'live') {
  console.log('Set AI_MODE=live to run the smoke test.');
  process.exit(1);
}
try {
  const out = await smokeTest();
  const row = db.prepare('SELECT * FROM ai_calls ORDER BY id DESC LIMIT 1').get();
  console.log('OK. AI asked:', out.message);
  console.log(`Model ${row.model} | input ${row.input_tokens} | cache write ${row.cache_write_tokens} | cache read ${row.cache_read_tokens} | output ${row.output_tokens} | cost $${row.cost_usd.toFixed(4)}`);
} catch (e) {
  console.error('FAILED:', e.message);
  process.exit(1);
}
