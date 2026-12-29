use crate::{catalog::Catalog, platform, ui};
use nsh_core::keymap::When;
use nsh_core::prelude::*;

pub fn catalog() -> impl IntoElement {
    #[cfg(arkive_browser)]
    let (query, selected) = (
        signal(platform::catalog_query()),
        signal(platform::catalog_category()),
    );
    #[cfg(not(arkive_browser))]
    let (query, selected) = (signal(String::new()), signal(0usize));
    #[cfg(arkive_browser)]
    effect(move || platform::remember_catalog(&query.get(), selected.get()));
    let preferences = ui::header::Preferences::new(platform::language_index());
    let width = signal(window().width.0);
    let height = signal(window().height.0);
    let resize = move |size: Size<Points>| {
        if size.width.0 > 0.0 && size.width.0 != width.get() {
            width.set(size.width.0);
        }
        if size.height.0 > 0.0 && size.height.0 != height.get() {
            height.set(size.height.0);
        }
    };
    #[cfg(not(target_os = "macos"))]
    effect(move || resize(window()));
    let root = view().flex_1();
    #[cfg(target_os = "macos")]
    let root = root.on_layout(move |bounds: &Bounds<Points>| resize(bounds.size));
    root.child(dynamic(move || {
        localized_catalog(query, selected, preferences, width, height)
    }))
}

fn localized_catalog(
    query: Signal<String>,
    selected: Signal<usize>,
    preferences: ui::header::Preferences,
    width: Signal<f32>,
    height: Signal<f32>,
) -> impl IntoElement {
    let language = crate::catalog::LANGUAGES[preferences.language.get()];
    #[cfg(arkive_browser)]
    platform::configure_catalog_text(language.tag);
    let catalog = Catalog::new(language);
    let results = signal(catalog.filter("", 0));
    effect(move || results.set(catalog.filter(&query.get(), selected.get())));
    let mut lines = language.labels.lines();
    let search = ui::SearchLabels {
        placeholder: lines.next().unwrap(),
        field: lines.next().unwrap(),
        clear: lines.next().unwrap(),
        submit: lines.next().unwrap(),
        empty_title: lines.next().unwrap(),
        empty_hint: lines.next().unwrap(),
    };
    let account = ui::account::Labels::from_lines(&mut lines);
    let footer = ui::footer::Labels::from_lines(&mut lines);
    let header = ui::header::Labels::from_lines(&mut lines);
    let settings = ui::settings::Labels::from_lines(lines);
    let signing_in = signal(false);
    view()
        .flex_1()
        .bg(ui::background)
        .font_family(language.font)
        .child(dynamic(move || {
            catalog_layout(
                ui::Grid::new(width.get()),
                height,
                catalog,
                search,
                footer,
                header,
                preferences,
                query,
                selected,
                results,
                signing_in,
            )
        }))
        .child(when(
            move || signing_in.get(),
            move || ui::account::sign_in(account, signing_in, language.font),
        ))
        .child(when(
            move || preferences.settings.get(),
            move || ui::settings::dialog_content(settings, header, preferences, language.font),
        ))
}

fn catalog_layout(
    grid: ui::Grid,
    height: Signal<f32>,
    catalog: Catalog,
    search: ui::SearchLabels,
    footer: ui::footer::Labels,
    header: ui::header::Labels,
    preferences: ui::header::Preferences,
    query: Signal<String>,
    selected: Signal<usize>,
    results: Signal<crate::catalog::Results>,
    signing_in: Signal<bool>,
) -> impl IntoElement {
    let field = element_ref();
    #[cfg(target_os = "macos")]
    if !grid.mobile {
        ui::focus::install(field, preferences.theme_trigger(), results, signing_in);
    }
    on_key_with(
        "/",
        KeyOptions {
            when: When::NotEditing,
            ..Default::default()
        },
        move |_| {
            if !signing_in.get() && !preferences.settings.get() {
                field.focus();
            }
        },
    );
    let content_height = signal(0.0);
    let scroll_offset = signal(0.0);
    let footer_height = signal(0.0);
    let catalog_scroll = element_ref();
    let header_height = if grid.mobile { 3.5 * ui::REM } else { 0.0 };
    let controls = if grid.mobile {
        view().flex_col().gap(px(0.75 * ui::REM))
    } else {
        view().flex_row_reverse().justify_between().gap(px(ui::REM))
    };
    let content = view()
        .min_h(move || px(height.get() - footer_height.get() - header_height))
        .on_layout(move |bounds: &Bounds<Points>| content_height.set(bounds.size.height.0))
        .px(px(grid.gutter))
        .pt(px(if grid.mobile { 1.0 } else { 6.25 } * ui::REM))
        .pb(px(2.0 * ui::REM))
        .gap(px(1.5 * ui::REM))
        .child(
            controls
                .child(ui::search(grid, query, field, search))
                .child(ui::categories(grid, catalog, selected, results)),
        )
        .child(dynamic(move || {
            let order = results.get().order;
            if order[0].is_none() {
                return ui::empty_results(search);
            }
            let games = catalog.games().collect::<Vec<_>>();
            view()
                .test_id("catalog-grid")
                .flex_row()
                .flex_wrap()
                .gap(px(grid.gap))
                .children(
                    order
                        .into_iter()
                        .flatten()
                        .map(|index| games[index])
                        .enumerate()
                        .map(|(position, game)| {
                            ui::game_card(grid.at(position), game, position == 0, move || {
                                #[cfg(arkive_browser)]
                                platform::release_dialog_origin();
                                #[cfg(not(arkive_browser))]
                                field.blur();
                                signing_in.set(true);
                            })
                        }),
                )
        }));
    view()
        .flex_1()
        .pt(px(header_height))
        .child(
            scroll()
                .test_id("catalog-scroll")
                .element_ref(&catalog_scroll)
                .flex_1()
                .on_scroll(move |event: &ScrollEvent| scroll_offset.set(event.offset.y.0))
                .child(content)
                .child(ui::footer::site_footer(
                    grid,
                    #[cfg(target_os = "macos")]
                    catalog.font,
                    footer,
                    catalog_scroll,
                    footer_height,
                    preferences.settings,
                )),
        )
        .child(ui::header::header(
            grid,
            header,
            preferences,
            catalog_scroll,
            signing_in,
        ))
        .child((!grid.mobile).then(|| {
            ui::voyage::indicator(
                grid.viewport,
                height,
                content_height,
                footer_height,
                scroll_offset,
            )
        }))
}

#[cfg(test)]
mod tests {
    use super::Catalog;

    #[test]
    fn chinese_catalog_supports_english_search_and_clear() {
        let catalog = Catalog::new(crate::catalog::LANGUAGES[1]);
        let index = catalog
            .games()
            .position(|game| game.id == "palworld")
            .unwrap();
        let name = catalog.games().nth(index).unwrap().name;
        assert_eq!(catalog.filter("Palworld", 0).order[0], Some(index));
        assert_eq!(catalog.filter(name, 0).order[0], Some(index));
        assert!(!catalog.filter("AION2", 0).order.contains(&Some(index)));
        assert_eq!(catalog.filter("", 0).order[index], Some(index));
    }
}
