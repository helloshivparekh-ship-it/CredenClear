const API_BASE_URL =
  window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
    ? "http://127.0.0.1:8000"
    : "https://credenclear-api.onrender.com";

const EXTRACT_ENDPOINT = `${API_BASE_URL}/api/extract`;
const CERTIFICATES_ENDPOINT = `${API_BASE_URL}/api/v1/certificates`;

const FIELD_KEYS = [
  "insured_name",
  "producer_name",
  "certificate_holder",
  "gl_policy_number",
  "gl_expiration_date",
  "gl_limit_summary",
  "al_policy_number",
  "al_expiration_date",
  "al_limit_summary",
  "cargo_policy_number",
  "cargo_limit_summary",
  "endorsements",
];

const fileInput = document.getElementById("coi-file-input");
const sampleButtons = document.querySelectorAll(".sample-btn");
const refreshHistoryBtn = document.getElementById("refresh-history-btn");
const backendStatus = document.getElementById("backend-status");
const docFilename = document.getElementById("doc-filename");
const pdfFrame = document.getElementById("pdf-frame");
const pdfPlaceholder = document.getElementById("pdf-placeholder");
const verdictBanner = document.getElementById("verdict-banner");
const verdictBadge = document.getElementById("verdict-badge");
const verdictSummary = document.getElementById("verdict-summary");
const verdictMeta = document.getElementById("verdict-meta");
const rulesList = document.getElementById("rules-list");
const alertBox = document.getElementById("alert-box");
const historyTbody = document.getElementById("history-tbody");
const historyCount = document.getElementById("history-count");
const rawJsonOutput = document.getElementById("raw-json-output");

let activeObjectUrl = null;

function setStatus(text, state = "ready") {
  backendStatus.textContent = text;
  backendStatus.classList.remove("busy", "offline");
  if (state === "busy") backendStatus.classList.add("busy");
  if (state === "offline") backendStatus.classList.add("offline");
}

function showPdfPreview(fileOrBlob, filename) {
  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl);
  }
  activeObjectUrl = URL.createObjectURL(fileOrBlob);
  pdfFrame.src = activeObjectUrl;
  pdfFrame.style.display = "block";
  pdfPlaceholder.style.display = "none";
  docFilename.textContent = filename;
}

function isBlank(val) {
  return val === null || val === undefined || String(val).trim() === "";
}

function formatEndorsements(gl) {
  if (!gl) return null;
  const items = [];
  if (gl.addl_insr) items.push("Additional Insured");
  if (gl.subr_wvd) items.push("Waiver of Subrogation");
  return items.length ? items.join(", ") : "None listed";
}

function formatGlLimits(gl) {
  if (!gl) return null;
  if (gl.limit_summary) return gl.limit_summary;
  const limits = gl.limits || {};
  if (limits.each_occurrence && limits.general_aggregate) {
    return `${limits.each_occurrence} Occ / ${limits.general_aggregate} Agg`;
  }
  return limits.each_occurrence || limits.general_aggregate || null;
}

function flattenPayload(data) {
  const extracted = data.extracted_data || data.extracted || data;
  const policies = extracted.policies || {};
  const gl = policies.general_liability || extracted.general_liability || {};
  const al = policies.automobile_liability || extracted.automobile_liability || {};
  const cargo = policies.motor_truck_cargo || extracted.motor_truck_cargo || {};

  return {
    insured_name: extracted.insured_name ?? null,
    producer_name: extracted.producer_name ?? null,
    certificate_holder: extracted.certificate_holder ?? null,
    gl_policy_number: extracted.gl_policy_number ?? gl.policy_number ?? null,
    gl_expiration_date: extracted.gl_expiration_date ?? gl.expiration_date ?? null,
    gl_limit_summary: extracted.gl_limit_summary ?? formatGlLimits(gl),
    al_policy_number: extracted.al_policy_number ?? al.policy_number ?? null,
    al_expiration_date: extracted.al_expiration_date ?? al.expiration_date ?? null,
    al_limit_summary:
      extracted.al_limit_summary ??
      al.combined_single_limit ??
      al.limit_summary ??
      null,
    cargo_policy_number: extracted.cargo_policy_number ?? cargo.policy_number ?? null,
    cargo_limit_summary:
      extracted.cargo_limit_summary ?? cargo.cargo_limit ?? cargo.limit_summary ?? null,
    endorsements: extracted.endorsements ?? formatEndorsements(gl),
  };
}

