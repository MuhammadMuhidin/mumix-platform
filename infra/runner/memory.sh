# Sourced only by guarded disposable runner stages.
# Diagnostic reads are best-effort, never expose environment or file contents.
memory_oom_kills(){
  local dir="${1:-/sys/fs/cgroup}"
  awk '$1 == "oom_kill" { print $2 }' "$dir/memory.events" 2>/dev/null || :
}
memory_snapshot(){
  local label="$1" dir="${2:-/sys/fs/cgroup}" key value
  printf 'CI memory [%s] (bytes):' "$label"
  for key in memory.current memory.peak memory.max; do
    if [[ -r "$dir/$key" ]] && IFS= read -r value < "$dir/$key"; then
      printf ' %s=%s' "$key" "$value"
    fi
  done
  if [[ -r "$dir/memory.stat" ]]; then
    awk '$1 == "anon" || $1 == "file" || $1 == "shmem" {printf " %s=%s", $1, $2}' "$dir/memory.stat" || :
  fi
  value=$(memory_oom_kills "$dir")
  printf ' oom_kill=%s\n' "${value:-unavailable}"
}
memory_stage_result(){
  local status="$1" before="$2" after="$3"
  if [[ "$before" =~ ^[0-9]+$ && "$after" =~ ^[0-9]+$ ]] && (( after > before )); then
    echo '::error::Runner cgroup OOM kill detected during this stage.' >&2
    if (( status == 0 )); then return 137; fi
  fi
  return "$status"
}
