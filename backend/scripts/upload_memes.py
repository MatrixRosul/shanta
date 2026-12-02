"""Upload rendered memes (from make_memes.py) to a Shanta server.

Usage:
  ADMIN_TOKEN=... uv run python scripts/upload_memes.py ../assets/memes/memes.json ../assets/memes/out http://localhost:8010
"""

from __future__ import annotations

import base64
import json
import os
import sys
import urllib.request
from pathlib import Path


def main(meta_path: str, out_dir: str, api: str) -> None:
    token = os.environ["ADMIN_TOKEN"]
    for pos, m in enumerate(json.loads(Path(meta_path).read_text(encoding="utf-8"))):
        image = (Path(out_dir) / f"{m['id']}.webp").read_bytes()
        body = json.dumps({"caption": m["caption"], "position": pos, "image_b64": base64.b64encode(image).decode()})
        req = urllib.request.Request(
            f"{api.rstrip('/')}/api/admin/memes/{m['id']}",
            data=body.encode(),
            method="PUT",
            headers={"Content-Type": "application/json", "X-Admin-Token": token},
        )
        with urllib.request.urlopen(req) as r:
            print(r.status, m["id"])


if __name__ == "__main__":
    main(*sys.argv[1:4])
