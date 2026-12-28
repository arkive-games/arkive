use super::{REM, background, border, css_length, footer, foreground};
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
        }
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Panel {
    Language,
    Theme,
    Menu,
}

fn icon(index: usize) -> &'static str {
    platform::HEADER[index * 2 + usize::from(dark())].uri
}

fn round_fill(active: bool) -> Rgba {
    let base = if dark() { 0xeeeeee00 } else { 0x20202000 };
    rgba(base | if active { 31 } else { 15 })
}

pub fn header(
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
    let toolbar = view()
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
        .children(actions.map(move |action| {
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
                .size(px(2.25 * REM))
                .rounded(px(2.0 * REM))
                .items_center()
                .justify_center()
                .bg(move || round_fill(active()))
                .child(
                    image(move || match action {
                        Panel::Language => icon(0),
                        Panel::Theme => icon(1 + preferences.theme.get()),
                        Panel::Menu if active() && dark() => platform::CLEAR_DARK.uri,
                        Panel::Menu if active() => platform::CLEAR.uri,
                        Panel::Menu => icon(4),
                    })
                    .size(px(1.125 * REM)),
                )
        }));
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
                    .right(px(REM))
                    .top(px(3.59375 * REM))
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
                            .child(
                                (active == Panel::Theme)
                                    .then(|| image(move || icon(index + 1)).size(px(1.125 * REM))),
                            )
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
