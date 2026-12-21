# Talha Rehman — Data & AI Engineer Portfolio

Personal portfolio for **Talha Rehman** — data and AI engineer in Islamabad (Python/SQL data pipelines, FastAPI backend services, RAG systems), final-year BS Artificial Intelligence at Bahria University Islamabad (expected May 2027), Founder of HAT Technologies and TechFusion.

This repository contains a high-performance single-page portfolio with an embedded zero-hallucination interactive AI agent, live verification terminal, and deep case studies across AI research, computer vision, and cryptographic scheme design.

---

##  Key Features

- **Interactive Personal AI Agent (`talha-portfolio-agent`)**: A retrieval-only client-side agent with strict zero-hallucination guardrails, first-person verified answers, suggested query chips, and factual citations.
- **Overall Experience & Event Gallery (`gallery.html`)**: Dedicated standalone gallery page with category filtering (Events & Community, AI Research & Labs, Agency & Systems, Journey & Badges) and fullscreen interactive lightbox for milestones, hackathons, and certifications.
- **Terminal Verification Log (`verification_log.sh`)**: Live animated terminal log verifying academic credentials (BS AI @ Bahria University), research manuscripts, internships, and community leadership.
- **Four Deep Research Case Studies**:
  1. *DSPD: Device-Bound Stateless Password Derivation Scheme* (Argon2id, HKDF-SHA256, Random Oracle Model, presented at FIT 2026)
  2. *AutismLens* (Multimodal AI System for Manual-Grounded Autism Assessment Interpretation, FYP-I Proposal)
  3. *Brazilian Energy News NLP & CMO-PLD Price-Gap Analytics* (FAST-NUCES, ~30,350 Processed Docs, Gemini Topic Labeling, FinBERT Sentiment)
  4. *Multimodal Retrieval-Augmented Generation (Multimodal RAG)* (Cradle Lab, Cross-Modal Retrieval, 30+ Surveyed Papers, manuscript in preparation)
- **Technical Skills Matrix & CV Proficiency Tiers**: Grouped into Expert, Proficient, and Familiar tiers plus 6 domain cards.
- **Track Record & Experience**: Cradle Labs, CEAI (Medical Foot CV), FAST-NUCES (Energy NLP), HAT Technologies, Tech Fusion / AI Club, and U-Capacity.
- **Certifications & Community Leadership**: Anthropic AI Fluency, [Google AI Essentials & Badges on Credly](https://www.credly.com/users/talha-rehman.aa1b925e/badges/credly), LinkedIn Learning, TechFusion 2025 & 2026, and AISeekho Builders Day shortlist.
- **Responsive & Accessible**: Clean fluid typography, mobile drawer navigation, active scrollspy, and floating scroll-to-top control.

---

## 🛠️ Stack & Technologies

- **Frontend**: HTML5, Vanilla Modern CSS (CSS Tokens, Flexbox/Grid, Canvas Particle System), Vanilla JavaScript
- **Typography**: Inter (Modern Sans), Newsreader (Editorial Serif), JetBrains Mono (Terminal & Code)
- **AI & Data Systems**: Client-side semantic search, RAG pipelines, zero-fabrication guardrails

---

## 🖼️ Experience Gallery & ImageKit Setup

The gallery (`gallery.html`) and admin manager (`admin.html`) are backed by
Vercel serverless functions in `api/`:

- `GET /api/gallery` — gallery events (ImageKit-stored JSON, or the bundled
  seed in `data/gallery-data.json` before ImageKit is configured).
- `POST /api/gallery` — save events (admin password required).
- `POST /api/imagekit-auth` — short-lived signed parameters so the browser
  uploads photos **directly to ImageKit** (progress + retry in the admin UI).
- `POST /api/admin-verify` — server-side admin password check.

Photos are stored on ImageKit under `/portfolio-gallery/uploads/`; the event
list is stored as `/portfolio-gallery/gallery.json` on ImageKit and read back
with cache-busting. Until the variables below are set, the public gallery
serves seed data and admin login/uploads fail with explicit configuration
errors (nothing pretends to save).

### One-time setup (Talha)

1. Create a free account at [imagekit.io](https://imagekit.io) (if you don't
   have one). Free plan: 20 GB bandwidth/month, 3 GB storage.
2. In ImageKit: **Developer options → API keys**
   (https://imagekit.io/dashboard/developer/api-keys) — copy the **public
   key**, **private key** (revealing it asks for your account password) and
   the **URL endpoint** (`https://ik.imagekit.io/<your_id>`).
3. In Vercel: your portfolio project → **Settings → Environment Variables**,
   add these for **Production** (and Preview if you want):
   - `IMAGEKIT_PUBLIC_KEY`
   - `IMAGEKIT_PRIVATE_KEY`
   - `IMAGEKIT_URL_ENDPOINT`
   - `ADMIN_PASSWORD` — a long, unique password for `/admin`
4. **Redeploy** (Deployments → ⋯ → Redeploy, or push any commit).
5. Open `/admin`, log in with `ADMIN_PASSWORD`, upload a photo and save an
   event; then check `/gallery` in a private window — the new event should
   be visible to everyone.

Never commit real key values; `.env.example` documents the names only.
Note: each gallery save overwrites `gallery.json` on ImageKit, creating a
new file version (ImageKit keeps up to 100 versions per file — delete old
versions in the ImageKit media library if you ever approach that).

## 🧪 Local Development & Tests

```bash
npm run dev    # local server mirroring production API + static allowlist
npm test       # QA regression suite (node:test, no dependencies)
npm run build  # copies the public allowlist into dist/ (what Vercel serves)
```

For local admin/upload testing, export the four environment variables above
in your shell before `npm run dev`. Production deploys automatically from
`main` on Vercel: static files from `dist/` (allowlist build in
`scripts/build.mjs`) plus the `api/` serverless functions.

---

## 📬 Contact Information

- **Primary Email**: [freelanceai.tr@gmail.com](mailto:freelanceai.tr@gmail.com)
- **GitHub**: [github.com/sultanofficial717](https://github.com/sultanofficial717)
- **LinkedIn**: [linkedin.com/in/talha-r-ai-innovator](https://www.linkedin.com/in/talha-r-ai-innovator)
- **HackerRank**: [hackerrank.com/profile/talharehman717](https://www.hackerrank.com/profile/talharehman717)
- **Credly Badges**: [credly.com/users/talha-rehman.aa1b925e/badges/credly](https://www.credly.com/users/talha-rehman.aa1b925e/badges/credly)
- **Agency**: [hattechnologies.tech](https://www.hattechnologies.tech)

---

---

## 🎨 Design & Animation Inspiration

- **Visual Design & Magic Animations**: Inspired by [Tajmirul Islam's Portfolio 2.0](https://github.com/Tajmirul/portfolio-2.0.git) ([tajmirul.site](https://tajmirul.site)).
- Features custom staggered curtain preloader, cursor tracking follower, ambient particle drift, dynamic floating project preview cards, rotating section flowers, and sleek high-contrast dark typography.

---

## 📄 License & Attribution

Designed & developed for **Talha Rehman**. Content strictly adheres to verified factual records in `portfolio.txt`.
Design and animation system adapted with inspiration from [Tajmirul/portfolio-2.0](https://github.com/Tajmirul/portfolio-2.0.git) under MIT license.

