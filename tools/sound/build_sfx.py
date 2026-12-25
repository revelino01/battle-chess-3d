"""Build all Battle Chess 3D sound effects into public/sounds/*.mp3.

Combines CC0 Kenney recordings stored in tools/sound/sources/ with original
physical/modal synthesis (numpy + scipy). Every output is mono 44.1 kHz MP3,
balanced in loudness, free of clicks/clipping, and kept well under 900 KB total.

Usage:
    python tools/sound/build_sfx.py
"""

from __future__ import annotations

import numpy as np

from common import (
    SFX_RATE as SR,
    SOUNDS_DIR,
    active_rms_db,
    bandpass,
    fade_ends,
    fit_length,
    highpass,
    load_source,
    lowpass,
    modal_bank,
    normalize_loudness,
    peak_db,
    place,
    resample_pitch,
    room_tail,
    sine_sweep,
    soft_limit,
    swept_bandpass,
    trim_silence,
    write_mp3,
)

# ---------------------------------------------------------------------------
# Existing core + fight sounds (upgraded for armoured fantasy fighters)
# ---------------------------------------------------------------------------

def make_step(variant: int) -> np.ndarray:
    """Armoured greave + hard stone footfall (~0.24-0.30 s)."""
    rng = np.random.default_rng(100 + variant * 17)
    length = 0.25 + (variant % 3) * 0.018
    t = np.arange(int(length * SR)) / SR
    out = np.zeros_like(t)

    # Recorded Kenney footstep impulse, reshaped from wood toward hard stone
    src_name = f'step-{(variant % 3) + 1}'
    src = trim_silence(load_source(src_name), -46.0, 0.5, 10.0)
    src = resample_pitch(src, [0.92, 1.04, 1.13, 0.85][variant])
    src_stone = highpass(src, 180.0) * 0.65 + bandpass(src, 700.0, 3200.0) * 0.75
    place(out, src_stone, 0.0, 0.72)

    # Heavy heel-on-stone thud
    f0 = [112.0, 126.0, 98.0, 106.0][variant]
    thud = sine_sweep(f0 * np.exp(-t * 18.0) + 46.0) * np.exp(-t * 32.0) * 0.95
    out += thud

    # Sharp sole/stone grit crunch
    grit = bandpass(rng.normal(size=len(t)), 900.0, 5200.0) * np.exp(-t * 58.0) * 0.42
    out += grit

    # Subtle steel sabaton / chainmail jingle slightly after heel strike
    clink_t = 0.014 + variant * 0.004
    base_m = 2150.0 + variant * 240.0
    modes = [
        (base_m, 0.24, 52.0),
        (base_m * 1.47, 0.17, 68.0),
        (base_m * 2.13, 0.11, 88.0),
        (base_m * 2.86, 0.07, 110.0),
    ]
    clink = modal_bank(0.11, modes, rng=rng)
    clink_noise = highpass(rng.normal(size=len(clink)), 3600.0) * np.exp(-np.arange(len(clink)) / SR * 120.0) * 0.14
    place(out, clink + clink_noise, clink_t, 0.42 + (variant % 2) * 0.14)

    # Faint second leather/greave creak
    greave = modal_bank(0.08, [(base_m * 0.78, 0.10, 70.0), (base_m * 1.29, 0.07, 90.0)], rng=rng)
    place(out, greave, 0.055 + variant * 0.008, 0.24)

    out = room_tail(out, wet=0.16, duration=0.20, damp_hz=2600.0, seed=130 + variant, extend=True)
    out = trim_silence(out, -50.0, 0.8, 18.0)
    out = fade_ends(out, 1.5, 28.0)
    return normalize_loudness(out, target_lufs=-18.0, max_peak=0.80)


def make_swing(variant: int) -> np.ndarray:
    """Air whoosh of a blade / arm sweep (~0.32-0.42 s)."""
    rng = np.random.default_rng(200 + variant * 19)
    durations = [0.34, 0.38, 0.32, 0.42]
    dur = durations[variant]
    t = np.arange(int(dur * SR)) / SR
    k = t / t[-1]

    # Asymmetric acceleration envelope (fast peak around 38-48%, clean tail)
    peak_pos = [0.40, 0.46, 0.36, 0.44][variant]
    env = np.where(
        k < peak_pos,
        (k / peak_pos) ** 2.2,
        np.exp(-((k - peak_pos) / (1.0 - peak_pos)) * 3.8),
    )
    env = np.clip(env, 0.0, 1.0)

    # Swept Doppler air rush
    lo_c = [220, 480, 180] if variant % 2 == 0 else [180, 390, 150]
    hi_c = [900, 2900, 720] if variant != 2 else [1100, 3400, 820]
    pitch_scale = [1.0, 0.88, 1.18, 0.80][variant]
    air = swept_bandpass(
        rng.normal(size=len(t)),
        [v * pitch_scale for v in lo_c],
        [v * pitch_scale for v in hi_c],
    ) * env * 1.45

    # Low chest/arm movement body air
    low_rush = swept_bandpass(
        rng.normal(size=len(t)),
        [95, 190, 85],
        [280, 580, 210],
    ) * env * 0.72

    # Thin steel-edge whistle riding the peak
    f_wh = (680.0 + 720.0 * np.sin(np.pi * np.clip(k ** 0.9, 0.0, 1.0))) * pitch_scale
    whistle = bandpass(
        rng.normal(size=len(t)),
        float(np.mean(f_wh)) * 0.78,
        float(np.mean(f_wh)) * 1.32,
    ) * (env ** 1.4) * 0.42 + sine_sweep(f_wh) * (env ** 2.2) * 0.06

    out = air + low_rush + whistle

    # Subtle cloth/leather layer from Kenney RPG Audio
    cloth = trim_silence(load_source('swing'), -45.0, 2.0, 15.0)
    cloth = resample_pitch(cloth, [1.05, 0.92, 1.16, 0.84][variant])
    cloth = bandpass(cloth, 300.0, 4200.0)
    place(out, cloth, 0.02, 0.34)

    out = room_tail(out, wet=0.08, duration=0.12, damp_hz=3200.0, seed=240 + variant, extend=False)
    out = fade_ends(out, 12.0, 35.0)
    return normalize_loudness(out, target_lufs=-18.0, max_peak=0.76)


