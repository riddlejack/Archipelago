"""The overview film's sound: a photocopier that keeps time, played by sums alone (no recordings, nobody else's music), over what each place itself
sounds like (film.mjs --sound).

    python tools/film/overview/sound.py CUT.json --places DIR --out sound.wav

The machine is the band. Its lid and rollers are the drums, the scanner's lamp is what rises before a change, and its stepper motor, which hums at
whatever pitch it is driven at, has the tune. 120 to the minute, so every cut in CUT.json falls on a half second.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, sosfilt

RATE = 48000
RNG = np.random.default_rng(1938)  # the year of the first photocopy


def span(s: float) -> np.ndarray:
    return np.arange(int(round(s * RATE))) / RATE


def band(x: np.ndarray, low: float | None, high: float | None, order: int = 2) -> np.ndarray:
    kind = "bandpass" if low and high else "highpass" if low else "lowpass"
    return sosfilt(butter(order, [low, high] if low and high else (low or high), kind, fs=RATE, output="sos"), x)


def noise(s: float) -> np.ndarray:
    return RNG.standard_normal(len(span(s)))


def edges(x: np.ndarray, rise: float, fall: float) -> np.ndarray:
    a, b = max(1, int(rise * RATE)), max(1, int(fall * RATE))
    x = x.copy()
    x[:a] *= np.linspace(0, 1, a) ** 2
    x[-b:] *= np.linspace(1, 0, b) ** 2
    return x


def clunk(hard: float = 1.0) -> np.ndarray:
    """The carriage arriving: a body that gives, a latch, and a little loose plastic."""
    t = span(0.42)
    body = np.sin(2 * np.pi * (47 * t + 38 * (1 - np.exp(-t * 34)) / 34 * 2)) * np.exp(-t * 13)
    knock = band(noise(0.42), 160, 520) * np.exp(-t * 46) * 0.9
    latch = band(noise(0.42), 1700, 5200) * (np.exp(-t * 210) + 0.5 * np.exp(-np.abs(t - 0.021) * 420)) * 0.45
    return hard * (body + knock + latch)


def feed(s: float = 0.23, bright: float = 1.0) -> np.ndarray:
    """A sheet pulled in by the rollers: paper, with the ridges of the roller in it."""
    t = span(s)
    paper = band(noise(s), 1500, 7600) * (0.55 + 0.45 * np.sign(np.sin(2 * np.pi * 61 * t)))
    return edges(paper * np.linspace(0.5, 1, len(t)) * 0.34 * bright, 0.012, 0.05)


def tick(high: float = 1.0) -> np.ndarray:
    t = span(0.05)
    return band(noise(0.05), 3800 * high, 9800) * np.exp(-t * 150) * 0.32


def key(f: float = 1318.5) -> np.ndarray:
    """The button's beep, as small as it is on the real thing."""
    t = span(0.11)
    return edges(np.sin(2 * np.pi * f * t) + 0.18 * np.sin(6 * np.pi * f * t), 0.004, 0.03) * 0.16


def motor(f: float, s: float, bite: float = 1.0, glide: float | None = None) -> np.ndarray:
    """A stepper motor held at a pitch: a pulse for each step, the frame of the machine ringing with it."""
    t = span(s)
    way = np.full(len(t), f) if glide is None else f + (glide - f) * np.clip(t / s, 0, 1) ** 1.4
    turn = np.cumsum(way) / RATE
    x = sum(np.sin(2 * np.pi * k * turn + 0.6 * k) / k**1.25 for k in range(1, 13) if k * f < 9000)
    x += 0.45 * sum(np.sin(2 * np.pi * k * turn * 1.0035) / k**1.35 for k in range(1, 9))
    pluck = np.exp(-t * 5.5) * 0.75 + 0.25
    return edges(band(x, None, 700 + 1900 * bite) * pluck, 0.005, min(0.09, s / 3)) * 0.2


