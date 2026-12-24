(() => {
  const root = document.querySelector('#speed');
  if (!root) return;
  const clips = [...root.querySelectorAll('video')];
  const [chord, flash] = clips;
  const slider = root.querySelector('#speed-slider');
  const track = root.querySelector('.speed-track');
  const stops = [...root.querySelectorAll('.speed-stops span')];
  const toggle = root.querySelector('.speed-toggle');
  const status = root.querySelector('.speed-status');
  const baselineCount = root.querySelector('#baseline-count');
  const flashCount = root.querySelector('#flash-count');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const field = createField(flash);

  // The left file contains one complete motion per checkpoint. Each starts
  // on a keyframe; the right file contains exactly one fixed-camera pass.
  const times = [30, 60, 120, 480, 720];
  let duration;
  let index = 0;
  let visible = false;
  let advancing = !reduced.matches;
  let pinned = false;
  let activePointer = null;
  let resumeTimer;
  let ready = false;
  let frame;
  let generation = 0;
  let failed = false;

  function showCheckpoint(i, position = i, dragging = false) {
    index = i;
    const count = field.select(i, position, dragging);
    const final = i === stops.length - 1;
    baselineCount.textContent = final ? 'Finished 1 scene' : 'Still optimizing 1 scene';
    baselineCount.classList.toggle('done', final);
    flashCount.textContent = 'Finished ' + count + (count === 1 ? ' scene' : ' scenes');
    const minutes = times[i];
    const time = minutes === 30 ? '30 minutes' : minutes / 60 + (minutes === 60 ? ' hour' : ' hours');
    if (!dragging) slider.value = i;
    slider.setAttribute('aria-valuetext', final ? 'Final, ' + time : time);
    track.style.setProperty('--pos', (100 * position / (stops.length - 1)) + '%');
    stops.forEach((stop, j) => {
      stop.classList.toggle('current', j === i);
      stop.classList.toggle('past', j < position);
    });
  }

  function align() {
    if (!chord.seeking) {
      let t = chord.currentTime;
      if (pinned && (t >= (index + 1) * duration || t < index * duration - 0.02)) {
        t = index * duration;
        chord.currentTime = t;
      }
      const i = Math.min(stops.length - 1, Math.floor(t / duration));
      if (advancing && i !== index) showCheckpoint(i);
      const offset = Math.max(0, t - index * duration);
      // Browsers may buffer the two files differently. Use a common pose
      // clock, including when a visitor jumps across several checkpoints.
      if (!flash.seeking && Math.abs(flash.currentTime - offset) > 0.085) {
        flash.currentTime = offset;
      }
    }
    field.paint();
    frame = requestAnimationFrame(align);
  }

  function sync() {
    const token = ++generation;
    cancelAnimationFrame(frame);
    const label = advancing ? 'Pause timeline' : 'Play timeline';
    toggle.classList.toggle('paused', !advancing);
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
    if (!ready || !visible || document.hidden || !(advancing || pinned)) {
      clips.forEach(v => v.pause());
      if (ready && visible) field.paint();
      return;
    }
    Promise.all(clips.map(v => v.play())).then(() => {
      if (token === generation) frame = requestAnimationFrame(align);
    }).catch(() => {
      if (token !== generation) return;
      advancing = pinned = false;
      sync();
    });
  }

  function loadError() {
    failed = true;
    ready = false;
    slider.disabled = toggle.disabled = true;
    status.hidden = false;
    status.textContent = 'The comparison could not load. Refresh to try again.';
    sync();
  }

  async function load(video) {
    // Local Python servers can return 200 instead of 206 on a media seek.
    // Buffer each small silent clip once, so every checkpoint is seekable.
    video.muted = true;
    if (location.protocol !== 'file:') {
      const response = await fetch(video.src);
      if (!response.ok) throw new Error(response.statusText);
      video.src = URL.createObjectURL(await response.blob());
    }
    video.preload = 'auto';
    video.load();
  }
  for (const video of clips) {
    video.addEventListener('loadedmetadata', () => {
      if (failed || ready || !clips.every(v => v.readyState >= 1 && Number.isFinite(v.duration))) return;
      duration = chord.duration / stops.length;
      if (Math.abs(duration - flash.duration) > 0.01) return loadError();
      ready = true;
      slider.disabled = toggle.disabled = false;
      showCheckpoint(0);
      sync();
    });
    video.addEventListener('error', loadError);
  }

  // A scrub temporarily holds a playing timeline. An explicit pause or
  // reduced-motion preference should never be undone by a delayed resume.
  function holdCheckpoint() {
    clearTimeout(resumeTimer);
    if (!advancing) return;
    advancing = false;
    pinned = !reduced.matches;
    sync();
  }

  function resumeAfterSeek() {
    clearTimeout(resumeTimer);
    if (!pinned || activePointer !== null) return;
    resumeTimer = setTimeout(() => {
      if (!ready || !pinned || reduced.matches) return;
      pinned = false;
      advancing = true;
      sync();
    }, 3000);
  }

  // Move the thumb and the scene layout continuously. Only the baseline
  // movie has discrete checkpoints; seek it once when crossing a midpoint.
  function seek(position, dragging = false) {
    const i = Math.round(position);
    const changed = i !== index;
    holdCheckpoint();
    showCheckpoint(i, position, dragging);
    if (changed || reduced.matches) {
      const phase = reduced.matches ? duration * 0.7 : flash.currentTime % duration;
      chord.currentTime = i * duration + phase;
      if (reduced.matches && Math.abs(flash.currentTime - phase) > 0.01) flash.currentTime = phase;
    }
    field.paint();
    resumeAfterSeek();
  }

  // A press on the rail emits input before the pointer moves. Ease that
  // jump like a keyboard selection, then follow actual dragging directly.
  let pressing = false;
  slider.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || slider.disabled) return;
    activePointer = event.pointerId;
    pressing = true;
    holdCheckpoint();
  });
  slider.addEventListener('pointermove', () => { pressing = false; });
  slider.addEventListener('input', () => {
    if (pressing) {
      pressing = false;
      seek(Math.round(slider.valueAsNumber));
      return;
    }
    track.classList.add('dragging');
    seek(slider.valueAsNumber, true);
  });
  function settle() {
    pressing = false;
    if (!track.classList.contains('dragging')) return;
    track.classList.remove('dragging');
    seek(Math.round(slider.valueAsNumber));
  }
  function release(event) {
    if (activePointer === null || (event.pointerId != null && event.pointerId !== activePointer)) return;
    activePointer = null;
    settle();
    resumeAfterSeek();
  }
  slider.addEventListener('change', settle);
  slider.addEventListener('blur', release);
  window.addEventListener('pointerup', release, true);
  window.addEventListener('pointercancel', release, true);
  window.addEventListener('blur', release);
  slider.addEventListener('keydown', event => {
    const step = {ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1,
      Home: -index, End: stops.length - 1 - index}[event.key];
    if (step === undefined) return;
    event.preventDefault();
    track.classList.remove('dragging');
    seek(Math.max(0, Math.min(stops.length - 1, index + step)));
  });
  toggle.addEventListener('click', () => {
    clearTimeout(resumeTimer);
    advancing = !advancing;
    pinned = false;
    sync();
  });
  reduced.addEventListener('change', () => {
    clearTimeout(resumeTimer);
    advancing = !reduced.matches;
    pinned = false;
    sync();
  });
  document.addEventListener('visibilitychange', sync);
  const preload = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) {
      preload.disconnect();
      Promise.all(clips.map(load)).catch(loadError);
    }
  }, { rootMargin: '480px' });
  preload.observe(root);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && entry.intersectionRatio >= 0.35;
    sync();
  }, { threshold: [0, 0.35] }).observe(root.querySelector('.speed-pair'));

  // One synchronized video supplies all the moving cutouts. Their screen
  // positions are independent of how they were packed into the source.
  function createField(video) {
    const canvas = root.querySelector('.speed-field canvas');
    const ctx = canvas.getContext('2d');
    const tiles = [[0, 18, 720, 378], [720, 0, 480, 208], [1200, 0, 240, 208]];
    for (let i = 9; i < 30; i++) tiles.push([i % 6 * 240, Math.floor(i / 6) * 208, 240, 208]);

    // Each pose is [center x, center y, height] on a 1000 x 400 stage.
    // The bounds of each moving subject over its entire 97-frame pass
    // determine these placements. The cat always takes the central space.
    const poses = [
      [
        [500, 200, 400]
      ],
      [
        [390, 214, 322], [815, 158, 184]
      ],
      [
        [467, 208, 274], [821, 115, 159], [133, 154, 182], [797, 298, 156]
      ],
      [
        [476, 201, 234], [737, 62, 87], [205, 209, 128], [732, 222, 108],
        [409, 60, 90], [887, 137, 150], [520, 345, 126], [74, 257, 126],
        [96, 92, 125], [827, 315, 92], [552, 59, 92], [215, 69, 102],
        [668, 331, 122], [923, 272, 98], [338, 340, 136], [187, 320, 104]
      ],
      [
        [476, 201, 213], [650, 61, 79], [224, 205, 94], [728, 226, 68],
        [412, 36, 54], [824, 128, 99], [517, 350, 81], [130, 219, 86],
        [188, 113, 94], [807, 266, 71], [517, 53, 66], [293, 72, 94],
        [639, 348, 104], [904, 224, 79], [390, 352, 104], [236, 295, 82],
        [66, 134, 78], [918, 116, 97], [380, 94, 54], [91, 308, 71],
        [960, 311, 83], [769, 350, 75], [719, 146, 68], [313, 309, 58]
      ]
    ];
    const ease = value => {
      const x = Math.max(0, Math.min(1, value));
      return x*x*(3-2*x);
    };
    let target = 0;
    let zoom = 0;
    let from = 0;
    let start = 0;
    let lastTime = -1;

    function select(i, position, dragging) {
      if (dragging) {
        zoom = target = position;
        lastTime = -1;
      } else if (position !== target) {
        from = zoom;
        target = position;
        start = performance.now();
        lastTime = -1;
      }
      const count = poses[i].length;
      canvas.setAttribute('aria-label', i
        ? 'FlashCHORD: the cat and cushion surrounded by ' + (count-1) + ' other moving scenes'
        : 'FlashCHORD: the cat lifts the cushion with its head');
      return count;
    }

    function paint() {
      if (video.readyState < 2 || video.seeking) return;
      if (zoom === target && video.currentTime === lastTime) return;
      lastTime = video.currentTime;
      const ms = Math.abs(target-from) <= 0.5 ? 330 : 1050 + 170 * Math.abs(target-from);
      const t = reduced.matches || !(advancing || pinned) ? 1 : Math.min(1,(performance.now()-start)/ms);
      zoom = t === 1 ? target : from + (target-from)*t;

      // Use one reversible path even when skipping stops mid-transition.
      // Make space first, then introduce the next group. On the way back
      // those scenes disappear before the remaining ones grow.
      const stage = Math.floor(zoom);
      const a = poses[stage];
      const b = poses[stage+1] || a;
      const progress = zoom-stage;
      const move = ease(progress/.55);
      const w = canvas.width, h = canvas.height;
      const unit = Math.min(w*.3675,h)/400;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0,0,w,h);
      ctx.globalCompositeOperation = 'multiply';
      for (let i=0; i<b.length; i++) {
        const [x,y,size] = b[i];
        const [lastX,lastY,lastSize] = a[i] || b[i];
        const delay = .55 + .20*(i-a.length)/Math.max(1,b.length-a.length-1);
        const appear = i < a.length ? 1 : ease((progress-delay)/.25);
        if (!appear) continue;
        const cx = (lastX + (x-lastX)*move)*w/1000;
        const cy = (lastY + (y-lastY)*move)*h/400;
        const initial = stage === 0 && i === 0 ? h : lastSize*unit;
        const height = (initial + (size*unit-initial)*move)*(.7+.3*appear);
        const [sx,sy,sw,sh] = tiles[i];
        const width = height*sw/sh;
        ctx.globalAlpha = appear;
        ctx.drawImage(video,sx,sy,sw,sh,cx-width/2,cy-height/2,width,height);
      }
    }
    new ResizeObserver(() => {
      const scale = Math.min(2, devicePixelRatio);
      canvas.width = Math.round(canvas.clientWidth*scale);
      canvas.height = Math.round(canvas.clientHeight*scale);
      lastTime = -1;
      paint();
    }).observe(canvas);
    video.addEventListener('loadeddata', paint);
    video.addEventListener('seeked', paint);
    return {select, paint};
  }
})();
