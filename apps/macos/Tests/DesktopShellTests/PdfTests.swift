import AppKit
import PDFKit
import Testing

@testable import DesktopCore
@testable import DesktopShell

@MainActor @Suite(.serialized) struct PdfTests {
  private func page(
    background: String = "#ffffff", numbers: Bool = true, title: String? = "Τίτλος",
    width: Double = 210, height: Double = 297
  ) throws -> PdfPage {
    try PdfPage([
      "backgroundColor": background, "hasPageNumbers": numbers, "headerFooterColor": "#a0afa3",
      "headerTitle": title ?? NSNull(), "heightMm": height, "marginHorizontalMm": 12,
      "marginVerticalMm": 14, "widthMm": width,
    ])
  }

  private func html(_ page: PdfPage, _ body: String) -> String {
    """
    <!doctype html><title>Report</title><style>
    @page { size: \(page.widthMm)mm \(page.heightMm)mm; margin: 14mm 12mm }
    html, body { background: \(page.backgroundColor); -webkit-print-color-adjust: exact }
    h2 { break-before: page }
    </style><body>\(body)
    """
  }

  private func export(_ page: PdfPage, _ body: String) async throws -> PDFDocument {
    let folder = FileManager.default.temporaryDirectory
    let desktop = Desktop(supportFolder: folder, resourcesFolder: folder, host: PanelHost())
    let data = try await PdfExport(html: html(page, body), page: page, desktop: desktop).run()
    return try #require(PDFDocument(data: data))
  }

  @Test func printsTheTitleAndPageNumberOnEachPage() async throws {
    let pdf = try await export(
      try page(), "<a href='#two'>Go</a><p>One<h2 id=two>Two</h2><h2>Three</h2>")

    #expect(pdf.pageCount == 3)
    for index in 0..<3 {
      let text = pdf.page(at: index)?.string ?? ""
      #expect(text.contains("Τίτλος"))
      #expect(text.contains("Page \(index + 1) of 3"))
    }
    #expect(pdf.page(at: 0)?.annotations.contains { $0.type == "Link" } == true)
  }

  @Test func usesThePaperSizeAndKeepsTheMarginsEmpty() async throws {
    let pdf = try await export(try page(numbers: false, title: nil, width: 297, height: 210), "One")

    let first = try #require(pdf.page(at: 0))
    let size = first.bounds(for: .mediaBox).size
    #expect(abs(size.width - 841.9) < 1)
    #expect(abs(size.height - 595.3) < 1)
    #expect(first.string?.trimmingCharacters(in: .whitespacesAndNewlines) == "One")
    let text = try #require(first.selection(for: first.bounds(for: .mediaBox))?.bounds(for: first))
    #expect(text.minX >= 34 && text.maxY <= 595.3 - 39)
  }

  @Test(arguments: [(210.0, 297.0), (215.9, 279.4)])
  func keepsTheRightBorderOfAWideBox(width: Double, height: Double) async throws {
    let pdf = try await export(
      try page(numbers: false, title: nil, width: width, height: height),
      "<style>body { margin: 0 }</style><div style='border: 1px solid; height: 100px'></div>")

    let first = try #require(pdf.page(at: 0))
    let paper = first.bounds(for: .mediaBox).size
    let image = first.thumbnail(
      of: NSSize(width: paper.width * 4, height: paper.height * 4), for: .mediaBox)
    let tiff = try #require(image.tiffRepresentation)
    let bitmap = try #require(NSBitmapImageRep(data: tiff))
    let scale = Double(bitmap.pixelsWide) / paper.width
    // The line starts 14 mm from the top, and it must end 12 mm from the right edge.
    let hasBorder = (Int((paper.width - 36) * scale)..<Int((paper.width - 33) * scale)).contains {
      bitmap.colorAt(x: $0, y: Int(70 * scale))?.usingColorSpace(.sRGB)?.brightnessComponent ?? 1
        < 0.5
    }
    #expect(hasBorder)
  }

  @Test func fillsTheMarginsOfADarkPage() async throws {
    let pdf = try await export(try page(background: "#18221c"), "One")

    let image = try #require(pdf.page(at: 0)).thumbnail(
      of: NSSize(width: 595, height: 842), for: .mediaBox)
    let tiff = try #require(image.tiffRepresentation)
    let bitmap = try #require(NSBitmapImageRep(data: tiff))
    for (x, y) in [(3, 3), (bitmap.pixelsWide - 4, bitmap.pixelsHigh - 4)] {
      let color = try #require(bitmap.colorAt(x: x, y: y)?.usingColorSpace(.sRGB))
      #expect(color.brightnessComponent < 0.2)
    }
  }

  @Test func doesNotRunScriptsInTheDocument() async throws {
    let pdf = try await export(
      try page(), "<p>Before<script>document.body.textContent = 'Changed'</script>")

    #expect(pdf.page(at: 0)?.string?.contains("Before") == true)
  }
}
