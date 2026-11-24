#!/usr/bin/env bash
# Create a silent 15-second montage from four reviewed, licensed HD source clips.
set -euo pipefail
if [[ $# -ne 4 ]]; then
  echo "Usage: bash scripts/build-demo-wedding-video.sh rings.mp4 bouquet.mp4 hands.mp4 venue.mp4" >&2
  exit 2
fi
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
out="$root/services/web-frontend/public/storefront/demo-wedding.mp4"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
for clip in "$@"; do
  [[ -f "$clip" ]] || { echo "Missing input: $clip" >&2; exit 2; }
done
# Four 4/4/4/4.5-second shots, three half-second dissolves, final fade.
ffmpeg -hide_banner -loglevel error -y -i "$1" -i "$2" -i "$3" -i "$4" \
  -filter_complex_threads 1 -filter_complex '
[0:v]fps=30,scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1,format=yuv420p,trim=duration=4,setpts=PTS-STARTPTS[a];
[1:v]fps=30,scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1,format=yuv420p,trim=duration=4,setpts=PTS-STARTPTS[b];
[2:v]fps=30,scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1,format=yuv420p,trim=duration=4,setpts=PTS-STARTPTS[c];
[3:v]fps=30,scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1,format=yuv420p,trim=duration=4.5,setpts=PTS-STARTPTS[d];
[a][b]xfade=transition=fade:duration=0.5:offset=3.5[ab];
[ab][c]xfade=transition=fade:duration=0.5:offset=7[abc];
[abc][d]xfade=transition=fade:duration=0.5:offset=10.5,fade=t=in:st=0:d=0.4,fade=t=out:st=14.3:d=0.7[v]' \
  -map '[v]' -an -c:v libx264 -preset slow -pix_fmt yuv420p -b:v 1600k -maxrate 2000k -bufsize 4000k -movflags +faststart -t 15 "$tmp/video.mp4"
duration="$(ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "$tmp/video.mp4")"
awk -v d="$duration" 'BEGIN {exit !(d>=14.9 && d<=15.1)}'
size="$(wc -c < "$tmp/video.mp4")"
[[ "$size" -le 4194304 ]] || { echo "Video exceeds 4 MiB" >&2; exit 1; }
mv "$tmp/video.mp4" "$out"
echo "Created $out ($size bytes). Review the actual video before committing."
