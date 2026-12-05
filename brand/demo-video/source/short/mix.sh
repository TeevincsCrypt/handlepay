#!/usr/bin/env bash
# Final mux: burned-in captions, voice + ducked music, loudness-normalised.
set -euo pipefail
cd /tmp/claude-0/demo/short
OUT=${1:-handlepay-demo.mp4}
ffmpeg -y -hide_banner -loglevel error -i video_noaudio.mp4 -i voice.wav -i music.wav -filter_complex "
[1:a]aresample=48000,pan=stereo|c0=c0|c1=c0,highpass=f=70,acompressor=threshold=0.12:ratio=2.5:attack=8:release=120,volume=4dB,asplit=2[v1][vsc];
[2:a]aresample=48000,volume=-11dB[m];
[m][vsc]sidechaincompress=threshold=0.015:ratio=6:attack=25:release=450:makeup=1[md];
[v1][md]amix=inputs=2:normalize=0:duration=first,loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[a];
[0:v]ass=captions.ass[v]" -map "[v]" -map "[a]" -c:v libx264 -preset medium -crf 19 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart -t "$(python3 -c 'import json;print(json.load(open("timeline.json"))["total"])')" "$OUT"
ffprobe -v error -show_entries format=duration,size -of default=nw=1 "$OUT"
