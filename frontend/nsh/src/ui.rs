use crate::catalog::{Catalog, Game, Results};
use crate::platform;
use nsh_base::{button, input};
use nsh_core::ObjectPosition;
use nsh_core::element::StyleRefinement;
use nsh_core::keymap::When;
use nsh_core::prelude::*;

pub mod account;
#[cfg(target_os = "macos")]
pub mod focus;
pub mod footer;
pub mod header;
pub mod settings;
pub mod voyage;

pub const REM: f32 = 17.0;
pub const CONTROL_HEIGHT: f32 = css_length(3.2 * REM);

fn catalog_dialog(title: &'static str) -> nsh_core::element::Modal {
    nsh_base::dialog()
        .label(title)
        .animation(nsh_core::ModalAnimation::None)
        .close_on_escape(true)
}

const fn css_length(value: f32) -> f32 {
    (value * 64.0) as i32 as f32 / 64.0
}

fn noto_size(size: f32, weight: FontWeight) -> Points {
    if !cfg!(target_os = "macos") {
        return px(size);
    }
    let x_height = match weight {
        FontWeight::MEDIUM => 0.55052,
        FontWeight::SEMIBOLD => 0.555144,
        FontWeight::BOLD => 0.559771,
        _ => 0.54338,
    };
    px(size * 0.54 / x_height)
}

pub fn background() -> Rgba {
    rgb(if dark() { 0x111111 } else { 0xfcfcfc })
}

fn surface() -> Rgba {
    rgb(if dark() { 0x191919 } else { 0xf9f9f9 })
}

fn foreground() -> Rgba {
    rgb(if dark() { 0xeeeeee } else { 0x202020 })
}

fn border() -> Rgba {
    rgb(if dark() { 0x3a3a3a } else { 0xd9d9d9 })
}

fn halo(alpha: u32) -> BoxShadow {
    let color = if dark() { 0x70b8ff00 } else { 0x0d74ce00 };
    BoxShadow {
        spread: px(3.0),
        color: rgba(color | alpha).to_packed(),
        ..BoxShadow::default()
    }
}

fn focus_ring(style: StyleRefinement) -> StyleRefinement {
    style
        .outline(px(2.0))
        .outline_offset(px(3.0))
        .outline_color(rgb(if dark() { 0x70b8ff } else { 0x0d74ce }))
}

fn muted() -> Rgba {
    rgb(if dark() { 0xb4b4b4 } else { 0x646464 })
}

#[derive(Clone, Copy)]
pub struct Grid {
    pub viewport: f32,
    pub gutter: f32,
    pub mobile: bool,
    width: f32,
    columns: usize,
    track: f32,
    pub gap: f32,
}

impl Grid {
    pub fn new(width: f32) -> Self {
        let mobile = width < 768.0;
        let minimum = if mobile {
            REM
        } else if width < 1280.0 {
            1.5 * REM
        } else {
            2.0 * REM
        };
        let gutter = minimum.max((width - 80.0 * REM) / 2.0);
        let columns = if mobile {
            2.0
        } else if width <= 1024.0 {
            3.0
        } else if width <= 1280.0 {
            4.0
        } else {
            5.0
        };
        let gap = if mobile { 0.75 } else { 1.25 } * REM;
        let track = (width - 2.0 * gutter - gap * (columns - 1.0)) / columns;
        Self {
            viewport: width,
            gutter,
            mobile,
            width: css_length(track),
            columns: columns as usize,
            track,
            gap,
        }
    }

    pub fn at(self, position: usize) -> Self {
        let column = position % self.columns;
        let edge =
            |index: usize| (f64::from(self.track) * index as f64 * 64.0).floor() as f32 / 64.0;
        let width = edge(column + 1) - edge(column);
        Self { width, ..self }
    }
}

#[cfg(test)]
mod tests {
    use super::Grid;

    #[test]
    fn tracks_match_measured_react_cards() {
        let landscape = Grid::new(844.0);
        assert_eq!(landscape.at(1).width, 250.171875);
        assert_eq!(landscape.at(2).width, 250.171875);
        assert_eq!(landscape.at(3).width, landscape.width);
        assert_eq!(Grid::new(768.0).at(2).width, 224.828125);
        for (viewport, left, width) in [
            (1440.0, 40.0, 255.0),
            (1280.0, 34.0, 287.0625),
            (844.0, 25.5, 250.15625),
            (768.0, 25.5, 224.828125),
            (767.0, 17.0, 360.125),
            (390.0, 17.0, 171.625),
            (320.0, 17.0, 136.625),
        ] {
            let grid = Grid::new(viewport);
            assert_eq!(grid.gutter, left);
            assert_eq!(grid.width, width);
        }
    }
}

