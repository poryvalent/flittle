// Small, self-contained illustrations for the five catalogue entrances.
// Motion is CSS-only; the page loader owns readiness and removal.
const svg = (className, content) => `<svg class="entry-art ${className}" viewBox="0 0 840 460" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${content}</svg>`;

function devShop() {
  let particles = '';
  for (let row = 0; row < 19; row++) {
    for (let col = 0; col < 19; col++) {
      const x = (col - 9) * 14;
      const y = row * 14;
      const head = (x / 83) ** 2 + ((y - 98) / 96) ** 2 < 1;
      const neck = Math.abs(x) < 29 && y > 161 && y < 208;
      const shoulders = y > 190 && y < 260 && Math.abs(x) < 126 - (260 - y) * .63;
      if (!head && !neck && !shoulders) continue;
      const index = row * 19 + col;
      const eye = y > 80 && y < 106 && Math.abs(x) > 20 && Math.abs(x) < 51;
      const shade = eye ? '#d9f7ff' : index % 7 === 0 ? '#78d4ff' : '#3773a0';
      particles += `<rect class="entry-dev-particle" x="${416 + x}" y="${84 + y}" width="${eye ? 7 : 5}" height="${eye ? 7 : 5}" rx="1" fill="${shade}" style="--entry-delay:${-(index % 19) * .083}s;--entry-dx:${(col - 9) * 13}px;--entry-dy:${(row - 9) * 12}px"/>`;
    }
  }
  return svg('entry-art--dev', `
    <defs><radialGradient id="entry-dev-aura"><stop stop-color="#1a5783" stop-opacity=".25"/><stop offset="1" stop-color="#07111b" stop-opacity="0"/></radialGradient></defs>
    <ellipse cx="420" cy="227" rx="260" ry="214" fill="url(#entry-dev-aura)"/>
    <path class="entry-dev-wire" d="M162 112H247L289 154M679 305H578L548 276M171 309H248L286 272M667 122H592L552 161" stroke="#31506a" stroke-width="1"/>
    <g class="entry-dev-node entry-dev-node--a"><rect x="145" y="96" width="34" height="34" rx="6" fill="#122333" stroke="#447797"/><path d="m159 107-5 6 5 6m7-12 5 6-5 6" stroke="#90d9ff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></g>
    <g class="entry-dev-node entry-dev-node--b"><rect x="658" y="105" width="34" height="34" rx="6" fill="#122333" stroke="#447797"/><path d="M669 116h12v12h-12zM675 111v5m-6 6h-5m17 0h5m-11 6v5" stroke="#90d9ff" stroke-width="1.5"/></g>
    <g class="entry-dev-node entry-dev-node--c"><rect x="150" y="292" width="34" height="34" rx="6" fill="#122333" stroke="#447797"/><path d="m159 309 6 6 12-13" stroke="#90d9ff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></g>
    <g class="entry-dev-particles">${particles}</g>
    <path class="entry-dev-scan" d="M302 218H538" stroke="#b9edff" stroke-width="1.5"/>
    <path d="M300 84h-16v22M540 84h16v22M284 332v22h16M556 332v22h-16" stroke="#5a809b" stroke-width="1"/>
    <path d="M353 379h134" stroke="#23415a"/><path class="entry-dev-baseline" d="M398 379h44" stroke="#8cddff" stroke-width="2"/>
  `);
}

