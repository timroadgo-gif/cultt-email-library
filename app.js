/* THE CULTT — библиотека писем. Без зависимостей. Данные: data/library.json (генерируется npm run build). */
"use strict";

const BUILD = "20261217082733";
const app = document.getElementById("app");
const state = { data: null, playground: [], q: "", cat: "all", audit: "all", usage: "active", libScroll: 0, fromLibrary: false, section: null };
/* Состояние каталога (категория, статус, поиск, прокрутка) переживает переход в письмо и обратно, в т.ч. перезагрузку */
try { Object.assign(state, JSON.parse(sessionStorage.getItem("library-state") || "{}")); } catch { /* нет доступа — не страшно */ }
const saveLibraryState = () => {
  try { sessionStorage.setItem("library-state", JSON.stringify({ q: state.q, cat: state.cat, audit: state.audit, usage: state.usage, libScroll: state.libScroll })); } catch { /* ignore */ }
};

/* ---------- helpers ---------- */
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "html") el.innerHTML = v; // только для статичных строк без данных
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const kb = (bytes) => (bytes / 1024).toFixed(1) + " КБ";
const plural = (n, one, few, many) => {
  const m10 = n % 10, m100 = n % 100;
  return n + " " + (m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many);
};
const emailUrl = (id, file) => "emails/" + encodeURIComponent(id) + "/" + file + "?v=" + BUILD;
const cache = new Map();
async function fetchText(url) {
  if (!cache.has(url)) cache.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(r.status + " " + url); return r.text(); }));
  return cache.get(url);
}
function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("show"), 2200);
}
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = h("textarea", { style: "position:fixed;opacity:0" }, text);
    document.body.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
}
const statusBadge = (s) => h("span", { class: "badge " + (s === "production" ? "ok" : s === "draft" ? "accent" : "") }, { production: "production", draft: "черновик", legacy: "не используется" }[s] || s);
const AUDIT = {
  new: ["Новое", "new"],
  updated: ["Обновлено", "upd"],
  unchanged: ["Без изменений", ""],
  blocked: ["Заблокировано", "error"],
};
const auditStatus = (e) => (e.audit && e.audit.status) || "unchanged";
const auditBadge = (e) => {
  const [label, cls] = AUDIT[auditStatus(e)] || [auditStatus(e), ""];
  return h("span", { class: "badge " + cls, title: "Аудит по макетам Figma" + (e.audit && e.audit.frame ? ": «" + e.audit.frame + "»" : "") }, label);
};
/* Иконки интерфейса (статичные строки, без данных) */
const ARROW_LEFT = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const COPY_ICON = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" stroke="currentColor" stroke-width="1.4"/><path d="M10.5 3.5v-.25A1.25 1.25 0 0 0 9.25 2h-5A1.25 1.25 0 0 0 3 3.25v5c0 .69.56 1.25 1.25 1.25h.25" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
/* ISO 8601 «2026-12-10» → «10 декабря 2026» (без Date — не зависит от часового пояса) */
const formatDate = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  return m ? Number(m[3]) + " " + MONTHS[Number(m[2]) - 1] + " " + m[1] : "";
};
/* Статус: «Новое», «Обновлено 10 декабря 2026» (дата — только из meta.updatedAt; нет даты — просто «Обновлено»), «Без изменений» */
const auditText = (e) => {
  const st = auditStatus(e);
  const label = (AUDIT[st] || [st])[0];
  return st === "updated" && e.updatedAt ? label + " " + formatDate(e.updatedAt) : label;
};
const auditLabel = (e) => {
  const label = h("span", { class: "status status-" + auditStatus(e) }, e.updatedAt && auditStatus(e) === "updated" ? h("time", { datetime: e.updatedAt }, auditText(e)) : auditText(e));
  // meta.status = legacy — письмо оставлено в библиотеке, но не используется
  return e.status === "legacy" ? [label, h("span", { class: "dot", "aria-hidden": "true" }, "·"), h("span", { class: "legacy" }, "Не используется")] : label;
};
/* Постоянная прямая ссылка на письмо: /emails/<id>/ (страница-переход на карточку, работает при обновлении и пересылке) */
const directUrl = (id) => new URL("emails/" + encodeURIComponent(id) + "/", location.href.split("#")[0]).href;
function checkBadge(e) {
  const err = e.checks.errors.length, own = e.checks.own, inh = e.checks.inherited;
  if (err) return h("span", { class: "badge error", title: "Ошибки проверки" }, "✕ " + plural(err, "ошибка", "ошибки", "ошибок"));
  if (own) return h("span", { class: "badge warn", title: "Собственные предупреждения письма (ещё " + inh + " унаследованы от общего каркаса)" }, "! " + own + " своих");
  return h("span", { class: "badge ok", title: inh ? inh + " предупреждений унаследованы от общего каркаса (Template/Header/Footer)" : "" }, inh ? "✓ только каркас" : "✓ чисто");
}

/* Изолированный iframe: без allow-scripts письмо не может выполнять код; allow-same-origin нужен только
   чтобы библиотека измерила высоту документа. Стили библиотеки в iframe не попадают. */
function emailFrame(src, { onHeight, title }) {
  const f = h("iframe", {
    src,
    title: title || "Превью письма",
    sandbox: "allow-same-origin allow-popups allow-popups-to-escape-sandbox",
    referrerpolicy: "no-referrer",
  });
  const measure = () => {
    try {
      const d = f.contentDocument;
      if (!d || !d.documentElement) return;
      // только превью: отключаем автоувеличение текста мобильных браузеров в iframe (HTML письма не меняется)
      d.documentElement.style.webkitTextSizeAdjust = "100%";
      d.documentElement.style.textSizeAdjust = "100%";
      d.documentElement.style.overflowY = "hidden"; // высота iframe подгоняется под письмо — вертикальная прокрутка не нужна
      const el = d.documentElement;
      // при горизонтальном переполнении появится полоса прокрутки — добавляем её высоту, чтобы не было вертикальной
      const hScroll = el.scrollWidth > el.clientWidth ? 16 : 0;
      onHeight(Math.max(el.scrollHeight, d.body ? d.body.scrollHeight : 0) + hScroll);
    } catch { /* cross-origin — оставляем фиксированную высоту */ }
  };
  f.addEventListener("load", () => { measure(); setTimeout(measure, 400); setTimeout(measure, 1500); });
  return f;
}