#[derive(Clone, Copy)]
pub struct SearchLabels {
    pub placeholder: &'static str,
    pub field: &'static str,
    pub clear: &'static str,
    pub submit: &'static str,
    pub empty_title: &'static str,
    pub empty_hint: &'static str,
}

pub fn empty_results(labels: SearchLabels) -> nsh_core::element::View {
    view()
        .test_id("catalog-empty")
        .role(AccessibilityRole::Summary)
        .py(px(4.0 * REM))
        .px(px(REM))
        .child(
            view().items_center().child(
                image(|| platform::EMPTY_SEARCH[usize::from(dark())].uri).size(px(2.0 * REM)),
            ),
        )
        .child(
            text(labels.empty_title)
                .mt(px(REM))
                .text_center()
                .text_color(foreground)
                .font_weight(FontWeight::BOLD)
                .text_size(noto_size(REM, FontWeight::BOLD))
                .line_height(px(1.5 * REM)),
        )
        .child(
            text(labels.empty_hint)
                .mt(px(0.5 * REM))
                .text_center()
                .text_color(muted)
                .text_size(noto_size(0.875 * REM, FontWeight::NORMAL))
                .line_height(px(1.3125 * REM)),
        )
}

fn category_transition<Element: Styled>(element: Element) -> Element {
    element
        .transition_colors()
        .duration(200.0)
        .ease_bezier(0.25, 0.1, 0.25, 1.0)
}

fn control_baseline<Element: Styled>(element: Element, grid: Grid) -> Element {
    if cfg!(target_os = "macos") && !grid.mobile && pixel_ratio() == 1.0 {
        element.translate_y(px(-1.0))
    } else {
        element
    }
}

#[cfg(target_os = "macos")]
fn label_overhang(font: &str, size: f32, weight: FontWeight, label: &str) -> Points {
    let size = noto_size(size, weight).0;
    let width = measure_text(&format!("{} {size}px '{font}'", weight.0), label).0;
    let scale = pixel_ratio();
    px(width - (width * scale).ceil() / scale)
}

pub fn categories(
    grid: Grid,
    catalog: Catalog,
    selected: Signal<usize>,
    results: Signal<Results>,
) -> impl IntoElement {
    let padding = css_length(0.3 * REM);
    let inset = if grid.mobile { 0.75 } else { 1.0 } * REM;
    let gap = css_length(0.35 * REM);
    let entries = catalog
        .categories
        .into_iter()
        .enumerate()
        .map(move |(index, label)| {
            let active = move || selected.get() == index;
            let ink = move || if active() { background() } else { muted() };
            let title = control_baseline(category_transition(text(label)), grid)
                .text_color(ink)
                .number_of_lines(1)
                .text_size(noto_size(0.875 * REM, FontWeight::SEMIBOLD))
                .h(px(1.3125 * REM))
                .line_height(px(1.3125 * REM));
            #[cfg(arkive_browser)]
            let title = title.w(px(platform::label_width(
                &format!("600 {}px 'Noto Sans SC Thin'", 0.875 * REM),
                label,
            )));
            #[cfg(target_os = "macos")]
            let title = title.mr(label_overhang(
                catalog.font,
                0.875 * REM,
                FontWeight::SEMIBOLD,
                label,
            ));
            let count = move || results.get().counts[index].to_string();
            let total = control_baseline(category_transition(text(count)), grid);
            #[cfg(target_os = "macos")]
            let total = total.mr(move || {
                label_overhang(catalog.font, 0.75 * REM, FontWeight::SEMIBOLD, &count())
            });
            let category = view();
            #[cfg(target_os = "macos")]
            let category = focus::category(category, index, catalog.categories.len());
            category_transition(category)
                .role(AccessibilityRole::Button)
                .focusable(true)
                .accessibility_state(move || nsh_core::AccessibilityState {
                    pressed: Some(if active() {
                        nsh_core::Checked::True
                    } else {
                        nsh_core::Checked::False
                    }),
                    ..Default::default()
                })
                .on_press(move || selected.set(index))
                .focus_visible(focus_ring)
                .cursor_pointer()
                .flex_row()
                .items_center()
                .flex_shrink_0()
                .h(px(2.5 * REM))
                .px(px(inset))
                .gap(px(gap))
                .rounded(px(1.25 * REM))
                .bg(move || if active() { foreground() } else { rgba(0) })
                .font_weight(FontWeight::SEMIBOLD)
                .child(title)
                .child(
                    total
                        .text_color(ink)
                        .tabular_nums()
                        .number_of_lines(1)
                        .text_size(noto_size(0.75 * REM, FontWeight::SEMIBOLD))
                        .h(px(1.125 * REM))
                        .line_height(px(1.125 * REM)),
                )
        });
    scroll()
        .test_id("catalog-categories")
        .label(catalog.label)
        .horizontal()
        .scrollbar(false)
        .self_start()
        .max_w(px(grid.viewport - 2.0 * grid.gutter))
        .flex_shrink(1.0)
        .h(px(CONTROL_HEIGHT))
        .rounded(px(2.0 * REM))
        .bg(|| rgb(if dark() { 0x222222 } else { 0xf0f0f0 }))
        .child(
            view()
                .flex_row()
                .h(px(CONTROL_HEIGHT))
                .items_center()
                .px(px(padding))
                .children(entries),
        )
}