def make_clash(variant: int) -> np.ndarray:
    """Real steel-on-steel blade/shield clash (~0.45-0.62 s)."""
    rng = np.random.default_rng(300 + variant * 23)
    durs = [0.46, 0.54, 0.62, 0.50]
    dur = durs[variant]
    t = np.arange(int(dur * SR)) / SR
    out = np.zeros_like(t)

    # Layer recorded Kenney metal/plate impact
    src_map = ['clash-1', 'clash-2', 'clash-3', 'clash-1']
    rate_map = [1.0, 0.94, 0.98, 0.82]
    src = trim_silence(load_source(src_map[variant]), -48.0, 0.2, 15.0)
    src = resample_pitch(src, rate_map[variant])
    place(out, highpass(src, 220.0), 0.0, 0.85)
    # Cross-layer a second faint plate/ring for weight on variants 2 and 3
    if variant in (1, 2, 3):
        alt = trim_silence(load_source('clash-3' if variant != 2 else 'clash-2'), -48.0, 0.2, 15.0)
        place(out, bandpass(resample_pitch(alt, 1.12 if variant == 1 else 0.86), 500.0, 5200.0), 0.004, 0.42)

    # Rich inharmonic forged steel modal stack (sword / shield rim)
    root = [620.0, 510.0, 395.0, 720.0][variant]
    ratios = [1.0, 1.59, 2.13, 2.71, 3.18, 3.92, 4.41, 5.19, 6.08, 7.12, 8.35, 9.81, 11.4]
    modes = []
    for idx, r in enumerate(ratios):
        jitter = float(rng.uniform(0.97, 1.03))
        freq = root * r * jitter
        amp = (0.48 / (1.0 + idx * 0.45)) * float(rng.uniform(0.7, 1.25))
        # Low-mid steel rings longer; upper partials shimmer away quickly
        decay = 7.5 + idx * 3.8 + float(rng.uniform(-1.0, 2.2))
        modes.append((freq, amp, max(4.5, decay)))
    steel = modal_bank(dur, modes, rng=rng)
    # Slight metallic nonlinear bite at the instant of contact
    out += np.tanh(steel * 1.4) * 0.56

    # Sharp spark/edge contact transient
    transient = highpass(rng.normal(size=len(t)), 1800.0) * np.exp(-t * 145.0) * 1.25
    out += transient

    # Short blade scrape / slide-off
    scrape_len = int(0.095 * SR)
    st = np.arange(scrape_len) / SR
    scrape = swept_bandpass(
        rng.normal(size=scrape_len),
        [1400, 2600, 1100],
        [4500, 6800, 3200],
    ) * np.exp(-st * 26.0) * (1.0 - np.exp(-st * 180.0)) * 0.45
    place(out, scrape, 0.008, 0.65)

    # Solid shield/hilt low-mid body weight
    body = sine_sweep((165.0 - variant * 12.0) * np.exp(-t * 22.0) + 65.0) * np.exp(-t * 28.0) * (0.42 if variant != 2 else 0.68)
    out += body

    out = soft_limit(out, drive=1.45, knee=0.88)
    out = room_tail(out, wet=0.16, duration=0.22, damp_hz=4200.0, seed=340 + variant, extend=False)
    # Tiny lead pad prevents MP3 pre-ringing from creating a start-sample jump
    out = np.concatenate([np.zeros(int(0.003 * SR), dtype=np.float64), fade_ends(out, 3.0, 48.0)])
    return normalize_loudness(out, target_lufs=-16.4, max_peak=0.58)


def make_hit(variant: int) -> np.ndarray:
    """Weighted blade landing on armour/body (~0.34-0.44 s)."""
    rng = np.random.default_rng(400 + variant * 29)
    durs = [0.36, 0.34, 0.42, 0.38]
    dur = durs[variant]
    t = np.arange(int(dur * SR)) / SR
    out = np.zeros_like(t)

    # Recorded Kenney body impact punch
    src = trim_silence(load_source(f'hit-{(variant % 3) + 1}'), -48.0, 0.4, 15.0)
    src = resample_pitch(src, [0.96, 1.05, 0.88, 0.80][variant])
    place(out, src, 0.0, 0.88)

    # Heavy low-mid weight thump
    base_f = [96.0, 108.0, 82.0, 88.0][variant]
    body = sine_sweep(base_f * np.exp(-t * 17.0) + 38.0) * np.exp(-t * 15.5) * 1.15
    sub = sine_sweep(55.0 * np.exp(-t * 10.0) + 34.0) * np.exp(-t * 11.0) * 0.55
    out += body + sub

    # Blade cut / armour bite
    bite = bandpass(rng.normal(size=len(t)), 1100.0, 5800.0) * np.exp(-t * 70.0) * 0.85
    crunch = bandpass(rng.normal(size=len(t)), 280.0, 1900.0) * np.exp(-t * 28.0) * 0.65
    out += bite + crunch

    # Brief steel plate ring from piercing/striking armour
    r0 = 480.0 + variant * 95.0
    plate = modal_bank(
        0.18,
        [(r0, 0.22, 22.0), (r0 * 1.63, 0.16, 30.0), (r0 * 2.41, 0.11, 42.0), (r0 * 3.35, 0.08, 55.0)],
        rng=rng,
    )
    place(out, plate, 0.002, 0.34)

    out = soft_limit(out, drive=1.35, knee=0.90)
    out = room_tail(out, wet=0.14, duration=0.16, damp_hz=2800.0, seed=440 + variant, extend=False)
    out = fade_ends(out, 1.2, 36.0)
    return normalize_loudness(out, target_lufs=-15.2, max_peak=0.83)


