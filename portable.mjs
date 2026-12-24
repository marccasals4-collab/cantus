import { build } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
// El visor portable pot obrir-se des d'un fitxer local, sense servidor ni CDN.
const result = await build({
  base: './',
  build: {
    write: false,
    assetsInlineLimit: (path) => path.endsWith('.flac') || path.endsWith('.woff2'),
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})
const files = result.output
let html = readFileSync('index.html', 'utf8').replace(/<link[^>]+>/g, '')
const css = files.find((f) => f.fileName.endsWith('.css')).source
const js = files.find((f) => f.type === 'chunk').code
const pdf = files.find((f) => f.fileName.endsWith('.mjs'))
const workerUrl = 'data:text/javascript;base64,' + Buffer.from(pdf.source).toString('base64')
const script = js.replaceAll(pdf.fileName.split('/').pop(), workerUrl).replaceAll('</script', '<\\/script')
html = html
  .replace('</head>', () => '<style>' + css + '</style></head>')
  .replace(/<script.*?<\/script>/, () => '<script type="module">' + script + '</script>')
writeFileSync('Cantus.html', html)
