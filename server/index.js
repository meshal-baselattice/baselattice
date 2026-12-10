/* Local run: node server/index.js. On AWS, server/lambda.js is used instead. */
import { config } from './config.js';

let app, describe;
try {
  ({ app, describe } = await import('./app.js'));
} catch (err) {
  console.error(err.message + '\nCopy .env.example to .env and fill it in.');
  process.exit(1);
}
app.listen(config.port, () => console.log(`BaseLattice running on http://localhost:${config.port}  (${describe()})`));
const { startLocalRodoWatch } = await import('./rodo-agent.js');
startLocalRodoWatch();
