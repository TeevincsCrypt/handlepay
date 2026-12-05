# HandlePay demo video

`handlepay-demo.mp4` is a 1920×1080, 30 fps walkthrough, about 4:50 long. It is cut from three real screen recordings of the live app on Base mainnet + Reactive mainnet. Nothing in it is mocked: every transaction, Reactive execution and callback shown happened on-chain.

## Chapters
| # | Section |
|---|---------|
| — | Title |
| — | The idea (landing page) |
| 1 | Verify your handles (Farcaster + Telegram, on-chain in HandleRegistry) |
| 2 | Describe a split rule in plain English → preview → approve → rule is live |
| 3 | A friend pays `farcaster:@teevincs` by handle (no wallet address) |
| 4 | Reactive Network executes the split: Origin → Reactive → Callback, Reactscan proof |
| 5 | Scheduled payment via Reactive Cron, two runs execute, rule ends at its cap |
| — | Results on Home, outro |

## How it was made (`source/`)
- `scenes.py`: the edit decision list. For each scene it gives the source clip ranges, the zoom target and the narration lines.
- `tts.py`: the voiceover, generated with Kokoro-82M (Apache-2.0; voice `af_heart`) running locally through `kokoro-onnx`.
- `build.py`: renders each scene. It crops the browser, hides the recorder widget, zooms into key UI, fits the clip speed to the narration, adds the step chips, and writes the burned-in ASS captions timed per sentence.
- `music.py`: an original background bed synthesized with numpy. No third-party music is used.
- `mix.sh`: lowers the music under the voice with sidechain compression, normalizes loudness to −16 LUFS and burns in the captions.

## Short cut (2:16)
`handlepay-demo-short.mp4` is a 2:16 version of the same demo for DoraHacks, which asks for under 3 minutes, and for X, whose standard upload limit is 2:20. It covers the same five steps with tighter narration. Its source files are in `source/short/`.
