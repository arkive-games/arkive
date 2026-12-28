fn main() {
    println!("cargo:rerun-if-env-changed=NSH_TARGET");
    println!("cargo:rustc-check-cfg=cfg(arkive_browser)");
    println!("cargo:rustc-check-cfg=cfg(arkive_miniprogram)");
    if std::env::var("CARGO_CFG_TARGET_ARCH").as_deref() == Ok("wasm32")
        && matches!(std::env::var("NSH_TARGET").as_deref(), Err(_) | Ok("web"))
    {
        println!("cargo:rustc-cfg=arkive_browser");
    } else if std::env::var("CARGO_CFG_TARGET_ARCH").as_deref() == Ok("wasm32")
        && std::env::var("NSH_TARGET").as_deref() == Ok("miniprogram")
    {
        println!("cargo:rustc-cfg=arkive_miniprogram");
    }
}
