# Email signature

`signature.html` — the paste-ready fragment (table layout, inline styles, absolute image URLs).
Paste everything from `<table` to `</table>` into the mail client's signature box.

`signature-preview.html` — light and dark rendering of the same fragment, for review.

Served copies: <https://sc117.org/assets/email/signature.html> and
<https://sc117.org/assets/email/signature-preview.html>.

The logo is `public/assets/brand/sc117/avatar-dark-256.png`, 256 px shown at 64. Its rounded corners
are part of the picture, so the `<img>` has no `border-radius`. Do not swap in the SVG: most mail
clients do not render SVG images.

Keep every `public/assets/brand/117-*` file: mails sent before 26 December 2026 load the earlier logo
from there.
