use super::{Grid, REM, css_length, muted, noto_size};
use crate::platform;
use nsh_core::prelude::*;

#[derive(Clone, Copy)]
pub struct Labels {
    navigation: [&'static str; 4],
    filing: &'static str,
}

impl Labels {
    pub fn from_lines(mut lines: impl Iterator<Item = &'static str>) -> Self {
        Self {
            navigation: std::array::from_fn(|_| lines.next().unwrap()),
            filing: lines.next().unwrap(),
        }
    }
}

pub(super) fn wordmark() -> &'static str {
    if dark() {
        platform::WORDMARK_DARK.uri
    } else {
        platform::WORDMARK_LIGHT.uri
    }
}

pub fn site_footer(
    grid: Grid,
    #[cfg(target_os = "macos")] font: &'static str,
    labels: Labels,
    catalog_scroll: ElementRef,
    height: Signal<f32>,
    settings: Signal<bool>,
) -> impl IntoElement {
    let padding = if grid.mobile { REM } else { 2.0 * REM };
    let row = if grid.mobile {
        view().flex_col().gap_y(px(0.75 * REM))
    } else {
        view().flex_row().items_center().gap_x(px(REM))
    };
    let brand = view().items_start();
    let home = view();
    #[cfg(target_os = "macos")]
    let home = super::focus::footer(home);
    let metadata = view()
        .test_id("footer-metadata")
        .flex_row()
        .flex_wrap()
        .gap_x(px(0.75 * REM))
        .gap_y(px(0.25 * REM));
    let (brand, metadata) = if grid.mobile {
        (brand, metadata)
    } else {
        (brand.flex_1(), metadata.flex_1().justify_end())
    };
    let navigation = view()
        .test_id("footer-navigation")
        .flex_row()
        .flex_wrap()
        .gap_x(px(1.25 * REM))
        .gap_y(px(0.5 * REM))
        .children(
            labels
                .navigation
                .into_iter()
                .enumerate()
                .map(|(index, label)| {
                    let item = text(label)
                        .flex_shrink_0()
                        .number_of_lines(1)
                        .text_size(noto_size(0.875 * REM, FontWeight::NORMAL))
                        .line_height(px(1.25 * REM));
                    #[cfg(arkive_browser)]
                    let item = item.w(px(super::platform::label_width(
                        &format!("400 {}px 'Noto Sans SC Thin'", 0.875 * REM),
                        label,
                    )));
                    let control = view()
                        .role(AccessibilityRole::Button)
                        .label(label)
                        .focusable(true)
                        .cursor(Cursor::Default)
                        .focus_visible(super::focus_ring);
                    #[cfg(target_os = "macos")]
                    let control = {
                        let overhang =
                            super::label_overhang(font, 0.875 * REM, FontWeight::NORMAL, label);
                        control.h(px(1.25 * REM)).justify_center().mr(overhang)
                    };
                    if index == 3 {
                        return control
                            .test_id("footer-settings")
                            .on_press(move || settings.set(true))
                            .child(item)
                            .into_element();
                    }
                    #[cfg(any(arkive_browser, target_os = "macos"))]
                    {
                        let (id, path) = [
                            ("footer-about", "?footer=about#games"),
                            ("footer-contact", "?footer=contact#games"),
                            ("footer-updates", "#updates"),
                        ][index];
                        let href = format!("{}/{path}", platform::portal_origin());
                        control
                            .test_id(id)
                            .on_press(move || {
                                #[cfg(arkive_browser)]
                                platform::visit_portal(&href);
                                #[cfg(target_os = "macos")]
                                drop(open_url(href.clone()));
                            })
                            .child(item)
                            .into_element()
                    }
                    #[cfg(not(any(arkive_browser, target_os = "macos")))]
                    item.into_element()
                }),
        );
    row.test_id("site-footer")
        .on_layout(move |bounds: &Bounds<Points>| height.set(bounds.size.height.0))
        .text_color(muted)
        .flex_shrink_0()
        .px(px(padding.max((grid.viewport - 85.0 * REM) / 2.0)))
        .py(px(REM))
        .child(
            brand.child(
                home.test_id("footer-home")
                    .cursor_pointer()
                    .focus_visible(super::focus_ring)
                    .role(AccessibilityRole::Link)
                    .label("Arkive")
                    .focusable(true)
                    .on_press(move || catalog_scroll.scroll_to_offset(px(0.0), false))
                    .child(
                        image(wordmark)
                            .w(px(css_length(3.26 * 1.5 * REM)))
                            .h(px(0.75 * 1.5 * REM)),
                    ),
            ),
        )
        .child(navigation)
        .child(
            metadata.children(["© 2025-2026 Arkive.games", labels.filing].map(|label| {
                let item = text(label)
                    .max_w(percentage(1.0))
                    .text_size(noto_size(0.75 * REM, FontWeight::NORMAL))
                    .line_height(px(css_length(0.75 * REM * 1.3333333)));
                let item = if grid.mobile { item } else { item.text_right() };
                #[cfg(any(arkive_browser, target_os = "macos"))]
                if label == labels.filing {
                    const FILING: &str = "https://beian.miit.gov.cn/";
                    let link = view()
                        .test_id("footer-filing")
                        .max_w(percentage(1.0))
                        .role(AccessibilityRole::Link)
                        .label(label)
                        .focusable(true)
                        .cursor_pointer()
                        .focus_visible(super::focus_ring)
                        .group();
                    #[cfg(arkive_browser)]
                    let link = link.__link_href(Some(FILING.into()));
                    return link
                        .on_press(|| {
                            #[cfg(arkive_browser)]
                            platform::open_external(FILING);
                            #[cfg(target_os = "macos")]
                            drop(open_url(FILING));
                        })
                        .child(
                            item.group_hover(|style| {
                                style.text_color(super::foreground()).underline()
                            }),
                        )
                        .into_element();
                }
                item.into_element()
            })),
        )
}
