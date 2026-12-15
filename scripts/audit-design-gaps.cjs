const fs = require('fs');
const path = require('path');

const srcDir = path.join(__dirname, '../src');

function walk(dir, ext, callback) {
  if (!fs.existsSync(dir)) return;
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      walk(fullPath, ext, callback);
    } else if (fullPath.endsWith(ext)) {
      callback(fullPath);
    }
  }
}

let mdContent = '# Design Gaps Audit\n\n';

// 1. Header/Layer/Portal
mdContent += '## 1. Missing Header/Layer/Portal Connections\n';
const headerPath = path.join(srcDir, 'components/header/AppTopHeaderBar.tsx');
if (fs.existsSync(headerPath)) {
  const content = fs.readFileSync(headerPath, 'utf8');
  if (!content.includes('className="mx-header"') && !content.includes('className={`mx-header')) {
    mdContent += '- `AppTopHeaderBar.tsx`: `<header>` is missing `mx-header` class.\n';
  }
}

const portals = [];
walk(srcDir, '.tsx', (file) => {
  const content = fs.readFileSync(file, 'utf8');
  if (content.includes('createPortal(')) {
    portals.push(path.relative(srcDir, file));
  }
});
if (portals.length > 0) {
  mdContent += '- Portals found in: ' + portals.join(', ') + '\n';
}
mdContent += '\n';

// 2. Contrast Traps
mdContent += '## 2. Contrast Traps & Hardcoded Colors\n';
walk(srcDir, '.tsx', (file) => {
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split('\n');
  lines.forEach((line, i) => {
    if (line.includes('bg-[var(--lumina-accent-soft)]') && !line.includes('text-[var(--lumina-accent-soft-fg)]')) {
      mdContent += `- \`${path.relative(srcDir, file)}:${i + 1}\`: Missing text color for accent-soft background.\n`;
    }
    if (line.includes('bg-violet-600') || line.includes('bg-violet-500')) {
      mdContent += `- \`${path.relative(srcDir, file)}:${i + 1}\`: Hardcoded violet background.\n`;
    }
  });
});
mdContent += '\n';

// 3. Flat Pills
mdContent += '## 3. Flat Pills & Segments without Design Tokens\n';
walk(srcDir, '.tsx', (file) => {
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split('\n');
  lines.forEach((line, i) => {
    if ((line.includes('rounded-full') || line.includes('rounded-2xl') || line.includes('rounded-3xl')) && !line.includes('--mx-radius-')) {
      mdContent += `- \`${path.relative(srcDir, file)}:${i + 1}\`: Hardcoded border radius without design token.\n`;
    }
  });
});

const outPath = path.join(__dirname, '../__DESIGN_GAPS__.md');
fs.writeFileSync(outPath, mdContent);
console.log('Audit complete. See __DESIGN_GAPS__.md');
process.exit(0);