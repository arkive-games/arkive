fn main() {
    let source = "../packages/map-shell/src/assets/arkive-logo.svg";
    println!("cargo:rerun-if-changed={source}");
    let logo = std::fs::read_to_string(source).unwrap();
    let (opening, paths) = logo
        .trim()
        .strip_suffix("</svg>")
        .unwrap()
        .split_once('>')
        .unwrap();
    let output = std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap());
    println!("cargo:rerun-if-changed=locales/pinyin.txt");
    let readings = std::fs::read_to_string("locales/pinyin.txt").unwrap();
    let mut indices = Vec::new();
    let mut dictionary = Vec::new();
    for syllables in readings.split_ascii_whitespace() {
        let index = dictionary
            .iter()
            .position(|entry| *entry == syllables)
            .unwrap_or_else(|| {
                dictionary.push(syllables);
                dictionary.len() - 1
            });
        indices.extend_from_slice(&u16::try_from(index).unwrap().to_le_bytes());
    }
    assert_eq!(indices.len(), 2 * 0x5200);
    std::fs::write(output.join("pinyin.bin"), indices).unwrap();
    std::fs::write(output.join("readings.rs"), format!("&{dictionary:?}")).unwrap();
    for name in [
        "language",
        "theme-auto",
        "theme-light",
        "theme-dark",
        "menu",
        "menu-check",
        "close",
        "mail",
        "lock",
        "eye",
        "eye-off",
        "empty-search",
    ] {
        let icon = format!("icons/{name}.svg");
        println!("cargo:rerun-if-changed={icon}");
        let markup = std::fs::read_to_string(icon).unwrap();
        if name != "menu" && markup.contains("stroke-width=\"1.9\"") {
            let desktop = markup.replace("stroke-width=\"1.9\"", "stroke-width=\"1.8\"");
            std::fs::write(output.join(format!("{name}-desktop.svg")), &desktop).unwrap();
            std::fs::write(
                output.join(format!("{name}-desktop-inverse.svg")),
                desktop.replace("#202020", "#eeeeee"),
            )
            .unwrap();
        }
        std::fs::write(
            output.join(format!("{name}-inverse.svg")),
            markup
                .replace("#202020", "#eeeeee")
                .replace("#646464", "#b4b4b4"),
        )
        .unwrap();
    }
    for (theme, fill) in [("light", "url(#brand)"), ("dark", "white")] {
        let svg = format!(
            r##"{opening}><defs><linearGradient id="brand"><stop stop-color="#17181c"/><stop offset="48%" stop-color="#4d3b17"/><stop offset="80%" stop-color="#8f6511"/><stop offset="1" stop-color="#b57e0d"/></linearGradient><clipPath id="logo">{paths}</clipPath></defs><rect width="100%" height="100%" fill="{fill}" clip-path="url(#logo)"/></svg>"##
        );
        std::fs::write(output.join(format!("wordmark-{theme}.svg")), svg).unwrap();
    }
    println!("cargo:rerun-if-env-changed=NSH_TARGET");
    println!("cargo:rustc-check-cfg=cfg(arkive_browser)");
    println!("cargo:rustc-check-cfg=cfg(arkive_miniprogram)");
    let wasm = std::env::var("CARGO_CFG_TARGET_ARCH").as_deref() == Ok("wasm32");
    let target = std::env::var("NSH_TARGET");
    let miniprogram = wasm && target.as_deref() == Ok("miniprogram");
    if wasm && matches!(target.as_deref(), Err(_) | Ok("web")) {
        println!("cargo:rustc-cfg=arkive_browser");
    } else if miniprogram {
        println!("cargo:rustc-cfg=arkive_miniprogram");
    }
    if miniprogram || std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        let assets = "../apps/meta/src/assets";
        println!("cargo:rerun-if-changed={assets}");
        for entry in std::fs::read_dir(assets).unwrap() {
            let file = entry.unwrap().path();
            let name = file.file_name().unwrap().to_str().unwrap();
            if !["-banner.webp", "-catalog.webp", "-catalog.jpg"]
                .iter()
                .any(|suffix| name.ends_with(suffix))
            {
                continue;
            }
            let size = imagesize::size(&file).unwrap();
            std::fs::write(
                output.join(format!("{name}.rs")),
                format!("({}, {})", size.width, size.height),
            )
            .unwrap();
        }
    }
}
