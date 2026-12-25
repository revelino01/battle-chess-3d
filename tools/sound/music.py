"""Compose and render Battle Chess 3D's original dark-fantasy ambient music loop.

Entirely original composition synthesized from scratch with numpy and scipy:
no samples, no borrowed melodies, no references to existing music.

Character:
- Slow, calm, unobtrusive vaulted-stone dark fantasy ambience
- Low harmonic drone, slow breathing bowed pads, sparse darkened plucked notes,
  and rare distant veiled bells inside a circular hall reverb
- No drums, no vocals, no catchy lead melody

Seamless looping:
- Exact loop duration L = 115.2 s (24 bars of 4.8 s; exact multiple of 1152
  MPEG-1 Layer III frame samples at both 32 kHz and 44.1 kHz).
- Every drone, LFO, filtered noise bed, note tail, and hall reverb wraps
  modulo L so start and end are mathematically phase-continuous.
- Prepends P = 0.36 s (10 MP3 frames at 32 kHz) copied from the end and appends
  P = 0.36 s copied from the start, so AudioBufferSourceNode looping between
  loopStart=0.36 and loopEnd=115.56 is seamless across Chrome, Firefox, and
  Safari even if a decoder does not strip LAME encoder delay/padding.

Usage:
    python tools/sound/music.py
"""

from __future__ import annotations

import numpy as np
from scipy import signal

from common import (
    MUSIC_DIR,
    MUSIC_RATE as SR,
    active_rms_db,
    highpass,
    lowpass,
    peak_db,
    write_mp3,
)

LOOP_SECONDS = 115.2  # 3200 * 1152 / 32000 == 115.2 exactly
PAD_FRAMES = 10       # 10 * 1152 = 11520 samples = 0.36 s exact
PAD_SAMPLES = PAD_FRAMES * 1152
PAD_SECONDS = PAD_SAMPLES / SR
N = int(round(LOOP_SECONDS * SR))  # 3,686,400 samples


def snap_freq(hz: float) -> float:
    """Snap frequency to an exact integer number of cycles over LOOP_SECONDS."""
    cycles = max(1, int(round(hz * LOOP_SECONDS)))
    return cycles / LOOP_SECONDS


def wrap_add(buf: np.ndarray, part: np.ndarray, start_s: float, gain: float = 1.0) -> None:
    """Add `part` into circular buffer `buf` wrapping cleanly modulo N."""
    i0 = int(round(start_s * SR)) % N
    m = len(part)
    if m == 0:
        return
    if m >= N:
        # Fold very long tails modulo N
        reps = m // N
        rem = m % N
        folded = part[:reps * N].reshape(reps, N).sum(axis=0)
        if rem:
            folded[:rem] += part[reps * N:]
        idx = (np.arange(N) + i0) % N
        buf[idx] += folded * gain
        return
    end = i0 + m
    if end <= N:
        buf[i0:end] += part * gain
    else:
        first = N - i0
        buf[i0:] += part[:first] * gain
        buf[:m - first] += part[first:] * gain


def circular_lowpass_noise(rng: np.random.Generator, low_hz: float, high_hz: float) -> np.ndarray:
    """Generate mathematically periodic band-limited noise of exact length N."""
    white = rng.normal(size=N)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(N, 1.0 / SR)
    resp = (1.0 / (1.0 + (low_hz / np.maximum(freqs, 0.05)) ** 2)) * (
        1.0 / (1.0 + (freqs / high_hz) ** 3)
    )
    resp[0] = 0.0
    out = np.fft.irfft(spec * resp, n=N)
    std = float(np.std(out))
    return out / std if std > 1e-12 else out


def circular_reverb(dry: np.ndarray, decay_s: float = 3.8, seed: int = 404) -> np.ndarray:
    """Convolve circularly with a lush, dark, diffuse vaulted-hall IR."""
    rng = np.random.default_rng(seed)
    n_ir = int(min(decay_s * 1.4, 6.0) * SR)
    t = np.arange(n_ir) / SR
    ir = np.zeros(n_ir, dtype=np.float64)
    # Soft pre-diffused early reflections (stone vault)
    for d_ms, a in [(23, 0.34), (41, 0.28), (67, 0.24), (103, 0.20), (149, 0.16), (211, 0.12)]:
        idx = int(d_ms * 0.001 * SR)
        if idx < n_ir:
            ir[idx] += a * (1.0 if rng.random() > 0.4 else -1.0)
    tail = rng.normal(size=n_ir) * np.exp(-t * (4.8 / decay_s))
    # Smooth onset so reverb blooms without slap
    onset = np.minimum(1.0, t / 0.065) ** 1.6
    ir += tail * onset * 0.24
    # Darken the hall tail gently so highs feel distant and velvety
    ir = lowpass(ir, 2800.0, sr=SR, order=2)
    ir = highpass(ir, 75.0, sr=SR, order=1)
    norm = float(np.sqrt(np.sum(ir ** 2)))
    if norm > 1e-12:
        ir /= norm

    # Pad IR to N and perform circular FFT convolution
    ir_full = np.zeros(N, dtype=np.float64)
    ir_full[:n_ir] = ir
    wet = np.fft.irfft(np.fft.rfft(dry) * np.fft.rfft(ir_full), n=N)
    return wet


