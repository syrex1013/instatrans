#!/usr/bin/env bash
set -euo pipefail
VERSION="${1:-}"
if [[ -z "$VERSION" ]]; then
  VERSION=$(python3 - <<'PY'
import json
print(json.load(open('manifest.json'))['version'])
PY
)
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
mkdir -p dist .keys

if [[ ! -f .keys/extension.pem ]]; then
  echo "Missing .keys/extension.pem (required to sign CRX updates with stable ID)" >&2
  exit 1
fi

# sync version into updates.xml
python3 - <<PY
from pathlib import Path
import re
version = "$VERSION"
xml = Path('updates.xml').read_text()
# Only rewrite the updatecheck version attribute, never the XML declaration.
xml = re.sub(r"(<updatecheck\b[^>]*\bversion=')([^']+)(')", rf"\g<1>{version}\3", xml)
xml = re.sub(r"/download/v[^/]+/", f"/download/v{version}/", xml)
xml = re.sub(r"instagram-dm-translator-v[0-9.]+\.crx", f"instagram-dm-translator-v{version}.crx", xml)
Path('updates.xml').write_text(xml)
manifest = Path('manifest.json')
import json
data = json.loads(manifest.read_text())
data['version'] = version
manifest.write_text(json.dumps(data, indent=2) + '\n')
print('version set', version)
PY

rm -rf dist/extension
mkdir -p dist/extension
FILES=(manifest.json analytics.js background.js content.js translator.js styles.css popup.html popup.js options.html options.js icons/icon16.png icons/icon48.png icons/icon128.png)
for f in "${FILES[@]}"; do
  mkdir -p "dist/extension/$(dirname "$f")"
  cp -R "$f" "dist/extension/$f"
done

CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
"$CHROME" --pack-extension="$ROOT/dist/extension" --pack-extension-key="$ROOT/.keys/extension.pem"
mv -f dist/extension.crx "instagram-dm-translator-v${VERSION}.crx"

python3 - <<PY
import zipfile, os
version = "$VERSION"
zip_name = f"instagram-dm-translator-v{version}.zip"
files = [
  'manifest.json','analytics.js','background.js','content.js','translator.js','styles.css',
  'popup.html','popup.js','options.html','options.js','icons/icon16.png','icons/icon48.png','icons/icon128.png'
]
with zipfile.ZipFile(zip_name,'w',zipfile.ZIP_DEFLATED) as z:
  for f in files:
    z.write(f,f)
print('created', zip_name, os.path.getsize(zip_name))
print('created', f'instagram-dm-translator-v{version}.crx', os.path.getsize(f'instagram-dm-translator-v{version}.crx'))
PY
