use super::REM;
use nsh_core::element::ImageSrc;
use nsh_core::prelude::*;
use std::fmt::Write;

pub const FOOTER_HEIGHT: f32 = 3.25 * REM;
const HEIGHT: f32 = 34.0;
const SHIP: &str = "M11 2 L11 18 L3 18 Z M13 5 L13 18 L20 18 Z M2 20 H22 L19 24 H5 Z";

fn wave(position: f32) -> f32 {
    26.0 + 1.8 * (position / 40.0 * std::f32::consts::TAU).sin()
}

fn accent() -> &'static str {
    if dark() { "#ffc53d" } else { "#ab6400" }
}

fn route(width: f32, completed: bool) -> ImageSrc {
    let mut path = String::new();
    for position in (0..=width as usize + 6).step_by(6) {
        let command = if position == 0 { 'M' } else { 'L' };
        write!(path, "{command}{position} {:.2}", wave(position as f32)).unwrap();
    }
    let stroke = if completed {
        "stroke-width='2'"
    } else {
        "stroke-opacity='.22'"
    };
    ImageSrc::svg_markup(&format!(
        "<svg xmlns='http://www.w3.org/2000/svg' width='{width}' height='{HEIGHT}'><path fill='none' stroke='{}' {stroke} d='{path}'/></svg>",
        accent()
    ))
}

pub fn indicator(content: Signal<f32>, offset: Signal<f32>) -> impl IntoElement {
    let width = window().width.0;
    let height = window().height.0;
    let progress = move || {
        let distance = content.get() + FOOTER_HEIGHT - height;
        if distance > 1.0 {
            (offset.get() / distance).clamp(0.0, 1.0)
        } else {
            1.0
        }
    };
    let ship = move || (progress() * width).clamp(14.0, width - 14.0);
    view()
        .test_id("footer-voyage")
        .absolute()
        .pointer_events(PointerEvents::None)
        .top(move || px((content.get() - offset.get()).min(height - 8.0) - 26.0))
        .w(px(width))
        .h(px(HEIGHT))
        .child(image(move || route(width, false)).w(px(width)).h(px(HEIGHT)))
        .child(
            view()
                .absolute()
                .overflow_hidden()
                .w(move || px(progress() * width))
                .h(px(HEIGHT))
                .child(image(move || route(width, true)).w(px(width)).h(px(HEIGHT))),
        )
        .child(
            image(|| ImageSrc::svg_markup(&format!(
                "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 26' width='24' height='26'><path fill='{}' d='{SHIP}'/></svg>", accent()
            )))
            .test_id("voyage-ship")
            .absolute()
            .left(move || px(ship() - 0.75 * REM))
            .top(move || px(wave(ship()) - 1.625 * REM))
            .w(px(1.5 * REM))
            .h(px(1.625 * REM)),
        )
}
