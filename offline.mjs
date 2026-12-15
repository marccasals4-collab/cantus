import { writeFileSync as write, readFileSync as read, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { deflateSync, crc32 } from 'node:zlib'
const int = (n) => {
  let b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}
function chunk(type, data) {
  const b = Buffer.concat([Buffer.from(type), data])
  return Buffer.concat([int(data.length), b, int(crc32(b))])
}
for (const size of [192, 512]) {
  const raw = Buffer.alloc((3 * size + 1) * size)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let u = (x / size) * 64 - 32,
        v = (y / size) * 64
      let i = Math.min(3, Math.round(Math.abs(u) / 6))
      let lit =
        Math.hypot(Math.abs(u) - i * 6, Math.max([12, 17, 23, 30][i] - v, v - [50, 46, 43, 40][i], 0)) < 2
      raw.writeUIntBE(lit ? 0xf6cf83 : 0x153f37, y * (size * 3 + 1) + 1 + x * 3, 3)
    }
  write(
    'dist/icon-' + size + '.png',
    Buffer.concat([
      Buffer.from('89504e470d0a1a0a', 'hex'),
      chunk('IHDR', Buffer.concat([int(size), int(size), Buffer.from([8, 2, 0, 0, 0])])),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  )
}
const files = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((x) => x.isFile() && x.name !== 'sw.js')
  .map((x) => x.parentPath.slice(5) + '/' + x.name)
  .map((p) => './' + p.replace(/^\//, ''))
  .sort()
const hash = createHash('sha256')
files.forEach((p) => hash.update(p).update(read('dist/' + p)))
const code = read('worker.js', 'utf8')
write(
  'dist/sw.js',
  "const VERSION='" +
    hash.update(code).digest('hex').slice(0, 16) +
    "', FILES=" +
    JSON.stringify(files) +
    ';\n' +
    code,
)
