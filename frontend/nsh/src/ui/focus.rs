use crate::catalog::Results;
use nsh_core::element::View;
use nsh_core::keymap::When;
use nsh_core::prelude::*;

#[derive(Clone, Copy)]
struct CatalogFocus {
    search: ElementRef,
    theme: ElementRef,
    submit: ElementRef,
    first_category: ElementRef,
    last_category: ElementRef,
    first_result: ElementRef,
    footer: ElementRef,
    results: Signal<Results>,
    signing_in: Signal<bool>,
}

pub fn install(
    search: ElementRef,
    theme: ElementRef,
    results: Signal<Results>,
    signing_in: Signal<bool>,
) {
    provide_context(CatalogFocus {
        search,
        theme,
        submit: element_ref(),
        first_category: element_ref(),
        last_category: element_ref(),
        first_result: element_ref(),
        footer: element_ref(),
        results,
        signing_in,
    });
}

impl CatalogFocus {
    fn empty(self) -> bool {
        self.results.with(|results| results.order[0].is_none())
    }

    fn bind(
        self,
        key: &'static str,
        focused: Signal<bool>,
        target: impl Fn() -> Option<ElementRef> + 'static,
    ) {
        effect(move || {
            if focused.get()
                && !self.signing_in.get()
                && let Some(next) = target()
            {
                on_key_with(
                    key,
                    KeyOptions {
                        when: When::Always,
                        ..Default::default()
                    },
                    move |_| next.focus(),
                );
            }
        });
    }
}

pub fn search(focused: Signal<bool>) {
    if let Some(order) = use_context::<CatalogFocus>() {
        order.bind("shift+tab", focused, move || Some(order.theme));
    }
}

pub fn theme_end(position: Signal<Option<usize>>, open: impl Fn() -> bool + 'static, last: usize) {
    if let Some(order) = use_context::<CatalogFocus>() {
        let at_end = signal(false);
        effect(move || at_end.set(position.get() == Some(if open() { last } else { 0 })));
        order.bind("tab", at_end, move || Some(order.search));
    }
}

fn stop(view: View, attach: impl FnOnce(CatalogFocus, Signal<bool>) -> ElementRef) -> View {
    let Some(order) = use_context::<CatalogFocus>() else {
        return view;
    };
    let focused = signal(false);
    view.element_ref(&attach(order, focused))
        .on_focus(move || focused.set(true))
        .on_blur(move || focused.set(false))
}

pub fn submit(view: View) -> View {
    stop(view, |order, focused| {
        order.bind("tab", focused, move || Some(order.first_category));
        order.submit
    })
}

pub fn category(view: View, index: usize, count: usize) -> View {
    if index == 0 {
        stop(view, |order, focused| {
            order.bind("shift+tab", focused, move || Some(order.submit));
            order.first_category
        })
    } else if index + 1 == count {
        stop(view, |order, focused| {
            order.bind("tab", focused, move || {
                Some(if order.empty() {
                    order.footer
                } else {
                    order.first_result
                })
            });
            order.last_category
        })
    } else {
        view
    }
}

pub fn result(view: View, first: bool) -> View {
    if !first {
        return view;
    }
    stop(view, |order, focused| {
        order.bind("shift+tab", focused, move || Some(order.last_category));
        order.first_result
    })
}

pub fn footer(view: View) -> View {
    stop(view, |order, focused| {
        order.bind("shift+tab", focused, move || {
            order.empty().then_some(order.last_category)
        });
        order.footer
    })
}