function portfolio() {
  return svg('entry-art--portfolio', `
    <defs>
      <radialGradient id="entry-orbit-aura"><stop stop-color="#65549b" stop-opacity=".22"/><stop offset="1" stop-color="#171221" stop-opacity="0"/></radialGradient>
      <linearGradient id="entry-orbit-card" x1="310" y1="166" x2="522" y2="300" gradientUnits="userSpaceOnUse"><stop stop-color="#4d4172"/><stop offset="1" stop-color="#221d36"/></linearGradient>
    </defs>
    <ellipse cx="420" cy="230" rx="340" ry="212" fill="url(#entry-orbit-aura)"/>
    <g stroke="#6d5b91" stroke-width=".7" opacity=".5"><ellipse cx="420" cy="230" rx="294" ry="106" transform="rotate(-18 420 230)"/><ellipse cx="420" cy="230" rx="263" ry="136" transform="rotate(22 420 230)"/><circle cx="420" cy="230" r="171" stroke-dasharray="1 10"/></g>
    <g class="entry-orbit-path"><ellipse cx="420" cy="230" rx="294" ry="106" transform="rotate(-18 420 230)" stroke="#d8c9ff" stroke-width="1.2" stroke-dasharray="64 1240"/></g>
    <g class="entry-orbit-stars" fill="#c9b3fc"><circle cx="159" cy="133" r="1.5"/><circle cx="220" cy="318" r="2"/><circle cx="671" cy="146" r="2"/><circle cx="620" cy="352" r="1.2"/><circle cx="467" cy="70" r="1.2"/><circle cx="355" cy="388" r="1.4"/></g>
    <g class="entry-orbit-card entry-orbit-card--one"><rect x="183" y="105" width="122" height="86" rx="7" fill="#211b34" stroke="#8972b3"/><path d="M192 115h104v49H192z" fill="#3d3054"/><circle cx="222" cy="138" r="15" fill="#c7a9ff"/><path d="m244 161 18-25 25 25" fill="#79589a"/><path d="M194 176h48m32 0h19" stroke="#8e77b5" stroke-width="3" stroke-linecap="round"/></g>
    <g class="entry-orbit-card entry-orbit-card--two"><rect x="546" y="263" width="124" height="88" rx="7" fill="#221c34" stroke="#8972b3"/><path d="M558 323v-28h12v28m9 0v-43h12v43m9 0v-21h12v21m9 0v-36h12v36" fill="#8c70bf"/><path d="M558 338h44m32 0h24" stroke="#735c96" stroke-width="3" stroke-linecap="round"/></g>
    <g class="entry-orbit-card entry-orbit-card--main"><rect x="322" y="165" width="196" height="134" rx="12" fill="url(#entry-orbit-card)" stroke="#c7afff"/><path d="M334 179h172v91H334z" fill="#100d1c"/><path d="m365 256 52-66 57 66H365Z" stroke="#c1a5ff" stroke-width="1.5"/><path d="m383 256 34-43 38 43" stroke="#8264b3"/><path d="M417 190v66m-52 0 52-23 57 23" stroke="#74569c"/><circle cx="482" cy="200" r="8" fill="#d1baff"/><path d="M337 284h64m74 0h28" stroke="#9e87c5" stroke-width="3" stroke-linecap="round"/><circle cx="420" cy="230" r="4" fill="#f3eaff"/></g>
    <circle class="entry-orbit-satellite" cx="420" cy="230" r="4" fill="#e4d3ff"/>
  `);
}

function quantitative() {
  const horizontal = Array.from({length:7}, (_,i)=>`<path d="M164 ${90+i*42}H676"/>`).join('');
  const vertical = Array.from({length:13}, (_,i)=>`<path d="M${164+i*42.66} 90V342"/>`).join('');
  return svg('entry-art--quantitative', `
    <defs><linearGradient id="entry-quant-area" x1="0" y1="120" x2="0" y2="342" gradientUnits="userSpaceOnUse"><stop stop-color="#d1e8a4" stop-opacity=".13"/><stop offset="1" stop-color="#d1e8a4" stop-opacity="0"/></linearGradient></defs>
    <g stroke="#63645d" stroke-width=".6" opacity=".27">${horizontal}${vertical}</g>
    <path d="M164 90v252h512" stroke="#8b8e80" stroke-width="1"/>
    <g fill="#888e7f" font-family="monospace" font-size="9"><text x="132" y="94">100</text><text x="139" y="220">50</text><text x="146" y="345">0</text><text x="164" y="367">01</text><text x="412" y="367">06</text><text x="660" y="367">12</text></g>
    <path class="entry-quant-noise" d="m164 275 24-60 19 94 25-76 21 52 20-93 25 55 21-92 19 70 26-114 23 93 23-46 22 16 20-79 25 25 21-51 23 42 25-91 21 64 26-39" stroke="#868b7d" stroke-width="1" opacity=".45"/>
    <path d="M164 292C212 300 231 256 277 260S341 229 380 228 428 178 470 188 519 175 550 148 622 149 676 106V342H164Z" fill="url(#entry-quant-area)"/>
    <path class="entry-quant-trace" d="M164 292C212 300 231 256 277 260S341 229 380 228 428 178 470 188 519 175 550 148 622 149 676 106" stroke="#d8efab" stroke-width="2.5" stroke-linecap="round" pathLength="1"/>
    <g class="entry-quant-crosshair"><path d="M550 90v252m-19-194h38" stroke="#d8efab" stroke-dasharray="2 6" stroke-width=".8"/><circle cx="550" cy="148" r="5" fill="#d8efab"/><circle class="entry-quant-ping" cx="550" cy="148" r="13" stroke="#d8efab" stroke-width="1"/><rect x="569" y="122" width="64" height="24" rx="3" fill="#22291b" stroke="#697b50"/><path d="M579 134h11m5 0h6m5 0h16" stroke="#d8efab" stroke-width="2" stroke-linecap="round"/></g>
    <path class="entry-quant-sweep" d="M164 78v278" stroke="#d7e2c1" opacity=".6"/>
    <path d="M377 398h86" stroke="#595d52"/><circle cx="420" cy="398" r="3" fill="#c7de9d"/>
  `);
}

