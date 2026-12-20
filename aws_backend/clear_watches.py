"""Local/admin maintenance CLI to wipe all entries from the SaveGap WATCH DynamoDB table.

Usage (PowerShell):
  $env:ALLOW_WIPE="1"
  python aws_backend/clear_watches.py --table savegap-watches --region ap-southeast-1 --yes

Never exposed on a public API route.
"""
from __future__ import annotations

import argparse
import os
import sys

import boto3

import alert_engine


def main() -> int:
    parser = argparse.ArgumentParser(description="Delete all watches from SaveGap DynamoDB table.")
    parser.add_argument("--table", default=os.environ.get("WATCH_TABLE", "savegap-watches"))
    parser.add_argument("--region", default=os.environ.get("AWS_REGION", "ap-southeast-1"))
    parser.add_argument("--yes", action="store_true", help="Explicit confirmation flag required to wipe.")
    args = parser.parse_args()

    if not args.yes or os.environ.get("ALLOW_WIPE") != "1":
        print("Aborted: set ALLOW_WIPE=1 and pass --yes to wipe all watches.", file=sys.stderr)
        return 1

    table = boto3.resource("dynamodb", region_name=args.region).Table(args.table)
    count = alert_engine.delete_all_watches(table, confirm=True)
    print(f"Deleted {count} watch item(s) from {args.table} ({args.region}).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
