const fs = require("fs");
const path = require("path");

const STOP_WORDS = new Set([
  "the", "a", "an", "and", "or", "for", "of", "with", "q1", "q2",
  "meeting", "discussion", "review", "session", "call", "sync",
]);

function normalizeText(value) {
  if (typeof value !== "string") return "";
  return value.toLowerCase().replace(/[-_]/g, " ").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function tokens(value) {
  return new Set(normalizeText(value).split(" ").filter((word) => word && word.length > 2 && !STOP_WORDS.has(word)));
}

function overlap(left, right) {
  const a = tokens(left);
  const b = tokens(right);
  if (!a.size || !b.size) return 0;
  const intersection = [...a].filter((word) => b.has(word)).length;
  const union = new Set([...a, ...b]).size;
  return intersection / union;
}

function parseCrmDate(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  match = /^(\d{2})-(\d{2})\/(\d{4})$/.exec(trimmed);
  if (match) return `${match[3]}-${match[1]}-${match[2]}`;
  match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (match) return `${match[3]}-${match[1]}-${match[2]}`;
  return null;
}

function parseCalendarTime(value) {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

function inferCompany(record) {
  if (record.client_company) return normalizeText(record.client_company);
  const domains = (record.attendees || [])
    .filter((email) => typeof email === "string" && email.includes("@") && !email.toLowerCase().endsWith("@firma.com"))
    .map((email) => normalizeText(email.split("@")[1].split(".")[0]));
  return domains.join(" ");
}

function mergeCalendarDuplicates(records) {
  const unused = [...records];
  const groups = [];
  while (unused.length) {
    const first = unused.shift();
    const group = [first];
    const firstDate = parseCalendarTime(first.start_time);
    const remaining = [];
    for (const candidate of unused) {
      const candidateDate = parseCalendarTime(candidate.start_time);
      const firstAttendees = new Set(first.attendees || []);
      const sharedAttendee = (candidate.attendees || []).some((email) => firstAttendees.has(email));
      const sameDate = firstDate && candidateDate &&
        firstDate.getFullYear() === candidateDate.getFullYear() &&
        firstDate.getMonth() === candidateDate.getMonth() &&
        firstDate.getDate() === candidateDate.getDate();
      const closeTime = firstDate && candidateDate &&
        Math.abs(candidateDate.getTime() - firstDate.getTime()) <= 60 * 60 * 1000;
      const titleOverlap = overlap(first.title || "", candidate.title || "") >= 0.24;
      const companyOverlap = overlap(inferCompany(first), inferCompany(candidate)) >= 0.25;
      if (sameDate && ((sharedAttendee && closeTime) || (titleOverlap && companyOverlap))) {
        group.push(candidate);
      } else {
        remaining.push(candidate);
      }
    }
    groups.push(group);
  }
  return groups;
}

function formatTime(date) {
  if (!date) return null;
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function formatDate(date) {
  if (!date) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function locationConflict(crmLocation, calendarLocation) {
  const crm = normalizeText(crmLocation);
  const cal = normalizeText(calendarLocation);
  if (!crm || !cal || crm === cal) return null;
  if (crm.includes(crmLocation && "zoom") || cal.includes("zoom") || crm.includes("teams") || cal.includes("teams")) {
    const crmVirtual = crm.includes("zoom") || crm.includes("teams");
    const calVirtual = cal.includes("zoom") || cal.includes("teams");
    if (crmVirtual && calVirtual) return null;
  }
  if (crm.includes(cal) || cal.includes(crm)) return null;
  return "location";
}

function reconcile(crmRecords, calendarRecords) {
  const calendarGroups = mergeCalendarDuplicates(calendarRecords);
  const usedCalendar = new Set();
  const meetings = [];

  for (const crm of crmRecords) {
    const crmDate = parseCrmDate(crm.meeting_date);
    const crmTitle = `${crm.subject || ""} ${crm.client_name || ""} ${crm.client_company || ""}`;
    const crmCompany = normalizeText(crm.client_company || "");
    let best = null;

    for (let index = 0; index < calendarGroups.length; index++) {
      if (usedCalendar.has(index)) continue;
      const group = calendarGroups[index];
      const cal = group[0];
      const calDate = parseCalendarTime(cal.start_time);
      const calDateText = formatDate(calDate);
      const calTitle = cal.title || "";
      const calCompany = inferCompany(cal);
      const titleScore = overlap(crmTitle, calTitle);
      const companyMatch = crmCompany && calCompany && overlap(crmCompany, calCompany) >= 0.5;
      const nameMatch = crm.client_name && normalizeText(calTitle).includes(normalizeText(crm.client_name));
      const dateMatch = crmDate && calDateText === crmDate;
      const timeMatch = !crm.meeting_time || !calDate || crm.meeting_time === formatTime(calDate);
      let score = titleScore + (companyMatch || nameMatch ? 0.8 : 0);
      if (dateMatch) {
        score += 1.2;
        if (timeMatch) score += 0.5;
      }
      if (dateMatch && score >= 1.2 && (!best || score > best.score)) {
        best = { index, group, score };
      }
    }

    if (best) usedCalendar.add(best.index);
    meetings.push(reconcilePair(crm, best ? best.group : null));
  }

  for (let index = 0; index < calendarGroups.length; index++) {
    if (usedCalendar.has(index)) continue;
    const group = calendarGroups[index];
    const cal = group[0];
    const start = parseCalendarTime(cal.start_time);
    const end = parseCalendarTime(cal.end_time);
    const duplicateIds = group.length > 1 ? group.map((item) => item.event_id) : [];
    meetings.push({
      id: cal.event_id,
      title: cal.title || "(Untitled meeting)",
      date: formatDate(start),
      time: formatTime(start),
      end_time: formatTime(end),
      location: cal.location,
      status: cal.status,
      sources: ["calendar"],
      provenance: { calendar: group },
      conflicts: duplicateIds.length ? [{
        field: "duplicate",
        values: [{ source: "calendar", value: duplicateIds }],
      }] : [],
      missing_fields: [],
      calendar_duplicate_ids: duplicateIds,
    });
  }

  meetings.sort((a, b) =>
    (a.date || "9999").localeCompare(b.date || "9999") ||
    (a.time || "99:99").localeCompare(b.time || "99:99") ||
    a.title.toLowerCase().localeCompare(b.title.toLowerCase())
  );
  return meetings;
}

function reconcilePair(crm, calendarGroup) {
  const cal = calendarGroup ? calendarGroup[0] : null;
  const crmDate = parseCrmDate(crm.meeting_date);
  const calStart = cal ? parseCalendarTime(cal.start_time) : null;
  const calEnd = cal ? parseCalendarTime(cal.end_time) : null;
  const calDate = formatDate(calStart);
  const calTime = formatTime(calStart);
  const conflicts = [];

  const conflictField = locationConflict(crm.location, cal ? cal.location : null);
  if (conflictField) {
    conflicts.push({
      field: conflictField,
      values: [
        { source: "crm", value: crm.location },
        { source: "calendar", value: cal.location },
      ],
    });
  }

  const crmStatus = normalizeText(crm.status);
  const calStatus = normalizeText(cal ? cal.status : "");
  if (crmStatus && calStatus && crmStatus !== calStatus) {
    conflicts.push({
      field: "status",
      values: [
        { source: "crm", value: crm.status },
        { source: "calendar", value: cal.status },
      ],
    });
  }

  if (crm.meeting_time && calTime && crm.meeting_time !== calTime) {
    conflicts.push({
      field: "time",
      values: [
        { source: "crm", value: crm.meeting_time },
        { source: "calendar", value: calTime },
      ],
    });
  }

  const duplicateIds = calendarGroup && calendarGroup.length > 1
    ? calendarGroup.map((item) => item.event_id)
    : [];
  if (duplicateIds.length) {
    conflicts.push({
      field: "duplicate",
      values: [{ source: "calendar", value: duplicateIds }],
    });
  }

  const title = crm.subject || (cal ? cal.title : "(Untitled meeting)");
  const date = crmDate || calDate;
  const time = crm.meeting_time || calTime;
  const missing_fields = [];
  if (!title) missing_fields.push("title");
  if (!date) missing_fields.push("date");
  if (!time) missing_fields.push("time");

  return {
    id: crm.crm_id || (cal ? cal.event_id : null),
    title,
    date,
    time,
    end_time: formatTime(calEnd),
    location: crm.location || (cal ? cal.location : null),
    status: crm.status || (cal ? cal.status : null),
    sources: cal ? ["crm", "calendar"] : ["crm"],
    provenance: { crm, calendar: calendarGroup || null },
    conflicts,
    missing_fields,
    calendar_duplicate_ids: duplicateIds,
  };
}

function loadReconciled(root) {
  const crm = JSON.parse(fs.readFileSync(path.join(root, "data", "crm_events.json"), "utf8"));
  const calendar = JSON.parse(fs.readFileSync(path.join(root, "data", "calendar_events.json"), "utf8"));
  return reconcile(crm, calendar);
}

module.exports = {
  loadReconciled,
  reconcile,
  parseCrmDate,
};
