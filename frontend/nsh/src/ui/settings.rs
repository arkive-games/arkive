use super::header::{self, Panel, Preferences};
use super::{
    REM, account, background, border, css_length, foreground, muted, noto_size, platform, surface,
};
use nsh_base::button;
use nsh_core::prelude::*;

#[derive(Clone, Copy)]
pub struct Labels {
    title: &'static str,
    close: &'static str,
    lede: &'static str,
    theme: &'static str,
    hint: &'static str,
    language: &'static str,
    data: &'static str,
    summary: &'static str,
    rows: [&'static str; 4],
    actions: [&'static str; 4],
    clear: &'static str,
    reset: &'static str,
    clear_all: &'static str,
    confirm_title: &'static str,
    description: &'static str,
    progress: &'static str,
    warning: &'static str,
    cancel: &'static str,
    confirm: &'static str,
    cleared: &'static str,
}

impl Labels {
    pub fn from_lines(mut lines: impl Iterator<Item = &'static str>) -> Self {
        let mut next = || lines.next().expect("missing settings translation");
        Self {
            title: next(),
            close: next(),
            lede: next(),
            theme: next(),
            hint: next(),
            language: next(),
            data: next(),
            summary: next(),
            rows: std::array::from_fn(|_| next()),
            actions: std::array::from_fn(|_| next()),
            clear: next(),
            reset: next(),
            clear_all: next(),
            confirm_title: next(),
            description: next(),
            progress: next(),
            warning: next(),
            cancel: next(),
            confirm: next(),
            cleared: next(),
        }
    }
}

fn heading(label: &'static str) -> impl IntoElement {
    text(label)
        .font_family("Resource Han Rounded CN")
        .font_weight(FontWeight::BOLD)
        .text_size(px(REM))
        .line_height(px(1.5 * REM))
        .flex_shrink_0()
}

fn choice(label: &'static str, chosen: impl Fn() -> bool + 'static) -> nsh_core::element::View {
    view()
        .role(AccessibilityRole::Button)
        .label(label)
        .focusable(true)
        .cursor_pointer()
        .accessibility_state(move || nsh_core::AccessibilityState {
            pressed: Some(if chosen() {
                nsh_core::Checked::True
            } else {
                nsh_core::Checked::False
            }),
            ..Default::default()
        })
}

fn preview(index: usize) -> impl IntoElement {
    let paint = move |light, dark| {
        view()
            .bg(rgb(if index == 2 { dark } else { light }))
            .when(index == 0, |node| {
                node.bg_linear(deg(90.0))
                    .gradient_from(rgb(light))
                    .gradient_from_position(percentage(0.5))
                    .gradient_to(rgb(dark))
                    .gradient_to_position(percentage(0.5))
            })
    };
    paint(0xf6f3ee, 0x1d2230)
        .h(px(2.5 * REM))
        .p(px(0.3125 * REM))
        .gap(px(0.1875 * REM))
        .rounded(px(0.5 * REM))
        .child(
            paint(0xffffff, 0x2c3446)
                .h(px(0.625 * REM))
                .rounded(px(REM)),
        )
        .child(
            view()
                .flex_row()
                .flex_1()
                .gap(px(0.25 * REM))
                .children([false, true].map(|right| {
                    let night = index == 2 || (index == 0 && right);
                    view().flex_1().rounded(px(0.375 * REM)).bg(rgb(if night {
                        0x5a6c8f
                    } else {
                        0xffd2b0
                    }))
                })),
        )
}

fn theme_cards(names: [&'static str; 3], preferences: Preferences) -> impl IntoElement {
    view()
        .flex_row()
        .gap(px(0.5 * REM))
        .children(names.into_iter().enumerate().map(move |(index, label)| {
            let chosen = move || preferences.theme.get() == index;
            choice(label, chosen)
                .test_id(
                    [
                        "settings-general-theme-auto",
                        "settings-general-theme-light",
                        "settings-general-theme-dark",
                    ][index],
                )
                .on_press(move || preferences.choose(Panel::Theme, index))
                .flex_1()
                .rounded(px(REM))
                .border_2()
                .bg(surface)
                .border_color(move || if chosen() { rgb(0xffb398) } else { rgba(0) })
                .style_when(chosen, |style| {
                    style.shadow([BoxShadow {
                        offset_y: px(10.0),
                        blur: px(22.0),
                        spread: px(-14.0),
                        color: rgba(0xff8c6ee6).to_packed(),
                        ..Default::default()
                    }])
                })
                .style_when(
                    move || !chosen(),
                    |style| {
                        style.shadow([BoxShadow {
                            spread: px(1.0),
                            color: border().to_packed(),
                            ..Default::default()
                        }])
                    },
                )
                .when(!cfg!(arkive_browser), |card| {
                    card.focus_visible(super::focus_ring)
                })
                .transition_transform()
                .duration(180.0)
                .ease_bezier(0.34, 1.56, 0.64, 1.0)
                .hover(|style| style.translate_y(px(-2.0)))
                .px(px(0.375 * REM))
                .pt(px(0.375 * REM))
                .pb(px(0.5 * REM))
                .gap(px(0.375 * REM))
                .child(preview(index))
                .child(
                    text(move || {
                        if chosen() {
                            format!("✓ {label}")
                        } else {
                            label.to_owned()
                        }
                    })
                    .number_of_lines(1)
                    .text_center()
                    .text_color(foreground)
                    .font_weight(FontWeight::SEMIBOLD)
                    .text_size(noto_size(0.8125 * REM, FontWeight::SEMIBOLD))
                    .line_height(px(css_length(1.21875 * REM))),
                )
        }))
}

fn languages(preferences: Preferences) -> impl IntoElement {
    let names = include_str!("../../locales/languages.txt").lines();
    view()
        .flex_row()
        .flex_wrap()
        .gap(px(0.5 * REM))
        .children(names.enumerate().map(move |(index, label)| {
            let chosen = preferences.language.get() == index;
            let title = text(label)
                .number_of_lines(1)
                .font_weight(FontWeight::SEMIBOLD)
                .text_size(noto_size(0.875 * REM, FontWeight::SEMIBOLD))
                .text_color(move || if chosen { rgb(0x40251c) } else { foreground() });
            #[cfg(arkive_browser)]
            let title = title.w(px(platform::label_width(
                &format!("600 {}px 'Noto Sans SC Thin'", 0.875 * REM),
                label,
            )));
            choice(label, move || chosen)
                .test_id("settings-language")
                .on_press(move || preferences.choose(Panel::Language, index))
                .cursor_pointer()
                .when(!cfg!(arkive_browser) || !chosen, |item| {
                    item.focus_visible(super::focus_ring)
                })
                .px(px(REM))
                .h(px(2.5 * REM))
                .justify_center()
                .rounded(px(2.0 * REM))
                .when(chosen, |item| {
                    item.bg_linear(deg(110.0))
                        .gradient_from(rgb(0xffd08a))
                        .gradient_via(rgb(0xffb398))
                        .gradient_via_position(percentage(0.6))
                        .gradient_to(rgb(0xffa7be))
                        .shadow([BoxShadow {
                            offset_y: px(6.0),
                            blur: px(14.0),
                            spread: px(-8.0),
                            color: rgba(0xff8c6ee6).to_packed(),
                            ..Default::default()
                        }])
                })
                .when(!chosen, |item| {
                    item.bg(|| rgba(if dark() { 0xeeeeee0f } else { 0x2020200f }))
                        .transition_colors()
                        .duration(180.0)
                        .ease_bezier(0.16, 1.0, 0.3, 1.0)
                        .hover(|style| style.bg(rgba(if dark() { 0xeeeeee1a } else { 0x2020201a })))
                })
                .child(title)
        }))
}

fn local_data(
    labels: Labels,
    confirming: Signal<bool>,
    status: Signal<Option<usize>>,
    origin: ElementRef,
) -> impl IntoElement {
    let expanded = signal(false);
    let names = [labels.clear, labels.clear, labels.reset, labels.clear_all];
    let ids = [
        "local-data-clear-recent",
        "local-data-clear-drafts",
        "local-data-reset-preferences",
        "local-data-clear-all",
    ];
    view()
        .test_id("settings-card-local-data")
        .mt(px(1.125 * REM))
        .rounded(px(REM))
        .bg(surface)
        .shadow([BoxShadow {
            spread: px(1.0),
            color: border().to_packed(),
            ..Default::default()
        }])
        .child(
            view()
                .role(AccessibilityRole::Button)
                .focusable(true)
                .label(labels.data)
                .test_id("settings-local-toggle")
                .cursor_pointer()
                .accessibility_state(move || nsh_core::AccessibilityState {
                    expanded: Some(expanded.get()),
                    ..Default::default()
                })
                .on_press(move || expanded.update(|value| *value = !*value))
                .focus_visible(super::focus_ring)
                .flex_row()
                .items_center()
                .gap(px(0.75 * REM))
                .px(px(REM))
                .py(px(0.875 * REM))
                .child(
                    view()
                        .size(px(2.25 * REM))
                        .rounded(px(0.5 * REM))
                        .bg(foreground)
                        .items_center()
                        .justify_center()
                        .child(
                            image(platform::ARCHIVE.uri)
                                .size(px(1.125 * REM))
                                .tint_color(background),
                        ),
                )
                .child(
                    view()
                        .flex_1()
                        .child(
                            text(labels.data)
                                .font_weight(FontWeight::BOLD)
                                .text_size(px(0.9375 * REM))
                                .line_height(px(1.40625 * REM)),
                        )
                        .child(
                            text(labels.summary)
                                .text_size(px(0.75 * REM))
                                .line_height(px(1.125 * REM))
                                .text_color(muted),
                        ),
                )
                .child(
                    image(platform::CHEVRON.uri)
                        .size(px(1.125 * REM))
                        .tint_color(muted)
                        .transition_transform()
                        .duration(180.0)
                        .ease_bezier(0.16, 1.0, 0.3, 1.0)
                        .rotate(move || deg(if expanded.get() { 180.0 } else { 0.0 })),
                ),
        )
        .child(when(
            move || expanded.get(),
            move || {
                view()
                    .px(px(0.5 * REM))
                    .pb(px(0.5 * REM))
                    .children(
                        labels
                            .rows
                            .into_iter()
                            .enumerate()
                            .map(move |(index, label)| {
                                let danger = index == 3;
                                view()
                                    .flex_row()
                                    .items_center()
                                    .gap(px(0.75 * REM))
                                    .min_h(px(2.75 * REM))
                                    .px(px(0.5 * REM))
                                    .when(danger, |row| {
                                        row.mt(px(0.25 * REM))
                                            .border_t_1()
                                            .border_color(border)
                                            .text_color(rgb(0xce2c31))
                                    })
                                    .child(text(label).flex_1().text_size(px(0.875 * REM)))
                                    .child(
                                        button()
                                            .test_id(ids[index])
                                            .accessibility_label(Some(labels.actions[index].into()))
                                            .when(danger, |item| item.element_ref(&origin))
                                            .cursor_pointer()
                                            .focus_visible(super::focus_ring)
                                            .on_press(move || {
                                                if danger {
                                                    confirming.set(true);
                                                } else {
                                                    platform::clear_local_data(index);
                                                    status.set(Some(index));
                                                }
                                            })
                                            .h(px(if window().width.0 < 768.0 {
                                                2.75
                                            } else {
                                                2.0
                                            } * REM))
                                            .rounded(px(2.0 * REM))
                                            .px(px(0.875 * REM))
                                            .justify_center()
                                            .bg(move || {
                                                rgba(if danger {
                                                    0xce2c311a
                                                } else if dark() {
                                                    0xeeeeee0f
                                                } else {
                                                    0x2020200f
                                                })
                                            })
                                            .child(
                                                text(names[index])
                                                    .text_size(px(0.8125 * REM))
                                                    .font_weight(FontWeight::SEMIBOLD),
                                            ),
                                    )
                            }),
                    )
                    .child(dynamic(move || {
                        status.get().map(|index| {
                            text(format!("{}: {}", labels.rows[index], labels.cleared))
                                .test_id("local-data-status")
                                .text_size(px(0.75 * REM))
                                .text_color(muted)
                        })
                    }))
            },
        ))
}

pub fn dialog_content(
    labels: Labels,
    header: header::Labels,
    preferences: Preferences,
    font: &'static str,
) -> impl IntoElement {
    let target = element_ref();
    let origin = element_ref();
    let confirming = signal(false);
    let status = signal(None);
    let dismiss = move || preferences.settings.set(false);
    let width = (window().width.0 - 2.0 * REM).min(32.0 * REM);
    let close_size = if window().width.0 < 768.0 { 2.75 } else { 2.25 } * REM;
    let title_size = if window().width.0 < 640.0 { 1.25 } else { 1.5 } * REM;
    let title = view()
        .flex_row()
        .items_center()
        .justify_between()
        .h(px((title_size * 1.5).max(2.0 * REM)))
        .child(
            text(labels.title)
                .test_id("settings-title")
                .font_family("Resource Han Rounded CN")
                .text_size(px(title_size))
                .line_height(px(title_size * 1.5))
                .font_weight(FontWeight::BOLD),
        )
        .child(
            button()
                .test_id("settings-close")
                .element_ref(&target)
                .cursor_pointer()
                .accessibility_label(Some(labels.close.into()))
                .on_press(dismiss)
                .focus_visible(super::focus_ring)
                .size(px(close_size))
                .mr(px(REM - close_size / 2.0))
                .items_center()
                .justify_center()
                .group()
                .child(
                    view()
                        .size(px(2.0 * REM))
                        .rounded(px(REM))
                        .items_center()
                        .justify_center()
                        .bg(|| rgba(if dark() { 0xeeeeee0f } else { 0x2020200f }))
                        .transition_colors()
                        .duration(180.0)
                        .ease_bezier(0.16, 1.0, 0.3, 1.0)
                        .group_hover(|style| {
                            style.bg(rgba(if dark() { 0xeeeeee1a } else { 0x2020201a }))
                        })
                        .child(account::action_icon(|| 0, REM)),
                ),
        );
    let content = view()
        .p(px(0.25 * REM))
        .child(
            view()
                .flex_row()
                .items_baseline()
                .when(cfg!(arkive_browser), |row| row.items_start())
                .justify_between()
                .gap(px(0.75 * REM))
                .mb(px(0.625 * REM))
                .child(heading(labels.theme))
                .child(
                    text(labels.hint)
                        .when(cfg!(arkive_browser), |hint| hint.mt(px(4.0)))
                        .flex_shrink(1.0)
                        .text_right()
                        .text_color(muted)
                        .text_size(px(0.75 * REM))
                        .line_height(px(1.125 * REM)),
                ),
        )
        .child(theme_cards(header.themes, preferences))
        .child(
            view()
                .mt(px(1.375 * REM))
                .mb(px(0.625 * REM))
                .child(heading(labels.language)),
        )
        .child(languages(preferences))
        .child(local_data(labels, confirming, status, origin));
    let panel = view()
        .test_id("settings-dialog")
        .w(px(width))
        .max_h(px((window().height.0 * 0.85).min(44.0 * REM)))
        .p(px(1.5 * REM))
        .rounded(px(1.5 * REM))
        .bg(background)
        .bg_linear(deg(145.0))
        .gradient_from(rgb(if dark() { 0x322b22 } else { 0xfcf5ec }))
        .gradient_to(background())
        .gradient_to_position(percentage(0.48))
        .child(title)
        .child(
            text(labels.lede)
                .mt(px(0.25 * REM))
                .text_color(muted)
                .text_size(px(0.875 * REM))
                .line_height(px(css_length(1.421875 * REM))),
        )
        .child(
            scroll()
                .flex_shrink(1.0)
                .mx(px(-0.25 * REM))
                .mb(px(-0.25 * REM))
                .mt(px(REM))
                .child(content),
        );
    super::catalog_dialog(labels.title)
        .on_open(move || target.focus())
        .on_cancel(dismiss)
        .on_close(dismiss)
        .child(
            view()
                .flex_1()
                .items_center()
                .justify_center()
                .font_family(font)
                .text_color(foreground)
                .child(
                    view()
                        .absolute()
                        .inset_0()
                        .bg(rgba(0x00000080))
                        .on_press(dismiss),
                )
                .child(panel)
                .child(when(
                    move || confirming.get(),
                    move || confirmation(labels, confirming, status, width, origin, font),
                )),
        )
}

fn destructive() -> Rgba {
    rgb(if dark() { 0xe5484d } else { 0xce2c31 })
}

fn warning_badge() -> impl IntoElement {
    view()
        .test_id("local-data-badge")
        .size(px(4.5 * REM))
        .rounded(px(2.25 * REM))
        .bg(|| rgba(if dark() { 0xe5484d1a } else { 0xce2c311a }))
        .items_center()
        .justify_center()
        .child(
            view()
                .test_id("local-data-ring")
                .absolute()
                .top(px(-0.5 * REM))
                .left(px(-0.5 * REM))
                .size(px(5.5 * REM))
                .rounded(px(2.75 * REM))
                .border_2()
                .border_dashed()
                .border_color(|| rgba(if dark() { 0xe5484d40 } else { 0xce2c3140 }))
                .animation(
                    nsh_core::KeyframeAnimation::new(nsh_core::Keyframes::Spin).duration(18000.0),
                ),
        )
        .child(
            image(platform::TRASH.uri)
                .size(px(1.75 * REM))
                .tint_color(destructive),
        )
}

fn clear_items(labels: Labels) -> impl IntoElement {
    let items = [
        labels.rows[0],
        labels.rows[1],
        labels.rows[2],
        labels.progress,
    ];
    view()
        .w_full()
        .mt(px(REM))
        .flex_row()
        .flex_wrap()
        .justify_center()
        .gap(px(0.375 * REM))
        .children(items.map(|item| {
            let label = text(item)
                .number_of_lines(1)
                .text_size(noto_size(0.8125 * REM, FontWeight::SEMIBOLD))
                .font_weight(FontWeight::SEMIBOLD)
                .line_height(px(1.21875 * REM))
                .line_through()
                .text_decoration_color(|| rgba(if dark() { 0xe5484d99 } else { 0xce2c3199 }));
            #[cfg(arkive_browser)]
            let label = label.w(px(platform::label_width(
                &format!("600 {}px 'Noto Sans SC Thin'", 0.8125 * REM),
                item,
            )));
            view()
                .test_id("local-data-chip")
                .px(px(0.75 * REM))
                .py(px(0.375 * REM))
                .rounded(px(REM))
                .bg(|| rgba(if dark() { 0xeeeeee0f } else { 0x2020200f }))
                .child(label)
        }))
}

fn confirmation(
    labels: Labels,
    open: Signal<bool>,
    status: Signal<Option<usize>>,
    width: f32,
    origin: ElementRef,
    font: &'static str,
) -> impl IntoElement {
    let cancel = element_ref();
    let resting_shadow = BoxShadow {
        offset_y: px(1.0),
        blur: px(2.0),
        color: rgba(0x0000000d).to_packed(),
        ..Default::default()
    };
    let dismiss = move || {
        open.set(false);
        request_animation_frame(move |_| origin.focus());
    };
    let actions = view()
        .flex_row()
        .w_full()
        .mt(px(1.5 * REM))
        .gap(px(0.625 * REM))
        .children([labels.cancel, labels.confirm].into_iter().enumerate().map(
            move |(index, label)| {
                button()
                    .accessibility_label(Some(label.into()))
                    .cursor(Cursor::Default)
                    .when(!cfg!(arkive_browser), |item| {
                        item.transition()
                            .duration(180.0)
                            .ease_bezier(0.16, 1.0, 0.3, 1.0)
                    })
                    .when(index == 0, |item| {
                        item.element_ref(&cancel)
                            .test_id("local-data-cancel")
                            .bg(background)
                            .border_1()
                            .border_color(border)
                            .when(!cfg!(arkive_browser), |item| {
                                item.shadow([BoxShadow::default(), resting_shadow])
                                    .hover(|style| {
                                        style.bg(rgb(if dark() { 0x2a2a2a } else { 0xe8e8e8 }))
                                    })
                                    .focus_visible(|style| {
                                        style
                                            .border_color(rgb(if dark() {
                                                0x70b8ff
                                            } else {
                                                0x0d74ce
                                            }))
                                            .shadow([super::halo(128), resting_shadow])
                                    })
                            })
                    })
                    .when(index == 1, |item| {
                        item.bg(destructive)
                            .test_id("local-data-delete")
                            .when(!cfg!(arkive_browser), |item| {
                                item.focus_visible(super::focus_ring).hover(|style| {
                                    style.bg(rgba(if dark() { 0xe5484de6 } else { 0xce2c31e6 }))
                                })
                            })
                            .text_color(|| rgb(if dark() { 0x111111 } else { 0xffffff }))
                            .shadow([BoxShadow {
                                offset_y: px(10.0),
                                blur: px(20.0),
                                spread: px(-10.0),
                                color: rgba(if dark() { 0xe5484dcc } else { 0xce2c31cc })
                                    .to_packed(),
                                ..Default::default()
                            }])
                    })
                    .flex_1()
                    .h(px(2.75 * REM))
                    .items_center()
                    .justify_center()
                    .rounded(px(1.375 * REM))
                    .on_press(move || {
                        if index == 1 {
                            platform::clear_local_data(3);
                            status.set(Some(3));
                        }
                        dismiss();
                    })
                    .child(
                        text(label)
                            .font_weight(FontWeight::MEDIUM)
                            .text_size(px(0.875 * REM))
                            .line_height(px(1.25 * REM)),
                    )
            },
        ));
    let content = view()
        .px(px(1.5 * REM))
        .pt(px(2.0 * REM))
        .pb(px(1.5 * REM))
        .items_center()
        .child(warning_badge())
        .child(
            text(labels.confirm_title)
                .mt(px(REM))
                .font_family("Resource Han Rounded CN")
                .text_center()
                .font_weight(FontWeight::BOLD)
                .text_size(px(1.25 * REM))
                .line_height(px(1.875 * REM)),
        )
        .child(
            text(labels.description)
                .mt(px(0.375 * REM))
                .text_center()
                .text_size(px(0.875 * REM))
                .line_height(px(css_length(1.421875 * REM)))
                .text_color(muted),
        )
        .child(clear_items(labels))
        .child(
            text(labels.warning)
                .mt(px(0.875 * REM))
                .text_color(destructive)
                .font_weight(FontWeight::SEMIBOLD)
                .text_size(px(0.75 * REM))
                .line_height(px(1.125 * REM)),
        )
        .child(actions);
    super::catalog_dialog(labels.confirm_title)
        .role(AccessibilityRole::AlertDialog)
        .on_cancel(dismiss)
        .on_close(dismiss)
        .on_open(move || cancel.focus())
        .child(
            view()
                .flex_1()
                .items_center()
                .justify_center()
                .bg(rgba(0x00000080))
                .font_family(font)
                .text_color(foreground)
                .child(
                    scroll()
                        .test_id("local-data-confirm")
                        .w(px(width))
                        .max_h(px(0.85 * window().height.0))
                        .bg(background)
                        .bg_linear(deg(155.0))
                        .gradient_from(rgb(if dark() { 0x302b24 } else { 0xfcf7f0 }))
                        .gradient_to(background())
                        .gradient_to_position(percentage(0.44))
                        .rounded(px(1.5 * REM))
                        .child(content),
                ),
        )
}
