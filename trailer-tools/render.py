import base64
import io
import json
import math
import os
import subprocess
import wave
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

work = Path(os.environ.get("TRAILER_WORK", "/tmp/paper-moon-trailer"))
out = Path(os.environ["TRAILER_OUTPUT"])
out.mkdir(parents=True, exist_ok=True)
shots = json.loads((work / "shots.json").read_text())
W, H, FPS = 1280, 720, 24
gold, ivory, mauve, mint = "#efc18a", "#fff1d8", "#b9aacd", "#c9ddad"
plum, midnight = "#251c2c", "#17141e"
fonts = Path("/usr/share/fonts/truetype/dejavu")

def font(size, serif=False):
    name = "DejaVuSerif-Bold.ttf" if serif else "DejaVuSans.ttf"
    return ImageFont.truetype(str(fonts / name), size)

def stars(draw):
    for i in range(110):
        angle = i * 2.399963
        radius = 38 + (i * 43 % 360)
        x = 965 + math.cos(angle) * radius
        y = 265 + math.sin(angle) * radius
        size = 1 + i % 3
        color = ["#5b4664", "#8c7176", "#b19183"][i % 3]
        draw.polygon([(x, y-size), (x+size, y), (x, y+size), (x-size, y)], fill=color)

def plate():
    img = Image.new("RGB", (W, H), midnight)
    draw = ImageDraw.Draw(img)
    draw.polygon([(0,0),(W,0),(W,155),(970,93),(757,109),(640,53),(452,113),(310,89),(0,157)], fill="#302336")
    draw.polygon([(0,0),(109,0),(63,H),(0,H)], fill="#2f2231")
    draw.polygon([(W,0),(W-96,0),(W-58,H),(W,H)], fill="#2f2231")
    draw.line([(46,77),(1234,77)], fill="#644a53", width=2)
    draw.line([(46,636),(1234,636)], fill="#644a53", width=2)
    return img

def paste_fitted(dest, sample, bounds):
    x0, y0, x1, y1 = bounds
    fitted = ImageOps.contain(sample.convert("RGB"), (x1-x0, y1-y0), Image.Resampling.LANCZOS)
    x = x0 + (x1-x0-fitted.width)//2
    y = y0 + (y1-y0-fitted.height)//2
    ImageDraw.Draw(dest).rounded_rectangle((x-3,y-3,x+fitted.width+2,y+fitted.height+2), radius=4, fill="#7a5d63")
    dest.paste(fitted, (x,y))

def bands(img, chapter, headline, caption, index):
    d = ImageDraw.Draw(img)
    d.text((48, 34), chapter.upper(), fill=gold, font=font(19))
    d.text((1232, 33), "CHOCOCAT’S ADVENTURE", fill=mauve, font=font(15), anchor="ra")
    d.text((48, 647), headline, fill=ivory, font=font(30, serif=True))
    d.text((49, 686), caption, fill=mauve, font=font(17))
    for mark in range(13):
        color = mint if mark <= index else "#4d394e"
        x = 1062 + mark * 12
        d.rounded_rectangle((x, 665, x+7, 670), radius=2, fill=color)

def add_title(img, end=False):
    d = ImageDraw.Draw(img)
    stars(d)
    d.ellipse((850, 131, 1104, 385), fill="#c6a187")
    d.ellipse((841, 116, 1093, 368), fill="#efd1a0")
    d.ellipse((916, 83, 1106, 278), fill="#242031")
    d.arc((808, 79, 1124, 403), start=14, end=299, fill="#765966", width=2)
    d.arc((755, 31, 1178, 456), start=42, end=278, fill="#634859", width=1)
    for i in range(6):
        x = 50 + i * 65
        height = 40 + (i * 13 % 45)
        d.polygon([(x,645),(x+172,645),(x+280,645-height),(x+93,660-height)], fill="#382935")
    d.line([(80, 172), (720, 172)], fill="#624856", width=2)
    d.text((80, 124), "CHOCOCAT’S ADVENTURE", fill=gold, font=font(24))
    d.text((76, 196), "Paper Moon", fill=ivory, font=font(76, serif=True))
    d.text((76, 278), "Theatre", fill=ivory, font=font(76, serif=True))
    if end:
        d.text((80, 420), "Play with a friend", fill=mint, font=font(37, serif=True))
        d.text((80, 479), "SOLO     /     1V1 SURVIVAL     /     DUO SURVIVAL", fill=gold, font=font(17))
        d.text((80, 533), "chococat-combat-testing.up.railway.app", fill=ivory, font=font(22))
        d.text((80, 647), "Gameplay captured from a test build", fill=mauve, font=font(14))
    else:
        d.text((80, 430), "The curtain rises at midnight.", fill=mint, font=font(34, serif=True))
        d.text((80, 493), "A BULLET-HELL SURVIVAL GAME", fill=mauve, font=font(19))
    return img

