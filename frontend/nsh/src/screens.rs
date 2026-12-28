use crate::{platform, ui};
use nsh_core::prelude::*;

fn matches_game(name: &str, query: &str) -> bool {
    let needle = query.trim().to_lowercase();
    name.to_lowercase().contains(&needle) || "palworld".contains(&needle)
}

pub fn catalog() -> impl IntoElement {
    let query = signal(String::new());
    let chinese = platform::chinese();
    let labels = if chinese {
        include_str!("../locales/zh-CN.txt")
    } else {
        include_str!("../locales/en-US.txt")
    };
    let mut lines = labels.lines();
    let name = lines.next().unwrap();
    let summary = lines.next().unwrap();
    let placeholder = lines.next().unwrap();
    let width = window().width.0;
    let grid = ui::Grid::new(width);
    view()
        .flex_1()
        .bg(ui::background)
        .font_family("Noto Sans SC Thin")
        .px(px(grid.gutter))
        .pt(px(6.25 * ui::REM))
        .gap(px(1.5 * ui::REM))
        .child(ui::search(query, placeholder))
        .child(when(
            move || matches_game(name, &query.get()),
            move || ui::game_card(grid, name, summary),
        ))
}

#[cfg(test)]
mod tests {
    use super::matches_game;

    #[test]
    fn chinese_catalog_supports_english_search_and_clear() {
        let name = include_str!("../locales/zh-CN.txt").lines().next().unwrap();
        assert!(matches_game(name, "Palworld"));
        assert!(matches_game(name, name));
        assert!(!matches_game(name, "AION2"));
        assert!(matches_game(name, ""));
    }
}
