// Writes assets/alarm.wav: three loud beeps (880, 660, 880 Hz). Run: node scripts/make-alarm.js
const fs = require('fs');
const rate = 22050, seq = [[880, .22], [0, .08], [660, .22], [0, .08], [880, .34]];
const samples = [];
for (const [f, d] of seq) {
  const n = Math.floor(rate * d);
  for (let i = 0; i < n; i++) {
    const env = f ? Math.min(1, i / 200, (n - i) / 200) : 0;
    samples.push(f ? Math.sign(Math.sin(2 * Math.PI * f * i / rate)) * 0.35 * env : 0);
  }
}
const buf = Buffer.alloc(44 + samples.length * 2);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + samples.length * 2, 4); buf.write('WAVEfmt ', 8);
buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24);
buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36);
buf.writeUInt32LE(samples.length * 2, 40);
samples.forEach((s, i) => buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2));
fs.writeFileSync(__dirname + '/../assets/alarm.wav', buf);
console.log('assets/alarm.wav written,', buf.length, 'bytes');
