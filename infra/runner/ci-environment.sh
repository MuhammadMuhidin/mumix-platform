# Shared CI-only authorization for existing disposable-stack commands.
# WSL is explicitly admitted by wsl-ci.sh after checking the isolated daemon.
ci_disposable() {
  [[ ${GITHUB_ACTIONS:-} == true ]] || return 1
  if [[ ${RUNNER_ENVIRONMENT:-} == github-hosted ]]; then return 0; fi
  [[ ${RUNNER_ENVIRONMENT:-} == self-hosted && ${GITHUB_EVENT_NAME:-} == workflow_dispatch && ${MUMIX_WSL_CI:-} == 1 ]] &&
    grep -qi microsoft /proc/sys/kernel/osrelease &&
    [[ -z ${DOCKER_HOST:-}${DOCKER_CONTEXT:-}${DOCKER_CONFIG:-} ]] || return 1
  if [[ ${MUMIX_CI_PARALLEL:-} == 1 ]]; then
    [[ -n ${MUMIX_CI_DAEMON_ID:-} ]] &&
      [[ $(docker context inspect --format '{{.Endpoints.docker.Host}}') == unix:///var/run/docker.sock ]] &&
      [[ $(docker info --format '{{.ID}}') == "$MUMIX_CI_DAEMON_ID" ]]
  fi
}
