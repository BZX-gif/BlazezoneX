#!/usr/bin/env python3
"""Assemble tutorial slides + narration clips into a single MP4."""
import math, os, re, struct, subprocess, sys, wave
import imageio_ffmpeg

FF = imageio_ffmpeg.get_ffmpeg_exe()
BASE = "tutorial"
SLIDES = f"{BASE}/slides"
AUD = f"{BASE}/audio"
WORK = f"{BASE}/work"
os.makedirs(WORK, exist_ok=True)

def run(cmd, **kw):
    r = subprocess.run(cmd, capture_output=True, text=True, **kw)
    if r.returncode != 0:
        print("FAILED:", " ".join(cmd[:6]), "...")
        print(r.stderr[-2500:])
        sys.exit(1)
    return r

def duration(path):
    r = subprocess.run([FF, "-i", path], capture_output=True, text=True)
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", r.stderr)
    h, mnt, sec = int(m.group(1)), int(m.group(2)), float(m.group(3))
    return h * 3600 + mnt * 60 + sec

# encoder probe (libx264 preferred, mpeg4 fallback)
enc = subprocess.run([FF, "-hide_banner", "-encoders"], capture_output=True, text=True).stdout
VENC = ["-c:v", "libx264", "-preset", "medium", "-crf", "20"] if "libx264" in enc else ["-c:v", "mpeg4", "-q:v", "3"]
print("video encoder:", VENC[1])

segs = []
for i in range(1, 11):
    seg_mp3 = f"{AUD}/seg{i:02d}.mp3"
    seg_png = f"{SLIDES}/slide{i:02d}.png"
    d = duration(seg_mp3)
    out_dur = d + 0.8
    out = f"{WORK}/seg{i:02d}.mp4"
    vf = (f"[0:v]scale=1280:720,fps=30,format=yuv420p,"
          f"fade=t=in:st=0:d=0.35,fade=t=out:st={out_dur - 0.35:.2f}:d=0.35[v];"
          f"[1:a]apad=pad_dur=1,aresample=44100[a]")
    run([FF, "-y", "-loop", "1", "-framerate", "30", "-i", seg_png, "-i", seg_mp3,
         "-filter_complex", vf, "-map", "[v]", "-map", "[a]", "-t", f"{out_dur:.2f}",
         *VENC, "-c:a", "aac", "-b:a", "160k", "-ar", "44100", out])
    segs.append((out, out_dur))
    print(f"seg{i:02d}: audio {d:.2f}s -> video {out_dur:.2f}s")

total = sum(x[1] for x in segs)
print(f"total duration: {total:.1f}s")

lst = f"{WORK}/concat.txt"
with open(lst, "w") as f:
    for out, _ in segs:
        f.write(f"file '{os.path.abspath(out)}'\n")
merged = f"{WORK}/merged.mp4"
run([FF, "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", merged])

# --- soft background pad (Am chord, synthesized) ---
sr = 44100
dur = total + 1.0
freqs = [110.0, 164.81, 220.0, 261.63, 329.63, 440.0]
gains = [0.50, 0.34, 0.28, 0.22, 0.18, 0.10]
frames = bytearray()
peak = 0.0
samples = []
for n in range(int(sr * dur)):
    t = n / sr
    env = min(1.0, t / 2.0) * min(1.0, max(0.0, (dur - t) / 3.0))
    lfo = 0.82 + 0.18 * math.sin(2 * math.pi * 0.08 * t)
    v = sum(g * math.sin(2 * math.pi * fr * t) for fr, g in zip(freqs, gains))
    v += 0.05 * math.sin(2 * math.pi * 880.0 * t) * (0.5 + 0.5 * math.sin(2 * math.pi * 0.13 * t))
    samples.append(v * env * lfo)
peak = max(abs(x) for x in samples) or 1.0
scale = 0.5 / peak
with wave.open(f"{WORK}/music.wav", "wb") as wf:
    wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(sr)
    for v in samples:
        s16 = int(max(-1.0, min(1.0, v * scale)) * 32767)
        frames += struct.pack("<hh", s16, s16)
    wf.writeframes(bytes(frames))
print("music pad rendered")

final = f"{BASE}/blazezonex-signup-login-join-tutorial.mp4"
fc = (f"[1:a]volume=0.25[m];[0:a][m]amix=inputs=2:duration=first:normalize=0,"
      f"afade=t=out:st={max(0.0, total - 1.5):.2f}:d=1.5[a]")
run([FF, "-y", "-i", merged, "-i", f"{WORK}/music.wav",
     "-filter_complex", fc, "-map", "0:v", "-map", "[a]",
     "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "44100",
     "-metadata", "title=BlazeZoneX Tutorial - Sign Up, Log In & Join a Tournament",
     "-metadata", "comment=How to create a BlazeZoneX account, log in, and join a free Free Fire tournament to book your slot.",
     "-movflags", "+faststart", final])
print("final:", final, f"({os.path.getsize(final)/1e6:.1f} MB, {total:.0f}s)")

# poster frame (title slide, fully faded in)
run([FF, "-y", "-ss", "2", "-i", final, "-frames:v", "1", f"{BASE}/poster.png"])
print("poster: tutorial/poster.png")
