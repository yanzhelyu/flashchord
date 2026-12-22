(() => {
  const section = document.querySelector('#method');
  if (!section) return;
  const toggle = section.querySelector('#method-toggle');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const duration = 16;
  // Adjust the diagram steps around their midpoint without retiming the
  // scene frames, cache replay pulses, or the overall loop.
  const acquisitionSpeed = 1.11;
  function acquisitionTime(value, midpoint) {
    return midpoint + (value - midpoint) * acquisitionSpeed;
  }
  // The teacher supplies two new targets per diagram cycle. Keep the three
  // preceding views in order, including across the 16-second boundary.
  const targetOrder = [0, 2, 1, 3];
  const ink = '#111';
  const rose = '#961a3e';
  const discardRed = '#bd3e49';
  const scene = new Image();
  const pulse = new Image();
  const latents = Array.from({length: 4}, () => new Image());

  function panel(id, origin) {
    const element = section.querySelector(id);
    const canvas = element.querySelector('canvas');
    const context = canvas.getContext('2d');
    const labels = {};
    for (const node of element.querySelectorAll('[data-step]')) {
      labels[node.dataset.step] = node;
    }
    function clear() {
      context.clearRect(origin, 0, 1080, 760);
    }
    function resize() {
      const scale = Math.min(2, element.clientWidth * devicePixelRatio / 1080);
      canvas.width = Math.round(1080 * scale);
      canvas.height = Math.round(760 * scale);
      context.setTransform(canvas.width / 1080, 0, 0, canvas.height / 760, 0, 0);
      context.translate(-origin, 0);
      context.lineCap = 'round';
      context.imageSmoothingQuality = 'high';
    }
    return {element, context, labels, clear, resize};
  }

  const chord = panel('#chord-method', 0);
  const flash = panel('#flash-method', 840);

  function ramp(t, start, end) {
    const x = Math.max(0, Math.min(1, (t - start) / (end - start)));
    return x * x * (3 - 2 * x);
  }

  function envelope(t, start, peak, hold, end) {
    return ramp(t, start, peak) * (1 - ramp(t, hold, end));
  }

  // The v2 artwork uses two independent eight-second timelines at half speed.
  function clock(t, cuts) {
    const index = cuts.findIndex(end => t < end);
    const start = cuts[index - 1] || 0;
    const elapsed = t - start;
    const progress = elapsed / (cuts[index] - start);
    return {
      index, elapsed, progress,
      pose: Math.min(4, progress * 4.35),
      mix: index === 0 ? 1 : ramp(elapsed, 0, 0.22)
    };
  }

  // Each atlas holds only one camera's frames. Blend adjacent frames and
  // dissolve from the last pose when an optimization pass starts over.
  function sprite(ctx, image, time, x, y, width, height, mix = 1) {
    const isScene = image === scene || image === pulse;
    const columns = isScene ? 8 : 5;
    const rows = isScene ? 13 : 5;
    const pad = isScene ? 0 : 2;
    const tileW = image.naturalWidth / columns;
    const tileH = image.naturalHeight / rows;
    const w = tileW - 2 * pad;
    const h = tileH - 2 * pad;
    const scale = Math.min(width / w, height / h);
    const last = isScene ? 96 : 24;
    const frame = time * last / 4;
    const i = Math.floor(frame);
    const alpha = ctx.globalAlpha;
    function tile(n, opacity) {
      if (opacity <= 0) return;
      ctx.globalAlpha = alpha * opacity;
      ctx.drawImage(image, n % columns * tileW + pad, Math.floor(n / columns) * tileH + pad,
        w, h, x - w * scale / 2, y - h * scale / 2, w * scale, h * scale);
    }
    if (mix < 1) tile(last, 1);
    tile(i, mix);
    tile(i + 1, mix * (frame - i));
    ctx.globalAlpha = alpha;
  }

  function drawScene(ctx, time, x, y, size, power = 0) {
    const w = 236 * size * (1 + 0.072 * power);
    sprite(ctx, scene, time.pose, x, y, w, w, time.mix);
    if (power > 0) {
      ctx.globalAlpha = power;
      sprite(ctx, pulse, time.pose, x, y, w, w, time.mix);
      ctx.globalAlpha = 1;
    }
  }

  function line(ctx, x, y, endX, endY) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(endX, endY);
    ctx.stroke();
  }

  function replayGlow(ctx, center, intensity) {
    // Scale the halo with the diagram so it stays legible at either pixel density.
    ctx.save();
    ctx.translate(center, 0);
    ctx.scale(3.4, 1);
    ctx.globalAlpha *= intensity;
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 13);
    halo.addColorStop(0, rose + '66');
    halo.addColorStop(0.45, rose + '2b');
    halo.addColorStop(1, rose + '00');
    ctx.fillStyle = halo;
    ctx.fillRect(-13, -13, 26, 26);
    ctx.restore();
  }

  function arrow(ctx, x, y, endX, endY, progress, alpha, options = {}) {
    if (progress < 0.01 || alpha <= 0) return;
    const length = Math.hypot(endX - x, endY - y) * progress;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(endY - y, endX - x));
    ctx.globalAlpha = alpha;
    let color = ink;
    const sweep = options.sweep ?? 0;
    const intensity = envelope(sweep, 0, 0.08, 0.92, 1);
    const center = length * sweep;
    if (intensity > 0) {
      replayGlow(ctx, center, intensity);
      color = ctx.createLinearGradient(center - 54, 0, center + 54, 0);
      color.addColorStop(0, ink);
      const highlight = accent(intensity);
      color.addColorStop(0.3, highlight);
      color.addColorStop(0.7, highlight);
      color.addColorStop(1, ink);
    }
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.lineWidth = 3.3 + 0.6 * intensity;
    if (options.dashed) {
      ctx.setLineDash([7, 6]);
      ctx.lineDashOffset = -(options.flow || 0);
    }
    const head = Math.min(length * 0.6, 9);
    line(ctx, 0, 0, length - 0.65 * head, 0);
    ctx.beginPath();
    ctx.moveTo(length, 0);
    ctx.lineTo(length - head, 0.67 * head);
    ctx.lineTo(length - 0.7 * head, 0);
    ctx.lineTo(length - head, -0.67 * head);
    ctx.fill();
    ctx.restore();
  }

  function drawChord(t) {
    const {context: ctx, labels} = chord;
    const time = clock(t, [3.27, 5.63, 8]);
    const {index, progress, pose} = time;
    const q = acquisitionTime(progress, 0.36);
    const fade = index === 2 ? 1 : 1 - ramp(progress, 0.902, 0.997);
    const view = latents[index];
    chord.clear();
    drawScene(ctx, time, 135, 350, 1);

    function stage(label, coords, start, end) {
      const draw = ramp(q, start, end);
      arrow(ctx, ...coords, draw, fade);
      label.style.opacity = fade * ramp(draw, 0.08, 0.88);
    }
    stage(labels.render, [236, 315, 434, 230], index ? 0.02 : 0.04, 0.15);
    const latent = fade * ramp(q, 0.145, 0.21);
    labels.latent.style.opacity = latent;
    ctx.globalAlpha = latent;
    sprite(ctx, view, pose, 542, 235, 159, 120.5);
    stage(labels.noise, [642, 233, 857, 313], 0.195, index ? 0.335 : 0.305);
    labels.model.style.opacity = fade * ramp(q, 0.285, 0.365);
    stage(labels.denoise, [857, 388, 640, 486], 0.365, 0.475);

    const target = fade * ramp(q, 0.47, 0.535);
    ctx.globalAlpha = target;
    sprite(ctx, view, pose, 542, 487, 171, 127);
    ctx.globalAlpha = 1;
    labels.target.style.opacity = target * (1 - ramp(q, 0.755, 0.8));
    const loss = ramp(q, 0.54, 0.61);
    labels.loss.style.opacity = loss * fade;
    for (const direction of [-1, 1]) {
      arrow(ctx, 542, 373, 542, 373 + direction * 31, loss, fade);
    }
    const update = q - 0.615;
    arrow(ctx, 442.5, 250, 244.5, 335, ramp(update, 0, 0.145), fade,
      {dashed: true, flow: 128 * Math.min(0.275, Math.max(0, update))});

    const cross = ramp(q, 0.795, 0.883);
    ctx.save();
    ctx.strokeStyle = discardRed;
    ctx.lineWidth = 7.5;
    ctx.globalAlpha = fade;
    for (const sign of [1, -1]) {
      const start = sign === 1 ? 0 : 0.43;
      const amount = ramp(cross, start, start + 0.57);
      if (amount) line(ctx, 542 - 38 * sign, 449, 542 + 38 * sign * (2 * amount - 1), 449 + 76 * amount);
    }
    ctx.restore();
    labels.discard.style.opacity = fade * ramp(q, 0.8, 0.855);
  }

  function acquire(ctx, labels, time, incomingView) {
    const {elapsed: u, pose} = time;
    const incoming = envelope(u, 0.18, 0.54, 1.74, 2);
    const latent = envelope(u, 0.48, 0.68, 1.74, 2);
    const noise = envelope(u, 0.64, 0.88, 1.74, 2);
    const down = envelope(u, 1, 1.26, 1.75, 2.01);
    labels.render.style.opacity = incoming;
    labels.latent.style.opacity = latent;
    labels.noise.style.opacity = noise;
    labels.model.style.opacity = envelope(u, 0.81, 0.985, 1.76, 2.03);
    labels.denoise.style.opacity = down;
    if (u <= 0.18 || u >= 2.03) return;
    arrow(ctx, 1104, 399, 1251, 257, ramp(u, 0.18, 0.565), incoming);
    ctx.globalAlpha = latent;
    sprite(ctx, incomingView, pose, 1366, 208, 171, 124);
    ctx.globalAlpha = 1;
    arrow(ctx, 1481, 207, 1689, 207, ramp(u, 0.64, 0.94), noise);
    arrow(ctx, 1778, 324, 1778, 368, ramp(u, 1, 1.3), down);
  }

  function drawCache(ctx, time, queue, y, send) {
    const {elapsed: u, pose} = time;
    const shift = ramp(u, 1.15, 1.81);
    const exit = ramp(u, 0.98, 1.77);
    const enter = ramp(u, 1.27, 1.88);
    ctx.save();
    ctx.translate(1591, y);
    const scale = 1 + 0.056 * send;
    ctx.scale(scale, scale);
    function slot(number, x, offset, alpha, zoom) {
      ctx.globalAlpha = alpha;
      sprite(ctx, queue[number], pose, x, offset, 151 * zoom, 125 * zoom);
    }
    slot(0, -181 - 131 * exit, 65 * ramp(exit, 0, 0.63), 1 - ramp(u, 1.33, 1.79), 1 - 0.6 * exit);
    slot(1, -181 * shift, 0, 1, 1);
    slot(2, 181 * (1 - shift), 0, 1, 1);
    slot(3, 181, -115 * (1 - enter), enter, 0.43 + 0.57 * enter);
    ctx.globalAlpha = 1;
    if (send > 0) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgba(255, 223, 234, ${send})`;
      ctx.fillRect(-272, -100, 544, 200);
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.strokeStyle = rose;
    ctx.lineWidth = 2.6 + send;
    ctx.setLineDash([11, 10]);
    line(ctx, -272, -100, 272, -100);
    line(ctx, -272, 100, 272, 100);
    ctx.restore();
  }

  function accent(power) {
    return `rgb(${22 + 128 * power},${22 + 4 * power},${22 + 40 * power})`;
  }

  // Play the scene and its latent views forward on every pass.
  function forwardPose(progress) {
    const edge = 0.08;
    let distance = progress - edge / 2;
    if (progress < edge) distance = progress ** 2 / (2 * edge);
    if (progress > 1 - edge) distance = 1 - edge - (1 - progress) ** 2 / (2 * edge);
    return 4 * distance / (1 - edge);
  }

  function drawFlash(t, cycle) {
    const {context: ctx, labels} = flash;
    const time = clock(t, [3.91, 8]);
    time.pose = forwardPose(time.progress);
    time.mix = 1;
    const insertion = cycle * 2 + time.index;
    const queue = [3, 2, 1, 0].map(age => {
      const offset = (insertion + targetOrder.length - age) % targetOrder.length;
      return latents[targetOrder[offset]];
    });
    const u = acquisitionTime(time.elapsed, 1.05);
    const acquisition = {...time, elapsed: u};
    const y = 352 + 128 * envelope(u, 0.02, 0.43, 1.8, 2.08);
    const amount = 1 - 0.82 * envelope(u, 0.03, 0.31, 1.71, 2.06);
    // Two consecutive 51-tick replays per refresh, on the source's 60 Hz clock.
    const tick = t * 60 - (time.index ? 362 : 125);
    const phase = tick >= 0 && tick < 102 ? (tick % 51) / 51 : 0;
    const send = envelope(phase, 0, 0.21, 0.21, 0.58);
    const take = envelope(phase, 0.38, 0.67, 0.67, 1);
    flash.clear();
    drawScene(ctx, time, 1016, y, 1.15, take);
    acquire(ctx, labels, acquisition, queue[3]);
    drawCache(ctx, acquisition, queue, y, send);
    arrow(ctx, 1168, y - 11, 1284, y - 11, 1, amount, {sweep: phase / 0.225});
    arrow(ctx, 1284, y + 11, 1168, y + 11, 1, amount,
      {dashed: true, sweep: (phase - 0.252) / (0.679 - 0.252)});
    labels.track.setAttribute('transform', `translate(0 ${y})`);
    labels.replay.style.opacity = amount;
    labels.scene.style.fill = accent(take);
    labels.cache.style.fill = accent(send);
  }

  let visible = false;
  let ready = false;
  let paused = reducedMotion.matches;
  let elapsed = paused ? 4.52 : 0;
  let previous = null;
  let request;
  function draw() {
    const t = (elapsed % duration) / 2;
    drawChord(t);
    drawFlash(t, Math.floor(elapsed / duration));
  }
  function animate(now) {
    if (previous !== null) elapsed += (now - previous) / 1000;
    previous = now;
    draw();
    request = requestAnimationFrame(animate);
  }
  function sync() {
    cancelAnimationFrame(request);
    previous = null;
    toggle.classList.toggle('paused', paused);
    toggle.setAttribute('aria-label', paused ? 'Play method animation' : 'Pause method animation');
    if (ready && visible && !paused && !document.hidden) request = requestAnimationFrame(animate);
  }
  function resize() {
    chord.resize();
    flash.resize();
    if (ready) draw();
  }
  toggle.addEventListener('click', () => { paused = !paused; sync(); });
  reducedMotion.addEventListener('change', () => {
    paused = reducedMotion.matches;
    if (paused && ready) { elapsed = 4.52; draw(); }
    sync();
  });
  document.addEventListener('visibilitychange', sync);
  new ResizeObserver(resize).observe(chord.element);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(section.querySelector('.method-panels'));

  async function load() {
    const images = [scene, pulse, ...latents];
    const names = ['scene', 'pulse', 'latent-0', 'latent-1', 'latent-2', 'latent-3'];
    await Promise.all(images.map((image, i) => {
      image.src = './static/method/' + names[i] + '.webp';
      return image.decode();
    }));
    ready = true;
    resize();
    chord.element.classList.add('ready');
    flash.element.classList.add('ready');
    toggle.hidden = false;
    sync();
  }
  load().catch(error => console.error('Unable to load method animation', error));
})();
