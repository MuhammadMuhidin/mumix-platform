# Shared CI-only authorization for existing disposable-stack commands.
# WSL is explicitly admitted by wsl-ci.sh after checking the isolated daemon.
ci_disposable() {
  [[ ${GITHUB_ACTIONS:-} == true ]] || return 1
  if [[ ${RUNNER_ENVIRONMENT:-} == github-hosted ]]; then return 0; fi
  [[ ${RUNNER_ENVIRONMENT:-} == self-hosted && ${GITHUB_EVENT_NAME:-} == workflow_dispatch && ${MUMIX_WSL_CI:-} == 1 ]] &&
    grep -qi microsoft /proc/sys/kernel/osrelease &&
    [[ -z ${DOCKER_HOST:-}${DOCKER_CONTEXT:-}${DOCKER_CONFIG:-} && ${MUMIX_CI_PRIVATE_REPO:-} == true ]] &&
    [[ ${PRODUCT:-} =~ ^(landing|order|booking|cash)$ && $(id -un) == "mumix-ci-$PRODUCT" ]] &&
    [[ $(docker context inspect --format '{{.Endpoints.docker.Host}}') == "unix:///run/user/$(id -u)/docker.sock" ]]
}
