// Fill these in before launch. Anything left empty stays a marked placeholder
// on the page, and its button stays switched off.
const CONTACT = {
  email: "",      // e.g. the address owners should write to
  phone: "",      // as it should read on the page
  city: "",       // shown in the footer, before ", California"
  bookingUrl: "", // calendar link; if empty, "Book" opens an email instead
};

const setText = (name, value) => {
  if (!value) return;
  document.querySelectorAll(`[data-contact="${name}"]`).forEach((el) => {
    el.textContent = value;
  });
};

const setLink = (id, href) => {
  const el = document.getElementById(id);
  if (!href) return false;
  el.href = href;
  el.removeAttribute("role");
  el.removeAttribute("aria-disabled");
  return true;
};

setText("email", CONTACT.email);
setText("phone", CONTACT.phone);
setText("city", CONTACT.city);

const canBook = setLink("book-link", CONTACT.bookingUrl || (CONTACT.email && `mailto:${CONTACT.email}`));
const canCall = setLink("call-link", CONTACT.phone && `tel:${CONTACT.phone.replace(/[^\d+]/g, "")}`);
document.getElementById("setup-note").hidden = canBook && canCall;
