import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = process.cwd();
const srcDir = path.join(root, 'src');
let hasError = false;

function fail(msg) {
  console.error('✗', msg);
  hasError = true;
}

function ok(msg) {
  console.log('✓', msg);
}

function walk(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walk(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

// 1. Kiểm tra file JSON cấu hình
for (const rel of ['.clasp.json', 'src/appsscript.json', 'package.json']) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) {
    fail(`Thiếu tệp cấu hình: ${rel}`);
    continue;
  }
  try {
    JSON.parse(fs.readFileSync(full, 'utf8'));
    ok(`JSON hợp lệ: ${rel}`);
  } catch (err) {
    fail(`JSON lỗi tại ${rel}: ${err.message}`);
  }
}

// 2. Kiểm tra cú pháp các tệp .gs trong src/
const allSrcFiles = walk(srcDir);
const gsFiles = allSrcFiles.filter((f) => f.endsWith('.gs'));
for (const file of gsFiles) {
  const rel = path.relative(root, file);
  try {
    const code = fs.readFileSync(file, 'utf8');
    new vm.Script(code, { filename: rel });
    ok(`Cú pháp JS/GS hợp lệ: ${rel}`);
  } catch (err) {
    fail(`Lỗi cú pháp tại ${rel}: ${err.message}`);
  }
}

// 3. Kiểm tra các tham chiếu include('...') trong các tệp .html
const htmlFiles = allSrcFiles.filter((f) => f.endsWith('.html'));
const includeRegex = /include\(\s*['"]([^'"]+)['"]\s*\)/g;
for (const file of htmlFiles) {
  const rel = path.relative(root, file);
  const content = fs.readFileSync(file, 'utf8');
  let match;
  while ((match = includeRegex.exec(content)) !== null) {
    const target = match[1];
    const targetPath = path.join(srcDir, `${target}.html`);
    if (!fs.existsSync(targetPath)) {
      fail(`Không tìm thấy tệp include('${target}') được gọi từ ${rel}`);
    } else {
      ok(`Tham chiếu hợp lệ: ${rel} -> ${target}.html`);
    }
  }
}

if (hasError) {
  console.error('\nKiểm tra thất bại! Vui lòng sửa các lỗi trên trước khi đẩy lên Apps Script.');
  process.exit(1);
}

console.log(
  `\nHoàn tất kiểm tra: ${gsFiles.length} tệp backend (.gs), ${htmlFiles.length} tệp frontend (.html) đều hợp lệ.`
);
