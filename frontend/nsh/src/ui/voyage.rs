use super::REM;
use nsh_core::element::ImageSrc;
use nsh_core::prelude::*;
use std::fmt::Write;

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
    #[cfg(arkive_browser)]
    {
        format!(
            "arkive-wave:{width}:{HEIGHT}:{}:{completed}:{path}",
            accent()
        )
        .into()
    }
    #[cfg(not(arkive_browser))]
    {
        let stroke = if completed {
            "stroke-width='2'"
        } else {
            "stroke-opacity='.22'"
        };
        voyage_image(&format!(
            "<svg xmlns='http://www.w3.org/2000/svg' width='{width}' height='{HEIGHT}'><path fill='none' stroke='{}' {stroke} d='{path}'/></svg>",
            accent()
        ))
    }
}

#[cfg(not(arkive_browser))]
fn voyage_image(markup: &str) -> ImageSrc {
    #[cfg(arkive_miniprogram)]
    {
        format!("arkive-voyage:{markup}").into()
    }
    #[cfg(not(arkive_miniprogram))]
    ImageSrc::svg_markup(markup)
}

fn ship_image() -> ImageSrc {
    #[cfg(arkive_browser)]
    {
        format!("arkive-ship:{}:{SHIP}", accent()).into()
    }
    #[cfg(not(arkive_browser))]
    voyage_image(&format!(
        "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 26' width='24' height='26'><path fill='{}' d='{SHIP}'/></svg>",
        accent()
    ))
}

pub fn indicator(
    width: f32,
    height: Signal<f32>,
    content: Signal<f32>,
    footer: Signal<f32>,
    offset: Signal<f32>,
) -> impl IntoElement {
    let progress = move || {
        let distance = content.get() + footer.get() - height.get();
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
        .top(move || px((content.get() - offset.get()).min(height.get() - 8.0) - 26.0))
        .w(px(width))
        .h(px(HEIGHT))
        .child(
            image(move || route(width, false))
                .w(px(width))
                .h(px(HEIGHT)),
        )
        .child(
            view()
                .absolute()
                .overflow_hidden()
                .w(move || px(progress() * width))
                .h(px(HEIGHT))
                .child(image(move || route(width, true)).w(px(width)).h(px(HEIGHT))),
        )
        .child(
            image(ship_image)
                .test_id("voyage-ship")
                .absolute()
                .left(move || {
                    px(if cfg!(arkive_browser) {
                        ship()
                    } else {
                        ship() - 0.75 * REM
                    })
                })
                .top(move || {
                    px(if cfg!(arkive_browser) {
                        wave(ship())
                    } else {
                        wave(ship()) - 1.625 * REM
                    })
                })
                .w(px(1.5 * REM))
                .h(px(1.625 * REM)),
        )
}
