#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist
if [ ! -d extension/node_modules ]; then
  npm --prefix extension ci
fi
node scripts/licenses.mjs
npm --prefix extension run build
node scripts/verify-extension.mjs
CGO_ENABLED=0 go build -trimpath -ldflags='-s -w' -o dist/cookietap ./cmd/cookietap
for target in darwin/arm64 linux/amd64 linux/arm64 windows/amd64; do
  target_os="${target%/*}"
  target_arch="${target#*/}"
  output="dist/cookietap-${target_os}-${target_arch}"
  if [ "$target_os" = windows ]; then output="${output}.exe"; fi
  CGO_ENABLED=0 GOOS="$target_os" GOARCH="$target_arch" go build -trimpath -ldflags='-s -w' -o "$output" ./cmd/cookietap
done
python3 - <<'PY'
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json
folder = Path('dist/extension')
version = json.loads(Path('version.json').read_text())['version']
with ZipFile(f'dist/cookietap-extension-{version}.zip', 'w', ZIP_DEFLATED) as archive:
    for file in sorted(folder.rglob('*')):
        if file.is_file():
            archive.write(file, file.relative_to(folder))
print('扩展压缩包已生成')
PY