def make_heavy(variant: int) -> np.ndarray:
    """Heavy hammer / axe smash with iron weight and crunch (~0.62-0.78 s)."""
    rng = np.random.default_rng(500 + variant * 31)
    durs = [0.64, 0.70, 0.62, 0.76]
    dur = durs[variant]
    t = np.arange(int(dur * SR)) / SR
    out = np.zeros_like(t)

    # Recorded Kenney heavy punch pitched down for mass
    src = trim_silence(load_source('heavy'), -48.0, 0.4, 20.0)
    src = resample_pitch(src, [0.92, 0.80, 1.04, 0.74][variant])
    place(out, src, 0.0, 0.92)

    # Deep chest-rattling sub impact
    f0 = [115.0, 98.0, 125.0, 88.0][variant]
    sub = sine_sweep(f0 * np.exp(-t * 14.0) + 32.0) * np.exp(-t * 7.8) * 1.35
    punch = sine_sweep(170.0 * np.exp(-t * 24.0) + 52.0) * np.exp(-t * 14.0) * 0.75
    out += sub + punch

    # Dense crack + shattering crunch
    crack = bandpass(rng.normal(size=len(t)), 600.0, 6200.0) * np.exp(-t * 48.0) * 1.1
    crunch = swept_bandpass(rng.normal(size=len(t)), [90, 60], [1800, 420]) * np.exp(-t * 9.5) * 0.95
    out += crack + crunch

    # Low forged-iron clang undertone
    iron_root = [215.0, 185.0, 248.0, 168.0][variant]
    iron = modal_bank(
        dur * 0.85,
        [
            (iron_root, 0.30, 8.0),
            (iron_root * 1.54, 0.22, 11.5),
            (iron_root * 2.19, 0.16, 15.0),
            (iron_root * 2.91, 0.12, 22.0),
            (iron_root * 3.84, 0.08, 30.0),
        ],
        rng=rng,
    )
    place(out, iron, 0.0, 0.48)

    # Scattering grit / tiny rock chips
    for when in np.sort(rng.uniform(0.06, 0.38, 12)):
        n = int(0.03 * SR)
        st = np.arange(n) / SR
        chip = (
            np.sin(2.0 * np.pi * rng.uniform(350, 1800) * st) * np.exp(-st * 150.0) * 0.35
            + rng.normal(size=n) * np.exp(-st * 220.0) * 0.25
        )
        place(out, chip, float(when), float(rng.uniform(0.08, 0.20)))

    out = soft_limit(out, drive=1.50, knee=0.88)
    out = room_tail(out, wet=0.22, duration=0.26, damp_hz=2400.0, seed=540 + variant, extend=False)
    out = fade_ends(out, 1.2, 65.0)
    return normalize_loudness(out, target_lufs=-14.8, max_peak=0.84)


def make_fall() -> np.ndarray:
    """Armoured body crashing down onto stone (~0.74 s)."""
    rng = np.random.default_rng(601)
    dur = 0.74
    t = np.arange(int(dur * SR)) / SR
    out = np.zeros_like(t)

    src = trim_silence(load_source('fall'), -48.0, 0.4, 20.0)
    place(out, resample_pitch(src, 0.88), 0.0, 0.90)

    # Primary heavy drop onto stone
    thump1 = sine_sweep(98.0 * np.exp(-t * 16.0) + 34.0) * np.exp(-t * 10.5) * 1.25
    grit1 = bandpass(rng.normal(size=len(t)), 140.0, 2200.0) * np.exp(-t * 18.0) * 0.72
    out += thump1 + grit1

    # Secondary smaller limb/shoulder bounce at +0.21 s
    bounce_t = 0.21
    bt = np.arange(int(0.28 * SR)) / SR
    thump2 = sine_sweep(82.0 * np.exp(-bt * 20.0) + 38.0) * np.exp(-bt * 16.0) * 0.58
    grit2 = bandpass(rng.normal(size=len(bt)), 300.0, 2600.0) * np.exp(-bt * 28.0) * 0.34
    place(out, thump2 + grit2, bounce_t, 1.0)

    # Cascading armour plate & chainmail clatter
    clatter_times = [0.02, 0.06, 0.11, 0.19, 0.24, 0.31, 0.40, 0.49]
    for idx, ct in enumerate(clatter_times):
        f = float(rng.uniform(420.0, 1450.0)) * (1.0 + idx * 0.09)
        cl = modal_bank(
            0.16,
            [(f, 0.26, 26.0), (f * 1.51, 0.18, 34.0), (f * 2.27, 0.12, 48.0), (f * 3.12, 0.07, 65.0)],
            rng=rng,
        )
        amp = 0.36 * np.exp(-ct * 2.4)
        place(out, cl, ct, amp)

    out = soft_limit(out, drive=1.18, knee=0.92)
    out = room_tail(out, wet=0.22, duration=0.25, damp_hz=2600.0, seed=620, extend=False)
    out = fade_ends(out, 1.5, 80.0)
    return normalize_loudness(out, target_lufs=-15.5, max_peak=0.82)


def make_magic() -> np.ndarray:
    """Arcane rune cast: airy swell + crystalline fifth chimes (~0.76 s)."""
    rng = np.random.default_rng(701)
    dur = 0.76
    t = np.arange(int(dur * SR)) / SR
    k = t / t[-1]
    out = np.zeros_like(t)

    src = trim_silence(load_source('magic'), -48.0, 2.0, 15.0)
    place(out, bandpass(src, 220.0, 5500.0), 0.0, 0.55)

    # Shimmering open-fifth harmonic swell
    env = np.sin(np.pi * np.clip(k ** 0.72, 0.0, 1.0)) ** 1.4
    freqs = [293.66, 440.0, 587.33, 659.25, 880.0]
    for i, f in enumerate(freqs):
        wobble = 1.0 + 0.005 * np.sin(2.0 * np.pi * (2.6 + i * 0.4) * t)
        out += sine_sweep(np.full_like(t, f) * wobble) * env * (0.20 / (1.0 + i * 0.35))

    # Swept ethereal mist
    mist = swept_bandpass(rng.normal(size=len(t)), [420, 1200, 680], [1600, 5200, 2600]) * env * 0.55
    out += mist

    # Three soft rune bell sparkles
    for when, f in [(0.08, 1174.66), (0.20, 1760.0), (0.34, 2349.32)]:
        ch = modal_bank(0.36, [(f, 0.24, 9.0), (f * 2.01, 0.09, 18.0), (f * 2.98, 0.05, 28.0)], rng=rng)
        place(out, ch, when, 0.42)

    out = room_tail(out, wet=0.28, duration=0.28, damp_hz=4800.0, seed=720, extend=False)
    out = fade_ends(out, 18.0, 110.0)
    return normalize_loudness(out, target_lufs=-16.5, max_peak=0.80)


