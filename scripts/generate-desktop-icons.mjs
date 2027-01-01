/**
 * Generate the desktop app icon from logo.svg.
 *
 * Produces apps/macos/icon.png (1024×1024). `build-app.sh` makes the .icns file from it.
 *
 * Usage: vpr generate-desktop-icons
 */

import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const svgPath = fileURLToPath(new URL('../apps/web/public/logo.svg', import.meta.url))
const iconPath = fileURLToPath(new URL('../apps/macos/icon.png', import.meta.url))

await sharp(svgPath).resize(1024, 1024).png().toFile(iconPath)
console.log(`Icon written to ${iconPath}`)