def render_drone(t: np.ndarray) -> np.ndarray:
    """Deep, slowly breathing stone-hall drone with exact integer-cycle partials."""
    w = 2.0 * np.pi / LOOP_SECONDS
    # Very slow asymmetric swells (1, 2, 3, 5 cycles per 115.2 s)
    swell_low = 0.72 + 0.18 * np.sin(w * 2 * t + 0.4) + 0.10 * np.cos(w * 3 * t - 0.8)
    swell_fifth = 0.56 + 0.24 * np.sin(w * 3 * t + 1.5) + 0.20 * np.sin(w * 1 * t - 0.3)
    swell_sub = 0.68 + 0.32 * np.sin(w * 1 * t + 0.9)

    out = np.zeros(N, dtype=np.float64)
    # D1, D2, A2 pairs slightly detuned by exact +/-1 cycle over 115.2 s for living beating
    partials = [
        (36.71, 0, 0.20, swell_sub),
        (73.42, -1, 0.19, swell_low),
        (73.42, +1, 0.19, swell_low),
        (110.00, 0, 0.12, swell_fifth),
        (110.00, +2, 0.08, swell_fifth),
        (146.83, -1, 0.05, swell_fifth * 0.85),
    ]
    for base_hz, detune_cycles, amp, env in partials:
        f = snap_freq(base_hz) + detune_cycles / LOOP_SECONDS
        out += np.sin(2.0 * np.pi * f * t) * amp * env
    return out


def render_pad_chord(freqs: list[float], dur_s: float, seed: int) -> np.ndarray:
    """Soft, bowed-air ambient chord with slow overlapping cosine envelope."""
    rng = np.random.default_rng(seed)
    n = int(round(dur_s * SR))
    t = np.arange(n) / SR
    # Smooth raised-cosine bell shape (zero clicks, slow fade in & out)
    env = np.sin(np.pi * np.clip(t / dur_s, 0.0, 1.0)) ** 1.75
    chord = np.zeros(n, dtype=np.float64)

    for hz in freqs:
        for det in (-0.0022, 0.0, 0.0022):
            f = hz * (1.0 + det)
            ph = float(rng.uniform(0.0, 2.0 * np.pi))
            # Soft organ/bow spectrum: strong fundamental, gentle 2nd & 3rd
            tone = (
                np.sin(2.0 * np.pi * f * t + ph) * 0.65
                + np.sin(2.0 * np.pi * f * 2.0 * t + ph * 1.3) * 0.20
                + np.sin(2.0 * np.pi * f * 3.0 * t + ph * 0.7) * 0.09
            )
            chord += tone * (0.28 / len(freqs))

    # Gentle moving breath filter
    lfo = 0.5 + 0.5 * np.sin(2.0 * np.pi * (t / dur_s) - 0.5)
    dark = lowpass(chord, 290.0, sr=SR, order=3)
    warm = lowpass(chord, 560.0, sr=SR, order=3)
    filtered = dark * (1.0 - 0.55 * lfo) + warm * (0.55 * lfo)
    return filtered * env


