# Instagram DM Translator

Real-time Polish ⇄ English translation for Instagram Direct Messages.

**Repo:** https://github.com/syrex1013/instatrans  
**Latest release:** https://github.com/syrex1013/instatrans/releases/latest  
**Install page:** https://syrex1013.github.io/instatrans/ (or custom Pages domain)

## Features

- Incoming English messages → Polish subtitles under chat bubbles
- Outgoing Polish messages → English rewrite before send
- Free Google Translate engine + optional DeepL
- Free LanguageTool grammar/spelling fix after translation
- Persistent translation cache (survives refresh)
- Live stats in popup
- GitHub-based auto-update (auto-download + Chrome auto-install for CRX installs)

## Install (recommended: auto-updating CRX)

1. Open [Releases](https://github.com/syrex1013/instatrans/releases/latest)
2. Download `instagram-dm-translator-vX.Y.Z.crx`
3. Open `chrome://extensions`
4. Enable **Developer mode**
5. Drag the `.crx` file onto the extensions page and confirm install

Chrome will then auto-check `updates.xml` and auto-download/auto-install future versions from GitHub Releases.

> If Chrome blocks CRX drag-install, use the unpacked ZIP method below, or allow the install prompt when the extension auto-downloads an update.

## Install (unpacked ZIP)

1. Download `instagram-dm-translator-vX.Y.Z.zip`
2. Extract it to a permanent folder
3. Open `chrome://extensions` → **Load unpacked** → select that folder

For unpacked installs:
- The extension auto-checks GitHub Releases every 6 hours
- When an update exists, it **auto-downloads** the package to `Downloads/InstaTrans/`
- Click **Install** in the popup to re-download/open the package
- Extract the ZIP over the same folder (or install the CRX), then click **Reload**

## Auto-update behavior

| Install type | Auto-download | Auto-install |
|---|---|---|
| CRX (recommended) | Yes (Chrome updater + GitHub) | Yes (`update_url` → `updates.xml`) |
| Unpacked ZIP | Yes (`chrome.downloads`) | Manual extract/reload (Chrome blocks silent overwrite of unpacked dirs) |

Update metadata: [`updates.xml`](./updates.xml)  
Extension ID (stable CRX): `offjjdafhgeokcjdjmcbagmcdchjagpd`

## Usage

1. Open Instagram DM (`instagram.com/direct/...`)
2. Keep the floating **PL⇄EN** toggle active
3. Incoming English messages get Polish captions
4. Type Polish and press Enter / Send to rewrite to English

Configure provider/API key from the extension popup → Settings.

## Development

```bash
# run tests
node test/run-all-tests.js

# pack release zip + crx (requires local .keys/extension.pem)
./scripts/pack-release.sh 1.2.4
```

## Permissions

- `storage`, `alarms`, `downloads`, `notifications`, `scripting`, `activeTab`
- Host access for Instagram, translation APIs, GitHub releases, analytics

## License

MIT