/* ---------- routing ---------- */
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, "");
  const [path, query] = raw.split("?");
  const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
  return { parts, params: new URLSearchParams(query || "") };
}
function setParams(id, params) {
  const q = params.toString();
  history.replaceState(null, "", "#/email/" + encodeURIComponent(id) + (q ? "?" + q : ""));
}
function route() {
  if (!state.data) return;
  // #/playground — пункт «Пример дизайна»: открывает письмо песочницы по его постоянному адресу #/email/<id>
  if (parseHash().parts[0] === "playground" && state.playground.length) {
    history.replaceState(null, "", "#/email/" + encodeURIComponent(state.playground[0].id));
  }
  const { parts, params } = parseHash();
  const section = parts[0] || "emails";
  document.querySelectorAll("[data-nav]").forEach((a) => {
    const current = section === "email" && parts[1] ? findEmail(parts[1]) : null;
    const active = a.dataset.nav === section || (current && a.dataset.nav === (current.experimental ? "playground" : "emails"));
    if (active) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  if (state.section === "emails") { state.libScroll = window.scrollY; saveLibraryState(); }
  state.fromLibrary = state.section === "emails" && section === "email";
  state.section = section === "email" && parts[1] ? "email" : ["tokens", "components", "variables", "checks", "downloads"].includes(section) ? section : "emails";
  app.replaceChildren();
  window.scrollTo(0, 0);
  if (section === "email" && parts[1]) return renderEmail(parts[1], params);
  if (section === "tokens") return renderTokens();
  if (section === "components") return renderComponents();
  if (section === "variables") return renderVariables();
  if (section === "checks") return renderChecks();
  if (section === "downloads") return renderDownloads();
  return renderLibrary();
}

/* ---------- Письма: список ---------- */
function matches(e, q) {
  if (!q) return true;
  const hay = [e.name, e.id, e.subject, e.subjectPreview, e.description, e.categoryLabel, e.group, e.file, ...(e.variables || [])].join(" ").toLowerCase();
  return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
}
function renderLibrary() {
  const { data } = state;
  const groups = h("div", { class: "groups" });
  const count = h("p", { class: "result-count" });
  const buttons = [];

  // Письма с meta.status = legacy вынесены в отдельный блок «Не используется»: в категориях и статусах их нет
  const isLegacy = (e) => e.status === "legacy";
  const active = data.emails.filter((e) => !isLegacy(e));
  const legacy = data.emails.filter(isLegacy);
  if (state.usage !== "legacy" || !legacy.length) state.usage = "active";
  const title = h("h1");

  const draw = () => {
    const inLegacy = state.usage === "legacy";
    const list = inLegacy
      ? legacy.filter((e) => matches(e, state.q))
      : active.filter((e) => (state.cat === "all" || e.category === state.cat) && (state.audit === "all" || auditStatus(e) === state.audit) && matches(e, state.q));
    title.textContent = inLegacy ? "Не используется" : "Письма";
    count.textContent = plural(list.length, "письмо", "письма", "писем");
    if (thumbObserver && thumbObserver.disconnect) thumbObserver.disconnect(); // старые карточки больше не нужны
    // Секции по категориям (порядок — registry/categories.ts); пустые скрыты
    let index = 0;
    const sections = data.categories.map((c) => {
      const items = list.filter((e) => e.category === c.key);
      if (!items.length) return null;
      return h("section", { class: "group", "aria-labelledby": "group-" + c.key },
        h("h2", { class: "group-title", id: "group-" + c.key }, c.label, h("span", { class: "group-count" }, items.length)),
        h("div", { class: "grid" }, items.map((e) => card(e, index++))));
    }).filter(Boolean);
    if (inLegacy && sections.length) {
      sections.unshift(h("p", { class: "legacy-note" }, "Письма оставлены в библиотеке для истории и сейчас не отправляются. Их нет в разделах «Категории» и «Статус» и в архивах «Новые письма» и «Новые и обновлённые»."));
    }
    // Поиск по активным письмам ничего не нашёл, но есть совпадения среди неиспользуемых — подсказываем
    const legacyHits = !inLegacy && state.q ? legacy.filter((e) => matches(e, state.q)).length : 0;
    const hint = legacyHits ? h("button", { type: "button", class: "link-button", onclick: () => { state.usage = "legacy"; draw(); window.scrollTo(0, 0); } }, "Ещё " + plural(legacyHits, "совпадение", "совпадения", "совпадений") + " в «Не используется»") : null;
    groups.replaceChildren(...(sections.length ? sections : [h("div", { class: "empty" }, "Ничего не найдено", hint ? h("br") : null, hint)]), ...(sections.length && hint ? [h("div", { class: "legacy-hint" }, hint)] : []));
    saveLibraryState();
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(
      b.dataset.usage ? inLegacy : !inLegacy && (b.dataset.cat ? b.dataset.cat === state.cat : b.dataset.audit === state.audit))));
  };
  const navItem = (attrs, label, n, onclick) => {
    const b = h("button", { type: "button", ...attrs, onclick: () => {
      const before = state.usage;
      onclick(); draw();
      if (state.usage !== before) window.scrollTo(0, 0); // другой блок — другой список, начинаем сверху
    } }, h("span", null, label), h("span", { class: "count" }, n));
    buttons.push(b);
    return b;
  };

  const cats = [{ key: "all", label: "Все письма", count: active.length },
    ...data.categories.map((c) => ({ ...c, count: active.filter((e) => e.category === c.key).length })).filter((c) => c.count)];
  const statuses = [["all", "Все"], ...Object.entries(AUDIT).map(([k, [label]]) => [k, label])]
    .map(([key, label]) => [key, label, key === "all" ? active.length : active.filter((e) => auditStatus(e) === key).length])
    .filter(([key, , n]) => key === "all" || n);
  if (state.cat !== "all" && !cats.some((c) => c.key === state.cat)) state.cat = "all";

  const sidebar = h("aside", { class: "sidebar" },
    h("input", {
      class: "search", type: "search", placeholder: "Поиск", value: state.q, "aria-label": "Поиск писем",
      oninput: (ev) => { state.q = ev.target.value.trim(); draw(); },
    }),
    h("nav", { class: "side-group", "aria-label": "Категории" },
      h("div", { class: "side-title" }, "Категории"),
      cats.map((c) => navItem({ "data-cat": c.key }, c.label, c.count, () => { state.usage = "active"; state.cat = c.key; }))),
    h("nav", { class: "side-group", "aria-label": "Статус" },
      h("div", { class: "side-title" }, "Статус"),
      statuses.map(([key, label, n]) => navItem({ "data-audit": key }, label, n, () => { state.usage = "active"; state.audit = key; }))),
    legacy.length ? h("nav", { class: "side-group side-group-legacy", "aria-label": "Архив" },
      h("div", { class: "side-title" }, "Архив"),
      navItem({ "data-usage": "legacy" }, "Не используется", legacy.length, () => { state.usage = "legacy"; })) : null,
  );

  document.title = "Письма — THE CULTT";
  app.append(
    h("header", { class: "page-head" }, title, count),
    h("div", { class: "library" }, sidebar, groups),
  );
  draw();
  // Возврат из письма: прежняя прокрутка (миниатюры резервируют место — позиция не «плывёт»)
  if (state.libScroll) requestAnimationFrame(() => window.scrollTo(0, state.libScroll));
}
/* Превью-документ: одна композиция для всех писем (серый фон 16:10, письмо по центру с отступом сверху,
   низ обрезан краем). Картинка — статичная миниатюра из сборки (thumbs/*.webp); если её нет — живой iframe. */