function synthetic() {
  let rungs = '';
  for (let i=0;i<16;i++) {
    const y=69+i*22;
    const distance=Math.sin(i*Math.PI/5.2)*104;
    rungs+=`<g class="entry-dna-rung" style="--entry-delay:${-i*.14}s;--entry-index:${i}"><path d="M${420-distance} ${y}H${420+distance}" stroke="#8a4b2c" stroke-width="1"/><circle cx="${420-distance}" cy="${y}" r="${i%3===0?5:3.5}" fill="#ed8d51"/><circle cx="${420+distance}" cy="${y}" r="${i%3===0?5:3.5}" fill="#f0e7dc"/></g>`;
  }
  return svg('entry-art--synthetic', `
    <defs><radialGradient id="entry-dna-aura"><stop stop-color="#843713" stop-opacity=".17"/><stop offset="1" stop-color="#090908" stop-opacity="0"/></radialGradient></defs>
    <ellipse cx="420" cy="230" rx="264" ry="224" fill="url(#entry-dna-aura)"/>
    <g stroke="#4d392b" stroke-width=".7"><path d="M214 84h29m-14-14v29M597 365h29m-14-14v29"/><circle cx="253" cy="319" r="45" stroke-dasharray="1 6"/><circle cx="608" cy="124" r="31" stroke-dasharray="1 6"/></g>
    <g class="entry-dna-strands">
      <path class="entry-dna-curve entry-dna-curve--one" d="M420 69C557 111 557 144 420 183S283 256 420 297 557 365 420 399" stroke="#ed8d51" stroke-width="1.8" pathLength="1"/>
      <path class="entry-dna-curve entry-dna-curve--two" d="M420 69C283 111 283 144 420 183S557 256 420 297 283 365 420 399" stroke="#f0e7dc" stroke-width="1.3" pathLength="1"/>
      ${rungs}
    </g>
    <g class="entry-dna-sample entry-dna-sample--a"><rect x="201" y="175" width="96" height="51" rx="5" fill="#171411" stroke="#5b4130"/><circle cx="222" cy="193" r="6" stroke="#e89a67"/><path d="M211 212c0-12 22-12 22 0m13-22h37m-37 10h26m-26 10h32" stroke="#a57553" stroke-width="1.4" stroke-linecap="round"/></g>
    <g class="entry-dna-sample entry-dna-sample--b"><rect x="545" y="255" width="96" height="51" rx="5" fill="#171411" stroke="#5b4130"/><circle cx="566" cy="273" r="6" stroke="#ddd0bf"/><path d="M555 292c0-12 22-12 22 0m13-22h37m-37 10h26m-26 10h32" stroke="#aa9380" stroke-width="1.4" stroke-linecap="round"/></g>
    <path class="entry-dna-link" d="M297 200h37m172 80h39" stroke="#8d5b38" stroke-dasharray="2 5"/>
  `);
}

function connect() {
  return svg('entry-art--connect', `
    <defs><pattern id="entry-paper-dot" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".6" fill="#c2b8a7" opacity=".38"/></pattern></defs>
    <rect x="132" y="30" width="576" height="400" fill="url(#entry-paper-dot)"/>
    <path class="entry-doodle-line" d="M231 305C170 275 178 191 239 187 291 183 283 229 246 223M589 125C620 81 670 109 646 150 631 177 604 172 604 155 605 138 633 144 655 172" stroke="#a9be9a" stroke-width="2" stroke-linecap="round" pathLength="1"/>
    <ellipse cx="419" cy="364" rx="117" ry="12" fill="#dce0d2" opacity=".65"/>
    <g class="entry-connect-mascot"><image href="/assets/mascot.svg" x="307" y="117" width="227" height="232"/></g>
    <g class="entry-connect-heart"><path d="M560 218c-27-25-51 7-13 31 39-12 32-44 13-31Z" fill="#f3a2b4" stroke="#634d59" stroke-width="2" stroke-linejoin="round"/><path d="m548 226 1 3m12-4 1 3m-9 7q5 5 8-2" stroke="#634d59" stroke-width="2" stroke-linecap="round"/></g>
    <g class="entry-connect-star"><path d="m249 110 8 18 20 2-14 14 4 20-18-9-18 9 4-20-14-14 20-2Z" fill="#f9d577" stroke="#7a6944" stroke-width="2" stroke-linejoin="round"/><path d="M242 140v3m13-3v3m-12 6q5 5 10 0" stroke="#7a6944" stroke-width="2" stroke-linecap="round"/></g>
    <g class="entry-connect-cloud"><path d="M588 341c-12-20-38-11-38 7-28-6-29 29-7 29h69c22-1 21-29 1-30-1-19-23-24-25-6Z" fill="#fffef6" stroke="#8bb4c7" stroke-width="2" stroke-linejoin="round"/><path d="m566 358 1 3m15-4 1 3m-12 6q6 5 10-1" stroke="#657b82" stroke-width="2" stroke-linecap="round"/></g>
    <g class="entry-connect-spark" stroke="#e5ad66" stroke-width="2.5" stroke-linecap="round"><path d="M573 75v15m-7-7h14M282 337v13m-6-7h13M343 74l4 10m-7-3 10-4"/></g>
    <path class="entry-connect-underline" d="M331 393q88 12 177-2" stroke="#b1cabc" stroke-width="3" stroke-linecap="round" pathLength="1"/>
  `);
}

const scenes = { 'dev-shop': devShop, portfolio, quantitative, synthetic, connect };
export function entryArt(view) { return (scenes[view] || devShop)(); }
