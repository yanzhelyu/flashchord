(() => {
  const grid = document.querySelector('#gallery-grid');
  if (!grid) return;
  const status = document.querySelector('#gallery-status');
  const toggle = document.querySelector('#gallery-toggle');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const states = [];
  const byVideo = new Map();
  // All gallery movies have the same frame schedule. Use one playing card
  // as the clock, handing its position to new rows as they enter the viewport.
  const active = new Set();
  let leader = null;
  let position = 0;
  function align(video) {
    if (video === leader || video.seeking || !Number.isFinite(video.duration) || !video.duration) return;
    const time = (leader ? leader.currentTime : position) % video.duration;
    const drift = Math.abs(video.currentTime - time);
    if (Math.min(drift, video.duration - drift) <= 1 / 48) return;
    const ranges = video.seekable;
    if (ranges.length && time <= ranges.end(ranges.length - 1)) video.currentTime = time;
  }
  function onPlaying({target: video}) {
    if (!active.has(video)) return;
    align(video);
    if (!leader) leader = video;
  }
  function onTimeUpdate({target: video}) {
    if (video !== leader || video.seeking || video.paused) return;
    for (const other of active) align(other);
  }
  function stop(video) {
    active.delete(video);
    if (leader === video) {
      position = video.currentTime;
      leader = null;
      for (const next of active) {
        if (next.paused || next.seeking || next.readyState < 3) continue;
        align(next);
        leader = next;
        break;
      }
    }
    video.pause();
  }
  async function load(state) {
    if (state.loaded) return;
    state.loaded = true;
    // A basic static server can return a non-seekable MP4. Load each short
    // clip once, on approach, so even a late join can seek to the shared time.
    const {video, clip} = state;
    try {
      const response = await fetch(clip.src);
      if (!response.ok) throw new Error('Missing video');
      video.src = URL.createObjectURL(await response.blob());
    } catch {
      video.src = clip.src;
    }
    video.preload = 'auto';
    video.load();
    sync(state);
  }
  function sync(state) {
    const {video} = state;
    if (state.visible && state.wantPlay && !document.hidden && !video.error) {
      load(state);
      if (video.src) {
        active.add(video);
        align(video);
        video.play().catch(() => {});
      }
    } else stop(video);
    state.button.textContent = state.wantPlay ? 'Pause' : 'Play';
    state.button.setAttribute('aria-label', `${state.wantPlay ? 'Pause' : 'Play'} ${state.clip.title}`);
  }
  function globalLabel() { toggle.textContent = states.some(s => s.wantPlay) ? 'Pause gallery' : 'Play gallery'; }
  const loader = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) { load(byVideo.get(entry.target)); loader.unobserve(entry.target); }
  },{rootMargin:'180px 0px'}) : null;
  const player = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const entry of entries) { const state=byVideo.get(entry.target); state.visible=entry.isIntersecting; sync(state); }
  },{threshold:.12}) : null;
  toggle.addEventListener('click', () => {
    const want = !states.some(s => s.wantPlay);
    for (const state of states) { state.wantPlay=want; sync(state); }
    globalLabel();
  });
  document.addEventListener('visibilitychange', () => states.forEach(sync));
  reduced.addEventListener('change', () => {
    if (reduced.matches) { for (const state of states) { state.wantPlay=false; sync(state); } globalLabel(); }
  });
  fetch('./static/gallery/index.json?v=8').then(response => {
    if (!response.ok) throw new Error('Missing gallery data'); return response.json();
  }).then(data => {
    for (const entry of data.clips) {
      // Keep the player, poster and direct link on the same media revision.
      const version = '?v=' + entry.sha256.slice(0, 12);
      const clip = {...entry, src: entry.src + version, poster: entry.poster + version};
      const card=document.createElement('article');card.className='gallery-card';card.dataset.scene=clip.id;
      const media=document.createElement('div');media.className='gallery-media';
      const video=document.createElement('video');video.muted=true;video.loop=true;video.playsInline=true;video.preload='none';video.poster=clip.poster;
      video.setAttribute('muted','');video.setAttribute('playsinline','');video.setAttribute('aria-label',clip.description);media.append(video);
      const copy=document.createElement('div');copy.className='gallery-copy';
      const title=document.createElement('h3');title.textContent=clip.title;
      const description=document.createElement('p');description.textContent=clip.description;
      const actions=document.createElement('div');actions.className='gallery-card-actions';
      const button=document.createElement('button');button.type='button';button.className='gallery-play';
      const link=document.createElement('a');link.href=clip.src;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Open video ↗';link.setAttribute('aria-label',`Open ${clip.title} video`);
      actions.append(button,link);copy.append(title,description,actions);card.append(media,copy);grid.append(card);
      const state={clip,video,button,wantPlay:!reduced.matches,loaded:false,visible:!player};states.push(state);byVideo.set(video,state);
      video.addEventListener('loadedmetadata', () => { if (active.has(video)) align(video); });
      video.addEventListener('playing', onPlaying);
      video.addEventListener('timeupdate', onTimeUpdate);
      video.addEventListener('error', () => stop(video));
      button.addEventListener('click', () => { state.wantPlay=!state.wantPlay; sync(state); globalLabel(); });
      video.addEventListener('error', () => { if (!media.querySelector('.gallery-error')) { const text=document.createElement('div');text.className='gallery-error';text.textContent='This video could not load. Try opening it directly.';media.append(text); } });
      if (loader) loader.observe(video); else load(state);
      if (player) player.observe(video);
      sync(state);
    }
    toggle.disabled=false;status.textContent='';globalLabel();
  }).catch(() => { status.textContent='The gallery could not load. Please reload the page.'; });
})();
