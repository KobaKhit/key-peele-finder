#!/usr/bin/env python3
"""
Fetch YouTube captions for Key & Peele uploads using youtube-transcript-api 1.2.x.
Reads raw/ids.json, caches to raw/transcripts.json after each video.
"""
from __future__ import annotations

import json
import random
import sys
import time
from pathlib import Path

from youtube_transcript_api import YouTubeTranscriptApi
from youtube_transcript_api._errors import (
    CouldNotRetrieveTranscript,
    IpBlocked,
    NoTranscriptFound,
    RequestBlocked,
    TranscriptsDisabled,
    VideoUnavailable,
)

ROOT = Path(__file__).resolve().parent.parent
IDS_PATH = ROOT / "raw" / "ids.json"
OUT_PATH = ROOT / "raw" / "transcripts.json"


def load_ids() -> list[str]:
    if not IDS_PATH.exists():
        print(f"Missing {IDS_PATH} — run collect.mjs first", file=sys.stderr)
        sys.exit(1)
    data = json.loads(IDS_PATH.read_text(encoding="utf-8"))
    if not isinstance(data, list):
        print("ids.json must be a JSON array of video ids", file=sys.stderr)
        sys.exit(1)
    return data


def load_cache() -> dict:
    if OUT_PATH.exists():
        try:
            return json.loads(OUT_PATH.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return {}
    return {}


def save_cache(cache: dict) -> None:
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(cache, ensure_ascii=False, indent=2), encoding="utf-8")


def transcript_to_text(fetched) -> str:
    parts = []
    for snip in fetched:
        text = getattr(snip, "text", None)
        if text is None and isinstance(snip, dict):
            text = snip.get("text", "")
        if text:
            parts.append(str(text).replace("\n", " ").strip())
    return " ".join(parts).strip()


def fetch_one(api: YouTubeTranscriptApi, video_id: str) -> str | None:
    try:
        fetched = api.fetch(video_id, languages=["en"])
        text = transcript_to_text(fetched)
        return text or None
    except (TranscriptsDisabled, NoTranscriptFound, VideoUnavailable):
        return None
    except (IpBlocked, RequestBlocked) as e:
        print(f"  BLOCKED on {video_id}: {e}", file=sys.stderr)
        raise
    except CouldNotRetrieveTranscript:
        return None
    except Exception as e:
        print(f"  error {video_id}: {type(e).__name__}: {e}", file=sys.stderr)
        return None


def main() -> None:
    ids = load_ids()
    cache = load_cache()
    api = YouTubeTranscriptApi()

    pending = [vid for vid in ids if vid not in cache]
    print(f"Transcripts: {len(cache)} cached, {len(pending)} pending of {len(ids)}")

    for i, vid in enumerate(pending, 1):
        print(f"[{i}/{len(pending)}] {vid}")
        try:
            text = fetch_one(api, vid)
        except (IpBlocked, RequestBlocked):
            save_cache(cache)
            print("Stopped early due to IP/request block. Re-run later.", file=sys.stderr)
            sys.exit(2)

        cache[vid] = text
        save_cache(cache)

        delay = random.uniform(2.0, 5.0)
        time.sleep(delay)

    have = sum(1 for v in cache.values() if v)
    print(f"Done. {have}/{len(cache)} videos have transcripts → {OUT_PATH}")


if __name__ == "__main__":
    main()
