import { homedir } from 'node:os';
import { join } from 'node:path';
import { createApi } from './api.mjs';

const dir = process.env.VRHUB_DATA || join(homedir(), '.vrhub');
const port = Number(process.env.PORT || 8097);
createApi(dir).listen(port, '127.0.0.1', () => {
  console.log('VRHub pilot listening on 127.0.0.1:' + port + '. Admin login saved in ' + join(dir, 'admin.txt'));
});