def make_blast() -> np.ndarray:
    """Spell detonation: snap + sub boom + crystalline/ember burst (~0.64 s)."""
    rng = np.random.default_rng(801)
    dur = 0.64
    t = np.arange(int(dur * SR)) / SR
    out = np.zeros_like(t)

    src = trim_silence(load_source('blast'), -48.0, 0.4, 20.0)
    place(out, src, 0.0, 0.80)

    # Concussive boom + crack
    boom = sine_sweep(130.0 * np.exp(-t * 14.0) + 36.0) * np.exp(-t * 7.8) * 1.15
    snap = highpass(rng.normal(size=len(t)), 1400.0) * np.exp(-t * 62.0) * 1.1
    whoosh = swept_bandpass(rng.normal(size=len(t)), [200, 90], [4600, 900]) * np.exp(-t * 6.4) * 1.05
    out += boom + snap + whoosh

    # Sparkling shards/embers
    for when in np.sort(rng.uniform(0.03, 0.44, 18)):
        f = float(rng.uniform(1100.0, 5200.0))
        sp = modal_bank(0.14, [(f, 0.18, 22.0), (f * 1.72, 0.09, 34.0)], rng=rng)
        place(out, sp, float(when), 0.25 * np.exp(-when * 2.2))

    out = soft_limit(out, drive=1.22, knee=0.90)
    out = room_tail(out, wet=0.22, duration=0.24, damp_hz=4000.0, seed=820, extend=False)
    out = fade_ends(out, 2.5, 85.0)
    return normalize_loudness(out, target_lufs=-15.2, max_peak=0.72)


def make_rumble() -> np.ndarray:
    """Bishop's meteor rising descent roar (~2.30 s, upgraded from meteor.py)."""
    rng = np.random.default_rng(11)
    t = np.arange(int(2.3 * SR)) / SR
    k = t / t[-1]
    rise = 0.07 + 0.93 * k ** 2.1
    shiver = 1.0 + 0.34 * np.sin(2.0 * np.pi * np.cumsum(8.0 + 16.0 * k) / SR)
    low = swept_bandpass(rng.normal(size=len(t)), [28, 42], [115, 190, 460]) * 2.45 * shiver
    air = swept_bandpass(rng.normal(size=len(t)), [220, 520, 960], [540, 1700, 4600]) * (0.10 + 0.92 * k ** 2.8)
    f_d = 36.0 + 48.0 * k ** 1.55
    deep = sine_sweep(f_d) * 0.62 + sine_sweep(f_d * 1.503) * 0.25 + sine_sweep(f_d * 0.5) * 0.20
    out = (low + air + deep) * rise
    out = soft_limit(out, drive=1.12, knee=0.94)
    out = fade_ends(out, 90.0, 110.0)
    return normalize_loudness(out, target_lufs=-16.0, max_peak=0.82)


def make_impact() -> np.ndarray:
    """Bishop's meteor colossal landing (~1.72 s, upgraded from meteor.py)."""
    rng = np.random.default_rng(23)
    t = np.arange(int(1.72 * SR)) / SR
    body = sine_sweep(30.0 + 102.0 * np.exp(-t * 15.0)) * np.exp(-t * 4.0) * 1.38
    second = sine_sweep(50.0 + 68.0 * np.exp(-t * 21.0)) * np.exp(-t * 7.0) * 0.68
    crack = bandpass(rng.normal(size=len(t)), 280.0, 6800.0) * np.exp(-t * 32.0) * 1.75
    roll = swept_bandpass(rng.normal(size=len(t)), [42, 34], [1100, 420, 190]) * np.exp(-t * 3.1) * 1.95
    stones = np.zeros_like(t)
    for when in np.sort(rng.uniform(0.08, 1.30, 38)):
        n = int(0.04 * SR)
        s = np.arange(n) / SR
        part = (
            np.sin(2.0 * np.pi * rng.uniform(240, 1650) * s) * np.exp(-s * 145.0) * rng.normal(1.0, 0.25)
            + rng.normal(size=n) * np.exp(-s * 240.0) * 0.55
        )
        place(stones, part, float(when), float(0.24 * np.exp(-when * 1.5)))
    out = soft_limit(body + second + crack + roll + stones, drive=1.28, knee=0.90)
    out = room_tail(out, wet=0.22, duration=0.32, damp_hz=2600.0, seed=920, extend=False)
    out = fade_ends(out, 2.5, 220.0)
    return normalize_loudness(out, target_lufs=-14.5, max_peak=0.76)


def make_move() -> np.ndarray:
    """Weighted stone piece placed softly on the board (~0.19 s)."""
    rng = np.random.default_rng(1001)
    dur = 0.19
    t = np.arange(int(dur * SR)) / SR
    out = np.zeros_like(t)

    src = trim_silence(load_source('move'), -48.0, 0.4, 10.0)
    place(out, resample_pitch(src, 0.88), 0.0, 0.82)

    thock = sine_sweep(168.0 * np.exp(-t * 28.0) + 92.0) * np.exp(-t * 36.0) * 0.65
    click = bandpass(rng.normal(size=len(t)), 1200.0, 4200.0) * np.exp(-t * 140.0) * 0.28
    out += thock + click
    out = fade_ends(out, 1.0, 24.0)
    return normalize_loudness(out, target_lufs=-18.5, max_peak=0.76)


def make_select() -> np.ndarray:
    """Crisp understated piece selection tick (~0.08 s)."""
    dur = 0.08
    t = np.arange(int(dur * SR)) / SR
    out = np.zeros_like(t)

    src = trim_silence(load_source('select'), -48.0, 0.2, 8.0)
    place(out, src, 0.0, 0.72)

    ping = modal_bank(0.075, [(1046.5, 0.24, 58.0), (2093.0, 0.09, 85.0)])
    place(out, ping, 0.0, 0.55)
    out = fade_ends(out, 0.8, 16.0)
    return normalize_loudness(out, target_lufs=-19.5, max_peak=0.70)


def make_check() -> np.ndarray:
    """Solemn dark iron/bronze warning bell (~1.12 s)."""
    rng = np.random.default_rng(1101)
    dur = 1.12
    out = np.zeros(int(dur * SR), dtype=np.float64)

    src = trim_silence(load_source('check'), -48.0, 0.4, 20.0)
    place(out, resample_pitch(src, 0.94), 0.0, 0.80)

    # Traditional bronze church/war bell partial structure (D3 base)
    f0 = 146.83
    bell = modal_bank(
        dur,
        [
            (f0 * 0.5, 0.28, 2.2),    # hum
            (f0 * 1.0, 0.46, 3.0),    # prime
            (f0 * 1.189, 0.34, 3.8),  # minor third (tierce)
            (f0 * 1.498, 0.20, 4.8),  # quint
            (f0 * 2.0, 0.26, 5.2),    # nominal
            (f0 * 2.756, 0.12, 8.5),
            (f0 * 4.07, 0.07, 14.0),
        ],
        rng=rng,
    )
    clapper = bandpass(rng.normal(size=int(0.06 * SR)), 700.0, 3800.0) * np.exp(-np.arange(int(0.06 * SR)) / SR * 95.0) * 0.45
    place(out, bell, 0.0, 0.65)
    place(out, clapper, 0.0, 0.55)

    out = room_tail(out, wet=0.25, duration=0.30, damp_hz=3200.0, seed=1120, extend=False)
    out = fade_ends(out, 1.5, 180.0)
    return normalize_loudness(out, target_lufs=-16.0, max_peak=0.80)