let thumbObserver = null;
const lazyThumbs = () => thumbObserver || (thumbObserver = "IntersectionObserver" in window
  ? new IntersectionObserver((entries, obs) => entries.forEach((en) => {
      if (!en.isIntersecting) return;
      en.target.src = en.target.dataset.src;
      obs.unobserve(en.target);
    }), { rootMargin: "600px 0px" })
  : { observe: (img) => { img.src = img.dataset.src; } });
function docPreview(e, index) {
  const box = h("div", { class: "doc-preview", "aria-hidden": "true" });
  if (e.thumb) {
    const eager = index < 6;
    const img = h("img", {
      class: "doc", decoding: "async", fetchpriority: index < 3 ? "high" : null,
      width: e.thumb.width, height: e.thumb.height, alt: "",
      // картинки, созданные скриптом до вставки в DOM, Chromium грузит сразу даже с loading="lazy" —
      // поэтому вне первого экрана src ставит IntersectionObserver
      src: eager ? e.thumb.src : null, "data-src": eager ? null : e.thumb.src,
    });
    if (!eager) lazyThumbs().observe(img);
    box.append(img);
  } else {
    box.append(h("iframe", { class: "doc doc-live", src: emailUrl(e.id, "preview.html"), loading: "lazy", tabindex: "-1", title: "", sandbox: "allow-same-origin", scrolling: "no" }));
  }
  return box;
}
function card(e, index) {
  return h("a", { class: "card", href: "#/email/" + encodeURIComponent(e.id) },
    docPreview(e, index),
    h("div", { class: "card-body" },
      h("div", { class: "card-name" }, e.name),
      h("div", { class: "card-meta" }, e.categoryLabel, h("span", { class: "dot", "aria-hidden": "true" }, "·"), auditLabel(e))));
}

/* ---------- Письмо ---------- */
/* Публичная страница письма: заголовок, входящие, превью. Технические вкладки (HTML, текст, переменные, проверки,
   паспорт) — режим разработчика: #/email/<id>?dev=1 (в интерфейсе не показывается). */
