use nsh_core::element::{AssetFile, AssetKind};
#[cfg(not(any(arkive_miniprogram, arkive_browser)))]
use nsh_core::prelude::locale;
#[cfg(target_os = "macos")]
use nsh_core::storage::Storage;

#[cfg(arkive_browser)]
use wasm_bindgen::prelude::*;

#[cfg(arkive_browser)]
#[wasm_bindgen(inline_js = "export function configureCatalogText(language) {
      document.documentElement.lang = language;
      for (const face of document.fonts) {
        if (['Noto Sans SC Thin', 'Noto Sans TC Thin'].includes(face.family) && face.weight === '100') face.weight = '100 900';
      }
    }
    export function releaseDialogOrigin() { document.activeElement?.blur(); }
    export function visitPortal(url) { location.assign(url); }
    export function openExternal(url) { window.open(url, '_blank', 'noopener,noreferrer'); }
    export function localPreview() { return ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname); }
    export function labelWidth(font, label) {
      if (document.documentElement.lang === 'zh-TW') font = font.replace('Sans SC', 'Sans TC');
      const span = document.createElement('span');
      Object.assign(span.style, {position: 'absolute', visibility: 'hidden', whiteSpace: 'nowrap', font, fontSizeAdjust: '0.54'});
      span.textContent = label;
      document.body.append(span);
      const width = span.getBoundingClientRect().width;
      span.remove();
      return width;
    }")]
extern "C" {
    #[wasm_bindgen(js_name = configureCatalogText)]
    pub fn configure_catalog_text(language: &str);
    #[wasm_bindgen(js_name = releaseDialogOrigin)]
    pub fn release_dialog_origin();
    #[wasm_bindgen(js_name = visitPortal)]
    pub fn visit_portal(url: &str);
    #[wasm_bindgen(js_name = openExternal)]
    pub fn open_external(url: &str);
    #[wasm_bindgen(js_name = localPreview)]
    fn local_preview() -> bool;
    #[wasm_bindgen(js_name = labelWidth)]
    pub fn label_width(font: &str, label: &str) -> f32;
}

#[cfg(arkive_browser)]
#[wasm_bindgen(module = "/catalog-memory.js")]
extern "C" {
    #[wasm_bindgen(js_name = catalogLanguage)]
    pub fn language_index() -> usize;
    #[wasm_bindgen(js_name = rememberLanguage)]
    pub fn remember_language(index: usize);
    #[wasm_bindgen(js_name = catalogTheme)]
    pub fn catalog_theme() -> usize;
    #[wasm_bindgen(js_name = rememberTheme)]
    pub fn remember_theme(index: usize);
    #[wasm_bindgen(js_name = catalogQuery)]
    pub fn catalog_query() -> String;
    #[wasm_bindgen(js_name = catalogCategory)]
    pub fn catalog_category() -> usize;
    #[wasm_bindgen(js_name = rememberCatalog)]
    pub fn remember_catalog(query: &str, category: usize);
    #[wasm_bindgen(js_name = visitSite)]
    pub fn visit_site(game: &str, url: &str);
    #[wasm_bindgen(js_name = clearLocalData)]
    pub fn clear_local_data(index: usize);
}

#[cfg(not(arkive_browser))]
pub fn clear_local_data(index: usize) {
    if matches!(index, 2 | 3) {
        #[cfg(target_os = "macos")]
        {
            Storage::remove_item(LANGUAGE_KEY);
            Storage::remove_item(THEME_KEY);
        }
        #[cfg(arkive_miniprogram)]
        miniprogram::clear_preferences();
    }
}

#[cfg(any(arkive_browser, target_os = "macos"))]
pub fn portal_href(route: &str) -> String {
    format!("{}/#{route}", portal_origin())
}

#[cfg(any(arkive_browser, target_os = "macos"))]
pub fn portal_origin() -> &'static str {
    if local_preview() {
        "http://localhost:15172"
    } else {
        "https://arkive.games"
    }
}

#[cfg(target_os = "macos")]
fn local_preview() -> bool {
    option_env!("ARKIVE_NSH_LOCAL_SITES") == Some("1")
}

