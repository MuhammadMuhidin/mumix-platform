#!/usr/bin/env bash
# Read-only check. The host administrator must establish these CI-specific rules separately.
set -euo pipefail
ipt=(iptables)
if (( EUID != 0 )); then ipt=(sudo -n iptables); fi
first_rule() { "${ipt[@]}" -S "$1" | awk '$1=="-A" && !seen++ {print}'; }
require_first() {
  local actual
  actual=$(first_rule "$1") || { echo "CI firewall: cannot read $1" >&2; return 1; }
  [[ "$actual" == "$2" ]] || { echo "CI firewall: unexpected first rule in $1" >&2; return 1; }
}
# Scope the early hook to CI, preserving existing production chain ordering.
require_first FORWARD '-A FORWARD -i br-mumix-ci -j MUMIX-CI-EGRESS'
require_first INPUT '-A INPUT -i br-mumix-ci -j DROP'
require_first DOCKER-USER '-A DOCKER-USER -i br-mumix-ci -j MUMIX-CI-EGRESS'
expected=$(cat <<'RULES'
-A MUMIX-CI-EGRESS -o tailscale0 -j DROP
-A MUMIX-CI-EGRESS -d 0.0.0.0/8 -j DROP
-A MUMIX-CI-EGRESS -d 10.0.0.0/8 -j DROP
-A MUMIX-CI-EGRESS -d 100.64.0.0/10 -j DROP
-A MUMIX-CI-EGRESS -d 127.0.0.0/8 -j DROP
-A MUMIX-CI-EGRESS -d 169.254.0.0/16 -j DROP
-A MUMIX-CI-EGRESS -d 172.16.0.0/12 -j DROP
-A MUMIX-CI-EGRESS -d 192.168.0.0/16 -j DROP
-A MUMIX-CI-EGRESS -d 224.0.0.0/4 -j DROP
-A MUMIX-CI-EGRESS -p tcp -m tcp --dport 443 -j RETURN
-A MUMIX-CI-EGRESS -j DROP
RULES
)
actual=$("${ipt[@]}" -S MUMIX-CI-EGRESS | awk '$1=="-A" {print}') || { echo 'CI firewall: cannot read MUMIX-CI-EGRESS' >&2; exit 1; }
[[ "$actual" == "$expected" ]] || { echo 'CI firewall: MUMIX-CI-EGRESS rule list differs' >&2; exit 1; }
# A local IPv4 firewall check alone cannot prove the host's complete routing/firewall policy.
echo 'CI bridge firewall rule contract present; validate reachability independently.'
