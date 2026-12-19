/* Lily: a dark glass orb with a colored rim and two white eyes.
   The streak lights flames that ripple around her (1 to 4 layers), the month of the journey sets her colors,
   and missed days dim her, then sink her into a smoky shadow.
   PET.svg({lvl, month, mood, eyes, size, still}) -> SVG markup. */
(function () {
  const P = {
    1: ['#C77DFF', '#FF6FB5', '#7AA8FF'], 2: ['#FF8A5C', '#FF5C8A', '#FFC56B'], 3: ['#FF5CC8', '#B06BFF', '#FF9AD5'],
    4: ['#8C6BFF', '#5BC8FF', '#C77DFF'], 5: ['#6A4DF0', '#9D87FF', '#5BE0FF'], 6: ['#7FC4FF', '#FFFFFF', '#B9A8FF']
  };
  let uid = 0;
  const rnd = k => { const x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) };
  const f1 = x => x.toFixed(1);
  function flamePath(R, n, amp, seed, frame) {
    const cx = 100, cy = 120, pts = [];
    for (let k = 0; k < n; k++) {
      const th = (k / n) * Math.PI * 2 - Math.PI / 2 + (rnd(seed + k) - .5) * .3;
      const top = (1 - Math.sin(th)) / 2;
      const L = amp * (.35 + .65 * top) * (.75 + .45 * rnd(seed * 3 + k + frame * 11));
      const sway = Math.sin(frame * 1.6 + k * 1.3) * L * .18;
      const tx = cx + (R + L * .3) * Math.cos(th) + sway, ty = cy + R * Math.sin(th) - L * (.55 + .6 * top);
      const v = th + Math.PI / n, B = R + amp * .18 * (.5 + .5 * top);
      pts.push({ tx, ty, L, sway, vx: cx + B * Math.cos(v), vy: cy + B * Math.sin(v) - amp * .1 * top });
    }
    let d = 'M' + f1(pts[n - 1].vx) + ' ' + f1(pts[n - 1].vy);
    pts.forEach((p, k) => {
      const a = pts[(k + n - 1) % n];
      d += ' C' + f1(a.vx) + ' ' + f1(a.vy - p.L * .45) + ' ' + f1(p.tx + p.sway * .6) + ' ' + f1(p.ty + p.L * .5) + ' ' + f1(p.tx) + ' ' + f1(p.ty);
      d += ' C' + f1(p.tx - p.sway * .3) + ' ' + f1(p.ty + p.L * .4) + ' ' + f1(p.vx) + ' ' + f1(p.vy - p.L * .45) + ' ' + f1(p.vx) + ' ' + f1(p.vy);
    });
    return d + ' Z';
  }
  const cache = {};
  function flames(lvl, p, move) {
    const spec = [[], [[p[0], .9, 58, 11, 24]], [[p[0], .9, 58, 12, 44], [p[1], .95, 58, 10, 26]],
      [[p[0], .85, 58, 13, 62], [p[1], .95, 58, 11, 42], [p[2], .9, 58, 9, 22]],
      [[p[0], .85, 58, 14, 82], [p[1], .95, 58, 12, 60], [p[2], .95, 58, 10, 38], ['#FFFFFF', .85, 58, 8, 18]]][Math.min(4, lvl)];
    return spec.map(([c, o, R, n, amp], j) => {
      const key = [R, n, amp, j].join();
      const fr = cache[key] || (cache[key] = [0, 1, 2, 3].map(f => flamePath(R, n, amp, 7 + j * 5, f)));
      const an = move ? `<animate attributeName="d" values="${fr.concat([fr[0]]).join(';')}" dur="${(1.6 + j * .35).toFixed(2)}s" repeatCount="indefinite"/>` : '';
      return { c, o, d: fr[0], an, blur: j === 0 };
    });
  }
  function svg(o) {
    const id = 'lp' + (++uid), month = Math.min(6, Math.max(1, o.month || 1)), mood = o.mood || 'bright', eyes = o.eyes || 'open';
    const lvl = mood === 'bright' ? (o.lvl || 0) : 0, size = o.size || 200, p = P[month];
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const move = !o.still && !reduce, an = a => move ? a : 'none';
    const E = { open: [12, 26, 0, 0, 0], happy: [14, 10, 0, 0, -6], excited: [15, 30, 0, 0, -2], angry: [13, 18, 22, -22, 4], sleepy: [15, 4, 0, 0, 10], sad: [11, 18, -18, 18, 6] }[eyes] || [12, 26, 0, 0, 0];
    const [ew, eh, rl, rr, dy] = E, ecy = 120 + dy, er = Math.min(ew, eh) / 2;
    const dim = mood === 'dim', sh = mood === 'shadow';
    const r = dim ? ['#8A8599', '#B5B0C4', '#6E6A85'] : p;
    const b1 = dim ? '#3A3646' : sh ? '#141218' : '#2A2340', b2 = sh ? '#030305' : '#09070F';
    const rimO = sh ? 0 : dim ? .5 : 1, eyeC = sh ? '#6E6A7F' : dim ? '#C9C4DA' : '#FFFFFF';
    const fl = flames(lvl, p, move).map(f => `<path d="${f.d}" fill="${f.c}" opacity="${f.o}"${f.blur ? ` filter="url(#${id}s)"` : ''}>${f.an}</path>`).join('');
    const dotsBase = [[100, 38, 3], [178, 112, 2.5], [40, 168, 2.5], [160, 186, 2], [30, 80, 2], [172, 54, 2]];
    const dots = dotsBase.slice(0, lvl >= 4 ? 6 : lvl >= 3 ? 3 : 0).map((d, k) =>
      `<g style="transform-origin:100px 120px;animation:${an((k % 2 ? 'lpOrbitR ' : 'lpOrbit ') + (9 + k * 2) + 's linear infinite')}"><circle cx="${d[0]}" cy="${d[1]}" r="${d[2]}" fill="${p[k % 3]}"/></g>`).join('');
    const smoke = sh ? [[74, 70, 9, 0], [126, 66, 8, 1.5], [100, 62, 6, 2.8]].map(s =>
      `<circle cx="${s[0]}" cy="${s[1]}" r="${s[2]}" fill="#3A3548" opacity="0" filter="url(#${id}s)" style="animation:${an('lpSmoke 4.5s ease-out infinite')};animation-delay:${s[3]}s"/>`).join('') : '';
    const look = an(eyes === 'open' ? 'lpLook 7s ease-in-out infinite' : 'none'), blink = an(eyes === 'sleepy' ? 'none' : 'lpBlink 4.5s infinite');
    const talk = o.talking && move ? 'lpTalk .5s ease-in-out infinite' : an(sh ? 'lpFloat 7s ease-in-out infinite' : 'lpFloat 4s ease-in-out infinite');
    return `<svg class="pet" width="${size}" height="${Math.round(size * 1.1)}" viewBox="0 0 200 220" role="img" aria-label="Lily">
<defs><filter id="${id}g" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="16"/></filter>
<filter id="${id}s" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${lvl >= 2 ? 6 : 3.5}"/></filter>
<filter id="${id}m" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="10"/></filter>
<radialGradient id="${id}b" cx="42%" cy="38%" r="70%"><stop offset="0" stop-color="${b1}"/><stop offset="1" stop-color="${b2}"/></radialGradient>
<linearGradient id="${id}r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${r[0]}"/><stop offset=".5" stop-color="${r[1]}"/><stop offset="1" stop-color="${r[2]}"/></linearGradient></defs>
${lvl >= 1 ? `<circle cx="100" cy="120" r="${62 + lvl * 10}" fill="${p[0]}" opacity=".5" filter="url(#${id}g)"/>` : ''}${fl}${dots}
<g style="transform-box:fill-box;transform-origin:50% 50%;animation:${talk}">
${sh ? `<circle cx="100" cy="120" r="70" fill="#000" opacity=".6" filter="url(#${id}m)"/>` : ''}
<circle cx="100" cy="120" r="60" fill="url(#${id}b)"/>
<circle cx="100" cy="120" r="59" fill="none" stroke="url(#${id}r)" stroke-width="5" filter="url(#${id}s)" opacity="${rimO}"/>
<circle cx="100" cy="120" r="59.5" fill="none" stroke="url(#${id}r)" stroke-width="1.6" opacity="${rimO}"/>
<path d="M58 104 A44 44 0 0 1 92 72" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none" opacity="${sh ? .05 : dim ? .15 : .35}"/>${smoke}
<g style="animation:${look}"><g style="transform-box:fill-box;transform-origin:50% 50%;animation:${blink}">
<rect x="${87 - ew / 2}" y="${ecy - eh / 2}" width="${ew}" height="${eh}" rx="${er}" fill="${eyeC}" transform="rotate(${rl} 87 ${ecy})"/>
<rect x="${113 - ew / 2}" y="${ecy - eh / 2}" width="${ew}" height="${eh}" rx="${er}" fill="${eyeC}" transform="rotate(${rr} 113 ${ecy})"/>
</g></g></g></svg>`;
  }
  window.PET = { svg, colors: P };
})();
