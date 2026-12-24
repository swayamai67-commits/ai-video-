"""Plays the MP4 three times in a row and measures the two joins against ordinary frame-to-frame change."""
import subprocess, sys
import numpy as np
from pathlib import Path
root = Path(__file__).resolve().parent.parent
mp4 = sys.argv[2] if len(sys.argv) > 2 else str(root / 'out/marine-drive-loop.mp4')
info = subprocess.run(['ffprobe', '-v', 'error', '-count_frames', '-select_streams', 'v', '-show_entries',
    'stream=codec_name,width,height,r_frame_rate,pix_fmt,nb_read_frames,duration', '-of', 'default=nw=1', mp4], capture_output=True, text=True, check=True).stdout
print(info.strip())
triple = str(Path(sys.argv[1]) / 'triple.mp4')
subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-stream_loop', '2', '-i', mp4, '-c', 'copy', triple], check=True)
w, h = 540, 960
p = subprocess.Popen(['ffmpeg', '-loglevel', 'error', '-i', triple, '-vf', f'scale={w}:{h}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
prev, step, level = None, [], []
while len(b := p.stdout.read(w * h * 3)) == w * h * 3:
    f = np.frombuffer(b, np.uint8).astype(np.int16)
    if prev is not None: step.append(np.abs(f - prev).mean())
    level.append(f.mean()); prev = f
step, level = np.array(step), np.array(level)
ok = 'nb_read_frames=480' in info and 'width=1080' in info and 'height=1920' in info and 'r_frame_rate=30/1' in info and len(level) == 1440
print('frames in triple playback:', len(level))
for k in (479, 959):
    near = np.r_[step[k - 6:k], step[k + 1:k + 7]]
    good = near.min() * 0.85 <= step[k] <= near.max() * 1.15; ok &= good
    print(f'join {k}->{k + 1}: change {step[k]:.3f}, neighbours {near.min():.3f}-{near.max():.3f}, brightness {level[k]:.2f}->{level[k + 1]:.2f}', 'PASS' if good else 'FAIL')
one = step[:480]; med = np.array([np.median(np.take(one, range(i - 5, i + 6), mode='wrap')) for i in range(480)])
i = int((one / med).argmax()); print(f'largest single-frame spike in the loop: {one[i] / med[i]:.2f}x its neighbours, at frame {i}')
sys.exit(0 if ok else 1)