#[cfg(any(arkive_browser, target_os = "macos"))]
pub fn site_href(id: &str) -> &'static str {
    let local = local_preview();
    macro_rules! site {
        ($env:literal, $port:literal, $host:literal) => {
            option_env!($env).unwrap_or(if local {
                concat!("http://localhost:", $port)
            } else {
                concat!("https://", $host, ".arkive.games")
            })
        };
    }
    match id {
        "petit-planet" => site!("VITE_PETIT_PLANET_URL", 15182, "petit-planet"),
        "glimmith" if local => "http://localhost:15172/#glimmith/tutorial",
        "glimmith" => "https://arkive.games/#glimmith/tutorial",
        "silverpalace" => site!("VITE_SILVERPALACE_URL", 15183, "silverpalace"),
        "oss" => site!("VITE_OSS_URL", 15181, "oss"),
        "aion2" => site!("VITE_AION2_URL", 15173, "aion2"),
        "palworld" => site!("VITE_PAL_URL", 15174, "palworld"),
        "gmzz" => site!("VITE_GMZZ_URL", 15179, "gmzz"),
        "ro3" => site!("VITE_RO3_URL", 15178, "ro3"),
        "vrising" => site!("VITE_VRISING_URL", 15176, "vrising"),
        "pbz" => site!("VITE_PBZ_URL", 15180, "pbz"),
        _ => unreachable!("unregistered catalog site: {id}"),
    }
}

#[cfg(not(arkive_miniprogram))]
macro_rules! catalog_fonts {
    ($family:literal, $($subset:literal),+) => {
        &[$(AssetFile {
            uri: concat!("asset:/@arkive-nsh/fonts/noto-sans-", $family, "-", $subset, "-wght-normal.woff2"),
            source: concat!(env!("CARGO_MANIFEST_DIR"), "/../apps/meta/public/fonts/noto-sans/2088de758f2d1c3f/files/noto-sans-", $family, "-", $subset, "-wght-normal.woff2"),
            kind: AssetKind::Font,
        }),+]
    };
}

#[cfg(not(arkive_miniprogram))]
pub const CATALOG_FONTS: &[AssetFile] = catalog_fonts!(
    "sc", "104", "105", "106", "107", "108", "109", "110", "111", "112", "113", "114", "115",
    "116", "117", "118", "119", "latin"
);

#[cfg(any(arkive_browser, target_os = "macos"))]
pub const ADDITIONAL_FONTS: &[AssetFile] = catalog_fonts!(
    "sc", "21", "28", "29", "30", "33", "36", "40", "43", "46", "47", "49", "50", "60", "62", "63",
    "71", "78", "86", "101"
);