def make_end() -> np.ndarray:
    """Solemn game-over dual-bell cadence (~1.42 s)."""
    rng = np.random.default_rng(1201)
    dur = 1.42
    out = np.zeros(int(dur * SR), dtype=np.float64)

    src = trim_silence(load_source('end'), -48.0, 1.0, 20.0)
    place(out, lowpass(resample_pitch(src, 0.78), 3200.0), 0.0, 0.42)

    # First bell (A3) then deeper resolving minor fifth/root (D3 + A2)
    for when, f0, amp in [(0.0, 220.0, 0.52), (0.28, 146.83, 0.72), (0.28, 110.0, 0.36)]:
        bell = modal_bank(
            dur - when,
            [
                (f0 * 0.5, 0.22, 1.8),
                (f0, 0.44, 2.3),
                (f0 * 1.189, 0.26, 3.0),
                (f0 * 1.498, 0.20, 3.6),
                (f0 * 2.0, 0.20, 4.4),
                (f0 * 2.99, 0.08, 9.0),
            ],
            rng=rng,
        )
        place(out, bell, when, amp)

    out = room_tail(out, wet=0.28, duration=0.36, damp_hz=3000.0, seed=1220, extend=False)
    out = fade_ends(out, 4.0, 260.0)
    return normalize_loudness(out, target_lufs=-16.0, max_peak=0.80)


# ---------------------------------------------------------------------------
# New sounds for bows, crossbows, greatswords, ground, lava, and ice
# ---------------------------------------------------------------------------

def make_draw() -> np.ndarray:
    """Longbow drawn slowly to full tension (~1.00 s)."""
    rng = np.random.default_rng(1301)
    dur = 1.00
    t = np.arange(int(dur * SR)) / SR
    k = t / t[-1]
    out = np.zeros_like(t)

    # Slow wooden stave bend creak: irregular stick-slip impulses through wood resonances
    pos = 0.06
    creak_exc = np.zeros_like(t)
    while pos < 0.90:
        # Creak rate quickens subtly then slows/locks under full draw
        step = float(rng.uniform(0.011, 0.028)) * (1.25 - 0.55 * np.sin(np.pi * pos))
        idx = int(pos * SR)
        if 0 <= idx < len(creak_exc):
            amp = (0.35 + 0.65 * (pos ** 0.8)) * float(rng.uniform(0.45, 1.0))
            creak_exc[idx] += amp * (1.0 if rng.random() > 0.25 else -0.7)
        pos += step
    wood = (
        bandpass(creak_exc, 160.0, 420.0) * 5.2
        + bandpass(creak_exc, 420.0, 1150.0) * 4.5
        + bandpass(creak_exc, 1250.0, 2800.0) * 2.1
    )
    wood_env = np.minimum(1.0, k / 0.14) * np.minimum(1.0, (1.0 - k) / 0.14)
    out += wood * wood_env * 0.68

    # Bowstring stretch + leather glove draw friction (smooth rising pitch)
    pull_env = (np.sin(np.pi * np.clip(k, 0.0, 1.0)) ** 0.65) * (0.25 + 0.75 * k)
    string_scrape = swept_bandpass(
        rng.normal(size=len(t)),
        [520, 920, 1550],
        [1500, 2900, 4200],
    ) * pull_env * 0.55
    leather = swept_bandpass(
        rng.normal(size=len(t)),
        [210, 360, 480],
        [680, 1150, 1450],
    ) * pull_env * 0.48
    out += string_scrape + leather

    # Subtle taut string tension hum rising as full draw holds
    tension_f = 95.0 + 95.0 * (k ** 1.35)
    tension = (sine_sweep(tension_f) * 0.16 + sine_sweep(tension_f * 2.02) * 0.07) * (k ** 1.1) * np.minimum(1.0, (1.0 - k) / 0.10)
    out += tension

    out = room_tail(out, wet=0.08, duration=0.14, damp_hz=2600.0, seed=1320, extend=False)
    out = fade_ends(out, 28.0, 65.0)
    return normalize_loudness(out, target_lufs=-17.5, max_peak=0.76)


def make_loose() -> np.ndarray:
    """Bowstring released, one strong shot (short, ~0.32 s)."""
    rng = np.random.default_rng(1401)
    dur = 0.32
    t = np.arange(int(dur * SR)) / SR
    out = np.zeros_like(t)

    # Taut bowstring twang with pitch sag after release tension
    f0 = 138.0 + 46.0 * np.exp(-t * 28.0)
    twang = (
        sine_sweep(f0) * np.exp(-t * 10.5) * 0.78
        + sine_sweep(f0 * 2.01) * np.exp(-t * 15.0) * 0.44
        + sine_sweep(f0 * 3.04) * np.exp(-t * 22.0) * 0.24
        + sine_sweep(f0 * 4.10) * np.exp(-t * 32.0) * 0.12
    )
    out += twang

    # Yew riser / limb snap thump
    thump = sine_sweep(210.0 * np.exp(-t * 34.0) + 64.0) * np.exp(-t * 26.0) * 0.75
    out += thump

    # Sharp air whip as the arrow accelerates out
    whip_env = np.exp(-((t - 0.022) / 0.048) ** 2) * np.where(t < 0.002, t / 0.002, 1.0)
    whip = swept_bandpass(rng.normal(size=len(t)), [1600, 3200, 750], [6500, 8200, 2600]) * whip_env * 1.45
    snap = highpass(rng.normal(size=len(t)), 2200.0) * np.exp(-t * 130.0) * 0.85
    out += whip + snap

    out = soft_limit(out, drive=1.18, knee=0.92)
    out = room_tail(out, wet=0.10, duration=0.12, damp_hz=3600.0, seed=1420, extend=False)
    out = fade_ends(out, 2.2, 42.0)
    return normalize_loudness(out, target_lufs=-15.8, max_peak=0.74)


