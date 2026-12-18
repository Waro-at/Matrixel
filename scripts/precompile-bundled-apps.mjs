import fs from 'fs';
import path from 'path';
import { transform } from 'esbuild';

const appsRoot = path.resolve(process.cwd(), 'apps');
if (fs.existsSync(appsRoot)) {
  let count = 0;
  for (const entry of fs.readdirSync(appsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const dir = path.join(appsRoot, entry.name);
    const srcFile = ['app.tsx', 'app.jsx', 'app.ts', 'app.js'].find((f) => fs.existsSync(path.join(dir, f)));
    if (!srcFile) continue;
    const loader = srcFile.endsWith('.tsx') ? 'tsx' : srcFile.endsWith('.ts') ? 'ts' : srcFile.endsWith('.jsx') ? 'jsx' : 'js';
    const source = fs.readFileSync(path.join(dir, srcFile), 'utf8');
    const res = await transform(source, {
      loader,
      jsx: 'transform',
      jsxFactory: 'React.createElement',
      jsxFragment: 'React.Fragment',
      format: 'cjs',
      target: 'es2020',
      sourcefile: `${entry.name}/${srcFile}`,
    });
    fs.writeFileSync(path.join(dir, 'app.compiled.cjs'), res.code, 'utf8');
    count++;
  }
  console.log(`[precompile-apps] ✓ ${count} Steckdosen-Apps fürs AppImage vorkompiliert.`);
}
