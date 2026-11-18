# Submission media

Made November 15, 2026 UTC for whats-in-da-box?.

- `demo.mp4`: 39.47-second captioned walkthrough of a real unranked practice round on Reddit. H.264, 1200×800, silent.
- `featuring.mp4`: 12-second silent gameplay clip. H.264, 1200×800, 30 fps, under 3 MB.
- `cover.jpg`: 1500×1000 promo cover and video fallback.
- `tile.png`: 560×256 discovery tile.
- `promo-icon.png`: 512×512 promotional icon.
- `app-icon.png`: 1024×1024 app icon, palette compressed below Reddit's 500 KB limit.
- `scanning.png`, `choices.png`, `maps.png`, `result.png`: screenshots of the current Reddit game.
- `frames/` and `timeline.json`: actual browser captures and timing for the demo.

Rebuild the videos with `python3 tools/build-submission-video.py` from the repository root. Requires FFmpeg and ImageMagick. The captions explain the recorded actions. No game UI was fabricated.

## Artwork

Generated with the built-in imagegen tool. The final icon and cover were inspected, then resized and compressed for the upload requirements. The cover used the new icon as a reference. This is promotional illustration, separate from the gameplay screenshots.

### Icon prompt

Use case: logo-brand. Create a square 1024x1024 promotional game icon for whats-in-da-box?, a cheerful pixel-art 3D cross-section deduction game. One large lavender-purple isometric mystery cube with brass corners, a crisp golden translucent cutting plane passing through it, and a small cream question mark on its front. Warm cream background with a simple sunny teal and golden mountain silhouette behind, subtle sparkles. Charming precise pixel art with clean stepped edges, tightly controlled large clusters, rich lilac, teal, golden yellow and peach. Strong silhouette, legible at 64px. Cube fills most of frame with a safe margin. No words, no title, no border, no dark gloomy laboratory, no Reddit branding, no watermark.

### Cover prompt

Create a landscape 3:2 promotional cover for the game using the provided newly generated cube icon as a style and subject reference. Bright detailed pixel art, sunny magical mountain workshop, autumn-gold trees, teal distant peaks, lavender-purple mystery cube with brass corners and a cream question mark, golden cutting plane through the cube. Cube on the right half; warm cream quiet area on left for large perfectly legible dark-purple pixel lettering. Exact title across three lines: 'whats-' then 'in-da-' then 'box?'. Beneath in much smaller simple legible lettering: 'scan. think. guess.' No other words. It should feel friendly, curious and playful, not dark or gloomy. Crisp stepped pixel clusters. No Reddit logo, no fake gameplay controls, no watermark.

The original generated images are preserved as `icon-original.png` and `cover-original.png`.

## User recording uploaded November 15

- `user-gameplay-full.mov`: the user's original 3:03.60 recording, preserved unchanged. Uploaded at https://youtu.be/Hb4RsS6PPE4, then set to Private when the user clarified they would publish personally.
- `user-devpost-demo.mp4`: 55.63-second silent version at 3.3× speed, cropped to the game and placed beside a short explanation. Speed and removed audio are labeled in the video.
- `user-gameplay-short.mp4`: intermediate cropped video.
- `user-demo-card.png`: explanatory title card used beside the footage.
- `youtube-full-published.png`: publication receipt.

The older `demo.mp4` remains local, as requested. These new uploads use the recording supplied by the user.

The two YouTube uploads are Private. Devpost now embeds the user's final full-screen upload at https://youtu.be/jFBPEUmow38. `youtube-private.png` records the corrected visibility.

## Final full-screen cut

`user-demo-full-screen.mp4` replaces the cropped, padded version for the user's upload. It keeps the entire original 2940×1912 computer screen, has no added text or padding, and removes all audio. The full recording plays at 3.3× speed to fit below one minute. Nothing new was uploaded.

Final user-published video: https://youtu.be/jFBPEUmow38. Saved to Devpost and submission confirmed complete.

## Final replacement

The final Devpost embed is https://youtu.be/jFBPEUmow38, supplied by the user. Source: `whats-in-da-box-trimmed.mp4`, 59.9 seconds, full original screen, original playback speed and audio. This supersedes the sped-up full-screen cut.

## Extended spoken ending

`whats-in-da-box-final-with-ending.mp4` is the revised local export. It keeps source 00:00.500 through 01:02.400, including the complete spoken line “Okay, it was a telegraph” and a short pause afterward. Duration: 61.9 seconds. Original screen, speed, and audio are preserved. This file has not been uploaded; Devpost still points to the user's last supplied YouTube link.

Latest submitted video: https://youtu.be/xPsN6VXskQ8. The user published the 61.9-second version with the complete spoken ending, and this replaces the prior Devpost embed.
