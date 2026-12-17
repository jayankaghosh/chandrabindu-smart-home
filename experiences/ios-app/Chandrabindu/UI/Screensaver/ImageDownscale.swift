import Foundation
import ImageIO
import UniformTypeIdentifiers

/// Shrinks a photo to a JPEG whose long side is at most `maxSide` before upload (proxy body
/// limits, like the web's canvas step). GIFs go up as they are so they keep animating.
enum ImageDownscale {
    static func isGif(_ data: Data) -> Bool { data.starts(with: Data("GIF8".utf8)) }

    static func jpeg(_ data: Data, maxSide: CGFloat = 1920) -> Data {
        if isGif(data) { return data }
        guard let src = CGImageSourceCreateWithData(data as CFData, nil),
              let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any] else { return data }
        let w = props[kCGImagePropertyPixelWidth] as? CGFloat ?? 0, h = props[kCGImagePropertyPixelHeight] as? CGFloat ?? 0
        let opts: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,   // bake in the EXIF rotation
            kCGImageSourceThumbnailMaxPixelSize: min(maxSide, max(w, h)),
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary) else { return data }
        let out = NSMutableData()
        guard let dest = CGImageDestinationCreateWithData(out, UTType.jpeg.identifier as CFString, 1, nil) else { return data }
        CGImageDestinationAddImage(dest, image, [kCGImageDestinationLossyCompressionQuality: 0.85] as CFDictionary)
        return CGImageDestinationFinalize(dest) ? out as Data : data
    }
}
