import { writeFileSync, readFileSync, unlinkSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { join } from 'node:path'

const markPath = 'M5 7h13l7 39 13-23h12l4 23L77 7h15L54 72H42l-4-24-14 24H16z'

// 1. Create clean SVG favicon
const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <path d="${markPath}" transform="translate(1.5, 10.5)" fill="#00B884"/>
</svg>`

writeFileSync('public/favicon.svg', svgContent, 'utf8')
console.log('Created public/favicon.svg')

// Sizes to generate
const sizes = [
  { name: 'public/favicon-16x16.png', size: 16 },
  { name: 'public/favicon-32x32.png', size: 32 },
  { name: 'public/favicon-48x48.png', size: 48 },
  { name: 'public/apple-touch-icon.png', size: 180 },
  { name: 'public/icon-192.png', size: 192 },
  { name: 'public/icon-512.png', size: 512 }
]

const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'

for (const { name, size } of sizes) {
  const html = `<!DOCTYPE html><html><head><style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { width: 100vw; height: 100vh; background: transparent; overflow: hidden; display: flex; align-items: center; justify-content: center; }
    svg { width: 100%; height: 100%; display: block; }
  </style></head><body>
    <svg viewBox="0 0 100 100">
      <path d="${markPath}" transform="translate(1.5, 10.5)" fill="#00B884"/>
    </svg>
  </body></html>`

  const tempHtml = join(process.cwd(), `temp-fav-${size}.html`)
  const absOut = join(process.cwd(), name)
  writeFileSync(tempHtml, html, 'utf8')

  try {
    const cmd = `"${edgePath}" --headless --disable-gpu --default-background-color=00000000 --window-size=${size},${size} --screenshot="${absOut}" "file:///${tempHtml.replace(/\\/g, '/')}"`
    execSync(cmd, { stdio: 'pipe' })
    console.log(`Generated ${name} (${size}x${size})`)
  } finally {
    try { unlinkSync(tempHtml) } catch {}
  }
}

// Build standard ICO from 16, 32, 48 PNGs
function buildIco(pngBuffers) {
  const count = pngBuffers.length
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(count, 4)

  const dirSize = 16
  const dirOffset = 6
  let dataOffset = dirOffset + count * dirSize

  const directories = []
  for (const { buf, width, height } of pngBuffers) {
    const dir = Buffer.alloc(dirSize)
    dir.writeUInt8(width >= 256 ? 0 : width, 0)
    dir.writeUInt8(height >= 256 ? 0 : height, 1)
    dir.writeUInt8(0, 2)
    dir.writeUInt8(0, 3)
    dir.writeUInt16LE(1, 4)
    dir.writeUInt16LE(32, 6)
    dir.writeUInt32LE(buf.length, 8)
    dir.writeUInt32LE(dataOffset, 12)
    directories.push(dir)
    dataOffset += buf.length
  }

  return Buffer.concat([header, ...directories, ...pngBuffers.map(p => p.buf)])
}

const icoBuf = buildIco([
  { buf: readFileSync('public/favicon-16x16.png'), width: 16, height: 16 },
  { buf: readFileSync('public/favicon-32x32.png'), width: 32, height: 32 },
  { buf: readFileSync('public/favicon-48x48.png'), width: 48, height: 48 }
])

writeFileSync('public/favicon.ico', icoBuf)
writeFileSync('app/favicon.ico', icoBuf)
console.log('Created public/favicon.ico and app/favicon.ico')
