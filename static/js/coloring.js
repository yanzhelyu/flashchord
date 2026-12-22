(() => {
  const section = document.querySelector('#coloring');
  if (!section) return;
  const stage = section.querySelector('.coloring-stage');
  const button = section.querySelector('button');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const riders = [...stage.querySelectorAll('.rider')].map(element => ({
    element,
    ctx: element.querySelector('canvas').getContext('2d'),
    appearance: element.querySelectorAll('.appearance span'),
    hand: element.querySelector('.hand'),
    foot: element.querySelector('.foot'),
    detail: element.querySelector('.detail')
  }));

  function ease(t, start, end) {
    const x = Math.min(1, Math.max(0, (t - start) / (end - start)));
    return x * x * (3 - 2 * x);
  }

  function gate(t, start, end, edge) {
    return ease(t, start, start + edge) * (1 - ease(t, end - edge, end));
  }

  // The original takes have different playback rates. Match poses by frame
  // number and hold both at frame 58 during the change back to real textures.
  function frameAt(t, start, end) {
    if (t < start) return 0;
    if (t >= end && t < 16.64) return 58;
    const finish = t >= 16.64;
    const x = Math.min(1, finish ? (t - 16.64) / 3 : (t - start) / (end - start));
    const progress = 0.76 * x + 0.24 * ease(x, 0, 1);
    return Math.round(finish ? 58 + 38 * progress : 58 * progress);
  }

  // The wide shots use 5 × 4 tiles per sheet. The two held poses have
  // separate off-axis renders: hand and foot at frame 0, detail at frame 58.
  // The original FlashCHORD textures are only shown at frames 0 and 58–96.
  const sheets = {chord: [], parts: [], flash: []};
  const closeups = {};
  function paint(ctx, track, frame, dest, part) {
    if (part) {
      ctx.drawImage(closeups[track][part], ...dest);
      return;
    }
    const n = track === 'flash' && frame > 0 ? frame - 57 : frame;
    const sx = n % 5 * 450;
    const sy = Math.floor(n % 20 / 5) * 462;
    ctx.drawImage(sheets[track][Math.floor(n / 20)], sx, sy, 450, 462, ...dest);
  }

  function drawRider(rider, t, flash) {
    const {ctx, appearance} = rider;
    const start = flash ? 11.08 : 3.17;
    const frame = frameAt(t, start, flash ? 14 : 6.04);
    const color = flash ? gate(t, 8.93, 15.59, 0.81) : 0;
    const focus = flash ? gate(t, 8.05, 11.06, 0.33) : gate(t, 0.30, 3.16, 0.36);
    const inspect = gate(t, flash ? 14.05 : 6.12, 16.19, 0.30);
    const slide = 157 * (1 - ease(t, flash ? 10.73 : 2.83, flash ? 11.29 : 3.39))
      + 177 * gate(t, flash ? 13.68 : 5.66, 16.65, 0.45);
    const stand = 1 - ease(t, start, start + 1.46);
    const scale = 1.01 + 0.11 * stand;
    const dx = 540 - slide - scale * (434 + 24 * ease(frame, 0, 58));
    const dy = 400 - (328 + 53 * stand) * scale;
    if (flash) {
      appearance[0].style.opacity = 1 - ease(t, 8.88, 9.23);
      appearance[1].style.opacity = gate(t, 9.23, 15.19, 0.33);
      appearance[2].style.opacity = ease(t, 15.19, 15.56);
    }

    // Fade the materials together on both the wide shot and close-ups.
    function shot(dest, part) {
      if (color < 1) paint(ctx, flash ? 'flash' : 'chord', frame, dest, part);
      if (color > 0) {
        ctx.save();
        ctx.globalAlpha *= color;
        paint(ctx, 'parts', frame, dest, part);
        ctx.restore();
      }
    }

    ctx.clearRect(0, 125, 1080, 556);
    shot([dx + 120 * scale, dy + 48 * scale, 600 * scale, 616 * scale]);

    function inset(part, opacity, box, x, y, zoom, hue) {
      const label = rider[part];
      label.style.opacity = opacity;
      if (!opacity) return;
      label.style.color = hue;
      const [a, b, w, h] = box;
      const left = dx + a * scale;
      const top = dy + b * scale;
      const right = left + w * scale;
      const middle = top + h * scale / 2;
      const dest = [x - w * zoom / 2, y - h * zoom / 2, w * zoom, h * zoom];
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.beginPath();
      ctx.moveTo(right, middle);
      ctx.lineTo(right + 25, middle);
      ctx.lineTo(dest[0], y);
      ctx.strokeStyle = 'white';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = hue;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.lineWidth = 3.5;
      ctx.strokeRect(left, top, w * scale, h * scale);
      shot(dest, part);
      ctx.strokeRect(...dest);
      ctx.restore();
    }

    const tone = (r, g, b) => `rgb(${75 + (r-75)*color},${72 + (g-72)*color},${68 + (b-68)*color})`;
    inset('hand', focus, [387, 330, 82, 72], 887, 243, 2.31, tone(133, 33, 157));
    inset('foot', focus, [310, 508, 82, 72], 887, 504, 2.31, tone(20, 88, 168));
    inset('detail', inspect, flash ? [498, 190, 128, 82] : [459, 171, 128, 82],
      835, 368, 2.72, flash ? '#127b50' : '#ba3248');
  }

  function draw(t) {
    stage.style.setProperty('--solo', 1 - ease(t, 7.55, 8.32));
    const reveal = ease(t, 8, 8.5);
    riders[1].element.style.opacity = reveal;
    drawRider(riders[0], t, false);
    if (reveal) drawRider(riders[1], t, true);
  }

  let ready = false;
  let visible = false;
  let paused = reduced.matches;
  let elapsed = 0;
  let preview = paused;
  let last, request;

  function resize() {
    const scale = Math.min(2, riders[0].element.clientWidth * devicePixelRatio / 1080);
    for (const {ctx} of riders) {
      ctx.canvas.width = Math.round(1080 * scale);
      ctx.canvas.height = Math.round(556 * scale);
      ctx.setTransform(ctx.canvas.width / 1080, 0, 0, ctx.canvas.height / 556, 0, 0);
      ctx.translate(0, -125);
      ctx.imageSmoothingQuality = 'high';
    }
    if (ready) draw(preview ? 14.55 : elapsed);
  }

  function animate(now) {
    if (last !== undefined) elapsed = (elapsed + (now - last) / 1000) % 20;
    last = now;
    draw(elapsed);
    request = requestAnimationFrame(animate);
  }

  function sync() {
    cancelAnimationFrame(request);
    last = undefined;
    button.classList.toggle('paused', paused);
    button.setAttribute('aria-label', (paused ? 'Play' : 'Pause') + ' coloring animation');
    if (ready && visible && !paused && !document.hidden) request = requestAnimationFrame(animate);
  }

  async function load() {
    const decoded = [];
    function loadImage(name) {
      const image = new Image();
      image.src = `./static/method/coloring/${name}.webp`;
      decoded.push(image.decode());
      return image;
    }
    for (const [track, count] of Object.entries({chord: 5, parts: 3, flash: 2})) {
      for (let i = 0; i < count; i++) sheets[track].push(loadImage(`${track}-${i}`));
      closeups[track] = {};
      for (const part of ['hand', 'foot', 'detail']) {
        closeups[track][part] = loadImage(`${track}-${part}`);
      }
    }
    await Promise.all(decoded);
    ready = true;
    resize();
    button.hidden = false;
    sync();
  }

  button.addEventListener('click', () => {
    preview = false;
    paused = !paused;
    sync();
  });
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', () => {
    paused = reduced.matches;
    preview = paused;
    elapsed = 0;
    if (ready) draw(preview ? 14.55 : elapsed);
    sync();
  });
  new ResizeObserver(resize).observe(riders[0].element);
  new IntersectionObserver(([entry]) => {
    visible = entry.intersectionRatio >= 0.3;
    sync();
  }, {threshold: 0.3}).observe(stage);
  const preload = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    preload.disconnect();
    load().catch(error => {
      console.error('Unable to load coloring animation', error);
      stage.replaceWith(stage.getAttribute('aria-label'));
    });
  }, {rootMargin: '600px 0px'});
  preload.observe(stage);
})();
