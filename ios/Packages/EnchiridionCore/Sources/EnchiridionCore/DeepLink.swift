import Foundation

/// The app's own links, `enchiridion://record/<id>`: how a Shortcut (or anything else on the phone) opens a record.
public enum DeepLink {
    public static let scheme = "enchiridion"

    /// The link that opens record `id`.
    public static func record(_ id: Int) -> URL {
        URL(string: "\(scheme)://record/\(id)")!
    }

    /// The record a link opens; nil for anything else.
    public static func recordID(from url: URL) -> Int? {
        guard url.scheme?.lowercased() == scheme, url.host()?.lowercased() == "record" else { return nil }
        let parts = url.pathComponents.filter { $0 != "/" }
        guard parts.count == 1, let id = Int(parts[0]), id > 0 else { return nil }
        return id
    }

    /// The web app, which a record's writing links into: a record's page is `/<slug>`.
    public static let web = URL(string: "https://enchiridion.chsmc.tools")!

    /// A link found in a record's writing as a whole address: `/community-memory` is a page of the web app.
    public static func absolute(_ url: URL) -> URL {
        guard url.scheme == nil, url.host() == nil, url.relativePath.hasPrefix("/") else { return url }
        return URL(string: url.relativeString, relativeTo: web)?.absoluteURL ?? url
    }

    /// The slug of the record a link to the web app names; nil for any other link. The web's own pages (`/add`,
    /// `/concepts`) read as slugs too: no record has them, so looking one up finds nothing.
    public static func recordSlug(from url: URL) -> String? {
        let url = absolute(url)
        guard ["http", "https"].contains(url.scheme?.lowercased()), url.host()?.lowercased() == web.host() else {
            return nil
        }
        let parts = url.pathComponents.filter { $0 != "/" }
        return parts.count == 1 ? parts[0] : nil
    }
}
