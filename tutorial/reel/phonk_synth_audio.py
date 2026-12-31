#!/usr/bin/env python3
"""Original synthesized PHONK underscore for the Into The Arena ad.

100% copyright-free: no samples, no third-party music — every sound is
generated with NumPy. Dark phonk flavour at the film's locked 105 BPM
(grid-compatible with the existing cuts): Am-Am-F-G loop, Memphis-style
cowbell pluck riff (original motif), long 808 sub bass, four-on-the-floor
kick + clap from the 12.0s drop, hi-hat rolls, vinyl crackle bed, riser
into the drop, soft whooshes under morphs, 3s fade-out.

  make_phonk(path, total_seconds=50.0, sr=48000)
"""
import math, wave
import numpy as np

BPM = 105.0
BEAT = 60.0 / BPM
DROP_T = 12.0
BARS = [(55.00, (0, 3, 7)), (55.00, (0, 3, 7)), (43.65, (0, 4, 7)), (49.00, (0, 4, 7))]  # Am Am F G
SCALE = [0, 3, 5, 7, 10, 12, 15, 17]  # minor, from A3
# original 2-bar cowbell riff, eighth-note steps (None = rest)
RIFF = [12, None, 7, 10, None, 7, 5, None, 3, None, 5, 7, None, 10, 12, 10]
RIFF_B = [12, None, 15, 12, 10, None, 7, None, 5, None, 7, 10, None, 7, 5, 3]


