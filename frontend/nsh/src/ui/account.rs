use super::{REM, background, css_length, footer, foreground, halo, muted, noto_size, platform};
use nsh_base::{button, input};
use nsh_core::prelude::*;

#[derive(Clone, Copy)]
pub struct Labels {
    close: &'static str,
    title: &'static str,
    subtitle: &'static str,
    email: &'static str,
    password: &'static str,
    hint: &'static str,
    show: &'static str,
    hide: &'static str,
    submit: &'static str,
    register: &'static str,
    forgot: &'static str,
}

impl Labels {
    pub fn from_lines(mut lines: impl Iterator<Item = &'static str>) -> Self {
        Self {
            close: lines.next().unwrap(),
            title: lines.next().unwrap(),
            subtitle: lines.next().unwrap(),
            email: lines.next().unwrap(),
            password: lines.next().unwrap(),
            hint: lines.next().unwrap(),
            show: lines.next().unwrap(),
            hide: lines.next().unwrap(),
            submit: lines.next().unwrap(),
            register: lines.next().unwrap(),
            forgot: lines.next().unwrap(),
        }
    }
}

fn icon(index: usize) -> &'static str {
    platform::ACCOUNT[index * 2 + usize::from(dark())].uri
}

pub(super) fn action_icon(index: impl Fn() -> usize + 'static, size: f32) -> impl IntoElement {
    image(move || icon(index()))
        .size(px(size))
        .when(cfg!(target_os = "macos"), |image| {
            image
                .tint_color(muted)
                .transition_colors()
                .duration(180.0)
                .ease_bezier(0.16, 1.0, 0.3, 1.0)
                .group_hover(|style| style.tint_color(foreground()))
        })
}

