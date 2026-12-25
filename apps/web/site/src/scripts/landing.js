const header = document.querySelector('[data-site-header]');
const title = document.querySelector('[data-hero-title]');

// The header is transparent over the hero and gains a background once the title scrolls under it.
new IntersectionObserver(([entry]) => header.classList.toggle('scrolled', !entry.isIntersecting), {
  rootMargin: '-72px 0px 0px',
}).observe(title);

// Animations pause while their section is off screen.
const visibility = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    entry.target.classList.toggle('paused', !entry.isIntersecting);
  }
});

for (const section of document.querySelectorAll('main > section')) {
  visibility.observe(section);
}