pub fn search(
    grid: Grid,
    query: Signal<String>,
    input_ref: ElementRef,
    labels: SearchLabels,
) -> impl IntoElement {
    let available = grid.viewport - 2.0 * grid.gutter;
    let field = if grid.mobile { available } else { 23.0 * REM };
    let padding = css_length(0.3 * REM);
    let inner_height = CONTROL_HEIGHT - 2.0 * (1.0 + padding);
    let submit_size = 2.5 * REM;
    let resting_shadow = BoxShadow {
        offset_y: px(0.3 * REM),
        blur: px(0.8 * REM),
        color: rgba(0xec7a1c47).to_packed(),
        ..BoxShadow::default()
    };
    let hover_shadow = BoxShadow {
        offset_y: px(0.4 * REM),
        blur: px(REM),
        color: rgba(0xec7a1c61).to_packed(),
        ..BoxShadow::default()
    };
    let focused = signal(false);
    #[cfg(target_os = "macos")]
    focus::search(focused);
    effect(move || {
        if focused.get() {
            on_key_with(
                "escape",
                KeyOptions {
                    when: When::Always,
                    ..Default::default()
                },
                move |_| {
                    if query.with(String::is_empty) {
                        input_ref.blur();
                    } else {
                        query.set(String::new());
                    }
                },
            );
        }
    });
    #[cfg(target_os = "macos")]
    let submit =
        focus::submit(view().role(AccessibilityRole::Button).focusable(true)).label(labels.submit);
    #[cfg(not(target_os = "macos"))]
    let submit = button().accessibility_label(Some(labels.submit.into()));
    view()
        .test_id("catalog-search-control")
        .self_end()
        .flex_row()
        .items_center()
        .gap(px(0.5 * REM))
        .w(px(field))
        .flex_shrink(1.0)
        .h(px(CONTROL_HEIGHT))
        .pl(px(REM))
        .pr(px(padding))
        .py(px(padding))
        .rounded(px(2.0 * REM))
        .border_1()
        .border_color(border)
        .bg(surface)
        .when(cfg!(arkive_miniprogram), |control| {
            control.style_when(
                move || focused.get(),
                |style| {
                    style.shadow([
                        BoxShadow {
                            spread: px(2.0),
                            color: background().to_packed(),
                            ..BoxShadow::default()
                        },
                        BoxShadow {
                            spread: px(4.0),
                            ..halo(255)
                        },
                    ])
                },
            )
        })
        .focus_within(|style| {
            style
                .outline(px(2.0))
                .outline_offset(px(2.0))
                .outline_color(rgb(if dark() { 0x70b8ff } else { 0x0d74ce }))
        })
        .child(
            image(|| {
                if dark() {
                    platform::SEARCH_DARK.uri
                } else {
                    platform::SEARCH.uri
                }
            })
            .size(px(1.25 * REM)),
        )
        .child(
            control_baseline(input(), grid)
                .test_id("catalog-search")
                .element_ref(&input_ref)
                .label(labels.field)
                .value(move || query.get())
                .on_change(move |value: &str| query.set(value.to_owned()))
                .on_focus(move || focused.set(true))
                .on_blur(move || focused.set(false))
                .submit_behavior(SubmitBehavior::Submit)
                .when(cfg!(arkive_miniprogram), |input| {
                    input.return_key_type(nsh_core::ReturnKeyType::Search)
                })
                .placeholder(labels.placeholder)
                .placeholder_color(|| Hsla::from(muted()))
                .flex_1()
                .h(px(1.3125 * REM))
                .line_height(px(1.3125 * REM))
                .text_color(foreground)
                .text_size(noto_size(0.875 * REM, FontWeight::NORMAL)),
        )
        .child(when(
            move || !query.get().is_empty(),
            move || {
                button()
                    .test_id("catalog-clear")
                    .focus_visible(focus_ring)
                    .cursor_pointer()
                    .accessibility_label(Some(labels.clear.into()))
                    .on_press(move || {
                        query.set(String::new());
                        input_ref.focus();
                    })
                    .size(px(2.0 * REM))
                    .rounded(px(REM))
                    .items_center()
                    .justify_center()
                    .bg(|| rgb(if dark() { 0x222222 } else { 0xf0f0f0 }))
                    .child(
                        image(|| {
                            if dark() {
                                platform::CLEAR_DARK.uri
                            } else {
                                platform::CLEAR.uri
                            }
                        })
                        .size(px(REM)),
                    )
            },
        ))
        .child(
            submit
                .test_id("catalog-submit")
                .focus_visible(focus_ring)
                .cursor_pointer()
                .group()
                .transition()
                .duration(350.0)
                .ease_bezier(0.34, 1.56, 0.64, 1.0)
                .hover(|style| style.scale(1.06))
                .self_start()
                .mt(px(css_length((inner_height - submit_size) / 2.0)))
                .size(px(submit_size))
                .rounded(px(1.25 * REM))
                .items_center()
                .justify_center()
                .bg_linear(deg(120.0))
                .gradient_from(rgb(0xffc061))
                .gradient_via(rgb(0xf5a524))
                .gradient_to(rgb(0xec7a1c))
                .when(cfg!(target_os = "macos"), |control| {
                    control.child(
                        view()
                            .absolute()
                            .inset_0()
                            .pointer_events(PointerEvents::None)
                            .rounded(px(1.25 * REM))
                            .shadow([resting_shadow])
                            .transition_shadow()
                            .duration(350.0)
                            .ease_bezier(0.25, 0.1, 0.25, 1.0)
                            .group_hover(|style| style.shadow([hover_shadow])),
                    )
                })
                .when(!cfg!(target_os = "macos"), |control| {
                    control
                        .shadow([resting_shadow])
                        .hover(|style| style.shadow([hover_shadow]))
                })
                .child(
                    image(platform::SUBMIT.uri)
                        .size(px(REM))
                        .transition_transform()
                        .duration(350.0)
                        .ease_bezier(0.34, 1.56, 0.64, 1.0)
                        .group_hover(|style| style.translate_x(px(2.0))),
                ),
        )
}