#[cfg(any(arkive_browser, target_os = "macos"))]
pub const TRADITIONAL_FONTS: &[AssetFile] = catalog_fonts!(
    "tc", "60", "102", "103", "105", "106", "107", "108", "109", "110", "111", "112", "113", "114",
    "115", "116", "117", "118", "119", "latin"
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

#[derive(Clone, Copy)]
pub struct CardArt {
    pub cover: &'static str,
    #[cfg(any(arkive_miniprogram, target_os = "macos"))]
    pub dimensions: (u32, u32),
    pub icon: &'static str,
    pub position: &'static str,
    pub zoom: f32,
    pub light: u32,
    pub dark: u32,
}

macro_rules! catalog_art {
    ($(($id:literal, $cover:literal, $icon:literal, $folder:literal, $wide:literal, $square:literal, $light:literal, $dark:literal)),+) => {
        pub const CARDS: &[AssetFile] = &[$(
            artwork!($cover, "../apps/meta/src/assets/"),
            artwork!($icon, $folder),
        )+];

        pub fn card_art(id: &str, mobile: bool) -> CardArt {
            match id {
                $($id => CardArt {
                    cover: concat!("asset:/@arkive-nsh/", $cover),
                    #[cfg(any(arkive_miniprogram, target_os = "macos"))]
                    dimensions: include!(concat!(env!("OUT_DIR"), "/", $cover, ".rs")),
                    icon: concat!("asset:/@arkive-nsh/", $icon),
                    position: if mobile { $square } else { $wide },
                    zoom: match (id, mobile) {
                        ("ro3", true) => 1.13,
                        ("ro3", false) => 1.5,
                        _ => 1.0,
                    },
                    light: $light,
                    dark: $dark,
                },)+
                _ => panic!("No catalog artwork for {id}"),
            }
        }
    };
}

catalog_art!(
    (
        "petit-planet",
        "petit-planet-catalog.jpg",
        "game-icon.jpg",
        "../apps/petit-planet/public/assets/store-icon/",
        "51% 50%",
        "51% 50%",
        0xe1ebfc,
        0x192e50
    ),
    (
        "glimmith",
        "glimmith-catalog.webp",
        "glimmith-launcher.png",
        "../apps/meta/src/assets/",
        "70% 50%",
        "70% 50%",
        0xd6f1e3,
        0x0b3b2c
    ),
    (
        "silverpalace",
        "silverpalace-catalog.webp",
        "game.png",
        "../apps/silverpalace/src/",
        "50% 50%",
        "50% 50%",
        0xeee3d9,
        0x352932
    ),
    (
        "oss",
        "oss-catalog.webp",
        "oss-launcher.png",
        "../apps/meta/src/assets/",
        "50% 58%",
        "50% 87%",
        0xffee9c,
        0x3f2700
    ),
    (
        "aion2",
        "aion2-banner.webp",
        "aion2-icon.webp",
        "../apps/meta/src/assets/",
        "22% 50%",
        "22% 50%",
        0xeae6db,
        0x2d2b26
    ),
    (
        "palworld",
        "palworld-catalog.webp",
        "palworld-icon.webp",
        "../apps/meta/src/assets/",
        "53% 50%",
        "53% 50%",
        0xcaf1f6,
        0x003848
    ),
    (
        "gmzz",
        "gmzz-catalog.webp",
        "gmzz-icon.webp",
        "../apps/meta/src/assets/",
        "66% 50%",
        "65% 50%",
        0xf7def8,
        0x451d47
    ),
    (
        "ro3",
        "ro3-catalog.webp",
        "ro3-icon.webp",
        "../apps/meta/src/assets/",
        "100% 8%",
        "100% 8%",
        0xd1f0fa,
        0x113555
    ),
    (
        "vrising",
        "vrising-banner.webp",
        "vrising-icon.webp",
        "../apps/meta/src/assets/",
        "50% 25%",
        "50% 25%",
        0xebe4ff,
        0x33255b
    ),
    (
        "pbz",
        "pbz-catalog.webp",
        "pbz-icon.webp",
        "../apps/meta/src/assets/",
        "55% 50%",
        "57% 50%",
        0xffdfb5,
        0x462100
    )
);
pub const SEARCH: AssetFile = artwork!("search.svg", "icons/");
pub const ARCHIVE: AssetFile = artwork!("archive.svg", "icons/");
pub const TRASH: AssetFile = artwork!("trash.svg", "icons/");
pub const CHEVRON: AssetFile = artwork!("chevron.svg", "icons/");
pub const SEARCH_DARK: AssetFile = artwork!("search-dark.svg", "icons/");
pub const CLEAR: AssetFile = artwork!("clear.svg", "icons/");
pub const CLEAR_DARK: AssetFile = artwork!("clear-dark.svg", "icons/");
pub const SUBMIT: AssetFile = artwork!("submit.svg", "icons/");
pub const BOOKMARK: AssetFile = artwork!("bookmark.svg", "icons/");
pub const BOOKMARK_DARK: AssetFile = artwork!("bookmark-dark.svg", "icons/");
pub const LOGO: AssetFile = artwork!("arkive-logo.svg", "../packages/map-shell/src/assets/");
macro_rules! themed_icons {
    ($group:ident, $($name:literal),+) => {
        pub const $group: &[AssetFile] = &[$(
            AssetFile {
                uri: concat!("asset:/@arkive-nsh/", $name, ".svg"),
                source: concat!(env!("CARGO_MANIFEST_DIR"), "/icons/", $name, ".svg"),
                kind: AssetKind::Image,
            },
            AssetFile {
                uri: concat!("asset:/@arkive-nsh/", $name, "-inverse.svg"),
                source: concat!(env!("OUT_DIR"), "/", $name, "-inverse.svg"),
                kind: AssetKind::Image,
            },
        )+];
    };
}
themed_icons!(
    HEADER,
    "language",
    "theme-auto",
    "theme-light",
    "theme-dark",
    "menu",
    "menu-check"
);
themed_icons!(ACCOUNT, "close", "mail", "lock", "eye", "eye-off");
themed_icons!(EMPTY_SEARCH, "empty-search");
macro_rules! generated_icon {
    ($name:literal) => {
        AssetFile {
            uri: concat!("asset:/@arkive-nsh/", $name, ".svg"),
            source: concat!(env!("OUT_DIR"), "/", $name, ".svg"),
            kind: AssetKind::Image,
        }
    };
}
pub const DESKTOP: &[AssetFile] = &[
    generated_icon!("language-desktop"),
    generated_icon!("language-desktop-inverse"),
    generated_icon!("theme-auto-desktop"),
    generated_icon!("theme-auto-desktop-inverse"),
    generated_icon!("theme-light-desktop"),
    generated_icon!("theme-light-desktop-inverse"),
    generated_icon!("theme-dark-desktop"),
    generated_icon!("theme-dark-desktop-inverse"),
];
pub const SELECTED: AssetFile = artwork!("selected.svg", "icons/");
pub const WORDMARK_LIGHT: AssetFile = AssetFile {
    uri: "asset:/@arkive-nsh/wordmark-light.svg",
    source: concat!(env!("OUT_DIR"), "/wordmark-light.svg"),
    kind: AssetKind::Image,
};
pub const WORDMARK_DARK: AssetFile = AssetFile {
    uri: "asset:/@arkive-nsh/wordmark-dark.svg",
    source: concat!(env!("OUT_DIR"), "/wordmark-dark.svg"),
    kind: AssetKind::Image,
};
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
    ARCHIVE,
    TRASH,
    CHEVRON,
    SELECTED,
    WORDMARK_LIGHT,
    WORDMARK_DARK,
    SEARCH,
    SEARCH_DARK,
    CLEAR,
    CLEAR_DARK,
    SUBMIT,
    BOOKMARK,
    BOOKMARK_DARK,
    LOGO,
];