# Timing is in output seconds. Playwright records moving scenes at up to 20 frames per second.
scenes = [
    ("opening", 6, "", "", ""),
    ("solo-draft", 7, "01 / Build a run", "Pick a weapon. Shape your build.", "Draft weapons, stat boosts, and support gear as you level up."),
    ("solo-fight", 10, "01 / Build a run", "Read the warning. Time your dash.", "Dodge enemy volleys and take on the Brass Crab."),
    ("pact", 7, "01 / Build a run", "Make a pact after a miniboss.", "Take a powerful perk with a tradeoff, or heal with supplies."),
    ("duel-lobby", 7, "02 / 1v1 Survival", "Invite a friend by room code.", "Chococat is Player 1. Keroppi is Player 2."),
    ("duel-fight", 13, "02 / 1v1 Survival", "Same waves. Two arenas.", "Survive longer than your friend in the split-screen duel."),
    ("duel-draft", 9, "02 / 1v1 Survival", "Same cards. Your choice.", "Both players receive the same timed offer and choose independently."),
    ("duel-result", 7, "02 / 1v1 Survival", "Last player standing wins.", "Compare survival times and final builds."),
    ("duo-revive", 10, "03 / Duo Survival", "Hold E to revive your teammate.", "Stay close to bring them back before the downed timer runs out."),
    ("duo-boss", 16, "03 / Duo Survival", "Defend the stage together.", "Share an arena, dodge the Ink Moon, and cover each other."),
    ("duo-draft", 7, "03 / Duo Survival", "Share XP. Build separately.", "One player can focus on damage while the other heals or controls crowds."),
    ("history", 6, "04 / Save your progress", "See how every saved run ended.", "Open your Solo, Duel, and Duo results in Run History."),
    ("workshop", 7, "04 / Save your progress", "Bring Star Charms to the Workshop.", "Spend rewards on permanent upgrades for Saved Solo and Duo."),
    ("closing", 8, "", "", ""),
]
assert sum(scene[1] for scene in scenes) == 120

def run(*args):
    subprocess.run(args, check=True)

segments = []
for i, (name, duration, chapter, headline, caption) in enumerate(scenes):
    img = plate()
    dst = work / f"segment-{i:02}.mp4"
    segments.append(dst)
    scene_path = work / f"plate-{i:02}.png"
    img_path = work / name / "00000.jpg"
    if name in ("opening", "closing"):
        add_title(img, end=name == "closing")
        img.save(scene_path)
        zoom = "1.04-0.04*on/" + str(duration*FPS) if name == "opening" else "1+0.016*on/" + str(duration*FPS)
        run("ffmpeg","-y","-loglevel","error","-i",str(scene_path),"-vf",
            f"scale=2560:1440,zoompan=z='{zoom}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d={duration*FPS}:s={W}x{H}:fps={FPS},fade=type=in:duration=0.4,format=yuv420p",
            "-c:v","libx264","-preset","fast","-crf","20","-t",str(duration),str(dst))
        continue
    if name == "duel-draft":
        d = ImageDraw.Draw(img)
        d.text((55, 91), "CHOCOCAT   /   PLAYER 1", font=font(19), fill=gold)
        d.text((655, 91), "KEROPPI   /   PLAYER 2", font=font(19), fill=mint)
        for side, left in [("p1",48),("p2",648)]:
            sample = Image.open(work / ("duel-draft-" + side) / "00000.jpg")
            paste_fitted(img, sample, (left,120,left+584,619))
        bands(img, chapter, headline, caption, i)
        img.save(scene_path)
    elif shots[name]["count"] == 1:
        paste_fitted(img, Image.open(img_path), (49,88,1231,626))
        bands(img, chapter, headline, caption, i)
        img.save(scene_path)
    else:
        bands(img, chapter, headline, caption, i)
        img.save(scene_path)
        source_seconds = shots[name]["count"]/20
        stretch = duration/source_seconds
        graph = f"[1:v]setpts={stretch:.6f}*PTS,scale=1176:536:force_original_aspect_ratio=decrease,tpad=stop_mode=clone:stop_duration=0.18[v];[0:v][v]overlay=(W-w)/2:89+(536-h)/2:shortest=1,fps={FPS},format=yuv420p"
        run("ffmpeg","-y","-loglevel","error","-loop","1","-framerate",str(FPS),"-i",str(scene_path),
            "-framerate","20","-i",str(work/name/"%05d.jpg"),"-filter_complex_threads","1","-filter_complex",graph,
            "-c:v","libx264","-preset","fast","-crf","20","-t",str(duration),str(dst))
        print("READY", name, duration, flush=True)
        continue
    run("ffmpeg","-y","-loglevel","error","-loop","1","-framerate",str(FPS),"-i",str(scene_path),
        "-vf","format=yuv420p","-c:v","libx264","-preset","fast","-crf","20","-t",str(duration),str(dst))
    print("READY", name, duration, flush=True)