fn field(
    label: &'static str,
    hint: &'static str,
    password: Option<Labels>,
    open: Signal<bool>,
) -> impl IntoElement {
    let revealed = signal(false);
    let focused = signal(false);
    let field_input = element_ref();
    let value = signal(String::new());
    let mobile = window().width.0 < 768.0;
    let resting_shadow = BoxShadow {
        offset_y: px(1.0),
        blur: px(2.0),
        color: rgba(0x0000000d).to_packed(),
        ..BoxShadow::default()
    };
    view()
        .mt(px(1.25 * REM))
        .gap(px(0.5 * REM))
        .child(
            text(label)
                .cursor(Cursor::Default)
                .focusable(false)
                .on_press(move || field_input.focus())
                .h(px(1.25 * REM))
                .text_size(noto_size(0.875 * REM, FontWeight::SEMIBOLD))
                .line_height(px(1.25 * REM))
                .font_weight(FontWeight::SEMIBOLD),
        )
        .child(
            view()
                .test_id(if password.is_some() {
                    "account-password"
                } else {
                    "account-email"
                })
                .flex_row()
                .items_center()
                .when(
                    cfg!(any(target_os = "macos", arkive_miniprogram)),
                    |field| {
                        field
                            .cursor(Cursor::Text)
                            .focusable(false)
                            .on_press(move || field_input.focus())
                    },
                )
                .bg(|| rgba(if dark() { 0x2222224d } else { 0xf0f0f0ff }))
                .rounded(px(0.5 * REM))
                .when(
                    cfg!(any(arkive_miniprogram, target_os = "macos")),
                    |field| field.shadow([BoxShadow::default(), resting_shadow]),
                )
                .when(cfg!(arkive_miniprogram), |field| {
                    field.child(
                        view()
                            .absolute()
                            .inset_0()
                            .pointer_events(PointerEvents::None)
                            .rounded(px(0.5 * REM))
                            .border_1()
                            .border_color(move || {
                                if !focused.get() {
                                    rgba(0)
                                } else {
                                    rgb(if dark() { 0x70b8ff } else { 0x0d74ce })
                                }
                            }),
                    )
                })
                .when(!cfg!(arkive_browser), |field| {
                    field
                        .transition_shadow()
                        .duration(180.0)
                        .ease_bezier(0.16, 1.0, 0.3, 1.0)
                        .style_when(
                            move || focused.get(),
                            |style| {
                                let style = if cfg!(arkive_miniprogram) {
                                    style
                                } else {
                                    style
                                        .outline(px(1.0))
                                        .outline_offset(px(-1.0))
                                        .outline_color(rgb(if dark() {
                                            0x70b8ff
                                        } else {
                                            0x0d74ce
                                        }))
                                };
                                if cfg!(any(arkive_miniprogram, target_os = "macos")) {
                                    style.shadow([halo(51), resting_shadow])
                                } else {
                                    style.shadow([halo(51)])
                                }
                            },
                        )
                })
                .h(px(2.75 * REM))
                .pl(px(2.5 * REM + 1.0))
                .pr(px(if password.is_some() {
                    0.25 * REM
                } else {
                    0.75 * REM + 1.0
                }))
                .child(
                    image(move || icon(if password.is_some() { 2 } else { 1 }))
                        .test_id("account-field-icon")
                        .absolute()
                        .left(px(0.75 * REM))
                        .top(px(0.75 * REM))
                        .size(px(1.25 * REM)),
                )
                .child(
                    input()
                        .element_ref(&field_input)
                        .label(label)
                        .when(cfg!(any(target_os = "macos", arkive_browser)), |input| {
                            input.on_key_press(move |key: &str| {
                                if key == "Escape" {
                                    open.set(false);
                                }
                            })
                        })
                        .on_focus(move || focused.set(true))
                        .on_blur(move || focused.set(false))
                        .value(move || value.get())
                        .on_change(move |content: &str| value.set(content.to_owned()))
                        .masked(move || password.is_some() && !revealed.get())
                        .placeholder(hint)
                        .placeholder_color(|| Hsla::from(muted()))
                        .text_color(foreground)
                        .text_size(noto_size(
                            if mobile { REM } else { 0.875 * REM },
                            FontWeight::NORMAL,
                        ))
                        .flex_1(),
                )
                .child(password.map(|labels| {
                    button()
                        .test_id("account-reveal")
                        .group()
                        .cursor(Cursor::Default)
                        .rounded(px(0.5 * REM))
                        .transition()
                        .duration(180.0)
                        .ease_bezier(0.16, 1.0, 0.3, 1.0)
                        .hover(|style| style.bg(rgb(if dark() { 0x2a2a2a } else { 0xe8e8e8 })))
                        .focus_visible(|style| style.shadow([halo(128)]))
                        .accessibility_label(move || {
                            Some(
                                if revealed.get() {
                                    labels.hide
                                } else {
                                    labels.show
                                }
                                .into(),
                            )
                        })
                        .on_press(move || revealed.set(!revealed.get()))
                        .size(px(2.25 * REM))
                        .items_center()
                        .justify_center()
                        .child(action_icon(
                            move || if revealed.get() { 4 } else { 3 },
                            1.25 * REM,
                        ))
                })),
        )
}

fn secondary(label: &'static str) -> impl IntoElement {
    let action = button().disabled(true).p(px(0.25 * REM));
    #[cfg(arkive_browser)]
    let action = action.w(px(0.5 * REM
        + platform::label_width(
            &format!("500 {}px 'Noto Sans SC Thin'", 0.875 * REM),
            label,
        )));
    action.child(
        text(label)
            .number_of_lines(1)
            .h(px(1.25 * REM))
            .text_color(|| rgb(if dark() { 0x70b8ff } else { 0x0d74ce }))
            .text_size(noto_size(0.875 * REM, FontWeight::MEDIUM))
            .font_weight(FontWeight::MEDIUM)
            .line_height(px(1.25 * REM)),
    )
}

