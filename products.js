// Contact settings shared by the product pages. One place to change them.
//
// WHATSAPP: the number in international form, digits only (for India: 91 followed by the
// 10-digit number). While it is empty, no WhatsApp button is shown anywhere.
// EMAIL: shown only once the inbox actually receives mail.

export const WHATSAPP = '';
export const EMAIL = '';
export const LINKEDIN = 'https://www.linkedin.com/company/flittle/';

const ARROW = '<svg class="ic"><use href="#i-arrow"/></svg>';

/** Contact buttons, most direct first. `message` pre-fills WhatsApp and email. */
export function contactLinks(message, { large = true } = {}) {
  const size = large ? ' btn--lg' : '';
  const out = [];
  if (WHATSAPP) out.push(`<a class="btn btn--main${size}" href="https://wa.me/${WHATSAPP}?text=${encodeURIComponent(message)}" target="_blank" rel="noopener">Message us on WhatsApp ${ARROW}</a>`);
  if (EMAIL) out.push(`<a class="btn ${out.length ? 'btn--ghost' : 'btn--main'}${size}" href="mailto:${EMAIL}?subject=${encodeURIComponent(message)}">Email ${EMAIL}</a>`);
  out.push(`<a class="btn ${out.length ? 'btn--ghost' : 'btn--main'}${size}" href="${LINKEDIN}" target="_blank" rel="noopener">Message us on LinkedIn ${out.length ? '' : ARROW}</a>`);
  return out.join('');
}