#[cfg(any(arkive_miniprogram, target_os = "macos"))]
fn cover_image(width: f32, height: f32, art: &platform::CardArt) -> nsh_core::element::Image {
    let position = ObjectPosition::parse(art.position).unwrap();
    let natural = size(px(art.dimensions.0 as f32), px(art.dimensions.1 as f32));
    let frame = size(px(width), px(height));
    let enlarged = size(px(width * art.zoom), px(height * art.zoom));
    let origin = position.place(frame, enlarged);
    #[cfg(target_os = "macos")]
    if art.zoom != 1.0 {
        let scale = pixel_ratio();
        let snap = |value: Points| px((value.0 * scale).round() / scale);
        return image(art.cover)
            .object_position(position)
            .absolute()
            .left(snap(origin.x))
            .top(snap(origin.y))
            .w(enlarged.width)
            .h(enlarged.height);
    }
    let fitted = nsh_core::ResizeMode::Cover.fit(natural, enlarged, position);
    image(art.cover)
        .object_fit(nsh_core::ResizeMode::Stretch)
        .absolute()
        .left(origin.x + fitted.origin.x)
        .top(origin.y + fitted.origin.y)
        .w(fitted.size.width)
        .h(fitted.size.height)
}

#[cfg(not(any(arkive_miniprogram, target_os = "macos")))]
fn cover_image(width: f32, height: f32, art: &platform::CardArt) -> nsh_core::element::Image {
    let position = ObjectPosition::parse(art.position).unwrap();
    image(art.cover)
        .object_position(position)
        .w(px(width))
        .h(px(height))
        .when(art.zoom != 1.0, |cover| {
            cover
                .transform_origin(nsh_core::TransformOrigin::parse(art.position).unwrap())
                .scale(art.zoom)
        })
}

