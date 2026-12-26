# Shared upload scanner

Kas, Resto and Reservasi use one production ClamAV service. Landing, Kos, Laundry and Absen do not accept user files. Generated exports require no upload scanner.

Compose project `shared` owns `shared-scanner`, the internal `shared_scanner` network, the `shared_scanner_updates` network and the `shared_scanner_signatures` volume. Only authorized upload frontends may join the scanner network. ClamD TCP has no transport authentication or encryption. Never publish its port or attach the proxy, Docker socket or application data.

## Operations

Whole-platform [deployment](../README.md) configures and checks the scanner automatically. For a separate installation, run the following from the repository root before deploying upload services.

```sh
make scanner-config
make scanner-deploy
make scanner-verify
make scanner-status
```

Keep `infra/scanner/.env` private. Set `SHARED_SCANNER_CPUS` and `SHARED_SCANNER_MEMORY` there. Apply changed limits with `make scanner-resources` and recheck health. Inspect `make scanner-logs` for FreshClam failures, signature age and memory exhaustion. A successful ping alone cannot establish signature freshness.

Uploads must fail closed on malware, timeout or scanner outage. Exercise clean and EICAR fixtures only in an isolated environment using `infra/scanner/probe.mjs`. Preserve signatures and legacy volumes during upgrades. Keep development and production scanner instances separate.

[ClamAV containers](https://docs.clamav.net/manual/Installing/Docker.html) · [ClamD protocol](https://docs.clamav.net/manual/Usage/ClamdProtocol.html) · [Compose networking](https://docs.docker.com/reference/compose-file/networks/)