const cleanTrigger = (t) => (t && !/^Не определён/i.test(t) ? t.replace(/\s*\([^)]*\)/g, "").replace(/\s+\./g, ".").trim() : "");
/** Письмо по id: каталог + песочница «Пример дизайна» (её нет в каталоге, но открывается по ссылке) */
function findEmail(id) {
  return state.data.emails.find((x) => x.id === id) || state.playground.find((x) => x.id === id) || null;
}
function renderEmail(id, params) {
  if (params.get("dev") === "1") return renderEmailDev(id, params);
  const e = findEmail(id);
  if (!e) {
    app.append(h("h1", null, "Письмо не найдено"), h("p", null, h("a", { href: "#/" }, "Все письма")));
    return;
  }
  document.title = e.name + " — THE CULTT";
  const trigger = cleanTrigger(e.trigger);

  // Назад: если пришли из каталога — шаг назад по истории (каталог восстановит фильтры и прокрутку)
  const back = h("a", {
    class: "back", href: "#/",
    onclick: (ev) => { if (state.fromLibrary && history.length > 1) { ev.preventDefault(); history.back(); } },
  }, h("span", { class: "back-icon", "aria-hidden": "true", html: ARROW_LEFT }), "Письма");

  // Чипы метаданных: категория (+ подгруппа), id и utm_source — копируются по клику
  const copyChip = (label, value) => h("button", {
    type: "button", class: "chip chip-copy", title: "Скопировать " + label, "aria-label": "Скопировать " + label + ": " + value,
    onclick: async () => { await copyText(value); toast(label + " скопирован"); },
  }, h("span", { class: "chip-label" }, label), h("span", { class: "chip-value" }, value), h("span", { class: "chip-icon", "aria-hidden": "true", html: COPY_ICON }));

  const base = e.basedOn ? findEmail(e.basedOn) : null;
  app.append(
    h("nav", { class: "crumbs", "aria-label": "Навигация" }, back),
    h("header", { class: "email-head" },
      h("div", { class: "eyebrow" }, e.experimental ? h("span", { class: "status status-experimental" }, "Эксперимент · не для отправки") : auditLabel(e)),
      h("h1", null, e.name),
      e.experimental
        ? h("p", { class: "lead" }, "Песочница нового визуального направления. Тексты и ссылки — как в оригинале",
            base ? [" «", h("a", { href: "#/email/" + base.id }, base.name), "»"] : null,
            "; оригинал не изменён. Письма нет в каталоге и ZIP-пакетах.")
        : h("p", { class: "lead" }, e.description, trigger ? " Когда отправляется: " + trigger.charAt(0).toLowerCase() + trigger.slice(1) : ""),
      h("div", { class: "chips", "aria-label": "Метаданные письма" },
        h("span", { class: "chip" }, e.categoryLabel),
        e.group ? h("span", { class: "chip" }, e.group) : null,
        copyChip("id", e.id),
        e.utmSource ? copyChip("utm_source", e.utmSource) : null)),
  );

  // Входящие: отправитель, тема, прехедер (без технических пояснений)
  app.append(h("div", { class: "inbox", "aria-label": "Письмо во входящих" },
    h("div", { class: "avatar", "aria-hidden": "true" }, "TC"),
    h("div", { class: "inbox-text" },
      h("div", { class: "inbox-from" }, "THE CULTT"),
      h("div", { class: "inbox-subject" }, e.subjectPreview || "(без темы)"),
      h("div", { class: "inbox-pre" }, e.preheaderIntended || e.preheaderRendered || e.inboxFallback || ""))));

  const toolbar = h("div", { class: "toolbar" });
  const stage = h("div", { class: "stage" });
  app.append(toolbar, stage);

  const draw = () => {
    const view = params.get("view") === "mobile" ? "mobile" : "desktop";
    const file = params.get("data") === "tags" ? "production.html" : "preview.html"; // мердж-теги — только по ?data=tags
    toolbar.replaceChildren(
      h("div", { class: "seg", role: "group", "aria-label": "Ширина превью" },
        [["desktop", "Десктоп"], ["mobile", "Мобильный"]].map(([v, t]) => h("button", {
          type: "button", "aria-pressed": String(view === v),
          onclick: () => { params.set("view", v); setParams(id, params); draw(); },
        }, t))),
      h("span", { class: "spacer" }),
      h("a", { class: "btn", href: emailUrl(e.id, "production.html"), download: e.id + ".html" }, "Скачать HTML"),
      h("a", { class: "btn", href: emailUrl(e.id, file), target: "_blank", rel: "noopener" }, "Открыть отдельно"),
      h("button", { class: "btn", type: "button", onclick: async () => { await copyText(directUrl(e.id)); toast("Ссылка скопирована"); } }, "Ссылка на письмо"),
    );
    const frame = h("div", { class: "frame " + view });
    frame.append(emailFrame(emailUrl(e.id, file), { title: "Превью: " + e.name, onHeight: (px) => { frame.firstChild.style.height = px + "px"; } }));
    stage.replaceChildren(frame);
    fit();
  };
  // На узком экране кадр не обрезается, а уменьшается целиком (ширина письма внутри остаётся 800 / 375 px)
  const fit = () => {
    const frame = stage.firstChild;
    if (!frame) return;
    frame.style.zoom = "";
    const cs = getComputedStyle(stage);
    const free = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const scale = Math.min(1, free / frame.offsetWidth);
    if (scale < 1) frame.style.zoom = String(Math.floor(scale * 1000) / 1000);
  };
  window.addEventListener("resize", fit);
  window.addEventListener("hashchange", () => window.removeEventListener("resize", fit), { once: true });
  draw();
}

