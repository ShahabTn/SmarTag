// Pure video study helpers for SmarTag: Skip Zones, effective duration, chapter marks, and playlist filters.
// Loaded in the browser as window.SmarVideo and in Node tests via require('./video.js').
(function (root) {
  'use strict';

  const CLOCK_RE = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/;
  const SKIP_LINE_RE = /^\s*skip\s+((?:\d{1,2}:)?\d{1,2}:\d{2})\s*[-–—]\s*((?:\d{1,2}:)?\d{1,2}:\d{2})(?:\s+(.*))?$/i;
  const TIME_RE = /\b(?:\d{1,2}:)?\d{1,2}:\d{2}\b/g;

  /** Parse MM:SS or HH:MM:SS strictly; returns seconds or null if invalid. */
  function parseClock(str) {
    const m = CLOCK_RE.exec(String(str || '').trim());
    if (!m) return null;
    const h = m[1] !== undefined ? Number(m[1]) : 0;
    const min = Number(m[2]);
    const sec = Number(m[3]);
    if (!Number.isFinite(h) || !Number.isFinite(min) || !Number.isFinite(sec)) return null;
    if (h < 0 || min < 0 || sec < 0 || sec >= 60) return null;
    if (m[1] !== undefined && min >= 60) return null;
    return h * 3600 + min * 60 + sec;
  }

  /** Format seconds as MM:SS or HH:MM:SS. */
  function fmtClock(sec) {
    sec = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const pad = (x) => String(x).padStart(2, '0');
    return h ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  /** Parse raw individual `skip START-END [label]` lines with line numbers for UI deletion. */
  function parseSkipLines(noteText) {
    const out = [];
    String(noteText || '').split('\n').forEach((line, idx) => {
      const m = SKIP_LINE_RE.exec(line);
      if (!m) return;
      const start = parseClock(m[1]);
      const end = parseClock(m[2]);
      if (start === null || end === null || end <= start) return;
      out.push({
        start,
        end,
        label: (m[3] || '').trim(),
        startLabel: m[1],
        endLabel: m[2],
        line: idx,
      });
    });
    return out;
  }

  /** Parse and merge overlapping/adjacent skip zones sorted by start time. */
  function parseSkipZones(noteText) {
    const raw = parseSkipLines(noteText)
      .map((z) => ({ start: z.start, end: z.end, label: z.label }))
      .sort((a, b) => a.start - b.start || a.end - b.end);
    const merged = [];
    for (const z of raw) {
      const prev = merged[merged.length - 1];
      if (prev && z.start <= prev.end) {
        prev.end = Math.max(prev.end, z.end);
        if (z.label && prev.label !== z.label) {
          prev.label = prev.label ? `${prev.label} · ${z.label}` : z.label;
        }
      } else {
        merged.push({ ...z });
      }
    }
    return merged;
  }

  /** Compute trading duration in seconds excluding skip zones (clamped to [0, totalSec]). */
  function effectiveDuration(totalSec, skipZones) {
    const total = Math.max(0, Number(totalSec) || 0);
    if (!total || !Array.isArray(skipZones) || !skipZones.length) return total;
    let skipped = 0;
    for (const z of skipZones) {
      const s = Math.max(0, Math.min(total, Number(z.start) || 0));
      const e = Math.max(0, Math.min(total, Number(z.end) || 0));
      if (e > s) skipped += e - s;
    }
    return Math.max(0, total - skipped);
  }

  /** Compact human duration: 45s, 54m, 1h 12m, 1h. */
  function formatShortDur(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    if (sec < 60) return `${sec}s`;
    const mins = Math.round(sec / 60);
    if (mins < 60) return `${mins}m`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  }

  /** Return { zone, jumpTo } when currentTime is inside an active skip zone, else null. */
  function findSkipTarget(currentTime, skipZones, ignoredZoneEnd) {
    const t = Number(currentTime);
    if (!Number.isFinite(t) || !Array.isArray(skipZones)) return null;
    for (const z of skipZones) {
      if (t >= z.start && t < z.end - 0.25) {
        if (
          ignoredZoneEnd !== null &&
          ignoredZoneEnd !== undefined &&
          z.end <= ignoredZoneEnd + 0.5 &&
          t < ignoredZoneEnd
        ) {
          return null;
        }
        return { zone: z, jumpTo: z.end };
      }
    }
    return null;
  }

  /** Extract clickable timestamp marks from notes, excluding `skip …` lines. */
  function parseNoteMarks(noteText) {
    const out = [];
    String(noteText || '').split('\n').forEach((line, i) => {
      if (SKIP_LINE_RE.test(line)) return;
      const found = line.match(TIME_RE);
      if (!found) return;
      found.forEach((tm) => {
        const sec = parseClock(tm);
        if (sec === null) return;
        const text = line.replace(TIME_RE, '').replace(/^[\s\-–:|\]\[]+/, '').trim();
        out.push({ t: sec, label: tm, text, line: i });
      });
    });
    return out;
  }

  /** Find next (dir > 0) or previous (dir < 0, with 2s grace window) timestamp mark. */
  function nextPrevMark(currentTime, marks, dir) {
    if (!Array.isArray(marks) || !marks.length) return null;
    const sorted = [...marks].sort((a, b) => a.t - b.t);
    const t = Number(currentTime) || 0;
    if (dir > 0) {
      return sorted.find((m) => m.t > t + 0.5) || null;
    }
    for (let i = sorted.length - 1; i >= 0; i--) {
      if (sorted[i].t < t - 2) return sorted[i];
    }
    return null;
  }

  /** Append a formatted `skip START-END [label]` line cleanly to noteText. */
  function appendSkipLine(noteText, startSec, endSec, label) {
    let a = Math.max(0, Math.floor(Number(startSec) || 0));
    let b = Math.max(0, Math.floor(Number(endSec) || 0));
    if (a > b) { const tmp = a; a = b; b = tmp; }
    if (b <= a) return String(noteText || '');
    const cleanLabel = String(label || '').replace(/\s+/g, ' ').trim();
    const line = `skip ${fmtClock(a)}-${fmtClock(b)}${cleanLabel ? ' ' + cleanLabel : ''}`;
    const base = String(noteText || '').replace(/\s+$/, '');
    return base ? `${base}\n${line}` : line;
  }

  /** Filter predicate for the Course Playlist view. */
  function matchPlaylistFilter(filter, item) {
    if (!filter || filter === 'all') return true;
    if (filter === 'progress') return !!item.inProgress;
    if (filter === 'unwatched') return !item.watched;
    if (filter === 'notes') return !!item.hasNotes;
    if (filter === 'star') return !!item.star;
    if (filter === 'ask') return !!item.ask;
    return true;
  }

  /** True if a note line is a skip zone or starts with a timestamp mark. */
  function isTimeLine(line) {
    const s = String(line || '');
    return SKIP_LINE_RE.test(s) || /^\s*(?:\d{1,2}:)?\d{1,2}:\d{2}\b/.test(s);
  }

  /** Return only non-timestamp, non-skip explanation lines from a note. */
  function extractProse(noteText) {
    return String(noteText || '')
      .split('\n')
      .filter((l) => !isTimeLine(l))
      .join('\n')
      .replace(/^\n+|\n+$/g, '');
  }

  /** Return only Jump-Note and Skip Zone lines from a note. */
  function extractTimeLines(noteText) {
    return String(noteText || '')
      .split('\n')
      .filter((l) => isTimeLine(l));
  }

  /** Combine clean prose explanation with existing Jump-Note & Skip Zone lines. */
  function combineProseAndTimes(proseText, existingFullNote) {
    const prose = String(proseText || '').replace(/\s+$/, '');
    const times = extractTimeLines(existingFullNote);
    if (!prose && !times.length) return '';
    if (!times.length) return prose;
    if (!prose) return times.join('\n');
    return `${prose}\n${times.join('\n')}`;
  }

  /** Extract timestamp { t, timeLabel, text } from a link label like "37:43 · SMT". */
  function parseLinkTime(label) {
    const s = String(label || '').trim();
    if (!s) return null;
    const m = s.match(/\b((?:\d{1,2}:)?\d{1,2}:\d{2})\b/);
    if (!m) return null;
    const t = parseClock(m[1]);
    if (t === null) return null;
    const text = s.replace(m[0], '').replace(/^[\s·\-–:|]+|[\s·\-–:|]+$/g, '').trim();
    return { t, timeLabel: m[1], text };
  }

  /** Match a video filename like "01_26 0103.mp4" with a picture session like "01_260103". */
  function matchVideoSessionName(videoName, sessionName) {
    const norm = (x) => String(x || '').replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    const a = norm(videoName);
    const b = norm(sessionName);
    if (a.length < 4 || b.length < 4) return false;
    return a === b || a.includes(b) || b.includes(a);
  }

  const api = {
    parseClock,
    fmtClock,
    parseSkipLines,
    parseSkipZones,
    effectiveDuration,
    formatShortDur,
    findSkipTarget,
    parseNoteMarks,
    nextPrevMark,
    appendSkipLine,
    matchPlaylistFilter,
    isTimeLine,
    extractProse,
    extractTimeLines,
    combineProseAndTimes,
    parseLinkTime,
    matchVideoSessionName,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SmarVideo = api;
})(typeof window !== 'undefined' ? window : this);