def make_bolt(variant: int) -> np.ndarray:
    """Quick crossbow shot (~0.12 s), clean and distinct even at 5-7 shots/sec."""
    rng = np.random.default_rng(1500 + variant * 13)
    dur = 0.115 + variant * 0.008
    t = np.arange(int(dur * SR)) / SR
    out = np.zeros_like(t)

    # Crisp mechanical latch / trigger nut click
    latch_f = 1650.0 + variant * 210.0
    latch = modal_bank(0.035, [(latch_f, 0.34, 150.0), (latch_f * 1.85, 0.22, 220.0)], rng=rng)
    click = highpass(rng.normal(size=int(0.018 * SR)), 2600.0) * np.exp(-np.arange(int(0.018 * SR)) / SR * 360.0) * 0.85
    place(out, latch, 0.0, 0.82)
    place(out, click, 0.0, 0.82)

    # Short tight steel-prod snap (mid-focused, zero sub mud so 7/sec stay punchy!)
    f0 = [320.0, 355.0, 290.0][variant] + 110.0 * np.exp(-t * 65.0)
    prod = (
        sine_sweep(f0) * np.exp(-t * 36.0) * 0.65
        + sine_sweep(f0 * 2.15) * np.exp(-t * 52.0) * 0.34
        + sine_sweep(f0 * 3.42) * np.exp(-t * 78.0) * 0.16
    )
    out += prod

    # Narrow crisp bolt zip
    zip_env = np.exp(-((t - 0.018) / 0.024) ** 2)
    air_zip = swept_bandpass(rng.normal(size=len(t)), [1800, 4200, 1200], [6200, 9000, 3400]) * zip_env * 1.15
    out += air_zip

    # Gentle high-pass so rapid bursts don't stack low-end boom
    out = highpass(out, 110.0)
    out = fade_ends(out, 2.2, 18.0)
    return normalize_loudness(out, target_lufs=-16.5, max_peak=0.72)


def make_pierce() -> np.ndarray:
    """Arrow or bolt landing (short, ~0.26 s)."""
    rng = np.random.default_rng(1601)
    dur = 0.26
    t = np.arange(int(dur * SR)) / SR
    out = np.zeros_like(t)

    # Razor-sharp steel tip entry slice
    slice_hi = highpass(rng.normal(size=len(t)), 2400.0) * np.exp(-t * 115.0) * 1.35
    crunch = bandpass(rng.normal(size=len(t)), 550.0, 3200.0) * np.exp(-t * 48.0) * 0.85
    out += slice_hi + crunch

    # Solid thwack / body stop
    thwack = sine_sweep(195.0 * np.exp(-t * 32.0) + 68.0) * np.exp(-t * 28.0) * 1.05
    out += thwack

    # Taut wooden shaft buzz / quiver after stopping dead
    buzz_f = 225.0 + 38.0 * np.sin(2.0 * np.pi * 24.0 * t) * np.exp(-t * 12.0)
    buzz = (sine_sweep(buzz_f) * 0.34 + sine_sweep(buzz_f * 2.75) * 0.14) * np.exp(-t * 17.0)
    out += buzz

    # Slight armour chip ping
    chip = modal_bank(0.11, [(1420.0, 0.16, 48.0), (2390.0, 0.11, 68.0)], rng=rng)
    place(out, chip, 0.0, 0.40)

    out = soft_limit(out, drive=1.18, knee=0.92)
    out = room_tail(out, wet=0.10, duration=0.12, damp_hz=3200.0, seed=1620, extend=False)
    out = fade_ends(out, 2.5, 32.0)
    return normalize_loudness(out, target_lufs=-15.8, max_peak=0.68)


def make_cleave() -> np.ndarray:
    """Greatsword cutting the air, slow and heavy (~0.52 s)."""
    rng = np.random.default_rng(1701)
    dur = 0.52
    t = np.arange(int(dur * SR)) / SR
    k = t / t[-1]

    # Broad heavy momentum envelope peaking around 0.44
    env = np.where(k < 0.44, (k / 0.44) ** 2.0, np.exp(-((k - 0.44) / 0.56) * 3.1))
    env = np.clip(env, 0.0, 1.0)

    # Low powerful air displacement
    sub_wind = swept_bandpass(rng.normal(size=len(t)), [65, 130, 52], [220, 440, 165]) * env * 1.45
    # Wide sweeping mid roar
    mid_wind = swept_bandpass(rng.normal(size=len(t)), [190, 440, 140], [720, 1850, 460]) * env * 1.25
    # Edge air tear
    edge_wind = swept_bandpass(rng.normal(size=len(t)), [850, 1650, 580], [2100, 4400, 1300]) * (env ** 1.35) * 0.58

    # Deep resonant greatsword blade hum
    f_blade = 260.0 + 195.0 * np.sin(np.pi * np.clip(k ** 0.92, 0.0, 1.0))
    hum = (sine_sweep(f_blade) * 0.14 + sine_sweep(f_blade * 1.505) * 0.06) * (env ** 1.8)

    out = sub_wind + mid_wind + edge_wind + hum
    out = soft_limit(out, drive=1.10, knee=0.94)
    out = room_tail(out, wet=0.14, duration=0.18, damp_hz=2600.0, seed=1720, extend=False)
    out = fade_ends(out, 18.0, 55.0)
    return normalize_loudness(out, target_lufs=-16.0, max_peak=0.80)


