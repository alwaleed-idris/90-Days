/* Prayer times computed on the device (no network), after the PrayTimes.org method.
   PT.times(date, lat, lng, method) -> {fajr, sunrise, dhuhr, asr, maghrib, isha} as minutes after local midnight. */
(function () {
  const METHODS = {
    egypt: { fajr: 19.5, isha: 17.5 },
    mwl: { fajr: 18, isha: 17 },
    makkah: { fajr: 18.5, ishaMin: 90 },
    karachi: { fajr: 18, isha: 18 },
    isna: { fajr: 15, isha: 15 }
  };
  const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
  const sin = d => Math.sin(rad(d)), cos = d => Math.cos(rad(d)), tan = d => Math.tan(rad(d));
  const asin = x => deg(Math.asin(x)), acos = x => deg(Math.acos(x)), atan2 = (y, x) => deg(Math.atan2(y, x)), acot = x => deg(Math.atan(1 / x));
  const fix = (a, b) => { a = a - b * Math.floor(a / b); return a < 0 ? a + b : a };

  function julian(y, m, d) {
    if (m <= 2) { y -= 1; m += 12 }
    const A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
  }
  function sun(jd) {
    const D = jd - 2451545.0, g = fix(357.529 + 0.98560028 * D, 360), q = fix(280.459 + 0.98564736 * D, 360);
    const L = fix(q + 1.915 * sin(g) + 0.020 * sin(2 * g), 360), e = 23.439 - 0.00000036 * D;
    const RA = fix(atan2(cos(e) * sin(L), cos(L)) / 15, 24);
    return { decl: asin(sin(e) * sin(L)), eqt: q / 15 - RA };
  }

  function times(date, lat, lng, method) {
    const M = METHODS[method] || METHODS.egypt;
    const tz = -date.getTimezoneOffset() / 60;
    const jd = julian(date.getFullYear(), date.getMonth() + 1, date.getDate()) - lng / (15 * 24);
    const mid = t => fix(12 - sun(jd + t).eqt, 24);
    const angleT = (angle, t, ccw) => {
      const s = sun(jd + t), z = mid(t);
      const v = acos((-sin(angle) - sin(s.decl) * sin(lat)) / (cos(s.decl) * cos(lat))) / 15;
      return z + (ccw ? -v : v);
    };
    const asrT = (f, t) => { const d = sun(jd + t).decl; return angleT(-acot(f + tan(Math.abs(lat - d))), t) };
    let fajr = angleT(M.fajr, 5 / 24, true), sunrise = angleT(0.833, 6 / 24, true), dhuhr = mid(12 / 24);
    let asr = asrT(1, 13 / 24), maghrib = angleT(0.833, 18 / 24), isha = M.ishaMin ? maghrib + M.ishaMin / 60 : angleT(M.isha, 18 / 24);
    const adj = t => isNaN(t) ? null : Math.round((t + tz - lng / 15) * 60);
    const out = { fajr: adj(fajr), sunrise: adj(sunrise), dhuhr: adj(dhuhr) + 1, asr: adj(asr), maghrib: adj(maghrib) + 1, isha: adj(isha) };
    return out;
  }
  window.PT = { times, methods: Object.keys(METHODS) };
})();
