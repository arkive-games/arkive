use nsh_core::element::desktop::window as app_window;
use nsh_core::prelude::*;

mod catalog;
mod platform;
mod screens;
mod ui;

#[native_module("arkive/native")]
fn native(registry: &mut Registry) {
    #[cfg(not(arkive_miniprogram))]
    registry.assets(platform::CATALOG_FONTS);
    #[cfg(not(arkive_miniprogram))]
    registry.assets(&[platform::TITLE_FONT]);
    registry.assets(platform::ARTWORK);
    registry.assets(platform::CARDS);
    registry.register::<App>();
}

#[component]
pub fn App() -> impl IntoElement {
    #[cfg(arkive_browser)]
    platform::enable_catalog_weights();
    app_window().id("main").content(screens::catalog)
}
