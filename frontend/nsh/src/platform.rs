use base64::Engine;
use nsh_core::prelude::*;

pub fn webp(bytes: &[u8]) -> String {
    format!(
        "data:image/webp;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    )
}

pub fn chinese() -> bool {
    locale().language() == "zh"
}
