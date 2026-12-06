// A stand-in for ffmpeg, run by node in the extraction tests. MODE comes from the environment of the test process:
// ok (default): writes 1 s of PCM per requested second (capped at 3 s); empty: no sound at all; fail: exits 1;
// huge: keeps writing; hang: never ends. It prints its arguments as JSON on a file named by FAKE_FFMPEG_ARGS_FILE.
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
if (process.env.FAKE_FFMPEG_ARGS_FILE) writeFileSync(process.env.FAKE_FFMPEG_ARGS_FILE, JSON.stringify(args));
const mode = process.env.FAKE_FFMPEG_MODE ?? 'ok';
if (mode === 'fail') { process.stderr.write('secret stderr text\n'); process.exit(1); }
if (mode === 'empty') process.exit(0);
// nostream: what the real ffmpeg prints (and exit code) for a file with no audio stream.
if (mode === 'nostream') { process.stderr.write('Stream map \'0:a:0\' matches no streams.\n'); process.exit(234); }
// ffprobe: prints FAKE_FFPROBE_OUT (default 12.5), after the failure modes above.
if (args.includes('-show_entries')) process.stdout.write(`${process.env.FAKE_FFPROBE_OUT ?? '12.5'}\n`, () => process.exit(0));
// A video frame request (`-frames:v`): a minimal JPEG (just the markers the image sniffer reads), or nothing past the end.
else if (args.includes('-frames:v')) {
  const ss = Number(args[args.indexOf('-ss') + 1]);
  if (ss >= Number(process.env.FAKE_FFPROBE_OUT ?? '12.5')) process.exit(0);
  process.stdout.write(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 2, 0xff, 0xd9]), () => process.exit(0));
} else if (mode === 'hang') setInterval(() => {}, 1000);
else if (mode === 'huge') {
  const block = Buffer.alloc(1_000_000, 1);
  const pump = () => { while (process.stdout.write(block)) { /* until backpressure */ } process.stdout.once('drain', pump); };
  pump();
} else {
  const t = args.indexOf('-t');
  const seconds = Math.min(3, t >= 0 ? Number(args[t + 1]) : 3);
  process.stdout.write(Buffer.alloc(Math.floor(seconds * 16000) * 2, 2), () => process.exit(0));
}