pub fn sign_in(labels: Labels, open: Signal<bool>, font: &'static str) -> impl IntoElement {
    let close = move || open.set(false);
    let target = element_ref();
    let width = (window().width.0 - 2.0 * REM).min(28.0 * REM);
    let close_size = if window().width.0 < 768.0 { 2.75 } else { 2.25 } * REM;
    let header = view()
        .flex_row()
        .items_center()
        .justify_between()
        .h(px(2.0 * REM))
        .child(
            image(footer::wordmark)
                .test_id("brand-wordmark")
                .w(px(css_length(3.26 * 1.25 * REM)))
                .h(px(0.75 * 1.25 * REM))
                .opacity(0.6),
        )
        .child(
            button()
                .element_ref(&target)
                .test_id("account-close")
                .cursor_pointer()
                .focus_visible(|style| super::focus_ring(style).outline_offset(px(0.0)))
                .rounded(px(0.5 * REM))
                .group()
                .accessibility_label(Some(labels.close.into()))
                .on_press(close)
                .size(px(close_size))
                .mr(px(REM - close_size / 2.0))
                .items_center()
                .justify_center()
                .child(
                    view()
                        .size(px(2.0 * REM))
                        .rounded(px(REM))
                        .bg(|| rgba(if dark() { 0xeeeeee0f } else { 0x2020200f }))
                        .transition_colors()
                        .duration(180.0)
                        .ease_bezier(0.16, 1.0, 0.3, 1.0)
                        .group_hover(|style| {
                            style.bg(rgba(if dark() { 0xeeeeee1a } else { 0x2020201a }))
                        })
                        .items_center()
                        .justify_center()
                        .child(action_icon(|| 0, REM)),
                ),
        );
    let content = view()
        .px(px(1.5 * REM))
        .pt(px(1.25 * REM))
        .pb(px(1.5 * REM))
        .child(header)
        .child(
            text(labels.title)
                .mt(px(1.25 * REM))
                .mr(px(2.5 * REM))
                .font_family("Resource Han Rounded CN")
                .letter_spacing(px(0.015 * REM))
                .font_weight(FontWeight::BOLD)
                .text_size(px(1.5 * REM))
                .line_height(px(2.25 * REM)),
        )
        .child(
            text(labels.subtitle)
                .mt(px(0.25 * REM))
                .mb(px(0.25 * REM))
                .text_size(noto_size(0.875 * REM, FontWeight::NORMAL))
                .line_height(px(1.25 * REM))
                .text_color(muted),
        )
        .child(field(labels.email, "you@example.com", None, open))
        .child(field(labels.password, labels.hint, Some(labels), open))
        .child(
            button()
                .test_id("account-submit")
                .disabled(true)
                .mt(px(1.25 * REM))
                .h(px(2.875 * REM))
                .rounded(px(1.5 * REM))
                .items_center()
                .justify_center()
                .bg_linear(deg(110.0))
                .gradient_from(rgb(0xffd08a))
                .gradient_via(rgb(0xffb398))
                .gradient_via_position(percentage(0.6))
                .gradient_to(rgb(0xffa7be))
                .child(
                    text(labels.submit)
                        .font_weight(FontWeight::SEMIBOLD)
                        .text_size(noto_size(REM, FontWeight::SEMIBOLD))
                        .line_height(px(1.5 * REM))
                        .text_color(rgb(0x40251c)),
                ),
        )
        .child(
            view()
                .flex_row()
                .mt(px(0.75 * REM))
                .justify_between()
                .child(secondary(labels.register))
                .child(secondary(labels.forgot)),
        );
    super::catalog_dialog(labels.title)
        .on_open(move || target.focus())
        .on_cancel(close)
        .on_close(close)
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
                        .on_press(close),
                )
                .child(
                    scroll()
                        .test_id("account-dialog")
                        .w(px(width))
                        .max_h(px(window().height.0 - 2.0 * REM))
                        .rounded(px(1.5 * REM))
                        .bg(background)
                        .bg_linear(deg(155.0))
                        .gradient_from(rgb(if dark() { 0x302b24 } else { 0xfcf7f0 }))
                        .gradient_to(background())
                        .gradient_to_position(percentage(0.44))
                        .child(content),
                ),
        )
}
