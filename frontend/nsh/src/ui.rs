use crate::platform;
use base64::Engine;
use nsh_base::{button, input};
use nsh_core::ObjectPosition;
use nsh_core::prelude::*;

pub const REM: f32 = 17.0;
pub fn background() -> Rgba {
    rgb(if dark() { 0x111111 } else { 0xfcfcfc })
}

fn surface() -> Rgba {
    rgb(if dark() { 0x191919 } else { 0xf9f9f9 })
}

fn foreground() -> Rgba {
    rgb(if dark() { 0xeeeeee } else { 0x202020 })
}

fn border() -> Rgba {
    rgb(if dark() { 0x3a3a3a } else { 0xd9d9d9 })
}

fn muted() -> Rgba {
    rgb(if dark() { 0xb4b4b4 } else { 0x646464 })
}

const COVER: &[u8] = include_bytes!("../../apps/meta/src/assets/palworld-catalog.webp");
const ICON: &[u8] = include_bytes!("../../apps/meta/src/assets/palworld-icon.webp");

#[derive(Clone, Copy)]
pub struct Grid {
    pub gutter: f32,
    width: f32,
}

impl Grid {
    pub fn new(width: f32) -> Self {
        let minimum = if width < 768.0 { REM } else { 2.0 * REM };
        let gutter = minimum.max((width - 80.0 * REM) / 2.0);
        let columns = if width < 768.0 {
            2.0
        } else if width <= 1024.0 {
            3.0
        } else if width <= 1280.0 {
            4.0
        } else {
            5.0
        };
        let gap = if width < 768.0 { 0.75 } else { 1.25 } * REM;
        Self {
            gutter,
            width: (width - 2.0 * gutter + gap) / columns - gap,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::Grid;

    #[test]
    fn desktop_tracks_match_measured_react_cards() {
        for (viewport, left, width) in [(1440.0, 40.0, 255.0), (1280.0, 34.0, 287.0625)] {
            let grid = Grid::new(viewport);
            assert_eq!(grid.gutter, left);
            assert_eq!(grid.width, width);
        }
    }
}

fn icon(path: &str, stroke: f32, size: f32) -> impl IntoElement {
    let svg = format!(
        r##"<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#202020" stroke-width="{stroke}" stroke-linecap="round" stroke-linejoin="round"><path d="{path}"/></svg>"##
    );
    let encoded = base64::engine::general_purpose::STANDARD.encode(svg);
    image(format!("data:image/svg+xml;base64,{encoded}")).size(px(size * REM))
}

pub fn search(query: Signal<String>, placeholder: &'static str) -> impl IntoElement {
    view()
        .self_end()
        .flex_row()
        .items_center()
        .gap(px(0.5 * REM))
        .w(px((window().width.0 - 2.0 * REM).min(23.0 * REM)))
        .h(px(3.2 * REM))
        .pl(px(REM))
        .pr(px(0.3 * REM))
        .rounded(px(2.0 * REM))
        .border_1()
        .border_color(border)
        .bg(surface)
        .focus_within(|style| style.border_color(rgb(0x007aff)))
        .child(icon(
            "M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0M21 21l-6 -6",
            1.8,
            1.25,
        ))
        .child(
            input()
                .test_id("catalog-search")
                .value(move || query.get())
                .on_change(move |value: &str| query.set(value.to_owned()))
                .placeholder(placeholder)
                .flex_1()
                .text_color(foreground)
                .text_size(px(0.875 * REM)),
        )
        .child(when(
            move || !query.get().is_empty(),
            move || {
                button()
                    .test_id("catalog-clear")
                    .on_press(move || query.set(String::new()))
                    .size(px(1.75 * REM))
                    .rounded(px(REM))
                    .items_center()
                    .justify_center()
                    .bg(|| rgb(if dark() { 0x222222 } else { 0xf0f0f0 }))
                    .child(icon("M18 6l-12 12M6 6l12 12", 2.0, 1.0))
            },
        ))
        .child(
            button()
                .test_id("catalog-submit")
                .size(px(2.5 * REM))
                .rounded(px(1.25 * REM))
                .items_center()
                .justify_center()
                .bg(rgb(0xffa621))
                .child(icon("M5 12l14 0M13 18l6 -6M13 6l6 6", 2.2, 1.0)),
        )
}

pub fn game_card(grid: Grid, name: &'static str, summary: &'static str) -> impl IntoElement {
    let padding = 0.6 * REM;
    let media = grid.width - 2.0 * (padding + 1.0);
    view()
        .test_id("catalog-palworld")
        .w(px(grid.width))
        .p(px(padding))
        .pb(px(0.75 * REM))
        .border_1()
        .border_color(border)
        .rounded(px(1.25 * REM))
        .bg(surface)
        .text_color(foreground)
        .hover(|style| style.bg(rgb(if dark() { 0x003848 } else { 0xcaf1f6 })))
        .child(
            image(platform::webp(COVER))
                .object_position(ObjectPosition::parse("53% 50%").unwrap())
                .w(px(media))
                .h(px(media * 0.75))
                .rounded(px(0.9 * REM)),
        )
        .child(
            view()
                .mt(px(0.55 * REM))
                .mx(px(0.25 * REM))
                .child(
                    view()
                        .flex_row()
                        .items_center()
                        .gap(px(0.5 * REM))
                        .child(
                            image(platform::webp(ICON))
                                .size(px(1.5 * REM))
                                .rounded(px(0.4 * REM)),
                        )
                        .child(
                            text(name)
                                .text_size(px(REM))
                                .line_height(px(1.4 * REM))
                                .font_weight(FontWeight::SEMIBOLD),
                        ),
                )
                .child(
                    text(summary)
                        .mt(px(0.125 * REM))
                        .text_size(px(0.75 * REM))
                        .line_height(px(1.125 * REM))
                        .text_color(muted),
                ),
        )
}
