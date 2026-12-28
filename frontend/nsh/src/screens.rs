use crate::{platform, ui};
use nsh_core::keymap::When;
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
    let search = ui::SearchLabels {
        placeholder: lines.next().unwrap(),
        field: lines.next().unwrap(),
        clear: lines.next().unwrap(),
        submit: lines.next().unwrap(),
    };
    let field = element_ref();
    on_key_with(
        "/",
        KeyOptions {
            when: When::NotEditing,
            ..Default::default()
        },
        move |_| field.focus(),
    );
    let width = window().width.0;
    let grid = ui::Grid::new(width);
    let gap = if grid.mobile {
        2.25 * ui::REM + ui::CONTROL_HEIGHT
    } else {
        1.5 * ui::REM
    };
    view()
        .flex_1()
        .bg(ui::background)
        .font_family("Noto Sans SC Thin")
        .px(px(grid.gutter))
        .pt(px(if grid.mobile { 4.5 } else { 6.25 } * ui::REM))
        .gap(px(gap))
        .child(ui::search(query, field, search))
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
