import EnchiridionCore
import EnchiridionKit
import struct EnchiridionKit.Predicate
import SwiftUI

/// The record links are being added from, which words the choices: its type and title.
struct LinkViewpoint: Hashable {
    var type: RecordType
    var title: String?
}

/// A step of adding a link, pushed on the presenting stack: find the record, then say how it's linked (the web's
/// two-step "Add link" popover).
enum LinkPickerStep: Hashable {
    case record
    case predicate(ListRecord)
}

extension View {
    /// Registers the two "Add link" steps on the stack this view sits in: `path` holds them. Choosing a relationship
    /// calls `choose` and pops back to where the picker started. `from` is the record being linked from.
    func linkPickerDestinations(search: RecordSearchModel, path: Binding<[LinkPickerStep]>, from: LinkViewpoint,
                                choose: @escaping (ListRecord, Predicate) -> Void) -> some View {
        navigationDestination(for: LinkPickerStep.self) { step in
            switch step {
            case .record:
                RecordLinkSearch(search: search, path: path)
            case .predicate(let row):
                LinkPredicatePicker(target: row, from: from) { predicate in
                    choose(row, predicate)
                    path.wrappedValue = []
                }
            }
        }
    }
}

/// "Add link" as a sheet of its own, for a screen whose stack can't take the steps (a record's detail): the search,
/// then the relationship, with Cancel. `choose` runs, then the sheet closes.
struct LinkPickerSheet: View {
    let search: RecordSearchModel
    let from: LinkViewpoint
    let choose: (ListRecord, Predicate) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var path: [LinkPickerStep] = []

    var body: some View {
        NavigationStack(path: $path) {
            RecordLinkSearch(search: search, path: $path)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button(role: .cancel) { dismiss() }
                    }
                }
                .navigationDestination(for: LinkPickerStep.self) { step in
                    if case .predicate(let row) = step {
                        LinkPredicatePicker(target: row, from: from) { predicate in
                            choose(row, predicate)
                            dismiss()
                        }
                    }
                }
        }
        .enchiridionRoot()
    }
}

/// The links a new record will get (the share card, the new-record editor): each target with its relationship (a menu
/// of the types that fit the two kinds of record, `LinkChoices`) and a remove button, then "Add link".
struct PendingLinks: View {
    @Binding var links: [PendingLink]
    /// The new record's type: what the relationships offered fit.
    let type: RecordType
    let add: () -> Void

