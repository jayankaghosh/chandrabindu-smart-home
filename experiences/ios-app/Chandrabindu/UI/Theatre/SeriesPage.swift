import SwiftUI

/// A series: what it's about, where to carry on, its seasons and the episodes of the one picked.
struct SeriesPage: View {
    @Environment(\.dismiss) private var dismiss
    let store: TheatreStore
    let series: Series
    /// `at` nil: from where it was left, once asked.
    let play: (Episode, Int?) -> Void
    @State private var season: Int?

    var body: some View {
        let progress = SeriesPlace(store.places.series[series.id])
        let resume = series.resume(progress)
        let main = resume?.episode ?? series.episodes[0]
        let now = (resume?.at ?? 0) > 0 ? progress?.place : nil
        let shown = season ?? main.season
        GeometryReader { g in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 16) {
                    VStack(alignment: .leading, spacing: 12) {
                        Text(series.title).font(.system(size: 32, weight: .bold)).accessibilityAddTraits(.isHeader)
                        Text([series.details.year.map(String.init), series.info].compactMap { $0 }.joined(separator: "  ·  ")).font(.system(size: 15)).foregroundStyle(Stage.soft)
                        if let about = series.details.description { Text(about).font(.system(size: 15)).foregroundStyle(Tw.slate200) }
                        carryOn(main, now) { play(main, resume?.at ?? 0) }
                        rates
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, g.size.height * 0.28)
                    .background(alignment: .top) { TheatreBackdrop(store: store, card: DriveCard(series), height: g.size.height * 0.6) }
                    seasons(shown)
                    ForEach(series.episodes.filter { $0.season == shown }) { ep in
                        EpisodeRow(store: store, series: series, episode: ep) { play(ep, nil) }
                    }
                }
                .frame(maxWidth: 900).frame(maxWidth: .infinity)
                .padding(.bottom, 32)
            }
            .ignoresSafeArea(edges: .top)
        }
        .background(Stage.ink.ignoresSafeArea())
        .overlay(alignment: .topLeading) {
            Button { dismiss() } label: {
                Label("Back", systemImage: "chevron.left").font(.system(size: 16, weight: .medium)).padding(.horizontal, 16).frame(minHeight: 44)
                    .background(Color(hex: 0x050509, alpha: 0.6), in: Capsule())
            }
            .padding(.leading, 12).padding(.top, 4)
        }
        .foregroundStyle(.white)
        .toolbar(.hidden, for: .navigationBar)
    }

    private func carryOn(_ ep: Episode, _ now: Place?, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 14) {
                Image(systemName: "play.fill").font(.system(size: 20))
                VStack(alignment: .leading, spacing: 4) {
                    Text("\(now == nil ? "Play" : "Resume") \(ep.code)").font(.system(size: 17, weight: .bold))
                    Text([ep.label, now?.left].compactMap { $0 }.joined(separator: "  ·  ")).font(.system(size: 13)).opacity(0.75).lineLimit(1)
                    if let now { ProgressView(value: now.part).tint(Stage.accent).accessibilityHidden(true) }
                }
                Spacer(minLength: 0)
            }
            .foregroundStyle(Tw.slate900)
            .padding(.horizontal, 18).padding(.vertical, 12)
            .background(.white, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .buttonStyle(PressableStyle())
    }

    private var rates: some View {
        let rating = store.taste.ratings[series.id]
        return HStack(spacing: 10) {
            rate(1, rating == 1, rating == 1 ? "Liked" : "Like", "hand.thumbsup")
            rate(-1, rating == -1, rating == -1 ? "Disliked" : "Dislike", "hand.thumbsdown")
        }
    }

    private func rate(_ r: Int, _ on: Bool, _ label: String, _ symbol: String) -> some View {
        StageButton(title: label, symbol: on ? symbol + ".fill" : symbol, solid: on) { Task { await store.rate(series.id, on ? 0 : r) } }
            .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func seasons(_ shown: Int) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 10) {
                ForEach(series.seasons, id: \.self) { n in
                    let eps = series.episodes.filter { $0.season == n }
                    let seen = eps.filter { Place(store.places.films[$0.entry.path])?.finished == true }.count
                    Button { season = n } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(Series.seasonLabel(n)).font(.system(size: 15, weight: .semibold))
                            Text(seen > 0 ? "\(seen) of \(eps.count) watched" : "\(eps.count) episode\(eps.count == 1 ? "" : "s")").font(.system(size: 12)).opacity(0.75)
                        }
                        .foregroundStyle(n == shown ? Tw.slate900 : .white)
                        .padding(.horizontal, 16).padding(.vertical, 10)
                        .background(n == shown ? Color.white : .white.opacity(0.1), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                    .buttonStyle(PressableStyle())
                    .accessibilityAddTraits(n == shown ? .isSelected : [])
                }
            }
            .padding(.horizontal, 16)
        }
    }
}

private struct EpisodeRow: View {
    let store: TheatreStore
    let series: Series
    let episode: Episode
    let play: () -> Void

    var body: some View {
        let card = DriveCard(series, episode), place = Place(store.places.films[episode.entry.path])
        let left = place?.offered == true ? place : nil
        Button(action: play) {
            HStack(alignment: .top, spacing: 14) {
                Stage.tile(series.title)
                    .overlay { CardPicture(store: store, card: card, shape: .lying, points: 160) }
                    .overlay(alignment: .bottom) { if let left { ProgressLine(part: left.part).padding(6) } }
                    .frame(width: 128, height: 72)
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                VStack(alignment: .leading, spacing: 4) {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text("\(episode.number). \(episode.label)").font(.system(size: 15, weight: .semibold))
                        if let r = store.taste.ratings[episode.id], r != 0 {
                            Image(systemName: r > 0 ? "hand.thumbsup.fill" : "hand.thumbsdown.fill").font(.system(size: 12)).accessibilityLabel(r > 0 ? "Liked" : "Disliked")
                        }
                        if left == nil, place?.finished == true { Image(systemName: "checkmark").font(.system(size: 12, weight: .bold)).foregroundStyle(Tw.emerald400).accessibilityLabel("Watched") }
                    }
                    if let left { Text(left.left).font(.system(size: 12)).foregroundStyle(Tw.sky400) }
                    if let about = episode.description { Text(about).font(.system(size: 13)).foregroundStyle(Stage.faint).lineLimit(3) }
                }
                .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(PressableStyle(scale: 0.98))
        .modifier(CardMenu(store: store, card: card, open: play, inSeries: true))
        .padding(.horizontal, 16)
    }
}
