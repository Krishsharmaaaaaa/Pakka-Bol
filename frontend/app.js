/* Pakka Bol Supplier UI — Router, Dashboard, New Delivery, Deliveries List & Detail */

(function () {
  "use strict";

  var UI = window.PakkaUI;
  var el = UI.el;
  var clearEl = UI.clearEl;

  var state = {
    route: "dashboard",
    filterStatus: "",
    selectedDeliveryId: null,
    autoStartMic: false,
    cachedSummary: null,
    cachedDeliveries: null,
    cachedDeliveriesByFilter: {},
    listScrollY: 0,
    restoreListScroll: false,
  };

  var viewRoot = document.getElementById("view-root");
  var globalError = document.getElementById("global-error");
  var globalStatus = document.getElementById("global-status");

  // Bind privacy dialog
  UI.bindDialog(
    document.getElementById("privacy-dialog"),
    document.getElementById("open-privacy-dialog"),
    document.getElementById("close-privacy-dialog")
  );

  function showError(msg) {
    clearEl(globalError);
    if (!msg) {
      globalError.hidden = true;
      return;
    }
    globalError.hidden = false;
    globalError.appendChild(
      UI.banner({
        tone: "error",
        title: "Something went wrong",
        text: msg,
      })
    );
  }

  function announce(msg) {
    if (globalStatus) globalStatus.textContent = msg;
  }

  async function apiFetch(url, options) {
    var resp = await fetch(url, options);
    var data = null;
    try {
      data = await resp.json();
    } catch (_e) {
      data = null;
    }
    if (!resp.ok) {
      var errMsg = (data && data.error) || "Request failed (" + resp.status + ").";
      throw new Error(errMsg);
    }
    return data;
  }

  function syncHash() {
    var nextHash = "#" + state.route;
    if (state.route === "deliveries" && state.filterStatus) {
      nextHash = "#deliveries?status=" + encodeURIComponent(state.filterStatus);
    } else if (state.route === "detail" && state.selectedDeliveryId) {
      nextHash = "#delivery/" + encodeURIComponent(state.selectedDeliveryId);
    }
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, "", nextHash);
    }
  }

  function readHash() {
    var raw = (window.location.hash || "").replace(/^#/, "");
    if (!raw) return;
    if (raw === "dashboard" || raw === "new") {
      state.route = raw;
      return;
    }
    if (raw.indexOf("deliveries") === 0) {
      state.route = "deliveries";
      var qIdx = raw.indexOf("?status=");
      state.filterStatus = qIdx !== -1 ? decodeURIComponent(raw.slice(qIdx + 8)) : "";
      return;
    }
    if (raw.indexOf("delivery/") === 0) {
      var id = parseInt(raw.slice(9), 10);
      if (id > 0) {
        state.route = "detail";
        state.selectedDeliveryId = id;
      }
    }
  }

  function updateNavHighlight() {
    var active = state.route === "detail" ? "deliveries" : state.route;
    document.querySelectorAll(".nav-btn[data-route]").forEach(function (btn) {
      if (btn.getAttribute("data-route") === active) {
        btn.setAttribute("aria-current", "page");
      } else {
        btn.removeAttribute("aria-current");
      }
    });
  }

  function focusHeadingAfterNav() {
    if (state.restoreListScroll) return;
    var h1 = viewRoot.querySelector("h1");
    if (h1 && typeof h1.focus === "function") {
      h1.setAttribute("tabindex", "-1");
      h1.focus({ preventScroll: true });
    }
  }

  function navigate(route, opts) {
    opts = opts || {};
    showError("");
    if (state.route === "deliveries" && route === "detail") {
      state.listScrollY = window.scrollY || window.pageYOffset || 0;
    }
    if (state.route === "detail" && route === "deliveries") {
      state.restoreListScroll = true;
    } else if (route !== "deliveries") {
      state.restoreListScroll = false;
    }
    if (
      window.PakkaVoice &&
      typeof window.PakkaVoice.stopAll === "function" &&
      state.route === "new" &&
      route !== "new"
    ) {
      window.PakkaVoice.stopAll();
    }
    state.route = route;
    if (opts.filterStatus !== undefined) {
      state.filterStatus = opts.filterStatus;
    }
    if (opts.deliveryId !== undefined) {
      state.selectedDeliveryId = opts.deliveryId;
    }
    state.autoStartMic = Boolean(opts.autoStartMic);
    syncHash();
    updateNavHighlight();
    renderRoute();
  }

  async function renderRoute() {
    clearEl(viewRoot);
    if (state.route === "dashboard") {
      await renderDashboard();
    } else if (state.route === "new") {
      renderNewDelivery();
    } else if (state.route === "deliveries") {
      await renderDeliveries();
    } else if (state.route === "detail") {
      await renderDeliveryDetail(state.selectedDeliveryId);
    }
    focusHeadingAfterNav();
  }

  function todayISTLabel() {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date());
  }

  function buildDeliveryRowsTable(rows, opts) {
    opts = opts || {};
    var includeWaiting = Boolean(opts.includeWaiting);
    var includeRecorded = Boolean(opts.includeRecorded);

    var tbody = el("tbody");
    rows.forEach(function (d) {
      var cells = [
        el("td", {}, [
          el("a", {
            href: "#delivery/" + d.id,
            className: "row-stretched-link",
            textContent: d.customer,
            onClick: function (ev) {
              ev.preventDefault();
              navigate("detail", { deliveryId: d.id });
            },
          }),
          d.input_mode === "seed"
            ? el("div", { style: "margin-top: 4px;" }, [UI.chip("default", "Demo data")])
            : null,
        ]),
        el("td", { className: "col-nowrap tabular", textContent: d.challan_number }),
        el("td", { className: "col-nowrap tabular", textContent: d.quantity + " " + d.unit }),
        el("td", { className: "col-num", textContent: UI.formatINR(d.amount) }),
        el("td", {}, [UI.badge(d.status, d, true)]),
      ];
      if (includeWaiting) {
        cells.push(
          el("td", {
            className: "col-nowrap pb-muted tabular",
            textContent:
              d.status === "awaiting_receiver"
                ? UI.waitingText(d.created_at, d.days_waiting)
                : "—",
          })
        );
      }
      if (includeRecorded) {
        cells.push(
          el("td", { className: "col-nowrap pb-muted" }, [UI.timeEl(d.created_at, false)])
        );
      }
      tbody.appendChild(el("tr", { className: "is-clickable" }, cells));
    });

    var headers = [
      el("th", { textContent: "Customer" }),
      el("th", { textContent: "Challan" }),
      el("th", { textContent: "Quantity" }),
      el("th", { className: "col-num", textContent: "Amount" }),
      el("th", { textContent: "Status" }),
    ];
    if (includeWaiting) {
      headers.push(el("th", { textContent: "Waiting" }));
    }
    if (includeRecorded) {
      headers.push(el("th", { textContent: "Recorded" }));
    }

    var table = el("div", { className: "pb-table-wrap" }, [
      el("table", { className: "pb-table" }, [
        el("thead", {}, [el("tr", {}, headers)]),
        tbody,
      ]),
    ]);

    var mobile = el("div", { className: "mobile-list" });
    rows.forEach(function (d) {
      mobile.appendChild(
        el(
          "a",
          {
            href: "#delivery/" + d.id,
            className: "mobile-row",
            onClick: function (ev) {
              ev.preventDefault();
              navigate("detail", { deliveryId: d.id });
            },
          },
          [
            el("div", { className: "mobile-row-main" }, [
              el("div", { className: "mobile-row-title" }, [
                d.customer,
                " · ",
                el("span", { className: "tabular", textContent: d.challan_number }),
              ]),
              el("div", { className: "mobile-row-meta tabular" }, [
                d.quantity + " " + d.unit + " · " + UI.formatINR(d.amount) + " · ",
                UI.timeEl(d.created_at, false),
              ]),
              d.input_mode === "seed"
                ? el("div", { style: "margin-top: 4px;" }, [UI.chip("default", "Demo data")])
                : null,
            ]),
            UI.badge(d.status, d, false),
          ]
        )
      );
    });

    return el("div", {}, [table, mobile]);
  }

  function renderTableSkeleton(colCount) {
    var tbody = el("tbody");
    for (var r = 0; r < 3; r += 1) {
      var tds = [];
      for (var c = 0; c < colCount; c += 1) {
        tds.push(el("td", {}, [el("div", { className: "skeleton-line" })]));
      }
      tbody.appendChild(el("tr", {}, tds));
    }
    return el("div", { className: "pb-table-wrap", "aria-busy": "true", "aria-label": "Loading deliveries" }, [
      el("table", { className: "pb-table" }, [tbody]),
    ]);
  }

  function drawDashboardContent(summary, allDeliveries) {
    clearEl(viewRoot);

    viewRoot.appendChild(
      el("div", { className: "page-header" }, [
        el("div", {}, [
          el("h1", { textContent: "Dashboard" }),
          el("p", {
            className: "page-subtitle",
            textContent: "Record a delivery by voice. The receiver confirms or reports a difference.",
          }),
        ]),
      ])
    );

    // Voice Launcher Card (does NOT auto-start recognition)
    viewRoot.appendChild(
      el(
        "button",
        {
          type: "button",
          className: "voice-launcher",
          onClick: function () {
            navigate("new", { autoStartMic: false });
          },
        },
        [
          el("span", { className: "launcher-mic-circle", "aria-hidden": "true" }, [
            UI.icon("mic", 24),
          ]),
          el("div", {}, [
            el("div", { className: "launcher-title", textContent: "Speak a delivery" }),
            el("div", {
              className: "launcher-hint",
              textContent:
                'Say: "Ramesh Traders ko 20 boxes deliver kiye, 12,000 rupees, challan 104"',
            }),
          ]),
        ]
      )
    );

    if (summary.total === 0 && allDeliveries.length === 0) {
      viewRoot.appendChild(
        UI.emptyState({
          title: "Record your first delivery",
          text: "Say the customer, quantity, amount and challan number. The receiver confirms with one link.",
          actionLabel: "Speak a delivery",
          actionIcon: "mic",
          onAction: function () {
            navigate("new", { autoStartMic: false });
          },
          steps: ["Speak it", "Check it", "Receiver confirms"],
        })
      );
      return;
    }

    // 3 Stat Tiles
    var awaitingRows = allDeliveries.filter(function (d) {
      return d.status === "awaiting_receiver";
    });
    var oldestDays = null;
    awaitingRows.forEach(function (d) {
      var dw = d.days_waiting;
      if (dw === null || dw === undefined) {
        dw = Math.max(0, Math.floor((Date.now() - new Date(d.created_at).getTime()) / 86400000));
      }
      if (oldestDays === null || dw > oldestDays) oldestDays = dw;
    });
    var oldestCaption =
      oldestDays !== null
        ? "Oldest: " + (oldestDays === 0 ? "today" : oldestDays + (oldestDays === 1 ? " day" : " days"))
        : "No pending links";

    viewRoot.appendChild(
      el("div", { className: "stats-grid-3" }, [
        UI.statTile({
          label: "Difference reported",
          value: summary.discrepancy,
          caption: summary.discrepancy > 0 ? "Review receiver notes" : "No differences",
          primary: summary.discrepancy > 0,
          onClick: function () {
            navigate("deliveries", { filterStatus: "discrepancy" });
          },
        }),
        UI.statTile({
          label: "Awaiting receiver",
          value: summary.awaiting_receiver,
          caption: oldestCaption,
          primary: summary.discrepancy === 0 && summary.awaiting_receiver > 0,
          onClick: function () {
            navigate("deliveries", { filterStatus: "awaiting_receiver" });
          },
        }),
        UI.statTile({
          label: "Receiver confirmed",
          value: summary.receiver_confirmed,
          caption: "Confirmed via link",
          primary: false,
          onClick: function () {
            navigate("deliveries", { filterStatus: "receiver_confirmed" });
          },
        }),
      ])
    );

    // Needs attention: discrepancies first, then awaiting, max 6
    var discrepancies = allDeliveries.filter(function (d) {
      return d.status === "discrepancy";
    });
    var attention = discrepancies.concat(awaitingRows).slice(0, 6);

    viewRoot.appendChild(
      el("section", { style: "margin-bottom: 24px;" }, [
        el("div", { className: "pb-section-head" }, [
          el("h2", { textContent: "Needs attention" }),
          UI.button({
            label: "View all",
            variant: "ghost",
            iconName: "chevron-right",
            onClick: function () {
              navigate("deliveries", { filterStatus: "" });
            },
          }),
        ]),
        attention.length
          ? buildDeliveryRowsTable(attention, { includeWaiting: true, includeRecorded: false })
          : el("div", { className: "pb-card pb-card-compact" }, [
              el("p", {
                className: "pb-muted",
                style: "margin: 0;",
                textContent: "No deliveries awaiting receiver response or reporting differences.",
              }),
            ]),
      ])
    );

    // Recently confirmed: max 3, hidden when empty
    var confirmed = allDeliveries
      .filter(function (d) {
        return d.status === "receiver_confirmed";
      })
      .slice(0, 3);
    if (confirmed.length > 0) {
      viewRoot.appendChild(
        el("section", { style: "margin-bottom: 24px;" }, [
          el("div", { className: "pb-section-head" }, [
            el("h2", { textContent: "Recently confirmed" }),
          ]),
          buildDeliveryRowsTable(confirmed, { includeWaiting: false, includeRecorded: false }),
        ])
      );
    }
  }

  async function renderDashboard() {
    var hadCache = Boolean(state.cachedSummary && state.cachedDeliveries);
    var prevSignature = hadCache
      ? JSON.stringify([state.cachedSummary, state.cachedDeliveries])
      : "";

    if (hadCache) {
      drawDashboardContent(state.cachedSummary, state.cachedDeliveries);
    } else {
      viewRoot.appendChild(
        el("div", { className: "page-header" }, [
          el("div", {}, [
            el("h1", { textContent: "Dashboard" }),
            el("p", {
              className: "page-subtitle",
              textContent: "Record a delivery by voice. The receiver confirms or reports a difference.",
            }),
          ]),
        ])
      );
      viewRoot.appendChild(UI.skeletonDashboard());
    }

    try {
      var allDeliveries = await apiFetch("/api/deliveries");
      var hasDemo = allDeliveries.some(function (d) {
        return d.input_mode === "seed";
      });
      var summary = await apiFetch("/api/summary" + (hasDemo ? "?include_demo=true" : ""));
      state.cachedSummary = summary;
      state.cachedDeliveries = allDeliveries;
      state.cachedDeliveriesByFilter[""] = allDeliveries;
      if (state.route !== "dashboard") return;
      var nextSignature = JSON.stringify([summary, allDeliveries]);
      if (!hadCache || nextSignature !== prevSignature) {
        drawDashboardContent(summary, allDeliveries);
      }
    } catch (err) {
      if (!hadCache) {
        clearEl(viewRoot);
        showError(err.message);
      }
    }
  }

  function renderNewDelivery() {
    var shouldAutoStart = state.autoStartMic;
    state.autoStartMic = false;

    if (window.PakkaVoice && typeof window.PakkaVoice.mountSupplierFlow === "function") {
      window.PakkaVoice.mountSupplierFlow(viewRoot, {
        apiFetch: apiFetch,
        showError: showError,
        announce: announce,
        formatRupees: UI.formatINR,
        autoStart: shouldAutoStart,
        onViewDetail: function (id) {
          navigate("detail", { deliveryId: id });
        },
      });
    } else {
      viewRoot.appendChild(
        UI.banner({ tone: "error", title: "Voice engine failed to load." })
      );
    }
  }

  function drawDeliveriesContent(deliveries) {
    clearEl(viewRoot);
    viewRoot.appendChild(
      el("div", { className: "page-header" }, [
        el("div", {}, [
          el("h1", { textContent: "Deliveries" }),
          el("p", { className: "page-subtitle", textContent: "All recorded deliveries, newest first." }),
        ]),
        UI.button({
          label: "Speak a delivery",
          variant: "primary",
          iconName: "mic",
          onClick: function () {
            navigate("new", { autoStartMic: false });
          },
        }),
      ])
    );

    var filters = [
      { label: "All", val: "" },
      { label: "Awaiting receiver", val: "awaiting_receiver" },
      { label: "Receiver confirmed", val: "receiver_confirmed" },
      { label: "Difference reported", val: "discrepancy" },
    ];

    var filterBar = el("div", {
      className: "filter-bar",
      role: "group",
      "aria-label": "Filter by status",
    });
    filters.forEach(function (f) {
      filterBar.appendChild(
        el("button", {
          type: "button",
          className: "filter-chip",
          "aria-pressed": state.filterStatus === f.val ? "true" : "false",
          textContent: f.label,
          onClick: function () {
            state.filterStatus = f.val;
            syncHash();
            renderRoute();
          },
        })
      );
    });
    viewRoot.appendChild(filterBar);

    if (deliveries.length === 0) {
      viewRoot.appendChild(
        UI.emptyState({
          title: "No matching deliveries",
          text: "Try another filter or record a new delivery.",
          actionLabel: "Speak a delivery",
          actionIcon: "mic",
          onAction: function () {
            navigate("new", { autoStartMic: false });
          },
        })
      );
      return;
    }

    viewRoot.appendChild(
      buildDeliveryRowsTable(deliveries, { includeWaiting: true, includeRecorded: true })
    );
  }

  async function renderDeliveries() {
    var cacheKey = state.filterStatus || "";
    var cached = state.cachedDeliveriesByFilter[cacheKey];
    var prevSignature = cached ? JSON.stringify(cached) : "";

    if (cached) {
      drawDeliveriesContent(cached);
      if (state.restoreListScroll) {
        window.scrollTo(0, state.listScrollY || 0);
        state.restoreListScroll = false;
      }
    } else {
      viewRoot.appendChild(
        el("div", { className: "page-header" }, [
          el("div", {}, [
            el("h1", { textContent: "Deliveries" }),
            el("p", { className: "page-subtitle", textContent: "All recorded deliveries, newest first." }),
          ]),
          UI.button({
            label: "Speak a delivery",
            variant: "primary",
            iconName: "mic",
            onClick: function () {
              navigate("new", { autoStartMic: false });
            },
          }),
        ])
      );
      viewRoot.appendChild(renderTableSkeleton(7));
    }

    try {
      var qs = state.filterStatus ? "?status=" + encodeURIComponent(state.filterStatus) : "";
      var deliveries = await apiFetch("/api/deliveries" + qs);
      state.cachedDeliveriesByFilter[cacheKey] = deliveries;
      if (cacheKey === "") {
        state.cachedDeliveries = deliveries;
      }
      if (state.route !== "deliveries" || (state.filterStatus || "") !== cacheKey) return;
      var nextSignature = JSON.stringify(deliveries);
      if (!cached || nextSignature !== prevSignature) {
        drawDeliveriesContent(deliveries);
        if (state.restoreListScroll) {
          window.scrollTo(0, state.listScrollY || 0);
          state.restoreListScroll = false;
        }
      }
    } catch (err) {
      if (!cached) {
        clearEl(viewRoot);
        viewRoot.appendChild(
          UI.banner({
            tone: "error",
            title: "Could not load deliveries",
            text: err.message,
            actions: [
              UI.button({
                label: "Retry",
                variant: "secondary",
                onClick: renderRoute,
              }),
            ],
          })
        );
      }
    }
  }

  async function renderDeliveryDetail(id) {
    if (!id) {
      navigate("deliveries");
      return;
    }
    viewRoot.appendChild(UI.skeletonRows(5));
    try {
      var d = await apiFetch("/api/deliveries/" + encodeURIComponent(id));
      clearEl(viewRoot);

      var receiverUrl = window.location.origin + d.receiver_path;
      var copyFeedback = el("span", { className: "pb-muted", "aria-live": "polite" });

      viewRoot.appendChild(
        el("div", { className: "page-header" }, [
          el("div", {}, [
            el("div", { style: "margin-bottom: 6px; font-size: 14px;" }, [
              el("a", {
                href: "#deliveries",
                textContent: "Deliveries",
                onClick: function (ev) {
                  ev.preventDefault();
                  navigate("deliveries");
                },
              }),
              " / ",
              el("span", { className: "pb-muted tabular", textContent: "Challan " + d.challan_number }),
            ]),
            el("h1", { textContent: d.customer }),
            el("p", { className: "page-subtitle tabular" }, [
              "Challan " +
                d.challan_number +
                " · " +
                d.quantity +
                " " +
                d.unit +
                " · " +
                UI.formatINR(d.amount) +
                " · ",
              UI.timeEl(d.created_at, true),
            ]),
          ]),
          el("div", { className: "btn-row" }, [
            UI.badge(d.status, d, false),
            d.input_mode === "seed" ? UI.chip("default", "Demo data") : null,
            UI.button({
              label: "Copy receiver link",
              variant: "secondary",
              iconName: "copy",
              onClick: function () {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                  navigator.clipboard.writeText(receiverUrl).then(function () {
                    copyFeedback.textContent = "Copied";
                  });
                }
              },
            }),
            copyFeedback,
          ]),
        ])
      );

      // Status banner
      if (d.status === "awaiting_receiver") {
        viewRoot.appendChild(
          UI.banner({
            tone: "warning",
            text:
              "Waiting for the receiver · " +
              UI.waitingText(d.created_at, d.days_waiting) +
              ". Nothing is confirmed until they respond.",
          })
        );
      } else if (d.status === "receiver_confirmed" && d.receiver_response) {
        viewRoot.appendChild(
          UI.banner({
            tone: "success",
            text:
              "Receiver confirmed · " +
              UI.formatIST(d.receiver_response.responded_at).full +
              " · via link — identity not verified.",
          })
        );
      } else if (d.status === "discrepancy" && d.receiver_response) {
        var rQty = d.receiver_response.received_quantity;
        var diff = rQty - d.quantity;
        var diffStr = diff >= 0 ? "+" + diff : String(diff);
        viewRoot.appendChild(
          UI.banner({
            tone: "error",
            title: "Receiver reported a difference",
            text:
              "Supplied " +
              d.quantity +
              " " +
              d.unit +
              " → Received " +
              rQty +
              " " +
              d.unit +
              " (" +
              diffStr +
              ")" +
              (d.receiver_response.note ? " — " + d.receiver_response.note : ""),
          })
        );
      }

      // Statements side by side — using pb-dl for clean definition list layout
      var modeLabel = { voice: "Voice", typed: "Typed", sample: "Sample", buttons: "Buttons", seed: "Demo seed" };

      function dlRow(term, value, extraClass) {
        return el("div", { className: "pb-dl-row" }, [
          el("dt", { className: "pb-dl-dt", textContent: term }),
          el("dd", { className: "pb-dl-dd tabular" + (extraClass ? " " + extraClass : "") }, [value]),
        ]);
      }

      var supplierDl = el("dl", { className: "pb-dl" }, [
        dlRow("Supplier", d.supplier_name, ""),
        dlRow("Customer", d.customer, ""),
        dlRow("Goods", d.quantity + " " + d.unit + " (" + d.item + ")", ""),
        dlRow("Amount", UI.formatINR(d.amount), ""),
        dlRow("Input mode", modeLabel[d.input_mode] || d.input_mode, ""),
        dlRow("Recorded", UI.timeEl(d.created_at, true), ""),
      ]);
      var supplierCard = el("div", { className: "pb-card", style: "margin-bottom: 0;" }, [
        el("h2", { className: "pb-h2", style: "margin-bottom: 12px;", textContent: "Supplier statement" }),
        supplierDl,
        el("div", { className: "quote-block pb-subpanel" }, [
          el("div", { className: "transcript-label", textContent: "What was heard (text only, audio not stored)" }),
          el("div", { className: "transcript-text", textContent: d.original_transcript }),
        ]),
      ]);

      var receiverCard = el("div", { className: "pb-card", style: "margin-bottom: 0;" }, [
        el("h2", { className: "pb-h2", style: "margin-bottom: 12px;", textContent: "Receiver statement" }),
      ]);
      if (!d.receiver_response) {
        receiverCard.appendChild(
          el("div", { className: "statement-placeholder", textContent: "No response yet" })
        );
      } else {
        var r = d.receiver_response;
        var receiverDl = el("dl", { className: "pb-dl" }, [
          dlRow("Outcome", r.outcome === "confirmed" ? "Receiver confirmed" : "Difference reported", ""),
          dlRow("Received quantity", r.received_quantity + " " + d.unit, ""),
          dlRow("Input mode", modeLabel[r.input_mode] || r.input_mode, ""),
          dlRow("Responded", UI.timeEl(r.responded_at, true), ""),
        ]);
        if (r.note) {
          receiverDl.appendChild(dlRow("Note", r.note, ""));
        }
        receiverCard.appendChild(receiverDl);
        if (r.transcript) {
          receiverCard.appendChild(
            el("div", { className: "quote-block pb-subpanel" }, [
              el("div", { className: "transcript-label", textContent: "Receiver transcript" }),
              el("div", { className: "transcript-text", textContent: r.transcript }),
            ])
          );
        }
      }

      viewRoot.appendChild(
        el("div", { className: "statements-grid" }, [supplierCard, receiverCard])
      );

      // Timeline — flat divider rows, no box per item
      var timelineList = el("ul", { className: "timeline-list" });
      (d.timeline || []).forEach(function (ev) {
        timelineList.appendChild(
          el("li", { className: "timeline-item" }, [
            el("span", { textContent: ev.label }),
            el("span", { className: "pb-muted tabular" }, [UI.timeEl(ev.at, true)]),
          ])
        );
      });
      if (!d.receiver_response) {
        timelineList.appendChild(
          el("li", { className: "timeline-item pb-muted" }, [
            el("span", { textContent: "No response yet" }),
            el("span", { textContent: "Awaiting receiver" }),
          ])
        );
      }
      viewRoot.appendChild(
        el("div", { className: "pb-card" }, [
          el("h2", { className: "pb-h2", style: "margin-bottom: 12px;", textContent: "Timeline" }),
          timelineList,
        ])
      );

      // Receiver Link — subpanel inside a card
      var linkCopyNote = el("span", { className: "pb-muted", "aria-live": "polite" });
      viewRoot.appendChild(
        el("div", { className: "pb-card" }, [
          el("h2", { className: "pb-h2", style: "margin-bottom: 8px;", textContent: "Receiver link" }),
          el("p", {
            className: "pb-muted",
            textContent: "This link doesn't verify who opens it.",
          }),
          el("div", { className: "btn-row" }, [
            el("input", {
              type: "text",
              className: "pb-input",
              value: receiverUrl,
              readOnly: "readonly",
              "aria-label": "Receiver link URL",
              style: "flex: 1; min-width: 220px;",
            }),
            UI.button({
              label: "Copy",
              variant: "secondary",
              iconName: "copy",
              onClick: function () {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                  navigator.clipboard.writeText(receiverUrl).then(function () {
                    linkCopyNote.textContent = "Copied";
                  });
                }
              },
            }),
            el("a", {
              href: d.receiver_path,
              target: "_blank",
              rel: "noopener noreferrer",
              className: "pb-btn pb-btn-secondary",
              textContent: "Open receiver page",
            }),
            linkCopyNote,
          ]),
          el("p", {
            className: "pb-muted",
            style: "font-size: 13px; margin: 12px 0 0;",
            textContent: "Organised delivery record. Not a legal certificate.",
          }),
        ])
      );
    } catch (err) {
      clearEl(viewRoot);
      showError(err.message);
    }
  }

  document.querySelectorAll(".nav-btn[data-route]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      navigate(btn.getAttribute("data-route"), { autoStartMic: false });
    });
  });

  window.addEventListener("hashchange", function () {
    readHash();
    updateNavHighlight();
    renderRoute();
  });

  readHash();
  updateNavHighlight();
  renderRoute();
})();
