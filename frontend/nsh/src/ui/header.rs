use super::{Grid, REM, background, border, css_length, footer, foreground, noto_size};
use crate::platform;
use nsh_base::button;
use nsh_core::keymap::When;
use nsh_core::platform::Appearance;
use nsh_core::prelude::*;
use nsh_core::{LayoutCurve, LayoutTransition};

#[derive(Clone, Copy)]
pub struct Preferences {
    pub language: Signal<usize>,
    pub(super) theme: Signal<usize>,
    pub settings: Signal<bool>,
    triggers: [ElementRef; 3],
    restore: Signal<Option<Panel>>,
}

impl Preferences {
    const APPEARANCES: [Appearance; 3] = [Appearance::System, Appearance::Light, Appearance::Dark];

    #[cfg(target_os = "macos")]
    pub fn theme_trigger(self) -> ElementRef {
        self.triggers[Panel::Theme as usize]
    }

    pub(super) fn choose(self, panel: Panel, index: usize) {
        match panel {
            Panel::Language => {
                #[cfg(any(arkive_browser, arkive_miniprogram, target_os = "macos"))]
                platform::remember_language(index);
                self.language.set(index);
            }
            Panel::Theme => {
                #[cfg(any(arkive_browser, arkive_miniprogram, target_os = "macos"))]
                platform::remember_theme(index);
                self.theme.set(index);
                set_color_scheme(Self::APPEARANCES[index]);
            }
            Panel::Menu => unreachable!(),
        }
    }

