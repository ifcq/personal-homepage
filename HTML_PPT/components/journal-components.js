(() => {
  "use strict";

  let dialog;
  let opener;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function appendText(parent, content) {
    for (const part of Array.isArray(content) ? content : [content]) {
      if (typeof part === "string") {
        parent.append(part);
      } else if (part?.href && part.label) {
        let url;
        try { url = new URL(part.href, document.baseURI); } catch { /* Keep the label visible. */ }
        if (!url || !["https:", "http:"].includes(url.protocol)) {
          parent.append(part.label);
          continue;
        }
        const anchor = element("a", "", part.label);
        anchor.href = url.href;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        parent.append(anchor);
      }
    }
    return parent;
  }

  function person(data, { asset = path => path } = {}) {
    const node = element("span", "jc-person");
    const avatar = element("span", "jc-person-avatar");
    avatar.setAttribute("aria-hidden", "true");
    if (data.portrait) {
      const photo = element("img");
      photo.alt = "";
      photo.addEventListener("error", () => photo.remove(), { once: true });
      photo.src = asset(data.portrait);
      avatar.append(photo);
    }
    node.append(avatar, element("span", "jc-person-name", data.name));
    return node;
  }

  function appendSections(parent, sections = [], asset) {
    for (const { heading, paragraphs = [], contributors = [] } of sections) {
      const section = element("div", "jc-detail-section");
      if (heading) section.append(element("h4", "", heading));
      if (contributors.length) {
        const list = element("ul", "jc-contributors");
        for (const { people, text } of contributors) {
          const row = element("li", "jc-contributor");
          const names = element("div", "jc-contributor-people");
          for (const member of people) names.append(person(member, { asset }));
          row.append(names, appendText(element("p"), text));
          list.append(row);
        }
        section.append(list);
      }
      for (const paragraph of paragraphs) section.append(appendText(element("p"), paragraph));
      parent.append(section);
    }
  }

  function showDialog(kind, title, trigger, content) {
    if (!dialog) {
      dialog = element("dialog", "jc-dialog");
      dialog.addEventListener("click", event => {
        if (event.target === dialog) dialog.close();
      });
      dialog.addEventListener("close", () => {
        if (dialog.open) return;
        dialog.replaceChildren();
        if (opener?.isConnected) opener.focus({ preventScroll: true });
        opener = undefined;
      });
      document.body.append(dialog);
    }

    opener = trigger;
    dialog.className = "jc-dialog jc-dialog-" + kind;
    dialog.setAttribute("aria-label", title);
    const box = element("div", "jc-dialog-box");
    const close = element("button", "jc-dialog-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "关闭");
    close.autofocus = true;
    close.addEventListener("click", () => dialog.close());
    box.append(close, content);
    dialog.replaceChildren(box);
    if (!dialog.open) dialog.showModal();
    box.scrollTop = 0;
    close.focus();
  }

  function paperMeta(data) {
    const meta = element("div", "jc-paper-meta");
    if (data.year) meta.append(element("span", "", data.year));
    if (data.journal) meta.append(element("span", "jc-paper-journal", data.journal));
    if (data.impactFactor) meta.append(element("span", "jc-paper-impact", "· IF " + data.impactFactor));
    if (data.reference) meta.append(element("span", "jc-paper-ref", data.reference));
    return meta;
  }

  function paperByline(data) {
    const byline = element("div", "jc-paper-byline");
    if (data.authors) {
      const authors = element("span", "jc-paper-authors", data.authors);
      authors.title = data.authors;
      byline.append(authors);
    }
    if (data.doi) {
      appendText(byline, typeof data.doi === "string"
        ? { label: data.doi + " ↗", href: "https://doi.org/" + data.doi }
        : data.doi);
    }
    return byline;
  }

  function paperV01(data, { variant = data.variant || "card", asset } = {}) {
    if (variant === "minimal" || variant === "reference") {
      const panel = element("details", "jc-paper-reference");
      panel.setAttribute("data-component", "文献v0.1");
      const summary = element("summary");
      const top = element("span", "jc-paper-disclosure", "⌄");
      top.setAttribute("aria-hidden", "true");
      summary.append(top, paperMeta(data), element("strong", "jc-paper-title", data.title));
      if (data.titleZh) summary.append(element("div", "jc-paper-translation", data.titleZh));
      summary.append(paperByline(data));
      panel.append(summary);
      const body = element("div", "jc-paper-reference-body");
      if (data.summary) body.append(appendText(element("p"), data.summary));
      if (data.links) body.append(appendText(element("div", "jc-paper-source-links"), data.links));
      appendSections(body, data.sections, asset);
      panel.append(body);
      return panel;
    }

    const card = element("article", "jc-panel jc-paper-card");
    card.setAttribute("data-component", "文献v0.1");
    const trigger = element("button", "jc-card-action");
    trigger.type = "button";
    trigger.setAttribute("aria-label", "展开 " + data.title);
    trigger.setAttribute("aria-haspopup", "dialog");
    const icon = element("span", "jc-paper-expand", "⌄");
    icon.setAttribute("aria-hidden", "true");
    card.append(trigger, paperMeta(data), icon, element("div", "jc-paper-title", data.title));
    if (data.titleZh) card.append(element("div", "jc-paper-translation", data.titleZh));
    card.append(paperByline(data));
    trigger.addEventListener("click", () => {
      const content = element("div", "jc-paper-detail");
      content.append(paperMeta(data), element("h2", "", data.title));
      if (data.titleZh) content.append(element("p", "jc-paper-translation", data.titleZh));
      content.append(paperByline(data));
      if (data.summary) content.append(appendText(element("p"), data.summary));
      appendSections(content, data.sections, asset);
      if (data.links) content.append(appendText(element("div", "jc-paper-source-links"), data.links));
      showDialog("paper", data.title, trigger, content);
    });
    return card;
  }

  function galleryFrames(data) {
    const { images, detailImages, ...defaults } = data;
    const items = Array.isArray(images) && images.length ? images : [defaults];
    return [...items, ...(detailImages || [])].map(item => ({
      ...defaults, ...(typeof item === "string" ? { src: item } : item)
    }));
  }

  function galleryImage(frame, asset) {
    const holder = element("span", "jc-fig-picture");
    const img = element("img");
    img.draggable = false;
    img.alt = frame.alt || frame.summary || frame.number || "插图";
    img.referrerPolicy = "no-referrer";
    const backup = frame.fallback && frame.fallback !== frame.src;
    if (backup) {
      const substitute = element("img", "jc-fig-backup");
      substitute.alt = frame.fallbackAlt || "据研究结果重绘的示意图";
      substitute.draggable = false;
      substitute.src = asset(frame.fallback);
      holder.append(substitute);
      img.addEventListener("load", () => substitute.remove(), { once: true });
    }
    img.addEventListener("error", () => {
      img.remove();
      if (!backup) holder.append(element("span", "jc-fig-error", "图片未加载 · " + img.alt));
    }, { once: true });
    if (frame.src) {
      holder.append(img);
      img.src = asset(frame.src);
    }
    return holder;
  }

  function figureText(parent, label, value) {
    if (!value) return;
    const { zh, en } = typeof value === "string" ? { zh: value } : value;
    if (!zh && !en) return;
    const block = element("div", "jc-detail-section");
    block.append(element("h4", "", label));
    if (zh) block.append(appendText(element("p"), zh));
    if (en) block.append(appendText(element("p", "jc-fig-en"), en));
    parent.append(block);
  }

  function openFigure(data, trigger, { asset = path => path, papers = {} } = {}) {
    const frames = galleryFrames(data);
    const content = element("div", "jc-gallery");
    const toolbar = element("div", "jc-gallery-toolbar");
    const header = element("strong", "jc-gallery-name");
    const counter = element("span", "jc-gallery-count");
    counter.setAttribute("aria-live", "polite");
    const viewer = element("div", "jc-gallery-view");
    const details = element("div", "jc-gallery-text");
    const body = element("div", "jc-gallery-body");
    let index = 0, start = null;
    function action(label, title, handler) {
      const button = element("button", "jc-gallery-action", label);
      button.type = "button";
      button.title = title;
      button.setAttribute("aria-label", title);
      button.addEventListener("click", handler);
      return button;
    }
    function magnify(zoomed) {
      viewer.className = "jc-gallery-view" + (zoomed ? " is-zoomed" : "");
      zoom.setAttribute("aria-pressed", String(zoomed));
      zoom.textContent = zoomed ? "适应窗口" : "放大 2×";
      viewer.scrollTop = 0;
      viewer.scrollLeft = zoomed ? (viewer.scrollWidth - viewer.clientWidth) / 2 : 0;
    }
    const zoom = action("放大 2×", "切换图片缩放", () => magnify(!viewer.classList.contains("is-zoomed")));
    function show(next) {
      index = (next + frames.length) % frames.length;
      const frame = frames[index];
      magnify(false);
      header.textContent = frame.number || data.title || "图";
      counter.textContent = (index + 1) + " / " + frames.length;
      viewer.replaceChildren(galleryImage(frame, asset));
      details.replaceChildren();
      if (frame.credit) details.append(element("div", "jc-fig-credit", frame.credit));
      details.append(element("h2", "", frame.summary || frame.title || header.textContent));
      figureText(details, "图注", frame.legend);
      figureText(details, "正文要点", frame.articleText);
      if (frame.notes) {
        const notes = element("div", "jc-detail-section");
        notes.append(element("h4", "", "读图提示"));
        for (const note of [].concat(frame.notes)) notes.append(appendText(element("p"), note));
        details.append(notes);
      }
      if (frame.source) details.append(appendText(element("div", "jc-fig-source"),
        { label: "查看图源 ↗", href: frame.source }));
      for (const item of frame.references || []) {
        const paper = typeof item === "string" ? papers[item] : item;
        if (paper) details.append(paperV01(paper, { variant: "minimal", asset }));
      }
      details.scrollTop = 0;
    }
    toolbar.append(header, zoom);
    if (frames.length > 1) {
      toolbar.append(action("‹", "上一张图", () => show(index - 1)), counter,
        action("›", "下一张图", () => show(index + 1)));
      viewer.addEventListener("pointerdown", event => {
        start = null;
        if (event.button !== 0 || !event.isPrimary || viewer.classList.contains("is-zoomed")) return;
        start = { x: event.clientX, y: event.clientY, id: event.pointerId };
        viewer.setPointerCapture?.(event.pointerId);
      });
      viewer.addEventListener("pointercancel", () => { start = null; });
      viewer.addEventListener("pointerup", event => {
        if (!start || event.pointerId !== start.id) return;
        const dx = event.clientX - start.x, dy = event.clientY - start.y;
        start = null;
        if (Math.abs(dx) >= 40 && Math.abs(dx) > 1.4 * Math.abs(dy)) show(index + (dx < 0 ? 1 : -1));
      });
    }
    body.append(viewer, details);
    content.append(toolbar, body);
    show(0);
    showDialog("figure", data.title || frames[0].summary || "图组", trigger, content);
    dialog.firstElementChild.addEventListener("keydown", event => {
      if (event.altKey || event.ctrlKey || event.metaKey || frames.length < 2) return;
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      show(index + (event.key === "ArrowLeft" ? -1 : 1));
    });
  }

  function figV01(data, options = {}) {
    const frames = galleryFrames(data);
    const first = frames[0];
    const card = element("button", "jc-fig");
    card.type = "button";
    card.setAttribute("data-component", "figv0.1");
    card.setAttribute("aria-haspopup", "dialog");
    card.setAttribute("aria-label", "放大查看 " + [first.number, first.summary, frames.length + " 张图"].filter(Boolean).join(" · "));
    const caption = element("span", "jc-fig-caption");
    caption.append(element("strong", "", first.number || "Fig."),
      element("span", "", first.summary || first.alt || ""),
      element("span", "jc-fig-total", frames.length > 1 ? frames.length + " 张  ↗" : "↗"));
    card.append(galleryImage(first, options.asset || (path => path)), caption);
    card.addEventListener("click", () => openFigure(data, card, options));
    return card;
  }

  window.JournalComponents = Object.freeze({
    figV01, figure: figV01, openFigure,
    paperV01,
    person,
    paper: paperV01,
    dialogIsOpen: () => Boolean(dialog?.open),
    closeDialog: () => { if (dialog?.open) dialog.close(); },
  });
})();
