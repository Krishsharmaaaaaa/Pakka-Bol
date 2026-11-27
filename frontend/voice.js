/* Pakka Bol Voice Engine & Supplier New-Delivery State Machine */

(function () {
  "use strict";

  var SAMPLE_SENTENCE =
    "Ramesh Traders ko 20 boxes deliver kiye, amount 12,000 rupees, challan number 104";

  var activeRecognition = null;
  var activeSilenceTimer = null;
  var activeSpeakTimer = null;
  var activeDelayTimer = null;

  function getSpeechRecognitionCtor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  function stopAll() {
    if (activeDelayTimer) {
      clearTimeout(activeDelayTimer);
      activeDelayTimer = null;
    }
    if (activeSilenceTimer) {
      clearTimeout(activeSilenceTimer);
      activeSilenceTimer = null;
    }
    if (activeSpeakTimer) {
      clearTimeout(activeSpeakTimer);
      activeSpeakTimer = null;
    }
    if (activeRecognition) {
      try {
        activeRecognition.abort();
      } catch (_e) {
        // Ignore abort errors
      }
      activeRecognition = null;
    }
    if (window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch (_e) {
        // Ignore cancel errors
      }
    }
  }

  function hasSynthesisVoice() {
    if (!window.speechSynthesis || typeof window.SpeechSynthesisUtterance === "undefined") {
      return false;
    }
    return true;
  }

  function pickHindiOrDefaultVoice() {
    if (!window.speechSynthesis || typeof window.speechSynthesis.getVoices !== "function") {
      return null;
    }
    var voices = window.speechSynthesis.getVoices() || [];
    for (var i = 0; i < voices.length; i += 1) {
      if (voices[i].lang && voices[i].lang.toLowerCase().indexOf("hi-in") === 0) {
        return voices[i];
      }
    }
    for (var j = 0; j < voices.length; j += 1) {
      if (voices[j].lang && voices[j].lang.toLowerCase().indexOf("hi") === 0) {
        return voices[j];
      }
    }
    return null;
  }

  function speak(text, onDone) {
    var finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      if (activeSpeakTimer) {
        clearTimeout(activeSpeakTimer);
        activeSpeakTimer = null;
      }
      if (typeof onDone === "function") {
        onDone();
      }
    }

    if (!hasSynthesisVoice() || !text) {
      finish();
      return false;
    }

    try {
      window.speechSynthesis.cancel();
      var utt = new window.SpeechSynthesisUtterance(text);
      var voice = pickHindiOrDefaultVoice();
      if (voice) {
        utt.voice = voice;
        utt.lang = voice.lang;
      } else {
        utt.lang = "hi-IN";
      }
      utt.rate = 0.98;
      utt.onend = finish;
      utt.onerror = finish;
      // Guard against onend never firing in some browsers
      activeSpeakTimer = setTimeout(finish, 8000);
      window.speechSynthesis.speak(utt);
      return true;
    } catch (_e) {
      finish();
      return false;
    }
  }

  function mapSpeechError(code) {
    if (code === "not-allowed" || code === "service-not-allowed") {
      return {
        code: code,
        fatalToVoice: true,
        message:
          "Microphone permission denied. Click the lock/camera icon in your browser address bar to allow the mic, or use Type instead below.",
      };
    }
    if (code === "audio-capture") {
      return {
        code: code,
        fatalToVoice: true,
        message: "No working microphone found. Switched to typed fallback.",
      };
    }
    if (code === "network") {
      return {
        code: code,
        fatalToVoice: true,
        message:
          "Browser speech recognition requires an internet connection and could not reach the speech service. Switched to typed fallback.",
      };
    }
    if (code === "no-speech" || code === "aborted") {
      return {
        code: "no-speech",
        fatalToVoice: false,
        message: "Awaaz saaf nahi aayi, dobara boliye.",
      };
    }
    return {
      code: code || "unknown",
      fatalToVoice: false,
      message: "Speech recognition could not complete (" + (code || "error") + "). Dobara boliye ya type karein.",
    };
  }

  function listenOnce(opts) {
    var Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      opts.onError({
        code: "unsupported",
        fatalToVoice: true,
        message:
          "Speech recognition is not supported in this browser (Chrome/Edge recommended). Use Type instead below.",
      });
      return;
    }

    // Cancel any ongoing TTS before opening the mic
    if (window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch (_e) {
        // ignore
      }
    }

    var lang = opts.lang || "hi-IN";
    var settled = false;
    var finalText = "";
    var interimText = "";
    var retriedEn = Boolean(opts._retriedEn);

    var rec = new Ctor();
    activeRecognition = rec;
    rec.lang = lang;
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    function clearTimers() {
      if (activeSilenceTimer) {
        clearTimeout(activeSilenceTimer);
        activeSilenceTimer = null;
      }
    }

    // 6-second silence guard
    activeSilenceTimer = setTimeout(function () {
      if (settled) return;
      settled = true;
      try {
        rec.abort();
      } catch (_e) {
        // ignore
      }
      activeRecognition = null;
      opts.onError(mapSpeechError("no-speech"));
    }, 6000);

    rec.onresult = function (event) {
      interimText = "";
      for (var i = event.resultIndex; i < event.results.length; i += 1) {
        var r = event.results[i];
        var chunk = r[0] && r[0].transcript ? r[0].transcript : "";
        if (r.isFinal) {
          finalText += (finalText ? " " : "") + chunk;
        } else {
          interimText += chunk;
        }
      }
      // Reset silence timer when speech arrives
      clearTimers();
      activeSilenceTimer = setTimeout(function () {
        if (settled) return;
        settled = true;
        try {
          rec.stop();
        } catch (_e) {
          // ignore
        }
      }, 6000);

      if (typeof opts.onInterim === "function") {
        opts.onInterim((finalText + " " + interimText).trim());
      }
    };

    rec.onerror = function (event) {
      if (settled) return;
      var errCode = event && event.error ? event.error : "unknown";
      if (errCode === "language-not-supported" && !retriedEn) {
        settled = true;
        clearTimers();
        activeRecognition = null;
        listenOnce({
          lang: "en-IN",
          _retriedEn: true,
          onInterim: opts.onInterim,
          onResult: opts.onResult,
          onError: opts.onError,
        });
        return;
      }
      settled = true;
      clearTimers();
      activeRecognition = null;
      opts.onError(mapSpeechError(errCode));
    };

    rec.onend = function () {
      if (settled) return;
      settled = true;
      clearTimers();
      activeRecognition = null;
      var combined = (finalText || interimText).trim();
      if (!combined) {
        opts.onError(mapSpeechError("no-speech"));
      } else {
        opts.onResult(combined);
      }
    };

    try {
      rec.start();
    } catch (_e) {
      settled = true;
      clearTimers();
      activeRecognition = null;
      opts.onError(mapSpeechError("audio-capture"));
    }
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (k === "className") node.className = v;
        else if (k === "textContent") node.textContent = v;
        else if (k === "hidden") node.hidden = Boolean(v);
        else if (k === "disabled") node.disabled = Boolean(v);
        else if (k.indexOf("on") === 0 && typeof v === "function") {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (v !== null && v !== undefined) {
          node.setAttribute(k, String(v));
        }
      });
    }
    if (children !== undefined && children !== null) {
      var list = Array.isArray(children) ? children : [children];
      list.forEach(function (c) {
        if (c === null || c === undefined) return;
        if (typeof c === "string" || typeof c === "number") {
          node.appendChild(document.createTextNode(String(c)));
        } else {
          node.appendChild(c);
        }
      });
    }
    return node;
  }

  function mountSupplierFlow(container, deps) {
    stopAll();

    var speechAvailable = Boolean(getSpeechRecognitionCtor());
    var localState = {
      phase: "READY", // READY, LISTENING, PROCESSING, ASKING_MISSING, READBACK, LISTENING_FOR_CONFIRMATION, CONFIRMED, SAVING, SAVED, FAILED
      transcript: "",
      inputMode: speechAvailable ? "voice" : "typed",
      fields: {
        customer: "",
        item: "",
        quantity: "",
        unit: "boxes",
        amount: "",
        challan_number: "",
      },
      missing: [],
      needsCheck: [],
      readbackText: "",
      askingField: null,
      voiceFailCount: 0,
      unclearConfirmCount: 0,
      showTypedPanel: !speechAvailable,
      editingField: null,
      errorMsg: "",
      savedRecord: null,
      ttsAvailable: hasSynthesisVoice(),
    };

    var STATE_DISPLAY = {
      READY: "Ready",
      LISTENING: "Listening",
      PROCESSING: "Processing",
      ASKING_MISSING: "Needs correction",
      READBACK: "Awaiting confirmation",
      LISTENING_FOR_CONFIRMATION: "Awaiting confirmation",
      CONFIRMED: "Saving",
      SAVING: "Saving",
      SAVED: "Saved",
      FAILED: "Failed",
    };

    var MISSING_PROMPTS = {
      amount: "Amount kitna hai?",
      challan_number: "Challan number kya hai?",
      customer: "Customer ka naam kya hai?",
      quantity: "Quantity aur unit kya hai?",
    };

    function getMissingFields() {
      var list = [];
      if (!String(localState.fields.customer || "").trim()) list.push("customer");
      if (!Number(localState.fields.quantity) || Number(localState.fields.quantity) <= 0) list.push("quantity");
      if (!Number(localState.fields.amount) || Number(localState.fields.amount) <= 0) list.push("amount");
      if (!String(localState.fields.challan_number || "").trim()) list.push("challan_number");
      return list;
    }

    function buildClientReadback() {
      var f = localState.fields;
      var parts = [];
      if (f.customer) parts.push(f.customer);
      if (f.quantity && f.unit) parts.push(f.quantity + " " + f.unit);
      if (f.amount) parts.push(Number(f.amount).toLocaleString("en-IN") + " rupees");
      if (f.challan_number) parts.push("challan number " + f.challan_number);
      return parts.join(", ") + ". Kya ye sahi hai?";
    }

    function afterReadbackSpeak(text, thenListenFn) {
      localState.readbackText = text;
      render();
      speak(text, function () {
        if (typeof thenListenFn === "function") {
          activeDelayTimer = setTimeout(thenListenFn, 300);
        }
      });
    }

    function handleVoiceFailure(errObj) {
      localState.voiceFailCount += 1;
      localState.errorMsg = errObj.message;
      if (errObj.fatalToVoice || localState.voiceFailCount >= 2) {
        localState.showTypedPanel = true;
        if (localState.inputMode === "voice") {
          localState.inputMode = "typed";
        }
      }
      if (localState.phase === "LISTENING_FOR_CONFIRMATION") {
        localState.unclearConfirmCount += 1;
        localState.phase = "READBACK";
      } else {
        localState.phase = "FAILED";
      }
      render();
      if (errObj.code === "no-speech" && !errObj.fatalToVoice) {
        speak("Awaaz saaf nahi aayi, dobara boliye.");
      }
    }

    function startInitialListening() {
      stopAll();
      localState.errorMsg = "";
      localState.phase = "LISTENING";
      localState.inputMode = "voice";
      render();
      listenOnce({
        onInterim: function (txt) {
          localState.transcript = txt;
          var box = document.getElementById("live-transcript-box");
          if (box) box.textContent = txt;
        },
        onResult: function (finalTxt) {
          localState.transcript = finalTxt;
          localState.voiceFailCount = 0;
          processFullTranscript(finalTxt, "voice");
        },
        onError: handleVoiceFailure,
      });
    }

    async function processFullTranscript(text, mode) {
      localState.phase = "PROCESSING";
      localState.errorMsg = "";
      localState.inputMode = mode;
      localState.transcript = text;
      render();

      try {
        var parsed = await deps.apiFetch("/api/parse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: text }),
        });

        var f = parsed.fields || {};
        localState.fields = {
          customer: f.customer || "",
          item: f.item || f.unit || "",
          quantity: f.quantity !== null && f.quantity !== undefined ? String(f.quantity) : "",
          unit: f.unit || "boxes",
          amount: f.amount !== null && f.amount !== undefined ? String(f.amount) : "",
          challan_number: f.challan_number || "",
        };
        localState.missing = parsed.missing || getMissingFields();
        localState.needsCheck = parsed.needs_check || [];
        localState.readbackText = parsed.readback_text || "";

        advanceAfterExtraction(mode === "voice");
      } catch (err) {
        localState.phase = "FAILED";
        localState.errorMsg = err.message;
        render();
      }
    }

    function advanceAfterExtraction(allowVoicePrompt) {
      var missing = getMissingFields();
      localState.missing = missing;

      if (missing.length > 0) {
        var nextField = missing[0];
        localState.askingField = nextField;
        localState.phase = "ASKING_MISSING";
        var promptText = MISSING_PROMPTS[nextField] || (nextField + " kya hai?");
        localState.readbackText = promptText;
        render();

        if (allowVoicePrompt && speechAvailable && localState.voiceFailCount < 2) {
          speak(promptText, function () {
            activeDelayTimer = setTimeout(function () {
              listenForMissingField(nextField);
            }, 300);
          });
        }
        return;
      }

      // Complete -> Readback & Confirm
      localState.askingField = null;
      localState.phase = "READBACK";
      var rb = buildClientReadback();
      if (allowVoicePrompt && speechAvailable && localState.voiceFailCount < 2) {
        afterReadbackSpeak(rb, startConfirmationListening);
      } else {
        localState.readbackText = rb;
        render();
      }
    }

    function listenForMissingField(fieldName) {
      if (localState.phase !== "ASKING_MISSING") return;
      listenOnce({
        onInterim: function (txt) {
          var box = document.getElementById("live-transcript-box");
          if (box) box.textContent = localState.transcript + " | " + txt;
        },
        onResult: async function (answer) {
          localState.transcript = (localState.transcript ? localState.transcript + ". " : "") + answer;
          // Construct an edit or contextual parse
          if (fieldName === "amount") {
            var res = await deps.apiFetch("/api/interpret-reply", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                text: "amount " + answer + " karo",
                fields: localState.fields,
                context: "supplier_confirm",
              }),
            });
            if (res.intent === "edit" && res.fields.amount) {
              localState.fields.amount = String(res.fields.amount);
              advanceAfterExtraction(true);
              return;
            }
          } else if (fieldName === "challan_number") {
            var resC = await deps.apiFetch("/api/interpret-reply", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                text: "challan " + answer + " karo",
                fields: localState.fields,
                context: "supplier_confirm",
              }),
            });
            if (resC.intent === "edit" && resC.fields.challan_number) {
              localState.fields.challan_number = String(resC.fields.challan_number);
              advanceAfterExtraction(true);
              return;
            }
          } else if (fieldName === "customer") {
            var cleanCust = answer.trim();
            if (cleanCust) {
              localState.fields.customer = cleanCust;
              if (localState.needsCheck.indexOf("customer") === -1) {
                localState.needsCheck.push("customer");
              }
              advanceAfterExtraction(true);
              return;
            }
          } else if (fieldName === "quantity") {
            var parsedQ = await deps.apiFetch("/api/parse", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ text: answer }),
            });
            if (parsedQ.fields && parsedQ.fields.quantity) {
              localState.fields.quantity = String(parsedQ.fields.quantity);
              if (parsedQ.fields.unit) localState.fields.unit = parsedQ.fields.unit;
              if (!localState.fields.item) localState.fields.item = localState.fields.unit;
              advanceAfterExtraction(true);
              return;
            }
          }

          localState.voiceFailCount += 1;
          localState.errorMsg = "Could not parse " + fieldName + " from voice. Please tap the field to edit.";
          localState.showTypedPanel = true;
          render();
        },
        onError: handleVoiceFailure,
      });
    }

    function startConfirmationListening() {
      if (localState.phase !== "READBACK" && localState.phase !== "LISTENING_FOR_CONFIRMATION") return;
      localState.phase = "LISTENING_FOR_CONFIRMATION";
      localState.errorMsg = "";
      render();

      listenOnce({
        onInterim: function (txt) {
          var box = document.getElementById("live-transcript-box");
          if (box) box.textContent = localState.transcript + " -> " + txt;
        },
        onResult: function (replyText) {
          handleConfirmReply(replyText);
        },
        onError: handleVoiceFailure,
      });
    }

    async function handleConfirmReply(replyText) {
      localState.phase = "PROCESSING";
      render();
      try {
        var res = await deps.apiFetch("/api/interpret-reply", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: replyText,
            fields: {
              customer: localState.fields.customer,
              item: localState.fields.item || localState.fields.unit,
              quantity: Number(localState.fields.quantity) || null,
              unit: localState.fields.unit,
              amount: Number(localState.fields.amount) || null,
              challan_number: localState.fields.challan_number,
            },
            context: "supplier_confirm",
          }),
        });

        if (res.intent === "confirm") {
          await saveDelivery();
          return;
        }
        if (res.intent === "edit") {
          var nf = res.fields;
          localState.fields.customer = nf.customer || "";
          localState.fields.item = nf.item || nf.unit || localState.fields.unit;
          localState.fields.quantity = nf.quantity !== null && nf.quantity !== undefined ? String(nf.quantity) : "";
          localState.fields.unit = nf.unit || localState.fields.unit;
          localState.fields.amount = nf.amount !== null && nf.amount !== undefined ? String(nf.amount) : "";
          localState.fields.challan_number = nf.challan_number || "";
          localState.unclearConfirmCount = 0;
          localState.phase = "READBACK";
          var updatedRb = res.readback_text || buildClientReadback();
          if (speechAvailable && localState.inputMode === "voice") {
            afterReadbackSpeak(updatedRb, startConfirmationListening);
          } else {
            localState.readbackText = updatedRb;
            render();
          }
          return;
        }
        if (res.intent === "restart") {
          resetFlow(true);
          return;
        }
        if (res.intent === "cancel") {
          resetFlow(false);
          return;
        }
        if (res.intent === "reject") {
          localState.phase = "READBACK";
          localState.errorMsg = "Bolkar batayein kya badalna hai (e.g. 'quantity 22 karo') ya neeche field tap karein.";
          render();
          return;
        }

        // Unknown reply
        localState.unclearConfirmCount += 1;
        localState.phase = "READBACK";
        localState.errorMsg = "Samajh nahi aaya. Haan bolein, edit batayein, ya button dabayein.";
        render();
      } catch (err) {
        localState.phase = "READBACK";
        localState.errorMsg = err.message;
        render();
      }
    }

    async function saveDelivery() {
      var missing = getMissingFields();
      if (missing.length > 0) {
        localState.errorMsg = "Missing required fields: " + missing.join(", ");
        localState.phase = "ASKING_MISSING";
        render();
        return;
      }

      localState.phase = "SAVING";
      localState.errorMsg = "";
      render();

      try {
        var payload = {
          fields: {
            customer: localState.fields.customer.trim(),
            item: (localState.fields.item || localState.fields.unit || "units").trim(),
            quantity: parseInt(localState.fields.quantity, 10),
            unit: (localState.fields.unit || "boxes").trim(),
            amount: Number(localState.fields.amount),
            challan_number: localState.fields.challan_number.trim(),
          },
          original_transcript: localState.transcript.trim() || buildClientReadback(),
          input_mode: localState.inputMode,
        };

        var saved = await deps.apiFetch("/api/deliveries", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        localState.savedRecord = saved;
        localState.phase = "SAVED";
        render();
        speak("Delivery save ho gayi. Link bhejiye.");
      } catch (err) {
        localState.phase = "READBACK";
        localState.errorMsg = err.message;
        render();
      }
    }

    function resetFlow(startMicImmediately) {
      stopAll();
      localState.phase = "READY";
      localState.transcript = "";
      localState.inputMode = speechAvailable ? "voice" : "typed";
      localState.fields = {
        customer: "",
        item: "",
        quantity: "",
        unit: "boxes",
        amount: "",
        challan_number: "",
      };
      localState.missing = [];
      localState.needsCheck = [];
      localState.readbackText = "";
      localState.askingField = null;
      localState.voiceFailCount = 0;
      localState.unclearConfirmCount = 0;
      localState.editingField = null;
      localState.errorMsg = "";
      localState.savedRecord = null;
      render();
      if (startMicImmediately && speechAvailable) {
        startInitialListening();
      }
    }

    function render() {
      while (container.firstChild) container.removeChild(container.firstChild);

      container.appendChild(
        el("div", { className: "page-header" }, [
          el("div", {}, [
            el("h1", { textContent: "New delivery" }),
            el("p", {
              className: "muted",
              textContent: "Speak the delivery details in Hindi or Hinglish. Nothing is saved until you confirm.",
            }),
          ]),
          el("span", {
            className:
              localState.phase === "SAVED"
                ? "badge badge-confirmed"
                : localState.phase === "FAILED"
                  ? "badge badge-discrepancy"
                  : "badge badge-accent",
            textContent: "State: " + (STATE_DISPLAY[localState.phase] || localState.phase),
          }),
        ])
      );

      if (localState.errorMsg) {
        container.appendChild(
          el("div", {
            className: "banner banner-error",
            role: "alert",
            "aria-live": "assertive",
            textContent: localState.errorMsg,
          })
        );
      }

      if (!localState.ttsAvailable) {
        container.appendChild(
          el("div", {
            className: "banner banner-info",
            textContent: "Spoken voice playback is not available in this browser; all read-back prompts are shown as text.",
          })
        );
      }

      // Saved Success Card
      if (localState.phase === "SAVED" && localState.savedRecord) {
        var rec = localState.savedRecord;
        var fullUrl = window.location.origin + rec.receiver_path;
        var copyNote = el("span", { className: "muted", "aria-live": "polite" });

        container.appendChild(
          el("div", { className: "card" }, [
            el("div", {
              className: "banner banner-success",
              textContent: "Delivery save ho gayi. Link bhejiye. (Saved — Awaiting receiver)",
            }),
            el("p", {
              textContent:
                localState.fields.customer +
                " — " +
                localState.fields.quantity +
                " " +
                localState.fields.unit +
                " | " +
                deps.formatRupees(localState.fields.amount) +
                " | Challan " +
                localState.fields.challan_number,
            }),
            el("div", { className: "form-group" }, [
              el("label", { for: "saved-receiver-link", textContent: "Receiver link" }),
              el("input", {
                id: "saved-receiver-link",
                type: "text",
                className: "input",
                value: fullUrl,
                readOnly: "readonly",
              }),
            ]),
            el("div", { className: "btn-row" }, [
              el("button", {
                type: "button",
                className: "btn btn-primary",
                textContent: "Copy link",
                onClick: function () {
                  if (navigator.clipboard && navigator.clipboard.writeText) {
                    navigator.clipboard.writeText(fullUrl).then(function () {
                      copyNote.textContent = "Link copied.";
                    });
                  }
                },
              }),
              el("a", {
                href: rec.receiver_path,
                target: "_blank",
                rel: "noopener noreferrer",
                className: "btn",
                textContent: "Open receiver page",
              }),
              el("button", {
                type: "button",
                className: "btn",
                textContent: "View record",
                onClick: function () {
                  deps.onViewDetail(rec.id);
                },
              }),
              el("button", {
                type: "button",
                className: "btn",
                textContent: "Record another",
                onClick: function () {
                  resetFlow(false);
                },
              }),
              copyNote,
            ]),
          ])
        );
        return;
      }

      // Hero Mic Card
      var isListening =
        localState.phase === "LISTENING" || localState.phase === "LISTENING_FOR_CONFIRMATION";
      var micBtnText = isListening
        ? "Listening..."
        : localState.phase === "READBACK"
          ? "Reply"
          : "Tap & Speak";

      var micCard = el("div", { className: "card mic-hero" }, [
        el("button", {
          type: "button",
          className: "mic-btn" + (isListening ? " is-listening" : ""),
          "aria-label": isListening ? "Listening for speech" : "Tap microphone to speak delivery",
          textContent: micBtnText,
          onClick: function () {
            if (isListening) {
              stopAll();
              localState.phase = localState.readbackText ? "READBACK" : "READY";
              render();
            } else if (localState.phase === "READBACK") {
              startConfirmationListening();
            } else {
              startInitialListening();
            }
          },
        }),
        el("div", {
          className: "mic-state-label",
          "aria-live": "polite",
          textContent: STATE_DISPLAY[localState.phase] || localState.phase,
        }),
        el("p", {
          className: "muted",
          textContent:
            "Example: \"Ramesh Traders ko 20 boxes deliver kiye, amount 12,000 rupees, challan number 104\"",
        }),
        el(
          "div",
          {
            id: "live-transcript-box",
            className: "transcript-box",
            "aria-live": "polite",
          },
          localState.transcript || "Live transcript will appear here..."
        ),
        el("div", { className: "btn-row", style: "margin-top: 12px; justify-content: center;" }, [
          localState.phase === "FAILED"
            ? el("button", {
                type: "button",
                className: "btn btn-primary",
                textContent: "Retry voice",
                onClick: startInitialListening,
              })
            : null,
          el("button", {
            type: "button",
            className: "btn-link",
            textContent: localState.showTypedPanel ? "Hide typed input" : "Type instead",
            onClick: function () {
              localState.showTypedPanel = !localState.showTypedPanel;
              render();
            },
          }),
        ]),
      ]);
      container.appendChild(micCard);

      // Typed / Sample Fallback Panel
      if (localState.showTypedPanel) {
        var typedInput = el("textarea", {
          id: "typed-delivery-input",
          className: "textarea",
          placeholder: "Type delivery sentence in Hinglish or Hindi...",
        });
        typedInput.value = localState.transcript;

        container.appendChild(
          el("div", { className: "card" }, [
            el("h2", { textContent: "Typed or sample input" }),
            el("div", { className: "form-group" }, [
              el("label", { for: "typed-delivery-input", textContent: "Delivery text" }),
              typedInput,
            ]),
            el("div", { className: "btn-row" }, [
              el("button", {
                type: "button",
                className: "btn btn-primary",
                textContent: "Parse text",
                onClick: function () {
                  var val = typedInput.value.trim();
                  if (!val) {
                    localState.errorMsg = "Please enter or speak a delivery sentence.";
                    render();
                    return;
                  }
                  var mode = val === SAMPLE_SENTENCE && localState.inputMode === "sample" ? "sample" : "typed";
                  processFullTranscript(val, mode);
                },
              }),
              el("button", {
                type: "button",
                className: "btn",
                textContent: "Use sample sentence",
                onClick: function () {
                  typedInput.value = SAMPLE_SENTENCE;
                  processFullTranscript(SAMPLE_SENTENCE, "sample");
                },
              }),
            ]),
            el("p", {
              className: "muted",
              style: "margin-top: 8px; margin-bottom: 0; font-size: 13px;",
              textContent:
                "Sample sentences are labelled 'Sample sentence' in the saved record, never as a voice recording.",
            }),
          ])
        );
      }

      // Read-back & Confirmation Card
      if (localState.readbackText) {
        var isConfirmPhase =
          localState.phase === "READBACK" || localState.phase === "LISTENING_FOR_CONFIRMATION";
        var showBigButtons = localState.unclearConfirmCount >= 2 || isConfirmPhase;

        var confirmControls = [];
        if (isConfirmPhase) {
          confirmControls.push(
            el("button", {
              type: "button",
              className: "btn btn-success",
              textContent: localState.unclearConfirmCount >= 2 ? "Haan — Confirm & Save" : "Confirm & Save",
              onClick: saveDelivery,
            })
          );
          if (localState.unclearConfirmCount >= 2) {
            confirmControls.push(
              el("button", {
                type: "button",
                className: "btn btn-danger",
                textContent: "Nahi — Edit",
                onClick: function () {
                  localState.showTypedPanel = true;
                  localState.errorMsg = "Tap any field below to correct it.";
                  render();
                },
              })
            );
          }
          if (speechAvailable) {
            confirmControls.push(
              el("button", {
                type: "button",
                className: "btn",
                textContent: "Reply by voice",
                onClick: startConfirmationListening,
              })
            );
          }
        }

        container.appendChild(
          el("div", { className: "card" }, [
            el("h2", { textContent: "Read-back" }),
            el("p", {
              style: "font-size: 18px; font-weight: 600;",
              textContent: localState.readbackText,
            }),
            showBigButtons && confirmControls.length
              ? el("div", { className: "btn-row" }, confirmControls)
              : null,
          ])
        );
      }

      // Structured Fields Panel (tap any field to edit)
      var fieldDefs = [
        { key: "customer", label: "Customer (risky — verify)", type: "text", required: true },
        { key: "item", label: "Item", type: "text", required: false },
        { key: "quantity", label: "Quantity", type: "number", required: true },
        { key: "unit", label: "Unit", type: "text", required: true },
        { key: "amount", label: "Amount (Rs.)", type: "number", required: true },
        { key: "challan_number", label: "Challan number", type: "text", required: true },
      ];

      var grid = el("div", { className: "fields-grid" });
      fieldDefs.forEach(function (fd) {
        var val = localState.fields[fd.key];
        var isMissing = fd.required && (!val || (fd.type === "number" && Number(val) <= 0));
        var isCheck = !isMissing && localState.needsCheck.indexOf(fd.key) !== -1;

        var chip = isMissing
          ? el("span", { className: "badge badge-discrepancy", textContent: "Missing" })
          : isCheck
            ? el("span", { className: "badge badge-awaiting", textContent: "Needs check" })
            : el("span", { className: "badge badge-accent", textContent: "Detected" });

        var cardChildren = [
          el("div", { className: "field-card-top" }, [
            el("span", { className: "field-label", textContent: fd.label }),
            chip,
          ]),
        ];

        if (localState.editingField === fd.key) {
          var inp = el("input", {
            type: fd.type,
            className: "input",
            value: val || "",
            "aria-label": "Edit " + fd.label,
          });
          cardChildren.push(inp);
          cardChildren.push(
            el("div", { className: "btn-row" }, [
              el("button", {
                type: "button",
                className: "btn btn-primary",
                textContent: "Update",
                onClick: function () {
                  localState.fields[fd.key] = inp.value.trim();
                  localState.needsCheck = localState.needsCheck.filter(function (k) {
                    return k !== fd.key;
                  });
                  localState.editingField = null;
                  if (getMissingFields().length === 0) {
                    localState.phase = "READBACK";
                    localState.readbackText = buildClientReadback();
                  }
                  render();
                },
              }),
              el("button", {
                type: "button",
                className: "btn",
                textContent: "Cancel",
                onClick: function () {
                  localState.editingField = null;
                  render();
                },
              }),
            ])
          );
        } else {
          cardChildren.push(
            el("div", {
              className: "field-value",
              textContent: val ? (fd.key === "amount" ? deps.formatRupees(val) : String(val)) : "—",
            })
          );
          cardChildren.push(
            el("button", {
              type: "button",
              className: "btn",
              textContent: "Edit",
              onClick: function () {
                localState.editingField = fd.key;
                render();
              },
            })
          );
        }

        grid.appendChild(el("div", { className: "field-card" }, cardChildren));
      });

      container.appendChild(
        el("div", { className: "card" }, [
          el("h2", { textContent: "Extracted delivery details" }),
          grid,
        ])
      );
    }

    render();
    if (deps.autoStart && speechAvailable) {
      startInitialListening();
    }
  }

  window.PakkaVoice = {
    speak: speak,
    listenOnce: listenOnce,
    stopAll: stopAll,
    getSpeechRecognitionCtor: getSpeechRecognitionCtor,
    mountSupplierFlow: mountSupplierFlow,
  };
})();
