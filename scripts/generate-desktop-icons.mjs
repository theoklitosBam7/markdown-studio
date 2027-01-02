/**
 * Generate the macOS app icon from the full-bleed logo artwork.
 *
 * Produces apps/macos/icon.png (1024×1024) with the macOS icon margins, corner radius, and
 * subtle shadow. `build-app.sh` makes the .icns file from it.
 *
 * Usage: vpr generate-desktop-icons
 */

import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const svgPath = fileURLToPath(new URL('../apps/web/public/logo-maskable.svg', import.meta.url))
const iconPath = fileURLToPath(new URL('../apps/macos/icon.png', import.meta.url))

const canvasSize = 1024
const inset = 100
const shapeSize = canvasSize - inset * 2
const cornerRadius = 185.4

const artwork = await sharp(svgPath).resize(shapeSize, shapeSize).png().toBuffer()
const roundedShape = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${shapeSize}" height="${shapeSize}"><rect width="${shapeSize}" height="${shapeSize}" rx="${cornerRadius}" fill="#fff"/></svg>`,
)
const rounded = await sharp(artwork)
  .composite([{ blend: 'dest-in', input: roundedShape }])
  .png()
  .toBuffer()

const shadow = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasSize}" height="${canvasSize}"><defs><filter id="shadow" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="16"/></filter></defs><rect x="${inset}" y="${inset + 10}" width="${shapeSize}" height="${shapeSize}" rx="${cornerRadius}" fill="#000" opacity="0.22" filter="url(#shadow)"/></svg>`,
)

await sharp(shadow)
  .composite([{ input: rounded, left: inset, top: inset }])
  .png()
  .toFile(iconPath)
console.log(`Icon written to ${iconPath}`)