#[cfg(target_os = "macos")]
fn cover_glass(
    width: f32,
    height: f32,
    art: platform::CardArt,
    visible: Signal<bool>,
) -> impl IntoElement {
    let sweep = |layer: nsh_core::element::View, direction: f32| {
        layer
            .translate_x(px(direction * 1.12 * width))
            .translate_y(px(-direction * 1.12 * height))
            .transition_transform()
            .duration(750.0)
            .ease_bezier(0.22, 1.0, 0.36, 1.0)
            .group_hover(|style| style.translate_x(px(0.0)).translate_y(px(0.0)))
    };
    let stationary = sweep(
        view()
            .absolute()
            .left(px(1.5 * width))
            .top(px(1.5 * height))
            .w(px(width))
            .h(px(height))
            .child(when(
                move || visible.get(),
                move || {
                    cover_image(width, height, &art)
                        .brightness(1.06)
                        .contrast(0.98)
                },
            )),
        -1.0,
    );
    view()
        .absolute()
        .pointer_events(PointerEvents::None)
        .inset_0()
        .opacity(0.0)
        .transition_opacity()
        .duration(200.0)
        .ease_bezier(0.25, 0.1, 0.25, 1.0)
        .group_hover(|style| style.opacity(1.0))
        .child(sweep(
            view()
                .absolute()
                .left(px(-1.5 * width))
                .top(px(-1.5 * height))
                .w(px(4.0 * width))
                .h(px(4.0 * height))
                .mask_linear(
                    deg(height.atan2(width).to_degrees()),
                    [
                        (Hsla::from(rgba(0)), percentage(0.49)),
                        (Hsla::from(rgb(0)), percentage(0.51)),
                    ],
                )
                .child(stationary)
                .child(
                    view()
                        .absolute()
                        .inset_0()
                        .bg_linear(deg(150.0))
                        .gradient_from(rgba(0xffffff2b))
                        .gradient_to(rgba(0xffffff06))
                        .gradient_to_position(percentage(0.75)),
                ),
            1.0,
        ))
}

fn card_ink() -> Rgba {
    rgb(if dark() { 0xc5c5c5 } else { 0x505050 })
}

