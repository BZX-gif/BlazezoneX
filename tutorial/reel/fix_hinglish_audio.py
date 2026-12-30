#!/usr/bin/env python3
"""Hinglish Reel voice fix v2 (audio-only): phrase-level levelling, presence EQ,
gentle compression, no soft-clip saturation, lower/steadier music bed
with gentler ducking. Video stream is copied; only audio is replaced.

  python3 fix_hinglish_audio.py [src.mp4] [out.mp4]
Output: hinglish/voicefix-tmp.mp4 by default (verify, then move over the
canonical reel file).
"""
import os, sys, json, subprocess, wave
sys.path.insert(0, os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ultra")))
import build_ultra as B
import numpy as np

BASE = os.path.dirname(os.path.abspath(__file__))
HING = os.path.join(BASE, "hinglish")
B.AUD = os.path.join(HING, "audio")  # Hinglish narration clips (voice-01)
WORK = os.path.join(HING, "voicefix-work")
os.makedirs(WORK, exist_ok=True)
SR = B.SR
SRC_REEL = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(BASE), "blazezonex-tutorial-reel-ultra-4k-hinglish.mp4")
TMP_OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HING, "voicefix-tmp.mp4")

def frame_rms(x, win=480):
    n = len(x) // win
    return np.sqrt(np.mean(x[:n * win].astype(np.float64).reshape(n, win) ** 2, axis=1) + 1e-12)

def utterances(x):
    """Utterance sample-ranges separated by >=0.25s low-energy gaps."""
    fr = frame_rms(x)
    act = fr > 0.015
    runs = []
    i = 0
    while i < len(act):
        if act[i]:
            j = i
            while j < len(act) and act[j]: j += 1
            runs.append([i, j]); i = j
        else: i += 1
    merged = []
    for r in runs:
        if merged and r[0] - merged[-1][1] < 25: merged[-1][1] = r[1]
        else: merged.append(list(r))
    return [(a * 480, b * 480) for a, b in merged if (b - a) * 480 >= int(0.12 * SR)]

def utt_rms_db(x, utts):
    return np.array([20 * np.log10(np.sqrt(np.mean(x[a:b].astype(np.float64) ** 2)) + 1e-12) for a, b in utts])

def hf_ratio_db(x):
    """Energy in 3-8 kHz relative to total, on loud chunks (dB)."""
    win = 8192
    tot = hf = 0.0
    freqs = np.fft.rfftfreq(win, 1 / SR)
    band = (freqs >= 3000) & (freqs <= 8000)
    for i in range(0, len(x) - win, win * 4):
        c = x[i:i + win].astype(np.float64)
        if np.sqrt(np.mean(c ** 2)) < 0.03: continue
        p = np.abs(np.fft.rfft(c * np.hanning(win))) ** 2
        tot += p.sum(); hf += p[band].sum()
    return 10 * np.log10(hf / max(tot, 1e-12))

def write_wav(path, arr, channels=1):
    pcm = (np.clip(arr, -1, 1) * 32767).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(channels); wf.setsampwidth(2); wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())

