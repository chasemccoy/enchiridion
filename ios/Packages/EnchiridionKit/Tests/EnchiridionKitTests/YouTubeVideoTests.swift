@testable import EnchiridionKit
import Testing

/// The web's `tests/youtube.test.ts`.
struct YouTubeVideoTests {
    static let id = "F1sJW6nTP6E"

    @Test(arguments: [
        "https://www.youtube.com/watch?v=\(id)",
        "https://youtube.com/watch?list=PL123&v=\(id)",
        "https://m.youtube.com/watch?v=\(id)",
        "https://youtu.be/\(id)?si=abc",
        "https://www.youtube.com/live/\(id)",
        "https://www.youtube.com/embed/\(id)",
    ])
    func readsTheVideo(link: String) throws {
        let video = try #require(YouTubeVideo(link: link))
        #expect(video.id == Self.id)
        #expect(video.start == 0)
        #expect(!video.isShort)
    }

    @Test func marksShorts() {
        #expect(YouTubeVideo(link: "https://www.youtube.com/shorts/\(Self.id)")?.isShort == true)
    }

    @Test(arguments: [("90", 90), ("90s", 90), ("1h2m3s", 3723), ("2m", 120), ("soon", 0)])
    func readsAStartTime(text: String, seconds: Int) {
        #expect(YouTubeVideo(link: "https://youtu.be/\(Self.id)?t=\(text)")?.start == seconds)
    }

    @Test(arguments: [
        nil, "", "not a url", "https://www.youtube.com/@somechannel",
        "https://www.youtube.com/playlist?list=PL123", "https://www.youtube.com/watch?v=short",
        "https://notyoutube.com/watch?v=\(id)", "https://example.com/?u=https://youtu.be/\(id)",
    ])
    func ignoresOtherLinks(link: String?) {
        #expect(YouTubeVideo(link: link) == nil)
    }

    @Test func thePlayerStartsWhereTheLinkSays() {
        #expect(YouTubeVideo(link: "https://youtu.be/\(Self.id)?t=90")?.embedURL.absoluteString
            == "https://www.youtube-nocookie.com/embed/\(Self.id)?playsinline=1&start=90")
    }
}
