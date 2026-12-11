const API_BASE_URL =
  window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
    ? "http://127.0.0.1:8000"
    : "https://credenclear-api.onrender.com";

const EXTRACT_ENDPOINT = `${API_BASE_URL}/api/extract`;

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
];

const fileInput = document.getElementById("coi-file-input");
const sampleButtons = document.querySelectorAll(".sample-btn");
const backendStatus = document.getElementById("backend-status");
const docFilename = document.getElementById("doc-filename");
const pdfFrame = document.getElementById("pdf-frame");
const pdfPlaceholder = document.getElementById("pdf-placeholder");
const verdictBanner = document.getElementById("verdict-banner");
const verdictBadge = document.getElementById("verdict-badge");
const verdictSummary = document.getElementById("verdict-summary");
const rulesList = document.getElementById("rules-list");
const rawJsonOutput = document.getElementById("raw-json-output");

let activeObjectUrl = null;

function setStatus(text, isBusy = false) {
  backendStatus.textContent = text;
  backendStatus.classList.toggle("busy", isBusy);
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

function flattenPayload(data) {
  const extracted = data.extracted || data.extraction || data;
  const gl = extracted.general_liability || {};
  const al = extracted.automobile_liability || {};

  return {
    insured_name: extracted.insured_name ?? null,
    producer_name: extracted.producer_name ?? null,
    certificate_holder: extracted.certificate_holder ?? null,
    gl_policy_number: extracted.gl_policy_number ?? gl.policy_number ?? null,
    gl_expiration_date: extracted.gl_expiration_date ?? gl.expiration_date ?? null,
    gl_limit_summary: extracted.gl_limit_summary ?? gl.limit_summary ?? null,
    al_policy_number: extracted.al_policy_number ?? al.policy_number ?? null,
    al_expiration_date: extracted.al_expiration_date ?? al.expiration_date ?? null,
    al_limit_summary:
      extracted.al_limit_summary ?? al.combined_single_limit ?? al.limit_summary ?? null,
  };
}

function renderFields(flatFields) {
  for (const key of FIELD_KEYS) {
    const el = document.getElementById(`field-${key}`);
    if (!el) continue;
    const val = flatFields[key];
    if (val === null || val === undefined || String(val).trim() === "") {
      el.textContent = "Not listed";
      el.classList.add("muted");
    } else {
      el.textContent = String(val);
      el.classList.remove("muted");
    }
  }
}

function renderVerdictAndRules(data) {
  const validation = data.validation || data.compliance || {};
  const rules = validation.rules || validation.checks || data.rules || [];
  const rawStatus = String(
    validation.status || data.status || (rules.length ? "CHECKED" : "EXTRACTED")
  ).toUpperCase();

  verdictBanner.className = "verdict-banner";
  if (rawStatus.includes("FAIL") || rawStatus.includes("NON") || rawStatus.includes("HOLD")) {
    verdictBanner.classList.add("verdict-fail");
    verdictBadge.textContent = "NON-COMPLIANT / HOLD";
  } else if (rawStatus.includes("WARN") || rawStatus.includes("EXPIR")) {
    verdictBanner.classList.add("verdict-warn");
    verdictBadge.textContent = "EXPIRING / REVIEW";
  } else {
    verdictBanner.classList.add("verdict-pass");
    verdictBadge.textContent = "COMPLIANT / APPROVED";
  }

  verdictSummary.textContent =
    validation.summary ||
    data.summary ||
    "Certificate fields extracted and evaluated against compliance thresholds.";

  rulesList.innerHTML = "";
  if (!Array.isArray(rules) || rules.length === 0) {
    const li = document.createElement("li");
    li.className = "rule-item muted";
    li.textContent = "Extraction complete. Connect Rules_Validation output to display line-item checks.";
    rulesList.appendChild(li);
    return;
  }

  for (const rule of rules) {
    const li = document.createElement("li");
    const passed = rule.passed ?? rule.ok ?? rule.status === "PASS";
    li.className = `rule-item ${passed ? "rule-pass" : "rule-fail"}`;
    const label = rule.name || rule.rule || rule.field || "Rule Check";
    const detail = rule.message || rule.reason || (passed ? "Passed" : "Failed");
    li.textContent = `${passed ? "PASS" : "FAIL"} — ${label}: ${detail}`;
    rulesList.appendChild(li);
  }
}

async function processPdfFile(file, filename) {
  showPdfPreview(file, filename);
  setStatus("Analyzing PDF...", true);
  verdictBanner.className = "verdict-banner verdict-neutral";
  verdictBadge.textContent = "ANALYZING";
  verdictSummary.textContent = `Extracting insurance fields and checking compliance for ${filename}...`;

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
    setStatus("Ready");
  } catch (err) {
    console.error("COI processing failed:", err);
    verdictBanner.className = "verdict-banner verdict-fail";
    verdictBadge.textContent = "ERROR";
    verdictSummary.textContent = `Could not process ${filename}: ${err.message}`;
    rawJsonOutput.textContent = JSON.stringify({ error: err.message }, null, 2);
    setStatus("Error");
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
    setStatus("Loading sample...", true);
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
      setStatus("Ready");
    }
  });
});