def make_quake() -> np.ndarray:
    """The ground splits open (~1.50 s)."""
    rng = np.random.default_rng(1801)
    dur = 1.50
    t = np.arange(int(dur * SR)) / SR
    k = t / t[-1]
    out = np.zeros_like(t)

    # Opening fissure swell + long roaring decay
    env = np.minimum(1.0, t / 0.14) * np.exp(-np.maximum(0.0, t - 0.18) * 1.55)
    tremor = 1.0 + 0.30 * np.sin(2.0 * np.pi * np.cumsum(7.0 + 9.0 * (1.0 - k)) / SR)

    # Deep tectonic sub rumble
    sub_n = swept_bandpass(rng.normal(size=len(t)), [24, 30, 22], [90, 135, 72]) * 2.6 * tremor * env
    sub_t = sine_sweep(34.0 + 28.0 * np.exp(-t * 4.5)) * 0.55 * env
    out += sub_n + sub_t

    # Initial crust shear crack around 0.08 s
    crack_env = np.exp(-((t - 0.11) / 0.065) ** 2) + 0.65 * np.exp(-((t - 0.28) / 0.09) ** 2)
    shear = swept_bandpass(rng.normal(size=len(t)), [180, 420, 140], [2600, 3800, 950]) * crack_env * 1.15
    out += shear

    # Grinding stone plates ripping apart
    grind = swept_bandpass(rng.normal(size=len(t)), [75, 110, 60], [520, 760, 260]) * env * 1.15 * (0.7 + 0.3 * np.sin(2.0 * np.pi * 19.0 * t))
    out += grind

    # Tumbling rock chunks & falling gravel along the split
    for when in np.sort(rng.uniform(0.14, 1.32, 34)):
        n = int(rng.uniform(0.025, 0.065) * SR)
        st = np.arange(n) / SR
        stone = (
            np.sin(2.0 * np.pi * rng.uniform(160.0, 920.0) * st) * np.exp(-st * rng.uniform(80, 140)) * 0.45
            + bandpass(rng.normal(size=n), 300.0, 2800.0) * np.exp(-st * 150.0) * 0.55
        )
        place(out, stone, float(when), float(rng.uniform(0.14, 0.36) * np.exp(-when * 0.85)))

    out = soft_limit(out, drive=1.24, knee=0.90)
    out = room_tail(out, wet=0.20, duration=0.28, damp_hz=2000.0, seed=1820, extend=False)
    out = fade_ends(out, 10.0, 175.0)
    return normalize_loudness(out, target_lufs=-14.8, max_peak=0.83)


def make_erupt() -> np.ndarray:
    """Lava bursts from the ground (~1.05 s)."""
    rng = np.random.default_rng(1901)
    dur = 1.05
    t = np.arange(int(dur * SR)) / SR
    out = np.zeros_like(t)

    # Pressurized magma burst boom
    burst_boom = sine_sweep(42.0 + 92.0 * np.exp(-t * 11.0)) * np.exp(-t * 5.2) * 1.35
    burst_pop = bandpass(rng.normal(size=len(t)), 140.0, 2400.0) * np.exp(-t * 22.0) * 1.25
    out += burst_boom + burst_pop

    # Roaring hot jet of flame/steam/ash
    jet_env = np.minimum(1.0, t / 0.04) * np.exp(-np.maximum(0.0, t - 0.12) * 2.55)
    jet = swept_bandpass(rng.normal(size=len(t)), [260, 180, 95], [3800, 2600, 750]) * jet_env * 1.45
    hiss = swept_bandpass(rng.normal(size=len(t)), [1600, 1100], [7200, 3200]) * np.exp(-t * 3.8) * 0.65
    out += jet + hiss

    # Viscous molten lava bubbles / glugs (upward-chirping resonant pops)
    for when in np.sort(rng.uniform(0.08, 0.88, 22)):
        n = int(rng.uniform(0.032, 0.085) * SR)
        st = np.arange(n) / SR
        f_start = float(rng.uniform(95.0, 260.0))
        f_end = f_start * float(rng.uniform(1.8, 2.7))
        f_curve = f_start + (f_end - f_start) * (st / max(st[-1], 1e-6)) ** 0.7
        glug = sine_sweep(f_curve) * np.sin(np.pi * st / max(st[-1], 1e-6)) * np.exp(-st * 18.0)
        splat = bandpass(rng.normal(size=n), 280.0, 1400.0) * np.exp(-st * 65.0) * 0.30
        place(out, glug + splat, float(when), float(rng.uniform(0.20, 0.45) * np.exp(-when * 1.1)))

    out = soft_limit(out, drive=1.26, knee=0.90)
    out = room_tail(out, wet=0.18, duration=0.22, damp_hz=2800.0, seed=1920, extend=False)
    out = fade_ends(out, 2.5, 130.0)
    return normalize_loudness(out, target_lufs=-14.8, max_peak=0.83)


def make_freeze() -> np.ndarray:
    """Ice grows fast into a tall spike (~0.82 s)."""
    rng = np.random.default_rng(2001)
    dur = 0.82
    t = np.arange(int(dur * SR)) / SR
    k = t / t[-1]
    out = np.zeros_like(t)

    # Accelerating icy crystallization crackles rising in pitch
    pos = 0.02
    while pos < 0.72:
        step = float(rng.uniform(0.010, 0.026)) * (1.25 - 0.65 * (pos / 0.72))
        f_hi = 1800.0 + 4800.0 * (pos / 0.72) + float(rng.uniform(-400.0, 600.0))
        grain = modal_bank(
            0.09,
            [(f_hi, 0.28, 52.0), (f_hi * 1.62, 0.16, 70.0), (f_hi * 2.31, 0.09, 95.0)],
            rng=rng,
        )
        n_n = int(0.016 * SR)
        snap_n = highpass(rng.normal(size=n_n), 2800.0) * np.exp(-np.arange(n_n) / SR * 240.0) * 0.25
        amp = (0.20 + 0.80 * (pos / 0.72) ** 1.1) * float(rng.uniform(0.45, 1.0))
        place(out, grain, pos, amp * 0.52)
        place(out, snap_n, pos, amp * 0.55)
        pos += step

    # Rising crystalline harmonic bloom (glassy chord locking into spike peak)
    bloom_env = (k ** 1.6) * np.exp(-np.maximum(0.0, k - 0.76) * 14.0)
    for f, a in [(587.33, 0.22), (880.0, 0.18), (1174.66, 0.16), (1760.0, 0.11), (2637.02, 0.08)]:
        out += sine_sweep(f * (0.94 + 0.06 * k)) * bloom_env * a

    # Frosty cold wind rush sweeping upward
    frost = swept_bandpass(rng.normal(size=len(t)), [900, 2600, 4200], [3200, 7400, 10500]) * bloom_env * 0.78
    out += frost

    # Crisp frozen peak lock-snap near 0.62 s + cold sub stress creak
    lock_t = 0.60
    lk = modal_bank(
        0.22,
        [(1318.5, 0.34, 18.0), (2093.0, 0.24, 24.0), (3135.9, 0.16, 32.0), (4698.6, 0.10, 42.0)],
        rng=rng,
    )
    place(out, lk, lock_t, 0.65)
    sub_creak = sine_sweep(115.0 + 45.0 * k) * np.minimum(1.0, k / 0.3) * np.exp(-np.maximum(0.0, k - 0.62) * 12.0) * 0.26
    out += sub_creak

    out = room_tail(out, wet=0.20, duration=0.20, damp_hz=6800.0, seed=2020, extend=False)
    out = fade_ends(out, 14.0, 75.0)
    return normalize_loudness(out, target_lufs=-16.0, max_peak=0.80)


