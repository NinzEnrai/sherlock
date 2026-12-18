/**
 * Sherlock browser half.
 *
 * Registers the left-sidebar launcher and the main-area page. The page talks
 * only to this bundle's Host routes (/api/sherlock/*); it never touches DSH
 * internals or another plugin's DOM.
 */
window.__ModuleLoader__.load({
  id: '@dsh-local/sherlock',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useState } = React

    const NS = 'sherlock'
    const PANEL_ID = 'sherlock'
    const STYLE_ID = 'sherlock'
    const USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
    /** Locale translate function bound by apply; Page is defined at factory scope. */
    let translate = null

    const en = {
      'panel.label': 'Sherlock',
      'page.title': 'Sherlock',
      'page.subtitle': 'Check usernames across public sites with a pinned Sherlock engine and save every run.',
      'page.loading': 'Loading…',
      'page.engine': 'v{version}',
      'page.packSites': '{count} sites pinned',
      'page.allowedSites': '{count} allowed',
      'page.engineReady': 'Engine ready',
      'page.engineDown': 'Engine unavailable',
      'page.refreshStatus': 'Refresh status',
      'page.nsfwConfig': 'NSFW config enabled',
      'page.packHash': 'pack {hash}',
      'tab.username': 'Username',
      'tab.email': 'Email',
      'tab.image': 'Image',
      'form.title': 'New scan',
      'form.usernames': 'Usernames',
      'form.usernames.placeholder': 'octocat, janedoe',
      'form.usernames.hint': 'Up to {max}. Separate with spaces, commas, or new lines.',
      'form.coverage': 'Coverage',
      'form.coverage.all': 'All allowed sites',
      'form.coverage.custom': 'Choose sites',
      'form.coverage.allHint': '{count} sites',
      'form.siteSearch': 'Search sites',
      'form.siteSearch.placeholder': 'GitHub, GitLab, Reddit…',
      'form.siteSelected': '{count} selected',
      'form.siteClear': 'Clear',
      'form.siteNsfw': 'NSFW',
      'form.siteEmpty': 'No sites match.',
      'form.siteLoading': 'Loading sites…',
      'form.siteLimited': 'Showing {shown} of {total} matches. Refine the search for more.',
      'form.timeout': 'Request timeout (s)',
      'form.timeout.hint': '5–120 seconds per site',
      'form.nsfw': 'Include NSFW sites',
      'form.nsfw.disabled': 'Disabled by the Host configuration',
      'form.purpose': 'Purpose',
      'form.purpose.placeholder': 'Authorized audit of my own handle',
      'form.consent': 'I confirm I have a legitimate purpose or authorization for these lookups.',
      'form.run': 'Run scan',
      'form.running': 'Starting…',
      'form.busy': 'Another scan is running. Wait for it to finish or cancel it.',
      'form.noUsernames': 'Enter at least one username.',
      'form.invalidUsername': 'Invalid username: {name}',
      'form.tooManyUsernames': 'Use at most {max} usernames.',
      'form.noSites': 'Select at least one site, or choose all sites.',
      'form.nsfwSelection': 'Remove NSFW site selections or enable "Include NSFW sites".',
      'form.consentRequired': 'Confirm the purpose before running.',
      'form.purposeInvalid': 'Purpose must be 3–200 characters.',
      'form.timeoutInvalid': 'Timeout must be an integer from 5 to 120.',
      'form.engineUnavailable': 'The Sherlock engine is not ready. Check the Host configuration.',
      'status.queued': 'Queued',
      'status.running': 'Running',
      'status.succeeded': 'Succeeded',
      'status.failed': 'Failed',
      'status.cancelled': 'Cancelled',
      'counts.claimed': 'Claimed',
      'counts.available': 'Available',
      'counts.unknown': 'Unknown',
      'counts.waf': 'WAF',
      'counts.illegal': 'Illegal',
      'run.noneTitle': 'No run selected',
      'run.noneText': 'Start a scan in the form, or pick a run from history.',
      'run.purpose': 'Purpose: {purpose}',
      'run.started': 'Started {time}',
      'run.finished': 'Finished {time}',
      'run.cancel': 'Cancel run',
      'run.cancelling': 'Cancelling…',
      'run.exportJson': 'Export JSON',
      'run.exportCsv': 'Export CSV',
      'run.progress': 'Sherlock is checking the selected sites. This can take a minute.',
      'run.activeElsewhere': 'A scan is running for {usernames}.',
      'run.viewActive': 'View active run',
      'run.sitePack': 'site pack {hash}',
      'run.caveat': 'A claimed hit is a lead, not proof of identity. Unknown or WAF means the check was inconclusive, not absent.',
      'run.finishedWithError': 'Run error',
      'results.title': 'Results',
      'results.all': 'All statuses',
      'results.searchPlaceholder': 'Filter by site or URL',
      'results.empty': 'No results match this view.',
      'results.emptyPending': 'Results will appear when the run finishes.',
      'results.column.username': 'Username',
      'results.column.site': 'Site',
      'results.column.status': 'Status',
      'results.column.url': 'URL',
      'results.column.http': 'HTTP',
      'results.column.time': 'Time',
      'results.count': '{shown} of {total} rows',
      'history.title': 'History',
      'history.empty': 'No runs yet.',
      'history.refresh': 'Refresh',
      'history.meta': '{status} · {claimed} claimed · {age}',
      'error.status': 'Could not load status: {error}',
      'error.sites': 'Could not load sites: {error}',
      'error.runs': 'Could not load history: {error}',
      'error.run': 'Could not load run: {error}',
      'error.start': 'Could not start scan: {error}',
      'error.cancel': 'Could not cancel run: {error}',
      'error.action': '{error}',
      'notice.packMissing': 'Site pack unavailable: {error}',
      'notice.engineMissing': 'Engine unavailable: {error}',
      'footer': 'Pinned Sherlock {version} · {sites} sites · results are leads, not identity proof.',
      'email.title': 'Email pivot',
      'email.subtitle': 'Safe public-source checks: DNS, Gravatar hash lookup, and optional HIBP breach names when configured. No passwords, hashes, stealer logs, or login-bypass data.',
      'email.address': 'Email address',
      'email.addressPlaceholder': 'alice@example.com',
      'email.gravatar': 'Check Gravatar (hash only; raw address not sent)',
      'email.dns': 'Resolve the domain in DNS',
      'email.run': 'Run email pivot',
      'email.running': 'Checking…',
      'image.title': 'Image evidence',
      'image.subtitle': 'Local-only evidence pack: SHA-256, EXIF/GPS, local OCR, and manual reverse-search links. The image is never uploaded automatically.',
      'image.path': 'Image path on this machine',
      'image.pathPlaceholder': '/root/OSINT/cases/photo.jpg',
      'image.ocr': 'Run local Tesseract OCR',
      'image.run': 'Analyze image',
      'image.running': 'Analyzing…',
      'suite.emptyTitle': 'No result yet',
      'suite.emptyText': 'Submit the form to run this provider.',
      'suite.findings': 'Findings',
      'suite.noFindings': 'No findings.',
      'suite.errors': 'Errors',
      'suite.checks': 'Source checks',
      'suite.externalUpload': 'External uploads are disabled for this provider.',
      'suite.manualFollowups': 'Manual follow-ups (review before sharing the image)',
      'suite.resultHead': '{provider} · {target}',
      'suite.timeout': 'Timeout (s)',
    }

    const CSS = `
.sherlock-page {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  font-size: 14px;
  line-height: 1.55;
}
.sherlock-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 24px;
  padding: 16px clamp(16px, 3vw, 28px);
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}
.sherlock-heading { min-width: 0; }
.sherlock-title { margin: 0; font-size: 19px; line-height: 26px; font-weight: 600; }
.sherlock-subtitle { max-width: 78ch; margin: 4px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 19px; }
.sherlock-headerBadges { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.sherlock-pill {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  padding: 0 9px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 999px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  line-height: 18px;
  white-space: nowrap;
}
.sherlock-pill.is-ok { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary); }
.sherlock-pill.is-warn { border-color: var(--dsw-alias-state-warn-primary); color: var(--dsw-alias-state-warn-primary); }
.sherlock-pill.is-bad { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
.sherlock-body {
  flex: 1;
  display: grid;
  grid-template-columns: 350px minmax(0, 1fr);
  min-height: 0;
}
.sherlock-rail {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  padding: 14px;
  overflow: auto;
  border-right: 0.5px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}
.sherlock-panel {
  padding: 12px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 11px;
  background: var(--dsw-alias-bg-layer-2);
}
.sherlock-panelHead { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.sherlock-panelTitle { margin: 0; font-size: 13px; line-height: 18px; font-weight: 600; }
.sherlock-muted { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.sherlock-field { display: flex; flex-direction: column; gap: 4px; margin-top: 10px; }
.sherlock-label { color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 600; }
.sherlock-hint { margin: 0; color: var(--dsw-alias-label-tertiary); font-size: 11.5px; line-height: 17px; }
.sherlock-input, .sherlock-select, .sherlock-textarea {
  box-sizing: border-box;
  width: 100%;
  min-height: 32px;
  padding: 5px 10px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 13px;
}
.sherlock-input:focus-visible, .sherlock-select:focus-visible, .sherlock-textarea:focus-visible {
  outline: none;
  border-color: var(--dsw-alias-brand-primary);
  box-shadow: 0 0 0 1px var(--dsw-alias-brand-primary);
}
.sherlock-input::placeholder, .sherlock-textarea::placeholder { color: var(--dsw-alias-label-tertiary); }
.sherlock-textarea { min-height: 64px; resize: vertical; line-height: 19px; }
.sherlock-row { display: flex; align-items: center; gap: 8px; }
.sherlock-row.is-wrap { flex-wrap: wrap; }
.sherlock-check {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 17px;
  cursor: pointer;
}
.sherlock-check input { margin: 2px 0 0; accent-color: var(--dsw-alias-brand-primary); }
.sherlock-check input:disabled { cursor: not-allowed; }
.sherlock-siteBox {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 190px;
  margin-top: 6px;
  padding: 5px;
  overflow: auto;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-base);
}
.sherlock-siteRow {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 3px 4px;
  border-radius: 5px;
  font-size: 12px;
  line-height: 16px;
  cursor: pointer;
}
.sherlock-siteRow:hover { background: var(--dsw-alias-interactive-bg-hover); }
.sherlock-siteRow input { margin: 0; accent-color: var(--dsw-alias-brand-primary); }
.sherlock-siteName { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sherlock-tiny {
  flex: none;
  padding: 0 5px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 5px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  line-height: 15px;
}
.sherlock-linkButton {
  min-height: 22px;
  padding: 2px 4px;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-link);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}
.sherlock-linkButton:hover { text-decoration: underline; }
.sherlock-linkButton:focus-visible, .sherlock-primary:focus-visible,
.sherlock-secondary:focus-visible, .sherlock-danger:focus-visible,
.sherlock-countCard:focus-visible, .sherlock-historyItem:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.sherlock-primary, .sherlock-secondary, .sherlock-danger {
  box-sizing: border-box;
  min-height: 32px;
  padding: 0 12px;
  border-radius: 8px;
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
}
.sherlock-primary {
  border: 0;
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
}
.sherlock-primary:hover { background: var(--dsw-alias-button-primary-hover); }
.sherlock-primary:disabled, .sherlock-secondary:disabled, .sherlock-danger:disabled { opacity: 0.5; cursor: not-allowed; }
.sherlock-secondary {
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: transparent;
  color: var(--dsw-alias-label-primary);
}
.sherlock-secondary:hover { background: var(--dsw-alias-interactive-bg-hover); }
.sherlock-danger {
  border: 0.5px solid var(--dsw-alias-state-error-primary);
  background: transparent;
  color: var(--dsw-alias-state-error-primary);
}
.sherlock-danger:hover { background: var(--dsw-alias-interactive-bg-hover); }
.sherlock-formError {
  margin-top: 10px;
  padding: 7px 9px;
  border-left: 2px solid var(--dsw-alias-state-error-primary);
  border-radius: 4px;
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 17px;
  overflow-wrap: anywhere;
}
.sherlock-notice {
  margin-bottom: 10px;
  padding: 8px 10px;
  border-left: 2px solid var(--dsw-alias-state-error-primary);
  border-radius: 4px;
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 17px;
  overflow-wrap: anywhere;
}
.sherlock-warnBox {
  padding: 8px 10px;
  border-left: 2px solid var(--dsw-alias-state-warn-primary);
  border-radius: 4px;
  color: var(--dsw-alias-state-warn-primary);
  font-size: 12px;
  line-height: 17px;
  overflow-wrap: anywhere;
}
.sherlock-historyList { display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 0; list-style: none; }
.sherlock-historyItem {
  display: flex;
  flex-direction: column;
  gap: 1px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.sherlock-historyItem:hover { background: var(--dsw-alias-interactive-bg-hover); }
.sherlock-historyItem.is-active { background: var(--dsw-alias-interactive-bg-active); }
.sherlock-historyTitle { font-size: 12.5px; line-height: 17px; overflow-wrap: anywhere; }
.sherlock-historyMeta { color: var(--dsw-alias-label-tertiary); font-size: 11.5px; line-height: 16px; }
.sherlock-main { min-width: 0; min-height: 0; padding: 16px 20px 28px; overflow: auto; }
.sherlock-mainHead { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 10px 16px; }
.sherlock-runTitle { margin: 0; font-size: 17px; line-height: 24px; font-weight: 600; overflow-wrap: anywhere; }
.sherlock-runMeta { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 4px; color: var(--dsw-alias-label-tertiary); font-size: 11.5px; line-height: 17px; }
.sherlock-runActions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.sherlock-badge {
  display: inline-flex;
  align-items: center;
  min-height: 22px;
  padding: 0 8px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 999px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
  line-height: 17px;
  white-space: nowrap;
}
.sherlock-badge.is-claimed { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary); }
.sherlock-badge.is-waf { border-color: var(--dsw-alias-state-warn-primary); color: var(--dsw-alias-state-warn-primary); }
.sherlock-badge.is-illegal, .sherlock-badge.is-failed { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
.sherlock-counts {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
  margin-top: 14px;
}
.sherlock-countCard {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 9px 11px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 9px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.sherlock-countCard:hover { border-color: var(--dsw-alias-border-l2); }
.sherlock-countCard.is-active { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-interactive-bg-active); }
.sherlock-countNumber { font-size: 20px; line-height: 25px; font-weight: 600; font-variant-numeric: tabular-nums; }
.sherlock-countLabel { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 15px; }
.sherlock-progress {
  position: relative;
  height: 3px;
  margin-top: 14px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--dsw-alias-interactive-bg-hover);
}
.sherlock-progress::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  width: 35%;
  border-radius: 999px;
  background: var(--dsw-alias-brand-primary);
  animation: sherlock-progress 1.2s ease-in-out infinite;
}
@keyframes sherlock-progress { from { left: -35%; } to { left: 100%; } }
@media (prefers-reduced-motion: reduce) { .sherlock-progress::after { animation: none; left: 0; width: 100%; opacity: 0.5; } }
.sherlock-resultsHead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; margin-top: 20px; }
.sherlock-resultsTitle { margin: 0; font-size: 14px; font-weight: 600; }
.sherlock-resultsTools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.sherlock-search { width: 190px; max-width: 100%; }
.sherlock-tableWrap {
  margin-top: 8px;
  overflow: auto;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 9px;
}
.sherlock-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.sherlock-table th {
  position: sticky;
  top: 0;
  padding: 7px 9px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-tertiary);
  font-weight: 600;
  text-align: left;
  white-space: nowrap;
}
.sherlock-table td {
  padding: 7px 9px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
  vertical-align: top;
}
.sherlock-table tr:last-child td { border-bottom: 0; }
.sherlock-url { color: var(--dsw-alias-link); text-decoration: none; overflow-wrap: anywhere; }
.sherlock-url:hover { text-decoration: underline; }
.sherlock-ceil { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.sherlock-empty { padding: 22px 16px; color: var(--dsw-alias-label-secondary); font-size: 13px; }
.sherlock-emptyTitle { margin: 0 0 4px; font-size: 17px; line-height: 24px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.sherlock-footer {
  padding: 8px clamp(16px, 3vw, 28px);
  border-top: 0.5px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-tertiary);
  font-size: 11.5px;
}
.sherlock-tabs {
  display: flex;
  gap: 4px;
  padding: 0 clamp(16px, 3vw, 28px);
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
}
.sherlock-tab {
  min-height: 34px;
  padding: 0 12px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.sherlock-tab:hover { color: var(--dsw-alias-label-primary); }
.sherlock-tab.is-active { color: var(--dsw-alias-label-primary); border-bottom-color: var(--dsw-alias-brand-primary); }
.sherlock-suite {
  flex: 1;
  min-height: 0;
  padding: 16px 20px 28px;
  overflow: auto;
}
.sherlock-suiteInner {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 860px;
  margin: 0 auto;
}
.sherlock-suiteTitle { margin: 0; font-size: 17px; line-height: 24px; font-weight: 600; }
.sherlock-suiteSubtitle { margin: 4px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 19px; }
.sherlock-suiteForm { display: flex; flex-direction: column; gap: 2px; }
.sherlock-finding {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 9px 10px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
}
.sherlock-findingHead { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; }
.sherlock-findingSource { font-size: 12.5px; font-weight: 600; }
.sherlock-findingClaim { color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 18px; }
.sherlock-pre {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
}
@media (max-width: 1080px) {
  .sherlock-body { grid-template-columns: 1fr; }
  .sherlock-rail { border-right: 0; border-bottom: 0.5px solid var(--dsw-alias-border-l1); max-height: 360px; }
}
@media (max-width: 720px) {
  .sherlock-counts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .sherlock-main { padding: 14px; }
}
`

    async function api(path, options) {
      const init = { credentials: 'same-origin', headers: { accept: 'application/json' }, ...options }
      if (options && options.body !== undefined) {
        init.headers = { ...init.headers, 'content-type': 'application/json' }
      }
      const response = await fetch(path, init)
      const payload = await response.json().catch(() => null)
      if (!response.ok || payload === null || payload.ok !== true) {
        const message = payload && payload.error && typeof payload.error.message === 'string'
          ? payload.error.message
          : 'HTTP ' + response.status
        throw new Error(message)
      }
      return payload
    }

    function messageOf(error) {
      return error instanceof Error ? error.message : String(error)
    }

    function splitUsernames(value) {
      const out = []
      for (const raw of String(value ?? '').split(/[\s,]+/)) {
        const name = raw.trim()
        if (name !== '' && !out.includes(name)) out.push(name)
      }
      return out
    }

    function externalUrl(value) {
      try {
        const url = new URL(String(value ?? ''))
        return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
      } catch {
        return null
      }
    }

    function formatTime(value) {
      if (!value) return ''
      const date = new Date(value)
      return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString()
    }

    function relativeAge(value) {
      const delta = Date.now() - new Date(value).getTime()
      if (!Number.isFinite(delta) || delta < 0) return 'now'
      const minutes = Math.floor(delta / 60000)
      if (minutes < 1) return 'now'
      if (minutes < 60) return minutes + 'm'
      const hours = Math.floor(minutes / 60)
      if (hours < 24) return hours + 'h'
      return Math.floor(hours / 24) + 'd'
    }

    function zeroCounts() {
      return { claimed: 0, available: 0, unknown: 0, waf: 0, illegal: 0 }
    }

    function downloadFile(name, content, mime) {
      const blob = new Blob([content], { type: mime })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = name
      anchor.style.display = 'none'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }

    function csvCell(value) {
      const text = value === null || value === undefined ? '' : String(value)
      return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
    }

    function resultsToCsv(rows) {
      const header = ['username', 'site', 'status', 'url', 'http_status', 'response_time_s']
      const lines = [header.join(',')]
      for (const row of rows) {
        lines.push([
          row.username,
          row.site,
          row.status,
          row.url,
          row.httpStatus === null || row.httpStatus === undefined ? '' : row.httpStatus,
          row.responseTimeSec === null || row.responseTimeSec === undefined ? '' : row.responseTimeSec,
        ].map(csvCell).join(','))
      }
      return lines.join('\r\n') + '\r\n'
    }

    function OsintIcon({ size }) {
      return h('svg', {
        viewBox: '0 0 24 24',
        width: size,
        height: size,
        fill: 'none',
        'aria-hidden': 'true',
        style: { display: 'block' },
      },
      h('circle', { cx: 11, cy: 11, r: 7, stroke: 'currentColor', strokeWidth: 1.7 }),
      h('path', { d: 'M16.2 16.2 21 21', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' }),
      h('circle', { cx: 11, cy: 9.2, r: 2.1, stroke: 'currentColor', strokeWidth: 1.3 }),
      h('path', { d: 'M7.2 14.7c.6-1.9 2-2.8 3.8-2.8s3.2.9 3.8 2.8', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }))
    }

    function SuiteResult({ result }) {
      const t = (...args) => (typeof translate === 'function' ? translate(...args) : String(args[0]))
      const payload = result || {}
      const findings = Array.isArray(payload.findings) ? payload.findings : []
      const errors = Array.isArray(payload.errors) ? payload.errors : []
      const checks = payload.meta && payload.meta.checks && typeof payload.meta.checks === 'object'
        ? Object.entries(payload.meta.checks)
        : []
      const followups = payload.meta && Array.isArray(payload.meta.manual_followups) ? payload.meta.manual_followups : []
      const checkText = checks.map(([name, check]) => {
        if (!check || typeof check !== 'object') return name
        const state = check.skipped || check.error || (check.status_code !== undefined
          ? 'HTTP ' + check.status_code
          : (check.resolved !== undefined ? String(check.resolved) : 'ok'))
        return name + '=' + state
      }).join(' · ')
      return h('section', { className: 'sherlock-panel' },
        h('div', { className: 'sherlock-panelHead' },
          h('h2', { className: 'sherlock-panelTitle' }, t('suite.resultHead', { provider: payload.provider || 'result', target: payload.target || '' }))),
        h('p', { className: 'sherlock-hint', role: 'status' }, t('suite.findings') + ': ' + findings.length + ' · ' + t('suite.errors') + ': ' + errors.length),
        findings.length === 0
          ? h('p', { className: 'sherlock-hint' }, t('suite.noFindings'))
          : h('div', null, findings.map((finding, index) => h('div', { key: index, className: 'sherlock-finding' },
            h('div', { className: 'sherlock-findingHead' },
              h('span', { className: 'sherlock-badge' }, finding.confidence || 'low'),
              h('span', { className: 'sherlock-findingSource' }, finding.source || 'source'),
              h('span', { className: 'sherlock-findingClaim' }, finding.claim || '')),
            finding.url ? h('a', { className: 'sherlock-url', href: finding.url, target: '_blank', rel: 'noreferrer noopener' }, finding.url) : null,
            Array.isArray(finding.caveats) && finding.caveats.length > 0
              ? h('p', { className: 'sherlock-hint', style: { margin: 0 } }, finding.caveats.join(' '))
              : null))),
        errors.length > 0
          ? h('div', { className: 'sherlock-notice', role: 'alert' }, errors.map((error, index) => h('div', { key: index }, (error.source || 'error') + ': ' + (error.message || ''))))
          : null,
        checkText !== '' ? h('p', { className: 'sherlock-hint', style: { margin: '8px 0 0' } }, t('suite.checks') + ': ' + checkText) : null,
        followups.length > 0
          ? h('div', { style: { marginTop: '10px' } },
            h('p', { className: 'sherlock-hint' }, t('suite.manualFollowups')),
            h('div', { className: 'sherlock-row is-wrap' },
              followups.map((item, index) => h('a', { key: index, className: 'sherlock-url', href: item.url, target: '_blank', rel: 'noreferrer noopener' }, item.name))))
          : null,
        payload.meta && payload.meta.external_upload === false
          ? h('p', { className: 'sherlock-hint', style: { marginTop: '10px' } }, t('suite.externalUpload'))
          : null)
    }

    function EmailPanel() {
      const t = (...args) => (typeof translate === 'function' ? translate(...args) : String(args[0]))
      const [address, setAddress] = useState('')
      const [gravatar, setGravatar] = useState(true)
      const [dns, setDns] = useState(true)
      const [timeoutSec, setTimeoutSec] = useState('10')
      const [result, setResult] = useState(null)
      const [error, setError] = useState('')
      const [loading, setLoading] = useState(false)

      const submit = async (event) => {
        event.preventDefault()
        setError('')
        setLoading(true)
        try {
          const payload = await api('/api/sherlock/suite/email', {
            method: 'POST',
            body: JSON.stringify({
              address: address.trim(),
              includeGravatar: gravatar,
              includeDns: dns,
              timeoutSec: Number(timeoutSec),
            }),
          })
          setResult(payload.result)
        } catch (submitError) {
          setError(messageOf(submitError))
        } finally {
          setLoading(false)
        }
      }

      return h('section', { className: 'sherlock-suite' },
        h('div', { className: 'sherlock-suiteInner' },
          h('div', null,
            h('h2', { className: 'sherlock-suiteTitle' }, t('email.title')),
            h('p', { className: 'sherlock-suiteSubtitle' }, t('email.subtitle'))),
          h('form', { className: 'sherlock-panel sherlock-suiteForm', onSubmit: submit },
            h('div', { className: 'sherlock-field' },
              h('label', { className: 'sherlock-label', htmlFor: 'sherlock-email' }, t('email.address')),
              h('input', {
                id: 'sherlock-email',
                className: 'sherlock-input',
                type: 'email',
                value: address,
                placeholder: t('email.addressPlaceholder'),
                onChange: (event) => setAddress(event.target.value),
              })),
            h('label', { className: 'sherlock-check', style: { marginTop: '8px' } },
              h('input', { type: 'checkbox', checked: gravatar, onChange: (event) => setGravatar(event.target.checked) }),
              h('span', null, t('email.gravatar'))),
            h('label', { className: 'sherlock-check', style: { marginTop: '6px' } },
              h('input', { type: 'checkbox', checked: dns, onChange: (event) => setDns(event.target.checked) }),
              h('span', null, t('email.dns'))),
            h('div', { className: 'sherlock-field' },
              h('label', { className: 'sherlock-label', htmlFor: 'sherlock-email-timeout' }, t('suite.timeout')),
              h('input', {
                id: 'sherlock-email-timeout',
                className: 'sherlock-input',
                type: 'number',
                min: 1,
                max: 60,
                value: timeoutSec,
                onChange: (event) => setTimeoutSec(event.target.value),
              })),
            error !== '' ? h('div', { className: 'sherlock-formError', role: 'alert' }, error) : null,
            h('div', { style: { marginTop: '12px' } },
              h('button', {
                type: 'submit',
                className: 'sherlock-primary',
                disabled: loading || address.trim() === '',
              }, loading ? t('email.running') : t('email.run')))),
          result !== null
            ? h(SuiteResult, { result })
            : h('section', { className: 'sherlock-panel' },
              h('p', { className: 'sherlock-hint', style: { margin: '0 0 4px', fontWeight: 600 } }, t('suite.emptyTitle')),
              h('p', { className: 'sherlock-hint', style: { margin: 0 } }, t('suite.emptyText')))))
    }

    function ImagePanel() {
      const t = (...args) => (typeof translate === 'function' ? translate(...args) : String(args[0]))
      const [imagePath, setImagePath] = useState('')
      const [ocr, setOcr] = useState(true)
      const [timeoutSec, setTimeoutSec] = useState('30')
      const [result, setResult] = useState(null)
      const [error, setError] = useState('')
      const [loading, setLoading] = useState(false)

      const submit = async (event) => {
        event.preventDefault()
        setError('')
        setLoading(true)
        try {
          const payload = await api('/api/sherlock/suite/image', {
            method: 'POST',
            body: JSON.stringify({
              path: imagePath.trim(),
              ocr,
              timeoutSec: Number(timeoutSec),
            }),
          })
          setResult(payload.result)
        } catch (submitError) {
          setError(messageOf(submitError))
        } finally {
          setLoading(false)
        }
      }

      return h('section', { className: 'sherlock-suite' },
        h('div', { className: 'sherlock-suiteInner' },
          h('div', null,
            h('h2', { className: 'sherlock-suiteTitle' }, t('image.title')),
            h('p', { className: 'sherlock-suiteSubtitle' }, t('image.subtitle'))),
          h('form', { className: 'sherlock-panel sherlock-suiteForm', onSubmit: submit },
            h('div', { className: 'sherlock-field' },
              h('label', { className: 'sherlock-label', htmlFor: 'sherlock-image-path' }, t('image.path')),
              h('input', {
                id: 'sherlock-image-path',
                className: 'sherlock-input',
                type: 'text',
                value: imagePath,
                placeholder: t('image.pathPlaceholder'),
                spellCheck: false,
                onChange: (event) => setImagePath(event.target.value),
              })),
            h('label', { className: 'sherlock-check', style: { marginTop: '8px' } },
              h('input', { type: 'checkbox', checked: ocr, onChange: (event) => setOcr(event.target.checked) }),
              h('span', null, t('image.ocr'))),
            h('div', { className: 'sherlock-field' },
              h('label', { className: 'sherlock-label', htmlFor: 'sherlock-image-timeout' }, t('suite.timeout')),
              h('input', {
                id: 'sherlock-image-timeout',
                className: 'sherlock-input',
                type: 'number',
                min: 1,
                max: 300,
                value: timeoutSec,
                onChange: (event) => setTimeoutSec(event.target.value),
              })),
            error !== '' ? h('div', { className: 'sherlock-formError', role: 'alert' }, error) : null,
            h('div', { style: { marginTop: '12px' } },
              h('button', {
                type: 'submit',
                className: 'sherlock-primary',
                disabled: loading || imagePath.trim() === '',
              }, loading ? t('image.running') : t('image.run')))),
          result !== null
            ? h(SuiteResult, { result })
            : h('section', { className: 'sherlock-panel' },
              h('p', { className: 'sherlock-hint', style: { margin: '0 0 4px', fontWeight: 600 } }, t('suite.emptyTitle')),
              h('p', { className: 'sherlock-hint', style: { margin: 0 } }, t('suite.emptyText')))))
    }

    function Page() {
      const [status, setStatus] = useState(null)
      const [statusError, setStatusError] = useState('')
      const [sites, setSites] = useState([])
      const [sitesError, setSitesError] = useState('')
      const [sitesLoading, setSitesLoading] = useState(true)
      const [runs, setRuns] = useState([])
      const [runsError, setRunsError] = useState('')
      const [run, setRun] = useState(null)
      const [runId, setRunId] = useState(null)
      const [actionError, setActionError] = useState('')

      const [usernamesInput, setUsernamesInput] = useState('')
      const [siteMode, setSiteMode] = useState('all')
      const [selectedSites, setSelectedSites] = useState([])
      const [siteQuery, setSiteQuery] = useState('')
      const [timeoutSec, setTimeoutSec] = useState('15')
      const [includeNsfw, setIncludeNsfw] = useState(false)
      const [purpose, setPurpose] = useState('')
      const [authorized, setAuthorized] = useState(false)
      const [formError, setFormError] = useState('')
      const [starting, setStarting] = useState(false)
      const [cancelling, setCancelling] = useState(false)

      const [statusFilter, setStatusFilter] = useState('claimed')
      const [resultQuery, setResultQuery] = useState('')
      const [activeTab, setActiveTab] = useState('username')

      /** Delegates to the function bound in apply; Page is outside apply's scope. */
      const t = (...args) => (typeof translate === 'function' ? translate(...args) : String(args[0]))

      const refreshStatus = async () => {
        try {
          const payload = await api('/api/sherlock/status')
          setStatus(payload)
          setStatusError('')
        } catch (error) {
          setStatusError(t('error.status', { error: messageOf(error) }))
        }
      }

      const refreshRuns = async () => {
        try {
          const payload = await api('/api/sherlock/runs?limit=50')
          setRuns(Array.isArray(payload.runs) ? payload.runs : [])
          setRunsError('')
        } catch (error) {
          setRunsError(t('error.runs', { error: messageOf(error) }))
        }
      }

      const loadRun = async (id) => {
        try {
          const payload = await api('/api/sherlock/run?id=' + encodeURIComponent(id))
          setRun(payload.run)
          setRunId(payload.run.id)
          setStatusFilter('claimed')
          setResultQuery('')
          setActionError('')
        } catch (error) {
          setActionError(t('error.run', { error: messageOf(error) }))
        }
      }

      useEffect(() => {
        let live = true
        const boot = async () => {
          try {
            const payload = await api('/api/sherlock/status')
            if (!live) return
            setStatus(payload)
            setStatusError('')
            if (payload.limits && payload.limits.defaultTimeoutSec) setTimeoutSec(String(payload.limits.defaultTimeoutSec))
            if (payload.activeRunId) {
              try {
                const active = await api('/api/sherlock/run?id=' + encodeURIComponent(payload.activeRunId))
                if (live) {
                  setRun(active.run)
                  setRunId(active.run.id)
                }
              } catch {
                /* status already tells the user a run exists */
              }
            }
          } catch (error) {
            if (live) setStatusError(t('error.status', { error: messageOf(error) }))
          }
          try {
            const payload = await api('/api/sherlock/sites')
            if (live) {
              setSites(Array.isArray(payload.sites) ? payload.sites : [])
              setSitesError('')
              setSitesLoading(false)
            }
          } catch (error) {
            if (live) {
              setSitesError(t('error.sites', { error: messageOf(error) }))
              setSitesLoading(false)
            }
          }
          try {
            const payload = await api('/api/sherlock/runs?limit=50')
            if (live) {
              setRuns(Array.isArray(payload.runs) ? payload.runs : [])
              setRunsError('')
            }
          } catch (error) {
            if (live) setRunsError(t('error.runs', { error: messageOf(error) }))
          }
        }
        boot()
        return () => { live = false }
      }, [])

      const runIsActive = run !== null && (run.status === 'queued' || run.status === 'running')
      useEffect(() => {
        if (!runIsActive || run === null) return undefined
        let stopped = false
        const id = run.id
        const timer = setInterval(async () => {
          try {
            const payload = await api('/api/sherlock/run?id=' + encodeURIComponent(id))
            if (stopped) return
            const next = payload.run
            setRun(next)
            if (next.status !== 'queued' && next.status !== 'running') {
              refreshRuns()
              refreshStatus()
              // The Host clears its active-run lock just after the final meta is
              // written; refresh once more so the form re-enables reliably.
              setTimeout(refreshStatus, 400)
            }
          } catch (error) {
            if (!stopped) setActionError(t('error.run', { error: messageOf(error) }))
          }
        }, 1000)
        return () => {
          stopped = true
          clearInterval(timer)
        }
      }, [runIsActive, run === null ? '' : run.id])

      // Keep the engine/active-run indicator fresh so a scan started by an
      // agent is discoverable without a manual refresh.
      useEffect(() => {
        const timer = setInterval(() => { refreshStatus() }, 5000)
        return () => clearInterval(timer)
      }, [])

      const visibleSites = useMemo(() => {
        const text = siteQuery.trim().toLowerCase()
        const filtered = text === ''
          ? sites
          : sites.filter((site) => (site.name + ' ' + site.urlMain).toLowerCase().includes(text))
        return { total: filtered.length, rows: filtered.slice(0, 250) }
      }, [sites, siteQuery])

      const nsfwNames = useMemo(() => new Set(sites.filter((site) => site.nsfw).map((site) => site.name)), [sites])
      const allowNsfw = Boolean(status && status.allowNsfw)
      const nsfwOptedIn = allowNsfw && includeNsfw
      const effectiveSiteCount = status && status.sitePack && status.sitePack.ok
        ? status.sitePack.siteCount - (nsfwOptedIn ? 0 : status.sitePack.nsfwCount)
        : 0

      const toggleSite = (name) => {
        setSelectedSites((current) => (current.includes(name) ? current.filter((item) => item !== name) : [...current, name]))
      }

      const changeNsfw = (checked) => {
        setIncludeNsfw(checked)
        if (!checked) {
          setSelectedSites((current) => current.filter((name) => !nsfwNames.has(name)))
        }
      }

      const validateForm = () => {
        if (!status || !status.engine || !status.engine.ok) return t('form.engineUnavailable')
        const names = splitUsernames(usernamesInput)
        if (names.length === 0) return t('form.noUsernames')
        const max = status.limits && status.limits.maxUsernames ? status.limits.maxUsernames : 5
        for (const name of names) {
          if (!USERNAME_RE.test(name)) return t('form.invalidUsername', { name: name.slice(0, 48) })
        }
        if (names.length > max) return t('form.tooManyUsernames', { max: String(max) })
        if (siteMode === 'custom') {
          if (selectedSites.length === 0) return t('form.noSites')
          if (!nsfwOptedIn && selectedSites.some((name) => nsfwNames.has(name))) return t('form.nsfwSelection')
        }
        const seconds = Number(timeoutSec)
        if (!Number.isInteger(seconds) || seconds < 5 || seconds > 120) return t('form.timeoutInvalid')
        if (!authorized) return t('form.consentRequired')
        const trimmed = purpose.trim()
        if (trimmed.length < 3 || trimmed.length > 200) return t('form.purposeInvalid')
        return ''
      }

      const submit = async (event) => {
        event.preventDefault()
        setFormError('')
        setActionError('')
        const validation = validateForm()
        if (validation !== '') {
          setFormError(validation)
          return
        }
        setStarting(true)
        try {
          const names = splitUsernames(usernamesInput)
          const body = {
            usernames: names,
            sites: siteMode === 'custom' ? selectedSites : null,
            includeNsfw: nsfwOptedIn,
            timeoutSec: Number(timeoutSec),
            consent: { authorized: true, purpose: purpose.trim() },
          }
          const payload = await api('/api/sherlock/runs', { method: 'POST', body: JSON.stringify(body) })
          setRun(payload.run)
          setRunId(payload.run.id)
          setStatusFilter('claimed')
          setResultQuery('')
          refreshRuns()
          refreshStatus()
        } catch (error) {
          setActionError(t('error.start', { error: messageOf(error) }))
        } finally {
          setStarting(false)
        }
      }

      const cancelRun = async () => {
        if (run === null) return
        setCancelling(true)
        setActionError('')
        try {
          const payload = await api('/api/sherlock/run/cancel', { method: 'POST', body: JSON.stringify({ id: run.id }) })
          setRun(payload.run)
          refreshRuns()
          refreshStatus()
        } catch (error) {
          setActionError(t('error.cancel', { error: messageOf(error) }))
        } finally {
          setCancelling(false)
        }
      }

      const counts = run !== null && run.counts ? { ...zeroCounts(), ...run.counts } : zeroCounts()
      const allResults = run !== null && Array.isArray(run.results) ? run.results : []
      const statusFiltered = allResults.filter((row) => {
        if (statusFilter === 'all') return true
        return row.status === statusFilter
      })
      const query = resultQuery.trim().toLowerCase()
      const filteredResults = query === ''
        ? statusFiltered
        : statusFiltered.filter((row) => (row.site + ' ' + row.url + ' ' + row.username).toLowerCase().includes(query))

      const handleExportJson = () => {
        if (run === null || filteredResults.length === 0) return
        const name = 'sherlock-' + (run.usernames && run.usernames[0] ? run.usernames[0] : 'run') + '-' + run.id.slice(0, 8) + '.json'
        downloadFile(name, JSON.stringify({
          ...run,
          results: filteredResults,
          exportedView: { status: statusFilter, query: resultQuery.trim() },
          exportedAt: new Date().toISOString(),
        }, null, 2) + '\n', 'application/json')
      }
      const handleExportCsv = () => {
        if (run === null || filteredResults.length === 0) return
        const name = 'sherlock-' + (run.usernames && run.usernames[0] ? run.usernames[0] : 'run') + '-' + run.id.slice(0, 8) + '.csv'
        downloadFile(name, resultsToCsv(filteredResults), 'text/csv;charset=utf-8')
      }

      const engine = status && status.engine ? status.engine : null
      const pack = status && status.sitePack ? status.sitePack : null
      const busy = Boolean(status && status.activeRunId)
      const runCounts = ['claimed', 'available', 'unknown', 'waf', 'illegal']
      const activeStatus = runIsActive
      const validationMessage = validateForm()
      const formValid = validationMessage === ''
      const activeElsewhere = Boolean(status && status.activeRunId && status.activeRun && (run === null || run.id !== status.activeRunId))

      return h('div', { className: 'sherlock-page' },
        h('header', { className: 'sherlock-header' },
          h('div', { className: 'sherlock-heading' },
            h('h1', { className: 'sherlock-title' }, t('page.title')),
            h('p', { className: 'sherlock-subtitle' }, t('page.subtitle'))),
          h('div', { className: 'sherlock-headerBadges' },
            engine === null
              ? h('span', { className: 'sherlock-pill' }, t('page.loading'))
              : h('span', { className: 'sherlock-pill ' + (engine.ok ? 'is-ok' : 'is-bad') },
                engine.ok ? t('page.engineReady') : t('page.engineDown'),
                engine.ok && engine.version ? ' · ' + t('page.engine', { version: engine.version }) : ''),
            pack !== null && pack.ok
              ? h('span', { className: 'sherlock-pill' }, t('page.packSites', { count: String(pack.siteCount) }))
              : null,
            pack !== null && pack.ok
              ? h('span', { className: 'sherlock-pill' }, t('page.packHash', { hash: String(pack.sha256 || '').slice(0, 12) }))
              : null,
            status !== null && status.allowNsfw
              ? h('span', { className: 'sherlock-pill is-warn' }, t('page.nsfwConfig'))
              : null,
            h('button', { type: 'button', className: 'sherlock-linkButton', onClick: refreshStatus }, t('page.refreshStatus')))),
        h('nav', { className: 'sherlock-tabs', role: 'tablist', 'aria-label': t('page.title') },
          ['username', 'email', 'image'].map((tab) => h('button', {
            key: tab,
            type: 'button',
            role: 'tab',
            'aria-selected': activeTab === tab ? 'true' : 'false',
            className: 'sherlock-tab' + (activeTab === tab ? ' is-active' : ''),
            onClick: () => setActiveTab(tab),
          }, t('tab.' + tab)))),
        h('div', { className: 'sherlock-body', style: activeTab === 'username' ? undefined : { display: 'none' } },
          h('aside', { className: 'sherlock-rail' },
            h('section', { className: 'sherlock-panel' },
              h('div', { className: 'sherlock-panelHead' },
                h('h2', { className: 'sherlock-panelTitle' }, t('form.title'))),
              statusError !== '' ? h('div', { className: 'sherlock-notice', role: 'alert' }, statusError) : null,
              engine !== null && !engine.ok
                ? h('div', { className: 'sherlock-warnBox' }, t('notice.engineMissing', { error: engine.message || '' }))
                : null,
              pack !== null && !pack.ok
                ? h('div', { className: 'sherlock-warnBox' }, t('notice.packMissing', { error: pack.error || '' }))
                : null,
              h('form', { onSubmit: submit },
                h('div', { className: 'sherlock-field' },
                  h('label', { className: 'sherlock-label', htmlFor: 'sherlock-usernames' }, t('form.usernames')),
                  h('textarea', {
                    id: 'sherlock-usernames',
                    className: 'sherlock-textarea',
                    rows: 2,
                    style: { minHeight: '52px' },
                    value: usernamesInput,
                    placeholder: t('form.usernames.placeholder'),
                    autoComplete: 'off',
                    spellCheck: false,
                    onChange: (event) => setUsernamesInput(event.target.value),
                  }),
                  h('p', { className: 'sherlock-hint' }, t('form.usernames.hint', { max: String(status && status.limits ? status.limits.maxUsernames : 5) }))),
                h('div', { className: 'sherlock-field' },
                  h('label', { className: 'sherlock-label', htmlFor: 'sherlock-coverage' }, t('form.coverage')),
                  h('select', {
                    id: 'sherlock-coverage',
                    className: 'sherlock-select',
                    value: siteMode,
                    onChange: (event) => setSiteMode(event.target.value),
                  },
                  h('option', { value: 'all' }, t('form.coverage.all') + ' — ' + t('form.coverage.allHint', { count: String(effectiveSiteCount) })),
                  h('option', { value: 'custom' }, t('form.coverage.custom'))),
                  siteMode === 'custom'
                    ? h('div', null,
                      h('div', { className: 'sherlock-row', style: { marginTop: '6px' } },
                        h('input', {
                          className: 'sherlock-input',
                          type: 'search',
                          value: siteQuery,
                          placeholder: t('form.siteSearch.placeholder'),
                          'aria-label': t('form.siteSearch'),
                          onChange: (event) => setSiteQuery(event.target.value),
                        })),
                      h('div', { className: 'sherlock-row is-wrap', style: { marginTop: '5px' } },
                        h('span', { className: 'sherlock-hint' }, t('form.siteSelected', { count: String(selectedSites.length) })),
                        selectedSites.length > 0
                          ? h('button', { type: 'button', className: 'sherlock-linkButton', onClick: () => setSelectedSites([]) }, t('form.siteClear'))
                          : null),
                      sitesError !== '' ? h('div', { className: 'sherlock-notice', role: 'alert' }, sitesError) : null,
                      sitesError !== ''
                        ? null
                        : h('div', { className: 'sherlock-siteBox' },
                          sitesLoading
                            ? h('span', { className: 'sherlock-hint' }, t('form.siteLoading'))
                            : visibleSites.rows.length === 0
                              ? h('span', { className: 'sherlock-hint' }, t('form.siteEmpty'))
                            : visibleSites.rows.map((site) => h('label', {
                              key: site.name,
                              className: 'sherlock-siteRow',
                              title: site.urlMain,
                              style: site.nsfw && !nsfwOptedIn ? { opacity: 0.55 } : undefined,
                            },
                            h('input', {
                              type: 'checkbox',
                              checked: selectedSites.includes(site.name),
                              disabled: site.nsfw && !nsfwOptedIn,
                              onChange: () => toggleSite(site.name),
                            }),
                            h('span', { className: 'sherlock-siteName' }, site.name),
                            site.nsfw ? h('span', { className: 'sherlock-tiny' }, t('form.siteNsfw')) : null))),
                      visibleSites.total > visibleSites.rows.length
                        ? h('p', { className: 'sherlock-hint' }, t('form.siteLimited', { shown: String(visibleSites.rows.length), total: String(visibleSites.total) }))
                        : null)
                    : null),
                h('div', { className: 'sherlock-field' },
                  h('label', { className: 'sherlock-label', htmlFor: 'sherlock-timeout' }, t('form.timeout')),
                  h('input', {
                    id: 'sherlock-timeout',
                    className: 'sherlock-input',
                    type: 'number',
                    min: 5,
                    max: 120,
                    value: timeoutSec,
                    onChange: (event) => setTimeoutSec(event.target.value),
                  }),
                  h('p', { className: 'sherlock-hint' }, t('form.timeout.hint'))),
                h('div', { className: 'sherlock-field' },
                  h('label', { className: 'sherlock-check' },
                    h('input', {
                      type: 'checkbox',
                      checked: includeNsfw && allowNsfw,
                      disabled: !allowNsfw,
                      onChange: (event) => changeNsfw(event.target.checked),
                    }),
                    h('span', null, t('form.nsfw'))),
                  !allowNsfw ? h('p', { className: 'sherlock-hint' }, t('form.nsfw.disabled')) : null),
                h('div', { className: 'sherlock-field' },
                  h('label', { className: 'sherlock-label', htmlFor: 'sherlock-purpose' }, t('form.purpose')),
                  h('input', {
                    id: 'sherlock-purpose',
                    className: 'sherlock-input',
                    type: 'text',
                    maxLength: 200,
                    value: purpose,
                    placeholder: t('form.purpose.placeholder'),
                    onChange: (event) => setPurpose(event.target.value),
                  })),
                h('div', { className: 'sherlock-field' },
                  h('label', { className: 'sherlock-check' },
                    h('input', {
                      type: 'checkbox',
                      checked: authorized,
                      onChange: (event) => setAuthorized(event.target.checked),
                    }),
                    h('span', null, t('form.consent')))),
                activeElsewhere
                  ? h('div', { className: 'sherlock-warnBox', style: { marginTop: '10px' } }, t('form.busy'))
                  : null,
                formError !== '' ? h('div', { className: 'sherlock-formError', role: 'alert' }, formError) : null,
                h('div', { style: { marginTop: '12px' } },
                  h('button', {
                    type: 'submit',
                    className: 'sherlock-primary',
                    style: { width: '100%' },
                    disabled: starting || busy || !formValid,
                  }, starting ? t('form.running') : t('form.run'))),
                status !== null && !busy && !formValid
                  ? h('p', { className: 'sherlock-hint', role: 'status', style: { marginTop: '7px' } }, validationMessage)
                  : null)),
            h('section', { className: 'sherlock-panel' },
              h('div', { className: 'sherlock-panelHead' },
                h('h2', { className: 'sherlock-panelTitle' }, t('history.title')),
                h('button', { type: 'button', className: 'sherlock-linkButton', onClick: refreshRuns }, t('history.refresh'))),
              runsError !== '' ? h('div', { className: 'sherlock-notice', role: 'alert' }, runsError) : null,
              runs.length === 0
                ? (runsError === '' ? h('p', { className: 'sherlock-hint' }, t('history.empty')) : null)
                : h('ul', { className: 'sherlock-historyList' },
                  runs.map((item) => h('li', { key: item.id },
                    h('button', {
                      type: 'button',
                      className: 'sherlock-historyItem' + (item.id === runId ? ' is-active' : ''),
                      onClick: () => loadRun(item.id),
                    },
                    h('span', { className: 'sherlock-historyTitle' }, (item.usernames || []).join(', ')),
                    h('span', { className: 'sherlock-historyMeta' }, t('history.meta', {
                      status: t('status.' + item.status),
                      claimed: String(item.counts && item.counts.claimed !== undefined ? item.counts.claimed : 0),
                      age: relativeAge(item.createdAt),
                    })))))))),
          h('section', { className: 'sherlock-main' },
            actionError !== '' ? h('div', { className: 'sherlock-notice', role: 'alert' }, t('error.action', { error: actionError })) : null,
            activeElsewhere
              ? h('div', { className: 'sherlock-warnBox', role: 'status', style: { marginBottom: '10px' } },
                h('div', { className: 'sherlock-row is-wrap' },
                  h('span', null, t('run.activeElsewhere', { usernames: (status.activeRun.usernames || []).join(', ') })),
                  h('button', { type: 'button', className: 'sherlock-secondary', onClick: () => loadRun(status.activeRunId) }, t('run.viewActive'))))
              : null,
            run === null
              ? h('div', { className: 'sherlock-empty' },
                h('h2', { className: 'sherlock-emptyTitle' }, t('run.noneTitle')),
                h('p', { className: 'sherlock-muted', style: { margin: 0 } }, t('run.noneText')))
              : h('div', null,
                h('div', { className: 'sherlock-mainHead' },
                  h('div', { style: { minWidth: 0 } },
                    h('div', { className: 'sherlock-row is-wrap', style: { gap: '8px' } },
                      h('h2', { className: 'sherlock-runTitle' }, (run.usernames || []).join(', ')),
                      h('span', { className: 'sherlock-badge is-' + run.status }, t('status.' + run.status))),
                    h('div', { className: 'sherlock-runMeta' },
                      run.purpose || (run.consent && run.consent.purpose)
                        ? h('span', null, t('run.purpose', { purpose: run.purpose || run.consent.purpose }))
                        : null,
                      run.createdAt ? h('span', null, t('run.started', { time: formatTime(run.createdAt) })) : null,
                      run.finishedAt ? h('span', null, t('run.finished', { time: formatTime(run.finishedAt) })) : null,
                      run.engine && run.engine.version ? h('span', null, t('page.engine', { version: run.engine.version })) : null,
                      run.engine && run.engine.sitePackSha256
                        ? h('span', null, t('run.sitePack', { hash: run.engine.sitePackSha256.slice(0, 12) }))
                        : null)),
                  h('div', { className: 'sherlock-runActions' },
                    activeStatus
                      ? h('button', { type: 'button', className: 'sherlock-danger', disabled: cancelling, onClick: cancelRun }, cancelling ? t('run.cancelling') : t('run.cancel'))
                      : null,
                    h('button', { type: 'button', className: 'sherlock-secondary', onClick: () => loadRun(run.id) }, t('history.refresh')),
                    h('button', { type: 'button', className: 'sherlock-secondary', disabled: filteredResults.length === 0, onClick: handleExportJson }, t('run.exportJson')),
                    h('button', { type: 'button', className: 'sherlock-secondary', disabled: filteredResults.length === 0, onClick: handleExportCsv }, t('run.exportCsv')))),
                run.error
                  ? h('div', { className: 'sherlock-notice', role: 'alert', style: { marginTop: '10px' } },
                    h('strong', null, t('run.finishedWithError') + ': '), run.error)
                  : null,
                activeStatus
                  ? h('div', null,
                    h('div', { className: 'sherlock-progress', role: 'progressbar', 'aria-label': t('status.running'), 'aria-busy': 'true', 'aria-valuetext': t('run.progress') }),
                    h('p', { className: 'sherlock-hint', style: { marginTop: '6px' } }, t('run.progress')))
                  : null,
                h('div', { className: 'sherlock-counts' },
                  runCounts.map((name) => h('button', {
                    key: name,
                    type: 'button',
                    className: 'sherlock-countCard' + (statusFilter === name ? ' is-active' : ''),
                    'aria-pressed': statusFilter === name ? 'true' : 'false',
                    onClick: () => setStatusFilter(name),
                  },
                  h('span', { className: 'sherlock-countNumber' }, String(counts[name])),
                  h('span', { className: 'sherlock-countLabel' }, t('counts.' + name))))),
                h('div', { className: 'sherlock-resultsHead' },
                  h('h2', { className: 'sherlock-resultsTitle' }, t('results.title')),
                  h('div', { className: 'sherlock-resultsTools' },
                    statusFilter !== 'all'
                      ? h('button', { type: 'button', className: 'sherlock-linkButton', onClick: () => setStatusFilter('all') }, t('results.all'))
                      : null,
                    h('input', {
                      className: 'sherlock-input sherlock-search',
                      type: 'search',
                      value: resultQuery,
                      placeholder: t('results.searchPlaceholder'),
                      'aria-label': t('results.searchPlaceholder'),
                      onChange: (event) => setResultQuery(event.target.value),
                    }))),
                h('p', { className: 'sherlock-hint', role: 'status', 'aria-live': 'polite', style: { margin: '6px 0 0' } }, t('results.count', { shown: String(filteredResults.length), total: String(allResults.length) })),
                allResults.length === 0
                  ? h('div', { className: 'sherlock-empty' }, activeStatus ? t('results.emptyPending') : t('results.empty'))
                  : filteredResults.length === 0
                    ? h('div', { className: 'sherlock-empty' }, t('results.empty'))
                    : h('div', { className: 'sherlock-tableWrap' },
                      h('table', { className: 'sherlock-table', 'aria-label': t('results.title') },
                        h('thead', null,
                          h('tr', null,
                            h('th', { scope: 'col' }, t('results.column.username')),
                            h('th', { scope: 'col' }, t('results.column.site')),
                            h('th', { scope: 'col' }, t('results.column.status')),
                            h('th', { scope: 'col' }, t('results.column.url')),
                            h('th', { scope: 'col', style: { textAlign: 'right' } }, t('results.column.http')),
                            h('th', { scope: 'col', style: { textAlign: 'right' } }, t('results.column.time')))),
                        h('tbody', null,
                          filteredResults.map((row, index) => {
                            const url = externalUrl(row.url)
                            return h('tr', { key: row.username + ':' + row.site + ':' + index },
                              h('td', null, row.username),
                              h('td', null, row.site),
                              h('td', null, h('span', { className: 'sherlock-badge is-' + row.status }, t('counts.' + row.status))),
                              h('td', null, url !== null
                                ? h('a', { className: 'sherlock-url', href: url, target: '_blank', rel: 'noreferrer noopener' }, row.url)
                                : row.url),
                              h('td', { className: 'sherlock-ceil' }, row.httpStatus === null || row.httpStatus === undefined ? '—' : String(row.httpStatus)),
                              h('td', { className: 'sherlock-ceil' }, row.responseTimeSec === null || row.responseTimeSec === undefined ? '—' : row.responseTimeSec.toFixed(2) + 's'))
                          })))),
                h('p', { className: 'sherlock-hint', style: { marginTop: '12px' } }, t('run.caveat'))))),
        activeTab === 'email' ? h(EmailPanel) : null,
        activeTab === 'image' ? h(ImagePanel) : null,
        h('footer', { className: 'sherlock-footer' },
          status !== null && engine !== null && engine.ok
            ? t('footer', { version: engine.version || '', sites: String(pack && pack.siteCount ? pack.siteCount : 0) })
            : t('page.subtitle')))
    }

    return {
      name: 'sherlock',
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en }), 'sherlock: dictionaries')
        translate = ctx.locale.bind(NS)
        ctx.effect(() => {
          if (typeof document === 'undefined') return
          let created = false
          let tag = document.head.querySelector('style[data-plugin-css="' + STYLE_ID + '"]')
          if (tag === null) {
            tag = document.createElement('style')
            tag.dataset.plugin = '@dsh-local/sherlock'
            tag.dataset.pluginCss = STYLE_ID
            document.head.appendChild(tag)
            created = true
          }
          tag.textContent = CSS
          return () => {
            if (created && tag.parentNode !== null) tag.parentNode.removeChild(tag)
          }
        }, 'sherlock: stylesheet')

        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, Page)), 'sherlock: main panel')

        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 46,
          locale: NS,
          label: () => translate('panel.label'),
        }, OsintIcon)), 'sherlock: sidebar entry')
      },
    }
  },
})
