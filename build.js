import { build } from 'esbuild'
import { mkdir, copyFile } from 'node:fs/promises'
await mkdir('dist', { recursive: true })
for (const file of ['index.html', 'icon.svg']) await copyFile('public/' + file, 'dist/' + file)
await build({
  entryPoints: ['public/loop.js', 'public/style.css'],
  outdir: 'dist',
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  mangleProps:
    /^(oldX|oldY|oldRoll|roll|turn|lane|pool|streak|magnet|bonus|startX|startY|shield|grace|rng|pattern|row|safe|phase|dead|cause|dist|slow|speed|kind)$/,
})
