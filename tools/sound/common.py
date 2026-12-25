"""Shared DSP helpers and MP3 I/O for Battle Chess 3D sound tools.

Uses numpy, scipy, and soundfile (libsndfile 1.2+ with MPEG_LAYER_III support).
"""

from __future__ import annotations

import pathlib
import numpy as np
import soundfile as sf
from scipy import signal

SFX_RATE = 44100
MUSIC_RATE = 32000

ROOT = pathlib.Path(__file__).resolve().parents[2]
SOURCES_DIR = pathlib.Path(__file__).resolve().parent / 'sources'
SOUNDS_DIR = ROOT / 'public' / 'sounds'
MUSIC_DIR = ROOT / 'public' / 'music'

# libsndfile command constants for MP3 encoding (MPEG Layer III via LAME)
_SFC_SET_COMPRESSION_LEVEL = 0x1301
_SFC_SET_BITRATE_MODE = 0x1304
_SFC_BITRATE_MODE_VARIABLE = 2


def bandpass(x: np.ndarray, low: float, high: float, sr: int = SFX_RATE, order: int = 3) -> np.ndarray:
    nyq = sr * 0.5
    lo = np.clip(low / nyq, 1e-4, 0.98)
    hi = np.clip(high / nyq, lo + 1e-4, 0.995)
    sos = signal.butter(order, [lo, hi], btype='bandpass', output='sos')
    return signal.sosfilt(sos, x)


def lowpass(x: np.ndarray, cutoff: float, sr: int = SFX_RATE, order: int = 3) -> np.ndarray:
    nyq = sr * 0.5
    wc = np.clip(cutoff / nyq, 1e-4, 0.99)
    sos = signal.butter(order, wc, btype='lowpass', output='sos')
    return signal.sosfilt(sos, x)


def highpass(x: np.ndarray, cutoff: float, sr: int = SFX_RATE, order: int = 3) -> np.ndarray:
    nyq = sr * 0.5
    wc = np.clip(cutoff / nyq, 1e-4, 0.99)
    sos = signal.butter(order, wc, btype='highpass', output='sos')
    return signal.sosfilt(sos, x)


def swept_bandpass(
    noise: np.ndarray,
    low_curve: np.ndarray | list[float] | float,
    high_curve: np.ndarray | list[float] | float,
    sr: int = SFX_RATE,
    frame_size: int = 2048,
) -> np.ndarray:
    """Overlap-add FFT bandpass filter with smoothly time-varying cutoffs."""
    hop = frame_size // 4
    win = np.hanning(frame_size)
    n = len(noise)
    out = np.zeros(n + frame_size, dtype=np.float64)
    freqs = np.fft.rfftfreq(frame_size, 1.0 / sr)
    lo_arr = np.atleast_1d(np.asarray(low_curve, dtype=np.float64))
    hi_arr = np.atleast_1d(np.asarray(high_curve, dtype=np.float64))
    lo_x = np.linspace(0.0, 1.0, len(lo_arr))
    hi_x = np.linspace(0.0, 1.0, len(hi_arr))

    for start in range(0, n, hop):
        buf = np.zeros(frame_size, dtype=np.float64)
        part = noise[start:start + frame_size]
        buf[:len(part)] = part
        pos = start / max(1, n - 1)
        lo = max(12.0, float(np.interp(pos, lo_x, lo_arr)))
        hi = max(lo + 20.0, float(np.interp(pos, hi_x, hi_arr)))
        resp = (1.0 / (1.0 + (lo / np.maximum(freqs, 1.0)) ** 4)) * (
            1.0 / (1.0 + (freqs / hi) ** 4)
        )
        out[start:start + frame_size] += np.fft.irfft(np.fft.rfft(buf * win) * resp) * win
    return out[:n] / 1.5


def sine_sweep(freqs: np.ndarray, sr: int = SFX_RATE) -> np.ndarray:
    return np.sin(2.0 * np.pi * np.cumsum(freqs) / sr)


