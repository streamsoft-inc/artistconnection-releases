# Artist Connection Releases

Public release channel for the **Artist Connection** and **Pure Audio Streaming** desktop applications.

This repository hosts published installers and auto-update metadata produced by `electron-builder`. It does not contain application source code.

## Applications

### Pure Audio Streaming
The new standard in high-resolution listening — stream music in immersive, up-to-lossless audio.

- AURO-3D immersive audio with spatial layering
- Binaural recordings optimized for headphones
- Multichannel PCM up to 7.1.4 at 96 kHz
- Curated catalog of award-winning, audiophile-quality recordings (including exclusives from Grammy-winning studios such as 2L Records)

Learn more at [pureaudiostreaming.com](https://pureaudiostreaming.com).

### Artist Connection
Companion desktop client for the Artist Connection platform.

## Release channels

Auto-updates are served from this repository on two channels:

| Channel | Application            |
| ------- | ---------------------- |
| `pas`   | Pure Audio Streaming   |
| `ac`    | Artist Connection      |

## Platforms

- **macOS** — `.dmg` and `.zip`
- **Windows** — NSIS installer (x64)

## Downloads

See the [Releases](../../releases) page for the latest installers.

## Publishing: the "Latest" release

Installed desktop apps look for updates only in the release marked **Latest**. They take their feed
file from it: `ac-mac.yml`, `ac.yml`, `pas-mac.yml` or `pas.yml`. This repository also holds the
Android and Fire TV releases, so:

- Publish a desktop release, or mark it Latest, only with all four feed files in it.
- Never mark an Android or Fire TV release Latest. Publish it with `gh release create … --latest=false`,
  or untick **Set as the latest release**.
- To repair: `gh release edit v<newest desktop version> --latest`.

Every change to a release here runs the [update feed check](.github/workflows/update-feed.yml). It
fails, and GitHub emails whoever made the change, when an installed app could not update.

---

Maintained by [Streamsoft Inc.](https://streamsoft.tv)
