use nsh_core::element::desktop::window as app_window;
use nsh_core::prelude::*;

mod catalog;
mod platform;
mod screens;
mod search;
mod ui;

#[native_module("arkive/native")]
fn native(registry: &mut Registry) {
    #[cfg(any(arkive_browser, target_os = "macos"))]
    registry.assets(platform::ADDITIONAL_FONTS);
    #[cfg(not(arkive_miniprogram))]
    registry.assets(platform::CATALOG_FONTS);
    #[cfg(any(arkive_browser, target_os = "macos"))]
    registry.assets(platform::TRADITIONAL_FONTS);
    #[cfg(not(arkive_miniprogram))]
    registry.assets(&[platform::TITLE_FONT]);
    registry.assets(platform::ARTWORK);
    registry.assets(platform::HEADER);
    registry.assets(platform::ACCOUNT);
    registry.assets(platform::EMPTY_SEARCH);
    registry.assets(platform::DESKTOP);
    registry.assets(platform::CARDS);
    registry.register::<App>();
}

#[component]
pub fn App() -> impl IntoElement {
    app_window().id("main").content(screens::catalog)
}
