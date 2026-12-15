// Photo carousel for the home page.
// Advances every 6 seconds; stops while the pointer is over the photos, while they have keyboard focus,
// and while the tab is hidden. It never starts for people who ask
// their system for reduced motion. Without JavaScript the photos still scroll sideways.
document.querySelectorAll("[data-carousel]").forEach((carousel) => {
  const track = carousel.querySelector(".carousel-track");
  const slides = [...track.children];
  const dots = [...carousel.querySelectorAll(".carousel-dots button")];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const DELAY = 6000;
  let index = 0;
  let timer = null;
  const paused = reduceMotion;
  let hovering = false;
  let focused = false;

  carousel.classList.add("is-ready");
  if (slides.length < 2) return;

  function show(i) {
    index = (i + slides.length) % slides.length;
    track.scrollTo({ left: slides[index].offsetLeft, behavior: reduceMotion ? "auto" : "smooth" });
    mark();
  }

  function mark() {
    dots.forEach((d, n) => (n === index ? d.setAttribute("aria-current", "true") : d.removeAttribute("aria-current")));
  }

  function schedule() {
    clearTimeout(timer);
    if (paused || hovering || focused || document.hidden) return;
    timer = setTimeout(() => { show(index + 1); schedule(); }, DELAY);
  }

  carousel.querySelector(".carousel-prev").addEventListener("click", () => { show(index - 1); schedule(); });
  carousel.querySelector(".carousel-next").addEventListener("click", () => { show(index + 1); schedule(); });
  dots.forEach((d, n) => d.addEventListener("click", () => { show(n); schedule(); }));

  track.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") { e.preventDefault(); show(index + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); show(index - 1); }
  });

  // Keep the dots in step when someone swipes or scrolls the photos by hand.
  let settle;
  track.addEventListener("scroll", () => {
    clearTimeout(settle);
    settle = setTimeout(() => {
      const i = Math.round(track.scrollLeft / track.clientWidth);
      if (i !== index) { index = i; mark(); schedule(); }
    }, 120);
  });

  // Hovering over or focusing the photos pauses.
  track.addEventListener("mouseenter", () => { hovering = true; schedule(); });
  track.addEventListener("mouseleave", () => { hovering = false; schedule(); });
  track.addEventListener("focus", () => { focused = true; schedule(); });
  track.addEventListener("blur", () => { focused = false; schedule(); });
  document.addEventListener("visibilitychange", schedule);
  window.addEventListener("resize", () => track.scrollTo({ left: slides[index].offsetLeft }));

  schedule();
});
