# Scheduler templates — not installed

The two calendar templates are deliberately inert without corresponding services.
Activation is blocked until all selected products have verified read-only maintenance,
native lock integration, complete backup/restore adapters and acceptance results.
The service must use an explicit operator account, checkout path, private config and
shared platform lock; never invoke as root by default. Daily backup and weekly
restore may overlap: serialize both and ensure Sunday's successful backup exists
before restore; defer and alert if busy, do not silently report success.
Persistent timer catches missed schedules, but cannot protect data while host is down.
Resource limits must cover temporary Docker containers explicitly, not just the
systemd process. These files do not change any host timers.
