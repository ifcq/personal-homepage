(() => {
  "use strict";

  const activeKeyboardHandlers = new WeakMap();

  function element(tag, className, content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content) node.textContent = content;
    return node;
  }

  function button(className, text, action) {
    const node = element("button", className, text);
    node.type = "button";
    node.setAttribute("data-lhb-action", "");
    node.addEventListener("click", action);
    return node;
  }

  function render(host, figure, asset) {
    const overview = element("div", "lf-overview");
    const overviewPaper = element("figure", "lf-paper");
    const map = element("div", "lf-map");
    const full = element("img");
    full.src = asset(figure.image);
    full.alt = figure.label + " 全部面板";
    map.style.setProperty("--figure-ratio", figure.width / figure.height);
    const panelIndexes = new Map(figure.panels.map((panel, index) => [panel.key, index]));
    map.append(full);
    for (const [index, panel] of figure.panels.entries()) {
      const hit = button("lf-hit", "", event => open(index, event.currentTarget));
      hit.setAttribute("aria-label", panelLabel(panel) + " " + panel.title);
      hit.title = panelLabel(panel) + " · " + panel.title;
      const [left, top, width, height] = panel.position;
      Object.assign(hit.style, { left: left + "%", top: top + "%", width: width + "%", height: height + "%" });
      map.append(hit);
    }
    overviewPaper.append(map);

    const contents = element("aside", "lf-contents");
    const contentsHeading = element("div", "lf-contents-heading");
    contentsHeading.append(
      element("div", "lf-figure-name", figure.label),
      element("p", "lf-instruction", "点击原图或字母，放大对应面板")
    );
    contents.append(contentsHeading);
    for (const group of figure.groups) {
      const row = element("div", "lf-group");
      const description = element("div");
      description.append(
        element("h3", "", group.title),
        element("p", "", group.summary)
      );
      const keys = element("div", "lf-group-keys");
      for (const key of group.keys) {
        const index = panelIndexes.get(key);
        const panelButton = button("lf-key", key, event => open(index, event.currentTarget));
        panelButton.setAttribute("aria-label", panelLabel(figure.panels[index]) + " " + figure.panels[index].title);
        keys.append(panelButton);
      }
      row.append(description, keys);
      contents.append(row);
    }
    overview.append(overviewPaper, contents);

    const detail = element("div", "lf-detail");
    detail.hidden = true;
    detail.setAttribute("data-prevent-swipe", "");
    const detailBar = element("div", "lf-detail-bar");
    const back = button("lf-back", "↖ 返回总图", () => showOverview(true));
    const tabs = element("div", "lf-tabs");
    tabs.setAttribute("role", "group");
    tabs.setAttribute("aria-label", "切换面板");
    const tabButtons = figure.panels.map((panel, index) => {
      const tab = button("lf-key", panel.key, () => open(index));
      tab.setAttribute("aria-label", panelLabel(panel) + " " + panel.title);
      tab.setAttribute("aria-pressed", "false");
      tabs.append(tab);
      return tab;
    });
    const navigation = element("div", "lf-panel-nav");
    const prev = button("lf-step", "←", () => open(current - 1));
    const next = button("lf-step", "→", () => open(current + 1));
    prev.setAttribute("aria-label", "上一个面板");
    next.setAttribute("aria-label", "下一个面板");
    navigation.append(prev, next);
    detailBar.append(back, tabs, navigation);

    const detailGrid = element("div", "lf-detail-grid");
    const paper = element("figure", "lf-detail-paper");
    const view = element("div", "lf-image-view");
    const crop = element("img");
    crop.draggable = false;
    const imageBar = element("figcaption", "lf-image-bar");
    const imageLabel = element("span");
    const zoom = button("lf-zoom", "＋ 放大 2×", () => setZoom(!zoomed));
    zoom.setAttribute("aria-pressed", "false");
    view.append(crop);
    imageBar.append(imageLabel, zoom);
    paper.append(view, imageBar);

    const notes = element("aside", "lf-notes");
    const noteLabel = element("span", "lf-note-label");
    const title = element("h3", "lf-note-title");
    title.tabIndex = -1;
    const notesHeading = element("div", "lf-notes-heading");
    notesHeading.append(noteLabel, title);
    const script = element("div", "lf-script");
    script.tabIndex = 0;
    script.setAttribute("role", "region");
    script.setAttribute("aria-label", "汇报讲稿，可上下滚动");
    notes.append(notesHeading, script);
    detailGrid.append(paper, notes);
    detail.append(detailBar, detailGrid);
    host.replaceChildren(overview, detail);

    let current = -1;
    let opener;
    let zoomed = false;

    function panelLabel(panel) {
      return figure.label + (figure.label.startsWith("Fig.") ? "" : " ") + panel.key;
    }

    function setZoom(enabled) {
      if (enabled && (!crop.complete || !crop.naturalWidth)) return;
      zoomed = enabled;
      if (zoomed) {
        crop.style.width = (crop.offsetWidth * 2) + "px";
      } else {
        crop.style.removeProperty("width");
      }
      view.classList.toggle("lf-zoomed", zoomed);
      view.tabIndex = zoomed ? 0 : -1;
      if (zoomed) {
        view.scrollLeft = Math.max(0, (view.scrollWidth - view.clientWidth) / 2);
        view.scrollTop = Math.max(0, (view.scrollHeight - view.clientHeight) / 2);
      } else {
        view.scrollTo(0, 0);
      }
      zoom.textContent = zoomed ? "− 还原尺寸" : "＋ 放大 2×";
      zoom.setAttribute("aria-pressed", String(zoomed));
    }

    function scriptParagraph(text) {
      const paragraph = element("p");
      for (const part of text.split(/(\*\*[^*]+\*\*)/g)) {
        if (part.startsWith("**") && part.endsWith("**")) {
          paragraph.append(element("strong", "", part.slice(2, -2)));
        } else {
          paragraph.append(part);
        }
      }
      return paragraph;
    }

    function open(index, trigger) {
      const panel = figure.panels[index];
      if (!panel || index === current) return;
      const wasOverview = detail.hidden;
      if (wasOverview) opener = trigger;
      current = index;
      setZoom(false);
      crop.src = asset(panel.image);
      crop.alt = panelLabel(panel) + " 原图：" + panel.title;
      imageLabel.textContent = panelLabel(panel) + " · 原图裁切";
      noteLabel.textContent = panelLabel(panel);
      title.textContent = panel.title;
      const paragraphs = panel.script ?? [panel.claim, panel.read, panel.context].filter(Boolean);
      script.replaceChildren(...paragraphs.map(scriptParagraph));
      for (const [i, tab] of tabButtons.entries()) tab.setAttribute("aria-pressed", String(i === index));
      prev.disabled = index === 0;
      next.disabled = index === figure.panels.length - 1;
      overview.hidden = true;
      detail.hidden = false;
      script.scrollTop = 0;
      const activeTab = tabButtons[index];
      if (activeTab.offsetLeft < tabs.scrollLeft) {
        tabs.scrollLeft = activeTab.offsetLeft;
      } else if (activeTab.offsetLeft + activeTab.offsetWidth > tabs.scrollLeft + tabs.clientWidth) {
        tabs.scrollLeft = activeTab.offsetLeft + activeTab.offsetWidth - tabs.clientWidth;
      }
      if (wasOverview || document.activeElement?.disabled) title.focus({ preventScroll: true });
    }

    function showOverview(restoreFocus) {
      if (detail.hidden) return;
      setZoom(false);
      current = -1;
      detail.hidden = true;
      overview.hidden = false;
      if (restoreFocus) opener?.focus({ preventScroll: true });
      opener = undefined;
    }

    let drag;
    view.addEventListener("pointerdown", event => {
      if (!zoomed || event.pointerType !== "mouse" || event.button !== 0) return;
      drag = { x: event.clientX, y: event.clientY, left: view.scrollLeft, top: view.scrollTop };
      view.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    view.addEventListener("pointermove", event => {
      if (!drag) return;
      const scale = view.getBoundingClientRect().width / view.offsetWidth || 1;
      view.scrollLeft = drag.left - (event.clientX - drag.x) / scale;
      view.scrollTop = drag.top - (event.clientY - drag.y) / scale;
    });
    view.addEventListener("lostpointercapture", () => { drag = undefined; });

    host.addEventListener("lhb-reset", () => showOverview(false));
    function handleKey(event) {
      if (detail.hidden || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Escape") {
        if (zoomed) setZoom(false);
        else showOverview(true);
      } else if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && !(zoomed && view.contains(event.target))) {
        open(current + (event.key === "ArrowLeft" ? -1 : 1));
      } else {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    }

    host.addEventListener("keydown", handleKey);
    activeKeyboardHandlers.set(host, handleKey);
  }

  document.addEventListener("keydown", event => {
    // A click on the slide background can move focus out of the figure.
    const host = document.querySelector(".reveal section.present [data-lhb-figure]");
    if (host && !host.contains(event.target)) activeKeyboardHandlers.get(host)?.(event);
  }, true);

  window.renderLHBFigure = render;
})();