#[cfg(target_os = "macos")]
const LANGUAGE_KEY: &str = "arkive.memory.site.interface.language";
#[cfg(target_os = "macos")]
const THEME_KEY: &str = "arkive.memory.site.interface.theme";
#[cfg(target_os = "macos")]
const THEMES: [&str; 3] = ["auto", "light", "dark"];

#[cfg(target_os = "macos")]
pub fn remember_language(index: usize) {
    let _ = Storage::set_item(LANGUAGE_KEY, crate::catalog::LANGUAGES[index].tag);
}

#[cfg(target_os = "macos")]
pub fn remember_theme(index: usize) {
    let _ = Storage::set_item(THEME_KEY, THEMES[index]);
}

#[cfg(target_os = "macos")]
pub fn catalog_theme() -> usize {
    Storage::get_item(THEME_KEY)
        .and_then(|value| THEMES.iter().position(|name| *name == value))
        .unwrap_or_default()
}

#[cfg(not(any(arkive_miniprogram, arkive_browser)))]
pub fn language_index() -> usize {
    use crate::catalog::LANGUAGES;
    #[cfg(target_os = "macos")]
    if let Some(tag) = Storage::get_item(LANGUAGE_KEY)
        && let Some(index) = LANGUAGES.iter().position(|language| language.tag == tag)
    {
        return index;
    }
    let system = locale();
    let preferred = if system.language() == "zh"
        && (system.as_str().contains("Hant") || matches!(system.region(), Some("TW" | "HK" | "MO")))
    {
        "zh-TW"
    } else {
        system.language()
    };
    LANGUAGES
        .iter()
        .position(|language| language.tag.starts_with(preferred))
        .unwrap_or_else(|| usize::from(system.language() == "zh"))
}

#[cfg(arkive_miniprogram)]
pub use miniprogram::{catalog_theme, language_index, remember_language, remember_theme};

#[cfg(arkive_miniprogram)]
mod miniprogram {
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};

    static LANGUAGE: AtomicUsize = AtomicUsize::new(0);
    static THEME: AtomicUsize = AtomicUsize::new(0);
    static LANGUAGE_CHANGED: AtomicBool = AtomicBool::new(false);
    static THEME_CHANGED: AtomicBool = AtomicBool::new(false);
    static RESET: AtomicBool = AtomicBool::new(false);

    pub fn clear_preferences() {
        LANGUAGE_CHANGED.store(false, Ordering::Relaxed);
        THEME_CHANGED.store(false, Ordering::Relaxed);
        RESET.store(true, Ordering::Relaxed);
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn arkive_take_reset() -> bool {
        RESET.swap(false, Ordering::Relaxed)
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn arkive_init_preferences(language: usize, theme: usize) {
        let valid = language < crate::catalog::LANGUAGES.len();
        LANGUAGE.store(if valid { language } else { 0 }, Ordering::Relaxed);
        THEME.store(if theme <= 2 { theme } else { 0 }, Ordering::Relaxed);
    }

    pub fn language_index() -> usize {
        LANGUAGE.load(Ordering::Relaxed)
    }

    pub fn catalog_theme() -> usize {
        THEME.load(Ordering::Relaxed)
    }

    pub fn remember_language(index: usize) {
        LANGUAGE.store(index, Ordering::Relaxed);
        LANGUAGE_CHANGED.store(true, Ordering::Relaxed);
    }

    pub fn remember_theme(index: usize) {
        THEME.store(index, Ordering::Relaxed);
        THEME_CHANGED.store(true, Ordering::Relaxed);
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn arkive_take_language() -> i32 {
        if LANGUAGE_CHANGED.swap(false, Ordering::Relaxed) {
            language_index() as i32
        } else {
            -1
        }
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn arkive_take_theme() -> i32 {
        if THEME_CHANGED.swap(false, Ordering::Relaxed) {
            catalog_theme() as i32
        } else {
            -1
        }
    }
}
