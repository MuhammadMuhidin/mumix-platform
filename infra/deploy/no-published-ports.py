"""Fail closed on host port publication in the resolved production Compose model."""
import json
import sys


def validate(model):
    services = model.get("services") if isinstance(model, dict) else None
    if not isinstance(services, dict) or not services:
        raise SystemExit("Model Compose produksi tidak valid.")
    for name, service in services.items():
        if not isinstance(service, dict):
            raise SystemExit("Model layanan Compose produksi tidak valid.")
        if service.get("ports") or service.get("network_mode") == "host" or service.get("publish_all_ports"):
            raise SystemExit(f"Published Ports/network host dilarang di produksi: {name}.")


if __name__ == "__main__":
    try:
        validate(json.load(sys.stdin))
    except ValueError:
        raise SystemExit("Model Compose produksi tidak valid.") from None
