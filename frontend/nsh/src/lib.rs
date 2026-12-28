use nsh_core::element::desktop::window as app_window;
use nsh_core::prelude::*;

mod platform;
mod screens;
mod ui;

#[native_module("arkive/native")]
fn native(registry: &mut Registry) {
    registry.register::<App>();
}

#[component]
pub fn App() -> impl IntoElement {
    app_window().id("main").content(screens::catalog)
}
