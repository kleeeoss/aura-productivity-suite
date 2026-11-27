const fs = require('fs');
const path = require('path');

const localAppData = process.env.LOCALAPPDATA;
const ndkDir = path.join(localAppData, 'Android', 'Sdk', 'ndk');

if (!fs.existsSync(ndkDir)) {
  console.log('NDK directory not found:', ndkDir);
  process.exit(0);
}

const ndkVersions = fs.readdirSync(ndkDir);
let patchedCount = 0;

for (const ver of ndkVersions) {
  const binDir = path.join(ndkDir, ver, 'toolchains', 'llvm', 'prebuilt', 'windows-x86_64', 'bin');
  if (!fs.existsSync(binDir)) continue;

  const files = fs.readdirSync(binDir);
  for (const file of files) {
    if (file.endsWith('.cmd')) {
      const filePath = path.join(binDir, file);
      let content = fs.readFileSync(filePath, 'utf8');
      if (content.includes('if "%1" == "-cc1"')) {
        content = content.replace('if "%1" == "-cc1"', 'if "%~1" == "-cc1"');
        fs.writeFileSync(filePath, content, 'utf8');
        patchedCount++;
      }
    }
  }
}

console.log(`Successfully patched ${patchedCount} NDK .cmd linker scripts!`);
