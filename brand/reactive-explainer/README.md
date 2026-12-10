# HandlePay × Reactive Network: the five roles

`handlepay-reactive-roles.mp4` is a 2:16, 1920×1080 animated slide presentation with voiceover, burned-in captions and background music. It explains every job Reactive Network does in HandlePay:

1. **Listener**: subscribes to `PaymentSent` and `RuleSync` on Base.
2. **Memory**: keeps a mirror of every rule, updated by `RuleSync`.
3. **Decision maker**: `react()` checks the split rules and requests a callback only when one matches.
4. **Clock**: Reactive Cron ticks, then a batched `executeScheduled` callback runs.
5. **Messenger**: authenticated callbacks through the official callback proxy (`onlyServiceProvider` + `onlyCallbackSender`).

It closes with the design rule ("Reactive decides when, Base decides whether") and the live mainnet transactions.

## Source (`source/`)
- `lines.py`: the narration.
- `tts.py`: Kokoro-82M voice.
- `timeline.py`: timing and ASS captions.
- `deck.template.html`: the slides, where `render(t)` draws one frame.
- `render.cjs`: Playwright renders the frames and ffmpeg encodes them.
- `music.py`: a synthesized music bed.
- `mix.sh`: ducking, loudnorm and burned-in captions.
