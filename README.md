# Wish-app

WISH's hosted interface is shared by the iOS WebView and Android application.
Purchases, payments, shipping and returns take place on the merchant's external HTTPS site.
WISH saves wishes and product interests; interests do not send automatic notifications.

The public release disables the internal demo cart, simulated orders and sales,
commission calculator and fictional supplier samples. Previously stored test records
are retained; database authorization and account deletion are unchanged.
The feed displays published videos and the user's local previews without adding fictional posts.

Run the public release regression checks with Node.js 18 or later:

```sh
node --test tests/public-release.test.cjs
```

`wish-release.json` records hashes of the hosted payload. A changed release must also
update the native application's `web-release.expected.json` before a future store build.
These checks do not replace testing the native iOS application or completing store privacy information.
