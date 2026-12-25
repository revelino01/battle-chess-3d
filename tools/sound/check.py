"""Measure peak level, loudness, end silence, clicks, and music loop seam.

Reads the final encoded MP3 files in public/sounds/ and public/music/ambient.mp3
and verifies size budgets, clipping safety, balanced loudness, clean ends, and
seamless loop continuity (both at shift=0 and simulating an unstripped LAME
encoder delay of +576 samples).

Usage:
    python tools/sound/check.py
"""

from __future__ import annotations

import pathlib
import sys

import numpy as np
import soundfile as sf

from common import (
    MUSIC_DIR,
    SOUNDS_DIR,
    active_rms_db,
    peak_db,
)

SFX_BUDGET_BYTES = 900 * 1024
MUSIC_BUDGET_BYTES = int(1.5 * 1024 * 1024)
MUSIC_LOOP_START = 0.36
MUSIC_LOOP_END = 115.56


def measure_sfx(path: pathlib.Path) -> dict:
    data, sr = sf.read(path, dtype='float64')
    channels = 1 if data.ndim == 1 else data.shape[1]
    mono = data if data.ndim == 1 else np.mean(data, axis=1)
    n = len(mono)
    dur = n / sr
    peak = float(np.max(np.abs(mono))) if n else 0.0
    clips = int(np.sum(np.abs(mono) >= 0.99))
    loud = active_rms_db(mono, sr=sr)
    rms_all = 20.0 * np.log10(max(float(np.sqrt(np.mean(mono ** 2))), 1e-9))

    # Silence at ends (samples below -48 dBFS = 0.00398)
    thresh = 10.0 ** (-48.0 / 20.0)
    idx = np.where(np.abs(mono) > thresh)[0]
    lead_ms = (idx[0] / sr * 1000.0) if len(idx) else dur * 1000.0
    trail_ms = ((n - 1 - idx[-1]) / sr * 1000.0) if len(idx) else 0.0

    # Click check at exact start / end boundaries
    start_amp = float(np.max(np.abs(mono[:min(8, n)]))) if n else 0.0
    end_amp = float(np.max(np.abs(mono[max(0, n - 8):]))) if n else 0.0

    return {
        'name': path.name,
        'sr': sr,
        'channels': channels,
        'bytes': path.stat().st_size,
        'dur': dur,
        'peak': peak,
        'peak_db': peak_db(mono),
        'clips': clips,
        'loud': loud,
        'rms_db': rms_all,
        'lead_ms': lead_ms,
        'trail_ms': trail_ms,
        'start_amp': start_amp,
        'end_amp': end_amp,
    }


def check_music(path: pathlib.Path) -> tuple[bool, list[str]]:
    issues: list[str] = []
    if not path.exists():
        return False, [f'Missing music file: {path}']

    size = path.stat().st_size
    data, sr = sf.read(path, dtype='float64')
    channels = 1 if data.ndim == 1 else data.shape[1]
    mono = data if data.ndim == 1 else np.mean(data, axis=1)
    dur = len(mono) / sr
    peak = float(np.max(np.abs(mono)))
    clips = int(np.sum(np.abs(mono) >= 0.99))
    loud = active_rms_db(mono, sr=sr, floor_db=-36.0)
    rms_all = 20.0 * np.log10(max(float(np.sqrt(np.mean(mono ** 2))), 1e-9))

    print('\n=== MUSIC CHECK ===')
    print(
        f'{path.name}  sr={sr} Hz  ch={channels}  dur={dur:.3f}s  '
        f'size={size} B ({size/1024:.1f} KB / {size/1024/1024:.2f} MB)  '
        f'peak={peak:.3f} ({peak_db(mono):.2f} dBFS)  clips={clips}  '
        f'loud={loud:.2f} LUFS  rms={rms_all:.2f} dBFS'
    )

    if channels != 1:
        issues.append(f'Music expected mono, got {channels} channels')
    if size >= MUSIC_BUDGET_BYTES:
        issues.append(f'Music exceeds 1.5 MB budget: {size} bytes')
    loop_len = MUSIC_LOOP_END - MUSIC_LOOP_START
    if not (90.0 <= loop_len <= 150.0):
        issues.append(f'Music loop duration {loop_len:.2f}s outside 90..150s')
    if clips > 0 or peak >= 0.98:
        issues.append(f'Music clipping risk: peak={peak:.3f}, clips={clips}')

    # Verify loop seam both normally (shift=0) and simulating unstripped LAME delay (+576 samples)
    i_start = int(round(MUSIC_LOOP_START * sr))
    i_end = int(round(MUSIC_LOOP_END * sr))
    step_p99 = float(np.percentile(np.abs(np.diff(mono[i_start:i_end])), 99.0))
    step_p999 = float(np.percentile(np.abs(np.diff(mono[i_start:i_end])), 99.9))
    print(f'Loop window: [{MUSIC_LOOP_START:.3f}s, {MUSIC_LOOP_END:.3f}s] = {loop_len:.3f}s '
          f'(samples {i_start}..{i_end}), typical diff p99={step_p99:.5f}, p99.9={step_p999:.5f}')

    for label, shift in [('stripped LAME delay (shift=0)', 0), ('unstripped LAME delay (+576)', 576), ('unstripped +1152', 1152)]:
        s_idx = i_start - shift
        e_idx = i_end - shift
        if s_idx < 100 or e_idx + 100 >= len(mono):
            issues.append(f'Music wrap margin too small for {label}')
            continue
        # Compare last sample before loopEnd -> first sample at loopStart
        seam_jump = float(abs(mono[e_idx - 1] - mono[s_idx]))
        # Compare 10 ms RMS before vs after seam
        win = int(0.01 * sr)
        rms_before = float(np.sqrt(np.mean(mono[e_idx - win:e_idx] ** 2)))
        rms_after = float(np.sqrt(np.mean(mono[s_idx:s_idx + win] ** 2)))
        rms_ratio_db = 20.0 * np.log10(max(rms_after, 1e-6) / max(rms_before, 1e-6))
        # Direct waveform correlation between wrapped copy and loopStart region
        w_cmp = int(0.05 * sr)
        a = mono[e_idx:e_idx + w_cmp]
        b = mono[s_idx:s_idx + w_cmp]
        corr = float(np.corrcoef(a, b)[0, 1]) if np.std(a) > 1e-9 and np.std(b) > 1e-9 else 1.0
        print(f'  {label:30s}: seam_jump={seam_jump:.5f}  10ms_rms_diff={rms_ratio_db:+.2f} dB  wrap_corr={corr:.5f}')
        if seam_jump > max(0.05, step_p999 * 3.0):
            issues.append(f'Music seam discontinuity too large ({label}): {seam_jump:.5f}')
        if corr < 0.90:
            issues.append(f'Music wrap correlation low ({label}): {corr:.5f}')

    return len(issues) == 0, issues


