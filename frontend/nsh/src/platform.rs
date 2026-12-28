use base64::Engine;
use nsh_core::element::{AssetFile, AssetKind};
use nsh_core::prelude::*;

#[cfg(arkive_browser)]
use wasm_bindgen::prelude::*;

#[cfg(arkive_browser)]
#[wasm_bindgen(
    inline_js = "export function enableCatalogWeights() { for (const face of document.fonts) { if (face.family === 'Noto Sans SC Thin' && face.weight === '100') face.weight = '100 900'; } }"
)]
extern "C" {
    #[wasm_bindgen(js_name = enableCatalogWeights)]
    pub fn enable_catalog_weights();
}

macro_rules! catalog_fonts {
    ($($subset:literal),+) => {
        &[$(AssetFile {
            uri: concat!("asset:/@arkive-nsh/fonts/noto-sans-sc-", $subset, "-wght-normal.woff2"),
            source: concat!(env!("CARGO_MANIFEST_DIR"), "/../apps/meta/public/fonts/noto-sans/2088de758f2d1c3f/files/noto-sans-sc-", $subset, "-wght-normal.woff2"),
            kind: AssetKind::Font,
        }),+]
    };
}

pub const CATALOG_FONTS: &[AssetFile] = catalog_fonts!(
    "latin", "104", "105", "106", "107", "108", "109", "110", "111", "112", "113", "114", "115",
    "116", "117", "118", "119"
);

pub fn webp(bytes: &[u8]) -> String {
    format!(
        "data:image/webp;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    )
}

pub fn chinese() -> bool {
    locale().language() == "zh"
}
