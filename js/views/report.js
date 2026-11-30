import { h } from '../core/dom.js';
import { issueUrl } from '../core/report.js';

/** A small "Report an issue" link that opens a pre-filled GitHub issue in a new tab (or nothing if disabled). */
export function reportLink(opts, label = 'Report an issue') {
  const href = issueUrl({ page: location.hash || '#/', ...opts });
  if (!href) return null;
  return h('a', { class: 'report-link no-print', href, target: '_blank', rel: 'noopener noreferrer', title: 'Opens GitHub with the details filled in. You review and submit it there; issues are public.' }, '⚑ ', label);
}