def main() -> int:
    issues: list[str] = []
    files = sorted(SOUNDS_DIR.glob('*.mp3'))
    if not files:
        print('No sound files found in public/sounds/', file=sys.stderr)
        return 1

    print('=== SOUND EFFECTS CHECK ===')
    print(f'{"File":14s} {"Dur":>6s} {"Bytes":>7s} {"Peak":>6s} {"PkDB":>7s} {"Loud":>7s} {"Lead":>7s} {"Trail":>7s} {"Start":>6s} {"End":>6s} {"Clip":>4s}')
    rows = []
    total_bytes = 0
    for path in files:
        m = measure_sfx(path)
        rows.append(m)
        total_bytes += m['bytes']
        print(
            f'{m["name"]:14s} {m["dur"]:5.2f}s {m["bytes"]:7d} {m["peak"]:6.3f} '
            f'{m["peak_db"]:6.2f}d {m["loud"]:6.2f}L {m["lead_ms"]:6.1f}m '
            f'{m["trail_ms"]:6.1f}m {m["start_amp"]:6.4f} {m["end_amp"]:6.4f} {m["clips"]:4d}'
        )
        if m['channels'] != 1:
            issues.append(f'{m["name"]}: expected mono, got {m["channels"]} channels')
        if m['clips'] > 0 or m['peak'] >= 0.98:
            issues.append(f'{m["name"]}: clipping risk peak={m["peak"]:.3f} clips={m["clips"]}')
        if m['start_amp'] > 0.05 or m['end_amp'] > 0.05:
            issues.append(f'{m["name"]}: boundary click risk start={m["start_amp"]:.4f} end={m["end_amp"]:.4f}')
        if m['lead_ms'] > 85.0:
            issues.append(f'{m["name"]}: excessive leading silence {m["lead_ms"]:.1f} ms')

    louds = [r['loud'] for r in rows]
    spread = max(louds) - min(louds)
    print(f'\nSFX totals: {len(rows)} files, {total_bytes} bytes ({total_bytes/1024:.1f} KB / {SFX_BUDGET_BYTES/1024:.0f} KB budget)')
    print(f'SFX loudness range: {min(louds):.2f} .. {max(louds):.2f} LUFS-approx (spread {spread:.2f} dB)')
    print(f'SFX max peak: {max(r["peak"] for r in rows):.3f} ({max(r["peak_db"] for r in rows):.2f} dBFS), total clips: {sum(r["clips"] for r in rows)}')

    if total_bytes >= SFX_BUDGET_BYTES:
        issues.append(f'SFX total exceeds 900 KB budget: {total_bytes} bytes')
    if spread > 9.0:
        issues.append(f'SFX loudness spread too wide: {spread:.2f} dB')

    music_ok, music_issues = check_music(MUSIC_DIR / 'ambient.mp3')
    issues.extend(music_issues)

    if issues:
        print('\nFAILED CHECKS:')
        for issue in issues:
            print(f'  - {issue}')
        return 1

    print('\nALL AUDIO CHECKS PASSED')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
