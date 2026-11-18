# Specimen artwork

- `icon.png`: 1024 × 1024 RGB PNG, intended for the Reddit app icon.
- `cover.png`: 1200 × 800 RGB PNG, intended for the app listing or submission cover.
- `generate-assets.py`: reproducible original pixel-art source. Run `python3 assets/generate-assets.py` from the repository root; it uses only the Python standard library.

The original icon and cover use the first version's dark lab palette. The current game uses a bright mountain workshop backdrop at `src/client/assets/mountain-workshop.png`, generated with the built-in imagegen tool. Its prompt and origin are recorded in `assets/mountain-art.md`.

The interactive cube, scan plane, tracks, bead and blueprints are drawn in Canvas. Press Start 2P and IBM Plex Mono are bundled under their respective open font licenses. The user's reference image is not bundled or redistributed.
