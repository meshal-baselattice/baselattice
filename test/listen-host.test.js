/* Every test server listens on 127.0.0.1, not on all addresses (B19, 24 Dec 2026). On macOS a server on
   all addresses can be given a port that another program (an editor, another tool) already holds on
   127.0.0.1; the test's requests to 127.0.0.1 then reach that program, which answers "not found", and a
   whole test file fails once and passes on the next run. A server on 127.0.0.1 is never given such a port. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('test servers listen on 127.0.0.1', () => {
  const dir = path.dirname(new URL(import.meta.url).pathname);
  const loose = fs.readdirSync(dir).filter(f => f.endsWith('.js'))
    .filter(f => /\.listen\(\s*0\s*\)/.test(fs.readFileSync(path.join(dir, f), 'utf8')));
  assert.deepEqual(loose, [], "use app.listen(0, '127.0.0.1') and wait for 'listening'");
});
