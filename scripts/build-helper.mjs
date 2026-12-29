import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const csc = 'C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe';
const out = path.join(root, 'build', 'NativeHelper.exe');
fs.mkdirSync(path.dirname(out), { recursive: true });
const args = [
  '/nologo', '/target:exe', '/platform:x64', '/optimize+',
  '/out:' + out,
  '/r:System.dll', '/r:System.Core.dll', '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll',
  path.join(root, 'src', 'main', 'helper', 'NativeHelper.cs'),
  path.join(root, 'src', 'main', 'helper', 'Switcher.cs')
];
const res = execFileSync(csc, args, { encoding: 'utf8' });
if (res.trim()) console.log(res.trim());
console.log('NativeHelper built:', out, fs.statSync(out).size, 'bytes');