def make_shatter() -> np.ndarray:
    """A large block of ice breaks (~1.05 s)."""
    rng = np.random.default_rng(2101)
    dur = 1.05
    t = np.arange(int(dur * SR)) / SR
    out = np.zeros_like(t)

    # Layer Kenney glass break quietly for organic micro-detail
    src = trim_silence(load_source('blast'), -48.0, 0.2, 20.0)
    place(out, highpass(resample_pitch(src, 1.18), 900.0), 0.0, 0.62)

    # Big brittle ice fracture crack + cold deep drop
    crack = highpass(rng.normal(size=len(t)), 1500.0) * np.exp(-t * 54.0) * 1.45
    crunch = bandpass(rng.normal(size=len(t)), 520.0, 5200.0) * np.exp(-t * 28.0) * 0.95
    drop = sine_sweep(135.0 * np.exp(-t * 16.0) + 42.0) * np.exp(-t * 9.8) * 0.92
    out += crack + crunch + drop

    # Initial giant glassy bell fracture
    big_ice = modal_bank(
        0.55,
        [(1080.0, 0.28, 12.0), (1740.0, 0.24, 15.0), (2690.0, 0.20, 20.0), (3840.0, 0.16, 26.0), (5420.0, 0.12, 34.0)],
        rng=rng,
    )
    place(out, big_ice, 0.0, 0.62)

    # Dense glittering cascade of ice shards hitting stone across 0.02 - 0.90 s
    shard_times = np.sort(np.concatenate([
        rng.uniform(0.015, 0.18, 22),
        rng.uniform(0.14, 0.55, 28),
        rng.uniform(0.45, 0.88, 16),
    ]))
    for when in shard_times:
        f = float(rng.uniform(1600.0, 7400.0)) * (1.0 + 0.3 * when)
        sh_dur = float(rng.uniform(0.045, 0.16))
        dec = float(rng.uniform(22.0, 62.0))
        shard = modal_bank(
            sh_dur,
            [(f, 0.30, dec), (f * float(rng.uniform(1.48, 1.88)), 0.16, dec * 1.4), (f * 2.55, 0.08, dec * 2.0)],
            rng=rng,
        )
        amp = float(rng.uniform(0.10, 0.30) * np.exp(-when * 1.65))
        place(out, shard, float(when), amp)

    # Cold frosty mist settle
    mist = swept_bandpass(rng.normal(size=len(t)), [2400, 1200], [9200, 4200]) * np.exp(-t * 3.8) * 0.34
    out += mist

    out = soft_limit(out, drive=1.16, knee=0.92)
    out = room_tail(out, wet=0.22, duration=0.24, damp_hz=7200.0, seed=2120, extend=False)
    out = fade_ends(out, 2.5, 95.0)
    return normalize_loudness(out, target_lufs=-16.0, max_peak=0.66)


SOUNDS = [
    ('step-1', lambda: make_step(0), 0.45),
    ('step-2', lambda: make_step(1), 0.45),
    ('step-3', lambda: make_step(2), 0.45),
    ('step-4', lambda: make_step(3), 0.45),
    ('swing-1', lambda: make_swing(0), 0.45),
    ('swing-2', lambda: make_swing(1), 0.45),
    ('swing-3', lambda: make_swing(2), 0.45),
    ('swing-4', lambda: make_swing(3), 0.45),
    ('clash-1', lambda: make_clash(0), 0.40),
    ('clash-2', lambda: make_clash(1), 0.40),
    ('clash-3', lambda: make_clash(2), 0.40),
    ('clash-4', lambda: make_clash(3), 0.40),
    ('hit-1', lambda: make_hit(0), 0.42),
    ('hit-2', lambda: make_hit(1), 0.42),
    ('hit-3', lambda: make_hit(2), 0.42),
    ('hit-4', lambda: make_hit(3), 0.42),
    ('heavy-1', lambda: make_heavy(0), 0.40),
    ('heavy-2', lambda: make_heavy(1), 0.40),
    ('heavy-3', lambda: make_heavy(2), 0.40),
    ('heavy-4', lambda: make_heavy(3), 0.40),
    ('magic', make_magic, 0.45),
    ('blast', make_blast, 0.42),
    ('fall', make_fall, 0.42),
    ('rumble', make_rumble, 0.48),
    ('impact', make_impact, 0.42),
    ('move', make_move, 0.45),
    ('select', make_select, 0.45),
    ('check', make_check, 0.45),
    ('end', make_end, 0.45),
    # New sounds
    ('draw', make_draw, 0.45),
    ('loose', make_loose, 0.42),
    ('bolt-1', lambda: make_bolt(0), 0.42),
    ('bolt-2', lambda: make_bolt(1), 0.42),
    ('bolt-3', lambda: make_bolt(2), 0.42),
    ('pierce', make_pierce, 0.42),
    ('cleave', make_cleave, 0.45),
    ('quake', make_quake, 0.45),
    ('erupt', make_erupt, 0.42),
    ('freeze', make_freeze, 0.42),
    ('shatter', make_shatter, 0.42),
]


def main() -> None:
    # Remove old single-file variants that were replaced by numbered variants
    for obsolete in ('swing.mp3', 'heavy.mp3'):
        p = SOUNDS_DIR / obsolete
        if p.exists():
            p.unlink()

    total_bytes = 0
    for name, builder, vbr in SOUNDS:
        wave = builder()
        out_path = SOUNDS_DIR / f'{name}.mp3'
        size = write_mp3(out_path, wave, sr=SR, vbr_level=vbr)
        total_bytes += size
        print(
            f'{name:10s}  {len(wave)/SR:5.2f}s  {size:6d} B  '
            f'peak={peak_db(wave):5.1f} dBFS  loud={active_rms_db(wave):5.1f} LUFS'
        )
    print(f'TOTAL: {len(SOUNDS)} files, {total_bytes} bytes ({total_bytes / 1024:.1f} KB)')


if __name__ == '__main__':
    main()
