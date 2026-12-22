(() => {
  const section = document.querySelector('#showcase');
  const grid = section.querySelector('.showcase-grid');
  const videos = [...grid.querySelectorAll('video')];
  const controls = section.querySelector('.showcase-controls');
  const toggle = controls.querySelector('.showcase-toggle');
  const replay = controls.querySelector('.showcase-replay');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let wanted = !reducedMotion.matches;
  let visible = false;
  let started = false;
  let generation = 0;
  const entrance = 0.3;

  function showPlaying(playing) {
    toggle.classList.toggle('playing', playing);
    toggle.setAttribute('aria-label', playing ? 'Pause featured demos' : 'Play featured demos');
  }

  // Start on a common beat once all six first frames have decoded.
  function sync() {
    const token = ++generation;
    grid.classList.toggle('awaiting-drop', wanted && !started);
    if (!wanted || !visible || document.hidden) {
      videos.forEach(video => video.pause());
      showPlaying(false);
      return;
    }
    if (!started && videos.some(video => video.readyState < 2 && !video.error)) return;
    started = true;
    grid.classList.remove('awaiting-drop');
    showPlaying(true);
    const playable = videos.filter(video => !video.error);
    Promise.allSettled(playable.map(video => video.play())).then(results => {
      if (token !== generation) return;
      if (results.some(result => result.status === 'rejected')) {
        wanted = false;
        sync();
      }
    });
  }

  function load() {
    for (const video of videos) {
      video.muted = true;
      video.preload = 'auto';
      video.addEventListener('loadeddata', () => { if (!started) sync(); }, {once: true});
      video.addEventListener('error', sync, {once: true});
      video.load();
    }
  }

  // Correct drift after buffering or a browser pausing an individual clip.
  const leader = videos[0];
  leader.addEventListener('timeupdate', () => {
    if (leader.paused || leader.seeking || !visible || document.hidden) return;
    for (const video of videos.slice(1)) {
      if (video.seeking || video.readyState < 2) continue;
      const drift = Math.abs(video.currentTime - leader.currentTime);
      if (Math.min(drift, leader.duration - drift) > 0.1) video.currentTime = leader.currentTime;
    }
  });

  function playFromGesture() {
    wanted = true;
    visible = true;
    started = true;
    sync();
  }
  toggle.addEventListener('click', () => {
    if (!wanted || !started) return playFromGesture();
    wanted = false;
    sync();
  });
  replay.addEventListener('click', () => {
    videos.forEach(video => { video.currentTime = 0; });
    playFromGesture();
  });
  document.addEventListener('visibilitychange', sync);
  reducedMotion.addEventListener('change', () => {
    wanted = !reducedMotion.matches;
    sync();
  });
  const preload = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    preload.disconnect();
    load();
  }, {rootMargin: '600px 0px'});
  preload.observe(grid);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && (started || entry.intersectionRatio >= entrance);
    sync();
  }, {threshold: [0, entrance]}).observe(grid);
  sync();
  controls.hidden = false;
})();
