/* Pakka Bol Shared UI Components, Formatters, and DOM-Safe Helpers */

(function () {
  "use strict";

  var SVG_NS = "http://www.w3.org/2000/svg";
  var DEVANAGARI_RE = /[\u0900-\u097F]/;

  function clearEl(node) {
    while (node && node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function hasDevanagari(text) {
    return typeof text === "string" && DEVANAGARI_RE.test(text);
  }

  function textNodeOrSpan(text) {
    var str = String(text);
    if (hasDevanagari(str)) {
      var span = document.createElement("span");
      span.setAttribute("lang", "hi");
      span.textContent = str;
      return span;
    }
    return document.createTextNode(str);
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === undefined || v === null) return;
        if (k === "className") {
          node.className = v;
        } else if (k === "textContent") {
          var s = String(v);
          node.textContent = s;
          if (hasDevanagari(s) && !attrs.lang) {
            node.setAttribute("lang", "hi");
          }
        } else if (k === "hidden") {
          node.hidden = Boolean(v);
        } else if (k === "disabled") {
          if (v) {
            node.disabled = true;
            node.setAttribute("aria-disabled", "true");
          }
        } else if (k === "value") {
          node.value = v;
        } else if (k.indexOf("on") === 0 && typeof v === "function") {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else {
          node.setAttribute(k, String(v));
        }
      });
    }
    if (children !== undefined && children !== null) {
      var list = Array.isArray(children) ? children : [children];
      list.forEach(function (c) {
        if (c === null || c === undefined || c === false) return;
        if (typeof c === "string" || typeof c === "number") {
          node.appendChild(textNodeOrSpan(c));
        } else {
          node.appendChild(c);
        }
      });
    }
    return node;
  }

  function icon(name, size, extraClass) {
    var px = size || 20;
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "pb-icon" + (extraClass ? " " + extraClass : ""));
    svg.setAttribute("width", String(px));
    svg.setAttribute("height", String(px));
    svg.setAttribute("aria-hidden", "true");
    var use = document.createElementNS(SVG_NS, "use");
    use.setAttribute("href", "/static/icons.svg#" + name);
    svg.appendChild(use);
    return svg;
  }

  function button(opts) {
    var variant = opts.variant || "secondary";
    var cls =
      "pb-btn pb-btn-" +
      variant +
      (opts.full ? " pb-btn-full" : "") +
      (opts.busy ? " is-busy" : "") +
      (opts.className ? " " + opts.className : "");
    var children = [];
    if (opts.iconName) {
      children.push(icon(opts.iconName, opts.iconSize || 18));
    }
    if (opts.label) {
      children.push(el("span", { textContent: opts.label }));
    }
    var attrs = Object.assign({}, opts.attrs || {}, {
      type: opts.type || "button",
      className: cls,
      disabled: Boolean(opts.disabled || opts.busy),
      onClick: opts.onClick,
    });
    if (opts.busy) {
      attrs["aria-busy"] = "true";
    }
    return el("button", attrs, children);
  }

  function iconButton(opts) {
    var cls = "pb-icon-btn" + (opts.className ? " " + opts.className : "");
    var attrs = Object.assign({}, opts.attrs || {}, {
      type: opts.type || "button",
      className: cls,
      "aria-label": opts.label,
      title: opts.label,
      onClick: opts.onClick,
    });
    return el("button", attrs, [icon(opts.iconName, opts.iconSize || 20)]);
  }

  function statusMeta(status, delivery) {
    if (status === "receiver_confirmed") {
      return {
        label: "Receiver confirmed",
        icon: "check-circle",
        tone: "ok",
        secondary: "Via link · identity not verified",
      };
    }
    if (status === "discrepancy") {
      var recQty =
        delivery && delivery.received_quantity !== undefined && delivery.received_quantity !== null
          ? delivery.received_quantity
          : delivery &&
              delivery.receiver_response &&
              delivery.receiver_response.received_quantity !== undefined
            ? delivery.receiver_response.received_quantity
            : null;
      var secondary =
        recQty !== null && delivery && delivery.quantity !== undefined
          ? "Received " + recQty + " of " + delivery.quantity + " " + (delivery.unit || "units")
          : null;
      return {
        label: "Difference reported",
        icon: "alert-triangle",
        tone: "diff",
        secondary: secondary,
      };
    }
    if (status === "voided") {
      return {
        label: "Voided",
        icon: "info",
        tone: "neutral",
        secondary: null,
      };
    }
    return {
      label: "Awaiting receiver",
      icon: "clock",
      tone: "pending",
      secondary: null,
    };
  }

  function badge(status, delivery, showSecondary) {
    var meta = statusMeta(status, delivery);
    var pill = el("span", { className: "pb-badge pb-badge-" + meta.tone }, [
      icon(meta.icon, 14),
      el("span", { textContent: meta.label }),
    ]);
    if (showSecondary && meta.secondary) {
      return el("span", { className: "pb-badge-wrap" }, [
        pill,
        el("span", { className: "pb-badge-sub", textContent: meta.secondary }),
      ]);
    }
    return pill;
  }

  function chip(kind, label) {
    var toneMap = {
      heard: "pb-chip pb-chip-heard",
      "check-spelling": "pb-chip pb-chip-pending",
      check: "pb-chip pb-chip-pending",
      missing: "pb-chip pb-chip-pending",
      edited: "pb-chip",
      default: "pb-chip",
      error: "pb-chip pb-chip-error",
    };
    return el("span", {
      className: toneMap[kind] || "pb-chip",
      textContent: label,
    });
  }

  function banner(opts) {
    var tone = opts.tone || "info";
    var iconMap = {
      info: "info",
      warning: "clock",
      error: "alert-triangle",
      success: "check-circle",
    };
    var bodyChildren = [];
    if (opts.title) {
      bodyChildren.push(el("div", { className: "pb-banner-title", textContent: opts.title }));
    }
    if (opts.text) {
      bodyChildren.push(el("div", { textContent: opts.text }));
    }
    if (opts.actions && opts.actions.length) {
      bodyChildren.push(el("div", { className: "btn-row", style: "margin-top: 8px;" }, opts.actions));
    }
    var attrs = {
      className: "pb-banner pb-banner-" + tone,
    };
    if (tone === "error") {
      attrs.role = "alert";
    }
    return el("div", attrs, [
      icon(iconMap[tone] || "info", 18),
      el("div", { className: "pb-banner-body" }, bodyChildren),
    ]);
  }

  function statTile(opts) {
    var cls =
      "stat-tile" +
      (opts.primary ? " stat-tile-primary" : "") +
      (Number(opts.value) === 0 ? " stat-tile-zero" : "");
    return el(
      "button",
      {
        type: "button",
        className: cls,
        onClick: opts.onClick,
      },
      [
        el("span", { className: "stat-tile-label", textContent: opts.label }),
        el("span", { className: "stat-tile-value tabular", textContent: String(opts.value) }),
        opts.caption
          ? el("span", { className: "stat-tile-caption", textContent: opts.caption })
          : null,
      ]
    );
  }

  function emptyState(opts) {
    var children = [
      el("h2", { className: "pb-h2", textContent: opts.title }),
      el("p", {
        className: "pb-muted",
        style: "margin-top: 6px; margin-bottom: 16px;",
        textContent: opts.text,
      }),
    ];
    if (opts.actionLabel && opts.onAction) {
      children.push(
        button({
          label: opts.actionLabel,
          variant: "primary",
          iconName: opts.actionIcon || "mic",
          onClick: opts.onAction,
        })
      );
    }
    if (opts.steps && opts.steps.length) {
      var stepList = el("ol", {
        style: "margin: 20px 0 0; padding-left: 20px; color: var(--pb-ink-2); font-size: 14px;",
      });
      opts.steps.forEach(function (s) {
        stepList.appendChild(el("li", { style: "margin-bottom: 4px;", textContent: s }));
      });
      children.push(stepList);
    }
    return el("div", { className: "pb-card" }, children);
  }

  function bindDialog(dialogEl, openTrigger, closeTrigger) {
    if (!dialogEl) return;
    var lastTrigger = null;

    if (openTrigger) {
      openTrigger.addEventListener("click", function () {
        lastTrigger = openTrigger;
        if (typeof dialogEl.showModal === "function") {
          dialogEl.showModal();
        } else {
          dialogEl.setAttribute("open", "open");
        }
      });
    }

    function closeAndRestore() {
      if (typeof dialogEl.close === "function") {
        dialogEl.close();
      } else {
        dialogEl.removeAttribute("open");
      }
      if (lastTrigger && typeof lastTrigger.focus === "function") {
        lastTrigger.focus();
      }
    }

    if (closeTrigger) {
      closeTrigger.addEventListener("click", closeAndRestore);
    }

    dialogEl.addEventListener("close", function () {
      if (lastTrigger && typeof lastTrigger.focus === "function") {
        lastTrigger.focus();
      }
    });
  }

  function formatINR(n) {
    var num = Number(n);
    if (!isFinite(num)) return String(n || "");
    var isWhole = Math.abs(num - Math.round(num)) < 1e-6;
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: isWhole ? 0 : 2,
      maximumFractionDigits: isWhole ? 0 : 2,
    }).format(num);
  }

  function formatIST(iso) {
    if (!iso) return { relative: "", full: "" };
    var dt = new Date(iso);
    if (isNaN(dt.getTime())) return { relative: String(iso), full: String(iso) };

    var tz = "Asia/Kolkata";
    var timeStr = new Intl.DateTimeFormat("en-IN", {
      timeZone: tz,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(dt);

    var dateFull = new Intl.DateTimeFormat("en-IN", {
      timeZone: tz,
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(dt);

    var dateShort = new Intl.DateTimeFormat("en-IN", {
      timeZone: tz,
      day: "numeric",
      month: "short",
    }).format(dt);

    var dayKeyFmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    var itemDay = dayKeyFmt.format(dt);
    var now = new Date();
    var todayDay = dayKeyFmt.format(now);
    var yesterdayDay = dayKeyFmt.format(new Date(now.getTime() - 86400000));

    var rel;
    if (itemDay === todayDay) {
      rel = "Today, " + timeStr;
    } else if (itemDay === yesterdayDay) {
      rel = "Yesterday, " + timeStr;
    } else {
      rel = dateShort + ", " + timeStr;
    }

    return {
      relative: rel,
      full: dateFull + ", " + timeStr + " IST",
    };
  }

  function waitingText(iso, daysWaiting) {
    var days = daysWaiting;
    if (days === null || days === undefined) {
      if (!iso) return "";
      var dt = new Date(iso);
      if (isNaN(dt.getTime())) return "";
      days = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 86400000));
    }
    if (days === 0) return "Today";
    if (days === 1) return "1 day";
    return days + " days";
  }

  function timeEl(iso, useFull) {
    var fmt = formatIST(iso);
    return el("time", {
      datetime: iso || "",
      title: fmt.full,
      textContent: useFull ? fmt.full : fmt.relative,
    });
  }

  function voiceStateBadge(stateKey, labelText) {
    var map = {
      ready: { label: "Ready", icon: "mic", cls: "pb-voice-state-ready" },
      listening: { label: "Listening", icon: "mic", cls: "pb-voice-state-listening" },
      processing: { label: "Processing", icon: "clock", cls: "pb-voice-state-processing" },
      check: { label: "Check", icon: "info", cls: "pb-voice-state-check" },
      saved: { label: "Saved", icon: "check-circle", cls: "pb-voice-state-saved" },
      error: { label: "Error", icon: "alert-triangle", cls: "pb-voice-state-error" },
    };
    var cfg = map[stateKey] || map.ready;
    return el("span", { className: "pb-voice-state " + cfg.cls }, [
      icon(cfg.icon, 14),
      el("span", { textContent: labelText || cfg.label }),
    ]);
  }

  function skeletonRows(count) {
    var n = count || 4;
    var wrap = el("div", { className: "pb-card", style: "padding: 0;", "aria-hidden": "true" });
    for (var i = 0; i < n; i += 1) {
      wrap.appendChild(
        el("div", { className: "pb-skeleton-row" }, [
          el("div", { className: "pb-skeleton-bar", style: "width: 28%;" }),
          el("div", { className: "pb-skeleton-bar", style: "width: 18%;" }),
          el("div", { className: "pb-skeleton-bar", style: "width: 16%;" }),
          el("div", { className: "pb-skeleton-bar", style: "width: 20%; margin-left: auto;" }),
        ])
      );
    }
    return wrap;
  }

  function skeletonDashboard() {
    var grid = el("div", { className: "pb-skeleton-grid", "aria-hidden": "true" });
    for (var i = 0; i < 3; i += 1) {
      grid.appendChild(
        el("div", { className: "pb-skeleton-tile" }, [
          el("div", { className: "pb-skeleton-bar", style: "width: 55%; margin-bottom: 12px;" }),
          el("div", { className: "pb-skeleton-bar", style: "width: 32%; height: 24px;" }),
        ])
      );
    }
    return el("div", {}, [grid, skeletonRows(4)]);
  }

  window.PakkaUI = {
    el: el,
    clearEl: clearEl,
    icon: icon,
    button: button,
    iconButton: iconButton,
    statusMeta: statusMeta,
    badge: badge,
    chip: chip,
    banner: banner,
    statTile: statTile,
    emptyState: emptyState,
    bindDialog: bindDialog,
    formatINR: formatINR,
    formatIST: formatIST,
    waitingText: waitingText,
    timeEl: timeEl,
    voiceStateBadge: voiceStateBadge,
    skeletonRows: skeletonRows,
    skeletonDashboard: skeletonDashboard,
    hasDevanagari: hasDevanagari,
  };
})();
