// A separate four-photo sequence per track. Full resolution is opt-in.
const section = document.querySelector('#touch-aoe-gt');
const viewer = document.querySelector('#gt-photo-viewer');
let photo = viewer.querySelector('img');
let slides, index;

function show(i) {
  index = (i + slides.length) % slides.length;
  const thumb = slides[index];
  // Show the thumbnail immediately. Insert the decoded original itself to
  // avoid a second request on hosts that disable HTTP caching.
  photo.alt = thumb.alt;
  photo.src = thumb.src;
  const full = new Image();
  full.alt = thumb.alt;
  full.src = thumb.dataset.full;
  full.decode().then(() => {
    if (!viewer.open || slides[index] !== thumb) return;
    photo.replaceWith(full);
    photo = full;
  }).catch(() => {}); // Keep the thumbnail if the original is unavailable.
}

for (const strip of section.querySelectorAll('.capture-sequence')) {
  const photos = [...strip.querySelectorAll('img')];
  strip.querySelectorAll('button').forEach((btn, i) => {
    btn.addEventListener('click', () => {
      section.querySelectorAll('video').forEach(v => v.pause());
      slides = photos;
      show(i);
      viewer.showModal();
    });
  });
}
viewer.querySelector('.prev').onclick = () => show(index - 1);
viewer.querySelector('.next').onclick = () => show(index + 1);
viewer.querySelector('.dismiss').onclick = () => viewer.close();
viewer.onclick = e => { if (e.target === viewer) viewer.close(); };
viewer.onkeydown = e => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  show(index + (e.key === 'ArrowLeft' ? -1 : 1));
};
viewer.onclose = () => photo.removeAttribute('src');
