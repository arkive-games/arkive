import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { build as bundle } from 'vite'

const root = import.meta.dirname
const run = (command, args, cwd = root) => execFileSync(command, args, { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
const read = path => readFileSync(path, 'utf8')
const manifest = read(join(root, 'Cargo.toml'))
const revision = manifest.match(/nsh-core = .*rev = "([a-f0-9]{40})"/)[1]
const metadata = JSON.parse(run('cargo', ['metadata', '--locked', '--format-version', '1']))
const core = metadata.packages.find(item => item.name === 'nsh-core' && item.source?.endsWith('#' + revision))
assert.ok(core, 'Missing pinned NSH source')
const checkout = resolve(core.manifest_path, '../../..')
const build = join(root, '.nsh', 'fractional-web')
const source = join(build, revision)
const app = join(build, 'app')
mkdirSync(app, { recursive: true })
if (!existsSync(source)) {
  const staging = mkdtempSync(join(build, 'source-'))
  const input = execFileSync('git', ['archive', revision], { cwd: checkout, maxBuffer: 128 * 1024 * 1024 })
  execFileSync('tar', ['-xf', '-'], { cwd: staging, input })
  renameSync(staging, source)
}
const adapted = new Set()
function adapt(file, edits) {
  assert.ok(!adapted.has(file), `Combine all edits to ${file} into one adaptation`)
  adapted.add(file)
  const path = join(source, file)
  let text = run('git', ['show', `${revision}:${file}`], checkout)
  for (const [before, after] of edits) {
    assert.equal(text.split(before).length, 2, `Unexpected ${file}: ${before}`)
    text = text.replace(before, after)
  }
  if (read(path) !== text) writeFileSync(path, text)
}

adapt('crates/nsh-core/src/core/mod.rs', [
  ['fn pixel(value: f32, ratio: f32) -> f64 {', `$&
    if cfg!(target_arch = "wasm32") {
        return f64::from(value) * f64::from(ratio);
    }`],
  ['fn ceil_to_pixel(value: Points, ratio: f32) -> Points {', `$&
    if cfg!(target_arch = "wasm32") {
        return value;
    }`],
])
const wordmark = readFileSync(join(root, '../packages/map-shell/src/assets/arkive-logo.svg')).toString('base64')
const icons = Object.fromEntries(readdirSync(join(root, 'icons')).filter(file => file.endsWith('.svg')).map(file => {
  const markup = read(join(root, 'icons', file))
  assert.match(markup, /^<svg [^>]+>(?:<path d="[a-zA-Z0-9 .,-]+"\/>)+<\/svg>\s*$/)
  return [`asset:/@arkive-nsh/${file}`, markup]
}))
for (const [uri, markup] of Object.entries(icons)) {
  if (markup.includes('#202020')) icons[uri.replace('.svg', '-inverse.svg')] = markup.replace('#202020', '#eeeeee')
  if (markup.includes('#646464')) icons[uri.replace('.svg', '-inverse.svg')] = markup.replace('#646464', '#b4b4b4')
  if (markup.includes('stroke-width="1.9"')) {
    const desktop = markup.replace('stroke-width="1.9"', 'stroke-width="1.8"')
    icons[uri.replace('.svg', '-desktop.svg')] = desktop
    icons[uri.replace('.svg', '-desktop-inverse.svg')] = desktop.replace('#202020', '#eeeeee')
  }
}
adapt('crates/nsh-platform-web/web/nsh.js', [
  ['}, motion === "none" ? 0 : 350);\n    };', '}, this.modalMotion(el) === "none" ? 0 : 350);\n    };'],
  ['.nsh-clip { overflow: clip; }', `$&
.nsh-clip:has(> img.nsh-fit-cover) { overflow: var(--nsh-cover-overflow, clip); }`],
  ['const NAVIGATED = new Set(', `const arkiveIcons = new Map(${JSON.stringify(Object.entries(icons))});\n$&`],
  ['const img = el._img;\n    el._fit = mode;', `let markup = arkiveIcons.get(uri);
    if (uri?.startsWith("arkive-ship:")) {
      const ship = /^arkive-ship:(#[0-9a-f]{6}):([MLHVZ0-9 ]+)$/.exec(uri);
      if (!ship) throw new Error("Unexpected voyage ship");
      markup = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 26"><path fill="' + ship[1] + '" d="' + ship[2] + '"/></svg>';
    }
    if (uri?.startsWith("arkive-wave:")) {
      const wave = /^arkive-wave:([0-9.]+):([0-9.]+):(#[0-9a-f]{6}):(true|false):([ML0-9. ]+)$/.exec(uri);
      if (!wave) throw new Error("Unexpected voyage path");
      const [, width, height, color, completed, path] = wave;
      const stroke = completed === "true" ? 'stroke-width="2" style="clip-path:inset(0 0% 0 0)"' : 'stroke-opacity=".22"';
      markup = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width + ' ' + height + '"><path fill="none" stroke="' + color + '" ' + stroke + ' d="' + path + '"/></svg>';
    }
    if (markup && !blur && !placeholder && !color) {
      const svg = new DOMParser().parseFromString(markup, "image/svg+xml").documentElement;
      svg.setAttribute("width", "100%");
      svg.setAttribute("height", "100%");
      svg.setAttribute("aria-hidden", "true");
      svg.classList.add("nsh-fill");
      (el._vector || el._img).replaceWith(svg);
      el._vector = svg;
      return;
    }
    if (el._vector) {
      el._vector.replaceWith(el._img);
      el._vector = null;
    }
    const img = el._img;
    img.toggleAttribute('data-dark-wordmark', uri === 'asset:/@arkive-nsh/wordmark-dark.svg');
    el._fit = mode;`],
  ['  mouseDown(e) {', `  catalogButton(target) {
    return target.closest('[data-testid="catalog-submit"], [data-testid="catalog-categories"] [role="button"], [data-testid="settings-dialog"] [role="button"]');
  }

$&
    if (e.button === 0 && this.catalogButton(e.target)) return;`],
  ['if (restore?.isConnected && !this.topModal()) restore.focus({ preventScroll: true });', `const parentModal = this.topModal();
    if (restore?.isConnected && (!parentModal || parentModal.contains(restore))) restore.focus({ preventScroll: true });`],
  ['el.focus({ focusVisible: true, preventScroll: true });', `if (el.dataset.testid === 'local-data-cancel') el.focus({ preventScroll: true });
      else el.focus({ focusVisible: true, preventScroll: true });`],
  ['root.addEventListener("pointerdown", (e) => this.pointerDown(e));', `$&
    root.addEventListener("pointerup", event => {
      if (event.pointerType === "touch") {
        event.target.closest('[data-testid="local-data-clear-all"]')?.focus({ preventScroll: true });
      }
    }, true);
    root.addEventListener("keydown", event => {
      if (event.key !== "Tab") return;
      const sheet = root.querySelector('[data-testid="mobile-sheet"]');
      if (!sheet) return;
      const items = [...sheet.querySelectorAll('a[href], [role="button"]:not([aria-disabled="true"])')];
      if (!items.length) return;
      const index = items.indexOf(document.activeElement);
      const next = event.shiftKey ? (index <= 0 ? items.length - 1 : index - 1) : (index + 1) % items.length;
      event.preventDefault();
      event.stopImmediatePropagation();
      items[next].focus();
    }, true);
    root.addEventListener("touchend", (event) => {
      if (event.cancelable && !this.catalogButton(event.target) && event.target.closest(".nsh-press[role=button]") &&
          !event.target.closest("input, textarea, a, button")) event.preventDefault();
    }, { passive: false, capture: true });`],
  ['-webkit-font-smoothing: antialiased;', '-webkit-font-smoothing: auto;'],
  ['el._frame = [x, y, w, h];', `el._frame = el.dataset.testid === "nav-indicator"
      ? [Math.round(x), y, Math.round(w), h] : [x, y, w, h];`],
  ['function setTextColor(el, color) {', `$&
  if (color && el.dataset.testid === "catalog-nav-label") {
    const labelColor = "oklab(from " + color + " l a b / round(alpha, .1))";
    if (CSS.supports("color", labelColor)) color = labelColor;
  }`],
  ['s.left = `${f[0]}px`;', `const navigation = el.dataset.testid === "catalog-navigation";
    const left = navigation ? Math.round(f[0] * 64) : Math.ceil(f[0] * 64 - 0.5);
    s.left = left / 64 + "px";`],
  ['s.top = `${f[1]}px`;\n    s.width = `${f[2]}px`;',
    's.top = `${f[1]}px`;\n    s.width = `${Math.round(f[2] * 64) / 64}px`;'],
  ['field.style.width = `${w}px`;', 'field.style.width = `${Math.round(w * 64) / 64}px`;'],
  ['.nsh-root * { box-sizing: border-box; }', `$&
.nsh-run, .nsh-root input, .nsh-root textarea { font-size-adjust: 0.54 !important; }
[data-testid="catalog-search-control"] input.nsh-field { height: auto !important; }
[data-testid="catalog-empty"] .nsh-run {
  left: 0 !important;
  width: 100% !important;
  text-align: center;
}
[data-testid="voyage-ship"] { translate: -50% -100%; }
[data-testid="catalog-categories"] [role="button"], [data-testid="catalog-submit"] {
  border-radius: 999rem !important;
}
[data-testid="catalog-submit"] {
  background: linear-gradient(120deg, #ffc061, #f5a524 50%, #ec7a1c) !important;
}
@media (hover: hover) and (pointer: fine) {
  [data-testid="catalog-cover"]::after {
    content: "";
    position: absolute;
    inset: -150%;
    pointer-events: none;
    background: linear-gradient(150deg, #ffffff2b, #ffffff06 75%);
    backdrop-filter: brightness(1.06) contrast(.98);
    mask-image: linear-gradient(to top right, transparent 49%, #000 51%);
    opacity: 0;
  }
  [data-testid="catalog-grid"] > :hover [data-testid="catalog-cover"]::after {
    transform: translate(0, 0);
    opacity: 1;
  }
}
@media (prefers-reduced-motion: no-preference) {
  [data-testid="catalog-cover"]::after {
    transform: translate(28%, -28%);
    transition: opacity .2s, transform .75s cubic-bezier(.22, 1, .36, 1);
  }
  [data-testid="catalog-submit"] {
    transition: transform .35s cubic-bezier(.34, 1.56, .64, 1), box-shadow .35s !important;
  }
  [data-testid="arkive-mobile-header"] [data-testid="catalog-utility"] {
    transition: background-color .2s, transform .4s !important;
  }
  [data-testid="mobile-sheet"] {
    animation: catalog-sheet-in .4s cubic-bezier(.34, 1.56, .64, 1);
  }
}
[data-testid="mobile-sheet"] { transform-origin: top right; }
@keyframes catalog-sheet-in {
  from { opacity: 0; transform: translateY(-8.5px) scale(.9); }
}
[data-testid="catalog-topbar"] { backdrop-filter: blur(24px); }
[data-testid="catalog-bookmark"] svg { --bookmark-ink: color-mix(in srgb, #202020 30%, #646464); }
[data-testid="catalog-bookmark"] svg[stroke="#b4b4b4"] { --bookmark-ink: color-mix(in srgb, #eee 30%, #b4b4b4); }
[data-testid="catalog-grid"] > :has(:focus-visible) [data-testid="catalog-bookmark"] svg { stroke: var(--bookmark-ink); }
@media (hover: hover) and (pointer: fine) {
  [data-testid="catalog-grid"] > :hover [data-testid="catalog-bookmark"] svg { stroke: var(--bookmark-ink); }
}
:is([data-testid="settings-dialog"], [data-testid="local-data-confirm"]) {
  top: 50% !important;
  left: 50% !important;
  translate: -50% -50%;
  box-shadow: 0 10px 15px -3px rgb(0 0 0 / 10%), 0 4px 6px -4px rgb(0 0 0 / 10%);
}
[data-testid="settings-dialog"] {
  --settings-ring: #0d74ce;
  color: #202020;
  border-color: #d9d9d9;
  scrollbar-color: color-mix(in srgb, #646464 42%, transparent) transparent;
}
.nsh-root:has(img[data-dark-wordmark]) [data-testid="settings-dialog"] {
  --settings-ring: #70b8ff;
  color: #eee;
  border-color: #3a3a3a;
  scrollbar-color: color-mix(in srgb, #b4b4b4 42%, transparent) transparent;
}
:is([data-testid^="settings-general-theme-"], [data-testid="settings-language"], [data-testid="settings-local-toggle"]):focus-visible {
  outline: none !important;
}
:is([data-testid="settings-language"][aria-pressed="false"], [data-testid="settings-local-toggle"]):focus-visible {
  box-shadow: 0 0 0 2px var(--settings-ring);
}
@media (prefers-reduced-motion: no-preference) {
  [data-testid="settings-dialog"] { transition: color .18s, border-color .18s, scrollbar-color .18s; }
  [data-testid="settings-title"] .nsh-run { transition: color .18s; }
}
[data-testid="local-data-confirm"] {
  --dialog-ring: #0d74ce;
  --dialog-hover: #e8e8e8;
  --dialog-base: #fcfcfc;
  --dialog-danger: #ce2c31;
  background: linear-gradient(155deg, color-mix(in srgb, #ffd8a0 13%, var(--dialog-base)), var(--dialog-base) 44%) !important;
}
.nsh-root:has(img[data-dark-wordmark]) [data-testid="local-data-confirm"] {
  --dialog-ring: #70b8ff;
  --dialog-hover: #2a2a2a;
  --dialog-base: #111;
  --dialog-danger: #e5484d;
}
[data-testid="local-data-confirm"] [role="button"] { outline: none; }
[data-testid="local-data-cancel"] {
  box-shadow: 0 0 0 0 transparent, 0 1px 2px rgb(0 0 0 / 5%);
}
[data-testid="local-data-cancel"]:focus-visible > .nsh-border {
  border-color: var(--dialog-ring) !important;
}
[data-testid="local-data-cancel"]:focus-visible {
  box-shadow: 0 0 0 3px color-mix(in oklab, var(--dialog-ring) 50%, transparent), 0 1px 2px rgb(0 0 0 / 5%);
}
[data-testid="local-data-delete"] {
  box-shadow: 0 10px 20px -10px color-mix(in srgb, var(--dialog-danger) 80%, transparent) !important;
}
@media (hover: hover) {
  [data-testid="local-data-cancel"]:hover { background-color: var(--dialog-hover) !important; }
  [data-testid="local-data-delete"]:hover {
    background-color: color-mix(in oklab, var(--dialog-danger) 90%, transparent) !important;
  }
}
@media (prefers-reduced-motion: no-preference) {
  [data-testid="local-data-confirm"] [role="button"], [data-testid="local-data-cancel"] > .nsh-border {
    transition-property: background-color, border-color, box-shadow;
    transition-duration: .18s;
    transition-timing-function: cubic-bezier(.16, 1, .3, 1);
  }
}
[data-testid="local-data-badge"] svg { stroke: var(--dialog-danger); }
[data-testid="local-data-ring"] { animation-timing-function: linear !important; }
[data-testid="local-data-chip"] .nsh-run {
  text-decoration-thickness: 2px;
  text-decoration-color: color-mix(in srgb, var(--dialog-danger) 60%, transparent);
}
[data-testid="account-dialog"] {
  top: 50% !important;
  left: 50% !important;
  translate: -50% -50%;
  --dialog-base: #fcfcfc;
  --dialog-ring: #0d74ce;
  --dialog-muted: #646464;
  --dialog-foreground: #202020;
  background: linear-gradient(155deg, color-mix(in srgb, #ffd8a0 13%, var(--dialog-base)), var(--dialog-base) 44%) !important;
  box-shadow: 0 10px 15px -3px rgb(0 0 0 / 10%), 0 4px 6px -4px rgb(0 0 0 / 10%);
}
[data-testid="account-dialog"]:has(img[data-dark-wordmark]) {
  --dialog-base: #111;
  --dialog-ring: #70b8ff;
  --dialog-muted: #b4b4b4;
  --dialog-foreground: #eee;
}
:is([data-testid="account-close"], [data-testid="account-reveal"], [data-testid="settings-close"]) svg {
  stroke: currentColor;
  color: var(--dialog-muted, #646464);
}
.nsh-root:has(img[data-dark-wordmark]) [data-testid="settings-close"] { --dialog-muted: #b4b4b4; --dialog-foreground: #eee; }
@media (hover: hover) {
  :is([data-testid="account-close"], [data-testid="account-reveal"], [data-testid="settings-close"]):hover svg {
    color: var(--dialog-foreground, #202020);
  }
}
@media (prefers-reduced-motion: no-preference) {
  :is([data-testid="account-close"], [data-testid="account-reveal"], [data-testid="settings-close"]) svg {
    transition: color .18s cubic-bezier(.16, 1, .3, 1);
  }
}
:is([data-testid="account-field-icon"], [data-testid="account-password"] [role="button"]) {
  top: 50% !important;
  translate: 0 -50%;
}
:is([data-testid="account-password"], [data-testid="account-email"]) {
  --field-rem: 17px;
}
:is([data-testid="account-password"], [data-testid="account-email"]) :is(.nsh-v:has(> input), input.nsh-field) {
  inset: 0 !important;
  width: 100% !important;
  height: 100% !important;
}
:is([data-testid="account-password"], [data-testid="account-email"]) input.nsh-field {
  border: 1px solid transparent;
  border-radius: calc(.5 * var(--field-rem));
  box-shadow: 0 0 0 0 transparent, 0 1px 2px rgb(0 0 0 / 5%);
  padding: calc(.25 * var(--field-rem)) calc(.75 * var(--field-rem)) calc(.25 * var(--field-rem)) calc(2.5 * var(--field-rem));
  line-height: calc(1.25 * var(--field-rem));
}
@media (prefers-reduced-motion: no-preference) {
  :is([data-testid="account-password"], [data-testid="account-email"]) input.nsh-field {
    transition: box-shadow .18s cubic-bezier(.16, 1, .3, 1);
  }
}
:is([data-testid="account-password"], [data-testid="account-email"]) input.nsh-field:focus-visible {
  border-color: var(--dialog-ring);
  box-shadow: 0 0 0 3px color-mix(in oklab, var(--dialog-ring) 20%, transparent), 0 1px 2px rgb(0 0 0 / 5%);
}
[data-testid="catalog-utility"] { --dialog-ring: #0d74ce; }
.nsh-root:has(img[data-dark-wordmark]) [data-testid="catalog-utility"] { --dialog-ring: #70b8ff; }
:is([data-testid="account-reveal"], [data-testid="catalog-topbar"] [data-testid="catalog-utility"]):focus-visible {
  box-shadow: 0 0 0 3px color-mix(in oklab, var(--dialog-ring) 50%, transparent) !important;
}
:is([data-testid="mobile-brand-link"], [data-testid="arkive-mobile-header"] [data-testid="catalog-utility"],
    [data-testid="mobile-sheet"] :is(a, [role="button"])):focus-visible {
  color-scheme: light;
  outline: auto 1px -webkit-focus-ring-color;
}
[data-testid="mobile-brand-link"]:focus-visible { outline-offset: 1px; }
[data-testid="account-password"] input.nsh-field { padding-right: calc(2.75 * var(--field-rem)); }
@media (width < 768px) {
  :is([data-testid="account-password"], [data-testid="account-email"]) input.nsh-field { line-height: calc(1.5 * var(--field-rem)); }
}
[data-testid="account-submit"] {
  background: linear-gradient(110deg, #ffd08a, #ffb398 60%, #ffa7be) !important;
  box-shadow: 0 6px 16px -10px #c35932;
}
:is([data-testid="footer-home"], [data-testid="brand-wordmark"]) {
  background: linear-gradient(90deg, #17181c, #4d3b17 48%, #8f6511 80%, #b57e0d);
  mask: url(data:image/svg+xml;base64,${wordmark}) center / contain no-repeat;
}
:is([data-testid="footer-home"], [data-testid="brand-wordmark"]) img { visibility: hidden; }
:is([data-testid="footer-home"], [data-testid="brand-wordmark"]):has(img[data-dark-wordmark]) { background: white; }
[data-testid="footer-metadata"] {
  --arkive-rem: 17px;
  display: flex;
  flex-wrap: wrap;
  gap: calc(0.25 * var(--arkive-rem)) calc(0.75 * var(--arkive-rem));
  font: 400 calc(0.75 * var(--arkive-rem))/1.333333333 'Noto Sans SC Thin';
  font-size-adjust: 0.54;
}
[data-testid="footer-metadata"] > * {
  position: static !important;
  width: auto !important;
  height: auto !important;
  white-space: normal;
}
html:lang(zh-TW) [data-testid="footer-metadata"] { font-family: 'Noto Sans TC Thin'; }
[data-testid="footer-metadata"] .nsh-run {
  display: contents;
  white-space: normal !important;
  font: inherit !important;
}
@media (min-width: 768px) {
  [data-testid="footer-metadata"] { justify-content: flex-end; text-align: right; }
}`],
  ['numericSpan.style.font = font;', '$&\n  numericSpan.style.fontSizeAdjust = "0.54";'],
  ['this.measure.font = this.str(fp, fl);\n          return this.measure.measureText(this.str(tp, tl)).width;',
    `const font = this.str(fp, fl), text = this.str(tp, tl);
          const width = measureNumericText(font, "normal", text);
          if (width != null) return width;
          this.measure.font = font;
          return this.measure.measureText(text).width;`],
])
adapt('crates/nsh-platform-web/src/text.rs', [
  ['fn line(&self) -> (f32, f32) {', 'pub(crate) fn line(&self) -> (f32, f32) {'],
  ['Size::new(Points(width.ceil()), Points(height.ceil()))', 'Size::new(Points(width), Points(height))'],
])
adapt('crates/nsh-platform-web/src/encode.rs', [
  ['if !s.transform.is_identity() {', `$&
        if !s.overflow_hidden {
            css.push_str("--nsh-cover-overflow:visible;");
        }`],
  ['let r = (n * 1000.0).round() / 1000.0;', 'let r = n;'],
  ['let layout = layout.downcast::<WebLayout>();', `$&
            let browser_ellipsis = text.max_lines == 1
                && text.ellipsize == Default::default()
                && text.spans.len() == 1
                && text.links.is_empty()
                && text.copy_texts.is_empty()
                && !text.text.contains(['\\n', '\\r'])
                && layout.is_some_and(|value| value.runs.len() == 1
                    && value.runs[0].x == 0.0 && value.runs[0].text.ends_with('…'));`],
  ['out.class(*id, Part::Text(i), &css)', `let css = if browser_ellipsis {
                            format!("{css}width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;")
                        } else { css };
                        $&`],
  ['push_str(&mut out.s, &run.text);', 'push_str(&mut out.s, if browser_ellipsis { &text.text } else { &run.text });'],
  ['s.ascent + s.descent\n                        );', 's.line().0\n                        );'],
  ['let _ = write!(out.s, "[{},{},", run.x, run.y);',
    `let leading = layout.styles[run.style as usize].line().1;
                let _ = write!(out.s, "[{},{},", run.x, run.y - leading);`],
])
for (const name of ['src', 'locales', 'icons', '../apps', '../packages']) {
  if (!existsSync(join(app, name))) symlinkSync(join(root, name), join(app, name), process.platform === 'win32' ? 'junction' : 'dir')
}
for (const name of ['build.rs', 'nsh.json', 'nsh.lock', 'rust-toolchain.toml', 'Cargo.lock']) {
  copyFileSync(join(root, name), join(app, name))
}
const local = manifest.replace(/^(nsh-(?:base|core)) = \{ git = .+ \}$/gm,
  `$1 = { path = "../${revision}/crates/$1" }`)
assert.equal(local.match(/path = /g)?.length, 2)
writeFileSync(join(app, 'Cargo.toml'), local)
const memory = await bundle({
  configFile: false,
  publicDir: false,
  resolve: { alias: { '@gamemap/state-memory': join(root, 'storage-core.ts') } },
  build: {
    outDir: app,
    emptyOutDir: false,
    lib: { entry: join(root, 'catalog-memory.ts'), formats: ['es'], fileName: () => 'catalog-memory.js' },
  },
})
for (const chunk of [memory].flat().flatMap(result => result.output)) {
  if (chunk.type !== 'chunk') continue
  assert.ok(!Object.keys(chunk.modules).some(path => /\/node_modules\/react(?:-dom)?\//.test(path)),
    'The NSH storage adapter must not include React')
}
execFileSync('nsh', ['package', '--target', 'web', '--out', join(root, '.nsh/out')], { cwd: app, stdio: 'inherit' })