def render_pluck(hz: float, dur_s: float, seed: int, brightness: float = 0.45) -> np.ndarray:
    """Dark, gentle medieval lute/harp-like plucked note (warm & unobtrusive)."""
    rng = np.random.default_rng(seed)
    n = int(round(dur_s * SR))
    t = np.arange(n) / SR
    # Smooth soft-finger pluck envelope (no harsh pick click)
    attack = np.minimum(1.0, t / 0.022) ** 1.4
    out = np.zeros(n, dtype=np.float64)
    # Slightly inharmonic warm string harmonics fading faster on highs
    harmonics = [
        (1.0, 1.00, 0.62),
        (2.001, 0.42 * brightness + 0.14, 1.15),
        (3.004, 0.18 * brightness + 0.04, 1.90),
        (4.010, 0.08 * brightness, 2.85),
    ]
    for mult, amp, dec in harmonics:
        ph = float(rng.uniform(0.0, 2.0 * np.pi))
        out += np.sin(2.0 * np.pi * hz * mult * t + ph) * amp * np.exp(-t * dec)
    # Tiny soft breath of finger on string
    finger = lowpass(highpass(rng.normal(size=n), 350.0, sr=SR), 1800.0, sr=SR) * np.exp(-t * 42.0) * 0.06
    out = lowpass((out + finger) * attack, 2100.0, sr=SR, order=2)
    out *= np.minimum(1.0, (dur_s - t) / 0.35)
    return out


def render_bell(hz: float, dur_s: float, seed: int) -> np.ndarray:
    """Veiled distant bronze/glass harmonic note bathed in space."""
    rng = np.random.default_rng(seed)
    n = int(round(dur_s * SR))
    t = np.arange(n) / SR
    attack = np.minimum(1.0, t / 0.045) ** 1.5
    partials = [
        (1.0, 0.60, 0.38),
        (2.0, 0.24, 0.68),
        (2.756, 0.11, 1.05),
        (1.5, 0.14, 0.54),
        (0.5, 0.18, 0.32),
    ]
    out = np.zeros(n, dtype=np.float64)
    for mult, amp, dec in partials:
        ph = float(rng.uniform(0.0, 2.0 * np.pi))
        out += np.sin(2.0 * np.pi * hz * mult * t + ph) * amp * np.exp(-t * dec)
    out = lowpass(out * attack, 2600.0, sr=SR, order=2)
    out *= np.minimum(1.0, (dur_s - t) / 0.55)
    return out


