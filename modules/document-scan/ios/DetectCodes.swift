import CoreImage
import Vision

// Plain Vision/Core Image so it also builds on macOS for testing against sample pages.
func detectCodes(in image: CIImage) throws -> [ScannedCode] {
  var codes = try detect(image)
  // A full-resolution photo gains nothing from upscaling, only memory.
  if codes.isEmpty && max(image.extent.width, image.extent.height) <= 2000 {
    // A small dense 2D-Doc (~2 cm on A4) on a ~1200 px page has too few pixels per module for
    // Vision; a 2x upscale + light unsharp recovers it. It does not recover blur or B&W-filtered scans.
    let upscaled = image
      .applyingFilter("CILanczosScaleTransform", parameters: ["inputScale": 2.0])
      .applyingFilter("CIUnsharpMask", parameters: ["inputRadius": 1.0, "inputIntensity": 0.5])
    codes = try detect(upscaled)
  }
  // The page's text, for the JS check that the printed fields match the code (src/ocr-match.ts).
  // ponytail: only the page carrying the code; read the other pages if fields print elsewhere.
  guard !codes.isEmpty, let text = recognizeText(image) else { return codes }
  return codes.map { code in code.merging(["pageText": text]) { $1 } }
}

// On-device OCR; nil if it fails or runs late (the scan still works without the check).
// ~0.2 s once warm, but Vision's first text request loads its model (25 s seen on a Mac):
// cancelled after `timeout` so the verification never waits on the indicator.
private func recognizeText(_ image: CIImage, timeout: TimeInterval = 3) -> String? {
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = false  // names and numbers are not dictionary words
  request.recognitionLanguages = ["fr-FR", "en-US"]
  let done = DispatchSemaphore(value: 0)
  var ok = false
  DispatchQueue.global(qos: .userInitiated).async {
    ok = (try? VNImageRequestHandler(ciImage: image, options: [:]).perform([request])) != nil
    done.signal()
  }
  guard done.wait(timeout: .now() + timeout) == .success else {
    request.cancel()  // the model keeps loading in the background: the next scan gets it
    return nil
  }
  guard ok else { return nil }
  let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
  return lines.isEmpty ? nil : lines.joined(separator: "\n")
}

// ["data": text, "dataMatrixCodewords": base64, "pageText": OCR]. The text can mangle binary content (ICAO
// seals); the Data Matrix codewords are exact and decoded in JS (src/datamatrix.ts), like
// the camera's (patches/expo-camera).
typealias ScannedCode = [String: String]

private func detect(_ image: CIImage) throws -> [ScannedCode] {
  let request = VNDetectBarcodesRequest()
  request.symbologies = [.dataMatrix, .qr]
  try VNImageRequestHandler(ciImage: image, options: [:]).perform([request])
  return (request.results ?? []).compactMap { observation in
    var code = ScannedCode()
    code["data"] = observation.payloadStringValue
    // Vision leaves barcodeDescriptor nil for Data Matrix; payloadData holds the codewords.
    // Before iOS 17 the Latin-1 text is complete here (JS parseData rebuilds the bytes).
    if #available(iOS 17.0, macOS 14.0, *), observation.symbology == .dataMatrix,
      let codewords = observation.payloadData
    {
      code["dataMatrixCodewords"] = codewords.base64EncodedString()
    }
    return code.isEmpty ? nil : code
  }
}

// Codes in an image or PDF file. PDF pages are rendered one by one, stopping at the first page
// that carries a code (2D-Docs are almost always on the first page).
func detectCodes(inFile url: URL) throws -> [ScannedCode] {
  if let pdf = CGPDFDocument(url as CFURL) {
    guard !pdf.isEncrypted || pdf.unlockWithPassword("") else { throw FileError.locked }
    for index in 0..<pdf.numberOfPages {
      guard let page = pdf.page(at: index + 1), let image = render(page) else { continue }
      let codes = try detectCodes(in: image)
      if !codes.isEmpty { return codes }
    }
    return []
  }
  guard let image = CIImage(contentsOf: url, options: [.applyOrientationProperty: true]) else {
    throw FileError.unreadable
  }
  return try detectCodes(in: image)
}

enum FileError: Error { case locked, unreadable }

// ~3000 px on the long side: a 2 cm 2D-Doc on A4 gets ~200 px, plenty for Vision.
private func render(_ page: CGPDFPage) -> CIImage? {
  let box = page.getBoxRect(.cropBox)
  let rotated = page.rotationAngle % 180 != 0
  let size = rotated ? CGSize(width: box.height, height: box.width) : box.size
  guard size.width > 0, size.height > 0 else { return nil }
  let scale = 3000 / max(size.width, size.height)
  let width = Int(size.width * scale), height = Int(size.height * scale)
  guard let context = CGContext(
    data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
  else { return nil }
  context.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))  // PDFs have no background
  context.fill(CGRect(x: 0, y: 0, width: width, height: height))
  context.interpolationQuality = .high
  // getDrawingTransform never scales up: scale here, it only handles origin and /Rotate.
  context.scaleBy(x: scale, y: scale)
  let target = CGRect(origin: .zero, size: size)
  context.concatenate(page.getDrawingTransform(.cropBox, rect: target, rotate: 0, preserveAspectRatio: true))
  context.drawPDFPage(page)
  return context.makeImage().map { CIImage(cgImage: $0) }
}
