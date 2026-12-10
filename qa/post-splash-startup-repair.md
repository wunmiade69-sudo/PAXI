# Post-Splash Startup Repair

## Diagnosis

The blank screen occurred after the Telegram native header displayed but before PAXI could render the authenticated content. The browser log identified the Monetag provider SDK calling Telegram Cloud Storage during document startup. Telegram reported that Cloud Storage was unavailable in the affected host version. The SDK had been loaded as a blocking script in `index.html`, before PAXI's React application mounted.

## Repair

The blocking Monetag tag was removed from `index.html`. The existing ad client now injects the same SDK dynamically and asynchronously only when an already-authorized automatic slot or a user-initiated Rewarded Interstitial needs it. It has a bounded load timeout and returns an ad-unavailable result without affecting PAXI content rendering.

## Preserved behavior

The server-enforced 40-minute automatic-ad cooldown, 15-per-day verified Rewarded Interstitial limit, 100-point reward policy, provider postback protection, and all PAXI screens remain intact. A provider SDK failure may prevent an ad from showing, but it cannot prevent the Mini App from loading.

## Validation

The production build completed successfully and the mobile access surface rendered after the head-loaded provider script was removed. The remaining validation is one splash-to-dashboard launch from the native Telegram Mini App on the affected device.
