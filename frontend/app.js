/* Pakka Bol Supplier UI — Router, Dashboard, New Delivery, Deliveries List & Detail */

(function () {
  "use strict";

  var state = {
    route: "dashboard",
    filterStatus: "",
    selectedDeliveryId: null,
    summary: null,
    deliveries: [],
    detail: null,
    loading: false,
    autoStartMic: false,
  };

  var viewRoot = document.getElementById("view-root");
  var globalError = document.getElementById("global-error");
  var globalStatus = document.getElementById("global-status");

  function clearEl(el) {
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function h(tag, attrs, children) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (k === "className") {
          el.className = v;
        } else if (k === "textContent") {
          el.textContent = v;
        } else if (k === "hidden") {
          el.hidden = Boolean(v);
        } else if (k.indexOf("on") === 0 && typeof v === "function") {
          el.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (v !== null && v !== undefined) {
          el.setAttribute(k, String(v));
        }
      });
    }
    if (children !== undefined && children !== null) {
      var list = Array.isArray(children) ? children : [children];
      list.forEach(function (child) {
        if (child === null || child === undefined) return;
        if (typeof child === "string" || typeof child === "number") {
          el.appendChild(document.createTextNode(String(child)));
        } else {
          el.appendChild(child);
        }
      });
    }
    return el;
  }

  function showError(msg) {
    if (!msg) {
      globalError.hidden = true;
      globalError.textContent = "";
      return;
    }
    globalError.textContent = msg;
    globalError.hidden = false;
  }

  function announce(msg) {
    globalStatus.textContent = msg;
  }

  function formatRupees(amount) {
    var n = Number(amount);
    if (!isFinite(n)) return String(amount || "");
    return "Rs. " + n.toLocaleString("en-IN");
  }

  function statusBadge(status) {
    if (status === "receiver_confirmed") {
      return h("span", {
        className: "badge badge-confirmed",
        textContent: "Receiver confirmed via link (identity not verified)",
      });
    }
    if (status === "discrepancy") {
      return h("span", {
        className: "badge badge-discrepancy",
        textContent: "Receiver reported a difference",
      });
    }
    if (status === "voided") {
      return h("span", {
        className: "badge badge-neutral",
        textContent: "Voided",
      });
    }
    return h("span", {
      className: "badge badge-awaiting",
      textContent: "Awaiting receiver",
    });
  }

  function inputModeBadge(mode) {
    if (mode === "seed") {
      return h("span", { className: "badge badge-warning", textContent: "Demo data (seed)" });
    }
    var labels = {
      voice: "Voice",
      typed: "Typed",
      sample: "Sample sentence",
      buttons: "Buttons",
    };
    return h("span", {
      className: "badge badge-neutral",
      textContent: labels[mode] || mode,
    });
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

  function navigate(route, opts) {
    opts = opts || {};
    showError("");
    if (window.PakkaVoice && typeof window.PakkaVoice.stopAll === "function" && state.route === "new" && route !== "new") {
      window.PakkaVoice.stopAll();
    }
    state.route = route;
    if (opts.deliveryId !== undefined) {
      state.selectedDeliveryId = opts.deliveryId;
    }
    if (opts.autoStartMic) {
      state.autoStartMic = true;
    }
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
  }

  async function renderDashboard() {
    viewRoot.appendChild(h("p", { className: "muted", textContent: "Loading dashboard..." }));
    try {
      var results = await Promise.all([
        apiFetch("/api/summary"),
        apiFetch("/api/deliveries?status=awaiting_receiver"),
      ]);
      var summary = results[0];
      var awaiting = results[1];
      clearEl(viewRoot);

      viewRoot.appendChild(
        h("div", { className: "page-header" }, [
          h("div", {}, [
            h("h1", { textContent: "Dashboard" }),
            h("p", {
              className: "muted",
              textContent: "Track spoken delivery records and receiver acknowledgements.",
            }),
          ]),
          h("button", {
            type: "button",
            className: "btn btn-primary",
            textContent: "Record a delivery",
            onClick: function () {
              navigate("new", { autoStartMic: true });
            },
          }),
        ])
      );

      var stats = h("div", { className: "summary-grid" }, [
        statCard("Total recorded", summary.total),
        statCard("Awaiting receiver", summary.awaiting_receiver),
        statCard("Receiver confirmed", summary.receiver_confirmed),
        statCard("Differences", summary.discrepancy),
      ]);
      viewRoot.appendChild(stats);

      if (summary.total === 0 && awaiting.length === 0) {
        viewRoot.appendChild(
          h("div", { className: "card" }, [
            h("h2", { textContent: "No deliveries recorded yet" }),
            h("p", {
              className: "muted",
              textContent: "Start by speaking a delivery in Hindi or Hinglish. You can correct any detail by voice or tap before saving.",
            }),
            h("div", { className: "btn-row", style: "margin-bottom: 20px;" }, [
              h("button", {
                type: "button",
                className: "btn btn-primary",
                textContent: "Record a delivery",
                onClick: function () {
                  navigate("new", { autoStartMic: true });
                },
              }),
            ]),
            h("h3", { textContent: "How it works" }),
            h("ol", { style: "padding-left: 20px; margin: 0;" }, [
              h("li", { textContent: "Speak the delivery: customer, quantity, unit, amount, and challan number." }),
              h("li", { textContent: "Listen to the Hinglish read-back and say 'Haan' or edit any field by voice or tap." }),
              h("li", { textContent: "Save and share the one-time receiver link with the shop or clerk." }),
              h("li", { textContent: "The receiver speaks or taps to confirm or report a difference. Both statements stay separate." }),
            ]),
          ])
        );
        return;
      }

      var section = h("div", { className: "card" }, [
        h("h2", { textContent: "Awaiting receiver response" }),
      ]);

      if (awaiting.length === 0) {
        section.appendChild(
          h("p", {
            className: "muted",
            textContent: "All recorded deliveries have received a response.",
          })
        );
      } else {
        var list = h("div", { style: "display: flex; flex-direction: column; gap: 12px;" });
        awaiting.forEach(function (d) {
          var waitText =
            d.days_waiting === 0
              ? "Recorded today"
              : "No response for " + d.days_waiting + " day" + (d.days_waiting === 1 ? "" : "s");
          list.appendChild(
            h("div", { className: "card", style: "margin-bottom: 0;" }, [
              h("div", { className: "page-header", style: "margin-bottom: 8px;" }, [
                h("div", {}, [
                  h("strong", { textContent: d.customer }),
                  h("span", {
                    className: "muted",
                    textContent: " — Challan " + d.challan_number,
                  }),
                ]),
                h("div", { className: "btn-row" }, [
                  d.input_mode === "seed" ? inputModeBadge("seed") : null,
                  h("span", { className: "badge badge-awaiting", textContent: waitText }),
                ]),
              ]),
              h("p", {
                className: "muted",
                textContent: d.quantity + " " + d.unit + " | " + formatRupees(d.amount) + " | " + d.created_at_ist,
              }),
              h("button", {
                type: "button",
                className: "btn",
                textContent: "View record & receiver link",
                onClick: function () {
                  navigate("detail", { deliveryId: d.id });
                },
              }),
            ])
          );
        });
        section.appendChild(list);
      }

      viewRoot.appendChild(section);
    } catch (err) {
      clearEl(viewRoot);
      showError(err.message);
    }
  }

  function statCard(label, value) {
    return h("div", { className: "stat-card" }, [
      h("div", { className: "stat-label", textContent: label }),
      h("div", { className: "stat-value", textContent: String(value) }),
    ]);
  }

  function renderNewDelivery() {
    var shouldAutoStart = state.autoStartMic;
    state.autoStartMic = false;

    if (window.PakkaVoice && typeof window.PakkaVoice.mountSupplierFlow === "function") {
      window.PakkaVoice.mountSupplierFlow(viewRoot, {
        apiFetch: apiFetch,
        showError: showError,
        announce: announce,
        formatRupees: formatRupees,
        autoStart: shouldAutoStart,
        onViewDetail: function (id) {
          navigate("detail", { deliveryId: id });
        },
      });
    } else {
      viewRoot.appendChild(
        h("div", { className: "banner banner-error", textContent: "Voice engine failed to load." })
      );
    }
  }

  async function renderDeliveries() {
    viewRoot.appendChild(h("p", { className: "muted", textContent: "Loading deliveries..." }));
    try {
      var qs = state.filterStatus ? "?status=" + encodeURIComponent(state.filterStatus) : "";
      var deliveries = await apiFetch("/api/deliveries" + qs);
      clearEl(viewRoot);

      viewRoot.appendChild(
        h("div", { className: "page-header" }, [
          h("div", {}, [
            h("h1", { textContent: "Deliveries" }),
            h("p", { className: "muted", textContent: "All recorded deliveries, newest first." }),
          ]),
          h("button", {
            type: "button",
            className: "btn btn-primary",
            textContent: "New delivery",
            onClick: function () {
              navigate("new", { autoStartMic: true });
            },
          }),
        ])
      );

      var filters = [
        { label: "All", val: "" },
        { label: "Awaiting receiver", val: "awaiting_receiver" },
        { label: "Confirmed", val: "receiver_confirmed" },
        { label: "Difference reported", val: "discrepancy" },
      ];

      var filterBar = h("div", { className: "filter-bar", role: "group", "aria-label": "Filter by status" });
      filters.forEach(function (f) {
        filterBar.appendChild(
          h("button", {
            type: "button",
            className: "chip-btn",
            "aria-pressed": state.filterStatus === f.val ? "true" : "false",
            textContent: f.label,
            onClick: function () {
              state.filterStatus = f.val;
              renderRoute();
            },
          })
        );
      });
      viewRoot.appendChild(filterBar);

      if (deliveries.length === 0) {
        viewRoot.appendChild(
          h("div", { className: "card" }, [
            h("h2", { textContent: "No matching deliveries" }),
            h("p", { className: "muted", textContent: "Try another filter or record a new delivery." }),
          ])
        );
        return;
      }

      // Desktop table
      var tbody = h("tbody");
      deliveries.forEach(function (d) {
        var tr = h("tr", {}, [
          h("td", {}, [
            h("strong", { textContent: d.customer }),
            d.input_mode === "seed"
              ? h("div", { style: "margin-top: 4px;" }, [inputModeBadge("seed")])
              : null,
          ]),
          h("td", { textContent: d.challan_number }),
          h("td", { textContent: d.quantity + " " + d.unit }),
          h("td", { textContent: formatRupees(d.amount) }),
          h("td", {}, [statusBadge(d.status)]),
          h("td", { textContent: d.created_at_ist }),
          h("td", {}, [
            h("button", {
              type: "button",
              className: "btn",
              textContent: "Details",
              onClick: function () {
                navigate("detail", { deliveryId: d.id });
              },
            }),
          ]),
        ]);
        tbody.appendChild(tr);
      });

      var tableWrap = h("div", { className: "table-wrap" }, [
        h("table", { className: "data-table" }, [
          h("thead", {}, [
            h("tr", {}, [
              h("th", { textContent: "Customer" }),
              h("th", { textContent: "Challan" }),
              h("th", { textContent: "Quantity" }),
              h("th", { textContent: "Amount" }),
              h("th", { textContent: "Status" }),
              h("th", { textContent: "Recorded (IST)" }),
              h("th", { textContent: "Action" }),
            ]),
          ]),
          tbody,
        ]),
      ]);
      viewRoot.appendChild(tableWrap);

      // Mobile stacked cards
      var mobileCards = h("div", { className: "mobile-cards" });
      deliveries.forEach(function (d) {
        mobileCards.appendChild(
          h("div", { className: "card" }, [
            h("div", { className: "page-header", style: "margin-bottom: 8px;" }, [
              h("strong", { textContent: d.customer }),
              statusBadge(d.status),
            ]),
            h("p", {
              textContent:
                d.quantity +
                " " +
                d.unit +
                " | " +
                formatRupees(d.amount) +
                " | Challan " +
                d.challan_number,
            }),
            h("p", { className: "muted", style: "font-size: 14px;", textContent: d.created_at_ist }),
            h("button", {
              type: "button",
              className: "btn",
              style: "width: 100%;",
              textContent: "View details",
              onClick: function () {
                navigate("detail", { deliveryId: d.id });
              },
            }),
          ])
        );
      });
      viewRoot.appendChild(mobileCards);
    } catch (err) {
      clearEl(viewRoot);
      showError(err.message);
    }
  }

  async function renderDeliveryDetail(id) {
    if (!id) {
      navigate("deliveries");
      return;
    }
    viewRoot.appendChild(h("p", { className: "muted", textContent: "Loading delivery record..." }));
    try {
      var d = await apiFetch("/api/deliveries/" + encodeURIComponent(id));
      clearEl(viewRoot);

      var receiverUrl = window.location.origin + d.receiver_path;

      viewRoot.appendChild(
        h("div", { className: "page-header" }, [
          h("div", {}, [
            h("button", {
              type: "button",
              className: "btn-link",
              textContent: "Back to deliveries",
              style: "padding-left: 0; margin-bottom: 4px;",
              onClick: function () {
                navigate("deliveries");
              },
            }),
            h("h1", { textContent: d.customer + " — Challan " + d.challan_number }),
            h("div", { className: "btn-row", style: "margin-top: 8px;" }, [
              statusBadge(d.status),
              inputModeBadge(d.input_mode),
            ]),
          ]),
        ])
      );

      // Receiver Link Card
      var copyFeedback = h("span", { className: "muted", "aria-live": "polite" });
      viewRoot.appendChild(
        h("div", { className: "card" }, [
          h("h2", { textContent: "Receiver link" }),
          h("p", {
            className: "muted",
            textContent: "Send this link to the receiving clerk or shopkeeper. Anyone with this link can view this delivery and record one response.",
          }),
          h("div", { className: "btn-row" }, [
            h("input", {
              type: "text",
              className: "input",
              value: receiverUrl,
              readOnly: "readonly",
              "aria-label": "Receiver link URL",
              style: "flex: 1; min-width: 220px;",
            }),
            h("button", {
              type: "button",
              className: "btn btn-primary",
              textContent: "Copy link",
              onClick: function () {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                  navigator.clipboard.writeText(receiverUrl).then(function () {
                    copyFeedback.textContent = "Link copied.";
                  });
                } else {
                  copyFeedback.textContent = "Copy manually from the box.";
                }
              },
            }),
            h("a", {
              href: d.receiver_path,
              target: "_blank",
              rel: "noopener noreferrer",
              className: "btn",
              textContent: "Open receiver page",
            }),
            copyFeedback,
          ]),
        ])
      );

      // Side-by-side Statements
      var supplierCard = h("div", { className: "card", style: "margin-bottom: 0;" }, [
        h("h2", { textContent: "Supplier statement" }),
        h("p", {}, [h("strong", { textContent: "Status: " }), "Supplier recorded"]),
        h("p", {}, [h("strong", { textContent: "Supplier: " }), d.supplier_name]),
        h("p", {}, [h("strong", { textContent: "Customer: " }), d.customer]),
        h("p", {}, [h("strong", { textContent: "Goods: " }), d.quantity + " " + d.unit + " (" + d.item + ")"]),
        h("p", {}, [h("strong", { textContent: "Amount: " }), formatRupees(d.amount)]),
        h("p", {}, [h("strong", { textContent: "Challan: " }), d.challan_number]),
        h("p", {}, [h("strong", { textContent: "Input mode: " }), inputModeBadge(d.input_mode)]),
        h("p", {}, [h("strong", { textContent: "Recorded at: " }), d.created_at_ist]),
        h("div", { className: "transcript-box" }, [
          h("strong", { textContent: "Transcript: " }),
          d.original_transcript,
        ]),
      ]);

      var receiverCard = h("div", { className: "card", style: "margin-bottom: 0;" }, [
        h("h2", { textContent: "Receiver statement" }),
      ]);
      if (!d.receiver_response) {
        receiverCard.appendChild(
          h("p", {
            className: "muted",
            textContent: "No response recorded yet. Status remains Awaiting receiver until the receiver responds via the link.",
          })
        );
      } else {
        var r = d.receiver_response;
        receiverCard.appendChild(
          h("p", {}, [
            h("strong", { textContent: "Outcome: " }),
            r.outcome === "confirmed"
              ? "Confirmed via link (identity not verified)"
              : "Reported a difference",
          ])
        );
        receiverCard.appendChild(
          h("p", {}, [
            h("strong", { textContent: "Received quantity: " }),
            r.received_quantity + " " + d.unit,
          ])
        );
        if (r.note) {
          receiverCard.appendChild(h("p", {}, [h("strong", { textContent: "Note: " }), r.note]));
        }
        receiverCard.appendChild(
          h("p", {}, [h("strong", { textContent: "Input mode: " }), inputModeBadge(r.input_mode)])
        );
        receiverCard.appendChild(
          h("p", {}, [h("strong", { textContent: "Responded at: " }), r.responded_at_ist])
        );
        if (r.transcript) {
          receiverCard.appendChild(
            h("div", { className: "transcript-box" }, [
              h("strong", { textContent: "Transcript: " }),
              r.transcript,
            ])
          );
        }
      }

      viewRoot.appendChild(
        h("div", { className: "statements-grid", style: "margin-bottom: 16px;" }, [
          supplierCard,
          receiverCard,
        ])
      );

      // Computed Timeline
      var timelineList = h("ul", { className: "timeline-list" });
      (d.timeline || []).forEach(function (ev) {
        timelineList.appendChild(
          h("li", { className: "timeline-item" }, [
            h("strong", { textContent: ev.label }),
            h("div", { className: "muted", style: "font-size: 14px;", textContent: ev.at_ist + " (mode: " + ev.mode + ")" }),
          ])
        );
      });
      viewRoot.appendChild(
        h("div", { className: "card" }, [
          h("h2", { textContent: "Timeline" }),
          timelineList,
        ])
      );
    } catch (err) {
      clearEl(viewRoot);
      showError(err.message);
    }
  }

  // Bind navigation & quick mic buttons
  document.querySelectorAll(".nav-btn[data-route]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      navigate(btn.getAttribute("data-route"));
    });
  });

  ["sidebar-quick-mic", "mobile-quick-mic"].forEach(function (btnId) {
    var el = document.getElementById(btnId);
    if (el) {
      el.addEventListener("click", function () {
        navigate("new", { autoStartMic: true });
      });
    }
  });

  updateNavHighlight();
  renderRoute();
})();
