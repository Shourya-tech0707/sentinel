"""Local development setup tool for per-device MQTT credentials & ACLs (B8).

Generates:
  - mqtt/.env       (unique strong random passwords per device + subscriber)
  - mqtt/acl.local  (least-privilege topic-level write-only ACL per device + read-only subscriber)
  - mqtt/passwd     (hashed Mosquitto password file via mosquitto_passwd.exe)

SECURITY: Never prints generated passwords or password hashes to stdout/stderr.

Run from the SENTINEL project root:
  .\\backend\\.venv\\Scripts\\python.exe -m mqtt.setup_device_auth
"""

from __future__ import annotations

import argparse
import secrets
import subprocess
import sys
from pathlib import Path
from typing import Optional, Sequence

from mqtt.config import default_device_username, device_env_prefix
from mqtt.topics import build_telemetry_topic, validate_topic_device_id

DEFAULT_DEVICE_IDS: tuple[str, ...] = ("DEV-001", "DEV-002", "DEV-003", "DEV-004", "DEV-005")
DEFAULT_MOSQUITTO_PASSWD = Path(r"C:\Program Files\mosquitto\mosquitto_passwd.exe")
SUBSCRIBER_USERNAME = "sentinel_sub"


def _read_existing_env(env_path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not env_path.is_file():
        return values
    for raw in env_path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        values[k.strip()] = v.strip()
    return values


def build_acl_content(device_ids: Sequence[str], *, subscriber_username: str = SUBSCRIBER_USERNAME) -> str:
    """Build strict least-privilege ACL rules:
      - Backend subscriber: read-only on sentinel/devices/+/telemetry
      - Each device: write-only on its OWN sentinel/devices/{device_id}/telemetry
    """
    lines = [
        "# SENTINEL Local MQTT Access Control List (Milestone B8 — generated)",
        "# Never commit mqtt/acl.local to Git.",
        "",
        "# Backend subscriber: READ ONLY across authorized telemetry topics",
        f"user {subscriber_username}",
        "topic read sentinel/devices/+/telemetry",
        "",
        "# Individual simulated IoT devices: WRITE ONLY to their own telemetry topic",
    ]
    for raw_id in device_ids:
        dev_id = validate_topic_device_id(raw_id)
        username = default_device_username(dev_id)
        topic = build_telemetry_topic(dev_id)
        lines.extend([f"user {username}", f"topic write {topic}", ""])
    return "\n".join(lines).rstrip() + "\n"


def generate_local_auth_files(
    *,
    output_dir: Path,
    device_ids: Sequence[str] = DEFAULT_DEVICE_IDS,
    passwd_bin: Path = DEFAULT_MOSQUITTO_PASSWD,
    keep_subscriber_password: bool = True,
    host: str = "127.0.0.1",
    port: int = 1883,
) -> dict[str, object]:
    """Create mqtt/.env, mqtt/acl.local, and hashed mqtt/passwd safely."""
    clean_ids = [validate_topic_device_id(d) for d in device_ids]
    if len({d.lower() for d in clean_ids}) != len(clean_ids):
        raise ValueError("Duplicate device IDs provided.")
    if not passwd_bin.is_file():
        raise FileNotFoundError(
            f"mosquitto_passwd not found at '{passwd_bin}'. Install Eclipse Mosquitto or pass --passwd-bin."
        )

    output_dir.mkdir(parents=True, exist_ok=True)
    env_path = output_dir / ".env"
    acl_path = output_dir / "acl.local"
    passwd_path = output_dir / "passwd"

    existing_env = _read_existing_env(env_path)
    existing_sub_pw = existing_env.get("SENTINEL_MQTT_SUB_PASSWORD", "")
    if keep_subscriber_password and existing_sub_pw and not existing_sub_pw.startswith("replace_with_"):
        sub_pw = existing_sub_pw
        sub_kept = True
    else:
        sub_pw = secrets.token_urlsafe(24)
        sub_kept = False

    credentials: list[tuple[str, str]] = [(SUBSCRIBER_USERNAME, sub_pw)]
    env_lines = [
        "# SENTINEL MQTT Local Development Credentials (Milestone B8)",
        "# Generated locally — NEVER commit this file to Git.",
        "",
        f"SENTINEL_MQTT_HOST={host}",
        f"SENTINEL_MQTT_PORT={port}",
        "",
        "# Read-only backend subscriber credentials",
        f"SENTINEL_MQTT_SUB_USERNAME={SUBSCRIBER_USERNAME}",
        f"SENTINEL_MQTT_SUB_PASSWORD={sub_pw}",
        "",
        "# Individual per-device write-only credentials",
    ]

    device_usernames: list[str] = []
    for dev_id in clean_ids:
        username = default_device_username(dev_id)
        password = secrets.token_urlsafe(24)
        prefix = device_env_prefix(dev_id)
        credentials.append((username, password))
        device_usernames.append(username)
        env_lines.extend(
            [
                f"{prefix}_USERNAME={username}",
                f"{prefix}_PASSWORD={password}",
                "",
            ]
        )

    env_path.write_text("\n".join(env_lines).rstrip() + "\n", encoding="utf-8")
    acl_path.write_text(build_acl_content(clean_ids), encoding="utf-8")

    # Build hashed Mosquitto password file cleanly (never prints passwords!)
    for idx, (username, password) in enumerate(credentials):
        flags = ["-c", "-b"] if idx == 0 else ["-b"]
        proc = subprocess.run(
            [str(passwd_bin), *flags, str(passwd_path), username, password],
            capture_output=True,
            text=True,
        )
        if proc.returncode != 0:
            raise RuntimeError(
                f"mosquitto_passwd failed for user '{username}' (exit code {proc.returncode})."
            )

    return {
        "env_file": str(env_path),
        "acl_file": str(acl_path),
        "passwd_file": str(passwd_path),
        "subscriber": SUBSCRIBER_USERNAME,
        "subscriber_reused": sub_kept,
        "devices": device_usernames,
    }


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="mqtt.setup_device_auth",
        description="Generate per-device local MQTT credentials, ACLs, and hashed passwd file.",
    )
    parser.add_argument(
        "--devices",
        nargs="+",
        default=list(DEFAULT_DEVICE_IDS),
        help="Device IDs to provision (default: DEV-001..DEV-005).",
    )
    parser.add_argument(
        "--output-dir",
        default=str(Path(__file__).resolve().parent),
        help="Directory where .env, acl.local, and passwd will be written.",
    )
    parser.add_argument(
        "--passwd-bin",
        default=str(DEFAULT_MOSQUITTO_PASSWD),
        help="Path to mosquitto_passwd executable.",
    )
    parser.add_argument(
        "--rotate-subscriber",
        action="store_true",
        help="Generate a new password for sentinel_sub instead of keeping the existing one.",
    )
    args = parser.parse_args(argv)

    try:
        summary = generate_local_auth_files(
            output_dir=Path(args.output_dir),
            device_ids=args.devices,
            passwd_bin=Path(args.passwd_bin),
            keep_subscriber_password=not args.rotate_subscriber,
        )
    except (FileNotFoundError, RuntimeError, ValueError) as exc:
        print(f"Setup error: {exc}", file=sys.stderr)
        return 1

    print("[SENTINEL MQTT B8] Configured local authentication files:")
    print(f"  env:    {summary['env_file']}")
    print(f"  acl:    {summary['acl_file']}")
    print(f"  passwd: {summary['passwd_file']}")
    print(f"  subscriber: {summary['subscriber']} (password reused: {summary['subscriber_reused']})")
    print(f"  devices:    {', '.join(summary['devices'])}")  # type: ignore[arg-type]
    print("Restart Mosquitto so it reloads the updated password and ACL files.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
