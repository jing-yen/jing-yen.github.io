(() => {
  "use strict";
  document.documentElement.classList.add("js");
  const $$ = (s, r = document) => [...r.querySelectorAll(s)], $ = (s) => document.querySelector(s);
  const EMAIL = "jingyen@u.nus.edu", toast = $(".toast");
  let tt;
  $$("[data-copy-email]").forEach((b) => b.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(EMAIL); toast.textContent = "Email copied: " + EMAIL; }
    catch { location.href = "mailto:" + EMAIL; return; }
    b.classList.add("done"); clearTimeout(b.t); b.t = setTimeout(() => b.classList.remove("done"), 2200);
    toast.classList.add("show"); clearTimeout(tt); tt = setTimeout(() => toast.classList.remove("show"), 2200);
  }));

  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }), { threshold: 0.1 });
  $$(".reveal").forEach((el) => io.observe(el));

  // The nav sits on the dark landing in layout 1, then turns light once you scroll past it.
  const nav = $(".top"), land = $(".landing"), startsDark = !!land && land.classList.contains("dark");
  const links = $$(".top nav a"), targets = links.map((a) => $(a.getAttribute("href")));
  const onScroll = () => {
    const past = scrollY > (startsDark ? land.offsetHeight - 80 : 8);
    nav.classList.toggle("scrolled", past);
    nav.classList.toggle("dark", startsDark && !past);
    let cur = -1;
    targets.forEach((s, i) => { if (s && s.getBoundingClientRect().top < innerHeight * 0.4) cur = i; });
    links.forEach((a, i) => a.classList.toggle("active", i === cur));
  };
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();
})();