function renderEmailDev(id, params) {
  const e = findEmail(id);
  if (!e) {
    app.append(h("h1", null, "Письмо не найдено"), h("p", null, h("a", { href: "#/" }, "← к библиотеке")));
    return;
  }
  document.title = e.name + " — письма THE CULTT";
  const update = (k, v) => { params.set(k, v); setParams(id, params); renderEmailBody(); };

  const head = h("div", { class: "email-head" },
    h("div", null,
      h("h1", null, e.name),
      h("p", { class: "lead", style: "margin:0" }, e.description),
      h("div", { class: "tags" },
        auditBadge(e),
        statusBadge(e.status),
        h("span", { class: "badge" }, e.categoryLabel + (e.group ? " · " + e.group : "")),
        h("span", { class: "badge mono" }, e.id),
        e.utmSource ? h("span", { class: "badge", title: "utm_source в ссылках шапки/футера = система отправки" }, "utm: " + e.utmSource) : null,
        h("span", { class: "badge" }, kb(e.bytes)),
        checkBadge(e),
        e.figma ? h("a", { class: "badge accent", href: e.figma, target: "_blank", rel: "noopener" }, "Figma ↗") : h("span", { class: "badge", title: "Ссылка на макет не задана (meta.figma)" }, "нет макета Figma"),
      )),
  );

  // Входящие: тема + прехедер
  const preEmpty = !e.preheaderRendered;
  const inbox = h("div", { class: "panel inbox", "aria-label": "Как письмо выглядит во входящих" },
    h("div", { class: "avatar", "aria-hidden": "true" }, "TC"),
    h("div", { style: "min-width:0" },
      h("div", { class: "inbox-from" }, "THE CULTT"),
      h("div", { class: "inbox-subject" }, e.subjectPreview || "(без темы)"),
      h("div", { class: "inbox-pre" + (preEmpty ? " fallback" : "") }, preEmpty ? e.inboxFallback : e.preheaderRendered),
      preEmpty && e.preheaderIntended
        ? h("div", { class: "inbox-note callout" },
            "Прехедер задан в шаблоне — «" + e.preheaderIntended + "», но в итоговый HTML не попадает (известная проблема каркаса). Почтовый клиент покажет начало письма, как выше.")
        : null,
      h("div", { class: "inbox-note muted" }, "Тема = <title> письма. Мердж-теги заменены примерами; в production-HTML: ", h("span", { class: "mono" }, e.subject)),
    ),
  );

  const toolbar = h("div", { class: "toolbar" });
  const tabs = h("div", { class: "tabs", role: "tablist" });
  const body = h("div");
  app.append(h("div", { class: "crumbs" }, h("a", { href: "#/" }, "← Все письма")), head, inbox, toolbar, tabs, body);

  function seg(label, current, options, onPick) {
    return h("div", { class: "seg", role: "group", "aria-label": label },
      options.map(([value, text]) => h("button", { type: "button", "aria-pressed": String(current === value), onclick: () => onPick(value) }, text)));
  }

  async function copyHtml() {
    const html = await fetchText(emailUrl(e.id, "production.html"));
    await copyText(html);
    toast("Production-HTML скопирован (" + kb(new Blob([html]).size) + ")");
  }

  function renderEmailBody() {
    const view = params.get("view") === "mobile" ? "mobile" : "desktop";
    const dataMode = params.get("data") === "tags" ? "tags" : "sample";
    const tab = params.get("tab") || "preview";
    const file = dataMode === "tags" ? "production.html" : "preview.html";

    toolbar.replaceChildren(
      seg("Ширина превью", view, [["desktop", "Десктоп"], ["mobile", "Мобильный"]], (v) => update("view", v)),
      seg("Данные", dataMode, [["sample", "Пример данных"], ["tags", "Мердж-теги"]], (v) => update("data", v)),
      h("span", { class: "spacer" }),
      h("button", { class: "btn primary", type: "button", onclick: copyHtml }, "Копировать HTML"),
      h("a", { class: "btn", href: emailUrl(e.id, "production.html"), download: e.id + ".html" }, "Скачать .html"),
      h("a", { class: "btn", href: emailUrl(e.id, file), target: "_blank", rel: "noopener" }, "Открыть отдельно ↗"),
      h("button", { class: "btn", type: "button", title: directUrl(e.id), onclick: async () => { await copyText(directUrl(e.id)); toast("Прямая ссылка скопирована"); } }, "Ссылка на письмо"),
    );

    const tabList = [["preview", "Превью"], ["audit", "Figma и паспорт"], ["html", "HTML"], ["text", "Текстовая версия"], ["vars", "Переменные"], ["checks", "Проверки"], ["notes", "Заметки"]];
    tabs.replaceChildren(...tabList.map(([key, text]) => h("button", { role: "tab", type: "button", "aria-selected": String(tab === key), onclick: () => update("tab", key) },
      text, key === "audit" && e.audit && e.audit.open && e.audit.open.length ? " · " + e.audit.open.length + " ?" : "", key === "checks" && (e.checks.errors.length || e.checks.warnings.length) ? " · " + (e.checks.errors.length + e.checks.warnings.length) : "", key === "notes" && e.notes.length ? " · " + e.notes.length : "")));

    body.replaceChildren();
    if (tab === "preview") {
      const frameBox = h("div", { class: "frame " + view });
      frameBox.append(emailFrame(emailUrl(e.id, file), { title: "Превью: " + e.name, onHeight: (px) => { frameBox.firstChild.style.height = px + "px"; } }));
      body.append(
        h("div", { class: "stage" }, frameBox),
        h("p", { class: "frame-caption" }, view === "mobile"
          ? "Ширина 375 px (iPhone). В письме нет медиазапросов: раскладка тянется по ширине; меню шапки требует ≥376 px — на 375 px переполнение 1 px, на 360 px — 16 px."
          : "Ширина окна 800 px, письмо — 600 px по центру. Рендер браузера (Chromium/Safari) ≈ Apple Mail; Gmail и Outlook могут отличаться — см. «Проверки»."),
      );
    } else if (tab === "audit") {
      const a = e.audit || { status: "unchanged" };
      body.append(h("div", { class: "cols" },
        h("div", { class: "panel pad" },
          h("h3", null, "Паспорт письма"),
          h("dl", { class: "kv" },
            h("dt", null, "id"), h("dd", { class: "mono" }, e.id),
            h("dt", null, "Категория"), h("dd", null, e.categoryLabel + (e.group ? " · " + e.group : "")),
            h("dt", null, "Триггер"), h("dd", null, e.trigger || h("span", { class: "muted" }, "не определён по доступным источникам")),
            h("dt", null, "Тема"), h("dd", null, e.subject),
            h("dt", null, "Прехедер"), h("dd", null, e.preheaderIntended || h("span", { class: "muted" }, "не задан")),
            h("dt", null, "Статус"), h("dd", null, statusBadge(e.status), " ", auditBadge(e)),
            h("dt", null, "Figma"), h("dd", null, e.figma ? h("a", { href: e.figma, target: "_blank", rel: "noopener" }, a.frame ? "«" + a.frame + "» ↗" : "доска ↗") : h("span", { class: "muted" }, "макета нет")),
            h("dt", null, "Картинки"), h("dd", null, plural((e.assets || []).length, "файл", "файла", "файлов")),
            h("dt", null, "Прямая ссылка"), h("dd", null, h("a", { href: directUrl(e.id) }, directUrl(e.id))),
            h("dt", null, "meta.json"), h("dd", null, h("a", { href: emailUrl(e.id, "meta.json"), target: "_blank", rel: "noopener" }, "открыть ↗")))),
        h("div", { class: "panel pad" },
          h("h3", null, "Изменения по макету"),
          a.changes && a.changes.length ? h("ul", null, a.changes.map((c) => h("li", null, c))) : h("p", { class: "muted" }, a.status === "unchanged" ? "Без изменений." : "—"),
          h("h3", null, "Открытые вопросы"),
          a.open && a.open.length ? h("ul", null, a.open.map((c) => h("li", null, c))) : h("p", { class: "muted" }, "Нет."),
          h("h3", null, "История"),
          e.changelog && e.changelog.length ? h("ul", null, e.changelog.map((c) => h("li", null, h("span", { class: "mono" }, c.date), " — ", c.summary))) : h("p", { class: "muted" }, "Записей нет."))));
    } else if (tab === "html") {
      const pre = h("pre", { class: "code" }, "Загрузка…");
      body.append(h("p", { class: "small muted" }, "Production-HTML с мердж-тегами — именно его копирует кнопка «Копировать HTML». Сгенерирован из ", h("span", { class: "mono" }, e.file), " (", h("span", { class: "mono" }, e.outFile), ")."), pre);
      fetchText(emailUrl(e.id, "production.html")).then((t) => { pre.textContent = t; });
    } else if (tab === "text") {
      const pre = h("pre", { class: "text" }, "Загрузка…");
      body.append(h("p", { class: "small muted" }, "Текстовая версия (react-email plainText) — для multipart-рассылки, если система отправки её поддерживает."), pre);
      fetchText(emailUrl(e.id, "plain.txt")).then((t) => { pre.textContent = t; });
    } else if (tab === "vars") {
      const vars = state.data.variables.filter((v) => e.variables.includes(v.key));
      const legacy = e.checks.warnings.filter((w) => w.code === "placeholder-legacy");
      body.append(
        vars.length
          ? h("div", { class: "panel" }, h("table", { class: "data" },
              h("thead", null, h("tr", null, h("th", null, "Тег"), h("th", null, "Значение"), h("th", null, "Пример в превью"), h("th", null, "Источник"))),
              h("tbody", null, vars.map((v) => h("tr", null,
                h("td", { class: "mono" }, "{{" + v.key + "}}"),
                h("td", null, v.description, v.unconfirmed ? h("div", { class: "small muted" }, "назначение выведено из исходников, не подтверждено") : null),
                h("td", null, v.sample), h("td", null, v.source))))))
          : h("p", { class: "muted" }, "Мердж-тегов {{…}} в письме нет."),
        legacy.length ? h("div", { class: "callout", style: "margin-top:16px" }, h("b", null, "Плейсхолдеры, которые не подставляются автоматически: "), legacy.map((w) => w.message).join("; ")) : null,
      );
    } else if (tab === "checks") {
      body.append(renderEmailChecks(e));
    } else if (tab === "notes") {
      body.append(h("div", { class: "cols" },
        h("div", { class: "panel pad" }, h("h3", null, "Известные особенности"),
          e.notes.length ? h("ul", null, e.notes.map((n) => h("li", null, n))) : h("p", { class: "muted" }, "Нет.")),
        h("div", { class: "panel pad" }, h("h3", null, "Файлы"),
          h("dl", { class: "kv" },
            h("dt", null, "Исходник"), h("dd", { class: "mono" }, e.file),
            h("dt", null, "Production-HTML"), h("dd", { class: "mono" }, e.outFile),
            h("dt", null, "Паспорт"), h("dd", null, h("a", { href: emailUrl(e.id, "meta.json"), target: "_blank", rel: "noopener" }, "emails/" + e.id + "/meta.json")),
            h("dt", null, "Снапшот"), h("dd", { class: "mono" }, "tests/snapshots/" + e.id + ".html"),
            h("dt", null, "Figma"), h("dd", null, e.figma ? h("a", { href: e.figma, target: "_blank", rel: "noopener" }, e.figma) : "не задан (meta.figma)"))),
      ));
    }
  }
  renderEmailBody();
}

