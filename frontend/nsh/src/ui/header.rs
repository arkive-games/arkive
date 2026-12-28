use super::{Grid, REM, background, border, css_length, footer, foreground};
use crate::platform;
use nsh_base::button;
use nsh_core::keymap::When;
use nsh_core::platform::Appearance;
use nsh_core::prelude::*;

#[derive(Clone, Copy)]
pub struct Preferences {
    pub chinese: Signal<bool>,
    theme: Signal<usize>,
    triggers: [ElementRef; 3],
    restore: Signal<Option<Panel>>,
}

impl Preferences {
    pub fn new(chinese: bool) -> Self {
        let triggers = [element_ref(), element_ref(), element_ref()];
        let restore = signal(None::<Panel>);
        effect(move || {
            if let Some(active) = restore.get() {
                request_animation_frame(move |_| {
                    triggers[active as usize].focus();
                    restore.set(None);
                });
            }
        });
        Self {
            chinese: signal(chinese),
            theme: signal(0),
            triggers,
            restore,
        }
    }
}

#[derive(Clone, Copy)]
pub struct Labels {
    brand: &'static str,
    actions: [&'static str; 3],
    close: &'static str,
    menu: &'static str,
    themes: [&'static str; 3],
    routes: [&'static str; 6],
    tools: &'static str,
}

impl Labels {
    pub fn from_lines(mut lines: impl Iterator<Item = &'static str>) -> Self {
        Self {
            brand: lines.next().unwrap(),
            actions: std::array::from_fn(|_| lines.next().unwrap()),
            close: lines.next().unwrap(),
            menu: lines.next().unwrap(),
            themes: std::array::from_fn(|_| lines.next().unwrap()),
            routes: std::array::from_fn(|_| lines.next().unwrap()),
            tools: lines.next().unwrap(),
        }
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Panel {
    Language,
    Theme,
    Menu,
}

fn icon(index: usize, mobile: bool) -> &'static str {
    let icons = if mobile {
        platform::HEADER
    } else {
        platform::DESKTOP
    };
    icons[index * 2 + usize::from(dark())].uri
}

fn round_fill(active: bool) -> Rgba {
    let base = if dark() { 0xeeeeee00 } else { 0x20202000 };
    rgba(base | if active { 31 } else { 15 })
}

fn desktop_bar(
    width: f32,
    inset: f32,
    labels: Labels,
    scroll: ElementRef,
) -> nsh_core::element::View {
    let wide = width >= 1024.0;
    let link_padding = if wide { REM } else { 0.75 * REM };
    let action_gap = if wide { 0.5 * REM } else { 0.375 * REM };
    let [discover, games, _, forum, ..] = labels.routes;
    let navigation = view()
        .test_id("catalog-navigation")
        .flex_row()
        .items_center()
        .gap(px(0.125 * REM))
        .p(px(0.25 * REM))
        .rounded(px(2.0 * REM))
        .bg(|| round_fill(false))
        .children(
            [discover, games, labels.tools, forum]
                .into_iter()
                .enumerate()
                .map(move |(index, label)| {
                    let selected = index == 1;
                    let title = text(label)
                        .number_of_lines(1)
                        .font_weight(FontWeight::BOLD)
                        .text_size(px(0.875 * REM))
                        .line_height(px(1.25 * REM))
                        .text_color(move || {
                            if selected {
                                background()
                            } else {
                                rgba(if dark() { 0xeeeeeeB3 } else { 0x202020B3 })
                            }
                        });
                    #[cfg(arkive_browser)]
                    let title = title.w(px(platform::label_width(
                        &format!("700 {}px 'Noto Sans SC Thin'", 0.875 * REM),
                        label,
                    )));
                    let item = view()
                        .role(AccessibilityRole::Link)
                        .label(label)
                        .accessibility_state(move || nsh_core::AccessibilityState {
                            disabled: !selected,
                            selected,
                            ..Default::default()
                        })
                        .px(px(link_padding))
                        .h(px(2.5 * REM))
                        .items_center()
                        .justify_center()
                        .rounded(px(2.0 * REM))
                        .child(title);
                    if selected {
                        item.focusable(true)
                            .on_press(move || scroll.scroll_to_offset(px(0.0), false))
                            .bg(foreground)
                    } else {
                        item
                    }
                }),
        );
    view()
        .test_id("catalog-topbar")
        .absolute()
        .left(px(inset))
        .right(px(inset))
        .top(px(0.75 * REM))
        .h(px(4.0 * REM))
        .flex_row()
        .items_center()
        .gap(px(action_gap))
        .px(px(0.75 * REM))
        .bg(|| rgba(if dark() { 0x191919d9 } else { 0xf9f9f9d9 }))
        .rounded(px(3.0 * REM))
        .border_1()
        .border_color(border)
        .shadow([
            BoxShadow {
                offset_y: px(0.75 * REM),
                blur: px(2.0 * REM),
                color: rgba(0x0000001a).to_packed(),
                ..BoxShadow::default()
            },
            BoxShadow {
                offset_y: px(0.125 * REM),
                blur: px(0.375 * REM),
                color: rgba(0x0000000d).to_packed(),
                ..BoxShadow::default()
            },
        ])
        .child(
            view()
                .flex_1()
                .flex_row()
                .items_center()
                .gap(px(link_padding))
                .mr(px(REM - action_gap))
                .child(
                    view()
                        .test_id("brand-link")
                        .role(AccessibilityRole::Link)
                        .label(labels.brand)
                        .focusable(true)
                        .on_press(move || scroll.scroll_to_offset(px(0.0), false))
                        .h(px(3.0 * REM))
                        .px(px(0.5 * REM))
                        .justify_center()
                        .child(
                            image(footer::wordmark)
                                .test_id("brand-wordmark")
                                .w(px(css_length(3.26 * 1.875 * REM)))
                                .h(px(0.75 * 1.875 * REM)),
                        ),
                )
                .child(view().flex_1().items_center().child(navigation)),
        )
}

pub fn header(
    grid: Grid,
    labels: Labels,
    preferences: Preferences,
    scroll: ElementRef,
    signing_in: Signal<bool>,
) -> impl IntoElement {
    let panel = signal(None::<Panel>);
    let triggers = preferences.triggers;
    let actions = [Panel::Language, Panel::Theme, Panel::Menu];
    let close = move || {
        if let Some(active) = panel.get() {
            panel.set(None);
            preferences.restore.set(Some(active));
        }
    };
    effect(move || {
        if panel.get().is_some() {
            on_key_with(
                "escape",
                KeyOptions {
                    when: When::Always,
                    ..Default::default()
                },
                move |_| close(),
            );
        }
    });
    let mobile = grid.mobile;
    let inset = REM.max((grid.viewport - 80.0 * REM) / 2.0);
    let toolbar = if mobile {
        view()
            .test_id("arkive-mobile-header")
            .absolute()
            .top(px(0.0))
            .left(px(0.0))
            .right(px(0.0))
            .flex_row()
            .items_center()
            .px(px(REM))
            .gap(px(0.5 * REM))
            .h(px(3.5 * REM))
            .bg(background)
            .border_b_1()
            .border_color(border)
            .child(
                view()
                    .test_id("mobile-brand-link")
                    .role(AccessibilityRole::Link)
                    .label(labels.brand)
                    .focusable(true)
                    .on_press(move || scroll.scroll_to_offset(px(0.0), false))
                    .child(
                        image(footer::wordmark)
                            .w(px(css_length(3.26 * 1.5 * REM)))
                            .h(px(1.125 * REM)),
                    ),
            )
            .child(view().flex_1())
    } else {
        desktop_bar(grid.viewport, inset, labels, scroll)
    };
    let toolbar = toolbar.children(actions.into_iter().take(if mobile { 3 } else { 2 }).map(
        move |action| {
            let index = action as usize;
            let active = move || panel.get() == Some(action);
            view()
                .role(AccessibilityRole::Button)
                .focusable(true)
                .element_ref(&triggers[index])
                .label(move || {
                    if action == Panel::Menu && active() {
                        labels.close
                    } else {
                        labels.actions[index]
                    }
                })
                .accessibility_state(move || nsh_core::AccessibilityState {
                    expanded: Some(active()),
                    ..Default::default()
                })
                .on_press(move || panel.set((!active()).then_some(action)))
                .size(px(if mobile { 2.25 } else { 2.5 } * REM))
                .rounded(px(2.0 * REM))
                .items_center()
                .justify_center()
                .bg(move || round_fill(active()))
                .child(
                    image(move || match action {
                        Panel::Language => icon(0, mobile),
                        Panel::Theme => icon(1 + preferences.theme.get(), mobile),
                        Panel::Menu if active() && dark() => platform::CLEAR_DARK.uri,
                        Panel::Menu if active() => platform::CLEAR.uri,
                        Panel::Menu => icon(4, true),
                    })
                    .size(px(if mobile { 1.125 } else { 1.25 } * REM)),
                )
        },
    ));
    view()
        .absolute()
        .inset_0()
        .pointer_events(PointerEvents::BoxNone)
        .child(toolbar)
        .child(dynamic(move || {
            panel.get().map(|active| {
                let menu = active == Panel::Menu;
                let rows = match active {
                    Panel::Language => include_str!("../../locales/languages.txt")
                        .lines()
                        .collect::<Vec<_>>(),
                    Panel::Theme => labels.themes.to_vec(),
                    Panel::Menu => labels.routes.to_vec(),
                };
                let selected = match active {
                    Panel::Language => usize::from(preferences.chinese.get()),
                    Panel::Theme => preferences.theme.get(),
                    Panel::Menu => 1,
                };
                let target = element_ref();
                request_animation_frame(move |_| target.focus());
                let sheet = view()
                    .test_id("mobile-sheet")
                    .label(if menu {
                        labels.menu
                    } else {
                        labels.actions[active as usize]
                    })
                    .absolute()
                    .right(px(if mobile {
                        REM
                    } else {
                        inset + 0.75 * REM + 1.0
                    }))
                    .top(px(if mobile { 3.59375 } else { 5.0 } * REM))
                    .w(px(if menu { 11.5 } else { 12.75 } * REM))
                    .p(px(0.5 * REM))
                    .rounded(px(1.375 * REM))
                    .border_1()
                    .border_color(border)
                    .bg(background)
                    .gap(px(if menu { 0.0 } else { 0.125 * REM }))
                    .children(rows.into_iter().enumerate().map(move |(index, label)| {
                        let enabled = match active {
                            Panel::Language => index < 2,
                            Panel::Theme => true,
                            Panel::Menu => matches!(index, 1 | 5),
                        };
                        let chosen = index == selected;
                        let row = button()
                            .disabled(!enabled)
                            .selected(chosen && !menu)
                            .accessibility_label(Some(label.into()))
                            .on_press(move || {
                                if active == Panel::Menu && index == 5 {
                                    panel.set(None);
                                    signing_in.set(true);
                                    return;
                                }
                                close();
                                match active {
                                    Panel::Language => preferences.chinese.set(index == 1),
                                    Panel::Theme => {
                                        preferences.theme.set(index);
                                        set_color_scheme(
                                            [
                                                Appearance::System,
                                                Appearance::Light,
                                                Appearance::Dark,
                                            ][index],
                                        );
                                    }
                                    Panel::Menu => scroll.scroll_to_offset(px(0.0), false),
                                }
                            })
                            .flex_row()
                            .items_center()
                            .gap(px(0.75 * REM))
                            .px(px(0.75 * REM))
                            .h(px(if menu { 2.5 } else { 2.875 } * REM))
                            .rounded(px(0.875 * REM))
                            .bg(move || {
                                if chosen && !menu {
                                    round_fill(false)
                                } else {
                                    rgba(0)
                                }
                            })
                            .child((active == Panel::Theme).then(|| {
                                image(move || icon(index + 1, mobile)).size(px(1.125 * REM))
                            }))
                            .child(
                                text(label)
                                    .text_color(foreground)
                                    .text_size(px(if menu { 0.875 } else { 0.9375 } * REM))
                                    .font_weight(if menu {
                                        FontWeight::SEMIBOLD
                                    } else {
                                        FontWeight::BOLD
                                    }),
                            )
                            .child((chosen && !menu).then(|| {
                                view()
                                    .flex_1()
                                    .items_end()
                                    .child(image(platform::SELECTED.uri).size(px(1.125 * REM)))
                            }));
                        if chosen {
                            row.element_ref(&target)
                        } else {
                            row
                        }
                    }));
                view()
                    .absolute()
                    .inset_0()
                    .child(view().absolute().inset_0().on_press(move || close()))
                    .child(sheet)
            })
        }))
}
