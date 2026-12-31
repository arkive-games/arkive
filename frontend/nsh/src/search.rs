use icu_normalizer::{ComposingNormalizerBorrowed, DecomposingNormalizerBorrowed};

mod phonetic;
mod similar;

const OPERATORS: &str = "\u{2265}\u{2264}><=";

fn normalize(value: &str) -> String {
    let decomposed = DecomposingNormalizerBorrowed::new_nfkd().normalize(value);
    let stripped: String = decomposed.chars().filter(|character| !matches!(character,
        '\u{0300}'..='\u{036f}' | '\u{1ab0}'..='\u{1aff}' | '\u{1dc0}'..='\u{1dff}' | '\u{fe20}'..='\u{fe2f}'
    )).collect();
    ComposingNormalizerBorrowed::new_nfc()
        .normalize(&stripped)
        .replace(['\u{200b}', '\u{200c}', '\u{200d}', '\u{feff}'], "")
        .to_lowercase()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn han(character: char) -> bool {
    matches!(character, '\u{4e00}'..='\u{9fff}')
}

struct Text {
    normal: String,
    compact: String,
    chinese: Vec<char>,
}

impl Text {
    fn new(normal: String) -> Self {
        let compact = normal
            .chars()
            .filter(|character| character.is_alphanumeric() || OPERATORS.contains(*character))
            .collect();
        let chinese = normal.chars().filter(|character| han(*character)).collect();
        Self {
            normal,
            compact,
            chinese,
        }
    }

    fn token(value: &str) -> Self {
        let mut text = Self::new(value.to_owned());
        if text.compact.is_empty() {
            text.compact.clone_from(&text.normal);
        }
        text
    }

    fn words(&self) -> impl Iterator<Item = &str> {
        self.normal
            .split(|character: char| !character.is_alphanumeric())
            .filter(|word| !word.is_empty())
    }

    fn direct(&self, query: &Text, weight: f64) -> f64 {
        let primary = weight >= 0.9;
        let short =
            query.normal.len() <= 3 && query.normal.bytes().all(|byte| byte.is_ascii_lowercase());
        let compact = !short && !query.compact.is_empty();
        if self.normal == query.normal || compact && self.compact == query.compact {
            return if primary {
                6500.0 + weight * 400.0
            } else {
                4600.0 + weight * 300.0
            };
        }
        let ratio = |target: &str| {
            (query.normal.encode_utf16().count() as f64
                / target.encode_utf16().count().max(1) as f64)
                .min(1.0)
        };
        if self.normal.starts_with(&query.normal)
            || compact && self.compact.starts_with(&query.compact)
        {
            return if primary {
                6000.0 + weight * 350.0 + ratio(&self.normal) * 50.0
            } else {
                4350.0 + weight * 250.0 + ratio(&self.normal) * 40.0
            };
        }
        if let Some(index) = self.words().position(|word| {
            word.starts_with(&query.normal) || compact && word.starts_with(&query.compact)
        }) {
            let penalty = (index * 8).min(40) as f64;
            return if primary {
                5600.0 + weight * 300.0 - penalty
            } else {
                4200.0 + weight * 160.0 - penalty
            };
        }
        let found = self
            .normal
            .find(&query.normal)
            .map(|index| (&self.normal, index))
            .or_else(|| {
                if !compact {
                    return None;
                }
                self.compact
                    .find(&query.compact)
                    .map(|index| (&self.compact, index))
            });
        let Some((target, offset)) = found else {
            return 0.0;
        };
        let bonus = 40usize.saturating_sub(target[..offset].encode_utf16().count() * 2) as f64;
        match (primary, short) {
            (true, true) => 4150.0 + weight * 200.0 + ratio(target) * 40.0 + bonus * 0.5,
            (false, true) => 3500.0 + weight * 150.0 + ratio(target) * 30.0,
            (true, false) => 5000.0 + weight * 350.0 + ratio(target) * 60.0 + bonus,
            (false, false) => 3900.0 + weight * 200.0 + ratio(target) * 40.0 + bonus * 0.5,
        }
    }

    fn score(&self, token: &Text, weight: f64) -> f64 {
        let direct = self.direct(token, weight);
        if direct > 0.0
            || token
                .normal
                .chars()
                .any(|character| OPERATORS.contains(character))
            || !(2..=64).contains(&token.compact.encode_utf16().count())
            || token.compact.bytes().all(|byte| byte.is_ascii_digit())
        {
            return direct;
        }
        phonetic::pinyin(self, token, weight)
            .or_else(|| similar::subsequence(self, token, weight))
            .or_else(|| phonetic::homophone(self, token, weight))
            .or_else(|| similar::typo(self, token, weight))
            .unwrap_or(0.0)
    }
}

pub struct Query {
    phrase: Text,
    tokens: Vec<Text>,
}

pub struct Score {
    pub rank: f64,
    pub weakest: f64,
}

impl Query {
    pub fn new(query: &str) -> Self {
        let phrase = Text::new(normalize(query));
        let tokens = phrase
            .normal
            .split_whitespace()
            .take(32)
            .map(Text::token)
            .collect();
        Self { phrase, tokens }
    }

    pub fn score(&self, fields: &[(&str, f64)]) -> Option<Score> {
        if self.tokens.is_empty() {
            return Some(Score {
                rank: 1.0,
                weakest: 1.0,
            });
        }
        let prepared: Vec<_> = fields
            .iter()
            .filter(|(text, _)| !text.trim().is_empty())
            .map(|(text, weight)| (Text::new(normalize(text)), *weight))
            .collect();
        let mut rank = 0.0;
        let mut weakest = f64::INFINITY;
        for token in &self.tokens {
            let best = prepared
                .iter()
                .map(|(field, weight)| field.score(token, *weight))
                .fold(0.0, f64::max);
            if best == 0.0 {
                return None;
            }
            rank += best;
            weakest = weakest.min(best);
        }
        rank /= self.tokens.len() as f64;
        if self.tokens.len() > 1 {
            let best = prepared
                .iter()
                .map(|(field, weight)| field.direct(&self.phrase, *weight))
                .fold(0.0, f64::max);
            if best > 0.0 {
                rank += 600.0 + best * 0.1;
            }
        }
        Some(Score { rank, weakest })
    }
}
