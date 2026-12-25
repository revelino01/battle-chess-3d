"""The two sounds of the bishop's meteor, made from numbers alone: no recording is used.

    python3 tools/sound/meteor.py          # needs numpy and ffmpeg

rumble.mp3  a rising roar, 2.3 seconds, loudest just before the blow
impact.mp3  a deep blow with falling debris, 1.7 seconds
"""
import pathlib
import subprocess

import numpy as np

RATE = 44100
OUT = pathlib.Path(__file__).resolve().parents[2] / 'public' / 'sounds'


def band(noise, low, high):
    """Noise between two pitches; both may change with time (then it is cut into short overlapping pieces)."""
    size = 2048
    hop = size // 4
    window = np.hanning(size)
    out = np.zeros(len(noise) + size)
    pitch = np.fft.rfftfreq(size, 1 / RATE)
    for start in range(0, len(noise), hop):
        piece = np.zeros(size)
        part = noise[start:start + size]
        piece[:len(part)] = part
        lo, hi = (float(np.interp(start, np.linspace(0, len(noise), len(np.atleast_1d(v))), np.atleast_1d(v))) for v in (low, high))
        keep = 1 / (1 + (lo / np.maximum(pitch, 1)) ** 4) / (1 + (pitch / hi) ** 4)
        out[start:start + size] += np.fft.irfft(np.fft.rfft(piece * window) * keep) * window
    return out[:len(noise)] / 1.5


def tone(pitch):
    return np.sin(2 * np.pi * np.cumsum(pitch) / RATE)


def rumble():
    rng = np.random.default_rng(11)
    t = np.arange(int(2.3 * RATE)) / RATE
    k = t / t[-1]
    noise = rng.normal(size=len(t))
    rise = 0.05 + 0.95 * k ** 2.2
    shiver = 1 + 0.35 * np.sin(2 * np.pi * np.cumsum(9 + 16 * k) / RATE)
    low = band(noise, [28, 40], [110, 160, 420]) * 2.4 * shiver
    air = band(rng.normal(size=len(t)), [220, 500, 900], [500, 1500, 4200]) * (0.10 + 0.9 * k ** 3)
    deep = tone(36 + 44 * k ** 1.6) * 0.55 + tone((36 + 44 * k ** 1.6) * 1.505) * 0.22
    ends = np.minimum(1, t / 0.12) * np.minimum(1, (t[-1] - t) / 0.10)
    return (low + air + deep) * rise * ends


def impact():
    rng = np.random.default_rng(23)
    t = np.arange(int(1.7 * RATE)) / RATE
    body = tone(30 + 95 * np.exp(-t * 16)) * np.exp(-t * 4.2) * 1.3
    second = tone(52 + 60 * np.exp(-t * 22)) * np.exp(-t * 7.5) * 0.6
    crack = band(rng.normal(size=len(t)), 300, 6500) * np.exp(-t * 34) * 1.6
    roll = band(rng.normal(size=len(t)), 45, [900, 380, 200]) * (np.exp(-t * 3.4) * 1.9)
    stones = np.zeros(len(t))
    for when in np.sort(rng.uniform(0.10, 1.25, 34)):
        start = int(when * RATE)
        n = int(0.035 * RATE)
        s = np.arange(n) / RATE
        part = np.sin(2 * np.pi * rng.uniform(260, 1500) * s) * np.exp(-s * 160) * rng.normal(1, 0.3) + rng.normal(size=n) * np.exp(-s * 260) * 0.5
        stones[start:start + n] += part[:len(stones) - start] * 0.20 * np.exp(-when * 1.6)
    ends = np.minimum(1, t / 0.002) * np.minimum(1, (t[-1] - t) / 0.25)
    return np.tanh((body + second + crack + roll + stones) * 1.25) * ends


def write(name, wave):
    wave = wave / np.abs(wave).max() * 0.89
    data = (wave * 32767).astype('<i2').tobytes()
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '64k', str(OUT / f'{name}.mp3')], input=data, check=True)
    print(name, f'{len(wave) / RATE:.2f} s', (OUT / f'{name}.mp3').stat().st_size, 'bytes')


if __name__ == '__main__':
    write('rumble', rumble())
    write('impact', impact())