function issueList(items, kind) {
  if (!items.length) return null;
  return h("ul", { class: "issues" }, items.map((i) => h("li", null,
    h("span", { class: "badge " + kind }, kind === "error" ? "ошибка" : kind === "warn" ? "предупр." : "инфо"),
    h("div", null, i.message, " ", h("code", null, i.code)))));
}
function renderEmailChecks(e) {
  const c = e.checks;
  const vis = e.visual;
  const vRows = vis ? Object.entries(vis.views).map(([vp, v]) => h("tr", null,
    h("td", null, vp === "mobile" ? "Мобильный 375" : "Десктоп 800"),
    h("td", null, v.height + " px"),
    h("td", null, v.overflowX ? h("span", { class: "badge warn" }, v.overflowX + " px") : h("span", { class: "badge ok" }, "нет")),
    h("td", null, v.compare ? (v.compare.diffPixels === 0 && v.compare.sameSize ? h("span", { class: "badge ok" }, "0 px — совпадает") : h("span", { class: "badge error" }, v.compare.diffPixels + " px")) : h("span", { class: "muted small" }, "HTML = снапшот")))) : [];
  return h("div", { class: "cols" },
    h("div", { class: "panel pad" },
      h("h3", null, "Автоматические проверки HTML"),
      h("p", { class: "small muted" }, "Ошибок: " + c.errors.length + " · предупреждений: " + c.warnings.length + " (своих " + c.own + ", от общего каркаса " + c.inherited + "). Предупреждения исходных писем зафиксированы в базовой линии (tests/warnings-baseline.json): они не блокируют, но любое новое — ошибка."),
      issueList(c.errors, "error"), issueList(c.warnings, "warn"), issueList(c.info, "info"),
      !c.errors.length && !c.warnings.length && !c.info.length ? h("p", null, "Замечаний нет.") : null,
    ),
    h("div", { class: "panel pad" },
      h("h3", null, "Регрессия и визуальная проверка"),
      h("dl", { class: "kv", style: "margin-bottom:14px" },
        h("dt", null, "HTML vs снапшот"), h("dd", null, e.snapshot === "identical" ? h("span", { class: "badge ok" }, "идентичен") : h("span", { class: "badge error" }, e.snapshot === "missing" ? "нет снапшота" : "изменён"))),
      vis ? h("table", { class: "data" },
        h("thead", null, h("tr", null, h("th", null, "Вид"), h("th", null, "Высота"), h("th", null, "Гориз. переполнение"), h("th", null, "Пиксели vs снапшот"))),
        h("tbody", null, vRows)) : h("p", { class: "muted small" }, "Визуальный прогон (npm run verify:visual) не включён в эту сборку."),
      h("div", { class: "callout info", style: "margin-top:14px" },
        "Реальные почтовые клиенты (Gmail, Apple Mail, Outlook, Яндекс Почта, Mail.ru) не проверялись. Рендер выше — Chromium. Совместимость подтверждается только тестовой отправкой или сервисом скриншотов — см. docs/verification.md."),
    ),
  );
}

/* ---------- Токены ---------- */
function renderDownloads() {
  document.title = "Скачать — THE CULTT";
  const d = state.data.downloads || [];
  app.append(
    h("header", { class: "page-head" },
      h("h1", null, "Скачать"),
      h("p", { class: "lead" }, "Архивы писем для разработки: исходники, готовый HTML, паспорта писем, картинки, словарь переменных и инструкция по интеграции.")),
    h("ul", { class: "dl-list" }, d.map((p) => h("li", { class: "dl" },
      h("div", { class: "dl-text" },
        h("div", { class: "dl-title" }, p.title),
        h("div", { class: "dl-desc" }, p.description),
        h("div", { class: "dl-meta" }, plural(p.count, "письмо", "письма", "писем") + " · " + (p.bytes / 1048576).toFixed(1).replace(".", ",") + " МБ · ZIP")),
      h("a", { class: "btn", href: p.href + "?v=" + BUILD, download: p.file }, "Скачать")))),
  );
}

