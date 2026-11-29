#!/usr/bin/env python3
"""One-time, keyless refresh of the already-approved catalog. No player edits."""
import argparse
import concurrent.futures
import datetime as dt
import json
import pathlib
import re
import subprocess
import sys
import time

BASE = pathlib.Path(__file__).resolve().parent.parent
ORIGINAL = BASE / "approved_catalog.json"
ADDITIONS = BASE / "approved_catalog_additions_2026.json"
# Nine channels whose UC IDs are present in the original catalog.
# The other nine have blank channel IDs; confirm them by matching at least
# three old video IDs on their public /videos tabs before importing anything.
CHANNELS = [
    ("Peekaboo Kidz / Dr. Binocs", "channel/UCxlJ45KjG4XVcQ_hd8j227A"),
    ("ChessKid", "channel/UCj_-bWUM8fK-PEQCNFwWq8w"),
    ("Numberblocks", "channel/UCPlwvN0w4qFSP1FllALB92w"),
    ("Alphablocks", "channel/UC_qs3c0ehDvZkbiEbOj6Drg"),
    ("Colourblocks", "channel/UCQkuKPaVlYK7QCIVTb0lV2Q"),
    ("Khan Academy Kids", "channel/UC2ri4rEb8abnNwXvTjg5ARw"),
    ("Mojo Swoptops", "channel/UCFI-ZMZvsgmrymuQRzmBPTg"),
    ("Learn Lithuanian", "channel/UCIxvRaulNcRhT4ZNtqJNMpw"),
    ("LRT Vaikai", "channel/UCAP1c-KiFvR77PAN42PTyLw"),
    ("AsapSCIENCE", "@AsapSCIENCE"),
    ("Crash Course Kids", "@crashcoursekids"),
    ("SciShow Kids", "@SciShowKids"),
    ("MinutePhysics", "@minutephysics"),
    ("TheDadLab", "@TheDadLab"),
    ("FreeSchool", "@FreeSchool"),
    ("Homeschool Pop", "@HomeschoolPop"),
    ("funsciencedemos", "@funsciencedemos"),
    ("TED-Ed", "@TEDEd"),
]
VID = re.compile(r"^[A-Za-z0-9_-]{11}$")
CID = re.compile(r"^UC[A-Za-z0-9_-]{22}$")
CUTOFF = "20260112"

def get_json(url, flat=False):
    command = [sys.executable, "-m", "yt_dlp", "--ignore-config",
               "--skip-download", "--dump-single-json", "--no-progress",
               "--socket-timeout", "30", "--retries", "2",
               "--extractor-retries", "2"]
    if flat:
        command += ["--flat-playlist"]
    else:
        command += ["--no-playlist", "--ignore-no-formats-error"]
    p = subprocess.run(command + [url], capture_output=True, text=True, timeout=900)
    if p.returncode:
        raise RuntimeError(p.stderr.strip()[-1500:] or "yt-dlp failed")
    return json.loads(p.stdout)

def entry_date(item):
    d = item.get("upload_date")
    if isinstance(d, str) and re.fullmatch(r"\d{8}", d):
        return d
    return None

def verify(entry, channel_id, cutoff):
    vid = entry["id"]
    detail = get_json("https://www.youtube.com/watch?v=" + vid)
    if detail.get("id") != vid:
        raise RuntimeError("video ID mismatch: " + vid)
    actual = detail.get("channel_id")
    if not CID.fullmatch(actual or ""):
        raise RuntimeError("missing canonical video channel ID: " + vid)
    if actual != channel_id:
        return {"rejected": vid, "reason": "different video owner", "actual_channel": actual}
    date = entry_date(detail)
    if date is None:
        raise RuntimeError("missing upload date: " + vid)
    if date < cutoff:
        return None
    if detail.get("live_status") in ("is_live", "is_upcoming", "was_live", "post_live") or detail.get("was_live") or detail.get("is_live"):
        return None
    if detail.get("live_status") not in (None, "not_live"):
        raise RuntimeError("unknown live status: " + vid)
    if detail.get("availability") in ("private", "premium_only", "subscriber_only", "needs_auth", "unlisted"):
        return None
    if detail.get("playable_in_embed") is False:
        return None
    if not detail.get("duration") or not detail.get("title"):
        raise RuntimeError("missing playback metadata: " + vid)
    # Shorts are excluded by the official channel /videos tab, not by length.
    return {"video_id": vid, "title": detail["title"],
            "thumb": "https://i.ytimg.com/vi/" + vid + "/hqdefault.jpg",
            "channel_id": channel_id}

