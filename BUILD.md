# Build instructions

Requirements: Python 3.11 or newer with NumPy (`pip install numpy`). No other tools are needed for packing.

1. Unpack the source archive and open its folder in a terminal.
2. Run `python3 build.py --pack`.

The Firefox extension is packed as `dist/mist-overhaul-firefox.zip`.

The code in `extension/` is written by hand and is not minified, except for two readable data tables written by `build.py`: `assets.js` (names of the bundled media files) and `rules.json` (redirects of the original portraits to the bundled ones). `--pack` adds the Firefox settings to `manifest.json`. The original artwork used to encode the media is not included because of its size.
