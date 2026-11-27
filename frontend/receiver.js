/* Pakka Bol Standalone Receiver Page (/r/<token>) */

(function () {
  "use strict";

  var UI = window.PakkaUI;
  var el = UI.el;
  var clearEl = UI.clearEl;

  var root = document.getElementById("receiver-root");
  var errorBox = document.getElementById("receiver-error");
  var statusLive = document.getElementById("receiver-status");

  function getToken() {
    var parts = window.location.pathname.split("/").filter(Boolean);
    return parts.length >= 2 && parts[0] === "r" ? decodeURIComponent(parts[1]) : "";
  }

  function showError(msg) {
    clearEl(errorBox);
    if (!msg) {
      errorBox.hidden = true;
      return;
    }
    errorBox.hidden = false;
    errorBox.appendChild(
      UI.banner({
        tone: "error",
        title: "Check your response",
        text: msg,
      })
    );
  }

  function announce(msg) {
    if (statusLive) statusLive.textContent = msg;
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
      var err = new Error((data && data.error) || "Request failed (" + resp.status + ").");
      err.status = resp.status;
      throw err;
    }
    return data;
  }

  var token = getToken();
  var speechAvailable = Boolean(window.PakkaVoice && window.PakkaVoice.getSpeechRecognitionCtor());

  var localState = {
    delivery: null,
    mode: "LOADING", // LOADING, INVALID, ALREADY_RESPONDED, INITIAL, DISCREPANCY_FORM, CONFIRM_READBACK, SUBMITTED
    transcript: "",
    inputMode: "buttons",
    pendingOutcome: null,
    receivedQuantity: "",
    note: "",
    readbackText: "",
    unclearCount: 0,
    voiceFailCount: 0,
    showTypedFallback: !speechAvailable,
    listening: false,
    submitting: false,
    submittedResult: null,
  };

  function statusPillForReceiver() {
    if (localState.mode === "ALREADY_RESPONDED" && localState.delivery && localState.delivery.response) {
      var prevOut = localState.delivery.response.outcome;
      return el("span", {
        className: "pb-badge " + (prevOut === "confirmed" ? "pb-badge-ok" : "pb-badge-diff"),
      }, [
        UI.icon(prevOut === "confirmed" ? "check-circle" : "alert-triangle", 14),
        el("span", { textContent: "Response recorded" }),
      ]);
    }
    if (localState.mode === "SUBMITTED" && localState.submittedResult) {
      var subOut = localState.submittedResult.outcome;
      return el("span", {
        className: "pb-badge " + (subOut === "confirmed" ? "pb-badge-ok" : "pb-badge-diff"),
      }, [
        UI.icon(subOut === "confirmed" ? "check-circle" : "alert-triangle", 14),
        el("span", { textContent: "Response recorded" }),
      ]);
    }
    return el("span", { className: "pb-badge pb-badge-pending" }, [
      UI.icon("clock", 14),
      el("span", { textContent: "Awaiting your response" }),
    ]);
  }

  function deliverySummaryCard(d) {
    return el("div", { className: "pb-card" }, [
      el("div", { className: "pb-section-head", style: "margin-bottom: 12px;" }, [
        el("h1", { className: "pb-h2", textContent: "From " + d.supplier_name }),
        statusPillForReceiver(),
      ]),
      el("dl", { className: "pb-dl" }, [
        el("div", { className: "pb-dl-row" }, [
          el("dt", { className: "pb-dl-dt", textContent: "Customer" }),
          el("dd", { className: "pb-dl-dd", textContent: d.customer }),
        ]),
        el("div", { className: "pb-dl-row" }, [
          el("dt", { className: "pb-dl-dt", textContent: "Item" }),
          el("dd", { className: "pb-dl-dd", textContent: d.item }),
        ]),
        el("div", { className: "pb-dl-row" }, [
          el("dt", { className: "pb-dl-dt", textContent: "Quantity" }),
          el("dd", { className: "pb-dl-dd tabular", textContent: d.quantity + " " + d.unit }),
        ]),
        el("div", { className: "pb-dl-row" }, [
          el("dt", { className: "pb-dl-dt", textContent: "Amount" }),
          el("dd", { className: "pb-dl-dd tabular", textContent: UI.formatINR(d.amount) }),
        ]),
        el("div", { className: "pb-dl-row" }, [
          el("dt", { className: "pb-dl-dt", textContent: "Challan" }),
          el("dd", { className: "pb-dl-dd tabular", textContent: d.challan_number }),
        ]),
        el("div", { className: "pb-dl-row" }, [
          el("dt", { className: "pb-dl-dt", textContent: "Recorded" }),
          el("dd", { className: "pb-dl-dd" }, [UI.timeEl(d.created_at, true)]),
        ]),
      ]),
      el("p", {
        className: "pb-muted",
        style: "font-size: 13px; margin: 12px 0 0;",
        textContent: "This link does not verify who you are.",
      }),
    ]);
  }

  function startReceiverVoice(isConfirmReply) {
    if (!window.PakkaVoice) return;
    window.PakkaVoice.stopAll();
    showError("");
    localState.listening = true;
    announce("Listening for receiver response");
    render();

    window.PakkaVoice.listenOnce({
      onInterim: function (finalTxt, interimTxt) {
        var box = document.getElementById("receiver-transcript-box");
        if (box) box.textContent = (finalTxt + " " + interimTxt).trim();
      },
      onResult: function (finalTxt) {
        localState.listening = false;
        localState.voiceFailCount = 0;
        handleReceiverTranscript(finalTxt, "voice", isConfirmReply);
      },
      onError: function (errObj) {
        localState.listening = false;
        localState.voiceFailCount += 1;
        if (isConfirmReply) localState.unclearCount += 1;
        if (errObj.fatalToVoice || localState.voiceFailCount >= 2) {
          localState.showTypedFallback = true;
        }
        showError(errObj.message);
        render();
      },
    });
  }

  async function handleReceiverTranscript(text, inputMode, isConfirmReply) {
    showError("");
    localState.transcript = text;
    localState.inputMode = inputMode;

    try {
      var d = localState.delivery;
      var res = await apiFetch("/api/interpret-reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: text,
          fields: {
            customer: d.customer,
            quantity: d.quantity,
            unit: d.unit,
            received_quantity:
              localState.receivedQuantity !== "" ? Number(localState.receivedQuantity) : d.quantity,
            note: localState.note,
          },
          context: "receiver_confirm",
        }),
      });

      if (isConfirmReply) {
        if (res.intent === "confirm") {
          await submitResponse();
          return;
        }
        if (res.intent === "reject") {
          localState.mode = "DISCREPANCY_FORM";
          localState.unclearCount = 0;
          render();
          return;
        }
        if (res.intent === "discrepancy") {
          applyDiscrepancyFromReply(res, text, inputMode);
          return;
        }
        localState.unclearCount += 1;
        showError("Samajh nahi aaya. Say haan or tap a button below.");
        render();
        return;
      }

      if (res.intent === "confirm") {
        localState.pendingOutcome = "confirmed";
        localState.receivedQuantity = String(d.quantity);
        localState.note = "";
        localState.readbackText =
          d.customer + " ke " + d.quantity + " " + d.unit + " sahi mile. Kya ye sahi hai?";
        localState.mode = "CONFIRM_READBACK";
        announce(localState.readbackText);
        render();
        if (inputMode === "voice" && window.PakkaVoice) {
          window.PakkaVoice.speak(localState.readbackText, function () {
            setTimeout(function () {
              if (localState.mode === "CONFIRM_READBACK") {
                startReceiverVoice(true);
              }
            }, 300);
          });
        }
        return;
      }

      if (res.intent === "discrepancy") {
        applyDiscrepancyFromReply(res, text, inputMode);
        return;
      }

      localState.unclearCount += 1;
      showError("Samajh nahi aaya. Say 'maal mil gaya' or '20 aaye, 2 toote hue', or use the buttons below.");
      render();
    } catch (err) {
      showError(err.message);
      render();
    }
  }

  function applyDiscrepancyFromReply(res, text, inputMode) {
    var d = localState.delivery;
    localState.pendingOutcome = "discrepancy";
    localState.receivedQuantity = String(res.fields.received_quantity);
    localState.note = res.fields.note || text;
    localState.readbackText =
      res.readback_text ||
      localState.receivedQuantity + " " + d.unit + " mile (" + localState.note + "). Kya ye sahi hai?";
    localState.mode = "CONFIRM_READBACK";
    announce(localState.readbackText);
    render();
    if (inputMode === "voice" && window.PakkaVoice) {
      window.PakkaVoice.speak(localState.readbackText, function () {
        setTimeout(function () {
          if (localState.mode === "CONFIRM_READBACK") {
            startReceiverVoice(true);
          }
        }, 300);
      });
    }
  }

  async function submitResponse() {
    if (localState.submitting) return;
    showError("");
    var qty = parseInt(localState.receivedQuantity, 10);
    if (isNaN(qty) || qty < 0) {
      showError("Please enter a valid received quantity (0 or more).");
      return;
    }

    localState.submitting = true;
    render();
    try {
      var res = await apiFetch("/api/receiver/" + encodeURIComponent(token) + "/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          outcome: localState.pendingOutcome,
          received_quantity: qty,
          note: localState.note.trim() || null,
          transcript: localState.transcript.trim() || null,
          input_mode: localState.inputMode,
        }),
      });
      localState.submitting = false;
      localState.submittedResult = res;
      localState.mode = "SUBMITTED";
      announce("Response recorded");
      render();
      if (window.PakkaVoice) {
        window.PakkaVoice.speak("Dhanyavaad. Aapka jawab record ho gaya hai.");
      }
    } catch (err) {
      localState.submitting = false;
      showError(err.message);
      render();
    }
  }

  function render() {
    clearEl(root);

    if (localState.mode === "LOADING") {
      root.appendChild(UI.skeletonRows(5));
      return;
    }

    if (localState.mode === "INVALID") {
      root.appendChild(
        el("div", { className: "pb-card" }, [
          el("h1", { className: "pb-h2", style: "margin-bottom: 8px;", textContent: "Link not found" }),
          el("p", {
            className: "pb-muted",
            style: "margin: 0;",
            textContent: "This delivery link is invalid or unavailable.",
          }),
        ])
      );
      return;
    }

    var d = localState.delivery;
    root.appendChild(deliverySummaryCard(d));

    if (localState.mode === "ALREADY_RESPONDED") {
      var prev = d.response;
      root.appendChild(
        el("div", { className: "pb-card" }, [
          el("div", { className: "pb-section-head", style: "margin-bottom: 8px;" }, [
            el("h2", { className: "pb-h2", textContent: "Already responded" }),
            UI.icon("lock", 18),
          ]),
          el("p", {
            className: "pb-muted",
            textContent: "This response can't be changed.",
          }),
          prev
            ? el("div", {}, [
                el("p", {}, [
                  el("strong", { textContent: "Outcome: " }),
                  prev.outcome === "confirmed" ? "Receiver confirmed" : "Difference reported",
                ]),
                el("p", { className: "tabular" }, [
                  el("strong", { textContent: "Received quantity: " }),
                  prev.received_quantity + " " + d.unit,
                ]),
                prev.note ? el("p", {}, [el("strong", { textContent: "Note: " }), prev.note]) : null,
                el("p", { style: "margin-bottom: 0;" }, [
                  el("strong", { textContent: "Recorded at: " }),
                  UI.timeEl(prev.responded_at, true),
                ]),
              ])
            : null,
        ])
      );
      return;
    }

    if (localState.mode === "SUBMITTED" && localState.submittedResult) {
      var r = localState.submittedResult;
      root.appendChild(
        el("div", { className: "pb-card" }, [
          UI.banner({
            tone: r.outcome === "confirmed" ? "success" : "error",
            title: "Response recorded",
            text: "Dhanyavaad. This response can't be changed.",
          }),
          el("p", {}, [
            el("strong", { textContent: "Outcome: " }),
            r.outcome === "confirmed" ? "Receiver confirmed" : "Difference reported",
          ]),
          el("p", { className: "tabular" }, [
            el("strong", { textContent: "Received quantity: " }),
            r.received_quantity + " " + d.unit,
          ]),
          r.note ? el("p", { style: "margin-bottom: 0;" }, [el("strong", { textContent: "Note: " }), r.note]) : null,
        ])
      );
      return;
    }

    if (localState.mode === "CONFIRM_READBACK") {
      root.appendChild(
        el("div", { className: "pb-card" }, [
          el("div", { className: "pb-section-head", style: "margin-bottom: 8px;" }, [
            el("h2", { className: "pb-h2", textContent: "Check before saving" }),
            UI.iconButton({
              iconName: "volume",
              label: "Hear again",
              onClick: function () {
                if (window.PakkaVoice) window.PakkaVoice.speak(localState.readbackText);
              },
            }),
          ]),
          el("p", {
            style: "font-size: 18px; font-weight: 500; margin-bottom: 16px;",
            textContent: localState.readbackText,
          }),
          el("div", { className: "btn-row", style: "flex-direction: column; align-items: stretch;" }, [
            UI.button({
              label: localState.submitting ? "Saving response…" : "Haan, sahi hai",
              variant: "primary",
              iconName: "check-circle",
              full: true,
              busy: localState.submitting,
              onClick: submitResponse,
            }),
            UI.button({
              label: "Nahi, badlo",
              variant: "secondary",
              iconName: "pencil",
              full: true,
              onClick: function () {
                if (window.PakkaVoice) window.PakkaVoice.stopAll();
                localState.mode = "DISCREPANCY_FORM";
                render();
              },
            }),
            speechAvailable
              ? UI.button({
                  label: localState.listening ? "Listening…" : "Speak Haan or Nahi",
                  variant: "ghost",
                  iconName: "mic",
                  full: true,
                  onClick: function () {
                    startReceiverVoice(true);
                  },
                })
              : null,
          ]),
        ])
      );
      return;
    }

    if (localState.mode === "DISCREPANCY_FORM") {
      var qtyInput = el("input", {
        id: "disc-qty",
        type: "number",
        min: "0",
        className: "pb-input",
        value: localState.receivedQuantity,
      });
      var mathPreview = el("div", {
        className: "pb-muted tabular",
        style: "margin-top: 6px; font-size: 14px;",
      });
      function updateMathPreview() {
        var n = parseInt(qtyInput.value, 10);
        if (isNaN(n) || n < 0) {
          mathPreview.textContent = "";
          return;
        }
        var diff = n - d.quantity;
        var diffStr = diff >= 0 ? "+" + diff : String(diff);
        mathPreview.textContent = "Supplied " + d.quantity + " " + d.unit + " → You received " + n + " (" + diffStr + ")";
      }
      qtyInput.addEventListener("input", updateMathPreview);
      updateMathPreview();

      var noteInput = el("textarea", {
        id: "disc-note",
        className: "pb-textarea",
        placeholder: "e.g. 2 boxes toote hue mile, ya maal nahi aaya",
      });
      noteInput.value = localState.note;

      root.appendChild(
        el("div", { className: "pb-card" }, [
          el("h2", { className: "pb-h2", style: "margin-bottom: 12px;", textContent: "Report a difference" }),
          el("div", { className: "form-group" }, [
            el("label", {
              for: "disc-qty",
              textContent: "Received quantity (expected " + d.quantity + " " + d.unit + ")",
            }),
            qtyInput,
            mathPreview,
          ]),
          el("div", { className: "form-group" }, [
            el("label", { for: "disc-note", textContent: "Note (what was damaged or missing)" }),
            noteInput,
          ]),
          el("div", { className: "btn-row" }, [
            UI.button({
              label: "Review and confirm",
              variant: "primary",
              onClick: function () {
                localState.pendingOutcome = "discrepancy";
                localState.receivedQuantity = qtyInput.value;
                localState.note = noteInput.value;
                if (localState.inputMode !== "voice") {
                  localState.inputMode = "typed";
                }
                var n = parseInt(localState.receivedQuantity, 10) || 0;
                var diff = n - d.quantity;
                var diffStr = diff >= 0 ? "+" + diff : String(diff);
                localState.readbackText =
                  "Supplied " + d.quantity + " " + d.unit + " mein se " + n + " mile (" + diffStr + ")" +
                  (localState.note ? ", note: " + localState.note : "") +
                  ". Kya ye sahi hai?";
                localState.mode = "CONFIRM_READBACK";
                render();
              },
            }),
            UI.button({
              label: "Back",
              variant: "secondary",
              onClick: function () {
                localState.mode = "INITIAL";
                render();
              },
            }),
          ]),
        ])
      );
      return;
    }

    // INITIAL MODE: Voice Block First, then Two Stacked Buttons, then Typed Fallback
    var ringKids = [];
    if (localState.listening) {
      ringKids.push(el("span", { className: "pulse-ring", "aria-hidden": "true" }));
      ringKids.push(el("span", { className: "pulse-ring pulse-ring-2", "aria-hidden": "true" }));
    }
    ringKids.push(
      el(
        "button",
        {
          type: "button",
          className: "mic-hero-btn receiver-mic-btn" + (localState.listening ? " is-listening" : ""),
          "aria-label": localState.listening ? "Tap to stop" : "Tap to speak response",
          onClick: function () {
            startReceiverVoice(false);
          },
        },
        [UI.icon(localState.listening ? "stop" : "mic", 32)]
      )
    );

    var actionSubpanel = el("div", { className: "pb-subpanel", style: "text-align: left;" }, [
      el("h2", { className: "pb-h2", style: "margin-bottom: 12px;", textContent: "Or choose an option" }),
      el("div", { style: "display: flex; flex-direction: column; gap: 12px;" }, [
        UI.button({
          label: "Received correctly / माल सही मिला",
          variant: "primary",
          iconName: "check-circle",
          full: true,
          onClick: function () {
            localState.pendingOutcome = "confirmed";
            localState.receivedQuantity = String(d.quantity);
            localState.note = "";
            localState.inputMode = "buttons";
            localState.readbackText =
              d.quantity + " " + d.unit + " sahi mile. Kya ye sahi hai?";
            localState.mode = "CONFIRM_READBACK";
            render();
          },
        }),
        UI.button({
          label: "Report a difference / कुछ गड़बड़ है",
          variant: "secondary",
          iconName: "alert-triangle",
          full: true,
          onClick: function () {
            localState.pendingOutcome = "discrepancy";
            localState.receivedQuantity = String(d.quantity);
            localState.inputMode = "buttons";
            localState.mode = "DISCREPANCY_FORM";
            render();
          },
        }),
        UI.button({
          label: localState.showTypedFallback ? "Hide typed input" : "Type response instead",
          variant: "ghost",
          iconName: "keyboard",
          full: true,
          onClick: function () {
            localState.showTypedFallback = !localState.showTypedFallback;
            render();
          },
        }),
      ]),
    ]);

    if (localState.showTypedFallback) {
      var typedBox = el("textarea", {
        id: "receiver-typed-input",
        className: "pb-textarea",
        placeholder: "Type e.g. 'maal mil gaya' or '18 boxes aaye, 2 toote hue'",
      });
      typedBox.value = localState.transcript;

      actionSubpanel.appendChild(
        el("div", { className: "pb-subpanel" }, [
          el("div", { className: "form-group" }, [
            el("label", { for: "receiver-typed-input", textContent: "Type your response" }),
            typedBox,
          ]),
          UI.button({
            label: "Understand response",
            variant: "primary",
            full: true,
            onClick: function () {
              var val = typedBox.value.trim();
              if (!val) {
                showError("Please type your response.");
                return;
              }
              handleReceiverTranscript(val, "typed", false);
            },
          }),
        ])
      );
    }

    root.appendChild(
      el("div", { className: "pb-card" }, [
        el("div", { className: "pb-voice-state-row" }, [
          el("h2", { className: "pb-h2", textContent: "Your response" }),
          UI.voiceStateBadge(localState.listening ? "listening" : "ready"),
        ]),
        el("div", { className: "mic-stage" }, [
          el("div", { className: "mic-ring-wrap" }, ringKids),
          el("div", {
            className: "pb-h2",
            textContent: localState.listening ? "Listening… speak now" : "Tap to speak",
          }),
          el("p", {
            className: "pb-muted",
            style: "margin-top: 4px; font-size: var(--t-meta);",
            textContent: "Say 'maal mil gaya', or tell us what was different.",
          }),
          el("p", {
            className: "pb-muted",
            style: "font-size: var(--t-meta); margin-bottom: 0;",
            textContent: "Audio isn't stored. Your browser's speech service processes it.",
          }),
          el("div", { className: "transcript-block" }, [
            el("div", { className: "transcript-label", textContent: "What we heard" }),
            el("div", {
              id: "receiver-transcript-box",
              className: "transcript-text" + (!localState.transcript ? " pb-muted" : ""),
              "aria-live": "polite",
              textContent: localState.transcript || "Spoken words will appear here.",
            }),
          ]),
        ]),
        actionSubpanel,
      ])
    );
  }

  async function init() {
    if (!token) {
      localState.mode = "INVALID";
      render();
      return;
    }
    try {
      var d = await apiFetch("/api/receiver/" + encodeURIComponent(token));
      localState.delivery = d;
      localState.mode = d.already_responded ? "ALREADY_RESPONDED" : "INITIAL";
      render();
    } catch (_err) {
      localState.mode = "INVALID";
      render();
    }
  }

  init();
})();
