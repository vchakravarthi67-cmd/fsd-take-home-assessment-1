let meetings = [];

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function formatConflict(conflict) {
  if (conflict.field === "duplicate") {
    const duplicateValue = conflict.values[0];
    const ids = Array.isArray(duplicateValue.value) ? duplicateValue.value.join(", ") : "";
    return `Possible duplicate calendar records: ${ids}`;
  }
  const crm = conflict.values.find((item) => item.source === "crm");
  const cal = conflict.values.find((item) => item.source === "calendar");
  const field = escapeHtml(conflict.field);
  return `<strong>${field}</strong>: CRM <b>${escapeHtml(crm?.value ?? "missing")}</b> · Calendar <b>${escapeHtml(cal?.value ?? "missing")}</b>`;
}

function render() {
  const search = document.querySelector("#search").value.toLowerCase().trim();
  const source = document.querySelector("#source-filter").value;
  const filtered = meetings.filter((meeting) => {
    const haystack = [meeting.title, meeting.location, meeting.status, meeting.date]
      .join(" ").toLowerCase();
    const matchesSearch = !search || haystack.includes(search);
    const matchesSource =
      source === "all"
      || (source === "both" && meeting.sources.length === 2)
      || (source === "crm" && meeting.sources.length === 1 && meeting.sources[0] === "crm")
      || (source === "calendar" && meeting.sources.length === 1 && meeting.sources[0] === "calendar");
    return matchesSearch && matchesSource;
  });

  document.querySelector("#summary").textContent =
    `${filtered.length} meeting${filtered.length === 1 ? "" : "s"} · ${meetings.filter((item) => item.conflicts.length).length} with conflicts`;

  document.querySelector("#meetings").innerHTML = filtered.map((meeting) => {
    const sourceBadges = meeting.sources.map((source) =>
      `<span class="badge ${source}">${source === "crm" ? "CRM" : "Calendar"}</span>`
    ).join("");
    const conflictBadge = meeting.conflicts.length
      ? `<span class="badge conflict">${meeting.conflicts.length} conflict${meeting.conflicts.length === 1 ? "" : "s"}</span>`
      : "";
    const conflicts = meeting.conflicts.map((conflict) =>
      `<div class="conflict-row">${formatConflict(conflict)}</div>`
    ).join("");

    return `
      <article class="meeting ${meeting.conflicts.length ? "has-conflict" : ""}">
        <div class="meeting-header">
          <h2>${escapeHtml(meeting.title)}</h2>
          <div class="badges">${sourceBadges}${conflictBadge}</div>
        </div>
        <div class="meta">
          <strong>Date</strong><span>${escapeHtml(meeting.date || "Unknown")}</span>
          <strong>Time</strong><span>${escapeHtml(meeting.time || "Unknown")}${meeting.end_time ? " – " + escapeHtml(meeting.end_time) : ""}</span>
          <strong>Location</strong><span>${escapeHtml(meeting.location || "Not specified")}</span>
          <strong>Status</strong><span>${escapeHtml(meeting.status || "Unknown")}</span>
        </div>
        ${conflicts ? `<div class="conflicts"><b>Data conflicts</b>${conflicts}</div>` : ""}
        <details class="provenance">
          <summary>View source data</summary>
          <pre>${escapeHtml(JSON.stringify(meeting.provenance, null, 2))}</pre>
        </details>
      </article>`;
  }).join("") || '<p>No meetings match this filter.</p>';
}

async function load() {
  try {
    const response = await fetch("/api/meetings");
    if (!response.ok) throw new Error("API request failed");
    const payload = await response.json();
    meetings = payload.meetings;
    render();
  } catch (error) {
    document.querySelector("#meetings").innerHTML =
      `<p>Could not load meetings: ${escapeHtml(error.message)}</p>`;
  }
}

document.querySelector("#search").addEventListener("input", render);
document.querySelector("#source-filter").addEventListener("change", render);
load();
