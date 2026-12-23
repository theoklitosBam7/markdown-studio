import katexCss from 'katex/dist/katex.min.css?raw'

// The fonts add about 350 kB, so load this module only for a document that contains math.
const fontUrls = import.meta.glob<string>('../../../../node_modules/katex/dist/fonts/*.woff2', {
  eager: true,
  import: 'default',
  query: '?inline',
})

/** The KaTeX styles with each font inside, so that an exported document needs no other files. */
export const mathExportCss = katexCss.replace(
  /src:url\(fonts\/([\w-]+\.woff2)\)[^;}]*/g,
  (_, fileName: string) =>
    `src:url(${fontUrls[`../../../../node_modules/katex/dist/fonts/${fileName}`]}) format("woff2")`,
)
