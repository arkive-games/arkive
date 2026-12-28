#[derive(Clone, Copy)]
pub struct Catalog {
    pub label: &'static str,
    pub categories: [&'static str; 5],
    source: &'static str,
}

#[derive(Default, Clone, Copy, PartialEq)]
pub struct Results {
    pub counts: [usize; 5],
    pub palworld: bool,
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

    pub fn filter(self, query: &str, selected: usize) -> Results {
        let mut results = Results::default();
        let query = query.to_lowercase();
        for record in self.source.lines() {
            let mut fields = record.split('\t');
            let id = fields.next().unwrap();
            let groups = fields.next().unwrap();
            if !query.split_whitespace().all(|term| {
                id.contains(term)
                    || fields
                        .clone()
                        .any(|field| field.to_lowercase().contains(term))
            }) {
                continue;
            }
            results.counts[0] += 1;
            for group in groups.split(',') {
                let index = group.parse::<usize>().unwrap();
                results.counts[index] += 1;
                if id == "palworld" && (selected == 0 || selected == index) {
                    results.palworld = true;
                }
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
            assert!(!hidden.palworld);
            assert_eq!(hidden.counts, [1, 0, 0, 1, 0]);
            assert!(catalog.filter("hspl", 3).palworld);
        }
    }
}
