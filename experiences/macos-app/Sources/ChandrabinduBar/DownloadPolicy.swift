import Foundation

/// When the full app window saves a navigation to Downloads instead of showing it.
enum DownloadPolicy {
    /// A link with the `download` attribute (e.g. the share page's blob links).
    static func forAction(shouldPerformDownload: Bool) -> Bool { shouldPerformDownload }

    /// Attachments (e.g. the .cnbdu backup) and types the web view cannot show.
    static func forResponse(disposition: String, canShowMIMEType: Bool) -> Bool {
        disposition.lowercased().contains("attachment") || !canShowMIMEType
    }
}
