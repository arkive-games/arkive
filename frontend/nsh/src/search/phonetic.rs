use super::Text;

fn readings(character: char) -> impl Iterator<Item = &'static str> {
    static INDEX: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/pinyin.bin"));
    static TABLE: &[&str] = include!(concat!(env!("OUT_DIR"), "/readings.rs"));
    let offset = (character as usize - 0x4e00) * 2;
    let index = u16::from_le_bytes([INDEX[offset], INDEX[offset + 1]]);
    TABLE[index as usize]
        .split(',')
        .filter(|syllable| *syllable != "-")
}

fn full(target: &[char], query: &str, index: usize, seen: &mut [u64]) -> Option<bool> {
    if query.is_empty() {
        return Some(index == target.len());
    }
    let character = *target.get(index)?;
    let bit = 1u64 << (query.len() - 1);
    if seen[index] & bit != 0 {
        return None;
    }
    seen[index] |= bit;
    for syllable in readings(character) {
        if let Some(tail) = query.strip_prefix(syllable) {
            if let Some(exact) = full(target, tail, index + 1, seen) {
                return Some(exact);
            }
        } else if (index > 0 || query.len() >= 3) && syllable.starts_with(query) {
            return Some(false);
        }
    }
    None
}

pub(super) fn pinyin(field: &Text, token: &Text, weight: f64) -> Option<f64> {
    if field.chinese.is_empty() || !token.compact.bytes().all(|byte| byte.is_ascii_lowercase()) {
        return None;
    }
    let query = token.compact.replace('v', "u");
    let target = &field.chinese;
    let count = target.len();
    let name = weight >= 0.8;
    if count <= 64 {
        for start in 0..count {
            if let Some(exact) = full(&target[start..], &query, 0, &mut [0; 64]) {
                return Some(if start > 0 {
                    3300.0 + weight * 150.0 - (start * 3).min(30) as f64
                } else if exact {
                    (if name { 4700.0 } else { 3900.0 }) + weight * 200.0
                } else {
                    (if name { 3850.0 } else { 3450.0 }) + weight * 180.0
                });
            }
        }
    }
    let prefix_only = match (name, query.len()) {
        (false, 2 | 3) if count > 6 => return None,
        (false, 2 | 3) => true,
        (true, 2) if count > 8 => return None,
        (true, 2) => count > 5,
        (true, 3) if count > 12 => return None,
        (true, 3) => count > 7,
        _ => false,
    };
    let start = target
        .windows(query.len())
        .take(if prefix_only { 1 } else { count })
        .position(|window| {
            window
                .iter()
                .zip(query.chars())
                .all(|(&character, initial)| {
                    readings(character).any(|reading| reading.starts_with(initial))
                })
        })?;
    Some(if start > 0 {
        3000.0 + weight * 80.0 - (start * 2).min(20) as f64
    } else if count == query.len() {
        (if name { 4500.0 } else { 3350.0 }) + weight * 180.0
    } else {
        (if name { 3450.0 } else { 3100.0 }) + weight * 140.0
    })
}

pub(super) fn homophone(field: &Text, token: &Text, weight: f64) -> Option<f64> {
    let query = &token.chinese;
    if query.len() < 2 {
        return None;
    }
    for (start, window) in field.chinese.windows(query.len()).enumerate() {
        if !window.iter().zip(query).all(|(&left, &right)| {
            left == right
                || readings(left).any(|reading| readings(right).any(|other| other == reading))
        }) {
            continue;
        }
        let exact = window
            .iter()
            .zip(query)
            .filter(|(left, right)| left == right)
            .count();
        let bonus = exact as f64 / query.len() as f64 * 140.0;
        return Some(if start > 0 {
            1850.0 + weight * 140.0 + bonus - (start * 3).min(30) as f64
        } else if query.len() == field.chinese.len() {
            2050.0 + weight * 180.0 + bonus
        } else {
            1950.0 + weight * 160.0 + bonus
        });
    }
    None
}
