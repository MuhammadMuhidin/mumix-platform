#!/usr/bin/env bash
# Create a silent 15-second montage from four reviewed, licensed HD source clips.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
out="$root/services/web-frontend/public/storefront/demo-wedding.mp4"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
if [[ $# -eq 1 && "$1" == "--download" ]]; then
  curl --fail --location --retry 2 --max-time 120 --proto '=https' --proto-redir '=https' 'https://videos.pexels.com/video-files/38647468/16414937_1920_1080_60fps.mp4' -o "$tmp/rings.mp4"
  curl --fail --location --retry 2 --max-time 120 --proto '=https' --proto-redir '=https' 'https://videos.pexels.com/video-files/30081239/12901722_1920_1080_50fps.mp4' -o "$tmp/bouquet.mp4"
  curl --fail --location --retry 2 --max-time 120 --proto '=https' --proto-redir '=https' 'https://videos.pexels.com/video-files/10888027/10888027-hd_1920_1080_25fps.mp4' -o "$tmp/hands.mp4"
  curl --fail --location --retry 2 --max-time 120 --proto '=https' --proto-redir '=https' 'https://videos.pexels.com/video-files/30220214/12956919_1920_1080_25fps.mp4' -o "$tmp/venue.mp4"
  set -- "$tmp/rings.mp4" "$tmp/bouquet.mp4" "$tmp/hands.mp4" "$tmp/venue.mp4"
elif [[ $# -ne 4 ]]; then
  echo "Usage: bash scripts/build-demo-wedding-video.sh --download OR rings.mp4 bouquet.mp4 hands.mp4 venue.mp4" >&2
  exit 2
fi
for clip in "$@"; do
  [[ -f "$clip" ]] || { echo "Missing input: $clip" >&2; exit 2; }
done
# Four 4/4/4/4.5-second shots, three half-second dissolves, final fade.
ffmpeg -hide_banner -loglevel error -y -i "$1" -i "$2" -i "$3" -i "$4" \
  -filter_complex_threads 1 -filter_complex '
[0:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1,format=yuv444p,trim=duration=4,setpts=PTS-STARTPTS,fps=30,settb=1/30[a];
[1:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1,format=yuv444p,trim=duration=4,setpts=PTS-STARTPTS,fps=30,settb=1/30[b];
[2:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1,format=yuv444p,trim=duration=4,setpts=PTS-STARTPTS,fps=30,settb=1/30[c];
[3:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,setsar=1,format=yuv444p,trim=duration=4.5,setpts=PTS-STARTPTS,fps=30,settb=1/30[d];
[a][b]xfade=transition=fade:duration=0.5:offset=3.5,fps=30,settb=1/30[ab];
[ab][c]xfade=transition=fade:duration=0.5:offset=7,fps=30,settb=1/30[abc];
[abc][d]xfade=transition=fade:duration=0.5:offset=10.5,fps=30,fade=t=in:st=0:d=0.4,fade=t=out:st=14.3:d=0.7[v]' \
  -map '[v]' -an -c:v libx264 -threads 2 -preset medium -pix_fmt yuv420p -b:v 1600k -maxrate 2000k -bufsize 4000k -movflags +faststart -t 15 "$tmp/video.mp4"
duration="$(ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "$tmp/video.mp4")"
awk -v d="$duration" 'BEGIN {exit !(d>=14.9 && d<=15.1)}'
metadata="$(ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height,r_frame_rate -of csv=p=0 "$tmp/video.mp4")"
[[ "$metadata" == "h264,1920,1080,30/1" ]] || { echo "Unexpected video metadata: $metadata" >&2; exit 1; }
[[ -z "$(ffprobe -v error -select_streams a -show_entries stream=codec_name -of csv=p=0 "$tmp/video.mp4")" ]] || { echo "Unexpected audio" >&2; exit 1; }
size="$(wc -c < "$tmp/video.mp4")"
[[ "$size" -le 4194304 ]] || { echo "Video exceeds 4 MiB" >&2; exit 1; }
mv "$tmp/video.mp4" "$out"
echo "Created $out ($size bytes). Review the actual video before committing."
