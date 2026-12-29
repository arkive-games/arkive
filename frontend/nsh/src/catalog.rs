#[derive(Clone, Copy)]
pub struct Language {
    pub tag: &'static str,
    pub labels: &'static str,
    pub font: &'static str,
    games: &'static str,
}

macro_rules! language {
    ($tag:literal, $font:literal) => {
        Language {
            tag: $tag,
            labels: include_str!(concat!("../locales/", $tag, ".txt")),
            font: concat!("Noto Sans ", $font, " Thin"),
            games: include_str!(concat!("../locales/", $tag, ".tsv")),
        }
    };
}

pub const LANGUAGES: &[Language] = &[
    language!("en-US", "SC"),
    language!("zh-CN", "SC"),
    #[cfg(any(arkive_browser, arkive_miniprogram, target_os = "macos"))]
    language!("zh-TW", "TC"),
    #[cfg(any(arkive_browser, arkive_miniprogram, target_os = "macos"))]
    language!("ja-JP", "SC"),
    #[cfg(any(arkive_browser, arkive_miniprogram, target_os = "macos"))]
    language!("ko-KR", "SC"),
];

#[derive(Clone, Copy)]
pub struct Catalog {
    pub label: &'static str,
    #[cfg(target_os = "macos")]
    pub font: &'static str,
    pub categories: [&'static str; 5],
    source: &'static str,
}

#[derive(Default, Clone, Copy, PartialEq)]
pub struct Results {
    pub counts: [usize; 5],
    pub order: [Option<usize>; 10],
}

#[derive(Clone, Copy)]
pub struct Game {
    pub id: &'static str,
    groups: &'static str,
    pub name: &'static str,
    description: &'static str,
    aliases: &'static str,
    pub summary: &'static str,
    pub bookmark: &'static str,
    pub note: Option<&'static str>,
}

impl Catalog {
    pub fn new(language: Language) -> Self {
        let (header, source) = language.games.split_once('\n').unwrap();
        let mut fields = header.split('\t');
        Self {
            label: fields.next().unwrap(),
            #[cfg(target_os = "macos")]
            font: language.font,
            categories: std::array::from_fn(|_| fields.next().unwrap()),
            source,
        }
    }

    pub fn games(self) -> impl Iterator<Item = Game> {
        self.source.lines().map(|record| {
            let mut fields = record.split('\t');
            Game {
                id: fields.next().unwrap(),
                groups: fields.next().unwrap(),
                name: fields.next().unwrap(),
                description: fields.next().unwrap(),
                aliases: fields.next().unwrap(),
                summary: fields.next().unwrap(),
                bookmark: fields.next().unwrap(),
                note: fields.next(),
            }
        })
    }

    pub fn filter(self, query: &str, selected: usize) -> Results {
        let mut results = Results::default();
        let query = crate::search::Query::new(query);
        let mut matches = self
            .games()
            .enumerate()
            .filter_map(|(position, game)| {
                let score = query.score(&[
                    (game.name, 1.0),
                    (game.id, 0.9),
                    (game.aliases, 0.85),
                    (game.description, 0.45),
                ])?;
                let mut categories = [true, false, false, false, false];
                for group in game.groups.split(',') {
                    categories[group.parse::<usize>().unwrap()] = true;
                }
                Some((position, categories, score))
            })
            .collect::<Vec<_>>();
        let has_direct = |category: usize| {
            matches
                .iter()
                .any(|(_, groups, score)| groups[category] && score.weakest >= 3900.0)
        };
        let direct = has_direct(0);
        let selected_direct = has_direct(selected);
        matches.sort_by(|left, right| right.2.rank.total_cmp(&left.2.rank));
        let mut next = results.order.iter_mut();
        for (position, categories, score) in matches {
            if !direct || score.weakest >= 3000.0 {
                for (total, included) in results.counts.iter_mut().zip(categories) {
                    *total += usize::from(included);
                }
            }
            if categories[selected] && (!selected_direct || score.weakest >= 3000.0) {
                *next.next().unwrap() = Some(position);
            }
        }
        results
    }
}

#[cfg(test)]
mod tests {
    use super::Catalog;

    fn ranked(chinese: bool, query: &str, category: usize) -> Vec<&'static str> {
        let catalog = Catalog::new(super::LANGUAGES[usize::from(chinese)]);
        let records: Vec<_> = catalog.games().collect();
        catalog
            .filter(query, category)
            .order
            .into_iter()
            .flatten()
            .map(|index| records[index].id)
            .collect()
    }

    #[test]
    fn normalized_queries_and_transpositions_find_the_original_title() {
        for query in [
            "palwrold",
            "plwrld",
            "P\u{e1}lworld",
            "\u{ff30}\u{ff21}\u{ff2c}world",
            "pal\u{200b}world",
        ] {
            assert_eq!(ranked(false, query, 0), ["palworld"], "{query}");
        }
        assert!(ranked(false, ">=pal", 0).is_empty());
        assert_eq!(ranked(false, "3", 0), ["ro3"]);
    }

    #[test]
    fn phonetic_matches_respect_localized_search_fields() {
        for query in ["huanshoupalu", "\u{6362}\u{552e}\u{5e15}\u{9c81}"] {
            assert_eq!(ranked(true, query, 0), ["palworld"]);
            assert!(ranked(false, query, 0).is_empty());
        }
        assert_eq!(
            ranked(true, "\u{5730}\u{56fe}", 0),
            ["palworld", "pbz", "aion2", "vrising", "gmzz"]
        );
    }

    #[test]
    fn weighted_results_follow_the_portal_with_and_without_a_category() {
        assert_eq!(ranked(false, "pal", 0), ["palworld", "silverpalace"]);
        assert_eq!(ranked(false, "find", 0), ["silverpalace", "glimmith"]);
        assert_eq!(ranked(false, "of", 0), ["oss", "gmzz", "glimmith", "pbz"]);
        assert_eq!(ranked(false, "of", 2), ["oss", "glimmith", "pbz"]);
    }

    #[test]
    fn published_counts_include_games_in_multiple_categories() {
        for language in &super::LANGUAGES[..2] {
            let catalog = Catalog::new(*language);
            assert_eq!(catalog.filter("", 0).counts, [10, 3, 4, 3, 1]);
            assert_eq!(catalog.filter("V Rising", 0).counts, [1, 0, 1, 1, 0]);
            let hidden = catalog.filter("Palworld", 1);
            assert!(hidden.order[0].is_none());
            assert_eq!(hidden.counts, [1, 0, 0, 1, 0]);
            assert!(catalog.filter("hspl", 3).order[0].is_some());
        }
    }
}