def main():
    clips = B.load_clips()
    infos, total = B.layout(clips)
    voice = np.zeros(int((total + 2.5) * SR), np.float32)
    for info, cl in zip(infos, clips):
        s = int(info["voice_at"] * SR)
        voice[s:s + len(cl["arr"])] += cl["arr"]
    # ---- phrase-level levelling ----
    utts = utterances(voice)
    before_db = utt_rms_db(voice, utts)
    target = np.median(before_db)
    gains_db = np.clip(target - before_db, -7, 7)
    print(f"utterances: {len(utts)} | RMS spread before: std {before_db.std():.2f} dB, "
          f"range {before_db.min():.1f}..{before_db.max():.1f} dB | median {target:.1f} dB")
    anchors_x = [0]; anchors_g = [gains_db[0]]
    for (a, b), g in zip(utts, gains_db):
        anchors_x += [a, b]; anchors_g += [g, g]
    anchors_x += [len(voice)]; anchors_g += [gains_db[-1]]
    genv = 10 ** (np.interp(np.arange(len(voice)), anchors_x, anchors_g) / 20.0)
    voice_lv = (voice * genv).astype(np.float32)
    after_db = utt_rms_db(voice_lv, utts)
    print(f"utterance RMS spread after levelling: std {after_db.std():.2f} dB, "
          f"range {after_db.min():.1f}..{after_db.max():.1f} dB")
    hf_before = hf_ratio_db(voice_lv)
    # ---- voice EQ + compression (ffmpeg) ----
    raw = os.path.join(WORK, "voice_raw.wav")
    proc = os.path.join(WORK, "voice_proc.wav")
    write_wav(raw, voice_lv, 1)
    af = ("highpass=f=70,"
          "equalizer=f=2800:width_type=o:width=1.1:g=3.2,"
          "equalizer=f=6200:width_type=o:width=1.3:g=2.2,"
          "highshelf=frequency=9500:gain=1.5,"
          "acompressor=threshold=-19dB:ratio=2.8:attack=4:release=170:knee=2,"
          "alimiter=limit=0.92")
    r = subprocess.run([B.FF, "-y", "-i", raw, "-af", af, "-ar", str(SR), proc],
                       capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stderr[-2500:]); sys.exit(1)
    voice_p = B.decode_clip(proc)
    hf_after = hf_ratio_db(voice_p)
    print(f"presence (3-8kHz energy): before {hf_before:.1f} dB -> after {hf_after:.1f} dB "
          f"({hf_after - hf_before:+.1f} dB)")
    # ---- music (lower, steadier) + gentle ducking ----
    music = B.synth_music(total) * np.float32(0.5)
    n = min(len(voice_p), len(music))
    voice_p, music = voice_p[:n], music[:n]
    env = B.box_smooth(np.abs(voice_p), int(0.50 * SR))
    red = 1.0 / (1.0 + (env / 0.09) * 1.15)
    gain = np.clip(B.box_smooth(red, int(0.45 * SR)), 0.40, 1.0).astype(np.float32)
    music = music * gain[:, None]
    master = np.column_stack([voice_p, voice_p]) * np.float32(0.95) + music
    peak = np.max(np.abs(master)) or 1.0
    master *= np.float32(0.86 / peak)
    fi = int(0.30 * SR)
    master[:fi] *= np.linspace(0.25, 1.0, fi, dtype=np.float32)[:, None]
    fo = int(1.8 * SR)
    master[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)[:, None]
    mix = os.path.join(WORK, "mix_v2.wav")
    write_wav(mix, master, 2)
    # ---- loudnorm two-pass ----
    mastered = os.path.join(WORK, "mastered_v2.wav")
    r1 = subprocess.run([B.FF, "-i", mix, "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json",
                         "-f", "null", "-"], capture_output=True, text=True)
    measured = None
    j = r1.stderr[r1.stderr.rfind("{"):] if "{" in r1.stderr else ""
    try: measured = json.loads(j[:j.rfind("}") + 1])
    except Exception: measured = None
    if measured and "input_i" in measured:
        af2 = ("loudnorm=I=-14:TP=-1.5:LRA=11:"
               f"measured_I={measured['input_i']}:measured_TP={measured['input_tp']}:"
               f"measured_LRA={measured['input_lra']}:measured_thresh={measured['input_thresh']}:"
               f"offset={measured['target_offset']}:linear=true")
        print(f"loudnorm pass1: I={measured['input_i']} TP={measured['input_tp']} LRA={measured['input_lra']}")
    else:
        af2 = "loudnorm=I=-14:TP=-1.5:LRA=11"; print("loudnorm: single-pass fallback")
    r = subprocess.run([B.FF, "-y", "-i", mix, "-af", af2, "-ar", str(SR), mastered],
                       capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stderr[-2500:]); sys.exit(1)
    # ---- mux: copy video, new audio ----
    r = subprocess.run([B.FF, "-y", "-i", SRC_REEL, "-i", mastered,
                        "-map", "0:v", "-map", "1:a", "-c:v", "copy",
                        "-c:a", "aac", "-b:a", "256k", "-ar", str(SR), "-t", f"{total:.2f}",
                        "-metadata", "title=BlazeZoneX Tutorial - Sign Up, Log In & Join a Tournament (Reel Ultra 4K - Hinglish)",
                        "-movflags", "+faststart", TMP_OUT], capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stderr[-2500:]); sys.exit(1)
    print("TMP_OUT", TMP_OUT, f"{os.path.getsize(TMP_OUT)/1e6:.1f} MB", f"dur target {total:.2f}s")

if __name__ == "__main__":
    main()
