// Keep the original game captures intact. Vite can also serve the PNGs on
// older Bun installations that don't have the native WebP encoder.
if (Bun.Image) {
  for await (const name of new Bun.Glob('screenshots/*.png').scan()) {
    const png = Bun.file(name)
    const dest = name.replace('screenshots/', 'site/optimized/').replace(/\.png$/, '.webp')
    await Bun.write(dest, await new Bun.Image(png).webp({ quality: 88 }).bytes())
  }
}
