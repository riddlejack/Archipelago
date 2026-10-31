#!/usr/bin/env python3
"""Stage a trip's Apple Photos items for the triage page, read-only.

Queries the Photos library with osxphotos (from the archive's venv) for a date window, then copies
each selected item into tools/triage/cache/sources/<trip>-photos/ (gitignored): the local original
when Photos has it, otherwise Photos' largest local preview (derivative). Nothing in Photos is
changed and nothing is downloaded from iCloud. A manifest.json beside the copies carries the
capture time, camera, size and GPS that derivatives lack, plus a hint for the card.

Usage: stage_photos.py --trip australia --from 2026-03-15 --to 2026-03-22 --tz 39600
Selection (Australia): Jack's own iPhone photos taken at the trip's UTC offset; photos other people
shared into the trip's shared album (marked as such, owner names are not recorded); camera photos
that exist in Photos but nowhere else on disk (matched by capture time and pixel size against
--known, a list of capture-time|w|h keys). Screenshots, videos and images with no camera EXIF
(downloads, third-party pictures) are skipped.
"""
import argparse, json, os, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
OSXPHOTOS = os.path.expanduser('~/Pictures/Photography Travel Archive/tools/venv/bin/osxphotos')
OWN_PHONES = {'iPhone 16 Pro Max'}  # Jack's phone in 2026 (Photos imported_by Camera)

def local_dt(p):
    d = (p.get('exif_info') or {}).get('date') or p['date']
    return d[:19].replace('-', ':', 2).replace('T', ' ')

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--trip', required=True)
    ap.add_argument('--from', dest='frm', required=True)
    ap.add_argument('--to', required=True)
    ap.add_argument('--tz', type=int, required=True, help='UTC offset in seconds of the trip (39600 = UTC+11)')
    ap.add_argument('--album', default=None, help='shared/own album that marks trip photos')
    ap.add_argument('--known', default=None, help='file of "YYYY:MM:DD HH:MM:SS|w|h" keys already on disk')
    a = ap.parse_args()
    out = os.path.join(HERE, 'cache', 'sources', f'{a.trip}-photos')
    os.makedirs(out, exist_ok=True)
    r = subprocess.run([OSXPHOTOS, 'query', '--from-date', a.frm, '--to-date', a.to, '--json'], capture_output=True, text=True, timeout=600)
    items = json.loads(r.stdout or '[]')
    known = set(open(a.known).read().split('\n')) if a.known else set()
    manifest, skipped = {}, []
    for p in items:
        ex = p.get('exif_info') or {}
        model = ex.get('camera_model') or ''
        make = ex.get('camera_make') or ''
        tz = ex.get('tzoffset')
        albums = p.get('albums') or []
        if p.get('screenshot') or p.get('ismovie') or not model:
            continue
        dt = local_dt(p)
        w, h = p.get('original_width'), p.get('original_height')
        shared = bool(p.get('shared') or p.get('syndicated') or p.get('owner'))
        if make == 'Apple':
            in_trip = tz == a.tz or (a.album and a.album in albums)
            if not in_trip:
                continue
            if model in OWN_PHONES and not shared:
                cls, hint = 'phone', "Jack's iPhone"
            else:
                cls, hint = 'other', f'shared album photo from a companion’s {model} (not Jack’s camera)'
        else:  # camera files that reached Photos: keep only those not on disk elsewhere
            if f'{dt}|{w}|{h}' in known or (shared and model.startswith('NIKON')):
                skipped.append(p['original_filename']); continue
            cls, hint = None, 'in Apple Photos only (no copy elsewhere on disk)'
        src = p.get('path')
        derivative = False
        if not src or not os.path.exists(src):
            ders = [d for d in (p.get('path_derivatives') or []) if os.path.exists(d)]
            if not ders:
                skipped.append(p['original_filename'] + ' (no local file)'); continue
            src = max(ders, key=os.path.getsize); derivative = True
        stem = os.path.splitext(p['original_filename'])[0]
        name = f"{stem}__{p['uuid'][:8]}{os.path.splitext(src)[1].lower()}"
        dst = os.path.join(out, name)
        if not os.path.exists(dst):
            shutil.copy2(src, dst)
        if derivative:
            hint += f'; Photos preview only ({os.path.getsize(dst)//1000} KB), the original is in iCloud'
        t = ex.get('shutter_speed')
        manifest[name] = {'dt': dt, 'make': make, 'model': model, 'w': w, 'h': h,
                          'gps': [p.get('latitude'), p.get('longitude')] if p.get('latitude') is not None else None,
                          'exposure': {'t': t, 'f': ex.get('aperture'), 'iso': ex.get('iso'), 'mm': ex.get('focal_length')},
                          'class': cls, 'hint': hint, 'photos_uuid': p['uuid'], 'derivative': derivative,
                          'original_filename': p['original_filename']}
    json.dump(manifest, open(os.path.join(out, 'manifest.json'), 'w'), indent=1)
    print(f'staged {len(manifest)} items in {out}; skipped {len(skipped)} camera files already on disk or without a local file')
    for s in skipped: print('  skipped', s)

if __name__ == '__main__':
    main()