    var body: some View {
        FormSection("Links") {
            ForEach(links) { link in
                let options = LinkChoices.existing(predicate: link.predicate, direction: .outgoing, viewedType: type,
                                                   linkedType: link.type)
                HStack(spacing: Space.metaGap) {
                    VStack(alignment: .leading, spacing: Space.metaLineGap) {
                        Menu {
                            Picker("Relationship", selection: predicate(of: link)) {
                                ForEach(options.choices) { choice in
                                    Text(verbatim: choice.label).tag(choice.predicate)
                                }
                            }
                        } label: {
                            HStack(spacing: Space.iconGap) {
                                Text(verbatim: options.current.label)
                                Image(systemName: Symbol.relationship)
                                    .imageScale(.small)
                            }
                            .font(Typography.metadataLabel)
                            .foregroundStyle(Palette.textMuted)
                        }
                        .accessibilityLabel(Text(verbatim: "Relationship: \(options.current.label)"))
                        LinkTargetRow(title: link.title, slug: link.slug, type: link.type)
                    }
                    Button(role: .destructive) {
                        links.removeAll { $0.id == link.id }
                    } label: {
                        Image(systemName: Symbol.removeLink)
                            .foregroundStyle(Palette.textDimmed)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(Text(verbatim: "Remove link to \(link.displayTitle)"))
                }
            }
            Button(action: add) {
                Label("Add link", systemImage: Symbol.add)
                    .font(Typography.toggleLabel)
                    .foregroundStyle(Palette.primary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
    }

    private func predicate(of link: PendingLink) -> Binding<Predicate> {
        Binding(get: { link.predicate }, set: { predicate in
            var changed = link
            changed.predicate = predicate
            links.link(changed)
        })
    }
}

/// "Add link", step one: search for the record to link to. Results come from hybrid search as you type; picking one
/// pushes `LinkPredicatePicker`. The field is the screen's own, pinned under the title and focused on arrival: the
/// system search bar, in a sheet, takes the navigation bar over and adds a second close button.
struct RecordLinkSearch: View {
    let search: RecordSearchModel
    @Binding var path: [LinkPickerStep]
    @FocusState private var focused: Bool

    var body: some View {
        @Bindable var search = search
        List {
            ForEach(search.results) { row in
                Button {
                    focused = false
                    path.append(.predicate(row))
                } label: {
                    LinkTargetRow(title: row.title, slug: row.slug, type: row.type, content: row.content)
                }
                .pickListRow()
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .dismissesKeyboardInteractively()
        .background(Palette.page)
        .safeAreaInset(edge: .top, spacing: 0) {
            LinkSearchField(text: $search.query, prompt: "Search for a record to link")
                .focused($focused)
                .padding(.horizontal, Space.margin)
                .padding(.vertical, Space.metaGap)
                .background(Palette.page)
        }
        .overlay {
            if search.results.isEmpty {
                Group {
                    if search.isSearching {
                        LoadingIndicator(label: "Searching")
                    } else if let error = search.error {
                        EmptyMessage(title: "Search failed", message: error.message)
                    } else if search.query.trimmingCharacters(in: .whitespaces).isEmpty {
                        EmptyMessage(title: "Find a record", message: "Search by title, author, tag or text.")
                    } else {
                        EmptyMessage(title: "No results", message: "Nothing matches “\(search.query)”.")
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .onAppear { focused = true }
        .navigationTitle("Add link")
        .inlineNavigationTitle()
    }
}

/// A rounded search field: the magnifying glass, the text, and a clear button while there's text.
private struct LinkSearchField: View {
    @Binding var text: String
    let prompt: String

    var body: some View {
        HStack(spacing: Space.metaGap) {
            Image(systemName: Symbol.search)
                .foregroundStyle(Palette.textDimmed)
                .accessibilityHidden(true)
            TextField(prompt, text: $text, prompt: Text(verbatim: prompt).foregroundStyle(Palette.textDimmed))
                .textFieldStyle(.plain)
                .foregroundStyle(Palette.text)
                .autocorrectionDisabled()
                .submitLabel(.search)
            if !text.isEmpty {
                Button {
                    text = ""
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .foregroundStyle(Palette.textDimmed)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Clear search")
            }
        }
        .font(Typography.linkTitle)
        .padding(.horizontal, Space.cardPadding)
        .frame(minHeight: Metrics.prominentButtonHeight - 8)
        .background(Palette.elevated, in: Radius.shape(Radius.button))
    }
}

/// "Add link", step two: how the record relates to the one picked, as the types that fit the two kinds of record
/// (`LinkChoices.new`: "Tagged with", "About"…), each with when to pick it. Picking one adds the link and returns.
struct LinkPredicatePicker: View {
    let target: ListRecord
    let from: LinkViewpoint
    let choose: (Predicate) -> Void

    var body: some View {
        List {
            ForEach(LinkChoices.new(viewedType: from.type, viewedTitle: from.title, linkedType: target.type)) {
                choice in
                Button {
                    choose(choice.predicate)
                } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: choice.label)
                            .font(Typography.linkTitle)
                            .foregroundStyle(Palette.text)
                        if let hint = choice.hint {
                            Text(verbatim: hint)
                                .font(Typography.note)
                                .foregroundStyle(Palette.textMuted)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
                }
                .pickListRow()
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(Palette.page)
        .safeAreaInset(edge: .top, spacing: 0) {
            VStack(alignment: .leading, spacing: Space.iconGap) {
                Text("Linking to")
                    .font(Typography.metadataLabel)
                    .foregroundStyle(Palette.textMuted)
                LinkTargetRow(title: target.title, slug: target.slug, type: target.type, content: target.content)
            }
            .padding(.horizontal, Space.margin)
            .padding(.top, Space.metaGap)
            .padding(.bottom, Space.detailGap)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Palette.page)
        }
        .navigationTitle("How is it linked?")
        .inlineNavigationTitle()
    }
}

extension View {
    /// A row of the Add link lists: on the page, on the same margin as the search field and header above it.
    fileprivate func pickListRow() -> some View {
        listRowBackground(Palette.page.view)
            .listRowSeparatorTint(Palette.border.color)
            .listRowInsets(EdgeInsets(top: Space.cardPadding, leading: Space.margin, bottom: Space.cardPadding,
                                      trailing: Space.margin))
            .alignmentGuide(.listRowSeparatorLeading) { _ in 0 }
    }
}

/// A record in a pick list: its type's symbol, then its title, else the start of its text (a highlight), else its
/// slug.
struct LinkTargetRow: View {
    let title: String?
    let slug: String
    let type: RecordType
    var content: String? = nil

    var body: some View {
        let name = title.nonBlank ?? excerpt ?? slug
        HStack(spacing: Space.metaGap) {
            Image(systemName: type.symbolName)
                .font(Typography.count)
                .foregroundStyle(Palette.textDimmed)
                .frame(width: 20)
                .accessibilityHidden(true)
            Text(verbatim: name)
                .font(title.nonBlank == nil && excerpt != nil ? Typography.cardBody : Typography.linkTitle)
                .foregroundStyle(Palette.text)
                .lineLimit(2)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityLabel(Text(verbatim: "\(name), \(type.displayName)"))
    }

    /// The content's first line, Markdown quote and emphasis marks left out.
    private var excerpt: String? {
        content?.split(whereSeparator: \.isNewline)
            .lazy
            .map { $0.trimmingCharacters(in: CharacterSet(charactersIn: "> *_").union(.whitespaces)) }
            .first { !$0.isEmpty }
    }
}
