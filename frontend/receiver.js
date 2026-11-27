/* Pakka Bol Standalone Receiver Page (/r/<token>) */

(function () {
  "use strict";

  var root = document.getElementById("receiver-root");
  var errorBox = document.getElementById("receiver-error");

  function getToken() {
    var parts = window.location.pathname.split("/").filter(Boolean);
    return parts.length >= 2 && parts[0] === "r" ? decodeURIComponent(parts[1]) : "";
  }

  function clearEl(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function h(tag, attrs, children) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (k === "className") el.className = v;
        else if (k === "textContent") el.textContent = v;
        else if (k === "hidden") el.hidden = Boolean(v);
        else if (k === "disabled") el.disabled = Boolean(v);
        else if (k.indexOf("on") === 0 && typeof v === "function") {
          el.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (v !== null && v !== undefined) {
          el.setAttribute(k, String(v));
        }
      });
    }
    if (children !== undefined && children !== null) {
      var list = Array.isArray(children) ? children : [children];
      list.forEach(function (c) {
        if (c === null || c === undefined) return;
        if (typeof c === "string" || typeof c === "number") {
          el.appendChild(document.createTextNode(String(c)));
        } else {
          el.appendChild(c);
        }
      });
    }
    return el;
  }

  function showError(msg) {
    if (!msg) {
      errorBox.hidden = true;
      errorBox.textContent = "";
      return;
    }
    errorBox.textContent = msg;
    errorBox.hidden = false;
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
    submittedResult: null,
  };

  function deliverySummaryCard(d) {
    return h("div", { className: "card" }, [
      h("h1", { textContent: "Delivery details / डिलीवरी विवरण" }),
      h("div", {
        className: "banner banner-info",
        textContent: "This link does not verify who you are.",
      }),
      h("p", {}, [h("strong", { textContent: "Supplier: " }), d.supplier_name]),
      h("p", {}, [h("strong", { textContent: "Customer: " }), d.customer]),
      h("p", {}, [h("strong", { textContent: "Goods: " }), d.quantity + " " + d.unit + " (" + d.item + ")"]),
      h("p", {}, [
        h("strong", { textContent: "Amount: " }),
        "Rs. " + Number(d.amount).toLocaleString("en-IN"),
      ]),
      h("p", {}, [h("strong", { textContent: "Challan number: " }), d.challan_number]),
      h("p", { style: "margin-bottom: 0;" }, [
        h("strong", { textContent: "Recorded at: " }),
        d.created_at_ist,
      ]),
    ]);
  }

  function startReceiverVoice(isConfirmReply) {
    if (!window.PakkaVoice) return;
    window.PakkaVoice.stopAll();
    showError("");
    localState.listening = true;
    render();

    window.PakkaVoice.listenOnce({
      onInterim: function (txt) {
        var box = document.getElementById("receiver-transcript-box");
        if (box) box.textContent = txt;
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
      var context = isConfirmReply ? "receiver_confirm" : "receiver_confirm";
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
          context: context,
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
        showError("Samajh nahi aaya. Haan bolein ya neeche button dabayein.");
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
      showError("Samajh nahi aaya. 'Maal mil gaya' ya '20 aaye, 2 toote hue' bolein, ya neeche buttons use karein.");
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
    showError("");
    var d = localState.delivery;
    var qty = parseInt(localState.receivedQuantity, 10);
    if (isNaN(qty) || qty < 0) {
      showError("Please enter a valid received quantity (0 or more).");
      return;
    }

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
      localState.submittedResult = res;
      localState.mode = "SUBMITTED";
      render();
      if (window.PakkaVoice) {
        window.PakkaVoice.speak("Dhanyavaad. Aapka jawab record ho gaya hai.");
      }
    } catch (err) {
      showError(err.message);
    }
  }

  function render() {
    clearEl(root);

    if (localState.mode === "LOADING") {
      root.appendChild(h("p", { className: "muted", textContent: "Loading delivery details..." }));
      return;
    }

    if (localState.mode === "INVALID") {
      root.appendChild(
        h("div", { className: "card" }, [
          h("h1", { textContent: "Link not found" }),
          h("p", {
            className: "muted",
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
        h("div", { className: "card" }, [
          h("h2", { textContent: "Already responded" }),
          h("p", {
            className: "muted",
            textContent: "A response has already been recorded for this delivery. No further changes are allowed.",
          }),
          prev
            ? h("div", {}, [
                h("p", {}, [
                  h("strong", { textContent: "Outcome: " }),
                  prev.outcome === "confirmed" ? "Confirmed" : "Difference reported",
                ]),
                h("p", {}, [
                  h("strong", { textContent: "Received quantity: " }),
                  prev.received_quantity + " " + d.unit,
                ]),
                prev.note ? h("p", {}, [h("strong", { textContent: "Note: " }), prev.note]) : null,
                h("p", {}, [h("strong", { textContent: "Responded at: " }), prev.responded_at_ist]),
              ])
            : null,
        ])
      );
      return;
    }

    if (localState.mode === "SUBMITTED" && localState.submittedResult) {
      var r = localState.submittedResult;
      root.appendChild(
        h("div", { className: "card" }, [
          h("div", {
            className: "banner banner-success",
            textContent: "Dhanyavaad! Your response has been recorded.",
          }),
          h("p", {}, [
            h("strong", { textContent: "Recorded outcome: " }),
            r.outcome === "confirmed" ? "Maal sahi mila (Confirmed)" : "Difference reported",
          ]),
          h("p", {}, [
            h("strong", { textContent: "Received quantity: " }),
            r.received_quantity + " " + d.unit,
          ]),
          r.note ? h("p", {}, [h("strong", { textContent: "Note: " }), r.note]) : null,
        ])
      );
      return;
    }

    if (localState.mode === "CONFIRM_READBACK") {
      root.appendChild(
        h("div", { className: "card" }, [
          h("h2", { textContent: "Confirm your response / पुष्टि करें" }),
          h("p", {
            style: "font-size: 18px; font-weight: 600;",
            textContent: localState.readbackText,
          }),
          h("div", { className: "btn-row" }, [
            h("button", {
              type: "button",
              className: "btn btn-success",
              textContent: "Haan — Confirm & Submit",
              onClick: submitResponse,
            }),
            h("button", {
              type: "button",
              className: "btn btn-danger",
              textContent: "Nahi — Change answer",
              onClick: function () {
                if (window.PakkaVoice) window.PakkaVoice.stopAll();
                localState.mode = "DISCREPANCY_FORM";
                render();
              },
            }),
            speechAvailable
              ? h("button", {
                  type: "button",
                  className: "btn",
                  textContent: localState.listening ? "Listening..." : "Speak Haan / Nahi",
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
      var qtyInput = h("input", {
        id: "disc-qty",
        type: "number",
        min: "0",
        className: "input",
        value: localState.receivedQuantity,
      });
      var noteInput = h("textarea", {
        id: "disc-note",
        className: "textarea",
        placeholder: "e.g. 2 boxes toote hue mile, ya maal nahi aaya",
      });
      noteInput.value = localState.note;

      root.appendChild(
        h("div", { className: "card" }, [
          h("h2", { textContent: "Report a difference / अंतर बताएं" }),
          h("div", { className: "form-group" }, [
            h("label", {
              for: "disc-qty",
              textContent: "Received quantity (expected " + d.quantity + " " + d.unit + ")",
            }),
            qtyInput,
          ]),
          h("div", { className: "form-group" }, [
            h("label", { for: "disc-note", textContent: "Note / क्या गड़बड़ है?" }),
            noteInput,
          ]),
          h("div", { className: "btn-row" }, [
            h("button", {
              type: "button",
              className: "btn btn-primary",
              textContent: "Review & Confirm",
              onClick: function () {
                localState.pendingOutcome = "discrepancy";
                localState.receivedQuantity = qtyInput.value;
                localState.note = noteInput.value;
                if (localState.inputMode !== "voice") {
                  localState.inputMode = "typed";
                }
                localState.readbackText =
                  localState.receivedQuantity +
                  " " +
                  d.unit +
                  " mile" +
                  (localState.note ? " (" + localState.note + ")" : "") +
                  ". Kya ye sahi hai?";
                localState.mode = "CONFIRM_READBACK";
                render();
              },
            }),
            h("button", {
              type: "button",
              className: "btn",
              textContent: "Back",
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

    // INITIAL MODE: Prominent Mic + Large Buttons + Typed Fallback
    root.appendChild(
      h("div", { className: "card mic-hero" }, [
        h("button", {
          type: "button",
          className: "mic-btn" + (localState.listening ? " is-listening" : ""),
          textContent: localState.listening ? "Listening..." : "Bolkar batayein",
          "aria-label": "Speak receiver response",
          onClick: function () {
            startReceiverVoice(false);
          },
        }),
        h("div", {
          className: "mic-state-label",
          textContent: localState.listening ? "Listening..." : "Speak or tap below",
        }),
        h("p", {
          className: "muted",
          textContent:
            "Say 'Maal mil gaya' OR '22 boxes mein se 20 aaye, 2 toote hue' OR 'Nahi mila'.",
        }),
        h(
          "div",
          {
            id: "receiver-transcript-box",
            className: "transcript-box",
            "aria-live": "polite",
          },
          localState.transcript || "Spoken words will appear here..."
        ),
      ])
    );

    root.appendChild(
      h("div", { className: "card" }, [
        h("h2", { textContent: "Or choose an option" }),
        h("div", { className: "btn-row" }, [
          h("button", {
            type: "button",
            className: "btn btn-success",
            style: "flex: 1;",
            textContent: "Maal sahi mila (Confirm)",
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
          h("button", {
            type: "button",
            className: "btn btn-danger",
            style: "flex: 1;",
            textContent: "Kuch gadbad hai (Report difference)",
            onClick: function () {
              localState.pendingOutcome = "discrepancy";
              localState.receivedQuantity = String(d.quantity);
              localState.inputMode = "buttons";
              localState.mode = "DISCREPANCY_FORM";
              render();
            },
          }),
        ]),
        h("div", { style: "margin-top: 12px;" }, [
          h("button", {
            type: "button",
            className: "btn-link",
            textContent: localState.showTypedFallback ? "Hide typed box" : "Type response instead",
            onClick: function () {
              localState.showTypedFallback = !localState.showTypedFallback;
              render();
            },
          }),
        ]),
      ])
    );

    if (localState.showTypedFallback) {
      var typedBox = h("textarea", {
        id: "receiver-typed-input",
        className: "textarea",
        placeholder: "Type e.g. 'maal mil gaya' or '20 aaye, 2 toote hue'",
      });
      typedBox.value = localState.transcript;

      root.appendChild(
        h("div", { className: "card" }, [
          h("div", { className: "form-group" }, [
            h("label", { for: "receiver-typed-input", textContent: "Type your response" }),
            typedBox,
          ]),
          h("button", {
            type: "button",
            className: "btn btn-primary",
            textContent: "Submit typed response",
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
