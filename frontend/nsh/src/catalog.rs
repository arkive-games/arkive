#[derive(Clone, Copy)]
pub struct Catalog {
    pub label: &'static str,
    pub categories: [&'static str; 5],
    source: &'static str,
}

#[derive(Default, Clone, Copy, PartialEq)]
pub struct Results {
    pub counts: [usize; 5],
    pub visible: [bool; 10],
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
    pub fn new(chinese: bool) -> Self {
        let source = if chinese {
            include_str!("../locales/zh-CN.tsv")
        } else {
            include_str!("../locales/en-US.tsv")
        };
        let (header, source) = source.split_once('\n').unwrap();
        let mut fields = header.split('\t');
        Self {
            label: fields.next().unwrap(),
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
        let query = query.to_lowercase();
        for (position, game) in self.games().enumerate() {
            let fields = [game.id, game.name, game.description, game.aliases];
            if !query.split_whitespace().all(|term| {
                fields
                    .iter()
                    .any(|field| field.to_lowercase().contains(term))
            }) {
                continue;
            }
            results.counts[0] += 1;
            for group in game.groups.split(',') {
                let index = group.parse::<usize>().unwrap();
                results.counts[index] += 1;
                results.visible[position] |= selected == 0 || selected == index;
            }
        }
        results
    }
}

#[cfg(test)]
mod tests {
    use super::Catalog;

    #[test]
    fn published_counts_include_games_in_multiple_categories() {
        for chinese in [true, false] {
            let catalog = Catalog::new(chinese);
            assert_eq!(catalog.filter("", 0).counts, [10, 3, 4, 3, 1]);
            assert_eq!(catalog.filter("V Rising", 0).counts, [1, 0, 1, 1, 0]);
            let hidden = catalog.filter("Palworld", 1);
            assert!(!hidden.visible.contains(&true));
            assert_eq!(hidden.counts, [1, 0, 0, 1, 0]);
            assert!(catalog.filter("hspl", 3).visible.contains(&true));
        }
    }
}