function renderFields(flatFields) {
  for (const key of FIELD_KEYS) {
    const el = document.getElementById(`field-${key}`);
    if (!el) continue;
    const val = flatFields[key];
    if (isBlank(val)) {
      el.textContent = "Not listed";
      el.classList.add("muted");
    } else {
      el.textContent = String(val);
      el.classList.remove("muted");
    }
  }
}

function renderAlerts(alertStatus) {
  if (!alertBox) return;
  if (!alertStatus) {
    alertBox.classList.add("hidden");
    alertBox.textContent = "";
    return;
  }

  const messages = [];
  if (Array.isArray(alertStatus.alerts)) {
    for (const a of alertStatus.alerts) {
      messages.push(typeof a === "string" ? a : a.message || JSON.stringify(a));
    }
  } else if (typeof alertStatus === "string") {
    messages.push(alertStatus);
  } else if (alertStatus.message) {
    messages.push(alertStatus.message);
  } else if (alertStatus.status && alertStatus.status !== "NONE") {
    messages.push(`Expiration Alert Status: ${alertStatus.status}`);
  }

  if (messages.length === 0) {
    alertBox.classList.add("hidden");
    alertBox.textContent = "";
    return;
  }

  alertBox.textContent = messages.join(" • ");
  alertBox.classList.remove("hidden");
}

