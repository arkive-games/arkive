use nsh_core::element::{AssetFile, AssetKind};
#[cfg(not(arkive_miniprogram))]
use nsh_core::prelude::*;

#[cfg(arkive_browser)]
use wasm_bindgen::prelude::*;

#[cfg(arkive_browser)]
#[wasm_bindgen(
    inline_js = "export function enableCatalogWeights() { for (const face of document.fonts) { if (face.family === 'Noto Sans SC Thin' && face.weight === '100') face.weight = '100 900'; } }
    export function releaseDialogOrigin() { document.activeElement?.blur(); }
    export function labelWidth(font, label) {
      const span = document.createElement('span');
      Object.assign(span.style, {position: 'absolute', visibility: 'hidden', whiteSpace: 'nowrap', font, fontSizeAdjust: '0.54'});
      span.textContent = label;
      document.body.append(span);
      const width = span.getBoundingClientRect().width;
      span.remove();
      return width;
    }"
)]
extern "C" {
    #[wasm_bindgen(js_name = enableCatalogWeights)]
    pub fn enable_catalog_weights();
    #[wasm_bindgen(js_name = releaseDialogOrigin)]
    pub fn release_dialog_origin();
    #[wasm_bindgen(js_name = labelWidth)]
    pub fn label_width(font: &str, label: &str) -> f32;
}

#[cfg(not(arkive_miniprogram))]
macro_rules! catalog_fonts {
    ($($subset:literal),+) => {
        &[$(AssetFile {
            uri: concat!("asset:/@arkive-nsh/fonts/noto-sans-sc-", $subset, "-wght-normal.woff2"),
            source: concat!(env!("CARGO_MANIFEST_DIR"), "/../apps/meta/public/fonts/noto-sans/2088de758f2d1c3f/files/noto-sans-sc-", $subset, "-wght-normal.woff2"),
            kind: AssetKind::Font,
        }),+]
    };
}

#[cfg(not(arkive_miniprogram))]
pub const CATALOG_FONTS: &[AssetFile] = catalog_fonts!(
    "104", "105", "106", "107", "108", "109", "110", "111", "112", "113", "114", "115", "116",
    "117", "118", "119", "latin"
);

macro_rules! artwork {
    ($name:literal, $source:literal) => {
        AssetFile {
            uri: concat!("asset:/@arkive-nsh/", $name),
            source: concat!(env!("CARGO_MANIFEST_DIR"), "/", $source, $name),
            kind: AssetKind::Image,
        }
    };
}

pub const COVER: AssetFile = artwork!("palworld-catalog.webp", "../apps/meta/src/assets/");
pub const ICON: AssetFile = artwork!("palworld-icon.webp", "../apps/meta/src/assets/");
pub const SEARCH: AssetFile = artwork!("search.svg", "icons/");
pub const SEARCH_DARK: AssetFile = artwork!("search-dark.svg", "icons/");
pub const CLEAR: AssetFile = artwork!("clear.svg", "icons/");
pub const CLEAR_DARK: AssetFile = artwork!("clear-dark.svg", "icons/");
pub const SUBMIT: AssetFile = artwork!("submit.svg", "icons/");
pub const BOOKMARK: AssetFile = artwork!("bookmark.svg", "icons/");
pub const BOOKMARK_DARK: AssetFile = artwork!("bookmark-dark.svg", "icons/");
pub const LOGO: AssetFile = artwork!("arkive-logo.svg", "../packages/map-shell/src/assets/");
pub const EYE: AssetFile = artwork!("eye.svg", "icons/");
#[cfg(not(arkive_miniprogram))]
pub const TITLE_FONT: AssetFile = AssetFile {
    uri: "asset:/@arkive-nsh/resource-han-rounded-titles.woff2",
    source: concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../packages/map-shell/src/assets/resource-han-rounded-titles.woff2"
    ),
    kind: AssetKind::Font,
};
pub const ARTWORK: &[AssetFile] = &[
    COVER,
    ICON,
    SEARCH,
    SEARCH_DARK,
    CLEAR,
    CLEAR_DARK,
    SUBMIT,
    BOOKMARK,
    BOOKMARK_DARK,
    LOGO,
    EYE,
];

#[cfg(not(arkive_miniprogram))]
pub fn chinese() -> bool {
    locale().language() == "zh"
}

#[cfg(arkive_miniprogram)]
use std::sync::atomic::{AtomicBool, Ordering};

#[cfg(arkive_miniprogram)]
static CHINESE: AtomicBool = AtomicBool::new(false);

#[cfg(arkive_miniprogram)]
#[unsafe(no_mangle)]
pub extern "C" fn arkive_set_chinese(enabled: bool) {
    CHINESE.store(enabled, Ordering::Relaxed);
}

#[cfg(arkive_miniprogram)]
pub fn chinese() -> bool {
    CHINESE.load(Ordering::Relaxed)
}
