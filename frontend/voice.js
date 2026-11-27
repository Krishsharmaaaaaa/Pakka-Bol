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
    return Boolean(window.speechSynthesis && typeof window.SpeechSynthesisUtterance !== "undefined");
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
          "The microphone is blocked. Allow microphone access in your browser's site settings, or type instead.",
      };
    }
    if (code === "audio-capture" || code === "network" || code === "unsupported") {
      return {
        code: code,
        fatalToVoice: true,
        message:
          "Speech recognition needs an internet connection in this browser. Use Chrome or Edge, or type instead.",
      };
    }
    if (code === "no-speech" || code === "aborted") {
      return {
        code: "no-speech",
        fatalToVoice: false,
        message: "We didn't hear anything. Tap the mic and try again.",
      };
    }
    return {
      code: code || "unknown",
      fatalToVoice: false,
      message: "We didn't hear anything. Tap the mic and try again.",
    };
  }

  function listenOnce(opts) {
    var Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      opts.onError(mapSpeechError("unsupported"));
      return;
    }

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
        opts.onInterim(finalText, interimText);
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

  function mountSupplierFlow(container, deps) {
    stopAll();
    var UI = window.PakkaUI;
    var el = UI.el;
    var clearEl = UI.clearEl;

    var speechAvailable = Boolean(getSpeechRecognitionCtor());
    var localState = {
      phase: "READY", // READY, LISTENING, PROCESSING, ASKING_MISSING, READBACK, LISTENING_FOR_CONFIRMATION, CONFIRMED, SAVING, SAVED, FAILED
      transcript: "",
      interimTranscript: "",
      hasParsedOnce: false,
      inputMode: speechAvailable ? "voice" : "typed",
      fields: {
        customer: "",
        item: "",
        quantity: "",
        unit: "",
        amount: "",
        challan_number: "",
      },
      editedFields: {},
      fieldErrors: {},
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
      knownCustomers: [],
      rawTranscript: "",
      extractedFields: {},
    };

    var SUFFIXES = [
      " traders", " trader", " mart", " store", " stores", " kirana", " agency", " agencies", " enterprise", " enterprises",
      " ट्रेडर्स", " ट्रेडर", " मार्ट", " स्टोर", " किराना", " एजेंसी", " एंटरप्राइज"
    ];

    function normCust(name) {
      if (!name) return "";
      var s = name.toLowerCase().replace(/[\u0900-\u097f]/g, function (ch) { return ch; });
      s = s.replace(/[^a-z0-9\u0900-\u097f\s]/gi, " ");
      s = s.replace(/\s+/g, " ").trim();
      for (var i = 0; i < SUFFIXES.length; i += 1) {
        if (s.endsWith(SUFFIXES[i])) {
          s = s.slice(0, -SUFFIXES[i].length).trim();
          break;
        }
      }
      return s;
    }

    function findSimilarCustomer(entered, knownList) {
      if (!entered || !knownList || !knownList.length) return null;
      var clean = normCust(entered);
      if (clean.length < 3) return null;
      for (var i = 0; i < knownList.length; i += 1) {
        var cand = knownList[i];
        if (!cand || cand.trim().toLowerCase() === entered.trim().toLowerCase()) continue;
        var cleanCand = normCust(cand);
        if (cleanCand && (clean === cleanCand || cleanCand.indexOf(clean) === 0 || clean.indexOf(cleanCand) === 0)) {
          return cand;
        }
      }
      return null;
    }

    function renderHeardTranscript(text, fields) {
      if (!text) {
        return el("span", { className: "pb-muted", textContent: "No speech captured yet." });
      }
      var tokens = [];
      if (fields) {
        ["customer", "quantity", "unit", "item", "amount", "challan_number"].forEach(function (k) {
          var val = fields[k];
          if (val) {
            String(val).split(/\s+/).forEach(function (t) {
              var clean = t.trim();
              if (clean.length >= 2 && tokens.indexOf(clean) === -1) {
                tokens.push(clean);
              }
            });
          }
        });
      }
      if (!tokens.length) {
        return el("span", { textContent: text });
      }
      var escaped = tokens.map(function (t) {
        return t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      }).join("|");
      var re = new RegExp("(" + escaped + ")", "gi");
      var parts = text.split(re);
      var containerSpan = el("span", {});
      parts.forEach(function (part) {
        if (!part) return;
        if (re.test(part)) {
          containerSpan.appendChild(el("mark", { className: "pb-heard-mark", textContent: part }));
        } else {
          containerSpan.appendChild(document.createTextNode(part));
        }
      });
      return containerSpan;
    }

    var MISSING_PROMPTS = {
      amount: "Amount kitna hai?",
      challan_number: "Challan number kya hai?",
      customer: "Customer ka naam kya hai?",
      quantity: "Quantity aur unit kya hai?",
    };

    var MISSING_SUBS = {
      amount: "Say just the amount, or type it.",
      challan_number: "Say just the challan number, or type it.",
      customer: "Say the customer or shop name, or type it.",
      quantity: "Say the quantity and unit, or edit on the right.",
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

    function currentStepperIndex() {
      if (
        localState.phase === "CONFIRMED" ||
        localState.phase === "SAVING" ||
        localState.phase === "SAVED"
      ) {
        return 2;
      }
      if (
        localState.phase === "ASKING_MISSING" ||
        localState.phase === "READBACK" ||
        localState.phase === "LISTENING_FOR_CONFIRMATION"
      ) {
        return 1;
      }
      return 0;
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
      localState.interimTranscript = "";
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
      localState.fieldErrors = {};
      localState.interimTranscript = "";
      localState.phase = "LISTENING";
      localState.inputMode = "voice";
      deps.announce("Listening for delivery details");
      render();

      listenOnce({
        onInterim: function (finalTxt, interimTxt) {
          localState.interimTranscript = (finalTxt + " " + interimTxt).trim();
          var box = document.getElementById("live-transcript-box");
          if (box) {
            clearEl(box);
            if (finalTxt) {
              box.appendChild(el("span", { textContent: finalTxt + (interimTxt ? " " : "") }));
            }
            if (interimTxt) {
              box.appendChild(el("span", { className: "pb-muted", textContent: interimTxt }));
            }
          }
        },
        onResult: function (finalTxt) {
          localState.transcript = finalTxt;
          localState.interimTranscript = "";
          localState.voiceFailCount = 0;
          processFullTranscript(finalTxt, "voice");
        },
        onError: handleVoiceFailure,
      });
    }

    async function processFullTranscript(text, mode) {
      localState.phase = "PROCESSING";
      localState.errorMsg = "";
      localState.fieldErrors = {};
      localState.inputMode = mode;
      localState.transcript = text;
      deps.announce("Understanding what you said");
      render();

      try {
        var parsed = await deps.apiFetch("/api/parse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: text }),
        });

        localState.hasParsedOnce = true;
        var f = parsed.fields || {};
        localState.fields = {
          customer: f.customer || "",
          item: f.item || f.unit || "",
          quantity: f.quantity !== null && f.quantity !== undefined ? String(f.quantity) : "",
          unit: f.unit || "",
          amount: f.amount !== null && f.amount !== undefined ? String(f.amount) : "",
          challan_number: f.challan_number || "",
        };
        localState.extractedFields = Object.assign({}, localState.fields);
        localState.editedFields = {};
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
        deps.announce(promptText);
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

      localState.askingField = null;
      localState.phase = "READBACK";
      var rb = buildClientReadback();
      deps.announce("Check before saving: " + rb);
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
        onInterim: function (finalTxt, interimTxt) {
          var box = document.getElementById("live-transcript-box");
          if (box) box.textContent = localState.transcript + " | " + (finalTxt + " " + interimTxt).trim();
        },
        onResult: async function (answer) {
          localState.transcript = (localState.transcript ? localState.transcript + ". " : "") + answer;
          if (fieldName === "amount" || fieldName === "challan_number") {
            var prefix = fieldName === "amount" ? "amount " : "challan ";
            var res = await deps.apiFetch("/api/interpret-reply", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                text: prefix + answer + " karo",
                fields: localState.fields,
                context: "supplier_confirm",
              }),
            });
            if (res.intent === "edit" && res.fields[fieldName]) {
              localState.fields[fieldName] = String(res.fields[fieldName]);
              localState.editedFields[fieldName] = true;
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
          localState.errorMsg = "Could not extract " + fieldName + " from speech. Edit it on the right or type it.";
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
      deps.announce("Listening for your reply");
      render();

      listenOnce({
        onInterim: function (finalTxt, interimTxt) {
          var box = document.getElementById("live-transcript-box");
          if (box) box.textContent = localState.transcript + " -> " + (finalTxt + " " + interimTxt).trim();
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
          if (res.changed_field) {
            localState.editedFields[res.changed_field] = true;
          }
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
          localState.errorMsg = "Say what to change (for example: 'quantity 22 karo') or edit a row on the right.";
          render();
          return;
        }

        localState.unclearConfirmCount += 1;
        localState.phase = "READBACK";
        localState.errorMsg = "Reply not understood. Say haan, say an edit, or use the buttons below.";
        render();
      } catch (err) {
        localState.phase = "READBACK";
        localState.errorMsg = err.message;
        render();
      }
    }

    async function saveDelivery() {
      if (localState.phase === "SAVING") return;
      var missing = getMissingFields();
      localState.fieldErrors = {};
      if (missing.length > 0) {
        missing.forEach(function (m) {
          localState.fieldErrors[m] = "Required before saving.";
        });
        localState.errorMsg = "Please fill missing details before saving: " + missing.join(", ");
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

        var resp = await fetch("/api/deliveries", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        var data = null;
        try {
          data = await resp.json();
        } catch (_e) {
          data = null;
        }
        if (!resp.ok) {
          if (data && data.field) {
            localState.fieldErrors[data.field] = data.error || "Invalid value.";
          }
          throw new Error((data && data.error) || "Could not save delivery.");
        }

        localState.savedRecord = data;
        localState.phase = "SAVED";
        deps.announce("Saved awaiting receiver");
        render();
        var savedLink = document.getElementById("saved-receiver-link");
        if (savedLink && typeof savedLink.focus === "function") {
          savedLink.focus();
        }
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
      localState.interimTranscript = "";
      localState.hasParsedOnce = false;
      localState.inputMode = speechAvailable ? "voice" : "typed";
      localState.fields = {
        customer: "",
        item: "",
        quantity: "",
        unit: "",
        amount: "",
        challan_number: "",
      };
      localState.extractedFields = {};
      localState.editedFields = {};
      localState.fieldErrors = {};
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

    function renderStepper() {
      var activeIdx = currentStepperIndex();
      var names = ["Speak", "Check", "Save"];
      var items = names.map(function (name, idx) {
        var cls = "pb-step";
        if (idx < activeIdx || (idx === 2 && localState.phase === "SAVED")) {
          cls += " is-done";
        } else if (idx === activeIdx) {
          cls += " is-active";
        }
        var attrs = { className: cls };
        if (idx === activeIdx) attrs["aria-current"] = "step";
        return el("div", attrs, [
          el("span", { className: "pb-step-num", textContent: String(idx + 1) }),
          el("span", { textContent: name }),
        ]);
      });
      return el("div", { className: "pb-stepper", "aria-label": "Progress" }, items);
    }

    function currentVoiceStateKey() {
      if (
        localState.phase === "LISTENING" ||
        localState.phase === "LISTENING_FOR_CONFIRMATION"
      ) {
        return "listening";
      }
      if (localState.phase === "PROCESSING" || localState.phase === "SAVING") {
        return "processing";
      }
      if (localState.phase === "ASKING_MISSING" || localState.phase === "READBACK") {
        return "check";
      }
      if (localState.phase === "SAVED") return "saved";
      if (localState.phase === "FAILED") return "error";
      return "ready";
    }

    function renderSpeakCard() {
      if (localState.phase === "SAVED" && localState.savedRecord) {
        var rec = localState.savedRecord;
        var fullUrl = window.location.origin + rec.receiver_path;
        var copyNote = el("span", { className: "pb-muted", "aria-live": "polite" });

        return el("div", { className: "pb-card" }, [
          el("div", { className: "pb-voice-state-row" }, [
            el("h2", { className: "pb-h2", textContent: "Saved" }),
            UI.voiceStateBadge("saved", "Saved"),
          ]),
          UI.banner({
            tone: "success",
            title: "Saved — awaiting receiver",
            text:
              localState.fields.customer +
              " · " +
              localState.fields.quantity +
              " " +
              localState.fields.unit +
              " · " +
              deps.formatRupees(localState.fields.amount) +
              " · Challan " +
              localState.fields.challan_number,
          }),
          el("div", { className: "form-group" }, [
            el("label", { for: "saved-receiver-link", textContent: "Receiver link" }),
            el("input", {
              id: "saved-receiver-link",
              type: "text",
              className: "pb-input",
              value: fullUrl,
              readOnly: "readonly",
            }),
          ]),
          el("div", { className: "btn-row" }, [
            UI.button({
              label: "Copy",
              variant: "primary",
              iconName: "copy",
              onClick: function () {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                  navigator.clipboard.writeText(fullUrl).then(function () {
                    copyNote.textContent = "Copied";
                  });
                }
              },
            }),
            el("a", {
              href: rec.receiver_path,
              target: "_blank",
              rel: "noopener noreferrer",
              className: "pb-btn pb-btn-secondary",
              textContent: "Open receiver page",
            }),
            UI.button({
              label: "Record another",
              variant: "ghost",
              onClick: function () {
                resetFlow(false);
              },
            }),
            copyNote,
          ]),
        ]);
      }

      var cardChildren = [
        el("div", { className: "pb-voice-state-row" }, [
          el("h2", { className: "pb-h2", textContent: "Speak" }),
          UI.voiceStateBadge(currentVoiceStateKey()),
        ]),
      ];

      if (localState.errorMsg && localState.phase !== "FAILED") {
        cardChildren.push(
          UI.banner({
            tone: "error",
            title: "Check before continuing",
            text: localState.errorMsg,
          })
        );
      }

      if (!localState.ttsAvailable) {
        cardChildren.push(
          UI.banner({
            tone: "info",
            text: "Spoken read-back is unavailable in this browser; read-back prompts are shown on screen.",
          })
        );
      }

      if (localState.phase === "FAILED") {
        cardChildren.push(
          UI.banner({
            tone: "error",
            title: "Voice step could not complete",
            text: localState.errorMsg,
            actions: [
              UI.button({
                label: "Try again",
                variant: "primary",
                iconName: "mic",
                onClick: startInitialListening,
              }),
              UI.button({
                label: "Type instead",
                variant: "secondary",
                iconName: "keyboard",
                onClick: function () {
                  localState.showTypedPanel = true;
                  localState.phase = "READY";
                  render();
                },
              }),
            ],
          })
        );
      }

      var isListening =
        localState.phase === "LISTENING" || localState.phase === "LISTENING_FOR_CONFIRMATION";
      var isProcessing = localState.phase === "PROCESSING" || localState.phase === "SAVING";

      var micStageChildren = [];
      if (isProcessing) {
        micStageChildren.push(el("div", { className: "spinner-ring", "aria-hidden": "true" }));
        micStageChildren.push(
          el("div", {
            className: "pb-h2",
            textContent: localState.phase === "SAVING" ? "Saving delivery…" : "Understanding what you said…",
          })
        );
      } else {
        var ringChildren = [];
        if (isListening) {
          ringChildren.push(el("span", { className: "pulse-ring", "aria-hidden": "true" }));
          ringChildren.push(el("span", { className: "pulse-ring pulse-ring-2", "aria-hidden": "true" }));
          ringChildren.push(el("span", { className: "pulse-ring pulse-ring-3", "aria-hidden": "true" }));
        }
        ringChildren.push(
          el(
            "button",
            {
              type: "button",
              className: "mic-hero-btn" + (isListening ? " is-listening" : ""),
              "aria-label": isListening ? "Tap to stop listening" : "Tap to speak delivery",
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
            },
            [UI.icon(isListening ? "stop" : "mic", 40)]
          )
        );
        micStageChildren.push(el("div", { className: "mic-ring-wrap" }, ringChildren));

        micStageChildren.push(
          el("div", {
            className: "pb-h2",
            textContent: isListening ? "Listening… speak now" : "Tap to speak",
          })
        );
        micStageChildren.push(
          el("p", {
            className: "pb-muted",
            style: "margin-top: 4px; font-size: 14px;",
            textContent: isListening
              ? "Tap to stop"
              : "Say the customer, quantity, amount and challan number.",
          })
        );
        if (!isListening) {
          micStageChildren.push(
            el("p", {
              className: "pb-ink-2",
              style: "font-size: 14px; margin-bottom: 4px;",
              textContent: 'Example: "' + SAMPLE_SENTENCE + '"',
            })
          );
          micStageChildren.push(
            el("p", {
              className: "pb-muted",
              style: "font-size: 13px; margin-bottom: 0;",
              textContent: "Audio isn't stored. Your browser's speech service processes it.",
            })
          );
        }
      }

      // What we heard transcript block
      var rawTxt = localState.interimTranscript || localState.transcript;
      var transcriptNode = renderHeardTranscript(
        rawTxt,
        localState.hasParsedOnce ? localState.fields : null
      );
      var hasTranscriptText = Boolean(rawTxt);
      micStageChildren.push(
        el("div", { className: "transcript-block" }, [
          el("div", { className: "transcript-label", textContent: "Heard" }),
          el(
            "div",
            {
              id: "live-transcript-box",
              className: "transcript-text" + (!hasTranscriptText ? " pb-muted" : ""),
              "aria-live": "polite",
            },
            [transcriptNode]
          ),
          hasTranscriptText && localState.hasParsedOnce
            ? el("div", {
                className: "pb-muted",
                style: "font-size: 12px; margin-top: 6px;",
                textContent: "Highlighted where heard words match",
              })
            : null,
        ])
      );

      cardChildren.push(el("div", { className: "mic-stage" }, micStageChildren));

      // Asking Missing Question Section (hairline separated, no nested card)
      if (localState.phase === "ASKING_MISSING" && localState.askingField) {
        cardChildren.push(
          el("div", { className: "pb-subpanel pb-subpanel-accent" }, [
            el("div", {
              className: "pb-h2",
              textContent: MISSING_PROMPTS[localState.askingField] || localState.readbackText,
            }),
            el("p", {
              className: "pb-muted",
              style: "margin: 4px 0 0; font-size: var(--t-meta);",
              textContent: MISSING_SUBS[localState.askingField] || "Speak or edit on the right.",
            }),
          ])
        );
      }

      // Check Before Saving Section (hairline separated, large tabular digits, no nested card)
      if (localState.phase === "READBACK" || localState.phase === "LISTENING_FOR_CONFIRMATION") {
        cardChildren.push(
          el("div", { className: "pb-subpanel pb-subpanel-accent" }, [
            el("div", { className: "pb-section-head", style: "margin-bottom: 8px;" }, [
              el("h3", { className: "pb-h3", textContent: "Check before saving" }),
              UI.iconButton({
                iconName: "volume",
                label: "Hear again",
                onClick: function () {
                  speak(localState.readbackText);
                },
              }),
            ]),
            el("div", { className: "pb-readback-digits" }, [
              el("div", {}, [
                el("div", { className: "pb-readback-digit-label", textContent: "Quantity" }),
                el("div", {
                  className: "pb-readback-digit-val",
                  textContent:
                    (localState.fields.quantity || "—") +
                    (localState.fields.unit ? " " + localState.fields.unit : ""),
                }),
              ]),
              el("div", {}, [
                el("div", { className: "pb-readback-digit-label", textContent: "Amount" }),
                el("div", {
                  className: "pb-readback-digit-val",
                  textContent: localState.fields.amount
                    ? deps.formatRupees(localState.fields.amount)
                    : "—",
                }),
              ]),
              el("div", {}, [
                el("div", { className: "pb-readback-digit-label", textContent: "Challan" }),
                el("div", {
                  className: "pb-readback-digit-val",
                  textContent: localState.fields.challan_number || "—",
                }),
              ]),
            ]),
            el("p", {
              style: "margin-bottom: 12px;",
              textContent: localState.readbackText,
            }),
            localState.phase === "LISTENING_FOR_CONFIRMATION"
              ? el("p", {
                  className: "pb-muted",
                  style: "font-size: var(--t-meta); margin-bottom: 12px;",
                  textContent: "Listening for your reply…",
                })
              : null,
            el("div", { className: "btn-row", style: "margin-bottom: 8px;" }, [
              UI.button({
                label: "Haan, sahi hai",
                variant: "primary",
                iconName: "check-circle",
                busy: localState.phase === "SAVING",
                onClick: saveDelivery,
              }),
              UI.button({
                label: "Nahi, badlo",
                variant: "secondary",
                iconName: "pencil",
                onClick: function () {
                  stopAll();
                  localState.showTypedPanel = true;
                  localState.phase = "READBACK";
                  render();
                },
              }),
            ]),
            el("p", {
              className: "pb-muted",
              style: "font-size: var(--t-meta); margin: 0;",
              textContent: 'You can also say: haan, nahi, or "quantity 22 karo"',
            }),
          ])
        );
      }

      // Full-width Type instead button + panel
      cardChildren.push(
        UI.button({
          label: localState.showTypedPanel ? "Hide typed input" : "Type instead",
          variant: "secondary",
          iconName: "keyboard",
          full: true,
          onClick: function () {
            localState.showTypedPanel = !localState.showTypedPanel;
            render();
          },
        })
      );

      if (localState.showTypedPanel) {
        var typedInput = el("textarea", {
          id: "typed-delivery-input",
          className: "pb-textarea",
          placeholder: "Type delivery sentence in Hinglish or Hindi...",
        });
        typedInput.value = localState.transcript;

        var typedActions = [
          UI.button({
            label: "Understand",
            variant: "primary",
            onClick: function () {
              var val = typedInput.value.trim();
              if (!val) {
                localState.errorMsg = "Please enter a delivery sentence.";
                render();
                return;
              }
              var mode = val === SAMPLE_SENTENCE && localState.inputMode === "sample" ? "sample" : "typed";
              processFullTranscript(val, mode);
            },
          }),
        ];

        if (!speechAvailable) {
          typedActions.push(
            UI.button({
              label: "Sample sentence",
              variant: "secondary",
              onClick: function () {
                typedInput.value = SAMPLE_SENTENCE;
                processFullTranscript(SAMPLE_SENTENCE, "sample");
              },
            })
          );
        }

        cardChildren.push(
          el("div", { style: "margin-top: 16px;" }, [
            el("div", { className: "form-group" }, [
              el("label", { for: "typed-delivery-input", textContent: "Delivery text" }),
              typedInput,
            ]),
            el("div", { className: "btn-row" }, typedActions),
            !speechAvailable
              ? el("p", {
                  className: "pb-muted",
                  style: "font-size: 13px; margin: 8px 0 0;",
                  textContent: "Sample sentence records are labelled Sample, not Voice.",
                })
              : null,
          ])
        );
      }

      return el("div", { className: "pb-card" }, cardChildren);
    }

    function fieldChipFor(fd) {
      if (localState.fieldErrors[fd.key]) {
        return UI.chip("error", "Error");
      }
      if (!localState.hasParsedOnce && !localState.editedFields[fd.key]) {
        return null;
      }
      if (localState.editedFields[fd.key]) {
        return UI.chip("edited", "Edited");
      }
      var val = localState.fields[fd.key];
      if (fd.required && (!val || (fd.type === "number" && Number(val) <= 0))) {
        return UI.chip("missing", "Missing");
      }
      if (fd.key === "customer" && val) {
        return UI.chip("check-spelling", "Check spelling");
      }
      if (localState.needsCheck.indexOf(fd.key) !== -1) {
        return UI.chip("check", "Check");
      }
      if (fd.key === "item" && val && val === localState.fields.unit) {
        return UI.chip("default", "Default");
      }
      if (val) {
        return UI.chip("heard", "Heard");
      }
      return null;
    }

    function renderDetailsCard() {
      var fieldDefs = [
        { key: "customer", label: "Customer", type: "text", required: true },
        { key: "item", label: "Item", type: "text", required: false },
        { key: "quantity", label: "Quantity", type: "number", required: true },
        { key: "unit", label: "Unit", type: "text", required: true },
        { key: "amount", label: "Amount (₹)", type: "number", required: true },
        { key: "challan_number", label: "Challan number", type: "text", required: true },
      ];

      var dl = el("dl", { className: "pb-dl" });
      fieldDefs.forEach(function (fd) {
        var val = localState.fields[fd.key];
        var isOutlined = localState.phase === "ASKING_MISSING" && localState.askingField === fd.key;
        var errText = localState.fieldErrors[fd.key];
        var errId = "err-" + fd.key;

        if (localState.editingField === fd.key) {
          var inpAttrs = {
            id: "edit-" + fd.key,
            type: fd.type,
            className: "pb-input" + (errText ? " pb-input-error" : ""),
            value: val || "",
            "aria-label": "Edit " + fd.label,
          };
          if (errText) inpAttrs["aria-describedby"] = errId;
          var inp = el("input", inpAttrs);

          var simCustInp =
            fd.key === "customer" && val
              ? findSimilarCustomer(val, localState.knownCustomers)
              : null;
          var simHintInp = simCustInp
            ? el(
                "div",
                {
                  className: "pb-similar-hint",
                },
                [
                  el("span", { textContent: "Similar to existing: " + simCustInp }),
                  UI.button({
                    label: "Use this name",
                    variant: "ghost",
                    onClick: function () {
                      inp.value = simCustInp;
                      localState.fields.customer = simCustInp;
                      localState.editedFields.customer = true;
                      delete localState.fieldErrors.customer;
                      localState.editingField = null;
                      render();
                    },
                  }),
                ]
              )
            : null;

          dl.appendChild(
            el("div", { className: "pb-dl-row" + (isOutlined ? " is-outlined" : "") }, [
              el("div", { style: "grid-column: 1 / -1;" }, [
                el("label", {
                  for: "edit-" + fd.key,
                  className: "pb-dl-dt",
                  textContent: fd.label,
                }),
                el("div", { style: "margin-top: 6px; margin-bottom: 8px;" }, [inp]),
                simHintInp,
                errText ? el("div", { id: errId, className: "pb-field-error", textContent: errText }) : null,
                el("div", { className: "btn-row" }, [
                  UI.button({
                    label: "Save",
                    variant: "primary",
                    onClick: function () {
                      localState.fields[fd.key] = inp.value.trim();
                      localState.editedFields[fd.key] = true;
                      delete localState.fieldErrors[fd.key];
                      localState.needsCheck = localState.needsCheck.filter(function (k) {
                        return k !== fd.key;
                      });
                      localState.editingField = null;
                      localState.hasParsedOnce = true;
                      if (getMissingFields().length === 0) {
                        localState.phase = "READBACK";
                        localState.readbackText = buildClientReadback();
                      }
                      render();
                    },
                  }),
                  UI.button({
                    label: "Cancel",
                    variant: "secondary",
                    onClick: function () {
                      localState.editingField = null;
                      render();
                    },
                  }),
                ]),
              ]),
            ])
          );
          return;
        }

        var displayVal = "Not heard yet";
        var isEmpty = true;
        if (val) {
          isEmpty = false;
          displayVal = fd.key === "amount" ? deps.formatRupees(val) : String(val);
        }

        var simCust =
          fd.key === "customer" && val
            ? findSimilarCustomer(val, localState.knownCustomers)
            : null;
        var simHint = simCust
          ? el(
              "div",
              {
                className: "pb-similar-hint",
              },
              [
                el("span", { textContent: "Similar to existing: " + simCust }),
                UI.button({
                  label: "Use this name",
                  variant: "ghost",
                  onClick: function () {
                    localState.fields.customer = simCust;
                    localState.editedFields.customer = true;
                    delete localState.fieldErrors.customer;
                    render();
                  },
                }),
              ]
            )
          : null;

        var wasEdited = Boolean(localState.editedFields[fd.key]);
        var prevExtracted = localState.extractedFields[fd.key];
        var wasText =
          wasEdited && prevExtracted && String(prevExtracted) !== String(val)
            ? el("span", {
                className: "pb-muted",
                style: "font-size: 13px; margin-left: 8px;",
                textContent: "(was: " + prevExtracted + ")",
              })
            : null;

        var chipEl = fieldChipFor(fd);
        var ddCls = "pb-dl-dd" + (isEmpty ? " is-empty" : "") + (fd.key === "amount" || fd.key === "quantity" || fd.key === "challan_number" ? " tabular" : "");

        var ddContent = [el("span", { textContent: displayVal })];
        if (wasText) {
          ddContent.push(wasText);
        }

        dl.appendChild(
          el("div", { className: "pb-dl-row" + (isOutlined ? " is-outlined" : "") }, [
            el("div", {}, [
              el("dt", { className: "pb-dl-dt", textContent: fd.label }),
              el("dd", { className: ddCls }, ddContent),
              simHint,
              errText
                ? el("div", { id: errId, className: "pb-field-error", textContent: errText })
                : null,
            ]),
            el("div", { className: "pb-dl-actions" }, [
              chipEl,
              UI.iconButton({
                iconName: "pencil",
                label: "Edit " + fd.label,
                onClick: function () {
                  localState.editingField = fd.key;
                  render();
                },
              }),
            ]),
          ])
        );
      });

      return el("div", { className: "pb-card details-sticky" }, [
        el("h2", { className: "pb-h2", style: "margin-bottom: 8px;", textContent: "Delivery details" }),
        dl,
      ]);
    }

    function render() {
      clearEl(container);

      container.appendChild(
        el("div", { className: "page-header" }, [
          el("div", {}, [
            el("h1", { textContent: "New delivery" }),
            el("p", {
              className: "page-subtitle",
              textContent: "Speak the delivery details in Hindi or Hinglish. Nothing is saved until you confirm.",
            }),
          ]),
        ])
      );

      container.appendChild(renderStepper());

      container.appendChild(
        el("div", { className: "new-delivery-grid" }, [
          renderSpeakCard(),
          renderDetailsCard(),
        ])
      );
    }

    if (deps.apiFetch) {
      deps.apiFetch("/api/deliveries")
        .then(function (deliveries) {
          if (Array.isArray(deliveries)) {
            var names = {};
            deliveries.forEach(function (d) {
              if (d && d.customer) names[d.customer.trim()] = true;
            });
            localState.knownCustomers = Object.keys(names);
            if (localState.fields.customer) {
              render();
            }
          }
        })
        .catch(function () {});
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