def lamp(s: float) -> np.ndarray:
    """The lamp going over the glass: the carriage's motor up, along and down, the tube's hum, and air."""
    t = span(s)
    u = t / s
    f = 146.8 * (0.5 + 0.5 * np.minimum(1, u * 5)) * (1 - 0.3 * np.clip((u - 0.88) / 0.12, 0, 1))
    turn = np.cumsum(f) / RATE
    whir = sum(np.sin(2 * np.pi * k * turn) / k for k in (1, 2, 3, 4, 6, 8, 12)) * 0.2
    air = band(noise(s), 500, 3800) * 0.1 * np.sin(np.pi * u) ** 0.7
    tube = np.sin(2 * np.pi * 120 * t) * 0.09 + np.sin(2 * np.pi * 2349.3 * t) * 0.02 * np.sin(np.pi * u)
    return edges(whir + air + tube, 0.05, 0.05)


NOTE = {n: i for i, n in enumerate("C C# D D# E F F# G G# A A# B".split())}


def hz(n: str) -> float:
    return 440 * 2 ** ((NOTE[n[:-1]] + 12 * (int(n[-1]) + 1) - 69) / 12)


# four chords, two seconds each: a bass note, and what the arpeggio picks from
CHORDS = [("D2", "D4 F#4 A4 E5"), ("B1", "D4 F#4 B4 C#5"), ("G1", "D4 G4 B4 F#5"), ("A1", "E4 A4 B4 E5")]
PICK = [0, 2, 1, 3, 2, 1, 3, 2]


class Tape:
    def __init__(self, s: float):
        self.x = np.zeros((int(s * RATE) + RATE * 4, 2))

    def put(self, at: float, x: np.ndarray, loud: float = 1.0, side: float = 0.0) -> None:
        i = int(round(at * RATE))
        if x.ndim == 1:
            x = x[:, None] * np.array([np.cos((side + 1) * np.pi / 4), np.sin((side + 1) * np.pi / 4)]) * 1.414
        if i < 0:
            x, i = x[-i:], 0
        n = min(len(x), len(self.x) - i)
        if n > 0:
            self.x[i : i + n] += x[:n] * loud


def room(x: np.ndarray, s: float = 0.5, wet: float = 0.16) -> np.ndarray:
    """A copy room: small and hard."""
    t = span(s)
    echo = np.stack([band(noise(s), 250, 5200) * np.exp(-t * 11) for _ in range(2)], 1)
    echo /= np.sqrt((echo**2).sum(0))
    return x + wet * np.stack([fftconvolve(x[:, c], echo[:, c])[: len(x)] for c in range(2)], 1)


def read(p: Path) -> np.ndarray:
    rate, x = wavfile.read(p)
    assert rate == RATE, p
    return x.astype(np.float64)


def loud(x: np.ndarray) -> float:
    return float(np.sqrt((x**2).mean()) + 1e-9)


