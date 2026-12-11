// Decorative machinery shares the floor's projection, but never intercepts driving.
const blades = Array.from({length:8},(_,n)=>
  '<path transform="rotate('+n*45+')" d="M2 -6 Q-7 -19 1 -32 Q12 -32 19 -26 L7 -6 Z" fill="#fff9ea"/>').join('');
const turbine = `<svg viewBox="0 0 100 140" fill="none" stroke="#293953" stroke-width="1.1">
  <path d="M5 35v73a45 27 0 0 0 90 0V35" fill="#ffac9f"/>
  <path d="M6 36v72q1 13 23 21V51" fill="#ffded1" stroke="none"/>
  <path d="M5 91a45 27 0 0 0 90 0v8a45 27 0 0 1-90 0Z" fill="#fff9ea"/>
  <path d="M2 33v8a48 29 0 0 0 96 0v-8" fill="#adc5ff"/>
  <g transform="translate(50 33) scale(1 .61)">
    <circle r="48" fill="#fff9ea"/><circle r="39" fill="#9eaee9"/>
    <g class="rotor">${blades}</g>
    <circle r="9" fill="#ffbe52"/><circle r="3" fill="#fff"/>
  </g></svg>`;
const dock = `<svg viewBox="0 0 200 108" stroke="#293953" stroke-width="1.3" fill="none">
  <ellipse cx="104" cy="61" rx="91" ry="45" fill="#344d7929" stroke="none"/>
  <path d="M6 47v9a91 44 0 0 0 182 0v-9" fill="#aeb9ef"/>
  <g transform="translate(97 47) scale(1 .48)">
    <circle r="91" fill="#fffaf0" stroke-width="2"/>
    <circle r="78" fill="#c1dcff" stroke-width="2"/>
    <circle class="dock-ring" r="84" stroke="#ff705f" stroke-width="6" stroke-dasharray="26 7 5 7 5 82"/>
    <circle r="65" stroke="#799cc8" stroke-width="2"/>
    <path d="M-73 0h16M57 0h16M0 -73v16M0 57v16" stroke-width="3"/>
  </g></svg>`;

export function arrangeMachines(layer, towers, stage) {
  const fragment=document.createDocumentFragment();
  function place(markup,x,y,width,anchor) {
    const item=document.createElement('div');
    item.innerHTML=markup;
    Object.assign(item.style,{left:x+'px',top:y+'px',width:width+'px',transform:'translate(-50%,'+anchor+'%)'});
    fragment.append(item);
  }
  for(const [x,y,width] of towers) place(turbine,x,y,width,-78);
  const home=stage.querySelector('[data-rover-home]').getBoundingClientRect();
  const bounds=stage.getBoundingClientRect();
  const height=stage.querySelector('.rover').offsetHeight || 110;
  place(dock,home.left-bounds.left,home.top-bounds.top+height*.42,height*1.52,-44);
  layer.replaceChildren(fragment);
}