function renderTokens() {
  const t = state.data.tokens;
  app.append(
    h("h1", null, "Дизайн-токены"),
    h("p", { class: "lead" }, "Значения 1:1 из исходных шаблонов (shared/tokens/index.ts). Менять токен = менять все письма, где он используется; после правки обязательны npm run verify и npm run verify:visual."),
    h("h2", null, "Цвета"),
    h("div", { class: "swatches" }, Object.entries(t.colors).map(([name, hex]) => h("div", { class: "panel swatch" },
      h("div", { class: "swatch-color", style: "background:" + hex }),
      h("div", { class: "swatch-body" }, h("b", null, name), h("div", { class: "mono muted" }, hex), h("div", { class: "mono muted small" }, "COLORS." + name))))),
    h("h2", null, "Типографика"),
    h("div", { class: "panel pad" },
      h("p", { class: "small muted", style: "margin-top:0" }, "Шрифт: " + t.font.family + ", фолбэк " + t.font.fallback + ". В исходнике @font-face объявлен только с весом 400 — жирные начертания браузер синтезирует; клиенты без поддержки веб-шрифтов (Gmail, Outlook) показывают Helvetica/Arial."),
      Object.entries(t.fontSize).map(([k, v]) => h("div", { class: "type-row" },
        h("span", { class: "mono muted" }, "FONT_SIZE[" + k + "] · " + v),
        h("span", { style: "font-size:" + v + ";font-weight:600" }, "Ваш заказ передан в доставку")))),
    h("div", { class: "cols", style: "margin-top:18px" },
      h("div", { class: "panel pad" }, h("h3", null, "Начертания"),
        Object.entries(t.fontWeight).map(([k, v]) => h("div", { class: "type-row" }, h("span", { class: "mono muted" }, k + " · " + v), h("span", { style: "font-weight:" + v }, "THE CULTT")))),
      h("div", { class: "panel pad" }, h("h3", null, "Интерлиньяж"),
        Object.entries(t.lineHeight).map(([k, v]) => h("div", { class: "type-row" }, h("span", { class: "mono muted" }, k + " · " + v), h("span", { style: "line-height:" + v + ";font-size:14px" }, "Лот вернулся к нам в офис после примерки и был заново опубликован на сайте."))))),
    h("h2", null, "Отступы"),
    h("div", { class: "panel pad" }, Object.entries(t.space).filter(([k]) => k !== "0").map(([k, v]) => h("div", { class: "space-row" },
      h("span", { class: "mono muted" }, "SPACE[" + k + "]"), h("div", { class: "space-bar", style: "width:" + v })))),
    h("h2", null, "Скругления"),
    h("div", { class: "panel pad radius-grid" }, Object.entries(t.radius).map(([k, v]) => h("figure", null,
      h("div", { class: "radius-box", style: "border-radius:" + v }), h("figcaption", { class: "mono" }, "RADIUS." + k + " · " + v)))),
    h("p", { class: "small muted" }, "В Outlook для Windows скругления не отображаются — углы будут прямыми. Это допустимая деградация."),
    h("h2", null, "Каркас"),
    h("div", { class: "panel" }, h("table", { class: "data" }, h("tbody", null,
      Object.entries(t.layout).map(([k, v]) => h("tr", null, h("td", { class: "mono" }, "LAYOUT." + k), h("td", null, typeof v === "object" ? JSON.stringify(v) : v)))))),
  );
}

/* ---------- Компоненты ---------- */
function renderComponents() {
  const byId = Object.fromEntries(state.data.emails.map((e) => [e.id, e]));
  app.append(
    h("h1", null, "Компоненты"),
    h("p", { class: "lead" }, "Общие блоки из shared/components (react-email). Описание и пропсы берутся из исходников при сборке, использование — из файлов писем."),
    h("div", { class: "cols" }, state.data.components.map((c) => h("div", { class: "panel pad" },
      h("div", { style: "display:flex;justify-content:space-between;gap:8px;align-items:baseline" },
        h("h3", { class: "mono", style: "font-size:16px" }, "<" + c.name + ">"),
        c.isNew ? h("span", { class: "badge accent" }, "новый") : h("span", { class: "badge" }, "из исходника")),
      h("p", { class: "small muted mono", style: "margin:0 0 8px" }, c.file),
      h("p", { class: "small" }, c.description || "—"),
      c.props.length ? h("table", { class: "data" }, h("tbody", null, c.props.map((p) => h("tr", null,
        h("td", { class: "mono" }, p.name + (p.optional ? "?" : "")), h("td", { class: "small" }, p.description || h("span", { class: "mono muted" }, p.type)))))) : null,
      h("p", { class: "small", style: "margin-bottom:0" },
        h("b", null, "Используется: "),
        c.usedIn.length ? c.usedIn.map((id, i) => [i ? ", " : "", h("a", { href: "#/email/" + encodeURIComponent(id) }, byId[id] ? byId[id].name : id)]) : null,
        c.usedByComponents.length ? (c.usedIn.length ? "; " : "") + "в компонентах " + c.usedByComponents.join(", ") : null,
        !c.usedIn.length && !c.usedByComponents.length ? h("span", { class: "muted" }, "пока нигде") : null),
    ))),
  );
}

/* ---------- Переменные ---------- */
function renderVariables() {
  const byId = Object.fromEntries(state.data.emails.map((e) => [e.id, e]));
  app.append(
    h("h1", null, "Динамические переменные"),
    h("p", { class: "lead" }, "Словарь мердж-тегов (shared/variables.ts). В письмах — только через v(\"key\"); неизвестный тег = ошибка проверки. Примеры — вымышленные данные для превью."),
    h("div", { class: "panel" }, h("table", { class: "data" },
      h("thead", null, h("tr", null, h("th", null, "Тег"), h("th", null, "Значение"), h("th", null, "Пример"), h("th", null, "Источник"), h("th", null, "Где используется"))),
      h("tbody", null, state.data.variables.map((v) => h("tr", null,
        h("td", { class: "mono" }, "{{" + v.key + "}}"),
        h("td", null, v.description, v.unconfirmed ? h("div", { class: "small muted" }, "не подтверждено владельцем интеграции") : null),
        h("td", null, v.sample),
        h("td", null, v.source),
        h("td", { class: "small" }, plural(v.usedIn.length, "письмо", "письма", "писем"), ": ", v.usedIn.map((id, i) => [i ? ", " : "", h("a", { href: "#/email/" + encodeURIComponent(id) }, byId[id].name)]))))))),
    h("div", { class: "callout", style: "margin-top:18px" },
      "В части исходных писем вместо переменных — значения-образцы (имя «Анна», адрес почты, «ССЫЛКА», «{ИМЯ}», чек заказа). Они помечены предупреждениями placeholder-legacy / hardcoded-email и заменяются вручную при заливке в систему рассылки."),
  );
}