function renderVerdictAndRules(data) {
  const validation = data.validation || {};
  const violations = Array.isArray(validation.violations) ? validation.violations : [];
  const rules = Array.isArray(validation.rules) ? validation.rules : [];

  const passed =
    typeof validation.passed === "boolean" ? validation.passed : violations.length === 0;

  verdictBanner.className = "verdict-banner";
  if (!passed || violations.length > 0) {
    verdictBanner.classList.add("verdict-fail");
    verdictBadge.textContent = "NON-COMPLIANT / HOLD";
    verdictSummary.textContent =
      validation.summary ||
      `${violations.length} compliance issue(s) found against dispatch requirements.`;
  } else {
    verdictBanner.classList.add("verdict-pass");
    verdictBadge.textContent = "COMPLIANT / APPROVED";
    verdictSummary.textContent =
      validation.summary || "Certificate passed all automated compliance checks.";
  }

  const metaParts = [];
  if (typeof data.confidence_score === "number") {
    metaParts.push(`Confidence: ${(data.confidence_score * 100).toFixed(1)}%`);
  }
  if (typeof data.latency_ms === "number") {
    metaParts.push(`Latency: ${data.latency_ms} ms`);
  }
  if (data.record_id) {
    metaParts.push(`Record #${data.record_id}`);
  }
  verdictMeta.textContent = metaParts.join("  •  ");

  rulesList.innerHTML = "";
  if (violations.length > 0) {
    for (const v of violations) {
      const li = document.createElement("li");
      li.className = "rule-item rule-fail";
      li.textContent = typeof v === "string" ? `FAIL — ${v}` : `FAIL — ${v.message || v.rule || JSON.stringify(v)}`;
      rulesList.appendChild(li);
    }
  } else if (rules.length > 0) {
    for (const r of rules) {
      const li = document.createElement("li");
      const ok = Boolean(r.passed ?? r.ok);
      li.className = `rule-item ${ok ? "rule-pass" : "rule-fail"}`;
      li.textContent = `${ok ? "PASS" : "FAIL"} — ${r.name || r.rule || "Rule"}: ${r.message || ""}`;
      rulesList.appendChild(li);
    }
  } else {
    const li = document.createElement("li");
    li.className = "rule-item rule-pass";
    li.textContent = "PASS — All required policy, limit, and endorsement checks passed.";
    rulesList.appendChild(li);
  }

  renderAlerts(data.alert_status);
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderHistoryTable(records) {
  if (!historyTbody) return;
  const rows = Array.isArray(records) ? records : [];
  if (historyCount) {
    historyCount.textContent = `${rows.length} record${rows.length === 1 ? "" : "s"}`;
  }

  if (rows.length === 0) {
    historyTbody.innerHTML =
      '<tr><td colspan="6" class="muted">No saved certificates in database yet.</td></tr>';
    return;
  }

  historyTbody.innerHTML = rows
    .slice(0, 15)
    .map((rec) => {
      const isPass = String(rec.compliance_status || "").toUpperCase() === "COMPLIANT";
      const badgeClass = isPass ? "pass" : "fail";
      const glLimit =
        typeof rec.gl_limit === "number"
          ? `$${rec.gl_limit.toLocaleString()}`
          : rec.gl_limit || "—";
      const conf =
        rec.confidence_score !== null && rec.confidence_score !== undefined
          ? `${(Number(rec.confidence_score) * 100).toFixed(1)}%`
          : "—";

      return `
        <tr>
          <td>${escapeHtml(rec.file_name || "—")}</td>
          <td>${escapeHtml(rec.insured_name || "Not listed")}</td>
          <td>${escapeHtml(glLimit)}</td>
          <td>${escapeHtml(rec.gl_expiration_date || "—")}</td>
          <td><span class="table-badge ${badgeClass}">${escapeHtml(rec.compliance_status || "UNKNOWN")}</span></td>
          <td>${escapeHtml(conf)}</td>
        </tr>
      `;
    })
    .join("");
}

async function loadHistory() {
  try {
    const res = await fetch(CERTIFICATES_ENDPOINT);
    if (!res.ok) return;
    const data = await res.json();
    renderHistoryTable(data);
  } catch (err) {
    console.warn("Could not load certificate history:", err);
  }
}

async function checkBackendHealth() {
  setStatus("Connecting...", "busy");
  try {
    const res = await fetch(`${API_BASE_URL}/`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const info = await res.json();
    const modeLabel = info.use_mock_extraction ? "API Ready (Mock)" : "API Ready";
    setStatus(modeLabel, "ready");
  } catch (err) {
    setStatus("API Offline", "offline");
  }
}

async function processPdfFile(file, filename) {
  showPdfPreview(file, filename);
  setStatus("Extracting...", "busy");
  verdictBanner.className = "verdict-banner verdict-neutral";
  verdictBadge.textContent = "PROCESSING";
  verdictSummary.textContent = `Running AI extraction and compliance rules on ${filename}...`;
  verdictMeta.textContent = "";

  try {
    const formData = new FormData();
    formData.append("file", file, filename);

    const response = await fetch(EXTRACT_ENDPOINT, {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`HTTP ${response.status}: ${errText}`);
    }

    const data = await response.json();
    rawJsonOutput.textContent = JSON.stringify(data, null, 2);

    const flatFields = flattenPayload(data);
    renderFields(flatFields);
    renderVerdictAndRules(data);
    setStatus("API Ready", "ready");
    await loadHistory();
  } catch (err) {
    console.error("COI processing failed:", err);
    verdictBanner.className = "verdict-banner verdict-fail";
    verdictBadge.textContent = "ERROR";
    verdictSummary.textContent = `Could not process ${filename}: ${err.message}`;
    rawJsonOutput.textContent = JSON.stringify({ error: err.message }, null, 2);
    setStatus("API Error", "offline");
  }
}

fileInput?.addEventListener("change", (event) => {
  const file = event.target.files?.[0];
  if (file) {
    processPdfFile(file, file.name);
  }
});

sampleButtons.forEach((btn) => {
  btn.addEventListener("click", async () => {
    const samplePath = btn.getAttribute("data-sample");
    if (!samplePath) return;
    const filename = samplePath.split("/").pop() || "sample.pdf";
    setStatus("Loading sample...", "busy");
    try {
      const res = await fetch(encodeURI(samplePath));
      if (!res.ok) {
        throw new Error(`Sample file not reachable at ${samplePath} (HTTP ${res.status})`);
      }
      const blob = await res.blob();
      await processPdfFile(blob, filename);
    } catch (err) {
      console.error("Sample load error:", err);
      verdictBanner.className = "verdict-banner verdict-fail";
      verdictBadge.textContent = "SAMPLE ERROR";
      verdictSummary.textContent = err.message;
      setStatus("API Ready", "ready");
    }
  });
});

refreshHistoryBtn?.addEventListener("click", loadHistory);

checkBackendHealth();
loadHistory();