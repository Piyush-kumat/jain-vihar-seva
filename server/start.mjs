import { homedir } from 'node:os';
import { join } from 'node:path';
import { createApi } from './api.mjs';
import { acquireWriter } from './writer.mjs';

const dir = process.env.VRHUB_DATA || join(homedir(), '.vrhub');
const port = Number(process.env.PORT || 8097);
const release = acquireWriter(dir);
const server = createApi(dir);
server.once('close', release);
server.listen(port, '127.0.0.1', () => {
  console.log('Vihar Hub pilot listening on 127.0.0.1:' + server.address().port);
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close());
}
