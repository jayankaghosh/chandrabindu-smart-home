import XCTest
import UIKit
@testable import Chandrabindu

final class ImageDownscaleTests: XCTestCase {
    private func png(_ w: CGFloat, _ h: CGFloat) -> Data {
        let f = UIGraphicsImageRendererFormat(); f.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: w, height: h), format: f).pngData { ctx in
            UIColor.orange.setFill(); ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
        }
    }

    private func pixels(_ data: Data) -> CGSize? {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil),
              let p = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any],
              let w = p[kCGImagePropertyPixelWidth] as? Int, let h = p[kCGImagePropertyPixelHeight] as? Int else { return nil }
        return CGSize(width: w, height: h)
    }

    func testDownscaleCapsLongSide() {
        let out = ImageDownscale.jpeg(png(4000, 3000))
        XCTAssertEqual(pixels(out), CGSize(width: 1920, height: 1440))
        XCTAssertEqual(out.prefix(2), Data([0xFF, 0xD8]), "JPEG")
    }

    func testSmallImageKeepsItsSize() {
        XCTAssertEqual(pixels(ImageDownscale.jpeg(png(800, 600))), CGSize(width: 800, height: 600))
    }

    func testGifPassesThrough() {
        let gif = Data("GIF89a".utf8) + Data(repeating: 0, count: 20)
        XCTAssertEqual(ImageDownscale.jpeg(gif), gif)
    }
}