/* ---------- Проверки ---------- */
function renderChecks() {
  const { data } = state;
  const totals = data.emails.reduce((a, e) => { a.err += e.checks.errors.length; a.warn += e.checks.warnings.length; a.snap += e.snapshot === "identical" ? 1 : 0; return a; }, { err: 0, warn: 0, snap: 0 });
  const codes = {};
  data.emails.forEach((e) => e.checks.warnings.forEach((w) => { codes[w.code] = codes[w.code] || new Set(); codes[w.code].add(e.id); }));
  app.append(
    h("h1", null, "Проверки"),
    h("p", { class: "lead" }, "Сводка автоматических проверок на момент сборки. Полный прогон: npm run verify (HTML, переменные, картинки по сети, снапшоты) и npm run verify:visual (скриншоты, переполнение, пиксельная регрессия)."),
    h("div", { class: "cols" },
      h("div", { class: "panel pad" }, h("h3", null, "Итог"), h("dl", { class: "kv" },
        h("dt", null, "Писем"), h("dd", null, data.emails.length),
        h("dt", null, "Ошибок"), h("dd", null, totals.err ? h("span", { class: "badge error" }, totals.err) : h("span", { class: "badge ok" }, "0")),
        h("dt", null, "Предупреждений"), h("dd", null, totals.warn + " (долги исходных писем, зафиксированы в базовой линии)"),
        h("dt", null, "HTML = снапшот"), h("dd", null, totals.snap + " из " + data.emails.length),
        h("dt", null, "Визуальный прогон"), h("dd", null, data.reports.visualAt ? new Date(data.reports.visualAt).toLocaleString("ru-RU") : "не включён"),
        h("dt", null, "Картинки по сети"), h("dd", null, data.reports.assetsChecked ? data.reports.assetsChecked + " URL проверено (" + new Date(data.reports.verificationAt).toLocaleString("ru-RU") + ")" : "—"))),
      h("div", { class: "panel pad" }, h("h3", null, "Что не проверяется автоматически"),
        h("ul", { class: "small", style: "line-height:1.6;margin:0;padding-left:18px" },
          h("li", null, "Рендер в реальных клиентах: Gmail (веб/приложения), Apple Mail, Outlook (Windows/Mac/веб), Яндекс Почта, Mail.ru — нужна тестовая отправка или сервис скриншотов."),
          h("li", null, "Тёмная тема клиентов (инверсия цветов в Gmail/Outlook)."),
          h("li", null, "Корректность подстановки мердж-тегов системой рассылки."),
          h("li", null, "Режим «картинки отключены» и скринридеры — частично (alt проверяется статически)."))),
    ),
    h("h2", null, "Предупреждения по типам"),
    h("div", { class: "panel" }, h("table", { class: "data" },
      h("thead", null, h("tr", null, h("th", null, "Код"), h("th", null, "Писем"), h("th", null, "Пример"))),
      h("tbody", null, Object.entries(codes).sort((a, b) => b[1].size - a[1].size).map(([code, ids]) => {
        const ex = data.emails.find((e) => ids.has(e.id)).checks.warnings.find((w) => w.code === code);
        return h("tr", null, h("td", { class: "mono" }, code), h("td", null, ids.size), h("td", { class: "small" }, ex.message));
      })))),
    h("h2", null, "По письмам"),
    h("div", { class: "panel" }, h("table", { class: "data" },
      h("thead", null, h("tr", null, h("th", null, "Письмо"), h("th", null, "Снапшот"), h("th", null, "Ошибки"), h("th", null, "Предупр."), h("th", null, "Моб. переполнение"), h("th", null, "Размер"))),
      h("tbody", null, data.emails.map((e) => h("tr", null,
        h("td", null, h("a", { href: "#/email/" + encodeURIComponent(e.id) + "?tab=checks" }, e.name), h("div", { class: "mono muted small" }, e.id)),
        h("td", null, e.snapshot === "identical" ? h("span", { class: "badge ok" }, "идентичен") : h("span", { class: "badge error" }, e.snapshot)),
        h("td", null, e.checks.errors.length),
        h("td", null, e.checks.warnings.length),
        h("td", null, e.visual && e.visual.views.mobile ? (e.visual.views.mobile.overflowX ? e.visual.views.mobile.overflowX + " px" : "нет") : "—"),
        h("td", null, kb(e.bytes))))))),
  );
}

/* ---------- start ---------- */
// GitHub Pages кэширует index.html ~10 минут: если на сервере уже новая сборка — один раз перезагружаемся
fetch("version.json", { cache: "no-store" }).then((r) => r.json()).then((v) => {
  if (v.build && v.build !== BUILD && sessionStorage.getItem("reloadedFor") !== v.build) {
    sessionStorage.setItem("reloadedFor", v.build);
    location.reload();
  }
}).catch(() => {});

fetch("data/library.json?v=" + BUILD, { cache: "no-cache" })
  .then((r) => r.json())
  .then((data) => {
    // Песочница «Пример дизайна» живёт отдельно от каталога: не в списке, не в фильтрах, не в счётчиках
    state.playground = data.emails.filter((e) => e.experimental);
    data.emails = data.emails.filter((e) => !e.experimental);
    data.categories = data.categories.filter((c) => !c.experimental);
    if (!state.playground.length) document.querySelector('[data-nav="playground"]')?.remove();
    state.data = data;
    document.getElementById("footer").textContent = "THE CULTT · сборка " + data.build;
    route();
  })
  .catch((err) => { app.replaceChildren(h("p", null, "Не удалось загрузить реестр: " + err.message)); });
window.addEventListener("hashchange", route);
