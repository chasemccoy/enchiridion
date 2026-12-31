import Foundation

/// The video a YouTube link points at (the web's `shared/lib/youtube.ts`). Nil for any other link, channels and
/// playlists included.
public struct YouTubeVideo: Hashable, Sendable {
    public let id: String
    /// Where the link says to start, in seconds.
    public let start: Int
    /// Shorts are portrait.
    public let isShort: Bool

    public init?(link: String?) {
        guard let link, let components = URLComponents(string: link),
              let scheme = components.scheme?.lowercased(), scheme == "https" || scheme == "http",
              var host = components.host?.lowercased() else { return nil }
        for prefix in ["www.", "m.", "music."] where host.hasPrefix(prefix) {
            host.removeFirst(prefix.count)
            break
        }
        func query(_ name: String) -> String? {
            components.queryItems?.first { $0.name == name }?.value
        }
        let path = components.path.split(separator: "/").map(String.init)
        var id: String?
        if host == "youtu.be" {
            id = path.first
        } else if host == "youtube.com" || host == "youtube-nocookie.com" {
            if path.first == "watch" {
                id = query("v")
            } else if path.count > 1, ["shorts", "embed", "live", "v"].contains(path[0]) {
                id = path[1]
            }
        }
        guard let id, id.wholeMatch(of: /[A-Za-z0-9_-]{11}/) != nil else { return nil }
        self.id = id
        self.start = Self.seconds(query("t") ?? query("start"))
        self.isShort = host != "youtu.be" && path.first == "shorts"
    }

    /// The player's page, on YouTube's reduced-tracking host.
    public var embedURL: URL {
        let start = start > 0 ? "&start=\(start)" : ""
        return URL(string: "https://www.youtube-nocookie.com/embed/\(id)?playsinline=1\(start)")!
    }

    /// The 1280 px thumbnail, which only HD videos have.
    var largeThumbnailURL: URL { URL(string: "https://i.ytimg.com/vi/\(id)/maxresdefault.jpg")! }

    /// The 480 px thumbnail every video has: 4:3, with black bars above and below a wide video.
    var thumbnailURL: URL { URL(string: "https://i.ytimg.com/vi/\(id)/hqdefault.jpg")! }

    /// The largest thumbnail this video has. It loads through `session`, so with the default one an `AsyncImage` of
    /// the answer finds the picture in the shared (memory-only) cache.
    public func bestThumbnailURL(session: URLSession = .shared) async -> URL {
        // A missing size answers 404 with a gray stand-in picture, so the status is what tells.
        guard let (_, response) = try? await session.data(from: largeThumbnailURL),
              (response as? HTTPURLResponse)?.statusCode == 200 else { return thumbnailURL }
        return largeThumbnailURL
    }

    /// Reads `90`, `90s` or `1h2m3s`; anything else is 0.
    private static func seconds(_ text: String?) -> Int {
        guard let match = text?.wholeMatch(of: /(?:(\d{1,3})h)?(?:(\d{1,5})m)?(?:(\d{1,7})s?)?/) else { return 0 }
        func number(_ part: Substring?) -> Int { part.flatMap { Int($0) } ?? 0 }
        return number(match.1) * 3600 + number(match.2) * 60 + number(match.3)
    }
}
