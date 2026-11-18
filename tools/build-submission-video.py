"""Build an edited walkthrough from actual Reddit UI captures made with CUA."""
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1] / 'assets' / 'submission'
timeline = json.loads((ROOT / 'timeline.json').read_text())
font = '/System/Library/Fonts/Supplemental/Arial.ttf'
captions = {}
for frame in timeline:
    text = frame['caption']
    if text not in captions:
        path = ROOT / f'caption-{len(captions):02}.png'
        subprocess.run(['magick', '-size', '1500x80', 'xc:#fff4df', '-font', font,
                        '-pointsize', '32', '-fill', '#594671', '-gravity', 'center',
                        '-annotate', '0', text, str(path)], check=True)
        captions[text] = path

def concat_file(path, rows):
    lines = ['ffconcat version 1.0']
    for file, seconds in rows:
        lines += [f"file '{file}'", f'duration {seconds:.3f}']
    lines += [f"file '{rows[-1][0]}'"]
    path.write_text('\n'.join(lines) + '\n')

concat_file(ROOT / 'gameplay.ffconcat', [(ROOT/'frames'/f['file'],f['seconds']) for f in timeline])
concat_file(ROOT / 'captions.ffconcat', [(captions[f['caption']],f['seconds']) for f in timeline])
duration = sum(f['seconds'] for f in timeline)
subprocess.run(['ffmpeg','-y','-loglevel','error','-safe','0','-i',str(ROOT/'gameplay.ffconcat'),
    '-safe','0','-i',str(ROOT/'captions.ffconcat'), '-filter_complex',
    '[0:v]fps=30,setsar=1[game];[1:v]fps=30[caption];[game][caption]overlay=0:920,scale=1200:800,format=yuv420p[out]',
    '-map','[out]','-t',str(duration),'-c:v','libx264','-preset','medium','-crf','20',
    '-movflags','+faststart',str(ROOT/'demo.mp4')],check=True)

# A 12-second silent 3:2 catalog loop. Actual scan, choice, and map screens.
feature = [timeline[13],timeline[32],timeline[40]]
concat_file(ROOT/'featuring.ffconcat',[(ROOT/'frames'/f['file'],4) for f in feature])
subprocess.run(['ffmpeg','-y','-loglevel','error','-safe','0','-i',str(ROOT/'featuring.ffconcat'),
    '-vf','fps=30,scale=1200:800,setsar=1,format=yuv420p','-t','12','-an',
    '-c:v','libx264','-preset','medium','-b:v','1200k','-maxrate','1400k','-bufsize','2800k',
    '-movflags','+faststart',str(ROOT/'featuring.mp4')],check=True)
print(f'Demo: {duration:.2f}s. Featuring: 12s. Both 1200x800, 30fps.')