rate, length = 44100, 120
score = np.zeros((rate*length,2), dtype=np.float32)
noise = np.random.default_rng(1694)
beat = 60/112
def tone(start, seconds, midi, volume, voice, pan=0):
    sample = int(start * rate)
    n = min(int(seconds * rate), len(score)-sample)
    if n <= 0:
        return
    t = np.arange(n)/float(rate)
    hz = 440*2**((midi-69)/12)
    phase = 2*math.pi*hz*t
    if voice == "celesta":
        env = (1-np.exp(-105*t))*np.exp(-4.1*t)
        sound = (np.sin(phase) + .17*np.sin(phase*2.01) + .09*np.sin(phase*3.99))*env
    elif voice == "string":
        env = np.minimum(1,t*5)*np.minimum(1,(seconds-t)*3.5)
        sound = (.76*np.sin(phase)+.16*np.sin(phase*2.002)+.08*np.sin(phase*3.004))*env
    elif voice == "drum":
        sound = (np.sin(2*math.pi*(48*t+1.9*(1-np.exp(-20*t))))+.065*noise.standard_normal(n))*np.exp(-16*t)
    else:
        sound = noise.standard_normal(n)*np.exp(-32*t)
    score[sample:sample+n,0] += sound*volume*math.sqrt((1-pan)/2)
    score[sample:sample+n,1] += sound*volume*math.sqrt((1+pan)/2)

chords = [(50,57,62,65), (46,53,58,62), (53,60,65,69), (48,55,60,64),
          (43,55,58,62), (50,57,62,65), (46,53,58,65), (45,57,61,64)]
for bar in range(math.ceil(length/(4*beat))):
    left = bar*4*beat
    chord = chords[(bar if left>24 else bar%4)%len(chords)]
    level = .62 if left<30 else .8 if left<67 else 1.0 if left<103 else .53
    for offset, midi in enumerate(chord):
        tone(left, 4*beat, midi, .045*level, "string", [-.52,-.21,.18,.48][offset])
    for i,key in enumerate([0,2,1,3,2,1,3,2]):
        tone(left+i*beat*.5, 1.05, chord[key]+(12 if key < 2 else 0), .085*level,
             "celesta", -.46 if i%2 else .46)
    if 28 < left < 103:
        for i in (0,2):
            tone(left+i*beat,.28,36,.095*level,"drum")
        for i in (1,3):
            tone(left+i*beat,.15,55,.024*level,"tap",.35)
    if bar%2==0:
        for time_key, add in [(0,0), (1.5,7), (3,12)]:
            tone(left+time_key*beat,.9,chord[2]+12+add,.047*level,"celesta",-.25)

cuts = np.cumsum([scene[1] for scene in scenes[:-1]])
for tick in cuts:
    tone(float(tick), .6, 86 if tick not in (30,66) else 74, .073, "celesta")
    if tick in (30,66,96):
        tone(float(tick), .5, 35, .087, "drum")

fade_in, fade_out = rate, 3*rate
score[:fade_in] *= np.linspace(0,1,fade_in)[:,None]
score[-fade_out:] *= np.linspace(1,0,fade_out)[:,None]
score *= .77/max(.01,float(np.max(np.abs(score))))
with wave.open(str(work/"score.wav"),"wb") as file:
    file.setnchannels(2)
    file.setsampwidth(2)
    file.setframerate(rate)
    file.writeframes((score*32767).astype("<i2").tobytes())

(work/"cuts.txt").write_text("".join(f"file '{p}'\n" for p in segments))
video = out / "Paper-Moon-Theatre-Trailer.mp4"
run("ffmpeg","-y","-loglevel","error","-f","concat","-safe","0","-i",str(work/"cuts.txt"),"-i",str(work/"score.wav"),
    "-c:v","copy","-c:a","aac","-b:a","160k","-t","120","-movflags","+faststart",str(video))
report = json.loads(subprocess.check_output(["ffprobe","-v","error","-show_format","-show_streams","-of","json",str(video)]))
assert 119.8 <= float(report["format"]["duration"]) <= 120.1, report["format"]["duration"]
stream = next(item for item in report["streams"] if item["codec_type"]=="video")
assert (stream["width"],stream["height"],stream["codec_name"])==(W,H,"h264")
assert any(item["codec_type"]=="audio" and item["codec_name"]=="aac" for item in report["streams"])
run("ffmpeg","-v","error","-xerror","-i",str(video),"-f","null","-")
print("TRAILER_VALIDATED", report["format"]["duration"], stream["width"], stream["height"], video.stat().st_size, flush=True)

preview = Image.new("RGB",(640,360))
for index, second in enumerate((3,43,70,83)):
    png = subprocess.check_output(["ffmpeg","-v","error","-ss",str(second),"-i",str(video),
       "-frames:v","1","-vf","scale=320:180","-f","image2pipe","-vcodec","png","-"])
    preview.paste(Image.open(io.BytesIO(png)), ((index%2)*320,(index//2)*180))
encoded = io.BytesIO()
preview.save(encoded, format="JPEG", quality=67)
inline = base64.b64encode(encoded.getvalue()).decode()
for offset in range(0,len(inline),700):
    print("TRAILER_QA",offset,inline[offset:offset+700],flush=True)
