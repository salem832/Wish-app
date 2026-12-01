/* Public metadata only. Never put credentials in wish-public-config.json. */
(async function () {
  try {
    const response = await fetch('wish-public-config.json', { cache: 'no-store' });
    if (!response.ok) return;
    const config = await response.json();
    const publisher = typeof config.publisherName === 'string' ? config.publisherName.trim() : '';
    const email = typeof config.supportEmail === 'string' ? config.supportEmail.trim() : '';
    if (publisher) {
      const identity = document.getElementById('publisherIdentity');
      identity.textContent = 'الجهة الناشرة: ' + publisher;
      identity.hidden = false;
    }
    if (/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/i.test(email)) {
      const link = document.getElementById('supportEmailLink');
      link.textContent = email;
      link.href = 'mailto:' + encodeURIComponent(email).replace(/%40/i, '@');
      document.getElementById('publicSupportContact').hidden = false;
    }
  } catch { /* The static policy and in-app support remain accessible. */ }
})();
