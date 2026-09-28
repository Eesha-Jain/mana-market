# Welcome to React Router!

A modern, production-ready template for building full-stack React applications using React Router.

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/remix-run/react-router-templates/tree/main/default)

## Features

- 🚀 Server-side rendering
- ⚡️ Hot Module Replacement (HMR)
- 📦 Asset bundling and optimization
- 🔄 Data loading and mutations
- 🔒 TypeScript by default
- 🎉 TailwindCSS for styling
- 📖 [React Router docs](https://reactrouter.com/)

## Getting Started

### Installation

Install the dependencies:

```bash
npm install
```

### Development

Start the development server with HMR:

```bash
npm run dev
```

Your application will be available at `http://localhost:5173`.

## Supabase Setup (React Client)

This app uses the Supabase React quickstart pattern: the browser client calls `supabase.auth` and `supabase.from(...)` directly.

No `/api` auth proxy is required for login, signup, session reads, or table reads/writes.

1. Create a Supabase project.
2. Copy your project URL and publishable key from Project Settings > API.
3. Add these values to `.env`:

```bash
VITE_SUPABASE_URL=your-project-url
VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

4. Restart the dev server after editing `.env`.

5. Apply the schema in [supabase/schema.sql](c:/Users/eesha/OneDrive%20-%20UW/vscode/magic-the-gathering/supabase/schema.sql) using either the Supabase SQL Editor or the Supabase CLI.

6. Seed or import real rows into `items`, because the seller intake desk and marketplace now resolve imports against the live catalog first and only fall back to local demo data when Supabase is unavailable.

### Applying the schema

If you have the Supabase CLI installed and linked to your project:

```bash
supabase db push
```

If you do not have the CLI in this workspace, open the SQL Editor in Supabase and run the contents of `supabase/schema.sql` manually.

### What the new schema supports

- `seller_profiles`: seller-facing profile data for the professional marketplace shell.
- `item_sources`: external references like TCGplayer or eBay links for catalog provenance.
- Public read policies for marketplace browsing.
- Owner-write policies for seller inventory management.

### Current import workflow

The seller intake page now supports:

- SKU plus quantity rows such as `SKU-1001,3`
- Title-first lookup rows, with confirmation when multiple catalog matches are plausible
- Pasting external marketplace links like TCGplayer or eBay
- Manual item creation when a catalog entry does not exist yet
- Duplicate detection with quantity merge instead of duplicate listing spam

### Online lookup only at import time

- The seller intake sync now calls a server route at `/api/card-lookup`.
- Unknown title or URL rows are looked up online during sync and then inserted into `items`.
- The marketplace and inventory pages read from `items` only, so card data is cached in Supabase and not re-fetched from the internet during normal browsing.
- Source provenance can be written to `item_sources` for auditability.

The Supabase client is defined in `app/lib/supabase.ts` and imported directly in route components.

## Building for Production

Create a production build:

```bash
npm run build
```

## Deployment

### Docker Deployment

To build and run using Docker:

```bash
docker build -t my-app .

# Run the container
docker run -p 3000:3000 my-app
```

The containerized application can be deployed to any platform that supports Docker, including:

- AWS ECS
- Google Cloud Run
- Azure Container Apps
- Digital Ocean App Platform
- Fly.io
- Railway

### DIY Deployment

If you're familiar with deploying Node applications, the built-in app server is production-ready.

Make sure to deploy the output of `npm run build`

```
├── package.json
├── package-lock.json (or pnpm-lock.yaml, or bun.lockb)
├── build/
│   ├── client/    # Static assets
│   └── server/    # Server-side code
```

## Styling

This template comes with [Tailwind CSS](https://tailwindcss.com/) already configured for a simple default starting experience. You can use whatever CSS framework you prefer.

---

Built with ❤️ using React Router.
