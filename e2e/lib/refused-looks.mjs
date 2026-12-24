// Preload (`node --import`) for a server under test: files that refuse to be looked at for a moment, as they do on
// Windows while another program has them in hand. While the file `OA_E2E_REFUSE` names is there, every other look the
// design system sync takes at a file whose path ends in what that file says fails with EPERM.
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

const flag = process.env.OA_E2E_REFUSE;
const { lstatSync, readFileSync, appendFileSync, existsSync } = fs;
let looks = 0;
if (flag) {
  fs.lstatSync = Object.assign((file, ...rest) => {
    if (existsSync(flag) && String(file).replaceAll('\\', '/').endsWith(readFileSync(flag, 'utf8')) && /ds-sync\.ts/.test(new Error().stack) && looks++ % 2 === 0) {
      appendFileSync(`${flag}.log`, `${file}\n`);
      throw Object.assign(new Error(`EPERM: operation not permitted, lstat '${file}'`), { code: 'EPERM', syscall: 'lstat', path: String(file) });
    }
    return lstatSync(file, ...rest);
  }, lstatSync);
  syncBuiltinESMExports();
}
