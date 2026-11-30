// @ts-check
// Contact form: inline validation, then sends to Netlify Forms (default) or to the
// Formspree endpoint set as the form's action (site.json -> formAction).

const form = /** @type {HTMLFormElement | null} */ (document.querySelector("[data-contact-form]"));

if (form) {
  const status = /** @type {HTMLElement} */ (form.querySelector("[data-form-status]"));
  const submit = /** @type {HTMLButtonElement} */ (form.querySelector("[type=submit]"));
  const submitLabel = submit.textContent;

  /** @type {Record<string, (el: HTMLInputElement) => string>} */
  const rules = {
    name: (el) => (el.value.trim().length < 2 ? "Enter your name." : ""),
    phone: (el) => {
      const digits = el.value.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
      return /^[6-9]\d{9}$/.test(digits) ? "" : "Enter a 10-digit mobile number, for example 98765 43210.";
    },
    email: (el) => (el.value.trim() === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim()) ? "" : "Enter an email address like name@example.com, or leave it empty."),
    consent: (el) => (el.checked ? "" : "Tick the box so we can contact you about your enquiry."),
  };

  /** Show or clear the error under one field. Returns true when valid. */
  const check = (/** @type {HTMLInputElement} */ el) => {
    const rule = rules[el.name];
    if (!rule) return true;
    const message = rule(el);
    const error = /** @type {HTMLElement | null} */ (form.querySelector(`[data-error-for="${el.name}"]`));
    el.setAttribute("aria-invalid", String(Boolean(message)));
    if (error) {
      error.textContent = message;
      error.hidden = !message;
    }
    return !message;
  };

  // Re-check a field once the visitor leaves it, and live after a first error.
  form.querySelectorAll("input, textarea").forEach((node) => {
    const el = /** @type {HTMLInputElement} */ (node);
    el.addEventListener("blur", () => el.value && check(el));
    el.addEventListener("input", () => el.getAttribute("aria-invalid") === "true" && check(el));
    el.addEventListener("change", () => el.type === "checkbox" && check(el));
  });

  const showStatus = (/** @type {"ok" | "error"} */ kind, /** @type {string} */ text) => {
    status.className = `form-status form-status--${kind}`;
    status.textContent = text;
    status.hidden = false;
    status.focus();
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fields = /** @type {HTMLInputElement[]} */ ([...form.querySelectorAll("input[name], textarea[name]")]);
    const invalid = fields.filter((el) => !check(el));
    if (invalid.length) {
      invalid[0].focus();
      return;
    }

    if (location.protocol === "file:") {
      showStatus("error", "The form starts working once the site is online. Until then, call or WhatsApp us.");
      return;
    }

    submit.disabled = true;
    submit.textContent = "Sending…";
    try {
      const data = new FormData(form);
      const action = form.getAttribute("action") || "/";
      const usesFormspree = action.startsWith("http");
      const response = await fetch(action, usesFormspree
        ? { method: "POST", body: data, headers: { Accept: "application/json" } }
        : {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams(/** @type {any} */ (data)).toString(),
          });
      if (!response.ok) throw new Error(String(response.status));
      form.reset();
      showStatus("ok", "Message sent. We'll get back to you soon, usually within one working day.");
    } catch {
      showStatus("error", "Your message didn't send. Check your connection and try again, or call or WhatsApp us.");
    } finally {
      submit.disabled = false;
      submit.textContent = submitLabel;
    }
  });
}
