#!/usr/bin/env python3
"""Original synthesized underscore for the Glory Trail ad.

100% copyright-free: every sound is generated here with NumPy (no samples,
no third-party music). 105 BPM to match the existing cut grid — quiet
pad/pluck build for 12s, riser into a drop at exactly 12.0s, warm plateau
(pad + pluck melody + soft pulse) to 47s, 3s fade-out. Progression
Am - F - C - G; original pentatonic pluck motif.

  make_track(path, total_seconds=50.0, sr=48000)
"""
import math, wave
import numpy as np

BPM = 105.0
BEAT = 60.0 / BPM
DROP_T = 12.0

CHORDS = [(55.00, (0, 3, 7)), (43.65, (0, 4, 7)), (65.41, (0, 4, 7)), (49.00, (0, 4, 7))]  # Am F C G
PENTA = [440.0, 523.25, 587.33, 659.25, 783.99, 880.0]
MOTIF = [(0, 4, .20), (1, 2, .15), (2, 0, .17), (3, 2, .13),
         (4, 4, .19), (5, 5, .21), (6, 4, .15), (7, 2, .14)]


def make_track(path, total=50.0, sr=48000):
    n = int(total * sr)
    buf = np.zeros(n, dtype=np.float64)
    rng = np.random.default_rng(11)
    bar = 4 * BEAT

    def add(sig, t0, amp=1.0):
        s = int(t0 * sr); e = min(n, s + len(sig))
        if s >= n or e <= s: return
        buf[s:e] += sig[:e - s] * amp

    def env_edges(L, atk_s=0.45, rel_s=0.85):
        e = np.ones(L)
        a = int(atk_s * sr); r = int(rel_s * sr)
        if a > 0: e[:a] = np.linspace(0, 1, a) ** 2
        if r > 0: e[-r:] = np.linspace(1, 0, r) ** 2
        return e

    # ---- warm pad, one chord per bar (overlapping tails) ----
    seg_len = int((bar + 1.0) * sr)
    tt = np.arange(seg_len) / sr
    env = env_edges(seg_len)
    nbar = int(math.ceil(total / bar)) + 1
    for b in range(nbar):
        root, semis = CHORDS[b % 4]
        sig = np.zeros(seg_len)
        for semi in semis:
            f0 = root * 4 * (2 ** (semi / 12.0))  # pad octave ~220-330 Hz
            for det in (1.0, 1.0018):
                for k in range(1, 6):
                    sig += np.sin(2 * np.pi * f0 * det * k * tt + b) / (k ** 1.4)
        sig = np.convolve(sig, np.ones(9) / 9, mode="same")  # lowpass
        add(sig * env * 0.16, b * bar)

    # ---- pluck melody (original motif, 2-bar loop) ----
    def pluck(t0, freq, amp):
        L = int(0.42 * sr); x = np.arange(L) / sr
        sig = (np.sin(2 * np.pi * freq * x) + 0.45 * np.sin(2 * np.pi * freq * 2 * x)
               + 0.18 * np.sin(2 * np.pi * freq * 3 * x)) * np.exp(-x * 7.5)
        add(sig, t0, amp)

    def bass_note(t0, freq, dur, amp):
        L = int(dur * sr); x = np.arange(L) / sr
        sig = np.sin(2 * np.pi * freq * x) + 0.35 * np.sin(2 * np.pi * freq * 2 * x)
        env = np.clip(x / 0.02, 0, 1) * np.exp(-x * 1.6)
        add(sig * env, t0, amp)

    # ---- drums ----
    def kick(t0, amp):
        L = int(0.26 * sr); x = np.arange(L) / sr
        f = 44 + 105 * np.exp(-x * 20)
        add(np.sin(2 * np.pi * np.cumsum(f) / sr) * np.exp(-x * 8), t0, amp)

    def noise_hit(t0, amp, dur, hp=True):
        L = int(dur * sr)
        sig = rng.standard_normal(L)
        if hp: sig = np.diff(np.concatenate([[0], sig]))
        x = np.arange(L) / sr
        add(sig * np.exp(-x * (18 if dur < 0.1 else 9)), t0, amp)

    total_beats = int(total / BEAT)
    for b in range(total_beats):
        t0 = b * BEAT
        root = CHORDS[(b // 4) % 4][0]
        drop = t0 >= DROP_T - 1e-9
        # bass pulse
        if drop:
            bass_note(t0, root * (2 if (b % 8) in (0, 3, 6) else 1), BEAT * 0.9, 0.34)
            kick(t0, 0.55)
            if b % 2 == 1: noise_hit(t0, 0.30, 0.18)          # soft snare
            noise_hit(t0 + BEAT / 2, 0.15, 0.05)              # offbeat hat
            if b % 4 == 0: noise_hit(t0, 0.08, 0.05)
            if b % 4 == 3: noise_hit(t0 + BEAT / 2, 0.16, 0.24, hp=False)  # open hat
        else:
            if b % 4 == 0:
                bass_note(t0, root, bar * 0.95, 0.20)
                kick(t0, 0.28)
        # melody: 2-bar motif loop, sparse in build, full in plateau
        step = b % 8
        for (mb, note_idx, amp) in MOTIF:
            if mb == step:
                gain = 1.0 if drop else 0.62
                pluck(t0, PENTA[note_idx], amp * gain)

    # ---- riser into the drop + impact ----
    L = int(1.15 * sr); x = np.arange(L) / sr
    riser = rng.standard_normal(L) * (x / (L / sr)) ** 2 * 0.30
    riser = np.diff(np.concatenate([[0], riser]))
    tone = np.sin(2 * np.pi * (170 + 1250 * (x / (L / sr)) ** 2) * x) * (x / (L / sr)) ** 2 * 0.10
    add(riser + tone, DROP_T - 1.15)
    Li = int(0.7 * sr); xi = np.arange(Li) / sr
    f = 120 * np.exp(-xi * 4) + 34
    add(np.sin(2 * np.pi * np.cumsum(f) / sr) * np.exp(-xi * 5), DROP_T, 0.85)

    # ---- soft whooshes under later morphs ----
    for wt in (19.25, 24.25, 32.25, 40.25, 46.1):
        Lw = int(0.55 * sr); xw = np.arange(Lw) / sr
        e = np.sin(np.pi * xw / (Lw / sr)) ** 2
        sig = np.diff(np.concatenate([[0], rng.standard_normal(Lw)])) * e
        add(sig, wt - 0.27, 0.16)

    # ---- master: soft clip, peak norm, fades, gentle stereo widening ----
    buf = np.tanh(buf * 1.12)
    peak = np.max(np.abs(buf)) or 1.0
    buf *= 0.90 / peak
    fi = int(0.25 * sr)
    buf[:fi] *= np.linspace(0.15, 1.0, fi)
    fo = int(3.0 * sr)
    buf[-fo:] *= np.linspace(1.0, 0.04, fo)
    left = buf
    right = np.concatenate([np.zeros(210), buf[:-210]]) * 0.96
    pcm = np.stack([left, right], axis=1)
    pcm = (np.clip(pcm, -1, 1) * 32767).astype("<i2")
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())
    rms = float(np.sqrt(np.mean(left ** 2)))
    print(f"synth track -> {path} dur={len(left)/sr:.2f}s peak={np.max(np.abs(left)):.2f} rms={rms:.3f}")
    return path
