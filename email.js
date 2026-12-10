// mailto links from data-email ("user|domain", each reversed)
(() => {
  "use strict";
  const rev = s => s.split("").reverse().join("");
  for (const el of document.querySelectorAll("[data-email]")) {
    const [u, d] = el.dataset.email.split("|").map(rev);
    const addr = u + "@" + d;
    const subject = el.dataset.subject ? "?subject=" + encodeURIComponent(el.dataset.subject) : "";
    if (el.classList.contains("email-reveal")) {
      const a = el.querySelector(".addr");
      a.textContent = addr;
      a.href = "mailto:" + addr;
      // touch: first tap reveals
      el.addEventListener("click", e => {
        if (!el.classList.contains("open")) { e.preventDefault(); el.classList.add("open"); }
      });
      el.addEventListener("mouseleave", () => el.classList.remove("open"));
      el.addEventListener("focusout", e => { if (!el.contains(e.relatedTarget)) el.classList.remove("open"); });
    } else {
      el.href = "mailto:" + addr + subject;
    }
  }
})();
