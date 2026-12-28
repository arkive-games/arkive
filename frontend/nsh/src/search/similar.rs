use super::{Text, han};

fn tightest(query: &[char], target: &[char], limit: usize) -> Option<(usize, usize)> {
    if query.len() >= target.len() || target.len() > 160 {
        return None;
    }
    let mut best = None;
    let mut span = limit + 1;
    for start in 0..=target.len() - query.len() {
        if target[start] != query[0] {
            continue;
        }
        let mut matched = 1;
        for index in start + 1..target.len().min(start + span - 1) {
            if target[index] == query[matched] {
                matched += 1;
            }
            if matched == query.len() {
                span = index - start + 1;
                best = Some((start, span));
                break;
            }
        }
    }
    best
}

pub(super) fn subsequence(field: &Text, token: &Text, weight: f64) -> Option<f64> {
    let query: Vec<_> = token.compact.chars().collect();
    let length = query.len();
    if length < 2 {
        return None;
    }
    if !token.chinese.is_empty() && !field.chinese.is_empty() {
        let target: Vec<_> = field.compact.chars().collect();
        let (start, span) = tightest(&query, &target, (length * 3).max(length + 4))?;
        let bonus = if start == 0 {
            60.0
        } else {
            40usize.saturating_sub(start * 3) as f64
        };
        return Some(2450.0 + weight * 260.0 + length as f64 / span as f64 * 160.0 + bonus);
    }
    if !query.iter().all(char::is_ascii_lowercase) {
        return None;
    }
    let initials: Vec<_> = field
        .words()
        .filter_map(|word| word.chars().next())
        .collect();
    if length <= 3
        && (weight < 0.8 || !(initials.len() == length || length == 3 && initials.len() <= 4))
    {
        return None;
    }
    if let Some(start) = initials
        .windows(length)
        .take(if length <= 3 { 1 } else { initials.len() })
        .position(|window| window == query)
    {
        let bonus = if start != 0 {
            0.0
        } else if initials.len() == length {
            80.0
        } else {
            40.0
        };
        return Some(2550.0 + weight * 240.0 + bonus);
    }
    if length < 4 {
        return None;
    }
    let target: Vec<_> = field.compact.chars().collect();
    let (_, span) = tightest(&query, &target, length + 3)?;
    Some(2400.0 + weight * 220.0 + length as f64 / span as f64 * 120.0)
}

fn distance(query: &[char], candidate: &[char], limit: usize) -> usize {
    let mut older = [0usize; 67];
    let mut previous = std::array::from_fn::<_, 67, _>(|index| index);
    let mut current = [0usize; 67];
    for row in 1..=query.len() {
        current[0] = row;
        let mut least = row;
        for column in 1..=candidate.len() {
            let cost = usize::from(query[row - 1] != candidate[column - 1]);
            let mut value =
                (previous[column - 1] + cost).min(previous[column].min(current[column - 1]) + 1);
            if row > 1
                && column > 1
                && query[row - 1] == candidate[column - 2]
                && query[row - 2] == candidate[column - 1]
            {
                value = value.min(older[column - 2] + 1);
            }
            least = least.min(value);
            current[column] = value;
        }
        if least > limit {
            return limit + 1;
        }
        std::mem::swap(&mut older, &mut previous);
        std::mem::swap(&mut previous, &mut current);
    }
    previous[candidate.len()]
}

pub(super) fn typo(field: &Text, token: &Text, weight: f64) -> Option<f64> {
    let chinese = !token.chinese.is_empty();
    let query: Vec<_> = token.compact.chars().collect();
    let length = query.len();
    if length < 2 || (chinese && field.chinese.is_empty()) || (!chinese && length < 4) {
        return None;
    }
    let limit = if length >= (if chinese { 8 } else { 7 }) {
        2
    } else {
        1
    };
    let target: Vec<_> = field.compact.chars().collect();
    let mut best = (limit + 1, usize::MAX);
    let evaluate = |candidate: &[char], best: &mut (usize, usize)| {
        let gap = length.abs_diff(candidate.len());
        if gap > limit || (!chinese && candidate.len() < 3) {
            return;
        }
        let edits = distance(&query, candidate, limit);
        *best = (*best).min((edits, gap));
    };
    if chinese && length == 2 {
        if (2..=3).contains(&target.len()) {
            evaluate(&target, &mut best);
        }
        let original: Vec<_> = field.normal.chars().collect();
        for segment in original
            .split(|character| !han(*character))
            .filter(|part| (2..=3).contains(&part.len()))
        {
            evaluate(segment, &mut best);
        }
    } else if chinese {
        if length >= 4 && target.len() > length + limit && target.len() <= 80 {
            for width in length..=length + 1 {
                for window in target.windows(width) {
                    evaluate(window, &mut best);
                }
            }
        } else if length != 3 || target.len() >= 3 {
            evaluate(&target, &mut best);
        }
    } else {
        for word in field.words() {
            let candidate: Vec<_> = word.chars().collect();
            evaluate(&candidate, &mut best);
            if length >= 5 && candidate.len() > length + limit {
                evaluate(&candidate[..length + 1], &mut best);
                evaluate(&candidate[..length], &mut best);
            }
        }
        if best.0 > 1 {
            evaluate(&target, &mut best);
        }
    }
    if best.0 > limit {
        return None;
    }
    let base = if best.0 == 1 { 1450.0 } else { 1050.0 };
    let penalty = if chinese { 40.0 } else { 35.0 };
    Some(base + weight * 300.0 + 120.0 - best.1 as f64 * penalty)
}