pub fn game_card(
    grid: Grid,
    game: Game,
    first: bool,
    on_bookmark: impl Fn() + 'static,
) -> impl IntoElement {
    #[cfg(any(arkive_browser, target_os = "macos"))]
    let href = platform::site_href(game.id);
    #[cfg(arkive_browser)]
    let body = nsh_base::link()
        .href(Some(href.into()))
        .open_with(nsh_base::LinkOpenWith::App)
        .on_press(move || platform::visit_site(game.id, href));
    #[cfg(target_os = "macos")]
    let body = focus::result(view(), first)
        .role(AccessibilityRole::Link)
        .label(game.name)
        .focusable(true)
        .cursor_pointer()
        .on_press(move || drop(open_url(href)));
    #[cfg(not(any(arkive_browser, target_os = "macos")))]
    let body = view();
    #[cfg(not(target_os = "macos"))]
    let _ = first;
    let responsive = |small: f32, large: f32| (if grid.mobile { small } else { large }) * REM;
    let padding = css_length(responsive(0.4, 0.6));
    let media = grid.width - 2.0 * (padding + 1.0);
    let title_size = responsive(0.875, 1.0);
    let art = platform::card_art(game.id, grid.mobile);
    let media_height = if grid.mobile {
        media
    } else {
        css_length(media * 0.75)
    };
    #[cfg(target_os = "macos")]
    let visible = signal(false);
    let cover = cover_image(media, media_height, &art);
    let positioned = cfg!(any(arkive_miniprogram, target_os = "macos"));
    let cover = if !positioned && art.zoom == 1.0 {
        cover
            .test_id("catalog-cover")
            .rounded(px(responsive(0.7, 0.9)))
            .into_element()
    } else {
        let frame = view()
            .test_id("catalog-cover")
            .when(positioned, |frame| frame.w(px(media)).h(px(media_height)))
            .overflow_hidden()
            .rounded(px(responsive(0.7, 0.9)))
            .child(cover);
        #[cfg(target_os = "macos")]
        let frame = frame.child(cover_glass(media, media_height, art, visible));
        frame.into_element()
    };
    let body = body
        .test_id("catalog-game-link")
        .rounded(px(0.9 * REM))
        .focus_visible(focus_ring)
        .child(cover)
        .child(
            view()
                .mt(px(css_length(responsive(0.4, 0.55))))
                .mx(px(0.25 * REM))
                .child(
                    view()
                        .flex_row()
                        .items_center()
                        .gap(px(css_length(responsive(0.35, 0.5))))
                        .child(
                            image(art.icon)
                                .flex_shrink_0()
                                .size(px(responsive(1.25, 1.5)))
                                .rounded(px(0.4 * REM)),
                        )
                        .child(
                            text(game.name)
                                .flex_shrink(1.0)
                                .text_size(noto_size(title_size, FontWeight::SEMIBOLD))
                                .when(cfg!(target_os = "macos") && !grid.mobile, |title| {
                                    title.translate_y(px(-1.0))
                                })
                                .number_of_lines(1)
                                .h(px(css_length(1.4 * title_size)))
                                .line_height(px(1.4 * title_size))
                                .font_weight(FontWeight::SEMIBOLD),
                        ),
                )
                .child(game.note.map(|note| {
                    let line = css_length(0.75 * REM * 1.333333);
                    text(note)
                        .text_size(noto_size(0.75 * REM, FontWeight::NORMAL))
                        .line_height(px(line))
                        .text_color(muted)
                }))
                .child(
                    text(game.summary)
                        .test_id("catalog-summary")
                        .group_hover(|style| style.text_color(card_ink()))
                        .group_focus_within(|style| style.text_color(card_ink()))
                        .mt(px(0.125 * REM))
                        .mr(px(2.0 * REM))
                        .number_of_lines(1)
                        .h(px(1.125 * REM))
                        .text_size(noto_size(0.75 * REM, FontWeight::NORMAL))
                        .line_height(px(1.125 * REM))
                        .text_color(muted),
                ),
        );
    let card = view();
    #[cfg(target_os = "macos")]
    let card = {
        let visits = signal(0usize);
        card.on_mouse_enter(move |_: &MouseEvent| {
            visits.update(|count| *count += 1);
            visible.set(true);
        })
        .on_mouse_leave(move |_: &MouseEvent| {
            let visit = visits.get();
            set_timeout(std::time::Duration::from_millis(200), move || {
                if visits.get() == visit {
                    visible.set(false);
                }
            });
        })
    };
    card.test_id(&format!("catalog-{}", game.id))
        .group()
        .transition_colors()
        .duration(300.0)
        .ease_bezier(0.25, 0.1, 0.25, 1.0)
        .w(px(grid.width))
        .p(px(padding))
        .pb(px(css_length(responsive(0.65, 0.75))))
        .border_1()
        .border_color(border)
        .rounded(px(responsive(1.0, 1.25)))
        .bg(surface)
        .text_color(foreground)
        .hover(move |style| style.bg(rgb(if dark() { art.dark } else { art.light })))
        .focus_within(move |style| style.bg(rgb(if dark() { art.dark } else { art.light })))
        .child(body)
        .child(
            view()
                .test_id("catalog-bookmark")
                .focus_visible(focus_ring)
                .cursor_pointer()
                .role(AccessibilityRole::Button)
                .label(game.bookmark)
                .focusable(true)
                .accessibility_state(nsh_core::AccessibilityState {
                    pressed: Some(nsh_core::Checked::False),
                    ..Default::default()
                })
                .on_press(on_bookmark)
                .absolute()
                .right(px(css_length(0.35 * REM)))
                .bottom(px(css_length(0.15 * REM)))
                .size(px(2.0 * REM))
                .rounded(px(REM))
                .items_center()
                .justify_center()
                .hover(|style| style.bg(rgb(if dark() { 0x222222 } else { 0xf0f0f0 })))
                .child(
                    image(|| {
                        if dark() {
                            platform::BOOKMARK_DARK.uri
                        } else {
                            platform::BOOKMARK.uri
                        }
                    })
                    .when(cfg!(target_os = "macos"), |icon| {
                        icon.tint_color(muted)
                            .group_hover(|style| style.tint_color(card_ink()))
                            .group_focus_within(|style| style.tint_color(card_ink()))
                    })
                    .size(px(1.25 * REM)),
                ),
        )
}