    pub fn new(language: usize) -> Self {
        #[cfg(any(arkive_browser, arkive_miniprogram, target_os = "macos"))]
        let theme = platform::catalog_theme();
        #[cfg(not(any(arkive_browser, arkive_miniprogram, target_os = "macos")))]
        let theme = 0;
        if theme != 0 {
            set_color_scheme(Self::APPEARANCES[theme]);
        }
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
            language: signal(language),
            theme: signal(theme),
            settings: signal(false),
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
    pub(super) themes: [&'static str; 3],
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
pub(super) enum Panel {
    Language,
    Theme,
    Menu,
}

impl Panel {
    fn rows(self, labels: Labels) -> Vec<&'static str> {
        match self {
            Self::Language => include_str!("../../locales/languages.txt")
                .lines()
                .collect(),
            Self::Theme => labels.themes.to_vec(),
            Self::Menu => labels.routes.to_vec(),
        }
    }

    fn selected(self, preferences: Preferences) -> usize {
        match self {
            Self::Language => preferences.language.get(),
            Self::Theme => preferences.theme.get(),
            Self::Menu => (0..PORTAL_ROUTES.len())
                .find(|&index| self.enabled(index))
                .unwrap(),
        }
    }

    fn enabled(self, index: usize) -> bool {
        match self {
            Self::Language => index < crate::catalog::LANGUAGES.len(),
            Self::Theme => true,
            Self::Menu => {
                matches!(index, 1 | 4 | 5)
                    || (index < PORTAL_ROUTES.len()
                        && cfg!(any(arkive_browser, target_os = "macos")))
            }
        }
    }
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
    rgba(base | if active { 26 } else { 15 })
}

fn wordmark(size: f32) -> nsh_core::element::Image {
    image(footer::wordmark)
        .test_id("brand-wordmark")
        .transition_opacity()
        .duration(180.0)
        .ease_bezier(0.16, 1.0, 0.3, 1.0)
        .group_hover(|style| style.opacity(0.78))
        .group_focus_visible(|style| style.opacity(0.78))
        .w(px(css_length(3.26 * size * REM)))
        .h(px(0.75 * size * REM))
}

const PORTAL_ROUTES: [&str; 4] = ["explore", "games", "tools", "forum"];

fn portal_link(
    index: usize,
    label: &'static str,
    scroll: ElementRef,
    dismiss: impl Fn() + 'static,
) -> nsh_core::element::View {
    let selected = index == 1;
    let enabled = Panel::Menu.enabled(index);
    let item = view()
        .role(AccessibilityRole::Link)
        .label(label)
        .focusable(enabled)
        .disabled(!enabled)
        .when(enabled, |item| item.cursor_pointer())
        .accessibility_state(move || nsh_core::AccessibilityState {
            disabled: !enabled,
            current: selected.then_some(nsh_core::AccessibilityCurrent::Page),
            ..Default::default()
        });
    #[cfg(any(arkive_browser, target_os = "macos"))]
    let href = platform::portal_href(PORTAL_ROUTES[index]);
    #[cfg(arkive_browser)]
    let item = item.__link_href(Some(href.clone().into()));
    item.on_press(move || {
        dismiss();
        if selected {
            scroll.scroll_to_offset(px(0.0), false);
        } else {
            #[cfg(arkive_browser)]
            platform::visit_portal(&href);
            #[cfg(target_os = "macos")]
            drop(open_url(href.clone()));
        }
    })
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
    let tabs: [ElementRef; 4] = std::array::from_fn(|_| element_ref());
    let highlighted = signal(1usize);
    let visits = signal(0usize);
    let navigation = view()
        .test_id("catalog-navigation")
        .on_mouse_enter(move |_: &MouseEvent| visits.update(|count| *count += 1))
        .on_mouse_leave(move |_: &MouseEvent| {
            let visit = visits.get();
            set_timeout(std::time::Duration::from_millis(120), move || {
                if visits.get() == visit {
                    highlighted.set(1);
                }
            });
        })
        .flex_row()
        .items_center()
        .gap(px(0.125 * REM))
        .p(px(0.25 * REM))
        .rounded(px(2.0 * REM))
        .bg(|| round_fill(false))
        .child(
            view()
                .test_id("nav-indicator")
                .absolute()
                .pointer_events(PointerEvents::None)
                .top(px(0.25 * REM))
                .h(px(2.5 * REM))
                .rounded(px(2.0 * REM))
                .bg(foreground)
                .follow(move || Some(tabs[highlighted.get()]))
                .follow_transition(Some(LayoutTransition::new(
                    LayoutCurve::Bezier([0.3, 1.18, 0.55, 1.0]),
                    450.0,
                ))),
        )
        .children(
            [discover, games, labels.tools, forum]
                .into_iter()
                .enumerate()
                .map(move |(index, label)| {
                    let title = text(label)
                        .test_id("catalog-nav-label")
                        .number_of_lines(1)
                        .transition_colors()
                        .duration(180.0)
                        .ease_bezier(0.16, 1.0, 0.3, 1.0)
                        .font_weight(FontWeight::BOLD)
                        .text_size(noto_size(0.875 * REM, FontWeight::BOLD))
                        .line_height(px(1.25 * REM))
                        .text_color(move || {
                            if highlighted.get() == index {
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
                    portal_link(index, label, scroll, || {})
                        .element_ref(&tabs[index])
                        .focus_visible(|style| super::focus_ring(style).outline_offset(px(0.0)))
                        .on_mouse_enter(move |_: &MouseEvent| highlighted.set(index))
                        .on_focus(move || highlighted.set(index))
                        .on_blur(move || highlighted.set(1))
                        .px(px(link_padding))
                        .h(px(2.5 * REM))
                        .items_center()
                        .justify_center()
                        .rounded(px(2.0 * REM))
                        .child(title)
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
                        .cursor_pointer()
                        .rounded(px(1.5 * REM))
                        .focus_visible(|style| {
                            style.shadow([BoxShadow {
                                spread: px(2.0),
                                ..super::halo(255)
                            }])
                        })
                        .group()
                        .role(AccessibilityRole::Link)
                        .label(labels.brand)
                        .focusable(true)
                        .on_press(move || scroll.scroll_to_offset(px(0.0), false))
                        .h(px(3.0 * REM))
                        .px(px(0.5 * REM))
                        .justify_center()
                        .child(wordmark(1.875)),
                )
                .child(view().flex_1().items_center().child(navigation)),
        )
}

fn desktop_dropdown(
    trigger: nsh_core::element::View,
    action: Panel,
    panel: Signal<Option<Panel>>,
    labels: Labels,
    preferences: Preferences,
) -> nsh_core::element::View {
    let first = element_ref();
    let active = move || panel.get() == Some(action);
    let open = move || panel.set(Some(action));
    let dismiss = move || {
        if active() {
            panel.set(None);
        }
    };
    let focused = signal(None::<usize>);
    let trigger_ref = preferences.triggers[action as usize];
    effect(move || {
        if active() {
            on_key_with(
                "escape",
                KeyOptions {
                    when: When::Always,
                    ..Default::default()
                },
                move |_| {
                    if focused.get().is_some_and(|position| position > 0) {
                        trigger_ref.focus();
                    } else {
                        dismiss();
                        #[cfg(arkive_browser)]
                        trigger_ref.blur();
                    }
                },
            );
        }
    });
    #[cfg(target_os = "macos")]
    if action == Panel::Theme {
        super::focus::theme_end(focused, active, labels.themes.len());
    }
    let focus = move |position| {
        focused.set(Some(position));
        open();
    };
    let blur = move || {
        focused.set(None);
        request_animation_frame(move |_| {
            if focused.get().is_none() {
                dismiss();
            }
        });
    };
    #[cfg(target_os = "macos")]
    let trigger = trigger.capture_keys(nsh_core::KeyCapture::keys([
        nsh_core::keymap::Keystroke::parse_with("down", true).expect("down"),
    ]));
    let trigger = trigger
        .cursor(Cursor::Default)
        .on_focus(move || focus(0))
        .on_blur(blur)
        .on_key_down(move |event: &KeyEvent| {
            if event.key.as_ref() == "ArrowDown" {
                open();
                request_animation_frame(move |_| first.focus());
            }
        });
    view()
        .on_mouse_enter(move |_: &MouseEvent| open())
        .on_mouse_leave(move |_: &MouseEvent| dismiss())
        .child(trigger)
        .child(dynamic(move || {
            active().then(|| {
                let selected = action.selected(preferences);
                let menu =
                    view()
                        .test_id("desktop-dropdown")
                        .role(AccessibilityRole::Menu)
                        .label(labels.actions[action as usize])
                        .w(px(10.0 * REM))
                        .p(px(0.375 * REM))
                        .rounded(px(REM))
                        .border_1()
                        .border_color(border)
                        .bg(background)
                        .shadow([(10.0, 15.0, -3.0), (4.0, 6.0, -4.0)].map(
                            |(offset, blur, spread)| BoxShadow {
                                offset_y: px(offset),
                                blur: px(blur),
                                spread: px(spread),
                                color: rgba(0x0000001a).to_packed(),
                                ..BoxShadow::default()
                            },
                        ))
                        .children(action.rows(labels).into_iter().enumerate().map(
                            move |(index, label)| {
                                let enabled = action.enabled(index);
                                let row = view()
                                    .role(AccessibilityRole::Menuitem)
                                    .cursor_pointer()
                                    .label(label)
                                    .focusable(enabled)
                                    .accessibility_state(move || nsh_core::AccessibilityState {
                                        disabled: !enabled,
                                        ..Default::default()
                                    })
                                    .flex_row()
                                    .items_center()
                                    .px(px(0.75 * REM))
                                    .h(px(2.25 * REM))
                                    .rounded(px(0.5 * REM))
                                    .child(
                                        text(label)
                                            .flex_1()
                                            .font_weight(FontWeight::MEDIUM)
                                            .text_size(noto_size(0.875 * REM, FontWeight::MEDIUM))
                                            .line_height(px(0.875 * REM))
                                            .text_color(foreground),
                                    )
                                    .child(
                                        (selected == index)
                                            .then(|| image(|| icon(5, true)).size(px(REM))),
                                    );
                                if !enabled {
                                    return row;
                                }
                                let row = row
                                    .on_focus(move || focus(index + 1))
                                    .on_blur(blur)
                                    .transition()
                                    .duration(180.0)
                                    .ease_bezier(0.16, 1.0, 0.3, 1.0)
                                    .hover(|style| {
                                        style.bg(rgb(if dark() { 0x2a2a2a } else { 0xe8e8e8 }))
                                    })
                                    .focus_visible(|style| {
                                        style
                                            .bg(rgb(if dark() { 0x2a2a2a } else { 0xe8e8e8 }))
                                            .shadow([BoxShadow {
                                                inset: true,
                                                spread: px(2.0),
                                                ..super::halo(255)
                                            }])
                                    })
                                    .on_press(move || {
                                        dismiss();
                                        preferences.choose(action, index);
                                    });
                                if index == 0 {
                                    row.element_ref(&first)
                                } else {
                                    row
                                }
                            },
                        ));
                view()
                    .absolute()
                    .top(px(2.5 * REM))
                    .right(px(0.0))
                    .items_end()
                    .child(view().w(px(2.5 * REM)).h(px(0.5 * REM)))
                    .child(menu)
            })
        }))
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
            if grid.mobile {
                preferences.restore.set(Some(active));
            }
        }
    };
    effect(move || {
        if grid.mobile && panel.get().is_some() {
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
                    .cursor_pointer()
                    .group()
                    .role(AccessibilityRole::Link)
                    .label(labels.brand)
                    .focusable(true)
                    .on_press(move || scroll.scroll_to_offset(px(0.0), false))
                    .child(wordmark(1.5)),
            )
            .child(view().flex_1())
    } else {
        desktop_bar(grid.viewport, inset, labels, scroll)
    };
    let toolbar = toolbar.children(actions.into_iter().take(if mobile { 3 } else { 2 }).map(
        move |action| {
            let index = action as usize;
            let active = move || panel.get() == Some(action);
            let hovered = signal(false);
            let highlighted = move || active() || (!mobile && hovered.get());
            let trigger = view()
                .test_id(if cfg!(arkive_miniprogram) && !mobile {
                    "desktop-utility"
                } else {
                    "catalog-utility"
                })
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
                .on_press(move || panel.set((!mobile || !active()).then_some(action)))
                .size(px(if mobile { 2.25 } else { 2.5 } * REM))
                .rounded(px(2.0 * REM))
                .items_center()
                .justify_center()
                .bg(move || {
                    if mobile && active() {
                        rgba(if dark() { 0xeeeeee1f } else { 0x2020201f })
                    } else {
                        round_fill(highlighted())
                    }
                })
                .child(
                    image(move || match action {
                        Panel::Language => icon(0, mobile),
                        Panel::Theme => icon(1 + preferences.theme.get(), mobile),
                        Panel::Menu if active() && dark() => platform::CLEAR_DARK.uri,
                        Panel::Menu if active() => platform::CLEAR.uri,
                        Panel::Menu => icon(4, true),
                    })
                    .size(px(if mobile { 1.125 } else { 1.25 } * REM))
                    .when(action != Panel::Menu, |image| {
                        image
                            .transition_transform()
                            .duration(if mobile { 450.0 } else { 240.0 })
                            .ease_bezier(0.34, 1.56, 0.64, 1.0)
                    })
                    .rotate(move || {
                        deg(match (highlighted(), mobile) {
                            (false, _) => 0.0,
                            (true, true) => 90.0,
                            (true, false) => -12.0,
                        })
                    })
                    .scale(move || {
                        if !mobile && highlighted() {
                            1.1_f32
                        } else {
                            1.0_f32
                        }
                    }),
                );
            if mobile {
                trigger
                    .cursor_pointer()
                    .transition_transform()
                    .duration(400.0)
                    .ease_bezier(0.25, 0.1, 0.25, 1.0)
                    .active(|style| style.scale(0.92))
            } else {
                let trigger = trigger
                    .on_mouse_enter(move |_: &MouseEvent| hovered.set(true))
                    .on_mouse_leave(move |_: &MouseEvent| hovered.set(false))
                    .transition()
                    .duration(180.0)
                    .ease_bezier(0.16, 1.0, 0.3, 1.0)
                    .focus_visible(|style| style.shadow([super::halo(128)]));
                desktop_dropdown(trigger, action, panel, labels, preferences)
            }
        },
    ));
    view()
        .absolute()
        .inset_0()
        .pointer_events(PointerEvents::BoxNone)
        .when(cfg!(arkive_miniprogram) && !mobile, |container| {
            container.child(dynamic(move || {
                panel.get().map(|_| {
                    view()
                        .test_id("dropdown-dismiss")
                        .absolute()
                        .inset_0()
                        .on_press(move || close())
                })
            }))
        })
        .child(toolbar)
        .child(dynamic(move || {
            panel.get().filter(|_| mobile).map(|active| {
                let menu = active == Panel::Menu;
                let rows = active.rows(labels);
                let selected = active.selected(preferences);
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
                        let chosen = index == selected;
                        if menu && index < PORTAL_ROUTES.len() {
                            return portal_link(index, label, scroll, close)
                                .when(chosen, |row| row.element_ref(&target))
                                .active(|style| style.bg(round_fill(false)))
                                .justify_center()
                                .px(px(0.75 * REM))
                                .h(px(2.5 * REM))
                                .rounded(px(0.875 * REM))
                                .child(
                                    text(label)
                                        .text_color(foreground)
                                        .text_size(noto_size(0.875 * REM, FontWeight::SEMIBOLD))
                                        .font_weight(FontWeight::SEMIBOLD),
                                )
                                .into_element();
                        }
                        let enabled = active.enabled(index);
                        let weight = if menu {
                            FontWeight::SEMIBOLD
                        } else {
                            FontWeight::BOLD
                        };
                        let row = button()
                            .disabled(!enabled)
                            .when(enabled, |row| row.cursor_pointer())
                            .active(|style| style.bg(round_fill(false)))
                            .selected(chosen && !menu)
                            .accessibility_label(Some(label.into()))
                            .on_press(move || {
                                if active == Panel::Menu && index == 4 {
                                    panel.set(None);
                                    preferences.settings.set(true);
                                    return;
                                }
                                if active == Panel::Menu && index == 5 {
                                    panel.set(None);
                                    signing_in.set(true);
                                    return;
                                }
                                close();
                                match active {
                                    Panel::Language | Panel::Theme => {
                                        preferences.choose(active, index)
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
                                    .text_size(noto_size(
                                        if menu { 0.875 } else { 0.9375 } * REM,
                                        weight,
                                    ))
                                    .font_weight(weight),
                            )
                            .child((chosen && !menu).then(|| {
                                view()
                                    .flex_1()
                                    .items_end()
                                    .child(image(platform::SELECTED.uri).size(px(1.125 * REM)))
                            }));
                        row.when(chosen, |row| row.element_ref(&target))
                            .into_element()
                    }));
                view()
                    .absolute()
                    .inset_0()
                    .child(view().absolute().inset_0().on_press(move || close()))
                    .child(sheet)
            })
        }))
}