def make_phonk(path, total=50.0, sr=48000):
    n = int(total * sr)
    buf = np.zeros(n, dtype=np.float64)
    rng = np.random.default_rng(23)
    bar = 4 * BEAT

    def add(sig, t0, amp=1.0):
        s = int(t0 * sr); e = min(n, s + len(sig))
        if s >= n or e <= s: return
        buf[s:e] += sig[:e - s] * amp

    def cowbell(t0, freq, amp):
        L = int(0.30 * sr); x = np.arange(L) / sr
        sig = (np.sin(2 * np.pi * freq * x) * 0.55
               + np.sin(2 * np.pi * freq * 1.48 * x) * 0.32
               + np.sin(2 * np.pi * freq * 2.09 * x) * 0.20) * np.exp(-x * 13)
        add(sig, t0, amp)

    def bass808(t0, freq, dur, amp, slide_from=1.6):
        L = int(dur * sr); x = np.arange(L) / sr
        f = freq * (1 + (slide_from - 1) * np.exp(-x * 9))
        sig = np.sin(2 * np.pi * np.cumsum(f) / sr)
        sig = np.tanh(sig * 1.6) * 0.8
        env = np.clip(x / 0.015, 0, 1) * np.exp(-x * 1.1)
        add(sig * env, t0, amp)

    def kick(t0, amp):
        L = int(0.26 * sr); x = np.arange(L) / sr
        f = 42 + 112 * np.exp(-x * 20)
        add(np.sin(2 * np.pi * np.cumsum(f) / sr) * np.exp(-x * 8), t0, amp)

    def hat(t0, amp, dur=0.05):
        L = int(dur * sr); x = np.arange(L) / sr
        sig = np.diff(np.concatenate([[0], rng.standard_normal(L)]))
        add(sig * np.exp(-x * (26 if dur < 0.1 else 7)), t0, amp)

    def clap(t0, amp):
        L = int(0.22 * sr); x = np.arange(L) / sr
        sig = np.diff(np.concatenate([[0], rng.standard_normal(L)])) * np.exp(-x * 12)
        sig += np.sin(2 * np.pi * 185 * x) * np.exp(-x * 16) * 0.5
        add(sig, t0, amp)

    # ---- dark pad bed (quiet, under everything) ----
    seg_len = int((bar + 0.9) * sr); tt = np.arange(seg_len) / sr
    env = np.ones(seg_len)
    a = int(0.5 * sr); r = int(0.9 * sr)
    env[:a] = np.linspace(0, 1, a) ** 2; env[-r:] = np.linspace(1, 0, r) ** 2
    nbar = int(math.ceil(total / bar)) + 1
    for b in range(nbar):
        root, semis = BARS[b % 4]
        sig = np.zeros(seg_len)
        for semi in semis:
            f0 = root * 4 * (2 ** (semi / 12.0))
            for k in range(1, 5):
                sig += np.sin(2 * np.pi * f0 * k * tt + b * 0.7) / (k ** 1.5)
        sig = np.convolve(sig, np.ones(11) / 11, mode="same")
        add(sig * env, b * bar, 0.085)

    # ---- vinyl crackle bed ----
    crackle = rng.standard_normal(n) * 0.006
    pops = rng.integers(0, n, size=900)
    crackle[pops] += rng.standard_normal(900) * 0.05
    buf += np.convolve(crackle, np.ones(3) / 3, mode="same")

    # ---- arrangement ----
    total_beats = int(total / BEAT)
    for b in range(total_beats):
        t0 = b * BEAT
        bar_idx = b // 4
        root = BARS[bar_idx % 4][0]
        drop = t0 >= DROP_T - 1e-9
        # 808 pattern: long slide on bar start, octave blip mid-bar (drop only)
        if b % 4 == 0:
            bass808(t0, root, bar * 0.92, 0.52 if drop else 0.30)
        if drop and b % 4 == 2:
            bass808(t0, root * 2, BEAT * 0.7, 0.30, slide_from=1.25)
        if drop:
            kick(t0, 0.60)
            if b % 2 == 1: clap(t0, 0.34)
            hat(t0 + BEAT / 2, 0.15)                       # offbeat hat
            hat(t0, 0.07)
            if b % 4 == 3: hat(t0 + BEAT / 2, 0.13, dur=0.22)  # open hat
            if b % 8 == 7:                                  # hi-hat roll into next bar
                for k in range(8):
                    hat(t0 + BEAT * 0.5 + k * BEAT * 0.0625, 0.08 + k * 0.014)
        else:
            if b % 4 == 0: kick(t0, 0.30)
            if b % 2 == 1: hat(t0, 0.06)
        # cowbell riff (2-bar loop), sparse in build
        step = b % 16
        semi = (RIFF if (bar_idx // 2) % 2 == 0 else RIFF_B)[step % 16] if step < 16 else None
        # riff is per-eighth: schedule on eighth steps
        e8 = int(round(t0 / (BEAT / 2)))
        riff = RIFF if ((e8 // 16) % 2 == 0) else RIFF_B
        semi = riff[e8 % 16]
        if semi is not None and (drop or e8 % 2 == 0):
            f = 220.0 * (2 ** (semi / 12.0)) * (2 if (drop and e8 % 16 >= 8) else 1)
            cowbell(t0, f, 0.20 if drop else 0.13)

    # ---- riser + impact at the drop (12.0s) ----
    L = int(1.15 * sr); x = np.arange(L) / sr
    riser = np.diff(np.concatenate([[0], rng.standard_normal(L)])) * (x / (L / sr)) ** 2 * 0.28
    add(riser, DROP_T - 1.15)
    Li = int(0.7 * sr); xi = np.arange(Li) / sr
    f = 120 * np.exp(-xi * 4) + 34
    add(np.sin(2 * np.pi * np.cumsum(f) / sr) * np.exp(-xi * 5), DROP_T, 0.8)

    # ---- soft whooshes under morphs ----
    for wt in (19.25, 24.25, 32.25, 40.25, 46.1):
        Lw = int(0.55 * sr); xw = np.arange(Lw) / sr
        e = np.sin(np.pi * xw / (Lw / sr)) ** 2
        add(np.diff(np.concatenate([[0], rng.standard_normal(Lw)])) * e, wt - 0.27, 0.13)

    # ---- master ----
    buf = np.tanh(buf * 1.18)
    peak = np.max(np.abs(buf)) or 1.0
    buf *= 0.90 / peak
    fi = int(0.2 * sr); buf[:fi] *= np.linspace(0.15, 1.0, fi)
    fo = int(3.0 * sr); buf[-fo:] *= np.linspace(1.0, 0.04, fo)
    right = np.concatenate([np.zeros(190), buf[:-190]]) * 0.96
    pcm = (np.clip(np.stack([buf, right], axis=1), -1, 1) * 32767).astype("<i2")
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())
    print(f"phonk synth -> {path} dur={len(buf)/sr:.2f}s peak={np.max(np.abs(buf)):.2f} rms={float(np.sqrt(np.mean(buf**2))):.3f}")
    return path
