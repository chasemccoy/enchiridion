import EnchiridionCore
import EnchiridionKit
import SwiftUI
import WebKit

/// A record's YouTube video, played in place: as wide as the column at 16:9, or a portrait frame for a Short, on
/// `elevated` while it loads. Links out of the player ("Watch on YouTube") go to the environment's `openURL`.
struct YouTubePlayer: View {
    let video: YouTubeVideo
    @State private var page: WebPage?
    @Environment(\.openURL) private var openURL

    var body: some View {
        let shape = Radius.shape(Radius.image)
        Palette.elevated.view
            .overlay {
                if let page {
                    WebView(page)
                        .webViewContentBackground(.hidden)
                        .webViewBackForwardNavigationGestures(.disabled)
                        .webViewElementFullscreenBehavior(.enabled)
                        .scrollDisabled(true)
                }
            }
            .aspectRatio(video.isShort ? 9 / 16 : 16 / 9, contentMode: .fit)
            .frame(maxWidth: video.isShort ? Metrics.shortVideoWidth : nil)
            .clipShape(shape)
            .overlay { shape.strokeBorder(Palette.border, lineWidth: 1).allowsHitTesting(false) }
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityLabel(Text("YouTube video"))
            .task(id: video) {
                page = Self.makePage(video) { openURL($0) }
            }
            // A linked record pushed on top would otherwise leave the sound going under it.
            .onDisappear {
                guard let page, page.fullscreenState == .notInFullscreen else { return }
                Task { await page.pauseAllMediaPlayback() }
            }
    }

    /// The player sits in an iframe on a page with the web app's address, because YouTube refuses to play (error 153)
    /// for a page that sends no referrer. Nothing it stores outlives the page.
    static func makePage(_ video: YouTubeVideo, open: @escaping @MainActor (URL) -> Void) -> WebPage {
        var configuration = WebPage.Configuration()
        configuration.websiteDataStore = .nonPersistent()
        #if os(iOS)
        configuration.mediaPlaybackBehavior = .allowsInlinePlayback
        #endif
        let page = WebPage(configuration: configuration, navigationDecider: PlayerNavigation(open: open))
        let source = video.embedURL.absoluteString.replacing("&", with: "&amp;")
        page.load(html: """
            <!doctype html>
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <style>
              html, body { margin: 0; height: 100%; overflow: hidden; background: transparent; }
              iframe { display: block; width: 100%; height: 100%; border: 0; }
            </style>
            <iframe src="\(source)" title="YouTube video" referrerpolicy="strict-origin-when-cross-origin"
              allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
            """, baseURL: DeepLink.web)
        return page
    }
}

/// Keeps the page on the player: its iframe loads freely, and anything that would open a window or replace the page
/// is handed out instead.
private struct PlayerNavigation: WebPage.NavigationDeciding {
    let open: @MainActor (URL) -> Void

    mutating func decidePolicy(for action: WebPage.NavigationAction,
                               preferences: inout WebPage.NavigationPreferences) async -> WKNavigationActionPolicy {
        if let target = action.target, !target.isMainFrame { return .allow }
        guard let url = action.request.url else { return .cancel }
        if action.target != nil, url.host() == DeepLink.web.host() { return .allow }
        open(url)
        return .cancel
    }
}