def fade_ends(x: np.ndarray, fade_in_ms: float = 2.0, fade_out_ms: float = 15.0, sr: int = SFX_RATE) -> np.ndarray:
    y = np.asarray(x, dtype=np.float64).copy()
    n = len(y)
    fi = min(int(sr * fade_in_ms * 0.001), n // 2)
    fo = min(int(sr * fade_out_ms * 0.001), n // 2)
    if fi > 1:
        y[:fi] *= 0.5 * (1.0 - np.cos(np.linspace(0.0, np.pi, fi)))
    if fo > 1:
        y[-fo:] *= 0.5 * (1.0 + np.cos(np.linspace(0.0, np.pi, fo)))
    return y


def remove_dc(x: np.ndarray) -> np.ndarray:
    return x - float(np.mean(x))


def soft_limit(x: np.ndarray, drive: float = 1.0, knee: float = 0.85) -> np.ndarray:
    y = x * drive
    peak = np.max(np.abs(y))
    if peak < 1e-9:
        return y
    return np.tanh(y / knee) * knee


def k_weight(x: np.ndarray, sr: int = SFX_RATE) -> np.ndarray:
    """Simplified ITU-R BS.1770 K-weighting approximation (high shelf + RLB HPF)."""
    # High-pass ~60 Hz (removes inaudible sub bias from loudness reading)
    hp = highpass(x, 60.0, sr=sr, order=2)
    # Gentle +4 dB high-shelf around 1.6 kHz via biquad
    f0 = 1681.974450955533
    gain_db = 3.999843853973347
    q = 0.7071752369554196
    A = 10.0 ** (gain_db / 40.0)
    w0 = 2.0 * np.pi * f0 / sr
    alpha = np.sin(w0) / (2.0 * q)
    cw = np.cos(w0)
    sqA = np.sqrt(A)
    b0 = A * ((A + 1) + (A - 1) * cw + 2 * sqA * alpha)
    b1 = -2 * A * ((A - 1) + (A + 1) * cw)
    b2 = A * ((A + 1) + (A - 1) * cw - 2 * sqA * alpha)
    a0 = (A + 1) - (A - 1) * cw + 2 * sqA * alpha
    a1 = 2 * ((A - 1) - (A + 1) * cw)
    a2 = (A + 1) - (A - 1) * cw - 2 * sqA * alpha
    b = np.array([b0, b1, b2]) / a0
    a = np.array([1.0, a1 / a0, a2 / a0])
    return signal.lfilter(b, a, hp)


def active_rms_db(x: np.ndarray, sr: int = SFX_RATE, floor_db: float = -42.0) -> float:
    """RMS level (dBFS) over frames louder than peak + floor_db (or -50 dBFS abs)."""
    if len(x) == 0:
        return -100.0
    kw = k_weight(x, sr=sr)
    win = max(64, int(sr * 0.02))
    if len(kw) <= win:
        rms = float(np.sqrt(np.mean(kw ** 2)))
        return 20.0 * np.log10(max(rms, 1e-9))
    hop = win // 2
    energies = []
    for i in range(0, len(kw) - win + 1, hop):
        frame = kw[i:i + win]
        e = float(np.mean(frame ** 2))
        energies.append(e)
    arr = np.asarray(energies, dtype=np.float64)
    mx = float(np.max(arr))
    if mx <= 1e-12:
        return -100.0
    thresh = max(mx * (10.0 ** (floor_db / 10.0)), 10.0 ** (-50.0 / 10.0))
    # Fallback to all frames above -60 dB if signal is very quiet overall
    kept = arr[arr >= thresh]
    if len(kept) == 0:
        kept = arr[arr >= mx * 0.01]
    mean_e = float(np.mean(kept)) if len(kept) else mx
    # Approximate LUFS offset (-0.691 dB for mono BS.1770)
    return 10.0 * np.log10(max(mean_e, 1e-12)) - 0.691


def peak_db(x: np.ndarray) -> float:
    p = float(np.max(np.abs(x))) if len(x) else 0.0
    return 20.0 * np.log10(max(p, 1e-9))


def normalize_loudness(
    x: np.ndarray,
    target_lufs: float = -16.0,
    max_peak: float = 0.84,
    sr: int = SFX_RATE,
) -> np.ndarray:
    """Scale signal toward target active loudness while capping peak for MP3 headroom."""
    y = remove_dc(np.asarray(x, dtype=np.float64))
    current = active_rms_db(y, sr=sr)
    if current > -90.0:
        gain = 10.0 ** ((target_lufs - current) / 20.0)
        y = y * gain
    # Gentle look-ahead-free saturation if peaks overshoot the ceiling
    p = float(np.max(np.abs(y)))
    if p > max_peak:
        # Soft-clip slightly only when close; if huge spike, compress ratio gently
        excess = p / max_peak
        if excess > 1.35:
            y = np.tanh(y / (max_peak * 1.12)) * max_peak
        else:
            y = y * (max_peak / p)
    # Final hard safety ceiling
    p = float(np.max(np.abs(y)))
    if p > max_peak:
        y = y * (max_peak / p)
    return y


def room_tail(
    x: np.ndarray,
    wet: float = 0.16,
    duration: float = 0.22,
    damp_hz: float = 3400.0,
    seed: int = 101,
    sr: int = SFX_RATE,
    extend: bool = True,
) -> np.ndarray:
    """Add compact stone-hall early reflections + smooth diffuse tail."""
    if wet <= 0.0:
        return x.copy()
    rng = np.random.default_rng(seed)
    n_ir = max(16, int(duration * sr))
    t = np.arange(n_ir) / sr
    ir = np.zeros(n_ir, dtype=np.float64)
    # Distinct early stone reflections
    for delay_ms, amp in [(9.0, 0.55), (17.5, 0.42), (27.0, 0.34), (41.0, 0.26), (59.0, 0.18)]:
        idx = int(delay_ms * 0.001 * sr)
        if idx < n_ir:
            ir[idx] += amp * (1.0 if rng.random() > 0.35 else -1.0)
    # Diffuse exponentially decaying tail
    diff = rng.normal(size=n_ir) * np.exp(-t * (5.2 / max(0.08, duration)))
    diff[:min(n_ir, int(0.008 * sr))] = 0.0
    ir += diff * 0.20
    ir = lowpass(ir, damp_hz, sr=sr, order=2)
    ir = highpass(ir, 140.0, sr=sr, order=1)
    norm = float(np.sqrt(np.sum(ir ** 2)))
    if norm > 1e-9:
        ir /= norm
    conv = signal.fftconvolve(x, ir)
    if extend:
        base = np.zeros(len(conv), dtype=np.float64)
        base[:len(x)] = x
        return base + conv * wet
    return x + conv[:len(x)] * wet


def place(buf: np.ndarray, part: np.ndarray, start_s: float, gain: float = 1.0, sr: int = SFX_RATE) -> None:
    i = max(0, int(round(start_s * sr)))
    if i >= len(buf) or len(part) == 0:
        return
    n = min(len(part), len(buf) - i)
    buf[i:i + n] += part[:n] * gain


def fit_length(x: np.ndarray, length_s: float, sr: int = SFX_RATE) -> np.ndarray:
    n = int(round(length_s * sr))
    if len(x) >= n:
        return x[:n].copy()
    out = np.zeros(n, dtype=np.float64)
    out[:len(x)] = x
    return out


def resample_pitch(x: np.ndarray, rate: float) -> np.ndarray:
    """Resample signal to shift pitch/speed by `rate` (>1 higher/shorter)."""
    if abs(rate - 1.0) < 1e-6:
        return x.copy()
    n_out = max(16, int(round(len(x) / rate)))
    old_idx = np.linspace(0.0, len(x) - 1, len(x))
    new_idx = np.linspace(0.0, len(x) - 1, n_out)
    return np.interp(new_idx, old_idx, x)


def load_source(name: str, target_sr: int = SFX_RATE) -> np.ndarray:
    """Load an original CC0 Kenney source clip from tools/sound/sources/."""
    path = SOURCES_DIR / f'{name}.mp3'
    data, sr = sf.read(path, dtype='float64')
    if data.ndim > 1:
        data = np.mean(data, axis=1)
    if sr != target_sr:
        gcd = int(np.gcd(sr, target_sr))
        data = signal.resample_poly(data, target_sr // gcd, sr // gcd)
    return remove_dc(data)


def write_mp3(path: pathlib.Path, wave: np.ndarray, sr: int = SFX_RATE, vbr_level: float = 0.45) -> int:
    """Encode mono float64 waveform to MP3 (MPEG Layer III with Xing/LAME gapless tag)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    clipped = np.clip(np.asarray(wave, dtype=np.float32), -0.99, 0.99)
    with sf.SoundFile(
        str(path),
        mode='w',
        samplerate=sr,
        channels=1,
        format='MP3',
        subtype='MPEG_LAYER_III',
    ) as f:
        lvl = sf._ffi.new('double*', float(np.clip(vbr_level, 0.0, 0.99)))
        sf._snd.sf_command(f._file, _SFC_SET_COMPRESSION_LEVEL, lvl, sf._ffi.sizeof('double'))
        bm = sf._ffi.new('int*', _SFC_BITRATE_MODE_VARIABLE)
        sf._snd.sf_command(f._file, _SFC_SET_BITRATE_MODE, bm, sf._ffi.sizeof('int'))
        f.write(clipped)
    return path.stat().st_size


def modal_bank(
    length_s: float,
    modes: list[tuple[float, float, float]],
    sr: int = SFX_RATE,
    rng: np.random.Generator | None = None,
) -> np.ndarray:
    """Sum exponentially decaying sine modes: list of (freq_hz, amp, decay_per_s)."""
    n = int(round(length_s * sr))
    t = np.arange(n) / sr
    out = np.zeros(n, dtype=np.float64)
    for freq, amp, decay in modes:
        if freq >= sr * 0.46 or freq <= 8.0:
            continue
        phase = float(rng.uniform(0.0, 2.0 * np.pi)) if rng is not None else 0.0
        out += np.sin(2.0 * np.pi * freq * t + phase) * (amp * np.exp(-t * decay))
    return out


def trim_silence(x: np.ndarray, threshold_db: float = -48.0, pad_start_ms: float = 1.0, pad_end_ms: float = 8.0, sr: int = SFX_RATE) -> np.ndarray:
    if len(x) == 0:
        return x
    peak = float(np.max(np.abs(x)))
    if peak < 1e-8:
        return x
    thresh = max(peak * (10.0 ** (threshold_db / 20.0)), 10.0 ** (-56.0 / 20.0))
    idx = np.where(np.abs(x) > thresh)[0]
    if len(idx) == 0:
        return x
    s = max(0, int(idx[0]) - int(sr * pad_start_ms * 0.001))
    e = min(len(x), int(idx[-1]) + int(sr * pad_end_ms * 0.001) + 1)
    return x[s:e].copy()
