# BUGICHUGI POS — Custom Domain Migration Checklist

**Status:** Pending Owner Domain Selection & DNS Execution  
**Current Public URL:** `https://bugichugi-pos.vercel.app`  
**Owner Division:** BUGICHUGI DIGITAL · Parent Brand: BUGICHUGI STUDIO

---

## 1. Domain & Subdomain Architecture (Decision Before DNS Changes)

Pick one primary canonical domain strategy before updating SEO files or Firebase OAuth allowlists:

| Surface | Recommended Option A (Dedicated App Subdomain) | Recommended Option B (Dedicated Product Apex) |
| :--- | :--- | :--- |
| Public Marketing & App | `pos.bugichugistudio.com` (or chosen apex `bugichugipos.com`) | `bugichugipos.com` (`www` 308 -> apex) |
| Staging / QA Preview | `staging-pos.bugichugistudio.com` -> Vercel Preview | `staging.bugichugipos.com` -> Vercel Preview |

---

## 2. DNS Records & Vercel Domain Attachment

1. In **Vercel Project Settings -> Domains**, add the chosen production domain (`<CUSTOM_DOMAIN>`).
2. Copy the exact DNS records shown by Vercel to your DNS registrar:
   - Apex domain (`@`): Vercel `A` record (`76.76.21.21` or the exact IP issued by Vercel's domain wizard).
   - Subdomain (`pos` or `www`): Vercel `CNAME` record (`cname.vercel-dns.com` or project-specific target).
3. Wait for DNS propagation and verify in Vercel that **Valid Configuration** and **SSL/TLS Certificate Issued** show green.
4. Configure canonical redirect in Vercel: redirect secondary hostnames (`www.<CUSTOM_DOMAIN>` -> `<CUSTOM_DOMAIN>` and optionally `bugichugi-pos.vercel.app` -> `<CUSTOM_DOMAIN>` only if preview links are no longer needed on `.vercel.app`).

---

## 3. Firebase Authentication Authorized Domains & OAuth

Google Sign-In will fail with `auth/unauthorized-domain` until the new hostname is registered in Firebase Authentication:

1. **Production Firebase (`gen-lang-client-0999744249`):**
   - Open **Firebase Console -> `gen-lang-client-0999744249` -> Authentication -> Settings -> Authorized domains**.
   - Click **Add domain** and add `<CUSTOM_DOMAIN>` (and `www.<CUSTOM_DOMAIN>` if reachable).
2. **Staging Firebase (`bugichugi-pos-staging`):**
   - If attaching a staging custom domain, add `<STAGING_CUSTOM_DOMAIN>` under **Firebase Console -> `bugichugi-pos-staging` -> Authentication -> Settings -> Authorized domains**.
3. **Google Cloud OAuth Consent Screen (`APIs & Services -> OAuth consent screen`):**
   - Add `<CUSTOM_DOMAIN>` to **Authorized domains** if Google Identity prompts require domain verification or branding updates.

---

## 4. Cloud Functions CORS Allowlist (`functions/src/index.ts`)

1. Set `ALLOWED_ORIGINS` environment parameter on `functions/` before deploying or reconfiguring Cloud Functions so `settleOrderPayment` accepts requests from the custom origin:
   ```bash
   ALLOWED_ORIGINS="https://<CUSTOM_DOMAIN>,https://bugichugi-pos.vercel.app"
   ```
2. Verify `OPTIONS` preflight returns `200`/`204` with `Access-Control-Allow-Origin: https://<CUSTOM_DOMAIN>` and rejects arbitrary third-party origins.

---

## 5. Static SEO Files & Canonical Metadata Updates

`src/components/SeoHead.tsx` already builds dynamic canonical `<link rel="canonical">` and runtime `og:url` / `og:image` from `window.location.origin`. Before deploying to the new domain, replace `https://bugichugi-pos.vercel.app` with `https://<CUSTOM_DOMAIN>` in static crawler-facing files:

1. `index.html`:
   - `meta[property="og:url"]`
   - `meta[property="og:image"]`
   - `meta[name="twitter:image"]`
2. `public/sitemap.xml`:
   - All 12 `<loc>` URLs (`/`, `/features`, `/solutions`, `/ai-intelligence`, `/pricing`, `/demo`, `/walkthrough`, `/faq`, `/support`, `/privacy`, `/terms`, `/data-protection`).
3. `public/robots.txt`:
   - Update `Sitemap: https://<CUSTOM_DOMAIN>/sitemap.xml` (keep `Disallow: /admin/`, `/pos/`, `/auth/`, `/workspaces`).
4. `src/pages/public/LandingPage.tsx`:
   - `HOME_JSON_LD` omits hardcoded URLs and inherits canonical origin dynamically through `SeoHead.tsx`, so no static URL edit is required there unless adding a `url` field manually.

---

## 6. Post-Cutover Verification Checklist

```bash
# 1. Verify HTTPS, HTTP->HTTPS redirect, and security headers
curl -ILs https://<CUSTOM_DOMAIN>/ | head -n 30

# 2. Verify robots.txt and sitemap.xml point to the custom domain
curl -fsSL https://<CUSTOM_DOMAIN>/robots.txt
curl -fsSL https://<CUSTOM_DOMAIN>/sitemap.xml

# 3. Verify 404 route emits noindex, follow in browser DOM
```

- [ ] Test Google OAuth sign-in on `https://<CUSTOM_DOMAIN>/auth/login` (desktop & mobile Safari/Chrome).
- [ ] Submit `https://<CUSTOM_DOMAIN>/sitemap.xml` in **Google Search Console** after domain verification.
- [ ] Run Lighthouse (Mobile + Desktop) against `https://<CUSTOM_DOMAIN>/` and record final post-migration scores.
