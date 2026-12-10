#!/usr/bin/env bash
# Read-only check. The host administrator must establish these CI-specific rules separately.
set -euo pipefail
ipt=(iptables)
if (( EUID != 0 )); then ipt=(sudo -n iptables); fi
first_rule() { "${ipt[@]}" -S "$1" | awk '$1=="-A" && !seen++ {print}'; }
# Tailscale may have its own early FORWARD jump. Scope our early hook
# to the CI bridge so existing production traffic follows its original path.
[[ "$(first_rule FORWARD)" == "-A FORWARD -i br-mumix-ci -j MUMIX-CI-EGRESS" ]]
[[ "$(first_rule INPUT)" == "-A INPUT -i br-mumix-ci -j DROP" ]]
[[ "$(first_rule DOCKER-USER)" == "-A DOCKER-USER -i br-mumix-ci -j MUMIX-CI-EGRESS" ]]
expected= -j DROP\n -A MUMIX-CI-EGRESS -d 10.0.0.0/8 -j DROP\n -A MUMIX-CI-EGRESS -d 100.64.0.0/10 -j DROP\n -A MUMIX-CI-EGRESS -d 127.0.0.0/8 -j DROP\n -A MUMIX-CI-EGRESS -d 169.254.0.0/16 -j DROP\n -A MUMIX-CI-EGRESS -d 172.16.0.0/12 -j DROP\n -A MUMIX-CI-EGRESS -d 192.168.0.0/16 -j DROP\n -A MUMIX-CI-EGRESS -d 224.0.0.0/4 -j DROP\n -A MUMIX-CI-EGRESS -p tcp -m tcp --dport 443 -j RETURN\n -A MUMIX-CI-EGRESS -j DROP'
actual=$("${ipt[@]}" -S MUMIX-CI-EGRESS | awk '$1=="-A" {print " "$0}')
[[ "$actual" == "$expected" ]]
# A local IPv4 firewall check alone cannot prove the host's complete routing/firewall policy.
echo 'CI bridge firewall rule contract present; validate reachability independently.'
 -A MUMIX-CI-EGRESS -o tailscale0 -j DROP\n -A MUMIX-CI-EGRESS -d 0.0.0.0/8 -j DROP\n -A MUMIX-CI-EGRESS -d 10.0.0.0/8 -j DROP\n -A MUMIX-CI-EGRESS -d 100.64.0.0/10 -j DROP\n -A MUMIX-CI-EGRESS -d 127.0.0.0/8 -j DROP\n -A MUMIX-CI-EGRESS -d 169.254.0.0/16 -j DROP\n -A MUMIX-CI-EGRESS -d 172.16.0.0/12 -j DROP\n -A MUMIX-CI-EGRESS -d 192.168.0.0/16 -j DROP\n -A MUMIX-CI-EGRESS -d 224.0.0.0/4 -j DROP\n -A MUMIX-CI-EGRESS -p tcp -m tcp --dport 443 -j RETURN\n -A MUMIX-CI-EGRESS -j DROP'
actual=$("${ipt[@]}" -S MUMIX-CI-EGRESS | awk '$1=="-A" {print " "$0}')
[[ "$actual" == "$expected" ]]
# A local IPv4 firewall check alone cannot prove the host's complete routing/firewall policy.
echo 'CI bridge firewall rule contract present; validate reachability independently.'
