/* Enhance the same-origin SVG after its static map has loaded. */
(function () {
  "use strict";

  const section = document.getElementById("travel-map");
  if (!section) return;
  const object = section.querySelector("#world-travel-map object");
  const wrapper = section.querySelector(".map-wrapper");
  const tooltip = section.querySelector("#map-tooltip");
  const controls = section.querySelector(".map-controls");
  const zoomIn = section.querySelector("#map-zoom-in");
  const zoomOut = section.querySelector("#map-zoom-out");
  const reset = section.querySelector("#map-zoom-reset");

  function enableMap() {
    const source = object.contentDocument && object.contentDocument.documentElement;
    if (!object.isConnected || !source || source.localName !== "svg") return;

    const svg = document.importNode(source, true);
    const visited = new Set(Array.from(svg.querySelectorAll("#tm-visit-list use"),
      mark => mark.getAttribute("href").slice(1)));
    const complete = visited.size === Number(section.querySelector("#visited-country-count").textContent);
    const otherStatus = complete ? "미방문" : "지도 기록 없음";

    section.querySelector("#map-recorded-count").textContent = visited.size;
    section.querySelector("#map-archive-note").hidden = complete;
    section.querySelector("#map-other-label").textContent = complete ? "Not Yet" : "Not Yet Mapped";
    svg.querySelector("#tm-marks").remove();
    svg.querySelector("#tm-visit-list").remove();
    svg.querySelectorAll("#tm-land path").forEach(country => {
      if (visited.has(country.id)) {
        country.classList.add("is-visited");
        country.setAttribute("tabindex", "0");
        country.setAttribute("role", "img");
        country.setAttribute("aria-label", country.dataset.name + ", 방문");
      } else {
        country.setAttribute("aria-hidden", "true");
      }
    });
    svg.setAttribute("role", "group");
    svg.setAttribute("tabindex", "0");
    object.replaceWith(svg);
    controls.hidden = false;

    const { width, height } = svg.viewBox.baseVal;
    const scales = [1, 1.6, 2.5, 4, 6];
    let level = 0;
    let highlighted = null;
    let selected = null;
    let drag = null;
    let suppressClick = false;

    function clamp(value, min, max) {
      return Math.min(max, Math.max(min, value));
    }

    function moveView(x, y) {
      const w = width / scales[level];
      const h = height / scales[level];
      svg.setAttribute("viewBox", [clamp(x, 0, width - w), clamp(y, 0, height - h), w, h].join(" "));
    }

    function countryCenter(country) {
      return country.dataset.center.split(" ").map(Number);
    }

    function hideTip() {
      if (highlighted) highlighted.classList.remove("is-highlighted");
      highlighted = null;
      tooltip.hidden = true;
    }

    function showTip(country, x, y) {
      if (!country) { hideTip(); return; }
      if (highlighted !== country) {
        hideTip();
        highlighted = country;
        country.classList.add("is-highlighted");
        tooltip.textContent = country.dataset.name + " · " + (visited.has(country.id) ? "방문" : otherStatus);
        tooltip.hidden = false;
      }
      const frame = wrapper.getBoundingClientRect();
      const left = clamp(x - frame.left + 10, 4, frame.width - tooltip.offsetWidth - 4);
      let top = y - frame.top - tooltip.offsetHeight - 9;
      if (top < 4) top = y - frame.top + 12;
      tooltip.style.left = left + "px";
      tooltip.style.top = clamp(top, 4, frame.height - tooltip.offsetHeight - 4) + "px";
    }

    function changeZoom(next) {
      const target = clamp(next, 0, scales.length - 1);
      if (target === level) return;
      const view = svg.viewBox.baseVal;
      let cx = view.x + view.width / 2;
      let cy = view.y + view.height / 2;
      if (selected && target > level) [cx, cy] = countryCenter(selected);
      level = target;
      moveView(cx - width / scales[level] / 2, cy - height / scales[level] / 2);
      if (level === 0) selected = null;
      svg.classList.toggle("is-zoomed", level > 0);
      zoomIn.disabled = level === scales.length - 1;
      zoomOut.disabled = reset.disabled = level === 0;
      hideTip();
    }

    zoomIn.addEventListener("click", () => changeZoom(level + 1));
    zoomOut.addEventListener("click", () => changeZoom(level - 1));
    reset.addEventListener("click", () => changeZoom(0));

    function countryAt(event) {
      return event.target.closest("#tm-land path");
    }

    svg.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0) return;
      suppressClick = false;
      if (!level) return;
      const view = svg.viewBox.baseVal;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: view.x, top: view.y, moved: false };
    });

    svg.addEventListener("pointermove", event => {
      if (drag && event.pointerId === drag.id) {
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) < 4) return;
        if (!drag.moved) {
          drag.moved = true;
          selected = null;
          hideTip();
          svg.setPointerCapture(event.pointerId);
          svg.classList.add("is-dragging");
        }
        const pixelsPerUnit = svg.getScreenCTM().a;
        moveView(drag.left - dx / pixelsPerUnit, drag.top - dy / pixelsPerUnit);
      } else if (event.pointerType === "mouse") {
        showTip(countryAt(event), event.clientX, event.clientY);
      }
    });

    function endDrag(event) {
      if (!drag || event.pointerId !== drag.id) return;
      suppressClick = drag.moved;
      drag = null;
      svg.classList.remove("is-dragging");
      if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
    }
    svg.addEventListener("pointerup", endDrag);
    svg.addEventListener("pointercancel", endDrag);
    svg.addEventListener("lostpointercapture", event => {
      // Starting a touch drag transfers implicit capture from a country to the SVG.
      if (event.target === svg) endDrag(event);
    });
    svg.addEventListener("pointerleave", event => {
      if (event.pointerType === "mouse") {
        hideTip();
        if (drag && !drag.moved) endDrag(event);
      }
    });
    svg.addEventListener("click", event => {
      if (suppressClick) return;
      selected = countryAt(event);
      showTip(selected, event.clientX, event.clientY);
    });

    svg.addEventListener("focusin", event => {
      const country = countryAt(event);
      if (!country) return;
      selected = country;
      const [x, y] = countryCenter(country);
      const view = svg.viewBox.baseVal;
      if (x < view.x || y < view.y || x > view.x + view.width || y > view.y + view.height) {
        moveView(x - view.width / 2, y - view.height / 2);
      }
      const screen = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
      showTip(country, screen.x, screen.y);
    });
    svg.addEventListener("focusout", hideTip);
    svg.addEventListener("keydown", event => {
      if (event.key === "Escape") { selected = null; hideTip(); return; }
      if (!level) return;
      const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const direction = directions[event.key];
      if (!direction) return;
      event.preventDefault();
      hideTip();
      selected = null;
      const view = svg.viewBox.baseVal;
      moveView(view.x + direction[0] * view.width / 8, view.y + direction[1] * view.height / 8);
    });
  }

  object.addEventListener("load", enableMap, { once: true });
  enableMap();
})();