def scan(name, locator, original, already):
    url = "https://www.youtube.com/" + locator + "/videos"
    info = get_json(url, flat=True)
    entries = info.get("entries")
    if not isinstance(entries, list) or not entries:
        raise RuntimeError("missing upload list")
    entries = [v for v in entries if isinstance(v, dict) and VID.fullmatch(v.get("id") or "")]
    channel_id = info.get("channel_id") or info.get("uploader_id") or info.get("id")
    if not CID.fullmatch(channel_id or ""):
        raise RuntimeError("no canonical channel ID")
    if locator.startswith("channel/"):
        if channel_id != locator.split("/")[1]:
            raise RuntimeError("channel identity mismatch")
        old = {v["video_id"] for v in original if v.get("channel_id") == channel_id}
    else:
        old = {v["video_id"] for v in original if not v.get("channel_id")}
    ids = {v["id"] for v in entries}
    if len(ids & old) < 3:
        raise RuntimeError("could not establish that this is the previously approved channel")
    cutoff = CUTOFF
    # Full /videos tab, no arbitrary cap. Find all IDs missing from both files.
    candidates = []
    used = set(already)
    for e in entries:
        vid = e["id"]
        if vid in used:
            continue
        used.add(vid)
        if e.get("live_status") in ("is_live", "is_upcoming", "was_live", "post_live"):
            continue
        if entry_date(e) and entry_date(e) < cutoff:
            continue
        candidates.append(e)
    print(f"{name}: {len(entries)} listed, {len(candidates)} candidates", flush=True)
    result = []
    errors = []
    rejected = []
    # Sequential within each channel.
    for e in candidates:
        try:
            row = verify(e, channel_id, cutoff)
            if row and "rejected" in row:
                rejected.append(row)
            elif row:
                result.append(row)
        except Exception as exc:
            errors.append(f"{e['id']}: {exc}")
            # Keep verified rows even if an individual lookup fails.
            # Stop this channel after repeated errors to avoid hammering a blocked source.
            if len(errors) >= 3:
                errors.append("channel scan stopped after repeated metadata errors")
                break
        time.sleep(0.6)
    return channel_id, result, rejected, errors

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="write only after every channel passes")
    args = parser.parse_args()
    original = json.loads(ORIGINAL.read_text())
    additions = json.loads(ADDITIONS.read_text())
    all_ids = {v["video_id"] for v in original + additions}
    if len(all_ids) != len(original) + len(additions):
        raise RuntimeError("existing duplicate IDs")
    report = {"before": len(all_ids), "cutoff": CUTOFF, "channels": [], "errors": []}
    new = []
    # Independent channel scans, with modest concurrency and no bypass of access controls.
    existing_ids = set(all_ids)
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        futures = {pool.submit(scan, name, locator, original, existing_ids): name
                   for name, locator in CHANNELS}
        for future in concurrent.futures.as_completed(futures):
            name = futures[future]
            try:
                cid, rows, rejected, errors = future.result()
                added = 0
                for row in rows:
                    if row["video_id"] not in all_ids:
                        new.append(row)
                        all_ids.add(row["video_id"])
                        added += 1
                report["channels"].append({"name": name, "channel_id": cid,
                    "added": added, "rejected_owner_mismatch": rejected,
                    "metadata_errors": errors})
                if errors:
                    report["errors"].append({"name": name, "error": "; ".join(errors)})
            except Exception as exc:
                report["errors"].append({"name": name, "error": str(exc)})
                print(f"{name}: FAILED: {exc}", file=sys.stderr, flush=True)
    new.sort(key=lambda v: (v["channel_id"], v["video_id"]))
    report["verified_new"] = len(new)
    report["after_if_applied"] = len(all_ids)
    report["applied"] = bool(args.apply and new)
    report["complete"] = not report["errors"]
    print(json.dumps(report, indent=2, ensure_ascii=False), flush=True)
    (BASE / "catalog_refresh_report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False)+"\n")
    if args.apply and new:
        ADDITIONS.write_text(json.dumps(additions+new, indent=2, ensure_ascii=False)+"\n")
    return 0

if __name__ == "__main__":
    sys.exit(main())