def compose() -> np.ndarray:
    rng = np.random.default_rng(20261225)
    t = np.arange(N) / SR

    # 1. Continuous circular drone + vaulted-hall wind air bed
    drone = render_drone(t)
    air_bed = circular_lowpass_noise(rng, 55.0, 320.0)
    air_env = 0.65 + 0.35 * np.sin(2.0 * np.pi * 2.0 * t / LOOP_SECONDS + 1.1)
    air = air_bed * air_env * 0.032

    # 2. Six overlapping slow 4-bar chord pads (each 25.2 s long, spaced every 19.2 s)
    #    Completely original open-fifth/suspended harmonic drift in D Dorian/minor space.
    chords = [
        (0.0,  [73.42, 110.00, 174.61, 220.00]),   # D2 A2 F3 A3
        (19.2, [58.27, 87.31,  130.81, 146.83]),   # Bb1 F2 C3 D3
        (38.4, [65.41, 98.00,  146.83, 164.81]),   # C2 G2 D3 E3
        (57.6, [55.00, 82.41,  130.81, 196.00]),   # A1 E2 C3 G3
        (76.8, [49.00, 73.42,  116.54, 174.61]),   # G1 D2 Bb2 F3
        (96.0, [55.00, 82.41,  110.00, 164.81]),   # A1 E2 A2 E3
    ]
    pads = np.zeros(N, dtype=np.float64)
    for i, (start_s, freqs) in enumerate(chords):
        # Start 3.0 s early so the chord blooms smoothly right across the boundary
        pad = render_pad_chord(freqs, dur_s=25.2, seed=300 + i * 11)
        wrap_add(pads, pad, start_s - 3.0, gain=0.62)

    # 3. Sparse darkened plucked color notes (long irregular rests, no hook/melody)
    #    Frequencies stay in natural D minor / Dorian tones.
    pluck_events = [
        (6.4,   293.66, 0.24, 0.35),  # D4
        (13.8,  220.00, 0.20, 0.30),  # A3
        (24.6,  261.63, 0.21, 0.40),  # C4
        (33.2,  174.61, 0.22, 0.28),  # F3
        (43.5,  329.63, 0.18, 0.42),  # E4
        (51.4,  293.66, 0.20, 0.32),  # D4
        (60.9,  196.00, 0.21, 0.34),  # G3
        (66.8,  261.63, 0.19, 0.38),  # C4
        (72.5,  220.00, 0.18, 0.30),  # A3
        (81.6,  233.08, 0.21, 0.32),  # Bb3
        (88.9,  293.66, 0.19, 0.36),  # D4
        (93.4,  174.61, 0.17, 0.26),  # F3
        (101.8, 220.00, 0.20, 0.34),  # A3
        (108.6, 164.81, 0.18, 0.28),  # E3
    ]
    plucks_dry = np.zeros(N, dtype=np.float64)
    for i, (when, hz, amp, bright) in enumerate(pluck_events):
        note = render_pluck(hz, dur_s=5.8, seed=500 + i * 17, brightness=bright)
        wrap_add(plucks_dry, note, when, gain=amp)

    # 4. Rare distant veiled bells (slow gentle shimmer over the stone hall)
    bell_events = [
        (10.5, 440.00, 0.11),  # A4
        (29.0, 349.23, 0.10),  # F4
        (47.2, 392.00, 0.11),  # G4
        (64.0, 523.25, 0.085), # C5 (very soft)
        (79.5, 349.23, 0.10),  # F4
        (98.2, 329.63, 0.105), # E4
        (111.5, 293.66, 0.10), # D4 tail bridges straight into bar 0
    ]
    bells_dry = np.zeros(N, dtype=np.float64)
    for i, (when, hz, amp) in enumerate(bell_events):
        bell = render_bell(hz, dur_s=8.5, seed=700 + i * 23)
        wrap_add(bells_dry, bell, when, gain=amp)

    # 5. Slow overall dynamic arc (still calm and seamless across t = 0)
    arc = 0.88 + 0.12 * np.sin(2.0 * np.pi * t / LOOP_SECONDS - np.pi * 0.25)

    # Circular vaulted-hall reverb on plucks, bells, and a touch of pads
    reverb_bus = plucks_dry * 0.95 + bells_dry * 1.15 + pads * 0.25
    reverb_wet = circular_reverb(reverb_bus, decay_s=4.2, seed=909)

    mix = (drone * 0.62 + pads * 0.72 + air + plucks_dry * 0.42 + bells_dry * 0.30 + reverb_wet * 0.58) * arc

    # Remove DC and apply zero-phase circular FFT bandpass so the loop seam is mathematically exact
    mix = mix - float(np.mean(mix))
    spec = np.fft.rfft(mix)
    freqs = np.fft.rfftfreq(N, 1.0 / SR)
    band = (1.0 / (1.0 + (34.0 / np.maximum(freqs, 0.05)) ** 4)) * (
        1.0 / (1.0 + (freqs / 6500.0) ** 4)
    )
    band[0] = 0.0
    mix = np.fft.irfft(spec * band, n=N)

    # Gentle loudness normalization to -20.0 LUFS with generous MP3 headroom
    lufs = active_rms_db(mix, sr=SR, floor_db=-36.0)
    gain = 10.0 ** ((-20.0 - lufs) / 20.0)
    mix = mix * gain
    # Gentle soft limit if any rare transient exceeds 0.68 (-3.3 dBFS)
    mx = float(np.max(np.abs(mix)))
    if mx > 0.68:
        mix = np.tanh(mix / 0.78) * 0.68
    return mix


def main() -> None:
    loop_wave = compose()

    # Check raw mathematical seam before MP3 wrap
    raw_jump = float(abs(loop_wave[-1] - loop_wave[0]))
    raw_step_p99 = float(np.percentile(np.abs(np.diff(loop_wave)), 99.9))
    print(f'Raw loop: {LOOP_SECONDS:.2f}s ({N} samples @ {SR} Hz), peak={peak_db(loop_wave):.2f} dBFS, '
          f'loud={active_rms_db(loop_wave, sr=SR, floor_db=-36.0):.2f} LUFS, '
          f'seam_jump={raw_jump:.6f} (p99.9 step={raw_step_p99:.6f})')

    # Wrap exact MP3-frame-aligned lead & trail padding for bulletproof gapless looping
    wrapped = np.concatenate([loop_wave[-PAD_SAMPLES:], loop_wave, loop_wave[:PAD_SAMPLES]])

    out_path = MUSIC_DIR / 'ambient.mp3'
    size = write_mp3(out_path, wrapped, sr=SR, vbr_level=0.18)
    print(
        f'Wrote {out_path.name}: {size} bytes ({size / 1024:.1f} KB, '
        f'{size * 8 / (len(wrapped) / SR) / 1000:.1f} kbps avg), '
        f'file_dur={len(wrapped) / SR:.3f}s, '
        f'loopStart={PAD_SECONDS:.3f}s, loopEnd={PAD_SECONDS + LOOP_SECONDS:.3f}s'
    )


if __name__ == '__main__':
    main()
