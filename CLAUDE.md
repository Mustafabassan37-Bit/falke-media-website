# CLAUDE.md — Falke-Media Website

## Project Overview

Marketing website for **Falke-Media**, a German B2B IT remarketing company specializing in buying, refurbishing, and reselling used Apple devices (primarily iPhones). Built with Next.js 16, React 19, TypeScript, and Tailwind CSS v4. Deployed as a static site to GitHub Pages.

**Language**: All user-facing content is in **German**. Code (variables, comments) is in English.

## Tech Stack

- **Framework**: Next.js 16 (App Router, static export)
- **Language**: TypeScript (strict mode)
- **UI**: React 19, Tailwind CSS v4, Lucide React icons
- **Deployment**: GitHub Pages (static HTML via `output: "export"`)
- **Package Manager**: npm
- **Node.js**: 20

## Quick Reference Commands

```bash
npm run dev      # Start development server (http://localhost:3000)
npm run build    # Build static export to ./out
npm run start    # Start production server
npm run lint     # Run ESLint
```

## Project Structure

```
src/
├── app/                    # Next.js App Router pages
│   ├── layout.tsx          # Root layout (metadata, fonts, Header/Footer)
│   ├── page.tsx            # Homepage (assembles all sections)
│   ├── globals.css         # Tailwind imports, custom animations, theme vars
│   ├── agb/page.tsx        # Terms & Conditions (AGB)
│   ├── datenschutz/page.tsx # Privacy Policy (DSGVO)
│   └── impressum/page.tsx  # Legal Notice (Impressum)
├── components/             # React components
│   ├── Header.tsx          # Fixed nav with mobile hamburger menu ("use client")
│   ├── Hero.tsx            # Landing hero with stats and workflow diagram
│   ├── Services.tsx        # 6 service cards grid
│   ├── Process.tsx         # 5-step refurbishing timeline with images
│   ├── About.tsx           # Company info with highlights
│   ├── Showcase.tsx        # 6-image gallery with hover effects
│   ├── Contact.tsx         # Contact form + info + WhatsApp CTA
│   ├── CtaBanner.tsx       # Call-to-action banner
│   ├── Footer.tsx          # Footer with links and legal pages
│   ├── Facts.tsx           # Animated counter statistics ("use client")
│   └── FalkeLogo.tsx       # Custom SVG logo component
└── lib/
    └── basePath.ts         # getImagePath() helper for GitHub Pages subpath
public/
└── images/                 # Static JPG/SVG assets
```

## Key Architecture Decisions

- **Static Export**: The site is fully static (`output: "export"` in next.config.ts). No API routes, no server-side rendering, no database.
- **basePath**: Set to `/falke-media-website` for GitHub Pages. All image paths must use the `getImagePath()` helper from `src/lib/basePath.ts`.
- **Images Unoptimized**: `images.unoptimized: true` in next.config.ts — required for static export.
- **No Backend**: Contact form is frontend-only (no submission handler). All content is hardcoded in components.
- **Minimal Client Components**: Only `Header.tsx` and `Facts.tsx` use `"use client"` for interactivity (menu toggle, IntersectionObserver animations). All other components are Server Components.

## Coding Conventions

### Components
- Functional components only, PascalCase filenames (e.g., `Services.tsx`)
- Data arrays (services, steps, navLinks) are defined inline within the component file
- Only add `"use client"` when the component needs hooks or browser APIs

### Styling
- Tailwind CSS utility classes exclusively — no CSS modules or styled-components
- Custom animations and gradients defined in `globals.css`
- Responsive breakpoints: `sm:`, `md:`, `lg:` (mobile-first)
- Standard container: `max-w-7xl mx-auto px-4 sm:px-6 lg:px-8`
- Color palette: primary (`#1e40af`), primary-dark (`#1e3a8a`), primary-light (`#3b82f6`), accent (`#0ea5e9`), dark (`#0f172a`)
- Gradient text: use the `.gradient-text` utility class

### Routing
- German kebab-case for page routes: `/agb`, `/datenschutz`, `/impressum`
- Homepage sections use anchor IDs for smooth scroll: `#leistungen`, `#prozess`, `#ueber-uns`, `#kontakt`

### Images
- Always use `getImagePath("/images/filename.jpg")` — never use raw `/images/` paths
- Store images in `public/images/`

### TypeScript
- Path alias: `@/*` maps to `./src/*`
- Strict mode enabled — do not use `any` types

## Linting

ESLint v9 flat config with Next.js core web vitals and TypeScript rules. Run with:

```bash
npm run lint
```

Ignored paths: `.next/`, `out/`, `build/`, `next-env.d.ts`

## CI/CD & Deployment

GitHub Actions workflow (`.github/workflows/deploy.yml`):
1. Triggers on push to `master` branch
2. Installs dependencies with `npm ci`
3. Builds with `npm run build`
4. Uploads `./out` directory as artifact
5. Deploys to GitHub Pages

**Important**: Only the `master` branch triggers deployment.

## Testing

No testing framework is currently configured. There are no test files or test dependencies.

## No Environment Variables

The project uses no environment variables. All configuration is in `next.config.ts`. Contact information and business data are hardcoded in component files and legal pages.

## Common Tasks

### Adding a new page
1. Create `src/app/<route>/page.tsx`
2. Add navigation link in `Header.tsx` (navLinks array) and `Footer.tsx`

### Adding a new homepage section
1. Create component in `src/components/NewSection.tsx`
2. Import and add to `src/app/page.tsx`

### Adding images
1. Place file in `public/images/`
2. Reference with `getImagePath("/images/filename.jpg")`

### Modifying the color theme
Edit CSS custom properties in `src/app/globals.css` under the `:root` / `@theme` block.