def main() -> None:
    ask = argparse.ArgumentParser()
    ask.add_argument("cut")
    ask.add_argument("--places", required=True)
    ask.add_argument("--out", required=True)
    a = ask.parse_args()
    cut = json.loads(Path(a.cut).read_text())
    long, shots = cut["seconds"], cut["shots"]
    drums, tune, air = Tape(long), Tape(long), Tape(long)

    # what each place sounds like by itself; the first 3 s of a file are its run-up
    for s in shots:
        f = Path(a.places) / f"{s.get('sound', s['name'])}.wav"
        if s.get("sound") == "none" or not f.exists():
            continue
        x, pre, much = read(f), 3.0, s["to"] - s["from"]
        x = x[int((pre + s.get("into", 0) - 0.03) * RATE) : int((pre + s.get("into", 0) + much + 0.03) * RATE)]
        air.put(s["from"] - 0.03, np.stack([edges(x[:, c], 0.03, 0.05) for c in range(2)], 1) * (s.get("air", 0.075) / loud(x)))

    for at, much in cut["lamps"]:
        drums.put(at, lamp(much), 0.9)
        drums.put(at + much, clunk(), 0.62)
    for at in cut.get("keys", []):
        drums.put(at, key(), 0.8)
    for at, f in cut.get("tones", []):
        drums.put(at, key(hz(f)), 0.9, 0.2)
        drums.put(at, feed(0.16), 0.55, -0.2)
    for at in cut.get("stamps", []):
        drums.put(at, clunk(), 0.6)
        drums.put(at + 0.02, feed(0.3), 0.8)

    cuts = {round(s["from"] * 4) for s in shots}
    for b0, b1, kind in cut["band"]:
        n0, n1 = round(b0 * 8), round(b1 * 8)  # sixteenths
        for n in range(n0, n1):
            at, beat, six = n / 8, n % 16, n % 16
            bass, top = CHORDS[int(at // 2) % 4]
            top = top.split()
            left = b1 - at  # a breath before what comes next
            if kind != "hold" and b1 - b0 > 5 and left <= 0.5 and kind == "full":
                if six % 2 == 0:
                    drums.put(at, feed(0.1, 0.6 + (0.5 - left)), 0.9)
                continue
            if kind in ("full", "first", "ticks") and six % 2 == 0:
                drums.put(at, tick(1 if six % 4 else 1.4), 0.62 if six % 4 else 0.36, 0.35)
            if kind in ("full", "first"):
                if beat in ((0, 6, 8) if kind == "full" else (0, 8)):
                    drums.put(at, clunk(), 0.62 if round(at * 4) in cuts and beat == 0 else 0.44)
                if beat in (4, 12) or (kind == "full" and n % 32 == 31):
                    drums.put(at, feed(), 0.95, -0.25)
                if beat in (0, 3, 6, 8, 11, 14):
                    tune.put(at, motor(hz(bass) * (2 if beat in (3, 11) else 1), 0.24, 0.35), 0.85)
            if kind in ("full", "rise") and six % 2 == 0:
                grow = 1 if kind == "full" else 0.35 + 0.65 * (at - b0) / (b1 - b0)
                pick = PICK[(six // 2 + (3 if n // 32 % 2 else 0)) % 8]
                tune.put(at, motor(hz(top[pick]), 0.2, 0.55 * grow), 0.42 * grow, 0.45 if six % 4 else -0.45)
                if kind == "full" and n // 64 % 2 and beat in (2, 10, 14):
                    tune.put(at, motor(hz(top[3 - pick % 2]) * 2, 0.3, 0.4), 0.2, -0.6)
            if kind in ("hold", "rise") and n % 16 == 0:
                for j, q in enumerate([bass, *top[:3]]):
                    tune.put(at, edges(motor(hz(q), min(2.1, b1 - at + 0.1), 0.12), 0.35, 0.3), 0.36, (j - 1.5) / 2.5)
    # the last sheet
    drums.put(cut["end"], clunk(), 0.6)
    drums.put(cut["end"] + 0.12, feed(0.5), 0.9)
    for j, q in enumerate("D2 A3 D4 F#4 A4".split()):
        tune.put(cut["end"], edges(motor(hz(q), 2.4, 0.25), 0.01, 1.6), 0.5, (j - 2) / 4)

    # the places step back a little under each knock
    n = len(air.x)
    hit = np.abs(drums.x).max(1)
    pace = 1 - np.exp(-1 / (0.09 * RATE))
    level = sosfilt(np.array([[pace, 0, 0, 1, pace - 1, 0]]), hit)
    x = room(drums.x, wet=0.2) + room(tune.x, wet=0.26) + air.x * (1 / (1 + 2.2 * level))[:, None]
    x = x[: int(long * RATE)]
    x -= x.mean(0)
    x = np.tanh(x * cut.get("gain", 1.25)) / np.tanh(1.25 * 1.6)
    x *= min(1.0, 0.89 / np.abs(x).max())
    x[-int(0.25 * RATE) :] *= np.linspace(1, 0, int(0.25 * RATE))[:, None]
    wavfile.write(a.out, RATE, (np.clip(x, -1, 1) * 32767).astype(np.int16))
    print(f"{long} s, peak {np.abs(x).max():.2f}, over all {20 * np.log10(loud(x)):.1f} dB; by five seconds:", " ".join(f"{20 * np.log10(loud(x[i * RATE : (i + 5) * RATE])):.0f}" for i in range(0, int(long), 5)))


if __name__ == "__main__":
    main()
