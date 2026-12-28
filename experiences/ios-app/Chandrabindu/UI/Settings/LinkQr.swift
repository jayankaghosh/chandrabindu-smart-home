import AVFoundation
import SwiftUI

/// Signing a TV in with the QR on its screen: scanned here or with the phone's own camera, then approved here.
enum LinkQr {
    /// The request a sign-in QR stands for: its web page, or the app's own address which that page opens.
    static func id(in text: String) -> String? {
        text.trimmingCharacters(in: .whitespacesAndNewlines)
            .wholeMatch(of: /(?:https?:\/\/[^\/]+|chandrabindu:\/)\/link\/([A-Za-z0-9_-]{22})/)
            .map { String($0.1) }
    }
}

/// Asks about the TV whose QR was scanned (`HomeStore.linkRequest`), once someone is signed in here.
struct ApproveTv: ViewModifier {
    let store: HomeStore
    let ready: Bool
    private struct Tv: Decodable { var device: String; var ip: String? }
    private struct Asked: Equatable { var id: String?; var ready: Bool }
    @State private var tv: Tv?
    @State private var outcome: String?

    func body(content: Content) -> some View {
        content
            .task(id: Asked(id: store.linkRequest, ready: ready)) {
                guard ready, let id = store.linkRequest else { return }
                do { tv = try await client().get("/api/pairing/approve?id=\(id)") } catch { fail(error) }
            }
            .alert("Sign in this TV?", isPresented: Binding(get: { tv != nil }, set: { if !$0 { tv = nil } }), presenting: tv) { _ in
                Button("Sign it in") { approve() }
                Button("Cancel", role: .cancel) { store.linkRequest = nil }
            } message: { tv in
                Text([tv.device, tv.ip].compactMap { $0 }.joined(separator: " · ")
                    + "\n\nOnly do this for a TV in front of you. It can control the house and play films, but not change the setup.")
            }
            .alert(outcome ?? "", isPresented: Binding(get: { outcome != nil }, set: { if !$0 { outcome = nil } })) { Button("OK") {} }
    }

    private func client() throws -> HubClient {
        guard let c = store.client else { throw HubError.unreachable }
        return c
    }

    private func approve() {
        guard let id = store.linkRequest else { return }
        Task {
            do {
                try await client().send("/api/pairing/approve", body: ["id": id])
                store.linkRequest = nil
                outcome = "Signed in. The TV opens in a moment."
            } catch { fail(error) }
        }
    }

    private func fail(_ error: Error) {
        guard !(error is CancellationError) else { return }
        store.linkRequest = nil
        outcome = error.localizedDescription
    }
}

/// The camera, until it sees a TV's sign-in QR.
struct ScanQrView: View {
    let onFound: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var allowed: Bool?

    var body: some View {
        NavigationStack {
            Group {
                if allowed == false {
                    ContentUnavailableView {
                        Label("No camera", systemImage: "camera")
                    } description: {
                        Text("Allow the camera for Chandrabindu in the iPhone's Settings, or point the Camera app at the QR code instead.")
                    }
                } else if allowed == true {
                    QrCamera(onFound: onFound).ignoresSafeArea()
                        .overlay(alignment: .bottom) {
                            Text("Point at the QR code on the TV").padding(.horizontal, 18).padding(.vertical, 12)
                                .background(.thinMaterial, in: Capsule()).padding(.bottom, 40)
                        }
                }
            }
            .navigationTitle("Scan a QR").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
        }
        .task { allowed = AVCaptureDevice.default(for: .video) == nil ? false : await AVCaptureDevice.requestAccess(for: .video) }
    }
}

private struct QrCamera: UIViewControllerRepresentable {
    let onFound: (String) -> Void
    func makeUIViewController(context: Context) -> QrCameraController { QrCameraController(onFound: onFound) }
    func updateUIViewController(_ c: QrCameraController, context: Context) {}
}

private final class QrCameraController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    private let capture = AVCaptureSession()
    private let queue = DispatchQueue(label: "qr-camera")
    private lazy var preview = AVCaptureVideoPreviewLayer(session: capture)
    private var onFound: ((String) -> Void)?

    init(onFound: @escaping (String) -> Void) {
        self.onFound = onFound
        super.init(nibName: nil, bundle: nil)
    }
    required init?(coder: NSCoder) { fatalError() }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        guard let camera = AVCaptureDevice.default(for: .video), let input = try? AVCaptureDeviceInput(device: camera), capture.canAddInput(input) else { return }
        capture.addInput(input)
        let output = AVCaptureMetadataOutput()
        guard capture.canAddOutput(output) else { return }
        capture.addOutput(output)
        output.setMetadataObjectsDelegate(self, queue: .main)
        output.metadataObjectTypes = [.qr]
        preview.videoGravity = .resizeAspectFill
        view.layer.addSublayer(preview)
        queue.async { [capture] in capture.startRunning() }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        preview.frame = view.bounds
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        queue.async { [capture] in capture.stopRunning() }
    }

    func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection) {
        // Any other QR in view is passed over.
        guard let id = objects.lazy.compactMap({ ($0 as? AVMetadataMachineReadableCodeObject)?.stringValue }).compactMap(LinkQr.id(in:)).first else { return }
        onFound?(id)
        onFound = nil
    }
}
